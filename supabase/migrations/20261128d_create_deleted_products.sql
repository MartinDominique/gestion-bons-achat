-- Corbeille des produits supprimés en lot (Inventaire → « À classer » → « Supprimer la sélection »).
-- Chaque fiche supprimée y est copiée en entier avant d'être retirée de products:
-- une suppression faite par erreur peut être remise en place.
-- Appliquée le 2026-11-28 via le MCP Supabase.
CREATE TABLE IF NOT EXISTS deleted_products (
  id          bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  product_id  text NOT NULL,
  description text,
  data        jsonb NOT NULL,
  reason      text,
  deleted_by  text,
  created_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_deleted_products_code ON deleted_products(product_id);

ALTER TABLE deleted_products ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Authenticated users on deleted_products" ON deleted_products;
CREATE POLICY "Authenticated users on deleted_products" ON deleted_products
  FOR ALL USING (auth.role() = 'authenticated') WITH CHECK (auth.role() = 'authenticated');

-- Remettre un produit supprimé par erreur (exemple):
--   INSERT INTO products SELECT * FROM jsonb_populate_record(NULL::products,
--     (SELECT data FROM deleted_products WHERE product_id = 'CODE' ORDER BY id DESC LIMIT 1));
