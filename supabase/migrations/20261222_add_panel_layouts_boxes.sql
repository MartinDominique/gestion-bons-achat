-- ============================================
-- Panneau virtuel — plusieurs boîtiers par disposition
-- Date: 2026-12-22
-- Description: `boxes` = boîtiers SUPPLÉMENTAIRES de la disposition (panneau HMI, deuxième
--              panneau jumelé…), dessinés côte à côte avec le premier. Le premier boîtier
--              reste décrit par les colonnes existantes (enclosure_code, orientation,
--              hinge_side, door_count, plate_width_mm, plate_height_mm, door_rear_depth_mm):
--              une disposition existante = un seul boîtier, rien à migrer.
--              Chaque entrée: { id, label, enclosure_code, orientation, hinge_side, door_count,
--              plate_width_mm, plate_height_mm, door_rear_depth_mm, gap_mm } (gap_mm = écart
--              avec le boîtier à sa gauche, 0 = jumelés). Une pièce de `items` porte `box`
--              (id du boîtier); absent = premier boîtier. Ses x / y restent dans le repère de
--              SON boîtier. Lecture / écriture: lib/panel/boxes.ts.
-- ============================================

ALTER TABLE panel_layouts
  ADD COLUMN IF NOT EXISTS boxes JSONB NOT NULL DEFAULT '[]'::jsonb;

COMMENT ON COLUMN panel_layouts.boxes IS 'Boîtiers supplémentaires de la disposition (le premier est dans les colonnes). Tableau: { id, label, enclosure_code, orientation, hinge_side, door_count, plate_width_mm, plate_height_mm, door_rear_depth_mm, gap_mm }. items[].box renvoie à id.';
