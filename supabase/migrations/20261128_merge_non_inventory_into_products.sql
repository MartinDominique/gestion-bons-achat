-- ============================================================================
-- Fusion de non_inventory_items dans products (un seul type de produit)
-- Date: 2026-11-28
--
-- Ce que fait ce script (additif, relançable sans effet en double):
--   1. products.legacy_non_inventory_id : trace de l'ancienne fiche (id de
--      non_inventory_items) sur chaque produit copié. Sert au retour en arrière.
--   2. Codes présents dans LES DEUX tables (27 au 2026-11-28) : la fiche de
--      `products` fait foi (prix, description). Seul le stock de l'ancienne
--      fiche non-inventaire est additionné, avec un mouvement d'inventaire
--      (L7PA004U-AD : -2 + 1 = -1 ; USCC3 : -1 + 1 = 0 ; les 25 autres ont 0).
--   3. Tous les autres items non-inventaire sont copiés dans `products` avec
--      is_non_inventory = true (« Commande spéciale »), code INCHANGÉ au
--      caractère près (y compris les 6 codes qui ont une espace en trop).
--      Codes en double dans non_inventory_items (AVR15A x7, REV4LED12AVKWHT x2,
--      fiches identiques à 0 $) : une seule fiche, la plus ancienne.
--   4. RLS de non_inventory_items : la policy ouverte à tous (USING true, même
--      sans connexion) est remplacée par « utilisateurs connectés », comme products.
--
-- Ce que le script NE fait PAS :
--   - Il ne supprime rien : non_inventory_items reste intacte (filet de sécurité)
--     et reste dans le backup quotidien.
--   - Il ne modifie aucun code produit ni aucun document (BT, BL, BA, AF,
--     soumissions, factures, mouvements, liens « As », fiches Panneau virtuel).
--
-- ORDRE DE DÉPLOIEMENT : exécuter ce script, PUIS déployer le code (fusion de la
-- PR) dans les minutes qui suivent. Entre les deux, l'ancien code affiche les
-- items copiés en double dans les recherches (cosmétique).
-- ============================================================================

-- 1. Trace de l'ancienne fiche ------------------------------------------------
ALTER TABLE products ADD COLUMN IF NOT EXISTS legacy_non_inventory_id bigint;

COMMENT ON COLUMN products.legacy_non_inventory_id IS
  'id de l''ancienne fiche non_inventory_items copiée ici lors de la fusion du 2026-11-28 (NULL = produit d''origine)';

COMMENT ON COLUMN products.is_non_inventory IS
  'Tenu en stock oui/non: false = tenu en stock, true = commande spéciale (ancien item non-inventaire). Étiquette seulement: le stock est suivi pareil dans les deux cas.';

-- 2. Doublons de code (products + non_inventory_items) : additionner le stock ---
WITH todo AS (
  SELECT p.product_id,
         p.description,
         p.product_group,
         COALESCE(p.unit, 'UN')      AS unit,
         COALESCE(p.cost_price, 0)   AS cost_price,
         SUM(n.stock_qty)::numeric   AS qty
  FROM non_inventory_items n
  JOIN products p ON p.product_id = n.product_id
  WHERE p.legacy_non_inventory_id IS NULL            -- pas une fiche copiée par ce script
    AND NOT EXISTS (                                 -- pas déjà fait (script relancé)
      SELECT 1 FROM inventory_movements m
      WHERE m.product_id = p.product_id
        AND m.reference_number = 'FUSION-NON-INVENTAIRE'
    )
  GROUP BY p.product_id, p.description, p.product_group, p.unit, p.cost_price
  HAVING SUM(COALESCE(n.stock_qty, 0)) <> 0
),
upd AS (
  UPDATE products p
  SET stock_qty = COALESCE(p.stock_qty, 0) + t.qty
  FROM todo t
  WHERE p.product_id = t.product_id
  RETURNING p.product_id
)
INSERT INTO inventory_movements (
  product_id, product_description, product_group, unit,
  movement_type, quantity, unit_cost, total_cost,
  reference_type, reference_number, notes, created_by
)
SELECT t.product_id, t.description, t.product_group, t.unit,
       CASE WHEN t.qty > 0 THEN 'IN' ELSE 'OUT' END,
       ABS(t.qty), t.cost_price, ROUND(ABS(t.qty) * t.cost_price, 2),
       'manual_edit', 'FUSION-NON-INVENTAIRE',
       'Fusion des items non-inventaire (2026-11-28): stock de l''ancienne fiche non-inventaire additionné',
       'migration'
FROM todo t
JOIN upd u ON u.product_id = t.product_id;

-- 3. Copier les items non-inventaire absents de products ----------------------
INSERT INTO products (
  product_id, description, product_group, unit,
  selling_price, cost_price, stock_qty, is_non_inventory,
  cost_price_1st, cost_price_2nd, cost_price_3rd,
  selling_price_1st, selling_price_2nd, selling_price_3rd,
  supplier,
  price_updated_at, price_updated_at_1st, price_updated_at_2nd, price_updated_at_3rd,
  purchase_currency, cost_price_usd, fx_rate_used, fx_fee_percent_used, fx_converted_at,
  legacy_non_inventory_id
)
SELECT DISTINCT ON (n.product_id)
  n.product_id, COALESCE(n.description, ''), n.product_group, COALESCE(n.unit, 'UN'),
  COALESCE(n.selling_price, 0), COALESCE(n.cost_price, 0),
  -- même code en double dans non_inventory_items: stock total de ses fiches
  (SELECT COALESCE(SUM(x.stock_qty), 0) FROM non_inventory_items x WHERE x.product_id = n.product_id),
  true,
  n.cost_price_1st, n.cost_price_2nd, n.cost_price_3rd,
  n.selling_price_1st, n.selling_price_2nd, n.selling_price_3rd,
  n.supplier,
  n.price_updated_at, n.price_updated_at_1st, n.price_updated_at_2nd, n.price_updated_at_3rd,
  COALESCE(n.purchase_currency, 'CAD'), n.cost_price_usd, n.fx_rate_used, n.fx_fee_percent_used, n.fx_converted_at,
  n.id
FROM non_inventory_items n
WHERE NOT EXISTS (SELECT 1 FROM products p WHERE p.product_id = n.product_id)
ORDER BY n.product_id, n.id;

-- 4. RLS de l'ancienne table : plus d'accès sans connexion ---------------------
DROP POLICY IF EXISTS "Allow all operations on non_inventory_items" ON non_inventory_items;
DROP POLICY IF EXISTS "Authenticated users on non_inventory_items" ON non_inventory_items;
CREATE POLICY "Authenticated users on non_inventory_items" ON non_inventory_items
  FOR ALL
  USING (auth.role() = 'authenticated')
  WITH CHECK (auth.role() = 'authenticated');

-- 5. (ajout, même jour) Ancien groupe « Non-Inventaire » des fiches copiées → « Divers »
--    Le mot apparaissait encore en pastille grise (c'est product_group). L'information
--    n'est pas perdue: is_non_inventory = true, et la valeur d'origine reste dans
--    non_inventory_items (via legacy_non_inventory_id). 210 fiches. Appliqué le 2026-11-28.
UPDATE products SET product_group = 'Divers'
WHERE product_group = 'Non-Inventaire' AND legacy_non_inventory_id IS NOT NULL;
--    Retour en arrière:
--      UPDATE products p SET product_group = n.product_group
--      FROM non_inventory_items n WHERE n.id = p.legacy_non_inventory_id;

-- ============================================================================
-- VÉRIFICATIONS (à exécuter après)
-- ============================================================================
-- a) Tous les codes non-inventaire existent dans products  → doit retourner 0 ligne
--    SELECT n.product_id FROM non_inventory_items n
--    LEFT JOIN products p ON p.product_id = n.product_id WHERE p.product_id IS NULL;
-- b) Nombre de fiches copiées (attendu au 2026-11-28 : 329 − 27 doublons − 7 fiches en trop = 295)
--    SELECT count(*) FROM products WHERE legacy_non_inventory_id IS NOT NULL;
-- c) Stock des 2 doublons ajustés (attendu : L7PA004U-AD = -1, USCC3 = 0)
--    SELECT product_id, stock_qty FROM products WHERE product_id IN ('L7PA004U-AD', 'USCC3');

-- ============================================================================
-- RETOUR EN ARRIÈRE (tant que non_inventory_items existe)
-- ============================================================================
-- 1) Redéployer la version précédente du code (revert de la PR).
-- 2) Annuler les deux ajustements de stock :
--      UPDATE products p
--      SET stock_qty = p.stock_qty - (CASE WHEN m.movement_type = 'IN' THEN m.quantity ELSE -m.quantity END)
--      FROM inventory_movements m
--      WHERE m.reference_number = 'FUSION-NON-INVENTAIRE' AND m.product_id = p.product_id;
--      DELETE FROM inventory_movements WHERE reference_number = 'FUSION-NON-INVENTAIRE';
-- 3) Retirer les fiches copiées :
--      DELETE FROM products WHERE legacy_non_inventory_id IS NOT NULL;
--      ALTER TABLE products DROP COLUMN legacy_non_inventory_id;
-- 4) (facultatif) Rouvrir l'ancienne policy :
--      DROP POLICY "Authenticated users on non_inventory_items" ON non_inventory_items;
--      CREATE POLICY "Allow all operations on non_inventory_items" ON non_inventory_items
--        FOR ALL USING (true) WITH CHECK (true);
-- Attention : les changements faits APRÈS la fusion sur les fiches copiées (prix, stock,
-- nouveaux produits créés depuis un BT/BL/AF/soumission) vivent seulement dans products.
-- Un retour en arrière tardif les perdrait : à faire dans les premiers jours seulement.
