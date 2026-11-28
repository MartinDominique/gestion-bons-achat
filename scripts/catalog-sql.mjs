/**
 * @file scripts/catalog-sql.mjs
 * @description Génère le SQL qui applique dans la base le MÊME classement que
 *              lib/catalog/classify.js (catégorie + marque), à partir de lib/catalog/rules.js.
 *              Usage: node scripts/catalog-sql.mjs  → imprime une requête SELECT
 *              (CTE « classed ») à coller dans un rapport ou une migration.
 * @version 1.0.0
 * @date 2026-11-28
 * @changelog
 *   1.0.0 - Version initiale
 */
import { UNCLASSIFIED, flattenTaxonomy } from '../lib/catalog/taxonomy.js';
import {
  KEYWORD_RULES, GROUP_DEFAULTS,
  BRAND_KEYWORDS, BRAND_PREFIXES, AMBIGUOUS_CODE,
} from '../lib/catalog/rules.js';

const q = (s) => `'${String(s).replace(/'/g, "''")}'`;
// JavaScript \b → PostgreSQL \y ; \d et \w existent des deux côtés
const pg = (pattern) => q(pattern.replace(/\\b/g, '\\y'));
const values = (rules) => rules.map(([v, p], i) => `    (${i + 1}, ${q(v)}, ${pg(p)})`).join(',\n');

const ACCENTS_FROM = 'ÀÂÄÇÉÈÊËÎÏÔÖÙÛÜàâäçéèêëîïôöùûü';
const ACCENTS_TO = 'AAACEEEEIIOOUUUaaaceeeeiioouuu';

// Première règle (ord le plus petit) qui correspond à chaque produit.
// LATERAL force « une expression → toutes les lignes »: PostgreSQL ne garde en cache
// que 32 expressions compilées, donc un CASE de 100 expressions par ligne est très lent
// (plus de 60 s contre quelques secondes). OFFSET 0 empêche le planificateur d'aplatir
// la sous-requête et d'inverser la boucle.
const firstMatch = (name, rulesName, column, extraWhere = '') => `${name} AS (
  SELECT DISTINCT ON (m.product_id) m.product_id, r.val
  FROM ${rulesName} r
  CROSS JOIN LATERAL (SELECT b.product_id FROM base b WHERE b.${column} ~ r.re${extraWhere} OFFSET 0) m
  ORDER BY m.product_id, r.ord
)`;

export function classedCte(table = 'products') {
  const groups = Object.entries(GROUP_DEFAULTS).map(([g, c]) => `    (${q(g)}, ${q(c)})`).join(',\n');
  return `base AS MATERIALIZED (
  SELECT product_id,
         description,
         btrim(coalesce(product_group, '')) AS grp,
         upper(translate(coalesce(description, ''), ${q(ACCENTS_FROM)}, ${q(ACCENTS_TO)})) AS d,
         regexp_replace(upper(translate(product_id, ${q(ACCENTS_FROM)}, ${q(ACCENTS_TO)})), '\\s+', '', 'g') AS sku
  FROM ${table}
),
kw_rules(ord, val, re) AS (VALUES
${values(KEYWORD_RULES)}
),
bt_rules(ord, val, re) AS (VALUES
${values(BRAND_KEYWORDS)}
),
bc_rules(ord, val, re) AS (VALUES
${values(BRAND_PREFIXES)}
),
gd(grp, val) AS (VALUES
${groups}
),
${firstMatch('kw', 'kw_rules', 'd')},
${firstMatch('bt', 'bt_rules', 'd')},
${firstMatch('bc', 'bc_rules', 'sku', ` AND b.sku !~ ${pg(AMBIGUOUS_CODE)}`)},
classed AS MATERIALIZED (
  SELECT b.product_id, b.description, b.grp,
    CASE
      WHEN kw.val IS NOT NULL THEN kw.val
      WHEN gd.val IS NOT NULL THEN gd.val
      ELSE ${q(UNCLASSIFIED)} END AS category,
    CASE
      WHEN kw.val IS NOT NULL AND gd.val IS NOT NULL AND split_part(kw.val, '/', 1) = split_part(gd.val, '/', 1) THEN 'high'
      WHEN kw.val IS NOT NULL AND gd.val IS NOT NULL THEN 'low'
      WHEN kw.val IS NOT NULL OR gd.val IS NOT NULL THEN 'medium'
      ELSE 'none' END AS confidence,
    kw.val AS keyword_category,
    gd.val AS group_category,
    coalesce(bt.val, bc.val) AS manufacturer,
    CASE WHEN bt.val IS NOT NULL THEN 'high' WHEN bc.val IS NOT NULL THEN 'medium' ELSE 'none' END AS brand_confidence
  FROM base b
  LEFT JOIN kw ON kw.product_id = b.product_id
  LEFT JOIN bt ON bt.product_id = b.product_id
  LEFT JOIN bc ON bc.product_id = b.product_id
  LEFT JOIN gd ON gd.grp = b.grp
)`;
}

// ---------------------------------------------------------------------------
// Migrations
// ---------------------------------------------------------------------------
const brandNames = () => [...new Set([...BRAND_KEYWORDS, ...BRAND_PREFIXES].map(([name]) => name))].sort();

/** Tables, colonnes, RLS et listes de départ (catégories + marques). */
export function schemaMigration() {
  const cats = flattenTaxonomy();
  const tops = cats.filter((c) => !c.parent);
  const subs = cats.filter((c) => c.parent);
  return `-- Catalogue produits: catégories à 2 niveaux + marques (2026-11-28)
-- Généré par scripts/catalog-sql.mjs à partir de lib/catalog/taxonomy.js et rules.js.
-- Additif: aucune colonne existante n'est modifiée ni supprimée (product_group reste tel quel).

CREATE TABLE IF NOT EXISTS product_categories (
  id          integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  parent_id   integer REFERENCES product_categories(id) ON DELETE RESTRICT,
  name        text NOT NULL,
  slug        text NOT NULL UNIQUE,
  sort_order  integer NOT NULL DEFAULT 0,
  active      boolean NOT NULL DEFAULT true,
  created_at  timestamptz NOT NULL DEFAULT now(),
  updated_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_product_categories_parent ON product_categories(parent_id);

CREATE TABLE IF NOT EXISTS manufacturers (
  id          integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  name        text NOT NULL UNIQUE,
  aliases     text[] NOT NULL DEFAULT '{}',
  active      boolean NOT NULL DEFAULT true,
  created_at  timestamptz NOT NULL DEFAULT now(),
  updated_at  timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE product_categories ENABLE ROW LEVEL SECURITY;
ALTER TABLE manufacturers ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Authenticated users on product_categories" ON product_categories;
CREATE POLICY "Authenticated users on product_categories" ON product_categories
  FOR ALL USING (auth.role() = 'authenticated') WITH CHECK (auth.role() = 'authenticated');
DROP POLICY IF EXISTS "Authenticated users on manufacturers" ON manufacturers;
CREATE POLICY "Authenticated users on manufacturers" ON manufacturers
  FOR ALL USING (auth.role() = 'authenticated') WITH CHECK (auth.role() = 'authenticated');

ALTER TABLE products
  ADD COLUMN IF NOT EXISTS category_id integer REFERENCES product_categories(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS manufacturer_id integer REFERENCES manufacturers(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS category_status text NOT NULL DEFAULT 'a_valider',
  ADD COLUMN IF NOT EXISTS category_suggestion_id integer REFERENCES product_categories(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS category_alt_id integer REFERENCES product_categories(id) ON DELETE SET NULL;
ALTER TABLE products DROP CONSTRAINT IF EXISTS products_category_status_check;
ALTER TABLE products ADD CONSTRAINT products_category_status_check
  CHECK (category_status IN ('auto', 'a_valider', 'manuel'));
CREATE INDEX IF NOT EXISTS idx_products_category ON products(category_id);
CREATE INDEX IF NOT EXISTS idx_products_manufacturer ON products(manufacturer_id);
CREATE INDEX IF NOT EXISTS idx_products_category_status ON products(category_status);

COMMENT ON COLUMN products.product_group IS 'Ancien groupe Acomba (historique). La classification courante est category_id.';
COMMENT ON COLUMN products.category_status IS 'auto = classé par les règles; a_valider = à classer / à confirmer; manuel = choisi par un utilisateur';
COMMENT ON COLUMN products.category_suggestion_id IS 'Suggestion par mot-clé de la description (produits à valider)';
COMMENT ON COLUMN products.category_alt_id IS 'Suggestion selon l''ancien groupe, quand elle contredit le mot-clé';

-- Catégories de niveau 1
INSERT INTO product_categories (name, slug, sort_order) VALUES
${tops.map((c) => `  (${q(c.name)}, ${q(c.slug)}, ${c.sort_order})`).join(',\n')}
ON CONFLICT (slug) DO NOTHING;

-- Catégories de niveau 2
INSERT INTO product_categories (name, slug, sort_order, parent_id)
SELECT v.name, v.slug, v.sort_order, p.id
FROM (VALUES
${subs.map((c) => `  (${q(c.name)}, ${q(c.slug)}, ${c.sort_order}, ${q(c.parent)})`).join(',\n')}
) AS v(name, slug, sort_order, parent_slug)
JOIN product_categories p ON p.slug = v.parent_slug
ON CONFLICT (slug) DO NOTHING;

-- Marques de départ
INSERT INTO manufacturers (name) VALUES
${brandNames().map((n) => `  (${q(n)})`).join(',\n')}
ON CONFLICT (name) DO NOTHING;
`;
}

/** Remplissage initial: catégorie, suggestions et marque de chaque produit. */
export function classifyMigration() {
  return `-- Catalogue produits: classement initial (2026-11-28)
-- Ne touche que les produits jamais classés à la main (category_status <> 'manuel').
WITH ${classedCte()}
UPDATE products p SET
  category_id = CASE WHEN c.confidence IN ('high', 'medium') THEN cat.id ELSE todo.id END,
  category_status = CASE WHEN c.confidence IN ('high', 'medium') THEN 'auto' ELSE 'a_valider' END,
  category_suggestion_id = CASE WHEN c.confidence = 'low' THEN kwc.id ELSE NULL END,
  category_alt_id = CASE WHEN c.confidence = 'low' THEN gdc.id ELSE NULL END,
  manufacturer_id = coalesce(p.manufacturer_id, m.id)
FROM classed c
JOIN product_categories todo ON todo.slug = ${q(UNCLASSIFIED)}
LEFT JOIN product_categories cat ON cat.slug = c.category
LEFT JOIN product_categories kwc ON kwc.slug = c.keyword_category
LEFT JOIN product_categories gdc ON gdc.slug = c.group_category
LEFT JOIN manufacturers m ON m.name = c.manufacturer
WHERE p.product_id = c.product_id AND p.category_status <> 'manuel';
`;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const arg = process.argv[2];
  if (arg === '--schema') console.log(schemaMigration());
  else if (arg === '--classify') console.log(classifyMigration());
  else {
    const tail = arg || 'SELECT category, confidence, count(*) FROM classed GROUP BY 1, 2 ORDER BY 1, 2';
    console.log(`WITH ${classedCte()}\n${tail};`);
  }
}
