-- ============================================================
-- MonTour — schéma Supabase (à appliquer UNE fois dans le projet
-- Supabase existant de WorldLink : SQL Editor → coller → Run).
-- Tables mt_* avec RLS : aucun accès direct anonyme aux tables.
-- Tout passe par des fonctions RPC « security definer ».
-- Le PIN du commerce n'est jamais stocké ni exposé en clair :
-- seul son empreinte SHA-256 (salée par le code) est gardée.
-- v2 (2026-12-17) : verrouillage serveur après 5 PIN incorrects
-- (15 minutes), WhatsApp du commerce retiré de la vue publique,
-- pas de double ticket pour le même WhatsApp au même guichet.
-- v3 (2026-12-17 soir) : compte commerce (nom complet, email OU
-- numéro, code de sécurité/mot de passe haché bcrypt, jamais en
-- clair), session expirante révocable, établissements liés au
-- compte, ticket client avec nom + numéro WhatsApp obligatoires
-- (sauf client sans téléphone ajouté par le commerce).
-- Idempotent : peut être recollé tel quel par-dessus v1/v2
-- (une seule recopie pour v2 + compte).
-- ============================================================
create extension if not exists pgcrypto;

-- Recréation propre : supprimer les anciennes fonctions mt_* (les
-- signatures ont évolué entre versions), elles sont recréées ci-dessous.
do $$
declare r record;
begin
  for r in select p.oid::regprocedure as sig from pg_proc p
           join pg_namespace n on n.oid = p.pronamespace
           where n.nspname = 'public' and p.proname like 'mt\_%'
  loop
    execute 'drop function if exists ' || r.sig || ' cascade';
  end loop;
end $$;

create table if not exists public.mt_businesses (
  id uuid primary key default gen_random_uuid(),
  code text unique not null,
  name text not null,
  type text not null default 'Autre',
  city text not null default '',
  country text not null default '',
  whatsapp text not null default '',
  pin_hash text not null,
  created_at timestamptz not null default now()
);
create table if not exists public.mt_services (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.mt_businesses(id) on delete cascade,
  name text not null,
  is_open boolean not null default true,
  avg_minutes int not null default 10,
  day_date date not null default current_date,
  next_number int not null default 1,
  created_at timestamptz not null default now()
);
create table if not exists public.mt_tickets (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.mt_businesses(id) on delete cascade,
  service_id uuid not null references public.mt_services(id) on delete cascade,
  number int not null,
  label text not null,
  client_name text not null default '',
  whatsapp text not null default '',
  status text not null default 'waiting' check (status in ('waiting','called','served','absent')),
  secret uuid not null default gen_random_uuid(),
  day_date date not null default current_date,
  created_at timestamptz not null default now(),
  called_at timestamptz
);
create index if not exists mt_tickets_queue on public.mt_tickets(service_id, day_date, status, number);
create index if not exists mt_businesses_search on public.mt_businesses(lower(name), lower(city));

alter table public.mt_businesses enable row level security;
alter table public.mt_services   enable row level security;
alter table public.mt_tickets    enable row level security;
-- Aucune policy anon/authenticated : accès direct refusé, RPC seulement.
revoke all on public.mt_businesses, public.mt_services, public.mt_tickets from anon, authenticated;

-- v2 : compteur d'essais PIN ratés + verrouillage temporaire.
alter table public.mt_businesses
  add column if not exists pin_fail_count int not null default 0,
  add column if not exists pin_locked_until timestamptz;

-- v3 : compte du propriétaire de commerce.
drop table if exists public.mt_sessions cascade;
drop table if exists public.mt_accounts cascade;
create table if not exists public.mt_accounts (
  id uuid primary key default gen_random_uuid(),
  full_name text not null,
  email text,
  phone text,
  pass_hash text not null,
  fail_count int not null default 0,
  locked_until timestamptz,
  created_at timestamptz not null default now(),
  check (email is not null or phone is not null)
);
create unique index if not exists mt_accounts_email_uq
  on public.mt_accounts(lower(email)) where email is not null;
create unique index if not exists mt_accounts_phone_uq
  on public.mt_accounts(phone) where phone is not null;
create table if not exists public.mt_sessions (
  token_hash text primary key,
  account_id uuid not null references public.mt_accounts(id) on delete cascade,
  expires_at timestamptz not null,
  created_at timestamptz not null default now(),
  last_seen_at timestamptz not null default now()
);
alter table public.mt_businesses
  add column if not exists owner_account_id uuid
    references public.mt_accounts(id) on delete set null;
alter table public.mt_accounts enable row level security;
alter table public.mt_sessions enable row level security;
revoke all on public.mt_accounts, public.mt_sessions from anon, authenticated;

drop function if exists public.mt_pin_ok(text, text) cascade;
create or replace function public.mt_pin_ok(p_code text, p_pin text)
returns uuid language plpgsql security definer set search_path = public as $$
declare v_id uuid; v_hash text; v_fails int; v_locked timestamptz;
begin
  select id, pin_hash, pin_fail_count, pin_locked_until
    into v_id, v_hash, v_fails, v_locked
    from public.mt_businesses where code = upper(p_code) for update;
  if v_id is null then return null; end if;
  if v_locked is not null and v_locked > now() then
    raise exception 'Accès verrouillé après trop d''essais. Réessayez dans % minute(s).',
      greatest(1, ceil(extract(epoch from (v_locked - now())) / 60)::int);
  end if;
  if v_hash = encode(extensions.digest(upper(p_code) || ':' || p_pin, 'sha256'), 'hex') then
    if v_fails > 0 or v_locked is not null then
      update public.mt_businesses
         set pin_fail_count = 0, pin_locked_until = null where id = v_id;
    end if;
    return v_id;
  end if;
  -- PIN incorrect : on compte l'essai. L'appelant renvoie une erreur
  -- en JSON (pas d'exception) pour que ce compteur soit bien enregistré.
  v_fails := v_fails + 1;
  if v_fails >= 5 then
    update public.mt_businesses
       set pin_fail_count = 0, pin_locked_until = now() + interval '15 minutes'
     where id = v_id;
  else
    update public.mt_businesses set pin_fail_count = v_fails where id = v_id;
  end if;
  return null;
end $$;

create or replace function public.mt_create_business(
  p_name text, p_type text, p_city text, p_country text,
  p_whatsapp text, p_pin text, p_services jsonb)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_code text; v_id uuid; s jsonb;
begin
  if length(trim(p_name)) < 2 then raise exception 'Nom trop court'; end if;
  if length(p_pin) < 4 then raise exception 'PIN trop court (4 chiffres minimum)'; end if;
  loop
    v_code := upper(substr(md5(random()::text || clock_timestamp()::text), 1, 6));
    exit when not exists (select 1 from public.mt_businesses where code = v_code);
  end loop;
  insert into public.mt_businesses(code, name, type, city, country, whatsapp, pin_hash)
  values (v_code, trim(p_name), coalesce(nullif(p_type,''),'Autre'), p_city, p_country,
          coalesce(p_whatsapp,''),
          encode(extensions.digest(v_code || ':' || p_pin, 'sha256'), 'hex'))
  returning id into v_id;
  if p_services is null or jsonb_array_length(p_services) = 0 then
    insert into public.mt_services(business_id, name) values (v_id, 'Accueil');
  else
    for s in select * from jsonb_array_elements(p_services) loop
      insert into public.mt_services(business_id, name, avg_minutes)
      values (v_id, coalesce(nullif(trim(s->>'name'),''),'Accueil'),
              greatest(1, coalesce((s->>'avg_minutes')::int, 10)));
    end loop;
  end if;
  return jsonb_build_object('code', v_code, 'id', v_id);
end $$;

create or replace function public.mt_business_public(p_code text)
returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'code', b.code, 'name', b.name, 'type', b.type, 'city', b.city,
    'country', b.country,
    'services', coalesce((select jsonb_agg(jsonb_build_object(
        'id', s.id, 'name', s.name, 'is_open', s.is_open,
        'avg_minutes', s.avg_minutes,
        'waiting', (select count(*) from public.mt_tickets t
                    where t.service_id = s.id and t.day_date = current_date
                      and t.status = 'waiting'),
        'current', (select t.label from public.mt_tickets t
                    where t.service_id = s.id and t.day_date = current_date
                      and t.status = 'called' order by t.called_at desc limit 1))
        order by s.created_at)
      from public.mt_services s where s.business_id = b.id), '[]'::jsonb))
  from public.mt_businesses b where b.code = upper(p_code)
$$;

create or replace function public.mt_search_businesses(p_q text, p_city text)
returns jsonb language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(x order by x->>'name'), '[]'::jsonb) from (
    select jsonb_build_object('code', code, 'name', name, 'type', type,
                              'city', city, 'country', country) as x
    from public.mt_businesses
    where (p_q = '' or lower(name) like '%' || lower(p_q) || '%'
           or lower(type) like '%' || lower(p_q) || '%' or code = upper(p_q))
      and (p_city = '' or lower(city) like '%' || lower(p_city) || '%')
    limit 20) sub
$$;

create or replace function public.mt_take_ticket_internal(
  p_code text, p_service uuid, p_name text, p_whatsapp text,
  p_require_contact boolean)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_biz uuid; v_num int; v_label text; v_secret uuid; v_prefix text;
begin
  if p_require_contact then
    if length(trim(coalesce(p_name,''))) < 2 then
      raise exception 'Votre nom est obligatoire'; end if;
    if length(regexp_replace(coalesce(p_whatsapp,''),'[^0-9]','','g')) < 8 then
      raise exception 'Votre numéro WhatsApp est obligatoire'; end if;
  end if;
  select id into v_biz from public.mt_businesses where code = upper(p_code);
  if v_biz is null then raise exception 'Établissement introuvable'; end if;
  if coalesce(trim(p_whatsapp),'') <> '' then
    select secret, label into v_secret, v_label from public.mt_tickets
     where service_id = p_service and day_date = current_date
       and status in ('waiting','called')
       and regexp_replace(whatsapp,'[^0-9]','','g')
           = regexp_replace(p_whatsapp,'[^0-9]','','g')
     order by number limit 1;
    if v_secret is not null then
      return jsonb_build_object('label', v_label, 'secret', v_secret);
    end if;
  end if;
  update public.mt_services
     set day_date = current_date,
         next_number = case when day_date = current_date then next_number else 1 end
   where id = p_service and business_id = v_biz;
  select next_number, upper(left(name,1)) into v_num, v_prefix
    from public.mt_services
   where id = p_service and business_id = v_biz and is_open for update;
  if v_num is null then raise exception 'Guichet fermé ou introuvable'; end if;
  update public.mt_services set next_number = next_number + 1 where id = p_service;
  v_label := v_prefix || lpad(v_num::text, 3, '0');
  insert into public.mt_tickets(business_id, service_id, number, label, client_name, whatsapp)
  values (v_biz, p_service, v_num, v_label, coalesce(trim(p_name),''), coalesce(p_whatsapp,''))
  returning secret into v_secret;
  return jsonb_build_object('label', v_label, 'secret', v_secret);
end $$;

create or replace function public.mt_take_ticket(
  p_code text, p_service uuid, p_name text, p_whatsapp text)
returns jsonb language sql security definer set search_path = public as $$
  select public.mt_take_ticket_internal(p_code, p_service, p_name, p_whatsapp, true)
$$;

create or replace function public.mt_ticket_status(p_secret uuid)
returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'label', t.label, 'status', t.status, 'client_name', t.client_name,
    'business', b.name, 'code', b.code, 'service', s.name,
    'avg_minutes', s.avg_minutes,
    'ahead', (select count(*) from public.mt_tickets t2
              where t2.service_id = t.service_id and t2.day_date = t.day_date
                and t2.status = 'waiting' and t2.number < t.number),
    'current', (select t3.label from public.mt_tickets t3
                where t3.service_id = t.service_id and t3.day_date = t.day_date
                  and t3.status = 'called' order by t3.called_at desc limit 1))
  from public.mt_tickets t
  join public.mt_businesses b on b.id = t.business_id
  join public.mt_services s on s.id = t.service_id
  where t.secret = p_secret
$$;

create or replace function public.mt_dashboard_json(p_biz uuid, p_code text)
returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'business', public.mt_business_public(p_code),
    'tickets', coalesce((select jsonb_agg(jsonb_build_object(
        'id', t.id, 'label', t.label, 'client_name', t.client_name,
        'whatsapp', t.whatsapp, 'status', t.status, 'service_id', t.service_id,
        'created_at', t.created_at) order by t.number)
      from public.mt_tickets t
      where t.business_id = p_biz and t.day_date = current_date
        and t.status in ('waiting','called')), '[]'::jsonb),
    'served_today', (select count(*) from public.mt_tickets
      where business_id = p_biz and day_date = current_date and status = 'served'),
    'absent_today', (select count(*) from public.mt_tickets
      where business_id = p_biz and day_date = current_date and status = 'absent'))
$$;

create or replace function public.mt_dashboard(p_code text, p_pin text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_biz uuid;
begin
  v_biz := public.mt_pin_ok(p_code, p_pin);
  if v_biz is null then
    return jsonb_build_object('error', 'Code ou PIN incorrect'); end if;
  return public.mt_dashboard_json(v_biz, p_code);
end $$;

create or replace function public.mt_call_next(p_code text, p_pin text, p_service uuid)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_biz uuid; v_id uuid;
begin
  v_biz := public.mt_pin_ok(p_code, p_pin);
  if v_biz is null then return jsonb_build_object('error', 'Code ou PIN incorrect'); end if;
  update public.mt_tickets set status = 'served'
   where service_id = p_service and day_date = current_date and status = 'called';
  select id into v_id from public.mt_tickets
   where service_id = p_service and day_date = current_date and status = 'waiting'
   order by number limit 1 for update skip locked;
  if v_id is not null then
    update public.mt_tickets set status = 'called', called_at = now() where id = v_id;
  end if;
  return public.mt_dashboard(p_code, p_pin);
end $$;

create or replace function public.mt_set_ticket(
  p_code text, p_pin text, p_ticket uuid, p_status text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_biz uuid;
begin
  v_biz := public.mt_pin_ok(p_code, p_pin);
  if v_biz is null then return jsonb_build_object('error', 'Code ou PIN incorrect'); end if;
  if p_status not in ('waiting','called','served','absent') then
    raise exception 'Statut invalide'; end if;
  update public.mt_tickets
     set status = p_status,
         called_at = case when p_status = 'called' then now() else called_at end
   where id = p_ticket and business_id = v_biz;
  return public.mt_dashboard(p_code, p_pin);
end $$;

create or replace function public.mt_add_walkin(
  p_code text, p_pin text, p_service uuid, p_name text)
returns jsonb language plpgsql security definer set search_path = public as $$
begin
  if public.mt_pin_ok(p_code, p_pin) is null then
    return jsonb_build_object('error', 'Code ou PIN incorrect'); end if;
  perform public.mt_take_ticket_internal(p_code, p_service, p_name, '', false);
  return public.mt_dashboard(p_code, p_pin);
end $$;

create or replace function public.mt_manage_service(
  p_code text, p_pin text, p_action text, p_service uuid, p_name text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_biz uuid;
begin
  v_biz := public.mt_pin_ok(p_code, p_pin);
  if v_biz is null then return jsonb_build_object('error', 'Code ou PIN incorrect'); end if;
  if p_action = 'toggle' then
    update public.mt_services set is_open = not is_open
     where id = p_service and business_id = v_biz;
  elsif p_action = 'add' then
    insert into public.mt_services(business_id, name)
    values (v_biz, coalesce(nullif(trim(p_name),''),'Guichet'));
  elsif p_action = 'close_day' then
    update public.mt_tickets set status = 'absent'
     where business_id = v_biz and day_date = current_date
       and status in ('waiting','called');
    update public.mt_services set next_number = 1 where business_id = v_biz;
  end if;
  return public.mt_dashboard(p_code, p_pin);
end $$;


-- ---------- v3 : compte commerce + session ----------
create or replace function public.mt_norm_phone(p text)
returns text language sql immutable as $$
  select nullif(regexp_replace(coalesce(p,''),'[^0-9]','','g'),'')
$$;

create or replace function public.mt_account_json(p_account uuid)
returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'name', a.full_name, 'email', a.email, 'phone', a.phone,
    'businesses', coalesce((select jsonb_agg(jsonb_build_object(
        'code', b.code, 'name', b.name, 'type', b.type,
        'city', b.city, 'country', b.country) order by b.created_at)
      from public.mt_businesses b where b.owner_account_id = a.id), '[]'::jsonb))
  from public.mt_accounts a where a.id = p_account
$$;

create or replace function public.mt_new_session(p_account uuid)
returns text language plpgsql security definer set search_path = public as $$
declare v_token text := encode(extensions.gen_random_bytes(32), 'hex');
begin
  delete from public.mt_sessions where expires_at < now();
  insert into public.mt_sessions(token_hash, account_id, expires_at)
  values (encode(extensions.digest(v_token,'sha256'),'hex'), p_account,
          now() + interval '7 days');
  return v_token;
end $$;

create or replace function public.mt_session_account(p_token text)
returns uuid language plpgsql security definer set search_path = public as $$
declare v_account uuid;
begin
  if coalesce(p_token,'') = '' then return null; end if;
  update public.mt_sessions set last_seen_at = now()
   where token_hash = encode(extensions.digest(p_token,'sha256'),'hex')
     and expires_at > now()
  returning account_id into v_account;
  return v_account;
end $$;

create or replace function public.mt_account_register(
  p_full_name text, p_email text, p_phone text, p_password text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_email text := nullif(lower(trim(coalesce(p_email,''))),'');
        v_phone text := public.mt_norm_phone(p_phone);
        v_id uuid;
begin
  if length(trim(coalesce(p_full_name,''))) < 2 then
    raise exception 'Votre nom complet est obligatoire'; end if;
  if v_email is null and v_phone is null then
    raise exception 'Email ou numéro de téléphone obligatoire'; end if;
  if v_email is not null and v_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then
    raise exception 'Adresse email invalide'; end if;
  if v_phone is not null and length(v_phone) < 8 then
    raise exception 'Numéro de téléphone invalide'; end if;
  if length(coalesce(p_password,'')) < 6 then
    raise exception 'Code de sécurité trop court (6 caractères minimum)'; end if;
  if v_email is not null and exists
       (select 1 from public.mt_accounts where lower(email) = v_email) then
    raise exception 'Un compte existe déjà avec cet email. Connectez-vous.'; end if;
  if v_phone is not null and exists
       (select 1 from public.mt_accounts where phone = v_phone) then
    raise exception 'Un compte existe déjà avec ce numéro. Connectez-vous.'; end if;
  insert into public.mt_accounts(full_name, email, phone, pass_hash)
  values (trim(p_full_name), v_email, v_phone,
          extensions.crypt(p_password, extensions.gen_salt('bf', 10)))
  returning id into v_id;
  return jsonb_build_object('token', public.mt_new_session(v_id),
                            'account', public.mt_account_json(v_id));
end $$;

create or replace function public.mt_account_login(
  p_identifier text, p_password text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_id uuid; v_hash text; v_fails int; v_locked timestamptz;
        v_ident text := trim(coalesce(p_identifier,''));
begin
  select id, pass_hash, fail_count, locked_until
    into v_id, v_hash, v_fails, v_locked
    from public.mt_accounts
   where (v_ident like '%@%' and lower(email) = lower(v_ident))
      or (v_ident not like '%@%' and phone = public.mt_norm_phone(v_ident))
   for update;
  if v_id is null then
    return jsonb_build_object('error',
      'Compte introuvable. Vérifiez l''email ou le numéro, ou créez un compte.');
  end if;
  if v_locked is not null and v_locked > now() then
    return jsonb_build_object('error',
      'Compte verrouillé après trop d''essais. Réessayez dans ' ||
      greatest(1, ceil(extract(epoch from (v_locked - now())) / 60)::int) ||
      ' minute(s).');
  end if;
  if v_hash = extensions.crypt(coalesce(p_password,''), v_hash) then
    update public.mt_accounts set fail_count = 0, locked_until = null
     where id = v_id;
    return jsonb_build_object('token', public.mt_new_session(v_id),
                              'account', public.mt_account_json(v_id));
  end if;
  v_fails := v_fails + 1;
  if v_fails >= 5 then
    update public.mt_accounts
       set fail_count = 0, locked_until = now() + interval '15 minutes'
     where id = v_id;
    return jsonb_build_object('error',
      'Code de sécurité incorrect. Compte verrouillé 15 minutes.');
  end if;
  update public.mt_accounts set fail_count = v_fails where id = v_id;
  return jsonb_build_object('error',
    'Code de sécurité incorrect. Plus que ' || (5 - v_fails) || ' essai(s).');
end $$;

create or replace function public.mt_account_me(p_token text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_account uuid := public.mt_session_account(p_token);
begin
  if v_account is null then
    return jsonb_build_object('error', 'Session expirée. Reconnectez-vous.');
  end if;
  return jsonb_build_object('account', public.mt_account_json(v_account));
end $$;

create or replace function public.mt_account_logout(p_token text)
returns jsonb language plpgsql security definer set search_path = public as $$
begin
  delete from public.mt_sessions
   where token_hash = encode(extensions.digest(coalesce(p_token,''),'sha256'),'hex');
  return jsonb_build_object('ok', true);
end $$;

create or replace function public.mt_create_business_for_account(
  p_token text, p_name text, p_type text, p_city text, p_country text,
  p_whatsapp text, p_pin text, p_services jsonb)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_account uuid := public.mt_session_account(p_token);
        v_result jsonb;
begin
  if v_account is null then
    return jsonb_build_object('error', 'Session expirée. Reconnectez-vous.');
  end if;
  v_result := public.mt_create_business(p_name, p_type, p_city, p_country,
                                       p_whatsapp, p_pin, p_services);
  update public.mt_businesses set owner_account_id = v_account
   where code = v_result->>'code';
  return v_result || jsonb_build_object('account', public.mt_account_json(v_account));
end $$;

create or replace function public.mt_link_business(
  p_token text, p_code text, p_pin text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_account uuid := public.mt_session_account(p_token);
        v_biz uuid; v_owner uuid;
begin
  if v_account is null then
    return jsonb_build_object('error', 'Session expirée. Reconnectez-vous.');
  end if;
  v_biz := public.mt_pin_ok(p_code, p_pin);
  if v_biz is null then
    return jsonb_build_object('error', 'Code ou PIN incorrect'); end if;
  select owner_account_id into v_owner from public.mt_businesses where id = v_biz;
  if v_owner is not null and v_owner <> v_account then
    return jsonb_build_object('error',
      'Cet établissement est déjà lié à un autre compte.'); end if;
  update public.mt_businesses set owner_account_id = v_account where id = v_biz;
  return jsonb_build_object('account', public.mt_account_json(v_account));
end $$;

-- Authentification tableau de bord : session compte (propriétaire)
-- OU code + PIN (verrou rapide / personnel / ancien établissement).
create or replace function public.mt_auth_business(
  p_code text, p_pin text, p_token text)
returns uuid language plpgsql security definer set search_path = public as $$
declare v_account uuid; v_biz uuid;
begin
  if coalesce(p_token,'') <> '' then
    v_account := public.mt_session_account(p_token);
    if v_account is null then return null; end if;
    select id into v_biz from public.mt_businesses
     where code = upper(p_code) and owner_account_id = v_account;
    return v_biz;
  end if;
  return public.mt_pin_ok(p_code, p_pin);
end $$;

create or replace function public.mt_dashboard_auth(
  p_code text, p_pin text, p_token text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_biz uuid := public.mt_auth_business(p_code, p_pin, p_token);
begin
  if v_biz is null then
    return jsonb_build_object('error',
      'Accès refusé ou session expirée. Reconnectez-vous.'); end if;
  return public.mt_dashboard_json(v_biz, p_code);
end $$;

create or replace function public.mt_call_next_auth(
  p_code text, p_pin text, p_token text, p_service uuid)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_biz uuid := public.mt_auth_business(p_code, p_pin, p_token);
        v_id uuid;
begin
  if v_biz is null then
    return jsonb_build_object('error', 'Accès refusé ou session expirée.'); end if;
  update public.mt_tickets set status = 'served'
   where business_id = v_biz and service_id = p_service
     and day_date = current_date and status = 'called';
  select id into v_id from public.mt_tickets
   where business_id = v_biz and service_id = p_service
     and day_date = current_date and status = 'waiting'
   order by number limit 1 for update skip locked;
  if v_id is not null then
    update public.mt_tickets set status = 'called', called_at = now() where id = v_id;
  end if;
  return public.mt_dashboard_json(v_biz, p_code);
end $$;

create or replace function public.mt_set_ticket_auth(
  p_code text, p_pin text, p_token text, p_ticket uuid, p_status text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_biz uuid := public.mt_auth_business(p_code, p_pin, p_token);
begin
  if v_biz is null then
    return jsonb_build_object('error', 'Accès refusé ou session expirée.'); end if;
  if p_status not in ('waiting','called','served','absent') then
    raise exception 'Statut invalide'; end if;
  update public.mt_tickets
     set status = p_status,
         called_at = case when p_status = 'called' then now() else called_at end
   where id = p_ticket and business_id = v_biz;
  return public.mt_dashboard_json(v_biz, p_code);
end $$;

create or replace function public.mt_add_walkin_auth(
  p_code text, p_pin text, p_token text, p_service uuid, p_name text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_biz uuid := public.mt_auth_business(p_code, p_pin, p_token);
begin
  if v_biz is null then
    return jsonb_build_object('error', 'Accès refusé ou session expirée.'); end if;
  perform public.mt_take_ticket_internal(p_code, p_service, p_name, '', false);
  return public.mt_dashboard_json(v_biz, p_code);
end $$;

create or replace function public.mt_manage_service_auth(
  p_code text, p_pin text, p_token text, p_action text,
  p_service uuid, p_name text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_biz uuid := public.mt_auth_business(p_code, p_pin, p_token);
begin
  if v_biz is null then
    return jsonb_build_object('error', 'Accès refusé ou session expirée.'); end if;
  if p_action = 'toggle' then
    update public.mt_services set is_open = not is_open
     where id = p_service and business_id = v_biz;
  elsif p_action = 'add' then
    insert into public.mt_services(business_id, name)
    values (v_biz, coalesce(nullif(trim(p_name),''),'Guichet'));
  elsif p_action = 'close_day' then
    update public.mt_tickets set status = 'absent'
     where business_id = v_biz and day_date = current_date
       and status in ('waiting','called');
    update public.mt_services set next_number = 1 where business_id = v_biz;
  end if;
  return public.mt_dashboard_json(v_biz, p_code);
end $$;

grant execute on function
  public.mt_create_business(text,text,text,text,text,text,jsonb),
  public.mt_business_public(text),
  public.mt_search_businesses(text,text),
  public.mt_take_ticket(text,uuid,text,text),
  public.mt_ticket_status(uuid),
  public.mt_dashboard(text,text),
  public.mt_call_next(text,text,uuid),
  public.mt_set_ticket(text,text,uuid,text),
  public.mt_add_walkin(text,text,uuid,text),
  public.mt_manage_service(text,text,text,uuid,text),
  public.mt_account_register(text,text,text,text),
  public.mt_account_login(text,text),
  public.mt_account_me(text),
  public.mt_account_logout(text),
  public.mt_create_business_for_account(text,text,text,text,text,text,text,jsonb),
  public.mt_link_business(text,text,text),
  public.mt_dashboard_auth(text,text,text),
  public.mt_call_next_auth(text,text,text,uuid),
  public.mt_set_ticket_auth(text,text,text,uuid,text),
  public.mt_add_walkin_auth(text,text,text,uuid,text),
  public.mt_manage_service_auth(text,text,text,text,uuid,text)
to anon, authenticated;
-- Restent internes (pas de grant) : mt_pin_ok, mt_norm_phone,
-- mt_account_json, mt_new_session, mt_session_account,
-- mt_auth_business, mt_dashboard_json, mt_take_ticket_internal.
