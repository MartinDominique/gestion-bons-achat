/**
 * @file lib/catalog/rules.js
 * @description Règles de classement automatique des produits (catégorie + marque).
 *              Données pures, lues par lib/catalog/classify.js (suggestions dans l'interface)
 *              et par scripts/catalog-sql.mjs (même classement, exécuté dans la base).
 *              - Les expressions sont écrites pour JavaScript ET PostgreSQL: seulement
 *                \b (limite de mot), alternatives, classes simples. Pas de lookahead.
 *              - Elles s'appliquent à la description en MAJUSCULES, sans accents.
 *              - KEYWORD_RULES: la première règle qui correspond gagne (ordre = priorité).
 *              - GROUP_DEFAULTS: catégorie par ancien groupe Acomba quand aucun mot-clé ne tranche.
 *              - MIXED_GROUPS: anciens groupes fourre-tout: sans mot-clé → « À classer ».
 * @version 1.1.0
 * @date 2026-11-29
 * @changelog
 *   1.1.0 - Règles « Composantes électroniques » (en dernier dans KEYWORD_RULES)
 *   1.0.0 - Version initiale (à valider par Martin avant toute migration)
 */

// Anciens groupes qui mélangent tout: jamais classés en bloc.
export const MIXED_GROUPS = ['100', '110', '120', '140', '145', '190', '200', '139', '129', '132', 'Divers', 'Non-Inventaire'];

// Ancien groupe → catégorie par défaut
export const GROUP_DEFAULTS = {
  '115': 'automatisation/minuteries',
  '121': 'automatisation/telecommandes',
  '125': 'operateurs/blocs-contact',
  '126': 'controle-moteur/contacteurs',
  '127': 'protection/facteur-puissance',
  '130': 'capteurs/proximite',
  '131': 'capteurs/temperature',
  '133': 'mesure/indicateurs',
  '134': 'mesure/indicateurs',
  '135': 'capteurs/cables-m12',
  '137': 'capteurs/photoelectriques',
  '138': 'capteurs/photoelectriques',
  '150': 'entrainements/vfd',
  '152': 'entrainements/vfd',
  '154': 'entrainements/vfd',
  '155': 'entrainements/vfd',
  '156': 'entrainements/dc',
  '158': 'entrainements/inductances',
  '160': 'protection/fusibles',
  '161': 'connecteurs/multipoles',
  '162': 'installation/passe-fils',
  '163': 'protection/porte-fusibles',
  '164': 'alimentation/alimentations-dc',
  '165': 'alimentation/transfos-controle',
  '168': 'cablage-panneau/borniers',
  '169': 'capteurs/photoelectriques',
  '170': 'boitiers/acier',
  '174': 'boitiers/acier',
  '175': 'boitiers/acier',
  '178': 'boitiers/jonction',
  '180': 'moteurs-mecanique/moteurs',
  '182': 'moteurs-mecanique/reducteurs',
  '183': 'moteurs-mecanique/reducteurs',
  '185': 'moteurs-mecanique/moteurs',
  '187': 'moteurs-mecanique/brosses',
  '210': 'installation/raccords',
  '212': 'installation/supports',
  '213': 'installation/mise-a-la-terre',
  '215': 'cablage-panneau/cosses',
  '220': 'installation/appareillage',
  '230': 'eclairage/luminaires',
  '235': 'eclairage/lampes',
  '236': 'eclairage/del',
  '237': 'services/transport',
  '240': 'installation/boites',
  '245': 'installation/pvc',
  '250': 'installation/conduit',
  '255': 'connecteurs/twist-lock',
  '260': 'chauffage-ventilation/chauffage',
  '265': 'chauffage-ventilation/ventilateurs',
  '270': 'consommables/batteries',
  '272': 'cablage-panneau/reperage',
  '280': 'moteurs-mecanique/transmission',
  '290': 'moteurs-mecanique/pieces-machine',
  '291': 'fluides/raccords',
  '292': 'moteurs-mecanique/pieces-machine',
  '295': 'fluides/pneumatique',
  '296': 'fluides/raccords',
  '299': 'consommables/lubrifiants',
  '300': 'protection/disjoncteurs',
  '320': 'operateurs/signalisation',
  '330': 'fils-cables/fils',
  '340': 'consommables/tourets',
  '370': 'consommables/outils',
  '390': 'consommables/visserie',
  '395': 'consommables/acier',
  '400': 'services/deplacement',
  '410': 'services/main-oeuvre',
  '420': 'services/projets',
  '430': 'services/transport',
};

// [catégorie, expression] — la première qui correspond gagne
export const KEYWORD_RULES = [
  // --- Services et frais (avant tout: « FRAIS DE DEPLACEMENT »)
  ['services/deplacement', 'FRAIS (DE )?DEPLACEMENT|\\bDEPLACEMENT\\b'],
  ['services/transport', 'FRAIS DE TRANSPORT|\\bTRANSPORT\\b|\\bLIVRAISON\\b|ECO ?FRAIS|TRANSPORTEUR'],
  ['services/main-oeuvre', '\\bOUVRAGE\\b|MAIN D.?OEUVRE|\\bREPAS\\b'],

  // --- Sécurité machine
  ['securite-machine/relais-securite', 'SAFETY RELAY|RELAIS DE SECURITE|RELAIS SECURITE'],
  ['securite-machine/barrieres', 'LIGHT CURTAIN|RIDEAU|BARRIERE (IMMAT|DE SECU)|SAFETY (CONTACT )?MAT|TWO HAND|BIMANUEL|EZ-ARRAY'],
  ['securite-machine/interrupteurs-porte', 'SAFETY (DOOR |INTERLOCK |)SWITCH|INTERLOCK|INTERR\\w* DE PORTE|VERROU\\w* DE PORTE'],
  ['securite-machine/arrets-urgence', 'ARRET D.?URGENCE|E-?STOP|EMERGENCY STOP|COUP DE POING'],

  // --- Capteurs
  ['capteurs/cables-m12', '(CABLE|CORDON|CORDSET|CONNECT\\w*) .*\\bM(8|12)\\b|\\bM(8|12)\\b.*(CABLE|PLUG|SOCKET)'],
  ['capteurs/proximite', '\\bPROX\\w*|(INDUCTI[FV]|CAPACITI[FV])\\w* .*(PNP|NPN|\\bM\\d\\d?\\b)'],
  ['capteurs/photoelectriques', 'PHOTOCELL|PHOTO-?ELECTRI|PHOTOELEC|\\bLASER\\b|REFLECT(EUR|OR)|RETRO-?REFLE|ULTRASONI|FIBRE OPTIQUE|FIBER OPTIC|MINI-?EYE'],
  ['capteurs/temperature', 'THERMOCOUPLE|\\bRTD\\b|\\bPT100\\b|SONDE DE TEMP|TEMPERATURE (AND HUMIDITY )?SENSOR|CONTR\\w* (DE )?TEMP'],
  ['capteurs/pression-niveau', 'INTER\\w*\\.? (DE )?PRESSION|PRESSURE (SWITCH|SENSOR|TRANS)|FLOTTE|FLOAT SWITCH|\\bNIVEAU\\b|DEBITMETRE|FLOW ?(SWITCH|METER)|SONDE DE MONOXYDE'],
  ['capteurs/fin-de-course', 'FIN DE COURSE|LIMIT SWITCH|INTER\\w* (DE )?LIMITE|MICRO-?SWITCH'],

  // --- Entraînements
  ['entrainements/servos', '\\bSERVO'],
  ['entrainements/demarreur-placeholder', '$^'],
  ['controle-moteur/demarreurs-progressifs', 'SOFT-? ?START|DEMARR\\w* PROGRESSIF'],
  ['entrainements/vfd', 'VARIATEUR|VAR\\. ?FREQ|\\bVFD\\b|AC DRIVE|DRIVE AC|FREQUENCY DRIVE|\\bSMV\\b.*DRIVE|DRIVE .*\\bHP\\b.*(230|460|480|575|600)V'],
  ['entrainements/dc', 'DRIVE .*VDC|\\bDC DRIVE|ENTRAINEMENT (CC|DC)'],
  ['entrainements/freinage', 'RESISTANCE DE FREIN|BRAKING RESIST|FREINAGE'],
  ['entrainements/inductances', 'INDUCTANCE|LINE REACTOR|REACTANCE|FILTRE (EMI|EMC|RFI|DE LIGNE)'],

  // --- Protection et distribution
  ['protection/porte-fusibles', 'PORTE.?FUSIBLE|FUSE ?HOLDER|FUSE BLOCK|BLOC FUSIBLE'],
  ['protection/fusibles', '\\bFUSIBLE|\\bFUSE\\b'],
  ['protection/panneaux', 'PAN\\w*\\.? (DE )?DISTR|LOAD ?CENT|CENTRE DE CHARGE|PANELBOARD'],
  ['protection/sectionneurs', 'SECTIONNEUR|DISCONNECT|INTER\\w*\\.? DE SECU|SAFETY SWITCH'],
  ['protection/disjoncteurs', 'DISJONCT|BREAKER'],
  ['protection/facteur-puissance', 'BANQUE DE CONDENSAT|FACT\\w*\\.? (DE )?PUISSANCE|\\bKVAR\\b'],

  // --- Contrôle moteur
  ['controle-moteur/surcharges', 'SURCHARGE|OVERLOAD|RELAIS THERMIQUE'],
  ['controle-moteur/protecteurs-moteur', 'PROTECT\\w* (DE )?MOTEUR|MOTOR PROTECT|DISJ\\w* MOTEUR|DEMARR\\w* MANUEL|MANUAL (MOTOR )?STARTER|\\bMPCB\\b'],
  ['controle-moteur/demarreurs-boitier', 'DEMARREUR|\\bSTARTER\\b'],
  ['controle-moteur/accessoires', 'BUS ?BAR|BARRE OMNIBUS|CONTACT AUX|AUX\\w*\\.? CONTACT|\\bBOBINE\\b|\\bCOIL\\b.*CONTACT'],
  ['controle-moteur/contacteurs', 'CONC?TACTEUR|CONTACTOR|\\bCONT\\. \\d+A'],

  // --- Automatisation
  ['automatisation/hmi', '\\bHMI\\b|TOUCH ?SCREEN|ECRAN TACTILE|C-MORE|OPERATOR (PANEL|INTERFACE)'],
  ['automatisation/reseau', 'ETHERNET|SWITCH (RESEAU|INDUSTRIEL)|PROFIBUS|MODBUS|DEVICENET|\\bUSB\\b|\\bRS-?(232|485|422)\\b|GATEWAY|ROUTEUR|ROUTER'],
  ['automatisation/plc', '\\bPLC\\b|AUTOMATE|\\bCPU\\b|CARTE \\d+ (INPUT|OUTPUT|IN|OUT)|(INPUT|OUTPUT) MOD|MODULE (D.?)?(ENTREE|SORTIE|ANALOG|E/S|I/O)|I/O MODULE|\\bCLICK\\b|PRODUCTIVITY ?\\d|RELAIS PROG|\\bCQM1\\b|\\bCP1[EHL]\\b'],
  ['automatisation/relais-statiques', 'RELAIS STATIQUE|SOLID STATE|\\bSSR\\b'],
  ['automatisation/minuteries', 'MINUTERIE|\\bTIMER\\b|TEMPORIS|TIME DELAY|\\bTEMPO\\b|^COMPTEUR \\d|\\bCOUNTER\\b'],
  ['automatisation/telecommandes', 'RADIO CONT|TELEC\\w*\\.? RADIO|TELECOMMANDE'],
  ['automatisation/relais', '\\bRELAIS\\b|\\bRELAY\\b|BASE (POUR |DE )?RELAIS|\\b[SD]P[SD]T\\b|\\b[34]PDT\\b'],

  // --- Opérateurs et signalisation
  ['operateurs/signalisation', 'BALISE|\\bSIRENE|\\bCLOCHE|GYROPHARE|\\bBEACON|\\bHORN\\b|ADAPTAHORN|ALARM\\w* SONORE|\\bBUZZER|COLONNE LUMIN|STACK ?LIGHT|TOWER LIGHT'],
  ['operateurs/boites-boutons', 'B(OI)?TE\\.? A BOUTON|BOITIER A BOUTON|BOITIER \\d TROU|STATION .*BOUTON|PENDANT'],
  ['operateurs/voyants', 'VOYANT|PILOT ?LIGHT|LAMPE TEMOIN|LUMINEUX .*\\b(22|30) ?MM'],
  ['operateurs/blocs-contact', 'BLOC (DE )?CONTACT|CONTACT BLOCK|CORPS A CONTACT|CONTACT N[OCF]\\b|BOUCHON OBTURATEUR|PLAQUE (DE )?LEGENDE|LEGEND PLATE'],
  ['operateurs/boutons', 'BOUTON|PUSH ?BUTTON|SELECTEUR|SELECTOR|POUSSOIR|JOYSTICK|POTENTIOMETRE|\\bCLEF\\b'],

  // --- Mesure
  ['mesure/tc', 'TRANSFO\\w*\\.? (DE )?COURANT|CURRENT TRANSFO|\\bCT \\d+/5'],
  ['mesure/compteurs-energie', 'POWER METER|COMPTEUR (D.?)?ENERGIE|\\bKWH\\b|WATTMETRE'],
  ['mesure/indicateurs', 'AMPERE.?METRE|VOLT.?METRE|FREQUENCE.?METRE|AMMETER|VOLTMETER|\\bANALOG(UE)? \\d'],

  // --- Alimentation et transformateurs
  ['alimentation/alimentations-dc', 'POWER SUPPLY|\\bPSU\\b|ALIMENTATION|BLOC D.?ALIM|CONVERT\\w+ DC|DC-DC|WALL PLUG POWER'],
  ['alimentation/transfos-puissance', 'TRANSFO\\w*\\.? .*\\b\\d+(\\.\\d+)? ?KVA'],
  ['alimentation/transfos-controle', '\\bTRANSFO'],

  // --- Boîtiers
  ['boitiers/plaques', 'PLAQUE DE (MONTAGE|FOND)|FOND DE PANNEAU|BACK ?PLATE|SUB-?PANEL'],
  ['boitiers/ventilation', 'FILTRE .*BOITIER|VENTIL\\w* .*BOITIER|CHAUFF\\w* .*BOITIER|FAN KIT|FILTER FAN|EXHAUST FILTER'],
  ['boitiers/jonction', 'B(OI)?TE\\.? (DE )?(JONCTION|REPARTITION|TIRAGE)|JUNCTION BOX|PULL BOX'],
  ['boitiers/polyester', '(BOITIER|PAN\\.?|ENCLOSURE) .*(POLYESTER|ABS|PVC|FIBRE|POLYCARB|ALUM)'],
  ['boitiers/acier', 'BOITIER|ENCLOSURE|COFFRET|\\bNEMA (1|3R|4X?|12|4-12)\\b.*\\d+ ?X ?\\d+ ?X ?\\d+'],

  // --- Câblage de panneau
  ['cablage-panneau/rails-din', 'RAIL DIN|DIN RAIL'],
  ['cablage-panneau/goulottes', 'GOULOTTE|WIRE ?DUCT|WIRING DUCT|PANDUIT .*DUCT'],
  ['cablage-panneau/borniers', 'BORNIER|\\bBORNE\\b|TERMINAL BLOCK|TEMINAL BLOCK|END (PLATE|STOP|BRACKET)|JUMPER|CAVALIER'],
  ['cablage-panneau/reperage', 'ETIQUETTE|\\bLABEL|MARQUEUR|MARKER|\\bBRADY\\b'],
  ['cablage-panneau/gaines', 'THERMORETRACT|HEAT ?SHRINK|TIE ?WRAP|ATTACHE.?CABLE|\\bTY-?RAP'],
  ['cablage-panneau/cosses', '\\bCOSSE|\\bEMBOUT|FERRULE|TERMINAL (FOURCH|ANNEAU|RING|FORK|SPADE|ISOLE|NYLON|VINYL)|\\bMARRETTE|WIRE NUT|C-CLAMP|ISOLATEUR POUR CONN'],

  // --- Connecteurs industriels
  ['connecteurs/multipoles', 'HARTING|\\bILME\\b|\\bHAN ?\\d|\\bHOOD\\b|HOUSING|(MALE|FEMALE|FEMELLE) INSERT|INSERT (MALE|FEM)|CRIMP CONTACT'],
  ['connecteurs/twist-lock', 'TWIST.?LOCK|\\bTLK\\b|\\bL\\d{1,2}-\\d{2}[PRC]\\b|VERROUILL'],

  // --- Avant « Fils et câbles »: connecteurs de câble TECK et câbles chauffants
  ['installation/raccords', 'CONN\\w*\\.? (POUR )?TECK'],
  ['chauffage-ventilation/chauffage', '(CABLE|FIL) CHAUFF|CABLE \\d+W .*THERM'],

  // --- Fils et câbles
  ['fils-cables/teck', '\\bTECK\\b|\\bACWU\\b|\\bAC-?90\\b|\\bBX\\b|ARME\\b'],
  ['fils-cables/reseau', 'CAT ?[56]E?\\b|\\bRJ-?45|COAX|FIL DE TELEPHONE|PATCH CORD'],
  ['fils-cables/fils', '^FIL\\b|\\bFIL #|\\bRW-?90|\\bT90\\b|\\bTEW\\b|\\bNMD|\\bLOOMEX'],
  ['fils-cables/cables', '^CABLE\\b|\\bSOOW\\b|\\bSJOOW|\\bSJT\\b|CABTIRE|\\bCORDON\\b|EXTENSION \\d'],

  // --- Éclairage
  ['eclairage/ballasts', 'BALLAST'],
  ['eclairage/del', '\\bLED (STRIP|DRIVER|TAPE)|RUBAN (LED|DEL)|PILOTE (LED|DEL)|\\bSMD\\d'],
  ['eclairage/lampes', '\\bTUBE FLUO|\\bFLUO COMPACT|AMPOULE|\\bLAMPE\\b|\\bBULB\\b|HALOGENE'],
  ['eclairage/luminaires', 'LUMINAIRE|FIXTURE|\\bFIXT\\b|PROJECTEUR|HIGH BAY|APPLIQUE|PLAFONNIER|ENCASTRE .*\\bW\\b|\\bEXIT\\b|ECLAIRAGE D.?URGENCE'],

  // --- Chauffage et ventilation
  ['chauffage-ventilation/thermostats', 'THERMOSTAT|\\bTHERM\\. '],
  ['chauffage-ventilation/ventilateurs', 'VENTILATEUR|\\bVENTIL\\b|\\bVENTIL\\. |\\bFAN\\b|EC MOTOR'],
  ['chauffage-ventilation/chauffage', 'PLINTHE|CHAUFFERETTE|AEROTHERME|CONVECTEUR|CABLE CHAUFFANT|ELEMENT CHAUFF|CABLE \\d+W'],

  // --- Moteurs et mécanique
  ['moteurs-mecanique/reducteurs', '\\bREDUCTEUR|\\bREDUCT\\.|MOT\\w*[-/ ]REDUC|GEAR ?(BOX|MOTOR)'],
  ['moteurs-mecanique/brosses', '\\bBROSSE|\\bBALAIS?\\b|\\bBRUSH\\b'],
  ['moteurs-mecanique/condensateurs', 'CONDENSATEUR|CAPACIT(EUR|OR)'],
  ['moteurs-mecanique/transmission', 'COURROIE|POULIE|BEARING|ROULEMENT|COEUR TAPER|SPROCKET|\\bCHAINE\\b|COUPLING|ACCOUPLEMENT'],
  ['moteurs-mecanique/moteurs', '\\bMOTEUR\\b|\\bMOT\\b\\.? .*\\bHP\\b|\\bMOTOR\\b|\\bTEFC\\b|\\d+ ?HP .*RPM'],

  // --- Fluides
  ['fluides/hydraulique', 'HYDRAU'],
  ['fluides/pneumatique', 'PNEUMA|\\bCYL(INDRE|INDER)?\\b|SOLENOIDE?\\b|\\bFESTO\\b|\\bSMC\\b|AIR-?LINE|REGULATEUR .*NPT|FILTRE/REGULATEUR'],
  ['fluides/raccords', '\\bVALVE\\b|MAMELON|\\bNIPPLE\\b.*(ACIER|GALV|BRASS)|\\bPEX\\b|\\bLAITON\\b|\\bBRASS\\b|\\bNPT\\b'],

  // --- Installation électrique
  ['installation/passe-fils', 'PASSE.?FIL'],
  ['installation/pvc', '\\bPVC\\b'],
  ['installation/conduit', '\\bCONDUIT\\b|\\bEMT\\b|SEALTITE|LIQUID.?TIGHT|\\bRIGIDE\\b'],
  ['installation/mise-a-la-terre', '\\bMALT\\b|MISE A LA TERRE|\\bGROUND(ING)? (ROD|BAR|LUG|CLAMP)|TIGE DE TERRE|BASE DE COMPTEUR|CAPUCHON D.?ENTREE'],
  ['installation/supports', 'BEAM CLAMP|\\bATTACHE\\b|\\bSUPPORT\\b|\\bSTRUT\\b|UNISTRUT|\\bETRIER\\b|\\bCOLLIER\\b'],
  ['installation/boites', '\\bB(OI)?TE\\b\\.? (FS|OCTOG|SIMPLE|CARRE|DE SORTIE|SURFACE|4|ETANCHE)|\\bCOUV(ERT|ERCLE)?\\b\\.? |\\b\\d ?GANG\\b'],
  ['installation/appareillage', '\\bPRISE\\b|\\bFICHE\\b|RECEPTACLE|GRADATEUR|DECORA|INTERRUPTEUR|\\bDUPLEX\\b|\\bDDFT\\b|\\bGFCI\\b|PLAQUE (MURALE|DECORA|DUPLEX|\\d)'],
  ['installation/raccords', 'CONNECTEUR (TECK|EMT|POUR CABLE|\\d|90)|\\bBAGUE\\b|\\bREDUIT\\b|LOCK ?NUT|CONTRE-?ECROU|\\bBUSHING\\b|\\bRACCORD\\b|\\bCOUDE\\b|\\bUNION\\b'],

  // --- Consommables
  ['consommables/batteries', '\\bPILE\\b|BATTERIE|BATTERY'],
  ['consommables/tourets', 'TOURR?ET'],
  ['consommables/lubrifiants', '\\bHUILE\\b|GRAISSE|PEINTURE|AEROSOL|NETTOYANT|LUBRIFI'],
  ['consommables/outils', '\\bMEULE\\b|\\bLAME\\b|\\bFORET\\b|\\bMECHE\\b|TOURNEVIS|\\bPINCE\\b|COFFRE DE CHANTIER'],
  ['consommables/acier', '\\bACIER (PLAT|COLD|ROND)|FER ANGLE|TUBE (CARRE|RECTANGLE|ROND)|\\bSHAFT\\b'],
  ['consommables/visserie', '\\bVIS\\b|\\bBOLT\\b|BOULON|\\bECROU|\\bNUT\\b|\\bNOIX\\b|RONDELLE|WASHER|ANCRAGE|TIGE FILETEE|EQUERRE'],

  // --- Composantes électroniques (en DERNIER: un relais « avec diode », une résistance de
  //     freinage ou un condensateur de moteur gardent leur catégorie ci-dessus)
  ['electronique/semi-conducteurs', '\\bDIODE|\\bZENER|RECTIFIER|REDRESSEUR|TRANSISTOR|MOSFET|\\bTRIAC|\\bSCR\\b|THYRISTOR|\\bIGBT|OPTO.?COUP'],
  ['electronique/passives', 'WIRE?W+OUND|\\bRESISTOR|\\bRESISTANCE\\b.*OHM|POTENSIOMETRE|RHEOSTAT|TRIMMER|VARISTOR|THERMISTOR|\\bFERRITE'],
  ['electronique/divers', 'CIRCUIT IMPRIME|HEAT ?SINK|DISSIPATEUR'],
].filter(([cat]) => !cat.includes('placeholder'));

// ---------------------------------------------------------------------------
// MARQUES
// ---------------------------------------------------------------------------
// [marque, expression sur la DESCRIPTION] — marque nommée dans le texte
export const BRAND_KEYWORDS = [
  ['Sprecher+Schuh', 'SPRECHER'],
  ['Rittal', '\\bRITT?AL\\b'],
  ['Hammond', '\\bHAMMOND\\b'],
  ['Phoenix Contact', '\\bPHOENIX\\b'],
  ['AutomationDirect', 'AUTOMATION ?DIRECT|\\bC-MORE\\b|\\bCLICK (PLUS|PLC)|PRODUCTIVITY ?\\d|\\bGS\\d{1,2}\\b'],
  ['LS Electric', '\\bLS ELECTRIC\\b|\\bLS SERVO\\b'],
  ['Omron', '\\bOMRON\\b|\\bCQM1\\b'],
  ['Yaskawa', 'YASKAWA|\\b[AJV]1000\\b|\\bGA500\\b|\\bP1000\\b'],
  ['Lenze', '\\bLENZE\\b'],
  ['Mitsubishi', 'MITSUBISHI|\\bFR-[A-Z]\\d'],
  ['Sick', '\\bSICK\\b'],
  ['Banner', '\\bBANNER\\b|EZ-ARRAY|\\bQ45\\b'],
  ['Baumer', '\\bBAUMER\\b'],
  ['Harting', 'HARTING|\\bHAN ?\\d'],
  ['ILME', '\\bILME\\b'],
  ['Baldor', '\\bBALDOR\\b'],
  ['Leeson', '\\bLEESON\\b'],
  ['Sumitomo', 'SUMITOMO'],
  ['Festo', '\\bFESTO\\b'],
  ['SMC', '\\bSMC\\b'],
  ['Brady', '\\bBRADY\\b'],
  ['Mean Well', 'MEAN ?WELL'],
  ['Square D', 'SQUARE ?D\\b'],
  ['Eaton', '\\bEATON\\b|CUTLER|CULTER HAMMER'],
  ['Siemens', '\\bSIEMENS\\b'],
  ['ABB', '\\bABB\\b'],
  ['Schneider Electric', 'SCHNEIDER|TELEMECANIQUE'],
  ['Allen-Bradley', 'ALLEN.?BRADLEY'],
  ['Wago', '\\bWAGO\\b'],
  ['Weidmuller', 'WEIDM'],
  ['Honeywell', 'HONEYWELL'],
  ['Edwards', '\\bEDWARDS?\\b|ADAPTAHORN'],
  ['Mallory', '\\bMALLORY\\b'],
  ['Auer Signal', '\\bAUER\\b'],
  ['Crydom', '\\bCRYDOM\\b'],
  ['Hubbell', '\\bHUBBELL\\b|EDGECONN'],
  ['Leviton', '\\bLEVITON\\b|\\bDECORA\\b'],
  ['Scepter (IPEX)', '\\bSCEPTER\\b|\\bIPEX\\b'],
  ['Energizer', 'ENERGIZER'],
  ['Polaris', '\\bPOLARIS\\b'],
  ['General Electric', '\\bGE TYPE\\b|GENERAL ELECTRIC'],
  ['Senva', '\\bSENVA\\b'],
  ['Fife', '\\bFIFE\\b'],
  ['Accuenergy', 'ACUVIM'],
  ['ASO Safety', '\\bASO SAFETY'],
  ['Bomag', '\\bBOMAG\\b'],
];

// [marque, expression sur le CODE produit (majuscules, espaces retirés)]
export const BRAND_PREFIXES = [
  ['Sprecher+Schuh', '^(CA[4789U]|CS[78]|CEP7|CT7N|KT[A-Z0-9]|L[789]-|L11|LA7|LE[27]|D7[A-Z]|PCS|RZ7|CRE|CEF1)'],
  ['AutomationDirect', '^(GS[1234]\\d?-|GS2\\d|P[123]-\\d|C[02]-\\d|EA[379]-|CM5|LR2|BX-|PSL-)'],
  ['LS Electric', '(-AD)$'],
  ['Hammond', '^(1414|1418|14R|EJ\\d|EN4|EP\\d|HJ\\d|NJ\\d|PJ\\d)'],
  ['Rittal', '^(WM\\d|JB\\d|AX\\d|KX\\d|AE\\d)'],
  ['Omron', '^(CP[12][EHL]|CQM1|D4[A-Z]|E2E|E3[A-Z]|H3[A-Z]|MY[24]|G2R|LY[24])'],
  ['Schneider Electric', '^(ZB[245]|XB[45]|LC1|LR[D3]|GV[23]|LAD|LADN|XAL|9007)'],
  ['Hubbell', '^HBL\\d'],
  ['Allen-Bradley', '^(800[FTH]|100-C|140M|700-)'],
];

// Codes à 7 chiffres: Rittal OU Phoenix Contact → on ne tranche pas par le code seul.
export const AMBIGUOUS_CODE = '^\\d{7}$';
