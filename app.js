"use strict";
/* MonTour — version publique (PWA). Aucun prix affiché dans l'application. */
const CFG = window.MONTOUR_CONFIG;
const $ = s => document.querySelector(s);
const esc = s => String(s ?? "").replace(/[&<>"']/g, c =>
  ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const norm = s => String(s || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/\s+/g, " ").trim();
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
fr:{install:"Installer l'application",footer:"La file d'attente, sans attendre debout.",chooseCountry:"Choisissez votre pays",
 hero1:"Prenez votre ticket.",hero2:"Attendez où vous voulez.",heroP:"Scannez le QR code, prenez votre ticket sur votre téléphone, voyez votre place en direct et revenez quand votre tour approche.",
 where:"Où êtes-vous ?",country:"1 · Votre pays",city:"2 · Votre ville",typeCountry:"Tapez votre pays",typeCity:"Tapez votre ville",
 usePos:"Utiliser ma position",search:"Rechercher",searchPh:"Tapez un nom : clinique, collège, salon…",
 searchHelp:"Commencez à taper : MonTour trouve automatiquement les établissements autour de {city}. Touchez le bon pour entrer.",
 onMonTour:"sur MonTour",places:"Établissements qui utilisent MonTour",waiting:"en attente",open:"Ouvert",closed:"Fermé",
 receive:"Vous recevez du public ?",receiveP:"Affichez votre QR code, vos clients prennent leur ticket tout seuls, vous appelez le suivant en un clic.",
 create:"Créer mon établissement",dashboard:"Ouvrir mon tableau de bord",codePh:"Code de l'établissement (ex. K7P2QX)",enter:"Entrer",
 chooseService:"Choisissez votre guichet",yourInfo:"Vos coordonnées",yourName:"Votre nom",whatsapp:"Numéro WhatsApp (optionnel)",
 waHelp:"Le numéro WhatsApp permet à l'établissement de vous prévenir quand votre tour approche.",
 takeTicket:"Prendre mon ticket",nobodyAhead:"Personne devant vous : vous serez appelé très vite.",
 ahead:"personne(s) devant vous",estWait:"Attente estimée",min:"min",yourTurn:"C'est votre tour ! Présentez-vous au guichet.",
 served:"Vous avez été servi. Merci !",absent:"Vous avez été marqué absent. Reprenez un ticket si besoin.",
 current:"En cours",notYet:"Pas encore sur MonTour",notYetP:"Ce lieu existe, mais il n'a pas encore activé MonTour. Aucun ticket ne peut y être pris pour l'instant.",
 activate:"C'est mon établissement — l'activer",invite:"Copier le message d'invitation",
 bizName:"Nom de l'établissement",bizType:"Type",services:"Guichets (un par ligne)",pin:"Code PIN du commerce (4 chiffres minimum)",
 pinHelp:"Gardez-le secret : il sert à ouvrir votre tableau de bord.",createBtn:"Créer et recevoir mon QR code",
 created:"Votre établissement est créé !",yourCode:"Votre code",poster:"Affiche QR code à imprimer",
 posterP:"Scannez pour prendre votre ticket",downloadPdf:"Télécharger l'affiche en PDF",copyLink:"Copier le lien",
 goDash:"Aller au tableau de bord",login:"Espace commerce",loginBtn:"Ouvrir",
 callNext:"Appeler le suivant",nobodyWaiting:"Personne en attente",servedBtn:"Servi",absentBtn:"Absent",recall:"Rappeler",
 notify:"Prévenir sur WhatsApp",addWalkin:"Ajouter un client sans téléphone",add:"Ajouter",addService:"Ajouter un guichet",
 closeDay:"Clore la journée",statsWaiting:"En attente",statsCalled:"Appelés",statsServed:"Servis aujourd'hui",statsAbsent:"Absents",
 error:"Une erreur est survenue. Réessayez.",notFound:"Établissement introuvable. Vérifiez le code.",
 clinic:"Cliniques",school:"Écoles",office:"Bureaux",salon:"Salons",garage:"Garages",shop:"Commerces",change:"Changer"},
en:{install:"Install the app",footer:"The queue, without standing in line.",chooseCountry:"Choose your country",
 hero1:"Take your ticket.",hero2:"Wait wherever you want.",heroP:"Scan the QR code, take your ticket on your phone, see your place live and come back when your turn approaches.",
 where:"Where are you?",country:"1 · Your country",city:"2 · Your city",typeCountry:"Type your country",typeCity:"Type your city",
 usePos:"Use my location",search:"Search",searchPh:"Type a name: clinic, college, salon…",
 searchHelp:"Start typing: MonTour automatically finds places around {city}. Tap the right one to enter.",
 onMonTour:"on MonTour",places:"Places using MonTour",waiting:"waiting",open:"Open",closed:"Closed",
 receive:"Do you serve the public?",receiveP:"Display your QR code, your clients take their ticket themselves, you call the next one in one click.",
 create:"Create my business",dashboard:"Open my dashboard",codePh:"Business code (e.g. K7P2QX)",enter:"Enter",
 chooseService:"Choose your counter",yourInfo:"Your details",yourName:"Your name",whatsapp:"WhatsApp number (optional)",
 waHelp:"Your WhatsApp number lets the business warn you when your turn approaches.",
 takeTicket:"Take my ticket",nobodyAhead:"Nobody ahead of you: you will be called very soon.",
 ahead:"person(s) ahead of you",estWait:"Estimated wait",min:"min",yourTurn:"It's your turn! Please come to the counter.",
 served:"You have been served. Thank you!",absent:"You were marked absent. Take a new ticket if needed.",
 current:"Now serving",notYet:"Not on MonTour yet",notYetP:"This place exists but has not activated MonTour yet. No ticket can be taken there for now.",
 activate:"It's my business — activate it",invite:"Copy the invitation message",
 bizName:"Business name",bizType:"Type",services:"Counters (one per line)",pin:"Business PIN (at least 4 digits)",
 pinHelp:"Keep it secret: it opens your dashboard.",createBtn:"Create and get my QR code",
 created:"Your business is created!",yourCode:"Your code",poster:"QR poster to print",
 posterP:"Scan to take your ticket",downloadPdf:"Download the poster as PDF",copyLink:"Copy the link",
 goDash:"Go to the dashboard",login:"Business area",loginBtn:"Open",
 callNext:"Call next",nobodyWaiting:"Nobody waiting",servedBtn:"Served",absentBtn:"Absent",recall:"Recall",
 notify:"Warn on WhatsApp",addWalkin:"Add a client without a phone",add:"Add",addService:"Add a counter",
 closeDay:"Close the day",statsWaiting:"Waiting",statsCalled:"Called",statsServed:"Served today",statsAbsent:"Absent",
 error:"Something went wrong. Try again.",notFound:"Business not found. Check the code.",
 clinic:"Clinics",school:"Schools",office:"Offices",salon:"Salons",garage:"Garages",shop:"Shops",change:"Change"},
es:{install:"Instalar la aplicación",footer:"La fila, sin esperar de pie.",chooseCountry:"Elija su país",
 hero1:"Tome su turno.",hero2:"Espere donde quiera.",heroP:"Escanee el código QR, tome su turno en su teléfono, vea su lugar en directo y vuelva cuando se acerque su turno.",
 where:"¿Dónde está usted?",country:"1 · Su país",city:"2 · Su ciudad",typeCountry:"Escriba su país",typeCity:"Escriba su ciudad",
 usePos:"Usar mi ubicación",search:"Buscar",searchPh:"Escriba un nombre: clínica, colegio, salón…",
 searchHelp:"Empiece a escribir: MonTour encuentra automáticamente los lugares cerca de {city}. Toque el correcto para entrar.",
 onMonTour:"en MonTour",places:"Lugares que usan MonTour",waiting:"esperando",open:"Abierto",closed:"Cerrado",
 receive:"¿Atiende al público?",receiveP:"Muestre su código QR, sus clientes toman su turno solos, usted llama al siguiente en un clic.",
 create:"Crear mi negocio",dashboard:"Abrir mi panel",codePh:"Código del negocio (ej. K7P2QX)",enter:"Entrar",
 chooseService:"Elija su ventanilla",yourInfo:"Sus datos",yourName:"Su nombre",whatsapp:"Número de WhatsApp (opcional)",
 waHelp:"Su WhatsApp permite al negocio avisarle cuando se acerque su turno.",
 takeTicket:"Tomar mi turno",nobodyAhead:"Nadie delante de usted: le llamarán muy pronto.",
 ahead:"persona(s) delante de usted",estWait:"Espera estimada",min:"min",yourTurn:"¡Es su turno! Acérquese a la ventanilla.",
 served:"Ya fue atendido. ¡Gracias!",absent:"Fue marcado ausente. Tome otro turno si lo necesita.",
 current:"Atendiendo",notYet:"Aún no está en MonTour",notYetP:"Este lugar existe pero aún no activó MonTour. Por ahora no se puede tomar turno allí.",
 activate:"Es mi negocio — activarlo",invite:"Copiar el mensaje de invitación",
 bizName:"Nombre del negocio",bizType:"Tipo",services:"Ventanillas (una por línea)",pin:"PIN del negocio (mínimo 4 dígitos)",
 pinHelp:"Guárdelo en secreto: abre su panel.",createBtn:"Crear y recibir mi código QR",
 created:"¡Su negocio está creado!",yourCode:"Su código",poster:"Cartel QR para imprimir",
 posterP:"Escanee para tomar su turno",downloadPdf:"Descargar el cartel en PDF",copyLink:"Copiar el enlace",
 goDash:"Ir al panel",login:"Área del negocio",loginBtn:"Abrir",
 callNext:"Llamar al siguiente",nobodyWaiting:"Nadie esperando",servedBtn:"Atendido",absentBtn:"Ausente",recall:"Volver a llamar",
 notify:"Avisar por WhatsApp",addWalkin:"Añadir un cliente sin teléfono",add:"Añadir",addService:"Añadir una ventanilla",
 closeDay:"Cerrar el día",statsWaiting:"Esperando",statsCalled:"Llamados",statsServed:"Atendidos hoy",statsAbsent:"Ausentes",
 error:"Algo salió mal. Inténtelo de nuevo.",notFound:"Negocio no encontrado. Verifique el código.",
 clinic:"Clínicas",school:"Escuelas",office:"Oficinas",salon:"Salones",garage:"Talleres",shop:"Comercios",change:"Cambiar"}
};
const RTL = ["ar","ur","fa","he"];
let state = JSON.parse(localStorage.getItem("montour-state") || "{}");
let lang = state.lang || "fr";
const t = (k, vars={}) => ((I18N[lang] || I18N.fr)[k] || I18N.fr[k] || k)
  .replace(/\{(\w+)\}/g, (_, v) => vars[v] ?? "");
function save(){ localStorage.setItem("montour-state", JSON.stringify(state)); }
function applyLang(){
  document.documentElement.lang = lang;
  document.documentElement.dir = RTL.includes(lang) ? "rtl" : "ltr";
  document.querySelectorAll("[data-i18n]").forEach(el => el.textContent = t(el.dataset.i18n));
  const c = COUNTRIES.find(x => x.code === state.countryCode);
  $("#countryBtn").textContent = c ? `${c.flag} ${c.name}` : "🌍";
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
  return data;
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
    state.countryCode = c.code; state.country = c.name; lang = I18N[c.lang] ? c.lang : lang;
    state.lang = lang; save(); applyLang();
    $("#countryPanel").classList.add("hidden"); route();
  });
}
$("#countryBtn").onclick = () => { renderCountries(); $("#countryPanel").classList.remove("hidden");
  $("#countrySearch").value=""; $("#countrySearch").focus(); };
$("#countryClose").onclick = () => $("#countryPanel").classList.add("hidden");
$("#countrySearch").oninput = e => renderCountries(e.target.value);

/* ---------- PWA : installation ---------- */
let installPrompt = null;
window.addEventListener("beforeinstallprompt", e => { e.preventDefault();
  installPrompt = e; $("#installBtn").classList.remove("hidden"); });
$("#installBtn").onclick = async () => {
  if (installPrompt) { installPrompt.prompt(); await installPrompt.userChoice; installPrompt = null;
    $("#installBtn").classList.add("hidden"); }
  else toast("Chrome : menu ⋮ → Installer l'application / Ajouter à l'écran d'accueil");
};
if ("serviceWorker" in navigator) navigator.serviceWorker.register("sw.js").catch(()=>{});

/* ---------- Vues ---------- */
const app = $("#app");
const TYPE_CHIPS = [["clinic","🏥","#2ecc71"],["school","🎓","#2e86ff"],["office","🏢","#9b59b6"],
  ["salon","💇","#ef5da8"],["garage","🔧","#f39c12"],["shop","🛍️","#17c3d6"]];
const TYPE_LABELS = {clinic:"Clinique",school:"École / Collège",office:"Bureau / Administration",
  salon:"Salon",garage:"Garage",shop:"Commerce",other:"Autre"};

function viewSetup(prefill = {}){
  app.innerHTML = `
  <section class="hero"><div class="strip"></div>
    <h1>${t("hero1")}<br><span class="gold">${t("hero2")}</span></h1><p>${t("heroP")}</p></section>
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
      lang = I18N[c.lang] ? c.lang : lang; state.lang = lang; save();
      ci.value = c.name; cs.classList.add("hidden"); vi.disabled = false; vi.value = ""; vi.focus();
      applyLang(); viewSetupRefreshTexts();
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
      state.lat = +h.lat; state.lon = +h.lon; save(); viewHome();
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
      if (c) { state.countryCode = c.code; if (I18N[c.lang]) { lang = c.lang; state.lang = lang; } }
    } catch(e) {}
    save(); applyLang(); viewHome();
  }, () => toast(t("error")));
  function viewSetupRefreshTexts(){ /* les libellés se rafraîchissent au prochain rendu */ }
}

async function viewHome(){
  if (!state.city) return viewSetup();
  app.innerHTML = `
  <section class="hero"><div class="strip"></div>
    <span class="badge b-blue">📍 ${esc(state.city)}${state.country ? ", " + esc(state.country) : ""}
      · <a href="#" id="changeCity" style="color:#fff">${t("change")}</a></span>
    <h1>${t("hero1")}<br><span class="gold">${t("hero2")}</span></h1><p>${t("heroP")}</p>
    <div class="search-wrap">
      <input id="searchInput" class="input" autocomplete="off" placeholder="${t("searchPh")}"
        style="font-size:18px;padding:17px">
      <div id="searchSug" class="suggestions hidden"></div>
    </div>
    <p style="color:#cdd9f6">${t("searchHelp", {city: esc(state.city)})}</p>
    <div class="chips">${TYPE_CHIPS.map(([k,icon,color]) =>
      `<button class="chip" data-chip="${k}" style="background:${color}">${icon} ${t(k)}</button>`).join("")}</div>
  </section>
  <section class="card"><h2>🎟️ ${t("places")}</h2><div id="bizList"><p class="muted">…</p></div>
    <div class="search-wrap" style="margin-top:14px;display:flex;gap:8px">
      <input id="codeInput" class="input" placeholder="${t("codePh")}" style="margin:0;text-transform:uppercase">
      <button id="codeBtn" class="btn btn-blue" type="button">${t("enter")}</button>
    </div></section>
  <section class="card violet"><h2>🏪 ${t("receive")}</h2><p class="muted">${t("receiveP")}</p>
    <div style="display:flex;gap:10px;flex-wrap:wrap">
      <a class="btn btn-light" href="#/creer">${t("create")}</a>
      <a class="btn btn-outline" href="#/commerce">${t("dashboard")}</a>
    </div></section>`;
  $("#changeCity").onclick = e => { e.preventDefault(); viewSetup(); };
  $("#codeBtn").onclick = () => { const c = $("#codeInput").value.trim().toUpperCase();
    if (c) location.hash = "#/e/" + c; };
  rpc("mt_search_businesses", { p_q:"", p_city: state.city }).then(list => {
    $("#bizList").innerHTML = list.length ? list.map(b => `
      <button class="suggestion" data-code="${esc(b.code)}" style="border:1px solid #edf1fa;border-radius:12px;margin:6px 0">
        <span style="font-size:22px">🏢</span><span><strong>${esc(b.name)}</strong><br>
        <span class="muted">${esc(b.type)} · 📍 ${esc(b.city)}</span></span>
        <span class="badge b-green" style="margin-left:auto">🎟️ ${t("onMonTour")}</span></button>`).join("")
      : `<p class="muted">—</p>`;
    document.querySelectorAll("[data-code]").forEach(b =>
      b.onclick = () => location.hash = "#/e/" + b.dataset.code);
  }).catch(() => { $("#bizList").innerHTML = `<p class="muted">${t("error")}</p>`; });

  const si = $("#searchInput"), ss = $("#searchSug");
  async function doSearch(q){
    if (q.trim().length < 2) { ss.classList.add("hidden"); return; }
    const near = state.lat ? { lat: state.lat, lon: state.lon } : null;
    const [mine, places] = await Promise.all([
      rpc("mt_search_businesses", { p_q: q, p_city: "" }).catch(() => []),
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
        address: p.display_name, lat: +p.lat, lon: +p.lon, type: p.type }));
      location.hash = "#/lieu";
    });
  }
  si.oninput = debounce(() => doSearch(si.value));
  document.querySelectorAll("[data-chip]").forEach(ch =>
    ch.onclick = () => { si.value = t(ch.dataset.chip); doSearch(TYPE_LABELS[ch.dataset.chip]); si.focus(); });
}

function viewPlace(){
  const p = JSON.parse(sessionStorage.getItem("montour-place") || "{}");
  const invite = `Bonjour ${p.name || ""}, vos clients attendent debout ? Avec MonTour, ils prennent un ticket par QR code et voient leur place en direct. Voici le lien : ${location.origin}${location.pathname}`;
  app.innerHTML = `<section class="card" style="margin-top:26px">
    <span class="badge b-orange">${t("notYet")}</span>
    <h2 style="margin-top:10px">📍 ${esc(p.name || "")}</h2>
    <p class="muted">${esc(p.address || "")}</p><p>${t("notYetP")}</p>
    <a class="btn btn-gold btn-block" href="#/creer">${t("activate")}</a>
    <button id="inviteBtn" class="btn btn-blue btn-block" type="button" style="margin-top:10px">${t("invite")}</button>
  </section>`;
  sessionStorage.setItem("montour-prefill", JSON.stringify({ name: p.name || "" }));
  $("#inviteBtn").onclick = async () => {
    try { await navigator.clipboard.writeText(invite); toast("✓"); }
    catch(e) { prompt("", invite); } };
}

async function viewBusiness(code){
  app.innerHTML = `<section class="card" style="margin-top:26px"><p class="muted">…</p></section>`;
  let biz;
  try { biz = await rpc("mt_business_public", { p_code: code }); }
  catch(e) { biz = null; }
  if (!biz) { app.innerHTML = `<section class="card" style="margin-top:26px">
    <h2>${t("notFound")}</h2><a class="btn btn-blue" href="./">MonTour</a></section>`; return; }
  const c = COUNTRIES.find(x => x.code === state.countryCode);
  let selected = (biz.services.find(s => s.is_open) || biz.services[0] || {}).id;
  function render(){
    app.innerHTML = `
    <section class="card" style="margin-top:26px">
      <span class="badge b-blue">${esc(biz.code)}</span>
      <h2 style="margin-top:8px">${esc(biz.name)}</h2>
      <p class="muted">${esc(biz.type)} · 📍 ${esc(biz.city)}${biz.country ? ", " + esc(biz.country) : ""}</p>
      <h3>1 · ${t("chooseService")}</h3>
      ${biz.services.map(s => `<div class="service ${s.id===selected?"selected":""}" data-service="${s.id}"
          style="cursor:pointer">
        <strong>${esc(s.name)}</strong>
        <span class="badge ${s.is_open?"b-green":"b-red"}" style="float:right">${s.is_open?t("open"):t("closed")}</span>
        <div class="muted">👥 ${s.waiting} ${t("waiting")}${s.current ? ` · ${t("current")} : ${esc(s.current)}` : ""}
          · ⏱ ~${s.avg_minutes} ${t("min")}/personne</div></div>`).join("")}
      <h3>2 · ${t("yourInfo")}</h3>
      <label>${t("yourName")}</label>
      <input id="clientName" class="input" value="${esc(state.clientName || "")}" autocomplete="name">
      <label>${t("whatsapp")}</label>
      <input id="clientWa" class="input" type="tel" placeholder="${esc(c ? c.wa : "")}"
        value="${esc(state.clientWa || "")}" autocomplete="tel">
      <p class="muted">${t("waHelp")}</p>
      <button id="takeBtn" class="btn btn-gold btn-block" type="button">🎟️ ${t("takeTicket")}</button>
    </section>`;
    document.querySelectorAll("[data-service]").forEach(el =>
      el.onclick = () => { selected = el.dataset.service; render(); });
    $("#takeBtn").onclick = async () => {
      const name = $("#clientName").value.trim(), wa = $("#clientWa").value.trim();
      state.clientName = name; state.clientWa = wa; save();
      $("#takeBtn").disabled = true;
      try {
        const r = await rpc("mt_take_ticket",
          { p_code: biz.code, p_service: selected, p_name: name, p_whatsapp: wa });
        localStorage.setItem("montour-ticket", r.secret);
        location.hash = "#/ticket/" + r.secret;
      } catch(e) { toast(e.message || t("error")); $("#takeBtn").disabled = false; }
    };
  }
  render();
}

let ticketTimer = null;
async function viewTicket(secret){
  clearInterval(ticketTimer);
  async function refresh(){
    let s;
    try { s = await rpc("mt_ticket_status", { p_secret: secret }); }
    catch(e) { s = null; }
    if (!s) { app.innerHTML = `<section class="card" style="margin-top:26px"><h2>${t("notFound")}</h2></section>`;
      clearInterval(ticketTimer); return; }
    const ahead = s.ahead ?? 0;
    const statusHtml = s.status === "called"
      ? `<span class="badge b-green" style="font-size:16px;padding:8px 16px">🔔 ${t("yourTurn")}</span>`
      : s.status === "served" ? `<p><strong>${t("served")}</strong></p>`
      : s.status === "absent" ? `<p><strong>${t("absent")}</strong></p>`
      : ahead === 0 ? `<p><strong>${t("nobodyAhead")}</strong></p>`
      : `<p><strong>${ahead}</strong> ${t("ahead")} · ${t("estWait")} : ~${ahead * s.avg_minutes} ${t("min")}</p>`;
    if (s.status === "called" && navigator.vibrate) navigator.vibrate([200,100,200]);
    app.innerHTML = `<section class="card center" style="margin-top:26px">
      <p class="muted">${esc(s.business)} · ${esc(s.service)}</p>
      <div class="ticket-big">${esc(s.label)}</div>
      ${s.current && s.status === "waiting" ? `<p class="muted">${t("current")} : <strong>${esc(s.current)}</strong></p>` : ""}
      ${statusHtml}
      <p class="muted">${esc(s.client_name || "")}</p></section>`;
    if (["served","absent"].includes(s.status)) clearInterval(ticketTimer);
  }
  await refresh();
  ticketTimer = setInterval(refresh, 5000);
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
    <p class="muted">${t("pinHelp")}</p>
    <button id="createBtn" class="btn btn-gold btn-block" type="button">${t("createBtn")}</button>
  </section>`;
  $("#createBtn").onclick = async () => {
    const services = $("#bizServices").value.split("\n").map(s => s.trim()).filter(Boolean)
      .map(name => ({ name, avg_minutes: 10 }));
    $("#createBtn").disabled = true;
    try {
      const r = await rpc("mt_create_business", {
        p_name: $("#bizName").value.trim(), p_type: $("#bizType").value,
        p_city: $("#bizCity").value.trim(), p_country: $("#bizCountry").value.trim(),
        p_whatsapp: $("#bizWa").value.trim(), p_pin: $("#bizPin").value,
        p_services: services });
      sessionStorage.setItem("montour-dash",
        JSON.stringify({ code: r.code, pin: $("#bizPin").value }));
      viewCreated(r.code, $("#bizName").value.trim());
    } catch(e) { toast(e.message || t("error")); $("#createBtn").disabled = false; }
  };
}

function businessLink(code){ return `${location.origin}${location.pathname}#/e/${code}`; }
function qrDataUrl(text){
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
      <p>${t("posterP")}</p><p class="muted">${esc(link)}</p>
      <p><strong>${esc(code)}</strong></p>
    </div>
    <div style="display:grid;gap:10px;margin-top:14px" class="no-print">
      <button id="pdfBtn" class="btn btn-gold btn-block" type="button">⬇ ${t("downloadPdf")}</button>
      <button id="copyBtn" class="btn btn-blue btn-block" type="button">${t("copyLink")}</button>
      <a class="btn btn-green btn-block" href="#/commerce">${t("goDash")}</a>
    </div></section>`;
  $("#copyBtn").onclick = async () => {
    try { await navigator.clipboard.writeText(link); toast("✓ " + link); }
    catch(e) { prompt("", link); } };
  $("#pdfBtn").onclick = () => downloadPosterPdf(code, name, link);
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
BT /F1 11 Tf 60 160 Td (${escPdf(link)}) Tj ET`;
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
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob); a.download = `montour-affiche-${code}.pdf`;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 4000);
  };
  img.src = qrDataUrl(link);
}

let dashTimer = null;
function viewCommerceLogin(){
  const saved = JSON.parse(sessionStorage.getItem("montour-dash") || "{}");
  app.innerHTML = `<section class="card" style="margin-top:26px">
    <h2>🏪 ${t("login")}</h2>
    <label>${t("yourCode")}</label>
    <input id="dashCode" class="input" style="text-transform:uppercase" value="${esc(saved.code || "")}">
    <label>${t("pin")}</label>
    <input id="dashPin" class="input" type="password" inputmode="numeric" value="${esc(saved.pin || "")}">
    <button id="dashBtn" class="btn btn-gold btn-block" type="button">${t("loginBtn")}</button>
  </section>`;
  $("#dashBtn").onclick = () => {
    const code = $("#dashCode").value.trim().toUpperCase(), pin = $("#dashPin").value;
    sessionStorage.setItem("montour-dash", JSON.stringify({ code, pin }));
    viewDashboard(code, pin);
  };
  if (saved.code && saved.pin) viewDashboard(saved.code, saved.pin);
}
async function viewDashboard(code, pin){
  clearInterval(dashTimer);
  async function load(action){
    try {
      const d = action ? await action() : await rpc("mt_dashboard", { p_code: code, p_pin: pin });
      render(d);
    } catch(e) { toast(e.message || t("error")); clearInterval(dashTimer); viewCommerceLogin(); }
  }
  function render(d){
    const biz = d.business, tickets = d.tickets || [];
    const waiting = tickets.filter(x => x.status === "waiting").length;
    const called = tickets.filter(x => x.status === "called").length;
    app.innerHTML = `
    <section class="card" style="margin-top:26px">
      <span class="badge b-blue">${esc(biz.code)}</span>
      <h2 style="margin-top:8px">${esc(biz.name)}</h2>
      <p class="muted">${esc(biz.type)} · 📍 ${esc(biz.city)}</p>
      <div class="grid">
        <div class="stat" style="background:var(--orange)"><b>${waiting}</b>${t("statsWaiting")}</div>
        <div class="stat" style="background:var(--blue)"><b>${called}</b>${t("statsCalled")}</div>
        <div class="stat" style="background:var(--green)"><b>${d.served_today}</b>${t("statsServed")}</div>
        <div class="stat" style="background:var(--red)"><b>${d.absent_today}</b>${t("statsAbsent")}</div>
      </div>
      <div style="display:flex;gap:10px;flex-wrap:wrap;margin-top:14px">
        <button id="posterBtn" class="btn btn-blue btn-small" type="button">🖨️ ${t("poster")}</button>
        <button id="closeDayBtn" class="btn btn-red btn-small" type="button">${t("closeDay")}</button>
      </div>
    </section>
    ${biz.services.map(s => {
      const rows = tickets.filter(x => x.service_id === s.id);
      const next = rows.find(x => x.status === "waiting");
      return `<section class="card">
        <h2>${esc(s.name)}
          <span class="badge ${s.is_open?"b-green":"b-red"}">${s.is_open?t("open"):t("closed")}</span></h2>
        <button class="btn ${next?"btn-blue":""}" data-call="${s.id}" ${next?"":"disabled"}
          type="button" style="width:100%">🔔 ${next ? `${t("callNext")} (${esc(next.label)})` : t("nobodyWaiting")}</button>
        ${rows.map(x => `<div class="queue-row">
          <span class="label">${esc(x.label)}</span>
          <span>${esc(x.client_name || "—")}</span>
          <span class="badge ${x.status==="called"?"b-green":"b-orange"}">${x.status==="called"?t("statsCalled"):t("statsWaiting")}</span>
          <span class="row-actions">
            ${x.whatsapp ? `<a class="btn btn-green btn-small" target="_blank" rel="noopener"
              href="https://wa.me/${esc(x.whatsapp.replace(/[^0-9]/g,""))}?text=${encodeURIComponent(
                `MonTour : votre tour approche (${x.label}) chez ${biz.name}.`)}">${t("notify")}</a>` : ""}
            <button class="btn btn-green btn-small" data-set="${x.id}:served" type="button">${t("servedBtn")}</button>
            <button class="btn btn-red btn-small" data-set="${x.id}:absent" type="button">${t("absentBtn")}</button>
            ${x.status==="called" ? `<button class="btn btn-orange btn-small" data-set="${x.id}:called" type="button">${t("recall")}</button>` : ""}
          </span></div>`).join("")}
        <div style="display:flex;gap:8px;margin-top:12px;flex-wrap:wrap">
          <input class="input" data-walkin="${s.id}" placeholder="${t("yourName")}" style="flex:1;margin:0;min-width:160px">
          <button class="btn btn-blue btn-small" data-addwalkin="${s.id}" type="button">+ ${t("add")}</button>
          <button class="btn btn-orange btn-small" data-toggle="${s.id}" type="button">${s.is_open?t("closed"):t("open")}</button>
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
      load(() => rpc("mt_call_next", { p_code: code, p_pin: pin, p_service: b.dataset.call })));
    document.querySelectorAll("[data-set]").forEach(b => b.onclick = () => {
      const [id, status] = b.dataset.set.split(":");
      load(() => rpc("mt_set_ticket", { p_code: code, p_pin: pin, p_ticket: id, p_status: status })); });
    document.querySelectorAll("[data-addwalkin]").forEach(b => b.onclick = () => {
      const input = document.querySelector(`[data-walkin="${b.dataset.addwalkin}"]`);
      load(() => rpc("mt_add_walkin", { p_code: code, p_pin: pin,
        p_service: b.dataset.addwalkin, p_name: input.value.trim() })); });
    document.querySelectorAll("[data-toggle]").forEach(b => b.onclick = () =>
      load(() => rpc("mt_manage_service", { p_code: code, p_pin: pin, p_action: "toggle",
        p_service: b.dataset.toggle, p_name: "" })));
    $("#addServiceBtn").onclick = () =>
      load(() => rpc("mt_manage_service", { p_code: code, p_pin: pin, p_action: "add",
        p_service: null, p_name: $("#newService").value.trim() }));
    $("#closeDayBtn").onclick = () => { if (confirm(t("closeDay") + " ?"))
      load(() => rpc("mt_manage_service", { p_code: code, p_pin: pin, p_action: "close_day",
        p_service: null, p_name: "" })); };
    $("#posterBtn").onclick = () => viewCreated(code, biz.name);
  }
  await load();
  dashTimer = setInterval(() => load(), 8000);
}

/* ---------- Routeur ---------- */
function route(){
  clearInterval(ticketTimer); clearInterval(dashTimer);
  const h = location.hash || "#/";
  const mBiz = h.match(/^#\/e\/([A-Za-z0-9]+)/);
  const mTicket = h.match(/^#\/ticket\/([0-9a-f-]{36})/i);
  if (mBiz) viewBusiness(mBiz[1].toUpperCase());
  else if (mTicket) viewTicket(mTicket[1]);
  else if (h.startsWith("#/creer")) viewCreate();
  else if (h.startsWith("#/commerce")) viewCommerceLogin();
  else if (h.startsWith("#/lieu")) viewPlace();
  else viewHome();
  window.scrollTo(0, 0);
}
window.addEventListener("hashchange", route);
applyLang();
route();
