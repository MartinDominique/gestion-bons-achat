-- ============================================
-- Liste « À Ajuster » — Table items_to_adjust
-- Date: 2026-12-11
-- Description: File d'attente des quantités d'inventaire à corriger. Sur le terrain
--              (BT/BL, Soumission, Achat fournisseur, Inventaire), l'utilisateur
--              constate qu'une quantité « En main » est fausse et marque l'article
--              d'un tap (« À ajuster »). Rien ne change dans le stock à ce moment.
--              Plus tard, au bureau, l'onglet Inventaire → « À Ajuster » liste les
--              articles avec leur stock actuel; l'utilisateur tape la quantité
--              COMPTÉE, l'écart est calculé, le stock est mis à jour et un mouvement
--              d'inventaire (reference_type 'adjustment') est enregistré, puis la
--              ligne disparaît (aucun historique ici: il est dans inventory_movements).
--              Un même code produit n'apparaît qu'une fois (UNIQUE): un 2e tap met à
--              jour la provenance au lieu de créer une 2e ligne.
-- ============================================

CREATE TABLE IF NOT EXISTS items_to_adjust (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

  -- Identification du produit (code TEXTE, comme items_to_order / product_associations)
  product_code TEXT NOT NULL,
  description TEXT,                       -- Snapshot (la liste relit la fiche à l'affichage)
  unit TEXT,                              -- Snapshot de l'unité (UN, M, Lg, ...)

  -- Provenance (où l'erreur a été constatée)
  source_type TEXT NOT NULL DEFAULT 'manual'
    CHECK (source_type IN ('work_order', 'delivery_note', 'submission', 'supplier_purchase', 'inventory', 'manual')),
  source_id TEXT,                         -- id du document source (BIGINT ou UUID selon le module → TEXTE)
  source_number TEXT,                     -- Snapshot du numéro (ex: 'BT-2612-004', 'ACH-2612-003')
  client_name TEXT,

  notes TEXT,                             -- Note libre optionnelle (ex: « il en manque dans le bac »)

  user_id UUID REFERENCES auth.users(id), -- Métadonnée: qui a marqué l'article (liste partagée TMT)
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

  CONSTRAINT items_to_adjust_product_code_unique UNIQUE (product_code)
);

CREATE INDEX IF NOT EXISTS idx_items_to_adjust_created ON items_to_adjust(created_at);

-- RLS: liste partagée entre utilisateurs authentifiés (même modèle que items_to_order)
ALTER TABLE items_to_adjust ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Authenticated users can read items_to_adjust" ON items_to_adjust
  FOR SELECT USING (auth.uid() IS NOT NULL);

CREATE POLICY "Authenticated users can insert items_to_adjust" ON items_to_adjust
  FOR INSERT WITH CHECK (auth.uid() IS NOT NULL);

CREATE POLICY "Authenticated users can update items_to_adjust" ON items_to_adjust
  FOR UPDATE USING (auth.uid() IS NOT NULL);

CREATE POLICY "Authenticated users can delete items_to_adjust" ON items_to_adjust
  FOR DELETE USING (auth.uid() IS NOT NULL);
