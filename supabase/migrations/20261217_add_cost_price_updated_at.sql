-- Date de la dernière mise à jour du COÛTANT (séparée de price_updated_at, qui bouge aussi
-- quand seul le vendant change). Écrite par lib/utils/priceShift.js dès que cost_price change.
-- Affichée (écran seulement, jamais client) dans la Soumission et l'éditeur de facture: « 26/12 ▲ ».
-- Additive, relançable.

ALTER TABLE products ADD COLUMN IF NOT EXISTS cost_price_updated_at TIMESTAMPTZ;

COMMENT ON COLUMN products.cost_price_updated_at IS
  'Date du dernier changement du coûtant (cost_price). Distinct de price_updated_at (coûtant OU vendant).';

-- Remplissage initial (approximation): quand le coûtant actuel diffère du précédent, le dernier
-- changement de prix enregistré a vraisemblablement porté sur le coûtant.
UPDATE products
SET cost_price_updated_at = price_updated_at
WHERE cost_price_updated_at IS NULL
  AND price_updated_at IS NOT NULL
  AND cost_price_1st IS NOT NULL
  AND cost_price IS DISTINCT FROM cost_price_1st;
