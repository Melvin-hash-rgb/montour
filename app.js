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
fr:{addPhoto:"Ajouter ma photo",changePhoto:"Changer ma photo",removePhoto:"Retirer",photoOptional:"Photo facultative, si vous voulez. Elle reste sur votre téléphone.",photoError:"Cette image n'a pas pu être lue. Essayez une autre photo.",intro1Title:"Bienvenue dans MonTour",intro1P:"Plus jamais une longue file d'attente. Cette application est pour vous.",introNext:"Suivant",introSkip:"Passer",introSkipAll:"Passer l'introduction",introBack:"Retour",introStart:"Commencer",intro2Title:"Connectez-vous ou inscrivez-vous",intro2P:"Mettez directement vos informations, sans mot de passe. Elles restent sur votre téléphone et rempliront vos tickets automatiquement.",intro2Note:"🔒 Aucun mot de passe. Vos informations restent sur ce téléphone.",intro3Title:"Comment ça marche ?",intro3P:"Trois étapes simples, et vous attendez où vous voulez.",step1Title:"Scannez le QR code",step1P:"À l'accueil de la clinique ou du commerce, scannez le QR code MonTour avec votre téléphone.",step2Title:"Voyez votre place en direct",step2P:"Prenez votre ticket et suivez votre place dans la file, sans rester debout.",step3Title:"Soyez appelé à votre tour",step3P:"Quand votre tour approche, MonTour vous prévient. Présentez-vous simplement au guichet.",intro4P:"Choisissez comment vous allez utiliser MonTour. Vous pourrez toujours changer plus tard.",welcomeTitle:"Bienvenue sur MonTour",welcomeLine1:"Bienvenue sur",whoAreYou:"Qui êtes-vous ?",cabinet:"Cabinets",welcomeP:"Votre ticket d'attente, sans faire la queue. Prenez votre place depuis votre téléphone, suivez la file en direct et revenez quand votre tour approche.",
 ben1:"Votre ticket en quelques secondes, par QR code",ben2:"Votre place en direct, sans rester debout",ben3:"Prévenu quand votre tour approche",
 iAmClient:"Je suis client",iAmClientP:"Je cherche un établissement et je prends mon ticket avec mon nom et mon numéro.",
 iAmBiz:"Je suis un commerce",iAmBizP:"Je reçois du public et je gère ma file d'attente depuis mon tableau de bord.",
 welcomeAgain:"Revoir l'introduction",navHome:"Accueil",navSearch:"Rechercher",navTicket:"Mon ticket",navBiz:"Commerce",
 secTitle:"Vos données sont protégées",secBiz:"Votre compte commerce est protégé par votre code de sécurité personnel. Sans lui, personne ne peut voir vos clients ni votre file. Après plusieurs essais incorrects, l'accès se verrouille automatiquement.",
 secClient:"Le client n'a pas de compte : il voit seulement son propre ticket, jamais ceux des autres, jamais vos données.",
 lock:"Verrouiller",locked:"Espace commerce verrouillé. Entrez votre PIN pour rouvrir.",
 sessionExpired:"Session expirée par sécurité. Entrez votre PIN pour continuer.",
 pinAttempts:"PIN incorrect. Plus que {n} essai(s) avant verrouillage temporaire.",
 pinLockedClient:"Trop d'essais. Réessayez dans {s} secondes.",
 noTicket:"Vous n'avez pas encore de ticket. Recherchez un établissement ou scannez son QR code.",
 noBizHere:"Aucun établissement MonTour dans cette ville pour l'instant. Recherchez un lieu ci-dessus, ou créez le vôtre.",
 createBiz:"Créer mon établissement",haveBiz:"J'ai déjà un établissement",
 pinStrong:"Choisissez un PIN de 6 chiffres si possible, gardez-le secret : il protège vos données et ouvre votre tableau de bord.",
 accountTitle:"Mon compte commerce",createAccount:"Créer mon compte",loginAccount:"Se connecter",
 fullName:"Votre nom complet",email:"Votre adresse email",phone:"Votre numéro de téléphone",
 emailOrPhone:"Email ou numéro de téléphone (au moins un des deux)",
 identifier:"Email ou numéro de téléphone",securityCode:"Votre code de sécurité (mot de passe)",
 securityCodeHelp:"6 caractères minimum. Gardez-le secret : il protège votre compte et vos établissements.",
 confirmCode:"Confirmez votre code de sécurité",codeMismatch:"Les deux codes ne sont pas identiques.",
 haveAccount:"J'ai déjà un compte",noAccount:"Pas encore de compte ? Créez-le",
 myBusinesses:"Mes établissements",helloName:"Bonjour {name}",logout:"Se déconnecter",
 lockedAccount:"Compte verrouillé par sécurité. Entrez votre code pour rouvrir.",
 unlock:"Déverrouiller",linkExisting:"Lier un établissement existant",
 linkP:"Vous avez déjà un code et un PIN ? Liez l'établissement à votre compte.",
 linkBtn:"Lier à mon compte",needAccountFirst:"Créez d'abord votre compte commerce : votre établissement sera lié à votre nom, votre email ou votre numéro.",
 legacyAccess:"Accès avec code + PIN",legacyP:"Personnel ou ancien établissement sans compte : entrez avec le code et le PIN.",
 backToAccount:"← Retour à mon compte",nameRequired:"Votre nom est obligatoire.",
 waRequired:"Votre numéro WhatsApp est obligatoire (8 chiffres minimum).",
 noBusinessYet:"Aucun établissement pour l'instant. Créez le premier, il sera lié à votre compte.",
 accountCreated:"Compte créé. Bienvenue {name} !",welcomeBack:"Bon retour {name} !",
install:"Installer l'application",downloadApp:"Télécharger l'application",
 installTitle:"Télécharger MonTour",installIntro:"Installez MonTour sur votre écran d'accueil, comme une vraie application.",
 installChrome:"Sur Android (Chrome)",installChrome1:"Touchez le menu ⋮ en haut à droite de Chrome.",
 installChrome2:"Touchez « Installer l'application ».",installIphone:"Sur iPhone (Safari)",
 installIphone1:"Touchez le bouton Partager.",installIphone2:"Touchez « Sur l'écran d'accueil ».",
 footer:"La file d'attente, sans attendre debout.",chooseCountry:"Choisissez votre pays",
 hero1:"Prenez votre ticket.",hero2:"Attendez où vous voulez.",heroP:"Scannez le QR code, prenez votre ticket sur votre téléphone, voyez votre place en direct et revenez quand votre tour approche.",
 where:"Où êtes-vous ?",country:"1 · Votre pays",city:"2 · Votre ville",typeCountry:"Tapez votre pays",typeCity:"Tapez votre ville",
 usePos:"Utiliser ma position",search:"Rechercher",searchPh:"Tapez un nom : clinique, collège, salon…",
 searchHelp:"Commencez à taper : MonTour trouve automatiquement les établissements autour de {city}. Touchez le bon pour entrer.",
 onMonTour:"sur MonTour",places:"Établissements qui utilisent MonTour",waiting:"en attente",open:"Ouvert",closed:"Fermé",
 receive:"Vous recevez du public ?",receiveP:"Affichez votre QR code, vos clients prennent leur ticket tout seuls, vous appelez le suivant en un clic.",
 create:"Créer mon établissement",dashboard:"Ouvrir mon tableau de bord",codePh:"Code de l'établissement (ex. K7P2QX)",enter:"Entrer",
 chooseService:"Choisissez votre guichet",yourInfo:"Vos coordonnées",yourName:"Votre nom",whatsapp:"Votre numéro WhatsApp",
 waHelp:"Nom et numéro obligatoires : l'établissement vous prévient sur WhatsApp quand votre tour approche. Aucun compte à créer.",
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
 error:"Un problème technique est survenu. Réessayez dans un instant.", errCodePin:"Code ou PIN incorrect.",errSession:"Session expirée. Reconnectez-vous.",errAccess:"Accès refusé ou session expirée. Reconnectez-vous.",errAccountNotFound:"Compte introuvable. Vérifiez l'email ou le numéro, ou créez un compte.",errAccountLockedMin:"Compte verrouillé après trop d'essais. Réessayez dans {n} minute(s).",errCodeWrongLocked:"Code de sécurité incorrect. Compte verrouillé 15 minutes.",errCodeWrongAttempts:"Code de sécurité incorrect. Plus que {n} essai(s).",errAlreadyLinked:"Cet établissement est déjà lié à un autre compte.",errAccessLockedMin:"Accès verrouillé après trop d'essais. Réessayez dans {n} minute(s).",errNameShort:"Nom trop court.",errPinShort:"PIN trop court (4 chiffres minimum).",errServiceClosed:"Guichet fermé ou introuvable.",errFullNameRequired:"Votre nom complet est obligatoire.",errEmailOrPhoneRequired:"Email ou numéro de téléphone obligatoire.",errEmailInvalid:"Adresse email invalide.",errPhoneInvalid:"Numéro de téléphone invalide.",errCodeTooShort:"Code de sécurité trop court (6 caractères minimum).",errEmailExists:"Un compte existe déjà avec cet email. Connectez-vous.",errPhoneExists:"Un compte existe déjà avec ce numéro. Connectez-vous.",notFound:"Établissement introuvable. Vérifiez le code.",
plans:"Formules",plansTitle:"Nos formules",plansP:"Choisissez la formule qui convient à votre établissement. Écrivez-nous sur WhatsApp, on active tout avec vous.",
 plansAuto:"Prix de lancement : il augmente automatiquement quand MonTour grandit, à partir de 10 établissements inscrits, puis à partir de 20.",plansTier:"Palier actuel : {n} établissement(s) inscrit(s). Les prix ci-dessous sont ceux de ce palier.",
 planSimple:"Simple",planPremium:"Premium",perMonth:"/ mois",cameroon:"Cameroun",montreal:"Montréal",
 planSimple1:"1 établissement",planSimple2:"Guichets illimités",planSimple3:"Tickets par QR code",planSimple4:"Appel du suivant en un clic",
 planPremium1:"Plusieurs établissements",planPremium2:"Statistiques de votre file",planPremium3:"Alertes WhatsApp pour vos clients",planPremium4:"Support prioritaire",
 chooseWhatsApp:"Choisir sur WhatsApp",planMsg:"Bonjour, je veux la formule {plan} MonTour ({price}).",
 patronTitle:"Tableau de bord du patron",patronBiz:"Établissements",patronWaiting:"En attente maintenant",patronCountries:"Pays",
 patronList:"Tous les établissements",patronDenied:"Cette page est réservée au patron de MonTour. Connectez-vous avec le compte du patron.",
 patronNote:"Note honnête : les RPC actuels donnent la liste des établissements et le nombre de clients en attente maintenant. Le total des tickets du jour (servis, absents) n'est pas encore disponible côté base : il faudra une fonction de statistiques dédiée. La recherche peut aussi limiter le nombre de résultats affichés.",
 patronLoading:"Chargement des établissements…",patronEmpty:"Aucun établissement trouvé pour l'instant.",patronOpen:"Ouvrir",
  clinic:"Cliniques",school:"Écoles",office:"Bureaux",salon:"Salons",garage:"Garages",shop:"Commerces",change:"Changer"},
en:{addPhoto:"Add my photo",changePhoto:"Change my photo",removePhoto:"Remove",photoOptional:"Optional photo, if you want. It stays on your phone.",photoError:"This image could not be read. Try another photo.",intro1Title:"Welcome to MonTour",intro1P:"Never a long waiting line again. This app is for you.",introNext:"Next",introSkip:"Skip",introSkipAll:"Skip the introduction",introBack:"Back",introStart:"Get started",intro2Title:"Log in or sign up",intro2P:"Enter your details directly, with no password. They stay on your phone and will fill in your tickets automatically.",intro2Note:"🔒 No password. Your details stay on this phone.",intro3Title:"How does it work?",intro3P:"Three simple steps, and you wait wherever you want.",step1Title:"Scan the QR code",step1P:"At the clinic or business reception, scan the MonTour QR code with your phone.",step2Title:"See your place live",step2P:"Take your ticket and follow your place in the queue, without standing.",step3Title:"Get called on your turn",step3P:"When your turn approaches, MonTour warns you. Simply come to the counter.",intro4P:"Choose how you will use MonTour. You can always change later.",welcomeTitle:"Welcome to MonTour",welcomeLine1:"Welcome to",whoAreYou:"Who are you?",cabinet:"Practices",welcomeP:"Your waiting ticket, without standing in line. Take your place from your phone, follow the queue live and come back when your turn approaches.",
 ben1:"Your ticket in seconds, by QR code",ben2:"Your place live, without standing",ben3:"Warned when your turn approaches",
 iAmClient:"I am a client",iAmClientP:"I look for a place and take my ticket with my name and my number.",
 iAmBiz:"I am a business",iAmBizP:"I serve the public and manage my queue from my dashboard.",
 welcomeAgain:"See the introduction again",navHome:"Home",navSearch:"Search",navTicket:"My ticket",navBiz:"Business",
 secTitle:"Your data is protected",secBiz:"Your business account is protected by your personal security code. Without it, nobody can see your clients or your queue. After several wrong attempts, access locks automatically.",
 secClient:"Clients have no account: they only see their own ticket, never other people's, never your data.",
 lock:"Lock",locked:"Business area locked. Enter your PIN to reopen.",
 sessionExpired:"Session expired for security. Enter your PIN to continue.",
 pinAttempts:"Wrong PIN. {n} attempt(s) left before temporary lock.",
 pinLockedClient:"Too many attempts. Try again in {s} seconds.",
 noTicket:"You have no ticket yet. Search for a place or scan its QR code.",
 noBizHere:"No MonTour business in this city yet. Search for a place above, or create yours.",
 createBiz:"Create my business",haveBiz:"I already have a business",
 pinStrong:"Choose a 6-digit PIN if possible and keep it secret: it protects your data and opens your dashboard.",
 accountTitle:"My business account",createAccount:"Create my account",loginAccount:"Log in",
 fullName:"Your full name",email:"Your email address",phone:"Your phone number",
 emailOrPhone:"Email or phone number (at least one of the two)",
 identifier:"Email or phone number",securityCode:"Your security code (password)",
 securityCodeHelp:"At least 6 characters. Keep it secret: it protects your account and your businesses.",
 confirmCode:"Confirm your security code",codeMismatch:"The two codes do not match.",
 haveAccount:"I already have an account",noAccount:"No account yet? Create one",
 myBusinesses:"My businesses",helloName:"Hello {name}",logout:"Log out",
 lockedAccount:"Account locked for security. Enter your code to reopen.",
 unlock:"Unlock",linkExisting:"Link an existing business",
 linkP:"Already have a code and PIN? Link the business to your account.",
 linkBtn:"Link to my account",needAccountFirst:"First create your business account: your business will be linked to your name, email or number.",
 legacyAccess:"Access with code + PIN",legacyP:"Staff or older business without an account: enter with the code and PIN.",
 backToAccount:"← Back to my account",nameRequired:"Your name is required.",
 waRequired:"Your WhatsApp number is required (at least 8 digits).",
 noBusinessYet:"No business yet. Create the first one, it will be linked to your account.",
 accountCreated:"Account created. Welcome {name}!",welcomeBack:"Welcome back {name}!",
install:"Install the app",downloadApp:"Download the app",
 installTitle:"Download MonTour",installIntro:"Install MonTour on your home screen, like a real app.",
 installChrome:"On Android (Chrome)",installChrome1:"Tap the ⋮ menu at the top right of Chrome.",
 installChrome2:"Tap “Install app”.",installIphone:"On iPhone (Safari)",
 installIphone1:"Tap the Share button.",installIphone2:"Tap “Add to Home Screen”.",
 footer:"The queue, without standing in line.",chooseCountry:"Choose your country",
 hero1:"Take your ticket.",hero2:"Wait wherever you want.",heroP:"Scan the QR code, take your ticket on your phone, see your place live and come back when your turn approaches.",
 where:"Where are you?",country:"1 · Your country",city:"2 · Your city",typeCountry:"Type your country",typeCity:"Type your city",
 usePos:"Use my location",search:"Search",searchPh:"Type a name: clinic, college, salon…",
 searchHelp:"Start typing: MonTour automatically finds places around {city}. Tap the right one to enter.",
 onMonTour:"on MonTour",places:"Places using MonTour",waiting:"waiting",open:"Open",closed:"Closed",
 receive:"Do you serve the public?",receiveP:"Display your QR code, your clients take their ticket themselves, you call the next one in one click.",
 create:"Create my business",dashboard:"Open my dashboard",codePh:"Business code (e.g. K7P2QX)",enter:"Enter",
 chooseService:"Choose your counter",yourInfo:"Your details",yourName:"Your name",whatsapp:"Your WhatsApp number",
 waHelp:"Name and number required: the business warns you on WhatsApp when your turn approaches. No account to create.",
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
 error:"A technical problem occurred. Please try again in a moment.", errCodePin:"Wrong code or PIN.",errSession:"Session expired. Please log in again.",errAccess:"Access denied or session expired. Please log in again.",errAccountNotFound:"Account not found. Check the email or number, or create an account.",errAccountLockedMin:"Account locked after too many attempts. Try again in {n} minute(s).",errCodeWrongLocked:"Wrong security code. Account locked for 15 minutes.",errCodeWrongAttempts:"Wrong security code. {n} attempt(s) left.",errAlreadyLinked:"This business is already linked to another account.",errAccessLockedMin:"Access locked after too many attempts. Try again in {n} minute(s).",errNameShort:"Name too short.",errPinShort:"PIN too short (at least 4 digits).",errServiceClosed:"Counter closed or not found.",errFullNameRequired:"Your full name is required.",errEmailOrPhoneRequired:"Email or phone number required.",errEmailInvalid:"Invalid email address.",errPhoneInvalid:"Invalid phone number.",errCodeTooShort:"Security code too short (at least 6 characters).",errEmailExists:"An account already exists with this email. Please log in.",errPhoneExists:"An account already exists with this number. Please log in.",notFound:"Business not found. Check the code.",
plans:"Plans",plansTitle:"Our plans",plansP:"Choose the plan that fits your business. Message us on WhatsApp and we activate everything with you.",
 plansAuto:"Launch price: it rises automatically as MonTour grows, from 10 registered businesses, then from 20.",plansTier:"Current tier: {n} registered business(es). The prices below are this tier's prices.",
 planSimple:"Simple",planPremium:"Premium",perMonth:"/ month",cameroon:"Cameroon",montreal:"Montreal",
 planSimple1:"1 business",planSimple2:"Unlimited counters",planSimple3:"QR-code tickets",planSimple4:"Call the next in one click",
 planPremium1:"Several businesses",planPremium2:"Queue statistics",planPremium3:"WhatsApp alerts for your clients",planPremium4:"Priority support",
 chooseWhatsApp:"Choose on WhatsApp",planMsg:"Hello, I want the MonTour {plan} plan ({price}).",
 patronTitle:"Owner dashboard",patronBiz:"Businesses",patronWaiting:"Waiting now",patronCountries:"Countries",
 patronList:"All businesses",patronDenied:"This page is reserved for the MonTour owner. Log in with the owner account.",
 patronNote:"Honest note: the current RPCs provide the business list and how many clients are waiting now. Today's ticket total (served, absent) is not available from the database yet: a dedicated statistics function is needed. Search may also cap the number of results shown.",
 patronLoading:"Loading businesses…",patronEmpty:"No business found yet.",patronOpen:"Open",
  clinic:"Clinics",school:"Schools",office:"Offices",salon:"Salons",garage:"Garages",shop:"Shops",change:"Change"},
es:{addPhoto:"Añadir mi foto",changePhoto:"Cambiar mi foto",removePhoto:"Quitar",photoOptional:"Foto opcional, si quiere. Queda en su teléfono.",photoError:"No se pudo leer esta imagen. Pruebe otra foto.",intro1Title:"Bienvenido a MonTour",intro1P:"Nunca más una larga fila de espera. Esta aplicación es para usted.",introNext:"Siguiente",introSkip:"Saltar",introSkipAll:"Saltar la introducción",introBack:"Volver",introStart:"Empezar",intro2Title:"Inicie sesión o regístrese",intro2P:"Ingrese directamente sus datos, sin contraseña. Quedan en su teléfono y completarán sus turnos automáticamente.",intro2Note:"🔒 Sin contraseña. Sus datos quedan en este teléfono.",intro3Title:"¿Cómo funciona?",intro3P:"Tres pasos simples, y usted espera donde quiera.",step1Title:"Escanee el código QR",step1P:"En la recepción de la clínica o del negocio, escanee el código QR de MonTour con su teléfono.",step2Title:"Vea su lugar en directo",step2P:"Tome su turno y siga su lugar en la fila, sin estar de pie.",step3Title:"Le llaman en su turno",step3P:"Cuando se acerque su turno, MonTour le avisa. Solo acérquese a la ventanilla.",intro4P:"Elija cómo va a usar MonTour. Siempre podrá cambiar después.",welcomeTitle:"Bienvenido a MonTour",welcomeLine1:"Bienvenido a",whoAreYou:"¿Quién es usted?",cabinet:"Consultorios",welcomeP:"Su turno de espera, sin hacer fila. Tome su lugar desde su teléfono, siga la fila en directo y vuelva cuando se acerque su turno.",
 ben1:"Su turno en segundos, por código QR",ben2:"Su lugar en directo, sin estar de pie",ben3:"Avisado cuando se acerque su turno",
 iAmClient:"Soy cliente",iAmClientP:"Busco un lugar y tomo mi turno con mi nombre y mi número.",
 iAmBiz:"Soy un negocio",iAmBizP:"Atiendo al público y gestiono mi fila desde mi panel.",
 welcomeAgain:"Ver de nuevo la introducción",navHome:"Inicio",navSearch:"Buscar",navTicket:"Mi turno",navBiz:"Negocio",
 secTitle:"Sus datos están protegidos",secBiz:"Su cuenta de negocio está protegida por su código de seguridad personal. Sin él, nadie puede ver sus clientes ni su fila. Tras varios intentos incorrectos, el acceso se bloquea automáticamente.",
 secClient:"El cliente no tiene cuenta: solo ve su propio turno, nunca los de otros, nunca sus datos.",
 lock:"Bloquear",locked:"Área del negocio bloqueada. Ingrese su PIN para reabrir.",
 sessionExpired:"Sesión expirada por seguridad. Ingrese su PIN para continuar.",
 pinAttempts:"PIN incorrecto. Quedan {n} intento(s) antes del bloqueo temporal.",
 pinLockedClient:"Demasiados intentos. Reinténtelo en {s} segundos.",
 noTicket:"Aún no tiene turno. Busque un lugar o escanee su código QR.",
 noBizHere:"Aún no hay negocios MonTour en esta ciudad. Busque un lugar arriba o cree el suyo.",
 createBiz:"Crear mi negocio",haveBiz:"Ya tengo un negocio",
 pinStrong:"Elija un PIN de 6 dígitos si es posible y guárdelo en secreto: protege sus datos y abre su panel.",
 accountTitle:"Mi cuenta de negocio",createAccount:"Crear mi cuenta",loginAccount:"Iniciar sesión",
 fullName:"Su nombre completo",email:"Su dirección de email",phone:"Su número de teléfono",
 emailOrPhone:"Email o número de teléfono (al menos uno de los dos)",
 identifier:"Email o número de teléfono",securityCode:"Su código de seguridad (contraseña)",
 securityCodeHelp:"Mínimo 6 caracteres. Guárdelo en secreto: protege su cuenta y sus negocios.",
 confirmCode:"Confirme su código de seguridad",codeMismatch:"Los dos códigos no coinciden.",
 haveAccount:"Ya tengo una cuenta",noAccount:"¿Aún sin cuenta? Créela",
 myBusinesses:"Mis negocios",helloName:"Hola {name}",logout:"Cerrar sesión",
 lockedAccount:"Cuenta bloqueada por seguridad. Ingrese su código para reabrir.",
 unlock:"Desbloquear",linkExisting:"Vincular un negocio existente",
 linkP:"¿Ya tiene un código y un PIN? Vincule el negocio a su cuenta.",
 linkBtn:"Vincular a mi cuenta",needAccountFirst:"Primero cree su cuenta de negocio: su negocio quedará vinculado a su nombre, email o número.",
 legacyAccess:"Acceso con código + PIN",legacyP:"Personal o negocio antiguo sin cuenta: entre con el código y el PIN.",
 backToAccount:"← Volver a mi cuenta",nameRequired:"Su nombre es obligatorio.",
 waRequired:"Su número de WhatsApp es obligatorio (mínimo 8 dígitos).",
 noBusinessYet:"Aún ningún negocio. Cree el primero, quedará vinculado a su cuenta.",
 accountCreated:"Cuenta creada. ¡Bienvenido {name}!",welcomeBack:"¡Bienvenido de nuevo {name}!",
install:"Instalar la aplicación",downloadApp:"Descargar la aplicación",
 installTitle:"Descargar MonTour",installIntro:"Instale MonTour en su pantalla de inicio, como una aplicación de verdad.",
 installChrome:"En Android (Chrome)",installChrome1:"Toque el menú ⋮ arriba a la derecha de Chrome.",
 installChrome2:"Toque «Instalar la aplicación».",installIphone:"En iPhone (Safari)",
 installIphone1:"Toque el botón Compartir.",installIphone2:"Toque «Añadir a la pantalla de inicio».",
 footer:"La fila, sin esperar de pie.",chooseCountry:"Elija su país",
 hero1:"Tome su turno.",hero2:"Espere donde quiera.",heroP:"Escanee el código QR, tome su turno en su teléfono, vea su lugar en directo y vuelva cuando se acerque su turno.",
 where:"¿Dónde está usted?",country:"1 · Su país",city:"2 · Su ciudad",typeCountry:"Escriba su país",typeCity:"Escriba su ciudad",
 usePos:"Usar mi ubicación",search:"Buscar",searchPh:"Escriba un nombre: clínica, colegio, salón…",
 searchHelp:"Empiece a escribir: MonTour encuentra automáticamente los lugares cerca de {city}. Toque el correcto para entrar.",
 onMonTour:"en MonTour",places:"Lugares que usan MonTour",waiting:"esperando",open:"Abierto",closed:"Cerrado",
 receive:"¿Atiende al público?",receiveP:"Muestre su código QR, sus clientes toman su turno solos, usted llama al siguiente en un clic.",
 create:"Crear mi negocio",dashboard:"Abrir mi panel",codePh:"Código del negocio (ej. K7P2QX)",enter:"Entrar",
 chooseService:"Elija su ventanilla",yourInfo:"Sus datos",yourName:"Su nombre",whatsapp:"Su número de WhatsApp",
 waHelp:"Nombre y número obligatorios: el negocio le avisa por WhatsApp cuando se acerque su turno. Sin crear cuenta.",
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
 error:"Ocurrió un problema técnico. Inténtelo de nuevo en un momento.", errCodePin:"Código o PIN incorrecto.",errSession:"Sesión expirada. Inicie sesión de nuevo.",errAccess:"Acceso denegado o sesión expirada. Inicie sesión de nuevo.",errAccountNotFound:"Cuenta no encontrada. Verifique el email o el número, o cree una cuenta.",errAccountLockedMin:"Cuenta bloqueada tras demasiados intentos. Reinténtelo en {n} minuto(s).",errCodeWrongLocked:"Código de seguridad incorrecto. Cuenta bloqueada 15 minutos.",errCodeWrongAttempts:"Código de seguridad incorrecto. Quedan {n} intento(s).",errAlreadyLinked:"Este negocio ya está vinculado a otra cuenta.",errAccessLockedMin:"Acceso bloqueado tras demasiados intentos. Reinténtelo en {n} minuto(s).",errNameShort:"Nombre demasiado corto.",errPinShort:"PIN demasiado corto (mínimo 4 dígitos).",errServiceClosed:"Ventanilla cerrada o no encontrada.",errFullNameRequired:"Su nombre completo es obligatorio.",errEmailOrPhoneRequired:"Email o número de teléfono obligatorio.",errEmailInvalid:"Dirección de email inválida.",errPhoneInvalid:"Número de teléfono inválido.",errCodeTooShort:"Código de seguridad demasiado corto (mínimo 6 caracteres).",errEmailExists:"Ya existe una cuenta con este email. Inicie sesión.",errPhoneExists:"Ya existe una cuenta con este número. Inicie sesión.",notFound:"Negocio no encontrado. Verifique el código.",
plans:"Planes",plansTitle:"Nuestros planes",plansP:"Elija el plan adecuado para su negocio. Escríbanos por WhatsApp y activamos todo con usted.",
 plansAuto:"Precio de lanzamiento: sube automáticamente cuando MonTour crece, a partir de 10 negocios registrados, y luego a partir de 20.",plansTier:"Nivel actual: {n} negocio(s) registrado(s). Los precios de abajo son los de este nivel.",
 planSimple:"Simple",planPremium:"Premium",perMonth:"/ mes",cameroon:"Camerún",montreal:"Montreal",
 planSimple1:"1 negocio",planSimple2:"Ventanillas ilimitadas",planSimple3:"Turnos por código QR",planSimple4:"Llamar al siguiente en un clic",
 planPremium1:"Varios negocios",planPremium2:"Estadísticas de su fila",planPremium3:"Alertas WhatsApp para sus clientes",planPremium4:"Soporte prioritario",
 chooseWhatsApp:"Elegir por WhatsApp",planMsg:"Hola, quiero el plan {plan} de MonTour ({price}).",
 patronTitle:"Panel del dueño",patronBiz:"Negocios",patronWaiting:"Esperando ahora",patronCountries:"Países",
 patronList:"Todos los negocios",patronDenied:"Esta página está reservada al dueño de MonTour. Inicie sesión con la cuenta del dueño.",
 patronNote:"Nota honesta: los RPC actuales dan la lista de negocios y cuántos clientes esperan ahora. El total de turnos del día (atendidos, ausentes) aún no está disponible en la base: hace falta una función de estadísticas dedicada. La búsqueda también puede limitar los resultados mostrados.",
 patronLoading:"Cargando negocios…",patronEmpty:"Aún no se encontró ningún negocio.",patronOpen:"Abrir",
  clinic:"Clínicas",school:"Escuelas",office:"Oficinas",salon:"Salones",garage:"Talleres",shop:"Comercios",change:"Cambiar"},
 de: {"addPhoto":"Mein Foto hinzufügen","changePhoto":"Mein Foto ändern","removePhoto":"Entfernen","photoOptional":"Foto optional, wenn Sie möchten. Es bleibt auf Ihrem Telefon.","photoError":"Dieses Bild konnte nicht gelesen werden. Versuchen Sie es mit einem anderen Foto.","intro1Title":"Willkommen bei MonTour","intro1P":"Nie wieder eine lange Warteschlange. Diese App ist für Sie.","introNext":"Weiter","introSkip":"Überspringen","introSkipAll":"Einführung überspringen","introBack":"Zurück","introStart":"Los geht's","intro2Title":"Melden Sie sich an oder registrieren Sie sich","intro2P":"Geben Sie Ihre Informationen direkt ein, ohne Passwort. Sie bleiben auf Ihrem Telefon und füllen Ihre Tickets automatisch aus.","intro2Note":"🔒 Kein Passwort. Ihre Informationen bleiben auf diesem Telefon.","intro3Title":"Wie funktioniert es?","intro3P":"Drei einfache Schritte, und Sie warten, wo Sie möchten.","step1Title":"Scannen Sie den QR-Code","step1P":"Scannen Sie am Empfang der Klinik oder des Geschäfts den MonTour-QR-Code mit Ihrem Telefon.","step2Title":"Sehen Sie Ihren Platz live","step2P":"Nehmen Sie Ihr Ticket und verfolgen Sie Ihren Platz in der Warteschlange, ohne stehen zu bleiben.","step3Title":"Werden Sie aufgerufen, wenn Sie an der Reihe sind","step3P":"Wenn Ihre Reihe näher rückt, benachrichtigt MonTour Sie. Melden Sie sich einfach am Schalter.","intro4P":"Wählen Sie, wie Sie MonTour nutzen werden. Sie können es später jederzeit ändern.","welcomeTitle":"Willkommen bei MonTour","welcomeLine1":"Willkommen bei","whoAreYou":"Wer sind Sie?","cabinet":"Kanzleien","welcomeP":"Ihr Warteticket, ohne Schlange zu stehen. Nehmen Sie Ihren Platz über Ihr Telefon ein, verfolgen Sie die Warteschlange live und kommen Sie zurück, wenn Ihre Reihe näher rückt.","ben1":"Ihr Ticket in wenigen Sekunden, per QR-Code","ben2":"Ihr Platz live, ohne stehen zu bleiben","ben3":"Benachrichtigung, wenn Ihre Reihe näher rückt","iAmClient":"Ich bin Kunde","iAmClientP":"Ich suche eine Einrichtung und nehme mein Ticket mit meinem Namen und meiner Nummer.","iAmBiz":"Ich bin ein Geschäft","iAmBizP":"Ich empfange Publikum und verwalte meine Warteschlange über mein Dashboard.","welcomeAgain":"Einführung erneut ansehen","navHome":"Startseite","navSearch":"Suchen","navTicket":"Mein Ticket","navBiz":"Geschäft","secTitle":"Ihre Daten sind geschützt","secBiz":"Ihr Geschäftskonto ist durch Ihren persönlichen Sicherheitscode geschützt. Ohne ihn kann niemand Ihre Kunden oder Ihre Warteschlange sehen. Nach mehreren falschen Versuchen wird der Zugang automatisch gesperrt.","secClient":"Der Kunde hat kein Konto: Er sieht nur sein eigenes Ticket, niemals die der anderen, niemals Ihre Daten.","lock":"Sperren","locked":"Geschäftsbereich gesperrt. Geben Sie Ihre PIN ein, um ihn wieder zu öffnen.","sessionExpired":"Sitzung aus Sicherheitsgründen abgelaufen. Geben Sie Ihre PIN ein, um fortzufahren.","pinAttempts":"Falsche PIN. Noch {n} Versuch(e) vor der vorübergehenden Sperrung.","pinLockedClient":"Zu viele Versuche. Versuchen Sie es in {s} Sekunden erneut.","noTicket":"Sie haben noch kein Ticket. Suchen Sie eine Einrichtung oder scannen Sie ihren QR-Code.","noBizHere":"Noch keine MonTour-Einrichtung in dieser Stadt. Suchen Sie oben einen Ort oder erstellen Sie Ihre eigene.","createBiz":"Meine Einrichtung erstellen","haveBiz":"Ich habe bereits eine Einrichtung","pinStrong":"Wählen Sie nach Möglichkeit eine 6-stellige PIN und halten Sie sie geheim: Sie schützt Ihre Daten und öffnet Ihr Dashboard.","accountTitle":"Mein Geschäftskonto","createAccount":"Mein Konto erstellen","loginAccount":"Anmelden","fullName":"Ihr vollständiger Name","email":"Ihre E-Mail-Adresse","phone":"Ihre Telefonnummer","emailOrPhone":"E-Mail oder Telefonnummer (mindestens eines von beiden)","identifier":"E-Mail oder Telefonnummer","securityCode":"Ihr Sicherheitscode (Passwort)","securityCodeHelp":"Mindestens 6 Zeichen. Halten Sie ihn geheim: Er schützt Ihr Konto und Ihre Einrichtungen.","confirmCode":"Bestätigen Sie Ihren Sicherheitscode","codeMismatch":"Die beiden Codes sind nicht identisch.","haveAccount":"Ich habe bereits ein Konto","noAccount":"Noch kein Konto? Erstellen Sie es","myBusinesses":"Meine Einrichtungen","helloName":"Hallo {name}","logout":"Abmelden","lockedAccount":"Konto aus Sicherheitsgründen gesperrt. Geben Sie Ihren Code ein, um es wieder zu öffnen.","unlock":"Entsperren","linkExisting":"Eine bestehende Einrichtung verknüpfen","linkP":"Haben Sie bereits einen Code und eine PIN? Verknüpfen Sie die Einrichtung mit Ihrem Konto.","linkBtn":"Mit meinem Konto verknüpfen","needAccountFirst":"Erstellen Sie zuerst Ihr Geschäftskonto: Ihre Einrichtung wird mit Ihrem Namen, Ihrer E-Mail oder Ihrer Nummer verknüpft.","legacyAccess":"Zugang mit Code + PIN","legacyP":"Personal oder alte Einrichtung ohne Konto: Treten Sie mit dem Code und der PIN ein.","backToAccount":"← Zurück zu meinem Konto","nameRequired":"Ihr Name ist erforderlich.","waRequired":"Ihre WhatsApp-Nummer ist erforderlich (mindestens 8 Ziffern).","noBusinessYet":"Noch keine Einrichtung. Erstellen Sie die erste, sie wird mit Ihrem Konto verknüpft.","accountCreated":"Konto erstellt. Willkommen {name}!","welcomeBack":"Willkommen zurück {name}!","install":"App installieren","downloadApp":"App herunterladen","installTitle":"MonTour herunterladen","installIntro":"Installieren Sie MonTour auf Ihrem Startbildschirm, wie eine echte App.","installChrome":"Auf Android (Chrome)","installChrome1":"Tippen Sie oben rechts in Chrome auf das Menü ⋮.","installChrome2":"Tippen Sie auf „App installieren“.","installIphone":"Auf dem iPhone (Safari)","installIphone1":"Tippen Sie auf die Schaltfläche „Teilen“.","installIphone2":"Tippen Sie auf „Zum Home-Bildschirm“.","footer":"Die Warteschlange, ohne im Stehen zu warten.","chooseCountry":"Wählen Sie Ihr Land","hero1":"Nehmen Sie Ihr Ticket.","hero2":"Warten Sie, wo Sie möchten.","heroP":"Scannen Sie den QR-Code, nehmen Sie Ihr Ticket auf Ihrem Telefon, sehen Sie Ihren Platz live und kommen Sie zurück, wenn Ihre Reihe näher rückt.","where":"Wo sind Sie?","country":"1 · Ihr Land","city":"2 · Ihre Stadt","typeCountry":"Geben Sie Ihr Land ein","typeCity":"Geben Sie Ihre Stadt ein","usePos":"Meinen Standort verwenden","search":"Suchen","searchPh":"Geben Sie einen Namen ein: Klinik, Schule, Salon…","searchHelp":"Beginnen Sie zu tippen: MonTour findet automatisch die Einrichtungen rund um {city}. Tippen Sie auf die richtige, um einzutreten.","onMonTour":"auf MonTour","places":"Einrichtungen, die MonTour nutzen","waiting":"wartend","open":"Geöffnet","closed":"Geschlossen","receive":"Empfangen Sie Publikum?","receiveP":"Zeigen Sie Ihren QR-Code, Ihre Kunden nehmen ihre Tickets selbst, Sie rufen den Nächsten mit einem Klick auf.","create":"Meine Einrichtung erstellen","dashboard":"Mein Dashboard öffnen","codePh":"Code der Einrichtung (z. B. K7P2QX)","enter":"Eintreten","chooseService":"Wählen Sie Ihren Schalter","yourInfo":"Ihre Kontaktdaten","yourName":"Ihr Name","whatsapp":"Ihre WhatsApp-Nummer","waHelp":"Name und Nummer erforderlich: Die Einrichtung benachrichtigt Sie auf WhatsApp, wenn Ihre Reihe näher rückt. Kein Konto zu erstellen.","takeTicket":"Mein Ticket nehmen","nobodyAhead":"Niemand vor Ihnen: Sie werden sehr schnell aufgerufen.","ahead":"Person(en) vor Ihnen","estWait":"Geschätzte Wartezeit","min":"Min.","yourTurn":"Sie sind an der Reihe! Melden Sie sich am Schalter.","served":"Sie wurden bedient. Danke!","absent":"Sie wurden als abwesend markiert. Nehmen Sie bei Bedarf ein neues Ticket.","current":"Laufend","notYet":"Noch nicht auf MonTour","notYetP":"Dieser Ort existiert, hat MonTour aber noch nicht aktiviert. Dort kann derzeit kein Ticket genommen werden.","activate":"Das ist meine Einrichtung — sie aktivieren","invite":"Einladungsnachricht kopieren","bizName":"Name der Einrichtung","bizType":"Typ","services":"Schalter (einer pro Zeile)","pin":"PIN-Code des Geschäfts (mindestens 4 Ziffern)","pinHelp":"Halten Sie sie geheim: Sie dient zum Öffnen Ihres Dashboards.","createBtn":"Erstellen und meinen QR-Code erhalten","created":"Ihre Einrichtung ist erstellt!","yourCode":"Ihr Code","poster":"QR-Code-Plakat zum Ausdrucken","posterP":"Scannen, um Ihr Ticket zu nehmen","downloadPdf":"Plakat als PDF herunterladen","copyLink":"Link kopieren","goDash":"Zum Dashboard gehen","login":"Geschäftsbereich","loginBtn":"Öffnen","callNext":"Den Nächsten aufrufen","nobodyWaiting":"Niemand wartet","servedBtn":"Bedient","absentBtn":"Abwesend","recall":"Erneut aufrufen","notify":"Auf WhatsApp benachrichtigen","addWalkin":"Einen Kunden ohne Telefon hinzufügen","add":"Hinzufügen","addService":"Einen Schalter hinzufügen","closeDay":"Tag abschließen","statsWaiting":"Wartend","statsCalled":"Aufgerufen","statsServed":"Heute bedient","statsAbsent":"Abwesend","error":"Ein technisches Problem ist aufgetreten. Versuchen Sie es in einem Moment erneut.","errCodePin":"Falscher Code oder falsche PIN.","errSession":"Sitzung abgelaufen. Melden Sie sich erneut an.","errAccess":"Zugang verweigert oder Sitzung abgelaufen. Melden Sie sich erneut an.","errAccountNotFound":"Konto nicht gefunden. Überprüfen Sie die E-Mail oder die Nummer oder erstellen Sie ein Konto.","errAccountLockedMin":"Konto nach zu vielen Versuchen gesperrt. Versuchen Sie es in {n} Minute(n) erneut.","errCodeWrongLocked":"Falscher Sicherheitscode. Konto für 15 Minuten gesperrt.","errCodeWrongAttempts":"Falscher Sicherheitscode. Noch {n} Versuch(e).","errAlreadyLinked":"Diese Einrichtung ist bereits mit einem anderen Konto verknüpft.","errAccessLockedMin":"Zugang nach zu vielen Versuchen gesperrt. Versuchen Sie es in {n} Minute(n) erneut.","errNameShort":"Name zu kurz.","errPinShort":"PIN zu kurz (mindestens 4 Ziffern).","errServiceClosed":"Schalter geschlossen oder nicht gefunden.","errFullNameRequired":"Ihr vollständiger Name ist erforderlich.","errEmailOrPhoneRequired":"E-Mail oder Telefonnummer erforderlich.","errEmailInvalid":"Ungültige E-Mail-Adresse.","errPhoneInvalid":"Ungültige Telefonnummer.","errCodeTooShort":"Sicherheitscode zu kurz (mindestens 6 Zeichen).","errEmailExists":"Es existiert bereits ein Konto mit dieser E-Mail. Melden Sie sich an.","errPhoneExists":"Es existiert bereits ein Konto mit dieser Nummer. Melden Sie sich an.","notFound":"Einrichtung nicht gefunden. Überprüfen Sie den Code.","plans":"Tarife","plansTitle":"Unsere Tarife","plansP":"Wählen Sie den Tarif, der zu Ihrer Einrichtung passt. Schreiben Sie uns auf WhatsApp, wir aktivieren alles mit Ihnen.","plansAuto":"Einführungspreis: Er steigt automatisch, wenn MonTour wächst, ab 10 registrierten Einrichtungen, dann ab 20.","plansTier":"Aktuelle Stufe: {n} registrierte Einrichtung(en). Die Preise unten sind die dieser Stufe.","planSimple":"Simple","planPremium":"Premium","perMonth":"/ Monat","cameroon":"Kamerun","montreal":"Montreal","planSimple1":"1 Einrichtung","planSimple2":"Unbegrenzte Schalter","planSimple3":"Tickets per QR-Code","planSimple4":"Den Nächsten mit einem Klick aufrufen","planPremium1":"Mehrere Einrichtungen","planPremium2":"Statistiken Ihrer Warteschlange","planPremium3":"WhatsApp-Benachrichtigungen für Ihre Kunden","planPremium4":"Prioritärer Support","chooseWhatsApp":"Auf WhatsApp wählen","planMsg":"Hallo, ich möchte den Tarif {plan} MonTour ({price}).","patronTitle":"Dashboard des Inhabers","patronBiz":"Einrichtungen","patronWaiting":"Jetzt wartend","patronCountries":"Länder","patronList":"Alle Einrichtungen","patronDenied":"Diese Seite ist dem Inhaber von MonTour vorbehalten. Melden Sie sich mit dem Konto des Inhabers an.","patronNote":"Ehrlicher Hinweis: Die aktuellen RPCs liefern die Liste der Einrichtungen und die Anzahl der jetzt wartenden Kunden. Die Gesamtzahl der Tickets des Tages (bedient, abwesend) ist auf Datenbankseite noch nicht verfügbar: Es wird eine eigene Statistikfunktion nötig sein. Die Suche kann auch die Anzahl der angezeigten Ergebnisse begrenzen.","patronLoading":"Einrichtungen werden geladen…","patronEmpty":"Derzeit keine Einrichtung gefunden.","patronOpen":"Öffnen","clinic":"Kliniken","school":"Schulen","office":"Büros","salon":"Salons","garage":"Werkstätten","shop":"Geschäfte","change":"Ändern"},
 zh: {"addPhoto":"添加我的照片","changePhoto":"更换我的照片","removePhoto":"移除","photoOptional":"照片为可选，如您愿意。照片会保留在您的手机上。","photoError":"无法读取此图片。请尝试另一张照片。","intro1Title":"欢迎使用 MonTour","intro1P":"再也不用排长队了。这款应用正是为您准备的。","introNext":"下一步","introSkip":"跳过","introSkipAll":"跳过介绍","introBack":"返回","introStart":"开始","intro2Title":"登录或注册","intro2P":"直接填写您的信息，无需密码。信息会保留在您的手机上，并自动填入您的票号中。","intro2Note":"🔒 无需密码。您的信息会保留在这部手机上。","intro3Title":"如何使用？","intro3P":"三个简单步骤，您可以在任何地方等待。","step1Title":"扫描 QR 码","step1P":"在诊所或商家前台，用您的手机扫描 MonTour QR 码。","step2Title":"实时查看您的位置","step2P":"取票后跟踪您在队列中的位置，无需站着等待。","step3Title":"轮到您时收到通知","step3P":"当快轮到您时，MonTour 会通知您。您只需前往柜台即可。","intro4P":"选择您将如何使用 MonTour。您可以随时更改。","welcomeTitle":"欢迎使用 MonTour","welcomeLine1":"欢迎来到","whoAreYou":"您是？","cabinet":"律所","welcomeP":"您的排队票，无需排队。用手机取号，实时跟踪队列，快轮到您时再回来。","ben1":"通过 QR 码，几秒钟即可取票","ben2":"实时查看您的位置，无需站着等待","ben3":"快轮到您时收到通知","iAmClient":"我是客户","iAmClientP":"我查找一家机构，并用我的姓名和号码取票。","iAmBiz":"我是商家","iAmBizP":"我接待公众，并通过我的控制面板管理排队队列。","welcomeAgain":"重新查看介绍","navHome":"首页","navSearch":"搜索","navTicket":"我的票","navBiz":"商家","secTitle":"您的数据受到保护","secBiz":"您的商家账户由您的个人安全码保护。没有它，任何人都无法查看您的客户或队列。多次输入错误后，访问将自动锁定。","secClient":"客户没有账户：他们只能看到自己的票，永远看不到他人的票，也看不到您的数据。","lock":"锁定","locked":"商家空间已锁定。请输入您的 PIN 以重新打开。","sessionExpired":"出于安全原因，会话已过期。请输入您的 PIN 以继续。","pinAttempts":"PIN 不正确。临时锁定前还剩 {n} 次尝试机会。","pinLockedClient":"尝试次数过多。请在 {s} 秒后重试。","noTicket":"您还没有票。请搜索一家机构或扫描其 QR 码。","noBizHere":"该城市目前还没有 MonTour 机构。请在上方搜索一个地点，或创建您自己的机构。","createBiz":"创建我的机构","haveBiz":"我已经有一家机构","pinStrong":"如有可能，请选择一个 6 位数的 PIN，并保密：它保护您的数据并打开您的控制面板。","accountTitle":"我的商家账户","createAccount":"创建我的账户","loginAccount":"登录","fullName":"您的全名","email":"您的电子邮箱地址","phone":"您的电话号码","emailOrPhone":"电子邮箱或电话号码（至少填写一项）","identifier":"电子邮箱或电话号码","securityCode":"您的安全码（密码）","securityCodeHelp":"至少 6 个字符。请保密：它保护您的账户和机构。","confirmCode":"确认您的安全码","codeMismatch":"两个安全码不一致。","haveAccount":"我已有账户","noAccount":"还没有账户？立即创建","myBusinesses":"我的机构","helloName":"您好 {name}","logout":"退出登录","lockedAccount":"出于安全原因，账户已锁定。请输入您的安全码以重新打开。","unlock":"解锁","linkExisting":"关联现有机构","linkP":"您已经有代码和 PIN？将该机构关联到您的账户。","linkBtn":"关联到我的账户","needAccountFirst":"请先创建您的商家账户：您的机构将与您的姓名、电子邮箱或电话号码关联。","legacyAccess":"使用代码 + PIN 访问","legacyP":"员工或没有账户的旧机构：使用代码和 PIN 进入。","backToAccount":"← 返回我的账户","nameRequired":"您的姓名为必填项。","waRequired":"您的 WhatsApp 号码为必填项（至少 8 位数字）。","noBusinessYet":"目前还没有机构。创建第一个机构，它将与您的账户关联。","accountCreated":"账户已创建。欢迎 {name}！","welcomeBack":"欢迎回来 {name}！","install":"安装应用","downloadApp":"下载应用","installTitle":"下载 MonTour","installIntro":"将 MonTour 安装到您的主屏幕，就像一款真正的应用。","installChrome":"在 Android 上（Chrome）","installChrome1":"点击 Chrome 右上角的 ⋮ 菜单。","installChrome2":"点击“安装应用”。","installIphone":"在 iPhone 上（Safari）","installIphone1":"点击分享按钮。","installIphone2":"点击“添加到主屏幕”。","footer":"排队，无需站着等待。","chooseCountry":"选择您的国家","hero1":"取您的票。","hero2":"在您想待的地方等待。","heroP":"扫描 QR 码，在手机上取票，实时查看您的位置，快轮到您时再回来。","where":"您在哪里？","country":"1 · 您的国家","city":"2 · 您的城市","typeCountry":"输入您的国家","typeCity":"输入您的城市","usePos":"使用我的位置","search":"搜索","searchPh":"输入名称：诊所、学校、沙龙…","searchHelp":"开始输入：MonTour 会自动查找 {city} 周围的机构。点击正确的机构进入。","onMonTour":"在 MonTour 上","places":"使用 MonTour 的机构","waiting":"等待中","open":"营业中","closed":"已关闭","receive":"您接待公众吗？","receiveP":"展示您的 QR 码，客户自行取票，您一键呼叫下一位。","create":"创建我的机构","dashboard":"打开我的控制面板","codePh":"机构代码（例如 K7P2QX）","enter":"进入","chooseService":"选择您的柜台","yourInfo":"您的联系方式","yourName":"您的姓名","whatsapp":"您的 WhatsApp 号码","waHelp":"姓名和号码为必填项：快轮到您时，机构会通过 WhatsApp 通知您。无需创建账户。","takeTicket":"取我的票","nobodyAhead":"您前面没有人：很快就会叫到您。","ahead":"人在您前面","estWait":"预计等待时间","min":"分钟","yourTurn":"轮到您了！请前往柜台。","served":"您已办理完成。谢谢！","absent":"您已被标记为缺席。如有需要，请重新取票。","current":"进行中","notYet":"尚未加入 MonTour","notYetP":"该地点存在，但尚未启用 MonTour。目前无法在此取票。","activate":"这是我的机构 — 激活它","invite":"复制邀请信息","bizName":"机构名称","bizType":"类型","services":"柜台（每行一个）","pin":"商家 PIN 码（至少 4 位数字）","pinHelp":"请保密：它用于打开您的控制面板。","createBtn":"创建并获取我的 QR 码","created":"您的机构已创建！","yourCode":"您的代码","poster":"可打印的 QR 码海报","posterP":"扫码取票","downloadPdf":"下载 PDF 海报","copyLink":"复制链接","goDash":"前往控制面板","login":"商家空间","loginBtn":"打开","callNext":"呼叫下一位","nobodyWaiting":"没有人在等待","servedBtn":"已办理","absentBtn":"缺席","recall":"再次呼叫","notify":"通过 WhatsApp 通知","addWalkin":"添加没有手机的客户","add":"添加","addService":"添加柜台","closeDay":"结束今天","statsWaiting":"等待中","statsCalled":"已呼叫","statsServed":"今日已办理","statsAbsent":"缺席","error":"出现技术问题。请稍后重试。","errCodePin":"代码或 PIN 不正确。","errSession":"会话已过期。请重新登录。","errAccess":"访问被拒绝或会话已过期。请重新登录。","errAccountNotFound":"找不到账户。请检查电子邮箱或电话号码，或创建一个账户。","errAccountLockedMin":"尝试次数过多，账户已锁定。请在 {n} 分钟后重试。","errCodeWrongLocked":"安全码不正确。账户已锁定 15 分钟。","errCodeWrongAttempts":"安全码不正确。还剩 {n} 次尝试机会。","errAlreadyLinked":"该机构已关联到另一个账户。","errAccessLockedMin":"尝试次数过多，访问已锁定。请在 {n} 分钟后重试。","errNameShort":"姓名太短。","errPinShort":"PIN 太短（至少 4 位数字）。","errServiceClosed":"柜台已关闭或不存在。","errFullNameRequired":"您的全名为必填项。","errEmailOrPhoneRequired":"电子邮箱或电话号码为必填项。","errEmailInvalid":"电子邮箱地址无效。","errPhoneInvalid":"电话号码无效。","errCodeTooShort":"安全码太短（至少 6 个字符）。","errEmailExists":"已存在使用此电子邮箱的账户。请登录。","errPhoneExists":"已存在使用此号码的账户。请登录。","notFound":"找不到机构。请检查代码。","plans":"套餐","plansTitle":"我们的套餐","plansP":"选择适合您机构的套餐。通过 WhatsApp 联系我们，我们会与您一起完成激活。","plansAuto":"首发价格：随着 MonTour 的发展，价格将自动上涨，从注册机构达到 10 家起，然后从 20 家起。","plansTier":"当前档位：已注册 {n} 家机构。以下价格为该档位价格。","planSimple":"基础版","planPremium":"高级版","perMonth":"/ 月","cameroon":"喀麦隆","montreal":"蒙特利尔","planSimple1":"1 家机构","planSimple2":"无限柜台","planSimple3":"通过 QR 码取票","planSimple4":"一键呼叫下一位","planPremium1":"多家机构","planPremium2":"您的队列统计数据","planPremium3":"为您的客户发送 WhatsApp 提醒","planPremium4":"优先支持","chooseWhatsApp":"通过 WhatsApp 选择","planMsg":"您好，我想要 MonTour {plan} 套餐（{price}）。","patronTitle":"老板控制面板","patronBiz":"机构","patronWaiting":"现在等待中","patronCountries":"国家","patronList":"所有机构","patronDenied":"此页面仅供 MonTour 老板使用。请使用老板账户登录。","patronNote":"诚实说明：当前的 RPC 提供机构列表和现在等待的客户人数。今日票数总计（已办理、缺席）目前在数据库端尚不可用：需要一个专门的统计功能。搜索也可能限制显示的结果数量。","patronLoading":"正在加载机构…","patronEmpty":"目前未找到任何机构。","patronOpen":"打开","clinic":"诊所","school":"学校","office":"办公室","salon":"沙龙","garage":"汽车修理厂","shop":"商家","change":"更改"},
 pt: {"addPhoto":"Adicionar minha foto","changePhoto":"Alterar minha foto","removePhoto":"Remover","photoOptional":"Foto opcional, se quiser. Ela fica no seu telefone.","photoError":"Não foi possível ler esta imagem. Tente outra foto.","intro1Title":"Bem-vindo ao MonTour","intro1P":"Nunca mais uma longa fila de espera. Este aplicativo é para você.","introNext":"Seguinte","introSkip":"Pular","introSkipAll":"Pular a introdução","introBack":"Voltar","introStart":"Começar","intro2Title":"Entre ou cadastre-se","intro2P":"Coloque diretamente suas informações, sem senha. Elas ficam no seu telefone e preencherão seus tickets automaticamente.","intro2Note":"🔒 Sem senha. Suas informações ficam neste telefone.","intro3Title":"Como funciona?","intro3P":"Três passos simples, e você espera onde quiser.","step1Title":"Escaneie o código QR","step1P":"Na recepção da clínica ou do comércio, escaneie o código QR MonTour com seu telefone.","step2Title":"Veja sua posição em tempo real","step2P":"Pegue seu ticket e acompanhe sua posição na fila, sem ficar em pé.","step3Title":"Seja chamado na sua vez","step3P":"Quando sua vez estiver chegando, o MonTour avisa você. Basta se apresentar no guichê.","intro4P":"Escolha como você vai usar o MonTour. Você poderá mudar depois.","welcomeTitle":"Bem-vindo ao MonTour","welcomeLine1":"Bem-vindo ao","whoAreYou":"Quem é você?","cabinet":"Escritórios de advocacia","welcomeP":"Seu ticket de espera, sem ficar na fila. Garanta seu lugar pelo telefone, acompanhe a fila em tempo real e volte quando sua vez estiver chegando.","ben1":"Seu ticket em poucos segundos, por código QR","ben2":"Sua posição em tempo real, sem ficar em pé","ben3":"Avisado quando sua vez estiver chegando","iAmClient":"Sou cliente","iAmClientP":"Procuro um estabelecimento e pego meu ticket com meu nome e meu número.","iAmBiz":"Sou um comércio","iAmBizP":"Recebo o público e gerencio minha fila de espera pelo meu painel.","welcomeAgain":"Rever a introdução","navHome":"Início","navSearch":"Pesquisar","navTicket":"Meu ticket","navBiz":"Comércio","secTitle":"Seus dados estão protegidos","secBiz":"Sua conta comercial está protegida pelo seu código de segurança pessoal. Sem ele, ninguém pode ver seus clientes nem sua fila. Após várias tentativas incorretas, o acesso é bloqueado automaticamente.","secClient":"O cliente não tem conta: ele vê apenas o próprio ticket, nunca os dos outros, nunca os seus dados.","lock":"Bloquear","locked":"Área comercial bloqueada. Digite seu PIN para reabrir.","sessionExpired":"Sessão expirada por segurança. Digite seu PIN para continuar.","pinAttempts":"PIN incorreto. Restam {n} tentativa(s) antes do bloqueio temporário.","pinLockedClient":"Tentativas demais. Tente novamente em {s} segundos.","noTicket":"Você ainda não tem ticket. Pesquise um estabelecimento ou escaneie o código QR dele.","noBizHere":"Nenhum estabelecimento MonTour nesta cidade por enquanto. Pesquise um local acima ou crie o seu.","createBiz":"Criar meu estabelecimento","haveBiz":"Já tenho um estabelecimento","pinStrong":"Escolha um PIN de 6 dígitos, se possível, e mantenha-o em segredo: ele protege seus dados e abre seu painel.","accountTitle":"Minha conta comercial","createAccount":"Criar minha conta","loginAccount":"Entrar","fullName":"Seu nome completo","email":"Seu endereço de e-mail","phone":"Seu número de telefone","emailOrPhone":"E-mail ou número de telefone (pelo menos um dos dois)","identifier":"E-mail ou número de telefone","securityCode":"Seu código de segurança (senha)","securityCodeHelp":"No mínimo 6 caracteres. Mantenha-o em segredo: ele protege sua conta e seus estabelecimentos.","confirmCode":"Confirme seu código de segurança","codeMismatch":"Os dois códigos não são iguais.","haveAccount":"Já tenho uma conta","noAccount":"Ainda não tem conta? Crie uma","myBusinesses":"Meus estabelecimentos","helloName":"Olá {name}","logout":"Sair","lockedAccount":"Conta bloqueada por segurança. Digite seu código para reabrir.","unlock":"Desbloquear","linkExisting":"Vincular um estabelecimento existente","linkP":"Você já tem um código e um PIN? Vincule o estabelecimento à sua conta.","linkBtn":"Vincular à minha conta","needAccountFirst":"Crie primeiro sua conta comercial: seu estabelecimento será vinculado ao seu nome, e-mail ou número.","legacyAccess":"Acesso com código + PIN","legacyP":"Funcionário ou estabelecimento antigo sem conta: entre com o código e o PIN.","backToAccount":"← Voltar à minha conta","nameRequired":"Seu nome é obrigatório.","waRequired":"Seu número de WhatsApp é obrigatório (no mínimo 8 dígitos).","noBusinessYet":"Nenhum estabelecimento por enquanto. Crie o primeiro, ele será vinculado à sua conta.","accountCreated":"Conta criada. Bem-vindo, {name}!","welcomeBack":"Bem-vindo de volta, {name}!","install":"Instalar o aplicativo","downloadApp":"Baixar o aplicativo","installTitle":"Baixar o MonTour","installIntro":"Instale o MonTour na sua tela inicial, como um aplicativo de verdade.","installChrome":"No Android (Chrome)","installChrome1":"Toque no menu ⋮ no canto superior direito do Chrome.","installChrome2":"Toque em “Instalar o aplicativo”.","installIphone":"No iPhone (Safari)","installIphone1":"Toque no botão Compartilhar.","installIphone2":"Toque em “Adicionar à Tela de Início”.","footer":"A fila de espera, sem esperar em pé.","chooseCountry":"Escolha seu país","hero1":"Pegue seu ticket.","hero2":"Espere onde quiser.","heroP":"Escaneie o código QR, pegue seu ticket no telefone, veja sua posição em tempo real e volte quando sua vez estiver chegando.","where":"Onde você está?","country":"1 · Seu país","city":"2 · Sua cidade","typeCountry":"Digite seu país","typeCity":"Digite sua cidade","usePos":"Usar minha localização","search":"Pesquisar","searchPh":"Digite um nome: clínica, colégio, salão…","searchHelp":"Comece a digitar: o MonTour encontra automaticamente os estabelecimentos perto de {city}. Toque no certo para entrar.","onMonTour":"no MonTour","places":"Estabelecimentos que usam o MonTour","waiting":"em espera","open":"Aberto","closed":"Fechado","receive":"Você recebe o público?","receiveP":"Exiba seu código QR, seus clientes pegam o ticket sozinhos e você chama o próximo com um clique.","create":"Criar meu estabelecimento","dashboard":"Abrir meu painel","codePh":"Código do estabelecimento (ex.: K7P2QX)","enter":"Entrar","chooseService":"Escolha seu guichê","yourInfo":"Seus dados","yourName":"Seu nome","whatsapp":"Seu número de WhatsApp","waHelp":"Nome e número obrigatórios: o estabelecimento avisa você pelo WhatsApp quando sua vez estiver chegando. Nenhuma conta para criar.","takeTicket":"Pegar meu ticket","nobodyAhead":"Ninguém à sua frente: você será chamado muito em breve.","ahead":"pessoa(s) à sua frente","estWait":"Espera estimada","min":"min","yourTurn":"É a sua vez! Apresente-se no guichê.","served":"Você foi atendido. Obrigado!","absent":"Você foi marcado como ausente. Pegue outro ticket se precisar.","current":"Em andamento","notYet":"Ainda não está no MonTour","notYetP":"Este local existe, mas ainda não ativou o MonTour. Nenhum ticket pode ser pego aqui por enquanto.","activate":"Este é meu estabelecimento — ativar","invite":"Copiar a mensagem de convite","bizName":"Nome do estabelecimento","bizType":"Tipo","services":"Guichês (um por linha)","pin":"Código PIN do comércio (no mínimo 4 dígitos)","pinHelp":"Mantenha-o em segredo: ele serve para abrir seu painel.","createBtn":"Criar e receber meu código QR","created":"Seu estabelecimento foi criado!","yourCode":"Seu código","poster":"Cartaz com código QR para imprimir","posterP":"Escaneie para pegar seu ticket","downloadPdf":"Baixar o cartaz em PDF","copyLink":"Copiar o link","goDash":"Ir para o painel","login":"Área comercial","loginBtn":"Abrir","callNext":"Chamar o próximo","nobodyWaiting":"Ninguém aguardando","servedBtn":"Atendido","absentBtn":"Ausente","recall":"Chamar novamente","notify":"Avisar pelo WhatsApp","addWalkin":"Adicionar um cliente sem telefone","add":"Adicionar","addService":"Adicionar um guichê","closeDay":"Encerrar o dia","statsWaiting":"Em espera","statsCalled":"Chamados","statsServed":"Atendidos hoje","statsAbsent":"Ausentes","error":"Ocorreu um problema técnico. Tente novamente em instantes.","errCodePin":"Código ou PIN incorreto.","errSession":"Sessão expirada. Entre novamente.","errAccess":"Acesso negado ou sessão expirada. Entre novamente.","errAccountNotFound":"Conta não encontrada. Verifique o e-mail ou o número, ou crie uma conta.","errAccountLockedMin":"Conta bloqueada após tentativas demais. Tente novamente em {n} minuto(s).","errCodeWrongLocked":"Código de segurança incorreto. Conta bloqueada por 15 minutos.","errCodeWrongAttempts":"Código de segurança incorreto. Restam {n} tentativa(s).","errAlreadyLinked":"Este estabelecimento já está vinculado a outra conta.","errAccessLockedMin":"Acesso bloqueado após tentativas demais. Tente novamente em {n} minuto(s).","errNameShort":"Nome muito curto.","errPinShort":"PIN muito curto (no mínimo 4 dígitos).","errServiceClosed":"Guichê fechado ou não encontrado.","errFullNameRequired":"Seu nome completo é obrigatório.","errEmailOrPhoneRequired":"E-mail ou número de telefone obrigatório.","errEmailInvalid":"Endereço de e-mail inválido.","errPhoneInvalid":"Número de telefone inválido.","errCodeTooShort":"Código de segurança muito curto (no mínimo 6 caracteres).","errEmailExists":"Já existe uma conta com este e-mail. Entre.","errPhoneExists":"Já existe uma conta com este número. Entre.","notFound":"Estabelecimento não encontrado. Verifique o código.","plans":"Planos","plansTitle":"Nossos planos","plansP":"Escolha o plano que combina com seu estabelecimento. Escreva para nós pelo WhatsApp, ativamos tudo com você.","plansAuto":"Preço de lançamento: ele aumenta automaticamente à medida que o MonTour cresce, a partir de 10 estabelecimentos cadastrados, e depois a partir de 20.","plansTier":"Nível atual: {n} estabelecimento(s) cadastrado(s). Os preços abaixo são os deste nível.","planSimple":"Simples","planPremium":"Premium","perMonth":"/ mês","cameroon":"Camarões","montreal":"Montreal","planSimple1":"1 estabelecimento","planSimple2":"Guichês ilimitados","planSimple3":"Tickets por código QR","planSimple4":"Chamar o próximo com um clique","planPremium1":"Vários estabelecimentos","planPremium2":"Estatísticas da sua fila","planPremium3":"Alertas por WhatsApp para seus clientes","planPremium4":"Suporte prioritário","chooseWhatsApp":"Escolher pelo WhatsApp","planMsg":"Olá, quero o plano {plan} MonTour ({price}).","patronTitle":"Painel do dono","patronBiz":"Estabelecimentos","patronWaiting":"Em espera agora","patronCountries":"Países","patronList":"Todos os estabelecimentos","patronDenied":"Esta página é reservada ao dono do MonTour. Entre com a conta do dono.","patronNote":"Nota honesta: as RPC atuais fornecem a lista de estabelecimentos e o número de clientes em espera agora. O total de tickets do dia (atendidos, ausentes) ainda não está disponível no banco de dados: será necessária uma função de estatísticas dedicada. A pesquisa também pode limitar o número de resultados exibidos.","patronLoading":"Carregando os estabelecimentos…","patronEmpty":"Nenhum estabelecimento encontrado por enquanto.","patronOpen":"Abrir","clinic":"Clínicas","school":"Escolas","office":"Escritórios","salon":"Salões","garage":"Oficinas","shop":"Comércios","change":"Alterar"},
 it: {"addPhoto":"Aggiungi la mia foto","changePhoto":"Cambia la mia foto","removePhoto":"Rimuovi","photoOptional":"Foto facoltativa, se vuoi. Resta sul tuo telefono.","photoError":"Impossibile leggere questa immagine. Prova con un'altra foto.","intro1Title":"Benvenuto in MonTour","intro1P":"Mai più una lunga fila. Questa app è per te.","introNext":"Avanti","introSkip":"Salta","introSkipAll":"Salta l'introduzione","introBack":"Indietro","introStart":"Inizia","intro2Title":"Accedi o registrati","intro2P":"Inserisci direttamente le tue informazioni, senza password. Restano sul tuo telefono e compileranno automaticamente i tuoi biglietti.","intro2Note":"🔒 Nessuna password. Le tue informazioni restano su questo telefono.","intro3Title":"Come funziona?","intro3P":"Tre semplici passaggi, e aspetti dove vuoi.","step1Title":"Scansiona il codice QR","step1P":"All'accoglienza della clinica o dell'attività, scansiona il codice QR MonTour con il tuo telefono.","step2Title":"Vedi il tuo posto in tempo reale","step2P":"Prendi il tuo biglietto e segui il tuo posto nella fila, senza restare in piedi.","step3Title":"Vieni chiamato al tuo turno","step3P":"Quando il tuo turno si avvicina, MonTour ti avvisa. Presentati semplicemente allo sportello.","intro4P":"Scegli come utilizzerai MonTour. Potrai sempre cambiarlo in seguito.","welcomeTitle":"Benvenuto su MonTour","welcomeLine1":"Benvenuto su","whoAreYou":"Chi sei?","cabinet":"Studi","welcomeP":"Il tuo biglietto di attesa, senza fare la coda. Prendi il tuo posto dal telefono, segui la fila in tempo reale e torna quando il tuo turno si avvicina.","ben1":"Il tuo biglietto in pochi secondi, tramite codice QR","ben2":"Il tuo posto in tempo reale, senza restare in piedi","ben3":"Avvisato quando il tuo turno si avvicina","iAmClient":"Sono un cliente","iAmClientP":"Cerco un'attività e prendo il mio biglietto con il mio nome e il mio numero.","iAmBiz":"Sono un'attività","iAmBizP":"Ricevo il pubblico e gestisco la mia fila dalla mia dashboard.","welcomeAgain":"Rivedi l'introduzione","navHome":"Home","navSearch":"Cerca","navTicket":"Il mio biglietto","navBiz":"Attività","secTitle":"I tuoi dati sono protetti","secBiz":"Il tuo account attività è protetto dal tuo codice di sicurezza personale. Senza di esso, nessuno può vedere i tuoi clienti né la tua fila. Dopo diversi tentativi errati, l'accesso si blocca automaticamente.","secClient":"Il cliente non ha un account: vede solo il proprio biglietto, mai quelli degli altri, mai i tuoi dati.","lock":"Blocca","locked":"Area attività bloccata. Inserisci il tuo PIN per riaprirla.","sessionExpired":"Sessione scaduta per sicurezza. Inserisci il tuo PIN per continuare.","pinAttempts":"PIN errato. Ancora {n} tentativo/i prima del blocco temporaneo.","pinLockedClient":"Troppi tentativi. Riprova tra {s} secondi.","noTicket":"Non hai ancora un biglietto. Cerca un'attività o scansiona il suo codice QR.","noBizHere":"Nessuna attività MonTour in questa città per il momento. Cerca un luogo qui sopra, o crea la tua.","createBiz":"Crea la mia attività","haveBiz":"Ho già un'attività","pinStrong":"Scegli un PIN di 6 cifre se possibile, tienilo segreto: protegge i tuoi dati e apre la tua dashboard.","accountTitle":"Il mio account attività","createAccount":"Crea il mio account","loginAccount":"Accedi","fullName":"Il tuo nome completo","email":"Il tuo indirizzo email","phone":"Il tuo numero di telefono","emailOrPhone":"Email o numero di telefono (almeno uno dei due)","identifier":"Email o numero di telefono","securityCode":"Il tuo codice di sicurezza (password)","securityCodeHelp":"Minimo 6 caratteri. Tienilo segreto: protegge il tuo account e le tue attività.","confirmCode":"Conferma il tuo codice di sicurezza","codeMismatch":"I due codici non sono identici.","haveAccount":"Ho già un account","noAccount":"Non hai ancora un account? Crealo","myBusinesses":"Le mie attività","helloName":"Ciao {name}","logout":"Esci","lockedAccount":"Account bloccato per sicurezza. Inserisci il tuo codice per riaprirlo.","unlock":"Sblocca","linkExisting":"Collega un'attività esistente","linkP":"Hai già un codice e un PIN? Collega l'attività al tuo account.","linkBtn":"Collega al mio account","needAccountFirst":"Crea prima il tuo account attività: la tua attività sarà collegata al tuo nome, alla tua email o al tuo numero.","legacyAccess":"Accesso con codice + PIN","legacyP":"Personale o vecchia attività senza account: accedi con il codice e il PIN.","backToAccount":"← Torna al mio account","nameRequired":"Il tuo nome è obbligatorio.","waRequired":"Il tuo numero WhatsApp è obbligatorio (minimo 8 cifre).","noBusinessYet":"Nessuna attività per il momento. Crea la prima, sarà collegata al tuo account.","accountCreated":"Account creato. Benvenuto {name}!","welcomeBack":"Bentornato {name}!","install":"Installa l'app","downloadApp":"Scarica l'app","installTitle":"Scarica MonTour","installIntro":"Installa MonTour sulla tua schermata iniziale, come una vera app.","installChrome":"Su Android (Chrome)","installChrome1":"Tocca il menu ⋮ in alto a destra di Chrome.","installChrome2":"Tocca «Installa l'app».","installIphone":"Su iPhone (Safari)","installIphone1":"Tocca il pulsante Condividi.","installIphone2":"Tocca «Aggiungi alla schermata Home».","footer":"La fila, senza aspettare in piedi.","chooseCountry":"Scegli il tuo paese","hero1":"Prendi il tuo biglietto.","hero2":"Aspetta dove vuoi.","heroP":"Scansiona il codice QR, prendi il tuo biglietto sul telefono, vedi il tuo posto in tempo reale e torna quando il tuo turno si avvicina.","where":"Dove sei?","country":"1 · Il tuo paese","city":"2 · La tua città","typeCountry":"Digita il tuo paese","typeCity":"Digita la tua città","usePos":"Usa la mia posizione","search":"Cerca","searchPh":"Digita un nome: clinica, scuola, salone…","searchHelp":"Inizia a digitare: MonTour trova automaticamente le attività intorno a {city}. Tocca quella giusta per entrare.","onMonTour":"su MonTour","places":"Attività che usano MonTour","waiting":"in attesa","open":"Aperto","closed":"Chiuso","receive":"Ricevi il pubblico?","receiveP":"Mostra il tuo codice QR, i tuoi clienti prendono il biglietto da soli, tu chiami il prossimo con un clic.","create":"Crea la mia attività","dashboard":"Apri la mia dashboard","codePh":"Codice dell'attività (es. K7P2QX)","enter":"Entra","chooseService":"Scegli il tuo sportello","yourInfo":"I tuoi dati di contatto","yourName":"Il tuo nome","whatsapp":"Il tuo numero WhatsApp","waHelp":"Nome e numero obbligatori: l'attività ti avvisa su WhatsApp quando il tuo turno si avvicina. Nessun account da creare.","takeTicket":"Prendi il mio biglietto","nobodyAhead":"Nessuno davanti a te: verrai chiamato molto presto.","ahead":"persona/e davanti a te","estWait":"Attesa stimata","min":"min","yourTurn":"È il tuo turno! Presentati allo sportello.","served":"Sei stato servito. Grazie!","absent":"Sei stato segnato come assente. Prendi un nuovo biglietto se necessario.","current":"In corso","notYet":"Non ancora su MonTour","notYetP":"Questo luogo esiste, ma non ha ancora attivato MonTour. Nessun biglietto può esservi preso per il momento.","activate":"È la mia attività — attivala","invite":"Copia il messaggio di invito","bizName":"Nome dell'attività","bizType":"Tipo","services":"Sportelli (uno per riga)","pin":"Codice PIN dell'attività (minimo 4 cifre)","pinHelp":"Tienilo segreto: serve ad aprire la tua dashboard.","createBtn":"Crea e ricevi il mio codice QR","created":"La tua attività è stata creata!","yourCode":"Il tuo codice","poster":"Locandina con codice QR da stampare","posterP":"Scansiona per prendere il tuo biglietto","downloadPdf":"Scarica la locandina in PDF","copyLink":"Copia il link","goDash":"Vai alla dashboard","login":"Area attività","loginBtn":"Apri","callNext":"Chiama il prossimo","nobodyWaiting":"Nessuno in attesa","servedBtn":"Servito","absentBtn":"Assente","recall":"Richiama","notify":"Avvisa su WhatsApp","addWalkin":"Aggiungi un cliente senza telefono","add":"Aggiungi","addService":"Aggiungi uno sportello","closeDay":"Chiudi la giornata","statsWaiting":"In attesa","statsCalled":"Chiamati","statsServed":"Serviti oggi","statsAbsent":"Assenti","error":"Si è verificato un problema tecnico. Riprova tra un istante.","errCodePin":"Codice o PIN errato.","errSession":"Sessione scaduta. Accedi di nuovo.","errAccess":"Accesso negato o sessione scaduta. Accedi di nuovo.","errAccountNotFound":"Account non trovato. Controlla l'email o il numero, o crea un account.","errAccountLockedMin":"Account bloccato dopo troppi tentativi. Riprova tra {n} minuto/i.","errCodeWrongLocked":"Codice di sicurezza errato. Account bloccato per 15 minuti.","errCodeWrongAttempts":"Codice di sicurezza errato. Ancora {n} tentativo/i.","errAlreadyLinked":"Questa attività è già collegata a un altro account.","errAccessLockedMin":"Accesso bloccato dopo troppi tentativi. Riprova tra {n} minuto/i.","errNameShort":"Nome troppo corto.","errPinShort":"PIN troppo corto (minimo 4 cifre).","errServiceClosed":"Sportello chiuso o non trovato.","errFullNameRequired":"Il tuo nome completo è obbligatorio.","errEmailOrPhoneRequired":"Email o numero di telefono obbligatorio.","errEmailInvalid":"Indirizzo email non valido.","errPhoneInvalid":"Numero di telefono non valido.","errCodeTooShort":"Codice di sicurezza troppo corto (minimo 6 caratteri).","errEmailExists":"Esiste già un account con questa email. Accedi.","errPhoneExists":"Esiste già un account con questo numero. Accedi.","notFound":"Attività non trovata. Controlla il codice.","plans":"Piani","plansTitle":"I nostri piani","plansP":"Scegli il piano adatto alla tua attività. Scrivici su WhatsApp, attiviamo tutto con te.","plansAuto":"Prezzo di lancio: aumenta automaticamente man mano che MonTour cresce, a partire da 10 attività registrate, poi da 20.","plansTier":"Livello attuale: {n} attività registrata/e. I prezzi qui sotto sono quelli di questo livello.","planSimple":"Simple","planPremium":"Premium","perMonth":"/ mese","cameroon":"Camerun","montreal":"Montréal","planSimple1":"1 attività","planSimple2":"Sportelli illimitati","planSimple3":"Biglietti tramite codice QR","planSimple4":"Chiamata del prossimo con un clic","planPremium1":"Più attività","planPremium2":"Statistiche della tua fila","planPremium3":"Avvisi WhatsApp per i tuoi clienti","planPremium4":"Supporto prioritario","chooseWhatsApp":"Scegli su WhatsApp","planMsg":"Ciao, voglio il piano {plan} MonTour ({price}).","patronTitle":"Dashboard del proprietario","patronBiz":"Attività","patronWaiting":"In attesa ora","patronCountries":"Paesi","patronList":"Tutte le attività","patronDenied":"Questa pagina è riservata al proprietario di MonTour. Accedi con l'account del proprietario.","patronNote":"Nota onesta: gli RPC attuali forniscono l'elenco delle attività e il numero di clienti in attesa ora. Il totale dei biglietti del giorno (serviti, assenti) non è ancora disponibile lato database: servirà una funzione di statistiche dedicata. La ricerca può anche limitare il numero di risultati mostrati.","patronLoading":"Caricamento delle attività…","patronEmpty":"Nessuna attività trovata per il momento.","patronOpen":"Apri","clinic":"Cliniche","school":"Scuole","office":"Uffici","salon":"Saloni","garage":"Officine","shop":"Negozi","change":"Cambia"},
 ar: {"addPhoto":"إضافة صورتي","changePhoto":"تغيير صورتي","removePhoto":"إزالة","photoOptional":"الصورة اختيارية، إذا أردت. تبقى على هاتفك.","photoError":"تعذّرت قراءة هذه الصورة. جرّب صورة أخرى.","intro1Title":"مرحبًا بك في MonTour","intro1P":"لا مزيد من الانتظار الطويل في الطابور. هذا التطبيق من أجلك.","introNext":"التالي","introSkip":"تخطي","introSkipAll":"تخطي المقدمة","introBack":"رجوع","introStart":"ابدأ","intro2Title":"سجّل الدخول أو أنشئ حسابًا","intro2P":"أدخل معلوماتك مباشرة، بدون كلمة مرور. تبقى على هاتفك وستملأ تذاكرك تلقائيًا.","intro2Note":"🔒 بدون كلمة مرور. معلوماتك تبقى على هذا الهاتف.","intro3Title":"كيف يعمل؟","intro3P":"ثلاث خطوات بسيطة، وتنتظر حيث تريد.","step1Title":"امسح رمز QR","step1P":"عند استقبال العيادة أو المتجر، امسح رمز QR الخاص بـ MonTour بهاتفك.","step2Title":"شاهد مكانك مباشرة","step2P":"خذ تذكرتك وتابع مكانك في الطابور، دون البقاء واقفًا.","step3Title":"سيتم استدعاؤك في دورك","step3P":"عندما يقترب دورك، سيُعلمك MonTour. توجّه ببساطة إلى الشباك.","intro4P":"اختر كيف ستستخدم MonTour. يمكنك دائمًا التغيير لاحقًا.","welcomeTitle":"مرحبًا بك في MonTour","welcomeLine1":"مرحبًا بك في","whoAreYou":"من أنت؟","cabinet":"المكاتب","welcomeP":"تذكرة الانتظار الخاصة بك، دون الوقوف في الطابور. خذ مكانك من هاتفك، تابع الطابور مباشرة وعُد عندما يقترب دورك.","ben1":"تذكرتك في ثوانٍ، عبر رمز QR","ben2":"مكانك مباشرة، دون البقاء واقفًا","ben3":"يتم إعلامك عندما يقترب دورك","iAmClient":"أنا عميل","iAmClientP":"أبحث عن مؤسسة وآخذ تذكرتي باسمي ورقمي.","iAmBiz":"أنا متجر","iAmBizP":"أستقبل الجمهور وأدير طابور الانتظار من لوحة التحكم الخاصة بي.","welcomeAgain":"مشاهدة المقدمة مرة أخرى","navHome":"الرئيسية","navSearch":"بحث","navTicket":"تذكرتي","navBiz":"متجر","secTitle":"بياناتك محمية","secBiz":"حساب متجرك محمي برمز الأمان الشخصي الخاص بك. بدونه، لا يمكن لأحد رؤية عملائك أو طابورك. بعد عدة محاولات خاطئة، يُقفل الوصول تلقائيًا.","secClient":"العميل ليس لديه حساب: يرى تذكرته الخاصة فقط، أبدًا تذاكر الآخرين، أبدًا بياناتك.","lock":"قفل","locked":"مساحة المتجر مقفلة. أدخل رمز PIN لإعادة الفتح.","sessionExpired":"انتهت الجلسة لأسباب أمنية. أدخل رمز PIN للمتابعة.","pinAttempts":"رمز PIN غير صحيح. تبقّى {n} محاولة/محاولات قبل القفل المؤقت.","pinLockedClient":"محاولات كثيرة جدًا. حاول مرة أخرى بعد {s} ثانية.","noTicket":"ليس لديك تذكرة بعد. ابحث عن مؤسسة أو امسح رمز QR الخاص بها.","noBizHere":"لا توجد مؤسسة MonTour في هذه المدينة حاليًا. ابحث عن مكان أعلاه، أو أنشئ مؤسستك.","createBiz":"إنشاء مؤسستي","haveBiz":"لديّ مؤسسة بالفعل","pinStrong":"اختر رمز PIN مكوّنًا من 6 أرقام إن أمكن، واحتفظ به سرًا: فهو يحمي بياناتك ويفتح لوحة التحكم الخاصة بك.","accountTitle":"حساب متجري","createAccount":"إنشاء حسابي","loginAccount":"تسجيل الدخول","fullName":"اسمك الكامل","email":"عنوان بريدك الإلكتروني","phone":"رقم هاتفك","emailOrPhone":"البريد الإلكتروني أو رقم الهاتف (واحد منهما على الأقل)","identifier":"البريد الإلكتروني أو رقم الهاتف","securityCode":"رمز الأمان الخاص بك (كلمة المرور)","securityCodeHelp":"6 أحرف على الأقل. احتفظ به سرًا: فهو يحمي حسابك ومؤسساتك.","confirmCode":"أكّد رمز الأمان الخاص بك","codeMismatch":"الرمزان غير متطابقين.","haveAccount":"لديّ حساب بالفعل","noAccount":"ليس لديك حساب بعد؟ أنشئ واحدًا","myBusinesses":"مؤسساتي","helloName":"مرحبًا {name}","logout":"تسجيل الخروج","lockedAccount":"الحساب مقفل لأسباب أمنية. أدخل رمزك لإعادة الفتح.","unlock":"فتح القفل","linkExisting":"ربط مؤسسة موجودة","linkP":"لديك بالفعل رمز ورمز PIN؟ اربط المؤسسة بحسابك.","linkBtn":"الربط بحسابي","needAccountFirst":"أنشئ حساب متجرك أولًا: ستُرتبط مؤسستك باسمك أو بريدك الإلكتروني أو رقمك.","legacyAccess":"الوصول بالرمز + رمز PIN","legacyP":"موظفون أو مؤسسة قديمة بدون حساب: ادخل بالرمز ورمز PIN.","backToAccount":"← العودة إلى حسابي","nameRequired":"اسمك إلزامي.","waRequired":"رقم WhatsApp الخاص بك إلزامي (8 أرقام على الأقل).","noBusinessYet":"لا توجد مؤسسة حاليًا. أنشئ الأولى، وستُرتبط بحسابك.","accountCreated":"تم إنشاء الحساب. مرحبًا {name}!","welcomeBack":"مرحبًا بعودتك {name}!","install":"تثبيت التطبيق","downloadApp":"تنزيل التطبيق","installTitle":"تنزيل MonTour","installIntro":"ثبّت MonTour على شاشتك الرئيسية، كتطبيق حقيقي.","installChrome":"على Android (Chrome)","installChrome1":"اضغط على قائمة ⋮ في أعلى يمين Chrome.","installChrome2":"اضغط على «تثبيت التطبيق».","installIphone":"على iPhone (Safari)","installIphone1":"اضغط على زر المشاركة.","installIphone2":"اضغط على «إضافة إلى الشاشة الرئيسية».","footer":"طابور الانتظار، دون الانتظار واقفًا.","chooseCountry":"اختر بلدك","hero1":"خذ تذكرتك.","hero2":"انتظر حيث تريد.","heroP":"امسح رمز QR، خذ تذكرتك على هاتفك، شاهد مكانك مباشرة وعُد عندما يقترب دورك.","where":"أين أنت؟","country":"1 · بلدك","city":"2 · مدينتك","typeCountry":"اكتب بلدك","typeCity":"اكتب مدينتك","usePos":"استخدام موقعي","search":"بحث","searchPh":"اكتب اسمًا: عيادة، مدرسة، صالون…","searchHelp":"ابدأ الكتابة: يجد MonTour تلقائيًا المؤسسات حول {city}. اضغط على المؤسسة الصحيحة للدخول.","onMonTour":"على MonTour","places":"المؤسسات التي تستخدم MonTour","waiting":"في الانتظار","open":"مفتوح","closed":"مغلق","receive":"هل تستقبل الجمهور؟","receiveP":"اعرض رمز QR الخاص بك، يأخذ عملاؤك تذكرتهم بأنفسهم، وتستدعي التالي بنقرة واحدة.","create":"إنشاء مؤسستي","dashboard":"فتح لوحة التحكم الخاصة بي","codePh":"رمز المؤسسة (مثال K7P2QX)","enter":"دخول","chooseService":"اختر الشباك الخاص بك","yourInfo":"بياناتك","yourName":"اسمك","whatsapp":"رقم WhatsApp الخاص بك","waHelp":"الاسم والرقم إلزاميان: ستُعلمك المؤسسة عبر WhatsApp عندما يقترب دورك. لا حاجة لإنشاء حساب.","takeTicket":"أخذ تذكرتي","nobodyAhead":"لا أحد أمامك: سيتم استدعاؤك قريبًا جدًا.","ahead":"شخص/أشخاص أمامك","estWait":"وقت الانتظار المقدّر","min":"دقيقة","yourTurn":"حان دورك! توجّه إلى الشباك.","served":"تمت خدمتك. شكرًا!","absent":"تم تسجيلك كغائب. خذ تذكرة جديدة إذا لزم الأمر.","current":"جارٍ الآن","notYet":"ليس على MonTour بعد","notYetP":"هذا المكان موجود، لكنه لم يفعّل MonTour بعد. لا يمكن أخذ أي تذكرة فيه حاليًا.","activate":"هذه مؤسستي — تفعيلها","invite":"نسخ رسالة الدعوة","bizName":"اسم المؤسسة","bizType":"النوع","services":"الشبابيك (واحد في كل سطر)","pin":"رمز PIN للمتجر (4 أرقام على الأقل)","pinHelp":"احتفظ به سرًا: يُستخدم لفتح لوحة التحكم الخاصة بك.","createBtn":"إنشاء واستلام رمز QR الخاص بي","created":"تم إنشاء مؤسستك!","yourCode":"رمزك","poster":"ملصق رمز QR للطباعة","posterP":"امسح لأخذ تذكرتك","downloadPdf":"تنزيل الملصق بصيغة PDF","copyLink":"نسخ الرابط","goDash":"الذهاب إلى لوحة التحكم","login":"مساحة المتجر","loginBtn":"فتح","callNext":"استدعاء التالي","nobodyWaiting":"لا أحد في الانتظار","servedBtn":"تمت الخدمة","absentBtn":"غائب","recall":"إعادة الاستدعاء","notify":"الإعلام عبر WhatsApp","addWalkin":"إضافة عميل بدون هاتف","add":"إضافة","addService":"إضافة شباك","closeDay":"إغلاق اليوم","statsWaiting":"في الانتظار","statsCalled":"تم استدعاؤهم","statsServed":"تمت خدمتهم اليوم","statsAbsent":"غائبون","error":"حدثت مشكلة تقنية. حاول مرة أخرى بعد لحظة.","errCodePin":"الرمز أو رمز PIN غير صحيح.","errSession":"انتهت الجلسة. سجّل الدخول مرة أخرى.","errAccess":"تم رفض الوصول أو انتهت الجلسة. سجّل الدخول مرة أخرى.","errAccountNotFound":"الحساب غير موجود. تحقق من البريد الإلكتروني أو الرقم، أو أنشئ حسابًا.","errAccountLockedMin":"الحساب مقفل بعد محاولات كثيرة جدًا. حاول مرة أخرى بعد {n} دقيقة/دقائق.","errCodeWrongLocked":"رمز الأمان غير صحيح. تم قفل الحساب لمدة 15 دقيقة.","errCodeWrongAttempts":"رمز الأمان غير صحيح. تبقّى {n} محاولة/محاولات.","errAlreadyLinked":"هذه المؤسسة مرتبطة بالفعل بحساب آخر.","errAccessLockedMin":"الوصول مقفل بعد محاولات كثيرة جدًا. حاول مرة أخرى بعد {n} دقيقة/دقائق.","errNameShort":"الاسم قصير جدًا.","errPinShort":"رمز PIN قصير جدًا (4 أرقام على الأقل).","errServiceClosed":"الشباك مغلق أو غير موجود.","errFullNameRequired":"اسمك الكامل إلزامي.","errEmailOrPhoneRequired":"البريد الإلكتروني أو رقم الهاتف إلزامي.","errEmailInvalid":"عنوان البريد الإلكتروني غير صالح.","errPhoneInvalid":"رقم الهاتف غير صالح.","errCodeTooShort":"رمز الأمان قصير جدًا (6 أحرف على الأقل).","errEmailExists":"يوجد حساب بالفعل بهذا البريد الإلكتروني. سجّل الدخول.","errPhoneExists":"يوجد حساب بالفعل بهذا الرقم. سجّل الدخول.","notFound":"المؤسسة غير موجودة. تحقق من الرمز.","plans":"الخطط","plansTitle":"خططنا","plansP":"اختر الخطة المناسبة لمؤسستك. اكتب لنا عبر WhatsApp، وسنفعّل كل شيء معك.","plansAuto":"سعر الإطلاق: يرتفع تلقائيًا عندما ينمو MonTour، ابتداءً من 10 مؤسسات مسجلة، ثم ابتداءً من 20.","plansTier":"المستوى الحالي: {n} مؤسسة/مؤسسات مسجلة. الأسعار أدناه هي أسعار هذا المستوى.","planSimple":"بسيطة","planPremium":"مميزة","perMonth":"/ شهر","cameroon":"الكاميرون","montreal":"مونتريال","planSimple1":"مؤسسة واحدة","planSimple2":"شبابيك غير محدودة","planSimple3":"تذاكر عبر رمز QR","planSimple4":"استدعاء التالي بنقرة واحدة","planPremium1":"عدة مؤسسات","planPremium2":"إحصائيات طابورك","planPremium3":"تنبيهات WhatsApp لعملائك","planPremium4":"دعم ذو أولوية","chooseWhatsApp":"الاختيار عبر WhatsApp","planMsg":"مرحبًا، أريد خطة {plan} من MonTour ({price}).","patronTitle":"لوحة تحكم المدير","patronBiz":"المؤسسات","patronWaiting":"في الانتظار الآن","patronCountries":"البلدان","patronList":"جميع المؤسسات","patronDenied":"هذه الصفحة مخصصة لمدير MonTour. سجّل الدخول بحساب المدير.","patronNote":"ملاحظة صادقة: توفر RPC الحالية قائمة المؤسسات وعدد العملاء في الانتظار الآن. إجمالي تذاكر اليوم (تمت خدمتهم، غائبون) غير متاح بعد في قاعدة البيانات: سيلزم وجود وظيفة إحصائيات مخصصة. قد تحدّ عملية البحث أيضًا من عدد النتائج المعروضة.","patronLoading":"جارٍ تحميل المؤسسات…","patronEmpty":"لم يتم العثور على أي مؤسسة حاليًا.","patronOpen":"فتح","clinic":"العيادات","school":"المدارس","office":"المكاتب","salon":"الصالونات","garage":"المرائب","shop":"المتاجر","change":"تغيير"},
};
const RTL = ["ar","ur","fa","he"];
let state = JSON.parse(localStorage.getItem("montour-state") || "{}");
let lang = state.lang || "fr";
const t = (k, vars={}) => ((I18N[lang] || I18N.fr)[k] || I18N.fr[k] || k)
  .replace(/\{(\w+)\}/g, (_, v) => vars[v] ?? "");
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
  account = { token, name: accName(acc), email: acc.email || "", phone: acc.phone || "" };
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
    state.countryCode = c.code; state.country = c.name; lang = I18N[c.lang] ? c.lang : lang;
    state.lang = lang; save(); applyLang();
    $("#countryPanel").classList.add("hidden"); renderNav(); route();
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
const APK_URL = "https://melvin-hash-rgb.github.io/montour/MonTour.apk";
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


/* ---------- Introduction en 4 pages (première visite) ---------- */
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
      <img class="welcome-logo" src="icons/icon-192.png?v=22" alt="MonTour">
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
          <img class="intro-hero-logo" src="icons/icon-512.png?v=22" alt="MonTour">
          <h1>${t("intro1Title")}</h1>
          <p class="welcome-p intro-lead">${t("intro1P")}</p>
          ${badges()}
          ${dots()}
          <button id="introNext" class="btn btn-gold btn-block intro-main-btn" type="button">${t("introNext")} <span class="btn-arrow">→</span></button>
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
    item("#/commerce", "biz", t("navBiz"));
}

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

async function viewHome(focusSearch){
  setNav(focusSearch ? "search" : "home");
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
      `<button class="chip" data-chip="${k}" style="background:${color}"><span class="chip-ic">${icon}</span>${t(k)}</button>`).join("")}</div>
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
    </div></section>
  <p class="center"><a href="#/bienvenue" style="color:var(--muted)">👋 ${t("welcomeAgain")}</a></p>`;
  $("#changeCity").onclick = e => { e.preventDefault(); viewSetup(); };
  $("#codeBtn").onclick = () => { const c = $("#codeInput").value.trim().toUpperCase();
    if (c) location.hash = "#/e/" + c; };
  rpc("mt_search_businesses", { p_query: state.city }).then(list => {
    $("#bizList").innerHTML = list.length ? list.map(b => `
      <button class="suggestion" data-code="${esc(b.code)}" style="border:1px solid #edf1fa;border-radius:12px;margin:6px 0">
        <span style="font-size:22px">🏢</span><span><strong>${esc(b.name)}</strong><br>
        <span class="muted">${esc(b.type)} · 📍 ${esc(b.city)}</span></span>
        <span class="badge b-green" style="margin-left:auto">🎟️ ${t("onMonTour")}</span></button>`).join("")
      : `<div class="empty"><div class="empty-ic">🏙️</div><p>${t("noBizHere")}</p></div>`;
    document.querySelectorAll("[data-code]").forEach(b =>
      b.onclick = () => location.hash = "#/e/" + b.dataset.code);
  }).catch(() => { $("#bizList").innerHTML = `<p class="muted">${t("error")}</p>`; });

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
        address: p.display_name, lat: +p.lat, lon: +p.lon, type: p.type }));
      location.hash = "#/lieu";
    });
  }
  si.oninput = debounce(() => doSearch(si.value));
  if (focusSearch) setTimeout(() => si.focus(), 60);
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
    ${photoPickerHtml("accPhoto")}
    <h3>${t("myBusinesses")}</h3>
    ${businesses.length ? businesses.map(b => `
      <button class="suggestion" data-open-biz="${esc(b.code)}"
        style="border:1px solid #edf1fa;border-radius:12px;margin:6px 0">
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
  String(acc.email || "").trim().toLowerCase() === OWNER_EMAIL;
/* Prix automatiques : le palier dépend du nombre d'établissements
   inscrits (codes uniques via mt_search_businesses). Rien à toucher :
   dès que MonTour atteint 10 puis 20 établissements, les prix affichés
   et les messages WhatsApp montent tout seuls. Comptage impossible =
   prix de lancement. */
const PLAN_TIERS = [
  { min: 0,  simpleCm: "10 000 FCFA", simpleCa: "80 $",
             premiumCm: "20 000 FCFA", premiumCa: "150 $" },
  { min: 10, simpleCm: "12 500 FCFA", simpleCa: "100 $",
             premiumCm: "25 000 FCFA", premiumCa: "180 $" },
  { min: 20, simpleCm: "15 000 FCFA", simpleCa: "120 $",
             premiumCm: "30 000 FCFA", premiumCa: "220 $" }
];
const planTierForCount = n =>
  PLAN_TIERS.reduce((tier, x) => (n >= x.min ? x : tier), PLAN_TIERS[0]);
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
  setNav("biz");
  const wa = (num, plan, price) =>
    `https://wa.me/${num}?text=${encodeURIComponent(t("planMsg", { plan, price }))}`;
  const card = (name, cm, ca, feats, cls) => `
  <section class="card plan-card ${cls}">
    <h2>${name}</h2>
    <p class="plan-price">🇨🇲 ${cm} <small>${t("perMonth")} · ${t("cameroon")}</small></p>
    <p class="plan-price">🇨🇦 ${ca} <small>${t("perMonth")} · ${t("montreal")}</small></p>
    <ul class="plan-feats">${feats.map(f => `<li>✓ ${t(f)}</li>`).join("")}</ul>
    <a class="btn btn-green btn-block" target="_blank" rel="noopener"
       href="${wa("237654304312", name, cm + " " + t("perMonth"))}">💬 ${t("chooseWhatsApp")} · ${t("cameroon")} 654 30 43 12</a>
    <a class="btn btn-blue btn-block" target="_blank" rel="noopener" style="margin-top:10px"
       href="${wa("14382217846", name, ca + " " + t("perMonth"))}">💬 ${t("chooseWhatsApp")} · ${t("montreal")} 438-221-7846</a>
  </section>`;
  const render = (tier, count) => {
    app.innerHTML = `<section class="card" style="margin-top:26px">
        <h2>💎 ${t("plansTitle")}</h2><p class="muted">${t("plansP")}</p>
        <p class="muted"><strong>${t("plansAuto")}</strong></p>
        ${count === null ? "" :
          `<p class="muted">${t("plansTier", { n: count })}</p>`}</section>
      ${card(t("planSimple"), tier.simpleCm, tier.simpleCa,
        ["planSimple1","planSimple2","planSimple3","planSimple4"], "plan-simple")}
      ${card(t("planPremium"), tier.premiumCm, tier.premiumCa,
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
  if (!account || accountLocked || accountIdleExpired() || !isOwnerAccount(account))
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
    let waitingTotal = 0;
    await Promise.all(businesses.map(async b => {
      try {
        const full = await rpc("mt_business_by_code", { p_code: b.code });
        b._waiting = bizServices(full).reduce((n, s) => n + svcWaiting(s), 0);
        b.city = b.city || full.city; b.country = b.country || full.country;
        b.type = b.type || full.type;
      } catch(e) { b._waiting = null; }
      if (typeof b._waiting === "number") waitingTotal += b._waiting;
    }));
    const countries = new Set(businesses.map(b => b.country).filter(Boolean));
    app.innerHTML = `<section class="card" style="margin-top:26px">
      <h2>👑 ${t("patronTitle")}</h2>
      <div class="grid">
        <div class="stat" style="background:var(--blue)"><b>${businesses.length}</b>${t("patronBiz")}</div>
        <div class="stat" style="background:var(--orange);color:var(--navy)"><b>${waitingTotal}</b>${t("patronWaiting")}</div>
        <div class="stat" style="background:var(--violet)"><b>${countries.size}</b>${t("patronCountries")}</div>
      </div>
      <p class="muted" style="margin-top:14px">${t("patronNote")}</p></section>
    <section class="card"><h2>🏪 ${t("patronList")}</h2>
      ${businesses.length ? businesses.map(b => `
      <div class="queue-row"><span style="font-size:22px">🏪</span>
        <span><strong>${esc(b.name || "")}</strong><br>
        <span class="muted">${esc(b.type || "")} · 📍 ${esc(b.city || "")}${b.country ? ", " + esc(b.country) : ""} · ${esc(b.code)}</span></span>
        <span class="row-actions">
          ${typeof b._waiting === "number" ? `<span class="badge b-orange">${b._waiting} ${t("waiting")}</span>` : ""}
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
  /* Introduction plein écran : aucun fond blanc, aucun pied de page. */
  document.body.classList.toggle("intro-mode",
    h.startsWith("#/bienvenue") || (!mBiz && !mTicket && !isRegistered()));
  if (mBiz) { setNav("home"); viewBusiness(mBiz[1].toUpperCase()); }
  else if (mTicket) viewTicket(mTicket[1]);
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
  else if (h.startsWith("#/recherche")) viewHome(true);
  else if (h.startsWith("#/monticket")) {
    const secret = localStorage.getItem("montour-ticket");
    if (secret) viewTicket(secret);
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
