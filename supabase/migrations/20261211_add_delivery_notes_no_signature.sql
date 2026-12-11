-- Migration: BL expédié sans signature du client (colis / pochette « bordereau d'expédition »)
-- Date: 2026-12-11
--
-- Quelques fois par mois, un BL part dans une boîte de livraison sans que le client soit
-- présent pour signer. La case « Expédition sans signature » du formulaire BL finalise le
-- BL (sortie de stock, suivi BA, backorder, courriel) sans signature et imprime le
-- bordereau pliable (en-tête + adresse de livraison visibles une fois plié en 3 puis en 2).
--
-- Additive, sans effet sur les BL existants (false par défaut).

ALTER TABLE delivery_notes
  ADD COLUMN IF NOT EXISTS no_signature BOOLEAN NOT NULL DEFAULT false;

COMMENT ON COLUMN delivery_notes.no_signature IS
  'true = BL finalisé et expédié sans signature du client (colis). Le PDF prend la mise en page « bordereau pliable » et remplace la zone de signature par la mention « Expédié sans signature ».';
