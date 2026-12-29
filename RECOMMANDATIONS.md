# Recommandations et Analyse - Gestion Bons d'Achat

Document d'analyse technique et recommandations pour l'amelioration de l'application.

---

## Points Positifs

### Architecture
- **Stack moderne et coherent**: Next.js 14 + Supabase + Vercel est un excellent choix pour une application de ce type
- **Separation claire**: Les composants, services et API sont bien organises
- **App Router**: Utilisation du nouveau App Router de Next.js (meilleure performance)

### Fonctionnalites
- **Workflow BT complet**: Cycle de vie bien pense (brouillon → signe → envoye)
- **Signature digitale**: Fonctionnalite pratique pour le travail sur le terrain
- **Generation PDF**: PDFs professionnels avec logo et mise en page soignee
- **Emails automatiques**: Bon systeme de notifications et rapports

### Operations
- **Backup automatique**: GitHub Actions pour backup quotidien
- **Cron jobs**: Rapports automatises bien configures
- **Double email Prix Jobe**: Bonne idee de separer client/bureau

---

## Points a Ameliorer

### 1. ~~Code Duplique~~ ✅ CORRIGE (2026-02-07)

~~**Probleme:** Dans `lib/services/email-service.js`, la fonction `formatQuebecDateTime` est definie deux fois (lignes 80-127).~~

**Correction:** Premiere definition dupliquee supprimee. Une seule definition reste (lignes 80-102).

### 2. ~~Terminologie Confuse~~ ✅ CORRIGE (2026-02-07)

~~**Probleme:** Le terme "Bon d'Achat" est utilise pour deux concepts differents.~~

**Correction:** Bouton "Nouvel Achat" dans SupplierPurchaseManager clarifie en "Nouvel Achat Fourn."
**Note Martin:** La page principale reste "Clients" - ne pas changer.

### 3. ~~Champs Redondants en BD~~ ✅ CORRIGE (2026-02-07)

~~**Probleme:** Risque d'inconsistance si le nom client/fournisseur change.~~

**Correction:** Synchronisation automatique ajoutee:
- `save-client/route.js`: Met a jour `purchase_orders.client_name` apres modification client
- `SupplierPurchaseServices.js`: Met a jour `supplier_purchases.supplier_name` apres modification fournisseur
- Les champs denormalises restent pour la performance (recherche rapide)

### 4. ~~Gestion d'Erreurs~~ ✅ PARTIELLEMENT CORRIGE (2026-02-07)

**Corrections effectuees (sans risque):**
- `save-client/route.js`: `ok: true` → `success: true` (frontend ne lisait pas ce champ)
- `work-orders/route.js` GET: Code duplique supprime (error check + return en double)
- `work-orders/route.js` GET: Ajout `success: false` aux reponses d'erreur
- `send-inventory-report/route.js`: Bug critique corrige (`COMPANY_EMAIL` → `companyEmail`)

**Non corrige (risque de casser le frontend):**
- `/purchase-orders` GET, `/clients` GET, `/products` GET retournent des arrays bruts
- Changer le format casserait les composants frontend qui consomment ces APIs
- A corriger plus tard lors d'une refonte coordonnee frontend+API

### 5. TypeScript Partiel (Priorite: Basse)

**Probleme:** Le projet utilise TypeScript mais la majorite des fichiers sont en `.js`.

**Solution a long terme:** Migrer progressivement vers `.tsx`/`.ts` pour une meilleure maintenabilite.

---

## Fonctionnalites a Developper

### 1. Bon de Livraison Digital - BL (Priorite: Haute - demande utilisateur)

**Objectif:** Creer des bons de livraison (BL) sur tablette lors de la livraison de materiels chez le client.

**Decision (2026-02-07):** Option A retenue - BL integre dans l'app BT.

**Probleme actuel:**
- Le modal `DeliverySlipModal.js` dans BA existe mais n'est pas pratique
- Il ne gere pas bien l'inventaire (+/-)
- Pas de signature client
- Pas d'envoi email
- Martin utilise actuellement un BT pour livrer du materiel, ce qui surcharge le BT

**Analyse des options:**

| Critere | Option A (BL dans BT) | Option B (Dashboard separé) |
|---------|----------------------|---------------------------|
| Risque d'oubli | Faible (meme page) | Eleve (page separee) |
| Usage mobile | Herite du 95% mobile BT | Necessiterait optimisation separee |
| Infrastructure partagee | Signature, email, PDF reutilises | Duplication necessaire |
| Complexite dev | Moderee | Elevee |
| Separation code | Code separe, UI integree | Tout separe |

**Recommandation:** Option A - Le BL est integre dans la page BT pour que Martin ne l'oublie pas.
Elements utiles de l'Option B (bandeau alertes BA orphelins) incorpores dans la liste.

---

#### 1.1 Architecture BL - Separation des responsabilites

| Aspect | BT (Bon de Travail) | BL (Bon de Livraison) |
|--------|---------------------|----------------------|
| **Objectif** | Documenter travail effectue | Documenter livraison materiel |
| **Time entries** | Oui (TimeTracker) | Non |
| **Materiaux** | Optionnel (utilises sur site) | Principal (livres au client) |
| **Signature client** | Oui | Oui |
| **Email + PDF** | Oui | Oui |
| **Inventaire OUT** | Oui (a l'envoi email) | Oui (a l'envoi email) |
| **Lie a BA** | Optionnel | Recommande |
| **Numerotation** | BT-YYMM-### | BL-YYMM-### |
| **Usage mobile** | 95% | 95% (meme page) |

#### 1.2 Base de donnees

**Nouvelle table: `delivery_notes`**
```sql
CREATE TABLE delivery_notes (
  id BIGSERIAL PRIMARY KEY,
  bl_number TEXT UNIQUE NOT NULL,        -- BL-YYMM-### (auto-genere)
  client_id BIGINT REFERENCES clients(id),
  client_name TEXT,                       -- Denormalise pour performance
  linked_po_id BIGINT REFERENCES purchase_orders(id), -- Lien vers BA
  delivery_date DATE NOT NULL DEFAULT CURRENT_DATE,
  delivery_description TEXT,              -- Notes generales
  status TEXT DEFAULT 'draft',            -- draft, ready_for_signature, signed, pending_send, sent
  is_prix_jobe BOOLEAN DEFAULT FALSE,
  signature_data TEXT,
  signature_timestamp TIMESTAMPTZ,
  client_signature_name TEXT,
  recipient_emails JSONB DEFAULT '[]',
  user_id UUID REFERENCES auth.users(id),
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- RLS obligatoire
ALTER TABLE delivery_notes ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Users can view own data" ON delivery_notes FOR SELECT USING (auth.uid() = user_id);
CREATE POLICY "Users can insert own data" ON delivery_notes FOR INSERT WITH CHECK (auth.uid() = user_id);
CREATE POLICY "Users can update own data" ON delivery_notes FOR UPDATE USING (auth.uid() = user_id);
CREATE POLICY "Users can delete own data" ON delivery_notes FOR DELETE USING (auth.uid() = user_id);

-- Index
CREATE INDEX idx_delivery_notes_client ON delivery_notes(client_id);
CREATE INDEX idx_delivery_notes_status ON delivery_notes(status);
CREATE INDEX idx_delivery_notes_date ON delivery_notes(delivery_date);
CREATE INDEX idx_delivery_notes_po ON delivery_notes(linked_po_id);
```

**Nouvelle table: `delivery_note_materials`**
```sql
CREATE TABLE delivery_note_materials (
  id BIGSERIAL PRIMARY KEY,
  delivery_note_id BIGINT REFERENCES delivery_notes(id) ON DELETE CASCADE,
  product_id TEXT,                        -- Ref vers products ou non_inventory_items
  description TEXT NOT NULL,
  quantity NUMERIC NOT NULL DEFAULT 1,
  unit TEXT DEFAULT 'UN',
  unit_price NUMERIC DEFAULT 0,
  show_price BOOLEAN DEFAULT TRUE,
  notes TEXT,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

ALTER TABLE delivery_note_materials ENABLE ROW LEVEL SECURITY;
-- Policies via delivery_notes.user_id (join)
CREATE POLICY "Users can manage via delivery_note" ON delivery_note_materials
  FOR ALL USING (
    EXISTS (SELECT 1 FROM delivery_notes dn WHERE dn.id = delivery_note_id AND dn.user_id = auth.uid())
  );
```

**Tables existantes conservees:**
- `delivery_slips` et `delivery_slip_items` restent pour l'ancien modal BA (backward compatible)
- Migration progressive: les nouveaux BL utilisent `delivery_notes`, l'ancien modal reste fonctionnel

#### 1.3 UI - Liste unifiee BT + BL

**Page `/bons-travail` (modifiee):**
```
┌──────────────────────────────────────────────────────────┐
│  [+Nouveau BT]  [+Nouveau BL]                           │
│                                                           │
│  ⚠️ 2 BA sans commande AF (bandeau alerte, clicable)     │
│                                                           │
│  Filtre type: [Tous] [BT seulement] [BL seulement]      │
│                                                           │
│  Tous (87) | ✏️ Brouillon (3) | ✍️ A signer (1)          │
│  | ✅ Signe (0) | ⏳ En attente (0) | 📧 Envoye (83)    │
│                                                           │
│  📋 BT-2602-005 - Client ABC - 07 fev 2026              │
│  📦 BL-2602-003 - Client XYZ - 06 fev 2026              │
│  📋 BT-2602-004 - Client DEF - 05 fev 2026              │
│  ...                                                      │
└──────────────────────────────────────────────────────────┘
```

- Icone 📋 pour BT, 📦 pour BL (distinction visuelle rapide)
- Tri chronologique mixte BT + BL
- Le filtre type permet de voir seulement BT ou BL
- Les compteurs de statut comptent BT + BL (ou filtres selon le type selectionne)
- Bandeau alertes en haut: BA orphelins (sans AF), AF recus sans livraison

#### 1.4 Routes et Pages

```
/bons-travail                         → Liste unifiee BT + BL (modifiee)
/bons-travail/nouveau                 → Nouveau BT (existant, inchange)
/bons-travail/nouveau-bl              → Nouveau BL (NOUVEAU)
/bons-travail/[id]/modifier           → Modifier BT (existant, inchange)
/bons-travail/bl/[id]/modifier        → Modifier BL (NOUVEAU)
/bons-travail/bl/[id]/client          → Signature client BL (NOUVEAU, page publique)
```

#### 1.5 Composants

```
components/
├── work-orders/
│   ├── WorkOrderForm.js              (existant - INCHANGE)
│   ├── TimeTracker.js                (existant - INCHANGE)
│   └── MaterialSelector.js           (existant - reutilise par BL)
├── delivery-notes/                    (NOUVEAU dossier)
│   ├── DeliveryNoteForm.js           (formulaire BL, plus simple que WorkOrderForm)
│   │   ├── Selection client (ClientSelect reutilise)
│   │   ├── Lien BA optionnel
│   │   ├── Date de livraison
│   │   ├── Import materiaux depuis BA / soumission
│   │   ├── Ajout materiaux inventaire / non-inventaire
│   │   ├── Description/notes
│   │   └── Pas de TimeTracker (pas de time entries)
│   └── DeliveryNotePDF.js            (generation PDF specifique BL)
```

#### 1.6 API Endpoints

```
/api/delivery-notes                    → GET (liste) + POST (creation)
/api/delivery-notes/[id]              → GET + PUT + DELETE
/api/delivery-notes/[id]/signature     → GET + POST (signature client)
/api/delivery-notes/[id]/send-email    → POST (envoi email + PDF + inventaire OUT)
/api/delivery-notes/[id]/public        → GET (vue publique pour signature)
```

#### 1.7 Import materiaux dans BL

Le formulaire BL offre 3 sources de materiaux:

1. **Import depuis BA** (principal)
   - Charge les `client_po_items` du BA lie
   - Affiche: quantite commandee, deja livree, restante
   - L'utilisateur selectionne les items et quantites a livrer
   - Met a jour `client_po_items.delivered_quantity` a l'envoi

2. **Import depuis Soumission**
   - Meme mecanisme que dans AF (`fetchAvailableSubmissions`)
   - Filtre par client

3. **Ajout manuel**
   - Produit inventaire (recherche dans `products`)
   - Produit non-inventaire (recherche dans `non_inventory_items`)
   - Nouveau produit ponctuel

#### 1.8 Flux inventaire BL

```
BL creation  → Aucun impact inventaire (brouillon)
BL signature → Aucun impact inventaire
BL envoi email → Pour chaque materiau:
  ├── quantity > 0: stock_qty -= quantity (mouvement OUT)
  ├── quantity < 0: stock_qty += |quantity| (retour, mouvement IN)
  └── Cree un record dans inventory_movements:
      {movement_type: 'OUT'/'IN', reference_type: 'delivery_note', reference_id: bl.id}
```

**Pattern identique au BT** (voir `send-email/route.js` lignes 175-245).

#### 1.9 PDF Bon de Livraison

Format adapte (different du BT):
- En-tete: Logo + info entreprise + "BON DE LIVRAISON" (titre)
- Reference: BL-YYMM-### + date + BA lie (si applicable)
- Info client: nom, adresse
- Tableau materiaux: Code | Description | Unite | Qte Commandee | Qte Livree
- Pas de colonne heures/temps
- Section signature client
- Footer: 2 copies (client + entreprise)

#### 1.10 Bandeau alertes (mini-dashboard)

En haut de la liste `/bons-travail`, affichage conditionnel:

```javascript
// Requete: BA sans AF lie
const orphanBAs = await supabase
  .from('purchase_orders')
  .select('id, po_number, client_name')
  .eq('status', 'in_progress')
  .is('linked_af_count', null);  // ou requete custom

// Requete: AF recus sans BL
const receivedWithoutDelivery = await supabase
  .from('supplier_purchases')
  .select('id, purchase_number')
  .eq('status', 'received');
```

Affichage:
- "⚠️ X BA en cours sans commande fournisseur" → clic ouvre liste filtree
- "📦 X commandes recues a livrer" → rappel des AF recus
- Masquable par l'utilisateur (localStorage)
- Ne s'affiche que si > 0

#### 1.11 Migration de l'ancien modal DeliverySlipModal

L'ancien `DeliverySlipModal.js` dans BA:
- **Phase 1**: ~~Garder fonctionnel (backward compatible)~~ ✅ COMPLETE (2026-02-11)
  - Ajout déduction inventaire `stock_qty` (products/non_inventory_items) lors de la création du BL
  - Ajout création mouvements `inventory_movements` (type OUT, reference_type: delivery_slip)
- **Phase 2**: Ajouter un lien "Creer un BL complet" qui redirige vers `/bons-travail/nouveau-bl?po_id=XXX`
- **Phase 3**: Deprecier l'ancien modal une fois le BL stabilise

#### 1.12 Considerations techniques

- **Mobile first**: Le BL est utilise a 95% sur tablette comme le BT
- **Touch targets**: Minimum 44px sur tous les boutons/inputs du BL
- **Offline**: Considerer un mode offline basique (localStorage draft) pour les chantiers sans connexion
- **Performance**: Lazy load des materiaux BA/soumission (ne pas charger au mount)
- **Email**: Meme pattern que BT (client + CC bureau), avec PDF BL attache

### 2. ~~TimeTracker - Tarifs soirs/fins de semaine/jours feries~~ ✅ COMPLETE (2026-02-10)

**Demande (2026-02-07):** Gerer les surcharges horaires pour le travail en dehors des heures normales.

**Implementation completee (2026-02-10):**
- `lib/utils/holidays.js` (v1.0.0) - Calcul dynamique des jours feries Quebec (9 jours)
- `components/work-orders/TimeTracker.js` (v2.0.0) - Checkbox, detection auto, badges colores, minimums
- `components/work-orders/WorkOrderForm.js` - Checkbox "Appliquer tarifs speciaux" (defaut: active)
- `lib/services/email-service.js` - Affichage surcharge dans PDF (ex: `3h [Samedi - min. applique]`)
- `components/work-orders/WorkOrderClientView.js` - Badges surcharge dans vue client
- `app/api/work-orders/route.js` et `[id]/route.js` - Persistance champ `apply_surcharge`

**Regles de l'entreprise Services TMT:**

| Situation | Minimum | Taux | Mention sur BT |
|-----------|---------|------|----------------|
| Lundi-Vendredi jour | 1h | 1x (normal) | - |
| **Soir** (debut apres 17h, nouvelle job seulement) | **2h** | **1.5x** | "Soir" |
| **Samedi** | **3h** | **1.5x** | "Samedi" |
| **Dimanche** | **3h** | **1.5x** | "Dimanche" |
| **Jour ferie** (Quebec) | **3h** | **1.5x** | "Jour ferie" |

**IMPORTANT - Regle du soir:**
- S'applique UNIQUEMENT si la job **debute** apres 17h
- Ne s'applique PAS si c'est la continuation d'un travail de jour qui depasse 17h
- Exemple: 14:00-18:30 = normal (continuité de jour)
- Exemple: 18:00-20:00 = soir (nouvelle job, minimum 2h a 1.5x)

**Exemple concret (samedi 2026-02-07):**
- Actuel incorrect: `08:24 → 10:32 = 2h30 (arrondi quart d'heure)`
- Correct: `08:24 → 10:32 = 3h Samedi (minimum 3h applique)`

#### 2.1 Plan d'implementation

**Etape #1 - Checkbox optionnel dans TimeTracker**
- Ajouter une checkbox "Appliquer tarifs speciaux (soir/weekend/ferie)" par BT
- Par defaut: active (pour ne pas oublier)
- Quand desactive: comportement actuel (arrondi quart d'heure, minimum 1h)
- Stocke dans `work_orders.apply_surcharge` (nouveau champ boolean)

**Etape #2 - Detection automatique du type de surcharge**
```javascript
const getSurchargeType = (date, startTime) => {
  const d = new Date(date);
  const dayOfWeek = d.getDay(); // 0=dimanche, 6=samedi

  // Verifier jour ferie Quebec
  if (isQuebecHoliday(date)) return 'holiday';  // "Jour ferie"

  // Verifier fin de semaine
  if (dayOfWeek === 0) return 'sunday';   // "Dimanche"
  if (dayOfWeek === 6) return 'saturday'; // "Samedi"

  // Verifier soir (debut >= 17:00, pas de session precedente ce jour)
  const [h] = startTime.split(':').map(Number);
  if (h >= 17) return 'evening'; // "Soir"

  return 'normal'; // Pas de surcharge
};
```

**Etape #3 - Application des minimums**
```javascript
const applyMinimum = (hours, surchargeType) => {
  switch (surchargeType) {
    case 'saturday':
    case 'sunday':
    case 'holiday':
      return Math.max(hours, 3.0);  // Minimum 3h
    case 'evening':
      return Math.max(hours, 2.0);  // Minimum 2h
    default:
      return Math.max(hours, 1.0);  // Minimum 1h (existant)
  }
};
```

**Etape #4 - Modification du time_entry**
```javascript
// Nouveau format time_entry avec surcharge
{
  date: "2026-02-07",
  start_time: "08:24",
  end_time: "10:32",
  pause_minutes: 0,
  actual_hours: 2.25,          // Heures reelles (arrondi quart heure)
  total_hours: 3.0,            // Heures facturees (avec minimum applique)
  surcharge_type: "saturday",  // NOUVEAU: null, 'evening', 'saturday', 'sunday', 'holiday'
  surcharge_rate: 1.5,         // NOUVEAU: 1.0 ou 1.5
  include_travel: true,
  include_transport_fee: false
}
```

**Etape #5 - Affichage dans TimeTracker**
- Badge colore a cote des heures: "Samedi" (orange), "Dimanche" (rouge), "Soir" (bleu), "Jour ferie" (violet)
- Affichage: `3h Samedi` au lieu de `2h30`
- Si l'utilisateur desactive la checkbox, revient a `2h30` normal

**Etape #6 - Affichage PDF**
- Dans le tableau des heures: colonne "Mention" avec le badge
- Ou: mention entre parentheses apres les heures
- Exemple: `08:24 - 10:32 | 3h (Samedi - min. 3h)`

#### 2.2 Jours feries Quebec

Liste des jours feries a verifier dynamiquement:

| Jour ferie | Date | Calcul |
|------------|------|--------|
| Jour de l'An | 1er janvier | Fixe |
| Vendredi Saint ou Lundi de Paques | Variable | Calcul Paques |
| Journee des Patriotes | Lundi precedant le 25 mai | Calcul |
| Fete nationale (St-Jean) | 24 juin | Fixe |
| Fete du Canada | 1er juillet | Fixe |
| Fete du Travail | 1er lundi de septembre | Calcul |
| Action de Grace | 2e lundi d'octobre | Calcul |
| Noel | 25 decembre | Fixe |

```javascript
// Fonction utilitaire a creer dans lib/utils/holidays.js
const getQuebecHolidays = (year) => {
  const holidays = [];
  holidays.push(new Date(year, 0, 1));   // Jour de l'An
  // ... calcul Paques (algorithme de Gauss)
  holidays.push(new Date(year, 5, 24));  // St-Jean
  holidays.push(new Date(year, 6, 1));   // Fete du Canada
  // ... Fete du Travail (1er lundi sept)
  // ... Action de Grace (2e lundi oct)
  holidays.push(new Date(year, 11, 25)); // Noel
  return holidays;
};
```

#### 2.3 Impact sur les fichiers existants

| Fichier | Modification |
|---------|-------------|
| `components/work-orders/TimeTracker.js` | Checkbox surcharge, detection auto, affichage badges |
| `lib/services/email-service.js` | Affichage mention surcharge dans PDF |
| `work_orders` table | Nouveau champ `apply_surcharge` (boolean) |
| `lib/utils/holidays.js` | NOUVEAU - fonction jours feries Quebec |

---

### 3. ~~BCC - Bon de Confirmation de Commande Client~~ ✅ COMPLETE (2026-02-09)

**Demande (2026-02-07):** Envoyer au client une confirmation que le materiel demande par son BA est bien en commande.

**Implementation completee (2026-02-09, mis a jour 2026-02-12) - Option A retenue (module dans BA):**
- `app/api/purchase-orders/[id]/send-confirmation/route.js` (v1.1.0) - API envoi email + PDF BCC + suivi historique
- `components/PurchaseOrder/BCCConfirmationModal.js` (v1.1.0) - Modal BCC avec selection items, calcul B/O, taxes TPS/TVQ, historique envois
- `components/PurchaseOrderModal.js` - Bouton "Confirmation commande" integre dans l'onglet BA + badge compteur BCC
- `components/PurchaseOrderManager.js` - Indicateur BCC dans la liste des BA
- PDF genere avec en-tete standardise, tableau items (Code, Description, Qte Cmd, Prix, B/O, Livree, Delai)
- Gestion multi-destinataires, CC bureau, validation email
- Design responsive mobile/tablette
- **Suivi BCC (2026-02-12):** Chaque envoi BCC est trace (historique, compteur, PDF sauvegarde dans Docs)
- **Migration requise:** `supabase/migrations/add_bcc_tracking.sql` (colonnes `bcc_sent_count`, `bcc_history`)

**Contexte:**
Quand un client envoie un BA, Martin cree un ou plusieurs AF pour commander le materiel. Le client n'a actuellement aucune visibilite sur l'etat de sa commande. Le BCC permet de lui envoyer un recapitulatif.

#### 3.1 Contenu du BCC

**Tableau principal:**

| Colonne | Description | Source |
|---------|-------------|--------|
| Code | Code produit | `products.product_id` |
| Description | Description item | `products.description` |
| Qte Cmd | Quantite commandee par le client | BA items |
| Prix unitaire | Prix de vente | `selling_price` |
| Prix ligne | Qte x Prix unitaire | Calcule |
| Qte B/O | Backorder (commande mais pas encore recu) | AF items - received |
| Qte Livree | Deja livree au client | `delivered_quantity` via BL |
| Delai livraison | Estimation par item | Saisie manuelle |

**Resume financier:**
- Sous-total
- TPS (5%)
- TVQ (9.975%)
- Total

#### 3.2 Sources d'items pour le BCC

1. **Import depuis inventaire** (produits en main)
   - Recherche dans `products` et `non_inventory_items`
   - Ajout direct avec quantite et prix

2. **Import depuis AF** (achats fournisseurs)
   - Selectionner un ou plusieurs AF lies au meme BA
   - Importer les items avec les quantites commandees
   - Recuperer automatiquement les quantites recues vs en attente

#### 3.3 Architecture technique

**Option A - Module dans BA (recommande):**
- Bouton "Envoyer confirmation" dans le detail du BA
- Modal ou page dedie pour composer le BCC
- Pas de nouvelle table: le BCC est un "snapshot" genere a la volee

**Option B - Nouveau document:**
- Nouvelle table `order_confirmations`
- Workflow similaire au BL (brouillon, envoye)
- Plus de tracabilite mais plus complexe

**Recommandation:** Option A est plus rapide. Si besoin d'historique, migrer vers Option B plus tard.

#### 3.4 Generation et envoi

- PDF genere avec jsPDF (meme pattern que BT/BL)
- En-tete standardise (voir section 5 - Standardisation PDF)
- Titre: "CONFIRMATION DE COMMANDE"
- Reference: BA numero + date
- Envoi par email au client (Resend, meme pattern)
- CC bureau (info.servicestmt@gmail.com)

#### 3.5 Plan d'implementation

**Etape #1 - Formulaire BCC dans BA**
- Bouton "Confirmation commande" dans `PurchaseOrderModal.js`
- Modal avec liste d'items provenant du BA + AF lies
- Champs editables: delai livraison, notes par item

**Etape #2 - Import depuis AF**
- Charger les AF lies au BA (`linked_po_id`)
- Croiser items AF vs items BA
- Calculer B/O: qte commandee AF - qte recue

**Etape #3 - PDF BCC**
- En-tete standardise
- Tableau avec les colonnes decrites en 3.1
- Resume taxes TPS/TVQ
- Footer avec conditions

**Etape #4 - Envoi email**
- Endpoint API: `/api/purchase-orders/[id]/send-confirmation`
- Selection destinataires (contacts client)
- PDF en piece jointe

---

### 4. Standardisation des formulaires PDF (Priorite: Moyenne - demande utilisateur)

**Demande (2026-02-07):** Uniformiser l'en-tete et la presentation de tous les PDFs.

**Etat actuel:**

| Document | Methode | En-tete | Style |
|----------|---------|---------|-------|
| BT (Bon de Travail) | jsPDF | Logo + titre + ref | Professionnel |
| BL (ancien modal) | HTML + print | Logo + titre + ref | Correct mais different |
| Soumission | HTML + print | Basique | Minimal |
| AF (Achat Fournisseur) | HTML + print | Logo + titre | Correct |
| BCC (nouveau) | jsPDF (a creer) | A definir | - |

#### 4.1 En-tete standardise (commun a tous les documents)

```
┌──────────────────────────────────────────────────────┐
│  [LOGO]              SERVICES TMT INC.               │
│                 3195 42e Rue Nord                     │
│             Saint-Georges, QC G5Z 0V9                │
│               Tel: (418) 225-3875                    │
│         info.servicestmt@gmail.com                   │
│──────────────────────────────────────────────────────│
│  [TITRE DU DOCUMENT]            No: XX-YYMM-###     │
│  Date: JJ MMM YYYY              Ref BA: PO-XXXX     │
│  Client: Nom du client                               │
│  Adresse: Adresse complete                           │
└──────────────────────────────────────────────────────┘
```

#### 4.2 Documents concernes

| Document | Titre PDF | Numero | Particularites corps |
|----------|-----------|--------|---------------------|
| **BT** | BON DE TRAVAIL | BT-YYMM-### | Heures + materiaux + description |
| **BL** | BON DE LIVRAISON | BL-YYMM-### | Materiaux livres (qte cmd vs qte livree) |
| **BCC** | CONFIRMATION DE COMMANDE | BCC-YYMM-### (ou ref BA) | Items + B/O + delai + taxes |
| **Soumission** | SOUMISSION | YYMM-### | Items + prix + taxes |
| **AF** | BON DE COMMANDE FOURNISSEUR | AF-YYMM-### | Items commandes au fournisseur |

**Note:** Le BT a un corps tres different (heures, description travail) - l'en-tete sera standardise mais le corps reste specifique. A discuter pour les details.

#### 4.3 Approche technique recommandee

**Option A - Migrer tout vers jsPDF (recommande):**
- Creer un module partage `lib/services/pdf-common.js` avec:
  - `addStandardHeader(doc, title, docNumber, date, client)`
  - `addStandardFooter(doc, pageNumber, totalPages)`
  - Constantes: couleurs, polices, marges
- Chaque document specialise son corps
- Plus de controle sur le rendu

**Option B - Template HTML unifie:**
- Template HTML partage pour l'en-tete
- Chaque document injecte son contenu
- Moins de controle, depend du navigateur

#### 4.4 Plan d'implementation

**Etape #1 - Creer module partage**
- `lib/services/pdf-common.js` avec fonctions d'en-tete/footer standardisees
- Extraire la logique d'en-tete existante de `email-service.js`

**Etape #2 - Migrer BT vers le module partage**
- Refactorer `email-service.js` pour utiliser `pdf-common.js`
- Verifier que le PDF BT reste identique visuellement

**Etape #3 - Creer PDF BL avec module partage**
- Le nouveau BL utilise directement `pdf-common.js`
- Plus besoin de HTML+print

**Etape #4 - Migrer Soumission et AF**
- Remplacer HTML+print par jsPDF + module partage
- Adapter le corps de chaque document

---

### 5. Changement automatique de statut des soumissions (Priorite: Haute - demande utilisateur)

**Demande (2026-02-07):** Quand un BA est associe a une soumission, le statut de la soumission doit changer automatiquement.

**Situation actuelle:**
- Statuts soumission: `draft`, `accepted`, `rejected`
- Le lien BA ↔ soumission est via `purchase_orders.submission_no` (texte)
- L'import de soumission dans un BA importe TOUS les items (pas de selection)
- Le statut soumission ne change pas automatiquement
- Pas de reference croisee BA dans la soumission

#### 5.1 Changements demandes

1. **Import partiel**: Pouvoir selectionner SEULEMENT certains items de la soumission
2. **Changement auto de statut**: Soumission → "Acceptee" apres import dans un BA
3. **Reference croisee**: Voir le numero de BA dans le formulaire soumission

#### 5.2 Plan d'implementation

**Etape #1 - Import partiel des items de soumission dans BA**

Modifier le modal d'import de soumission dans BA:
- Afficher tous les items de la soumission avec checkboxes
- L'utilisateur coche les items a importer
- Champ quantite modifiable par item (import partiel de quantite aussi)
- Bouton "Importer les items selectionnes"

```javascript
// Modal d'import ameliore
items.map(item => ({
  ...item,
  selected: false,        // Checkbox
  import_quantity: item.quantity  // Quantite a importer (modifiable)
}))
```

**Etape #2 - Changement automatique du statut soumission**

Apres l'import dans un BA:
```javascript
// Apres import reussi des items
await supabase
  .from('submissions')
  .update({ status: 'accepted' })
  .eq('submission_number', submissionNumber);
```

**Quand changer le statut:**
- Des qu'au moins 1 item est importe → statut = "accepted"
- Optionnel: statut "partially_accepted" si seulement certains items importes

**Etape #3 - Reference croisee BA dans la soumission**

**Nouveau champ dans la table `submissions`:**
```sql
ALTER TABLE submissions ADD COLUMN linked_po_numbers TEXT[];
-- Ou JSONB: ["PO-2026-001", "PO-2026-003"]
```

**Affichage dans SoumissionsManager.js:**
- Nouveau champ en lecture seule: "BA associe(s): PO-2026-001"
- Clicable pour naviguer vers le BA
- Rempli automatiquement lors de l'import

```javascript
// Lors de l'import dans BA
await supabase
  .from('submissions')
  .update({
    status: 'accepted',
    linked_po_numbers: [...existing, poNumber]
  })
  .eq('submission_number', submissionNumber);
```

#### 5.3 Impact sur les fichiers existants

| Fichier | Modification |
|---------|-------------|
| `components/PurchaseOrderModal.js` | Modal import avec selection partielle |
| `components/SoumissionsManager.js` | Afficher BA associe(s), lien clicable |
| `submissions` table | Nouveau champ `linked_po_numbers` (JSONB ou TEXT[]) |
| `components/SupplierPurchaseHooks.js` | Mise a jour du import dans AF aussi |

---

### 6. Simplification Prix Jobe (Priorite: Haute - demande utilisateur)

**Probleme actuel:** Le workflow Prix Jobe est complexe et genere deux PDFs differents.

**Propositions:**

**Option A - Checkbox simple:**
- Ajouter une checkbox "Masquer details au client" sur le BT
- Un seul email, le PDF client est simplifie
- Le PDF complet reste accessible dans l'app

**Option B - Mode "Forfait":**
- Nouveau type de BT: "Forfait"
- Interface simplifiee: juste titre + montant forfaitaire
- Pas de suivi temps/materiaux (ou optionnel en interne)
- PDF minimaliste pour le client

**Recommandation:** Option A est plus simple a implementer et garde la flexibilite.

**Note (2026-09-17):** côté **Facturation**, le cas Jobé est maintenant couvert par le « Détail du
forfait (interne) » de l'éditeur de facture — voir la section « Facturation Prix Jobé — Détail
interne du forfait » en fin de document. Le workflow BT (2 PDF) reste inchangé.

### 7. Systeme de Restauration (Priorite: Moyenne)

**Etat actuel:** L'endpoint `/api/admin/restore` existe mais n'a jamais ete teste.

**Recommandations:**
1. **Tester le restore** sur un environnement de test
2. **Creer une page admin** `/admin/backup` avec:
   - Liste des backups disponibles
   - Bouton "Restaurer" avec confirmation
   - Log des restaurations

3. **Ameliorer le backup:**
   - Stocker les backups dans Supabase Storage (pas juste email)
   - Retention: garder 30 jours de backups
   - ~~Verification d'integrite~~ ✅ COMPLETE (2026-09-21)
   - Migrer les PDF joints aux BA (`purchase_orders.files`, base64) vers Supabase Storage — ils sont
     EXCLUS du backup depuis la v3.0.0 (leur lecture faisait expirer la requete et saturait l'instance)

**Correctif backup (2026-09-21):**
- `app/api/cron/backup/route.ts` v3.0.0 — pagination (fin de la coupure a 1000 lignes: products,
  work_order_materials, inventory_movements), exclusion de `purchase_orders.files` (les BA etaient
  ABSENTS de chaque backup depuis au moins le 26 juillet: « statement timeout »), lecture 3 tables a la
  fois, controle d'integrite (lu vs compte exact), courriel « INCOMPLET » + HTTP 500 si une table manque
- `.github/workflows/weekly-backup.yml` — delai 420 s, duree affichee, verifie `"success":true`

### 8. Dashboard/Tableau de Bord (Priorite: Moyenne)

**Decision (2026-02-07):** Integrer un mini-dashboard (bandeau alertes) dans la page BT/BL plutot qu'une page separee.

**Elements integres dans la liste BT/BL:**
- BA en cours sans commande AF (orphelins)
- AF recus sans livraison (materiel en attente)
- BT/BL en brouillon depuis longtemps

**Dashboard complet (futur, si besoin):**
- Page d'accueil avec raccourcis: +Nouveau BT, +Nouveau BL, +Nouveau BA
- BT/BL en cours (non signes)
- AF en attente de reception
- Alertes stock bas
- Statistiques du mois (heures, revenus)

### 9. ~~Rapports & Statistiques de Ventes - Phase 1 MVP~~ ✅ COMPLETE (2026-02-24)

**Plan detaille:** Voir `Rapports_Statistiques.md`

**Objectif:** Module complet de rapports permettant de visualiser les couts, prix de vente et marges de profit pour chaque BT, BL et Soumission.

**Phase 1 - MVP:** ✅ COMPLETE (2026-02-24)
- [x] Nouvel onglet "Statistiques" dans la navigation
- [x] Page `/(protected)/statistiques` avec tableau de ventes
- [x] API `/api/statistics` avec requetes agregees cote serveur
- [x] Filtres: type document, periode, client, N° document, description, item/produit
- [x] Bandeau resume (revenus, couts, marge $, marge %)
- [x] Export PDF du rapport (via pdf-common.js + jsPDF)

**Implementation completee (2026-02-24):**
- `app/api/statistics/route.js` - API endpoint avec requetes BT/BL/Soumissions, filtres, tri, pagination
- `components/statistics/StatisticsManager.js` - Composant principal orchestrant filtres + rapport + PDF
- `components/statistics/StatisticsFilters.js` - Filtres: type, dates, client, N° doc, description, produit, tri
- `components/statistics/SalesReport.js` - Tableau desktop + cartes mobile + bandeau resume + pagination
- `components/statistics/StatisticsPDFExport.js` - Generation PDF avec pdf-common.js
- `app/(protected)/statistiques/page.js` - Page protegee
- `components/Navigation.js` - Ajout onglet Statistiques (icone BarChart3)

**Phase 2 - Ameliorations:**
- [ ] Migration SQL: ajouter `cost_price` aux tables `work_order_materials` et `delivery_note_materials`
- [ ] Drill-down (detail par document dans panneau lateral)
- [ ] Graphiques visuels (revenus/couts par mois, marge, repartition clients)
- [ ] Filtres avances (BA lie, statut, Prix Jobe)
- [x] Sous-onglet Financier base sur les factures (Phase D) ✅ COMPLETE (2026-02-27)
  - Revenus par mois, par client, factures en attente, export PDF

**Phase 3 - Rapports avances (futurs):**
- [ ] Rapport par produit (par groupe ou individuellement)
- [ ] Rapport heures travaillees (heures brutes vs facturees, surcharges, par client)
- [ ] Tableau de bord avec widgets resume

---

## Securite

### Points OK
- Authentification Supabase fonctionnelle
- Middleware de protection des routes
- Client admin separe pour server-side

### A Verifier/Ameliorer

1. **RLS Supabase:** Verifier que les Row Level Security policies sont actives sur toutes les tables.

2. **Validation des entrees:** Ajouter une validation cote serveur pour:
   - Emails (format valide)
   - Numeros de telephone
   - Montants (nombres positifs)

3. **CRON_SECRET:** S'assurer que ce secret est different en production et dev.

---

## Performance

### Optimisations Suggérées

1. **Pagination:** Ajouter de la pagination pour les listes longues (BT, BA, AF)

2. ~~**Indexes BD inventaire**~~ ✅ COMPLETE (2026-02-12)
   - [x] `products.product_id`, `products.description`, `products.product_group`
   - [x] `non_inventory_items.product_id`, `non_inventory_items.description`
   - [ ] `work_orders.client_id`, `work_orders.status`, `work_orders.work_date`
   - [ ] `purchase_orders.client_id`

3. ~~**Recherche serveur inventaire**~~ ✅ COMPLETE (2026-02-12)
   **Implementation completee (2026-02-12):**
   - `app/api/products/search/route.js` (v1.0.0) - API recherche serveur (3 modes: search, all, group)
   - `app/api/products/groups/route.js` (v1.0.0) - API groupes produits distincts
   - `components/InventoryManager.js` (v3.0.0) - Refonte: page vide au depart, recherche debounce 300ms, charger tout/par groupe
   - `supabase/migrations/add_inventory_search_indexes.sql` (v1.0.0) - Indexes pour recherche rapide
   **Avant:** Chargement de ~7000 produits au mount (lent sur tablette)
   **Apres:** Recherche serveur rapide, max 50 resultats, ou chargement cible par groupe

4. **Cache logo:** Le logo est deja cache en base64 au demarrage - c'est bien.

5. **Lazy loading:** Pour les listes avec beaucoup d'items, considerer le virtual scrolling.

---

## Tests

### Etat Actuel
Pas de tests automatises detectes.

### Recommandations

1. **Tests Critiques a Ajouter:**
   - Generation PDF (format correct, logo present)
   - Calcul arrondi quart d'heure
   - Envoi email (mock Resend)
   - Workflow signature

2. **Outils Suggeres:**
   - Jest + React Testing Library pour les composants
   - Playwright pour les tests E2E (workflow BT complet)

---

## Plan d'Action Suggere

### Phase 1 - Corrections Immediates ✅ COMPLETE (2026-02-07)
- [x] Supprimer le code duplique `formatQuebecDateTime`
- [x] Clarifier la terminologie BA/AF dans l'interface ("Nouvel Achat Fourn.")
- [x] Synchroniser champs redondants client_name/supplier_name
- [x] Corriger bug `COMPANY_EMAIL` dans send-inventory-report
- [x] Supprimer code duplique dans work-orders GET (double error check + double return)
- [x] Standardiser `ok: true` → `success: true` dans save-client
- [x] Optimisation mobile WorkOrderForm.js (voir details ci-dessous)
- [ ] Tester manuellement `/api/admin/restore`
- [ ] Documenter les resultats du test restore

#### Optimisation mobile BT (2026-02-07)

**Fichiers modifies:** `WorkOrderForm.js`, `TimeTracker.js`

**Corrections effectuees:**
1. **Emails debordent sur mobile:** `break-all` + `min-w-0` + label/email empiles au lieu de cote a cote
2. **Bouton selection client trop petit:** Dropdown pleine largeur, boutons Actualiser/Modifier/Nouveau en dessous avec labels texte sur mobile
3. **Bouton Sauvegarder:** Agrandi, pleine largeur, couleur verte (`bg-green-600`)
4. **Boutons Presenter/Annuler:** `grid grid-cols-2` cote a cote, meme taille, Annuler en rouge
5. **Boutons bas de page:** Meme style que les boutons du haut (suppression duplication visuelle)
6. **Bouton "Commencer et sauvegarder":** Nouveau bouton bleu sous "Commencer nouvelle session" dans TimeTracker
7. **Touch targets:** Checkboxes emails agrandies `w-5 h-5`, boutons minimum `py-3`, selecteur client `py-3`
8. **Info workflow supprimee:** Bloc "Workflow Terrain" retire en bas (prend de la place inutile sur mobile)

### Phase 2 - Ameliorations Court Terme (1-2 semaines)
- [ ] Simplifier le workflow Prix Jobe (Option A)
- [ ] Ajouter validation emails cotes serveur
- [ ] Standardiser gestion erreurs API pour routes retournant arrays bruts (purchase-orders, clients, products)

### ~~Phase 3 - Bon de Livraison (BL) - Fonctionnalite principale (Section 1)~~ ✅ QUASI-COMPLETE (2026-02-17)
- [x] Creer table `delivery_notes` + `delivery_note_materials` (SQL + RLS) - PR #42 (2026-02-13)
- [x] Creer API CRUD `/api/delivery-notes` + `/api/delivery-notes/[id]` - PR #42
- [x] Creer composant `DeliveryNoteForm.js` (formulaire BL) - PR #42-#47 (iterations multiples)
- [x] Integrer import materiaux depuis BA (client_po_items) - PR #42
- [x] Integrer import materiaux depuis soumission - PR #47 (bouton "Ajout de soumission" avec checkboxes selectifs)
- [x] Modifier la page liste `/bons-travail` (bouton +Nouveau BL, filtre type, icones) - PR #42, #45
- [x] Creer pages: `/bons-travail/nouveau-bl`, `/bons-travail/bl/[id]/modifier` - PR #42
- [x] Creer API signature: `/api/delivery-notes/[id]/signature` + `/complete-signature` - PR #42
- [x] Creer page publique signature: `/bons-travail/bl/[id]/client` - PR #42, #43 (refonte vue client), #51 (fix)
- [x] Creer API envoi email + PDF + inventaire OUT: `/api/delivery-notes/[id]/send-email` - PR #42, #50 (suivi BA)
- [x] Generer PDF bon de livraison (format specifique BL) - PR #42 (via `email-service.js`)
- [ ] Ajouter bandeau alertes (BA orphelins, AF recus sans livraison)
- [x] Tester sur tablette et mobile (responsive critique) - PR #44, #45, #46 (corrections UI multiples)

**Fonctionnalites BL supplementaires implementees:**
- Bouton "Ajout de fournisseur" dans BL pour lier un AF - PR #50
- Suivi livraison BL→BA: quantites livrees remontent dans le BA - PR #50
- Fix statut BL `signed`→`sent` apres envoi email - PR #51
- Fix formulaire BL ne ferme plus automatiquement apres signature - PR #51
- Refonte vue client BL identique au BT (en-tete BON DE LIVRAISON, bouton Fermer) - PR #43
- Boutons Sauvegarder/Presenter/Annuler en haut + bas du formulaire BL - PR #44
- Header orange compact liste BT/BL sur une seule ligne - PR #45
- Dropdown client par `client_name`, description suggestions - PR #46

### Phase 4 - TimeTracker surcharges (Section 2) ✅ COMPLETE (2026-02-10)
- [x] #1: Ajouter checkbox "Appliquer tarifs speciaux" dans TimeTracker
- [x] #2: Creer `lib/utils/holidays.js` (jours feries Quebec)
- [x] #3: Implementer detection auto (samedi/dimanche/soir/ferie)
- [x] #4: Appliquer minimums (3h weekend/ferie, 2h soir)
- [x] #5: Afficher badges dans TimeTracker (Samedi, Dimanche, Soir, Jour ferie)
- [x] #6: Mettre a jour le PDF BT pour afficher les mentions de surcharge

### Phase 5 - Statut soumissions + import partiel (Section 5) — PARTIELLEMENT COMPLETE
- [ ] #1: Modal import soumission avec selection partielle (checkboxes par item) — EN ATTENTE
- [ ] #2: Changement auto statut soumission → "Acceptee" apres import — EN ATTENTE
- [ ] #3: Ajouter champ `linked_po_numbers` dans table `submissions` — EN ATTENTE
- [ ] #4: Afficher BA associe(s) dans le formulaire soumission — EN ATTENTE

**Ameliorations UX soumissions complétées (avril 2026):**
- [x] Desktop: ligne cliquable + dropdown statut inline (commit 0782a4b)
- [x] Bouton "Gestion des Soumissions" en SplitView depuis formulaire AF (commit 2cfb0f1)
- [x] SplitView soumissions: clic sur ligne ouvre le détail + bouton retour (commit 11282ad)
- [x] Soumissions: clic ligne ouvre modal (retrait édition inline) + calculateur % de marge (commit 3e833e1)
- [x] Fix édition soumissions (PR #109)

### Phase 6 - BCC Confirmation de commande client (Section 3) ✅ COMPLETE (2026-02-09, mis a jour 2026-02-16)
- [x] #1: Bouton "Confirmation commande" dans PurchaseOrderModal
- [x] #2: Modal/formulaire BCC avec import items depuis BA + AF
- [x] #3: Calcul B/O, qte livree, delai par item + colonne "En Main" (stock) (2026-02-12)
- [x] #4: Generation PDF BCC (en-tete standardise)
- [x] #5: API envoi email confirmation au client
- [x] #6: Suivi BCC - Indicateur dans liste BA + badge onglet BCC (2026-02-12)
- [x] #7: Historique envois BCC dans modal BCC (date, destinataires, montant) (2026-02-12)
- [x] #8: PDF BCC sauvegarde dans onglet Docs du BA (2026-02-12)
- [x] #9: Migration `bcc_sent_count` + `bcc_history` sur `purchase_orders` (2026-02-12)
- [x] #10: Historique detaille des articles envoyes par BCC + bouton Renvoyer (2026-02-16, PR #49)
- [x] #11: Indicateur BCC repositionne a gauche de la date dans la liste BA (2026-02-12, PR #41)

### Phase 7 - Standardisation PDF (Section 4)
- [ ] #1: Creer module partage `lib/services/pdf-common.js`
- [ ] #2: Migrer BT pour utiliser le module partage (en-tete)
- [ ] #3: Creer PDF BL avec module partage
- [ ] #4: Creer PDF BCC avec module partage
- [ ] #5: Migrer Soumission HTML→jsPDF
- [ ] #6: Migrer AF HTML→jsPDF

### Phase 8 - Panneau lateral Split View ✅ COMPLETE (2026-02-16)
- [x] #1: Creer composants `SplitView/` (Context, Layout, Panel) - PR #48
- [x] #2: Panneau BA inline (voir BA depuis AF sans quitter la page) - PR #48
- [x] #3: Panneau AF inline - PR #48
- [x] #4: Panneau Soumission inline - PR #48
- [x] #5: Lien BA dans formulaire AF ouvre le panneau lateral - PR #48
- [x] #6: Sauvegarde AF avant envoi email BCC depuis panneau - PR #48
- [x] #7: Rafraichissement auto du BA dans le panneau apres envoi BCC - PR #48

**Implementation (2026-02-16):**
- `components/SplitView/SplitViewContext.js` - Context React (openPanel, closePanel, replacePanel, emitPanelEvent)
- `components/SplitView/SplitViewLayout.js` - Layout principal (main + panneau cote a cote)
- `components/SplitView/SplitViewPanel.js` - Panneau droit glissant
- `components/SplitView/PanelPurchaseOrder.js` - BA dans le panneau
- `components/SplitView/PanelSupplierPurchase.js` - AF dans le panneau
- `components/SplitView/PanelSoumission.js` - Soumission dans le panneau
- `components/SplitView/ReferenceLink.js` - Composant lien reference cliquable
- `components/SplitView/ClientSplitViewWrapper.js` - Wrapper client
- `app/layout.js` modifie pour ajouter `SplitViewProvider` global

### Phase 9 - Reception directe + Ajustement inventaire ✅ COMPLETE (2026-02-18)
- [x] #1: Modal reception directe sans AF (`DirectReceiptModal.js`) - PR #52
- [x] #2: Mode "Ajustement" (+/-) pour corrections d'inventaire (prise d'inventaire) - PR #52
- [x] #3: Recherche produits existants + creation nouveaux produits depuis le modal - PR #52
- [x] #4: Mouvements inventaire avec `reference_type = 'direct_receipt'` - PR #52
- [x] #5: Decalage historique des prix (price shift) lors de la reception - PR #52
- [x] #6: Traduction 'direct_receipt' dans historique des mouvements - PR #52
- [x] #7: Fix caracteres Unicode echappes dans le modal - PR #52

**Implementation (2026-02-18):**
- `components/DirectReceiptModal.js` (v1.1.0) - Modal complet avec recherche, creation produit, reception/ajustement
- `components/SupplierPurchaseManager.js` - Bouton "Reception directe" remplace "Test Email Quotidien"

### Phase 10 - Historique des prix produits ✅ COMPLETE (2026-02-11)
- [x] #1: Utilitaire decalage prix `lib/utils/priceShift.js` - PR #36
- [x] #2: 3 niveaux historiques: `cost_price_1st/2nd/3rd`, `selling_price_1st/2nd/3rd` - PR #36
- [x] #3: Modal inventaire unifie (clic sur ligne ouvre le modal) - PR #36
- [x] #4: Description produit modifiable depuis le modal - PR #36
- [x] #5: Champ "Fournisseur" (supplier) ajoute dans produits - PR #37
- [x] #6: "Dernier fournisseur" affiche automatiquement lors de la reception AF - PR #37
- [x] #7: Quantites en main/commande/reservee dans recherche produits AF - PR #39
- [x] #8: Migration `add_price_history_columns.sql` (6 colonnes par table) - PR #36

### Phase 11 - Ameliorations post
- [ ] Deprecier l'ancien modal `DeliverySlipModal.js` dans BA
- [ ] Page admin backup/restore
- [ ] Dashboard complet (si le bandeau alertes ne suffit pas)
- [ ] Bandeau alertes BA orphelins / AF recus sans livraison (reste de Phase 3)

### ~~Phase 12 - Rapports & Statistiques de Ventes - Phase 1 MVP (Section 9)~~ ✅ COMPLETE (2026-02-24)
- [x] #1: Creer page `/(protected)/statistiques/page.js`
- [x] #2: Creer API `/api/statistics/route.js` avec requetes agregees
- [x] #3: Creer composant `StatisticsManager.js` (tableau ventes + filtres)
- [x] #4: Implémenter filtres (type, date, client, N° document, description, item)
- [x] #5: Bandeau resume (totaux revenus, couts, marge)
- [x] #6: Ajouter onglet "Statistiques" dans `Navigation.js`
- [x] #7: Export PDF rapport via `pdf-common.js`

### Phase 13 - Rapports & Statistiques Phase 2 (Ameliorations)
- [x] Sous-onglet Financier (factures) dans Statistiques ✅ COMPLETE (2026-02-27)
  - `app/api/statistics/financial/route.js` — API statistiques financieres
  - `components/statistics/FinancialStatistics.js` — Orchestrateur
  - `components/statistics/FinancialFilters.js` — Filtres financiers
  - `components/statistics/FinancialReport.js` — 3 vues (par mois, par client, en attente)
  - `components/statistics/FinancialPDFExport.js` — Export PDF
  - `components/statistics/StatisticsManager.js` v2.0.0 — 2 sous-onglets
- [ ] #8: Migration SQL `cost_price` sur materiaux BT/BL
- [ ] #9: Drill-down detail par document
- [ ] #10: Graphiques visuels (Recharts ou Chart.js)
- [ ] #11: Rapport par produit/groupe
- [ ] #12: Rapport heures travaillees
- [ ] #13: Tableau de bord widgets

### Phase 13 - Qualite Long Terme (ongoing)
- [ ] Migration progressive vers TypeScript
- [ ] Ajout de tests automatises
- [ ] Documentation API (Swagger/OpenAPI)

### Phase 13 - Mode Sombre (Dark Mode) ✅ COMPLETE (2026-02-22)

**Demande:** Ajouter un mode sombre a toute l'application pour le confort visuel en conditions de faible lumiere (terrain le soir, etc.).

**Implementation completee (2026-02-22) - branche `claude/add-dark-mode-support-FvcFv`:**

**Infrastructure:**
- `tailwind.config.js` - `darkMode: 'class'` active
- `app/globals.css` - `color-scheme: dark` dans `@layer base`
- `package.json` - dependance `next-themes` ajoutee
- `components/ThemeProvider.js` (v1.0.0, NOUVEAU) - wrapper `next-themes` avec `attribute="class" defaultTheme="system" enableSystem`
- `app/layout.js` - ThemeProvider integre, `suppressHydrationWarning` sur `<html>`, classes `dark:bg-gray-950 dark:text-gray-100` sur `<body>`
- `app/(protected)/parametres/page.js` (v1.0.0, NOUVEAU) - page de selection du theme (Systeme auto / Clair / Sombre)
- Navigation - lien "Parametres" (icone Settings) ajoute

**Composants migres (classes Tailwind `dark:`):**
- `components/Navigation.js` - dark mode nav + icone Settings
- `components/work-orders/WorkOrderForm.js` - formulaire BT complet (~104 classes `dark:`)
- `components/work-orders/TimeTracker.js` - suivi temps, sessions, modal edition (~60 classes `dark:`)
- `components/work-orders/MaterialSelector.js` - liste materiaux, modals recherche/edition (~88 classes `dark:`)
- `components/delivery-notes/DeliveryNoteForm.js` - formulaire BL complet (~90 classes `dark:`)
- `components/delivery-notes/DeliveryNoteClientView.js` - vue client signature BL (~86 classes `dark:`)
- `components/DirectReceiptModal.js` - reception directe + ajustement (~113 classes `dark:`)
- `components/SupplierReceiptModal.js` - reception AF (~85 classes `dark:`)
- `components/PurchaseOrder/BCCConfirmationModal.js` - confirmation commande (~130 classes `dark:`)
- `components/ClientModal.js` - gestion client (~106 classes `dark:`)
- `components/PurchaseOrderModal.js` - modal BA complet (~243 classes `dark:`)
- `components/SoumissionsManager.js` - gestion soumissions (~128 classes `dark:`)
- `components/DeliverySlipModal.js` - ancien modal BL (~36 classes `dark:`)
- `components/ClientPOManager.js` - gestionnaire BA client (~62 classes `dark:`)
- `components/ClientManager.js` - gestion clients
- `components/InventoryManager.js` - gestion inventaire
- `components/SupplierPurchaseManager.js` - gestion AF
- `components/SupplierPurchaseForms.js` - formulaires AF
- `components/SplitView/SplitViewPanel.js` - panneau lateral
- `app/bons-travail/page.js` - liste BT/BL
- `app/login/page.js` - page connexion

**Pattern standard applique:**
```
bg-white      → dark:bg-gray-900  (containers principaux)
bg-gray-50    → dark:bg-gray-800  (sections, cartes)
bg-gray-100   → dark:bg-gray-800  (fonds secondaires)
text-gray-900 → dark:text-gray-100
text-gray-700 → dark:text-gray-300
text-gray-500 → dark:text-gray-400
border-gray-200 → dark:border-gray-700
border-gray-300 → dark:border-gray-600
input fields  → dark:bg-gray-800 dark:text-gray-100 dark:border-gray-600
bg-red-50     → dark:bg-red-900/20 (alertes)
bg-green-50   → dark:bg-green-900/20 (succes)
bg-yellow-50  → dark:bg-yellow-900/20 (avertissements)
```

**A verifier / ajuster post-merge:**
- [ ] Tester visuellement sur tablette (mode sombre ON) - focus BT et BL (95% mobile)
- [ ] Verifier les badges de statut (couleurs pastel en mode sombre)
- [ ] `WorkOrderList.js` et `WorkOrderClientView.js` non migres (pages peu utilisees)
- [ ] Ajuster si des couleurs semblent incorrectes apres test terrain
- [x] AF (2026-10-09): fenêtre « Importer depuis une Soumission » (texte noir sur fond noir, cases
      illisibles, tableau blanc), formulaire Nouveau/Modifier Fournisseur, badges de statut, boutons
      Modifier/Supprimer (adresses + fournisseurs) → `SupplierPurchaseManager.js` v1.4.1 +
      `SupplierPurchaseForms.js` v1.10.1
- [x] Passe complète (2026-10-09): scan automatique de tous les composants/pages pour les classes claires
      sans variante `dark:` (fonds blanc/gris/pastel, textes gris foncé, badges de statut) → 0 restant.
      Fichiers: `SoumissionsManager.js` v2.6.1, `InventoryManager.js` v3.15.1, `ClientPOManager.js` v1.2.1,
      `work-orders/ClientSelect.js` v1.0.1 (sélecteur de client BT/BL), `TimeTracker.js` v2.3.1,
      `MaterialSelector.js` v1.9.1, `WorkOrderClientView.js` v2.3.1, `DeliveryNoteClientView.js` v2.11.1,
      `ConnectionStatus.js` v1.0.1, `PurchaseOrderModal.js` v1.2.2, SplitView (`PanelSoumission` v1.1.1,
      `PanelSoumissionsList` v1.0.1, `PanelSupplierPurchase` v1.0.1, `PanelWorkOrder` v2.1.1,
      `PanelDeliveryNote` v2.1.1, `ReferenceLink` v1.0.1), pages BT/BL (`nouveau`, `nouveau-bl`,
      `[id]/modifier`, `bl/[id]/modifier`, `[id]/client`, `bl/[id]/client`), AF (`SupplierPurchaseManager`
      v1.4.2, `SupplierPurchaseForms` v1.10.2). Exclus volontairement: boutons blancs sur les bandeaux
      dégradés (lisibles dans les 2 modes), `WorkOrderList.js` (composant non importé, code mort)

### ~~Phase 14 - Navigation mobile + SplitView tablette~~ ✅ COMPLETE (2026-03-01)
- [x] #1: Navigation mobile Option A - Menu "Plus" pour modules bureau (bottom sheet)
- [x] #2: Fix SplitView tablette - panneau overlay glissant depuis la droite
- [x] #3: Fix SplitView mobile - overlay plein ecran
- [x] #4: Animations slide-up (bottom sheet) et slide-in-right (panneau overlay)

**Implementation completee (2026-03-01):**
- `components/Navigation.js` (v2.0.0) - Mobile: BA + BT + Clients + bouton "Plus" → bottom sheet avec Soumissions, Inventaire, Achat, Stats, Facturation, Parametres
- `components/SplitView/ClientSplitViewWrapper.js` (v2.0.0) - Desktop: 55/45 split inchange. Tablette/Mobile: overlay fixe avec backdrop, fermeture au clic exterieur
- `tailwind.config.js` - Ajout animations `slide-up` et `slide-in-right`

**Probleme resolu:** Sur tablette (<1024px), le panneau SplitView etait cache (`hidden lg:block`) mais `panelOpen=true` retrecissait le contenu principal a 55%. Le panneau etait invisible et impossible a fermer. Solution: detection JS de la taille d'ecran, mode overlay sur tablette/mobile.

---

## Reponses de l'Utilisateur (2026-02-05)

### 1. Stockage backups
**Reponse:** Email (garder le systeme actuel)

### 2. Multi-utilisateurs
**Reponse:** Oui, prevu a l'avenir

**Impact:** Necessitera:
- Systeme de permissions/roles (admin, technicien, bureau)
- RLS Supabase par utilisateur
- Audit trail (qui a modifie quoi)

### 3. Usage Mobile vs Desktop

| Module | Desktop | Mobile | Details Mobile |
|--------|---------|--------|----------------|
| Clients | 20% | 80% | - |
| Soumissions | 95% | 5% | - |
| Inventaire | 95% | 5% | - |
| Achats (AF) | 95% | 5% | - |
| **Bons de Travail** | **5%** | **95%** | 75% Tablette, 25% Pixel 8 |
| Gestion Client | 50% | 50% | - |

**Impact:** Le module **Bons de Travail est critique pour mobile/tablette**.
Priorite a l'optimisation responsive pour:
- WorkOrderForm.js
- TimeTracker.js
- MaterialSelector.js
- Page signature client

### 4. Rapports
**Reponse:**
- Rapport Achats: OK
- Rapport hebdomadaire: A modifier

**Action:** Revoir le format du rapport hebdomadaire dans une future session.

### 5. Historique
**Reponse:** Garder tout l'historique si possible

**Impact:**
- Pas de purge automatique
- Prevoir archivage si volume important (>10 000 BT)
- Pagination obligatoire pour les listes

---

## Prochaines Actions Prioritaires

Basees sur les reponses et decisions (2026-02-07), mis a jour 2026-05-19:

### Complétées (récap rapide)
1. ~~**Bon de Livraison (BL) integre dans BT**~~ - ✅ Phase 3 COMPLETE (2026-02-17, PR #42-#51) — reste bandeau alertes
2. ~~**TimeTracker surcharges soir/weekend/ferie**~~ - ✅ Phase 4 COMPLETE (2026-02-10)
3. ~~**BCC Confirmation de commande client**~~ - ✅ Phase 6 COMPLETE (2026-02-09)
4. ~~**Panneau lateral Split View**~~ - ✅ Phase 8 COMPLETE (2026-02-16, PR #48)
5. ~~**Reception directe + Ajustement inventaire**~~ - ✅ Phase 9 COMPLETE (2026-02-18, PR #52)
6. ~~**Historique des prix produits**~~ - ✅ Phase 10 COMPLETE (2026-02-11)
7. ~~**Mode Sombre (Dark Mode)**~~ - ✅ COMPLETE (2026-02-22)
8. ~~**Rapports & Statistiques Phase 1 MVP**~~ - ✅ COMPLETE (2026-02-24)
9. ~~**Facturation (Phases A-E: Settings/Taux/Tarification + Module facturation + Acomba + Stats Financier + Numéros SplitView)**~~ - ✅ TOUT COMPLETE (2026-02-27, voir `Facturation_Taux_Statistiques.md`)
10. ~~**Navigation mobile Option A + SplitView tablette**~~ - ✅ COMPLETE (2026-03-01)
11. ~~**Gestion Backorder BL**~~ - ✅ COMPLETE (2026-03-03, corrigé 2026-03-06)
12. ~~**Refonte SplitView BT/BL (lecture)**~~ - ✅ COMPLETE (2026-04, PRs #100-#101)
13. ~~**Traçabilité modifications manuelles stock**~~ - ✅ COMPLETE (2026-04, PR #102)
14. ~~**Corrections inventaire BT/BL signés (double-compte Réservé, RLS, product_id NULL)**~~ - ✅ COMPLETE (2026-04-21, PRs #105-#108)
15. ~~**Améliorations Module Facturation post-MVP**~~ - ✅ COMPLETE (2026-04, voir 14.1-14.7 de `Facturation_Taux_Statistiques.md`)
16. ~~**Fix bouton Acomba (mark-external) FK invoice_id**~~ - ✅ COMPLETE (2026-05-19)

### En attente (priorité utilisateur)
17. **Statut soumissions + import partiel** - Phase 5 (demande 2026-02-07) — EN ATTENTE
    - Ameliorations UX déjà faites (clic ligne, dropdown statut, SplitView)
    - Reste: import partiel des items + changement auto "Acceptée" + ref croisée BA
18. **Standardisation PDF** - Phase 7 (demande 2026-02-07) — EN ATTENTE
    - `pdf-common.js` créé et utilisé par Facture/Statistiques/Acomba
    - Reste: migrer Soumission/AF de HTML+print vers jsPDF
19. **Bandeau alertes BT/BL** - reste de Phase 3 (BA orphelins, AF reçus sans livraison) — EN ATTENTE
20. **Simplification Prix Jobe** - Option A (demande 2026-02-07) — EN ATTENTE
21. **Migration SQL `cost_price` sur work_order_materials / delivery_note_materials** - Phase 2 statistiques — EN ATTENTE
22. **Drill-down complet par document dans statistiques** - Phase 2 — EN ATTENTE (partiellement via SplitView)
23. **Graphiques visuels statistiques** (Recharts/Chart.js) - Phase 2 — EN ATTENTE
24. **Rapport par produit + Rapport heures travaillées** - Phase 3 — EN ATTENTE
25. **Ajustements visuels Dark Mode** - Tester sur tablette, ajuster si besoin
26. **Optimisation mobile BT/BL** - Continu (95% mobile)
27. **Systeme permissions multi-utilisateurs** - Futur
28. **Revoir rapport hebdomadaire** - Futur
29. **Page admin backup/restore** - Tester `/api/admin/restore` jamais utilisé

---

## Decisions Architecturales

### 2026-02-07 - Bon de Livraison (BL)
- **Decision:** Option A - BL integre dans la page BT
- **Raison:** Martin oublierait les livraisons si BL est sur une page separee
- **Architecture:** Nouvelle table `delivery_notes` + composants separes dans `components/delivery-notes/`
- **UI:** Liste unifiee BT+BL avec filtre type, boutons +Nouveau BT et +Nouveau BL
- **Mini-dashboard:** Bandeau alertes BA orphelins/AF recus integre dans la liste
- **Ancien modal:** `DeliverySlipModal.js` garde fonctionnel, deprecie progressivement
  - ✅ 2026-02-11: Ajout déduction inventaire + mouvements inventory_movements dans DeliverySlipModal

### 2026-02-11 - Corrections inventaire et historique mouvements
- **DeliverySlipModal.js:** Ajout déduction `stock_qty` + création `inventory_movements` (OUT) lors de la création du BL
- **InventoryManager.js:** Ajout bouton "Hist." + modal historique des mouvements par produit (dates IN/OUT, résumé totaux)
- **Vérification AF (SupplierReceiptModal):** Confirmé fonctionnel - met à jour `stock_qty` et crée mouvements IN
- **Vérification BT (send-email):** Confirmé fonctionnel - déduit `stock_qty` et crée mouvements OUT

### 2026-02-07 - Nouvelles fonctionnalites demandees
- ~~**TimeTracker surcharges:** Checkbox optionnel, detection auto, minimums 2h/3h, jours feries QC~~ → ✅ COMPLETE 2026-02-10
- ~~**BCC:** Confirmation commande client, integre dans BA, envoi email+PDF~~ → ✅ COMPLETE 2026-02-09
- **PDF standardise:** Module partage `pdf-common.js`, migration progressive vers jsPDF
- **Statut soumissions:** Import partiel, changement auto "Acceptee", reference croisee BA

### 2026-02-13 a 2026-02-17 - Module BL complet (PR #42-#51)
- **BL complet:** Tables, API CRUD, formulaire, signature, envoi email, PDF, inventaire OUT
- **Vue client BL:** Refonte identique au BT avec en-tete BON DE LIVRAISON
- **Import soumission dans BL:** Bouton "Ajout de soumission" avec selection par checkboxes
- **Bouton AF dans BL:** Lier un AF depuis le formulaire BL
- **Suivi livraison BL→BA:** Quantites livrees remontent dans le BA lie
- **Fix:** Statut BL `signed`→`sent`, formulaire ne ferme plus apres signature

### 2026-02-16 - Panneau lateral Split View (PR #48)
- **Decision:** Panneau lateral droit pour voir BA/AF/Soumission sans quitter la page en cours
- **Raison:** Permettre de naviguer entre documents lies sans perdre le contexte (ex: depuis AF, voir le BA lie)
- **Architecture:** `SplitViewContext` global dans `app/layout.js` + composants `SplitView/`
- **Usage:** Depuis AF, clic sur lien BA ouvre le panneau lateral

### 2026-02-18 - Reception directe + Ajustement inventaire (PR #52)
- **Decision:** Modal de reception directe integre dans la page Achats
- **Raison:** Permettre de recevoir du materiel achete directement (comptoir, sans AF) et d'ajuster l'inventaire
- **Architecture:** `DirectReceiptModal.js` avec 2 modes: Reception (IN) et Ajustement (+/-)
- **Flux inventaire:** Mouvements `direct_receipt` + decalage historique prix

### 2026-03-03 - Gestion Backorder (BO) dans les Bons de Livraison
- **Decision:** Livraisons partielles avec creation automatique de BL de suivi apres signature
- **Raison:** Permettre de livrer partiellement une commande, visualiser ce qui manque, et generer un BL brouillon avec les quantites restantes
- **Architecture:** Colonnes `parent_bl_id`/`child_bl_id` sur delivery_notes, `ordered_quantity`/`previously_delivered` sur delivery_note_materials
- **Flux:** Import soumission/AF → set ordered_quantity → livrer partiellement → signature → auto-creation BL suivi en brouillon
- **Cascade:** Si le BL de suivi est lui aussi partiel → le meme mecanisme cree un 3e BL, etc.
- **Fichiers modifies:**
  - `supabase/migrations/20260303_add_backorder_columns.sql` — Migration SQL
  - `app/api/delivery-notes/route.js` v1.2.0 — POST/GET/DELETE
  - `app/api/delivery-notes/[id]/route.js` v1.1.0 — GET/PUT
  - `app/api/delivery-notes/[id]/complete-signature/route.js` v1.3.0 — Logique BO principale
  - `components/delivery-notes/DeliveryNoteForm.js` v2.8.0 — UI BO
  - `components/delivery-notes/DeliveryNoteClientView.js` v2.3.0 — Vue client BO
  - `app/bons-travail/page.js` v2.3.0 — Badge BO
  - `lib/services/email-service.js` v3.1.0 — PDF BO

### 2026-03-06 - Correction affichage Backorder (BO) dans les Bons de Livraison
- **Decision:** Suppression liste dupliquee BO, fusion en une seule liste de materiaux
- **Raison:** Items importes apparaissaient en double (cartes MaterialSelector + tableau BO separe)
- **Corrections apportees:**
  - Formulaire Martin: tableau compact BO (Code/Description/U/M/Commande/Expedie/B/O) + cartes pour items manuels
  - Vue client: colonne "A suivre" masquee si aucun BO restant
  - PDF: colonnes renommees Code/Description/U/M/Commande/Expedie/B/O
  - Bandeau livraison partielle deplace en haut du formulaire
  - Colonne "Deja livre" conditionnelle (uniquement BL de suivi)
- **Fichiers modifies:**
  - `components/delivery-notes/DeliveryNoteForm.js` v3.0.0 — Refonte affichage BO
  - `components/delivery-notes/DeliveryNoteClientView.js` v2.6.0 — Masquage colonne A suivre
  - `lib/services/email-service.js` v3.2.0 — Colonnes PDF BO corrigees

### 2026-04 - Améliorations Module Facturation (post-MVP)
- **Éditeur de facture v2:** Affichage coûtant unitaire + qté en main, code produit cliquable, modal inventaire éditable 3 onglets (commits bbecbc5, 54970ad, 95efc76)
- **Impression sans email:** Bouton imprimer facture + description BT/BL ajoutée sur facture (commit 74aeb91)
- **Verrouillage factures envoyées:** Lecture seule après envoi (commit 71cf966)
- **Prix matériaux BL:** Fix prix manquants sur factures depuis BL + priorisation prix BA + aperçu enrichi "À facturer" (commits 41ecfcf, 4f3798c, PR #98-#99)
- **Rapport Acomba PDF:** Fix colonnes coupées à droite (commit b1692d0, PR #88)

### 2026-04 - Refonte SplitView BT/BL + Traçabilité inventaire
- **SplitView BT/BL:** Refonte complète des panneaux de lecture pour refléter fidèlement les documents originaux (commit 896dffd, PRs #100-#101)
- **Fix matériaux invisibles dans SplitView BT/BL** (commit b916d2b)
- **Traçabilité modifications manuelles stock:** `inventory_movements` enregistre maintenant les ajustements manuels de `stock_qty` (commit 103810d, PR #102)
- **Fixes mouvements BT/BL:** colonne `name`→`reference_number`, `company_name`→`company`, UUID vs integer (commits 1ad02d4, 54bb000, c2b1268)
- **Script rattrapage mouvements manquants:** `/api/admin/backfill-movements` (commit 2dc9a36)

### 2026-04 - Améliorations diverses BT/BL/BA/BCC
- **BT Description courte session:** Optionnel (20 car.) par session (commit 3881800, PR #97)
- **BT recherche + persistance:** Recherche par Description + persistance état recherche/filtres/scroll dans liste BT/BL (commit 7948cad, PR #94)
- **Modal Modifier article:** Quantités (en main, en commande, réservé) affichées (commit 6174d82, PR #95)
- **BCC:** Quantité éditable avec sync vers Articles (commit c17e2bf, PR #96)
- **AF:** Info transport ajoutée + fix date N/A sur PDF bon de commande (commits 4a90de1, d99b75f, PR #93)
- **BA Client:** Filtre multi-sélection avec mémoire + fix mobile (commit 38697c8)
- **Produits:** Forcer majuscules sur descriptions/codes + notification auto-dismiss (commit ac02ba9, PR #87)
- **Champs texte:** Fix curseur qui saute à la fin lors de l'édition en majuscules (commit a5a6eea, PR #86)
- **Champs texte (tous):** Ajout attributs autoCorrect/autoCapitalize/spellCheck (commit 045509a, PR #84)
- **BT UX mobile une main:** Bouton session déplacé, sessions inversées, Prix Jobé sous TimeTracker (commit 27f2632)

### 2026-05-19 - Fix bug bouton "Acomba" (mark-external)
- **Probleme:** Bouton "Marquer facturé externement" (Acomba) sans effet, FK invoice_id bloquait l'UPDATE silencieusement
- **Fix:**
  - `supabase/migrations/20260519_drop_invoice_id_fk.sql` — Retire les contraintes FK sur `work_orders.invoice_id` et `delivery_notes.invoice_id` (pour autoriser la valeur sentinelle `-1` = facturé externement)
  - `app/api/invoices/mark-external/route.js` v1.1.0 — Remonte les erreurs DB au client au lieu de masquer l'échec
  - ⚠️ **Migration SQL à exécuter manuellement dans Supabase Dashboard**
- **Commit:** 7b04df5

### 2026-04-21 - Correction double-compte "Réservé" dans l'inventaire + outils de diagnostic
- **Probleme:** Items de BT/BL signés (stock deja décrémenté) comptaient encore dans "Réservé (BT/BL/Soum.)"
  → Double-compte: stock sorti + reserve = `Disponible réel` trop bas
- **Raison:** Depuis complete-signature v1.2.0 (2026-04-13), l'inventaire est deduit a la signature.
  Le calcul "Réservé" incluait encore les statuts `signed`/`pending_send` qui ont deja leur stock sorti.
- **Decision (Martin):** Approche simple par statut:
  - BT réservé: `draft` + `ready_for_signature` (un BT ouvert via URL publique passe en `ready_for_signature` via auto-correction dans `api/work-orders/[id]/public/route.js`)
  - BL réservé: `draft` + `ready_for_signature`
  - Soumissions: retirees du calcul (items souvent pas en stock, non pertinent pour l'inventaire physique)
- **Modele mental:** "Réservé" = items promis mais pas encore signés (stock encore en main).
  Une fois signé → stock parti → ne compte plus en reserve.
- **Outils de diagnostic ajoutes (v3.7.0):**
  - Bouton "Voir détail" a cote de la ligne "Réservé" dans le modal edition → popup listant
    chaque BT/BL qui réserve des unites (N°, statut, client, qte). Permet d'identifier la
    source des reservations fantomes.
  - Bouton "Avec réservé" dans la barre d'outils → charge uniquement les items avec au moins
    une reservation active. Permet de faire un audit rapide de toutes les reservations.
- **Fichiers modifies:**
  - `components/InventoryManager.js` v3.7.0 — Filtres statuts BT/BL, retrait soumissions,
    labels UI mis a jour, outils de diagnostic (modal + filtre)
  - `CLAUDE.md` — Ajout bug corrige dans section "Bugs connus"

### 2026-06-01 - Voyant marge faible dans l'éditeur de facture
- **Besoin (Martin):** Dans l'onglet Facturation, signaler quand le prix vendant d'un article
  n'a pas une marge de profit suffisante. Si la marge est sous 10%, le carré du prix vendant
  doit passer en rouge. Une marge laissée basse volontairement ne doit JAMAIS apparaître sur
  la facture client.
- **Decisions (Martin):**
  - Seuil **configurable** dans Paramètres (`min_margin_percent`, défaut 10%)
  - **Avertissement visuel** seulement (pas de bouton d'acquittement) — le rouge reste affiché
  - **Bandeau récapitulatif** en haut de la facture comptant les articles sous le seuil
- **Confidentialité:** Vérifié — le PDF facture (`email-service.js`) ne contient ni coûtant ni
  marge. L'alerte est 100% interne à l'écran de saisie, jamais transmise au client.
- **Calcul de marge:** `((vendant - coûtant) / coûtant) × 100`. Alerte seulement si coûtant > 0.
- **Fichiers modifies/crees:**
  - `supabase/migrations/20260601_add_min_margin_percent.sql` — Nouvelle colonne `min_margin_percent` (défaut 10)
  - `app/api/settings/route.js` v1.2.0 — Champ `min_margin_percent` (défaut + validation 0-1000)
  - `app/(protected)/parametres/page.js` v2.2.0 — Champ "Marge de profit minimale" (section Facturation)
  - `components/invoices/InvoiceEditor.js` v2.5.0 — Carré prix vendant rouge + icône ⚠️ + bandeau
- ⚠️ **Migration SQL à exécuter manuellement dans Supabase Dashboard**
- **Amélioration (2026-11-08) — vendant à 0 $:** ✅ COMPLETE (2026-11-08)
  - **Besoin (Martin):** un matériau dont le vendant ET le coûtant sont à 0 $ passait sans aucun
    signal (le calcul de marge exigeait un coûtant > 0). Faire comme quand le vendant est hors
    des marges du coûtant: carré rouge bien visible.
  - `components/invoices/InvoiceEditor.js` v2.18.0 — `isLowMargin()` signale toute ligne matériau
    au vendant 0 $ (champ vide compris, coûtant à 0 ou inconnu compris): carré rouge + icône ⚠️,
    infobulle « Prix vendant à 0 $ — à vérifier », suffixe « (0 $) » après « Marge: », bandeau
    « n article(s) avec un prix vendant à 0 $ [et m sous la marge minimale] ». S'applique aux
    lignes de la facture et au « Détail du forfait » (Prix Jobé). Un prix **négatif** (facture de
    crédit) n'est pas signalé. Toujours interne (jamais sur le PDF client). Aucune migration requise

### 2026-06-02 - Recherche dans l'onglet Facturation (factures)
- **Besoin (Martin):** Dans l'onglet Facturation, pouvoir rechercher les factures par # BT,
  # BL, client et par plage de dates (de telle date à telle date). Ajouter aussi des boutons
  pour afficher uniquement les BT ou uniquement les BL — sans mémoire à la sortie de l'onglet.
- **Implementation:**
  - Recherche texte (debounce 400ms) couvrant `invoice_number`, `client_name`, `source_number`
    (donc # facture, # BT, # BL, nom du client)
  - Plage de dates `Du` / `au` sur `invoice_date`
  - Boutons Type: Tous / BT / BL (filtre `source_type`)
  - Bouton "Réinitialiser" quand au moins un filtre est actif
  - **Pas de persistance:** filtres en state local du composant → réinitialisés au démontage
    (en quittant l'onglet Facturation). Aucun localStorage.
- **Note copie bureau:** Vérifié — l'envoi d'une facture par l'app met DÉJÀ le bureau
  (`COMPANY_EMAIL`) en CC, avec le sujet `Facture {numéro} — Services TMT Inc.` et le PDF en
  pièce jointe (`app/api/invoices/[id]/send-email/route.js` lignes 388-391). Comportement
  identique aux BT/BL. Aucun changement requis.
- **Mise à jour (même jour):** Recherche ajoutée AUSSI dans l'onglet **« À facturer »** (à la
  demande de Martin), en plus de « Factures ». Filtrage client-side (la liste BT/BL y est déjà
  chargée): texte (# BT/BL, client), plage de dates, boutons Type Tous/BT/BL, compteur
  « affichés / total », bouton Réinitialiser. Non persisté. Le bouton « Tout marquer facturé
  (Acomba) » agit désormais sur les items affichés (filtrés).
- **Fichiers modifies:**
  - `app/api/invoices/route.js` v1.1.0 — GET: filtres `source_type`, `date_from`, `date_to`
  - `components/invoices/InvoiceManager.js` v1.9.0 — UI recherche dans les 2 onglets
    (« Factures » côté serveur, « À facturer » côté client), filtres non persistés

---

### Consultation BA / Soumission depuis l'éditeur de facture ✅ COMPLETE (2026-06-04)

**Demande utilisateur:** Dans la Facturation (onglet « À facturer »), pendant la révision d'une
facture avant envoi, pouvoir consulter la soumission ou le BA client lié au BT/BL afin de vérifier
les prix de vente déjà donnés au client, sans quitter l'écran de facture.

**Implémentation (2026-06-04):**
- Badges cliquables dans l'entête de l'éditeur de facture: `BA {po_number}` (bleu) et/ou
  `Soumission {submission_no}` (mauve), affichés uniquement si le BT/BL source est lié à un BA
  (et que le BA référence une soumission).
- Au clic, ouverture d'un panneau latéral en **lecture seule** montrant les articles avec
  **prix de vente unitaire + total** (la donnée recherchée).
  - Desktop (≥1024px): panneau **côte-à-côte** à droite du formulaire (la modale s'élargit).
  - Tablette/mobile (<1024px): **superposition glissante** depuis la droite.
- Le formulaire de facture reste éditable pendant la consultation (re-clic du badge ou X = fermer).
- Note technique: l'éditeur de facture étant une modale plein écran (z-50), le SplitView global de
  l'app serait masqué derrière — d'où un panneau dédié intégré à la modale.

**Fichiers créés/modifiés:**
- `components/invoices/InvoiceReferencePanel.js` v1.0.0 — Panneau lecture seule BA (purchase_orders
  + client_po_items) / Soumission (submissions), met l'accent sur les prix de vente
- `components/invoices/InvoiceEditor.js` v2.7.0 — Badges cliquables entête + état `linkedRef`
  (baId/baNumber/submissionNumber depuis `linked_po`) + panneaux desktop/mobile

---

## Système de Notes (page d'ouverture) ✅ COMPLETE (2026-06-09)

**Demande utilisateur:** Un système de gestion de notes intégré, devenant la page d'ouverture
de l'app. Notes globales (libres) ou liées à un document (BT/BL/BA/Soumission). Tri par échéance,
coloration selon l'urgence, masquage des notes complétées.

**Décisions confirmées avec l'utilisateur:**
- Langage `.js` (pas de TypeScript) pour rester cohérent avec la codebase
- Routes sous `app/(protected)/notes/` (auth héritée)
- Notes = **page d'ouverture** (`app/page.js` redirige vers `/notes`)
- Synchro **en ligne simple** (Supabase direct, pas de localStorage offline-first)
- Date de création auto + **date d'échéance optionnelle**
- Liens projets: BT, BL, BA **et Soumissions** (réutilise le SplitView existant)
- **Exclus du MVP:** priorité, tags (ajoutables plus tard sans casse)

**Comportement:**
- Tri: échéances croissantes d'abord, puis notes sans date par création (ancienne d'abord)
- Couleurs: 🔴 0-1 j (ou en retard) · 🟠 2-7 j · ⚪ 8+ j ou sans date
- Complétion = masquage immédiat (optimiste, rollback si échec API)
- Suppression avec confirmation explicite (règle action destructive)
- Badge rouge « nb urgentes » sur l'onglet Notes (desktop + mobile) et en-tête du tableau
- Badge projet cliquable → ouvre le document dans le panneau latéral SplitView

**Fichiers créés:**
- `supabase/migrations/20260609_create_notes.sql` — Table `notes` + RLS (authenticated) + index
- `lib/utils/notes.js` v1.0.0 — Tri, urgence/couleurs, format dates fr-CA, lien SplitView
- `app/api/notes/route.js` v1.0.0 — GET liste (filtres completed/type/recherche) + POST création
- `app/api/notes/[id]/route.js` v1.0.0 — GET/PUT (édition + toggle complété)/DELETE
- `app/api/notes/projects/route.js` v1.0.0 — Liste BT/BL/BA/Soumission pour le sélecteur du formulaire
- `components/notes/NoteCard.js` v1.0.0 — Carte note (couleur, checkbox, badge projet, éditer/supprimer)
- `components/notes/NoteForm.js` v1.0.0 — Modal créer/éditer + sélecteur de document
- `components/notes/NotesManager.js` v1.0.0 — Orchestrateur (dashboard, recherche, filtre, CRUD)
- `app/(protected)/notes/page.js` v1.0.0 — Page tableau de bord

**Fichiers modifiés:**
- `app/page.js` — Redirige vers `/notes` (au lieu de `/bons-achat`)
- `components/Navigation.js` v2.1.0 — Onglet Notes (1er) + badge urgent + route protégée

**Note:** La migration SQL doit être exécutée manuellement dans Supabase Dashboard.

### Amélioration — Client sur les notes + filtrage des documents ✅ COMPLETE (2026-06-09)

**Demande utilisateur:** Pouvoir associer un client à une note (au besoin). Le client sert
aussi à filtrer le sélecteur de document. De plus, ne montrer que les documents pertinents :
BT/BL en **Brouillon** uniquement (pas les envoyés), BA **En cours** uniquement, Soumissions
**Envoyée** et **Acceptée** uniquement.

**Implémentation:**
- `supabase/migrations/20260609b_add_client_to_notes.sql` — Colonnes `client_id` + `client_name` + index
- `app/api/notes/projects/route.js` v2.1.0 — Filtres par statut (BT/BL `draft`, BA `in_progress`,
  Soumissions `sent`/`accepted`) + filtre par client (`client_id` pour BT/BL, `client_name` pour BA/Soumission)
  + **description du document** dans la liste (work_description / delivery_description / description)
- `app/api/notes/route.js` v1.1.0 — POST accepte `client_id` / `client_name`
- `app/api/notes/[id]/route.js` v1.1.0 — PUT accepte `client_id` / `client_name`
- `components/notes/NoteForm.js` v1.2.0 — Sélecteur de client (optionnel) qui filtre les documents liables
  + **description du document affichée** dans la liste + **bouton Supprimer** (retirer le document sélectionné)
- `components/notes/NoteCard.js` v1.1.0 — Badge client sur la carte
- `components/notes/NotesManager.js` — Recherche inclut le nom du client

**Note:** La migration SQL `20260609b_add_client_to_notes.sql` doit être exécutée manuellement dans Supabase Dashboard.

### État de compte client (Facturation) ✅ COMPLETE (2026-06-14)

**Demande utilisateur:** Nouvel onglet « État de compte » dans Facturation pour vérifier et
envoyer un relevé aux clients ayant des factures impayées. Saisir les paiements reçus (montant,
date, n° chèque/virement), payer plusieurs factures avec un même paiement, paiements partiels,
escompte 2 % (souple sur le délai), intérêts sur factures en retard, et envoyer le relevé au
courriel Facturation et/ou aux autres courriels du dossier client.

**Décisions confirmées:** taux d'intérêt **configurable** dans Paramètres (défaut 18 %/an =
1,5 %/mois) appliqué automatiquement · relevé **open-item** (factures impayées seulement) ·
**vieillissement** Courant/1-30/31-60/61-90/90+ · escompte 2 % toujours disponible (souple sur
le délai de 10 j) calculé sur le **sous-total** (taxes perçues sur le montant complet, exigence
Revenu Québec) · le rond vert devient un **indicateur** (vert payée / ambre partielle / gris dû)
qui ouvre l'état de compte du client.

**Implémentation:**
- `supabase/migrations/20260614_create_invoice_payments.sql` — Table `invoice_payments` (+ RLS),
  colonne cache `invoices.amount_paid`, statut `'partial'`, `settings.late_interest_annual_rate`
  + `settings.statement_footer_note`
- `lib/services/invoice-payments.js` — Recalcul amount_paid/statut, intérêts, vieillissement (aging)
- `app/api/invoice-payments/route.js` + `[id]/route.js` — CRUD paiements + recalcul du statut
- `app/api/statements/route.js` — Liste des clients avec solde (recherche, bascule impayés/tous)
- `app/api/statements/[clientId]/route.js` — Relevé détaillé (factures, paiements, intérêts, aging)
- `app/api/statements/[clientId]/send-email/route.js` — PDF relevé + Storage + envoi Resend (+ aperçu)
- `components/invoices/StatementManager.js` — Onglet liste + bandeau résumé
- `components/invoices/ClientStatementView.js` — Saisie paiements (multi-factures, escompte 2 %),
  historique, aperçu PDF, envoi multi-destinataires
- `components/invoices/InvoiceManager.js` v2.0.0 — 3e onglet, badge « Partielle », rond vert repensé
- `app/api/settings/route.js` v1.3.0 + `app/(protected)/parametres/page.js` v2.3.0 — Taux d'intérêt
  + note de pied de relevé

**Note:** La migration SQL `20260614_create_invoice_payments.sql` doit être exécutée manuellement
dans Supabase Dashboard. Le PDF du relevé réutilise le bucket Storage `invoices` (préfixe `statements/`).

- **Amélioration (2026-12-03) — retard à la date du paiement:** ✅ COMPLETE (2026-12-03)
  - **Constat (Martin, Fabrication SBL, facture 23103):** « 12 j de retard » au relevé du 3 déc. et
    « 4 j » au relevé du 25 nov. — le retard et l'intérêt suivaient uniquement la **date du relevé**.
    En saisissant un paiement en différé (reçu le 25 nov., entré le 3 déc.), rien ne montrait le retard
    **au moment de la réception**. L'historique n'avait jamais rien de faux: un paiement n'enregistre que
    date / montant / mode / N° / note, aucun retard ni intérêt n'y est stocké (c'est recalculable: date du
    paiement − échéance). Bug annexe: « n j depuis facturation » (escompte 2 %) utilisait la date du
    **jour**, ni le relevé ni le paiement.
  - **Décision (solution mixte):** la page garde ses deux rôles avec une date chacun. Le **relevé**
    (retard, intérêts, vieillissement, totaux, aperçu PDF, courriel) reste calculé à la **date du relevé**
    — c'est le document envoyé au client. La **saisie d'un paiement** et l'**historique** sont calculés à
    la **date du paiement**.
  - `lib/utils/paymentDelay.js` (nouveau, pur, testé `lib/utils/paymentDelay.test.js`): `daysBetween()`,
    `daysLate()`, `interestForDays()`, `paymentDelay()`, `delayLabel()` sur des dates YYYY-MM-DD (aucun
    fuseau). `lib/services/invoice-payments.js` v1.3.0: `daysOverdue()` / `computeInterest()` délèguent à
    cette source unique (relevé et paiement = même formule: solde × taux × jours / 365).
  - `components/invoices/ClientStatementView.js` v1.13.0: facture cochée → ligne « **Au paiement du
    25 nov. 2026: 4 j de retard · intérêt couru 0,59 $** » (ou « reçu n j avant l'échéance » / « le jour
    de l'échéance »), avec rappel du retard du relevé entre parenthèses quand il diffère; escompte 2 % →
    « payé n j après la facture · admissible (≤ 10 j) / hors délai » selon la condition « 2% 10 Net 30 »;
    chaque paiement de l'historique → « reçu n j après l'échéance » (rouge) / « avant l'échéance » (vert);
    avis ambre si le paiement est daté **après la date du relevé** (enregistré, mais absent de ce relevé:
    la facture y reste due) ou dans le futur. `components/invoices/InvoicePaymentsModal.js` v1.3.0 (onglet
    Factures): même étiquette de retard par paiement.
  - Non modifié: PDF et courriel du relevé (toujours à la date du relevé), table `invoice_payments`
    (aucune colonne: le retard se déduit), API paiements. Aucune migration.

---

### Rapports comptables (Ventes + Paiements) ✅ COMPLETE (2026-06-14)

**Besoin (Martin):** Rapports mensuels et annuels pour le comptable, en PDF, envoyés
directement par courriel (courriel du comptable configurable + CC bureau).

**Décisions confirmées:**
- **Rapport de paiements:** une ligne par paiement (journal des encaissements) avec la
  facture appliquée + sous-totaux par mode de paiement (vue base caisse).
- **Période:** boutons rapides Mois / Année + plage personnalisée (du-au).
- **Rapport de ventes:** factures émises seulement (brouillons exclus).

**Implémentation:**
- `supabase/migrations/20260614b_add_accountant_email.sql` — colonne `settings.accountant_email`
- `app/api/settings/route.js` v1.4.0 + `app/(protected)/parametres/page.js` v2.4.0 — champ courriel comptable
- `lib/utils/report-period.js` — résolution de période (mois/année/personnalisé) + libellés fr-CA
- `lib/services/report-data.js` — agrégation des données (ventes + paiements)
- `lib/services/report-pdf.js` — constructeurs PDF partagés client/serveur (jsPDF + pdf-common)
- `lib/services/report-email.js` — envoi Resend (comptable + CC bureau) + upload Storage `reports/`
- `app/api/reports/sales/route.js` + `.../sales/send-email/route.js` — rapport de ventes
- `app/api/reports/payments/route.js` + `.../payments/send-email/route.js` — rapport de paiements
- `components/invoices/AccountingReports.js` — onglet UI (aperçu PDF + envoi au comptable)
- `components/invoices/InvoiceManager.js` v2.1.0 — 4e onglet « Rapports compta »

**Rapport de ventes (colonnes):** N° Fact., Date, Client, Réf., Vente mat., Vente M.O.,
Vente dépl., Sous-total, TPS, TVQ, Total + ligne TOTAUX.
**Rapport de paiements (colonnes):** Date, Mode, Référence, Client, Facture, Montant, Escompte
+ ligne TOTAUX + tableau « Sommaire par mode de paiement ».

**Note:** Migration SQL `20260614b_add_accountant_email.sql` à exécuter manuellement dans
Supabase Dashboard. Les PDF sont archivés dans le bucket Storage `invoices` (préfixe `reports/`).
Le rapport annuel utilise l'année civile (1er janv. → 31 déc.).

---

## Inventaire — Édition complète (Code + Unité) + unité « Longueur » ✅ COMPLETE (2026-07-14)

**Implémentation complétée (2026-07-14):**
- `lib/constants/units.js` (nouveau) — liste canonique partagée des unités de mesure,
  avec ajout de **« Longueur » (Lg)**. Helper `unitOptionsWith()` pour garder l'unité
  courante d'un produit sélectionnable même si absente de la liste canonique.
- `components/InventoryManager.js` v3.10.0 — le **Code (product_id)** et l'**Unité de
  mesure** sont maintenant modifiables dans le modal d'édition (onglet Modifier).
  Avertissement affiché lors d'un changement de code.
- `app/api/products/rename/route.js` (nouveau) — renomme le code d'un produit avec
  **cascade** (product_id sans contrainte FK) : met à jour `products`/`non_inventory_items`,
  puis `inventory_movements`, `work_order_materials` et `delivery_note_materials`
  (colonnes `product_id` + `product_code`). Via `supabaseAdmin` (bypass RLS).
  Vérifie l'unicité du nouveau code avant renommage.
- `components/DirectReceiptModal.js` v1.5.0 — la création de produit utilise désormais la
  liste d'unités partagée (donc « Longueur » disponible aussi à la création).

**Aucune migration SQL requise** (aucune nouvelle colonne).

---

## BT — Blocage présentation client si session de temps en cours ✅ COMPLETE (2026-07-15)

**Problème signalé (Martin):** Quand une session de travail n'était pas arrêtée
(chrono oublié) et que le client signait, le PDF affichait bien les heures
travaillées (ex. `08:22-11:35`) mais le **total tombait à 0h** — par ligne ET au
grand total.

**Cause:** Le rattrapage à la signature (`complete-signature`, auto-terminaison
de la session `in_progress`) ne couvre pas tous les cas : une session pouvait être
enregistrée avec une heure de fin mais `total_hours: 0`, donc le PDF (qui lit
`entry.total_hours`) affichait `0h`.

**Correctif (à la source):** On empêche désormais de présenter le BT au client
(« Présenter au client » → statut `ready_for_signature`) tant que le chronomètre
tourne. L'utilisateur doit d'abord appuyer sur « Terminer » — ce qui fige l'heure
de fin, calcule le total, ET permet de vérifier les cases Retour/Transport de la
session avant présentation.

**Implémentation complétée (2026-07-15):**
- `components/work-orders/WorkOrderForm.js` v1.5.0 — garde-fou dans `handleSubmit`:
  si `status === 'ready_for_signature'` et que le TimeTracker signale une session
  active (`trackerIsWorking`), on bloque avec un message explicite et on ne
  sauvegarde pas. Couvre les deux boutons « Présenter au client » (haut + bas).

**Aucune migration SQL requise.**

---

## Liste « À Commander » (réapprovisionnement fournisseur) ✅ COMPLETE (2026-07-21)

**Besoin (Martin):** Sur le terrain (BT/BL), en soumission ou à la vérification de
l'inventaire, on n'a pas toujours le temps de passer une commande fournisseur. On
veut pouvoir « cocher » un produit d'un tap pour l'ajouter à une liste **À Commander**,
puis, plus tard au bureau, sélectionner des produits et créer un Achat Fournisseur (AF)
pré-rempli — il ne reste qu'à ajuster quantités et prix.

**Décisions confirmées (discussion préalable):**
- Emplacement: onglet « À Commander » dans le module Achats (à côté des AF)
- Portée: liste **globale** (partagée entre utilisateurs TMT)
- Capture: **tap direct** (quantité = celle du document, ajustable au bureau)
- Après commande: l'item passe en **Commandés** (badge vert + N° AF), 2 vues
  (À commander / Commandés)
- Fournisseur: **suggestion souple** (dernier fournisseur du produit), changeable à la
  commande; groupe « À assigner » pour les produits sans fournisseur
- Apprentissage: le produit **retient le dernier fournisseur commandé** (déjà géré par
  le hook AF à la sauvegarde, `products.supplier`)
- Indicateur: **pastille compteur** colorée sur l'onglet Achat (pas de clignotant)

**Implémentation complétée (2026-07-21):**
- `supabase/migrations/20260721_create_items_to_order.sql` — Table `items_to_order`
  + RLS (authenticated) + index. Provenance (source_type/id/number), fournisseur
  suggéré, coûtant, statut pending/ordered, lien AF (supplier_purchase_id/number).
- `app/api/items-to-order/route.js` — GET (liste par statut) + POST (ajout avec
  **enrichissement serveur** du fournisseur + coûtant depuis `products`/
  `non_inventory_items`, et **fusion des doublons** en attente par code produit).
- `app/api/items-to-order/[id]/route.js` — GET/PUT (qté, fournisseur, coûtant, notes,
  statut) / DELETE.
- `app/api/items-to-order/mark-ordered/route.js` — Marque un lot commandé + lie l'AF.
- `components/order-list/AddToOrderButton.js` — Bouton réutilisable « + À commander »
  (variants icon/chip/full, feedback « Ajouté ✓ », touch target 44px, stopPropagation).
- `components/order-list/OrderListManager.js` — Page À Commander: 2 vues, groupement
  par fournisseur (+ « À assigner »), sélection multi-items, édition inline qté +
  fournisseur, « Créer l'AF » (sessionStorage `af-prefill` → onglet AF).
- `app/(protected)/achat-materiels/page.js` v2.0.0 — 2 onglets (AF | À Commander)
  + pastille compteur.
- `components/SupplierPurchaseHooks.js` — Effet de montage: lit `af-prefill`, pré-remplit
  `selectedItems` + fournisseur + N° AF, ouvre le formulaire; après sauvegarde de l'AF,
  marque les items « commandés » (2 chemins de sauvegarde).
- `components/work-orders/MaterialSelector.js` — Bouton « À commander » par matériau
  (partagé BT + BL) + props de provenance.
- `components/work-orders/WorkOrderForm.js` + `components/delivery-notes/DeliveryNoteForm.js`
  — passent la provenance (type, id, N°, client).
- `components/SoumissionsManager.js` — Bouton « À commander » par item (table desktop +
  cartes mobile).
- `components/InventoryManager.js` — Bouton « À commander » par produit (fournisseur +
  coûtant déjà connus → pré-remplis).
- `components/Navigation.js` v2.2.0 — Pastille compteur sur l'onglet Achat (desktop +
  menu Plus mobile).
- `app/api/cron/backup/route.ts` v2.1.0 — Table `items_to_order` ajoutée au backup.

**Reste:** exécuter la migration SQL `20260721_create_items_to_order.sql` dans Supabase
Dashboard (sinon les appels à la liste échouent: table manquante).

---

### Achat Fournisseur (AF): champ « Client » (remplace « BA Acomba ») ✅ COMPLETE (2026-08-06)

Dans le cadre « Bon d'achat client lié » du formulaire AF, ajout d'un sélecteur
**« Ou Client »** permettant d'associer un client à l'AF même lorsqu'aucun BA client
n'est lié (« pour qui » la commande est passée). Le champ **« BA Acomba »** est retiré
du formulaire et remplacé par **« Client »** dans la liste (desktop + mobile) et le PDF.

- `supabase/migrations/20260806_add_client_to_supplier_purchases.sql` (nouveau) — colonnes
  `client_id` (BIGINT) + `client_name` (TEXT) sur `supplier_purchases` (référence souple, sans FK).
- `components/SupplierPurchaseServices.js` v2.3.0 — `fetchClients()` (liste id/nom/compagnie);
  en-tête PDF affiche « Client » au lieu de « BA Acomba ».
- `components/SupplierPurchaseHooks.js` — chargement des clients, `client_id`/`client_name`
  dans le formulaire + les 2 chemins de sauvegarde; recherche par client (au lieu de BA Acomba).
- `components/SupplierPurchaseForms.js` v1.5.0 — `LinkedPOSection`: sélecteur « Ou Client »
  (auto-rempli depuis le BA lié); retrait du champ « BA Acomba » (grille 4→3 colonnes).
- `components/SupplierPurchaseManager.js` v1.1.0 — colonne « Client » (desktop + mobile) au lieu
  de « BA Acomba »; recherche par client; passe `clients` au formulaire.

**Note:** `ba_acomba` conservé en base et dans le payload (rétrocompatibilité), simplement retiré
de l'UI. **Reste:** exécuter la migration SQL `20260806_add_client_to_supplier_purchases.sql`
dans Supabase Dashboard (sinon la sauvegarde d'un AF échoue: colonnes manquantes).

---

## Facturation — Date + description du TimeTracker sur les lignes de main d'oeuvre ✅ COMPLETE (2026-08-20)

**Demande (Martin):** ajouter la date et la description saisies dans le TimeTracker du BT à côté
du libellé « Main d'oeuvre — Régulier », le tout sur une seule ligne.

**Règles appliquées** (ajustées le 2026-08-20 après test de Martin — la date doit **toujours**
être visible pour confirmer la date des travaux du BT):
- **Toujours** la date, même sur un BT à session unique → « Main d'oeuvre — Régulier — 15 août 2026 »
- Description de session saisie → ajoutée après la date → « Main d'oeuvre — Régulier — 15 août 2026 — Panneau #3 »
- Fonctionne aussi avec les surcharges (« Main d'oeuvre — Samedi (1.5×) — 16 août 2026 »)

**Implementation completee (2026-08-20):**
- `components/invoices/InvoiceEditor.js` v2.11.0 — helpers `formatSessionDate()` (parsing manuel
  YYYY-MM-DD pour éviter le décalage UTC/America-Toronto) + `buildLaborLabel()`, utilisés par
  `generateBTLines()`. Le libellé étant stocké dans `line_items.description`, il apparaît
  tel quel dans l'éditeur **et** sur le PDF de la facture client.

Aucune migration SQL requise. Les factures déjà créées gardent leur libellé d'origine.

---

## Mode de paiement habituel du client + mode Interac ✅ COMPLETE (2026-08-20)

**Demande (Martin):** ajouter un champ « Mode de paiement habituel » (Chèque / Virement bancaire /
Interac / Comptant) dans le gestionnaire des clients, ajouter le mode **Interac** aux modes de
paiement de Facturation → État de compte, et afficher le mode habituel du client dans la page
État de compte (en description du client).

**Implementation completee (2026-08-20):**
- `supabase/migrations/20260820_add_client_payment_method.sql` (nouveau) — colonne
  `clients.preferred_payment_method` (CHECK: cheque/virement/interac/comptant, NULL permis) +
  contrainte `invoice_payments.method` élargie au mode `interac`.
- `lib/constants/paymentMethods.js` (nouveau) — liste canonique partagée `PAYMENT_METHODS`
  (Chèque, Virement bancaire, Interac, Comptant, Autre), `CLIENT_PAYMENT_METHODS` (sans « Autre »,
  pour la fiche client), `PAYMENT_METHOD_VALUES` (validation API) et `paymentMethodLabel()`.
- `components/ClientModal.js` v2.2.0 — sélecteur « Mode de paiement habituel » dans la section
  Tarification (valeur vide = « Non spécifié »).
- `components/invoices/ClientStatementView.js` v1.2.0 — mode **Interac** dans le sélecteur de
  méthode; pastilles « Paiement habituel: … » + conditions de paiement sous le nom du client
  (en-tête de l'état de compte); le mode habituel est **pré-sélectionné** à la saisie d'un paiement
  et conservé après l'enregistrement; rappel « Habituel: … » sous le sélecteur.
- `app/api/statements/[clientId]/route.js` v1.1.0 — retourne `preferred_payment_method`.
- `app/api/invoice-payments/route.js` v1.1.0 — validation du mode via `PAYMENT_METHOD_VALUES`.
- `lib/services/report-data.js` v1.2.0 — `by_method` inclut `interac`.
- `lib/services/report-pdf.js` v1.2.0 — `METHOD_LABELS` inclut Interac (et « Virement bancaire »);
  le sommaire par mode se construit à partir de `METHOD_LABELS` (plus de liste en dur).
- `app/api/reports/payments/send-email/route.js` v1.1.0 — même sommaire (courriel au comptable).

**Reste:** exécuter la migration SQL `20260820_add_client_payment_method.sql` dans Supabase
Dashboard (sinon la sauvegarde d'un client échoue: colonne manquante, et un paiement Interac est
rejeté par la contrainte).

---

### Date du relevé sur l'état de compte (Facturation) ✅ COMPLETE (2026-08-20)

**Demande utilisateur (Martin):** un client demande son état de compte **pour juillet**; l'écran
et le PDF affichaient toujours la situation d'aujourd'hui, donc les factures d'**août** apparaissaient
aussi. Besoin: choisir la date (ex. 31 juillet), voir l'aperçu et **envoyer** le relevé à cette date.

**Implémentation (2026-08-20):**

- `lib/services/statement-data.js` (nouveau, v1.0.0) — construction du relevé « open item » à une
  date donnée (`as_of`), partagée par l'écran, l'aperçu PDF et le courriel (une seule logique, donc
  l'aperçu correspond toujours à ce qui est envoyé):
  - factures retenues: `invoice_date <= as_of` (une facture d'août n'apparaît plus sur un relevé au
    31 juillet);
  - crédits retenus: paiements dont `payment_date <= as_of` (une facture de juillet payée en août
    réapparaît, à juste titre, comme due au 31 juillet);
  - **crédit historique préservé:** les anciennes factures marquées payées avant le module de
    paiements (`amount_paid` rempli par le backfill de migration, sans ligne dans `invoice_payments`)
    restent créditées à toute date — sinon elles ressurgiraient à tort comme impayées;
  - retard, intérêts et vieillissement (aging) calculés **par rapport à `as_of`**, pas à aujourd'hui.
- `app/api/statements/[clientId]/route.js` v1.2.0 — paramètre `?as_of=YYYY-MM-DD`; calcul délégué au
  service partagé; retourne `statement_date` + `is_today`.
- `app/api/statements/[clientId]/send-email/route.js` v1.2.0 — accepte `as_of` dans le body (aperçu
  `print_only` **et** envoi); la date choisie apparaît dans l'en-tête du PDF (« Date du relevé »), le
  nom du fichier, l'objet du courriel (« État de compte au 31 juil. 2026 — … ») et le corps du message.
- `components/invoices/ClientStatementView.js` v1.3.0 — barre **« Date du relevé »** sous l'en-tête:
  champ date (touch target 44px, plafonné à aujourd'hui) + raccourcis **Fin du mois dernier** et
  **Aujourd'hui**; rechargement automatique à la sélection; bandeau d'avertissement quand la date
  n'est pas aujourd'hui; rappel de la date + du total dans la fenêtre d'envoi; message « Aucune
  facture impayée **au …** » adapté.

**Comportement par défaut inchangé:** à l'ouverture, la date est celle du jour (fuseau Québec) — le
relevé courant fonctionne exactement comme avant.

**Validation du choix (recherche, 2026-08-20):** le standard est le relevé « open item » **à une
date**, pas « du mois X »: toutes les factures encore impayées à cette date y figurent, peu importe
leur mois d'émission (une facture de juin impayée apparaît donc sur un relevé au 31 juillet, dans la
tranche 31-60 jours), et les intérêts s'arrêtent **à la date du relevé** (pas à aujourd'hui). C'est
le comportement implémenté. Le vieillissement est calculé à partir de la **date d'échéance**
(« Courant » = pas encore échue).

**Intérêts de retard optionnels (2026-08-20):** case à cocher **« Facturer les intérêts de retard »**
(cochée par défaut) dans la barre d'outils, visible seulement s'il y a des intérêts à retirer.
Décochée, le relevé devient totalement muet sur les intérêts: pas de ligne d'intérêts, pas d'avis de
taux en pied de PDF, total à payer = solde des factures, et aucune mention dans le courriel. Se
remet à cochée à chaque rechargement (changement de date ou de client) pour que l'exonération reste
un geste ponctuel et jamais un défaut silencieux. Le PDF sans intérêts est stocké sous un nom
distinct (`…-sans-interets.pdf`) pour qu'un aperçu précédent ne reste pas affiché depuis le cache.

Aucune migration SQL requise.

---

### Destinataires de l'état de compte + adresses supplémentaires au dossier ✅ COMPLETE (2026-08-20)

**Demande utilisateur (Martin):** voir clairement à qui part l'état de compte, pouvoir cocher les
courriels du dossier client **et/ou** en ajouter un qui n'y est pas, et que cette nouvelle adresse
soit **mémorisée au dossier** — dans un champ vide, ou comme adresse d'administration, avec la
possibilité d'en avoir **plus d'une**.

**Implémentation (2026-08-20):**

- `supabase/migrations/20260820b_add_client_additional_emails.sql` (nouveau) — colonne
  `clients.additional_emails` (JSONB, défaut `[]`), format `[{email, label}]`. Nombre d'adresses
  illimité, sans multiplier les colonnes. `clients` figure déjà dans le backup quotidien: aucune
  modification requise de `app/api/cron/backup/route.ts` (ajout de colonne, pas de table).
- `lib/services/statement-data.js` v1.1.0 — retourne `additional_emails`.
- `app/api/statements/[clientId]/send-email/route.js` v1.4.0 — `save_to_client` (défaut true):
  après un **envoi réussi**, toute adresse utilisée absente du dossier est enregistrée —
  `email_admin` s'il est vide (première adresse), sinon ajout à `additional_emails` avec le libellé
  « Administration ». Comparaison insensible à la casse, dédoublonnage dans le même envoi,
  best-effort (un échec d'écriture n'annule jamais l'envoi). La réponse renvoie `saved_emails`.
- `components/invoices/ClientStatementView.js` v1.5.0 — fenêtre d'envoi refaite:
  - liste à cocher des courriels du dossier avec **nom du contact + rôle** (Facturation, Principal,
    Contact #2/#3, Administration, Supplémentaire), adresses supplémentaires incluses;
  - ajout de **plusieurs** adresses à la volée (champ + bouton Ajouter, touche Entrée, pastilles
    retirables) au lieu d'une seule;
  - case **« Ajouter cette adresse au dossier client »** (cochée par défaut), qui annonce où
    l'adresse ira (champ Administration vide, sinon adresse supplémentaire);
  - encadré récapitulatif **« Envoi à (n) »** listant les destinataires définitifs + « copie au
    bureau », et bouton Envoyer désactivé s'il n'y a personne;
  - une adresse tapée mais pas encore « ajoutée » est quand même incluse à l'envoi (rien ne se perd);
  - rechargement automatique du dossier après un envoi qui a enrichi le client.
- `components/ClientModal.js` v2.3.0 — section **« Courriels supplémentaires »**: liste
  adresse + libellé, ajout/retrait, pour corriger une faute de frappe ou gérer plusieurs adresses
  d'administration à la main.

**Correctif de découvrabilité (2026-08-20, v1.6.0):** le choix des destinataires n'était visible
qu'après avoir tapé « Envoyer le relevé », ce qui obligeait à appuyer sur un bouton d'apparence
définitive pour simplement voir à qui le relevé irait. La barre du bas affiche désormais en
permanence **« Envoi à julie@client.com (Facturation) + 2 autres au dossier — modifier »**
(ligne cliquable qui ouvre le choix des destinataires), ou un avertissement ambre s'il n'y a aucun
courriel au dossier. Le bouton est renommé **« Envoyer le relevé… »**: les points de suspension
signalent qu'une fenêtre s'ouvre — aucun courriel ne part sans confirmation.

**Reste:** exécuter la migration SQL `20260820b_add_client_additional_emails.sql` dans Supabase
Dashboard (sinon l'ajout automatique d'adresse échoue: colonne manquante).

### 29. ~~Soumissions: calculateur de marge, ajustement du stock et prix répercutés dans l'inventaire~~ ✅ COMPLETE (2026-08-27)

**Implementation completee (2026-08-27):**

- `components/SoumissionsManager.js` v2.3.0 — modal **« Modifier l'article »**:
  - Boutons du calculateur de marge passés de **10 / 15 / 27 %** à **27 / 30 / 35 %**
    (le champ « % personnalisé » reste disponible pour toute autre valeur).
  - Nouveau champ **« Quantité en inventaire — En main »**: corriger le stock sans quitter la
    soumission. Toute correction écrit `stock_qty` **et** insère un mouvement
    `inventory_movements` (`reference_type: 'manual_edit'`, N° de soumission en `reference_number`,
    note « Ajustement depuis la soumission … (ancien → nouveau) ») → visible dans
    **Inventaire → Historique**. Le stock n'est touché que si le champ a réellement été modifié,
    donc une valeur périmée ne peut pas écraser une quantité changée sur un autre appareil.
  - Nouvelle case **« Mettre à jour la fiche inventaire »** (cochée par défaut): le coûtant et le
    vendant saisis ici sont écrits dans `products` / `non_inventory_items` via
    `buildPriceShiftUpdates()` — l'**historique des prix** (« Hist. Prix » + dates) est donc
    alimenté, ce qui n'était pas le cas auparavant. Décocher la case garde le prix local à la
    soumission (rabais ponctuel pour un client).
  - La table cible est résolue en interrogeant `products` puis `non_inventory_items` (le drapeau
    `is_non_inventory` n'est pas fiable sur les anciennes lignes).
  - Feedback de chargement (bouton désactivé + spinner) et **message d'erreur explicite** si
    l'écriture inventaire échoue (plus d'échec silencieux); un article absent de l'inventaire
    n'empêche pas la modification de la ligne de soumission, il prévient simplement.

- `lib/utils/productSearch.js` (nouveau) — **recherche tolérante**: taper `p1540` trouve `P1-540`,
  `ecrou` trouve `ÉCROU`. Tirets, espaces, points, barres obliques, accents et casse sont ignorés.
  Deux mécanismes: filtre `.or()` combinant le `ilike` habituel **et** une expression régulière
  `imatch` (`p[^a-z0-9]*1[^a-z0-9]*5…`), avec **repli automatique** sur le `ilike` seul si la base
  refuse l'opérateur — aucune régression possible; et `matchesNormalized()` pour les listes déjà
  chargées en mémoire.
  Appliqué à: `components/SoumissionsManager.js` (Soumissions),
  `components/work-orders/MaterialSelector.js` v1.8.0 (BT + BL),
  `app/api/products/search/route.js` v1.1.0 (Inventaire),
  `app/api/products/route.js` v1.2.0 (recherche matériaux BT/BL),
  `components/SupplierPurchaseServices.js` v2.4.0 (Achat fournisseur),
  `components/PurchaseOrderModal.js` (Bon d'achat client).

Aucune migration SQL requise.

---

### 30. ~~Achats en devise américaine (USD → CAD)~~ ✅ COMPLETE (2026-08-27)

**Décision de conception — une seule devise circule dans l'app.**
`cost_price` est **toujours** en dollars canadiens. Le dollar américain n'est qu'une manière de
*saisir* un coûtant. Conséquence: soumissions, achats fournisseurs, BT/BL, factures, marges,
statistiques et rapports comptables n'ont **rien** à changer — aucun risque de mélanger deux devises
dans un total, une taxe ou un rapport au comptable.

**Formule:** `CAD = USD × taux du marché × (1 + frais bancaires %)`

Les frais bancaires ne sont pas un frais séparé sur le relevé: c'est la marge que la banque cache
dans le taux qu'elle vous donne. Pour BMO, elle se situe généralement entre **2,5 % et 3,5 %**
(elle monte quand le montant converti est petit). Défaut retenu: **3,5 %**, modifiable dans
Paramètres. Pour calibrer sa vraie marge: prendre une conversion BMO récente et diviser le taux
obtenu par le taux de la Banque du Canada de cette journée-là.

**D'où vient le taux:**
1. **Banque du Canada** (API Valet, `FXUSDCAD`) — taux officiel publié chaque jour ouvrable vers
   16h30 HE, la référence reconnue par l'ARC et Revenu Québec;
2. `exchangerate-api.com` si la Banque du Canada est injoignable;
3. dernier taux enregistré dans `settings` (l'app reste utilisable, la date du taux est affichée);
4. taux de repli codé en dur, en dernier recours;
5. et dans tous les cas, **saisie manuelle** possible (relevé bancaire en main).

**Implementation completee (2026-08-27):**

- `supabase/migrations/20260827_add_usd_purchase_currency.sql` (nouveau) — `purchase_currency`
  (CAD/USD, CHECK), `cost_price_usd`, `fx_rate_used`, `fx_fee_percent_used`, `fx_converted_at` sur
  `products` et `non_inventory_items` (+ index partiels sur les articles USD);
  `usd_fx_fee_percent` (défaut 3.5) et le cache du taux sur `settings`.
- `lib/utils/currency.js` (nouveau) — conversion aller/retour, taux effectif, formats fr-CA,
  `buildCurrencyUpdates()`. Surtout: **`safeCurrencyUpdates()`**, qui sonde une seule fois si les
  colonnes existent et renvoie `{}` sinon — tant que la migration n'est pas passée, les
  sauvegardes d'inventaire, d'AF et de réception continuent de fonctionner exactement comme avant
  au lieu d'échouer en bloc sur une colonne manquante.
- `app/api/exchange-rate/route.js` (nouveau) — taux côté serveur (pas de CORS), avec la chaîne de
  replis ci-dessus, et mise en cache du dernier taux connu.
- `app/api/products/recalc-usd/route.js` (nouveau) — `GET` = aperçu chiffré (aucune écriture),
  `POST` = application. Recalcule le coûtant CAD de tous les articles USD au taux courant en
  passant par `buildPriceShiftUpdates()`, donc « Hist. Prix » reste fidèle. **Le prix vendant
  n'est jamais touché** — c'est une décision commerciale, pas une conséquence du taux de change.
- `components/currency/CostPriceField.js` (nouveau) — champ coûtant partagé: bascule CAD/USD,
  aperçu du calcul en toutes lettres (`45,00 USD × 1,3720 + 3,5 % de frais = 63,90 $ CAD`),
  actualisation du taux, saisie manuelle du taux, hook `useExchangeRate()` et pastille `UsdBadge`.
  Basculer en USD ne perd jamais un coûtant déjà saisi (conversion inverse automatique).

**Modules câblés (cohérence demandée par Martin):**

| Module | Où |
|---|---|
| **Inventaire** | Fiche produit (modal édition), badge USD dans la liste, bouton **« Recalculer USD »** avec aperçu avant application |
| **Soumissions** | Modal « Modifier l'article » + formulaire « Ajout rapide » |
| **Achat fournisseur** | Bascule USD **par ligne d'AF**, modal « Produit non-inventaire », modal « Mise à jour prix inventaire » |
| **Réception directe** | Bascule USD par ligne, l'origine est écrite sur la fiche produit |
| **Réception AF** | La devise de la ligne d'AF est reportée sur la fiche produit à la réception |

Un article marqué USD dans sa fiche s'ouvre automatiquement en mode USD quand on l'ajoute à un AF.

**Nettoyage:** les deux anciens mini-calculateurs USD locaux (Soumissions et AF) sont supprimés.
Ils utilisaient un taux non officiel, n'appliquaient **aucun** frais bancaire (coûtant sous-évalué
de 2 à 3,5 % sur chaque achat US) et ne gardaient aucune trace du prix USD.

- `app/(protected)/parametres/page.js` v2.6.0 — section « Change USD → CAD »: frais bancaires,
  taux du marché du jour, taux effectif, source et date, bouton Actualiser, et la méthode pour
  calibrer son vrai pourcentage BMO.
- `app/api/settings/route.js` v1.5.0 — champ `usd_fx_fee_percent` (validation 0–25 %) + cache du taux.

**Reste:** exécuter la migration SQL `20260827_add_usd_purchase_currency.sql` dans Supabase
Dashboard. Avant cela, la saisie en USD convertit correctement (le bon coûtant CAD est enregistré),
mais l'origine USD n'est pas mémorisée et le bouton « Recalculer USD » ne trouve aucun article.

**Amélioration (2026-09-08) — devise du coûtant explicite dans les tableaux de lignes.**
Dans « Produits sélectionnés » de l'AF, le petit bouton « USD » seul à côté du coûtant portait
à confusion: rien n'indiquait que le montant était en CAD ni que le bouton servait à changer de
devise. Correctif:
- `components/currency/CostPriceField.js` v1.1.0 — nouvel export `CurrencyToggle`: bascule
  **CAD | USD** à deux segments (devise active mise en évidence: CAD foncé, USD bleu; l'autre
  reste cliquable), infobulles explicites, `aria-pressed`. `CostPriceField` l'utilise aussi.
- `components/SupplierPurchaseForms.js` v1.7.0 — tableau AF: en-tête **« Prix Coût (CAD) »** avec
  rappel « Cliquer USD pour saisir en $ US », suffixe **« $ CAD »** (ou « $ US ») à côté du
  montant, bascule CAD | USD par ligne, en-tête « Total (CAD) ».
- `components/SupplierPurchaseHooks.js` — passer une ligne d'AF en USD ne perd plus le coûtant
  CAD déjà saisi (conversion inverse, comme `CostPriceField`).
- `components/DirectReceiptModal.js` v1.8.1 — même bascule CAD | USD sur les lignes de la
  Réception directe (même page Achat, même ambiguïté).
Aucune migration SQL requise.

---

## Factures de crédit (avoirs) dans l'état de compte ✅ COMPLETE (2026-09-02)

**Problème signalé (Martin, 2026-09-02):** une facture négative (crédit au client — ex. facture
23044 / BL-2607-007, −1 379,71 $, retour de matériel usagé transfo) **n'apparaissait pas** dans
l'état de compte du client. Le relevé de Tapis Venture U1 affichait un solde dû de 2 511,94 $ alors
que le vrai solde net était de 1 132,23 $. Le client se serait fait réclamer un montant déjà crédité.

**Cause:** `lib/services/statement-data.js` écartait toute facture dont le solde n'était pas
strictement positif (`if (balance <= EPSILON) continue;`) — un test pensé pour les factures réglées,
qui éliminait aussi les crédits (solde négatif). Même logique dans la liste des états de compte
(`app/api/statements/route.js`: `isOpen = balance > EPSILON`), donc le crédit ne réduisait le solde
d'aucun écran. Rien n'empêchait par ailleurs de créer la facture négative — elle existait bien,
elle était simplement invisible côté relevé.

**Règles retenues (norme d'un relevé « open item »):**
- Une facture à total négatif est un **crédit ouvert**: elle figure au relevé et **réduit** le solde
  tant qu'elle n'est pas remboursée ou appliquée.
- Un crédit n'a **ni retard ni intérêts**, et se présente dans la tranche « Courant » du vieillissement.
- Si le solde net est nul ou créditeur, **aucun intérêt de retard n'est facturé** (on ne réclame pas
  d'intérêts à un client qui ne doit rien).
- Le crédit disparaît du relevé une fois **réglé**: un « paiement » de montant **négatif** sur la note
  de crédit (remboursement au client, ou application du crédit sur une autre facture).

**Fichiers modifiés:**
- `lib/services/statement-data.js` v1.2.0 — crédits inclus (`Math.abs(balance) > EPSILON`), drapeau
  `is_credit` par ligne, ni retard ni intérêts sur un crédit, totaux enrichis (`charges`, `credits`,
  `credit_count`), intérêts annulés si le solde net ≤ 0
- `app/api/statements/route.js` v1.1.0 — solde **net** par client, `credit_balance`, un client au
  compte créditeur reste listé, aucun intérêt sur un compte soldé/créditeur
- `lib/services/invoice-payments.js` v1.1.0 — statut d'une note de crédit: « payée » quand son solde
  créditeur revient à zéro, « partielle » s'il est entamé
- `app/api/invoice-payments/route.js` v1.2.0 — montant **négatif** accepté sur une note de crédit
  (refusé sur une facture ordinaire), montant nul refusé
- `app/api/statements/[clientId]/send-email/route.js` v1.5.0 — PDF: ligne marquée « CRÉDIT »,
  montants négatifs lisibles (`-$1 379,71`), sommaire Total des factures / Crédits / Solde dû,
  libellé « CRÉDIT À VOTRE COMPTE » si le compte est créditeur; courriel adapté
- `components/invoices/ClientStatementView.js` v1.7.0 — tuile « Crédits au dossier », solde net en
  vert si créditeur, badge « Crédit au client » par ligne, escompte 2 % masqué sur un crédit,
  saisie d'un règlement de crédit (montant négatif)
- `components/invoices/StatementManager.js` v1.1.0 — pastille « X $ en crédit » et solde net coloré

Aucune migration SQL requise (`invoice_payments.amount` est un `NUMERIC` sans contrainte de signe).

---

## Items associés « As » (BT/BL, Soumissions, AF, Inventaire) ✅ COMPLETE (2026-09-10)

**Demande (Martin, 2026-09-10):** pouvoir associer des items entre eux dans l'inventaire pour se les
faire proposer lors d'une soumission, d'un achat fournisseur ou d'un BT/BL (ex. un disjoncteur suggère
son rail DIN; un panneau suggère ses presse-étoupes). Les liens doivent pouvoir se créer depuis
l'Inventaire **ou** directement depuis les modules. Le compte Supabase gratuit suffit (0,059 / 0,5 Go
utilisés; un lien pèse ~100 octets).

**Décisions confirmées:**
- Lien à **sens unique** (parent → enfant). Le lien inverse se crée séparément si voulu.
- **Suggestion seulement**, jamais d'ajout automatique — un carré « As » sur la ligne, c'est
  l'utilisateur qui appuie dessus. **Sans tap: comportement inchangé.**
- Cases **décochées par défaut** (Martin utilise 1 ou 2 associés sur 10).
- Quantité = quantité par défaut **× quantité du parent**, modifiable avant l'ajout.
- **Pas de champ contexte** vente/achat (mêmes liens partout; on coche ce qui s'applique). Pourra être
  ajouté plus tard sans casser les liens existants (colonne + valeur « Les deux » par défaut).
- Nombre d'associés **illimité**. Badge « As » visible dans l'Inventaire (liste + fiche).

**Implementation completee (2026-09-10):**
- [x] `supabase/migrations/20260910_create_product_associations.sql` — table `product_associations`
      (parent_code, child_code, default_quantity, notes; UNIQUE + CHECK; RLS authenticated; trigger updated_at)
- [x] `app/api/product-associations/route.js` — GET `?parent=` (associés enrichis), `?child=` (« Suggéré par »),
      `?codes=A,B&mode=counts` (compteurs groupés `counts` + `parent_counts`); POST (crée ou met à jour)
- [x] `app/api/product-associations/[id]/route.js` — PUT (quantité/note) + DELETE
- [x] `lib/services/product-associations.js` — `lookupProducts()` (products puis non_inventory_items), `normalizeCode()`
- [x] `lib/utils/associationsCache.js` — cache client + batching (1 requête par écran) + `useAssociationCount()`
- [x] `components/associations/AssociatedItemsButton.js` — carré « As » (violet + compteur / contour / pointillé), 44 px
- [x] `components/associations/AssociatedItemsModal.js` — fenêtre (portail, z-80, Échap, feuille mobile)
- [x] `components/associations/ProductAssociationsPanel.js` — liste + sélection + « Associer un produit » + retrait + « Suggéré par »
- [x] `components/work-orders/MaterialSelector.js` v1.9.0 — « As » par matériau (BT + BL)
- [x] `components/SoumissionsManager.js` v2.5.0 — colonne « As » desktop + cartes mobile
- [x] `components/SupplierPurchaseForms.js` v1.8.0 / `SupplierPurchaseHooks.js` v1.1.0 / `SupplierPurchaseManager.js` v1.4.0 — colonne « As » AF
- [x] `components/InventoryManager.js` v3.14.0 — « As » sur la ligne → onglet « Associés » de la fiche
- [x] `app/api/products/rename/route.js` v1.1.0 — cascade du renommage de code
- [x] `app/api/cron/backup/route.ts` v2.2.0 — table ajoutée au backup
- [ ] **Migration SQL `20260910_create_product_associations.sql` à exécuter dans Supabase Dashboard**
- [ ] Tester sur tablette (BT/BL): carré « As », fenêtre, cases, quantités, ajout

**Non couvert (v1):** le tableau compact B/O d'un BL (articles importés d'un BA) n'a pas de carré « As ».

---

### Bug: « Erreur création facture » en boucle — numéro en double après un raté de la base ✅ CORRIGÉ (2026-09-14)

**Symptôme (Martin, 14 sept.):** création de la facture de BL-2609-006 refusée (« Erreur création facture »)
alors que le voyant BD est vert. Cause: 23073 créée le matin, mais compteur `invoice_next_number` non incrémenté
(écriture non vérifiée à l'époque) → numéro 23073 proposé à nouveau → contrainte UNIQUE.

**Implementation completee (2026-09-14):**
- `app/api/invoices/route.js` v1.3.0 — numéro = max(compteur, plus grand numéro émis + 1); retry sur doublon (23505);
  compteur réaligné
- `components/invoices/InvoiceEditor.js` v2.11.3 — détail serveur affiché dans l'erreur
- `CLAUDE.md` — Ajout du bug corrigé dans la section « Bugs connus »

### Bug: BL facturée mais toujours dans « À facturer » (lien invoice_id perdu) ✅ CORRIGÉ (2026-09-14)

**Symptôme (Martin, 14 sept.):** BL-2609-005 facturée (23073, envoyée) mais encore listée avec « Créer facture ».
Le lien `invoice_id` n'a pas été écrit pendant le raté de la base (écriture non vérifiée).

**Implementation completee (2026-09-14):**
- `app/api/invoices/route.js` v1.2.0 — lien BT/BL et incrément du numéro vérifiés + retentés; warning si échec
- `app/api/invoices/relink/route.js` (nouveau) — GET aperçu / POST réparation des liens manquants
- `components/invoices/InvoiceManager.js` v2.5.0 — auto-réparation au chargement de « À facturer » + message
- `components/invoices/InvoiceEditor.js` v2.11.2 — alerte du warning à la création
- `CLAUDE.md` — Ajout du bug corrigé dans la section « Bugs connus » + route dans l'architecture

### Bug: base de données lente → 500 en cascade, liste « À facturer » vide, facture envoyée mais « brouillon » ✅ CORRIGÉ (2026-09-14)

**Symptôme (Martin, 14 sept.):** création de facture très lente, BT disparus de « À facturer » puis revenus
2-3 min plus tard, facture 23073 reçue par courriel (client + bureau) mais affichée non envoyée. Console: 500 sur
notes, work-orders, items-to-order en même temps → Supabase lent/indisponible, pas l'ordinateur.

**Implementation completee (2026-09-14):**
- `app/api/health/route.js` (nouveau) — ping DB chronométré: `ok` / `slow` (> 1,5 s) / `down` (délai 8 s)
- `components/DbStatusBadge.js` (nouveau) + `components/Navigation.js` v2.3.0 — voyant vert/orange/rouge à côté du
  logo (poll 60 s, retour en avant-plan, tap = revérifier + détail latence/erreur)
- `app/api/invoices/[id]/send-email/route.js` v1.7.0 — mise à jour du statut vérifiée + retentée; sinon
  `status_updated:false` + avertissement « courriel envoyé, NE PAS renvoyer »
- `components/invoices/InvoiceManager.js` v2.4.0 — erreur explicite quand les listes ne répondent pas (au lieu
  d'une liste vide), avertissement d'envoi affiché en rouge
- `components/invoices/InvoiceEditor.js` v2.11.1 — alerte du même avertissement
- `CLAUDE.md` — Ajout du bug corrigé dans la section « Bugs connus » + route/composant dans l'architecture

**Consigne:** voyant orange/rouge → attendre le vert avant de refaire une action, puis « Actualiser ».

### Bug: paiement d'état de compte enregistré en double (client en crédit) ✅ CORRIGÉ (2026-09-14)

**Symptôme (Martin, 14 sept.):** paiement daté du 20 août refusé avec une erreur « Facture … », re-saisi
au 1er août avec succès, mais le client (Fabrication SBL) se retrouve en crédit de −114,61 $ (le montant
de la facture). Le premier appel avait en fait inséré le paiement avant d'échouer sur le recalcul du statut;
l'écran, non rechargé, montrait toujours la facture impayée → 2e paiement identique.

**Implementation completee (2026-09-14):**
- `app/api/invoice-payments/route.js` v1.3.0 — garde-fou anti-double paiement (solde restant calculé depuis
  les lignes de paiement; refus « déjà réglée » / « dépasse le solde restant »), recalcul en 2 tentatives puis
  retrait de la ligne insérée en cas d'échec (plus de paiement « à moitié enregistré »), détail DB dans `details`
- `lib/services/invoice-payments.js` v1.2.0 — `loadInvoiceBalance()` + `sumCredited()`, lecture `maybeSingle`
- `components/invoices/ClientStatementView.js` v1.8.0 — rechargement de l'état de compte après une erreur,
  message avec détail serveur, refus local d'un montant supérieur au solde
- `CLAUDE.md` — Ajout du bug corrigé dans la section « Bugs connus »

**Réparation manuelle:** supprimer le paiement en trop (poubelle) sur la ligne de la facture dans l'état de compte.

### Bug: bande « Facture sauvegardée » qui fait sauter la liste « À facturer » (tap manqué) ✅ CORRIGÉ (2026-09-14)

**Symptôme (Martin, 14 sept.):** après l'envoi d'une facture, retour à « À facturer » avec la bande verte
« Facture sauvegardée avec succès » au-dessus de la liste; quand la bande disparaît (4 s), la liste remonte
et le tap sur « Créer facture » atterrit sur la mauvaise ligne (ou dans le vide). Même bande sous l'en-tête
de l'état de compte (« Paiement(s) enregistré(s) », « État de compte envoyé ») et dans « Rapports compta ».

**Implementation completee (2026-09-14):**
- `components/Toast.js` v1.0.0 (nouveau) — notification flottante via portail, fixée au bas de l'écran
  (z-[90], safe-area iOS), n'occupe aucune place dans la page → rien ne bouge à l'apparition ni à la
  disparition; fermeture auto (3 s succès / 7 s erreur), au tap ou via un X de 44 px; animation `toast-in`
- `tailwind.config.js` — keyframe + animation `toast-in`
- `components/invoices/InvoiceManager.js` v2.6.0 — succès/erreur en `<Toast>` (bande retirée)
- `components/invoices/ClientStatementView.js` v1.9.0 — idem (bande sous l'en-tête retirée)
- `components/invoices/AccountingReports.js` v1.1.0 — idem
- `CLAUDE.md` — Ajout du bug corrigé + composant Toast dans la liste des composants

**Non touché:** la bande de `InvoiceEditor.js` (« Facture envoyée ») reste en place — l'éditeur se ferme
0,5 s après, donc aucun tap n'est possible pendant son affichage.

### Bug: BCC — le contact #3 (et les adresses supplémentaires) du dossier client n'apparaissent pas dans les destinataires ✅ CORRIGÉ (2026-09-14)

**Symptôme (Martin, 14 sept., Métal Sartigan):** 3 contacts + 1 admin au dossier client, mais la fenêtre
« Confirmation de Commande (BCC) » ne propose que Principal, Contact #2 et Administration. Le contact #3
(ajouté en juillet) et les « Courriels supplémentaires » (août) n'ont jamais été branchés dans cette liste.

**Implementation completee (2026-09-14):**
- `components/PurchaseOrder/BCCConfirmationModal.js` v1.7.0 — liste des courriels du dossier alignée sur
  l'état de compte: Principal, Contact #2, **Contact #3**, Administration, **Facturation**, **adresses
  supplémentaires** (+ courriel du BA s'il diffère), dédoublonnage insensible à la casse
- `components/invoices/InvoiceEditor.js` v2.12.0 — même lacune dans le choix des destinataires d'une
  facture: ajout Contact #3 + adresses supplémentaires
- `app/api/invoices/[id]/route.js` v1.2.0 — `email_3` + `additional_emails` ajoutés au SELECT client
- `CLAUDE.md` — Ajout du bug corrigé dans la section « Bugs connus »

**Reste (même lacune, non corrigé ici):** les formulaires BT (`WorkOrderForm.js`) et BL
(`DeliveryNoteForm.js`) ne proposent que Principal / Secondaire / Administration à l'envoi (pas de
Contact #3, Facturation ni adresses supplémentaires). Leur sélection est persistée par nom de champ
(`selectedEmails`), donc à faire dans un changement dédié et à tester sur tablette.

---

## Facturation Prix Jobé — Détail interne du forfait (composantes, coûtant, prix) ✅ COMPLETE (2026-09-17)

**Problème (Martin, 2026-09-17):** un BT fait avec la case « Prix Jobé » (petite job sans soumission
préalable) donne, à la facturation, **une seule ligne forfait à 0 $** et aucune composante visible.
Impossible de vérifier les matériaux (qté, vendant, coûtant), les heures, ni de fixer le prix total.
Contrainte: ne rien changer au reste du module Facturation (il fonctionne bien) et n'envoyer au
client qu'un résumé avec le prix forfaitaire.

**Solution retenue:** ajouter une **section interne** dans l'éditeur, sans toucher aux lignes de la
facture client. Les composantes vivent dans une nouvelle colonne (`jobe_detail_items`), jamais dans
`line_items` — donc PDF client, rapports compta, statistiques financières et état de compte restent
strictement identiques (ils ne lisent que `line_items`).

**Comportement:**
- Case « Prix forfaitaire (Jobe) » cochée → section violette **« Détail du forfait (interne) »** sous
  les totaux, avec le rappel « N'apparaît pas sur la facture client ».
- Contenu = mêmes lignes qu'une facture normale: M.O. (heures × taux, surcharges), transport,
  matériaux (code cliquable → fiche inventaire, qté, vendant, **coûtant**, marge, En main, fournisseur).
  Chaque ligne est modifiable (description, qté, vendant) ou retirable; « Ajouter ligne »; « Depuis le
  BT/BL » reconstruit le détail (avec confirmation).
- Sommaire: M.O. / Transport / Matériaux (vendant) / Autre, **Coûtant matériaux**, **Total du détail**
  vs **Prix facturé au client** avec écart en $ et % (vert ≥ 0, orange < 0, rouge si le prix facturé
  est sous le coûtant des matériaux — alerte interne).
- **Pré-remplissage:** à la création, la ligne forfait prend le total du détail comme prix (modifiable).
  Bouton « Utiliser ce total comme prix forfaitaire » pour re-synchroniser après ajustements.
- Le bandeau « marge faible » compte aussi les lignes matériaux du détail.
- Réouverture: détail relu depuis `jobe_detail_items`; sinon (facture Jobé antérieure ou migration
  non passée) reconstruit depuis le BT/BL source. Facture envoyée = détail en lecture seule.
- Le coûtant de chaque matériau est **figé** dans le détail à la sauvegarde (trace de la marge au
  moment de facturer), l'écran affiche le coûtant vivant de la fiche s'il est disponible.
- **Coûtant M.O. (demande Martin, 2026-09-17):** nouveau paramètre « Coût horaire interne (main
  d'oeuvre) » (Paramètres → Facturation, $/h, ce qu'une heure coûte à l'entreprise). Le sommaire
  affiche Coûtant matériaux + Coûtant M.O. (heures × taux, taux unique sans majoration) + Coûtant
  total + **Profit brut / marge de la job** (rouge si le prix facturé est sous le coûtant total,
  orange si la marge est sous le seuil minimal). Non configuré (0) → « inconnu », marge marquée « * ».
- **Factures Jobé existantes (brouillons créés avant ce correctif, forfait à 0 $):** à l'ouverture,
  le détail est reconstruit depuis le BT et le prix forfaitaire est **proposé automatiquement**
  (= total du détail); un prix déjà saisi n'est jamais écrasé. Une facture déjà envoyée reste
  verrouillée (détail visible en lecture seule).

**Implementation completee (2026-09-17):**
- `supabase/migrations/20260917_add_invoice_jobe_detail.sql` (nouveau) — `invoices.jobe_detail_items` JSONB
- `components/invoices/InvoiceEditor.js` v2.13.0 — `generateSourceLines()`, état `jobeDetail`,
  section « Détail du forfait », `jobeSummary`, `applyDetailTotalToForfait()`,
  `regenerateDetailFromSource()`, `buildJobeDetailPayload()`; pré-remplissage du prix forfaitaire
- `app/api/invoices/route.js` v1.4.0 — POST accepte `jobe_detail_items`; repli sans la colonne
  (PGRST204/42703) + warning
- `app/api/invoices/[id]/route.js` v1.3.0 — PUT accepte `jobe_detail_items`; même repli + warning
- `supabase/migrations/20260917b_add_labor_cost_hourly_rate.sql` (nouveau) — `settings.labor_cost_hourly_rate`
- `app/api/settings/route.js` v1.6.0 + `app/(protected)/parametres/page.js` v2.7.0 — champ Coût horaire interne
- `components/invoices/InvoiceEditor.js` v2.14.0 — coûtant M.O., coûtant total, profit/marge, auto-proposition du prix sur brouillon Jobé à 0 $

**Non modifié (volontairement):** `send-email/route.js` (PDF), `report-data.js`, statistiques
financières, état de compte, factures non-Jobé, workflow BT Prix Jobé (2 PDF).

**Reste:** exécuter les migrations SQL `20260917_add_invoice_jobe_detail.sql` et
`20260917b_add_labor_cost_hourly_rate.sql` dans Supabase Dashboard, puis saisir le coût horaire
interne dans Paramètres (sans les migrations, la facture est sauvegardée avec son prix, un
avertissement s'affiche, le détail est reconstruit depuis le BT à chaque ouverture et le coûtant
M.O. reste « inconnu »).

---

## Facturation — Recherche d'article + inventaire ajusté selon les corrections ✅ COMPLETE (2026-09-17)

**Problème (Martin, 2026-09-17):** item erroné dans un BT → retiré dans la facture, mais aucune
recherche d'article pour en ajouter un autre (contrairement au BT/BL). Et question: que devient
l'inventaire quand on retire/ajoute des quantités directement dans la facture? Réponse avant ce
correctif: **rien** — le stock sorti à la signature du BT restait tel quel, faux dans les deux sens.

**Solution:**
- **Recherche d'article** (`InvoiceProductSearch.js`, même recherche tolérante que BT/BL) sous les
  lignes de la facture et dans le « Détail du forfait » (Jobé). Résultat: code, description,
  vendant, coûtant, En main. Un tap ajoute la ligne (qté 1, prix vendant) ou **augmente la
  quantité** si l'article est déjà là. L'ancien « + Ajouter ligne » devient « + Ligne libre ».
- **Synchronisation inventaire** après chaque sauvegarde (`POST /api/invoices/[id]/sync-inventory`):
  `delta(produit) = qté facturée − qté du BT/BL − ajustements déjà appliqués`
  → delta > 0: sortie (OUT), delta < 0: retour en stock (IN). Mouvements `reference_type='invoice'`
  (N° de facture en référence, libellé « Facture (correction) » dans les historiques), `stock_qty`
  mis à jour. **Idempotent**: re-sauvegarder n'ajuste que la différence; supprimer la facture
  (brouillon) **annule** les ajustements. Résumé affiché après la sauvegarde (alerte).
- Jobé: référence = matériaux du détail du forfait; sans détail enregistré → aucun ajustement.
- Non couvert: un item non inventorié (code introuvable) est ignoré et signalé; la M.O. et le
  transport ne touchent jamais l'inventaire.

**Implementation completee (2026-09-17):**
- `components/invoices/InvoiceProductSearch.js` (nouveau)
- `components/invoices/InvoiceEditor.js` v2.15.0 — recherche (facture + détail), `addProductToLines()`, `syncInventory()` après POST/PUT dans Sauvegarder / Imprimer / Sauvegarder & Envoyer
- `lib/services/invoice-inventory.js` (nouveau) — `syncInvoiceInventory(invoiceId, { revert })`
- `app/api/invoices/[id]/sync-inventory/route.js` (nouveau)
- `app/api/invoices/[id]/route.js` v1.4.0 — DELETE: revert des ajustements avant suppression
- `components/InventoryManager.js` v3.14.1 — libellé « Facture (correction) »

Aucune migration SQL requise.

---

## Aucun défilement horizontal — check-up de tous les modules ✅ COMPLETE (2026-09-17)

**Demande (Martin):** plus de défilement de gauche à droite, surtout desktop et tablette, dans tous
les modules; vérifier partout et corriger ce qui déborde; rapport des changements.

**Méthode:** banc de mesure automatisé (Chromium/Playwright sur le build de production, session et
données factices injectées): 16 pages × 7 largeurs (1920, 1366, 1280, 1024, 820, 768, 390) +
14 fenêtres modales (BA, Soumission, AF, À Commander, Éditeur de facture, Factures, État de compte,
Rapports compta, fiche Inventaire, Gestion Clients, Note, MaterialSelector BT/BL, Statistiques
Financier) × 4 largeurs. Mesure = `scrollWidth` du document vs largeur d'écran + liste des éléments
qui dépassent le bord droit (hors conteneurs à défilement interne).

**Résultat avant:** 50 pages sur 112 débordaient — de +481 px (1920) à +1057 px (1024). Cause unique:
la barre de navigation (noms complets de 10 modules + courriel + « Se déconnecter » ≈ 2000 px).
Sur l'écran de Martin (Windows à 150 %: 1920 px physiques = 1280 px CSS), toutes les pages
défilaient. Cellulaire (390 px): +3 px et boutons qui chevauchaient le logo.
**Résultat après:** 0 sur 112 pages, 0 sur 56 modales. Barre sur une seule ligne à 1920, 1700,
1536, 1280, 1024, 820, 412, 390 et 360 px; barre `sticky` toujours fonctionnelle.

**Implementation completee (2026-09-17):**
- `components/Navigation.js` v2.4.0 — libellés courts + icône de 1024 à 1699 px (nom complet en
  infobulle), noms complets à partir de 1700 px, texte plus petit, conteneur pleine largeur,
  `flex-wrap` de secours, courriel retiré de la barre (dans l'infobulle du bouton), « Se déconnecter »
  en icône sous 1700 px; cellulaire: logo 56 px, boutons 44 px, « Se déconnecter » dans le menu « Plus »
- `components/DbStatusBadge.js` v1.0.1 — pas de marge horizontale sur cellulaire
- `app/globals.css` — `html { overflow-x: hidden }` (filet de sécurité global, `<body>` non touché
  pour préserver la barre `sticky`)

**Initiatives prises (à valider):** courriel de l'utilisateur retiré de la barre (visible dans
l'infobulle et dans le menu « Plus »); libellés abrégés sur desktop 1024-1699 px; « Se déconnecter »
dans le menu « Plus » sur cellulaire.

### Bug: Inventaire « Réservé −0 » / « En commande +0 » figés — route de réservation mise en cache statique par Next.js ✅ CORRIGÉ (2026-11-03)

**Symptôme (Martin, 3 nov.):** JBX884 (1 en main) ajouté au BT-2026-207, sauvegardé la veille en brouillon et non
signé, mais la fiche Inventaire affiche « Réservé (BT/BL non signés) −0 ». Vérification SQL: la ligne existe bien dans
`work_order_materials` (`product_id` = `product_code` = `JBX884`, qté 1, BT en `draft`), et seulement 92 lignes à lire
(loin du plafond 1000). La donnée est bonne, c'est la route qui ment.

**Cause:** `app/api/inventory/reservations/route.js` exportait `GET()` sans paramètre et sans
`export const dynamic = 'force-dynamic'`. En Next.js 14, une telle route est **statique**: elle est exécutée une seule
fois au déploiement Vercel et sa réponse est servie telle quelle ensuite. « En commande » et « Réservé » reflétaient
donc l'état de la base **au dernier déploiement** (d'où l'impression que « ça marchait » juste après chaque correctif,
puis dérivait en silence). Trois autres routes GET() sans paramètre avaient le même oubli: `products/groups`
(nouveau groupe invisible jusqu'au déploiement suivant), `send-daily-report`, `send-weekly-report`.

**Implementation completee (2026-11-03):**
- `app/api/inventory/reservations/route.js` v1.2.0 — `force-dynamic` + `Cache-Control: no-store`; erreurs Supabase
  vérifiées sur chaque requête (avant: `data` null avalé → « succès » avec zéro réservation partout); lecture paginée
  par 1000 (AF, BT, BL, matériaux); clés produit normalisées (`trim`); paramètre de diagnostic
  `?code=JBX884` qui retourne les lignes brutes trouvées (BT/BL/AF) + les quantités calculées
- `app/api/products/groups/route.js` v1.1.0, `app/api/send-daily-report/route.js` v1.1.0,
  `app/api/send-weekly-report/route.js` v1.1.0 — `export const dynamic = 'force-dynamic'`
- `CLAUDE.md` — règle « Routes API GET » (Standards de Code) + bug dans « Bugs connus »
- Aucune migration SQL requise. Vérification après déploiement: fiche JBX884 → « Réservé −1 », ou
  `/api/inventory/reservations?code=JBX884` dans le navigateur

## Dossier BA — Factures liées (PDF) dans l'onglet « Docs » ✅ COMPLETE (2026-11-04)

**Demande (Martin, 4 nov.):** voir, dans le dossier d'un BA client, les factures qui portent ce N° de BA,
en PDF; et que les factures déjà faites y apparaissent aussi.

**Implementation completee (2026-11-04):**
- `app/api/purchase-orders/[id]/invoices/route.js` (nouveau, `force-dynamic`) — GET: BT et BL dont
  `linked_po_id` = BA → factures créées depuis ces documents (`invoices.source_type/source_id`) **ou**
  référencées par leur `invoice_id` (union, donc robuste si un lien `invoice_id` est resté NULL). Pour
  chaque facture, nouvelle URL signée (24 h) vers le PDF du bucket `invoices`
  (`YYYY/MM/facture-{n}.pdf`): `has_pdf`, `pdf_url` (voir) + `pdf_download_url` (téléchargement forcé).
  BT/BL facturés dans Acomba (`invoice_id = -1`) renvoyés dans `external`. Erreurs Supabase vérifiées
- `app/api/invoices/[id]/send-email/route.js` v1.9.0 — mode `pdf_only`: génère le PDF + upload Storage et
  retourne `pdf_url` **sans courriel et sans toucher au statut** ni à `pdf_url` de la facture (une facture
  brouillon reste brouillon; une facture envoyée n'est pas marquée « renvoyée »)
- `components/PurchaseOrderModal.js` v1.3.0 — onglet **Docs**: section « 🧾 Factures liées (n) » (date,
  total, statut Brouillon/Envoyée/Partielle/Payée, Prix Jobé, N° BT/BL source), boutons **Voir** (ouvre le
  PDF, tablette) / **Télécharger** (ordinateur) si le PDF est en stockage, sinon **« Générer le PDF »**
  (facture ancienne ou brouillon; « Régénérer » sur un brouillon); bouton « Actualiser »; ligne « Facturés
  dans Acomba » s'il y a lieu; compteur de factures ajouté à la pastille de l'onglet Docs; rechargement sur
  `ba-list-updated`. Même rendu dans le panneau latéral (SplitView → `PanelPurchaseOrder`)
- **Factures déjà faites:** rien à migrer ni à rattacher — la liste est calculée en direct, donc toutes les
  factures existantes dont le BT/BL est lié au BA apparaissent immédiatement. Celles envoyées/imprimées depuis
  l'app ont déjà leur PDF (Storage); pour les autres, « Générer le PDF » le crée à partir des données de la
  facture. Une facture dont le BT/BL n'a **pas** de BA lié n'apparaît pas: lier le BT/BL au BA suffit
- Aucune migration SQL requise

---

## Conditions de paiement + intérêts unifiés (Soumission, Facture, État de compte) ✅ COMPLETE (2026-11-04)

**Demande (Martin, 4 nov.):** ajouter sur la soumission, après « Paiement: Net 30 jours », la ligne
« Intérêts de 18 %/an (1,5 %/mois) sur tout solde en souffrance après l'échéance. »; même mention sur la
facture; même formulation sur l'état de compte; une seule constante partagée pour
que les gabarits ne divergent plus; « Net 30 jours » issu de la même source que le calcul de l'échéance;
« Conditions: Net 30 jours » dans l'en-tête de l'état de compte; la condition de chaque client vient de sa
fiche (`clients.payment_terms`).

**Implementation completee (2026-11-04):**
- `lib/constants/paymentTerms.js` (nouveau, CommonJS comme `pdf-common.js` → `import` et `require`) —
  source unique: `PAYMENT_TERMS` (libellé + `net_days`: Net 30 → 30, 2 % 10 Net 30 → 30, Payable sur
  réception → 0), `DEFAULT_PAYMENT_TERMS`, `resolvePaymentTerms(client, paramètres)` (client → Paramètres →
  « Net 30 jours »), `computeDueDate(dateFacture, condition)` (arithmétique UTC sur la date seule, aucun
  décalage de jour), `DEFAULT_LATE_INTEREST_ANNUAL_RATE = 18`, `lateInterestNotice(taux)` → « Frais de retard
  de 1,5 % par mois (18 % par année) sur tout solde en souffrance après l'échéance. » (format fournisseur, mensuel
  en premier comme Lumen; **sans « composés »** car le calcul est un intérêt simple: solde × taux × jours ÷ 365;
  mensuel = annuel ÷ 12, vide si taux 0),
  `paymentConditions()` (facture/BL) et `submissionConditions()` (soumission)
- **Soumission** `components/SoumissionsManager.js` v2.7.0 — même liste dans le PDF jsPDF, l'impression CSS
  et le corps du courriel: validité 30 j · « Paiement: <condition de la fiche client, sinon Paramètres> » ·
  intérêts · prix sujets à changement. Les Paramètres (`/api/settings`) sont chargés une fois à l'ouverture
- **Facture** `app/api/invoices/[id]/send-email/route.js` v1.8.0 — « Échéance: » dans l'en-tête du PDF (sous
  « Termes: ») + mention d'intérêts en pied (noir pur) + même phrase dans le courriel
- **Échéance (source unique)** `app/api/invoices/route.js` v1.5.0 — `computeDueDate()` à la création;
  `app/api/invoices/[id]/route.js` v1.5.0 — échéance **recalculée** au PUT quand la date de facture ou la
  condition change (avant: figée à la création, donc fausse après un changement de condition)
- **Bon de livraison et Bon de travail: inchangés** (précision de Martin, 4 nov.): ces formulaires ne portent
  aucun montant dû, donc aucune condition de paiement ni mention d'intérêts
- **État de compte** `lib/services/statement-data.js` v1.3.0 (`paymentTerms` résolu), `app/api/statements/
  [clientId]/route.js` v1.3.0 (`payment_terms`), `send-email/route.js` v1.6.0 (« Conditions: » dans l'en-tête
  PDF, avis d'intérêts = phrase partagée, notes de pied en noir), `components/invoices/ClientStatementView.js`
  v1.11.0 (pastille « Conditions: Net 30 jours » toujours visible)
- **Colonne « INTÉRÊTS » par facture** (demande Martin, 4 nov.) `send-email/route.js` v1.7.0 — le tableau du
  PDF du relevé montre l'intérêt de chaque facture en retard (« - » sur une facture à jour ou un crédit); le
  total des intérêts reste au sommaire sous le solde. Colonne présente seulement si des intérêts sont facturés
  (case « Facturer les intérêts de retard » cochée et intérêts > 0); largeurs des colonnes rééquilibrées
- **Sélecteurs** `components/ClientModal.js` v2.4.0, `app/(protected)/parametres/page.js` v2.8.0,
  `components/invoices/InvoiceEditor.js` v2.16.0 — options tirées de `PAYMENT_TERMS`; `app/api/settings/route.js`
  v1.7.0 — défauts partagés + validation de `default_payment_terms`
- Taux: `settings.late_interest_annual_rate` (Paramètres, défaut 18) alimente **tous** les documents; un taux à
  0 retire la phrase partout. La case « Facturer les intérêts de retard » de l'état de compte garde son effet
- Aucune migration SQL requise

---

## Déduction « Varia » — fiche de facturation sans facture (client qui règle sans facture) ✅ COMPLETE (2026-11-07)

**Demande (Martin, 5-7 nov.):** environ 1 fois sur 1000, le client veut régler sans facture alors que le BT/BL est
déjà commencé. Besoin: voir les vendants des items et du travail, sortir les matériaux de l'inventaire, puis
fermer le dossier **sans** produire de facture. Options écartées: bouton dans le BT/BL (trop lourd),
suppression du brouillon (stock non diminué), « Marquer facturé (Acomba) » (le mot ne convient pas).

**Décisions (Martin, 7 nov.):**
- Flux: tout fonctionne comme avant pour le BT/BL → Martin le signe lui-même sans l'envoyer au client
  (destinataires vides) → le BT/BL tombe dans « À facturer » → « $ Facturer » → la fiche montre coûtants,
  vendants, heures → case **« Varia »** au-dessus de « Prix forfaitaire (Jobe) »
- Cocher = **fenêtre de confirmation** bloquante (Confirmer / Annuler), pas un toast
- Case visible sur **toutes** les plateformes (l'idée « PC seulement » a été abandonnée)
- Boutons du bas **inchangés**; « Imprimer » et « Sauvegarder & Envoyer » répondent **« NE FONCTIONNE PAS »**;
  seuls « Sauvegarder » et « Annuler » agissent
- Mot de la mention: **« Varia »** (neutre, crédible dans un rapport; changeable en une constante)
- Le BT/BL **reste dans la liste BT/BL** avec la mention; **rien** dans l'archive des Factures, **aucun** numéro
- Pas d'action « Retirer la mention »: si le client change d'idée (jamais arrivé), Martin fera une facture
  globale sans items
- Toast de confirmation après la sauvegarde

**Implementation completee (2026-11-07):**
- `lib/constants/deduction.js` (nouveau) — `DEDUCTION_LABEL = 'Varia'`, `DEDUCTION_INVOICE_ID = -2`,
  `EXTERNAL_INVOICE_ID = -1`, `DEDUCTION_REFERENCE_TYPE = 'deduction'`, `isDeduction()`, `isExternalInvoice()`,
  `invoiceIndicator()` (pastille + infobulle: rouge / vert / ambre Acomba / violet Varia)
- `lib/services/invoice-inventory.js` v1.1.0 — cœur de calcul extrait (`syncDocumentInventory`) et réutilisé:
  `syncInvoiceInventory` (inchangé pour les factures) + `syncDeductionInventory(doc)` (fiche non enregistrée,
  `reference_type='deduction'`, `reference_number` = N° du BT/BL, note « Varia (BT-…) — correction: … »),
  delta = fiche − BT/BL − déjà appliqué → idempotent si la fiche est resoumise
- `app/api/invoices/deduction/route.js` (nouveau) — POST: vérifie le BT/BL (404), refuse si déjà facturé, déjà
  « Varia » ou si une facture existe (409); **inventaire d'abord, marquage ensuite** (`invoice_id = -2`, vérifié,
  2 tentatives, `.is('invoice_id', null)`): si le marquage échoue, le BT/BL reste dans « À facturer » et une
  nouvelle tentative n'ajuste que la différence. Aucune écriture dans `invoices`
- `components/invoices/InvoiceEditor.js` v2.17.1 — case « Varia » (même mot que la mention; création depuis BT/BL seulement, jamais
  sur une facture existante), fenêtre de confirmation (z-70, 44 px, fond cliquable = annuler), pastille
  « aucune facture » une fois cochée; `handleSave(false)` → `handleDeduction()` (POST deduction, alerte
  récapitulative des ajustements d'inventaire comme pour une facture, fermeture avec message); `handleSave(true)`
  et `handlePrint` → `alert` + bandeau « NE FONCTIONNE PAS … »; infobulles des 2 boutons; libellé « Varia »
  dans l'historique des mouvements du modal produit
- `components/invoices/InvoiceManager.js` v2.8.0 — `handleEditorClose(saved, info)` → toast `info.message`
  (« Déduction appliquée: BT-… marqué « Varia » (aucune facture créée) »)
- `app/bons-travail/page.js` v2.8.0 — pastille violette + mention « Varia » (cartes mobile + tableau desktop),
  libellés via `invoiceIndicator()`
- `app/api/statistics/route.js` v1.1.0 — `invoice_id` lu, champ `isDeduction` par BT/BL + `force-dynamic`;
  `components/statistics/SalesReport.js` v1.2.0 — pastille « Varia » (tableau + cartes);
  `components/statistics/StatisticsPDFExport.js` v1.1.0 — « BT-… (Varia) » dans le PDF
- `components/InventoryManager.js` v3.16.0 — libellé « Varia » pour `reference_type='deduction'`
- `app/api/purchase-orders/[id]/invoices/route.js` v1.1.0 + `components/PurchaseOrderModal.js` v1.4.0 — onglet
  Docs du BA: ligne « Varia (aucune facture): BT-… »
- **Non touché (par construction):** archive des Factures, état de compte, rapports compta, statistiques
  financières, numérotation des factures, relink, mark-external (tous lisent `invoices` ou `invoice_id IS NULL`)
- **Reste visible:** le BT/BL dans les statistiques opérationnelles (avec la mention) et dans les rapports
  journalier/hebdomadaire par courriel (liste des BT)
- Aucune migration SQL requise

### 2026-11-08 - Liste des BA: pastille « Factures » à la place du camion ✅ COMPLETE (2026-11-08)
- **Besoin (Martin):** dans la liste des BA, le petit camion (nombre de livraisons) ne sert jamais. Voir
  plutôt s'il y a une ou des factures envoyées au client pour ce BA.
- **Implementation:**
  - `app/api/purchase-orders/invoices-summary/route.js` (nouveau) — résumé par BA en UNE requête (tous les BA
    ou `?ids=`): BT/BL rattachés (`linked_po_id`) → factures créées depuis ces documents OU référencées par
    `invoice_id` (même union robuste que l'onglet Docs); compte envoyées (sent/partial/paid), brouillons,
    payées, liste courte (N°, statut, total, N° BT/BL); BT/BL « Acomba » (-1) et « Varia » (-2). supabaseAdmin
    (RLS), paginé, `force-dynamic`, `no-store`
  - `components/PurchaseOrderManager.js` v1.3.0 — pastille « Factures » (icône reçu): **vert** = n factures
    envoyées (« ✓ » si toutes payées), **ambre** = n brouillons non envoyés (« n br. ») ou « Acomba »,
    **violet** = « Varia », **gris « 0 »** sinon; infobulle détaillée; tap → dossier BA sur l'onglet Docs.
    Compteur `delivery_slips` et icône camion retirés
  - `components/PurchaseOrderModal.js` v1.5.0 — prop `initialTab`
- Aucune migration SQL requise

### 2026-11-08 - État de compte: outil de tri (Nom / Montant dû / En retard) ✅ COMPLETE (2026-11-08)
- **Besoin (Martin):** dans Facturation → onglet État de compte, pouvoir trier la liste des clients:
  ordre alphabétique, montant dû, en retard.
- **Implementation:** `components/invoices/StatementManager.js` v1.2.0
  - 3 boutons de tri dans la barre de recherche (icône + libellé, 44 px sur mobile): **Nom (A-Z)**
    (collation fr-CA, accents/casse ignorés), **Montant dû** (décroissant — défaut, = ordre actuel de l'API),
    **En retard** (montant en retard décroissant, puis nombre de jours de retard le plus élevé, puis solde,
    puis nom)
  - Desktop: en-têtes **Client**, **En retard**, **Solde dû** cliquables (même tri), flèche mise en évidence
    sur la colonne active
  - Choix mémorisé dans `localStorage` (`statements_sort`); tri côté client sur la liste déjà chargée
    (aucun appel API supplémentaire, fonctionne aussi avec la recherche et « Tous les clients »)
- Aucune migration SQL requise

### 2026-11-08 - Statistiques opérationnelles: chiffres faux (Revenu 107 $ / coûts 1 $ pour un BT de ~3 500 $) ✅ COMPLETE (2026-11-08)
- **Besoin (Martin):** vérifier le module Statistiques à fond (fait avant la Facturation): un BT récent de
  ~3 500 $ affichait « Revenu 107 $, coûts 1 $ ». Doit être fonctionnel à 110 %. Et pouvoir voir les
  documents envoyés (Factures, Soumissions, BT/BL) depuis ce module.
- **Causes trouvées (`app/api/statistics/route.js` v1):**
  1. Revenu BT = **matériaux seulement**: `time_entries` (heures × taux) et frais de déplacement jamais comptés
     → 107 $ = juste les matériaux du BT.
  2. Coûtant cherché par `product_id` **seul** dans `products`: les SKU texte sont souvent stockés dans
     `product_code` avec `product_id` NULL (bug connu WorkOrderForm) et les non-inventaire sont dans
     `non_inventory_items` → coûtant 0 presque partout (→ 1 $).
  3. La **facture** (qui contient le vrai montant facturé, Prix Jobé compris) n'était jamais consultée.
  4. Soumissions additionnées aux BT/BL dans les totaux (double compte d'une même job).
  5. Filtre « Produit / Item » sans effet (TODO jamais fait); `limit` plafonné à 100 → l'export PDF
     « tous les résultats » n'avait que 100 lignes; erreurs Supabase avalées (liste vide « réussie »).
- **Implementation:**
  - `lib/services/statistics-data.js` (nouveau) — **la facture fait foi**: BT/BL facturé → sous-total avant
    taxes de la/les facture(s) liée(s) (par source ou `invoice_id`, notes de crédit déduites), ventilation
    M.O./déplacements/matériaux/forfait via `salesBreakdown` (même logique que les rapports compta);
    non facturé (ou Acomba/Varia) → **estimation** identique au pré-remplissage de facture (heures × taux
    client, surcharges soir/sam./dim. 1,5× et férié 2×, frais de déplacement par session, matériaux qté ×
    vendant, item importé d'un AF → vendant inventaire), `estimated: true`. Coûts: matériaux par
    `product_id` OU `product_code` (products puis non_inventory_items, casse ignorée; Prix Jobé → coûtants
    figés du détail du forfait) + **M.O. = heures × `settings.labor_cost_hourly_rate`** (0 = non compté, avis
    affiché). Soumissions: valeur/coût listés, **exclues des totaux** (`summary.soumValue`). Produits sans
    fiche comptés (`unknownProducts`) et signalés. Lecture paginée, requêtes par lots de 150 ids
  - `app/api/statistics/route.js` v2.0.0 — délègue au service; filtre `invoiced` (all/invoiced/not_invoiced);
    filtre produit fonctionnel (code ou description, matériaux + lignes de facture); `limit` jusqu'à 5000;
    erreurs → HTTP 500 avec message; `no-store`
  - `app/api/invoices/[id]/pdf-url/route.js` (nouveau) — URL signée fraîche du PDF (Storage) ou `has_pdf:false`
  - `components/statistics/SalesReport.js` v2.0.0 — pastilles **Estimé** / **Acomba** / Varia à côté du N°;
    revenus et coûts ventilés (sous-ligne + infobulle); colonne **« Documents »**: `Fact. 23080` (vert; ambre
    si brouillon; « Crédit » rose) → tap = **PDF de la facture** (généré via `pdf_only` s'il n'existe pas
    encore, fenêtre ouverte avant l'appel pour ne pas être bloquée sur tablette), `BA …` et `Soum. …` →
    panneau SplitView; le N° du BT/BL ouvre déjà son panneau. Résumé: documents de vente (facturés /
    estimés), revenus facturé vs estimé, coûts Mat. + M.O. (ou « M.O. non configurée »), Soumissions (valeur)
    à part, ligne de ventilation, avertissement produits sans fiche. Cartes mobile: mêmes infos
  - `components/statistics/StatisticsFilters.js` v1.1.0 — boutons **Facturation**: Tous / Facturés / Non facturés
  - `components/statistics/StatisticsManager.js` v2.2.0 — paramètre transmis, PDF complet (5000), note explicative
  - `components/statistics/StatisticsPDFExport.js` v2.0.0 — colonne « Facture », résumé ventilé, soumissions à part
- **Vérification:** banc d'essai sur base simulée (20 cas): BT facturé 3 500 $ − crédit 100 $ = 3 400 $ avec
  ventilation exacte et coûts (CI71 par product_code, P1-540 en non_inventory, M.O. 5,5 h × 40 $); BT non
  facturé férié 3 h × 95 $ × 2 + 45 $ + matériaux = 745 $; Varia estimé au taux par défaut; BL 10 × 60 $;
  filtres produit/facturation/client; soumissions hors totaux. `next build` complet OK (routes ƒ Dynamic)
- **Pour que le coût M.O. compte:** saisir « Coût horaire interne (main d'oeuvre) » dans Paramètres → Facturation
- Aucune migration SQL requise

---

### 2026-11-10 - Bug: recherche de l'onglet « Factures » — impossible de taper un N° complet ✅ CORRIGÉ (2026-11-10)
- **Symptôme (Martin):** taper « 23 » pour trouver la facture 23042 → la page « se rafraîchit » et il faut
  recommencer; ensuite seulement « 230 », puis « 2304 » — jamais le numéro entier
- **Reproduit** en Playwright sur l'ancien code: après « 23 », le champ n'a plus le focus pendant le chargement,
  les touches « 042 » sont perdues, la valeur reste « 23 »
- **Cause:** dans `components/invoices/InvoiceManager.js`, le spinner « Chargement... » remplaçait TOUT le contenu
  de l'onglet (barre de recherche comprise). La recherche étant côté serveur (debounce 400 ms → `fetch` →
  `loading=true`), le champ était démonté/remonté à chaque frappe → focus perdu; au clic suivant, le
  select-au-focus faisait repartir la saisie
- **Correctif:** `InvoiceManager.js` v2.9.0 — les filtres restent montés, seul le tableau affiche le spinner.
  Vérifié en Playwright: « 23 » + attente + « 042 » → valeur « 23042 », focus conservé pendant le chargement
- **Audit des autres outils de recherche du code** (demandé): Inventaire (`InventoryManager`), État de compte
  (`StatementManager`), Notes, liste BT/BL (`bons-travail/page.js`), BA (`PurchaseOrderManager`), AF
  (`SupplierPurchaseManager`), Soumissions, Clients, Statistiques (bouton Rechercher), À Commander,
  `MaterialSelector`, `ClientSelect`, `PanelSoumissionsList`, `WorkOrderList` → tous gardent leur champ monté
  pendant le chargement (spinner limité à la liste) ou filtrent côté client sans rechargement → **aucun autre
  cas à corriger**
- **Règle retenue:** un spinner de chargement ne doit jamais englober le champ de recherche qui l'a déclenché
- Aucune migration SQL requise

### 2026-11-10 - Paiements visibles par facture (onglet Factures) ✅ COMPLETE (2026-11-10)
- **Besoin (Martin):** voir les données de paiement rattachées à chaque facture payée: date, mode, N° de
  chèque/virement, note, et la ou les factures payées dans ce paiement. Question: où le mettre dans le module?
- **Constat:** l'état de compte est « open item » — une facture payée en disparaît, donc ses paiements n'étaient
  plus consultables (seul le rapport de paiements compta les listait, sans lien par facture)
- **Emplacement retenu:** onglet **Factures** (là où on cherche une facture par son numéro), pastille sous le
  statut: « **Payée le 5 fév. 2026 · Chèque #1234** » (payée) ou « **Reçu 40,00 $ le … · Interac · #C1A2B3** »
  (partielle), « (+n) » s'il y a plusieurs paiements; desktop (colonne Statut) + mobile (carte, 44 px). Un tap
  ouvre la fenêtre **« Paiements »**
- **Fenêtre « Paiements »** (`components/invoices/InvoicePaymentsModal.js`, nouveau, portail z-[80], Échap/fond/X):
  en-tête N° facture + client + BT/BL; sommaire **Total facture / Crédité (encaissé + escompte) / Solde** + statut;
  par paiement: date, montant, mode, N° de référence (« aucun N° » sinon), escompte, note (italique), et si la
  saisie couvrait plusieurs factures: encadré « **Paiement global de 944,00 $ (+ escompte 6,00 $) réparti sur
  3 factures** » suivi d'un **tableau** (demande Martin, même jour — remplace les bulles): une ligne par facture
  **N° de facture · Date de la facture · Payé (par ce paiement) · Solde** (montant restant en ambre, « Réglée »
  sinon), facture courante surlignée, ligne « Total du paiement »; défilement interne au tableau sur cellulaire;
  suppression d'un paiement (confirmation explicite,
  avertit que les autres factures du même paiement ne sont pas touchées; statut recalculé via l'API existante);
  bouton « État de compte du client »; message spécifique pour une facture marquée payée avant le module
  (juin 2026): « aucun détail enregistré »
- **Implementation:**
  - `app/api/invoices/[id]/payments/route.js` (nouveau, v1.1.0) — facture + paiements + « sœurs » (N°, date,
    total, solde restant = total − crédité, statut): la saisie multi-factures
    de l'état de compte écrit UNE ligne `invoice_payments` PAR facture (même client, date, mode, référence, créées
    à quelques secondes d'intervalle) → regroupement par cette signature + `created_at` ± 2 min; référence
    comparée sans espaces/casse; jamais un autre client; `legacy_paid`; `force-dynamic`
  - `app/api/invoices/route.js` v1.6.0 — `?with_payments=1`: les paiements de toute la page en 1 requête groupée
  - `components/invoices/InvoiceManager.js` v2.9.0 — pastille + fenêtre, `onChanged` recharge la liste
  - `components/invoices/InvoicePaymentsModal.js` v1.1.0 — tableau des factures du même paiement (au lieu de bulles)
- **Vérification:** tests API sur base simulée (regroupement 3 factures/chèque #1234, escompte, virement sans N°
  non regroupé avec une saisie 10 min plus tard, autre client exclu, 404/400, facture « legacy ») + Playwright
  (pastille, fenêtre, Échap, mobile 412 px sans débordement). `next build` OK (route ƒ Dynamic)
- Aucune migration SQL requise; aucune nouvelle table (backup inchangé)

### 2026-11-10 - Facturation: débordement des onglets et des filtres « Du / au » sur cellulaire ✅ CORRIGÉ (2026-11-10)
- **Symptôme (capture Playwright 412 px, lors du travail sur la recherche):** la rangée des 4 onglets (« Rapports
  compta » hors de la carte) et la ligne « Du [date] au [date] » (deux `<input type="date">` à largeur intrinsèque
  ~144 px) dépassaient la carte blanche et étaient tronquées à 390-412 px, dans les onglets « À facturer » ET
  « Factures ». La page ne défilait pas (filet `html { overflow-x: hidden }`), le contenu était simplement coupé
- **Correctif:** `components/invoices/InvoiceManager.js` v2.9.1 — onglets en `flex-wrap` (2 lignes sur cellulaire)
  et 44 px; rangée de dates en pleine largeur sous 640 px (`w-full`, champs `flex-1 min-w-0`, 44 px), bouton
  « Réinitialiser » pleine largeur; champs de recherche 44 px. Au-delà de 640 px (tablette/desktop): aucun changement
- **Vérification (Playwright, mesures DOM):** 390 / 412 / 768 / 820 / 1024 / 1366 px × 2 onglets, filtre actif
  (bouton Réinitialiser visible): tous les onglets, champs de date et bouton entièrement dans la carte, page sans
  défilement horizontal (0 px), hauteurs ≥ 44 px sous 640 px. Régression recherche (focus conservé) re-vérifiée
- Aucune migration SQL requise

### 2026-11-10 - Fenêtre « Paiements »: poubelle derrière une option de Paramètres (consultation par défaut) ✅ COMPLETE (2026-11-10)
- **Décision Martin:** la fenêtre « Paiements » d'une facture (onglet Factures) est un écran de consultation.
  La suppression d'un paiement y est « louche » par défaut: un paiement complet ne doit pas pouvoir être défait
  d'un tap depuis la liste des factures. Précision: la poubelle existait déjà dans l'état de compte (depuis
  juin 2026), mais seulement sur les factures encore ouvertes — une facture payée au complet n'y figure plus
- **Correctif:** Paramètres → Facturation → case **« Permettre la suppression d'un paiement depuis la fenêtre
  « Paiements » (onglet Factures) »**, **décochée par défaut**. Décochée: aucune poubelle, rappel « Consultation
  seulement… » sous le sommaire. Cochée: poubelle rouge par paiement (confirmation explicite, ligne retirée,
  statut recalculé → « Envoyée »/« Partielle », facture de retour à l'état de compte). Conseil affiché: cocher le
  temps d'une correction puis décocher
- **Implementation:**
  - `supabase/migrations/20261110_add_allow_payment_delete_from_invoices.sql` (nouveau) — `settings.allow_payment_delete_from_invoices BOOLEAN NOT NULL DEFAULT false`
  - `app/api/settings/route.js` v1.8.0 — champ autorisé + défaut false; si la colonne n'existe pas encore, les
    autres paramètres sont sauvegardés quand même et la réponse porte un `warning` explicite (pas d'écran rouge
    sur toute la page Paramètres)
  - `app/(protected)/parametres/page.js` v2.9.0 — case + explication; affiche le `warning`
  - `components/invoices/InvoicePaymentsModal.js` v1.2.0 — prop `allowDelete` (défaut false)
  - `components/invoices/InvoiceManager.js` v2.9.2 — transmet `settings.allow_payment_delete_from_invoices`
- **Vérification:** Playwright — option absente/false → aucune poubelle + rappel visible; option true → poubelle
  visible. `next build` OK. Table `settings` déjà dans le backup (aucune nouvelle table)
- **Reste:** exécuter la migration SQL `20261110_add_allow_payment_delete_from_invoices.sql` dans Supabase
  Dashboard (sans elle: la poubelle reste masquée — comportement par défaut voulu — et la case ne se mémorise pas,
  avec avertissement à la sauvegarde)

### 2026-11-17 - BCC: « En Main » ignorait les réservations BT/BL (stock réservé affiché comme disponible) ✅ CORRIGÉ (2026-11-17)
- **Symptôme (Martin, captures):** BA client PO 4515 (92 m de 104SOOW) → AF commandé (168 m « En commande ») →
  BCC: « En Main 151 », « B/O 0 ». Or les 151 m en stock étaient déjà sur un **BL brouillon** (152 m, PO 4460).
  La confirmation envoyée au client affirmait donc « en main » du matériel déjà promis à un autre dossier
- **Cause:** `BCCConfirmationModal.js` lisait `products.stock_qty` brut et ne consultait jamais
  `/api/inventory/reservations` (source du « Réservé (BT/BL non signés) » de l'Inventaire). Le B/O ne
  dépendait que des AF liés au BA (commandé − reçu): un AF non lié au BA ou un simple manque de stock
  donnaient B/O 0
- **Règle retenue (Martin):** du matériel réservé sur un BT/BL non signé **n'est pas disponible** pour la vente,
  la livraison ni le BCC. Exception logique: les BT/BL liés au **même BA** ne sont pas déduits (c'est
  précisément la commande qu'on confirme à ce client)
- **Implementation:**
  - `app/api/inventory/reservations/route.js` v1.3.0 — `details[].linked_po_id` sur les entrées BT et BL
  - `components/PurchaseOrder/BCCConfirmationModal.js` v1.8.0 — colonne **« Dispo »** (écran) = en main − réservé
    (autres dossiers), sous-ligne « 151 en main − 152 rés. » + infobulle; **B/O = min(qté cmd, max(B/O
    fournisseur, qté cmd − livrée − dispo))**; cartes mobile « Dispo: x » + pastille réservé; légende sous le
    tableau; bandeau ambre + repli sur le stock brut si l'API réservations échoue. Le PDF client
    (`send-confirmation`, inchangé) reçoit la quantité disponible dans sa colonne « En Main »
- **Vérification:** formule testée (cas Martin → Dispo 0, B/O 92; stock suffisant → B/O 0; manque sans AF →
  B/O = manque; tout livré → B/O 0; AF en surplus → plafonné à la qté cmd). `next build` OK. Aucune migration
- **Non couvert / à surveiller:** le sélecteur de matériaux BT/BL (`MaterialSelector.js`) affiche encore
  « En main » brut + « En commande » (pas le réservé). À faire si Martin le souhaite, en excluant le document
  en cours d'édition. Dans la capture, l'Inventaire montrait « Réservé −0 » pour 104SOOW alors que le BL
  affichait 152 m: à vérifier avec `/api/inventory/reservations?code=104SOOW` (si le BL est `signed`/`sent`,
  son stock est déjà sorti et il n'est plus « réservé », ce qui est normal)

### 2026-11-19 - Inventaire: suppression d'une fiche produit (nettoyage des doublons) ✅ COMPLETE (2026-11-19)
- **Besoin (Martin):** des doublons dans l'Inventaire, impossibles à effacer de la base. Demande: petit bouton
  rouge près d'« Annuler » au bas de la fiche, avertissement avant de procéder, vérification des mouvements et
  de l'historique de prix, et **voir les mouvements** avant de confirmer
- **Constat (base réelle, lecture seule):** 29 codes existent à la fois dans `products` et `non_inventory_items`,
  2 codes en double dans `non_inventory_items` (clé primaire `id`, pas le code), 1 doublon de casse dans `products`
- **Implementation:**
  - `app/api/products/delete/route.js` (nouveau) — GET = vérification (mouvements listés, historique de prix,
    lignes de BT/BL/BA, liens « As », liste À Commander, autres fiches du même code); POST = suppression d'UNE
    fiche (`products` par `product_id`, `non_inventory_items` par `id`), vérifiée par `.select()`. Les mouvements
    et les documents ne sont jamais effacés; les liens « As » ne sont retirés que si plus aucune fiche ne porte le
    code. `supabaseAdmin`, `force-dynamic`, erreurs remontées
  - `components/InventoryManager.js` v3.17.0 — bouton rouge « Supprimer » (44 px) à gauche d'« Annuler »; fenêtre
    rouge de confirmation: autres fiches du même code (conservées), avertissements (en main ≠ 0, réservé,
    en commande, documents), historique de prix, liste des mouvements; bouton « J'ai vu les mouvements —
    Supprimer » / « Supprimer définitivement », spinner, aucune suppression sans vérification réussie
- **Vérification:** `next build` OK (route `ƒ Dynamic`). Non testé contre la base réelle (aucune suppression faite)
- Aucune migration SQL requise, aucune nouvelle table (backup inchangé)

### 2026-11-19 - Inventaire: outil de fusion de doublons ✅ COMPLETE (2026-11-19)
- **Besoin (Martin):** impossible d'effacer un des 2 doublons quand des mouvements d'inventaire le relient à des
  BT/BL. Demande: un outil de fusion qui demande **quelle description et quel N° de produit garder**, et qui
  **fusionne l'historique de prix et les mouvements**
- **Implementation:**
  - `app/api/products/merge/route.js` (nouveau) — GET aperçu (nombre de lignes à transférer) / POST fusion.
    Transféré vers le code gardé: `inventory_movements`, `work_order_materials` et `delivery_note_materials`
    (`product_id` + `product_code`), `client_po_items`, `items_to_order`, articles JSON des AF
    (`supplier_purchases.items`) et des soumissions (`submissions.items`), `invoices.jobe_detail_items`, liens
    « As » (liens devenus doublons ou auto-référents retirés). Stock additionné (option), description choisie,
    **historique de prix fusionné** (prix actuel de la fiche gardée inchangé; les 3 prix précédents les plus
    récents des deux fiches, répétitions retirées). La fiche retirée n'est supprimée qu'à la fin; une erreur en
    route laisse les 2 fiches et la fusion peut être relancée (transferts idempotents)
  - `components/inventory/ProductMergeModal.js` (nouveau) — recherche de l'autre fiche (pré-remplie avec le
    code, tolérante), cartes « N° de produit à garder » et « Description à garder », résumé du résultat, case
    « Additionner les quantités en main », confirmation, spinner; portail, 44 px, feuille en bas sur cellulaire
  - `components/InventoryManager.js` v3.18.0 — bouton « Fusionner » au bas de la fiche (à côté de « Supprimer »)
    et dans la fenêtre de suppression; pied de fiche en `flex-wrap` (4 boutons sur cellulaire)
- **Vérification:** fusion testée sur base simulée (mouvements, BT/BL, AF JSON, liens « As », stock 5+3=8,
  historique de prix, refus de fusionner une fiche avec elle-même). `next build` OK. Non testé contre la base réelle
- **Non transféré:** texte des factures déjà émises (les lignes de facture ne portent pas de code produit)
- Aucune migration SQL requise, aucune nouvelle table (backup inchangé)

### 2026-11-19 - Inventaire: détection des doublons (bouton « Fusionner » conditionnel) ✅ COMPLETE (2026-11-19)
- **Demande (Martin):** le bouton « Fusionner » ne doit apparaître que s'il existe plus d'un code qui se
  ressemble — pour savoir d'un coup d'œil s'il y a des doublons
- **Règle « codes semblables »:** identiques une fois normalisés (`normalizeSearchKey`: casse, accents, tirets,
  espaces, points et symboles ignorés) → `P1-540` = `p1540` = `P1 540`; inclut le même code dans Inventaire et
  Non-inventaire
- **Implementation:**
  - `app/api/products/duplicates/route.js` (nouveau) — lecture paginée des codes des 2 tables, groupes de codes
    semblables, fiches complètes des seuls doublons; `force-dynamic`, erreurs remontées
  - `components/InventoryManager.js` v3.19.0 — « Fusionner » (fiche + fenêtre de suppression) visible seulement
    s'il y a un code semblable; pastille **« Doublon »** cliquable sur les lignes de la liste (infobulle: codes
    semblables); bouton **« Doublons (n) »** dans la barre d'outils → affiche toutes les fiches en double,
    regroupées; liste des doublons rechargée après une fusion ou une suppression
  - `components/inventory/ProductMergeModal.js` v1.1.0 — section « Codes semblables » proposée d'emblée
- **Vérification:** `next build` OK. Non testé à l'écran
- **Limite:** deux fiches du même article avec des codes vraiment différents ne sont pas détectées (la
  description n'est pas comparée)
- Aucune migration SQL requise

### 2026-11-19 - BT/BL: avis « produit en double » ✅ COMPLETE (2026-11-19)
**Constat:** l'ajout par la recherche refuse un produit déjà présent (« Ce produit est déjà dans la liste »),
mais la comparaison (`m.product_id === product.id`) ne tient plus après une sauvegarde/rechargement, et les
imports (soumission, AF) ne vérifient rien → un même produit peut se retrouver sur plusieurs lignes.
Décision Martin: on laisse faire, mais on le signale clairement.

**Implementation completee (2026-11-19):**
- `lib/utils/duplicateMaterials.js` (nouveau) - `materialCodeKey()` + `findDuplicateMaterials()` (code normalisé, nb de lignes, qté totale)
- `components/work-orders/DuplicateMaterialsFlag.js` (nouveau) - bandeau rose (fuchsia) + pastille « ×n » + classe de ligne partagée
- `components/work-orders/WorkOrderForm.js` v1.6.0 - bandeau au haut de « Matériaux et Produits »
- `components/delivery-notes/DeliveryNoteForm.js` v3.6.0 - bandeau au haut de « Matériaux livrés » + lignes du tableau B/O surlignées
- `components/work-orders/MaterialSelector.js` v1.10.0 - lignes en double surlignées + pastille « ×n » (prop `allMaterials`)
- Signalement seulement: aucun blocage, aucune fusion. Aucune migration SQL requise

### 2026-11-19 - BT/BL: ajustement d'inventaire rapide depuis l'ajout/la modification d'un matériau ✅ COMPLETE (2026-11-19)
**Besoin (Martin):** en préparant un BT/BL, le « En main » affiché révèle des erreurs d'inventaire; pouvoir
les corriger sur place, sans passer par Achat → Réception directe → Ajustement.

**Implementation completee (2026-11-19):**
- `components/inventory/QuickStockAdjustModal.js` (nouveau) - ajustement d'UN produit: stock relu à l'ouverture et avant l'écriture, ajustement (+/−) ou quantité comptée (liés), bouton « +/− », notes; écrit `stock_qty` + mouvement `direct_receipt` (« Ajustement inventaire (depuis BT-…) »). Prix jamais modifiés
- `components/work-orders/MaterialSelector.js` v1.11.0 - bouton « Ajuster stock » en haut à droite des fenêtres « Quantité » et « Modifier matériau »; « En main » rafraîchi aussitôt; masqué pour les non-inventaire
- `components/DirectReceiptModal.js` v1.8.2 - **fix saisie négative**: le champ refusait « − » seul et le champ vide (`isNaN → return`); texte tapé conservé + bouton « +/− » 44 px en mode Ajustement
- Aucune migration SQL requise

### 2026-11-25 - Bug: AF — mauvais contact sur le PDF + cases « Destinataire(s) courriel » oubliées ✅ CORRIGÉ (2026-11-25)

**Symptôme:** un autre contact que le principal est coché pour l'envoi d'un AF, mais le PDF affiche
le contact et le courriel du principal; en rouvrant l'AF, la case cochée est revenue au principal.

**Causes:**
- Les cases cochées n'étaient qu'un état local du formulaire, jamais enregistré: à chaque
  réouverture de l'AF → retour au contact principal, donc PDF réimprimé avec le principal.
- PDF (v1.8.1): avec plusieurs contacts cochés, seul le 1er (ordre principal, #2, #3) était imprimé —
  donc le principal dès qu'il restait coché en même temps qu'un autre.

**Correctif (2026-11-25):**
- `supabase/migrations/20261125_add_recipient_emails_to_supplier_purchases.sql` (nouveau) — colonne
  `supplier_purchases.recipient_emails` JSONB (tableau d'adresses; NULL = contact principal)
- `components/SupplierPurchaseForms.js` v1.11.0 — cases lues/écrites dans `purchaseForm.recipient_emails`
  (rappelées à la réouverture); PDF: tous les contacts cochés sont imprimés
- `components/SupplierPurchaseHooks.js` v1.3.0 — `recipient_emails` enregistré dans les 2 chemins de sauvegarde
- `components/SupplierPurchaseServices.js` v2.5.0 — PDF multi-contacts (`supplier.pdf_contacts`);
  sauvegarde tolérante si la colonne n'existe pas encore (AF sauvegardé, destinataires non mémorisés)

**Reste:** exécuter la migration SQL `20261125_add_recipient_emails_to_supplier_purchases.sql` dans
Supabase Dashboard. Les AF déjà envoyés n'ont pas de destinataires enregistrés (contact principal par défaut).

---

## ~~Panneau virtuel — disposition de panneaux de contrôle et choix du boîtier~~ ✅ COMPLETE (2026-11-26, 4 PR)

Module demandé par Martin (2026-11-25): à partir d'une liste de matériel (soumission, BT ou sélection
manuelle), placer à l'échelle les pièces sur le fond de panneau (backplate) et trouver quel boîtier de la
base fait l'affaire. Découpé en 4 PR.

### PR 1 — ~~Fiches techniques dans l'Inventaire~~ ✅ COMPLETE (2026-11-25)
**Implementation completee (2026-11-25):**
- `supabase/migrations/20261125b_create_panel_specs.sql` — table `panel_specs` (une fiche par CODE produit,
  inventaire ou non-inventaire, sans FK; mesures en mm; RLS authenticated) + bucket privé `panel-photos`.
  **Appliquée** via le MCP Supabase. Aucune colonne de `products` / `non_inventory_items` touchée
- `supabase/migrations/20261125c_drop_unused_quotes.sql` — retire `quotes` / `quote_items` (vides, jamais
  utilisées). **À exécuter APRÈS le déploiement de cette PR** (sinon le backup en production, qui les liste
  encore, tombe en « INCOMPLET »)
- `lib/panel/specs.ts` — module pur: listes (type, montage, source, catégorie), mm ↔ pouces,
  `missingDimensions()`, `panelStatus()`, `parseDimensionsFromDescription()`, `sanitizeSpecPayload()`
- `lib/services/panel-specs.js` — helpers serveur (lecture paginée, URL signées, cascades)
- `app/api/panel-specs/route.js` — GET (fiche / statuts / produits filtrés) + PUT (upsert par code)
- `app/api/panel-specs/photo/route.js` — POST / DELETE des 2 photos (face + 3 faces)
- `components/panel/PanelSpecPanel.js` + `PanelSpecPreview.js` + `usePanelUnit.js` — formulaire
  Composant / Boîtier, aperçu SVG à l'échelle, bascule mm / po mémorisée, photos réduites à 1600 px
- `components/InventoryManager.js` v3.20.0 — case « Panneau virtuel », onglet « Panneau », pastille sur
  les lignes (ambre = dimensions manquantes), filtre oui / non / dimensions manquantes
- `app/api/products/rename` v1.2.0, `merge` v1.1.0, `delete` v1.1.0 — la fiche suit le code
- `app/api/cron/backup/route.ts` v3.1.0 — `panel_specs` ajoutée, `quotes` / `quote_items` retirées
- Données de départ PGF2701: 28 fiches insérées (les 28 codes existent; 8 sont des non-inventaire)

**Non couvert:** les photos (bucket Storage) ne sont PAS dans le backup quotidien par courriel — comme les
PDF de factures. À traiter avant de dépendre des photos.

### PR 2 — ~~Éditeur de disposition + import d'une soumission~~ ✅ COMPLETE (2026-11-25)
Ordre revu à la demande de Martin (2026-11-25): l'import d'une soumission passe de la PR 3 à la PR 2, pour que
le flux « soumission → page blanche → disposer → choisir le boîtier » soit utilisable tout de suite.
- [x] Table `panel_layouts` (+ backup). Les pièces sont dans `items` (JSONB) comme `submissions.items`:
      sauvegarde d'un seul coup, duplication = une ligne. Pas de table `panel_layout_items`
- [x] Module de calculs pur + tests unitaires (cas PGF2701: fond requis 838 × 505 mm, profondeur 227 mm,
      chaleur ≥ 151 W, zéro conflit, boîtier 24 × 36 × 10 po suggéré puis éliminé sous 36 po de large)
- [x] Page `/panneaux` + éditeur plein écran `/panneaux/[id]` (plan SVG, glisser-déposer, aimantation, rails
      DIN, goulottes, dégagements, conflits, annuler/rétablir, sauvegarde automatique)
- [x] Survol d'une pièce: N° de pièce + description, dimensions, source, note
- [x] Création depuis une soumission (`submissions.items`), zone « à placer », rapport d'import
- [x] Bibliothèque, dupliquer, boîtiers suggérés + « Choisir ce boîtier »
- [x] Desktop d'abord; utilisable au doigt (glisser, pincer); pas de version cellulaire

**Implementation completee (2026-11-25):**
- `supabase/migrations/20261125d_create_panel_layouts.sql` — table `panel_layouts` (**appliquée**)
- `lib/panel/layout.ts` — calculs: conflits, fond requis, profondeur, chaleur, ventilation, boîtiers,
  ajuster le fond, alignement sur le rail, aligner / répartir
- `lib/panel/items.ts` — fabrique des pièces (depuis une fiche, rail, goulotte, pièce libre)
- `lib/panel/pgf2701.fixture.ts` + `lib/panel/layout.test.ts` — 28 tests (`npm test`, Vitest)
- `lib/services/panel-layouts.js` — validation, import (`buildItemsFromLines`), cascade de renommage
- `app/api/panel-layouts/route.js` + `[id]/route.js` — liste, création (vide / soumission / copie), sauvegarde
  avec verrou de version (409 si modifiée ailleurs), suppression
- `app/api/panel-specs/route.js` v1.1.0 — `?mode=library`
- `components/panel/PanelLayoutList.js`, `components/panel/editor/PanelEditor.js`, `PanelCanvas.js`,
  `EditorSidePanel.js`; pages `app/(protected)/panneaux/page.js` et `[id]/page.js`
- `components/panel/PanelSpecPanel.js` v1.1.0 — « Ce produit est… une pièce à placer / un boîtier » (l'ancien
  bouton « Boîtier » était compris comme « attribuer un boîtier à la pièce »)
- `components/Navigation.js` v2.5.0 — module « Panneaux »
- `app/api/products/rename` v1.3.0, `merge` v1.2.0 — les dispositions suivent le code
- `app/api/cron/backup/route.ts` v3.2.0 — `panel_layouts` ajoutée
- `quotes` / `quote_items` supprimées de la base (migration `20261125c`, après le déploiement de la PR 1)
- Disposition « PGF2701 — disposition de référence » créée dans la base (23 pièces)

### PR 3 — ~~Porte, hors fond et boîtier couché~~ ✅ COMPLETE (2026-11-26)
Pas de création depuis un BT (décision Martin, 2026-11-26): une disposition part d'une soumission ou de vide.
- [x] Plan de la porte (bascule « Fond | Porte » dans l'éditeur, plein écran plutôt qu'un mini-plan dans le
      panneau): HMI, boutons, arrêt d'urgence placés à l'échelle devant le fond en filigrane
- [x] Alerte de profondeur: pièce de porte devant une pièce du fond quand profondeur arrière + profondeur de
      la pièce > profondeur utile du boîtier retenu
- [x] Onglet « Hors fond »: porte, paroi, terrain, accessoire, boîtier de la soumission, lignes ignorées
- [x] Boîtier debout / couché côté gauche / couché côté droit, côté de la charnière, pictogramme
- [x] Photo du produit dans l'infobulle de survol

**Implementation completee (2026-11-26):**
- `supabase/migrations/20261126_add_panel_layouts_hinge_side.sql` — colonne `hinge_side` (**appliquée**)
- `lib/panel/layout.ts` v1.1.0 — `doorGeometry()`, `findDoorConflicts()`, `doorRearDepth()`,
  `enclosureAsInstalled()`, `hingeEdge()`, `isLaidDown()`; `lib/panel/layout.test.ts` — 35 tests
- `lib/panel/items.ts` v1.1.0 — `doorItemFromSpec()`, `newDoorPiece()`
- `lib/services/panel-layouts.js` v1.1.0 — pièces de porte (`zone: 'door'`, `rear`) validées et créées à l'import
- `components/panel/editor/PanelEditor.js` v1.1.0 — vues Fond / Porte, orientation, profondeur requise avec la porte,
  bandeau « Boîtier retenu » (rouge s'il ne convient plus)
- `components/panel/editor/PanelCanvas.js` v1.1.0 — fond en filigrane derrière la porte, photo au survol
- `components/panel/editor/EditorSidePanel.js` v1.1.0 — onglet « Hors fond », pièces de porte, pictogramme
- Une pièce de porte sans dimensions dans sa fiche arrive en carré de 40 mm (« gabarit »), à corriger

**Amélioration (2026-11-26) — pièces rondes** (demande de Martin: « comment je fais pour qu'ils soient ronds ? »):
- `supabase/migrations/20261126b_add_panel_specs_shape.sql` — `panel_specs.shape` ('rect' | 'round'), **appliquée**
- Fiche produit (`PanelSpecPanel.js` v1.2.0, `PanelSpecPreview.js` v1.1.0): « Forme vue de face: Rectangulaire /
  Ronde », un seul champ **Diamètre** quand c'est rond
- Éditeur (`EditorSidePanel.js` v1.2.0, `PanelCanvas.js` v1.2.0): même choix par pièce dans l'onglet « Pièce »;
  la pièce est dessinée ronde. La forme de la fiche est copiée à l'ajout (`items.ts` v1.2.0)
- Les conflits se calculent sur le carré qui entoure le rond

### PR 4 — ~~Sorties: PDF, versions, envoi du boîtier~~ ✅ COMPLETE (2026-11-26)
- [x] PDF de la disposition (résumé, alertes, tableau des pièces, plans à l'échelle du fond et de la porte)
- [x] Historique de versions (copie automatique à l'approbation + versions manuelles, restauration)
- [x] « Envoyer le boîtier à la soumission » (aperçu puis confirmation)
- [x] Approuver / remettre en brouillon depuis l'éditeur; une disposition approuvée modifiée redevient brouillon

**Implementation completee (2026-11-26):**
- `supabase/migrations/20261126c_create_panel_layout_versions.sql` — table `panel_layout_versions` (**appliquée**)
- `components/panel/PanelLayoutPDF.js` — PDF jsPDF (en-tête `pdf-common.js`): page 1 lettre portrait, puis plans en
  paysage au format lettre ou 11 × 17, échelle « ronde » indiquée (ex. 1:4), cotes, repères numérotés renvoyant au
  tableau. Texte en noir; « au moins 151 W » plutôt que « ≥ » (caractère absent de la police Helvetica du PDF)
- `components/panel/editor/EditorDocumentMenu.js` — menu « Document »: PDF, approuver, versions, envoi du boîtier
- `components/panel/editor/PanelEditor.js` v1.2.0 — `ensureSaved()`, `restoreVersion()`, `makePdf()`, bandeau d'avis
- `app/api/panel-layouts/[id]/versions/route.js` — GET liste / une version, POST version manuelle
- `app/api/panel-layouts/[id]/send-enclosure/route.js` — GET aperçu / POST ajout de la ligne + recalcul de
  `submissions.amount` et `cost_total`; 409 si le boîtier y est déjà
- `app/api/panel-layouts/[id]/route.js` v1.1.0 — copie dans l'historique au passage à « approuvé »
- `lib/services/panel-layouts.js` v1.3.0 — `snapshotLayout()` (20 versions gardées par disposition)
- `app/api/cron/backup/route.ts` v3.3.0 — `panel_layout_versions` ajoutée

**Le module Panneau virtuel est complet (4 PR).** Restes connus: photos hors du backup quotidien; création
depuis un BT écartée (décision Martin); test réel sur tablette à faire.

#### ~~Écran « Matériel de la soumission » dans l'éditeur~~ ✅ COMPLETE (2026-11-29)
**Besoin (Martin):** soumission 2512-003 → 56 lignes, 3 pièces à placer, 46 ignorées. Classer chaque produit et
saisir ses mesures demandait des allers-retours dans l'Inventaire (long, risque d'en oublier).

**Implementation completee (2026-11-29):**
- `components/panel/editor/MaterialPrepModal.js` (nouveau) — toutes les lignes de la soumission dans un tableau:
  emplacement (rail DIN, fond vissé, porte, paroi, terrain, accessoire, « pas dans le panneau »), ronde,
  L ou Ø × H × P, dégagement; cases à cocher + « Tout cocher » → même emplacement pour plusieurs lignes; filtres
  « À classer » / « Dimensions manquantes » / « Prêtes » / « Toutes » + recherche; Entrée = même champ de la ligne
  suivante; « Détails » = fiche complète; un seul « Enregistrer »
- `app/api/panel-layouts/[id]/materials/route.js` (nouveau) — GET (lignes de la soumission + fiches),
  POST (plusieurs fiches en une requête, puis résumé de l'import recalculé; une fiche refusée n'arrête pas les autres)
- `lib/services/panel-layouts.js` v1.4.0 — `linesFromSubmission()`, `refreshImportReport()`
- `components/panel/editor/PanelEditor.js` v1.3.0 — bouton « Matériel », `syncFromMaterials()`: les pièces prêtes
  qui manquent sont déposées dans la zone « à placer » (une seule étape d'annulation); les pièces « à placer »
  d'un produit modifié sont refaites aux nouvelles mesures; une pièce déjà placée n'est jamais touchée
- `components/panel/editor/EditorSidePanel.js` v1.3.0 — bouton « Matériel de la soumission » (onglets « À placer »
  et « Hors fond »); l'éditeur ouvre sur « À placer » tant que rien n'est placé
- `app/api/panel-layouts/route.js` v1.0.1
- Les fiches écrites sont celles de l'Inventaire (onglet « Panneau »): à faire une seule fois par produit.
  Aucune migration
- `EditorSidePanel.js` v1.4.0 — onglet « Boîtier »: le **boîtier de la soumission** est affiché en haut avec
  « Utiliser ce boîtier » (fond du plan = fond du boîtier), sans attendre que des pièces soient placées

#### ~~Changement de boîtier sans tout replacer + boîtier à 2 portes~~ ✅ COMPLETE (2026-12-02)
**Problème (Martin):** en changeant de boîtier, les pièces sortaient du fond et il fallait toutes les replacer
(plusieurs « Annuler » pour revenir). **Besoin:** option « 2 portes » avec la séparation visible.

**Implementation completee (2026-12-02):**
- `lib/panel/layout.ts` v1.3.0 — `keepOnPlate()` (déplacement du bloc), `doorSeam()`, `seamOnPlate()`,
  `twoDoorText()`, conflit « à cheval sur la séparation des deux portes » dans `findDoorConflicts()`; 7 tests ajoutés
- `components/panel/editor/PanelEditor.js` v1.4.0 — `setPlate()`: la disposition reste **d'un bloc** (glissée
  juste assez si elle ne tient plus à sa place; calée en haut à gauche si le fond est trop petit). Une pièce
  sortie d'un fond trop petit reste dans le bloc et revient sur le fond avec un boîtier assez grand; avis à l'écran.
  La zone « à placer » reste à l'écart de ce qui dépasse
- `components/panel/editor/EditorSidePanel.js` v1.5.0 — case **« Boîtier à 2 portes »** (onglet Boîtier),
  pictogramme à 2 portes; `PanelCanvas.js` v1.3.0 — trait de séparation (pointillé sur le fond, plein sur la porte)
- `components/panel/PanelLayoutPDF.js` v1.1.0 — séparation sur les plans + mention au résumé
- `supabase/migrations/20261202_add_panel_layouts_door_count.sql` — `panel_layouts.door_count` (1 ou 2, défaut 1)
- `lib/services/panel-layouts.js` v1.5.0, `app/api/panel-layouts/[id]/route.js` v1.2.0 (tolère la colonne absente)

#### ~~Photos des pièces: face sur le plan, 3 faces pour reconnaître + recadrage~~ ✅ COMPLETE (2026-12-07)
**Problème (Martin):** la photo de face n'apparaissait qu'au survol et la photo 3 faces presque nulle part.
**Voulu:** la photo de **face** se voit sur le plan du fond de panneau; la photo **3 faces** sert à reconnaître
la pièce au moment de la placer.

**Implementation completee (2026-12-07):**
- `components/panel/editor/PanelCanvas.js` v1.4.0 — photo de face dessinée dans le rectangle de la pièce (étirée à
  L × H réels, tournée avec la pièce, découpée en rond pour une pièce ronde, **répétée par unité** pour une pièce
  répétée comme les borniers); pas de photo → rectangle comme avant; infobulle de survol = photo 3 faces d'abord
- `components/panel/editor/PanelEditor.js` v1.5.0 — bouton **« Photos »** (barre du haut) pour revenir aux
  rectangles, choix gardé dans le navigateur; bibliothèque relue aux 45 min (URL de photos valides 1 h)
- `components/panel/editor/EditorSidePanel.js` v1.6.0 — vignette 3 faces dans « Biblio. » et « À placer »
- `components/panel/PhotoCropModal.js` (nouveau) — recadrage avant l'envoi: cadre + 4 poignées (44 px, doigt et
  souris), « Pivoter », « Toute la photo »; `PanelSpecPanel.js` v1.3.0 — s'ouvre après Caméra / Fichier, bouton
  **« Recadrer »** sur une photo déjà enregistrée
- `app/api/panel-specs/route.js` v1.2.0 + `lib/services/panel-specs.js` v1.1.0 — `?mode=library` renvoie les URL
  signées des 2 photos (`withPhotoUrlsMany`, un appel groupé)
- PDF inchangé (rectangles numérotés, décision Martin). Aucune migration
- Vérifié en Chromium (données factices): plan, rotation, pièce répétée, ronde, bascule, vignettes, recadrage
  (nouvelle photo, photo existante, pivot). Non vérifié: vraies photos du Storage, tablette

### 2026-11-27 - ~~BT/BL: ajuster le coûtant et le vendant sur place (fenêtre « Ajuster stock / prix »)~~ ✅ COMPLETE (2026-11-27)
**Besoin (Martin):** corriger les prix au moment de faire le BT/BL, pour ne pas l'oublier à la facture.

**Implementation completee (2026-11-27):**
- `components/inventory/QuickStockAdjustModal.js` v2.0.0 - section **Prix** sous la section Stock: coûtant (champ partagé CAD/USD), vendant, marge ($ et %), boutons 27 / 30 / 35 % + « Autre % », alerte rouge (marge sous le seuil des Paramètres ou vendant à 0 $). Écrit la fiche via `buildPriceShiftUpdates` (« Hist. Prix » + dates) et `safeCurrencyUpdates` (origine USD conservée). Stock et prix indépendants: seul ce qui a changé est écrit, en une seule mise à jour confirmée (`.select()`)
- Case **« Mettre à jour la fiche inventaire »** (cochée par défaut): décochée = vendant spécial pour ce document seulement, la fiche ne bouge pas (coûtant verrouillé)
- **Report sur le document:** le nouveau vendant est écrit sur toutes les lignes de ce produit du BT/BL ouvert (`unit_price` + snapshot produit) — sans ça, la facture reprendrait l'ancien prix copié sur la ligne. Si la ligne n'est pas au prix de la fiche: case « Mettre la ligne à x $ »
- **Avis** « Ce produit est aussi dans n autres brouillons: BT-…, BL-… » (via `/api/inventory/reservations`, document courant exclu). Leur prix n'est jamais modifié
- **Mouvement d'inventaire:** seulement si une quantité bouge (au nouveau coûtant). Un changement de prix seul n'en crée pas — la trace est dans « Hist. Prix », comme partout ailleurs
- `components/work-orders/MaterialSelector.js` v1.12.0 - bouton orange « Stock / prix »; affiché aussi pour les non-inventaire (« Ajuster prix », section Prix seulement); `applyQuickAdjustment()`
- Non couvert (décision Martin): tableau B/O du BL (items importés d'un BA) sans bouton orange. Limite connue: un vendant « ce document seulement » sur une ligne importée d'un AF n'est pas repris à la facture (elle préfère le vendant de la fiche pour ces lignes)
- Vérifié en navigateur (Playwright, base simulée): prix + stock, historique décalé, document seulement, alignement de ligne, non-inventaire en USD, 820 px et 390 px
- Aucune migration SQL requise

### 2026-11-27 - ~~Compte payeur commun: état de compte regroupé pour plusieurs fiches client~~ ✅ COMPLETE (2026-11-27)
**Besoin (Martin):** « Tapis Venture U1 » et « Tapis Venture U2 » sont deux fiches (deux usines, contacts
différents) mais un seul payeur: un paiement devait être saisi dans deux états de compte.
**Décision:** ni fusion des clients, ni fusion des factures. Un lien « compte payeur » entre les fiches;
un seul relevé combiné, sous un seul nom.

**Implementation completee (2026-11-27):**
- `supabase/migrations/20261127_add_client_billing_group.sql` (nouveau) — `clients.billing_parent_id` (fiche rattachée → fiche payeur, référence souple) + `clients.statement_name` (nom du relevé)
- `lib/services/billing-group.js` (nouveau) — `loadBillingMap()`: fiche payeur d'un client, fiches du groupe, nom du relevé; aucun regroupement si la migration n'est pas passée
- `lib/services/statement-data.js` v1.4.0 — relevé combiné des fiches du groupe, un seul nom, coordonnées/conditions de la fiche payeur, `client_label` par facture, `group` (fiches + courriels)
- `app/api/statements/route.js` v1.2.0 — une seule ligne par compte payeur; recherche aussi par nom de fiche
- `app/api/statements/[clientId]/route.js` v1.4.0, `send-email/route.js` v1.8.0 — PDF/courriel au nom du relevé; adresse saisie à la volée enregistrée sur la fiche payeur
- `app/api/invoices/[id]/payments/route.js` v1.2.0 — « factures réglées par le même paiement » cherchées dans tout le groupe
- `components/ClientModal.js` v2.5.0 — « Compte payeur (état de compte regroupé) » + « Nom sur l'état de compte » (section Tarification)
- `components/invoices/ClientStatementView.js` v1.12.0, `StatementManager.js` v1.3.0 — pastille de la fiche d'origine par facture, rappel « Regroupe: … », courriels des autres fiches proposés
- Inchangé: factures, paiements (`invoice_payments.client_id` = fiche de la facture), BT/BL, BA, statistiques et rapports compta restent par fiche. Le PDF du relevé ne montre que le nom du relevé
- Vérifié sur base simulée (relevé ouvert par U1 ou U2 = même relevé, client autonome intact, migration absente = aucun regroupement)
- **Reste:** exécuter la migration `20261127_add_client_billing_group.sql`, puis dans la fiche U2 choisir U1 comme compte payeur et, dans la fiche U1, saisir « Tapis Venture » comme nom du relevé

### 2026-11-28 - ~~Uniformiser inventaire / non-inventaire: un seul type de produit~~ ✅ COMPLETE (2026-11-28)
Étape 1 du chantier « Catalogue produits » (catégories, marques et composant unique « Nouveau produit » = étapes suivantes).

**Implementation completee (2026-11-28):**
- `supabase/migrations/20261128_merge_non_inventory_into_products.sql` (nouveau) — copie les items de
  `non_inventory_items` dans `products` (`is_non_inventory = true`, codes inchangés, trace dans
  `products.legacy_non_inventory_id`); doublons de code: la fiche `products` fait foi, seul le stock est additionné
  (mouvement d'inventaire `FUSION-NON-INVENTAIRE`); policy RLS de l'ancienne table resserrée (connectés seulement).
  Additif et relançable; `non_inventory_items` est conservée (filet + backup). Essai à blanc sur la base réelle:
  295 fiches copiées, 0 code manquant, L7PA004U-AD = −1, USCC3 = 0
- `lib/constants/productStock.js` (nouveau) — libellés uniques: « Tenu en stock », « Commande spéciale », « Nouveau produit »
- Plus aucune lecture ni écriture de `non_inventory_items` dans le code (36 fichiers): routes BT/BL (enrichissement +
  sorties de stock), `/api/products` (+ `search`, `groups`, `rename`, `delete`, `merge`, `duplicates`, `recalc-usd`),
  `/api/items-to-order`, `/api/panel-specs`, `send-enclosure`, `lib/services/product-associations.js`,
  `lib/services/invoice-inventory.js`, Inventaire, Soumissions, AF (formulaire, hooks, services, réception),
  Réception directe, BT/BL (`MaterialSelector`, `WorkOrderForm`), Facturation, BCC, bordereau de livraison
- Inventaire: case **« Tenu en stock »** dans la fiche (décochée = « Commande spéciale »); pastilles et compteurs
  selon cet attribut. C'est une étiquette: le stock est suivi de la même façon pour tous les produits
- Boutons « Produit non-inventaire » → **« Nouveau produit »** (BT/BL, Soumissions, AF); le produit est créé dans
  `products` en « commande spéciale ». Un code déjà existant n'est plus jamais écrasé par la création rapide
  (avant, dans un BT/BL, ça remettait prix et stock à 0)
- `WorkOrderForm.js`: cache produits paginé (tous les produits, plus de plafond à 1000)
- `components/inventory/NewProductModal.js` (nouveau) + `InventoryManager.js` v3.22.0 — bouton **« Nouveau produit »** dans la
  page Gestion Inventaire (code, unité, description, fournisseur, coûtant CAD/USD, vendant + marges 27/30/35 %,
  quantité de départ avec mouvement d'inventaire, « Tenu en stock »); refuse un code existant, avertit d'un code semblable
- `/api/products/rename`: le code actuel n'est plus « trimé » → on peut corriger un code avec une espace en trop

**Reste:**
- [ ] Exécuter la migration **juste avant** de fusionner la PR (ordre: migration, puis déploiement)
- [ ] Nettoyer les doublons que l'outil « Doublons » de l'Inventaire montrera (6 codes avec une espace en trop,
      dont ` VHU363GL` qui double `VHU363GL`)
- [ ] Plus tard, après validation: supprimer `non_inventory_items` (et la retirer du backup)
- [ ] Étapes suivantes: composant unique « Nouveau produit », catégories à 2 niveaux + marque, ménage Acomba

### 2026-11-29 - ~~Quantités entières ou décimales selon l'unité~~ ✅ COMPLETE (2026-11-29)
Problème: rien n'empêchait 2,5 « UN » dans un BT, et à l'inverse un AF tronquait toute quantité à l'entier (12,5 m impossible).

**Implementation completee (2026-11-29):**
- `lib/utils/quantity.js` (nouveau, + tests) — règle unique: Un, Bte, Rl, Pqt ou unité vide = entier; M, Pi, Po, Kg, Lb,
  L, H, Ln et toute autre unité = décimales permises. Changer la règle d'une unité = modifier `WHOLE_UNITS`
- BT/BL (`MaterialSelector.js` v1.14.0) et Soumissions (`SoumissionsManager.js` v2.9.0): une décimale sur un produit
  vendu à l'unité demande une **confirmation** (pas un refus: 46 produits en « UN » se vendent réellement en fraction,
  ex. rail DIN, km de déplacement). Aucune question pour une unité mesurée
- AF (`SupplierPurchaseHooks.js` v1.4.1, `SupplierPurchaseForms.js` v1.13.0): décimales permises selon l'unité de la
  ligne; « Un » reste entier comme avant
- **Reste (Martin):** corriger l'unité des produits en « UN » vendus en fraction (liste donnée le 2026-11-29); 57 produits
  sans unité. Non couvert: réceptions, ajustements d'inventaire, tableau B/O du BL, éditeur de facture

### 2026-11-29 - ~~Ménage Acomba / Dominique~~ ✅ COMPLETE (2026-11-29)
Acomba est abandonné pour de bon. Seul le code mort est retiré; aucune donnée importée n'est touchée.

**Implementation completee (2026-11-29):**
- Retiré: bouton « Import » de l'Inventaire + `app/api/import-inventory/route.js` (import CSV au format Acomba: il
  écrasait prix, stock et groupe des fiches existantes, sans aperçu ni confirmation)
- Retiré: `app/api/send-inventory-report/route.js` (« rapport hebdo pour Dominique ») et `app/api/send-report/route.js`:
  aucune page, tâche planifiée ni workflow ne les appelait
- Retiré: `sendEmailToDominique`, `testEmailFunction`, `DOMINIQUE_EMAIL` (`SupplierPurchaseServices.js` v2.5.2),
  `handleTestEmail` (`SupplierPurchaseHooks.js` v1.4.1, `SupplierPurchaseManager.js` v1.4.3)
- `app/api/send-daily-report/route.js` v1.2.0 — colonne « Client » au lieu de « BA Acomba »
- `app/(protected)/parametres/page.js` v2.10.1 — texte du numéro de facture sans mention d'Acomba
- **Gardé volontairement:** la pastille ambre « Acomba » (`invoice_id = -1`) et le bouton « Marquer facturé (Acomba) »
  (des BT/BL passés la portent), la colonne `supplier_purchases.ba_acomba` (affichée dans le panneau d'un ancien AF),
  `products.product_group` (ancien groupe)

### 2026-11-29 - ~~Composant unique « Nouveau produit » (BT/BL, Soumissions, AF)~~ ✅ COMPLETE (2026-11-29)
Avant: trois fenêtres différentes, sans catégorie ni marque → chaque produit créé depuis un document tombait dans « À classer ».

**Implementation completee (2026-11-29):**
- `components/inventory/NewProductModal.js` v2.0.0 — props `initial`, `onUseExisting`, `createLabel`, `showStartQty`;
  un code déjà existant est signalé dès qu'on quitte le champ Code et peut être ajouté tel quel au document
- `components/work-orders/MaterialSelector.js` v1.14.0 (BT + BL), `components/SoumissionsManager.js` v2.9.0,
  `components/SupplierPurchaseForms.js` v1.13.0 — utilisent la fenêtre commune; anciennes fenêtres retirées
- Dans un document, « Tenu en stock » est décoché au départ (comme avant: commande spéciale) et la quantité de départ
  n'est pas demandée. AF: le fournisseur de l'achat est pré-rempli
- Reste: `addNonInventoryProduct` et l'état `nonInventoryForm` de `SupplierPurchaseHooks.js` ne servent plus (code mort)

### 2026-11-29 - ~~Catégorie « Composantes électroniques »~~ ✅ COMPLETE (2026-11-29)
Demande de Martin: les pièces d'électronique (Newark, Allied, Digi-Key) n'avaient pas de catégorie.

**Implementation completee (2026-11-29):**
- `supabase/migrations/20261129_add_electronics_category.sql` — catégorie de niveau 1 + 3 sous-catégories (passives,
  semi-conducteurs, circuits imprimés et divers); 55 produits « à classer » classés (32 passives, 23 semi-conducteurs).
  Appliquée. Aucun produit déjà classé n'a bougé
- `lib/catalog/taxonomy.js` v1.1.0, `lib/catalog/rules.js` v1.1.0 (règles en dernier: un relais « avec diode », une
  résistance de freinage, un condensateur de moteur gardent leur catégorie), `classify.test.js` (2 tests)

### 2026-11-28 - ~~Catalogue produits: catégories à 2 niveaux + marques~~ ✅ COMPLETE (2026-11-28)
Étape 2 du chantier « Catalogue produits ». Catégories, table de marques et préfixes validés par Martin (2026-11-28).

**Implementation completee (2026-11-28):**
- `supabase/migrations/20261128b_create_product_categories.sql` — tables `product_categories` (2 niveaux: 21 de niveau 1,
  98 de niveau 2) et `manufacturers` (46 marques, colonne `aliases`), RLS authenticated; colonnes `products.category_id`,
  `manufacturer_id`, `category_status` (auto / a_valider / manuel), `category_suggestion_id`, `category_alt_id`.
  `product_group` (ancien groupe Acomba) n'est ni renommé ni modifié. **Appliquée** via le MCP Supabase
- `supabase/migrations/20261128c_classify_products.sql` — classement initial. **Appliqué**: 5 602 produits classés,
  1 573 « à classer » (dont 689 avec deux suggestions contradictoires), 1 394 produits avec une marque (dont 123 repris
  des fiches du Panneau virtuel; aucune contradiction entre les fiches et les règles sur 496 fiches)
- `lib/catalog/taxonomy.js`, `rules.js`, `classify.js` (+ 14 tests) — catégories de départ, règles (mots-clés de la
  description, ancien groupe, préfixes de code) et suggestion en JavaScript; `scripts/catalog-sql.mjs` génère le même
  classement en SQL (une expression à la fois sur toute la table: un CASE de 100 expressions par ligne dépasse 60 s)
- `app/api/product-categories` (GET avec compteurs), `[id]` (PUT renommer), `app/api/manufacturers` (GET, POST),
  `app/api/products/classify` (POST: catégorie / marque / suggestions pour plusieurs produits),
  `app/api/products/search/route.js` (filtres `category`, `manufacturer`, `stocked`, `status` + `mode=filter`)
- `components/catalog/useCatalog.js`, `CatalogSelects.js`, `CategoryRenamePanel.js` (nouveaux)
- `components/InventoryManager.js` — filtres Catégorie / Marque / Tenu en stock, bouton « À classer (n) », sélection
  multiple et classement en lot, « Accepter les suggestions », pastilles catégorie + marque, catégorie et marque dans la
  fiche. Fix: la quantité en stock n'est plus arrondie à l'entier à la sauvegarde de la fiche
- `components/inventory/NewProductModal.js` — catégorie et marque obligatoires, avec suggestion automatique
- `app/(protected)/parametres/page.js` — onglet « Catégories de produits » (renommer seulement)
- `app/api/cron/backup/route.ts` v3.4.0 — tables `product_categories` et `manufacturers` ajoutées

**Reste:**
- [ ] Classer les 1 573 produits « à classer » (Inventaire → « À classer »)
- [ ] Composant unique « Nouveau produit » dans BT/BL, Soumissions et AF (les créations rapides de ces écrans
      n'exigent pas encore la catégorie ni la marque: leurs produits arrivent dans « À classer »)
- [ ] Gestion des marques (renommer, alias, fusionner deux marques)
- [ ] Ménage Acomba

### 2026-11-28 - ~~Inventaire: suppression de plusieurs produits à la fois (« À classer »)~~ ✅ COMPLETE (2026-11-28)
Besoin (Martin): en affaires depuis 1995, beaucoup de vieux produits à faire disparaître; aucun bouton dans la liste.

**Implementation completee (2026-11-28):**
- `supabase/migrations/20261128d_create_deleted_products.sql` — table `deleted_products` (corbeille: copie complète
  de chaque fiche supprimée, RLS authenticated). **Appliquée** via le MCP Supabase
- `app/api/products/bulk-delete/route.js` (nouveau) — POST vérification (sans `confirm`) / suppression (`confirm: true`).
  Ne supprime que les produits **jamais utilisés**: stock à 0, aucun mouvement, aucune ligne de BT / BL / BA, absents
  des AF, soumissions, factures et dispositions de panneau, pas en attente dans « À commander ». Les autres sont
  gardés, avec la raison. Copie dans la corbeille AVANT la suppression; liens « As » et fiches Panneau nettoyés
- `components/InventoryManager.js` v3.24.0 — bouton « Supprimer la sélection… » dans la barre « À classer » +
  fenêtre de confirmation (liste des supprimés, liste des gardés avec la raison)
- `app/api/cron/backup/route.ts` v3.5.0 — table `deleted_products` ajoutée

### 2026-11-29 - ~~Inventaire « À classer »: barre de classement toujours visible~~ ✅ COMPLETE (2026-11-29)
Besoin (Martin): en classant des produits au milieu de la liste, il fallait remonter en haut pour choisir la catégorie.

**Implementation completee (2026-11-29):**
- `components/InventoryManager.js` v3.24.1 — la barre de classement en lot sort de la carte d'outils et devient
  `sticky` sous la navigation (`top-16 md:top-20`, fond opaque, ombre)
- `components/SplitView/ClientSplitViewWrapper.js` v2.1.1 — `overflow-x-clip` au lieu de `overflow-hidden` quand le
  panneau latéral est fermé: `overflow-hidden` créait un conteneur de défilement qui empêchait tout élément `sticky`
  de la page de coller. Vérifié dans Chromium (barre à 80 px du haut après 1500 px de défilement; avec l'ancien
  réglage elle sortait de l'écran)

---

### 2026-12-04 - ~~Rapport quotidien des achats: illisible sur Gmail mobile (couleurs absentes, police trop grande)~~ ✅ CORRIGÉ (2026-12-04)
Symptôme (Martin, capture Gmail Android en mode sombre): aucune carte rouge/orange, étiquettes en majuscules répétées
pour chaque champ (8 lignes d'étiquettes + 8 de valeurs par commande), textes collés (« Multi-ExcelN/A »,
« DATE CRÉATIONDATE PRÉVUE »). Sur desktop le tableau était correct.

Causes: (1) la règle CSS `.mobile-card-item { background: white !important }` (bloc `<style>` du courriel) écrasait
le fond rouge/orange mis en ligne sur la carte → carte blanche, rendue noire par le mode sombre; (2) colonnes en
`display: flex`, que Gmail ignore → les deux cellules s'écrivaient l'une contre l'autre; (3) alerte calculée à l'heure
UTC du serveur, et uniquement par la couleur.

**Implementation completee (2026-12-04):**
- `lib/services/daily-purchase-report.js` (nouveau, CommonJS, pur) — gabarit HTML du courriel. Mobile: cartes compactes
  bâties en `<table>` (3 lignes par commande, police 13 px, aucune étiquette répétée: `🔴 N° · Fournisseur  Montant` /
  `Client · PO` / `Prévue date · Retard n j · Statut · créée date`). Desktop (≥ 601 px): tableau comme avant, plus
  l'indicateur dans « Date prévue ». L'alerte est toujours écrite en **texte + emoji** (🔴 Retard 13 j / Aujourd'hui,
  🟠 Demain): le mode sombre de Gmail peut altérer les fonds, pas le texte ni les emojis. Alertes calculées à la date du
  Québec (`America/Toronto`). Résumé des alertes dans l'en-tête. Mobile d'abord: cartes visibles par défaut, tableau caché
  en ligne (un client sans `<style>` voit seulement les cartes). Noms échappés (HTML)
- `lib/services/daily-purchase-report.test.js` (nouveau) — 15 tests Vitest (alertes, fuseau, objet, HTML sans flex)
- `app/api/send-daily-report/route.js` v1.3.0 — utilise le service; objet du courriel avec les alertes en premier
  (« 🔴 2 à livrer/en retard · 🟠 1 demain · 8 achat(s) en cours — Rapport quotidien »), car l'objet est tronqué sur
  cellulaire; sans alerte, objet inchangé
- Vérifié dans Chromium à 390 px et 1280 px (aucun défilement horizontal). Non vérifiable ici: le rendu réel du mode
  sombre Gmail → à confirmer sur le prochain courriel du matin. Aucune migration requise

### 2026-12-04 - ~~Uniformisation des listes: clic sur la ligne = ouvrir~~ ✅ COMPLETE (2026-12-04)
**Demande (Martin):** dans tous les modules, pouvoir cliquer n'importe où sur une ligne pour l'ouvrir (comme les BA,
les Soumissions et l'Inventaire), au lieu de viser un petit bouton « crayon » ou « oeil ».

**Implementation completee (2026-12-04):**
- `lib/utils/rowClick.js` (nouveau) - `rowClick(fn)` + `ROW_CLICK_CLASS`: le clic ouvre la ligne, SAUF s'il tombe sur un
  bouton, un lien, un sélecteur ou un champ de la ligne (Poubelle, Réception, Statut, courriel...) ou s'il termine une
  sélection de texte
- `components/notes/NoteCard.js` v1.2.0 - carte = ouvrir la note (case « complétée », N° de document, Poubelle inchangés)
- `components/SupplierPurchaseManager.js` v1.5.0 - tableau desktop des AF (les cartes mobile l'avaient déjà)
- `components/SupplierPurchaseForms.js` v1.14.0 - liste des fournisseurs
- `components/panel/PanelLayoutList.js` v1.1.0 - tableau + cartes des dispositions
- `app/bons-travail/page.js` v2.9.0 - tableau desktop BT/BL (les cartes mobile l'avaient déjà)
- `components/invoices/InvoiceManager.js` v2.10.0 - « À facturer » (→ fiche de facturation) et « Factures » (→ la facture)
- `components/ClientManager.js` v1.2.0 - carte client = ouvrir la fiche
- Non touché: « À Commander » (liste à cases à cocher, rien à « ouvrir »; décision Martin 2026-12-05). Aucune migration

**Suite (2026-12-05) - boutons redondants retirés (décision Martin):** crayon / oeil / « Modifier » enlevés des lignes,
puisque le clic sur la ligne fait la même chose: `NoteCard.js` v1.2.1, `SupplierPurchaseManager.js` v1.5.1,
`SupplierPurchaseForms.js` v1.14.1, `app/bons-travail/page.js` v2.9.1, `InvoiceManager.js` v2.10.1,
`ClientManager.js` v1.2.1. Restent: Supprimer, Réception, Statut, PDF, Imprimer, Envoyer, État de compte, Dupliquer,
Approuver, « Créer facture ». Règle ajoutée aux Standards de Code de CLAUDE.md (toute nouvelle liste)

### 2026-12-14 - ~~Inventaire: « En commande +0 » / « Réservé −0 » figés (OSTWCCJF, OSTWCCJM, ACH-2612-006) — lectures Supabase servies par le Data Cache de Next.js~~ ✅ CORRIGÉ (2026-12-14)

**Symptôme (Martin, 14 déc.):** AF ACH-2612-006 (Newark) `ordered`, 4 lignes, rien reçu; la page Inventaire affiche
« +0 cmd » pour OSTWCCJF (5 commandés) et OSTWCCJM (10). Les données en base sont justes et `lib/utils/onOrder.js`
donne bien 5 / 10 / 100 / 100 sur ces données.

**Cause (prouvée):** en production, `/api/inventory/reservations?code=104SOOW` renvoie encore « ACH-2611-004 ordered,
152 reçus, 16 restants » (AF reçu depuis) et des BT/BL en brouillon signés le 2 déc., avec un `computed_at` frais et
`x-vercel-cache: MISS`: **la route s'exécute, mais ses lectures Supabase sont un instantané vieux de semaines**. Les
journaux API de Supabase le confirment: la recherche « ostw » de l'Inventaire arrive à la base, aucune requête de la
route réservations n'y arrive jamais. Mécanisme (Next.js 14.2.30, `app-route/module.js` + `patch-fetch.js`): une route
qui n'exporte **que `GET`** garde `revalidate = false`; `force-dynamic` ne change que `forceDynamic`; le `fetch` patché
met alors en cache **sans expiration** toute réponse 200 de supabase-js (clé = URL + en-têtes), dans le Data Cache
Vercel qui **survit aux déploiements**. Une route GET + POST reçoit `revalidate = 0` d'office (c'est pourquoi
À Commander, Notes, etc. sont fraîches), et une route **sans** `force-dynamic` qui lit `request.url` aussi (recherche
produits). Reproduit en local (`next build` + `next start`): 1 appel → 6 fichiers dans `.next/cache/fetch-cache/`,
2e appel sans aucune requête à la base; 0 fichier pour À Commander.

**Implementation completee (2026-12-14):**
- `lib/supabaseFetch.js` (nouveau) — `noStoreFetch(input, init)` = `fetch` avec `cache: 'no-store'` (Next.js ne lit ni
  n'écrit son Data Cache), `NO_STORE_FETCH_OPTIONS`
- `lib/supabaseAdmin.js` v1.1.0, `lib/supabase.js` v1.1.0 — clients créés avec `global.fetch = noStoreFetch`
- Clients serveur créés à part, même option: `app/api/cron/backup/route.ts` v3.6.1, `admin/restore`, `send-daily-report`
  v1.3.2, `send-weekly-report` v1.1.1, `lib/services/auto-send.js`, `check-active-session`, `cron/check-long-sessions`,
  `admin/backfill-movements` v1.1.1, `work-orders/[id]/complete-signature` v1.4.2, `delivery-notes/[id]/complete-signature`
  v1.7.1, `work-orders/[id]/send-email`, `delivery-notes/[id]/send-email` v1.3.2
- `export const revalidate = 0` (+ `force-dynamic` s'il manquait) sur les routes GET seules: `inventory/reservations`
  v1.4.1, `products/groups` v1.1.2, `products/duplicates` v1.0.2, `products/search` v1.3.1, `products` v1.3.1,
  `product-categories` v1.0.1, `manufacturers` v1.0.1, `products/delete` v1.1.2, `products/merge` v1.2.2,
  `delivery-notes/[id]/pdf` v1.0.1, `purchase-orders` v1.0.1, backup, rapports, `check-long-sessions`,
  `backfill-movements`
- Vérifié: `npm test` (102), `next build` (aucune route API `○ Static`), `next start` local sur la vraie base:
  6 routes appelées, `.next/cache/fetch-cache/` vide, réservations → OSTWCCJF `onOrder: 5`
- Règle CLAUDE.md « Routes API GET » mise à jour: `force-dynamic` **et** `revalidate = 0`; tout `createClient()`
  serveur passe `{ global: { fetch: noStoreFetch } }`
- Aucune migration, aucune donnée à réparer. Vérification après déploiement: Inventaire → « ostw » → OSTWCCJF « +5 cmd »,
  OSTWCCJM « +10 cmd »; ou `/api/inventory/reservations?code=OSTWCCJF` (remaining 5)
- Portée: toutes les routes GET seules pouvaient servir des données figées (petites tables du backup < 2 Mo comprises)

### 2026-12-09 - ~~Inventaire: « En commande » (+6 cmd) ne baisse pas à la réception (CA812C1024D, ACH-2610-012)~~ ✅ CORRIGÉ (2026-12-09)

**Symptôme (Martin, 9 déc., tablette):** AF ACH-2610-012 (Deschênes), 6 lignes, 5 reçues le 29 oct. (mouvements IN
présents, stock en main à jour), seule CA8P22 (2) reste en attente. La fiche Inventaire de CA812C1024D affiche encore
« +6 cmd » alors que les 6 sont reçus.

**Cause:** les quatre calculs « En commande » additionnaient la **quantité commandée entière** de chaque ligne des AF
actifs (`in_order`/`ordered`/`partial`) sans jamais soustraire les réceptions (`supplier_purchase_receipts`). Tant
qu'une seule ligne de l'AF restait à recevoir, l'AF restait ouvert et **toutes** ses lignes comptaient au complet. Ce
n'est donc pas lié à la réception complète: toute réception partielle laissait les lignes déjà reçues « en commande ».
Deux calculs côté client ignoraient en plus le statut `in_order` (déjà corrigé côté API en v1.1.0).

**Implementation completee (2026-12-09):**
- `lib/utils/onOrder.js` (nouveau, testé: `onOrder.test.js`, 9 tests) — règle unique: **en commande = commandé − reçu
  par AF**, jamais négatif, statuts `in_order`/`ordered`/`partial`, clé produit `product_id` → `product_code` → `code`
  (trim). `loadOnOrderMap(supabase)` pour le client, `listOnOrderLines()` pour les routes paginées
- `app/api/inventory/reservations/route.js` v1.4.0 — lit aussi les réceptions (paginé); `?code=XXX` montre reçu/restant
- `app/api/items-to-order/route.js` v1.2.2 — « En commande » de la liste À Commander, même règle
- `components/SupplierPurchaseServices.js` v2.5.3 — « Cmd » de la recherche produits (formulaire AF)
- `components/SoumissionsManager.js` v2.9.1 — modal « Modifier l'article »
- Aucune migration SQL, aucune donnée à réparer: les réceptions étaient déjà bonnes, seul l'affichage comptait mal.
  Vérification après déploiement: fiche CA812C1024D → « +0 cmd », CA8P22 → « +2 cmd », ou
  `/api/inventory/reservations?code=CA812C1024D` (received 6, remaining 0)

### 2026-12-05 - ~~Fond d'écran de l'application: hexagones en relief~~ ✅ COMPLETE (2026-12-05)
**Implementation completee (2026-12-05):**
- `public/bg-hex-dark.svg` + `public/bg-hex-light.svg` (nouveaux) - tuiles SVG originales (11 Ko chacune), hexagones en relief
- `app/globals.css` - calque fixe `body::before` (écran seulement): tuile claire en mode clair, sombre en mode sombre,
  voile d'éclairage en dégradé. Ne défile pas, n'ajoute aucune largeur, jamais à l'impression
- Le contenu des pages reste dans sa carte blanche / gris foncé: lisibilité inchangée. Aucune migration

### 2026-12-05 - ~~Look « hexagones »: barre de titre, navigation en verre fumé, gris neutres~~ ✅ COMPLETE (2026-12-05)
**Implementation completee (2026-12-05):**
- `app/layout.js` + `public/manifest.json` + `components/ThemeProvider.js` v1.1.0 - barre de titre de l'app installée
  (`theme-color`): presque noire en mode sombre, blanche en mode clair, suit le thème choisi dans l'app (fin du bleu #1e40af)
- `components/Navigation.js` v2.6.0 - barre en verre fumé (semi-transparente + flou, filet clair en bas); logo entier, coins arrondis
- `tailwind.config.js` + `app/globals.css` - palette `gray` en variables CSS: inchangée en mode clair, gris NEUTRES en mode
  sombre (plus de teinte bleu-marine) → cartes, tableaux et fenêtres de tous les modules suivent d'un coup
- Vérifié en Chromium sur la page BT/BL réelle (session + données factices): desktop, tablette, cellulaire, clair et sombre. Aucune migration

### 2026-12-05 - ~~Pages semi-transparentes (fond hexagones visible sur tablette) + barre de navigation sur une ligne~~ ✅ COMPLETE (2026-12-05)
**Implementation completee (2026-12-05):**
- `components/SplitView/ClientSplitViewWrapper.js` v2.2.0 - carte de contenu en verre (`app-glass`) sur les pages de liste;
  pages de saisie (nouveau / modifier / signature client / éditeur de panneau) opaques
- `app/globals.css` - dans `.app-glass`: surfaces pleines en voile (60 % clair, 45 % sombre); champs, boutons, fenêtres
  `fixed`, menus `absolute` et barres `sticky` restent opaques. Aucun flou
- `components/Navigation.js` v2.6.1 - fix: « Param. » tombait sur une 2e ligne à 1024 px (régression v2.6.0); barre resserrée
  de 1024 à 1279 px, noms complets à partir de 1800 px. Mesuré: 1 ligne de 1024 à 1920 px avec pastilles Notes + Achat à 2 chiffres
- Vérifié en Chromium (session + données factices): BT/BL, Notes, BA, Facturation, Inventaire, nouveau BT; tablette, cellulaire, desktop

## BL — Expédition SANS signature (colis / pochette « bordereau d'expédition ») ✅ COMPLETE (2026-12-11)

**Besoin (Martin, 2026-12-11):** quelques fois par mois, un BL part dans une boîte de livraison sans que le
client soit présent pour signer. Il faut faire le BL, l'imprimer, le plier en 3 puis en 2 (≈ 4¼ × 3⅔ po) et
le glisser dans la pochette autocollante « Bordereau d'expédition ci-inclus » (≈ 4½ × 3½ po) collée sur la
boîte, avec l'en-tête Services TMT et l'adresse de livraison du client visibles.

**Implémentation complétée (2026-12-11):**
- [x] `supabase/migrations/20261211_add_delivery_notes_no_signature.sql` — `delivery_notes.no_signature`
      BOOLEAN (défaut false), **appliquée**
- [x] `lib/services/delivery-note-finalize.js` (nouveau) — `loadDeliveryNote()` + `finalizeDeliveryNote()`:
      sortie de stock (anti-doublon), `delivered_quantity` du BA, BL de suivi backorder, courriel client +
      bureau (sent / pending_send), PDF joint au BA — logique extraite de `complete-signature` (v1.7.0,
      même flux, mêmes réponses) et partagée avec l'expédition sans signature
- [x] `app/api/delivery-notes/[id]/ship/route.js` (nouveau) — POST: BL `draft` / `ready_for_signature` →
      `signed` + `no_signature = true` (aucune signature), puis finalisation identique à la signature; 409 si
      déjà signé / envoyé; repli + `warning` si la colonne manque
- [x] `app/api/delivery-notes/[id]/pdf/route.js` (nouveau) — GET: PDF du BL en ligne (impression), même PDF
      que le courriel; `?download=1`
- [x] `lib/services/email-service.js` v3.5.0 — `DeliveryNotePDFService.addPackingHeader()`: mise en page
      « bordereau pliable » quand `no_signature`: quart supérieur **gauche** = logo + coordonnées + « LIVRER À »
      (nom 13 pt, adresse 10,5 pt, à l'attention de, tél.), quart supérieur **droit** = BON DE LIVRAISON, N°,
      date, BA client, encadré « EXPÉDIÉ SANS SIGNATURE — COLIS », description; matériaux sous le premier pli
      (93 mm); repères de pliage gris en marge (1/3, 2/3 de la hauteur; milieu de la largeur); zone de
      signature remplacée par `addNoSignatureNotice()` (mention + clause de propriété)
- [x] `components/delivery-notes/DeliveryNoteForm.js` v3.7.0 — case « Expédition sans signature (colis /
      pochette) » sous Prix Jobé; cochée, le bouton bleu « Présenter » devient « Expédier et imprimer »
      (confirmation explicite: stock sorti, BL finalisé, courriel) → sauvegarde → `/ship` → PDF ouvert dans un
      onglet ouvert **dans le geste** (tablette: pas de blocage de fenêtre) → retour à la liste; bouton
      « Imprimer » sur tout BL finalisé; badge « Sans signature »
- [x] `app/bons-travail/nouveau-bl/page.js` v1.2.0 + `bl/[id]/modifier/page.js` v1.1.0 — `handleSave(data,
      status, { stay })` sans redirection
- [x] `app/api/delivery-notes/route.js` v1.4.0 (POST + liste) et `[id]/route.js` v1.4.0 (PUT, modifiable
      seulement avant la finalisation) — `no_signature`, repli si la colonne manque
- [x] `app/bons-travail/page.js` v2.10.0 — bouton « Imprimer » (PDF) sur tout BL signé / en attente / envoyé
      (desktop + cartes mobile, 44 px), badge « Sans sign. »

**Pliage:** lettre 8½ × 11 → pli en 3 (panneaux de 3⅔ po) le panneau du HAUT à l'extérieur → pli en 2 dans la
largeur (4¼ po). Face 1 = en-tête + LIVRER À; face 2 = N° / date / BA / description.

**Décisions:** statuts existants réutilisés (`signed` → `sent` / `pending_send`), aucun nouveau statut; la
mention « sans signature » est une colonne, visible dans la liste, le formulaire et le PDF. Le courriel part
comme pour une signature (destinataires cochés + bureau); sans destinataire coché: copie bureau seulement.
Le PDF du BL « sans signature » est le même pour le courriel, le BA (onglet Docs) et l'impression.
Vérifié: PDF rendu en image (bordereau + BL standard inchangé), `next build`, `npm test`.

**Suite — aperçu visuel avant d'accepter + impression directe (2026-12-11, après le test de Martin):**
Martin n'a pas pu imprimer le PDF ouvert automatiquement à l'acceptation (il a dû repasser par la liste) et veut
voir le BL avant de l'accepter.
- [x] `app/bons-travail/bl/[id]/expedition/page.js` (nouveau) + `components/delivery-notes/DeliveryNoteShipPreview.js`
      (nouveau) — page « Expédition sans signature »: le bordereau s'affiche à l'écran, mis à l'échelle de la
      largeur (tablette), quart visible dans la pochette encadré en pointillé; encadré « En acceptant » (stock,
      finalisation, destinataires du courriel); bouton « Accepter et expédier » (confirmation) → `POST /ship` →
      bandeau de succès + `window.print()` depuis la page (aucun onglet PDF); BL déjà expédié sans signature:
      « Imprimer le bordereau » + lien « PDF » (secours) + retour à la liste; BL signé par le client: renvoi au
      PDF standard; avis Prix Jobé (matériaux masqués comme sur le PDF client)
- [x] `components/delivery-notes/DeliveryNoteShipSheet.js` (nouveau) — bordereau pliable en HTML (feuille
      8½ × 11, positions en pouces, repères de pli), même mise en page que `addPackingHeader()` du PDF; copie
      dans un portail au niveau de `<body>` pour l'impression (seule la feuille sort, page lettre sans marge)
- [x] `components/delivery-notes/DeliveryNoteForm.js` v3.8.0 — « Voir et expédier »: sauvegarde en brouillon
      puis ouvre la page d'aperçu (plus de confirmation ni d'onglet PDF ici); « Imprimer » d'un BL expédié sans
      signature → page d'aperçu (BL signé: PDF comme avant)
- [x] `app/bons-travail/page.js` v2.11.0 — « Imprimer » d'un BL `no_signature` → page d'aperçu
- [x] `components/SplitView/ClientSplitViewWrapper.js` v2.2.1 — `/expedition` en page opaque
- Vérifié (Playwright, API simulée): écran tablette 820 px + PC, rendu d'impression (1 page lettre, bordereau
  identique au PDF), flux Accepter → `/ship` → `window.print()`; `next build`, `npm test`

**Reste:** test réel sur tablette (impression directe depuis la page) et avec la vraie pochette.

---

## Inventaire — Liste « À Ajuster » (quantités à corriger plus tard, d'un coup) ✅ COMPLETE (2026-12-11)

**Besoin (Martin, 2026-12-11):** « qté d'inventaire constamment à modifier ». Sur le terrain (BT/BL, Soumission,
Achat, Inventaire), une quantité « En main » est fausse, mais la corriger tout de suite (fenêtre orange « Ajuster
stock », un article à la fois) coupe le travail. Voulu: un bouton comme le panier « À commander » qui note l'article,
une liste dans Gestion d'inventaire (sous-onglet « À Ajuster ») où tout se corrige **en quantité seulement**, et un
voyant orange dans le menu du haut comme celui d'Achat.

**Choix confirmés par Martin:** on tape la quantité **comptée** (l'écart est calculé, pas de +/−); la ligne
**disparaît** après application (l'historique est déjà dans Inventaire → Historique des mouvements); **tap seul**
au moment de noter (aucune quantité à taper sur le terrain).

**Implémentation complétée (2026-12-11):**
- [x] `supabase/migrations/20261211b_create_items_to_adjust.sql` — table `items_to_adjust` (code TEXTE **UNIQUE**,
      snapshots description / unité, provenance `source_type` / `source_id` TEXTE / `source_number` / `client_name`,
      note, RLS authenticated). **À exécuter dans Supabase Dashboard**
- [x] `lib/utils/adjustList.js` (nouveau, pur) + `lib/utils/adjustList.test.js` (13 tests) — `parseCountedQuantity`
      (virgule acceptée, jamais négatif), `computeAdjustment` (écart, IN/OUT, cible ≥ 0, sans dérive décimale),
      `summarizeAdjustments`, `sourceLabel`, `adjustmentNote`, `adjustmentReference` (`AJ-AAMMJJ-nnn`)
- [x] `app/api/items-to-adjust/route.js` — GET (liste + En main / description / unité / coûtant relus dans `products`,
      `product_found`), `?count=1` (pastille), POST (marque un produit; 2e tap = provenance mise à jour, `merged`);
      message explicite si la table n'existe pas
- [x] `app/api/items-to-adjust/[id]/route.js` — PUT (note), DELETE (retirer sans ajuster)
- [x] `app/api/items-to-adjust/apply/route.js` — POST `{ items: [{ id, counted_quantity }] }`: fiche **relue** avant
      d'écrire, `stock_qty` = compté (écriture confirmée par `.select()`), mouvement `inventory_movements`
      `reference_type = 'adjustment'` (IN/OUT, coûtant de la fiche, note « Liste À ajuster: compté 12 (était 9) ·
      depuis BT-… · note »), ligne retirée; écart nul = retirée sans mouvement; erreur = ligne gardée + raison;
      les autres articles sont traités quand même
- [x] `components/adjust-list/AddToAdjustButton.js` (nouveau) — bouton « À ajuster » (icône balance, **sarcelle** pour
      ne pas le confondre avec le panier orange), variantes icon / chip / full, 44 px, « Noté ✓ » / « Déjà noté » /
      « Erreur », émet l'événement `items-to-adjust-changed`
- [x] `components/work-orders/MaterialSelector.js` v1.15.0 (BT + BL, à côté du panier), `components/SoumissionsManager.js`
      v2.10.0 (tableau + cartes), `components/SupplierPurchaseForms.js` v1.15.0 (Produits sélectionnés → colonne Actions,
      provenance = N° de l'AF via `adjustSource`; ✕ à 44 px), `components/InventoryManager.js` v3.26.0 (chip à côté
      de « À commander »)
- [x] `components/adjust-list/AdjustListManager.js` (nouveau) — en-tête sarcelle (compteur, Actualiser, « Appliquer
      tout (n à ajuster, n inchangés) »), tableau desktop / cartes mobile: code, description, « Noté depuis » (N° BT/BL/
      Soumission/AF cliquable → panneau latéral, client, date), **En main**, champ **Compté** (pré-rempli, auto-sélection,
      `inputmode="decimal"`, Entrée = appliquer), pastille d'écart (+3 vert / −2 rouge / = gris), « Appliquer »
      (confirmation), poubelle (confirmation, sans ajuster); « Appliquer tout » = confirmation avec résumé; rapport
      après application (`CI71: 9 → 12 (+3 UN)`); décimale sur unité comptée → confirmation (`confirmQuantity`)
- [x] `app/(protected)/inventaire/page.js` v2.0.0 — onglets « Inventaire » | « À Ajuster (n) », `?onglet=ajuster`
- [x] `components/Navigation.js` v2.7.0 — pastille orange sur « Inventaire » (desktop + grille du menu Plus); le
      bouton « Plus » (cellulaire) additionne À commander + À ajuster; rafraîchie sans changer de page
- [x] `app/api/cron/backup/route.ts` v3.6.0 — `items_to_adjust` ajoutée au backup

**Règles:** le bouton « À ajuster » ne touche **jamais** le stock; seule la route `apply` l'écrit (serveur). Jamais de
prix dans cette liste. Un mouvement = une quantité qui bouge (écart nul = aucun mouvement). Toute nouvelle page de
liste produit devrait offrir le bouton à côté du panier.

**Vérifié:** `npm test` (102 tests), `next build` (routes `ƒ` dynamiques), Playwright avec API simulée (desktop 1280 px,
cellulaire 390 px sans défilement horizontal, application d'un lot, rapport, pastilles mises à jour).

Migration `20261211b_create_items_to_adjust.sql` **appliquée** (2026-12-11). **Reste:** test réel sur la tablette.

## Inventaire — Produits assemblés (kits): un produit vendu, ses composantes sorties de l'inventaire ✅ COMPLETE (2026-12-15)

**Demande de Martin (2026-12-15):** « créer un produit (un item) avec des items intégrés dedans qui est déjà dans
l'inventaire. Quand je facture ce produit, tous les items incorporés se déduisent de l'inventaire sans que le client
voie tous les items installés. »

**Principe retenu:**
- Un kit est une fiche `products` ordinaire (code, description, vendant) avec la case **« Produit assemblé (kit) »**
  (`products.is_kit`) et un onglet **« Composantes »** (table `product_kit_components`: code composante + quantité
  PAR unité du kit + note).
- **Le client ne voit que le kit**: BT, BL, facture, PDF, courriel inchangés (les composantes ne sont jamais écrites
  dans `work_order_materials` / `delivery_note_materials` / `line_items`).
- **Le stock sort sur les composantes**, jamais sur le kit: à chaque sortie de stock (signature BT, envoi BT,
  signature BL, expédition sans signature, envoi BL, correction de facture `sync-inventory`, déduction « Varia »)
  et dans le calcul « Réservé » (BT/BL brouillons), la ligne du kit est remplacée par ses composantes
  (qté kit × qté par kit) via `lib/services/product-kits.js`. Mouvements d'inventaire sur le code de chaque
  composante avec la note « BT-… - Client · kit CODE ×n ». Un kit en crédit (quantité négative) ramène ses composantes.
- **Un kit n'a pas de stock**: la liste Inventaire affiche « — / kit » au lieu de « En main »; l'onglet
  « Composantes » affiche les **kits assemblables** (min ⌊en main / qté par kit⌋) et la composante qui limite.
- **Coûtant**: calculé = Σ qté × coûtant des composantes; bouton « Appliquer ce coûtant au kit » (passe par
  `buildPriceShiftUpdates` → « Hist. Prix »). Le vendant du kit est fixé par Martin, jamais touché.
- **Un seul niveau**: une composante ne peut pas être un kit (refusé à l'ajout), un kit déjà composante d'un autre
  est refusé. Aucune récursion dans le calcul.
- **Tolérance**: tant que la migration n'est pas appliquée, aucun kit n'est reconnu et tout fonctionne comme avant;
  la case « Produit assemblé » affiche alors une erreur explicite.

**Fichiers:**
- `supabase/migrations/20261215_create_product_kits.sql` (nouveau)
- `lib/utils/kitExpansion.js` + `kitExpansion.test.js` (nouveaux, 10 tests) · `lib/constants/productKit.js` (nouveau)
- `lib/services/product-kits.js` + `product-kits.test.js` (nouveaux, 8 tests sur base simulée)
- `app/api/product-kits/route.js`, `[id]/route.js`, `apply-cost/route.js` (nouveaux)
- Sorties de stock: `app/api/work-orders/[id]/complete-signature/route.js` v1.5.0, `app/api/work-orders/[id]/send-email/route.js`
  v1.4.0, `app/api/delivery-notes/[id]/send-email/route.js` v1.4.0, `lib/services/delivery-note-finalize.js` v1.1.0,
  `lib/services/invoice-inventory.js` v1.2.0, `app/api/inventory/reservations/route.js` v1.5.0
- UI: `components/InventoryManager.js` v3.27.0, `components/inventory/ProductKitPanel.js` + `KitBadge.js` (nouveaux),
  `components/work-orders/MaterialSelector.js` v1.16.0, `components/invoices/InvoiceProductSearch.js` v1.2.0,
  `components/invoices/InvoiceEditor.js` v2.19.0, `app/api/products/route.js` v1.4.0
- Cascades et backup: `app/api/products/rename/route.js` v1.4.0, `merge/route.js` v1.3.0, `delete/route.js` v1.2.0,
  `components/inventory/ProductMergeModal.js` v1.2.0, `app/api/cron/backup/route.ts` v3.7.0

**Checklist:**
- [x] Migration SQL + RLS + index + trigger
- [x] Table ajoutée au backup
- [x] Expansion des kits à toutes les sorties de stock + facture + Varia + Réservé
- [x] Fiche Inventaire: case + onglet Composantes + pastille + En main
- [x] BT/BL et facturation: pastille « Kit », « En main » remplacé par le rappel
- [x] Cascades renommage / fusion / suppression
- [x] Tests unitaires (`npm test`) + `next build`
- [x] Exécuter la migration `20261215_create_product_kits.sql` dans Supabase Dashboard — **appliquée** (2026-12-15, colonne, table, 4 policies RLS vérifiées); PR #227 fusionnée
- [ ] Test réel sur la tablette (cocher un kit, saisir les composantes, signer un BT avec ce kit, vérifier les mouvements)

**Non couvert (v1):** tableau compact B/O d'un BL (items importés d'un BA) sans pastille « Kit »; « À Commander »
et BCC traitent un kit comme un produit ordinaire; pas d'« assemblage » préalable (le stock ne sort qu'à la vente).

## Soumission / Facture — Date de mise à jour du coûtant + flèche ✅ COMPLETE (2026-12-17)

**Demande (Martin, 2026-12-17):** voir la date de mise à jour du coûtant de chaque item dans la Soumission et la
Facture, avec une petite flèche vers le haut si le prix a monté, vers le bas s'il a baissé. Format `26/12` =
décembre 2026. Visible pour Martin seulement, jamais pour le client.

**Décision (option A):** nouvelle colonne `products.cost_price_updated_at`, propre au coûtant.
`price_updated_at` existait déjà mais bouge aussi quand seul le vendant change: la date aurait été fausse.

**Implementation completee (2026-12-17):**
- [x] `supabase/migrations/20261217_add_cost_price_updated_at.sql` — colonne + remplissage initial approximatif
      (`price_updated_at` copié là où `cost_price` ≠ `cost_price_1st`)
- [x] `lib/utils/priceShift.js` v1.3.0 — `cost_price_updated_at = now` dès que le coûtant change
- [x] `lib/utils/costDate.js` + `costDate.test.js` — `formatCostDate()` (AA/MM, America/Toronto), `costTrend()`
      (coûtant actuel vs `cost_price_1st`: 'up' / 'down' / null), `costTrendTitle()` (infobulle
      « Coûtant 12,26 $ · avant: 11,80 $ · mis à jour le 26 nov. 2026 »)
- [x] `components/inventory/CostUpdateBadge.js` — badge « 26/12 ▲ » (▲ rouge = coûtant monté, ▼ verte = baissé);
      rien si la fiche n'a ni date ni historique
- [x] `components/SoumissionsManager.js` v2.11.0 — colonne « Màj coût » entre « Prix Coût » et « Total Vente »;
      cartes cellulaire: « Coût: 12,26 $ · 26/12 ▲ ». Fiches vivantes chargées en une requête groupée
      (`loadCostMeta`), cache par code, rechargé après une écriture de prix depuis « Modifier l'article ».
      Repli sans la colonne si la migration manque (flèche seule)
- [x] `components/invoices/InvoiceEditor.js` v2.20.0 — « Coût màj: 26/12 ▲ » après « Coûtant · En main · Marge »
      (lignes matériaux + détail du forfait, desktop + cellulaire); colonne ajoutée à la requête produits
- [x] PDF / impression / courriel: aucun changement (Soumission version complète et client, facture)

**Règle:** la date et la flèche viennent de la FICHE (`products`), jamais du coûtant figé de la ligne.

**Migration appliquée** sur Supabase le 2026-12-17 (184 fiches datées, 214 avec tendance).

---

## Sécurité — audit Supabase + code et correctifs ✅ COMPLETE (2026-12-18)

**Demande (Martin, 2026-12-18):** audit de sécurité (Security Advisor: 13 fonctions sans `search_path`; RLS;
secrets; routes `service_role`) après les récentes cyberattaques. Rapport complet: `docs/SECURITE_AUDIT_2026-12-18.md`.

**Constats (vérifiés en production, sans rien copier):**
- [x] 86 routes API sur 89 ouvertes sans connexion (`/api/clients` → 200, 44 Ko; `/api/invoices` → 200, 46 Ko)
- [x] `POST /api/admin/restore` ouvert (écrasement de la base possible par un inconnu)
- [x] RLS: 17 tables avec policy `USING (true)` sans rôle + rôle `anon` avec tous les droits → `SET ROLE anon`
      lit 52 clients, 258 BT, 85 BL, 117 soumissions, 153 BA, 214 AF, 1 804 mouvements
- [x] Page de connexion avec « Créer un compte »; buckets `submissions-files` et `purchase-orders-pdfs` publics;
      liens de signature à id entier séquentiel; 13 fonctions sans `search_path`; pas de MFA
- [x] OK: aucun secret dans le dépôt ni l'historique git; `service_role` jamais côté client; crons protégés

**Implementation completee (2026-12-18):**
- `middleware.js` v2.0.0 — refus par défaut: 401 sur `/api/*` sans session, redirection `/login` pour les pages;
  exceptions = secret cron + `lib/auth/publicApiRoutes.js`
- `lib/auth/publicApiRoutes.js`, `lib/auth/server.js` — nouveaux (liste publique, `getRequestUser`,
  `authorizeDocumentAccess`, `unauthorized`)
- `supabase/migrations/20261218_fix_function_search_path.sql` — 13 fonctions, appliquée, triggers testés
  (BT-2026-228, BL-2612-007, `updated_at`, copie des items de soumission)
- `supabase/migrations/20261218c_add_public_token.sql` — `public_token` BT/BL, appliquée
- `supabase/migrations/20261218b_rls_authenticated_only.sql` — anon révoqué, policies `TO authenticated`
- Routes `work-orders/[id]/{public,complete-signature,send-email}` et `delivery-notes/[id]/{public,
  complete-signature,send-email}` — jeton `?k=` ou session; routes `[id]/signature` (BT + BL) supprimées
- `WorkOrderForm.js` v1.8.0, `DeliveryNoteForm.js` v3.9.0, `lib/services/client-signature.js` v2.1.0,
  `app/bons-travail/[id]/client/page.js` v1.2.0, `app/bons-travail/bl/[id]/client/page.js` v1.3.0,
  `app/api/work-orders/route.js` v1.1.0, `app/api/delivery-notes/route.js` v1.5.0
- `app/api/admin/restore/route.ts` v1.1.0, `lib/supabaseAdmin.js` v1.2.0, `app/login/page.js` v2.0.0,
  `components/SoumissionsManager.js` v2.12.0 (URL signées), `.gitignore`, routes SendGrid mortes supprimées

**Impact utilisateur:** aucun pour un utilisateur connecté ni pour un client qui signe (le lien ouvert par
l'app porte le jeton). Session expirée → retour à la connexion. Nouveau compte → Dashboard Supabase.

**Fait le 2026-12-18 (PR #230 fusionnée et déployée, vérifiée en production):** inscription fermée, MFA sur le
compte Supabase, Postgres 17.12, secrets Vercel en « Secret », SendGrid supprimée, bucket `submissions-files`
privé. « Leaked password protection »: non offert sur le plan FREE (sans objet). **PR #231 (même jour):** routes
`work-orders`, `clients`, `send-daily-report` passées de la clé anon à supabaseAdmin (401 après la migration RLS),
fichiers joints des anciens BA en URL signées, bucket `purchase-orders-pdfs` privé → les 4 buckets sont privés.
Idée future: MFA des utilisateurs de l'app (code à 6 chiffres à la connexion).

---

## État de compte — Historique des relevés envoyés et des paiements ✅ COMPLETE (2026-12-19)

**Demande utilisateur (Martin, 2026-12-19):** « Je veux voir sur la page État de compte l'historique des
états de compte envoyés et des paiements. J'ai surtout besoin de savoir quand et quoi a été envoyé comme
état de compte pour les clients qui paient mal; par la suite je vais probablement leur charger des intérêts. »

**Constat:** les paiements n'étaient visibles que sous les factures encore ouvertes (une facture payée sort du
relevé « open item », ses paiements n'étaient plus consultables ici); les relevés envoyés n'étaient enregistrés
nulle part (seul le PDF allait dans Storage, écrasé par un 2e envoi du même jour).

**Implémentation (2026-12-19):**
- [x] `supabase/migrations/20261219_create_statement_sends.sql` — table `statement_sends`: une ligne par envoi
      réussi (date du relevé, heure d'envoi, destinataires, copie bureau, intérêts facturés ou non + taux, solde,
      intérêts, total réclamé, nb de factures/crédits, **factures incluses figées** avec retard et intérêt à ce
      moment, chemin du PDF horodaté, utilisateur). RLS authenticated, anon révoqué. **Appliquée** (connecteur
      Supabase, projet `gestion-bons-achat`)
- [x] `app/api/statements/[clientId]/send-email/route.js` v1.9.0 — écriture de l'historique après l'envoi Resend
      (best-effort: `history_saved` + `warning`); PDF d'un envoi réel nommé `...-HHMMSS.pdf`; l'aperçu ne s'enregistre pas
- [x] `app/api/statements/[clientId]/history/route.js` (nouveau, 4 tests Vitest) — `sends` (plus récent d'abord),
      `invoice_sends` (par facture: nombre + dernier envoi), `payments` (TOUS les paiements du client, regroupés par
      saisie: même date, mode, référence, `created_at` ± 2 min, avec les factures réglées), `legacy_paid_count`,
      `?pdf=<id>` → URL signée 1 h; compte payeur commun; `sends_available:false` si la table manque
- [x] `components/invoices/StatementHistory.js` (nouveau) — section « Historique »: « Relevés envoyés » (ligne =
      « Envoyé le 19 déc. 2026 à 14 h 02 · relevé au 19 déc. · À: … · 6 factures · Solde · Intérêts facturés /
      Sans intérêts · Total réclamé », clic = tableau des factures du relevé + bouton « PDF envoyé ») et
      « Paiements reçus » (date, montant, escompte, mode, N°, note, factures réglées avec « reçu n j après
      l'échéance »). Repliés par défaut avec pastille; 12 derniers mois puis « Voir tout »
- [x] `components/invoices/ClientStatementView.js` v1.14.0 — section sous la liste des factures (aussi quand le
      compte est à jour), mention « Relevé envoyé n× · dernier <date> » sur chaque facture due, rechargement
      après envoi / paiement / suppression, avertissement si l'historique n'a pas pu être écrit
- [x] `app/api/statements/route.js` v1.3.0 + `components/invoices/StatementManager.js` v1.4.0 — colonne
      « Dernier relevé » (desktop) + ligne dans les cartes mobile; « jamais » en ambre si le client est en retard
- [x] `app/api/cron/backup/route.ts` v3.8.0 — `statement_sends` dans le backup
- [x] CLAUDE.md (API, composants, table, roadmap item 60)

**Décisions:**
- Les **aperçus PDF ne comptent pas** comme envoi (seul un courriel parti compte).
- **Pas de reconstitution** des relevés antérieurs au 2026-12-19 à partir des PDF de Storage: impossible de
  distinguer un aperçu d'un envoi (recommandation de Claude, acceptée).
- Le choix de **charger les intérêts** reste manuel (case « Facturer les intérêts de retard » à l'envoi);
  l'historique sert de preuve (« avisé le … avec intérêts de … $ »).
- Section en bas de la fiche (pas d'onglets): le relevé et la saisie de paiement gardent la priorité à l'écran.

**Vérifié:** `npm test` (132 tests), `next build`.

---

## Facturation — Rapport « Âge des comptes clients » ✅ COMPLETE (2026-12-21)

**Demande (Martin, cahier des charges rédigé par Claude Duet):** un rapport « Âge des comptes clients » dans
l'app, à côté des états de compte, comme le rapport Acomba « Âge des comptes de clients (Facture) » (PDF fourni
comme gabarit de présentation). Lecture seule: aucune migration, aucun changement à la base.

**Vérification de compatibilité (avant de coder):**
- Le calcul existait déjà dans `lib/services/statement-data.js` (factures ≤ date, paiements ≤ date, crédits,
  compte payeur). Le rapport s'appuie dessus (`invoiceBalanceAsOf()` extrait) → mêmes chiffres que l'état de compte.
- Ajustements au devis: onglet dans **Facturation** (pas de « section Paiement »); statut `partial` inclus et
  `draft` exclu; tranches par **date de facture** comme Acomba (défaut) avec une bascule **échéance** comme l'état de
  compte; PDF en jsPDF (norme de l'app) plutôt que `window.print`; CSV au format Excel fr-CA.
- Base de production: aucune facture payée hors du module de paiements → `amount_paid` n'est pas nécessaire.
  Comparaison au 31 août 2026 avec le rapport Acomba: mêmes tranches pour tout ce qui a été facturé dans l'app.

**Implémentation:**
- [x] `lib/services/statement-data.js` v1.5.0 — `invoiceBalanceAsOf()` (source unique du solde à une date)
- [x] `lib/utils/agingBuckets.js` + `agingBuckets.test.js` (8 tests) — tranches `invoice` / `due`
- [x] `lib/utils/agingCsv.js` + `agingCsv.test.js` (6 tests) — CSV sommaire / détail
- [x] `lib/services/aging-report.js` + `aging-report.test.js` (3 tests, base simulée, égalité avec `buildStatement()`)
- [x] `lib/services/aging-pdf.js` — PDF sommaire (TOTAUX + %) et détail (une page par client)
- [x] **2026-12-29 (Martin):** « Imprimer tous les détails » = sommaire de tous les clients en 1re page (même dessin
  que le PDF sommaire, `drawSummary()`), puis une page par client. `aging-pdf.js` v1.1.0 (option `withSummary`),
  `AgingReport.js` v1.1.0. Rapport sommaire seul, PDF d'un client et backup inchangés
- [x] `app/api/reports/aging/route.js` — GET `?as_of=&basis=`
- [x] `components/invoices/AgingReport.js` — écran (desktop tableau / tablette-cellulaire cartes, 44 px, mode sombre)
- [x] `components/invoices/InvoiceManager.js` v2.11.0 — 5e onglet « Âge des comptes »
- [x] CLAUDE.md (API, services, composants, roadmap item 61)

**Décisions:**
- Défaut **« Date de facture »** (présentation Acomba que Martin connaît); « Échéance » reproduit l'aging de
  l'état de compte (5 tranches). Le libellé des colonnes suit la base choisie.
- Un crédit (facture négative) reste dans le rapport et réduit le montant dû; classé par son âge en base facture
  (comme Acomba), au courant en base échéance (comme l'état de compte).
- Nom affiché = `statement_name` sinon nom de la fiche (comme l'état de compte), jamais `company` en premier.
- CSV: séparateur « ; », virgule décimale, sans symbole $ (nombres lisibles par Excel en français), BOM UTF-8.

**Étape 2 ✅ COMPLETE (2026-12-21, montrée puis approuvée par Martin):** PDF sommaire + CSV détail joints au
courriel de sauvegarde quotidien, à la date du backup, mêmes destinataires, même envoi.
- [x] `app/api/cron/backup/route.ts` v3.9.0 — `buildAgingAttachments()` (au mieux: un raté du rapport est signalé
  dans le corps du courriel, le backup reste un succès); ligne « Âge des comptes au … : n clients, n factures,
  montant dû … » dans le courriel
- Vérifié sur base simulée: pièces jointes générées (PDF ≈ 218 Ko, CSV ≈ 3 Ko, bien sous la limite Resend de 40 Mo);
  base en erreur → note « non joint » sans exception. `next build` OK

**Vérifié:** `npm test` (150 tests), `next build`, Playwright 1280 / 820 / 390 (0 débordement, 5 téléchargements).

---

## Panneau virtuel — Plusieurs boîtiers par disposition (panneau + HMI, panneaux jumelés) ✅ COMPLETE (2026-12-22)

**Besoin (Martin):** ses soumissions ont souvent deux panneaux montés côte à côte, et un panneau HMI à côté du
principal. La page « Panneau virtuel » ne permettait qu'UN boîtier par disposition: impossible de monter deux
panneaux ensemble ni de placer le HMI à côté.

**Décisions (Martin, 2026-12-22):** deux boîtiers distincts avec chacun sa porte (pas un seul boîtier large à
2 portes); un simple réglage d'écart entre les boîtiers suffit (pas de plan d'implantation); aucune pré-affectation
des pièces: tout arrive dans « à placer » et on glisse chaque pièce sur le bon fond à l'écran.

**Comment ça marche:**
- Une disposition = 1 à 6 boîtiers de gauche à droite. Chacun garde son fond, sa porte, son orientation, sa
  charnière, ses 2 portes, son boîtier retenu et ses calculs (conflits, fond requis, profondeur, chaleur, suggestions).
- Onglet **Boîtier** → « + Boîtier à côté » (vide 600 × 600) ou, depuis la liste des boîtiers de la soumission,
  « Ajouter comme boîtier à côté » (fond du boîtier d'emblée). Nom (ex. HMI), écart avec le précédent, « Retirer »
  (ses pièces vont dans « à placer », rien n'est supprimé). Boutons 1 / 2 / 3 dans la ligne du bas et dans
  l'onglet pour choisir le boîtier actif (ou un tap dans le vide d'un fond).
- Glisser une pièce sur un autre fond la change de boîtier (ou « Boîtier » dans l'onglet Pièce). Aimantation aux
  rails et alignement restent dans le boîtier de la pièce.
- La zone « à placer » suit toujours le DERNIER boîtier (à sa droite).
- Import d'une soumission: un boîtier par unité de boîtier complet (2 × le même code = 2 boîtiers); le principal prend
  le premier. Envoi à la soumission: tous les boîtiers retenus, seulement les quantités manquantes.
- PDF: section « Ensemble » (boîtiers de gauche à droite, écarts, largeur totale), puis résumé, tableaux et plans par
  boîtier (repères B2-1, B2-2… pour le 2e). Liste des dispositions: chaque boîtier sur sa ligne.
- Une disposition d'avant = un seul boîtier: écran, PDF et données identiques à avant.
- **Correctif (2026-12-22, disposition 2612-004 de Martin):** « 3 boîtiers collés et pas à la même hauteur », et deux
  boîtiers 8017576 avec des fonds différents (549 × 730 vs 499 × 680). Causes: (a) `enclosureAsInstalled()` retirait la
  « marge non utilisable » (25 mm) du fond pour « Ajouter comme boîtier à côté » et l'import, alors que « Utiliser ce
  boîtier » donnait le fond de panneau entier → `layout.ts` v1.4.1: le fond est toujours le fond physique, la marge ne
  sert qu'au choix du boîtier; (b) `boxFrames()` alignait les FONDS en haut au lieu des extérieurs → `boxes.ts` v1.1.0:
  extérieurs alignés en haut, fond centré derrière sa porte (un 400 × 400 à côté d'un 600 × 760 a son fond plus bas);
  (c) « collés » = `gap_mm` à 0 (jumelés, valeur par défaut): champ « Écart avec le précédent » de l'onglet Boîtier.
  `PanelEditor.js` v1.6.1 + `EditorSidePanel.js` v1.7.1: bouton « Reprendre le fond de la fiche » quand le fond du
  boîtier diffère de sa fiche (répare les boîtiers ajoutés avant le correctif, pièces gardées d'un bloc). Tests: +2
  (`boxes.test.ts`, `layout.test.ts`), 174 au total.

**Modèle de données:** le boîtier principal reste dans les colonnes de `panel_layouts`; les suivants dans
`panel_layouts.boxes` (JSONB). Une pièce porte `box` (absent = principal) et garde ses x / y dans le repère de son
boîtier: `lib/panel/layout.ts` ne change pas, `lib/panel/boxes.ts` fait la traduction repère commun ↔ boîtier.

**Fichiers:**
- [x] `supabase/migrations/20261222_add_panel_layouts_boxes.sql` — colonne `boxes` (**appliquée** sur le projet Supabase
  gestion-bons-achat le 2026-12-22; le code recule quand même sans la colonne, pour un autre environnement)
- [x] `lib/panel/boxes.ts` + `boxes.test.ts` (22 tests) — cadres, repères, réaffectation, zone « à placer », titres
- [x] `lib/panel/layout.ts` v1.4.0 — `LayoutItem.box`
- [x] `lib/services/panel-layouts.js` v1.6.0 — `sanitizeBoxes`, `enclosureBoxesFromLines`, `pendingTargetFor`,
  cascade de renommage sur `boxes[].enclosure_code`
- [x] `app/api/panel-layouts/route.js` v1.1.0, `[id]/route.js` v1.3.0, `[id]/send-enclosure/route.js` v1.1.0
- [x] `components/panel/editor/PanelEditor.js` v1.6.0, `PanelCanvas.js` v1.5.0 (`frames[]`), `EditorSidePanel.js`
  v1.7.0, `EditorDocumentMenu.js` v1.2.0; `components/panel/PanelLayoutPDF.js` v1.2.0 (`boxes[]`),
  `PanelLayoutList.js` v1.2.0
- [x] CLAUDE.md (table `panel_layouts`, API, lib, roadmap item 44)

**Vérifié:** `npm test` (172 tests), `tsc --noEmit`, `next build` (compilation et types OK; la collecte des pages
échoue seulement faute de clés Supabase dans l'environnement de build), rendu serveur du plan et du panneau de
droite à 2 boîtiers. Test réel sur tablette à faire par Martin.

---

## Courriels clients — Suivi de livraison (journal Resend, webhook, rejets tardifs) ✅ COMPLETE (2026-12-22)

**Demande de Martin (2026-12-22):** audit du suivi de livraison des courriels envoyés aux clients, après un bug vu
dans une autre app (facture rebondie affichée « livrée »). Deux causes à vérifier: journal d'envoi jamais écrit
(insertion qui échoue en silence) et rejet tardif (le serveur du client accepte puis rejette; Resend passe de
`delivered` à `bounced`; l'écran s'était arrêté au premier « livré »).

**Diagnostic (preuves en base, projet Supabase de production):**
- [x] Inventaire des envois clients: BT (`send-email`, `complete-signature`, `auto-send.js`), BL (`send-email`,
  `delivery-note-finalize.js`), Facture, État de compte, BCC. Soumissions = `mailto:` (hors Resend). Rapports,
  backup, comptable = internes
- [x] **BL: journal jamais écrit.** `delivery_notes.email_sent_at / email_sent_to / email_message_id / auto_send_success`
  déclarées dans `20260212_create_delivery_notes.sql` mais **absentes en production** (`information_schema.columns`;
  `BEGIN; UPDATE delivery_notes SET email_sent_at = now() …; ROLLBACK` → `42703 column does not exist`; le même
  UPDATE sur `work_orders` passe). Conséquences: envoi manuel d'un BL → erreur non vérifiée → BL resté `pending_send`
  et courriel pourtant parti (risque de renvoi en double); `GET /api/delivery-notes/[id]/send-email` → 404
- [x] **Factures**: `sent_at` seulement, aucun id Resend. **État de compte**: `statement_sends` sans id Resend
  (0 ligne à ce jour; insertion reproduisant `recordStatementSend()` en `ROLLBACK`: OK, NOT NULL sans défaut =
  `client_id`, `statement_date`, tous fournis). **BT**: `work_orders.email_message_id` (252 lignes). **BCC**:
  `bcc_history[].message_id`
- [x] **Aucun webhook Resend**, aucune variable `RESEND_WEBHOOK_SECRET`, aucun suivi de rejet: « envoyé » signifie
  « l'API Resend a répondu 200 ». Un rejet immédiat ou tardif n'était visible nulle part
- [x] Interface: aucun suivi après envoi (toast 3 s), aucun statut dans le dossier client / les listes, pas de
  renvoi possible pour BT/BL depuis la liste

**Correctifs:**
- [x] `supabase/migrations/20261222b_create_email_sends.sql` — table `email_sends` (une seule colonne NOT NULL sans
  défaut: `document_type`), RLS authenticated, anon révoqué. **Migration inévitable** (journal par id Resend commun à
  5 types de documents); tout le code tolère son absence
- [x] `lib/services/email-log.js` — `recordEmailSend()` (insertion vérifiée, erreur remontée en `warning`),
  `applyEmailEvent()` (idempotent, **jamais de rétrogradation**: bounced/complained/failed terminaux),
  `checkWithResend()` (GET /emails/{id}, même règle), `notifyOfficeOfRejection()`
- [x] `lib/utils/emailStatus.js` + tests, `lib/utils/svixSignature.js` + tests
- [x] `app/api/webhooks/resend/route.js` + 8 tests (503 sans secret, 401 signature, delivered→bounced + raison + 1
  alerte, bounced puis delivered ignoré, rejeu, id inconnu, événement non courriel, table absente);
  `lib/auth/publicApiRoutes.js` v1.1.0
- [x] `app/api/email-sends/route.js` — statut par document / par client / vérification active
- [x] Envois journalisés: BT `send-email` v1.6.0, `complete-signature` v1.7.0, `auto-send.js` v1.1.0; BL `send-email`
  v1.6.0 (**fix** `{status:'sent'}` seul + erreur vérifiée + GET sans colonnes fantômes), `delivery-note-finalize.js`
  v1.2.0; Facture v1.10.0; État de compte v1.10.0; BCC v1.5.0
- [x] `components/email/EmailDeliveryStatus.js` (10 s / 3 min, continue après « accepté », libellé « Accepté par le
  serveur du destinataire », rouge « Rejeté — raison » + rappel Suppressions), `EmailStatusBadge.js`,
  `useEmailSendStatuses.js`
- [x] `InvoiceManager.js` v2.12.0 + `InvoiceEditor.js` v2.21.0, `ClientStatementView.js` v1.15.0 (bandeau si dernier
  relevé rejeté) + `StatementHistory.js` v1.1.0, `BCCConfirmationModal.js` v1.9.0, `bons-travail/page.js` v2.12.0
  (pastille + « Renvoyer » si rejeté)
- [x] `InfoPanel.js` v1.1.0 (section « Courriels aux clients » + webhook), backup v3.10.0, README, CLAUDE.md (item 62)

**Reste (Martin):** appliquer la migration; créer le webhook dans Resend + `RESEND_WEBHOOK_SECRET` dans Vercel.
**Rappel:** après un rejet dur, retirer l'adresse de la liste Suppressions de Resend avant de renvoyer.

---

*Document genere le 2026-02-05, mis a jour le 2026-12-29 par Claude AI*
