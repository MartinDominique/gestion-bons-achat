-- ============================================
-- Produits assemblés (kits) — Table product_kit_components + products.is_kit
-- Date: 2026-12-15
-- Description: Un « produit assemblé » (kit) est une fiche produit ordinaire (code,
--              description, vendant) dont la fabrication consomme d'AUTRES produits de
--              l'inventaire (ses composantes). Exemple: un panneau de contrôle assemblé
--              = boîtier + disjoncteurs + rail DIN + borniers...
--              - Le client ne voit que la ligne du kit (BT, BL, facture, PDF, courriel):
--                les composantes n'apparaissent JAMAIS sur un document client.
--              - À la sortie de stock (signature BT/BL, expédition, facture, déduction
--                Varia) et dans le calcul « Réservé », le kit est REMPLACÉ par ses
--                composantes: quantité du kit × quantité par kit de chaque composante.
--                Le stock du kit lui-même n'est jamais touché (il n'en a pas).
--              - Un seul niveau: une composante ne peut pas être elle-même un kit.
--              - Référence par CODE produit texte (products.product_id), sans FK:
--                même convention que product_associations / items_to_order. Le renommage,
--                la fusion et la suppression d'un code cascadent via /api/products/*.
-- ============================================

-- 1. Attribut de la fiche produit: « Produit assemblé (kit) »
ALTER TABLE products ADD COLUMN IF NOT EXISTS is_kit BOOLEAN NOT NULL DEFAULT false;
COMMENT ON COLUMN products.is_kit IS 'true = produit assemblé: ses composantes (product_kit_components) sortent de l''inventaire à sa place';

-- 2. Table des composantes
CREATE TABLE IF NOT EXISTS product_kit_components (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

  kit_code TEXT NOT NULL,                          -- Code du produit assemblé (ex: 'PAN-PGF2701')
  component_code TEXT NOT NULL,                    -- Code d'une composante (ex: 'DISJ-20A')

  -- Quantité de la composante consommée PAR UNITÉ du kit
  quantity NUMERIC(12,4) NOT NULL DEFAULT 1 CHECK (quantity > 0),

  sort_order INTEGER NOT NULL DEFAULT 0,           -- Ordre d'affichage dans la fiche
  notes TEXT,                                      -- Note libre optionnelle

  user_id UUID REFERENCES auth.users(id),          -- Créateur (métadonnée, liste partagée TMT)
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

  CONSTRAINT product_kit_components_unique UNIQUE (kit_code, component_code),
  CONSTRAINT product_kit_components_not_self CHECK (kit_code <> component_code)
);

-- 3. Index
CREATE INDEX IF NOT EXISTS idx_product_kit_components_kit ON product_kit_components(kit_code);
CREATE INDEX IF NOT EXISTS idx_product_kit_components_component ON product_kit_components(component_code);
CREATE INDEX IF NOT EXISTS idx_products_is_kit ON products(is_kit) WHERE is_kit = true;

-- 4. RLS — liste partagée entre utilisateurs authentifiés (même modèle que product_associations)
ALTER TABLE product_kit_components ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Authenticated users can read product_kit_components" ON product_kit_components
  FOR SELECT USING (auth.uid() IS NOT NULL);

CREATE POLICY "Authenticated users can insert product_kit_components" ON product_kit_components
  FOR INSERT WITH CHECK (auth.uid() IS NOT NULL);

CREATE POLICY "Authenticated users can update product_kit_components" ON product_kit_components
  FOR UPDATE USING (auth.uid() IS NOT NULL);

CREATE POLICY "Authenticated users can delete product_kit_components" ON product_kit_components
  FOR DELETE USING (auth.uid() IS NOT NULL);

-- 5. Trigger updated_at
CREATE OR REPLACE FUNCTION set_product_kit_components_updated_at()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_product_kit_components_updated_at ON product_kit_components;
CREATE TRIGGER trg_product_kit_components_updated_at
  BEFORE UPDATE ON product_kit_components
  FOR EACH ROW EXECUTE FUNCTION set_product_kit_components_updated_at();

COMMENT ON TABLE product_kit_components IS 'Composantes des produits assemblés (kits): à la sortie de stock, le kit est remplacé par ses composantes (qté kit × qté par kit)';
