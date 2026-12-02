-- ============================================
-- Panneau virtuel — boîtier à 2 portes
-- Date: 2026-12-02
-- Description: `door_count` = nombre de portes du boîtier (1 ou 2). À 2 portes,
--              l'éditeur affiche la séparation des portes au centre (verticale
--              quand le boîtier est debout, horizontale s'il est couché), sur le
--              fond et sur la porte. Une pièce de porte à cheval sur la séparation
--              est signalée comme un conflit. Additif: aucune colonne existante
--              n'est modifiée; les dispositions existantes restent à 1 porte.
-- ============================================

ALTER TABLE panel_layouts
  ADD COLUMN IF NOT EXISTS door_count SMALLINT NOT NULL DEFAULT 1 CHECK (door_count IN (1, 2));

COMMENT ON COLUMN panel_layouts.door_count IS 'Nombre de portes du boîtier (1 ou 2). À 2 portes: séparation au centre';
