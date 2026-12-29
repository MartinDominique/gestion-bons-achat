# CLAUDE.md - Guide pour Claude AI

Ce fichier contient les informations essentielles pour comprendre et modifier cette application.

## Contexte Rapide

**Application:** Gestion opérationnelle pour Services TMT Inc. (services techniques + panneaux d'automatisation)
**Utilisateur principal:** Martin (seul utilisateur sur le terrain actuellement). Une adjointe (« L'Adjointe ») pourra travailler au bureau sur Desktop. Multi-utilisateurs prévu. (Note: Dominique ne travaille plus pour l'entreprise.)
**Localisation:** Saint-Georges, Québec, Canada
**Stack:** Next.js 14 + Supabase + Resend + Vercel

---

## Usage Mobile vs Desktop (CRITIQUE)

| Module | Desktop | Mobile | Appareil Mobile |
|--------|---------|--------|-----------------|
| Clients | 20% | **80%** | - |
| Soumissions | 95% | 5% | - |
| Inventaire | 95% | 5% | - |
| Achats (AF) | 95% | 5% | - |
| **Bons de Travail (BT)** | 5% | **95%** | 75% Tablette, 25% Pixel 8 |
| **Bons de Livraison (BL)** | 5% | **95%** | 75% Tablette, 25% Pixel 8 |
| Gestion Client | 50% | 50% | - |

**CRITIQUE:** Les modules BT et BL sont utilisés à 95% sur mobile/tablette.
Toute modification aux composants BT ou BL doit être testée en responsive.

---

## Terminologie Métier IMPORTANTE

| Abréviation | Terme Complet | Description |
|-------------|---------------|-------------|
| **BT** | Bon de Travail | Document d'intervention chez un client (work order) |
| **BL** | Bon de Livraison | Document de livraison de matériels chez un client (delivery note) |
| **BA** | Bon d'Achat Client | Commande/PO REÇU d'un client |
| **AF** | Achat Fournisseur | Commande PASSÉE à un fournisseur |
| **BCC** | Bon de Confirmation de Commande | Confirmation au client que son matériel est en commande |
| **Prix Jobe** | Prix forfaitaire | Prix fixe incluant matériaux + main d'œuvre |

**Attention aux confusions:**
- "Bon d'achat" peut être CLIENT (BA) ou FOURNISSEUR (AF) - toujours clarifier
- `purchase_orders` dans le code = BA (bons d'achat CLIENT)
- `supplier_purchases` dans le code = AF (achats FOURNISSEURS)
- `delivery_notes` dans le code = BL (bons de livraison)
- **BT vs BL:** BT = travail effectué (heures + matériaux), BL = livraison matériels uniquement (pas d'heures)

---

## Standards de Code OBLIGATOIRES

### En-têtes de fichiers

Chaque fichier TypeScript/JavaScript DOIT avoir cet en-tête:

```javascript
/**
 * @file [chemin complet depuis src/]
 * @description [description claire, peut être multi-lignes]
 *              - Point 1
 *              - Point 2
 * @version X.Y.Z
 * @date YYYY-MM-DD
 * @changelog
 *   X.Y.Z - Description du changement
 *   X.Y.W - Changement précédent
 *   1.0.0 - Version initiale
 */
```

**Règles de versionnage:**
- MAJOR (X): Changement breaking ou refonte majeure
- MINOR (Y): Nouvelle fonctionnalité
- PATCH (Z): Fix de bug, correction

**Lors d'une modification:**
1. Incrémenter la version appropriée
2. Mettre à jour la date
3. Ajouter une ligne au changelog (en haut de la liste)
4. Le changelog garde l'historique complet

### Mise à jour RECOMMANDATIONS.md (OBLIGATOIRE)

Après chaque modification de code liée à une fonctionnalité ou un item du plan d'action dans `RECOMMANDATIONS.md`:

1. **Rayer l'item complété** avec `~~texte~~` et ajouter `✅ COMPLETE (YYYY-MM-DD)`
2. **Cocher les checkboxes** correspondantes: `- [ ]` → `- [x]`
3. **Ajouter un résumé** des fichiers modifiés/créés sous l'item complété
4. **Mettre à jour la date** du document en bas de RECOMMANDATIONS.md
5. **Mettre à jour la roadmap** dans CLAUDE.md (section "Points d'Attention / Roadmap") pour refléter les items complétés

**Exemple:**
```markdown
### 2. ~~Nom de la fonctionnalité~~ ✅ COMPLETE (2026-02-10)
**Implementation completee (2026-02-10):**
- `fichier1.js` - Description du changement
- `fichier2.js` - Description du changement
```

Cette règle assure la traçabilité des modifications et permet de savoir rapidement ce qui reste à faire.

### Dates et Heures

| Type | Format | Exemple |
|------|--------|---------|
| Affichage utilisateur | JJ MMM YYYY | 05 fév. 2026 |
| Base de données | YYYY-MM-DD | 2026-02-05 |
| Timestamp | ISO 8601 | 2026-02-05T14:30:00Z |

- **Fuseau horaire:** America/Toronto (Québec)
- **Locale:** fr-CA
- **Fonction existante:** `formatQuebecDateTime()` dans email-service.js

### Supabase - Row Level Security (RLS) — modèle « connecté = tout, non connecté = rien »

L'app est mono-entreprise: Martin et l'adjointe voient les MÊMES données. Le modèle (audit sécurité
2026-12-18, migration `20261218b_rls_authenticated_only.sql`) est donc:

```sql
-- 1. Activer RLS
ALTER TABLE public.nom_table ENABLE ROW LEVEL SECURITY;

-- 2. UNE policy, réservée au rôle authenticated (JAMAIS sans rôle: « PUBLIC » inclut anon)
CREATE POLICY authenticated_all_access ON public.nom_table
  FOR ALL TO authenticated USING (true) WITH CHECK (true);

-- 3. Le rôle anon n'a AUCUN droit sur le schéma public (révoqué + privilèges par défaut)
REVOKE ALL ON public.nom_table FROM anon;
```

**Règles:**
- Ne jamais écrire une policy sans `TO authenticated` (une policy sans rôle s'applique à `anon`, c.-à-d. à
  n'importe qui possédant l'URL Supabase + la clé anon, toutes deux visibles dans le navigateur).
- Ne pas utiliser `auth.uid() = user_id` par défaut: ça cacherait les BT de Martin à l'adjointe. Les
  permissions par utilisateur viendront avec le multi-utilisateurs (roadmap item 8).
- Les pages publiques (signature client) ne touchent JAMAIS la base avec la clé anon: elles passent par
  les routes API (service_role) protégées par jeton (voir ci-dessous).
- Vérification après une migration: `SELECT table_name FROM information_schema.role_table_grants WHERE
  table_schema='public' AND grantee='anon'` doit être vide.

### Sécurité — authentification des routes API et des pages (OBLIGATOIRE)

**Refus par défaut** (`middleware.js` v2.0.0, audit 2026-12-18): toute route `/api/*` répond **401** sans
session Supabase valide (vérifiée par `getUser()`), et toute page sans session redirige vers `/login`.
Exceptions, toutes dans `lib/auth/publicApiRoutes.js` (liste UNIQUE):
- `Authorization: Bearer <CRON_SECRET>`: Vercel Cron (`send-daily-report`, `send-weekly-report`, envoyé
  automatiquement par Vercel), workflow GitHub du backup, routes admin;
- `/api/health` (voyant BD);
- `/api/webhooks/resend` (POST): **signature Svix obligatoire** (`RESEND_WEBHOOK_SECRET`, `lib/utils/svixSignature.js`);
  503 tant que la variable manque, 401 si la signature est fausse;
- pages de signature client `/bons-travail/[id]/client` et `/bons-travail/bl/[id]/client` + leurs routes
  `[id]/public`, `[id]/complete-signature`, `[id]/send-email`: **jeton obligatoire** `?k=<public_token>`
  (colonnes `work_orders.public_token` / `delivery_notes.public_token`, UUID aléatoire, migration
  `20261218c_add_public_token.sql`). Ces routes appellent `authorizeDocumentAccess()` de
  `lib/auth/server.js` (jeton → session → secret cron). L'id entier seul ne donne plus rien.

**Règles:**
- Une nouvelle route API n'a RIEN à faire pour être protégée. Une route qui doit être publique s'ajoute à
  `lib/auth/publicApiRoutes.js` ET vérifie elle-même un jeton (jamais « ouverte » tout court).
- Une route sensible (restauration, suppression en lot) ajoute un 2e verrou: `getRequestUser()` /
  `hasCronSecret()` de `lib/auth/server.js` (voir `app/api/admin/restore/route.ts`).
- `lib/supabaseAdmin.js` (service_role) ne s'importe QUE dans `app/api/**` et `lib/services/**` (serveur).
  Jamais dans `components/`. Aucun secret dans une variable `NEXT_PUBLIC_*`.
- Les liens de signature se construisent avec le jeton: `/bons-travail/${id}/client?k=${public_token}`
  (`WorkOrderForm.js`, `DeliveryNoteForm.js`); `lib/services/client-signature.js` le relaie aux routes.
- Pas d'inscription depuis l'app (`app/login/page.js` v2.0.0): un compte se crée dans le Dashboard Supabase
  (Authentication → Users → Add user). « Allow new users to sign up » doit rester désactivé côté Supabase.
- Buckets Storage privés + URL signées (`createSignedUrl`), jamais `getPublicUrl` sur des documents clients.
- Fonctions SQL: toujours `SET search_path = ''` et références qualifiées `public.xxx`
  (migration `20261218_fix_function_search_path.sql`).
- Secrets marqués « Sensitive » dans Vercel: `SUPABASE_SERVICE_ROLE_KEY`, `RESEND_API_KEY`, `CRON_SECRET`.
- Rapport complet et état des lieux: `docs/SECURITE_AUDIT_2026-12-18.md`.

### Backup base de données (OBLIGATOIRE)

Le backup quotidien (`app/api/cron/backup/route.ts`) sauvegarde table par table via une **liste
explicite** (`const tables = [...]`). Cette liste n'est PAS automatique : une table absente de la liste
n'est **jamais sauvegardée**, et donc **définitivement perdue** en cas de restauration.

**RÈGLE ABSOLUE — À chaque modification importante de la DB, mettre à jour le backup :**

1. **Nouvelle table** → l'ajouter (ordre alphabétique) dans le tableau `tables` de
   `app/api/cron/backup/route.ts` **dans le même commit** que la migration SQL.
2. **Table renommée** → mettre à jour son nom dans la liste.
3. **Table supprimée** → la retirer de la liste.
4. **Table sans colonne `created_at`** (ex: `settings`, singleton) → aucune action spéciale : le backup
   fait déjà un repli automatique sans tri. Ne PAS ajouter de `.order('created_at')` qui casserait la table.
5. Incrémenter la version + changelog de l'en-tête de `route.ts` (voir Standards de Code).
6. **Colonne lourde** (fichier/PDF en base64, image) → NE JAMAIS la stocker en base : utiliser Supabase
   Storage. Si elle existe déjà, l'ajouter à `EXCLUDED_COLUMNS` de `route.ts` (comme
   `purchase_orders.files`), sinon la lecture expire (« statement timeout ») et la table entière
   disparaît du backup.

**Fonctionnement (v3.0.0, 2026-09-21) :** lecture **paginée** par 1000 lignes (aucune table coupée au
plafond « max rows » de Supabase), 3 tables à la fois, compte exact vérifié (lu = attendu). Une table en
erreur ou partielle ⇒ courriel au sujet **« ⚠️ … INCOMPLET »** + HTTP 500 ⇒ **workflow GitHub rouge**.
Un courriel d'échec du workflow signifie donc : soit la base ne répond pas (voir voyant BD / projet
Supabase), soit une table est en erreur (le résumé du courriel de backup dit laquelle).

**Checklist rapide lors de l'ajout d'une table :**
- [ ] Migration SQL créée dans `supabase/migrations/`
- [ ] RLS + policies définies (voir section ci-dessus)
- [ ] Table ajoutée au tableau `tables` de `app/api/cron/backup/route.ts`
- [ ] En-tête `route.ts` versionné + changelog mis à jour

**Note restauration :** `app/api/admin/restore/route.ts` est agnostique (restaure les tables présentes
dans le fichier de backup uploadé) — aucune modification requise de son côté, tant que la table est bien
dans le backup.

### Génération PDF (jsPDF)

**RÈGLE ABSOLUE — Couleurs dans les PDF clients :**
Tout texte dans un PDF destiné au client (factures, BT, BL) DOIT être en **noir pur `[0, 0, 0]`**.
Le gris (`[100, 100, 100]` ou toute autre valeur) est **INTERDIT** pour le contenu visible —
il s'imprime très mal, voire invisible sur papier. Seul le pied de page discret (numéro de page,
coordonnées entreprises) peut rester en gris, car c'est intentionnellement effacé.

Standards visuels pour tous les PDF générés avec jsPDF:

```javascript
// Logo
doc.addImage(logoBase64, 'PNG', 15, 10, 40, 15);

// Police
doc.setFont('Helvetica');

// Couleurs
const TITLE_COLOR = [51, 51, 51];      // RGB gris foncé
const TEXT_COLOR = [0, 0, 0];          // Noir

// Marges
const MARGIN = 20; // mm

// Footer avec numéro de page
doc.setFontSize(10);
doc.text(`Page ${pageNumber}`, pageWidth / 2, pageHeight - 10, { align: 'center' });
```

### Génération PDF (window.print / CSS @media print)

Standards pour les PDF générés via impression CSS (Soumissions, etc.):

**Structure multi-pages obligatoire:**
- **Header répété** sur chaque page via `<table class="print-wrapper">` avec `<thead>` (logo, infos entreprise, N° document, client, description)
- **Footer fixe** au bas de chaque page via `position: fixed; bottom: 0` (conditions générales + totaux avec les 2 lignes noires)
- **Spacer** via `<tfoot>` avec hauteur fixe (~1.4in) pour réserver l'espace du footer et éviter chevauchement

**Pagination obligatoire:**
```css
@page {
  size: letter;
  margin: 0.4in 0.6in 0.5in 0.6in;
  @bottom-center {
    content: "Pour toute question: (418) 225-3875 \\2022  Services TMT Inc. \\2022  info.servicestmt@gmail.com";
    font-size: 9px;
    color: #666;
  }
  @bottom-right {
    content: "Page " counter(page) "/" counter(pages);
    font-size: 10px;
    color: #333;
  }
}
```

**Structure HTML type:**
```html
<div class="print-area">
  <table class="print-wrapper">
    <thead><tr><td><!-- Header: logo + company + N° + client --></td></tr></thead>
    <tbody><tr><td><!-- Contenu: tableau items --></td></tr></tbody>
    <tfoot><tr><td><div class="print-footer-spacer"></div></td></tr></tfoot>
  </table>
  <div class="print-page-footer"><!-- Footer fixe: conditions + totaux --></div>
</div>
```

### Mobile / Responsive (CRITIQUE pour BT et BL)

Les modules Bons de Travail et Bons de Livraison sont utilisés à 95% sur tablette/mobile.

**Règles obligatoires:**
- Touch targets minimum **44px** (boutons, liens, inputs)
- Tester sur tablette avant chaque merge
- Utiliser `inputmode` approprié pour les claviers mobiles:
  - `inputmode="numeric"` pour les nombres
  - `inputmode="decimal"` pour les prix
  - `inputmode="tel"` pour les téléphones
  - `inputmode="email"` pour les emails

**Composants critiques à tester:**
- `WorkOrderForm.js`
- `DeliveryNoteForm.js`
- `TimeTracker.js`
- `MaterialSelector.js`
- Pages signature client (BT et BL)

### Auto-sélection des champs numériques (OBLIGATOIRE)

Tous les champs `<input>` de type nombre (prix, quantités, pourcentages) DOIVENT sélectionner automatiquement leur contenu au clic/focus pour faciliter la saisie, surtout sur mobile/tablette.

```javascript
// Pattern obligatoire pour tout input numérique éditable
<input
  type="number"
  onFocus={(e) => e.target.select()}
  // ... autres props
/>
```

**Déjà appliqué dans:**
- `DirectReceiptModal.js` (coûtant, vendant, %, quantité)
- `InventoryManager.js` (coûtant, vendant, %, quantité en stock)

**À appliquer progressivement dans:**
- `WorkOrderForm.js` / `TimeTracker.js`
- `DeliveryNoteForm.js`
- `MaterialSelector.js`
- `SupplierPurchaseManager.js` / `SupplierReceiptModal.js`
- Tout autre formulaire avec des champs numériques

### Attributs des champs texte (OBLIGATOIRE)

Tous les champs `<input>` et `<textarea>` DOIVENT avoir les attributs appropriés selon leur type de contenu.

**Champs texte libre** (descriptions, noms, adresses, notes, commentaires, instructions) :
```javascript
<input
  type="text"
  autoCorrect="on"
  autoCapitalize="sentences"
  spellCheck={true}
  // ... autres props
/>
```

**Champs codes/références/montants** (codes produits, numéros, emails, téléphones, recherche, mots de passe, codes postaux, prix) :
```javascript
<input
  type="text"
  autoCorrect="off"
  autoCapitalize="off"
  spellCheck={false}
  // ... autres props
/>
```

**Note:** Les champs `type="number"`, `type="email"`, `type="tel"`, `type="password"` sont toujours CODE/REFERENCE.
Les champs `type="date"`, `type="time"`, `type="checkbox"`, `type="radio"`, `type="file"`, `readOnly` sont exemptés.

### Listes — clic sur la ligne = ouvrir (OBLIGATOIRE)

Dans toute liste (tableau desktop ou cartes mobile), un clic/tap n'importe où sur la ligne ouvre l'élément
(voir, modifier ou créer selon le module). Règle de Martin (2026-12-05), valable pour toute nouvelle page
et toute modification d'une liste existante.

```javascript
import { rowClick, ROW_CLICK_CLASS } from '../lib/utils/rowClick';   // chemin RELATIF (pas d'alias @/)

<tr onClick={rowClick(() => ouvrir(item))} className={`... ${ROW_CLICK_CLASS}`}>
```

- `rowClick()` ignore déjà les boutons, liens, sélecteurs et champs de la ligne (Poubelle, Réception, Statut...):
  ne pas écrire de `stopPropagation` bouton par bouton. Zone sans contrôle natif à exclure: `data-no-row-click`.
- **Pas de bouton « crayon », « oeil » ou « Modifier »** sur la ligne: il ferait double emploi avec le clic.
  On garde seulement les actions qui font AUTRE chose (Supprimer, Réception, Envoyer, PDF, Dupliquer...).
- Exception: une liste à cases à cocher sans rien à « ouvrir » (ex. « À Commander ») reste telle quelle.

### Routes API GET — `force-dynamic` + `revalidate = 0` OBLIGATOIRES

En Next.js 14, une route `app/api/**/route.js` dont le `GET()` n'utilise ni `request`, ni `cookies()`,
ni `headers()` est considérée **statique**: elle est exécutée **une seule fois au déploiement** et sa
réponse est servie telle quelle jusqu'au déploiement suivant. Ça a figé « En commande » / « Réservé »
de l'inventaire pendant des mois (bug JBX884, 2026-11-03).

**Deuxième piège (2026-12-14, OSTWCCJF / ACH-2612-006):** `force-dynamic` seul ne suffit PAS. Dans une
route qui n'exporte **que `GET`** (pas de POST/PUT/DELETE), Next.js 14.2 laisse `revalidate = false`, et
son `fetch` patché met alors en cache **pour toujours** (Data Cache Vercel, qui **survit aux
déploiements**) toute réponse 200 de supabase-js (< 2 Mo). La route s'exécute bien à chaque appel
(`computed_at` frais, `x-vercel-cache: MISS`), mais ses lectures Supabase viennent d'un instantané vieux
de plusieurs semaines: aucune requête n'arrive à la base (vérifiable dans les journaux API de Supabase).
Ironie: sans `force-dynamic`, lire `request.url` déclenche `revalidate = 0` et les lectures sont fraîches;
une route GET + POST l'est aussi d'office.

```javascript
// Toute route GET qui lit la base DOIT déclarer, juste après les imports:
export const dynamic = 'force-dynamic';
export const revalidate = 0;
```

**Filet de sécurité:** `lib/supabaseAdmin.js` et `lib/supabase.js` créent leurs clients avec
`global.fetch = noStoreFetch` (`lib/supabaseFetch.js`: `cache: 'no-store'` sur chaque requête), donc le
Data Cache est ignoré quelles que soient les directives de la route. **Tout `createClient()` serveur
créé ailleurs** (cron, backup, signature, envoi de courriel) DOIT passer `{ global: { fetch: noStoreFetch } }`.
Ne jamais créer un client Supabase serveur sans ce `fetch`.

**Règles:**
1. Chaque nouvelle route avec un `GET` qui lit Supabase déclare `export const dynamic = 'force-dynamic'`
   **et** `export const revalidate = 0`.
2. Les requêtes Supabase vérifient **toujours** `error` (jamais `const { data } = ...` seul): une erreur
   doit remonter en HTTP 500 avec message, pas devenir un « succès » vide.
3. Une lecture qui peut dépasser 1000 lignes est **paginée** (`.range()` par 1000, avec `.order()` stable),
   voir `fetchAll()` dans `app/api/inventory/reservations/route.js` ou le backup.

**Vérification:** dans le journal de build Vercel, section « Route (app) », une route API doit être
`ƒ (Dynamic)`, jamais `○ (Static)`. Pour le cache des lectures: après un appel de la route, la requête
doit apparaître dans Supabase → Logs → API (agent `node`); en local, `.next/cache/fetch-cache/` doit
rester vide.

### Gestion d'Erreurs

Pattern standard pour les réponses API:

```javascript
// Succès
return NextResponse.json({ success: true, data: result });

// Erreur
return NextResponse.json(
  { success: false, error: 'Message explicite pour l\'utilisateur' },
  { status: 400 }
);
```

### Courriels (Resend / no-reply) — OBLIGATOIRE

Tous les courriels sont envoyés depuis une adresse **no-reply** de Resend
(`noreply@servicestmt.ca`). Le client ne peut donc PAS répondre directement.

**Règle 1 — Avis no-reply obligatoire:** Chaque courriel envoyé au client
(BT, BL, Factures) DOIT contenir l'avis suivant, juste avant le pied de page :

```html
<p style="color: #999; font-size: 13px; font-style: italic;">
  Ne pas répondre à ce courriel.<br>
  Pour nous contacter, utilisez le lien ci-dessous.
</p>
```

Dans le courriel de **facture**, cet avis se place sous la ligne
« N'hésitez pas à nous contacter pour toute question. »

**Règle 2 — Lien de contact cliquable:** Le « lien ci-dessous » est l'adresse
courriel de l'entreprise dans le pied de page, rendue cliquable via `mailto:` :

```html
<a href="mailto:info.servicestmt@gmail.com">info.servicestmt@gmail.com</a>
```

**Règle 3 — Format visuel unifié:** Les courriels BT, BL et Factures partagent
le même gabarit visuel (carte blanche centrée, max 600px, en-tête + corps +
avis no-reply + pied de page). Pour BT/BL, utiliser le helper
`buildStandardEmailHTML()` dans `lib/services/email-service.js`. Le courriel de
facture (`app/api/invoices/[id]/send-email/route.js`) suit le même format.

### Taxes Québec

```javascript
const TPS = 0.05;      // 5% fédérale
const TVQ = 0.09975;   // 9.975% provinciale

const subtotal = 100.00;
const tps = subtotal * TPS;
const tvq = subtotal * TVQ;
const total = subtotal + tps + tvq;
```

---

## Architecture Fichiers Clés

### Pages Principales
```
/bons-travail                    → Liste unifiée BT + BL
/bons-travail/nouveau            → Nouveau BT (WorkOrderForm)
/bons-travail/nouveau-bl         → Nouveau BL (DeliveryNoteForm)
/bons-travail/[id]/modifier      → Modifier BT
/bons-travail/bl/[id]/modifier   → Modifier BL
/bons-travail/[id]/client        → Vue signature client BT (public)
/bons-travail/bl/[id]/client     → Vue signature client BL (public)
/bons-travail/bl/[id]/expedition → Aperçu du bordereau pliable (BL sans signature): accepter l'expédition + impression directe

/(protected)/bons-achat          → Gestion BA Client
/(protected)/achat-materiels     → Achats Fournisseurs (AF)
/(protected)/inventaire          → Gestion inventaire (2 onglets: Inventaire | À Ajuster; `?onglet=ajuster`)
/(protected)/soumissions         → Soumissions/devis
/(protected)/statistiques        → Rapports & Statistiques de Ventes
/(protected)/facturation         → Module Facturation (À facturer + Factures)
/(protected)/panneaux            → Panneau virtuel: liste des dispositions
/(protected)/panneaux/[id]       → Panneau virtuel: éditeur de disposition plein écran
/(protected)/notes               → Tableau de bord Notes (PAGE D'OUVERTURE, racine → /notes)
```

### API Endpoints Critiques
```
/api/notes                             → CRUD Notes (GET liste + POST création)
/api/notes/[id]                        → GET/PUT (édition + toggle complété)/DELETE note
/api/notes/projects                    → Liste BT/BL/BA/Soumission pour sélecteur de note (filtrée: brouillons BT/BL, BA en cours, soum. envoyées/acceptées + filtre client + description du doc)
/api/work-orders                       → CRUD BT
/api/work-orders/[id]/send-email       → Envoi email BT (public avec jeton ?k=, sinon session)
/api/work-orders/[id]/public           → Lecture BT pour la page de signature (public avec jeton ?k=)
/api/work-orders/[id]/complete-signature → Signature + envoi auto + sortie de stock (public avec jeton ?k=)
/api/delivery-notes                    → CRUD BL (GET liste + POST création)
/api/delivery-notes/[id]              → GET/PUT/DELETE BL individuel
/api/delivery-notes/[id]/send-email    → Envoi email BL + inventaire OUT + suivi BA
/api/delivery-notes/[id]/complete-signature → Complétion signature + changement statut (finalisation partagée: lib/services/delivery-note-finalize.js)
/api/delivery-notes/[id]/ship          → Expédition SANS signature (colis): BL finalisé comme à la signature, sans signature
/api/delivery-notes/[id]/pdf           → PDF du BL pour impression (bordereau pliable si expédié sans signature)
/api/delivery-notes/[id]/public        → Accès public BL (vue client, jeton ?k= obligatoire)
/api/purchase-orders                   → CRUD BA Client
/api/purchase-orders/[id]/send-confirmation → Envoi BCC (confirmation commande)
/api/purchase-orders/[id]/invoices     → Factures liées au BA (via BT/BL rattachés) + URL signée PDF (onglet Docs du dossier BA)
/api/purchase-orders/invoices-summary  → Résumé des factures par BA en UNE requête (envoyées/brouillons/Acomba/Varia) — pastille « Factures » de la liste BA
/api/clients                           → CRUD clients
/api/products                          → CRUD produits
/api/products/search                   → Recherche serveur inventaire (modes: search, all, group)
/api/products/recalc-usd               → Recalcul des coûtants achetés en USD (GET aperçu / POST appliquer)
/api/exchange-rate                     → Taux USD→CAD (Banque du Canada + replis + cache settings)
/api/products/groups                   → Groupes de produits distincts
/api/products/duplicates               → Doublons de l'Inventaire: groupes de fiches aux codes semblables (normalisés, 2 tables)
/api/products/merge                    → Fusion de 2 fiches en double (GET aperçu / POST: N° + description gardés, mouvements/documents/hist. prix fusionnés)
/api/products/delete                   → Suppression d'une fiche produit (GET vérification: mouvements, hist. prix, documents, doublons / POST supprimer)
/api/inventory/reservations            → En commande (AF) + Réservé (BT/BL non signés) + détail par doc
/api/items-to-order                    → Liste À Commander (GET par statut, enrichi inventaire vivant qté/en commande/coûtant/vendant + POST ajout enrichi/fusion)
/api/items-to-order/[id]               → GET/PUT/DELETE item à commander
/api/items-to-order/mark-ordered       → Marque un lot commandé + lie l'AF (après création AF)
/api/items-to-adjust                   → Liste « À Ajuster » (GET enrichi En main vivant / `?count=1` pastille, POST marquer un produit: 1 ligne par code)
/api/items-to-adjust/[id]              → PUT note / DELETE retirer sans ajuster
/api/items-to-adjust/apply             → POST quantités comptées: stock_qty mis à jour (relu avant écriture) + mouvement 'adjustment' + ligne retirée
/api/statistics                        → Rapports & Statistiques de ventes (GET avec filtres) — v2: la facture fait foi, sinon estimation complète; calcul dans lib/services/statistics-data.js
/api/statistics/financial              → Statistiques financières (GET: par mois, par client, en attente)
/api/settings                          → Paramètres globaux (GET + PUT, singleton id=1)
/api/invoices                          → CRUD Factures (GET liste + POST création; GET ?with_payments=1 joint les paiements de chaque facture)
/api/invoices/[id]                     → GET/PUT/DELETE facture individuelle
/api/invoices/[id]/send-email          → Envoi facture PDF par email au client
/api/invoices/[id]/pdf-url              → URL signée fraîche du PDF de la facture (Storage) — « voir la facture » depuis Statistiques
/api/invoices/[id]/payments             → Paiements d'une facture (date, mode, N° chèque/virement, note, escompte) + autres factures réglées par le même paiement — fenêtre « Paiements » de l'onglet Factures
/api/invoices/relink                   → Réparation liens BT/BL ↔ facture manquants (GET aperçu / POST appliquer; auto au chargement « À facturer »)
/api/invoices/[id]/sync-inventory      → Ajuste l'inventaire selon les matériaux facturés vs BT/BL (POST; { revert:true } = retour à l'état du BT/BL)
/api/invoices/deduction                → Déduction « Varia » (POST): ferme un BT/BL depuis la fiche de facturation SANS créer de facture (inventaire ajusté + invoice_id = -2)
/api/statements/[clientId]              → État de compte client (GET, ?as_of=YYYY-MM-DD)
/api/statements/[clientId]/send-email   → Aperçu/envoi PDF de l'état de compte (body as_of); chaque ENVOI est enregistré dans statement_sends
/api/statements/[clientId]/history      → Historique: relevés envoyés (snapshot par envoi, ?pdf=<id> → URL signée) + tous les paiements reçus regroupés par saisie
/api/reports/sales                     → Rapport de ventes comptable (GET: mois/année/plage)
/api/reports/sales/send-email          → Envoi rapport de ventes PDF au comptable (CC bureau)
/api/reports/payments                  → Rapport de paiements comptable (GET: mois/année/plage)
/api/reports/payments/send-email       → Envoi rapport de paiements PDF au comptable (CC bureau)
/api/reports/aging                     → Âge des comptes clients (GET ?as_of= &basis=invoice|due): sommaire par client payeur + détail par facture, lecture seule — calcul dans lib/services/aging-report.js
/api/product-associations              → Items associés « As » (GET ?parent= / ?child= / ?codes=&mode=counts, POST création)
/api/product-associations/[id]         → PUT (quantité par défaut, note) / DELETE lien associé
/api/product-kits                      → Produits assemblés (kits): GET ?kit=CODE (composantes enrichies, coûtant total, assemblable) / ?component=CODE (kits qui l'utilisent) / POST ajout d'une composante
/api/product-kits/[id]                 → PUT (quantité par kit, note) / DELETE composante
/api/product-kits/apply-cost           → POST: coûtant du kit = somme des composantes (Hist. Prix), vendant intact
/api/panel-specs                       → Panneau virtuel: fiche technique par code (GET ?code= / ?mode=status / ?mode=library / ?mode=products&filter=yes|missing, PUT upsert)
/api/panel-layouts                     → Panneau virtuel: dispositions (GET liste / ?mode=submissions, POST vide | { from_submission } | { duplicate_from })
/api/panel-layouts/[id]                → Panneau virtuel: une disposition (GET, PUT sauvegarde avec verrou de version → 409, DELETE)
/api/panel-layouts/[id]/versions       → Panneau virtuel: historique de versions (GET liste / ?version_id=, POST version manuelle)
/api/panel-layouts/[id]/send-enclosure → Panneau virtuel: ajoute le(s) boîtier(s) retenu(s) de tous les boîtiers de la disposition à la soumission liée, quantités manquantes seulement (GET aperçu / POST)
/api/panel-layouts/[id]/materials     → Panneau virtuel: matériel de la soumission liée (GET lignes + fiches / POST plusieurs fiches + résumé d'import recalculé)
/api/panel-specs/photo                 → Panneau virtuel: 2 photos par fiche (POST multipart / DELETE), bucket privé panel-photos
/api/health                            → Ping base de données (ok/slow/down + latence) — voyant BD de la navigation
/api/webhooks/resend                   → Webhook Resend (public, signature Svix vérifiée avec RESEND_WEBHOOK_SECRET): met à jour email_sends par id Resend (delivered/delayed/bounced/complained/failed), alerte bureau au 1er rejet
/api/email-sends                       → Journal des courriels clients (GET: ?resend_id=&check=1 vérif. active GET /emails/{id} · ?document_type=&ids= dernier envoi par document · ?client_id= tous les envois d'un client)
/api/send-daily-report                 → Rapport quotidien des AF en cours par courriel (cron Vercel 8 h, GET/POST) — gabarit dans lib/services/daily-purchase-report.js
/api/cron/backup                       → Backup quotidien (+ Âge des comptes clients en pièces jointes PDF/CSV, au mieux)
```

### Services Importants
```
lib/services/email-service.js       → Génération PDF + envoi email (BT + BL + rapports)
lib/services/pdf-common.js          → En-tête/footer PDF standardisé
lib/services/client-signature.js    → Gestion signatures (BT + BL)
lib/services/delivery-note-finalize.js → Finalisation d'un BL (stock, suivi BA, backorder, courriel) partagée signature / expédition sans signature
lib/services/statement-data.js      → État de compte à une date donnée (as_of), partagé écran/PDF/courriel
lib/services/aging-report.js        → Âge des comptes clients à une date (mêmes soldes que l'état de compte via invoiceBalanceAsOf(), client payeur, tranches) — tests: npm test
lib/services/aging-pdf.js           → Âge des comptes: PDF sommaire (TOTAUX + %) et détail (« tous les détails » = sommaire en 1re page puis une page par client; un client seul = sans sommaire), constructeurs purs client/serveur
lib/utils/agingBuckets.js           → Âge des comptes: tranches (base date de facture = Acomba, ou échéance = relevé), pur, testé
lib/utils/agingCsv.js               → Âge des comptes: CSV sommaire/détail (Excel fr-CA: « ; », virgule décimale, BOM), pur, testé
lib/services/daily-purchase-report.js → Rapport quotidien des achats (HTML courriel Gmail mobile + desktop, alertes 🔴/🟠 en texte, date du Québec) — tests: npm test
lib/services/billing-group.js       → Compte payeur commun: fiches client regroupées pour l'état de compte (loadBillingMap)
lib/services/statistics-data.js     → Statistiques opérationnelles: revenu/coût par BT/BL (facture liée si elle existe, sinon estimation M.O. + déplacements + matériaux), coûtant par code, soumissions à part
lib/services/invoice-inventory.js   → Sync inventaire ↔ facture (delta = facturé − BT/BL − déjà appliqué, mouvements 'invoice', idempotent) + déduction « Varia » (mouvements 'deduction', réf. N° BT/BL)
lib/constants/deduction.js          → Déduction « Varia »: libellé, sentinelles invoice_id (-1 Acomba, -2 Varia), helpers isDeduction()/invoiceIndicator()
lib/utils/holidays.js               → Jours fériés Québec (calcul dynamique)
lib/utils/priceShift.js             → Décalage historique prix (3 niveaux)
lib/utils/paymentDelay.js           → Retard d'une facture À UNE DATE (relevé OU paiement) + intérêt simple — source unique, pur, testé
lib/utils/currency.js               → Conversion USD→CAD (taux + frais bancaires), cost_price toujours en CAD
lib/utils/adjustList.js             → Liste « À Ajuster »: quantité comptée → écart (IN/OUT, cible ≥ 0), note et N° AJ- du mouvement — pur, testé
lib/constants/paymentTerms.js       → Source unique conditions de paiement (liste, défaut, échéance) + mention d'intérêts (Soum./Facture/État de compte — jamais BT/BL)
lib/utils/productSearch.js          → Recherche produits tolérante (tirets/accents ignorés)
lib/services/product-associations.js → Helpers serveur items associés (lookupProducts par code, normalizeCode)
lib/services/product-kits.js        → Produits assemblés (kits), serveur: loadKits, expandMaterialsWithKits (sorties de stock BT/BL), expandQuantityMapWithKits (facture, Varia, Réservé), kitSummary
lib/utils/kitExpansion.js           → Produits assemblés: calculs purs et testés (kit → composantes, coûtant, assemblable) — tests: npm test
lib/constants/productKit.js         → Produits assemblés: libellés (« Produit assemblé (kit) », « Kit », onglet « Composantes ») + isKit()
lib/utils/associationsCache.js      → Cache client des compteurs « As » (1 requête groupée par écran) + hook useAssociationCount
lib/panel/specs.ts                  → Panneau virtuel: module pur (listes, mm ↔ po, dimensions manquantes, validation)
lib/panel/layout.ts                 → Panneau virtuel: CALCULS purs et testés (conflits, fond requis, profondeur, chaleur, boîtiers) — tests: npm test
lib/panel/items.ts                  → Panneau virtuel: fabrique des pièces d'une disposition (depuis une fiche, rail, goulotte, pièce libre)
lib/panel/boxes.ts                  → Panneau virtuel: PLUSIEURS BOÎTIERS par disposition (cadres côte à côte, repère commun ↔ repère du boîtier, réaffectation au dépôt, zone « à placer ») — pur, testé
lib/services/panel-layouts.js       → Panneau virtuel: validation des dispositions, import d'une soumission, cascade de renommage
lib/services/panel-specs.js         → Panneau virtuel: helpers serveur (URL signées des photos, cascades renommage/fusion/suppression)
lib/auth/publicApiRoutes.js         → Sécurité: liste UNIQUE des routes/pages publiques + hasCronSecret() (importée par middleware.js, Edge)
lib/auth/server.js                  → Sécurité: getRequestUser(), authorizeDocumentAccess() (jeton ?k= → session → cron), unauthorized()
lib/services/email-log.js           → Journal des courriels clients (email_sends): recordEmailSend() (erreur vérifiée), applyEmailEvent() (jamais de rétrogradation: un rejet n'est jamais écrasé par « livré »), checkWithResend() (GET /emails/{id}), notifyOfficeOfRejection()
lib/utils/emailStatus.js            → Statuts de livraison (sent/delivered/delayed/bounced/complained/failed): machine d'états nextEmailStatus(), libellés fr, fenêtre de surveillance 10 s / 3 min — pur, testé
lib/utils/svixSignature.js          → Vérification de la signature Svix (webhooks Resend): HMAC-SHA256 sur id.timestamp.body, tolérance 5 min — pur, testé
lib/supabase.js                     → Client Supabase (browser)
lib/supabaseAdmin.js                → Client Supabase (server, bypass RLS)
```

### Composants Principaux
```
components/work-orders/WorkOrderForm.js       → Formulaire BT complet
components/work-orders/TimeTracker.js         → Suivi temps (arrondi quart heure + surcharges)
components/work-orders/MaterialSelector.js    → Sélection matériaux (partagé BT+BL)
components/delivery-notes/DeliveryNoteForm.js → Formulaire BL (livraison matériels)
components/delivery-notes/DeliveryNoteClientView.js → Vue client + signature BL (page publique)
components/delivery-notes/DeliveryNoteShipPreview.js → Page « Expédition sans signature »: aperçu à l'écran, Accepter et expédier (/ship), impression directe
components/delivery-notes/DeliveryNoteShipSheet.js  → Bordereau pliable en HTML (feuille lettre, même mise en page que le PDF addPackingHeader)
components/order-list/OrderListManager.js     → Page « À Commander » (2 vues, groupement fournisseur, Créer AF)
components/order-list/AddToOrderButton.js     → Bouton réutilisable « + À commander » (BT/BL/Soum./Inventaire)
components/adjust-list/AddToAdjustButton.js   → Bouton « À ajuster » (balance, sarcelle): note un produit dont la qté d'inventaire est fausse (BT/BL/Soum./AF/Inventaire)
components/adjust-list/AdjustListManager.js   → Onglet Inventaire → « À Ajuster »: En main vivant, qté comptée, écart, Appliquer / Appliquer tout, poubelle
components/SupplierPurchaseManager.js         → Gestion AF + bouton Réception directe
components/SupplierPurchaseServices.js        → Services recherche produits, hooks AF
components/SupplierReceiptModal.js            → Réception AF (partielle/complète)
components/DirectReceiptModal.js              → Réception directe sans AF + ajustement inventaire
components/InventoryManager.js                → Gestion inventaire (recherche serveur, modal unifié)
components/currency/CostPriceField.js         → Champ coûtant partagé CAD/USD + hook useExchangeRate + UsdBadge
components/PurchaseOrder/BCCConfirmationModal.js → Modal BCC (confirmation commande client)
components/SplitView/                         → Panneau latéral (BA/AF/Soumission/BT/BL inline)
components/ClientManager.js                   → Gestion clients
components/DbStatusBadge.js                   → Voyant état base de données (vert/orange/rouge) dans Navigation, poll /api/health
components/Toast.js                           → Notification flottante succès/erreur (portail, bas d'écran, ne déplace jamais la page) — Facturation, État de compte, Rapports compta
components/statistics/StatisticsManager.js    → Composant principal Statistiques (2 sous-onglets: Opérationnel + Financier)
components/statistics/StatisticsFilters.js    → Filtres de recherche opérationnel (type, dates, client, etc.)
components/statistics/SalesReport.js          → Tableau ventes + bandeau résumé + pagination
components/statistics/StatisticsPDFExport.js  → Export PDF rapport de ventes opérationnel
components/statistics/FinancialStatistics.js  → Orchestrateur sous-onglet Financier (factures)
components/statistics/FinancialFilters.js     → Filtres financiers (période, client, statut, vue)
components/statistics/FinancialReport.js      → Rapport financier (par mois, par client, en attente)
components/statistics/FinancialPDFExport.js   → Export PDF rapport financier
components/invoices/InvoiceManager.js         → Module Facturation (2 onglets: À facturer + Factures + Rapport Acomba)
components/invoices/InvoiceEditor.js          → Éditeur facture (lignes éditables + calculs auto TPS/TVQ + badges BA/Soumission cliquables)
components/invoices/InvoiceReferencePanel.js  → Panneau lecture seule BA/Soumission liés (consultation prix de vente client)
components/invoices/InvoiceProductSearch.js   → Recherche d'article (tolérante) pour ajouter un matériau à la facture / au détail du forfait
components/invoices/InvoicePaymentsModal.js   → Fenêtre « Paiements » d'une facture (onglet Factures): date, mode, N° chèque/virement, note, factures réglées par le même paiement, suppression
components/invoices/StatementHistory.js       → Section « Historique » de l'état de compte: relevés envoyés (quand, à qui, quoi, PDF) + tous les paiements reçus (factures payées comprises)
components/invoices/AgingReport.js            → Onglet « Âge des comptes » (Facturation): date du rapport, base Date de facture / Échéance, sommaire par client (clic = détail), PDF/CSV
components/invoices/AccountingReports.js      → Onglet Rapports compta (ventes + paiements, PDF + envoi comptable)
components/notes/NotesManager.js              → Tableau de bord Notes (page d'ouverture, recherche, filtre, CRUD)
components/notes/NoteCard.js                  → Carte note (couleur urgence, checkbox, badge projet cliquable)
components/notes/NoteForm.js                  → Modal créer/éditer note + sélecteur document (BT/BL/BA/Soum.)
components/associations/AssociatedItemsButton.js → Carré « As » (items associés) sur une ligne produit (BT/BL/Soum./AF/Inventaire)
components/associations/AssociatedItemsModal.js  → Fenêtre « As »: cocher les associés à ajouter (portail, 44 px)
components/associations/ProductAssociationsPanel.js → Panneau partagé: liste des associés, sélection, ajout/retrait de liens, « Suggéré par »
components/inventory/ProductKitPanel.js       → Onglet « Composantes » d'un produit assemblé (liste, ajout par recherche, qté par kit, retrait, coûtant calculé, assemblable)
components/inventory/KitBadge.js              → Pastille « Kit » (Inventaire, recherche BT/BL, recherche et lignes de facture)
components/settings/InfoPanel.js              → Paramètres → onglet « Infos »: manuel d'administration (ajouter/retirer un utilisateur dans Supabase, mot de passe, sécurité, sauvegarde, voyant BD, dépannage, courriels aux clients + webhook Resend, liens)
components/email/EmailDeliveryStatus.js       → Suivi actif après un envoi (10 s pendant 3 min, continue après « accepté »; passe à « Rejeté » + raison si Resend change d'avis) — Factures, État de compte, BCC, liste BT/BL
components/email/EmailStatusBadge.js          → Pastille statique du dernier envoi d'un document (Envoyé / Accepté / Livré / Retardé / Rejeté + raison en infobulle)
components/email/useEmailSendStatuses.js      → Hooks: useEmailSendStatuses(type, ids) (dernier envoi par document, lots de 200), useEmailSendsByResendIds(ids)
```

---

## Base de Données - Tables Principales

### work_orders (BT)
```sql
id, bt_number, client_id, linked_po_id, invoice_id,
work_date, time_entries (JSONB), total_hours,
work_description, status, is_prix_jobe,
signature_data, signature_timestamp, client_signature_name
```
**Statuts:** draft, signed, pending_send, completed
**Indicateur facture:** `invoice_id IS NULL` → non facturé (rouge) | `> 0` → facturé (vert) | `-1` → Acomba (ambre) | `-2` → Déduction « Varia » (violet, aucune facture). Voir `lib/constants/deduction.js`

### clients
```sql
id, name, company, address, travel_minutes,
contact_name, email, phone,
contact_name_2, email_2, contact_2,
contact_name_admin, email_admin, contact_admin,
hourly_rate_regular, transport_fee, email_billing, payment_terms,
preferred_payment_method,   -- mode habituel: cheque | virement | interac | comptant (NULL = non spécifié)
additional_emails,          -- JSONB [{email, label}]: adresses supplémentaires (ex. 2e admin)
billing_parent_id,          -- compte payeur: id de la fiche qui regroupe l'état de compte (NULL = autonome)
statement_name,             -- nom affiché sur l'état de compte (NULL = nom de la fiche)
signatory_1..signatory_5
```

### purchase_orders (BA Client)
```sql
id, po_number, client_id, client_name,
submission_no, status, amount, total_amount
```
**Statuts:** in_progress, partial, completed

### supplier_purchases (AF)
```sql
id, purchase_number, supplier_id, linked_po_id,
items (JSONB), subtotal, tps, tvq, total_amount, status
```
**Statuts:** draft, in_order, ordered, partial, received, cancelled

### delivery_notes (BL)
```sql
id, bl_number, client_id, client_name, linked_po_id, invoice_id,
delivery_date, delivery_description, status,
is_prix_jobe, no_signature,   -- no_signature: expédié sans signature du client (colis / pochette)
signature_data, signature_timestamp,
client_signature_name, recipient_emails (JSONB),
parent_bl_id, child_bl_id,
user_id, created_at, updated_at
```
**Statuts:** draft, ready_for_signature, signed, pending_send, sent
**Matériaux:** Table séparée `delivery_note_materials` (product_id, quantity, unit, unit_price, ordered_quantity, previously_delivered, etc.)
**Indicateur facture:** `invoice_id IS NULL` → non facturé (rouge) | `> 0` → facturé (vert) | `-1` → Acomba (ambre) | `-2` → Déduction « Varia » (violet, aucune facture). Voir `lib/constants/deduction.js`
**Backorder:** `parent_bl_id` = BL d'origine (si suivi), `child_bl_id` = BL de suivi (si BO créé)

### invoices (Factures)
```sql
id, invoice_number, client_id, client_name, client_address,
source_type ('work_order'|'delivery_note'), source_id, source_number,
invoice_date, due_date, payment_terms,
line_items (JSONB), subtotal, tps_rate, tvq_rate, tps_amount, tvq_amount, total,
total_materials, total_labor, total_transport,
status, is_prix_jobe, notes, pdf_url,
jobe_detail_items,          -- JSONB (Prix Jobé): détail INTERNE du forfait (M.O./transport/matériaux: qté, vendant, coûtant) — jamais sur le PDF client
sent_at, paid_at, user_id, created_at, updated_at
```
**Statuts:** draft, sent, partial, paid
**Line items types:** labor, transport, material, forfait, other
**Facture de crédit (avoir):** `total < 0` (quantités/prix négatifs). Elle apparaît à l'état de compte
et réduit le solde du client tant qu'elle n'est pas réglée; son règlement est un `invoice_payments`
de montant **négatif** (remboursement au client ou application sur une autre facture).

### statement_sends (État de compte — historique des relevés envoyés)
```sql
id, client_id (fiche PAYEUR, sans FK), client_name, statement_date (« relevé au »), sent_at,
sent_to (JSONB ["a@b.com"]), cc, include_interest, interest_rate,
balance, interest, total_due, open_count, credit_count,
invoices (JSONB figé: [{invoice_id, invoice_number, source_number, invoice_date, due_date, balance, days_overdue, interest, is_credit}]),
pdf_path (Storage `invoices/statements/AAAA/MM/...-HHMMSS.pdf`), user_id, created_at
```
**But (Martin, 2026-12-19):** prouver, pour un client qui paie mal, **quand et quoi** lui a été envoyé (et si les
intérêts étaient facturés) avant de lui charger des intérêts. Une ligne par **envoi réussi** (`send-email` v1.9.0,
après la réponse Resend), **jamais pour un aperçu PDF**. Le contenu est un **instantané figé**: les paiements reçus
ensuite ne le modifient pas. Le PDF d'un envoi réel est horodaté (plus d'écrasement entre deux envois du même jour);
l'aperçu garde son chemin stable (écrasé). Écriture best-effort: un raté n'annule pas l'envoi (`history_saved:false`
+ avertissement à l'écran). Aucun historique avant le 2026-12-19 (PDF antérieurs dans Storage non reconstitués:
impossible de distinguer aperçu et envoi). **RLS:** authenticated. **Backup:** v3.8.0. Migration
`20261219_create_statement_sends.sql` **appliquée** (2026-12-19).
**Affichage:** fiche État de compte → section « Historique » (`StatementHistory.js`, repliée, 12 derniers mois puis
« Voir tout ») + mention « Relevé envoyé n× · dernier <date> » sur chaque facture due + colonne « Dernier relevé »
dans la liste des états de compte (« jamais » en ambre si le client est en retard). Le bloc « Paiements reçus » de la
même section lit `invoice_payments` (toutes les factures du client, payées comprises, regroupées par saisie comme
`/api/invoices/[id]/payments`): aucune migration pour lui.

### email_sends (Journal des courriels envoyés aux clients — suivi de livraison)
```sql
id (BIGSERIAL), resend_id (TEXT, id Resend, index unique partiel), document_type (NOT NULL: work_order|delivery_note|invoice|statement|bcc|other),
document_id (BIGINT: id du BT/BL/facture, id de statement_sends pour un relevé, id du BA pour un BCC), document_number,
client_id, client_name, recipients (JSONB ["a@b.com"]), cc (JSONB), subject,
status ('sent'|'delivered'|'delayed'|'bounced'|'complained'|'failed', défaut 'sent'), status_detail (raison Resend: data.bounce.message + type/subType),
last_event_at, events (JSONB [{type, at, detail, source: 'webhook'|'check'}]), sent_at, user_id, created_at, updated_at
```
**But (audit 2026-12-22):** savoir si le client a VRAIMENT reçu le courriel. Avant, « envoyé » voulait seulement dire
« Resend a répondu 200 »: un rejet du serveur du client (immédiat ou tardif, ex. Exchange Online « 550 5.7.1
TRANSPORT.RULES.RejectMessage ») n'était vu nulle part, et les BL n'avaient même pas de journal (colonnes
`delivery_notes.email_*` jamais créées en production). Une ligne par envoi réussi (`recordEmailSend()`, insertion
**vérifiée**, une seule colonne NOT NULL sans défaut: `document_type`), écrite par `work-orders/[id]/send-email`,
`complete-signature`, `auto-send.js`, `delivery-notes/[id]/send-email`, `delivery-note-finalize.js`,
`invoices/[id]/send-email`, `statements/[clientId]/send-email`, `purchase-orders/[id]/send-confirmation`.
**Machine d'états (`lib/utils/emailStatus.js`):** sent → delivered / delayed; bounced / complained / failed sont
**terminaux**: un « delivered » reçu après un rejet (événements dans le désordre, ou GET /emails/{id} en retard) ne
rétrograde jamais le statut. Mise à jour par le webhook (`/api/webhooks/resend`) OU par vérification active
(`/api/email-sends?resend_id=&check=1`, utilisée par `EmailDeliveryStatus` 10 s pendant 3 min). Premier passage à un
statut d'erreur ⇒ courriel d'alerte au bureau (`COMPANY_EMAIL`) avec la raison et le rappel Suppressions.
**Rappel Resend:** après un rejet dur, l'adresse peut être mise dans la liste **Suppressions** de Resend; la retirer
avant de renvoyer, sinon le renvoi rebondit aussitôt sans atteindre le client. **Tolérance:** tout le code fonctionne
si la table manque (`available:false`, aucun envoi bloqué). **RLS:** authenticated. **Backup:** v3.10.0. Migration
`20261222b_create_email_sends.sql`.
**Note:** `delivery_notes` n'a PAS de colonnes `email_sent_at` / `email_sent_to` / `email_message_id` /
`auto_send_success` (déclarées dans `20260212_create_delivery_notes.sql` mais absentes en production): ne plus les
écrire ni les sélectionner; le dernier envoi d'un BL se lit dans `email_sends`.

### notes (Notes)
```sql
id (UUID), title, description,
note_type ('global'|'project'),
project_type ('work_order'|'delivery_note'|'purchase_order'|'submission'), project_id, project_number,
client_id, client_name,
due_date, completed, completed_at,
user_id, created_at, updated_at
```
**Tri:** échéance croissante d'abord, puis notes sans date par création.
**Urgence (couleur):** 🔴 0-1 j ou en retard · 🟠 2-7 j · ⚪ 8+ j ou sans date.
**Complétées:** masquées du tableau de bord (jamais supprimées par la complétion).
**Lien projet:** `project_id` polymorphe (pas de FK), badge cliquable → panneau SplitView.

### items_to_order (Liste À Commander)
```sql
id (UUID), product_id, product_code, description, unit, quantity,
suggested_supplier, cost_price,
source_type ('work_order'|'delivery_note'|'submission'|'inventory'|'manual'),
source_id, source_number, client_name, notes,
status ('pending'|'ordered'), ordered_at,
supplier_purchase_id, supplier_purchase_number,
user_id, created_at, updated_at
```
**But:** file de réapprovisionnement. Ajout d'un tap (« + À commander ») depuis BT/BL/Soumission/Inventaire.
**Enrichissement:** fournisseur suggéré + coûtant remplis côté serveur depuis `products`/`non_inventory_items` si absents.
**Fusion:** un doublon `pending` (même `product_code`) additionne la quantité au lieu de créer une ligne.
**Flux commande:** sélection → « Créer l'AF » (sessionStorage `af-prefill`) → onglet AF pré-rempli → à la sauvegarde, items passés en `ordered` + lien `supplier_purchase_id/number`.
**Marquage robuste (2026-08-06):** à la sauvegarde d'un AF, les items en attente sont marqués `ordered` par leur `id` explicite (flux « Créer l'AF ») ET, pour un **nouvel** AF, par correspondance de `product_code` avec les articles de l'AF — donc un AF construit **manuellement** vide aussi la liste. Voir `mark-ordered` v1.1.0 + `markOrderedForPurchase` (SupplierPurchaseHooks).
**RLS:** authenticated (liste partagée, comme notes/factures).

### items_to_adjust (Liste À Ajuster)
```sql
id (UUID), product_code (TEXT UNIQUE), description, unit,     -- snapshots (la liste relit la fiche)
source_type ('work_order'|'delivery_note'|'submission'|'supplier_purchase'|'inventory'|'manual'),
source_id (TEXT), source_number, client_name, notes,
user_id, created_at, updated_at
```
**But:** « la qté d'inventaire est fausse, je corrige plus tard ». Un tap sur le bouton « À ajuster » (balance, à côté
du panier « À commander ») dans BT/BL, Soumission, AF ou Inventaire note le produit; **rien ne change dans le stock**.
Inventaire → onglet **« À Ajuster »** (pastille orange, aussi sur l'onglet Inventaire de la navigation): En main relu,
champ **Compté** (pré-rempli, auto-sélection, clavier numérique), écart calculé (+3 / −2), « Appliquer » par ligne ou
« Appliquer tout » (confirmation avec résumé). **Quantités seulement**, jamais les prix.
**Application (serveur, supabaseAdmin):** fiche relue avant l'écriture → `products.stock_qty` = compté (jamais < 0),
mouvement `inventory_movements` `reference_type = 'adjustment'` (IN/OUT, N° `AJ-AAMMJJ-nnn`, note « Liste À ajuster:
compté 12 (était 9) · depuis BT-… »), puis la ligne **disparaît** (pas d'historique ici: il est dans l'Historique des
mouvements). Écart nul = ligne retirée sans mouvement. Poubelle = retirer sans ajuster. Un produit introuvable reste
dans la liste avec la raison.
**Un seul exemplaire par code** (UNIQUE): un 2e tap met à jour la provenance (« Déjà noté »).
**Pastille:** `GET /api/items-to-adjust?count=1`; l'événement navigateur `items-to-adjust-changed` (émis par le bouton
et la liste) la rafraîchit sans changer de page. Le bouton « Plus » (cellulaire) additionne À commander + À ajuster.
**Calculs:** `lib/utils/adjustList.js` (pur, testé). **RLS:** authenticated. **Backup:** v3.6.0.

### product_associations (Items associés « As »)
```sql
id (UUID), parent_code, child_code,      -- codes produits TEXTE (products / non_inventory_items), sans FK
default_quantity,                        -- qté suggérée PAR UNITÉ du parent (× qté du parent au moment de la suggestion)
notes, user_id, created_at, updated_at
UNIQUE (parent_code, child_code), CHECK (parent_code <> child_code)
```
**But:** « quand j'ajoute A, propose-moi aussi B ». Lien à **sens unique** (parent → enfant): ajouter le
disjoncteur propose le rail DIN, pas l'inverse (créer le 2e lien si voulu).
**Carré « As »:** sur chaque ligne de BT/BL (MaterialSelector), Soumission, AF: violet + compteur si le produit
a des associés, contour gris pointillé sinon. **Sans tap, rien ne change.** Un tap ouvre la fenêtre:
cases **décochées par défaut**, quantité = `default_quantity × qté du parent` (modifiable), bouton
« Ajouter (n) » → fusion des quantités si l'article est déjà dans le document. Aucun ajout automatique.
**Gestion des liens:** Inventaire → fiche → onglet « Associés » (associés + « Suggéré par »), OU directement
dans la fenêtre « As » d'un module (« Associer un produit à … », retrait avec confirmation).
**Pas de champ contexte vente/achat** (décision 2026-09-10): mêmes liens partout, l'utilisateur coche.
**Renommage de code:** `/api/products/rename` cascade `parent_code` + `child_code`.
**RLS:** authenticated (liste partagée). **Backup:** table dans `app/api/cron/backup/route.ts`.

### product_kit_components (Produits assemblés — kits)
```sql
id (UUID), kit_code, component_code,     -- codes produits TEXTE (products.product_id), sans FK
quantity,                                -- qté de la composante consommée PAR UNITÉ du kit (NUMERIC 12,4 > 0)
sort_order, notes, user_id, created_at, updated_at
UNIQUE (kit_code, component_code), CHECK (kit_code <> component_code)
```
**But:** vendre UN produit (ex. panneau assemblé) qui consomme PLUSIEURS produits de l'inventaire. Le client ne voit
que le kit (BT, BL, facture, PDF, courriel): **les composantes n'apparaissent jamais sur un document client**.
**Fiche:** `products.is_kit = true` (case « Produit assemblé (kit) », enregistrée tout de suite comme « Panneau
virtuel ») + onglet **« Composantes »** (`ProductKitPanel.js`). Un kit **n'a pas de stock**: « En main » affiche « — »
dans la liste et « kit » sur la facture; l'onglet montre les **kits assemblables** (min ⌊en main / qté par kit⌋) et la
composante qui limite. Coûtant calculé = Σ qté × coûtant; bouton « Appliquer ce coûtant au kit » (Hist. Prix, vendant intact).
**Sortie de stock:** partout où le stock sort (signature / envoi BT, signature / expédition / envoi BL, facture
`sync-inventory`, déduction Varia) et dans « Réservé », la ligne du kit est **remplacée par ses composantes**
(qté kit × qté par kit) via `expandMaterialsWithKits()` / `expandQuantityMapWithKits()`; mouvements sur les codes des
composantes avec note « · kit CODE ×n ». Aucun mouvement sur le code du kit.
**Un seul niveau:** une composante ne peut pas être un kit (refusé à l'ajout), aucune récursion.
**Cascades:** `/api/products/rename`, `merge` (`kit_code` + `component_code`) et `delete`. **Backup:** v3.7.0.
Migration `20261215_create_product_kits.sql` **appliquée** (2026-12-15). Sans elle: aucun kit n'est reconnu (comportement d'avant); la case affiche une erreur explicite.

### panel_specs (Panneau virtuel — fiches techniques)
```sql
id (UUID), product_code (TEXT UNIQUE, sans FK), active, kind ('component'|'enclosure'),
width_mm, height_mm, depth_mm,            -- composant: corps; boîtier: EXTÉRIEUR
mounting ('din'|'backplate'|'door'|'wall'|'field'|'accessory'),
clearance_top_mm, clearance_bottom_mm, clearance_left_mm, clearance_right_mm,
must_stay_vertical, stack_group, is_repeated, unit_width_mm, default_quantity,
heat_loss_w, visual_category ('power'|'control'), rear_depth_mm, shape ('rect'|'round'),
source ('datasheet'|'approx'|'template'),
backplate_width_mm, backplate_height_mm, usable_depth_mm, unusable_margin_mm,   -- boîtier
rating, material, allow_portrait, allow_landscape,
datasheet_url, photo_front_path, photo_iso_path, notes,
created_at, updated_at, updated_by
```
**Clé:** le CODE produit (comme `product_associations`): une seule fiche par code, que le produit vive dans
`products` ou `non_inventory_items`. Code exact (trim seulement, PAS de mise en majuscules).
**`active`** = la case « Panneau virtuel » de la fiche Inventaire. Décocher ne supprime jamais les données.
**Unités:** tout est stocké en **mm**; l'affichage mm / po est une bascule du navigateur (`usePanelUnit`).
**Dimensions manquantes** (`missingDimensions()` dans `lib/panel/specs.ts`): composant sur le fond (rail DIN /
vissé) sans L × H × P; boîtier sans fond de panneau L × H ou sans profondeur utile. Les pièces hors fond
(porte, paroi, terrain, accessoire) n'ont aucune dimension obligatoire.
**Photos:** bucket Storage **privé** `panel-photos`, sans policy (serveur seulement, URL signées 1 h).
**NON incluses dans le backup quotidien.**
**Cascades:** `/api/products/rename`, `merge` et `delete` appellent `lib/services/panel-specs.js`.

### panel_layouts (Panneau virtuel — dispositions)
```sql
id (UUID), name, project_code, client_name,
submission_id, submission_number, work_order_id, work_order_number,   -- liens souples, sans FK
enclosure_code, orientation ('portrait'|'landscape'|'side_left'|'side_right'), hinge_side ('left'|'right'),
door_count (1|2),          -- 2 = boîtier à 2 portes: séparation au centre
plate_width_mm, plate_height_mm,
margin_mm, spare_percent, door_rear_depth_mm, avail_width_mm, avail_height_mm, avail_depth_mm, delta_t, snap_mm,
items (JSONB), import_report (JSONB),
boxes (JSONB, défaut []),  -- boîtiers SUPPLÉMENTAIRES (migration 20261222): voir « Plusieurs boîtiers »
status ('draft'|'approved'), version, notes, user_id, created_at, updated_at
```
**`items`:** tableau JSONB (comme `submissions.items`). Une pièce: `{ id, kind ('component'|'free'|'rail'|'duct'),
product_id (code ou null), label, description, x, y, w, h, d, rot (0|90), c [haut, bas, gauche, droite], repeated,
unit_w, qty, vertical, group, watts, cat, mounting, source, note, box? }`. Les mesures de la fiche sont **copiées** dans la
pièce à l'ajout: la disposition ne bouge pas si la fiche change (bouton « Reprendre les mesures de la fiche »).
**Origine:** coin haut-gauche du fond, tel qu'installé; y vers le bas; tout en mm.
**Porte:** une pièce avec `zone: 'door'` est sur la porte; ses x / y sont dans le repère de la PORTE (extérieur du
boîtier retenu tel qu'installé, sinon fond + 40 mm de chaque côté), `rear` = profondeur qui rentre dans le boîtier.
Fond et porte sont vus de face: pas d'effet miroir. Le fond est centré derrière la porte (`doorGeometry()`).
**Orientation:** `portrait` = debout; `side_left` / `side_right` = couché (L et H du boîtier permutées);
`landscape` = ancienne valeur, lue comme `side_left`. `hinge_side` = charnière quand le boîtier est debout.
**« À placer »:** une pièce qui ne touche pas le fond (zone à droite du plan). Elle ne compte ni dans les conflits
ni dans le calcul du boîtier. Aucune colonne: c'est déduit de la position.
**`version`:** +1 à chaque sauvegarde; le PUT refuse (409) si la version envoyée n'est plus la bonne.
**Plusieurs boîtiers (2026-12-22):** une disposition = un projet à 1 à 6 boîtiers côte à côte (panneau principal +
panneau HMI, panneaux jumelés). Le boîtier PRINCIPAL (`id 'main'`) reste dans les colonnes de la ligne
(`enclosure_code`, `orientation`, `hinge_side`, `door_count`, `plate_*`, `door_rear_depth_mm`); les boîtiers
supplémentaires sont dans `boxes`: `[{ id, label, enclosure_code, orientation, hinge_side, door_count, plate_width_mm,
plate_height_mm, door_rear_depth_mm, gap_mm }]` (`gap_mm` = écart avec le boîtier précédent, 0 = jumelés). Une pièce
porte `box` (id du boîtier; absent = principal) et ses x / y restent dans le repère de SON boîtier (fond ou porte):
les calculs de `layout.ts` se font boîtier par boîtier, sans changement. Le repère commun du plan (boîtiers mis bout
à bout, extérieurs consécutifs, écarts) n'existe que dans `lib/panel/boxes.ts` (`boxFrames`, `toWorld`,
`reassignByPosition`): une pièce déposée sur un autre fond change de `box`. La zone « à placer » est à droite du
DERNIER boîtier (ses pièces sont dans le repère de ce boîtier). Une disposition d'avant = un seul boîtier, rien à migrer.
`POST { from_submission }` crée un boîtier par unité de boîtier complet dans la soumission (2 × le même code = 2 boîtiers).
**Règles (correctif 2026-12-22, disposition 2612-004):** (1) le fond d'un boîtier = le **fond de panneau physique** de
sa fiche (`backplate_*`), dans tous les chemins (« Utiliser ce boîtier », « Ajouter comme boîtier à côté », import de
la soumission): `enclosureAsInstalled()` ne soustrait plus `unusable_margin_mm`, qui ne sert qu'à juger si les pièces
entrent (`suggestEnclosures`); deux boîtiers du même code ont donc le même fond. Un boîtier dont le fond diffère de sa
fiche affiche « Reprendre le fond de la fiche » (onglet Boîtier). (2) `boxFrames()` aligne les **extérieurs** en haut
(comme installés au mur) et centre chaque fond derrière sa porte: un petit boîtier a son fond plus bas qu'un grand.
**Calculs:** uniquement dans `lib/panel/layout.ts` et `lib/panel/boxes.ts` (purs, testés). Ne jamais recalculer dans un composant.
**Cascades:** `/api/products/rename` et `merge` (`items[].product_id`, `enclosure_code` et `boxes[].enclosure_code`).

### panel_layout_versions (Panneau virtuel — historique)
```sql
id (UUID), layout_id (FK panel_layouts, ON DELETE CASCADE), layout_version,
reason ('approved'|'manual'), label, snapshot (JSONB: réglages + pièces), user_id, created_at
```
Copie créée par le serveur quand une disposition passe à `approved`, ou à la demande. 20 gardées par disposition.

### products (un seul type de produit depuis 2026-11-28)
```sql
product_id, description, unit, cost_price, selling_price, stock_qty,
category_id,                -- FK product_categories (2 niveaux); « À classer » = slug a-classer
manufacturer_id,            -- FK manufacturers (marque ≠ fournisseur)
category_status,            -- 'auto' | 'a_valider' | 'manuel'
category_suggestion_id, category_alt_id,   -- suggestions (description / ancien groupe) des produits à valider
is_non_inventory,           -- « Tenu en stock » oui/non: false = tenu en stock, true = commande spéciale
is_kit,                     -- « Produit assemblé (kit) »: ses composantes (product_kit_components) sortent de l'inventaire à sa place
legacy_non_inventory_id,    -- id de l'ancienne fiche non_inventory_items (NULL = produit d'origine)
cost_price_1st, cost_price_2nd, cost_price_3rd,
selling_price_1st, selling_price_2nd, selling_price_3rd,
price_updated_at, price_updated_at_1st/2nd/3rd,   -- date du dernier changement de prix (coûtant OU vendant) + historique
cost_price_updated_at,      -- date du dernier changement du COÛTANT seul (badge « 26/12 ▲ » Soumission / Facture)
supplier, product_group,
purchase_currency,          -- devise d'ACHAT: 'CAD' (défaut) ou 'USD'
cost_price_usd,             -- coûtant tel que facturé par le fournisseur en USD
fx_rate_used, fx_fee_percent_used, fx_converted_at
```
**Devise d'achat:** `cost_price` est **TOUJOURS** en CAD. Un article acheté en USD garde son prix
américain dans `cost_price_usd`; le CAD est recalculable au taux du jour (bouton « Recalculer USD »
dans l'Inventaire). Aucun autre module n'a à connaître une seconde devise.
**Historique des prix:** Lors d'une réception (AF ou directe), si le cost_price change, les anciens prix sont décalés (shift) dans les colonnes `_1st`, `_2nd`, `_3rd`. Voir `lib/utils/priceShift.js`.
**Un seul type de produit:** les anciens « items non-inventaire » sont dans `products` avec `is_non_inventory = true`
(« Commande spéciale »). C'est une **étiquette** (affichage, filtre): le stock est suivi de la même façon pour tous.
Libellés dans `lib/constants/productStock.js`. La table `non_inventory_items` existe encore (filet + backup) mais
**plus aucun code ne doit la lire ni l'écrire**; les mentions de cette table plus bas dans ce document sont historiques.

---

## Workflow Prix Jobe (Important)

Quand `is_prix_jobe = true` sur un BT:
1. **Email client:** PDF simplifié (pas d'heures, pas de matériaux)
2. **Email bureau:** PDF complet (heures + matériaux + mention "PRIX JOBE")

Code: `lib/services/email-service.js` lignes 634-730

**Note:** Le workflow actuel est considéré comme "à améliorer" - simplification prévue.

---

## Calcul du Temps

Arrondi au quart d'heure SUPÉRIEUR avec règles:

| Minutes | Arrondi |
|---------|---------|
| < 1h total | minimum 1h |
| ≤6 min | 0 |
| 7-21 min | 15 |
| 22-36 min | 30 |
| 37-51 min | 45 |
| >51 min | heure suivante |

Code: `lib/services/email-service.js` fonction `toQuarterHourUp()`

### Tarifs spéciaux (soirs/fins de semaine/fériés) - ✅ Implémenté (2026-02-10)

| Situation | Minimum | Taux | Mention |
|-----------|---------|------|---------|
| Normal (lun-ven jour) | 1h | 1x | - |
| Soir (début après 17h, nouvelle job) | 2h | 1.5x | "Soir" |
| Samedi | 3h | 1.5x | "Samedi" |
| Dimanche | 3h | 1.5x | "Dimanche" |
| Jour férié (Québec) | 3h | 2x | "Jour férié" |

**Règle soir:** S'applique UNIQUEMENT si la job débute après 17h (pas une continuité de jour).
**Checkbox:** Optionnel par BT via `work_orders.apply_surcharge` (boolean).
**Jours fériés:** Calculés dynamiquement dans `lib/utils/holidays.js`.
**Détails:** Voir RECOMMANDATIONS.md section 2.

---

## Variables d'Environnement

```env
# Supabase
NEXT_PUBLIC_SUPABASE_URL      # URL Supabase
NEXT_PUBLIC_SUPABASE_ANON_KEY # Clé publique Supabase
SUPABASE_SERVICE_ROLE_KEY     # Clé admin (server-side) — SENSITIVE dans Vercel

# Email (Resend)
RESEND_API_KEY                # API Resend pour emails — SENSITIVE dans Vercel
RESEND_FROM_EMAIL             # noreply@servicestmt.ca
COMPANY_EMAIL                 # info.servicestmt@gmail.com (CC bureau)

# Vercel
VERCEL_URL                    # URL production

# Sécurité
CRON_SECRET                   # Auth pour cron jobs (Vercel l'envoie en Authorization: Bearer aux crons) — SENSITIVE dans Vercel
RESEND_WEBHOOK_SECRET         # Signing secret du webhook Resend (whsec_…, Dashboard Resend → Webhooks) — SENSITIVE dans Vercel. Absent: webhook en 503 (ignoré), le suivi actif (GET /emails/{id}) fonctionne quand même
```

---

## Points d'Attention / Roadmap

### Complété
1. ~~**Bon de Livraison (BL)**~~ - ✅ QUASI-COMPLÉTÉ 2026-02-17 (PR #42-#51) - reste bandeau alertes
2. ~~**TimeTracker surcharges**~~ - ✅ COMPLÉTÉ 2026-02-10 (holidays.js, TimeTracker v2.0.0, PDF, API)
3. ~~**BCC Confirmation commande**~~ - ✅ COMPLÉTÉ 2026-02-09, mis à jour 2026-02-16 (historique détaillé articles, bouton Renvoyer)
4. ~~**Panneau latéral Split View**~~ - ✅ COMPLÉTÉ 2026-02-16 (PR #48) - BA/AF/Soumission inline
5. ~~**Réception directe + Ajustement inventaire**~~ - ✅ COMPLÉTÉ 2026-02-18 (PR #52) - DirectReceiptModal
6. ~~**Historique des prix produits**~~ - ✅ COMPLÉTÉ 2026-02-11 (PR #36-#39) - 3 niveaux prix + fournisseur
7. ~~**Recherche serveur inventaire**~~ - ✅ COMPLÉTÉ 2026-02-12 (PR #37) - max 50 résultats, par groupe
8. ~~**Mode Sombre (Dark Mode)**~~ - ✅ COMPLÉTÉ 2026-02-22 (branche `claude/add-dark-mode-support-FvcFv`)
   - `tailwind.config.js` — `darkMode: 'class'` activé
   - `app/globals.css` — `color-scheme: dark` ajouté
   - `components/ThemeProvider.js` — wrapper `next-themes` (nouveau)
   - `app/layout.js` — ThemeProvider + classes `dark:` sur body
   - `app/(protected)/parametres/page.js` — page sélecteur Système/Clair/Sombre (nouveau)
   - Tous les composants migrés avec classes Tailwind `dark:` :
     Navigation, ClientManager, InventoryManager, SupplierPurchaseManager, SupplierPurchaseForms,
     WorkOrderForm, TimeTracker, MaterialSelector, DeliveryNoteForm, DeliveryNoteClientView,
     DirectReceiptModal, SupplierReceiptModal, BCCConfirmationModal, ClientModal, PurchaseOrderModal,
     SoumissionsManager, DeliverySlipModal, ClientPOManager, SplitViewPanel, bons-travail page, login
   - Pattern: `bg-white dark:bg-gray-900` / `text-gray-900 dark:text-gray-100` / inputs: `dark:bg-gray-800 dark:border-gray-600`
   - **Reste à faire:** Tester visuellement sur tablette + ajuster si couleurs incorrectes

9. ~~**Rapports & Statistiques de Ventes - Phase 1 MVP**~~ - ✅ COMPLÉTÉ 2026-02-24
   - `app/api/statistics/route.js` — API GET avec filtres, tri, pagination, agrégation BT/BL/Soumissions
   - `components/statistics/StatisticsManager.js` — Composant principal (orchestration)
   - `components/statistics/StatisticsFilters.js` — Filtres: type, dates, client, N° doc, description, produit, tri
   - `components/statistics/SalesReport.js` — Tableau desktop + cartes mobile + bandeau résumé + pagination
   - `components/statistics/StatisticsPDFExport.js` — Export PDF via pdf-common.js + jsPDF autoTable
   - `app/(protected)/statistiques/page.js` — Page protégée
   - `components/Navigation.js` — Ajout onglet Statistiques (icône BarChart3)
   - Note: Coûts BT/BL basés sur cost_price actuel des produits (approximatif si prix changé)
   - **Refonte (2026-11-08) — chiffres faux (BT ~3 500 $ affiché « Revenu 107 $, coûts 1 $ »):** la v1 ne comptait
     que les matériaux (M.O. + transport ignorés) et cherchait le coûtant par `product_id` seul (souvent NULL → 0).
     `lib/services/statistics-data.js` (nouveau) + `app/api/statistics/route.js` v2.0.0: **la facture fait foi** (BT/BL
     facturé → sous-total avant taxes de la/les facture(s) liée(s), crédits déduits, ventilation M.O./dépl./mat./forfait);
     non facturé → **estimation complète** comme le pré-remplissage de facture (heures × taux client avec surcharges
     1,5×/2×, déplacements, matériaux; AF-importé → vendant inventaire), pastille **« Estimé »**; Acomba/Varia estimés aussi.
     Coûts: matériaux par `product_id` **ou** `product_code` (products puis non_inventory_items; Prix Jobé → coûtants figés
     du détail du forfait) + **M.O. × `settings.labor_cost_hourly_rate`** (si 0: avis « M.O. non configurée »). Soumissions
     listées mais **exclues des totaux** (valeur à part). Filtre « Produit / Item » enfin fonctionnel (code ou description,
     matériaux + lignes de facture), filtre **Facturation** (Tous / Facturés / Non facturés), limit PDF 5000, lecture
     paginée, erreurs remontées. Colonne **« Documents »** (`SalesReport.js` v2.0.0): factures liées cliquables →
     **PDF de la facture** (`/api/invoices/[id]/pdf-url`, généré via `pdf_only` s'il n'existe pas), BA et soumission liés
     (SplitView); BT/BL via leur N° (SplitView). `StatisticsPDFExport.js` v2.0.0 (colonne Facture, résumé ventilé),
     `StatisticsFilters.js` v1.1.0, `StatisticsManager.js` v2.2.0. Vérifié sur base simulée (20 cas). Aucune migration

10. ~~**Phase A Fondations — Taux horaires, Tarification, Settings**~~ - ✅ COMPLÉTÉ 2026-02-27
    - `supabase/migrations/20260227_add_settings_and_tarification.sql` — Table settings + colonnes clients
    - `app/api/settings/route.js` — API GET/PUT paramètres globaux (nouveau)
    - `app/(protected)/parametres/page.js` — Sections Taux & Tarifs + Facturation (v2.0.0)
    - `components/ClientModal.js` — Tarification + Contact #3 + email_admin optionnel (v2.0.0)
    - Décisions confirmées: Dimanche 1.5x, Fériés 2x, Navigation Option A, Transport ligne 0$
    - Conditions paiement: Net 30 jours / 2% 10 Net 30 jours / Payable sur réception

11. ~~**Facturation MVP (Phase B)**~~ - ✅ COMPLÉTÉ 2026-02-27
    - `supabase/migrations/20260227_create_invoices.sql` — Table invoices + invoice_id sur BT/BL
    - `supabase/migrations/20260227_create_invoices_storage.sql` — Bucket Supabase Storage 'invoices' (privé)
    - `app/api/invoices/route.js` — API GET (liste) + POST (création avec auto-numéro)
    - `app/api/invoices/[id]/route.js` — API GET/PUT/DELETE facture individuelle
    - `app/api/invoices/[id]/send-email/route.js` — Envoi PDF + upload Storage + sauvegarde pdf_url
    - `components/invoices/InvoiceManager.js` — 2 onglets: "À facturer" + "Factures" + bouton Télécharger PDF
    - `components/invoices/InvoiceEditor.js` — Éditeur lignes (M.O., transport, matériaux, forfait)
    - `app/(protected)/facturation/page.js` — Page protégée Facturation
    - `components/Navigation.js` — Ajout onglet Facturation (icône Receipt)
    - `app/bons-travail/page.js` — Indicateurs rouge/vert facturé sur BT/BL
    - `app/api/work-orders/route.js` + `delivery-notes/route.js` — Ajout invoice_id au SELECT
    - **Stockage PDF:** Lors de l'envoi, le PDF est uploadé dans `invoices/YYYY/MM/facture-{numero}.pdf`
      et l'URL signée est sauvegardée dans `invoices.pdf_url` pour téléchargement ultérieur
    - Note: Les 2 migrations SQL doivent être exécutées manuellement dans Supabase Dashboard

12. ~~**Rapport Acomba (Phase C)**~~ - ✅ COMPLÉTÉ 2026-02-27 — ❌ RETIRÉ 2026-06-14
    - Retiré à la demande de Martin (remplacé par l'onglet « Rapports compta » — item 21).
    - Supprimés: `app/api/invoices/report/route.js`, `components/invoices/AcombaReportExport.js`,
      et le bloc « Rapport Acomba » (sélecteur mois + boutons PDF/CSV) de `InvoiceManager.js`.
    - Note: le bouton « Marquer facturé (Acomba) » de l'onglet « À facturer » (mark-external) reste, c'est une autre fonctionnalité.

13. ~~**Statistiques Phase 2 (Phase D)**~~ - ✅ COMPLÉTÉ 2026-02-27
    - `app/api/statistics/financial/route.js` — API GET statistiques financières (résumé, par mois, par client, en attente)
    - `components/statistics/FinancialStatistics.js` — Orchestrateur sous-onglet Financier
    - `components/statistics/FinancialFilters.js` — Filtres: période, client, statut, vue (Par mois/Par client/En attente)
    - `components/statistics/FinancialReport.js` — 3 vues: revenus par mois, revenus par client, factures en attente
    - `components/statistics/FinancialPDFExport.js` — Export PDF rapport financier (3 modes)
    - `components/statistics/StatisticsManager.js` v2.0.0 — 2 sous-onglets: Opérationnel (BT/BL) + Financier (Factures)
    - Bandeau résumé: total facturé, payé, en attente, brouillon, ventilation matériaux/M.O./transport
    - Vue En attente: suivi échéances, détection retards

14. ~~**Numéros cliquables SplitView (Phase E)**~~ - ✅ COMPLÉTÉ 2026-02-27
    - `components/SplitView/PanelWorkOrder.js` — Panneau lecture BT (nouveau)
    - `components/SplitView/PanelDeliveryNote.js` — Panneau lecture BL (nouveau)
    - `components/SplitView/SplitViewPanel.js` v1.1.0 — Support types work-order et delivery-note
    - `components/invoices/InvoiceManager.js` v1.4.0 — ReferenceLink sur N° BT/BL (À facturer + Factures)
    - `components/statistics/SalesReport.js` v1.1.0 — ReferenceLink sur N° documents (BT/BL/Soumission)
    - `components/statistics/FinancialReport.js` v1.1.0 — ReferenceLink sur N° référence (vue En attente)
    - Pattern: clic sur un N° BT/BL/Soumission ouvre le panneau latéral SplitView en lecture

15. ~~**Navigation mobile Option A + SplitView tablette**~~ - ✅ COMPLÉTÉ 2026-03-01
    - `components/Navigation.js` v2.0.0 — Mobile: BA + BT + Clients + bouton "Plus" (bottom sheet)
    - `components/SplitView/ClientSplitViewWrapper.js` v2.0.0 — Overlay mode tablette/mobile
    - `tailwind.config.js` — Animations slide-up + slide-in-right
    - Fix: panneau SplitView invisible sur tablette → mode overlay avec backdrop

16. ~~**Gestion Backorder (BO) dans les Bons de Livraison**~~ - ✅ COMPLÉTÉ 2026-03-03, corrigé 2026-03-06
    - `supabase/migrations/20260303_add_backorder_columns.sql` — parent_bl_id, child_bl_id, ordered_quantity, previously_delivered
    - `app/api/delivery-notes/route.js` v1.2.0 — POST accepte parent_bl_id + BO fields, GET inclut parent/child, DELETE nettoie child_bl_id
    - `app/api/delivery-notes/[id]/route.js` v1.1.0 — GET charge parent/child bl_number, PUT accepte BO fields
    - `app/api/delivery-notes/[id]/complete-signature/route.js` v1.3.0 — Détection BO, création auto BL suivi brouillon, lien parent↔child
    - `components/delivery-notes/DeliveryNoteForm.js` v3.0.0 — Tableau compact BO unifié (Code/Desc/U/M/Commandé/Expédié/B/O), cartes MaterialSelector pour items manuels
    - `components/delivery-notes/DeliveryNoteClientView.js` v2.6.0 — Colonnes Reçu/À suivre, colonne masquée si aucun BO restant
    - `app/bons-travail/page.js` v2.3.0 — Badge "BO" orange, indicateur "Suite" pour BL de suivi
    - `lib/services/email-service.js` v3.2.0 — PDF BL avec colonnes Code/Desc/U/M/Commandé/Expédié/B/O conditionnelles
    - Note: Migration SQL à exécuter manuellement dans Supabase Dashboard

17. ~~**Voyant marge faible (Facturation)**~~ - ✅ COMPLÉTÉ 2026-06-01
    - `supabase/migrations/20260601_add_min_margin_percent.sql` — Colonne `min_margin_percent` (défaut 10)
    - `app/api/settings/route.js` v1.2.0 — Champ `min_margin_percent` (défaut + validation)
    - `app/(protected)/parametres/page.js` v2.2.0 — Champ "Marge de profit minimale" (section Facturation)
    - `components/invoices/InvoiceEditor.js` v2.5.0 — Carré du prix vendant en rouge + icône ⚠️ + bandeau récapitulatif quand marge < seuil
    - Alerte 100% interne (écran de saisie), jamais sur la facture client (PDF sans coûtant/marge)
    - Note: Migration SQL à exécuter manuellement dans Supabase Dashboard
    - **Amélioration (2026-11-08):** `InvoiceEditor.js` v2.18.0 — un matériau au **vendant 0 $** (coûtant à 0 ou
      inconnu compris) est signalé comme une marge faible (carré rouge + icône + bandeau « n article(s) avec un
      prix vendant à 0 $ »). Avant, 0 $ / 0 $ passait sans signal. Prix négatif (crédit) non signalé

18. ~~**Consultation BA / Soumission depuis l'éditeur de facture**~~ - ✅ COMPLÉTÉ (2026-06-04)
    - `components/invoices/InvoiceReferencePanel.js` v1.0.0 — Panneau lecture seule (BA via
      purchase_orders + client_po_items, Soumission via submissions), met l'accent sur les prix de vente
    - `components/invoices/InvoiceEditor.js` v2.7.0 — Badges cliquables `BA {po_number}` / `Soumission
      {submission_no}` dans l'entête → panneau côte-à-côte (desktop) ou superposition (mobile/tablette)
    - But: vérifier les prix de vente déjà donnés au client pendant la révision de facture
    - Note: l'éditeur étant une modale plein écran, panneau dédié (le SplitView global serait masqué)

19. ~~**Système de Notes (page d'ouverture)**~~ - ✅ COMPLÉTÉ (2026-06-09)
    - `supabase/migrations/20260609_create_notes.sql` — Table `notes` + RLS (authenticated) + index
    - `lib/utils/notes.js` — Tri par échéance, urgence/couleurs (🔴 0-1j / 🟠 2-7j / ⚪ 8+j ou sans date), format fr-CA, lien SplitView
    - `app/api/notes/route.js` — GET liste (filtres) + POST création
    - `app/api/notes/[id]/route.js` — GET/PUT (édition + toggle complété)/DELETE
    - `app/api/notes/projects/route.js` — Liste BT/BL/BA/Soumission pour le sélecteur du formulaire
    - `components/notes/NotesManager.js` + `NoteCard.js` + `NoteForm.js` — Dashboard + carte + modal
    - `app/(protected)/notes/page.js` — Page tableau de bord
    - `app/page.js` — Redirige vers `/notes` (nouvelle page d'ouverture)
    - `components/Navigation.js` v2.1.0 — Onglet Notes (1er) + badge urgent
    - Notes globales OU liées à un document; complétées masquées; lien projet ouvre le SplitView
    - Décisions: `.js` (pas TS), en ligne simple (pas d'offline-first), échéance optionnelle, sans priorité/tags
    - **Amélioration (2026-06-09):** Client associable à une note (optionnel) + filtrage du sélecteur de document
      - `supabase/migrations/20260609b_add_client_to_notes.sql` — colonnes `client_id` + `client_name`
      - `app/api/notes/projects/route.js` v2.1.0 — n'affiche que: BT/BL `draft` (Brouillons), BA `in_progress` (En cours), Soumissions `sent`/`accepted` (Envoyée/Acceptée); filtre par client (client_id BT/BL, client_name BA/Soum.); inclut la description du document
      - `NoteForm.js` v1.2.0 (sélecteur client + description du doc dans la liste + bouton Supprimer) + `NoteCard.js` v1.1.0 (badge client) + API notes route/[id] v1.1.0
    - **Reste:** exécuter les migrations SQL (`20260609_create_notes.sql` + `20260609b_add_client_to_notes.sql`) dans Supabase Dashboard

20. ~~**État de compte client (Facturation)**~~ - ✅ COMPLÉTÉ (2026-06-14)
    - `supabase/migrations/20260614_create_invoice_payments.sql` — Table `invoice_payments` + RLS,
      `invoices.amount_paid`, statut `'partial'`, `settings.late_interest_annual_rate` + `statement_footer_note`
    - `lib/services/invoice-payments.js` — Recalcul statut, intérêts, vieillissement (aging)
    - `app/api/invoice-payments/route.js` + `[id]/route.js` — CRUD paiements (partiels/multi-factures)
    - `app/api/statements/route.js` + `[clientId]/route.js` + `[clientId]/send-email/route.js` — Liste, détail, PDF/envoi
    - `components/invoices/StatementManager.js` + `ClientStatementView.js` — Onglet + vue détaillée (saisie paiements, escompte 2 %, aperçu, envoi)
    - `components/invoices/InvoiceManager.js` v2.0.0 — 3e onglet, badge Partielle, rond vert = indicateur cliquable → état de compte
    - `app/api/settings/route.js` v1.3.0 + `parametres/page.js` v2.3.0 — Taux d'intérêt configurable + note pied de relevé
    - Escompte 2 % sur sous-total (taxes complètes — Revenu Québec); intérêt = solde × taux × jours/365; relevé open-item; aging Courant/1-30/31-60/61-90/90+
    - **Reste:** exécuter la migration SQL `20260614_create_invoice_payments.sql` dans Supabase Dashboard
    - **Amélioration (2026-10-02):** `ClientStatementView.js` v1.10.0 — après un paiement enregistré, écran « Paiement enregistré » (montant, mode, N° de facture(s)) ~3 s puis fermeture automatique de la fiche → retour à la liste des états de compte; boutons « Fermer maintenant » / « Rester sur ce client »
    - **Amélioration (2026-11-08):** `StatementManager.js` v1.2.0 — outil de tri de la liste des clients: **Nom (A-Z)** (fr-CA), **Montant dû** (décroissant, défaut = ordre actuel), **En retard** (montant en retard décroissant, puis retard le plus ancien, puis solde). Boutons dans la barre (44 px sur mobile) + en-têtes Client / En retard / Solde dû cliquables (desktop); choix mémorisé (localStorage). Tri côté client, aucune migration
    - **Amélioration (2026-12-03) — deux dates, deux rôles:** le **relevé** (retard, intérêts, vieillissement, PDF, courriel) est calculé à la **date du relevé**; la **saisie d'un paiement** (facture cochée → « Au paiement du 25 nov.: 4 j de retard · intérêt couru 0,59 $ », escompte 2 % « payé n j après la facture · admissible ≤ 10 j ») et l'**historique** (« reçu n j après l'échéance » sur chaque paiement, état de compte + fenêtre « Paiements ») sont calculés à la **date du paiement** (saisie en différé). Avis si le paiement est daté après la date du relevé. Source unique: `lib/utils/paymentDelay.js` (pur, testé), utilisé aussi par `invoice-payments.js` v1.3.0. `ClientStatementView.js` v1.13.0, `InvoicePaymentsModal.js` v1.3.0. Aucun retard ni intérêt n'est stocké dans `invoice_payments` (déduit de la date). Aucune migration

21. ~~**Rapports comptables (Ventes + Paiements)**~~ - ✅ COMPLÉTÉ (2026-06-14)
    - `supabase/migrations/20260614b_add_accountant_email.sql` — colonne `settings.accountant_email`
    - `app/api/settings/route.js` v1.4.0 + `parametres/page.js` v2.4.0 — champ Courriel du comptable
    - `lib/utils/report-period.js` — résolution période mois/année/personnalisé + libellés fr-CA
    - `lib/services/report-data.js` — agrégation ventes + paiements (réutilisé GET + send-email)
    - `lib/services/report-pdf.js` — constructeurs PDF partagés client/serveur (jsPDF + pdf-common)
    - `lib/services/report-email.js` — envoi Resend (comptable + CC bureau) + upload Storage `reports/`
    - `app/api/reports/sales/route.js` + `sales/send-email/route.js` — rapport de ventes (factures émises)
    - `app/api/reports/payments/route.js` + `payments/send-email/route.js` — rapport de paiements (encaissements)
    - `components/invoices/AccountingReports.js` + `InvoiceManager.js` v2.1.0 — 4e onglet « Rapports compta »
    - Ventes: 1 ligne/facture (mat./M.O./dépl./**Forfait·Autre**/TPS/TVQ/Total) + TOTAUX. Paiements: 1 ligne/paiement (date, mode, facture, montant, escompte) + TOTAUX + sommaire par mode
    - Ventilation des ventes calculée depuis `line_items` (pas les colonnes stockées) → le prix forfaitaire (Jobe) + lignes « autre » tombent dans la colonne Forfait/Autre, et la ligne TOTAUX réconcilie toujours avec le sous-total (corrige les factures Jobe qui affichaient 0 partout)
    - Période: Mois / Année (année civile) / Personnalisé. Envoi au courriel comptable (Paramètres) + CC bureau
    - **Statistiques financières** (`app/api/statistics/financial/route.js` v1.1.0 + `FinancialReport.js` + `FinancialPDFExport.js`): même ventilation depuis `line_items` + colonne/ligne **Forfait/Autre** (résumé, par mois, par client, PDF). Réutilise `salesBreakdown` exporté de `report-data.js`
    - **Reste:** exécuter la migration SQL `20260614b_add_accountant_email.sql` dans Supabase Dashboard

22. ~~**Contacts fournisseurs #2/#3 + choix destinataire courriel (AF)**~~ - ✅ COMPLÉTÉ (2026-07-13)
    - `supabase/migrations/20260713_add_supplier_contacts.sql` — colonnes `contact_name_2/email_2/phone_2` + `contact_name_3/email_3/phone_3` sur `suppliers`
    - `components/SupplierPurchaseHooks.js` — `supplierForm` (défauts + `resetSupplierForm`) incluent les 6 nouveaux champs
    - `components/SupplierPurchaseForms.js` v1.4.0 — SupplierFormModal: sections Contact #2 et #3 (nom + email + téléphone optionnel, formatage tél. réutilisé); liste fournisseurs affiche les contacts 2/3; bouton Modifier initialise les nouveaux champs
    - Envoi AF par courriel: sélecteur **Destinataire(s) courriel** (cases à cocher — contact principal + #2 + #3 ayant un email) sous le sélecteur de fournisseur; le `mailto:` envoie à tous les contacts cochés (défaut = principal)
    - Aussi: `MaterialSelector.js` v1.7.0 — affichage « En main » (stock) dans le modal d'ajout, le modal d'édition et la liste des matériaux (BT + BL)
    - **Reste:** exécuter la migration SQL `20260713_add_supplier_contacts.sql` dans Supabase Dashboard (sinon création/màj fournisseur échoue: colonnes manquantes)

23. ~~**Inventaire: édition complète (Code + Unité) + unité « Longueur »**~~ - ✅ COMPLÉTÉ (2026-07-14)
    - `lib/constants/units.js` (nouveau) — liste d'unités partagée avec ajout de « Longueur » (Lg) + helper `unitOptionsWith()`
    - `components/InventoryManager.js` v3.10.0 — Code (product_id) et Unité modifiables dans le modal d'édition + avertissement au changement de code
    - `app/api/products/rename/route.js` (nouveau) — renommage du code avec cascade (inventory_movements, work_order_materials, delivery_note_materials via supabaseAdmin) + contrôle d'unicité
    - `components/DirectReceiptModal.js` v1.5.0 — création de produit utilise la liste d'unités partagée
    - Aucune migration SQL requise

24. ~~**Liste « À Commander » (réapprovisionnement fournisseur)**~~ - ✅ COMPLÉTÉ (2026-07-21)
    - `supabase/migrations/20260721_create_items_to_order.sql` (nouveau) — Table `items_to_order` + RLS (authenticated) + index
    - `app/api/items-to-order/route.js` (nouveau) — GET (par statut) + POST (enrichissement fournisseur/coûtant depuis products + fusion doublons)
    - `app/api/items-to-order/[id]/route.js` (nouveau) — GET/PUT/DELETE
    - `app/api/items-to-order/mark-ordered/route.js` (nouveau) — marque un lot commandé + lie l'AF
    - `components/order-list/AddToOrderButton.js` (nouveau) — bouton réutilisable « + À commander » (variants icon/chip/full)
    - `components/order-list/OrderListManager.js` (nouveau) — page 2 vues (À commander/Commandés), groupement fournisseur, sélection, Créer AF
    - `app/(protected)/achat-materiels/page.js` v2.0.0 — 2 onglets (AF | À Commander) + pastille compteur
    - `components/SupplierPurchaseHooks.js` — pré-remplissage AF via sessionStorage `af-prefill` + marquage commandé après sauvegarde
    - `components/work-orders/MaterialSelector.js` (BT+BL) + `WorkOrderForm.js` + `delivery-notes/DeliveryNoteForm.js` — bouton par matériau + provenance
    - `components/SoumissionsManager.js` — bouton par item (table desktop + cartes mobile)
    - `components/InventoryManager.js` — bouton par produit (fournisseur + coûtant pré-remplis)
    - `components/Navigation.js` v2.2.0 — pastille compteur sur l'onglet Achat (desktop + menu Plus)
    - `app/api/cron/backup/route.ts` v2.1.0 — table `items_to_order` ajoutée au backup
    - Décisions: liste globale, tap direct, fournisseur suggéré changeable (groupe « À assigner »), apprentissage dernier fournisseur, badge compteur (pas de clignotant), vue Commandés (historique + lien AF)
    - **Reste:** exécuter la migration SQL `20260721_create_items_to_order.sql` dans Supabase Dashboard

25. ~~**AF: champ « Client » (remplace « BA Acomba »)**~~ - ✅ COMPLÉTÉ (2026-08-06)
    - `supabase/migrations/20260806_add_client_to_supplier_purchases.sql` (nouveau) — colonnes `client_id` + `client_name` sur `supplier_purchases` (référence souple, sans FK)
    - `components/SupplierPurchaseServices.js` v2.3.0 — `fetchClients()` + en-tête PDF « Client » au lieu de « BA Acomba »
    - `components/SupplierPurchaseHooks.js` — chargement clients, `client_id`/`client_name` (formulaire + 2 chemins de sauvegarde), recherche par client
    - `components/SupplierPurchaseForms.js` v1.5.0 — `LinkedPOSection`: sélecteur « Ou Client » (auto-rempli depuis le BA lié); retrait du champ « BA Acomba »
    - `components/SupplierPurchaseManager.js` v1.1.0 — colonne « Client » (desktop + mobile) au lieu de « BA Acomba »
    - Note: `ba_acomba` conservé en base (rétrocompat), retiré de l'UI. **Reste:** exécuter la migration SQL dans Supabase Dashboard

26. ~~**Mode de paiement habituel du client + mode Interac**~~ - ✅ COMPLÉTÉ (2026-08-20)
    - `supabase/migrations/20260820_add_client_payment_method.sql` (nouveau) — `clients.preferred_payment_method` (CHECK cheque/virement/interac/comptant) + `invoice_payments.method` élargi à `interac`
    - `lib/constants/paymentMethods.js` (nouveau) — liste canonique des modes (Chèque, Virement bancaire, Interac, Comptant, Autre) + `paymentMethodLabel()`
    - `components/ClientModal.js` v2.2.0 — sélecteur « Mode de paiement habituel » (section Tarification)
    - `components/invoices/ClientStatementView.js` v1.2.0 — Interac dans le sélecteur de méthode; pastilles « Paiement habituel » + conditions sous le nom du client; mode habituel pré-sélectionné à la saisie
    - `app/api/statements/[clientId]/route.js` v1.1.0, `app/api/invoice-payments/route.js` v1.1.0, `lib/services/report-data.js` v1.2.0, `lib/services/report-pdf.js` v1.2.0, `app/api/reports/payments/send-email/route.js` v1.1.0
    - **Reste:** exécuter la migration SQL `20260820_add_client_payment_method.sql` dans Supabase Dashboard

27. ~~**Date du relevé sur l'état de compte (relevé au 31 juillet, etc.)**~~ - ✅ COMPLÉTÉ (2026-08-20)
    - `lib/services/statement-data.js` (nouveau) — relevé « open item » à une date donnée (`as_of`), partagé par l'écran, l'aperçu PDF et le courriel: factures `invoice_date <= as_of`, paiements `payment_date <= as_of`, retard/intérêts/aging calculés à cette date; le crédit historique des anciennes factures payées (backfill `amount_paid` sans ligne `invoice_payments`) reste acquis à toute date
    - `app/api/statements/[clientId]/route.js` v1.2.0 — `?as_of=YYYY-MM-DD` + `statement_date`/`is_today`
    - `app/api/statements/[clientId]/send-email/route.js` v1.2.0 — `as_of` dans le body (aperçu + envoi); date reprise dans l'en-tête PDF, le nom du fichier, l'objet et le corps du courriel
    - `components/invoices/ClientStatementView.js` v1.3.0 — barre « Date du relevé » (champ date 44px + raccourcis « Fin du mois dernier » / « Aujourd'hui »), rechargement auto, bandeau d'avertissement hors date du jour, rappel de la date dans la fenêtre d'envoi
    - Case **« Facturer les intérêts de retard »** (cochée par défaut, visible s'il y a des intérêts): décochée = relevé muet sur les intérêts (aucune ligne, aucun avis de taux en pied de PDF, total = solde, aucune mention au courriel); se remet à cochée à chaque rechargement; PDF stocké sous `…-sans-interets.pdf` (évite le cache navigateur de l'aperçu précédent)
    - `app/api/statements/[clientId]/send-email/route.js` v1.3.0 — `include_interest` (défaut true) dans le body
    - Standard respecté: relevé « open item » **à une date** — une facture de juin impayée figure bien sur un relevé au 31 juillet (tranche 31-60 j), intérêts arrêtés à la date du relevé; vieillissement basé sur la date d'échéance
    - Défaut inchangé: date du jour (fuseau Québec). Aucune migration SQL requise

28. ~~**Destinataires de l'état de compte + adresses courriel supplémentaires**~~ - ✅ COMPLÉTÉ (2026-08-20)
    - `supabase/migrations/20260820b_add_client_additional_emails.sql` (nouveau) — `clients.additional_emails` JSONB `[{email, label}]`, nombre illimité (couvre « plus d'une adresse d'administration »)
    - `app/api/statements/[clientId]/send-email/route.js` v1.4.0 — `save_to_client` (défaut true): après envoi réussi, une adresse absente du dossier est écrite dans `email_admin` s'il est vide, sinon ajoutée à `additional_emails`; insensible à la casse, best-effort (n'annule jamais l'envoi), retourne `saved_emails`
    - `components/invoices/ClientStatementView.js` v1.5.0 — fenêtre d'envoi: cases à cocher (nom + rôle: Facturation/Principal/#2/#3/Administration/Supplémentaire), ajout de **plusieurs** adresses à la volée (pastilles retirables), case « Ajouter au dossier client », encadré « Envoi à (n) » + copie au bureau
    - `components/ClientModal.js` v2.3.0 — section « Courriels supplémentaires » (adresse + libellé, ajout/retrait)
    - `ClientStatementView.js` v1.6.0 — barre du bas: ligne « Envoi à … (rôle) + n autres au dossier — modifier » (cliquable) visible **sans** ouvrir la fenêtre; bouton « Envoyer le relevé… » (aucun envoi sans confirmation)
    - `lib/services/statement-data.js` v1.1.0 — retourne `additional_emails`
    - **Reste:** exécuter la migration SQL `20260820b_add_client_additional_emails.sql` dans Supabase Dashboard

29. ~~**Soumissions: marge 27/30/35, ajustement du stock + prix répercutés dans l'inventaire**~~ - ✅ COMPLÉTÉ (2026-08-27)
    - `lib/utils/productSearch.js` (nouveau) — recherche tolérante: `p1540` trouve `P1-540`, `ecrou` trouve `ÉCROU` (tirets/espaces/points/accents/casse ignorés). Filtre `.or()` = `ilike` habituel + regex `imatch`, avec **repli automatique** sur `ilike` seul si l'opérateur est refusé. `matchesNormalized()` pour les listes en mémoire
    - Appliqué à: Soumissions, BT/BL (`MaterialSelector.js` v1.8.0 + `app/api/products/route.js` v1.2.0), Inventaire (`app/api/products/search/route.js` v1.1.0), AF (`SupplierPurchaseServices.js` v2.4.0), BA (`PurchaseOrderModal.js`)
    - `components/SoumissionsManager.js` v2.3.0 — modal « Modifier l'article »: boutons de marge **27 / 30 / 35 %** (au lieu de 10/15/27); champ **« Quantité en inventaire — En main »** (écrit `stock_qty` + insère un mouvement `manual_edit` avec le N° de soumission → Inventaire > Historique); case **« Mettre à jour la fiche inventaire »** cochée par défaut (écrit coûtant/vendant via `buildPriceShiftUpdates` → alimente « Hist. Prix »)
    - Table cible résolue en interrogeant `products` puis `non_inventory_items` (`is_non_inventory` peu fiable sur les anciennes lignes); spinner + message d'erreur explicite si l'écriture échoue
    - Aucune migration SQL requise

30. ~~**Achats en devise américaine (USD → CAD)**~~ - ✅ COMPLÉTÉ (2026-08-27)
    - `supabase/migrations/20260827_add_usd_purchase_currency.sql` (nouveau) — `purchase_currency` (CAD/USD), `cost_price_usd`, `fx_rate_used`, `fx_fee_percent_used`, `fx_converted_at` sur `products` + `non_inventory_items`; `usd_fx_fee_percent` (défaut 3.5) + cache du taux (`usd_cad_rate`/`_date`/`_source`) sur `settings`
    - **Règle absolue:** `cost_price` reste TOUJOURS en CAD. Le USD n'est qu'une façon de *saisir* un coûtant — soumissions, AF, BT/BL, factures et rapports continuent de travailler uniquement en CAD
    - Calcul: `CAD = USD × taux du marché × (1 + frais bancaires %)`. Les frais représentent la marge que la banque cache dans son taux (BMO: 2,5 % à 3,5 %; défaut configuré à 3,5 %)
    - `lib/utils/currency.js` (nouveau) — conversion, taux effectif, formats, `buildCurrencyUpdates()`, et `safeCurrencyUpdates()` qui **n'écrit les colonnes de devise que si la migration a été passée** (sonde une fois par session) pour ne jamais casser une sauvegarde existante
    - `app/api/exchange-rate/route.js` (nouveau) — taux via **Banque du Canada** (API Valet, taux officiel reconnu par l'ARC/Revenu Québec), repli `exchangerate-api.com`, puis dernier taux mis en cache dans `settings`, puis taux de repli. Passe par le serveur (pas de CORS) et met le taux en cache
    - `app/api/products/recalc-usd/route.js` (nouveau) — GET aperçu / POST application: recalcule le coûtant CAD de tous les articles USD au taux courant, avec décalage de l'historique des prix. Le **vendant n'est jamais touché** (décision commerciale, pas conséquence du taux)
    - `components/currency/CostPriceField.js` (nouveau) — champ coûtant partagé avec bascule CAD/USD, hook `useExchangeRate()`, saisie manuelle du taux, et pastille `UsdBadge`
    - Modules câblés: **Inventaire** (fiche produit + badge USD + bouton « Recalculer USD »), **Soumissions** (modal « Modifier l'article » + « Ajout rapide »), **Achat fournisseur** (bascule USD par ligne d'AF + modal produit non-inventaire + modal mise à jour prix), **Réception directe**, **Réception AF** (reporte la devise de la ligne d'AF sur la fiche)
    - Les anciens mini-calculateurs USD locaux (Soumissions + AF) sont remplacés: ils utilisaient un taux non officiel, sans frais bancaires, et n'étaient jamais mémorisés
    - `app/(protected)/parametres/page.js` v2.6.0 — section « Change USD → CAD »: frais bancaires + taux du jour + taux effectif, avec la méthode pour calibrer son vrai % BMO
    - **Reste:** exécuter la migration SQL `20260827_add_usd_purchase_currency.sql` dans Supabase Dashboard (avant, la saisie USD convertit correctement mais l'origine USD n'est pas mémorisée)
    - **Amélioration (2026-09-08):** devise du coûtant explicite dans les tableaux de lignes — `CurrencyToggle` (bascule **CAD | USD** à deux segments, exporté de `CostPriceField.js` v1.1.0) remplace le bouton « USD » seul dans le tableau AF (`SupplierPurchaseForms.js` v1.7.0: en-tête « Prix Coût (CAD) », suffixe « $ CAD »/« $ US », « Total (CAD) ») et dans la Réception directe (`DirectReceiptModal.js` v1.8.1). Passer une ligne d'AF en USD conserve le coûtant CAD déjà saisi (`SupplierPurchaseHooks.js`). Aucune migration requise

31. ~~**Factures de crédit (avoirs) dans l'état de compte**~~ - ✅ COMPLÉTÉ (2026-09-02)
    - Une facture à total négatif (retour de matériel, correction) est désormais un **crédit ouvert**: elle figure au relevé (écran, PDF, courriel) et **réduit** le solde dû du client
    - Ni retard ni intérêts sur un crédit (tranche « Courant »); aucun intérêt facturé si le solde net est nul ou créditeur
    - Un crédit se règle par un « paiement » de montant **négatif** (remboursement au client ou application sur une autre facture) — il disparaît alors du relevé
    - `lib/services/statement-data.js` v1.2.0 · `app/api/statements/route.js` v1.1.0 · `lib/services/invoice-payments.js` v1.1.0 · `app/api/invoice-payments/route.js` v1.2.0 · `app/api/statements/[clientId]/send-email/route.js` v1.5.0 · `components/invoices/ClientStatementView.js` v1.7.0 · `components/invoices/StatementManager.js` v1.1.0
    - Aucune migration SQL requise

32. ~~**Items associés « As » (BT/BL, Soumissions, AF, Inventaire)**~~ - ✅ COMPLÉTÉ (2026-09-10)
    - `supabase/migrations/20260910_create_product_associations.sql` (nouveau) — table `product_associations` (sens unique parent → enfant, `default_quantity` par unité du parent, UNIQUE + CHECK, RLS authenticated, index, trigger `updated_at`)
    - `app/api/product-associations/route.js` + `[id]/route.js` (nouveaux) — GET enfants/parents enrichis (fiche produit) + compteurs groupés (`?codes=&mode=counts` → `counts` + `parent_counts`), POST (création ou mise à jour si le lien existe), PUT/DELETE
    - `lib/services/product-associations.js` (nouveau) — `lookupProducts()` (products puis non_inventory_items, 2 requêtes `.in()`), `normalizeCode()`
    - `lib/utils/associationsCache.js` (nouveau) — cache client + batching 30 ms (1 requête par écran) + hook `useAssociationCount(code)` → `{ children, parents }`
    - `components/associations/AssociatedItemsButton.js` (nouveau) — carré « As » 44 px: violet + compteur si associés, contour violet si seulement « suggéré par » (`showParentLinks`), pointillé gris sinon; `onClick` optionnel (Inventaire), `hideWhenEmpty`
    - `components/associations/AssociatedItemsModal.js` (nouveau) — fenêtre via portail (z-80), Échap/fond/X, tablette (feuille en bas)
    - `components/associations/ProductAssociationsPanel.js` (nouveau) — liste enrichie (code, description, En main, vendant, note), cases **décochées par défaut**, qté = défaut × qté parent (auto-select), « Tout cocher », badge « déjà dans la liste », « Ajouter (n) »; « Associer un produit » (recherche tolérante `/api/products/search`, exclut soi-même + déjà liés) + retrait avec `confirm`; section « Suggéré par »
    - `components/work-orders/MaterialSelector.js` v1.9.0 — carré « As » par matériau (BT + BL); `addAssociatedMaterials()` (objet produit du cache si connu, fusion des quantités)
    - `components/SoumissionsManager.js` v2.5.0 — colonne « As » (table desktop) + carré dans les cartes mobile; `addAssociatedItemsToSubmission()` (setState fonctionnel, fusion)
    - `components/SupplierPurchaseForms.js` v1.8.0 + `SupplierPurchaseHooks.js` v1.1.0 (en-tête ajouté) + `SupplierPurchaseManager.js` v1.4.0 — colonne « As » dans « Produits sélectionnés »; `addAssociatedItemsToPurchase()` (devise CAD par défaut, `original_cost_price`)
    - `components/InventoryManager.js` v3.14.0 — carré « As » sur la ligne (masqué si aucun lien, contour si « suggéré par ») → ouvre la fiche sur le nouvel onglet **« Associés »** (gestion + « Suggéré par »)
    - `app/api/products/rename/route.js` v1.1.0 — cascade `parent_code`/`child_code`
    - `app/api/cron/backup/route.ts` v2.2.0 — table `product_associations` ajoutée au backup
    - Décisions (Martin, 2026-09-10): sens unique; suggestion seulement (jamais d'ajout automatique); cases décochées par défaut (1-2 items utilisés sur 10); quantité multipliée par celle du parent et modifiable; pas de champ contexte vente/achat; nombre d'associés illimité; badge visible dans l'Inventaire
    - Non couvert (v1): le tableau compact B/O d'un BL (items importés d'un BA) n'a pas de carré « As »; les items manuels (MaterialSelector) en ont un
    - **Reste:** exécuter la migration SQL `20260910_create_product_associations.sql` dans Supabase Dashboard (sinon: carrés « As » gris, fenêtre en erreur « relation does not exist »)

33. ~~**Facturation Prix Jobé: détail interne du forfait (composantes, coûtant, prix forfaitaire)**~~ - ✅ COMPLÉTÉ (2026-09-17)
    - Problème: une facture créée depuis un BT « Prix Jobé » arrivait avec **une seule ligne forfait à 0 $**, sans aucune composante visible → impossible de vérifier les matériaux/heures ni de fixer le prix (cas des petites jobs faites sans soumission)
    - `supabase/migrations/20260917_add_invoice_jobe_detail.sql` (nouveau) — colonne `invoices.jobe_detail_items` JSONB (détail interne, nullable)
    - `components/invoices/InvoiceEditor.js` v2.13.0 — section **« Détail du forfait (interne) »** visible dès que « Prix forfaitaire (Jobe) » est coché: toutes les composantes du BT/BL (M.O. heures × taux + surcharges, transport, matériaux avec code cliquable, qté, vendant, coûtant, marge, En main), lignes modifiables/retirables, « Ajouter ligne », « Depuis le BT/BL » (régénération); sommaire M.O./Transport/Matériaux/Coûtant matériaux, **Total du détail vs Prix facturé** avec écart $ et %, alerte rouge si prix facturé < coûtant matériaux; bouton **« Utiliser ce total comme prix forfaitaire »**. À la création, le prix forfaitaire est **pré-rempli** avec le total du détail (modifiable). Le bandeau « marge faible » couvre aussi les lignes du détail
    - `app/api/invoices/route.js` v1.4.0 + `app/api/invoices/[id]/route.js` v1.3.0 — acceptent `jobe_detail_items`; si la migration n'est pas passée, la facture est quand même créée/mise à jour **sans** le détail + `warning` affiché (le prix forfaitaire est toujours sauvegardé)
    - **Rien d'autre ne change**: la facture client (PDF/courriel) ne montre toujours que la ligne forfait; rapports compta, statistiques financières et état de compte lisent `line_items` uniquement (le détail n'y entre jamais); les factures non-Jobé sont intactes
    - Réouverture d'une facture Jobé: détail relu depuis `jobe_detail_items`, sinon reconstruit depuis le BT/BL source (anciennes factures Jobé). **Brouillon Jobé antérieur avec forfait à 0 $:** le prix forfaitaire est proposé automatiquement (= total du détail reconstruit), sans toucher un prix déjà saisi
    - **Coûtant M.O. (v2.14.0):** `supabase/migrations/20260917b_add_labor_cost_hourly_rate.sql` — `settings.labor_cost_hourly_rate` (coût interne d'une heure de M.O., $/h, défaut 0 = non configuré); `app/api/settings/route.js` v1.6.0 + `parametres/page.js` v2.7.0 (champ « Coût horaire interne (main d'oeuvre) », section Facturation). Le détail affiche Coûtant matériaux + **Coûtant M.O.** (heures × taux, sans majoration soir/fin de semaine) + **Coûtant total** + **Profit brut / marge** (rouge si prix facturé < coûtant total, orange si marge < seuil). Le coût M.O. est figé sur chaque ligne à la sauvegarde
    - **Reste:** exécuter les migrations SQL `20260917_add_invoice_jobe_detail.sql` + `20260917b_add_labor_cost_hourly_rate.sql` dans Supabase Dashboard, puis saisir le coût horaire interne dans Paramètres (sans les migrations: tout fonctionne, mais le détail est reconstruit depuis le BT à chaque ouverture et le coûtant M.O. reste « inconnu »)

34. ~~**Facturation: recherche d'article + inventaire ajusté selon les corrections de la facture**~~ - ✅ COMPLÉTÉ (2026-09-17)
    - Problème: un mauvais item dans le BT → retiré dans la facture, mais impossible d'en ajouter un autre (aucune recherche comme dans BT/BL), et le stock (déjà sorti à la signature du BT) ne suivait pas les corrections
    - `components/invoices/InvoiceProductSearch.js` (nouveau) — recherche tolérante via `/api/products/search` (code, description, vendant, coûtant, En main, badge Non-inv.), 300 ms, Entrée = 1er résultat, 44 px
    - `components/invoices/InvoiceEditor.js` v2.15.0 — recherche sous les lignes de la facture (+ bouton « Ligne libre » = ancien « Ajouter ligne ») et dans le « Détail du forfait »; `addProductToLines()` fusionne les quantités si l'article est déjà présent (comme BT/BL); après **chaque sauvegarde** (Sauvegarder / Imprimer / Sauvegarder & Envoyer) → `POST /api/invoices/[id]/sync-inventory` et **alerte récapitulative** des ajustements (`−2 A … (en main: 8 → 6)`)
    - `lib/services/invoice-inventory.js` (nouveau) + `app/api/invoices/[id]/sync-inventory/route.js` (nouveau) — **delta par produit = qté facturée − qté du BT/BL − ajustements déjà appliqués** (mouvements `reference_type='invoice'`, `reference_number` = N° facture) → delta > 0 = sortie (OUT), delta < 0 = retour en stock (IN); `stock_qty` mis à jour dans `products` puis `non_inventory_items`; **idempotent** (re-sauvegarder n'ajuste que la différence); produit introuvable → ignoré et signalé; mouvement non tracé → stock remis (cohérence)
    - Facture **Prix Jobé**: la référence est le « Détail du forfait » (`jobe_detail_items`); sans détail enregistré → aucun ajustement (jamais de retour massif par erreur)
    - `app/api/invoices/[id]/route.js` v1.4.0 — DELETE annule d'abord les ajustements (`revert`) → inventaire ramené à l'état du BT/BL
    - `components/InventoryManager.js` v3.14.1 + éditeur — libellé « Facture (correction) » dans l'historique des mouvements
    - Vérifié par test sur base simulée: retrait A(2)/ajout B(1) → A +2, B −1; 2e sauvegarde → 0; B 1→3 → B −2; suppression → retour exact; Jobé sans détail → inchangé
    - Aucune migration SQL requise

35. ~~**Aucun défilement horizontal (desktop, tablette, cellulaire) — check-up de tous les modules**~~ - ✅ COMPLÉTÉ (2026-09-17)
    - Méthode: banc de mesure Chromium (Playwright, session + données factices) sur 16 pages × 7 largeurs (1920/1366/1280/1024/820/768/390) + 14 fenêtres modales × 4 largeurs. **Avant:** 50 pages sur 112 débordaient (jusqu'à +1057 px à 1024 px, +481 px même à 1920 px). **Après:** 0 sur 112 pages, 0 sur 56 modales
    - **Cause unique sur desktop/tablette:** la barre de navigation (`Navigation.js`): 10 modules en noms complets + « Bonjour courriel » + « Se déconnecter » ≈ 2000 px, dans un conteneur plafonné à 1280 px. Sur un écran Windows à 150 % (1920 physiques = 1280 px CSS), toute page défilait de gauche à droite
    - `components/Navigation.js` v2.4.0 — libellés courts avec icône de 1024 à 1699 px (Notes / BA / Soum. / Inv. / Achat / BT / Stats / Fact. / Clients / Param., nom complet en infobulle), noms complets ≥ 1700 px, texte `text-sm`, conteneur pleine largeur, `flex-wrap` de secours (2 lignes plutôt qu'un défilement), courriel retiré de la barre (dans l'infobulle de « Se déconnecter »), « Se déconnecter » en icône sous 1700 px. **Cellulaire (< 640 px):** logo 56 px, 5 boutons de 44 px, voyant BD sans marge (`DbStatusBadge.js` v1.0.1), « Se déconnecter » déplacé au bas du menu « Plus » (la barre chevauchait le logo à 390 px)
    - `app/globals.css` — filet de sécurité `html { overflow-x: hidden }`: la page ne défile plus jamais horizontalement, un élément trop large est coupé au lieu de faire glisser toute la page. Sur `<html>` seulement (le `<body>` reste libre) → la barre `sticky` fonctionne toujours (vérifié: `top: 0` après 600 px de défilement à 9 largeurs)
    - Tableaux larges (BT/BL, Factures, État de compte, Statistiques, AF, BA): déjà dans des conteneurs `overflow-x-auto` → défilement **interne** au tableau, jamais de la page; inchangés
    - Non modifié: contenu des modules, formulaires BT/BL (aucun débordement mesuré)
    - **Amélioration (2026-10-02):** largeur étendue sur desktop grand écran (≥ 1536 px, breakpoint Tailwind `2xl`) — conteneur principal `ClientSplitViewWrapper.js` v2.1.0 de 1152 à 1800 px + `2xl:max-w-none` sur les conteneurs internes (Soumissions, Inventaire, AF, BA, Statistiques, À Commander, Achat, BT/BL, Facturation). Fin du défilement horizontal du tableau « Produits sélectionnés » de la Soumission (colonne As). Tablette/cellulaire (< 1536 px): inchangés
    - **Correctif (2026-11-10) — Facturation sur cellulaire:** les 4 onglets et la ligne « Du / au » (2 champs date)
      dépassaient la carte à 390-412 px (coupés, sans défilement). `InvoiceManager.js` v2.9.1: onglets `flex-wrap`,
      dates pleine largeur (`flex-1 min-w-0`), 44 px; ≥ 640 px inchangé. Mesuré à 6 largeurs × 2 onglets

36. ~~**Conditions de paiement + intérêts unifiés (Soumission, Facture, État de compte)**~~ - ✅ COMPLÉTÉ (2026-11-04)
    - `lib/constants/paymentTerms.js` (nouveau) — **source unique**: liste `PAYMENT_TERMS` (libellé + jours nets),
      `resolvePaymentTerms()` (fiche client → Paramètres → « Net 30 jours »), `computeDueDate()` (échéance = date de
      facture + jours nets, même définition que le libellé), `lateInterestNotice()` → « Frais de retard de 1,5 % par mois
      (18 % par année) sur tout solde en souffrance après l'échéance. » (mensuel en premier comme les fournisseurs,
      intérêt simple donc sans « composés »; taux `settings.late_interest_annual_rate`, vide si 0)
    - Soumission (`SoumissionsManager.js` v2.7.0: PDF + impression + courriel), Facture (`send-email` v1.8.0: « Échéance: »
      en en-tête + mention en pied + courriel; `invoices/route.js` v1.5.0 + `[id]/route.js` v1.5.0: échéance calculée ET
      recalculée au changement de condition), État de compte (`statement-data.js` v1.3.0, route v1.3.0, PDF v1.7.0 avec
      « Conditions: » en en-tête + colonne « INTÉRÊTS » par facture dans le tableau, total au sommaire;
      `ClientStatementView.js` v1.11.0)
    - Sélecteurs (fiche client v2.4.0, Paramètres v2.8.0, éditeur de facture v2.16.0, API settings v1.7.0) lisent la même liste
    - **Règle:** ne plus écrire « Net 30 jours » ni la phrase d'intérêts en dur — passer par `lib/constants/paymentTerms.js`
    - **BT et BL volontairement exclus** (décision Martin 2026-11-04): aucun montant dû sur ces formulaires, donc aucune
      condition de paiement. Aucune migration SQL requise

37. ~~**Dossier BA: factures liées en PDF (onglet Docs)**~~ - ✅ COMPLÉTÉ (2026-11-04)
    - `app/api/purchase-orders/[id]/invoices/route.js` (nouveau) — factures des BT/BL rattachés au BA (union source + invoice_id), URL signée fraîche vers le PDF Storage, BT/BL « Acomba » dans `external`
    - `app/api/invoices/[id]/send-email/route.js` v1.9.0 — mode `pdf_only` (PDF + Storage, statut intact)
    - `components/PurchaseOrderModal.js` v1.3.0 — onglet Docs: section « Factures liées » (Voir / Télécharger / Générer le PDF), compteur dans la pastille
    - Les factures déjà existantes apparaissent automatiquement (liste calculée en direct). Aucune migration requise
    - **Amélioration (2026-11-08) — liste des BA:** la pastille « camion » (nombre de livraisons `delivery_slips`, jamais
      utilisée) est remplacée par une pastille **« Factures »** (`PurchaseOrderManager.js` v1.3.0): vert = n factures
      **envoyées** au client (« ✓ » si toutes payées), ambre = brouillons non envoyés ou « Acomba », violet = « Varia »,
      gris « 0 » sinon; infobulle N°/statut/montant; tap → dossier BA ouvert sur l'onglet Docs (`PurchaseOrderModal.js`
      v1.5.0, prop `initialTab`). Données: `app/api/purchase-orders/invoices-summary/route.js` (nouveau, 1 requête
      pour tous les BA, supabaseAdmin, paginé). Aucune migration requise

38. ~~**Déduction « Varia » (fiche de facturation sans facture)**~~ - ✅ COMPLÉTÉ (2026-11-07)
    - Cas (rare, ~1/1000): le client règle sans facture alors que le BT/BL est déjà fait. Flux: Martin signe
      lui-même le BT/BL (destinataires vides → aucun courriel client) → « À facturer » → « $ Facturer » →
      case **« Varia »** (au-dessus de « Prix forfaitaire (Jobe) », tous appareils) → **fenêtre de
      confirmation** → prix/quantités modifiables comme d'habitude → **« Sauvegarder »** → toast
      « Déduction appliquée … Varia »
    - Résultat: **aucune facture** (pas de numéro, rien dans l'archive des Factures, l'état de compte, les
      rapports compta ni les statistiques financières); inventaire ajusté selon les quantités de la fiche
      (mouvements `reference_type='deduction'`, `reference_number` = N° BT/BL, note « Varia (BT-…) »,
      idempotent); BT/BL marqué `invoice_id = -2` → sort de « À facturer », reste dans la liste BT/BL avec
      pastille violette + mention « Varia »; mention aussi dans les Statistiques opérationnelles (tableau,
      cartes, PDF) et l'onglet Docs du BA
    - « Imprimer » et « Sauvegarder & Envoyer » restent affichés mais répondent **« NE FONCTIONNE PAS »**
      (alerte + bandeau); seuls « Sauvegarder » et « Annuler » agissent. Case absente sur une facture
      existante (création depuis un BT/BL seulement)
    - `lib/constants/deduction.js` (nouveau) — `DEDUCTION_LABEL = 'Varia'` (changer le mot ici suffit),
      sentinelles `-1`/`-2`, `isDeduction()`, `invoiceIndicator()`
    - `lib/services/invoice-inventory.js` v1.1.0 — cœur `syncDocumentInventory()` partagé +
      `syncDeductionInventory()`; `app/api/invoices/deduction/route.js` (nouveau) — garde 409 si déjà
      facturé / facture existante, inventaire d'abord puis marquage vérifié (2 tentatives)
    - `components/invoices/InvoiceEditor.js` v2.17.1, `InvoiceManager.js` v2.8.0 (toast personnalisé),
      `app/bons-travail/page.js` v2.8.0, `app/api/statistics/route.js` v1.1.0 (+ `force-dynamic`),
      `components/statistics/SalesReport.js` v1.2.0 + `StatisticsPDFExport.js` v1.1.0,
      `components/InventoryManager.js` v3.16.0 (libellé historique), `app/api/purchase-orders/[id]/invoices/
      route.js` v1.1.0 + `components/PurchaseOrderModal.js` v1.4.0
    - Décisions (Martin, 2026-11-07): pas de « Retirer la mention » (si le client change d'idée → facture
      globale sans items); aucune ligne dans `invoices`. Aucune migration SQL requise

39. ~~**Paiements visibles par facture (onglet Factures)**~~ - ✅ COMPLÉTÉ (2026-11-10)
    - Besoin (Martin): voir, pour chaque facture **payée**, la date du paiement, le mode, le N° de chèque/virement,
      la note et la ou les factures réglées par ce paiement. L'état de compte est « open item »: une facture
      payée en disparaît, donc ses paiements n'étaient plus consultables nulle part (sauf Rapports compta)
    - Emplacement retenu: onglet **Factures** → pastille sous le statut « **Payée le 5 fév. 2026 · Chèque #1234** »
      (ou « Reçu x $ le … » si partielle, « (+n) » s'il y a plusieurs paiements), desktop + mobile → fenêtre
      « Paiements » (`components/invoices/InvoicePaymentsModal.js`, nouveau): total / crédité / solde, puis par
      paiement: date, montant, mode, N° (« aucun N° » sinon), escompte, note, et « **Paiement global de 944 $
      réparti sur 3 factures** » + **tableau** N° facture · Date · Payé · Solde (facture courante surlignée,
      total en pied; bulles remplacées à la demande de Martin); bouton « État de compte du client ».
      **Consultation seulement par défaut** (décision Martin 2026-11-10): la poubelle « supprimer ce paiement »
      n'apparaît que si **Paramètres → Facturation → « Permettre la suppression d'un paiement depuis la fenêtre
      Paiements »** est cochée (`settings.allow_payment_delete_from_invoices`, migration
      `20261110_add_allow_payment_delete_from_invoices.sql`, défaut false; API settings v1.8.0 tolère la colonne
      absente avec `warning`). Suppression = confirmation, ligne retirée, statut recalculé, facture de retour à
      l'état de compte. Note: la poubelle de l'état de compte (juin 2026) ne couvre que les factures ouvertes
    - `app/api/invoices/[id]/payments/route.js` (nouveau) — regroupement des factures d'une même saisie
      multi-factures par signature (même client, date, mode, référence) + `created_at` ± 2 min (la saisie de
      l'état de compte écrit une ligne `invoice_payments` par facture); `legacy_paid` pour les factures marquées
      payées avant juin 2026 (aucun détail). `app/api/invoices/route.js` v1.6.0 — `?with_payments=1` (1 requête
      groupée). `InvoiceManager.js` v2.9.0. Vérifié: tests API (base simulée) + Playwright. Aucune migration

40. ~~**Inventaire: suppression d'une fiche produit (doublons)**~~ - ✅ COMPLÉTÉ (2026-11-19)
    - Fiche produit → petit bouton rouge **« Supprimer »** à gauche d'« Annuler » → fenêtre rouge: vérification
      serveur (autres fiches du même code, en main/réservé/en commande, lignes BT/BL/BA, historique de prix,
      **liste des mouvements**) puis confirmation explicite. Aucune suppression sans vérification réussie
    - `app/api/products/delete/route.js` (nouveau) — GET vérification / POST suppression d'UNE fiche
      (`products` par `product_id`, `non_inventory_items` par `id` car le même code peut y exister 2 fois)
    - `components/InventoryManager.js` v3.17.0
    - **Règle:** les mouvements d'inventaire et les lignes de documents ne sont jamais effacés (rattachés au
      code: ils restent sur l'autre fiche du doublon). Liens « As » retirés seulement si plus aucune fiche ne
      porte le code. Aucune migration requise

41. ~~**Inventaire: fusion de doublons**~~ - ✅ COMPLÉTÉ (2026-11-19)
    - Fiche produit → bouton **« Fusionner »** (aussi offert dans la fenêtre de suppression) → chercher l'autre
      fiche → choisir le **N° de produit** et la **description** à garder → résumé → confirmation
    - Fusionné sur le code gardé: mouvements, matériaux BT/BL, lignes de BA, À Commander, articles des AF et des
      soumissions, détail de forfait des factures, liens « As »; stock additionné (case à cocher); **historique
      de prix fusionné** (3 prix précédents les plus récents des deux fiches); l'autre fiche est supprimée à la fin
    - `app/api/products/merge/route.js` (nouveau, GET aperçu / POST fusion, relançable si interrompue),
      `components/inventory/ProductMergeModal.js` (nouveau), `components/InventoryManager.js` v3.18.0
    - **Détection (même jour):** `app/api/products/duplicates/route.js` (nouveau) — codes « semblables » =
      identiques une fois normalisés (`normalizeSearchKey`: casse, accents, tirets, espaces ignorés), 2 tables
      confondues. `InventoryManager.js` v3.19.0: « Fusionner » visible **seulement** s'il existe un code semblable,
      pastille « Doublon » sur les lignes, bouton « Doublons (n) » dans la barre d'outils;
      `ProductMergeModal.js` v1.1.0 propose les codes semblables d'emblée
    - **Règle:** toute nouvelle table qui porte un code produit en texte doit être ajoutée à `CODE_COLUMNS` /
      `JSON_COLUMNS` de `merge/route.js` (et à la cascade de `/api/products/rename`). Aucune migration requise

42. ~~**BT/BL: avis « produit en double »**~~ - ✅ COMPLÉTÉ (2026-11-19)
    - Un même produit peut se retrouver sur plusieurs lignes d'un BT/BL (imports soumission/AF, ou ajout après
      rechargement: le garde « déjà dans la liste » de la recherche ne compare que `product_id === product.id`).
      Décision Martin: on le laisse, mais on le signale
    - Bandeau **rose (fuchsia)** au haut de « Matériaux et Produits » (BT) / « Matériaux livrés » (BL): code,
      nombre de lignes, quantité totale; chaque ligne concernée est surlignée + pastille « ×n » (cartes
      MaterialSelector et tableau B/O du BL). Rien n'est bloqué ni fusionné
    - `lib/utils/duplicateMaterials.js` + `components/work-orders/DuplicateMaterialsFlag.js` (nouveaux),
      `WorkOrderForm.js` v1.6.0, `DeliveryNoteForm.js` v3.6.0, `MaterialSelector.js` v1.10.0. Aucune migration

43. ~~**BT/BL: ajustement d'inventaire rapide (bouton « Ajuster stock »)**~~ - ✅ COMPLÉTÉ (2026-11-19)
    - Bouton orange en haut à droite des fenêtres « Quantité » (ajout) et « Modifier matériau » (`MaterialSelector.js`
      v1.11.0) → `components/inventory/QuickStockAdjustModal.js` (nouveau): même effet que Achat → Réception directe →
      Ajustement, pour UN produit (stock relu avant l'écriture, ajustement +/− **ou** quantité comptée, bouton « +/− »,
      mouvement `direct_receipt` avec note « Ajustement inventaire (depuis BT-…) »). Prix jamais modifiés; stock jamais
      sous 0; masqué pour les non-inventaire. Le « En main » du BT/BL est mis à jour aussitôt
    - **Fix saisie négative** (`DirectReceiptModal.js` v1.8.2): `updateItemQuantity` rejetait toute valeur non
      numérique (`isNaN → return`), donc ni « − » seul ni champ vide → impossible de commencer par le signe.
      Texte tapé conservé (`_qty_input`) + bouton « +/− » 44 px en mode Ajustement. Aucune migration

44. ~~**Panneau virtuel (disposition de panneaux + choix du boîtier)**~~ - ✅ COMPLÉTÉ (2026-11-26), 4 PR. Détail: RECOMMANDATIONS.md
    - ~~**PR 1 — Fiches techniques dans l'Inventaire**~~ ✅ COMPLÉTÉ (2026-11-25): table `panel_specs` + bucket
      `panel-photos` (migration `20261125b`, **déjà appliquée**), `lib/panel/specs.ts`, `/api/panel-specs` (+ `/photo`),
      `components/panel/*`, `InventoryManager.js` v3.20.0 (case, onglet « Panneau », pastille, filtre), cascades
      rename/merge/delete, backup v3.1.0. 28 fiches de départ (projet PGF2701)
      `quotes` / `quote_items` supprimées de la base après le déploiement (migration `20261125c`, appliquée)
    - ~~**PR 2 — Éditeur de disposition + import d'une soumission**~~ ✅ COMPLÉTÉ (2026-11-25): table `panel_layouts`
      (migration `20261125d`, **déjà appliquée**), `lib/panel/layout.ts` + `items.ts` + 28 tests Vitest (`npm test`,
      cas PGF2701), `/api/panel-layouts`, page `/panneaux` (liste, nouvelle depuis une soumission ou vide, dupliquer,
      approuver, supprimer) et éditeur plein écran `/panneaux/[id]` (`components/panel/editor/*`: plan SVG,
      glisser-déposer souris + doigt, aimantation, rails DIN, goulottes, dégagements, conflits #c8371e, annuler /
      rétablir, sauvegarde automatique, bibliothèque, zone « à placer », boîtiers suggérés, « Choisir ce boîtier »,
      ventilation estimée), `Navigation.js` v2.5.0, backup v3.2.0
    - ~~**PR 3 — Porte, hors fond et boîtier couché**~~ ✅ COMPLÉTÉ (2026-11-26): bascule **Fond | Porte** dans
      l'éditeur (pièces de porte = `items` avec `zone: 'door'` et `rear` = profondeur arrière, placées devant le fond
      en filigrane), alerte de profondeur (arrière + pièce du fond > profondeur utile du boîtier retenu), onglet
      « Hors fond », orientation debout / couché gauche / couché droit + `hinge_side` (migration `20261126`,
      **appliquée**) + pictogramme, photo au survol. `layout.ts` v1.1.0 (35 tests), `items.ts` v1.1.0,
      `panel-layouts.js` v1.1.0, `components/panel/editor/*` v1.1.0
      **Pièces rondes (2026-11-26):** `panel_specs.shape` + `items[].shape` = 'round' (boutons, voyants, arrêts
      d'urgence): un seul champ Diamètre, dessin rond; conflits calculés sur le carré englobant (migration `20261126b`, appliquée)
    - ~~**PR 4 — PDF, versions, envoi du boîtier**~~ ✅ COMPLÉTÉ (2026-11-26): menu **« Document »** de l'éditeur
      (`EditorDocumentMenu.js`): PDF (`components/panel/PanelLayoutPDF.js`: page 1 lettre + plans paysage lettre ou
      11 × 17, échelle indiquée, repères numérotés), approuver / brouillon, versions (table `panel_layout_versions`,
      migration `20261126c` **appliquée**, copie automatique à l'approbation, 20 gardées, restauration), envoi du
      boîtier retenu à la soumission liée (`/api/panel-layouts/[id]/send-enclosure`, confirmation, recalcule
      `amount` / `cost_total`). Une disposition approuvée qu'on modifie redevient brouillon. Backup v3.3.0
    - **Module complet (4 PR).** Restes: photos hors du backup; test réel sur tablette
    - **Écran « Matériel de la soumission » (2026-11-29):** bouton « Matériel » de l'éditeur
      (`components/panel/editor/MaterialPrepModal.js`, `/api/panel-layouts/[id]/materials`): toutes les lignes de la
      soumission dans un tableau (emplacement, ronde, L × H × P, dégagement, « Tout cocher », filtre « À classer »),
      un seul « Enregistrer », pièces prêtes déposées dans la zone « à placer » (`syncFromMaterials()` de
      `PanelEditor.js` v1.3.0). **Règle:** cet écran écrit les mêmes fiches `panel_specs` que l'Inventaire; il ne
      modifie jamais une pièce déjà placée sur le plan. Aucune migration
      Le boîtier déjà dans la soumission est offert en haut de l'onglet « Boîtier » (« Utiliser ce boîtier »,
      `EditorSidePanel.js` v1.4.0)
    - **Changement de boîtier + 2 portes (2026-12-02):** `setPlate()` de `PanelEditor.js` v1.4.0 garde la
      disposition **d'un bloc** quand le fond change (`keepOnPlate()` de `layout.ts` v1.3.0); une pièce qui sort
      d'un fond trop petit revient avec un boîtier assez grand. Case « Boîtier à 2 portes »
      (`panel_layouts.door_count`, migration `20261202`): séparation au centre (`doorSeam()`), verticale debout,
      horizontale couché, sur le fond, la porte et le PDF. **Règle:** un changement de fond ne déplace jamais
      les pièces placées les unes par rapport aux autres
    - **Photos des pièces (2026-12-07):** la photo de **face** d'une fiche est dessinée sur le plan (étirée à
      L × H, tournée avec la pièce, répétée par unité pour une pièce répétée; bouton « Photos » de l'éditeur pour
      revenir aux rectangles); la photo **3 faces** sert à reconnaître la pièce (survol, « Biblio. », « À placer »).
      Recadrage à l'envoi (`components/panel/PhotoCropModal.js`). PDF sans photo. **Règle:** la photo de face doit
      être coupée au ras de la pièce, sinon elle est déformée sur le plan. Aucune migration
    - **Flux voulu par Martin (2026-11-25):** monter les pièces d'une soumission sur une page blanche, les
      disposer, PUIS choisir le boîtier. Un boîtier ne s'attribue jamais à une pièce: le type « boîtier » d'une
      fiche veut dire « ce produit EST un boîtier »
    - Décisions (Martin, 2026-11-25): 4 PR; 2 photos par produit (face + 3 faces); pas de version cellulaire,
      la tablette doit rester utilisable; survol d'une pièce = N° + description; calculs en TypeScript (`lib/panel`),
      composants en `.js` comme le reste; plan en SVG
    - **Pas de création depuis un BT** (décision Martin, 2026-11-26): une disposition part d'une soumission ou
      de vide, jamais d'un BT. Les colonnes `work_order_id` / `work_order_number` de `panel_layouts` restent inutilisées
    - **Règle:** toute nouvelle table qui porte un code produit doit suivre le renommage/fusion/suppression
      (voir item 41)
    - ~~**Plusieurs boîtiers par disposition**~~ ✅ COMPLÉTÉ (2026-12-22): panneau principal + panneau HMI, ou deux
      panneaux jumelés, dans la même disposition. `lib/panel/boxes.ts` (+ 22 tests), colonne `panel_layouts.boxes`
      (migration `20261222_add_panel_layouts_boxes.sql`, **appliquée le 2026-12-22**), `items[].box`, éditeur à cadres multiples
      (`PanelEditor` v1.6.0, `PanelCanvas` v1.5.0, `EditorSidePanel` v1.7.0), import = un boîtier par unité de boîtier
      de la soumission, envoi à la soumission de tous les boîtiers retenus, PDF par boîtier. Détail: RECOMMANDATIONS.md

45. ~~**BT/BL: ajuster coûtant et vendant sur place (« Stock / prix »)**~~ - ✅ COMPLÉTÉ (2026-11-27)
    - `components/inventory/QuickStockAdjustModal.js` v2.0.0 — la fenêtre orange d'ajustement rapide a une section
      **Prix**: coûtant (CAD/USD), vendant, marge, 27 / 30 / 35 %. Fiche écrite via `buildPriceShiftUpdates`
      (« Hist. Prix »); case « Mettre à jour la fiche inventaire » (décochée = vendant pour ce document seulement)
    - Le vendant est reporté sur les lignes du produit dans le BT/BL ouvert (`unit_price`), sinon la facture
      reprendrait l'ancien prix. Avis « aussi dans d'autres brouillons » (jamais modifiés)
    - **Règle:** un changement de prix seul ne crée pas de mouvement d'inventaire (mouvement = quantité)
    - `components/work-orders/MaterialSelector.js` v1.12.0 — bouton « Stock / prix » (« Ajuster prix » pour un
      non-inventaire). Tableau B/O du BL non couvert (décision Martin). Aucune migration

46. ~~**Compte payeur commun (état de compte regroupé)**~~ - ✅ COMPLÉTÉ (2026-11-27)
    - Cas: « Tapis Venture U1 » / « U2 » = deux fiches (usines, contacts différents), un seul payeur. Ni fusion
      des clients ni des factures: `clients.billing_parent_id` (fiche rattachée → fiche payeur) +
      `clients.statement_name` (nom du relevé). Migration `20261127_add_client_billing_group.sql`
    - `lib/services/billing-group.js` (nouveau, `loadBillingMap()`), `statement-data.js` v1.4.0, API statements
      (liste v1.2.0, détail v1.4.0, send-email v1.8.0), `invoices/[id]/payments` v1.2.0, `ClientModal.js` v2.5.0
      (section Tarification), `ClientStatementView.js` v1.12.0, `StatementManager.js` v1.3.0
    - Un seul relevé (écran, PDF, courriel) sous un seul nom; un paiement se répartit sur les factures des deux
      fiches. Factures, paiements, BT/BL, BA, statistiques et rapports compta restent **par fiche**
    - **Règle:** tout écran qui regroupe des factures « par client pour le paiement » passe par
      `loadBillingMap()`; ne jamais réécrire `client_id` sur les documents existants
    - **Reste:** exécuter la migration, puis lier U2 → U1 dans la fiche client (sans migration: rien ne change)

47. ~~**Un seul type de produit (fusion des items non-inventaire dans `products`)**~~ - ✅ COMPLÉTÉ (2026-11-28)
    - Étape 1 du chantier « Catalogue produits » (suite: composant unique « Nouveau produit », catégories + marque,
      ménage Acomba). Détail: RECOMMANDATIONS.md
    - `supabase/migrations/20261128_merge_non_inventory_into_products.sql` — items copiés dans `products`
      (`is_non_inventory = true`, codes inchangés, `legacy_non_inventory_id`); doublons de code: `products` fait foi,
      stock additionné; `non_inventory_items` conservée, RLS resserrée. Additif, relançable, retour en arrière décrit
    - `lib/constants/productStock.js` (nouveau) — « Tenu en stock » / « Commande spéciale » / « Nouveau produit »
    - 36 fichiers: plus aucune lecture/écriture de `non_inventory_items`. Inventaire: case « Tenu en stock ».
      Boutons « Nouveau produit » (BT/BL, Soumissions, AF) + bouton « Nouveau produit » dans la page Inventaire
      (`components/inventory/NewProductModal.js`, base du futur composant unique)
    - **Règle:** tout produit vit dans `products`. Ne jamais recréer de branchement « products sinon
      non_inventory_items ». La création rapide ne modifie jamais une fiche existante
    - **Reste:** exécuter la migration juste avant de fusionner la PR; plus tard, supprimer `non_inventory_items`

48. ~~**Catalogue produits: catégories à 2 niveaux + marques**~~ - ✅ COMPLÉTÉ (2026-11-28)
    - Tables `product_categories` (21 + 98 au départ) et `manufacturers` (46, avec `aliases`); `products.category_id`,
      `manufacturer_id`, `category_status` ('auto' | 'a_valider' | 'manuel'), `category_suggestion_id`,
      `category_alt_id`. Migrations `20261128b` et `20261128c`, **appliquées**. `product_group` = ancien groupe, intact
    - Classement initial: 5 602 classés, 1 573 à classer, 1 394 avec marque
    - `lib/catalog/` (`taxonomy.js`, `rules.js`, `classify.js` + tests): même logique en JS (suggestions) et en SQL
      (`scripts/catalog-sql.mjs`)
    - API: `/api/product-categories` (+ `[id]` renommer), `/api/manufacturers`, `/api/products/classify`,
      filtres dans `/api/products/search`
    - Inventaire: filtres Catégorie / Marque / Tenu en stock, « À classer (n) » avec classement en lot; fiche et
      « Nouveau produit » avec catégorie + marque. Paramètres: onglet « Catégories de produits » (renommer seulement)
    - **Règles:** la marque n'est pas le fournisseur. Les catégories se renomment mais ne s'ajoutent ni ne se
      suppriment depuis l'interface (décision Martin). Un produit classé à la main (`manuel`) n'est jamais reclassé
      par les règles. Dans PostgreSQL, ne jamais mettre des dizaines d'expressions régulières dans un CASE par ligne
      (cache de 32 expressions): une expression à la fois sur toute la table (voir `scripts/catalog-sql.mjs`)
    - **Ajout (2026-11-29):** catégorie « Composantes électroniques » (passives, semi-conducteurs, circuits imprimés
      et divers) pour les pièces Newark / Allied / Digi-Key: 22 + 101 catégories. Migration
      `20261129_add_electronics_category.sql`, **appliquée** (55 produits « à classer » classés). `taxonomy.js` et
      `rules.js` v1.1.0. **Règle:** une nouvelle catégorie s'ajoute par migration + `lib/catalog/taxonomy.js`
      (jamais depuis l'interface), et ses règles vont à la FIN de `KEYWORD_RULES` pour ne rien reclasser
    - **Composant unique « Nouveau produit » (2026-11-29):** `components/inventory/NewProductModal.js` v2.0.0 est
      la SEULE fenêtre de création de produit (Inventaire, BT/BL, Soumissions, AF): catégorie et marque demandées
      partout. Dans un document, un code qui existe déjà est offert « tel quel » (fiche jamais modifiée).
      **Règle:** ne jamais recréer une fenêtre de création de produit locale à un module
    - **Reste:** classer les « à classer »; gestion des marques

49. ~~**Inventaire: suppression de plusieurs produits à la fois**~~ - ✅ COMPLÉTÉ (2026-11-28)
    - « À classer » → cocher → « Supprimer la sélection… » → vérification serveur → confirmation
    - `app/api/products/bulk-delete/route.js` (nouveau), `InventoryManager.js` v3.24.0, table `deleted_products`
      (migration `20261128d`, **appliquée**), backup v3.5.0
    - **Règle:** la suppression en lot ne touche que les produits **jamais utilisés** (stock 0, aucun mouvement,
      absents de tous les documents). Un produit qui a servi se supprime un à la fois depuis sa fiche. Toute fiche
      supprimée en lot est copiée dans `deleted_products` avant d'être retirée
    - **Amélioration (2026-11-29):** barre de classement en lot `sticky` sous la navigation (`InventoryManager.js`
      v3.24.1). **Règle:** le conteneur de `ClientSplitViewWrapper.js` (v2.1.1) est en `overflow-x-clip` quand le
      panneau est fermé; ne pas le remettre en `overflow-hidden`, sinon plus aucun `sticky` ne colle dans les pages

50. ~~**Ménage Acomba / Dominique**~~ - ✅ COMPLÉTÉ (2026-11-29)
    - Retirés: import CSV de l'Inventaire (`/api/import-inventory`), `/api/send-inventory-report`, `/api/send-report`,
      courriel de test « Dominique » des AF. Rapport quotidien: colonne « Client » au lieu de « BA Acomba »
    - **Gardés:** sentinelle `invoice_id = -1` + pastille et bouton « Acomba » (BT/BL passés), colonne `ba_acomba`,
      `product_group`. Aucune donnée touchée. Détail: RECOMMANDATIONS.md

51. ~~**Quantités entières ou décimales selon l'unité**~~ - ✅ COMPLÉTÉ (2026-11-29)
    - `lib/utils/quantity.js` (source unique, testée): Un / Bte / Rl / Pqt / vide = entier; toute autre unité = décimales
    - BT/BL et Soumissions: confirmation (jamais un refus) pour une décimale sur une unité comptée. AF: décimales
      permises selon l'unité de la ligne (avant: toujours tronquée)
    - **Règle:** ne jamais écrire `parseInt(quantité)` ni un `step` en dur sur un champ quantité: passer par
      `parseQuantity()` / `quantityStep()` / `confirmQuantity()`

52. ~~**Uniformisation des listes: clic sur la ligne = ouvrir**~~ - ✅ COMPLÉTÉ (2026-12-04)
    - `lib/utils/rowClick.js` (nouveau): `rowClick(fn)` + `ROW_CLICK_CLASS`. Appliqué à Notes, AF (+ fournisseurs),
      Panneaux, BT/BL, Facturation (À facturer + Factures), Clients; BA, Soumissions, Inventaire, État de compte
      l'avaient déjà
    - **Suite (2026-12-05):** boutons redondants retirés (crayon / oeil / « Modifier ») dans Notes, AF, fournisseurs,
      BT/BL, Factures, Clients. « À Commander » laissé tel quel (décision Martin)
    - **Règle:** voir « Listes — clic sur la ligne = ouvrir » (Standards de Code)

53. ~~**Fond d'écran de l'application (hexagones en relief)**~~ - ✅ COMPLÉTÉ (2026-12-05)
    - `public/bg-hex-light.svg` / `bg-hex-dark.svg` (dessin original, tuile répétée) + `app/globals.css`
      (calque fixe `body::before`, écran seulement; clair en mode clair, sombre en mode sombre)
    - **Règle:** le fond vit sur `body::before` seulement; le contenu reste dans une carte opaque. Aucune migration
    - **Suite (2026-12-05):** barre de titre (`theme-color`) qui suit le thème (`ThemeProvider.js` v1.1.0), navigation
      en verre fumé + logo arrondi (`Navigation.js` v2.6.0), palette `gray` en variables CSS (`tailwind.config.js` +
      `globals.css`): d'origine en clair, **gris neutres en sombre**. **Règles:** en mode sombre, toujours les classes
      `gray-*` (jamais `slate-*` ni un bleu-marine en dur); un `backdrop-blur` se pose sur un calque enfant, jamais sur
      un conteneur qui a des descendants `fixed`
    - **Pages semi-transparentes (2026-12-05):** carte de contenu `app-glass` (`ClientSplitViewWrapper.js` v2.2.0) +
      règles `.app-glass` de `globals.css`: les pages de LISTE laissent voir les hexagones (utile sur tablette, où la carte
      couvre l'écran); pages de saisie opaques (`OPAQUE_ROUTES`). `Navigation.js` v2.6.1: une seule ligne de 1024 à 1920 px,
      noms complets ≥ 1800 px. **Règles:** une nouvelle page de saisie plein écran s'ajoute à `OPAQUE_ROUTES`; un élément
      d'une liste qui doit rester opaque sans être `fixed` / `absolute` / `sticky` reçoit une de ces classes ou un fond autre
      que `bg-white` / `gray-50` / `gray-100` / `dark:bg-gray-800|900|950`

54. ~~**BL: expédition SANS signature (colis / pochette « bordereau d'expédition »)**~~ - ✅ COMPLÉTÉ (2026-12-11)
    - Case « Expédition sans signature (colis / pochette) » du formulaire BL → bouton « Expédier et imprimer »:
      BL finalisé sans signature (`delivery_notes.no_signature`, migration `20261211`, **appliquée**) avec le
      même flux que la signature (stock sorti, suivi BA, B/O, courriel → `sent` / `pending_send`), puis PDF
      « bordereau pliable » ouvert pour impression: plié en 3 puis en 2, l'en-tête et « LIVRER À » (quart
      supérieur gauche) restent visibles dans la pochette ≈ 4½ × 3½ po
    - `lib/services/delivery-note-finalize.js` (nouveau, partagé par `complete-signature` v1.7.0 et `ship`),
      `app/api/delivery-notes/[id]/ship` + `[id]/pdf` (nouveaux), `email-service.js` v3.5.0
      (`addPackingHeader`), `DeliveryNoteForm.js` v3.7.0, `bons-travail/page.js` v2.10.0 (bouton « Imprimer »
      sur tout BL finalisé + badge « Sans sign. »). Détail: RECOMMANDATIONS.md
    - **Règle:** toute finalisation d'un BL (signature ou non) passe par `finalizeDeliveryNote()`; ne jamais
      dupliquer la sortie de stock / le B/O dans une route. Aucun nouveau statut: `no_signature` est une marque
    - **Aperçu avant d'accepter + impression directe (2026-12-11, test de Martin):** l'onglet PDF ouvert
      automatiquement ne s'imprimait pas sur la tablette, et Martin veut VOIR le BL avant de l'accepter. Le
      bouton du formulaire (« Voir et expédier », `DeliveryNoteForm.js` v3.8.0) sauvegarde puis ouvre la page
      `/bons-travail/bl/[id]/expedition` (`components/delivery-notes/DeliveryNoteShipPreview.js` +
      `DeliveryNoteShipSheet.js`): le bordereau pliable s'affiche À L'ÉCRAN en HTML (même mise en page que le
      PDF, quart visible dans la pochette encadré), encadré des conséquences, « Accepter et expédier »
      (confirmation) → `/ship` → `window.print()` depuis la page (feuille seule, lettre sans marge). Un BL déjà
      expédié sans signature se réimprime sur cette page (« Imprimer » du formulaire et de la liste,
      `bons-travail/page.js` v2.11.0); lien « PDF » en secours. **Règle:** la feuille HTML
      (`DeliveryNoteShipSheet.js`) et `addPackingHeader()` du PDF doivent rester identiques: toute
      modification de l'un se reporte sur l'autre

55. ~~**Liste « À Ajuster » (quantités d'inventaire à corriger plus tard)**~~ - ✅ COMPLÉTÉ (2026-12-11)
    - Besoin (Martin): les quantités d'inventaire sont constamment à corriger; au lieu de le faire une à une sur
      place, noter l'article d'un tap (comme le panier « À commander ») puis tout corriger d'un coup au bureau
    - `supabase/migrations/20261211b_create_items_to_adjust.sql` — table `items_to_adjust` (UNIQUE par code, RLS)
    - `lib/utils/adjustList.js` + `adjustList.test.js` (13 tests) — écart compté − en main, note, N° AJ-
    - `app/api/items-to-adjust/route.js` (GET enrichi / `?count=1` / POST), `[id]/route.js` (PUT note, DELETE),
      `apply/route.js` (POST: stock relu, `stock_qty` confirmé par `.select()`, mouvement `adjustment`, ligne retirée)
    - `components/adjust-list/AddToAdjustButton.js` (nouveau, balance sarcelle, « Noté ✓ » / « Déjà noté ») dans
      `MaterialSelector.js` v1.15.0 (BT + BL), `SoumissionsManager.js` v2.10.0, `SupplierPurchaseForms.js` v1.15.0
      (colonne Actions, provenance = N° d'AF), `InventoryManager.js` v3.26.0
    - `components/adjust-list/AdjustListManager.js` (nouveau) + `app/(protected)/inventaire/page.js` v2.0.0 (2 onglets)
    - `components/Navigation.js` v2.7.0 — pastille orange sur « Inventaire » (desktop + menu Plus)
    - `app/api/cron/backup/route.ts` v3.6.0 — table ajoutée au backup
    - Décisions (Martin, 2026-12-11): quantité **comptée** (pas +/−), la ligne **disparaît** après application
      (historique = mouvements d'inventaire), **tap seul** sans saisie de quantité. Le bouton orange « Ajuster stock »
      des fenêtres BT/BL (item 43) reste pour une correction immédiate
    - Vérifié: `npm test` (102), `next build`, Playwright (desktop 1280 + cellulaire 390, API simulée)
    - Migration `20261211b_create_items_to_adjust.sql` **appliquée** (2026-12-11). **Reste:** test réel sur la tablette

56. ~~**Produits assemblés (kits): un produit vendu, ses composantes sorties de l'inventaire**~~ - ✅ COMPLÉTÉ (2026-12-15)
    - Besoin (Martin): créer un produit « avec des items intégrés dedans » déjà dans l'inventaire; le facturer
      déduit toutes les composantes sans que le client voie les items installés
    - `supabase/migrations/20261215_create_product_kits.sql` — `products.is_kit` + table `product_kit_components`
      (UNIQUE kit/composante, qté > 0, RLS authenticated, trigger)
    - `lib/utils/kitExpansion.js` + `kitExpansion.test.js` (10 tests) — kit → composantes, coûtant, assemblable
    - `lib/services/product-kits.js` + `product-kits.test.js` (8 tests, base simulée) — `loadKits` (2-3 requêtes par
      document), `expandMaterialsWithKits`, `expandQuantityMapWithKits`, `kitSummary`, `kitsUsingComponent`;
      tolère la migration absente
    - Sorties de stock branchées: `work-orders/[id]/complete-signature` v1.5.0, `work-orders/[id]/send-email` v1.4.0,
      `delivery-notes/[id]/send-email` v1.4.0, `lib/services/delivery-note-finalize.js` v1.1.0 (signature + expédition
      sans signature); `lib/services/invoice-inventory.js` v1.2.0 (facture + Varia: référence ET cible ramenées aux
      composantes avant le delta); `inventory/reservations` v1.5.0 (kit sur BT/BL brouillon → composantes réservées,
      `via_kit`)
    - API: `app/api/product-kits/route.js` (GET/POST), `[id]/route.js` (PUT/DELETE), `apply-cost/route.js`
    - UI: `InventoryManager.js` v3.27.0 (case, onglet « Composantes », pastille « Kit », « En main — »),
      `components/inventory/ProductKitPanel.js` + `KitBadge.js` (nouveaux), `lib/constants/productKit.js` (nouveau),
      `MaterialSelector.js` v1.16.0 (BT + BL), `InvoiceProductSearch.js` v1.2.0, `InvoiceEditor.js` v2.19.0,
      `app/api/products/route.js` v1.4.0 (`is_kit` renvoyé, repli sans la colonne)
    - Cascades: `rename` v1.4.0, `merge` v1.3.0 (+ libellé `ProductMergeModal.js` v1.2.0), `delete` v1.2.0; backup v3.7.0
    - **Règles:** un kit n'a pas de stock (jamais de mouvement sur son code); un seul niveau; toute nouvelle sortie
      de stock passe par `expandMaterialsWithKits()`; le PDF/courriel client ne montre que la ligne du kit
    - Non couvert (v1): tableau compact B/O d'un BL (items importés d'un BA) sans pastille « Kit »; « À Commander »
      et BCC traitent un kit comme un produit ordinaire; aucun « désassemblage » (retour des composantes) autre que
      le crédit d'un kit (quantité négative) ou la correction de facture
    - Migration `20261215_create_product_kits.sql` **appliquée** (2026-12-15), PR #227 fusionnée. **Reste:** cocher la case
      sur un produit et saisir ses composantes; test réel sur la tablette

57. ~~**Date de mise à jour du coûtant + flèche (Soumission, Facture)**~~ - ✅ COMPLÉTÉ (2026-12-17)
    - Besoin (Martin): voir, pour chaque item d'une soumission et d'une facture, la date de la dernière mise à jour
      du coûtant de la fiche (format `AA/MM`: 26/12 = décembre 2026) + ▲ rouge si le coûtant a monté, ▼ verte s'il a
      baissé. Interne seulement: jamais sur un PDF, une impression ni un courriel client
    - `supabase/migrations/20261217_add_cost_price_updated_at.sql` — `products.cost_price_updated_at` (date propre
      au coûtant; `price_updated_at` bouge aussi quand seul le vendant change) + remplissage initial approximatif
      (`price_updated_at` là où `cost_price` ≠ `cost_price_1st`)
    - `lib/utils/priceShift.js` v1.3.0 — écrit `cost_price_updated_at` dès que le coûtant change (toutes les
      écritures de prix passent par là: Inventaire, réceptions AF/directe, Soumission, AF, « Stock / prix » BT/BL)
    - `lib/utils/costDate.js` + `costDate.test.js` (8 tests) — `formatCostDate()` AA/MM fuseau Québec,
      `costTrend()` (coûtant vs `cost_price_1st`), `costTrendTitle()` (infobulle)
    - `components/inventory/CostUpdateBadge.js` (nouveau) — badge partagé « 26/12 ▲ », rien si ni date ni historique
    - `SoumissionsManager.js` v2.11.0 — colonne **« Màj coût »** entre Prix Coût et Total Vente (desktop) + ligne
      « Coût: … » dans les cartes cellulaire; fiches vivantes relues en une requête groupée (`loadCostMeta`, cache par
      code, rafraîchi après une écriture de prix depuis « Modifier l'article »). Les PDF (complet + client) sont intacts
    - `InvoiceEditor.js` v2.20.0 — « Coût màj: 26/12 ▲ » à la suite de « Coûtant · En main · Marge » (lignes matériaux
      + détail du forfait, desktop et cellulaire)
    - **Règle:** la date et la flèche viennent toujours de la FICHE (`products`), jamais de la ligne du document
      (coûtant figé). Un changement de vendant seul ne change pas `cost_price_updated_at`
    - Migration `20261217_add_cost_price_updated_at.sql` **appliquée** (2026-12-17): 184 fiches datées au départ,
      214 avec une flèche. Les autres se datent au prochain changement de coûtant

58. ~~**Audit de sécurité et correctifs (Supabase + code)**~~ - ✅ COMPLÉTÉ (2026-12-18). Rapport: `docs/SECURITE_AUDIT_2026-12-18.md`
    - Constats vérifiés: 86 routes API sur 89 **sans authentification** (données lisibles/modifiables depuis
      Internet, `service_role`), route `admin/restore` ouverte, RLS laissant le rôle `anon` lire/écrire 17 tables,
      bouton « Créer un compte », 2 buckets publics, liens de signature à id séquentiel, 13 fonctions sans
      `search_path`. Aucun secret dans le dépôt ni l'historique git
    - `middleware.js` v2.0.0 (refus par défaut, 401 API / redirection pages, session vérifiée par `getUser`,
      repli cookie si Supabase Auth injoignable), `lib/auth/publicApiRoutes.js` + `lib/auth/server.js` (nouveaux)
    - Jeton de lien de signature: migration `20261218c_add_public_token.sql` (**appliquée**), routes
      `[id]/public`, `complete-signature`, `send-email` (BT + BL) exigent `?k=` ou session; `WorkOrderForm.js`
      v1.8.0, `DeliveryNoteForm.js` v3.9.0, `client-signature.js` v2.1.0, pages client BT v1.2.0 / BL v1.3.0,
      `public_token` dans les listes BT/BL. Routes `[id]/signature` (BT + BL, sans appelant, sans contrôle) supprimées
    - `app/api/admin/restore/route.ts` v1.1.0 (session ou secret cron), `lib/supabaseAdmin.js` v1.2.0 (plus de
      repli anon), `app/login/page.js` v2.0.0 (plus d'inscription), `.gitignore` (`.env*`), routes mortes
      `send-submission-email` / `send-purchase-email` + dépendance SendGrid supprimées
    - `components/SoumissionsManager.js` v2.12.0: fichiers joints par URL signée (bucket `submissions-files`
      **privé** depuis le 2026-12-18); `components/PurchaseOrderModal.js` v1.5.1: fichiers joints des anciens BA
      par URL signée (bucket `purchase-orders-pdfs` à passer en privé après son déploiement)
    - Migrations SQL: `20261218_fix_function_search_path.sql` (**appliquée**, triggers testés),
      `20261218b_rls_authenticated_only.sql` (anon révoqué + policies `TO authenticated`), `20261218c_add_public_token.sql`
    - **Règles:** voir « Sécurité — authentification des routes API et des pages » (Standards de Code)
    - **Fait à la main (2026-12-18):** inscription fermée, MFA sur le compte Supabase (Dashboard), Postgres 17.12,
      secrets Vercel en type « Secret », `SENDGRID_API_KEY` supprimée. « Leaked password protection » non offert sur le
      plan FREE (sans objet). PR #230 fusionnée et vérifiée en production (401 partout sans session)
    - **Suite (PR #231, même jour):** `work-orders/route.js` v1.2.0, `clients/route.js` v1.1.0 et
      `send-daily-report/route.js` v1.3.3 lisaient la base avec la clé anon côté serveur → 401 dès la migration RLS
      (liste BT/BL et « À facturer » en erreur). Corrigé: supabaseAdmin / service_role. **Règle:** une route API ou un
      cron ne lit JAMAIS la base avec la clé anon (`lib/supabase.js`): toujours `supabaseAdmin` ou `SUPABASE_SERVICE_ROLE_KEY`.
      Les 4 buckets Storage sont privés (`purchase-orders-pdfs` fermé après le déploiement de la PR #231)
    - **Reste:** MFA des utilisateurs de l'app (code à 6 chiffres à la connexion) = développement futur (roadmap)

59. ~~**Paramètres → onglet « Infos » (manuel d'administration)**~~ - ✅ COMPLÉTÉ (2026-12-18)
    - Demande de Martin: « as-tu un manuel d'instruction? … ajouter comment ajouter un utilisateur, ça va m'aider plus tard »
    - `components/settings/InfoPanel.js` (nouveau) + `app/(protected)/parametres/page.js` v2.11.0 (3e onglet)
    - Contenu (texte seulement, aucun appel API, aucun secret): ajouter / retirer un utilisateur et mot de passe
      oublié (Dashboard Supabase → Authentication → Users, l'inscription depuis l'app étant fermée), sécurité en
      place + « à ne jamais faire », sauvegarde (renvoi à l'onglet Général), voyant BD, erreurs courantes, liens
      (Supabase, Vercel, GitHub) et où est la documentation technique
    - **Règle:** toute nouvelle procédure manuelle (Dashboard Supabase, Vercel) s'ajoute à cet onglet, en langage
      non technique, en plus de CLAUDE.md

60. ~~**État de compte: historique des relevés envoyés et des paiements**~~ - ✅ COMPLÉTÉ (2026-12-19)
    - Besoin (Martin): « savoir quand et quoi a été envoyé comme état de compte pour les clients qui paient mal;
      par la suite je vais probablement leur charger des intérêts »; voir aussi les paiements des factures déjà
      payées (qui disparaissent du relevé « open item »)
    - `supabase/migrations/20261219_create_statement_sends.sql` (**appliquée** par Claude via le connecteur
      Supabase le 2026-12-19) — table `statement_sends` (snapshot figé par envoi, voir Base de Données)
    - `app/api/statements/[clientId]/send-email/route.js` v1.9.0 — ligne d'historique après chaque envoi
      Resend réussi (best-effort), PDF horodaté par envoi
    - `app/api/statements/[clientId]/history/route.js` (nouveau) + `route.test.js` (4 tests, base simulée) —
      relevés envoyés, compteur par facture, paiements regroupés par saisie, `?pdf=<id>` URL signée 1 h,
      compte payeur commun, tolérant si la table manque
    - `components/invoices/StatementHistory.js` (nouveau) — section « Historique » (2 blocs repliés, pastilles,
      12 mois puis « Voir tout », tablette 44 px); `ClientStatementView.js` v1.14.0 — section sous les factures
      (visible même si le compte est à jour), mention « Relevé envoyé n× · dernier <date> » par facture,
      rafraîchie après envoi / paiement / suppression
    - `app/api/statements/route.js` v1.3.0 + `components/invoices/StatementManager.js` v1.4.0 — colonne
      « Dernier relevé » (desktop + cartes), « jamais » en ambre si le client est en retard
    - `app/api/cron/backup/route.ts` v3.8.0 — table ajoutée au backup
    - **Règle:** tout envoi d'un état de compte passe par `send-email` (qui écrit l'historique); ne jamais
      envoyer un relevé par un autre chemin sans écrire `statement_sends`. Les aperçus ne s'enregistrent pas
    - Non couvert: relevés envoyés avant le 2026-12-19 (aucune trace fiable); intérêts « chargés » restent une
      décision manuelle (case « Facturer les intérêts » à l'envoi), l'historique sert de preuve

61. ~~**Rapport « Âge des comptes clients » (Facturation)**~~ - ✅ COMPLÉTÉ (2026-12-21)
    - Besoin (Martin, cahier des charges rédigé par Claude Duet): remplacer le rapport Acomba « Âge des comptes de
      clients (Facture) » — sommaire par client (Montant dû, Courant / 30 / 60 / 90 jours, TOTAUX + %), détail par
      client (une ligne par facture ouverte). Lecture seule: aucune migration, aucune nouvelle table
    - `lib/services/statement-data.js` v1.5.0 — `invoiceBalanceAsOf()` extrait (solde d'une facture à une date:
      paiements + escompte ≤ date, crédit historique) et partagé → le rapport et l'état de compte donnent les MÊMES chiffres
    - `lib/utils/agingBuckets.js` + tests — base **`invoice`** (défaut, comme Acomba: jours depuis la date de facture,
      Courant 0-30, 30 j = 31-60, 60 j = 61-90, 90 j = 91+; un crédit est classé par son âge) ou **`due`** (comme
      l'état de compte: jours de retard, Courant = non échu, 1-30, 31-60, 61-90, 90+; crédit au courant)
    - `lib/services/aging-report.js` + tests (base simulée) — factures `sent`/`partial`/`paid` avec `invoice_date <= as_of`
      (jamais les brouillons), soldes non nuls (crédits négatifs gardés), regroupement par **client payeur**
      (`billing_parent_id`, nom `statement_name` sinon nom de la fiche), tri par solde décroissant, lecture paginée
    - `app/api/reports/aging/route.js` (GET seule: `force-dynamic` + `revalidate = 0`, supabaseAdmin)
    - `lib/services/aging-pdf.js` — jsPDF lettre, en-tête/pied `pdf-common`, montants « 1 234,56 $ »; sommaire +
      détail (une page par client, saut de page entre chaque). `lib/utils/agingCsv.js` + tests — CSV Excel fr-CA
    - `components/invoices/AgingReport.js` + `InvoiceManager.js` v2.11.0 — 5e onglet « Âge des comptes » à côté de
      « État de compte »: date du rapport (défaut aujourd'hui, « Fin du mois dernier »), bascule Date de facture /
      Échéance, bandeau par tranche avec %, tableau desktop / cartes tablette-cellulaire (clic sur la ligne = détail),
      boutons « Imprimer / PDF sommaire », « Imprimer tous les détails », « CSV sommaire », « CSV détail », PDF d'un client
    - Vérifié: `npm test` (150), `next build`, Playwright (1280 / 820 / 390, session et API simulées, 0 débordement,
      5 téléchargements). Comparé à la main avec le rapport Acomba au 31 août 2026: mêmes tranches pour les factures
      émises dans l'app (Château Pont-Rouge 2 560,78 à « 30 jours », Multi-Excel 4 478,30 au courant, Tapis Venture
      1 558,56 au courant)
    - **Règles:** tout solde « à une date » passe par `invoiceBalanceAsOf()` (jamais `amount_paid` ni `status` seuls);
      les tranches viennent de `lib/utils/agingBuckets.js` (ne pas recoder dans un composant)
    - **Amélioration (2026-12-29, demande de Martin):** « Imprimer tous les détails » commence par le **sommaire de
      tous les clients** (page 1, identique au PDF sommaire: même fonction `drawSummary()`), puis une page par client.
      `aging-pdf.js` v1.1.0 (`buildAgingDetailDoc(report, logo, { withSummary: true })`), `AgingReport.js` v1.1.0.
      Le PDF sommaire seul, le PDF d'un client et la pièce jointe du backup ne changent pas
    - **Étape 2 (2026-12-21, après accord de Martin):** `app/api/cron/backup/route.ts` v3.9.0 — le courriel de
      sauvegarde quotidien joint aussi `age-des-comptes-<date>.pdf` (sommaire) et `age-des-comptes-details-<date>.csv`
      (une ligne par facture ouverte), à la date du backup, base date de facture, mêmes destinataires. Mode « au
      mieux » (`buildAgingAttachments()`): si le rapport échoue, le courriel dit « Âge des comptes: non joint (raison) »
      et le backup reste un succès. **Règle:** rien de ce qui est ajouté au courriel de backup ne doit pouvoir le faire
      échouer; le JSON compressé reste la seule pièce jointe obligatoire

62. ~~**Suivi de livraison des courriels envoyés aux clients (audit + correctifs)**~~ - ✅ COMPLÉTÉ (2026-12-22)
    - Audit demandé par Martin (bug vu dans une autre app: facture rebondie affichée « livrée »). Constats prouvés en
      base: (1) **BL**: le code écrivait `email_sent_at/email_sent_to/email_message_id/auto_send_success` sur
      `delivery_notes`, colonnes **inexistantes en production** (`UPDATE … ROLLBACK` → erreur 42703) → envoi manuel de
      BL: erreur avalée, BL resté `pending_send`; GET du BL en 404; (2) **aucun webhook Resend**, aucun suivi des
      rejets: « envoyé » = Resend a répondu 200; factures sans id Resend, `statement_sends` sans id Resend (insert
      reproduit en `ROLLBACK`: OK, aucune colonne NOT NULL manquante); (3) aucun suivi après envoi dans l'interface
      (toast 3 s), aucun statut dans le dossier client; renvoi impossible pour BT/BL depuis la liste
    - Correctifs: table `email_sends` (migration `20261222b_create_email_sends.sql`, **à appliquer**) + `lib/services/
      email-log.js`, `lib/utils/emailStatus.js` (+ tests), `lib/utils/svixSignature.js` (+ tests),
      `app/api/webhooks/resend/route.js` (+ 8 tests: signature, delivered→bounced avec raison + 1 alerte bureau,
      bounced puis delivered ignoré, rejeu idempotent, table absente), `app/api/email-sends/route.js`,
      `components/email/EmailDeliveryStatus.js` / `EmailStatusBadge.js` / `useEmailSendStatuses.js`
    - Routes d'envoi journalisées (id Resend, destinataires, erreur d'insertion vérifiée et remontée en `warning`):
      BT `send-email` v1.6.0 + `complete-signature` v1.7.0 + `auto-send.js` v1.1.0; BL `send-email` v1.6.0 (**fix**:
      `{status:'sent'}` seul, erreur vérifiée) + `delivery-note-finalize.js` v1.2.0; Facture `send-email` v1.10.0;
      État de compte `send-email` v1.10.0; BCC `send-confirmation` v1.5.0
    - Interface: suivi 3 min « Accepté par le serveur du destinataire » → « Livré » ou « Rejeté — raison »
      (`InvoiceManager.js` v2.12.0 + `InvoiceEditor.js` v2.21.0, `ClientStatementView.js` v1.15.0,
      `BCCConfirmationModal.js` v1.9.0, `bons-travail/page.js` v2.12.0); pastille du dernier envoi sur chaque facture,
      relevé (`StatementHistory.js` v1.1.0), BCC, BT/BL; bandeau rouge si le dernier relevé est rejeté; bouton
      « Renvoyer » (BT/BL) quand le dernier envoi est rejeté. `InfoPanel.js` v1.1.0: section « Courriels aux clients »
      (pastilles, quoi faire après un rejet, brancher le webhook). `publicApiRoutes.js` v1.1.0, backup v3.10.0
    - **Règles:** tout envoi à un client passe par `recordEmailSend()` juste après le `resend.emails.send` réussi, et
      vérifie l'erreur; une mise à jour de statut passe par `applyEmailEvent()` (jamais d'écriture directe de
      `status`); le libellé pendant la surveillance est « accepté par le serveur du destinataire », jamais « livré »
    - **Reste (Martin):** appliquer la migration; créer le webhook dans Resend (URL `/api/webhooks/resend`, événements
      email.*) et mettre `RESEND_WEBHOOK_SECRET` dans Vercel (Sensitive); sans webhook, le suivi actif couvre les
      3 min après chaque envoi et chaque ouverture de liste

### À faire (priorité utilisateur)
6. **Statut soumissions** - Import partiel + changement auto "Acceptée" + ref croisée BA
7. **Bandeau alertes** - BA orphelins / AF reçus sans livraison (reste Phase 3)
8. **Multi-utilisateurs** - Préparer système permissions/RLS
9. **Ajustements visuels Dark Mode** - Tester sur tablette, corriger couleurs si besoin
   - 2026-10-09: passe complète sur tous les modules (scan automatique des classes claires sans `dark:`):
     AF (fenêtre « Importer depuis une Soumission », formulaire Fournisseur, badges), Soumissions, Inventaire,
     BA, sélecteur de client BT/BL, panneaux SplitView, pages BT/BL. Détail: RECOMMANDATIONS.md (Phase 13).
     Reste: vérification visuelle sur tablette

### Bugs connus (corrigés)
- ~~BL: « Sans description » sur la page de signature client et le PDF pour un item pourtant bien créé (TISS-COGECO, BL-2612-016)~~ → Corrigé (2026-12-26)
  - Causes (3, en cascade): (1) `DeliveryNoteForm.js` n'envoyait jamais la description d'un matériau ajouté par la recherche ou « Nouveau produit » (elle vivait dans `m.product.description`, le serveur ne recevait que `m.description` vide → colonne `description` NULL, 27 lignes en base); (2) le PUT de `app/api/delivery-notes/[id]/route.js` refusait comme `product_id` tout code contenant un tiret (règle « sans tiret » absente du POST) → `product_id` NULL dès qu'un BL était modifié; (3) les routes qui relisent la fiche produit (`[id]`, `[id]/public`, `[id]/send-email`, `delivery-note-finalize.js`) ne cherchaient que par `product_id`, jamais par `product_code`. Un code sans tiret (ESG-GESTION créé puis jamais modifié) passait par chance.
  - Correctif: `DeliveryNoteForm.js` v3.10.0 (description envoyée), `[id]/route.js` v1.5.0 (PUT aligné sur POST, GET relit par `product_id || product_code`), `[id]/public/route.js` v1.4.0, `[id]/send-email/route.js` v1.6.1, `delivery-note-finalize.js` v1.2.1. Aucune migration. Les anciennes lignes sans description s'affichent désormais depuis la fiche produit (relue par le code).
- ~~Inventaire: « En commande +0 » pour des items d'un AF commandé non reçu (OSTWCCJF / OSTWCCJM, ACH-2612-006), « Réservé −0 » figé~~ → Corrigé (2026-12-14)
  - Symptôme: AF `ordered`, codes identiques à l'inventaire, aucune réception, calcul vérifié juste (`lib/utils/onOrder.js`), mais la page Inventaire montre +0 cmd / −0 rés pour tout. En production, `/api/inventory/reservations?code=104SOOW` renvoyait encore « ACH-2611-004 ordered, 16 restants » (AF reçu en novembre) et des BT/BL brouillons déjà signés le 2 déc.: un instantané vieux de semaines, alors que `computed_at` était frais. Journaux API Supabase: la recherche Inventaire arrive à la base, la route réservations **jamais**.
  - Cause: la route n'exporte que `GET` et n'avait que `force-dynamic` → Next.js 14.2 laisse `revalidate = false` et son `fetch` patché met en cache **pour toujours** (Data Cache Vercel, persistant d'un déploiement à l'autre) chaque réponse 200 de supabase-js. Reproduit en local: après un appel, 6 fichiers dans `.next/cache/fetch-cache/`; la route À Commander (GET + POST → `revalidate = 0` d'office) n'en écrit aucun. Le « correctif » du 2026-11-03 (`force-dynamic`) avait donc remplacé une route statique par une route dynamique aux données figées.
  - Correctif: `lib/supabaseFetch.js` (nouveau, `noStoreFetch` = `cache: 'no-store'`) branché dans `lib/supabaseAdmin.js` v1.1.0, `lib/supabase.js` v1.1.0 et tous les `createClient()` serveur (backup v3.6.1, restore, rapports quotidien/hebdo, signature BT/BL, envoi courriel BT/BL, auto-send, sessions); `export const revalidate = 0` ajouté aux routes GET seules (`reservations` v1.4.1, `products/groups`, `duplicates`, `search`, `products`, `product-categories`, `manufacturers`, `delete`, `merge`, `delivery-notes/[id]/pdf`, `purchase-orders`, `backfill-movements`, `check-long-sessions`, backup, rapports). Vérifié en local: `.next/cache/fetch-cache/` reste vide après appel de 6 routes. Règle mise à jour (« Routes API GET »). Aucune migration, aucune donnée à réparer.
  - Portée: toute route GET seule lisait potentiellement des données figées (catégories, marques, doublons, groupes, PDF de BL, petites tables du backup < 2 Mo).
- ~~Inventaire: « En commande » (+6 cmd) ne baisse pas quand la ligne est reçue (CA812C1024D, AF ACH-2610-012 reçu à 5 lignes sur 6)~~ → Corrigé (2026-12-09)
  - Cause: les calculs « En commande » (API réservations, À Commander, recherche produits AF, modal Modifier l'article) additionnaient la quantité commandée entière des AF `in_order`/`ordered`/`partial` sans soustraire `supplier_purchase_receipts`. Une seule ligne en attente gardait toutes les lignes de l'AF « en commande ».
  - Correctif: `lib/utils/onOrder.js` (règle unique, testée): **en commande = commandé − reçu par AF**. Utilisé par `reservations/route.js` v1.4.0, `items-to-order/route.js` v1.2.2, `SupplierPurchaseServices.js` v2.5.3, `SoumissionsManager.js` v2.9.1. Diagnostic: `/api/inventory/reservations?code=CA812C1024D` (reçu/restant par AF). Aucune migration.
- ~~Tous les déploiements Vercel en erreur (~13 s) depuis la PR 215~~ → Corrigé (2026-12-05)
  - Cause: `send-daily-report/route.js` v1.3.0 importait `@/lib/services/daily-purchase-report`; aucun alias `@/` dans ce projet → « Module not found ». La production est restée sur la version précédente.
  - Correctif: import relatif (`route.js` v1.3.1). **Règle:** imports relatifs seulement + `next build` avant de pousser (voir Patterns de Code).
- ~~Rapport quotidien des achats: illisible sur Gmail mobile (aucune couleur rouge/orange, police et étiquettes trop grandes, textes collés)~~ → Corrigé (2026-12-04)
  - Causes: la règle `.mobile-card-item { background: white !important }` du `<style>` écrasait le fond rouge/orange en ligne des cartes (le mode sombre Gmail les rendait noires); colonnes en `display: flex`, ignoré par Gmail.
  - Correctif: `lib/services/daily-purchase-report.js` (nouveau, testé) + `send-daily-report/route.js` v1.3.0 — cartes compactes en `<table>`, alerte en **texte + emoji** (🔴 Retard n j / Aujourd'hui, 🟠 Demain), date du Québec, alertes dans l'objet du courriel.
  - **Règle courriel:** jamais de `display: flex` ni de `!important` de fond dans un gabarit de courriel; une alerte ne repose jamais sur la couleur seule (mode sombre).
- ~~AF: mauvais contact/courriel sur le PDF quand un autre contact que le principal est coché + cases « Destinataire(s) courriel » oubliées à la réouverture~~ → Corrigé (2026-11-25)
  - Causes: les cases cochées n'étaient qu'un état local (jamais enregistré) → retour au contact principal à chaque réouverture, donc PDF réimprimé avec le principal; et avec plusieurs contacts cochés, le PDF (v1.8.1) n'imprimait que le 1er (le principal s'il restait coché).
  - Correctif: `supabase/migrations/20261125_add_recipient_emails_to_supplier_purchases.sql` (colonne `supplier_purchases.recipient_emails` JSONB, NULL = principal); `SupplierPurchaseForms.js` v1.11.0 (cases lues/écrites dans `purchaseForm.recipient_emails`; PDF: tous les contacts cochés imprimés), `SupplierPurchaseHooks.js` v1.3.0 (2 chemins de sauvegarde), `SupplierPurchaseServices.js` v2.5.0 (PDF multi-contacts + sauvegarde tolérante si la colonne manque).
  - **Reste:** exécuter la migration SQL `20261125_add_recipient_emails_to_supplier_purchases.sql` dans Supabase Dashboard (sans elle: l'AF se sauvegarde, mais les cases ne sont pas mémorisées).
- ~~BCC: « En Main » montre le stock brut même si ce stock est réservé sur un BT/BL non signé (fil 104SOOW: 151 « en main » alors que 152 m sont sur un BL brouillon)~~ → Corrigé (2026-11-17)
  - Symptôme: BA client → AF commandé → BCC: la colonne « En Main » (écran + PDF client) affichait `products.stock_qty` tel quel et « B/O » 0, alors que le fil était déjà réservé sur un BL brouillon d'un autre dossier. Le client recevait donc une confirmation « en main » pour du matériel déjà promis ailleurs.
  - Cause: `BCCConfirmationModal.js` lisait `stock_qty` directement et ne consultait jamais `/api/inventory/reservations` (la source du « Réservé (BT/BL non signés) » de l'Inventaire). Le B/O ne dépendait que des AF liés au BA (commandé − reçu), jamais du manque réel.
  - Correctif: `BCCConfirmationModal.js` v1.8.0 — colonne **« Dispo »** = en main − réservé (BT/BL `draft`/`ready_for_signature`), avec sous-ligne « x en main − y rés. » et infobulle; les réservations des BT/BL liés au **même BA** sont exclues (c'est la commande de ce client). **B/O = max(B/O fournisseur, qté cmd − livrée − dispo)**, plafonné à la qté commandée. Le PDF client reçoit la quantité disponible dans « En Main ». Si l'API réservations échoue: bandeau ambre + stock brut (ancien calcul). `app/api/inventory/reservations/route.js` v1.3.0 — `details[].linked_po_id` (BT/BL). Aucune migration requise.
  - Rappel du modèle: **réservé ≠ sorti**. Un BT/BL brouillon/prêt à signer **réserve** (compté dans « Réservé », déduit de « Disponible réel »); la sortie de stock (`stock_qty −=`) se fait à la **signature** (`complete-signature`) ou à l'envoi. Un BL `signed`/`pending_send`/`sent` n'est donc plus « réservé »: son stock est déjà sorti. Diagnostic sans SQL: `/api/inventory/reservations?code=104SOOW` liste les BT/BL/AF bruts trouvés pour ce code avec leur statut.
- ~~Facturation → Factures: impossible de taper un N° de facture complet dans la recherche (« 23 » → la page se rafraîchit → recommencer)~~ → Corrigé (2026-11-10)
  - Symptôme: taper « 23 », la liste se recharge et le champ perd le focus; on retape, on obtient « 230 », puis « 2304 », jamais « 23042 ». Reproduit en Playwright sur l'ancien code (valeur restée à « 23 », focus perdu).
  - Cause: `InvoiceManager.js` affichait le spinner « Chargement... » à la place de **tout** le contenu de l'onglet, barre de recherche comprise. La recherche étant serveur (debounce 400 ms → `fetch` → `loading=true`), le champ était **démonté puis remonté** à chaque frappe → focus perdu; au clic suivant, le select-au-focus faisait repartir la saisie.
  - Correctif: `InvoiceManager.js` v2.9.0 — les filtres restent montés, seul le tableau affiche le spinner. **Audit des autres recherches** (Inventaire, État de compte, Notes, BT/BL, BA, AF, Soumissions, Clients, Statistiques, À Commander, MaterialSelector, ClientSelect): toutes gardent leur champ monté pendant le chargement ou filtrent côté client → aucun autre cas. Règle: un spinner de chargement ne doit **jamais** englober le champ de recherche qui l'a déclenché. Aucune migration requise.
- ~~Inventaire: « Réservé −0 » / « En commande +0 » figés alors que le BT brouillon contient bien l'item (JBX884, BT-2026-207)~~ → Corrigé (2026-11-03)
  - Symptôme: BT sauvegardé en brouillon, non signé, ligne présente dans `work_order_materials` (vérifié en SQL), mais la fiche Inventaire affiche « Réservé −0 ».
  - Cause: `app/api/inventory/reservations/route.js` était une route `GET()` sans paramètre et sans `export const dynamic = 'force-dynamic'` → **cache statique Next.js 14**: la réponse était calculée une fois au déploiement Vercel et servie telle quelle jusqu'au déploiement suivant. Les chiffres étaient justes juste après chaque déploiement, puis dérivaient en silence.
  - Correctif: `reservations/route.js` v1.2.0 — `force-dynamic` + `no-store`, erreurs Supabase vérifiées (plus de « succès » vide), lecture paginée par 1000, `?code=XXX` pour diagnostiquer sans SQL. Même directive ajoutée à `products/groups` v1.1.0, `send-daily-report` v1.1.0, `send-weekly-report` v1.1.0. Voir la règle « Routes API GET » (Standards de Code). Aucune migration requise.
- ~~Achat en USD: le prix US (ex. 377 $ US, GS23-53P0) enregistré comme coûtant CAD dans l'inventaire~~ → Corrigé (2026-10-02)
  - Symptôme: produit acheté en USD dans un AF; à la vente (facture, BT…), le coûtant affiché était le montant US non converti.
  - Cause: dans le tableau de l'AF, taper le prix dans la case « $ CAD » puis appuyer sur la bascule « USD » fait perdre le focus au champ AVANT la bascule → `handlePriceBlur` ouvrait la fenêtre « Mise à jour prix inventaire » avec le montant tapé comme coûtant **CAD**, qui était écrit dans la fiche produit (régression liée à la bascule CAD | USD du 2026-09-08). La fenêtre n'indiquait aucune devise.
  - Correctif: `SupplierPurchaseHooks.js` v1.2.0 — vérification du prix différée (250 ms) sur les valeurs à jour et **annulée si la devise de la ligne a changé**; lignes « Créer l'AF » (À Commander) démarrent en USD si la fiche est en USD; produit non-inventaire créé en USD garde sa devise sur la ligne. `SupplierPurchaseForms.js` v1.10.0 — fenêtre « Mise à jour prix inventaire » en « $ CAD » + rappel « = X $ US converti en CAD ».
  - Réparation des données: Inventaire → fiche du produit → Prix coûtant → bascule **USD** → saisir le prix US (377) → le CAD est recalculé et enregistré. Aucune migration requise.
- ~~AF: le PDF affiche toujours le contact principal même si un autre destinataire est coché~~ → Corrigé (2026-09-23)
  - Symptôme: contact #2 seul coché → courriel envoyé au #2, mais le PDF indiquait « Contact: » + « Email: » du contact principal.
  - Correctif: `SupplierPurchaseForms.js` v1.8.1 — le PDF (Imprimer + Envoyer au fournisseur) reçoit un fournisseur dont nom/courriel/tél. sont ceux du contact coché; plusieurs cochés → le 1er dans l'ordre (principal, #2, #3) prime; aucun coché → principal. Aucune migration requise.
- ~~Backup quotidien: échec « exit code 28 » (21 sept.), BA jamais sauvegardés, tables coupées à 1000 lignes~~ → Corrigé (2026-09-21)
  - Symptôme: workflow « Backup Quotidien Supabase » #297 puis #298 en échec (curl abandonne après 5 min sans réponse), aucun courriel de backup, app et tableau de bord Supabase en « connection timeout » (instance gratuite saturée, revenue d'elle-même ~30 min plus tard).
  - Trous silencieux dans TOUS les backups « réussis » depuis au moins le 26 juillet: (1) `purchase_orders` (BA clients) à **0 enregistrements** — la colonne `files` (PDF joints en base64, jusqu'à 10 Mo) faisait expirer le `select *` (« canceling statement due to statement timeout »), et les 2 essais lourds par jour pesaient sur la mémoire de l'instance; (2) `products`, `work_order_materials`, `inventory_movements` à **exactement 1000 lignes** — plafond « max rows » de Supabase, jamais paginé. Le workflow affichait quand même « succès ».
  - Correctif: `app/api/cron/backup/route.ts` v3.0.0 — lecture paginée (1000/page, compte exact vérifié), `EXCLUDED_COLUMNS` (`purchase_orders.files`), 3 tables à la fois, `maxDuration = 300`, sujet « ⚠️ INCOMPLET » + HTTP 500 si une table manque. `.github/workflows/weekly-backup.yml` — délai curl 420 s, durée affichée, vérifie `"success":true`.
  - Non couvert: les PDF joints aux BA ne sont pas dans le backup (à migrer vers Supabase Storage). Aucune migration requise.
- ~~BCC: le contact #3 et les adresses supplémentaires du dossier client n'apparaissent pas dans les destinataires~~ → Corrigé (2026-09-14)
  - Symptôme: 3 contacts + admin au dossier, mais la fenêtre BCC ne proposait que Principal / #2 / Administration (contact #3 et `additional_emails` jamais branchés).
  - Correctif: `BCCConfirmationModal.js` v1.7.0 — liste complète alignée sur l'état de compte (Principal, #2, #3, Administration, Facturation, adresses supplémentaires, courriel du BA). Même correction dans l'éditeur de facture (`InvoiceEditor.js` v2.12.0 + `app/api/invoices/[id]/route.js` v1.2.0). Aucune migration requise.
  - **Reste:** BT (`WorkOrderForm.js`) et BL (`DeliveryNoteForm.js`) ne proposent toujours que Principal / Secondaire / Administration à l'envoi.
- ~~Facturation: la bande « Facture sauvegardée » fait sauter la liste « À facturer » → tap manqué sur « Créer facture »~~ → Corrigé (2026-09-14)
  - Symptôme: la bande verte poussait la liste vers le bas; à sa disparition (4 s), la liste remontait et le tap tombait sur la mauvaise ligne. Même bande dans l'État de compte et les Rapports compta.
  - Correctif: `components/Toast.js` (nouveau) — message flottant fixé au bas de l'écran (portail, z-[90]), donc aucun décalage de la page; fermeture auto 3 s (succès) / 7 s (erreur), au tap ou via X. Utilisé par `InvoiceManager.js` v2.6.0, `ClientStatementView.js` v1.9.0, `AccountingReports.js` v1.1.0. Animation `toast-in` dans `tailwind.config.js`. Aucune migration requise.
- ~~« Erreur création facture » en boucle (voyant BD vert) — numéro de facture en double~~ → Corrigé (2026-09-14)
  - Symptôme: toute nouvelle facture (ex. BL-2609-006) refusée avec « Erreur création facture », base saine.
  - Cause: la facture 23073 avait été créée pendant le raté de la base, mais l'incrément de `settings.invoice_next_number` avait échoué en silence → le compteur proposait encore 23073 → violation `UNIQUE(invoice_number)` → insertion refusée. Le détail (`duplicate key`) n'était pas affiché à l'écran.
  - Correctif: `app/api/invoices/route.js` v1.3.0 — numéro attribué = max(compteur des paramètres, plus grand numéro déjà émis + 1); sur un doublon malgré tout (code 23505), une nouvelle tentative avec le numéro suivant; compteur réaligné (`nextNumber + 1`). `components/invoices/InvoiceEditor.js` v2.11.3 — le détail serveur est affiché dans le message d'erreur.
  - Aucune migration, aucune correction manuelle: la prochaine facture prend 23074 automatiquement.
- ~~BL facturée (23073) mais toujours dans « À facturer » (BL-2609-005)~~ → Corrigé (2026-09-14)
  - Symptôme: la facture existe et est envoyée, mais le BL garde `invoice_id NULL` → bouton « Créer facture » encore affiché (le garde 409 « une facture existe déjà » empêchait toutefois un doublon).
  - Cause: `POST /api/invoices` écrivait le lien `invoice_id` sur le BT/BL (et l'incrément de `settings.invoice_next_number`) **sans vérifier l'erreur** → raté passager de Supabase = lien perdu en silence.
  - Correctif: `app/api/invoices/route.js` v1.2.0 — lien + compteur vérifiés (`.select`) et retentés 2×; sinon `link_updated:false` / `number_incremented:false` + `warning`. `app/api/invoices/relink/route.js` (nouveau) — GET aperçu / POST répare tous les documents dont la facture existe mais `invoice_id` est NULL (ne touche jamais un lien existant ni `-1` Acomba). `components/invoices/InvoiceManager.js` v2.5.0 — appelle la réparation automatiquement avant de charger « À facturer » (message vert si quelque chose a été réparé). `components/invoices/InvoiceEditor.js` v2.11.2 — `alert` du warning à la création.
  - Sans passer par la base: ouvrir l'onglet « À facturer » après déploiement suffit. Aucune migration requise.
- ~~Base de données lente/indisponible: 500 en cascade, BT « disparus » de « À facturer », facture reçue par courriel mais affichée non envoyée~~ → Corrigé (2026-09-14)
  - Symptôme (14 sept. matin): plusieurs routes sans lien (`/api/notes`, `/api/work-orders`, `/api/items-to-order`) en 500 simultanément → cause serveur (Supabase lent/indisponible), pas l'appareil. Effets: (1) l'onglet « À facturer » ignorait silencieusement un `res.ok` faux → liste vide sans message, « revenue » 2-3 min plus tard; (2) `send-email` facture envoyait le courriel via Resend puis faisait l'`update` du statut **sans vérifier l'erreur** → courriel reçu (client + bureau) mais facture toujours « brouillon », réponse « envoyée » → risque de renvoi en double.
  - Correctif: `app/api/health/route.js` (nouveau, ping `settings` chronométré, `ok`/`slow` > 1,5 s/`down` avec délai 8 s) + `components/DbStatusBadge.js` (nouveau, voyant dans `Navigation.js` v2.3.0: poll 60 s, retour en avant-plan, tap = revérifier + détail). `app/api/invoices/[id]/send-email/route.js` v1.7.0 — `update` vérifié (`.select`) et retenté 2×; sinon `success:true` + `status_updated:false` + `warning` « NE PAS renvoyer ». `components/invoices/InvoiceManager.js` v2.4.0 — message explicite quand BT/BL/factures répondent en erreur (liste conservée), avertissement rouge à l'envoi/impression. `components/invoices/InvoiceEditor.js` v2.11.1 — `alert` du même avertissement.
  - Consigne d'usage: si le voyant BD est orange/rouge, attendre qu'il soit vert avant de refaire une action (paiement, envoi de facture), puis « Actualiser ». Aucune migration requise.
- ~~État de compte: paiement enregistré en double après une erreur « Facture … » (client en crédit du montant de la facture)~~ → Corrigé (2026-09-14)
  - Symptôme (Fabrication SBL, 14 sept.): saisie d'un paiement daté du 20 août → erreur affichée; nouvelle saisie datée du 1er août → « OK », mais le client se retrouve avec un **crédit** égal au montant de la facture (−114,61 $). La date n'y est pour rien: le 1er appel a **bel et bien inséré** le paiement, puis a échoué juste après (raté passager de Supabase dans `recomputeInvoiceStatus`, dont le message est « Facture introuvable pour recalcul du paiement »). L'écran ne se rechargeait pas après une erreur → la facture restait affichée « impayée », toujours cochée → 2e saisie = 2e ligne `invoice_payments` → `amount_paid` = 2 × total → solde négatif.
  - Causes: (1) `POST /api/invoice-payments` non atomique (insertion puis recalcul, sans compensation); (2) aucun garde-fou contre un paiement supérieur au solde restant; (3) `ClientStatementView` ne rechargeait pas l'état de compte après une erreur.
  - Correctif: `app/api/invoice-payments/route.js` v1.3.0 — solde restant calculé depuis les **lignes de paiement** (fiable même si `amount_paid` n'a pas été recalculé), refus **409** « déjà réglée » et **400** « dépasse le solde restant »; recalcul en 2 tentatives puis **retrait de la ligne insérée** si ça échoue encore (l'erreur dit alors vraiment « aucun paiement enregistré »); détail DB renvoyé dans `details`. `lib/services/invoice-payments.js` v1.2.0 — `loadInvoiceBalance()` + `sumCredited()`, lecture via `maybeSingle`. `components/invoices/ClientStatementView.js` v1.8.0 — rechargement de l'état de compte **après une erreur**, message avec détail serveur, refus local d'un montant > solde.
  - Réparation des données: dans l'état de compte du client, la facture surpayée liste ses 2 paiements → supprimer celui en trop (icône poubelle) → `amount_paid` recalculé, solde 0. Aucune migration requise.
- ~~Factures de crédit (négatives) absentes de l'état de compte~~ → Corrigé (2026-09-02)
  - Symptôme: une facture négative (avoir au client, ex. 23044 / BL-2607-007 à −1 379,71 $) n'apparaissait nulle part dans l'état de compte et ne réduisait pas le solde. Le relevé réclamait 2 511,94 $ au lieu de 1 132,23 $.
  - Cause: `statement-data.js` écartait toute facture au solde non strictement positif (`if (balance <= EPSILON) continue;`) — test pensé pour les factures réglées, qui éliminait aussi les crédits. Même filtre dans `app/api/statements/route.js` (`isOpen = balance > EPSILON`).
  - Correctif: un crédit est une ligne **ouverte** tant qu'il n'est pas remboursé/appliqué; il figure au relevé et réduit le solde. Ni retard ni intérêts sur un crédit (tranche « Courant »), et aucun intérêt facturé si le solde net est nul ou créditeur. Un crédit se règle par un « paiement » de montant **négatif** (remboursement ou application), ce qui le retire du relevé.
  - Fichiers: `lib/services/statement-data.js` v1.2.0, `app/api/statements/route.js` v1.1.0, `lib/services/invoice-payments.js` v1.1.0, `app/api/invoice-payments/route.js` v1.2.0, `app/api/statements/[clientId]/send-email/route.js` v1.5.0, `components/invoices/ClientStatementView.js` v1.7.0, `components/invoices/StatementManager.js` v1.1.0. Aucune migration requise.
- ~~Prix vendant modifié dans une Soumission: aucun effet sur l'Inventaire ni sur « Hist. Prix »~~ → Corrigé (2026-08-27)
  - Symptôme: changer le vendant (ou le coûtant) d'un article dans le modal « Modifier l'article » d'une soumission ne changeait que la ligne de la soumission. L'inventaire gardait l'ancien prix et l'onglet « Hist. Prix » restait muet.
  - Cause: `SoumissionsManager` n'écrivait jamais dans `products`/`non_inventory_items` — les prix n'existaient que dans le JSON `submissions.items`.
  - Correctif: case « Mettre à jour la fiche inventaire » (cochée par défaut) dans le modal; l'écriture passe par `buildPriceShiftUpdates()` (décalage `_1st/_2nd/_3rd` + dates), donc l'historique est alimenté comme depuis l'Inventaire ou un AF. Décocher = prix valable seulement pour cette soumission.
  - Autres modules vérifiés: Inventaire (`InventoryManager.saveChanges`), AF (`SupplierPurchaseHooks.updateInventoryPrice`), réceptions AF/directe — tous passent déjà par `buildPriceShiftUpdates`. BT/BL et Facturation modifient volontairement le prix **de la ligne du document** (prix client pour ce travail), pas la fiche inventaire.
  - Fichiers: `components/SoumissionsManager.js` v2.3.0. Aucune migration requise.
- ~~Réception directe / Ajustement: l'inventaire n'était pas mis à jour~~ → Corrigé (2026-08-07)
  - Symptôme: après un Ajustement (ou une Réception directe) dans la page Achat, le stock « En main » ne changeait pas, alors que l'écran affichait « Enregistré ».
  - Cause: dans `handleSaveReceipt` (DirectReceiptModal), l'échec de la mise à jour de `stock_qty` était **avalé silencieusement** (aucun contrôle d'erreur sur l'`update`, ni vérification qu'une ligne avait été modifiée). De plus, la table cible (`products` vs `non_inventory_items`) était choisie via le drapeau `is_non_inventory` **non fiable** sur d'anciennes lignes → `.single()` échouait → item ignoré sans message.
  - Correctif: (1) sélection fiable de la table via `_source` fourni par l'API de recherche (repli sur l'autre table); (2) `.select()` après l'`update` pour **confirmer** qu'une ligne a bien changé; (3) remontée explicite des échecs à l'utilisateur (« Stock NON mis à jour pour: … »); (4) le mouvement d'inventaire n'est enregistré **qu'après** confirmation du changement de stock (plus de mouvements orphelins); (5) `stock_qty` écrit en nombre.
  - Fichiers: `components/DirectReceiptModal.js` v1.6.0. Aucune migration requise.
  - Note: si l'utilisateur voit désormais « aucune ligne modifiée », c'est une RLS `products` qui bloque l'écriture côté navigateur → à basculer côté serveur (supabaseAdmin).
- ~~Inventaire: « En commande » reste à +0 après avoir passé un AF~~ → Corrigé (2026-08-07)
  - Symptôme: après avoir commandé un item (ex. D71PP, 4 unités) sans l'avoir reçu, l'inventaire affichait « +0 cmd » au lieu de « +4 cmd ». (À noter: « En main » ne change PAS à la commande — commander chez un fournisseur ne retire rien du stock physique; c'est le « +4 en commande » qui manquait.)
  - Cause: `GET /api/inventory/reservations` ne comptait que les AF `ordered`/`partial`. Or un AF fraîchement créé/envoyé reste `draft`, et le statut littéralement libellé « En commande » (`in_order`) n'était même pas compté.
  - Correctif: (1) la requête « En commande » inclut désormais `in_order` + `ordered` + `partial`; (2) « Imprimer et envoyer au fournisseur » fait passer un AF `draft` → `ordered` (commande placée), donc il compte immédiatement en « En commande ».
  - Fichiers: `app/api/inventory/reservations/route.js` v1.1.0, `components/SupplierPurchaseHooks.js` (`savePurchaseOnly(statusOverride)`), `components/SupplierPurchaseForms.js` (`imprimerEtEnvoyerFournisseur` bump draft→ordered). Aucune migration requise.
- ~~Changement de prix (coûtant/vendant) à la commande d'un AF: historique de prix vide + aucune date~~ → Corrigé (2026-08-07)
  - Symptôme: en modifiant le coûtant/vendant dans le formulaire AF (modal « mise à jour prix inventaire »), l'onglet « Hist. Prix » restait vide (« Aucun historique ») et aucune date de changement n'apparaissait.
  - Cause: `updateInventoryPrice` (SupplierPurchaseHooks) écrasait `cost_price`/`selling_price` directement, sans passer par `buildPriceShiftUpdates` — l'ancien prix n'était donc jamais décalé dans `_1st/_2nd/_3rd`. De plus, aucune colonne de date n'existait.
  - Correctif: `updateInventoryPrice` recharge le produit courant et applique `buildPriceShiftUpdates` (décalage historique + horodatage). `priceShift.js` v1.1.0 renseigne `price_updated_at` dès qu'un prix change. La date s'affiche dans « Hist. Prix ». S'applique aussi automatiquement aux réceptions (AF/directe) et à l'édition inventaire, qui utilisaient déjà `buildPriceShiftUpdates`.
  - Fichiers: `lib/utils/priceShift.js` v1.1.0, `components/SupplierPurchaseHooks.js` (`updateInventoryPrice` + import), `components/InventoryManager.js` v3.11.0 (affichage date), `supabase/migrations/20260807_add_price_updated_at.sql`. **Reste:** exécuter la migration SQL `20260807_add_price_updated_at.sql` dans Supabase Dashboard.
  - **Amélioration (2026-08-07):** dates par niveau d'historique + « En commande » de référence
    - `priceShift.js` v1.2.0 — décale aussi `price_updated_at_1st/2nd/3rd` en parallèle des prix. `InventoryManager.js` v3.12.0 — affiche la date de chaque prix précédent (n-1/n-2/n-3) dans « Hist. Prix ». Selects mis à jour (SupplierPurchaseHooks, DirectReceiptModal, SupplierReceiptModal) pour inclure les colonnes de dates.
    - `DirectReceiptModal.js` v1.7.0 — affiche la quantité « En commande » (AF) par article (réf. via `/api/inventory/reservations`) dans le cadre « Articles à ajuster/réceptionner ».
    - `supabase/migrations/20260807b_add_price_updated_at_history.sql`. **Reste:** exécuter cette migration SQL dans Supabase Dashboard.
- ~~Items « À Commander » non retirés de la liste après création de l'AF~~ → Corrigé (2026-08-06)
  - Symptôme: après avoir passé la commande (« Créer l'AF » puis envoi au fournisseur), les produits restaient dans l'onglet « À commander » au lieu de passer en « Commandés ». Le marquage `ordered` reposait uniquement sur les `id` transmis via `sessionStorage` (`pendingToOrderIds`), et l'appel `fetch` avalait silencieusement toute erreur d'API (aucun contrôle de `res.ok`).
  - Correctif (robuste, demandé par Martin): le marquage s'appuie désormais **aussi** sur le `product_code` des articles de l'AF, donc un AF créé **manuellement** (sans le bouton « Créer l'AF ») vide également la liste. La correspondance par code n'est active qu'en **création** d'AF (pas en édition) pour ne pas vider la liste par erreur.
  - Fichiers: `app/api/items-to-order/mark-ordered/route.js` v1.1.0 (matching id + product_code, ne touche que les items `pending`), `components/SupplierPurchaseHooks.js` (`markPrefillItemsOrdered` → `markOrderedForPurchase`, vérifie `res.ok`/`success`, envoie les codes produits). Aucune migration requise.
  - **Récidive corrigée (2026-08-11):** malgré le correctif ci-dessus, des items restaient encore dans « À Commander » après « Créer l'AF » + envoi au fournisseur, **sans aucun message**. Trois fragilités restantes dans `markOrderedForPurchase`:
    1. **Échec avalé** — sur échec du `fetch`/de la route, seulement `console.error`, aucune alerte (invisible sur tablette).
    2. **Perte des ids sur échec** — le `finally { setPendingToOrderIds([]) }` effaçait la provenance **même en cas d'échec**; donc si l'utilisateur faisait « Imprimer » (1er save qui échoue) puis « Envoyer » (2e save `isNew=false`, code-match désactivé, ids déjà vidés) → plus rien n'était marqué. Orphelin définitif.
    3. **Aucune nouvelle tentative** — un seul essai, pas de retry sur échec transitoire.
  - Correctif: `markOrderedForPurchase` fait jusqu'à **3 tentatives**; les ids de provenance ne sont effacés **que sur succès confirmé** (une nouvelle sauvegarde peut réessayer); le code-match s'active aussi quand une provenance « Créer l'AF » reste non marquée (`isNew || pendingToOrderIds.length > 0`); un échec persistant **alerte l'utilisateur** (fin de la disparition silencieuse). `resetForm` vide aussi `pendingToOrderIds` (pas de fuite entre sessions AF).
  - Fichiers: `components/SupplierPurchaseHooks.js` (`markOrderedForPurchase` + `resetForm`). Aucune migration requise.
  - **Cause serveur identifiée (2026-08-11):** avec le feedback ci-dessus activé, l'alerte a confirmé que l'appel `POST /api/items-to-order/mark-ordered` échouait réellement côté serveur (l'`UPDATE` groupé était rejeté). Le coupable le plus probable : la colonne `items_to_order.supplier_purchase_id` est déclarée `BIGINT` alors que `supplier_purchases.id` est un `UUID` → l'écriture de `supplier_purchase_id` faisait échouer **tout** l'`UPDATE` (donc même le passage `status='ordered'`), ce qui laissait l'item dans la liste.
  - Correctif (route `mark-ordered` v1.2.0, résilient + diagnostic):
    1. **Étape 1 (critique)** — `UPDATE status='ordered' + ordered_at + updated_at + supplier_purchase_number` (colonnes 100 % sûres : `supplier_purchase_number` est TEXT et c'est la seule valeur affichée dans « Commandés »). C'est CE marquage qui retire l'item — il ne peut plus être bloqué par une colonne à risque.
    2. **Étape 2 (best-effort)** — `UPDATE supplier_purchase_id` séparé ; s'il échoue (conflit de type BIGINT/UUID), on journalise sans bloquer : l'item est déjà retiré et son N° d'AF déjà stocké.
    3. Le **vrai message Postgres** est renvoyé au client et affiché dans l'alerte (`Détail: …`) — fin des échecs opaques.
  - Fichiers: `app/api/items-to-order/mark-ordered/route.js` v1.2.0, `components/SupplierPurchaseHooks.js` (alerte enrichie du détail). Aucune migration requise pour le retrait des items.
  - **Type confirmé (2026-08-12):** `information_schema` confirme `items_to_order.supplier_purchase_id` = `bigint` (int8) et `supplier_purchases.id` = `uuid` → conflit exact. Migration `20260812_fix_items_to_order_supplier_purchase_id_type.sql` créée: `ALTER COLUMN supplier_purchase_id TYPE uuid USING NULL::uuid` (toutes les valeurs étaient NULL, les écritures bigint échouaient). Ré-active le lien AF cliquable dans la vue « Commandés ». **Reste:** exécuter cette migration dans Supabase Dashboard (optionnelle — non requise pour le retrait des items).
- ~~BT sans total (0h) sur le PDF client quand le chrono n'est pas arrêté~~ → Corrigé (2026-07-15)
  - Symptôme: session non arrêtée (chrono oublié) → à la signature, le PDF affichait les heures travaillées (ex. `08:22-11:35`) mais le total tombait à `0h` (par ligne + grand total), car la session était enregistrée avec une heure de fin mais `total_hours: 0`. Le rattrapage à la signature (`complete-signature`, auto-terminaison des sessions `in_progress`) ne couvrait pas tous les cas.
  - Correctif à la source: `WorkOrderForm.js` v1.5.0 — la présentation client (« Présenter au client » → `ready_for_signature`) est **bloquée** tant que le chronomètre tourne (`trackerIsWorking`). L'utilisateur doit appuyer sur « Terminer » d'abord (fige l'heure de fin, calcule le total, permet de vérifier les cases Retour/Transport). Aucune migration requise.
- ~~Pull-to-refresh natif perd les données en cours (BT/BL/Facture) sur mobile/tablette~~ → Corrigé (2026-06-22)
  - `components/DisablePullToRefresh.js` (nouveau) — Composant qui applique `overscroll-behavior-y: contain` sur `<html>`/`<body>` **uniquement** pendant qu'un formulaire de saisie est monté, puis restaure la valeur au démontage. Monté dans `WorkOrderForm.js` (v1.4.0), `DeliveryNoteForm.js` (v3.4.0) et `InvoiceEditor.js` (v2.8.0).
  - **Ciblé volontairement** : le pull-to-refresh reste actif sur les pages de liste (BT/BL) où il sert à voir un document punché depuis un autre appareil. Une règle globale `html, body` casserait ce besoin.
  - `app/bons-travail/page.js` (v2.6.0) — En complément, la liste se rafraîchit automatiquement au retour en avant-plan (`visibilitychange`/`focus`), donc un BT/BL créé sur un autre appareil apparaît sans pull-to-refresh manuel. Aucune migration requise.
- ~~« numeric field overflow » en sauvegardant un BT avec beaucoup de sessions~~ → Corrigé (2026-06-15)
  - `work_orders.total_hours` était en `numeric(4,2)` (max 99,99 h). Sur un BT à nombreuses sessions, le cumul des heures dépassait 100 h → erreur PostgreSQL au moment de sauvegarder (constaté sur BT-2026-084, ~16 sessions). Ce n'est PAS une limite du nombre de sessions, mais un plafond d'heures cumulées.
  - `supabase/migrations/20260615_widen_work_order_total_hours.sql` — Élargit `total_hours` en `numeric(7,2)` (max 99 999,99 h). Expansion sûre, aucune perte de données.
  - **Migration SQL à exécuter manuellement dans Supabase Dashboard** (sinon le BT-2026-084 reste bloqué)
- ~~Bouton "Acomba" (mark-external) sans effet — FK invoice_id bloquait l'UPDATE silencieusement~~ → Corrigé (2026-05-19)
  - `supabase/migrations/20260519_drop_invoice_id_fk.sql` — Retire la contrainte FK sur `work_orders.invoice_id` et `delivery_notes.invoice_id` pour autoriser la valeur sentinelle `-1` (facturé externement Acomba). Aucun CASCADE défini, retrait sans impact en cascade.
  - `app/api/invoices/mark-external/route.js` v1.1.0 — Remonte les erreurs DB au client (retourne `success: false` au lieu de masquer l'échec)
  - **Migration SQL à exécuter manuellement dans Supabase Dashboard**
- ~~Code dupliqué dans `email-service.js` (formatQuebecDateTime)~~ → Corrigé (2026-02-07)
- ~~Champs redondants non synchronisés (client_name + client_id)~~ → Sync automatique ajoutée (2026-02-07)
- ~~Bug `COMPANY_EMAIL` dans send-inventory-report~~ → Corrigé (2026-02-07)
- ~~Code mort dans work-orders GET (double return)~~ → Supprimé (2026-02-07)
- ~~Statut BL reste 'signed' au lieu de 'sent' après envoi email~~ → Corrigé (2026-02-17, PR #51)
- ~~Caractères Unicode échappés dans DirectReceiptModal~~ → Corrigé (2026-02-18)
- ~~Double-compte "Réservé (BT/BL/Soum.)" dans l'inventaire après signature~~ → Corrigé (2026-04-21, branche `claude/fix-inventory-shipment-sync-cI0hb`)
  - `InventoryManager.js` v3.6.0 — BT réservé: `draft` + `ready_for_signature`; BL réservé: `draft` + `ready_for_signature`; soumissions retirées du calcul
  - Raison: inventaire décrémenté à la signature (`complete-signature` v1.2.0+), donc les statuts `signed`/`pending_send` ne doivent plus compter en "Réservé"
  - Labels UI mis à jour: "Réservé (BT/BL non signés)" au lieu de "Réservé (BT/BL/Soum.)"
  - v3.7.0 (2026-04-21) — Outils de diagnostic ajoutés:
    - Bouton "Voir détail" dans modal édition → popup listant les BT/BL qui réservent l'item (N°, statut, client, qté)
    - Bouton "Avec réservé" dans barre d'outils → charge uniquement les items avec réservations actives
  - v3.7.1 (2026-04-21) — Fix: ajout statut `ready_for_signature` pour BT (un BT ouvert via URL publique passe de draft → ready_for_signature, doit rester compté en réservé jusqu'à signature)
  - v3.7.2 (2026-04-21) — Fix: fallback sur `product_code` quand `product_id` est NULL. WorkOrderForm normalise product_id à NULL si ce n'est ni UUID ni number (voir WorkOrderForm.js:1135-1159). Les SKU texte ("CI71") sont alors stockés uniquement dans product_code. Le calcul "Réservé" utilise maintenant `product_id || product_code` pour BT et BL
  - v3.8.0 (2026-04-21) — Calcul déplacé côté serveur: nouveau endpoint `GET /api/inventory/reservations` (supabaseAdmin bypass RLS). Raison: la table `work_order_materials` a une RLS SELECT qui bloque les lectures client-side (confirmé via logs: 0 matériaux retournés pour 12 BTs draft existants)
- ~~Décrément d'inventaire manquant sur BT signés (product_id NULL)~~ → Corrigé (2026-04-21)
  - Les BT signés avec des SKU texte (ex: "CI71") ne décrémentaient PAS le stock ni ne créaient de mouvement `inventory_movements`
  - Cause: `WorkOrderForm.js:1135-1159` normalise `product_id` à NULL pour les codes non-UUID/non-number si `findExistingProduct` échoue. Les routes `complete-signature` et `send-email` faisaient `if (!material.product_id) continue` → matériau skippé silencieusement
  - Fix: fallback `pid = material.product_id || material.product_code` dans les 4 routes + script de rattrapage
  - Fichiers: `app/api/work-orders/[id]/complete-signature/route.js` v1.4.0, `app/api/work-orders/[id]/send-email/route.js` v1.2.0, `app/api/delivery-notes/[id]/complete-signature/route.js` v1.6.0, `app/api/delivery-notes/[id]/send-email/route.js` v1.3.0, `app/api/admin/backfill-movements/route.js` v1.1.0 (+ décrémente aussi stock_qty)

### Session 22 avril 2026 — Refonte complète des mouvements d'inventaire BT/BL
**Branche** : `claude/fix-inventory-shipment-sync-cI0hb`

**Contexte** : Martin a constaté que des items signés dans des BT apparaissaient encore en "Réservé" et que le stock ne se décrémentait pas après signature de BT (les BL fonctionnaient). Investigation a révélé une cascade de 4 bugs liés.

**Bugs identifiés et corrigés (par ordre de découverte)** :

1. **Double-compte "Réservé"** — Statuts `signed`/`pending_send` étaient comptés en réservé alors que le stock était déjà sorti depuis `complete-signature` v1.2.0 (13 avril). Fix : filtrer par statut `draft` + `ready_for_signature` uniquement, et retirer les soumissions du calcul.

2. **BT en `ready_for_signature` non comptés** — Quand un BT est ouvert via URL publique, son statut passe automatiquement de `draft` à `ready_for_signature` (voir `app/api/work-orders/[id]/public/route.js:64`). Le filtre initial ne prenait que `draft`. Ajouté.

3. **RLS bloquait `work_order_materials` côté client** — La table avait RLS activée sans policy SELECT, contrairement à `delivery_note_materials` qui en a une (migration `20260212_create_delivery_notes.sql:121`). Confirmé via logs : 12 BTs draft retournés, 0 matériaux. Fix : déplacé tout le calcul vers `/api/inventory/reservations` qui utilise `supabaseAdmin` (bypass RLS).

4. **BT signés ne décrémentaient pas le stock** (LE plus impactant) — `WorkOrderForm.js:1135-1159` normalise `material.product_id` à NULL pour les SKU texte (ex: "CI71") qui ne sont ni UUID ni number et que `findExistingProduct` ne trouve pas dans le cache. Le SKU est alors stocké uniquement dans `product_code`. Les 4 endpoints de déduction faisaient `if (!material.product_id) continue` → matériau skippé. Fix : fallback `pid = material.product_id || material.product_code` partout.

**Outils de diagnostic ajoutés** (InventoryManager v3.7.0+) :
- Bouton **"Voir détail"** à côté de "Réservé" dans le modal édition → popup listant les BT/BL qui réservent (N°, statut, client, qté)
- Bouton **"Avec réservé"** dans la barre d'outils → charge uniquement les items avec réservations actives

**Rattrapage des données historiques** (exécuté le 22 avril 2026) :
- Endpoint `/api/admin/backfill-movements?dryrun=false` (auth `Bearer $CRON_SECRET`)
- 50 BT rattrapés → 166 mouvements créés
- 5 BL rattrapés → 7 mouvements créés
- `products.stock_qty` décrémenté en conséquence
- Anti-doublon vérifié post-exécution (86 BT + 20 BL protégés via `inventory_movements.reference_number`)

**Cas limites résiduels (rares mais possibles)** :
- Matériau créé sans `product_id` ET sans `product_code` (les deux NULL) → skippé silencieusement, pas de décrément
- Produit supprimé après création du BT → mouvement créé mais `stock_qty` non mis à jour (la ligne n'existe plus dans `products`)
- **Root cause non résolue** : `WorkOrderForm.js:1135-1159` continue de mettre `product_id` à NULL pour les SKU texte non résolus. À nettoyer un jour pour éliminer la dépendance au fallback `product_code`.

**Architecture cible long terme (optionnel)** :
- Corriger `WorkOrderForm.js` pour qu'il garde le SKU dans `product_id` directement (comme le fait `DeliveryNoteForm`)
- Ajouter une RLS SELECT policy sur `work_order_materials` (rendrait l'API serveur optionnelle)

### Backup/Restauration
- `/api/admin/restore` existe mais jamais testé
- Backup quotidien par email fonctionne (`app/api/cron/backup/route.ts`, workflow GitHub `weekly-backup.yml`)
- ⚠️ La liste des tables sauvegardées est **manuelle** : voir la règle **« Backup base de données (OBLIGATOIRE) »**
  (Standards de Code) — toute nouvelle table DOIT être ajoutée au tableau `tables` de `route.ts`.
- Backup v2.0.0 (2026-07-16) : ajout de `products`, `inventory_movements`, `delivery_notes`,
  `delivery_note_materials`, `invoices`, `invoice_payments`, `notes`, `settings`, `supplier_purchase_receipts`
  (9 tables qui manquaient) + tri résilient pour les tables sans `created_at`.
- Backup v3.0.0 (2026-09-21) : pagination (fin de la coupure à 1000 lignes), exclusion de
  `purchase_orders.files` (PDF base64 → BA absents du backup pendant 2 mois), contrôle d'intégrité,
  échec explicite (courriel « INCOMPLET » + workflow rouge). Les PDF joints aux BA ne sont PAS
  sauvegardés : à migrer vers Supabase Storage (`PurchaseOrderModal.js` stocke encore en base64).

---

## Patterns de Code Fréquents

**RÈGLE ABSOLUE — imports en chemin RELATIF:** ce projet n'a **aucun alias `@/`** (pas de `paths` dans
`tsconfig.json`, pas de `jsconfig.json`). Un `import ... from '@/lib/...'` casse le build Vercel
(« Module not found », déploiements en erreur du 4 au 5 déc. 2026). Toujours écrire `../../lib/...`.
**Avant de pousser:** `npm ci && npx next build` doit passer (esbuild seul ne voit pas un import introuvable).

### Lecture Supabase (client)
```javascript
import { supabase } from '../lib/supabase';   // chemin relatif selon le fichier

const { data, error } = await supabase
  .from('table_name')
  .select('*')
  .eq('field', value);
```

### Lecture Supabase (server avec admin)
```javascript
import { supabaseAdmin } from '../../../lib/supabaseAdmin';   // chemin relatif selon le fichier

const { data, error } = await supabaseAdmin
  .from('table_name')
  .select('*');
```

### Envoi email avec PDF
```javascript
const { WorkOrderEmailService } = require('../../../../lib/services/email-service');

const emailService = new WorkOrderEmailService();
await emailService.sendWorkOrderEmail(workOrder, { clientEmail: emails });
```

---

## Structure d'un BT Complet (référence)

```javascript
{
  id: 123,
  bt_number: "BT-2501-001",
  client_id: 1,
  client: {
    name: "Nom Client",
    address: "123 Rue...",
    email: "client@email.com",
    email_admin: "admin@email.com",
    travel_minutes: 30
  },
  linked_po_id: 456,
  linked_po: { po_number: "PO-2024-001" },
  work_date: "2025-01-15",
  time_entries: [
    {
      date: "2025-01-15",
      start_time: "08:00",
      end_time: "12:00",
      pause_minutes: 15,
      total_hours: 3.75,
      include_travel: true,
      include_transport_fee: false
    }
  ],
  total_hours: 3.75,
  work_description: "Description du travail effectué",
  materials: [
    {
      product_id: "PROD-001",
      code: "PROD-001",
      description: "Description produit",
      quantity: 2,
      unit: "UN",
      unit_price: 50.00,
      show_price: true,
      notes: "Note optionnelle"
    }
  ],
  status: "completed",
  is_prix_jobe: false,
  recipient_emails: ["client@email.com"],
  signature_data: "data:image/png;base64,...",
  signature_timestamp: "2025-01-15T16:30:00Z",
  client_signature_name: "Jean Tremblay"
}
```

---

## Structure d'un BL Complet (référence)

```javascript
{
  id: 456,
  bl_number: "BL-2602-001",
  client_id: 1,
  client_name: "Nom Client",
  client: {
    name: "Nom Client",
    address: "123 Rue...",
    email: "client@email.com",
    email_admin: "admin@email.com"
  },
  linked_po_id: 789,
  linked_po: { po_number: "PO-2026-001" },
  parent_bl_id: null,        // Réf. BL parent (si c'est un suivi BO)
  child_bl_id: null,         // Réf. BL de suivi (si BO créé après signature)
  delivery_date: "2026-02-07",
  delivery_description: "Livraison matériels électriques - Phase 1",
  materials: [
    {
      product_id: "PROD-001",
      description: "Description produit",
      quantity: 5,
      unit: "UN",
      unit_price: 50.00,
      show_price: true,
      notes: "Note optionnelle",
      ordered_quantity: 10,     // Qté commandée d'origine (null si ajout manuel)
      previously_delivered: 0   // Qté déjà livrée dans BL précédents
    }
  ],
  status: "sent",
  is_prix_jobe: false,
  recipient_emails: ["client@email.com"],
  signature_data: "data:image/png;base64,...",
  signature_timestamp: "2026-02-07T14:30:00Z",
  client_signature_name: "Jean Tremblay"
}
```

**Différences clés BL vs BT:**
- Pas de `time_entries` ni `total_hours` (pas de suivi temps)
- Pas de `work_description` → `delivery_description` à la place
- Pas de `work_date` → `delivery_date` à la place
- Numérotation BL-YYMM-### au lieu de BT-YYMM-###
- Support backorder (BO) via `ordered_quantity`, `previously_delivered`, `parent_bl_id`, `child_bl_id`

---

## Flux Inventaire (BT, BL, AF et Réception directe)

```
AF Réception       → stock_qty += quantité reçue     (mouvement IN)
Réception directe  → stock_qty += quantité reçue     (mouvement IN, sans AF)
Ajustement inv.    → stock_qty += ou -= quantité      (mouvement IN ou OUT, prise d'inventaire)
BT Envoi email     → stock_qty -= quantité matériaux  (mouvement OUT)
BL Envoi email     → stock_qty -= quantité livrée     (mouvement OUT)
Produit assemblé   → la ligne du kit est remplacée par ses composantes (qté kit × qté par kit) avant la sortie:
                     mouvements sur les composantes (note « · kit CODE ×n »), jamais sur le code du kit
```

Les mouvements sont enregistrés dans `inventory_movements`:
- `reference_type`: 'work_order', 'delivery_note', 'supplier_purchase', ou 'direct_receipt'
- `movement_type`: 'IN' ou 'OUT'

---

## Commandes Utiles

```bash
# Dev local
npm run dev

# Build production
npm run build

# Vérifier TypeScript (partiel)
npx tsc --noEmit

# Tester backup manuellement
curl -H "Authorization: Bearer $CRON_SECRET" $VERCEL_URL/api/cron/backup
```

---

## Contact

**Utilisateur:** Martin (propriétaire) + « L'Adjointe » (bureau, Desktop)
**Entreprise:** Services TMT Inc.
**Adresse:** 3195 42e Rue Nord, Saint-Georges, QC, G5Z 0V9
**Téléphone:** (418) 225-3875
**Email rapports:** servicestmt@gmail.com
**Email bureau:** info.servicestmt@gmail.com


---

Ajout par MArtin T. (propriétaire/user/programmer)

## Attributs des champs texte
- Champs texte libre : `autoCorrect="on" autoCapitalize="sentences" spellCheck={true}`
- Champs codes/références/montants : `autoCorrect="off" autoCapitalize="off" spellCheck={false}`

## Feedback visuel des actions async
Toujours afficher un état de chargement (spinner, bouton désactivé) pendant les appels API 
pour éviter les double-soumissions sur mobile.

## Sauvegarde avant navigation
Avertir l'utilisateur s'il tente de quitter une page avec des modifications non sauvegardées 
(utiliser `beforeunload` ou équivalent Next.js avec `useRouter`).

## Confirmation avant action destructive
Toujours afficher une confirmation explicite avant toute suppression ou action irréversible.
Ne jamais supprimer directement au premier clic/tap.

## Locale et timezone
Toujours utiliser la locale `fr-CA` et le timezone `America/Toronto` pour tous 
les formats de date, heure et nombres.

## Champs numériques - Auto-select au focus
Toujours ajouter `onFocus={(e) => e.target.select()}` sur tous les champs `<input>` 
de type numérique pour sélectionner automatiquement le contenu au clic/tap (mobile-first).

## Comportement mobile - Pull-to-refresh
Toujours inclure `overscroll-behavior-y: contain` sur `html, body` dans `globals.css` 
pour désactiver le pull-to-refresh natif du navigateur (perte de données en cours).

## Curseur textarea - Stabilité du curseur
Ne jamais utiliser `value={state}` directement sur un `<textarea>` sans gérer la position 
du curseur. Utiliser `defaultValue` pour les champs non-contrôlés, ou s'assurer que le 
state update ne force pas un re-render inutile du composant parent.
Si le curseur saute à la fin après chaque frappe, vérifier :
1. Que le `<textarea>` n'est pas recréé à chaque render (éviter les composants inline)
2. Utiliser `useCallback` sur le handler `onChange`
3. En dernier recours, utiliser une ref pour sauvegarder/restaurer la position du curseur

## Pull request et fusion (règle de Martin, 2026-12-05)
- Une fois le travail terminé et poussé sur la branche, **toujours créer la PR** vers `main` sans attendre
  que Martin la demande, et lui donner le lien.
- Ensuite, **toujours demander à Martin s'il veut que Claude fasse la fusion (merge)**. Ne jamais fusionner
  sans son accord explicite pour cette PR.
