/**
 * @file lib/catalog/taxonomy.js
 * @description Catégories de produits à 2 niveaux (proposition de départ, 2026-11-28).
 *              Source unique: sert à remplir la table product_categories et aux
 *              suggestions automatiques (lib/catalog/classify.js).
 *              - Un slug de niveau 2 = « niveau1/niveau2 »
 *              - L'ordre du tableau = l'ordre d'affichage (sort_order)
 * @version 1.1.0
 * @date 2026-11-29
 * @changelog
 *   1.1.0 - Catégorie « Composantes électroniques » (pièces Newark / Allied / Digi-Key)
 *   1.0.0 - Version initiale (à valider par Martin avant toute migration)
 */

export const UNCLASSIFIED = 'a-classer';

export const TAXONOMY = [
  { slug: 'controle-moteur', name: 'Contrôle moteur', children: [
    ['contacteurs', 'Contacteurs'],
    ['surcharges', 'Relais de surcharge'],
    ['protecteurs-moteur', 'Démarreurs manuels et protecteurs moteur'],
    ['demarreurs-boitier', 'Démarreurs en boîtier'],
    ['demarreurs-progressifs', 'Démarreurs progressifs'],
    ['accessoires', 'Accessoires (contacts auxiliaires, barres omnibus, bobines)'],
  ] },
  { slug: 'entrainements', name: 'Entraînements', children: [
    ['vfd', 'Variateurs de fréquence'],
    ['inductances', 'Inductances et filtres'],
    ['freinage', 'Résistances de freinage'],
    ['dc', 'Entraînements CC'],
    ['servos', 'Servos'],
  ] },
  { slug: 'protection', name: 'Protection et distribution', children: [
    ['fusibles', 'Fusibles'],
    ['porte-fusibles', 'Porte-fusibles'],
    ['disjoncteurs', 'Disjoncteurs'],
    ['sectionneurs', 'Sectionneurs et interrupteurs de sécurité'],
    ['panneaux', 'Panneaux de distribution'],
    ['facteur-puissance', 'Condensateurs et facteur de puissance'],
  ] },
  { slug: 'automatisation', name: 'Automatisation', children: [
    ['plc', 'Automates et modules d\'entrées/sorties'],
    ['hmi', 'Écrans opérateur (HMI)'],
    ['reseau', 'Réseau et communication'],
    ['relais', 'Relais et bases'],
    ['minuteries', 'Minuteries et compteurs'],
    ['relais-statiques', 'Relais statiques'],
    ['telecommandes', 'Télécommandes radio'],
  ] },
  { slug: 'securite-machine', name: 'Sécurité machine', children: [
    ['relais-securite', 'Relais de sécurité'],
    ['interrupteurs-porte', 'Interrupteurs de porte'],
    ['arrets-urgence', 'Arrêts d\'urgence'],
    ['barrieres', 'Barrières, tapis et commandes bimanuelles'],
  ] },
  { slug: 'operateurs', name: 'Opérateurs et signalisation', children: [
    ['boutons', 'Boutons et sélecteurs'],
    ['voyants', 'Voyants'],
    ['blocs-contact', 'Blocs de contact et accessoires'],
    ['boites-boutons', 'Boîtes à boutons'],
    ['signalisation', 'Balises, sirènes et cloches'],
  ] },
  { slug: 'capteurs', name: 'Capteurs', children: [
    ['proximite', 'Proximité'],
    ['photoelectriques', 'Photoélectriques et laser'],
    ['temperature', 'Température'],
    ['pression-niveau', 'Pression, niveau et débit'],
    ['fin-de-course', 'Fin de course'],
    ['cables-m12', 'Câbles et connecteurs M8/M12'],
  ] },
  { slug: 'mesure', name: 'Mesure', children: [
    ['indicateurs', 'Ampèremètres, voltmètres et indicateurs'],
    ['tc', 'Transformateurs de courant'],
    ['compteurs-energie', 'Compteurs d\'énergie'],
  ] },
  { slug: 'alimentation', name: 'Alimentation et transformateurs', children: [
    ['alimentations-dc', 'Alimentations CC'],
    ['transfos-controle', 'Transformateurs de contrôle'],
    ['transfos-puissance', 'Transformateurs de puissance'],
  ] },
  { slug: 'boitiers', name: 'Boîtiers et accessoires', children: [
    ['acier', 'Boîtiers acier et inox'],
    ['polyester', 'Boîtiers polyester, ABS et aluminium'],
    ['plaques', 'Plaques de montage (fonds de panneau)'],
    ['ventilation', 'Ventilation, filtres et chauffage de boîtier'],
    ['jonction', 'Boîtes de jonction et de répartition'],
  ] },
  { slug: 'cablage-panneau', name: 'Câblage de panneau', children: [
    ['borniers', 'Borniers'],
    ['rails-din', 'Rails DIN'],
    ['goulottes', 'Goulottes'],
    ['cosses', 'Cosses, embouts et connecteurs de fils'],
    ['reperage', 'Étiquettes et repérage'],
    ['gaines', 'Gaine thermorétractable et attaches'],
  ] },
  { slug: 'connecteurs', name: 'Connecteurs industriels', children: [
    ['multipoles', 'Connecteurs multipôles (Harting, ILME)'],
    ['fiches-prises', 'Fiches et prises'],
    ['twist-lock', 'Twist-lock'],
  ] },
  { slug: 'fils-cables', name: 'Fils et câbles', children: [
    ['fils', 'Fils'],
    ['cables', 'Câbles de contrôle et cordons'],
    ['teck', 'TECK et câbles armés'],
    ['reseau', 'Câbles réseau, téléphone et coaxial'],
  ] },
  { slug: 'installation', name: 'Installation électrique', children: [
    ['boites', 'Boîtes et couvercles'],
    ['conduit', 'Conduit EMT, rigide et flexible'],
    ['pvc', 'Conduit et raccords PVC'],
    ['raccords', 'Raccords et connecteurs de câble'],
    ['supports', 'Supports et attaches'],
    ['mise-a-la-terre', 'Mise à la terre et entrée électrique'],
    ['passe-fils', 'Passe-fils'],
    ['appareillage', 'Prises, interrupteurs et plaques'],
  ] },
  { slug: 'eclairage', name: 'Éclairage', children: [
    ['luminaires', 'Luminaires'],
    ['lampes', 'Lampes et tubes'],
    ['del', 'DEL (rubans, pilotes, contrôleurs)'],
    ['ballasts', 'Ballasts'],
  ] },
  { slug: 'chauffage-ventilation', name: 'Chauffage et ventilation', children: [
    ['chauffage', 'Chauffage et câbles chauffants'],
    ['thermostats', 'Thermostats'],
    ['ventilateurs', 'Ventilateurs'],
  ] },
  { slug: 'moteurs-mecanique', name: 'Moteurs et mécanique', children: [
    ['moteurs', 'Moteurs'],
    ['reducteurs', 'Réducteurs et motoréducteurs'],
    ['brosses', 'Brosses et balais'],
    ['transmission', 'Transmission (poulies, courroies, roulements)'],
    ['condensateurs', 'Condensateurs de moteur'],
    ['pieces-machine', 'Pièces de machine'],
  ] },
  { slug: 'fluides', name: 'Fluides', children: [
    ['hydraulique', 'Hydraulique'],
    ['pneumatique', 'Pneumatique'],
    ['raccords', 'Raccords, valves et plomberie'],
  ] },
  { slug: 'electronique', name: 'Composantes électroniques', children: [
    ['passives', 'Composantes passives (résistances, condensateurs, potentiomètres)'],
    ['semi-conducteurs', 'Semi-conducteurs (diodes, redresseurs, transistors, triacs)'],
    ['divers', 'Circuits imprimés et divers'],
  ] },
  { slug: 'consommables', name: 'Consommables et quincaillerie', children: [
    ['visserie', 'Visserie'],
    ['acier', 'Acier'],
    ['lubrifiants', 'Lubrifiants, peinture et produits'],
    ['outils', 'Outils et abrasifs'],
    ['batteries', 'Batteries et piles'],
    ['tourets', 'Tourets'],
  ] },
  { slug: 'services', name: 'Services et frais', children: [
    ['main-oeuvre', 'Main-d\'œuvre'],
    ['deplacement', 'Déplacement'],
    ['transport', 'Transport et frais'],
    ['projets', 'Projets et automatisation'],
    ['messages', 'Lignes de texte'],
  ] },
  { slug: UNCLASSIFIED, name: 'À classer', children: [] },
];

/** Liste à plat: [{ slug, name, parent (slug ou null), sort_order }] */
export function flattenTaxonomy() {
  const rows = [];
  TAXONOMY.forEach((top, i) => {
    rows.push({ slug: top.slug, name: top.name, parent: null, sort_order: (i + 1) * 10 });
    top.children.forEach(([sub, name], j) => {
      rows.push({ slug: `${top.slug}/${sub}`, name, parent: top.slug, sort_order: (j + 1) * 10 });
    });
  });
  return rows;
}

export const CATEGORY_SLUGS = new Set(flattenTaxonomy().map((r) => r.slug));
