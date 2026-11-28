-- Catalogue produits: catégories à 2 niveaux + marques (2026-11-28)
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
  ('Contrôle moteur', 'controle-moteur', 10),
  ('Entraînements', 'entrainements', 20),
  ('Protection et distribution', 'protection', 30),
  ('Automatisation', 'automatisation', 40),
  ('Sécurité machine', 'securite-machine', 50),
  ('Opérateurs et signalisation', 'operateurs', 60),
  ('Capteurs', 'capteurs', 70),
  ('Mesure', 'mesure', 80),
  ('Alimentation et transformateurs', 'alimentation', 90),
  ('Boîtiers et accessoires', 'boitiers', 100),
  ('Câblage de panneau', 'cablage-panneau', 110),
  ('Connecteurs industriels', 'connecteurs', 120),
  ('Fils et câbles', 'fils-cables', 130),
  ('Installation électrique', 'installation', 140),
  ('Éclairage', 'eclairage', 150),
  ('Chauffage et ventilation', 'chauffage-ventilation', 160),
  ('Moteurs et mécanique', 'moteurs-mecanique', 170),
  ('Fluides', 'fluides', 180),
  ('Consommables et quincaillerie', 'consommables', 190),
  ('Services et frais', 'services', 200),
  ('À classer', 'a-classer', 210)
ON CONFLICT (slug) DO NOTHING;

-- Catégories de niveau 2
INSERT INTO product_categories (name, slug, sort_order, parent_id)
SELECT v.name, v.slug, v.sort_order, p.id
FROM (VALUES
  ('Contacteurs', 'controle-moteur/contacteurs', 10, 'controle-moteur'),
  ('Relais de surcharge', 'controle-moteur/surcharges', 20, 'controle-moteur'),
  ('Démarreurs manuels et protecteurs moteur', 'controle-moteur/protecteurs-moteur', 30, 'controle-moteur'),
  ('Démarreurs en boîtier', 'controle-moteur/demarreurs-boitier', 40, 'controle-moteur'),
  ('Démarreurs progressifs', 'controle-moteur/demarreurs-progressifs', 50, 'controle-moteur'),
  ('Accessoires (contacts auxiliaires, barres omnibus, bobines)', 'controle-moteur/accessoires', 60, 'controle-moteur'),
  ('Variateurs de fréquence', 'entrainements/vfd', 10, 'entrainements'),
  ('Inductances et filtres', 'entrainements/inductances', 20, 'entrainements'),
  ('Résistances de freinage', 'entrainements/freinage', 30, 'entrainements'),
  ('Entraînements CC', 'entrainements/dc', 40, 'entrainements'),
  ('Servos', 'entrainements/servos', 50, 'entrainements'),
  ('Fusibles', 'protection/fusibles', 10, 'protection'),
  ('Porte-fusibles', 'protection/porte-fusibles', 20, 'protection'),
  ('Disjoncteurs', 'protection/disjoncteurs', 30, 'protection'),
  ('Sectionneurs et interrupteurs de sécurité', 'protection/sectionneurs', 40, 'protection'),
  ('Panneaux de distribution', 'protection/panneaux', 50, 'protection'),
  ('Condensateurs et facteur de puissance', 'protection/facteur-puissance', 60, 'protection'),
  ('Automates et modules d''entrées/sorties', 'automatisation/plc', 10, 'automatisation'),
  ('Écrans opérateur (HMI)', 'automatisation/hmi', 20, 'automatisation'),
  ('Réseau et communication', 'automatisation/reseau', 30, 'automatisation'),
  ('Relais et bases', 'automatisation/relais', 40, 'automatisation'),
  ('Minuteries et compteurs', 'automatisation/minuteries', 50, 'automatisation'),
  ('Relais statiques', 'automatisation/relais-statiques', 60, 'automatisation'),
  ('Télécommandes radio', 'automatisation/telecommandes', 70, 'automatisation'),
  ('Relais de sécurité', 'securite-machine/relais-securite', 10, 'securite-machine'),
  ('Interrupteurs de porte', 'securite-machine/interrupteurs-porte', 20, 'securite-machine'),
  ('Arrêts d''urgence', 'securite-machine/arrets-urgence', 30, 'securite-machine'),
  ('Barrières, tapis et commandes bimanuelles', 'securite-machine/barrieres', 40, 'securite-machine'),
  ('Boutons et sélecteurs', 'operateurs/boutons', 10, 'operateurs'),
  ('Voyants', 'operateurs/voyants', 20, 'operateurs'),
  ('Blocs de contact et accessoires', 'operateurs/blocs-contact', 30, 'operateurs'),
  ('Boîtes à boutons', 'operateurs/boites-boutons', 40, 'operateurs'),
  ('Balises, sirènes et cloches', 'operateurs/signalisation', 50, 'operateurs'),
  ('Proximité', 'capteurs/proximite', 10, 'capteurs'),
  ('Photoélectriques et laser', 'capteurs/photoelectriques', 20, 'capteurs'),
  ('Température', 'capteurs/temperature', 30, 'capteurs'),
  ('Pression, niveau et débit', 'capteurs/pression-niveau', 40, 'capteurs'),
  ('Fin de course', 'capteurs/fin-de-course', 50, 'capteurs'),
  ('Câbles et connecteurs M8/M12', 'capteurs/cables-m12', 60, 'capteurs'),
  ('Ampèremètres, voltmètres et indicateurs', 'mesure/indicateurs', 10, 'mesure'),
  ('Transformateurs de courant', 'mesure/tc', 20, 'mesure'),
  ('Compteurs d''énergie', 'mesure/compteurs-energie', 30, 'mesure'),
  ('Alimentations CC', 'alimentation/alimentations-dc', 10, 'alimentation'),
  ('Transformateurs de contrôle', 'alimentation/transfos-controle', 20, 'alimentation'),
  ('Transformateurs de puissance', 'alimentation/transfos-puissance', 30, 'alimentation'),
  ('Boîtiers acier et inox', 'boitiers/acier', 10, 'boitiers'),
  ('Boîtiers polyester, ABS et aluminium', 'boitiers/polyester', 20, 'boitiers'),
  ('Plaques de montage (fonds de panneau)', 'boitiers/plaques', 30, 'boitiers'),
  ('Ventilation, filtres et chauffage de boîtier', 'boitiers/ventilation', 40, 'boitiers'),
  ('Boîtes de jonction et de répartition', 'boitiers/jonction', 50, 'boitiers'),
  ('Borniers', 'cablage-panneau/borniers', 10, 'cablage-panneau'),
  ('Rails DIN', 'cablage-panneau/rails-din', 20, 'cablage-panneau'),
  ('Goulottes', 'cablage-panneau/goulottes', 30, 'cablage-panneau'),
  ('Cosses, embouts et connecteurs de fils', 'cablage-panneau/cosses', 40, 'cablage-panneau'),
  ('Étiquettes et repérage', 'cablage-panneau/reperage', 50, 'cablage-panneau'),
  ('Gaine thermorétractable et attaches', 'cablage-panneau/gaines', 60, 'cablage-panneau'),
  ('Connecteurs multipôles (Harting, ILME)', 'connecteurs/multipoles', 10, 'connecteurs'),
  ('Fiches et prises', 'connecteurs/fiches-prises', 20, 'connecteurs'),
  ('Twist-lock', 'connecteurs/twist-lock', 30, 'connecteurs'),
  ('Fils', 'fils-cables/fils', 10, 'fils-cables'),
  ('Câbles de contrôle et cordons', 'fils-cables/cables', 20, 'fils-cables'),
  ('TECK et câbles armés', 'fils-cables/teck', 30, 'fils-cables'),
  ('Câbles réseau, téléphone et coaxial', 'fils-cables/reseau', 40, 'fils-cables'),
  ('Boîtes et couvercles', 'installation/boites', 10, 'installation'),
  ('Conduit EMT, rigide et flexible', 'installation/conduit', 20, 'installation'),
  ('Conduit et raccords PVC', 'installation/pvc', 30, 'installation'),
  ('Raccords et connecteurs de câble', 'installation/raccords', 40, 'installation'),
  ('Supports et attaches', 'installation/supports', 50, 'installation'),
  ('Mise à la terre et entrée électrique', 'installation/mise-a-la-terre', 60, 'installation'),
  ('Passe-fils', 'installation/passe-fils', 70, 'installation'),
  ('Prises, interrupteurs et plaques', 'installation/appareillage', 80, 'installation'),
  ('Luminaires', 'eclairage/luminaires', 10, 'eclairage'),
  ('Lampes et tubes', 'eclairage/lampes', 20, 'eclairage'),
  ('DEL (rubans, pilotes, contrôleurs)', 'eclairage/del', 30, 'eclairage'),
  ('Ballasts', 'eclairage/ballasts', 40, 'eclairage'),
  ('Chauffage et câbles chauffants', 'chauffage-ventilation/chauffage', 10, 'chauffage-ventilation'),
  ('Thermostats', 'chauffage-ventilation/thermostats', 20, 'chauffage-ventilation'),
  ('Ventilateurs', 'chauffage-ventilation/ventilateurs', 30, 'chauffage-ventilation'),
  ('Moteurs', 'moteurs-mecanique/moteurs', 10, 'moteurs-mecanique'),
  ('Réducteurs et motoréducteurs', 'moteurs-mecanique/reducteurs', 20, 'moteurs-mecanique'),
  ('Brosses et balais', 'moteurs-mecanique/brosses', 30, 'moteurs-mecanique'),
  ('Transmission (poulies, courroies, roulements)', 'moteurs-mecanique/transmission', 40, 'moteurs-mecanique'),
  ('Condensateurs de moteur', 'moteurs-mecanique/condensateurs', 50, 'moteurs-mecanique'),
  ('Pièces de machine', 'moteurs-mecanique/pieces-machine', 60, 'moteurs-mecanique'),
  ('Hydraulique', 'fluides/hydraulique', 10, 'fluides'),
  ('Pneumatique', 'fluides/pneumatique', 20, 'fluides'),
  ('Raccords, valves et plomberie', 'fluides/raccords', 30, 'fluides'),
  ('Visserie', 'consommables/visserie', 10, 'consommables'),
  ('Acier', 'consommables/acier', 20, 'consommables'),
  ('Lubrifiants, peinture et produits', 'consommables/lubrifiants', 30, 'consommables'),
  ('Outils et abrasifs', 'consommables/outils', 40, 'consommables'),
  ('Batteries et piles', 'consommables/batteries', 50, 'consommables'),
  ('Tourets', 'consommables/tourets', 60, 'consommables'),
  ('Main-d''œuvre', 'services/main-oeuvre', 10, 'services'),
  ('Déplacement', 'services/deplacement', 20, 'services'),
  ('Transport et frais', 'services/transport', 30, 'services'),
  ('Projets et automatisation', 'services/projets', 40, 'services'),
  ('Lignes de texte', 'services/messages', 50, 'services')
) AS v(name, slug, sort_order, parent_slug)
JOIN product_categories p ON p.slug = v.parent_slug
ON CONFLICT (slug) DO NOTHING;

-- Marques de départ
INSERT INTO manufacturers (name) VALUES
  ('ABB'),
  ('ASO Safety'),
  ('Accuenergy'),
  ('Allen-Bradley'),
  ('Auer Signal'),
  ('AutomationDirect'),
  ('Baldor'),
  ('Banner'),
  ('Baumer'),
  ('Bomag'),
  ('Brady'),
  ('Crydom'),
  ('Eaton'),
  ('Edwards'),
  ('Energizer'),
  ('Festo'),
  ('Fife'),
  ('General Electric'),
  ('Hammond'),
  ('Harting'),
  ('Honeywell'),
  ('Hubbell'),
  ('ILME'),
  ('LS Electric'),
  ('Leeson'),
  ('Lenze'),
  ('Leviton'),
  ('Mallory'),
  ('Mean Well'),
  ('Mitsubishi'),
  ('Omron'),
  ('Phoenix Contact'),
  ('Polaris'),
  ('Rittal'),
  ('SMC'),
  ('Scepter (IPEX)'),
  ('Schneider Electric'),
  ('Senva'),
  ('Sick'),
  ('Siemens'),
  ('Sprecher+Schuh'),
  ('Square D'),
  ('Sumitomo'),
  ('Wago'),
  ('Weidmuller'),
  ('Yaskawa')
ON CONFLICT (name) DO NOTHING;

