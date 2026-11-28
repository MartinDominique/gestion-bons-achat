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
import { UNCLASSIFIED } from '../lib/catalog/taxonomy.js';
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

if (import.meta.url === `file://${process.argv[1]}`) {
  const tail = process.argv[2] || 'SELECT category, confidence, count(*) FROM classed GROUP BY 1, 2 ORDER BY 1, 2';
  console.log(`WITH ${classedCte()}\n${tail};`);
}
