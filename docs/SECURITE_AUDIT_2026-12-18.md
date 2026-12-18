# Audit de sécurité — Services TMT (gestion-bons-achat) — 2026-12-18

Projet Supabase `mhfqzojqrsqwfisdbhnc` · Production `gestion-bons-achat.vercel.app` · 35 tables, 2 comptes
utilisateurs, 89 routes API. **Rien n'a été modifié**: ce document est le rapport demandé avant toute action.

> **État au 2026-12-18 (fin de session):** correctifs A, B, C, D (côté code), E (code), F et G **faits**.
> Migrations `search_path`, `public_token` et RLS (sections 1-2) **appliquées** sur Supabase; le rôle `anon`
> n'a plus aucun droit sur le schéma public. Le code (middleware refus par défaut, jetons de signature, restore
> protégé, plus d'inscription, URL signées) est **déployé en production** (PR #230 fusionnée le 2026-12-18;
> vérifié: 401 sur toutes les routes API sans session, redirection des pages vers /login, pages de signature et
> voyant BD accessibles). **Fait à la main le 2026-12-18:** inscription fermée, MFA sur le compte Supabase de
> Martin, Postgres 17.4 → 17.12, secrets Vercel en type « Secret », `SENDGRID_API_KEY` supprimée. « Leaked
> password protection » **non disponible sur le plan FREE** (sans objet: 2 comptes, inscription fermée).
> Les 4 buckets Storage sont **privés** depuis le 2026-12-18 (`purchase-orders-pdfs` fermé après la PR #231).
> Incident post-migration (même jour): les routes `work-orders`, `clients` et `send-daily-report` lisaient la base
> avec la clé anon côté serveur → 401; corrigé (PR #231). **Reste:** MFA des utilisateurs de l'app (code à
> 6 chiffres à la connexion) = développement futur, non un réglage.

---

## 1. Résumé — ce qui compte vraiment

Le Security Advisor de Supabase signale 13 fonctions sans `search_path` fixe. C'est réel, mais **mineur**.
L'audit a trouvé **trois problèmes bien plus graves**, tous vérifiés concrètement (sans rien casser ni rien
copier):

| # | Gravité | Constat | Vérification |
|---|---------|---------|--------------|
| A | **CRITIQUE** | **86 routes API sur 89 n'exigent aucune connexion** et travaillent avec la clé `service_role` (qui ignore la RLS). N'importe qui sur Internet peut lire ET modifier/supprimer clients, BT, BL, factures, paiements, paramètres, notes… en appelant simplement l'URL. | `curl` anonyme sur la production: `/api/clients` → HTTP 200, 44 Ko; `/api/invoices` → 200, 46 Ko; `/api/work-orders` → 200, 15 Ko; `/api/settings`, `/api/notes` → 200. |
| B | **CRITIQUE** | **La route `/api/admin/restore` (restauration complète de la base) est ouverte**: un fichier de backup envoyé par un inconnu écraserait toutes les données. | Aucun contrôle (`CRON_SECRET`, session) dans `app/api/admin/restore/route.ts`. |
| C | **CRITIQUE** | **La RLS laisse passer le rôle `anon`** (la clé publique livrée au navigateur) sur 17 tables: policies `USING (true)` sans rôle, et `anon` possède SELECT/INSERT/UPDATE/DELETE sur chaque table. Un attaquant avec l'URL Supabase + la clé anon (toutes deux visibles dans le code du navigateur) lit et écrit directement dans la base, même sans passer par l'app. | `SET ROLE anon` en SQL: 52 clients, 258 BT, 85 BL, 117 soumissions, 153 BA, 35 fournisseurs, 214 AF, 1 804 mouvements lisibles. (Factures, produits, paramètres, notes: 0 → ces tables-là sont bien protégées.) |
| D | **ÉLEVÉ** | **La page de connexion offre « Créer un compte »** (`supabase.auth.signUp`). Si l'inscription est ouverte dans Supabase Auth, un inconnu peut se créer un compte et devenir `authenticated`, donc passer toutes les policies « authenticated » une fois A et C corrigés. | `app/login/page.js` ligne 42 et 97. Aujourd'hui 2 comptes seulement (les tiens), donc pas exploité à ce jour. **À vérifier dans le Dashboard**: Authentication → Sign In / Providers → « Allow new users to sign up » doit être **désactivé**. |
| E | **ÉLEVÉ** | **2 buckets Storage publics**: `submissions-files` (72 fichiers, soumissions et pièces jointes, jusqu'au 2026-12-17) et `purchase-orders-pdfs` (37 fichiers de 2025). Tout fichier dont l'URL est connue se télécharge sans connexion. | `storage.buckets.public = true`. `invoices` et `panel-photos` sont privés (URL signées) ✅ |
| F | **MOYEN** | **Liens de signature client énumérables**: `/bons-travail/123/client` et `/api/work-orders/123/public` utilisent l'`id` entier séquentiel. En essayant 1, 2, 3… on obtient chaque BT avec la fiche client complète (adresse, courriels, N° BA, matériaux, heures). Idem pour les BL. | `work_orders.id` et `delivery_notes.id` sont des entiers; la route `/public` n'exige rien d'autre. |
| G | **MOYEN** | 13 fonctions sans `search_path` (Advisor). Risque réel faible ici (aucune n'est `SECURITY DEFINER`, et `anon` n'a pas de quoi créer des objets), mais c'est l'hygiène attendue. | Migration prête: `supabase/migrations/20261218_fix_function_search_path.sql`. |
| H | **MOYEN** | Réglages Auth: **aucun MFA** sur les 2 comptes, **protection « mot de passe compromis » désactivée**, **Postgres 17.4.1.064 avec correctifs de sécurité en attente**. | Advisor Supabase. |
| I | **FAIBLE** | Routes d'envoi de courriel ouvertes (`send-daily-report`, `send-weekly-report`, `send-purchase-email`, `send-inventory-change`, `send-submission-email`…): un inconnu peut déclencher des envois depuis ton adresse (spam, coût Resend). Couvert par le correctif A. `send-submission-email` et `send-purchase-email` ne sont plus appelées par l'interface (code mort, SendGrid). | grep du code. |
| J | **FAIBLE** | Le `middleware.js` ne protège que `/bons-achat` et `/soumissions`; les autres pages se fient à une redirection côté navigateur (`Navigation.js`). Sans conséquence une fois A corrigé (les données passent par l'API), mais le matcher devrait couvrir toutes les pages protégées. | `middleware.js` `config.matcher`. |

### Ce qui est correct ✅
- **Aucun secret dans le dépôt ni dans l'historique git** (aucun `.env` n'a jamais été commité; la seule
  trace est le README avec des valeurs d'exemple `eyJhbGc...`, `re_xxxxx`). `.gitignore` ne liste pas
  `.env*` — à ajouter par précaution.
- Seules `NEXT_PUBLIC_SUPABASE_URL` et `NEXT_PUBLIC_SUPABASE_ANON_KEY` sont exposées au navigateur:
  c'est normal et voulu. **La clé `service_role` n'apparaît dans aucun composant client** (les 4 fichiers de
  `components/` qui mentionnent `supabaseAdmin` le font en commentaire seulement).
- Les 4 routes cron/admin (`cron/backup`, `cron/check-long-sessions`, `admin/backfill-movements`,
  `pages/api/cron/weekly-report`) vérifient bien `Authorization: Bearer CRON_SECRET`.
- Buckets `invoices` et `panel-photos` privés, policies Storage correctes.
- `inventory_movements`, `products`, `invoices`, `settings`, `notes`… : policies restrictives côté `anon`.

---

## 2. Rapport RLS table par table (35 tables, RLS activée partout)

Légende: **PUBLIC** = policy sans rôle (s'applique à `anon` ET `authenticated`). Le rôle `anon` a
aujourd'hui **tous les droits SQL** sur **toutes** les tables (GRANT), donc une policy PUBLIC `USING (true)`
= porte grande ouverte.

| Table | Policies actuelles | Accès `anon` réel | Verdict | Correctif proposé |
|-------|--------------------|-------------------|---------|-------------------|
| backup_purchase_orders | ALL `TO authenticated USING (true)` | aucun | ✅ OK | — |
| client_po_items | SELECT PUBLIC `true`; ALL PUBLIC `auth.uid() IS NOT NULL` | **lecture** | ❌ | 1 policy `TO authenticated` |
| client_purchase_orders | idem | **lecture** | ❌ | idem |
| clients | 7 policies qui se chevauchent dont ALL PUBLIC `true/true` | **lecture + écriture + suppression** | ❌❌ | 1 policy `TO authenticated` (les policies « own clients » sont inutiles: la permissive gagne) |
| deleted_products | ALL PUBLIC `auth.role()='authenticated'` | aucun | ✅ (équivalent) | `TO authenticated` par propreté |
| delivery_note_materials | ALL PUBLIC `true/true` | **tout** | ❌❌ | `TO authenticated` |
| delivery_notes | ALL PUBLIC `true/true` | **tout** | ❌❌ | `TO authenticated` |
| delivery_slip_items | SELECT PUBLIC `true`; ALL `auth.uid() IS NOT NULL` | **lecture** | ❌ | `TO authenticated` |
| delivery_slips | idem | **lecture** | ❌ | `TO authenticated` |
| inventory_movements | ALL PUBLIC `true/true` | **tout** | ❌❌ | `TO authenticated` |
| invoice_payments | 4 policies `auth.uid() IS NOT NULL` | aucun | ✅ | — |
| invoices | 4 policies `auth.uid() IS NOT NULL` | aucun | ✅ | — |
| items_to_adjust | idem | aucun | ✅ | — |
| items_to_order | idem | aucun | ✅ | — |
| manufacturers | ALL PUBLIC `auth.role()='authenticated'` | aucun | ✅ | `TO authenticated` par propreté |
| non_inventory_items | idem | aucun | ✅ | idem |
| notes | 4 policies `auth.uid() IS NOT NULL` | aucun | ✅ | — |
| panel_layout_versions | idem | aucun | ✅ | — |
| panel_layouts | idem | aucun | ✅ | — |
| panel_specs | idem | aucun | ✅ | — |
| product_associations | idem | aucun | ✅ | — |
| product_categories | ALL PUBLIC `auth.role()='authenticated'` | aucun | ✅ | `TO authenticated` par propreté |
| product_kit_components | 4 policies `auth.uid() IS NOT NULL` | aucun | ✅ | — |
| products | 3 policies `auth.role()='authenticated'` | aucun | ✅ | `TO authenticated` par propreté |
| purchase_order_files | ALL `TO authenticated USING (true)` | aucun | ✅ | — |
| purchase_orders | ALL PUBLIC `true/true` (+ 1 redondante) | **tout** | ❌❌ | `TO authenticated` |
| settings | SELECT/UPDATE `auth.uid() IS NOT NULL` | aucun | ✅ | — |
| shipping_addresses | ALL PUBLIC `true` | **tout** | ❌❌ | `TO authenticated` |
| submissions | ALL PUBLIC `true/true` | **tout** | ❌❌ | `TO authenticated` |
| supplier_documents | ALL PUBLIC `true` | **tout** | ❌❌ | `TO authenticated` |
| supplier_purchase_receipts | ALL PUBLIC `true/true` | **tout** | ❌❌ | `TO authenticated` |
| supplier_purchases | ALL PUBLIC `true` | **tout** | ❌❌ | `TO authenticated` |
| suppliers | ALL PUBLIC `true` | **tout** | ❌❌ | `TO authenticated` |
| work_order_materials | 4 policies « matériaux de MES BT » (`wo.user_id = auth.uid()`) | aucun | ✅ (plus strict que le reste; le code passe par l'API) | — |
| work_orders | ALL PUBLIC `true` (« allow_all ») | **tout** | ❌❌ | `TO authenticated` |

**En plus des policies**: `REVOKE ALL … FROM anon` sur tout le schéma public (ceinture et bretelles: même si
une future policy est mal écrite, `anon` ne pourra plus rien faire).

**Modèle choisi et pourquoi**: l'app est mono-entreprise; toi et l'adjointe devez voir les mêmes données.
Le bon modèle est donc « connecté = tout, non connecté = rien » (`TO authenticated USING (true)`), et non le
gabarit `auth.uid() = user_id` du CLAUDE.md, qui empêcherait l'adjointe de voir tes BT. Le multi-utilisateurs
avec permissions (roadmap item 8) viendra par-dessus plus tard.

**Impact fonctionnel du correctif RLS**: aucun pour un utilisateur connecté. Les pages publiques (signature
BT/BL) passent par les routes API avec `service_role`, donc pas touchées non plus. La page de connexion
n'utilise que Supabase Auth (pas de table).

### Storage
| Bucket | Public | Fichiers | Policies | Verdict |
|--------|--------|----------|----------|---------|
| invoices | non | 167 | `auth.uid() IS NOT NULL` | ✅ |
| panel-photos | non | 76 | aucune (serveur seulement) | ✅ |
| submissions-files | **oui** | 72 | `TO authenticated` pour écrire/lire la liste | ❌ téléchargement libre par URL. `SoumissionsManager.js` utilise `getPublicUrl()` → à passer en URL signée avant de fermer le bucket |
| purchase-orders-pdfs | **oui** | 37 (2025) | `TO authenticated` | ❌ plus utilisé par le code → fermer (ou vider) sans impact |

---

## 3. Code (dépôt GitHub)

| Vérification | Résultat |
|--------------|----------|
| Clé `service_role` / secret dans une `NEXT_PUBLIC_*` | ✅ Aucun. Seules `NEXT_PUBLIC_SUPABASE_URL` et `NEXT_PUBLIC_SUPABASE_ANON_KEY` existent. |
| `service_role` dans du code client | ✅ Aucun. `lib/supabaseAdmin.js` n'est importé que par des routes API et des services serveur. |
| `.env` ou secret commité (historique complet) | ✅ Aucun `.env` dans l'historique; aucune clé réelle (JWT, `re_…`, `sb_secret_…`). README: exemples seulement. ⚠️ `.gitignore` ne contient pas `.env*`: à ajouter. |
| Routes `service_role` vérifiant l'utilisateur | ❌ **4 sur 89** (les cron). 86 routes n'ont aucun contrôle, dont `admin/restore`. |
| `lib/supabaseAdmin.js` repli sur la clé anon si `SUPABASE_SERVICE_ROLE_KEY` manque | ⚠️ Masque une mauvaise config: mieux vaut planter clairement. |

### Routes qui DOIVENT rester publiques (par conception)
- `GET /api/work-orders/[id]/public`, `POST …/signature`, `POST …/complete-signature` (page signature BT)
- `GET /api/delivery-notes/[id]/public`, `POST …/signature`, `POST …/complete-signature` (page signature BL)
- `GET /api/health` (voyant BD; ne renvoie qu'un état)
- Cron (déjà protégées par `CRON_SECRET`): `cron/backup`, `cron/check-long-sessions`, `admin/backfill-movements`, `pages/api/cron/weekly-report`
- `send-daily-report`, `send-weekly-report`: appelées par Vercel Cron → à protéger par `CRON_SECRET` (Vercel envoie automatiquement `Authorization: Bearer $CRON_SECRET` quand la variable existe)

Pour F (liens énumérables), la bonne pratique est un **jeton aléatoire** par document (colonne `public_token`
UUID sur `work_orders` et `delivery_notes`, lien `/bons-travail/<token>/client`). C'est un chantier à part
(migration + courriels + pages): à planifier, pas urgent une fois A/C corrigés, mais à faire.

### Secrets à marquer « Sensitive » dans Vercel
| Variable | Rôle | Sensitive |
|----------|------|-----------|
| `SUPABASE_SERVICE_ROLE_KEY` | Clé admin Supabase (ignore la RLS) | **OUI** |
| `RESEND_API_KEY` | Envoi des courriels | **OUI** |
| `CRON_SECRET` | Auth des routes cron/admin | **OUI** |
| `SENDGRID_API_KEY` | Ancien envoi de soumissions (code mort) | **OUI si encore présente → la supprimer** de Vercel et révoquer la clé chez SendGrid |
| `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Publiques par nature | non |
| `RESEND_FROM_EMAIL`, `COMPANY_EMAIL`, `WEEKLY_REPORT_EMAIL` | Adresses | non |

---

## 4. Plan de correction proposé (dans l'ordre)

1. **Dashboard Supabase (5 min, toi)** — Authentication: désactiver « Allow new users to sign up »; activer
   « Leaked password protection »; activer MFA (TOTP) et l'inscrire sur tes 2 comptes. Vercel: marquer les
   4 secrets « Sensitive ». Planifier la mise à jour Postgres (Settings → Infrastructure; prendre un backup avant).
2. **Migration 1 — `search_path`** (`20261218_fix_function_search_path.sql`, prête): sans impact fonctionnel.
   Test après: créer un BT et un BL de test (numéros BT-2026-xxx / BL-2612-xxx), modifier un client
   (`updated_at`), lier une soumission à un BA (copie des items), puis supprimer les documents de test.
3. **Code — authentification des routes API** (le gros morceau, ~86 fichiers mais mécanique):
   helper `lib/auth/requireUser.js` (lit la session via `@supabase/ssr` + cookies, retourne 401 sinon),
   appliqué au début de chaque handler sauf les routes publiques listées ci-dessus; `CRON_SECRET` sur
   `send-daily-report` / `send-weekly-report` / `admin/restore`; `supabaseAdmin.js` sans repli anon;
   suppression des routes mortes `send-submission-email` / `send-purchase-email`; `.env*` dans `.gitignore`;
   matcher du middleware étendu. Vérification: `next build` + `curl` anonyme → 401 partout sauf public.
4. **Code — Storage**: `SoumissionsManager.js` → URL signées (`createSignedUrl`, 1 h) au lieu de `getPublicUrl`.
5. **Migration 2 — RLS + anon** (`20261218b_rls_authenticated_only.sql`, proposée): section 1-2 tout de suite
   après l'étape 3 déployée; section 3 (buckets privés) après l'étape 4.
6. **Plus tard**: jetons aléatoires pour les liens de signature (F); multi-utilisateurs.

L'étape 3 est celle qui ferme la porte principale: **tant qu'elle n'est pas déployée, toutes les données
restent accessibles sans mot de passe par l'API, quoi qu'on fasse dans Supabase.**
