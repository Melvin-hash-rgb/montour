# MonTour — version publique

Application web publique et installable (PWA) de tickets d'attente par QR code.
Même modèle que WorldLink et CabinetFlow : HTML/CSS/JS statique + le même
projet Supabase gratuit (tables `mt_*`, RLS, fonctions RPC, PIN haché).
Aucun prix affiché dans l'application. Démarre vide : les établissements
créés dans la version privée Muse (Hôpital la quintini DGZT3Q, Collège
LaSalle SWXY6F) ne sont pas récupérables automatiquement ; ils se recréent
en une minute dans l'application publique.

## Fichiers
- `index.html`, `styles.css`, `app.js`, `config.js` : l'application
- `manifest.webmanifest`, `sw.js`, `icons/` : installation PWA (Chrome/Android, iPhone)
- `supabase-schema.sql` : tables + sécurité, à appliquer une fois

## Mise en ligne — 2 étapes simples (une seule fois)

### Étape 1 — Base de données (Supabase, ~2 minutes)
1. Ouvrir le projet Supabase existant (celui de WorldLink) → **SQL Editor**.
2. Coller tout le contenu de `supabase-schema.sql` → **Run**.
   (Crée les tables `mt_businesses`, `mt_services`, `mt_tickets` et les fonctions.)

### Étape 2 — Site public (GitHub Pages, gratuit, ~3 minutes)
1. Sur github.com (compte Melvin-hash-rgb) : **New repository** → nom `montour` → Public → Create.
2. **uploading an existing file** → glisser tous les fichiers de ce dossier
   (y compris le dossier `icons`) → Commit.
3. Repo → **Settings → Pages** → Branch : `main`, dossier `/ (root)` → Save.
4. Lien public : `https://melvin-hash-rgb.github.io/montour/`
   (actif après 1-2 minutes). Le QR code des affiches pointe automatiquement
   vers ce lien + `#/e/CODE`.

Alternative Netlify : glisser le dossier sur app.netlify.com/drop, même résultat.

## Installer sur le téléphone
Ouvrir le lien public dans **Chrome** → bouton « Installer l'application »
dans MonTour, ou menu ⋮ → **Installer l'application / Ajouter à l'écran
d'accueil**. Sur iPhone (Safari) : Partager → Sur l'écran d'accueil.

## Vérifié localement (2026-12-17)
Syntaxe JS, service local (tous les fichiers en 200), aucun prix dans
l'app, PDF d'affiche A4 valide généré par le code de l'app.
Non vérifié faute d'accès depuis l'espace de travail : l'exécution du SQL
dans Supabase et le lien public final (aucun accès GitHub/Netlify/Supabase
admin connecté ici ; `gh` non connecté, SSH bloqué).
