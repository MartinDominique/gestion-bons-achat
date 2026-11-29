-- ============================================================================
-- Catalogue produits: catégorie « Composantes électroniques » (2026-11-29)
-- Demande de Martin: les pièces d'électronique achetées chez Newark / Allied /
-- Digi-Key n'avaient pas de catégorie. Mêmes règles que lib/catalog/rules.js v1.1.0.
-- Additif et relançable. Ne touche que des produits encore « à classer »
-- (jamais un produit classé à la main, ni un produit déjà classé par les règles).
-- ============================================================================

-- 1. Place dans la liste (entre « Fluides » et « Consommables »)
UPDATE product_categories SET sort_order = 200 WHERE slug = 'consommables';
UPDATE product_categories SET sort_order = 210 WHERE slug = 'services';
UPDATE product_categories SET sort_order = 220 WHERE slug = 'a-classer';

-- 2. Catégorie + 3 sous-catégories (noms modifiables dans Paramètres)
INSERT INTO product_categories (name, slug, sort_order)
VALUES ('Composantes électroniques', 'electronique', 190)
ON CONFLICT (slug) DO NOTHING;

INSERT INTO product_categories (name, slug, sort_order, parent_id)
SELECT v.name, v.slug, v.sort_order, p.id
FROM (VALUES
  ('Composantes passives (résistances, condensateurs, potentiomètres)', 'electronique/passives', 10),
  ('Semi-conducteurs (diodes, redresseurs, transistors, triacs)', 'electronique/semi-conducteurs', 20),
  ('Circuits imprimés et divers', 'electronique/divers', 30)
) AS v(name, slug, sort_order)
JOIN product_categories p ON p.slug = 'electronique'
ON CONFLICT (slug) DO NOTHING;

-- 3. Produits « à classer » sans aucune suggestion dont la description nomme une pièce d'électronique
WITH b AS (
  SELECT p.product_id,
         upper(translate(coalesce(p.description, ''), 'ÀÂÄÇÉÈÊËÎÏÔÖÙÛÜàâäçéèêëîïôöùûü', 'AAACEEEEIIOOUUUaaaceeeeiioouuu')) AS d
  FROM products p
  JOIN product_categories c ON c.id = p.category_id
  WHERE p.category_status = 'a_valider' AND c.slug = 'a-classer' AND p.category_suggestion_id IS NULL
),
m AS (
  SELECT product_id,
    CASE
      WHEN d ~ '\yDIODE|\yZENER|RECTIFIER|REDRESSEUR|TRANSISTOR|MOSFET|\yTRIAC|\ySCR\y|THYRISTOR|\yIGBT|OPTO.?COUP' THEN 'electronique/semi-conducteurs'
      WHEN d ~ 'WIRE?W+OUND|\yRESISTOR|\yRESISTANCE\y.*OHM|POTENSIOMETRE|RHEOSTAT|TRIMMER|VARISTOR|THERMISTOR|\yFERRITE' THEN 'electronique/passives'
      WHEN d ~ 'CIRCUIT IMPRIME|HEAT ?SINK|DISSIPATEUR' THEN 'electronique/divers'
    END AS slug
  FROM b
)
UPDATE products p
SET category_id = c.id, category_status = 'auto', category_alt_id = NULL
FROM m JOIN product_categories c ON c.slug = m.slug
WHERE p.product_id = m.product_id;

-- Retour en arrière:
--   UPDATE products SET category_id = (SELECT id FROM product_categories WHERE slug = 'a-classer'),
--          category_status = 'a_valider'
--   WHERE category_status = 'auto'
--     AND category_id IN (SELECT id FROM product_categories WHERE slug LIKE 'electronique/%');
--   DELETE FROM product_categories WHERE slug LIKE 'electronique/%';
--   DELETE FROM product_categories WHERE slug = 'electronique';
