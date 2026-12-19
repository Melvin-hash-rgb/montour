"use strict";
/* MonTour — version publique (PWA). Prix sur la page Formules (#/formules). */
const CFG = window.MONTOUR_CONFIG;
const $ = s => document.querySelector(s);
const esc = s => String(s ?? "").replace(/[&<>"']/g, c =>
  ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const norm = s => String(s || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/\s+/g, " ").trim();
/* Champs serveur : noms variables selon la version du schéma.
   Jamais d'undefined affiché : valeurs par défaut sûres. */
const pick = (o, keys) => { for (const k of keys) if (o && o[k] !== undefined && o[k] !== null) return o[k]; return undefined; };
const numOr = (v, d) => { const n = Number(v); return Number.isFinite(n) ? n : d; };
const svcOpen = s => { const v = pick(s, ["is_open","open","isOpen","ouvert","is_ouvert"]);
  return v === undefined ? true : !(v === false || v === 0 || v === "false" || v === "0"); };
const svcMinutes = s => { const n = numOr(pick(s, ["avg_minutes","avgMinutes","minutes","avg","duration","duree"]), 10);
  return n > 0 ? n : 10; };
const svcWaiting = s => Math.max(0, numOr(pick(s, ["waiting","waiting_count","waitingCount","en_attente"]), 0));
const accName = a => (a && (a.name || a.fullName || a.full_name)) || "";
const bizServices = b => (b && Array.isArray(b.services)) ? b.services : [];
/* __TICKET_HELPERS_START__ */
/* Tickets du dashboard : structure variable selon la version du schéma
   (d.tickets, d.queue, biz.tickets, service.tickets, champs renommés…).
   Extraction récursive ultra-robuste + normalisation, jamais d'undefined. */
const TICKET_LABEL_KEYS = ["label","number","ticket_number","ticketNumber",
  "ticket_label","ticketLabel","ticket_code","ticketCode","ticket","num","numero_ticket"];
const TICKET_STATUS_KEYS = ["status","state","statut","etat"];
const ticketLabelOf = o => { const v = pick(o, TICKET_LABEL_KEYS);
  return (typeof v === "string" || typeof v === "number") && String(v).trim() ? String(v).trim() : ""; };
const ticketStatusOf = o => {
  const raw = norm(pick(o, TICKET_STATUS_KEYS) ?? "");
  if (["waiting","en attente","en_attente","pending","queued","queue","nouveau","new","a appeler"].includes(raw)) return "waiting";
  if (["called","appele","current","en cours","en_cours","calling","en consultation"].includes(raw)) return "called";
  if (["served","servi","done","completed","termine","finished"].includes(raw)) return "served";
  if (["absent","no show","no_show","manque"].includes(raw)) return "absent";
  if (["cancelled","canceled","annule"].includes(raw)) return "cancelled";
  return raw; };
const isTicketLike = o => !!o && typeof o === "object" && !Array.isArray(o)
  && pick(o, TICKET_STATUS_KEYS) !== undefined
  && (!!ticketLabelOf(o)
      || (!!pick(o, ["client_name","clientName"]) && !!pick(o, ["id","ticket_id","ticketId","service_id","serviceId"])));
const isServiceLike = o => !!o && typeof o === "object" && !!o.id
  && (pick(o, ["avgMinutes","avg_minutes","isOpen","is_open"]) !== undefined
      || (!!o.name && !o.type && !o.city
          && (Array.isArray(o.tickets) || Array.isArray(o.queue) || o.waiting !== undefined)));
function normalizeTicket(o, inheritedServiceId){
  return {
    id: pick(o, ["id","ticket_id","ticketId","uuid"]) || "",
    label: ticketLabelOf(o) || String(pick(o, ["position","seq"]) ?? ""),
    status: ticketStatusOf(o),
    service_id: pick(o, ["service_id","serviceId","service","guichet_id","guichetId","counter_id","counterId"])
      || inheritedServiceId || "",
    client_name: pick(o, ["client_name","clientName","name","client"]) || "",
    whatsapp: String(pick(o, ["whatsapp","whatsapp_number","whatsappNumber","client_whatsapp",
      "phone","telephone","client_phone","clientPhone"]) || ""),
    _seq: numOr(pick(o, ["position","seq","number_seq"]), NaN),
    _created: String(pick(o, ["created_at","createdAt","created"]) || "")
  };
}
function extractTickets(root){
  const found = new Map(), seen = new WeakSet();
  const add = t => {
    const key = t.id ? "id:" + t.id
      : "k:" + [t.label, t.service_id, t.client_name, t.status].join("|");
    const prev = found.get(key);
    if (!prev) { found.set(key, t); return; }
    for (const f of ["id","label","status","service_id","client_name","whatsapp","_created"])
      if (!prev[f] && t[f]) prev[f] = t[f];
    if (!Number.isFinite(prev._seq) && Number.isFinite(t._seq)) prev._seq = t._seq;
  };
  (function walk(node, inheritedServiceId, depth, viaKey){
    if (!node || typeof node !== "object" || depth > 10) return;
    if (Array.isArray(node)) {
      for (const item of node) walk(item, inheritedServiceId, depth + 1, viaKey);
      return;
    }
    if (seen.has(node)) return;
    seen.add(node);
    if (isTicketLike(node)) add(normalizeTicket(node, inheritedServiceId));
    const childServiceId = (viaKey === "services" && node.id) ? node.id
      : isServiceLike(node) ? node.id : inheritedServiceId;
    for (const [k, v] of Object.entries(node))
      if (v && typeof v === "object") walk(v, childServiceId, depth + 1, k);
  })(root, "", 0, "");
  return [...found.values()];
}
/* __TICKET_HELPERS_END__ */
function toast(msg){ const t=$("#toast"); t.textContent=msg; t.classList.remove("hidden");
  clearTimeout(t._h); t._h=setTimeout(()=>t.classList.add("hidden"), 3400); }

/* ---------- Pays : drapeau + nom propre, langue, indicatif, exemple WhatsApp ---------- */
const COUNTRIES = [
 ["CM","Cameroun","fr","+237","Ex. 6 54 30 43 12"],["CA","Canada","fr","+1","Ex. +1 514 555-0123"],
 ["FR","France","fr","+33","Ex. 06 12 34 56 78"],["US","United States","en","+1","Ex. +1 212 555-0123"],
 ["GB","United Kingdom","en","+44","Ex. 07123 456789"],["BE","Belgique","fr","+32","Ex. 0470 12 34 56"],
 ["CH","Suisse","fr","+41","Ex. 079 123 45 67"],["SN","Sénégal","fr","+221","Ex. 77 123 45 67"],
 ["CI","Côte d'Ivoire","fr","+225","Ex. 07 12 34 56 78"],["ML","Mali","fr","+223","Ex. 70 12 34 56"],
 ["BF","Burkina Faso","fr","+226","Ex. 70 12 34 56"],["NE","Niger","fr","+227","Ex. 96 12 34 56"],
 ["TD","Tchad","fr","+235","Ex. 66 12 34 56"],["GA","Gabon","fr","+241","Ex. 06 12 34 56"],
 ["CG","Congo","fr","+242","Ex. 06 123 4567"],["CD","RD Congo","fr","+243","Ex. 0812 345 678"],
 ["GN","Guinée","fr","+224","Ex. 622 12 34 56"],["BJ","Bénin","fr","+229","Ex. 97 12 34 56"],
 ["TG","Togo","fr","+228","Ex. 90 12 34 56"],["MG","Madagascar","fr","+261","Ex. 034 12 345 67"],
 ["DZ","الجزائر","ar","+213","Ex. 0550 12 34 56"],["MA","المغرب","ar","+212","Ex. 0612-345678"],
 ["TN","تونس","ar","+216","Ex. 20 123 456"],["EG","مصر","ar","+20","Ex. 0100 123 4567"],
 ["SA","السعودية","ar","+966","Ex. 050 123 4567"],["AE","الإمارات","ar","+971","Ex. 050 123 4567"],
 ["ES","España","es","+34","Ex. 612 34 56 78"],["MX","México","es","+52","Ex. 55 1234 5678"],
 ["AR","Argentina","es","+54","Ex. 11 1234-5678"],["CO","Colombia","es","+57","Ex. 312 3456789"],
 ["CL","Chile","es","+56","Ex. 9 1234 5678"],["PE","Perú","es","+51","Ex. 912 345 678"],
 ["PT","Portugal","pt","+351","Ex. 912 345 678"],["BR","Brasil","pt","+55","Ex. 11 91234-5678"],
 ["AO","Angola","pt","+244","Ex. 923 123 456"],["MZ","Moçambique","pt","+258","Ex. 84 123 4567"],
 ["DE","Deutschland","de","+49","Ex. 0151 23456789"],["IT","Italia","it","+39","Ex. 312 345 6789"],
 ["NL","Nederland","nl","+31","Ex. 06 12345678"],["CN","中国","zh","+86","Ex. 131 2345 6789"],
 ["IN","भारत","hi","+91","Ex. 98765 43210"],["NG","Nigeria","en","+234","Ex. 0803 123 4567"],
 ["GH","Ghana","en","+233","Ex. 024 123 4567"],["KE","Kenya","sw","+254","Ex. 0712 345678"],
 ["TZ","Tanzania","sw","+255","Ex. 0712 345678"],["ZA","South Africa","en","+27","Ex. 082 123 4567"],
 ["ET","ኢትዮጵያ","am","+251","Ex. 0911 234567"],["JP","日本","ja","+81","Ex. 090-1234-5678"],
 ["KR","한국","ko","+82","Ex. 010-1234-5678"],["TR","Türkiye","tr","+90","Ex. 0532 123 45 67"],
 ["RU","Россия","ru","+7","Ex. 8 912 345-67-89"],["PL","Polska","pl","+48","Ex. 512 345 678"],
 ["HT","Haïti","fr","+509","Ex. 34 12 3456"],["LU","Luxembourg","fr","+352","Ex. 621 123 456"],
 ["MC","Monaco","fr","+377","Ex. 06 12 34 56 78"],["MU","Maurice","fr","+230","Ex. 5123 4567"],
 ["RW","Rwanda","en","+250","Ex. 0788 123 456"],["UG","Uganda","en","+256","Ex. 0712 345678"],
 ["ZM","Zambia","en","+260","Ex. 0977 123456"],["ZW","Zimbabwe","en","+263","Ex. 077 123 4567"],
 ["AU","Australia","en","+61","Ex. 0412 345 678"],["NZ","New Zealand","en","+64","Ex. 021 123 4567"],
 ["IE","Ireland","en","+353","Ex. 087 123 4567"],["SE","Sverige","sv","+46","Ex. 070-123 45 67"],
 ["NO","Norge","no","+47","Ex. 412 34 567"],["DK","Danmark","da","+45","Ex. 12 34 56 78"],
 ["FI","Suomi","fi","+358","Ex. 040 1234567"],["GR","Ελλάδα","el","+30","Ex. 691 234 5678"],
 ["UA","Україна","uk","+380","Ex. 067 123 4567"],["RO","România","ro","+40","Ex. 0712 345 678"],
 ["VN","Việt Nam","vi","+84","Ex. 0912 345 678"],["TH","ประเทศไทย","th","+66","Ex. 081 234 5678"],
 ["ID","Indonesia","id","+62","Ex. 0812-3456-7890"],["PH","Philippines","en","+63","Ex. 0917 123 4567"],
 ["PK","پاکستان","ur","+92","Ex. 0300 1234567"],["BD","বাংলাদেশ","bn","+880","Ex. 01812-345678"]
].map(([code,name,lang,dial,wa]) => ({code,name,lang,dial,wa,
  flag: code.replace(/./g, c => String.fromCodePoint(127397 + c.charCodeAt(0)))}));

/* ---------- Langues (interface) ---------- */
const I18N = {
  fr: {"addPhoto":"Ajouter ma photo","changePhoto":"Changer ma photo","removePhoto":"Retirer","photoOptional":"Photo facultative, si vous voulez. Elle reste sur votre téléphone.","photoError":"Cette image n'a pas pu être lue. Essayez une autre photo.","intro1Title":"Bienvenue dans MonTour","intro1P":"Plus jamais une longue file d'attente. Cette application est pour vous.","introNext":"Suivant","introSkip":"Passer","introSkipAll":"Passer l'introduction","introBack":"Retour","introStart":"Commencer","intro2Title":"Connectez-vous ou inscrivez-vous","intro2P":"Mettez directement vos informations, sans mot de passe. Elles restent sur votre téléphone et rempliront vos tickets automatiquement.","intro2Note":"🔒 Aucun mot de passe. Vos informations restent sur ce téléphone.","intro3Title":"Comment ça marche ?","intro3P":"Trois étapes simples, et vous attendez où vous voulez.","step1Title":"Scannez le QR code","step1P":"À l'accueil de la clinique ou du commerce, scannez le QR code MonTour avec votre téléphone.","step2Title":"Voyez votre place en direct","step2P":"Prenez votre ticket et suivez votre place dans la file, sans rester debout.","step3Title":"Soyez appelé à votre tour","step3P":"Quand votre tour approche, MonTour vous prévient. Présentez-vous simplement au guichet.","intro4P":"Choisissez comment vous allez utiliser MonTour. Vous pourrez toujours changer plus tard.","welcomeTitle":"Bienvenue sur MonTour","welcomeLine1":"Bienvenue sur","whoAreYou":"Qui êtes-vous ?","cabinet":"Cabinets","welcomeP":"Votre ticket d'attente, sans faire la queue. Prenez votre place depuis votre téléphone, suivez la file en direct et revenez quand votre tour approche.","ben1":"Votre ticket en quelques secondes, par QR code","ben2":"Votre place en direct, sans rester debout","ben3":"Prévenu quand votre tour approche","iAmClient":"Je suis client","iAmClientP":"Je cherche un établissement et je prends mon ticket avec mon nom et mon numéro.","iAmBiz":"Je suis un commerce","iAmBizP":"Je reçois du public et je gère ma file d'attente depuis mon tableau de bord.","welcomeAgain":"Revoir l'introduction","navHome":"Accueil","navSearch":"Rechercher","navTicket":"Mon ticket","navBiz":"Commerce","secTitle":"Vos données sont protégées","secBiz":"Votre compte commerce est protégé par votre code de sécurité personnel. Sans lui, personne ne peut voir vos clients ni votre file. Après plusieurs essais incorrects, l'accès se verrouille automatiquement.","secClient":"Le client n'a pas de compte : il voit seulement son propre ticket, jamais ceux des autres, jamais vos données.","lock":"Verrouiller","locked":"Espace commerce verrouillé. Entrez votre PIN pour rouvrir.","sessionExpired":"Session expirée par sécurité. Entrez votre PIN pour continuer.","pinAttempts":"PIN incorrect. Plus que {n} essai(s) avant verrouillage temporaire.","pinLockedClient":"Trop d'essais. Réessayez dans {s} secondes.","noTicket":"Vous n'avez pas encore de ticket. Recherchez un établissement ou scannez son QR code.","noBizHere":"Aucun établissement MonTour dans cette ville pour l'instant. Recherchez un lieu ci-dessus, ou créez le vôtre.","createBiz":"Créer mon établissement","haveBiz":"J'ai déjà un établissement","pinStrong":"Choisissez un PIN de 6 chiffres si possible, gardez-le secret : il protège vos données et ouvre votre tableau de bord.","accountTitle":"Mon compte commerce","createAccount":"Créer mon compte","loginAccount":"Se connecter","fullName":"Votre nom complet","email":"Votre adresse email","phone":"Votre numéro de téléphone","emailOrPhone":"Email ou numéro de téléphone (au moins un des deux)","identifier":"Email ou numéro de téléphone","securityCode":"Votre code de sécurité (mot de passe)","securityCodeHelp":"6 caractères minimum. Gardez-le secret : il protège votre compte et vos établissements.","confirmCode":"Confirmez votre code de sécurité","codeMismatch":"Les deux codes ne sont pas identiques.","haveAccount":"J'ai déjà un compte","noAccount":"Pas encore de compte ? Créez-le","myBusinesses":"Mes établissements","helloName":"Bonjour {name}","logout":"Se déconnecter","lockedAccount":"Compte verrouillé par sécurité. Entrez votre code pour rouvrir.","unlock":"Déverrouiller","linkExisting":"Lier un établissement existant","linkP":"Vous avez déjà un code et un PIN ? Liez l'établissement à votre compte.","linkBtn":"Lier à mon compte","needAccountFirst":"Créez d'abord votre compte commerce : votre établissement sera lié à votre nom, votre email ou votre numéro.","legacyAccess":"Accès avec code + PIN","legacyP":"Personnel ou ancien établissement sans compte : entrez avec le code et le PIN.","backToAccount":"← Retour à mon compte","nameRequired":"Votre nom est obligatoire.","waRequired":"Votre numéro WhatsApp est obligatoire (8 chiffres minimum).","noBusinessYet":"Aucun établissement pour l'instant. Créez le premier, il sera lié à votre compte.","accountCreated":"Compte créé. Bienvenue {name} !","welcomeBack":"Bon retour {name} !","install":"Installer l'application","downloadApp":"Télécharger l'application","installTitle":"Télécharger MonTour","installIntro":"Installez MonTour sur votre écran d'accueil, comme une vraie application.","installChrome":"Sur Android (Chrome)","installChrome1":"Touchez le menu ⋮ en haut à droite de Chrome.","installChrome2":"Touchez « Installer l'application ».","installIphone":"Sur iPhone (Safari)","installIphone1":"Touchez le bouton Partager.","installIphone2":"Touchez « Sur l'écran d'accueil ».","footer":"La file d'attente, sans attendre debout.","chooseCountry":"Choisissez votre pays","hero1":"Prenez votre ticket.","hero2":"Attendez où vous voulez.","heroP":"Scannez le QR code, prenez votre ticket sur votre téléphone, voyez votre place en direct et revenez quand votre tour approche.","where":"Où êtes-vous ?","country":"1 · Votre pays","city":"2 · Votre ville","typeCountry":"Tapez votre pays","typeCity":"Tapez votre ville","usePos":"Utiliser ma position","search":"Rechercher","searchPh":"Tapez le nom de l'établissement où vous souhaitez aller et récupérez votre numéro","searchHelp":"Commencez à taper : MonTour trouve automatiquement les établissements autour de {city}. Touchez le bon pour entrer.","onMonTour":"sur MonTour","places":"Établissements qui utilisent MonTour","waiting":"en attente","open":"Ouvert","closed":"Fermé","receive":"Vous recevez du public ?","receiveP":"Affichez votre QR code, vos clients prennent leur ticket tout seuls, vous appelez le suivant en un clic.","create":"Créer mon établissement","dashboard":"Ouvrir mon tableau de bord","codePh":"Code de l'établissement (ex. K7P2QX)","enter":"Entrer","chooseService":"Choisissez votre guichet","yourInfo":"Vos coordonnées","yourName":"Votre nom","whatsapp":"Votre numéro WhatsApp","waHelp":"Nom et numéro obligatoires : l'établissement vous prévient sur WhatsApp quand votre tour approche. Aucun compte à créer.","takeTicket":"Prendre mon ticket","nobodyAhead":"Personne devant vous : vous serez appelé très vite.","ahead":"personne(s) devant vous","estWait":"Attente estimée","min":"min","yourTurn":"C'est votre tour ! Présentez-vous au guichet.","served":"Vous avez été servi. Merci !","absent":"Vous avez été marqué absent. Reprenez un ticket si besoin.","current":"En cours","notYet":"Pas encore sur MonTour","notYetP":"Cet établissement n'a pas encore activé MonTour. Prenez quand même votre ticket : votre place est gardée, et vous pourrez prévenir l'établissement sur WhatsApp.","activate":"C'est mon établissement — l'activer","invite":"Copier le message d'invitation","bizName":"Nom de l'établissement","bizType":"Type","services":"Guichets (un par ligne)","pin":"Code PIN du commerce (4 chiffres minimum)","pinHelp":"Gardez-le secret : il sert à ouvrir votre tableau de bord.","createBtn":"Créer et recevoir mon QR code","created":"Votre établissement est créé !","yourCode":"Votre code","poster":"Affiche QR code à imprimer","posterP":"Scannez pour prendre votre ticket","downloadPdf":"Télécharger l'affiche en PDF","copyLink":"Copier le lien","goDash":"Aller au tableau de bord","login":"Espace commerce","loginBtn":"Ouvrir","callNext":"Appeler le suivant","nobodyWaiting":"Personne en attente","servedBtn":"Servi","absentBtn":"Absent","recall":"Rappeler","notify":"Prévenir sur WhatsApp","addWalkin":"Ajouter un client sans téléphone","add":"Ajouter","addService":"Ajouter un guichet","closeDay":"Clore la journée","statsWaiting":"En attente","statsCalled":"Appelés","statsServed":"Servis aujourd'hui","statsAbsent":"Absents","error":"Un problème technique est survenu. Réessayez dans un instant.","errCodePin":"Code ou PIN incorrect.","errSession":"Session expirée. Reconnectez-vous.","errAccess":"Accès refusé ou session expirée. Reconnectez-vous.","errAccountNotFound":"Compte introuvable. Vérifiez l'email ou le numéro, ou créez un compte.","errAccountLockedMin":"Compte verrouillé après trop d'essais. Réessayez dans {n} minute(s).","errCodeWrongLocked":"Code de sécurité incorrect. Compte verrouillé 15 minutes.","errCodeWrongAttempts":"Code de sécurité incorrect. Plus que {n} essai(s).","errAlreadyLinked":"Cet établissement est déjà lié à un autre compte.","errAccessLockedMin":"Accès verrouillé après trop d'essais. Réessayez dans {n} minute(s).","errNameShort":"Nom trop court.","errPinShort":"PIN trop court (4 chiffres minimum).","errServiceClosed":"Guichet fermé ou introuvable.","errFullNameRequired":"Votre nom complet est obligatoire.","errEmailOrPhoneRequired":"Email ou numéro de téléphone obligatoire.","errEmailInvalid":"Adresse email invalide.","errPhoneInvalid":"Numéro de téléphone invalide.","errCodeTooShort":"Code de sécurité trop court (6 caractères minimum).","errEmailExists":"Un compte existe déjà avec cet email. Connectez-vous.","errPhoneExists":"Un compte existe déjà avec ce numéro. Connectez-vous.","notFound":"Établissement introuvable. Vérifiez le code.","plans":"Formules","plansTitle":"Nos formules","plansP":"Choisissez la formule qui convient à votre établissement. Écrivez-nous sur WhatsApp, on active tout avec vous.","plansAuto":"Prix de lancement : il augmente automatiquement quand MonTour grandit, à partir de 10 établissements inscrits, puis à partir de 20.","plansTier":"Palier actuel : {n} établissement(s) inscrit(s). Les prix ci-dessous sont ceux de ce palier.","planSimple":"Simple","planPremium":"Premium","perMonthPerPerson":"/ mois par personne","launchPrice":"Prix de lancement","cameroon":"Cameroun","montreal":"Montréal","planSimple1":"1 établissement","planSimple2":"Guichets illimités","planSimple3":"Tickets par QR code","planSimple4":"Appel du suivant en un clic","planPremium1":"Plusieurs établissements","planPremium2":"Statistiques de votre file","planPremium3":"Alertes WhatsApp pour vos clients","planPremium4":"Support prioritaire","chooseWhatsApp":"Choisir sur WhatsApp","planMsg":"Bonjour, je veux la formule {plan} MonTour ({price}).","patronTitle":"Tableau de bord du patron","patronBiz":"Établissements","patronWaiting":"En attente maintenant","patronCountries":"Pays","patronList":"Tous les établissements","patronDenied":"Cette page est réservée au patron de MonTour. Connectez-vous avec le compte du patron.","patronNote":"Note honnête : les RPC actuels donnent la liste des établissements et le nombre de clients en attente maintenant. Le total des tickets du jour (servis, absents) n'est pas encore disponible côté base : il faudra une fonction de statistiques dédiée. La recherche peut aussi limiter le nombre de résultats affichés.","patronLoading":"Chargement des établissements…","patronEmpty":"Aucun établissement trouvé pour l'instant.","patronOpen":"Ouvrir","clinic":"Cliniques","school":"Écoles","office":"Bureaux","salon":"Salons","garage":"Garages","shop":"Commerces","change":"Changer","shareApp":"Partager MonTour","shareMsg":"Découvre MonTour : prends ton ticket d'attente par QR code, vois ta place en direct et reviens quand ton tour approche. Plus jamais une longue file d'attente !","shareWhatsApp":"Partager sur WhatsApp","linkCopied":"Lien copié !","reqTitle":"Prenez votre ticket de demande","reqP":"Cet établissement n'a pas encore activé MonTour. Prenez quand même votre ticket : votre place est gardée, et vous pourrez prévenir l'établissement sur WhatsApp.","reqBtn":"Prendre mon ticket de demande","reqDone":"Ticket de demande créé !","reqPlace":"Votre place est gardée chez {place}. Position : {n}.","reqSendWa":"Prévenir l'établissement sur WhatsApp","reqMsg":"Bonjour {place}, je veux prendre mon ticket ici sur MonTour. J'ai déjà pris mon ticket de demande ({label}). Activez MonTour pour appeler vos clients dans l'ordre : {url}","reqWait":"En attente d'activation","reqConverted":"L'établissement a activé MonTour ! Votre ticket est maintenant dans la file.","reqSeeTicket":"Voir mon ticket","reqPendingBiz":"Tickets de demande en attente","reqConvert":"Mettre dans la file"},
  en: {"addPhoto":"Add my photo","changePhoto":"Change my photo","removePhoto":"Remove","photoOptional":"Optional photo, if you want. It stays on your phone.","photoError":"This image could not be read. Try another photo.","intro1Title":"Welcome to MonTour","intro1P":"Never a long waiting line again. This app is for you.","introNext":"Next","introSkip":"Skip","introSkipAll":"Skip the introduction","introBack":"Back","introStart":"Get started","intro2Title":"Log in or sign up","intro2P":"Enter your details directly, with no password. They stay on your phone and will fill in your tickets automatically.","intro2Note":"🔒 No password. Your details stay on this phone.","intro3Title":"How does it work?","intro3P":"Three simple steps, and you wait wherever you want.","step1Title":"Scan the QR code","step1P":"At the clinic or business reception, scan the MonTour QR code with your phone.","step2Title":"See your place live","step2P":"Take your ticket and follow your place in the queue, without standing.","step3Title":"Get called on your turn","step3P":"When your turn approaches, MonTour warns you. Simply come to the counter.","intro4P":"Choose how you will use MonTour. You can always change later.","welcomeTitle":"Welcome to MonTour","welcomeLine1":"Welcome to","whoAreYou":"Who are you?","cabinet":"Practices","welcomeP":"Your waiting ticket, without standing in line. Take your place from your phone, follow the queue live and come back when your turn approaches.","ben1":"Your ticket in seconds, by QR code","ben2":"Your place live, without standing","ben3":"Warned when your turn approaches","iAmClient":"I am a client","iAmClientP":"I look for a place and take my ticket with my name and my number.","iAmBiz":"I am a business","iAmBizP":"I serve the public and manage my queue from my dashboard.","welcomeAgain":"See the introduction again","navHome":"Home","navSearch":"Search","navTicket":"My ticket","navBiz":"Business","secTitle":"Your data is protected","secBiz":"Your business account is protected by your personal security code. Without it, nobody can see your clients or your queue. After several wrong attempts, access locks automatically.","secClient":"Clients have no account: they only see their own ticket, never other people's, never your data.","lock":"Lock","locked":"Business area locked. Enter your PIN to reopen.","sessionExpired":"Session expired for security. Enter your PIN to continue.","pinAttempts":"Wrong PIN. {n} attempt(s) left before temporary lock.","pinLockedClient":"Too many attempts. Try again in {s} seconds.","noTicket":"You have no ticket yet. Search for a place or scan its QR code.","noBizHere":"No MonTour business in this city yet. Search for a place above, or create yours.","createBiz":"Create my business","haveBiz":"I already have a business","pinStrong":"Choose a 6-digit PIN if possible and keep it secret: it protects your data and opens your dashboard.","accountTitle":"My business account","createAccount":"Create my account","loginAccount":"Log in","fullName":"Your full name","email":"Your email address","phone":"Your phone number","emailOrPhone":"Email or phone number (at least one of the two)","identifier":"Email or phone number","securityCode":"Your security code (password)","securityCodeHelp":"At least 6 characters. Keep it secret: it protects your account and your businesses.","confirmCode":"Confirm your security code","codeMismatch":"The two codes do not match.","haveAccount":"I already have an account","noAccount":"No account yet? Create one","myBusinesses":"My businesses","helloName":"Hello {name}","logout":"Log out","lockedAccount":"Account locked for security. Enter your code to reopen.","unlock":"Unlock","linkExisting":"Link an existing business","linkP":"Already have a code and PIN? Link the business to your account.","linkBtn":"Link to my account","needAccountFirst":"First create your business account: your business will be linked to your name, email or number.","legacyAccess":"Access with code + PIN","legacyP":"Staff or older business without an account: enter with the code and PIN.","backToAccount":"← Back to my account","nameRequired":"Your name is required.","waRequired":"Your WhatsApp number is required (at least 8 digits).","noBusinessYet":"No business yet. Create the first one, it will be linked to your account.","accountCreated":"Account created. Welcome {name}!","welcomeBack":"Welcome back {name}!","install":"Install the app","downloadApp":"Download the app","installTitle":"Download MonTour","installIntro":"Install MonTour on your home screen, like a real app.","installChrome":"On Android (Chrome)","installChrome1":"Tap the ⋮ menu at the top right of Chrome.","installChrome2":"Tap “Install app”.","installIphone":"On iPhone (Safari)","installIphone1":"Tap the Share button.","installIphone2":"Tap “Add to Home Screen”.","footer":"The queue, without standing in line.","chooseCountry":"Choose your country","hero1":"Take your ticket.","hero2":"Wait wherever you want.","heroP":"Scan the QR code, take your ticket on your phone, see your place live and come back when your turn approaches.","where":"Where are you?","country":"1 · Your country","city":"2 · Your city","typeCountry":"Type your country","typeCity":"Type your city","usePos":"Use my location","search":"Search","searchPh":"Type the name of the place you want to go to and get your number","searchHelp":"Start typing: MonTour automatically finds places around {city}. Tap the right one to enter.","onMonTour":"on MonTour","places":"Places using MonTour","waiting":"waiting","open":"Open","closed":"Closed","receive":"Do you serve the public?","receiveP":"Display your QR code, your clients take their ticket themselves, you call the next one in one click.","create":"Create my business","dashboard":"Open my dashboard","codePh":"Business code (e.g. K7P2QX)","enter":"Enter","chooseService":"Choose your counter","yourInfo":"Your details","yourName":"Your name","whatsapp":"Your WhatsApp number","waHelp":"Name and number required: the business warns you on WhatsApp when your turn approaches. No account to create.","takeTicket":"Take my ticket","nobodyAhead":"Nobody ahead of you: you will be called very soon.","ahead":"person(s) ahead of you","estWait":"Estimated wait","min":"min","yourTurn":"It's your turn! Please come to the counter.","served":"You have been served. Thank you!","absent":"You were marked absent. Take a new ticket if needed.","current":"Now serving","notYet":"Not on MonTour yet","notYetP":"This place has not activated MonTour yet. Take your ticket anyway: your place is kept, and you can notify the place on WhatsApp.","activate":"It's my business — activate it","invite":"Copy the invitation message","bizName":"Business name","bizType":"Type","services":"Counters (one per line)","pin":"Business PIN (at least 4 digits)","pinHelp":"Keep it secret: it opens your dashboard.","createBtn":"Create and get my QR code","created":"Your business is created!","yourCode":"Your code","poster":"QR poster to print","posterP":"Scan to take your ticket","downloadPdf":"Download the poster as PDF","copyLink":"Copy the link","goDash":"Go to the dashboard","login":"Business area","loginBtn":"Open","callNext":"Call next","nobodyWaiting":"Nobody waiting","servedBtn":"Served","absentBtn":"Absent","recall":"Recall","notify":"Warn on WhatsApp","addWalkin":"Add a client without a phone","add":"Add","addService":"Add a counter","closeDay":"Close the day","statsWaiting":"Waiting","statsCalled":"Called","statsServed":"Served today","statsAbsent":"Absent","error":"A technical problem occurred. Please try again in a moment.","errCodePin":"Wrong code or PIN.","errSession":"Session expired. Please log in again.","errAccess":"Access denied or session expired. Please log in again.","errAccountNotFound":"Account not found. Check the email or number, or create an account.","errAccountLockedMin":"Account locked after too many attempts. Try again in {n} minute(s).","errCodeWrongLocked":"Wrong security code. Account locked for 15 minutes.","errCodeWrongAttempts":"Wrong security code. {n} attempt(s) left.","errAlreadyLinked":"This business is already linked to another account.","errAccessLockedMin":"Access locked after too many attempts. Try again in {n} minute(s).","errNameShort":"Name too short.","errPinShort":"PIN too short (at least 4 digits).","errServiceClosed":"Counter closed or not found.","errFullNameRequired":"Your full name is required.","errEmailOrPhoneRequired":"Email or phone number required.","errEmailInvalid":"Invalid email address.","errPhoneInvalid":"Invalid phone number.","errCodeTooShort":"Security code too short (at least 6 characters).","errEmailExists":"An account already exists with this email. Please log in.","errPhoneExists":"An account already exists with this number. Please log in.","notFound":"Business not found. Check the code.","plans":"Plans","plansTitle":"Our plans","plansP":"Choose the plan that fits your business. Message us on WhatsApp and we activate everything with you.","plansAuto":"Launch price: it rises automatically as MonTour grows, from 10 registered businesses, then from 20.","plansTier":"Current tier: {n} registered business(es). The prices below are this tier's prices.","planSimple":"Simple","planPremium":"Premium","perMonthPerPerson":"/ month per person","launchPrice":"Launch price","cameroon":"Cameroon","montreal":"Montreal","planSimple1":"1 business","planSimple2":"Unlimited counters","planSimple3":"QR-code tickets","planSimple4":"Call the next in one click","planPremium1":"Several businesses","planPremium2":"Queue statistics","planPremium3":"WhatsApp alerts for your clients","planPremium4":"Priority support","chooseWhatsApp":"Choose on WhatsApp","planMsg":"Hello, I want the MonTour {plan} plan ({price}).","patronTitle":"Owner dashboard","patronBiz":"Businesses","patronWaiting":"Waiting now","patronCountries":"Countries","patronList":"All businesses","patronDenied":"This page is reserved for the MonTour owner. Log in with the owner account.","patronNote":"Honest note: the current RPCs provide the business list and how many clients are waiting now. Today's ticket total (served, absent) is not available from the database yet: a dedicated statistics function is needed. Search may also cap the number of results shown.","patronLoading":"Loading businesses…","patronEmpty":"No business found yet.","patronOpen":"Open","clinic":"Clinics","school":"Schools","office":"Offices","salon":"Salons","garage":"Garages","shop":"Shops","change":"Change","shareApp":"Share MonTour","shareMsg":"Discover MonTour: take your waiting ticket by QR code, see your place live and come back when your turn approaches. Never a long waiting line again!","shareWhatsApp":"Share on WhatsApp","linkCopied":"Link copied!","reqTitle":"Take your request ticket","reqP":"This place has not activated MonTour yet. Take your ticket anyway: your place is kept, and you can notify the place on WhatsApp.","reqBtn":"Take my request ticket","reqDone":"Request ticket created!","reqPlace":"Your place is kept at {place}. Position: {n}.","reqSendWa":"Notify the place on WhatsApp","reqMsg":"Hello {place}, I want to take my ticket here on MonTour. I already took my request ticket ({label}). Activate MonTour to call your clients in order: {url}","reqWait":"Waiting for activation","reqConverted":"The place has activated MonTour! Your ticket is now in the queue.","reqSeeTicket":"See my ticket","reqPendingBiz":"Pending request tickets","reqConvert":"Put in the queue"},
};
const RTL = ["ar","ur","fa","he"];
let state = JSON.parse(localStorage.getItem("montour-state") || "{}");
let lang = state.lang || "fr";
const t = (k, vars={}) => ((I18N[lang] || I18N.fr)[k] || I18N.fr[k] || k)
  .replace(/\{(\w+)\}/g, (_, v) => vars[v] ?? "");

/* v34 : langues chargées à la demande. fr/en restent dans app.js ;
   les 27 autres vivent dans lang/<code>.js et ne sont téléchargées
   que si le pays choisi les utilise. Premier chargement allégé. */
const LANGS = ["fr", "en", "es", "de", "zh", "pt", "it", "ar", "am", "bn", "da", "el", "fi", "hi", "id", "ja", "ko", "nl", "no", "pl", "ro", "ru", "sv", "sw", "th", "tr", "uk", "ur", "vi"];
const langLoading = {};
function ensureLang(code){
  if (!code || I18N[code]) return Promise.resolve();
  if (!LANGS.includes(code)) return Promise.resolve();
  if (langLoading[code]) return langLoading[code];
  langLoading[code] = new Promise(resolve => {
    const sc = document.createElement("script");
    sc.src = "lang/" + code + ".js?v=34";
    sc.onload = () => { if (window.MONTOUR_LANG && window.MONTOUR_LANG[code]) I18N[code] = window.MONTOUR_LANG[code]; resolve(); };
    sc.onerror = () => resolve(); /* repli fr, jamais bloqué */
    document.head.appendChild(sc);
  });
  return langLoading[code];
}
function refreshLang(){ applyLang(); renderNav(); route(); }
function save(){ localStorage.setItem("montour-state", JSON.stringify(state)); }
/* Photo du client, facultative : choisie sur le téléphone, redimensionnée
   (256x256, JPEG) et gardée seulement en local, jamais envoyée au serveur. */
function clientPhoto(){
  return (typeof state.clientPhoto === "string" && state.clientPhoto.startsWith("data:image/"))
    ? state.clientPhoto : "";
}
function photoPickerHtml(id){
  const p = clientPhoto();
  return `<div class="photo-pick">
    ${p ? `<img class="photo-avatar" src="${p}" alt="">`
        : `<span class="photo-avatar photo-avatar-empty">👤</span>`}
    <div><div class="photo-actions">
      <label class="btn btn-violet btn-small" for="${id}Input">📷 ${p ? t("changePhoto") : t("addPhoto")}</label>
      ${p ? `<button class="btn btn-red btn-small" id="${id}Remove" type="button">${t("removePhoto")}</button>` : ""}
    </div><p class="muted" style="margin:8px 0 0;font-size:13.5px">${t("photoOptional")}</p></div>
    <input id="${id}Input" type="file" accept="image/*" class="hidden"></div>`;
}
function bindPhotoPicker(id, rerender){
  const input = $("#" + id + "Input"), remove = $("#" + id + "Remove");
  if (remove) remove.onclick = () => { delete state.clientPhoto; save(); rerender(); };
  if (!input) return;
  input.onchange = async () => {
    const file = input.files && input.files[0];
    if (!file) return;
    try {
      let bmp;
      try { bmp = await createImageBitmap(file, { imageOrientation: "from-image" }); }
      catch(e) { bmp = await createImageBitmap(file); }
      const size = 256, canvas = document.createElement("canvas");
      canvas.width = size; canvas.height = size;
      const side = Math.min(bmp.width, bmp.height);
      canvas.getContext("2d").drawImage(bmp,
        (bmp.width - side) / 2, (bmp.height - side) / 2, side, side, 0, 0, size, size);
      state.clientPhoto = canvas.toDataURL("image/jpeg", 0.82);
      save(); rerender();
    } catch(e) { toast(t("photoError")); }
  };
}
/* Inscription obligatoire : nom + numéro WhatsApp valides sur ce téléphone,
   ou compte commerce connecté. Le vieux drapeau "welcomed" seul ne suffit
   plus : il était posé par "Passer" sans aucune inscription. */
function isRegistered(){
  const name = String(state.clientName || "").trim();
  const wa = String(state.clientWa || "").replace(/[^0-9]/g, "");
  if (name.length >= 2 && wa.length >= 8) return true;
  try { const a = JSON.parse(localStorage.getItem("montour-account") || "null");
    return !!(a && a.token); } catch(e) { return false; }
}
function applyLang(){
  document.documentElement.lang = lang;
  document.documentElement.dir = RTL.includes(lang) ? "rtl" : "ltr";
  document.querySelectorAll("[data-i18n]").forEach(el => el.textContent = t(el.dataset.i18n));
  const c = COUNTRIES.find(x => x.code === state.countryCode);
  $("#countryBtn").textContent = c ? `${c.flag} ${c.name}` : "🌍";
}

/* Erreurs affichées : seuls les messages métier connus (traduits FR/EN/ES)
   passent ; toute erreur technique brute (Supabase/PostgREST, réseau...)
   devient un message simple dans la langue de l'interface. */
function friendlyError(e){
  const msg = String((e && e.message) || e || "").trim();
  if (!msg) return t("error");
  for (const dict of Object.values(I18N))
    if (Object.values(dict).includes(msg)) return msg;
  const rules = [
    [/^Code ou PIN incorrect\.?$/, "errCodePin"],
    [/^Session expirée\. Reconnectez-vous\.?$/, "errSession"],
    [/^Accès refusé ou session expirée\.( Reconnectez-vous\.)?$/, "errAccess"],
    [/^Compte introuvable\./, "errAccountNotFound"],
    [/^Compte verrouillé après trop d'essais\. Réessayez dans (\d+) minute/, "errAccountLockedMin"],
    [/^Code de sécurité incorrect\. Compte verrouillé/, "errCodeWrongLocked"],
    [/^Code de sécurité incorrect\. Plus que (\d+) essai/, "errCodeWrongAttempts"],
    [/^Cet établissement est déjà lié à un autre compte\.?$/, "errAlreadyLinked"],
    [/^Accès verrouillé après trop d'essais\. Réessayez dans (\d+) minute/, "errAccessLockedMin"],
    [/^Nom trop court\.?$/, "errNameShort"],
    [/^PIN trop court/, "errPinShort"],
    [/^Votre nom est obligatoire\.?$/, "nameRequired"],
    [/^Votre numéro WhatsApp est obligatoire\.?$/, "waRequired"],
    [/^Établissement introuvable\.?$/, "notFound"],
    [/^Guichet fermé ou introuvable\.?$/, "errServiceClosed"],
    [/^Votre nom complet est obligatoire\.?$/, "errFullNameRequired"],
    [/^Email ou numéro de téléphone obligatoire\.?$/, "errEmailOrPhoneRequired"],
    [/^Adresse email invalide\.?$/, "errEmailInvalid"],
    [/^Numéro de téléphone invalide\.?$/, "errPhoneInvalid"],
    [/^Code de sécurité trop court/, "errCodeTooShort"],
    [/^Un compte existe déjà avec cet email\./, "errEmailExists"],
    [/^Un compte existe déjà avec ce numéro\./, "errPhoneExists"]
  ];
  for (const [re, key] of rules) {
    const m = msg.match(re);
    if (m) return t(key, { n: m[1] ?? "" });
  }
  return t("error");
}

/* ---------- API Supabase (RPC) + OpenStreetMap ---------- */
async function rpc(fn, args){
  const r = await fetch(`${CFG.SUPABASE_URL}/rest/v1/rpc/${fn}`, {
    method:"POST",
    headers:{ "apikey":CFG.SUPABASE_ANON_KEY, "Authorization":"Bearer "+CFG.SUPABASE_ANON_KEY,
              "Content-Type":"application/json" },
    body: JSON.stringify(args || {}) });
  const data = await r.json().catch(() => null);
  if (!r.ok) throw new Error((data && (data.message || data.hint)) || t("error"));
  if (data && data.error) throw new Error(data.error);
  return data;
}
/* Tableau de bord : session compte si token (RPC *_auth), sinon code+PIN
   (RPC legacy). Chaque variante ne reçoit que ses paramètres réels. */
async function rpcAuth(fn, legacyFn, args){
  const { p_token, p_pin, ...rest } = args;
  if (p_token) return rpc(fn, { p_token, ...rest });
  return rpc(legacyFn, { p_pin, ...rest });
}
async function osmSearch(q, near){
  const p = new URLSearchParams({ q, format:"jsonv2", limit:"8", addressdetails:"1",
    "accept-language": lang });
  if (near) { p.set("viewbox", `${near.lon-0.35},${near.lat+0.3},${near.lon+0.35},${near.lat-0.3}`);
              p.set("bounded", "0"); }
  const r = await fetch("https://nominatim.openstreetmap.org/search?" + p);
  if (!r.ok) return [];
  return r.json();
}
const debounce = (fn, ms=350) => { let h; return (...a) => { clearTimeout(h); h=setTimeout(()=>fn(...a), ms); }; };


/* ---------- Session commerce (sécurité) ----------
   Le PIN n'est JAMAIS enregistré sur le téléphone : il vit seulement
   en mémoire, le temps de l'onglet ouvert. 30 min sans toucher
   l'écran = session expirée, PIN redemandé. */
let dashSession = null; // {code, pin, token, lastTouch}
let account = JSON.parse(localStorage.getItem("montour-account") || "null");
let accountLocked = false;
let accountLastTouch = Date.now();
function saveAccount(token, acc){
  const ident = String(acc.email || acc.identifier || acc.email_or_phone || "");
  account = { token, name: accName(acc),
    email: ident.includes("@") ? ident : "", phone: acc.phone || "" };
  localStorage.setItem("montour-account", JSON.stringify(account));
  accountLocked = false; accountLastTouch = Date.now();
}
function clearAccount(){
  account = null; accountLocked = false;
  localStorage.removeItem("montour-account");
}
function accountIdleExpired(){
  return account && !accountLocked &&
    (Date.now() - accountLastTouch >= SESSION_IDLE_MS);
}
const SESSION_IDLE_MS = 30 * 60 * 1000;
function openDashSession(code, pin, token){
  dashSession = { code, pin: pin || "", token: token || "", lastTouch: Date.now() };
  localStorage.setItem("montour-dash-code", code); // le code seul, jamais le PIN
}
function closeDashSession(){ dashSession = null; }
function dashSessionValid(){
  return dashSession && (Date.now() - dashSession.lastTouch < SESSION_IDLE_MS);
}
["pointerdown","keydown"].forEach(ev =>
  document.addEventListener(ev, () => {
    if (dashSession) dashSession.lastTouch = Date.now();
    accountLastTouch = Date.now();
  }, true));

/* ---------- Sélecteur de pays ---------- */
function renderCountries(filter=""){
  const f = norm(filter);
  const pinned = ["CA","CM","FR"];
  const list = [...COUNTRIES].sort((a,b) =>
    (pinned.indexOf(a.code)+99)%99 - (pinned.indexOf(b.code)+99)%99 || a.name.localeCompare(b.name));
  $("#countryList").innerHTML = list
    .filter(c => !f || norm(c.name).includes(f) || norm(c.code) === f)
    .map(c => `<button class="country-item" data-country="${c.code}">
      <span class="flag">${c.flag}</span><span><strong>${esc(c.name)}</strong>
      <span class="muted"> · ${esc(c.dial)}</span></span></button>`).join("");
  document.querySelectorAll("[data-country]").forEach(b => b.onclick = () => {
    const c = COUNTRIES.find(x => x.code === b.dataset.country);
    state.countryCode = c.code; state.country = c.name; lang = LANGS.includes(c.lang) ? c.lang : lang;
    state.lang = lang; save(); applyLang();
    $("#countryPanel").classList.add("hidden"); renderNav(); route();
    ensureLang(lang).then(refreshLang);
  });
}
$("#countryBtn").onclick = () => { renderCountries(); $("#countryPanel").classList.remove("hidden");
  $("#countrySearch").value=""; $("#countrySearch").focus(); };
$("#countryClose").onclick = () => $("#countryPanel").classList.add("hidden");
$("#countrySearch").oninput = e => renderCountries(e.target.value);

/* ---------- Téléchargement de l'application ----------
   Bouton toujours visible en haut, sauf si MonTour est déjà
   ouvert en mode standalone. Android et ordinateur : un toucher
   télécharge directement le vrai fichier MonTour.apk. iPhone/iPad :
   pas d'APK sur iOS, on garde le panneau d'étapes Safari. */
/* Lien relatif au domaine actuel : aucun nom d'hébergeur dans l'app,
   et le jour où MonTour aura son propre domaine, tout suivra tout seul. */
const APK_URL = location.origin + location.pathname.replace(/[^/]*$/, "") + "MonTour.apk";
const isStandalone = () =>
  window.matchMedia("(display-mode: standalone)").matches ||
  window.navigator.standalone === true;
const isIOS = () =>
  /iPhone|iPad|iPod/i.test(window.navigator.userAgent) ||
  (window.navigator.platform === "MacIntel" &&
   window.navigator.maxTouchPoints > 1);
function updateInstallBtn(){
  $("#installBtn").classList.toggle("hidden", isStandalone());
}
window.addEventListener("appinstalled", () => {
  $("#installPanel").classList.add("hidden");
  $("#installBtn").classList.add("hidden");
});
$("#installBtn").onclick = () => {
  if (isIOS()) {
    $("#installPanel").classList.remove("hidden");
    return;
  }
  const a = document.createElement("a");
  a.href = APK_URL;
  a.download = "MonTour.apk";
  document.body.appendChild(a);
  a.click();
  a.remove();
};
$("#installClose").onclick = () => $("#installPanel").classList.add("hidden");
$("#installPanel").onclick = e => {
  if (e.target === e.currentTarget) e.currentTarget.classList.add("hidden");
};
updateInstallBtn();
if ("serviceWorker" in navigator) navigator.serviceWorker.register("sw.js").catch(()=>{});

/* ---------- Vues ---------- */
const app = $("#app");
const TYPE_CHIPS = [["clinic","🏥","linear-gradient(135deg,#4be38a,#0b9d5c)"],["school","🎓","linear-gradient(135deg,#3fa9ff,#1450c8)"],
  ["office","🏢","linear-gradient(135deg,#b678f0,#7c3aed)"],["salon","💇","linear-gradient(135deg,#ff8ac2,#d63384)"],
  ["garage","🔧","linear-gradient(135deg,#ffb340,#f07d12)"],["shop","🛍️","linear-gradient(135deg,#3fd9ec,#0e7fa8)"]];
const TYPE_LABELS = {clinic:"Clinique",school:"École / Collège",office:"Bureau / Administration",
  salon:"Salon",garage:"Garage",shop:"Commerce",other:"Autre"};

/* Illustration d'accueil : une personne assise, détendue, téléphone en main.
   Elle montre en image « Attendez où vous voulez », sans texte en plus. */
function heroArtHtml(){
  return `<div class="hero-art" aria-hidden="true"><svg viewBox="0 0 340 180" role="presentation" focusable="false">
  <defs>
    <linearGradient id="heroSky" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#16336e"/><stop offset=".58" stop-color="#263b8f"/><stop offset="1" stop-color="#5b2a9d"/>
    </linearGradient>
    <linearGradient id="heroChair" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#8b5cf6"/><stop offset="1" stop-color="#6d28a8"/>
    </linearGradient>
    <linearGradient id="heroShirt" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#ffd23f"/><stop offset="1" stop-color="#f07d12"/>
    </linearGradient>
    <linearGradient id="heroPhone" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#bdeaff"/><stop offset="1" stop-color="#57c8f2"/>
    </linearGradient>
  </defs>
  <rect x="6" y="6" width="328" height="168" rx="30" fill="url(#heroSky)"/>
  <circle cx="292" cy="34" r="20" fill="#ffd23f" opacity=".22"/>
  <circle cx="48" cy="142" r="26" fill="#17c3d6" opacity=".16"/>
  <circle cx="112" cy="30" r="3" fill="#fff" opacity=".75"/><circle cx="226" cy="24" r="2.4" fill="#fff" opacity=".65"/>
  <circle cx="306" cy="96" r="2.6" fill="#fff" opacity=".55"/><circle cx="30" cy="88" r="2.2" fill="#fff" opacity=".5"/>
  <ellipse cx="178" cy="162" rx="112" ry="10" fill="#04102e" opacity=".38"/>
  <g transform="rotate(-8 66 52)">
    <rect x="36" y="34" width="62" height="38" rx="10" fill="#ffd23f"/>
    <path d="M78 38v30" stroke="#0a1940" stroke-width="2.4" stroke-dasharray="3 5" stroke-linecap="round" opacity=".55"/>
    <path d="M46 47h20M46 58h14" stroke="#0a1940" stroke-width="4" stroke-linecap="round"/>
    <circle cx="88" cy="53" r="5" fill="#12b76a"/>
  </g>
  <path d="M58 150c-2-18 3-30 14-40M66 150c1-16 8-27 20-34M50 150c-6-14-4-26 4-37" fill="none" stroke="#2ecc71" stroke-width="5" stroke-linecap="round"/>
  <path d="M42 148h38l-5 20H48z" fill="#c75100"/>
  <rect x="130" y="50" width="106" height="96" rx="32" fill="url(#heroChair)"/>
  <rect x="144" y="62" width="78" height="70" rx="25" fill="#fff" opacity=".13"/>
  <path d="M146 164l-7 8M222 164l7 8" stroke="#3b1470" stroke-width="7" stroke-linecap="round"/>
  <rect x="124" y="120" width="118" height="30" rx="15" fill="#7c3aed"/>
  <path d="M158 124l-24 18 30 15M202 124l25 16-29 17" fill="none" stroke="#2e4a8a" stroke-width="18" stroke-linecap="round" stroke-linejoin="round"/>
  <ellipse cx="166" cy="159" rx="15" ry="6" fill="#eef3ff"/><ellipse cx="196" cy="159" rx="15" ry="6" fill="#ffd23f"/>
  <path d="M153 86q27-13 54 0l7 42q-34 11-68 0z" fill="url(#heroShirt)"/>
  <path d="M156 92q-24 8-27 30" fill="none" stroke="#f5a623" stroke-width="15" stroke-linecap="round"/>
  <circle cx="128" cy="124" r="8" fill="#9c6642"/>
  <rect x="172" y="76" width="16" height="16" rx="6" fill="#8a5632"/>
  <circle cx="180" cy="59" r="21" fill="#9c6642"/>
  <path d="M159 57q1-22 21-22t21 22q-8-11-21-11t-21 11z" fill="#17120f"/>
  <circle cx="172" cy="60" r="2.2" fill="#17120f"/><circle cx="188" cy="60" r="2.2" fill="#17120f"/>
  <path d="M172 69q8 6 16 0" fill="none" stroke="#5c3520" stroke-width="3" stroke-linecap="round"/>
  <rect x="112" y="100" width="30" height="52" rx="15" fill="#8b5cf6"/>
  <rect x="224" y="100" width="30" height="52" rx="15" fill="#8b5cf6"/>
  <path d="M205 92q25 7 24 30" fill="none" stroke="#f5a623" stroke-width="15" stroke-linecap="round"/>
  <g transform="rotate(8 232 112)">
    <rect x="219" y="88" width="27" height="48" rx="7" fill="#0a1940" stroke="#7dd7f5" stroke-width="2"/>
    <rect x="224" y="95" width="17" height="31" rx="3" fill="url(#heroPhone)"/>
    <path d="M228 104h9M228 111h9" stroke="#0a1940" stroke-width="3" stroke-linecap="round"/>
    <circle cx="232" cy="120" r="4.5" fill="#12b76a"/>
    <path d="m230 120 1.6 1.6 3-3.2" fill="none" stroke="#fff" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/>
  </g>
  <circle cx="229" cy="124" r="8" fill="#9c6642"/>
  <path d="M254 66l-10 14 22-6z" fill="#eef3ff"/>
  <rect x="246" y="28" width="64" height="42" rx="17" fill="#eef3ff"/>
  <circle cx="278" cy="49" r="13" fill="#12b76a"/>
  <path d="m270 49 6 6 11-12" fill="none" stroke="#fff" stroke-width="4.5" stroke-linecap="round" stroke-linejoin="round"/>
  </svg></div>`;
}


/* ---------- Introduction en 4 pages (première visite) ---------- */
/* ---------- Partager MonTour : natif si possible, sinon WhatsApp + copie ---------- */
function appUrl(){ return location.origin + location.pathname; }
function shareHtml(){
  const url = appUrl();
  const wa = "https://wa.me/?text=" + encodeURIComponent(t("shareMsg") + "\n" + url);
  if (navigator.share) {
    return `<div class="share-box"><button class="btn btn-share btn-block" type="button" data-share>
      <span class="share-ic" aria-hidden="true">↗</span>${t("shareApp")}</button></div>`;
  }
  return `<div class="share-box share-fallback">
    <a class="btn btn-share" href="${wa}" target="_blank" rel="noopener">
      <span class="share-ic" aria-hidden="true">💬</span>${t("shareWhatsApp")}</a>
    <button class="btn btn-share-copy" type="button" data-share-copy>
      <span class="share-ic" aria-hidden="true">🔗</span>${t("copyLink")}</button></div>`;
}
function bindShare(){
  document.querySelectorAll("[data-share]").forEach(b => b.onclick = async () => {
    try { await navigator.share({ title: "MonTour", text: t("shareMsg"), url: appUrl() }); }
    catch(e) { /* partage annulé par la personne : rien à signaler */ }
  });
  document.querySelectorAll("[data-share-copy]").forEach(b => b.onclick = async () => {
    try { await navigator.clipboard.writeText(appUrl()); toast("✓ " + t("linkCopied")); }
    catch(e) { prompt(t("copyLink"), appUrl()); }
  });
}
function viewWelcome(){
  document.body.classList.add("intro-mode");
  let step = 1;
  let role = state.role === "biz" ? "biz" : "client";
  const finish = () => {
    if (!isRegistered()) { step = 2; render();
      toast(t("nameRequired")); return; }
    state.welcomed = true; state.role = role; save();
    location.hash = role === "biz" ? "#/commerce" : "#/";
    route();
  };
  const skipAll = () => {
    /* Seulement pour sortir de "Revoir l'introduction" quand on est
       déjà inscrit. Sans inscription, aucun passage dans l'app. */
    if (!isRegistered()) { step = 2; render(); return; }
    state.welcomed = true; save();
    location.hash = "#/"; route();
  };
  const dots = () => `<div class="intro-dots" role="tablist" aria-label="${step} / 4">
    ${[1,2,3,4].map(n => `<button type="button" class="intro-dot ${n===step?"active":""}"
      data-dot="${n}" aria-label="${n} / 4" aria-current="${n===step}"></button>`).join("")}
  </div>`;
  const top = () => {
    const c = COUNTRIES.find(x => x.code === state.countryCode);
    return `<div class="intro-top">
      ${step > 1 ? `<button id="introBack" class="intro-link" type="button">← ${t("introBack")}</button>` : "<span></span>"}
      <button id="introLang" class="intro-link" type="button">🌍 ${c ? esc(c.flag + " " + c.name) : t("chooseCountry")}</button>
      ${isRegistered() ? `<button id="introSkipAll" class="intro-link" type="button">${t("introSkipAll")}</button>` : "<span></span>"}
    </div>`; };
  const brand = () => `<div class="welcome-brand">
      <img class="welcome-logo" src="icons/icon-192.png?v=30" alt="MonTour">
      <span class="welcome-wordmark">MONTOUR</span></div>`;
  const badges = () => `<div class="welcome-badges">
      <span class="w-badge wb-green"><span class="w-badge-ic">🏥</span>${t("clinic")}</span>
      <span class="w-badge wb-violet"><span class="w-badge-ic">⚖️</span>${t("cabinet")}</span>
      <span class="w-badge wb-blue"><span class="w-badge-ic">🎓</span>${t("school")}</span>
      <span class="w-badge wb-pink"><span class="w-badge-ic">💇</span>${t("salon")}</span>
      <span class="w-badge wb-orange"><span class="w-badge-ic">🔧</span>${t("garage")}</span>
      <span class="w-badge wb-darkorange"><span class="w-badge-ic">🛍️</span>${t("shop")}</span></div>`;

  function render(){
    setNav("");
    if (step === 1) {
      app.innerHTML = `<section class="welcome intro">
        <div class="welcome-panel intro-panel intro-page-1">
          ${top()}${brand()}
          <img class="intro-hero-logo" src="icons/icon-512.png?v=30" alt="MonTour">
          <h1>${t("intro1Title")}</h1>
          <p class="welcome-p intro-lead">${t("intro1P")}</p>
          ${badges()}
          ${dots()}
          <button id="introNext" class="btn btn-gold btn-block intro-main-btn" type="button">${t("introNext")} <span class="btn-arrow">→</span></button>
          ${shareHtml()}
        </div></section>`;
    } else if (step === 2) {
      const c = COUNTRIES.find(x => x.code === state.countryCode);
      app.innerHTML = `<section class="welcome intro">
        <div class="welcome-panel intro-panel intro-page-2">
          ${top()}${brand()}
          <div class="intro-ic intro-ic-violet">👤</div>
          <h1 class="intro-title">${t("intro2Title")}</h1>
          <p class="welcome-p">${t("intro2P")}</p>
          <div class="intro-form">
            <label for="introName">${t("yourName")}</label>
            <input id="introName" class="input" value="${esc(state.clientName || "")}"
              autocomplete="name" placeholder="${t("yourName")}">
            <label for="introWa">${t("whatsapp")}</label>
            <input id="introWa" class="input" type="tel" value="${esc(state.clientWa || "")}"
              autocomplete="tel" placeholder="${esc(c ? c.wa : "+237 6 99 00 00 00")}">
            ${photoPickerHtml("introPhoto")}
            <p class="intro-note">${t("intro2Note")}</p>
          </div>
          ${dots()}
          <div class="intro-actions">
            <button id="introNext" class="btn btn-gold btn-block intro-main-btn" type="button">${t("introNext")} <span class="btn-arrow">→</span></button>
          </div>
        </div></section>`;
      $("#introNext").onclick = () => {
        const name = $("#introName").value.trim(), wa = $("#introWa").value.trim();
        if (name.length < 2) { toast(t("nameRequired")); $("#introName").focus(); return; }
        if (wa.replace(/[^0-9]/g, "").length < 8) { toast(t("waRequired")); $("#introWa").focus(); return; }
        state.clientName = name; state.clientWa = wa; save();
        step = 3; render();
      };
      bindPhotoPicker("introPhoto", () => {
        state.clientName = $("#introName").value; state.clientWa = $("#introWa").value;
        save(); render();
      });
    } else if (step === 3) {
      const steps = [
        ["📷", "intro-step-green", t("step1Title"), t("step1P")],
        ["👀", "intro-step-blue", t("step2Title"), t("step2P")],
        ["🔔", "intro-step-pink", t("step3Title"), t("step3P")]
      ];
      app.innerHTML = `<section class="welcome intro">
        <div class="welcome-panel intro-panel intro-page-3">
          ${top()}${brand()}
          <h1 class="intro-title">${t("intro3Title")}</h1>
          <p class="welcome-p">${t("intro3P")}</p>
          <div class="intro-steps">
            ${steps.map(([icon, cls, title, text], i) => `
              <div class="intro-step ${cls}">
                <span class="intro-step-num">${i + 1}</span>
                <span class="intro-step-ic">${icon}</span>
                <span><strong>${title}</strong><small>${text}</small></span>
              </div>`).join("")}
          </div>
          ${dots()}
          <button id="introNext" class="btn btn-gold btn-block intro-main-btn" type="button">${t("introNext")} <span class="btn-arrow">→</span></button>
        </div></section>`;
    } else {
      app.innerHTML = `<section class="welcome intro">
        <div class="welcome-panel intro-panel intro-page-4">
          ${top()}${brand()}
          <h1 class="intro-title">${t("whoAreYou")}</h1>
          <p class="welcome-p">${t("intro4P")}</p>
          <button id="introClient" class="choice choice-client intro-choice ${role==="client"?"selected":""}" type="button" aria-pressed="${role==="client"}">
            <span class="choice-ic">👤</span><span><strong>${t("iAmClient")}</strong>
            <small>${t("iAmClientP")}</small></span><span class="choice-arrow">${role==="client"?"✓":"→"}</span></button>
          <button id="introBiz" class="choice choice-biz intro-choice ${role==="biz"?"selected":""}" type="button" aria-pressed="${role==="biz"}">
            <span class="choice-ic">🏪</span><span><strong>${t("iAmBiz")}</strong>
            <small>${t("iAmBizP")}</small></span><span class="choice-arrow">${role==="biz"?"✓":"→"}</span></button>
          <div class="sec-card intro-sec"><h3>🔒 ${t("secTitle")}</h3>
            <p>${t("secBiz")}</p><p>${t("secClient")}</p></div>
          ${dots()}
          <button id="introStart" class="btn btn-gold btn-block intro-main-btn" type="button">🚀 ${t("introStart")} <span class="btn-arrow">→</span></button>
        </div></section>`;
      $("#introClient").onclick = () => { role = "client"; render(); };
      $("#introBiz").onclick = () => { role = "biz"; render(); };
      $("#introStart").onclick = finish;
    }
    const next = $("#introNext");
    if (next && step !== 2) next.onclick = () => { step = Math.min(4, step + 1); render(); };
    const back = $("#introBack");
    if (back) back.onclick = () => { step = Math.max(1, step - 1); render(); };
    const skipBtn = $("#introSkipAll"); if (skipBtn) skipBtn.onclick = skipAll;
    const langBtn = $("#introLang");
    if (langBtn) langBtn.onclick = () => $("#countryBtn").click();
    document.querySelectorAll("[data-dot]").forEach(d =>
      d.onclick = () => { const n = +d.dataset.dot;
        if (n > 2 && !isRegistered()) { step = 2; render(); return; }
        step = n; render(); });
    bindShare();
    window.scrollTo(0, 0);
  }
  render();
}
function securityCard(){
  return `<div class="sec-card"><h3>🔒 ${t("secTitle")}</h3>
    <p>${t("secBiz")}</p><p>${t("secClient")}</p></div>`;
}
/* ---------- Navigation du bas : icônes SVG, aucun emoji ---------- */
const NAV_ICONS = {
  home: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3.5 10.8 12 3.5l8.5 7.3"/><path d="M5.5 9.3V20a1 1 0 0 0 1 1h11a1 1 0 0 0 1-1V9.3"/><path d="M9.8 21v-5.6h4.4V21"/></svg>`,
  search: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="11" cy="11" r="6.5"/><path d="m20.5 20.5-4.6-4.6"/></svg>`,
  ticket: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3.5 9V7.5A2.5 2.5 0 0 1 6 5h12a2.5 2.5 0 0 1 2.5 2.5V9a3 3 0 0 0 0 6v1.5A2.5 2.5 0 0 1 18 19H6a2.5 2.5 0 0 1-2.5-2.5V15a3 3 0 0 0 0-6Z"/><path d="M14.5 5.5v2M14.5 11v2M14.5 16.5v2"/></svg>`,
  plans: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M7 4h10l3.5 5L12 20 3.5 9Z"/><path d="M3.5 9h17M12 20 8.5 9 12 4l3.5 5L12 20"/></svg>`,
  biz: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 10.5 5.6 4h12.8L20 10.5"/><path d="M4 10.5a2.67 2.67 0 0 0 5.33 0 2.67 2.67 0 0 0 5.34 0 2.67 2.67 0 0 0 5.33 0"/><path d="M5.5 13.6V20a1 1 0 0 0 1 1h11a1 1 0 0 0 1-1v-6.4"/><path d="M10 21v-4.2h4V21"/></svg>`
};
function setNav(active){
  document.querySelectorAll("#bottomNav [data-nav]").forEach(a => {
    const on = a.dataset.nav === active;
    a.classList.toggle("active", on);
    if (on) a.setAttribute("aria-current", "page");
    else a.removeAttribute("aria-current");
  });
}
function renderNav(){
  const nav = $("#bottomNav");
  const item = (href, key, label) =>
    `<a href="${href}" data-nav="${key}" aria-label="${label}" title="${label}"><span class="nav-ic">${NAV_ICONS[key]}</span><span class="nav-label">${label}</span></a>`;
  nav.innerHTML =
    item("#/", "home", t("navHome")) +
    item("#/recherche", "search", t("navSearch")) +
    item("#/monticket", "ticket", t("navTicket")) +
    item("#/formules", "plans", t("plans")) +
    item("#/commerce", "biz", t("navBiz"));
}

function viewSetup(prefill = {}, afterSetup = viewHome){
  app.innerHTML = `
  <section class="hero"><div class="strip"></div>
    <h1>${t("hero1")}</h1>${heroArtHtml()}<h1 class="hero-gold">${t("hero2")}</h1></section>
  <section class="card"><h2>📍 ${t("where")}</h2>
    <label>${t("country")}</label>
    <div class="search-wrap"><input id="countryInput" class="input" autocomplete="off"
      placeholder="${t("typeCountry")}" value="${esc(state.country || "")}">
      <div id="countrySug" class="suggestions hidden"></div></div>
    <label>${t("city")}</label>
    <div class="search-wrap"><input id="cityInput" class="input" autocomplete="off"
      placeholder="${t("typeCity")}" value="${esc(state.city || "")}" ${state.country ? "" : "disabled"}>
      <div id="citySug" class="suggestions hidden"></div></div>
    <button id="posBtn" class="btn btn-blue btn-block" type="button">◎ ${t("usePos")}</button>
  </section>`;
  const ci = $("#countryInput"), cs = $("#countrySug"), vi = $("#cityInput"), vs = $("#citySug");
  ci.oninput = debounce(() => {
    const f = norm(ci.value);
    const hits = COUNTRIES.filter(c => norm(c.name).includes(f)).slice(0, 8);
    cs.innerHTML = hits.map(c => `<button class="suggestion" data-c="${c.code}">
      <span style="font-size:24px">${c.flag}</span><span><strong>${esc(c.name)}</strong>
      <span class="muted">${esc(c.dial)}</span></span></button>`).join("");
    cs.classList.toggle("hidden", !hits.length);
    cs.querySelectorAll("[data-c]").forEach(b => b.onclick = () => {
      const c = COUNTRIES.find(x => x.code === b.dataset.c);
      state.countryCode = c.code; state.country = c.name; state.city = ""; state.lat = state.lon = null;
      lang = LANGS.includes(c.lang) ? c.lang : lang; state.lang = lang; save();
      ci.value = c.name; cs.classList.add("hidden"); vi.disabled = false; vi.value = ""; vi.focus();
      applyLang(); viewSetupRefreshTexts(); ensureLang(lang).then(() => applyLang());
    });
  }, 120);
  vi.oninput = debounce(async () => {
    if (vi.value.trim().length < 2) { vs.classList.add("hidden"); return; }
    const hits = await osmSearch(`${vi.value}, ${state.country || ""}`).catch(() => []);
    const cities = hits.filter(h => ["city","town","village","municipality","administrative"]
      .includes(h.type) || h.class === "place" || h.class === "boundary").slice(0, 8);
    vs.innerHTML = cities.map((h,i) => `<button class="suggestion" data-i="${i}">
      <span>📍</span><span>${esc(h.display_name.split(",").slice(0,2).join(","))}</span></button>`).join("");
    vs.classList.toggle("hidden", !cities.length);
    vs.querySelectorAll("[data-i]").forEach(b => b.onclick = () => {
      const h = cities[+b.dataset.i];
      state.city = h.display_name.split(",")[0].trim();
      state.lat = +h.lat; state.lon = +h.lon; save(); afterSetup();
    });
  });
  $("#posBtn").onclick = () => navigator.geolocation?.getCurrentPosition(async pos => {
    state.lat = pos.coords.latitude; state.lon = pos.coords.longitude;
    try {
      const r = await fetch(`https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${state.lat}&lon=${state.lon}&accept-language=${lang}`);
      const d = await r.json(), a = d.address || {};
      state.city = a.city || a.town || a.village || state.city || "";
      state.country = a.country || state.country || "";
      const c = COUNTRIES.find(x => x.code === (a.country_code || "").toUpperCase());
      if (c) { state.countryCode = c.code; if (LANGS.includes(c.lang)) { lang = c.lang; state.lang = lang; } }
    } catch(e) {}
    save(); applyLang(); ensureLang(lang).then(() => applyLang()); afterSetup();
  }, () => toast(t("error")));
  function viewSetupRefreshTexts(){ /* les libellés se rafraîchissent au prochain rendu */ }
}

function cityBadgeHtml(){
  if (!state.city) return "";
  return `<span class="badge b-blue">📍 ${esc(state.city)}${state.country ? ", " + esc(state.country) : ""}
    · <a href="#" id="changeCity" style="color:#fff">${t("change")}</a></span>`;
}

/* Page Accueil : présentation seulement — personnage, avantages,
   partage et téléchargement. Aucune barre de recherche ici :
   la recherche a sa propre page (#/recherche). */
function viewHome(){
  setNav("home");
  app.innerHTML = `
  <section class="hero"><div class="strip"></div>
    ${cityBadgeHtml()}
    <h1>${t("hero1")}</h1>${heroArtHtml()}<h1 class="hero-gold">${t("hero2")}</h1>
    <ul class="benefits">
      <li><span class="ben-ic">🎟️</span>${t("ben1")}</li>
      <li><span class="ben-ic">👀</span>${t("ben2")}</li>
      <li><span class="ben-ic">🔔</span>${t("ben3")}</li>
    </ul>
    <div class="home-actions">
      <a class="btn btn-gold btn-block" href="#/recherche">🔍 ${t("navSearch")}</a>
      ${shareHtml()}
      ${isStandalone() ? "" : `<button class="btn btn-blue btn-block" type="button" data-download>⬇ ${t("downloadApp")}</button>`}
    </div>
  </section>
  <div id="patronHomeBtn"></div>
  <section class="card plan-home"><h2>💎 ${t("plansTitle")}
      <span id="homeLaunchPrice" class="badge b-orange">🏷️ ${t("launchPrice")}</span></h2>
    <div class="plan-home-grid">
      <a class="plan-home-case" href="#/formules"><strong>${t("planSimple")}</strong>
        <span id="homeSimplePrice">${planPriceHtml(PLAN_TIERS[0], "simple")}</span></a>
      <a class="plan-home-case premium" href="#/formules"><strong>⭐ ${t("planPremium")}</strong>
        <span id="homePremiumPrice">${planPriceHtml(PLAN_TIERS[0], "premium")}</span></a>
    </div>
    <a class="btn btn-gold btn-block" href="#/formules" style="margin-top:12px">💎 ${t("plans")}</a>
  </section>
  <section class="card violet"><h2>🏪 ${t("receive")}</h2><p class="muted">${t("receiveP")}</p>
    <div style="display:flex;gap:10px;flex-wrap:wrap">
      <a class="btn btn-light" href="#/creer">${t("create")}</a>
      <a class="btn btn-outline" href="#/commerce">${t("dashboard")}</a>
    </div></section>
  <p class="center"><a href="#/bienvenue" style="color:var(--muted)">👋 ${t("welcomeAgain")}</a></p>`;
  bindShare();
  countBusinesses().then(count => {
    const tier = planTierForCount(count);
    const sp = $("#homeSimplePrice"), pp = $("#homePremiumPrice");
    if (sp) sp.textContent = planPriceHtml(tier, "simple");
    if (pp) pp.textContent = planPriceHtml(tier, "premium");
    const lp = $("#homeLaunchPrice");
    if (lp) lp.classList.toggle("hidden", tier.min !== 0);
  }).catch(() => {});
  /* Bouton patron visible dès l'accueil pour Melvin connecté :
     vérifié côté serveur, donc trouvable même si l'email local manque. */
  if (account && account.token && !accountLocked && !accountIdleExpired()) {
    const showPatron = () => { const slot = $("#patronHomeBtn");
      if (slot) slot.innerHTML =
        `<a class="btn btn-gold btn-block" href="#/patron" style="margin:12px 0">👑 ${t("patronTitle")}</a>`; };
    if (isOwnerAccount(account)) showPatron();
    else rpc("mt_account_me", { p_token: account.token }).then(r => {
      if (isOwnerAccount(r.account)) { saveAccount(account.token, r.account); showPatron(); }
    }).catch(() => {});
  }
  const dl = document.querySelector("[data-download]");
  if (dl) dl.onclick = () => $("#installBtn").click();
  const change = $("#changeCity");
  if (change) change.onclick = e => { e.preventDefault(); viewSetup({}, viewHome); };
}

/* Page Rechercher : la barre de recherche vit ici, et seulement ici. */
async function viewSearch(){
  setNav("search");
  if (!state.city) return viewSetup({}, viewSearch);
  app.innerHTML = `
  <section class="hero"><div class="strip"></div>
    ${cityBadgeHtml()}
    <h1 class="search-title">🔍 ${t("navSearch")}</h1>
    <div class="search-wrap">
      <input id="searchInput" class="input search-input" autocomplete="off" placeholder="${t("searchPh")}">
      <div id="searchSug" class="suggestions hidden"></div>
    </div>
    <div class="chips">${TYPE_CHIPS.map(([k,icon,color]) =>
      `<button class="chip" data-chip="${k}" style="background:${color}"><span class="chip-ic">${icon}</span>${t(k)}</button>`).join("")}</div>
  </section>
  <section class="card"><h2>🎟️ ${t("places")}</h2><div id="bizList"><p class="muted">…</p></div>
    <div class="search-wrap" style="margin-top:14px;display:flex;gap:8px">
      <input id="codeInput" class="input" placeholder="${t("codePh")}" style="margin:0;text-transform:uppercase">
      <button id="codeBtn" class="btn btn-blue" type="button">${t("enter")}</button>
    </div></section>`;
  $("#changeCity").onclick = e => { e.preventDefault(); viewSetup({}, viewSearch); };
  $("#codeBtn").onclick = () => { const c = $("#codeInput").value.trim().toUpperCase();
    if (c) location.hash = "#/e/" + c; };
  rpc("mt_search_businesses", { p_query: state.city }).then(list => {
    const bizList = $("#bizList");
    if (!bizList) return;
    bizList.innerHTML = list.length ? list.map(b => `
      <button class="suggestion" data-code="${esc(b.code)}" style="border:1px solid rgba(255,255,255,.14);border-radius:12px;margin:6px 0">
        <span style="font-size:22px">🏢</span><span><strong>${esc(b.name)}</strong><br>
        <span class="muted">${esc(b.type)} · 📍 ${esc(b.city)}</span></span>
        <span class="badge b-green" style="margin-left:auto">🎟️ ${t("onMonTour")}</span></button>`).join("")
      : `<div class="empty"><div class="empty-ic">🏙️</div><p>${t("noBizHere")}</p></div>`;
    bizList.querySelectorAll("[data-code]").forEach(b =>
      b.onclick = () => location.hash = "#/e/" + b.dataset.code);
  }).catch(() => { const bizList = $("#bizList");
    if (bizList) bizList.innerHTML = `<p class="muted">${t("error")}</p>`; });

  const si = $("#searchInput"), ss = $("#searchSug");
  async function doSearch(q){
    if (q.trim().length < 2) { ss.classList.add("hidden"); return; }
    const near = state.lat ? { lat: state.lat, lon: state.lon } : null;
    const [mine, places] = await Promise.all([
      rpc("mt_search_businesses", { p_query: q }).catch(() => []),
      osmSearch(`${q}, ${state.city}`, near).catch(() => []) ]);
    const mineHtml = mine.map(b => `<button class="suggestion" data-code="${esc(b.code)}">
      <span style="font-size:22px">🎟️</span><span><strong>${esc(b.name)}</strong><br>
      <span class="muted">${esc(b.type)} · 📍 ${esc(b.city)}</span></span>
      <span class="badge b-green" style="margin-left:auto">${t("onMonTour")}</span></button>`).join("");
    const placeHtml = places.slice(0, 7).map((p,i) => `<button class="suggestion" data-place="${i}">
      <span style="font-size:22px">📍</span><span><strong>${esc(p.display_name.split(",")[0])}</strong><br>
      <span class="muted">${esc(p.display_name.split(",").slice(1,3).join(","))}</span></span></button>`).join("");
    ss.innerHTML = mineHtml + placeHtml;
    ss.classList.toggle("hidden", !(mineHtml || placeHtml));
    ss.querySelectorAll("[data-code]").forEach(b =>
      b.onclick = () => location.hash = "#/e/" + b.dataset.code);
    ss.querySelectorAll("[data-place]").forEach(b => b.onclick = () => {
      const p = places[+b.dataset.place];
      sessionStorage.setItem("montour-place", JSON.stringify({
        name: p.display_name.split(",")[0].trim(),
        address: p.display_name, lat: +p.lat, lon: +p.lon, type: p.type,
        osmType: p.osm_type || "", osmId: p.osm_id || "" }));
      location.hash = "#/lieu";
    });
  }
  si.oninput = debounce(() => doSearch(si.value));
  setTimeout(() => si.focus(), 60);
  document.querySelectorAll("[data-chip]").forEach(ch =>
    ch.onclick = () => { si.value = t(ch.dataset.chip); doSearch(TYPE_LABELS[ch.dataset.chip]); si.focus(); });
}

function placeKey(p){
  if (p.osmType && p.osmId) return `osm:${p.osmType}:${p.osmId}`;
  return "name:" + norm(p.name || "") + "|" + norm(state.city || "");
}
function viewPlace(){
  const p = JSON.parse(sessionStorage.getItem("montour-place") || "{}");
  const c = COUNTRIES.find(x => x.code === state.countryCode);
  sessionStorage.setItem("montour-prefill", JSON.stringify({ name: p.name || "" }));
  app.innerHTML = `<section class="card" style="margin-top:26px">
    <span class="badge b-orange">${t("notYet")}</span>
    <h2 style="margin-top:10px">📍 ${esc(p.name || "")}</h2>
    <p class="muted">${esc(p.address || "")}</p>
    <h3>🎟️ ${t("reqTitle")}</h3>
    <p>${t("reqP")}</p>
    <label>${t("yourName")}</label>
    <input id="reqName" class="input" value="${esc(state.clientName || "")}" autocomplete="name" required>
    <label>${t("whatsapp")}</label>
    <input id="reqWa" class="input" type="tel" placeholder="${esc(c ? c.wa : "")}"
      value="${esc(state.clientWa || "")}" autocomplete="tel" required>
    <p class="muted">${t("waHelp")}</p>
    <button id="reqBtn" class="btn btn-gold btn-block" type="button">🎟️ ${t("reqBtn")}</button>
    <a class="btn btn-blue btn-block" href="#/creer" style="margin-top:10px">${t("activate")}</a>
  </section>`;
  $("#reqBtn").onclick = async () => {
    const name = $("#reqName").value.trim(), wa = $("#reqWa").value.trim();
    if (name.length < 2) { toast(t("nameRequired")); $("#reqName").focus(); return; }
    if (wa.replace(/[^0-9]/g, "").length < 8) {
      toast(t("waRequired")); $("#reqWa").focus(); return; }
    state.clientName = name; state.clientWa = wa; save();
    $("#reqBtn").disabled = true;
    let req = null;
    try {
      req = await rpc("mt_request_ticket", {
        p_place_key: placeKey(p), p_place_name: p.name || "",
        p_address: p.address || "", p_city: state.city || "",
        p_country: state.country || "",
        p_lat: (typeof p.lat === "number" ? p.lat : null),
        p_lon: (typeof p.lon === "number" ? p.lon : null),
        p_client_name: name, p_whatsapp: wa });
    } catch(e) { req = null; }
    if (!req || !req.secret) {
      /* Secours local si la fonction serveur n'est pas encore installée :
         le ticket de demande existe sur ce téléphone, avec son message
         WhatsApp prêt à envoyer. Il deviendra partagé dès que la
         migration SQL sera appliquée côté Supabase. */
      req = { label: "D001", position: 1, place_name: p.name || "",
        status: "pending", local: true,
        secret: (crypto.randomUUID ? crypto.randomUUID()
          : "00000000-0000-4000-8000-" + String(Date.now()).padStart(12, "0")) };
    }
    req.place = p; req.client_name = name;
    localStorage.setItem("montour-request", JSON.stringify(req));
    location.hash = "#/demande/" + req.secret;
  };
}

async function viewRequest(secret){
  setNav("ticket");
  let req = null;
  try { req = JSON.parse(localStorage.getItem("montour-request") || "null"); } catch(e) {}
  if (!req || req.secret !== secret) req = { secret };
  try {
    const live = await rpc("mt_request_status", { p_secret: secret });
    if (live) { req = Object.assign({}, req, live);
      localStorage.setItem("montour-request", JSON.stringify(req)); }
  } catch(e) { /* hors ligne ou fonction pas encore installée : copie locale */ }
  const place = req.place_name || (req.place && req.place.name) || "";
  const label = req.label || "D001";
  const msg = t("reqMsg", { place, label,
    url: location.origin + location.pathname + "#/creer" });
  const converted = req.status === "converted" && req.ticket_secret;
  app.innerHTML = `<section class="card center" style="margin-top:26px">
    <div class="empty-ic">🎟️</div>
    <h2>${converted ? t("reqConverted") : t("reqDone")}</h2>
    <p style="font-size:34px;font-weight:800;margin:8px 0">${esc(converted ? (req.ticket_label || label) : label)}</p>
    ${converted ? "" : `<p>${t("reqPlace", { place: esc(place), n: req.position || 1 })}</p>`}
    ${converted
      ? `<a class="btn btn-gold btn-block" href="#/ticket/${esc(req.ticket_secret)}">🎟️ ${t("reqSeeTicket")}</a>`
      : `<span class="badge b-orange">${t("reqWait")}</span>
         <a class="btn btn-green btn-block" style="margin-top:14px" target="_blank" rel="noopener"
           href="https://wa.me/?text=${encodeURIComponent(msg)}">💬 ${t("reqSendWa")}</a>
         <button id="reqCopy" class="btn btn-blue btn-block" type="button" style="margin-top:10px">${t("invite")}</button>`}
  </section>`;
  const copy = $("#reqCopy");
  if (copy) copy.onclick = async () => {
    try { await navigator.clipboard.writeText(msg); toast("✓"); }
    catch(e) { prompt("", msg); } };
}

async function viewBusiness(code){
  app.innerHTML = `<section class="card" style="margin-top:26px"><p class="muted">…</p></section>`;
  let biz;
  try { biz = await rpc("mt_business_by_code", { p_code: code }); }
  catch(e) { biz = null; }
  if (!biz) { app.innerHTML = `<section class="card" style="margin-top:26px">
    <h2>${t("notFound")}</h2><a class="btn btn-blue" href="./">MonTour</a></section>`; return; }
  const c = COUNTRIES.find(x => x.code === state.countryCode);
  const services = bizServices(biz);
  let selected = (services.find(s => svcOpen(s)) || services[0] || {}).id;
  function render(){
    app.innerHTML = `
    <section class="card" style="margin-top:26px">
      <span class="badge b-blue">${esc(biz.code)}</span>
      <h2 style="margin-top:8px">${esc(biz.name)}</h2>
      <p class="muted">${esc(biz.type)} · 📍 ${esc(biz.city)}${biz.country ? ", " + esc(biz.country) : ""}</p>
      <h3>1 · ${t("chooseService")}</h3>
      ${services.map(s => `<div class="service ${s.id===selected?"selected":""}" data-service="${s.id}"
          style="cursor:pointer">
        <strong>${esc(s.name)}</strong>
        <span class="badge ${svcOpen(s)?"b-green":"b-red"}" style="float:right">${svcOpen(s)?t("open"):t("closed")}</span>
        <div class="muted">👥 ${svcWaiting(s)} ${t("waiting")}${s.current ? ` · ${t("current")} : ${esc(s.current)}` : ""}
          · ⏱ ~${svcMinutes(s)} ${t("min")}/personne</div></div>`).join("")}
      <h3>2 · ${t("yourInfo")}</h3>
      <label>${t("yourName")}</label>
      <input id="clientName" class="input" value="${esc(state.clientName || "")}" autocomplete="name" required>
      <label>${t("whatsapp")}</label>
      <input id="clientWa" class="input" type="tel" placeholder="${esc(c ? c.wa : "")}"
        value="${esc(state.clientWa || "")}" autocomplete="tel" required>
      <p class="muted">${t("waHelp")}</p>
      <button id="takeBtn" class="btn btn-gold btn-block" type="button">🎟️ ${t("takeTicket")}</button>
    </section>`;
    document.querySelectorAll("[data-service]").forEach(el =>
      el.onclick = () => { selected = el.dataset.service; render(); });
    $("#takeBtn").onclick = async () => {
      const name = $("#clientName").value.trim(), wa = $("#clientWa").value.trim();
      if (name.length < 2) { toast(t("nameRequired")); $("#clientName").focus(); return; }
      if (wa.replace(/[^0-9]/g, "").length < 8) {
        toast(t("waRequired")); $("#clientWa").focus(); return; }
      state.clientName = name; state.clientWa = wa; save();
      $("#takeBtn").disabled = true;
      try {
        const r = await rpc("mt_take_ticket",
          { p_code: biz.code, p_service_id: selected, p_client_name: name, p_whatsapp: wa });
        localStorage.setItem("montour-ticket", r.secret);
        location.hash = "#/ticket/" + r.secret;
      } catch(e) { toast(friendlyError(e)); $("#takeBtn").disabled = false; }
    };
  }
  render();
}

let ticketTimer = null;
async function viewTicket(secret){
  setNav("ticket");
  clearInterval(ticketTimer);
  async function refresh(){
    let s;
    try { s = await rpc("mt_ticket_status", { p_secret: secret }); }
    catch(e) { s = null; }
    if (!s) { app.innerHTML = `<section class="card" style="margin-top:26px"><h2>${t("notFound")}</h2></section>`;
      clearInterval(ticketTimer); return; }
    const ahead = Math.max(0, numOr(pick(s, ["ahead","people_ahead","peopleAhead","position"]), 0));
    const statusHtml = s.status === "called"
      ? `<span class="badge b-green" style="font-size:16px;padding:8px 16px">🔔 ${t("yourTurn")}</span>`
      : s.status === "served" ? `<p><strong>${t("served")}</strong></p>`
      : s.status === "absent" ? `<p><strong>${t("absent")}</strong></p>`
      : ahead === 0 ? `<p><strong>${t("nobodyAhead")}</strong></p>`
      : `<p><strong>${ahead}</strong> ${t("ahead")} · ${t("estWait")} : ~${ahead * svcMinutes(s)} ${t("min")}</p>`;
    if (s.status === "called" && navigator.vibrate) navigator.vibrate([200,100,200]);
    app.innerHTML = `<section class="card center" style="margin-top:26px">
      <p class="muted">${esc(pick(s,["business","business_name","businessName"]) || "")} · ${esc(pick(s,["service","service_name","serviceName"]) || "")}</p>
      <div class="ticket-big">${esc(s.label)}</div>
      ${s.current && s.status === "waiting" ? `<p class="muted">${t("current")} : <strong>${esc(s.current)}</strong></p>` : ""}
      ${statusHtml}
      <p class="muted">${clientPhoto() ? `<img class="avatar-inline" src="${clientPhoto()}" alt=""> ` : ""}${esc(pick(s,["client_name","clientName","name"]) || "")}</p></section>`;
    if (["served","absent"].includes(s.status)) clearInterval(ticketTimer);
  }
  await refresh();
  ticketTimer = setInterval(refresh, 5000);
}


/* ---------- Compte commerce ---------- */
function viewAccount(msg, mode){
  mode = mode || "login";
  const c = COUNTRIES.find(x => x.code === state.countryCode);
  const isReg = mode === "register";
  app.innerHTML = `<section class="card" style="margin-top:26px">
    <h2>🏪 ${t("accountTitle")}</h2>
    ${msg ? `<p class="lock-msg">🔒 ${esc(msg)}</p>` : ""}
    <div class="tabs">
      <button id="tabLogin" class="tab ${isReg ? "" : "active"}" type="button">${t("loginAccount")}</button>
      <button id="tabRegister" class="tab ${isReg ? "active" : ""}" type="button">${t("createAccount")}</button>
    </div>
    ${isReg ? `
    <label>${t("fullName")} *</label>
    <input id="accName" class="input" autocomplete="name" required>
    <p class="muted" style="margin:2px 0 8px">${t("emailOrPhone")}</p>
    <label>${t("email")}</label>
    <input id="accEmail" class="input" type="email" autocomplete="email" placeholder="vous@exemple.com">
    <label>${t("phone")}</label>
    <input id="accPhone" class="input" type="tel" autocomplete="tel"
      placeholder="${esc(c ? c.wa : "")}">
    <label>${t("securityCode")} *</label>
    <input id="accPass" class="input" type="password" autocomplete="new-password">
    <label>${t("confirmCode")} *</label>
    <input id="accPass2" class="input" type="password" autocomplete="new-password">
    <p class="muted">🔒 ${t("securityCodeHelp")}</p>
    <button id="accBtn" class="btn btn-gold btn-block" type="button">✓ ${t("createAccount")}</button>`
    : `
    <label>${t("identifier")} *</label>
    <input id="accIdent" class="input" autocomplete="username"
      value="${esc(account ? (account.email || account.phone || "") : "")}">
    <label>${t("securityCode")} *</label>
    <input id="accPass" class="input" type="password" autocomplete="current-password">
    <button id="accBtn" class="btn btn-gold btn-block" type="button">🔓 ${t("loginAccount")}</button>`}
    <p class="center" style="margin-top:14px">
      <a href="#" id="legacyLink">🔑 ${t("legacyAccess")}</a></p>
    <p class="muted center">${t("legacyP")}</p>
    <p class="center" style="margin-top:14px"><a href="#/formules" style="font-weight:800">💎 ${t("plans")}</a></p>
    ${securityCard()}
  </section>`;
  setNav("biz");
  $("#tabLogin").onclick = () => viewAccount(msg, "login");
  $("#tabRegister").onclick = () => viewAccount(msg, "register");
  $("#legacyLink").onclick = e => { e.preventDefault(); viewCommerceLogin(); };
  $("#accBtn").onclick = async () => {
    const btn = $("#accBtn"); btn.disabled = true;
    try {
      let r;
      if (isReg) {
        if ($("#accPass").value !== $("#accPass2").value)
          throw new Error(t("codeMismatch"));
        r = await rpc("mt_account_register", {
          p_full_name: $("#accName").value.trim(),
          p_identifier: $("#accEmail").value.trim() || $("#accPhone").value.trim(),
          p_password: $("#accPass").value });
        saveAccount(r.token, r.account);
        toast(t("accountCreated", { name: accName(r.account) }));
      } else {
        r = await rpc("mt_account_login", {
          p_identifier: $("#accIdent").value.trim(),
          p_password: $("#accPass").value });
        saveAccount(r.token, r.account);
        toast(t("welcomeBack", { name: accName(r.account) }));
      }
      viewAccountHome(r.account);
    } catch(e) { toast(friendlyError(e)); btn.disabled = false; }
  };
}
function viewAccountHome(acc){
  const businesses = acc.businesses || [];
  app.innerHTML = `<section class="card" style="margin-top:26px">
    <h2>👋 ${t("helloName", { name: esc(accName(acc)) })}</h2>
    <p class="muted">${esc(acc.email || "")}${acc.email && acc.phone ? " · " : ""}${esc(acc.phone || "")}</p>
    ${isOwnerAccount(acc) ? `<a class="btn btn-gold btn-block" href="#/patron" style="margin:10px 0">👑 ${t("patronTitle")}</a>` : ""}
    <a class="btn btn-blue btn-block" href="#/formules" style="margin:10px 0">💎 ${t("plans")}</a>
    ${photoPickerHtml("accPhoto")}
    <h3>${t("myBusinesses")}</h3>
    ${businesses.length ? businesses.map(b => `
      <button class="suggestion" data-open-biz="${esc(b.code)}"
        style="border:1px solid rgba(255,255,255,.14);border-radius:12px;margin:6px 0">
        <span style="font-size:22px">🏪</span>
        <span><strong>${esc(b.name)}</strong><br>
        <span class="muted">${esc(b.type)} · 📍 ${esc(b.city)} · ${esc(b.code)}</span></span>
        <span class="badge b-green" style="margin-left:auto">${t("dashboard")}</span></button>`).join("")
      : `<div class="empty"><div class="empty-ic">🏪</div><p>${t("noBusinessYet")}</p></div>`}
    <a class="btn btn-gold btn-block" href="#/creer" style="margin-top:12px">+ ${t("createBiz")}</a>
    <div style="display:flex;gap:10px;flex-wrap:wrap;margin-top:12px">
      <button id="lockAccBtn" class="btn btn-orange btn-small" type="button">🔒 ${t("lock")}</button>
      <button id="logoutBtn" class="btn btn-red btn-small" type="button">${t("logout")}</button>
    </div>
  </section>
  <section class="card">
    <h2>🔗 ${t("linkExisting")}</h2><p class="muted">${t("linkP")}</p>
    <label>${t("yourCode")}</label>
    <input id="linkCode" class="input" style="text-transform:uppercase">
    <label>${t("pin")}</label>
    <input id="linkPin" class="input" type="password" inputmode="numeric">
    <button id="linkBtn" class="btn btn-blue btn-block" type="button">${t("linkBtn")}</button>
  </section>
  <section class="card center">
    <a class="btn btn-blue btn-block" href="#/formules">💎 ${t("plans")}</a>
    ${isOwnerAccount(acc) ? `<a class="btn btn-gold btn-block" href="#/patron" style="margin-top:10px">👑 ${t("patronTitle")}</a>` : ""}
  </section>
  ${securityCard()}`;
  setNav("biz");
  bindPhotoPicker("accPhoto", () => viewAccountHome(acc));
  document.querySelectorAll("[data-open-biz]").forEach(b => b.onclick = () => {
    openDashSession(b.dataset.openBiz, "", account.token);
    viewDashboard(b.dataset.openBiz, "", null, account.token);
  });
  $("#lockAccBtn").onclick = () => { accountLocked = true; closeDashSession();
    viewAccount(t("lockedAccount"), "login"); };
  $("#logoutBtn").onclick = async () => {
    try { await rpc("mt_account_logout", { p_token: account.token }); } catch(e) {}
    clearAccount(); closeDashSession(); viewAccount(null, "login");
  };
  $("#linkBtn").onclick = async () => {
    const btn = $("#linkBtn"); btn.disabled = true;
    try {
      const r = await rpc("mt_link_business", { p_token: account.token,
        p_code: $("#linkCode").value.trim().toUpperCase(),
        p_pin: $("#linkPin").value });
      toast("✓"); viewAccountHome(r.account);
    } catch(e) { toast(friendlyError(e)); btn.disabled = false; }
  };
}
async function viewCommerceEntry(){
  setNav("biz");
  if (account && accountLocked) return viewAccount(t("lockedAccount"), "login");
  if (accountIdleExpired()) { accountLocked = true; closeDashSession();
    return viewAccount(t("lockedAccount"), "login"); }
  if (!account) return viewAccount(null, "login");
  app.innerHTML = `<section class="card" style="margin-top:26px"><p class="muted">…</p></section>`;
  try {
    const r = await rpc("mt_account_me", { p_token: account.token });
    saveAccount(account.token, r.account);
    viewAccountHome(r.account);
  } catch(e) {
    clearAccount();
    viewAccount(friendlyError(e), "login");
  }
}

function viewCreate(){
  const pre = JSON.parse(sessionStorage.getItem("montour-prefill") || "{}");
  const c = COUNTRIES.find(x => x.code === state.countryCode);
  app.innerHTML = `<section class="card" style="margin-top:26px">
    <h2>🏪 ${t("create")}</h2>
    <label>${t("bizName")}</label>
    <input id="bizName" class="input" value="${esc(pre.name || "")}">
    <label>${t("bizType")}</label>
    <select id="bizType" class="input">${Object.values(TYPE_LABELS)
      .map(v => `<option>${esc(v)}</option>`).join("")}</select>
    <label>${t("country")}</label>
    <input id="bizCountry" class="input" value="${esc(state.country || "")}">
    <label>${t("city")}</label>
    <input id="bizCity" class="input" value="${esc(state.city || "")}">
    <label>${t("whatsapp")}</label>
    <input id="bizWa" class="input" type="tel" placeholder="${esc(c ? c.wa : "")}">
    <label>${t("services")}</label>
    <textarea id="bizServices" class="input" rows="3">Accueil</textarea>
    <label>${t("pin")}</label>
    <input id="bizPin" class="input" type="password" inputmode="numeric" autocomplete="new-password">
    <p class="muted">🔒 ${t("pinStrong")}</p>
    <button id="createBtn" class="btn btn-gold btn-block" type="button">${t("createBtn")}</button>
  </section>`;
  $("#createBtn").onclick = async () => {
    const services = $("#bizServices").value.split("\n").map(s => s.trim()).filter(Boolean)
      .map(name => ({ name, avg_minutes: 10 }));
    $("#createBtn").disabled = true;
    try {
      const r = await rpc("mt_create_business_for_account", {
        p_token: account.token,
        p_name: $("#bizName").value.trim(), p_type: $("#bizType").value,
        p_city: $("#bizCity").value.trim(), p_country: $("#bizCountry").value.trim(),
        p_whatsapp: $("#bizWa").value.trim(), p_pin: $("#bizPin").value,
        p_services: services });
      openDashSession(r.code, $("#bizPin").value, account.token);
      viewCreated(r.code, $("#bizName").value.trim());
    } catch(e) { toast(friendlyError(e)); $("#createBtn").disabled = false; }
  };
}

function businessLink(code){ return `${location.origin}${location.pathname}#/e/${code}`; }
let qrLibLoading = false;
function qrDataUrl(text){
  if (typeof qrcode === "undefined") {
    // La librairie QR charge en arrière-plan (async) pour ne jamais bloquer
    // l'ouverture de MonTour sur une connexion lente. On la recharge si
    // besoin et on réaffiche l'affiche dès qu'elle arrive.
    if (!qrLibLoading) {
      qrLibLoading = true;
      const sc = document.createElement("script");
      sc.src = "https://cdn.jsdelivr.net/npm/qrcode-generator@1.4.4/qrcode.min.js";
      sc.onload = () => { qrLibLoading = false; if (document.querySelector("#poster")) route(); };
      sc.onerror = () => { qrLibLoading = false; };
      document.head.appendChild(sc);
    }
    return "data:image/svg+xml," + encodeURIComponent(
      '<svg xmlns="http://www.w3.org/2000/svg" width="260" height="260">' +
      '<rect width="260" height="260" fill="#eef2ff"/>' +
      '<text x="130" y="135" font-family="sans-serif" font-size="18" fill="#0a1940" text-anchor="middle">QR code…</text></svg>');
  }
  const qr = qrcode(0, "M"); qr.addData(text); qr.make();
  return qr.createDataURL(10, 16);
}
function viewCreated(code, name){
  const link = businessLink(code);
  app.innerHTML = `<section class="card center" style="margin-top:26px">
    <h2>🎉 ${t("created")}</h2>
    <p class="muted">${t("yourCode")}</p><div class="code-big">${esc(code)}</div>
    <div class="qr-box" id="poster">
      <h2>MonTour</h2><p><strong>${esc(name)}</strong></p>
      <img alt="QR code" src="${qrDataUrl(link)}">
      <p>${t("posterP")}</p>
      <p><strong>${esc(code)}</strong></p>
    </div>
    <div style="display:grid;gap:10px;margin-top:14px" class="no-print">
      <button id="pdfBtn" class="btn btn-gold btn-block" type="button">⬇ ${t("downloadPdf")}</button>
      <button id="copyBtn" class="btn btn-blue btn-block" type="button">${t("copyLink")}</button>
      <a class="btn btn-green btn-block" href="#/commerce">${t("goDash")}</a>
    </div></section>`;
  $("#copyBtn").onclick = async () => {
    try { await navigator.clipboard.writeText(link); toast("✓ " + t("linkCopied")); }
    catch(e) { prompt("", link); } };
  $("#pdfBtn").onclick = () => downloadPosterPdf(code, name, link);
}
function saveBlobOutside(blob, fileName){
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url; a.download = fileName;
  a.target = "_blank"; a.rel = "noopener";
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60000);
}
function downloadPosterPdf(code, name, link){
  // PDF A4 minimal, QR en image JPEG intégrée (canvas → JPEG → XObject).
  const img = new Image();
  img.onload = () => {
    const cv = document.createElement("canvas"); cv.width = cv.height = 720;
    const ctx = cv.getContext("2d");
    ctx.fillStyle = "#ffffff"; ctx.fillRect(0,0,720,720);
    ctx.drawImage(img, 0, 0, 720, 720);
    const jpeg = atob(cv.toDataURL("image/jpeg", .92).split(",")[1]);
    const escPdf = s => s.replace(/\\/g,"\\\\").replace(/\(/g,"\\(").replace(/\)/g,"\\)")
      .replace(/[^\x20-\x7e]/g, "?");
    const content = `BT /F1 34 Tf 170 790 Td (MonTour) Tj ET
BT /F1 22 Tf 90 745 Td (${escPdf(name)}) Tj ET
q 420 0 0 420 88 290 cm /Im1 Do Q
BT /F1 18 Tf 110 250 Td (${escPdf(t("posterP"))}) Tj ET
BT /F1 30 Tf 235 200 Td (${escPdf(code)}) Tj ET
`;
    const objs = [];
    objs[1] = "<< /Type /Catalog /Pages 2 0 R >>";
    objs[2] = "<< /Type /Pages /Kids [3 0 R] /Count 1 >>";
    objs[3] = "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] " +
      "/Resources << /Font << /F1 4 0 R >> /XObject << /Im1 5 0 R >> >> /Contents 6 0 R >>";
    objs[4] = "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold >>";
    let pdf = "%PDF-1.4\n"; const offsets = [0];
    const addObj = (n, body) => { offsets[n] = pdf.length; pdf += `${n} 0 obj\n${body}\nendobj\n`; };
    addObj(1, objs[1]); addObj(2, objs[2]); addObj(3, objs[3]); addObj(4, objs[4]);
    offsets[5] = pdf.length;
    pdf += `5 0 obj\n<< /Type /XObject /Subtype /Image /Width 720 /Height 720 ` +
      `/ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${jpeg.length} >>\nstream\n`;
    const head = new TextEncoder().encode(pdf);
    const mid = new Uint8Array(jpeg.length);
    for (let i=0;i<jpeg.length;i++) mid[i] = jpeg.charCodeAt(i);
    let tail = "\nendstream\nendobj\n";
    const contentOffset = head.length + mid.length + tail.length;
    tail += `6 0 obj\n<< /Length ${content.length} >>\nstream\n${content}\nendstream\nendobj\n`;
    const xrefPos = head.length + mid.length + tail.length;
    tail += "xref\n0 7\n0000000000 65535 f \n";
    const all = [0, offsets[1], offsets[2], offsets[3], offsets[4], offsets[5], contentOffset];
    for (let i=1;i<7;i++) tail += String(all[i]).padStart(10,"0") + " 00000 n \n";
    tail += `trailer\n<< /Size 7 /Root 1 0 R >>\nstartxref\n${xrefPos}\n%%EOF`;
    const blob = new Blob([head, mid, new TextEncoder().encode(tail)], { type:"application/pdf" });
    const fileName = `montour-affiche-${code}.pdf`;
    /* Sortir de l'application : sur téléphone, on remet le vrai fichier PDF
       au système (partage Android/iOS) pour l'enregistrer dans Mes fichiers,
       Drive ou l'envoyer. Un simple lien blob reste piégé dans l'app
       installée et s'ouvre en visionneuse interne. */
    const file = new File([blob], fileName, { type:"application/pdf" });
    const isTouch = window.matchMedia && window.matchMedia("(pointer: coarse)").matches;
    if (isTouch && navigator.share && navigator.canShare && navigator.canShare({ files:[file] })) {
      navigator.share({ files:[file], title:"MonTour" }).catch(err => {
        if (err && err.name === "AbortError") return; // annulé par l'utilisateur
        saveBlobOutside(blob, fileName);
      });
      return;
    }
    saveBlobOutside(blob, fileName);
  };
  img.src = qrDataUrl(link);
}

let dashTimer = null;
function viewCommerceLogin(msg){
  const savedCode = localStorage.getItem("montour-dash-code") || "";
  const lockUntil = +(localStorage.getItem("montour-pin-lock") || 0);
  app.innerHTML = `<section class="card" style="margin-top:26px">
    <h2>🏪 ${t("login")}</h2>
    ${msg ? `<p class="lock-msg">🔒 ${esc(msg)}</p>` : ""}
    <label>${t("yourCode")}</label>
    <input id="dashCode" class="input" style="text-transform:uppercase" value="${esc(savedCode)}"
      autocomplete="off">
    <label>${t("pin")}</label>
    <input id="dashPin" class="input" type="password" inputmode="numeric"
      autocomplete="current-password" placeholder="••••••">
    <button id="dashBtn" class="btn btn-gold btn-block" type="button">🔓 ${t("loginBtn")}</button>
    <p class="center" style="margin-top:14px"><a href="#/commerce">${t("backToAccount")}</a></p>
    ${securityCard()}
  </section>`;
  setNav("biz");
  const btn = $("#dashBtn");
  function applyLock(){
    const left = Math.ceil((+(localStorage.getItem("montour-pin-lock") || 0) - Date.now()) / 1000);
    if (left > 0) { btn.disabled = true;
      btn.textContent = "🔒 " + t("pinLockedClient", { s: left });
      setTimeout(applyLock, 1000);
    } else if (btn.disabled) { btn.disabled = false; btn.textContent = "🔓 " + t("loginBtn"); }
  }
  applyLock();
  btn.onclick = async () => {
    const code = $("#dashCode").value.trim().toUpperCase(), pin = $("#dashPin").value;
    if (!code || !pin) return;
    btn.disabled = true;
    try {
      const d = await rpcAuth("mt_dashboard_auth", "mt_dashboard",
        { p_code: code, p_pin: pin, p_token: "" });
      localStorage.removeItem("montour-pin-fails");
      localStorage.removeItem("montour-pin-lock");
      openDashSession(code, pin);
      viewDashboard(code, pin, d);
    } catch(e) {
      const fails = (+(localStorage.getItem("montour-pin-fails") || 0)) + 1;
      localStorage.setItem("montour-pin-fails", fails);
      if (fails >= 5) {
        localStorage.setItem("montour-pin-lock", Date.now() + 60000);
        localStorage.setItem("montour-pin-fails", 0);
      }
      toast(fails >= 5 ? t("pinLockedClient", { s: 60 })
                       : friendlyError(e));
      $("#dashPin").value = "";
      btn.disabled = false; applyLock();
    }
  };
}
async function viewDashboard(code, pin, preloaded, token){
  clearInterval(dashTimer);
  async function load(action){
    if (!dashSessionValid() || accountIdleExpired()) {
      clearInterval(dashTimer); closeDashSession();
      if (token) { accountLocked = true; viewAccount(t("lockedAccount"), "login"); }
      else viewCommerceLogin(t("sessionExpired"));
      return; }
    try {
      if (action) await action();
      let d = await rpcAuth("mt_dashboard_auth", "mt_dashboard",
        { p_code: code, p_pin: pin || "", p_token: token || "" });
      d = await withServices(d);
      render(d);
    } catch(e) { toast(friendlyError(e)); clearInterval(dashTimer);
      closeDashSession();
      if (token) { clearAccount(); viewAccount(friendlyError(e), "login"); }
      else viewCommerceLogin(); }
  }
  async function withServices(d){
    d = (d && typeof d === "object") ? d : {};
    const biz = d.business || d;
    let services = Array.isArray(d.services) && d.services.length ? d.services : bizServices(biz);
    /* mt_business_by_code renvoie des compteurs fiables (waiting, isOpen,
       avgMinutes) : on les fusionne toujours, même si le dashboard a déjà
       ses guichets, pour ne jamais afficher « Personne en attente » à tort. */
    try {
      const pub = await rpc("mt_business_by_code", { p_code: code });
      if (pub && Array.isArray(pub.services) && pub.services.length) {
        if (!services.length) services = pub.services;
        else services = services.map(s => {
          const p = pub.services.find(x => x.id === s.id) || {};
          return Object.assign({}, p, s, {
            waiting: Math.max(svcWaiting(s), svcWaiting(p)),
            isOpen: pick(s, ["isOpen","is_open"]) !== undefined ? svcOpen(s) : svcOpen(p),
            avgMinutes: svcMinutes(s) !== 10 ? svcMinutes(s) : svcMinutes(p)
          });
        });
        d.business = Object.assign({}, pub, biz, { services });
        return d;
      }
    } catch(e) {}
    if (services.length && !bizServices(biz).length)
      d.business = Object.assign({}, biz, { services });
    return d;
  }
  function render(d){
    const biz = d.business || d;
    const services = Array.isArray(d.services) && d.services.length ? d.services : bizServices(biz);
    const tickets = extractTickets(d);
    const waitingRows = tickets.filter(x => x.status === "waiting").length;
    const waiting = waitingRows || services.reduce((n, s) => n + svcWaiting(s), 0);
    const called = tickets.filter(x => x.status === "called").length
      || Math.max(0, numOr(pick(d, ["called_today","calledToday","called"]), 0));
    app.innerHTML = `
    <section class="card" style="margin-top:26px">
      <span class="badge b-blue">${esc(biz.code)}</span>
      <h2 style="margin-top:8px">${esc(biz.name)}</h2>
      <p class="muted">${esc(biz.type)} · 📍 ${esc(biz.city)}</p>
      <div class="grid">
        <div class="stat" style="background:var(--orange)"><b>${waiting}</b>${t("statsWaiting")}</div>
        <div class="stat" style="background:var(--blue)"><b>${called}</b>${t("statsCalled")}</div>
        <div class="stat" style="background:var(--green)"><b>${Math.max(0, numOr(pick(d,["served_today","servedToday","served"]), 0))}</b>${t("statsServed")}</div>
        <div class="stat" style="background:var(--red)"><b>${Math.max(0, numOr(pick(d,["absent_today","absentToday","absent"]), 0))}</b>${t("statsAbsent")}</div>
      </div>
      <div style="display:flex;gap:10px;flex-wrap:wrap;margin-top:14px">
        <button id="posterBtn" class="btn btn-blue btn-small" type="button">🖨️ ${t("poster")}</button>
        <button id="closeDayBtn" class="btn btn-red btn-small" type="button">${t("closeDay")}</button>
        <button id="lockBtn" class="btn btn-orange btn-small" type="button">🔒 ${t("lock")}</button>
        ${token ? `<button id="myBizBtn" class="btn btn-blue btn-small" type="button">🏪 ${t("myBusinesses")}</button>
        <button id="logoutBtn2" class="btn btn-red btn-small" type="button">${t("logout")}</button>` : ""}
      </div>
    </section>
    <div id="reqBox"></div>
    ${services.map(s => {
      /* Ticket sans service_id : rattaché au guichet s'il est le seul. */
      const rows = tickets
        .filter(x => x.service_id === s.id || (!x.service_id && services.length === 1))
        .filter(x => !["served","absent","cancelled"].includes(x.status))
        .sort((a, b) => (a.status === "called" ? 0 : 1) - (b.status === "called" ? 0 : 1)
          || (Number.isFinite(a._seq) ? a._seq : 1e9) - (Number.isFinite(b._seq) ? b._seq : 1e9)
          || String(a._created).localeCompare(String(b._created))
          || String(a.label).localeCompare(String(b.label), undefined, { numeric: true }));
      const next = rows.find(x => x.status === "waiting");
      const canCall = !!next || svcWaiting(s) > 0;
      return `<section class="card">
        <h2>${esc(s.name)}
          <span class="badge ${svcOpen(s)?"b-green":"b-red"}">${svcOpen(s)?t("open"):t("closed")}</span></h2>
        <button class="btn ${canCall?"btn-blue":""}" data-call="${s.id}" ${canCall?"":"disabled"}
          type="button" style="width:100%">🔔 ${next ? `${t("callNext")} (${esc(next.label)})` : canCall ? t("callNext") : t("nobodyWaiting")}</button>
        ${rows.map(x => `<div class="queue-row">
          <span class="label">${esc(x.label || "—")}</span>
          <span>${esc(x.client_name || "—")}</span>
          <span class="badge ${x.status==="called"?"b-green":"b-orange"}">${x.status==="called"?t("statsCalled"):t("statsWaiting")}</span>
          <span class="row-actions">
            ${x.whatsapp ? `<a class="btn btn-green btn-small" target="_blank" rel="noopener"
              href="https://wa.me/${esc(x.whatsapp.replace(/[^0-9]/g,""))}?text=${encodeURIComponent(
                `MonTour : votre tour approche (${x.label || ""}) chez ${biz.name || ""}.`)}">${t("notify")}</a>` : ""}
            ${x.id ? `<button class="btn btn-green btn-small" data-set="${x.id}:served" type="button">${t("servedBtn")}</button>
            <button class="btn btn-red btn-small" data-set="${x.id}:absent" type="button">${t("absentBtn")}</button>
            ${x.status==="called" ? `<button class="btn btn-orange btn-small" data-set="${x.id}:called" type="button">${t("recall")}</button>` : ""}` : ""}
          </span></div>`).join("")}
        <div style="display:flex;gap:8px;margin-top:12px;flex-wrap:wrap">
          <input class="input" data-walkin="${s.id}" placeholder="${t("yourName")}" style="flex:1;margin:0;min-width:160px">
          <button class="btn btn-blue btn-small" data-addwalkin="${s.id}" type="button">+ ${t("add")}</button>
          <button class="btn btn-orange btn-small" data-toggle="${s.id}" type="button">${svcOpen(s)?t("closed"):t("open")}</button>
        </div>
        <p class="muted">${t("addWalkin")}</p>
      </section>`; }).join("")}
    <section class="card">
      <div style="display:flex;gap:8px;flex-wrap:wrap">
        <input id="newService" class="input" placeholder="${t("addService")}" style="flex:1;margin:0;min-width:160px">
        <button id="addServiceBtn" class="btn btn-violet btn-small" type="button"
          style="background:var(--violet);color:#fff">+ ${t("add")}</button>
      </div></section>`;
    document.querySelectorAll("[data-call]").forEach(b => b.onclick = () =>
      load(() => rpcAuth("mt_call_next_auth", "mt_call_next",
        { p_code: code, p_pin: pin || "", p_token: token || "", p_service_id: b.dataset.call })));
    document.querySelectorAll("[data-set]").forEach(b => b.onclick = () => {
      const [id, status] = b.dataset.set.split(":");
      load(() => rpcAuth("mt_set_ticket_auth", "mt_set_ticket",
        { p_code: code, p_pin: pin || "", p_token: token || "", p_ticket_id: id, p_status: status })); });
    document.querySelectorAll("[data-addwalkin]").forEach(b => b.onclick = () => {
      const input = document.querySelector(`[data-walkin="${b.dataset.addwalkin}"]`);
      load(() => rpcAuth("mt_add_walkin_auth", "mt_add_walkin",
        { p_code: code, p_pin: pin || "", p_token: token || "",
          p_service_id: b.dataset.addwalkin, p_client_name: input.value.trim(),
          p_whatsapp: "" })); });
    document.querySelectorAll("[data-toggle]").forEach(b => b.onclick = () =>
      load(() => rpcAuth("mt_manage_service_auth", "mt_manage_service",
        { p_code: code, p_pin: pin || "", p_token: token || "", p_action: "toggle",
          p_service_id: b.dataset.toggle, p_name: "", p_avg_minutes: null })));
    $("#addServiceBtn").onclick = () =>
      load(() => rpcAuth("mt_manage_service_auth", "mt_manage_service",
        { p_code: code, p_pin: pin || "", p_token: token || "", p_action: "add",
          p_service_id: null, p_name: $("#newService").value.trim(), p_avg_minutes: 10 }));
    $("#closeDayBtn").onclick = () => { if (confirm(t("closeDay") + " ?"))
      load(() => rpcAuth("mt_manage_service_auth", "mt_manage_service",
        { p_code: code, p_pin: pin || "", p_token: token || "", p_action: "close_day",
          p_service_id: null, p_name: "", p_avg_minutes: null })); };
    $("#posterBtn").onclick = () => viewCreated(code, biz.name);
    $("#lockBtn").onclick = () => { clearInterval(dashTimer); closeDashSession();
      if (token) { accountLocked = true; viewAccount(t("lockedAccount"), "login"); }
      else viewCommerceLogin(t("locked")); };
    const myBiz = $("#myBizBtn");
    if (myBiz) myBiz.onclick = () => { clearInterval(dashTimer);
      closeDashSession(); viewCommerceEntry(); };
    /* Tickets de demande pris avant l'activation : visibles ici,
       convertibles dans la vraie file, dans l'ordre d'arrivée. */
    rpc("mt_business_requests",
      { p_code: code, p_pin: pin || "", p_token: token || "" })
      .then(list => {
        const box = $("#reqBox");
        if (!box || !Array.isArray(list) || !list.length) return;
        box.innerHTML = `<section class="card">
          <h2>🎟️ ${t("reqPendingBiz")} (${list.length})</h2>
          ${list.map(x => `<div class="queue-row">
            <span class="label">${esc(x.label || "—")}</span>
            <span>${esc(x.client_name || "—")}</span>
            <span class="badge b-orange">${t("reqWait")}</span>
            ${x.whatsapp ? `<span class="row-actions"><a class="btn btn-green btn-small"
              target="_blank" rel="noopener"
              href="https://wa.me/${esc(String(x.whatsapp).replace(/[^0-9]/g, ""))}">${t("notify")}</a></span>` : ""}
          </div>`).join("")}
          ${services.map(sv => `<button class="btn btn-gold btn-block" type="button"
            data-convert="${sv.id}" style="margin-top:10px">🎟️ ${t("reqConvert")} · ${esc(sv.name)}</button>`).join("")}
        </section>`;
        box.querySelectorAll("[data-convert]").forEach(b => b.onclick = () =>
          load(() => rpc("mt_convert_requests",
            { p_code: code, p_pin: pin || "", p_token: token || "",
              p_service_id: b.dataset.convert })));
      }).catch(() => {});
    const lo2 = $("#logoutBtn2");
    if (lo2) lo2.onclick = async () => { clearInterval(dashTimer);
      try { await rpc("mt_account_logout", { p_token: token }); } catch(e) {}
      clearAccount(); closeDashSession(); viewAccount(null, "login"); };
  }
  setNav("biz");
  if (preloaded) render(await withServices(preloaded)); else await load();
  dashTimer = setInterval(() => load(), 8000);
}


/* ---------- Formules + patron ---------- */
const OWNER_EMAIL = "bamenmelvinjunior@gmail.com";
const isOwnerAccount = acc => !!acc &&
  [acc.email, acc.identifier, acc.email_or_phone]
    .some(v => String(v || "").trim().toLowerCase() === OWNER_EMAIL);
/* Prix automatiques, PAR PERSONNE qui utilise l'application
   (par guichet / membre du personnel), pas pour tout l'établissement.
   Nouvelle application : prix de lancement bas pour attirer les gens,
   puis le palier monte tout seul selon le nombre d'établissements
   inscrits (codes uniques via mt_search_businesses). Rien à toucher :
   à 10 puis 20 établissements, les prix affichés et les messages
   WhatsApp montent automatiquement. Comptage impossible = lancement. */
const PLAN_TIERS = [
  { min: 0,  simpleCm: "5 000 FCFA", simpleCa: "80 $",
             premiumCm: "10 000 FCFA", premiumCa: "150 $" },
  { min: 10, simpleCm: "10 000 FCFA", simpleCa: "100 $",
             premiumCm: "20 000 FCFA", premiumCa: "180 $" },
  { min: 20, simpleCm: "15 000 FCFA", simpleCa: "120 $",
             premiumCm: "30 000 FCFA", premiumCa: "220 $" }
];
const planTierForCount = n =>
  PLAN_TIERS.reduce((tier, x) => (n >= x.min ? x : tier), PLAN_TIERS[0]);
/* Un seul prix affiché, selon le pays choisi en haut : Cameroun (et
   zone FCFA) = FCFA seulement, Canada (et ailleurs) = $ seulement.
   Jamais les deux prix côte à côte. Sans pays choisi : FCFA. */
const FCFA_COUNTRIES = new Set(
  ["CM","SN","CI","ML","BF","NE","TD","GA","CG","BJ","TG"]);
function planPricing(tier){
  const c = COUNTRIES.find(x => x.code === state.countryCode);
  const fcfa = !c || FCFA_COUNTRIES.has(c.code);
  return {
    flag: c ? c.flag : "🇨🇲",
    simple: fcfa ? tier.simpleCm : tier.simpleCa,
    premium: fcfa ? tier.premiumCm : tier.premiumCa,
    waNumber: fcfa ? "237654304312" : "14382217846",
    waDisplay: fcfa ? "654 30 43 12" : "438-221-7846",
    labelKey: fcfa ? "cameroon" : "montreal"
  };
}
function planPriceHtml(tier, plan){
  const pricing = planPricing(tier);
  return `${pricing.flag} ${pricing[plan]} ${t("perMonthPerPerson")}`;
}
async function countBusinesses(){
  let list = await rpc("mt_search_businesses", { p_query: "" });
  if (!Array.isArray(list)) list = pick(list, ["businesses","results","data"]);
  if (!Array.isArray(list)) throw new Error("count unavailable");
  const codes = new Set();
  for (const b of list)
    if (b && b.code) codes.add(String(b.code).trim().toUpperCase());
  return codes.size;
}
function viewPlans(){
  setNav("plans");
  const wa = (num, plan, price) =>
    `https://wa.me/${num}?text=${encodeURIComponent(t("planMsg", { plan, price }))}`;
  const card = (name, plan, tier, feats, cls) => {
    const pricing = planPricing(tier), price = pricing[plan];
    return `
  <section class="card plan-card ${cls}">
    <h2>${name}${tier.min === 0
      ? ` <span class="badge b-orange">🏷️ ${t("launchPrice")}</span>` : ""}</h2>
    <p class="plan-price">${pricing.flag} ${price}
      <small>${t("perMonthPerPerson")}</small></p>
    <ul class="plan-feats">${feats.map(f => `<li>✓ ${t(f)}</li>`).join("")}</ul>
    <a class="btn btn-green btn-block" target="_blank" rel="noopener"
       href="${wa(pricing.waNumber, name, price + " " + t("perMonthPerPerson"))}">💬 ${t("chooseWhatsApp")} · ${t(pricing.labelKey)} ${pricing.waDisplay}</a>
  </section>`; };
  const render = (tier, count) => {
    app.innerHTML = `<section class="card" style="margin-top:26px">
        <h2>💎 ${t("plansTitle")}</h2><p class="muted">${t("plansP")}</p>
        <p class="muted"><strong>${t("plansAuto")}</strong></p>
        ${count === null ? "" :
          `<p class="muted">${t("plansTier", { n: count })}</p>`}</section>
      ${card(t("planSimple"), "simple", tier,
        ["planSimple1","planSimple2","planSimple3","planSimple4"], "plan-simple")}
      ${card(t("planPremium"), "premium", tier,
        ["planPremium1","planPremium2","planPremium3","planPremium4"], "plan-premium")}`;
  };
  /* Prix de lancement d'abord, puis palier réel dès le comptage revenu. */
  render(PLAN_TIERS[0], null);
  countBusinesses()
    .then(count => {
      if ((location.hash || "").startsWith("#/formules"))
        render(planTierForCount(count), count);
    })
    .catch(() => { /* comptage impossible : prix de lancement affichés */ });
}
async function viewPatron(){
  setNav("biz");
  const denied = () => { app.innerHTML = `<section class="card center" style="margin-top:26px">
    <div class="empty"><div class="empty-ic">👑</div><p>${t("patronDenied")}</p>
    <a class="btn btn-blue" href="#/commerce">🏪 ${t("navBiz")}</a></div></section>`; };
  if (!account || !account.token || accountLocked || accountIdleExpired())
    return denied();
  app.innerHTML = `<section class="card" style="margin-top:26px">
    <h2>👑 ${t("patronTitle")}</h2><p class="muted">${t("patronLoading")}</p></section>`;
  try {
    /* Vérification serveur : le compte connecté doit être celui du patron. */
    const me = await rpc("mt_account_me", { p_token: account.token });
    if (!isOwnerAccount(me.account)) return denied();
    saveAccount(account.token, me.account);
    let list = await rpc("mt_search_businesses", { p_query: "" }).catch(() => []);
    if (!Array.isArray(list)) list = pick(list, ["businesses","results","data"]) || [];
    const seen = new Map();
    for (const b of list) if (b && b.code) seen.set(String(b.code).toUpperCase(), b);
    const businesses = [...seen.values()];
    /* En attente maintenant, guichet par guichet, via mt_business_by_code. */
    let waitingTotal = 0, calledTotal = 0, servedTotal = 0, absentTotal = 0;
    await Promise.all(businesses.map(async b => {
      try {
        const full = await rpc("mt_business_by_code", { p_code: b.code });
        b._waiting = bizServices(full).reduce((n, s) => n + svcWaiting(s), 0);
        b.city = b.city || full.city; b.country = b.country || full.country;
        b.type = b.type || full.type;
      } catch(e) { b._waiting = null; }
      /* Gens venus : le dashboard authentifié donne appelés/servis/absents
         pour les établissements du patron ; les autres restent en attente. */
      try {
        const d = await rpc("mt_dashboard_auth",
          { p_code: b.code, p_pin: "", p_token: account.token });
        const tickets = extractTickets(d);
        b._called = tickets.filter(x => x.status === "called").length
          || Math.max(0, numOr(pick(d, ["called_today","calledToday","called"]), 0));
        b._served = Math.max(0, numOr(pick(d, ["served_today","servedToday","served"]), 0));
        b._absent = Math.max(0, numOr(pick(d, ["absent_today","absentToday","absent"]), 0));
        const waitingRows = tickets.filter(x => x.status === "waiting").length;
        if (waitingRows) b._waiting = Math.max(b._waiting || 0, waitingRows);
      } catch(e) { /* pas son établissement : attente publique seulement */ }
      if (typeof b._waiting === "number") waitingTotal += b._waiting;
      calledTotal += b._called || 0; servedTotal += b._served || 0;
      absentTotal += b._absent || 0;
    }));
    const countries = new Set(businesses.map(b => b.country).filter(Boolean));
    app.innerHTML = `<section class="card" style="margin-top:26px">
      <h2>👑 ${t("patronTitle")}</h2>
      <div class="grid">
        <div class="stat" style="background:var(--blue)"><b>${businesses.length}</b>${t("patronBiz")}</div>
        <div class="stat" style="background:var(--orange);color:var(--navy)"><b>${waitingTotal}</b>${t("patronWaiting")}</div>
        <div class="stat" style="background:var(--violet)"><b>${countries.size}</b>${t("patronCountries")}</div>
        <div class="stat" style="background:var(--blue)"><b>${calledTotal}</b>${t("statsCalled")}</div>
        <div class="stat" style="background:var(--green)"><b>${servedTotal}</b>${t("statsServed")}</div>
        <div class="stat" style="background:var(--red)"><b>${absentTotal}</b>${t("statsAbsent")}</div>
      </div></section>
    <section class="card"><h2>🏪 ${t("patronList")}</h2>
      ${businesses.length ? businesses.map(b => `
      <div class="queue-row"><span style="font-size:22px">🏪</span>
        <span><strong>${esc(b.name || "")}</strong><br>
        <span class="muted">${esc(b.type || "")} · 📍 ${esc(b.city || "")}${b.country ? ", " + esc(b.country) : ""} · ${esc(b.code)}</span></span>
        <span class="row-actions">
          ${typeof b._waiting === "number" ? `<span class="badge b-orange">${b._waiting} ${t("waiting")}</span>` : ""}
          ${b._called ? `<span class="badge b-blue">${b._called} ${t("statsCalled")}</span>` : ""}
          ${b._served ? `<span class="badge b-green">${b._served} ${t("statsServed")}</span>` : ""}
          ${b._absent ? `<span class="badge b-red">${b._absent} ${t("statsAbsent")}</span>` : ""}
          <a class="btn btn-blue btn-small" href="#/e/${esc(b.code)}">${t("patronOpen")}</a>
        </span></div>`).join("")
      : `<div class="empty"><div class="empty-ic">🏪</div><p>${t("patronEmpty")}</p></div>`}
    </section>`;
  } catch(e) { toast(friendlyError(e)); denied(); }
}

/* ---------- Routeur ---------- */
function route(){
  clearInterval(ticketTimer); clearInterval(dashTimer);
  const h = location.hash || "#/";
  const mBiz = h.match(/^#\/e\/([A-Za-z0-9]+)/);
  const mTicket = h.match(/^#\/ticket\/([0-9a-f-]{36})/i);
  const mRequest = h.match(/^#\/demande\/([0-9a-f-]{36})/i);
  /* Introduction plein écran : aucun fond blanc, aucun pied de page. */
  document.body.classList.toggle("intro-mode",
    h.startsWith("#/bienvenue") || (!mBiz && !mTicket && !mRequest && !isRegistered()));
  if (mBiz) { setNav("home"); viewBusiness(mBiz[1].toUpperCase()); }
  else if (mTicket) viewTicket(mTicket[1]);
  else if (mRequest) viewRequest(mRequest[1]);
  else if (h.startsWith("#/bienvenue")) viewWelcome();
  else if (!isRegistered()) viewWelcome();  // inscription d'abord, toujours
  else if (h.startsWith("#/formules")) viewPlans();
  else if (h.startsWith("#/patron")) viewPatron();
  else if (h.startsWith("#/creer")) { setNav("biz");
    if (account && !accountLocked && !accountIdleExpired()) viewCreate();
    else viewAccount(t("needAccountFirst"), "register"); }
  else if (h.startsWith("#/commerce") || h.startsWith("#/compte")) {
    if (dashSessionValid() && !accountIdleExpired())
      viewDashboard(dashSession.code, dashSession.pin, null, dashSession.token);
    else { closeDashSession(); viewCommerceEntry(); }
  }
  else if (h.startsWith("#/lieu")) { setNav("search"); viewPlace(); }
  else if (h.startsWith("#/recherche")) viewSearch();
  else if (h.startsWith("#/monticket")) {
    const secret = localStorage.getItem("montour-ticket");
    let reqSecret = "";
    try { reqSecret = (JSON.parse(localStorage.getItem("montour-request") || "null") || {}).secret || ""; } catch(e) {}
    if (secret) viewTicket(secret);
    else if (reqSecret) viewRequest(reqSecret);
    else { setNav("ticket");
      app.innerHTML = `<section class="card center" style="margin-top:26px">
        <div class="empty"><div class="empty-ic">🎟️</div><p>${t("noTicket")}</p>
        <a class="btn btn-blue" href="#/recherche">🔍 ${t("navSearch")}</a></div></section>`; }
  }
  else viewHome();
  window.scrollTo(0, 0);
}
window.addEventListener("hashchange", route);
applyLang();
renderNav();
route();
ensureLang(lang).then(() => { if (I18N[lang]) refreshLang(); });
/* Premier affichage prêt : on retire l'écran d'attente (jamais de page blanche). */
(function(){
  const sp = document.getElementById("montourSplash");
  if (!sp) return;
  const css = document.querySelector('link[rel="stylesheet"]');
  const hide = () => requestAnimationFrame(() => requestAnimationFrame(() => {
    sp.style.opacity = "0";
    setTimeout(() => sp.remove(), 400);
  }));
  // On attend la feuille de style (chargée sans bloquer) pour éviter un
  // flash sans mise en forme, mais jamais plus de 3 secondes.
  if (!css || css.media === "all") hide();
  else { css.addEventListener("load", hide, { once: true }); setTimeout(hide, 3000); }
})();
