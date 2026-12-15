/**
 * @file components/InventoryManager.js
 * @description Gestionnaire d'inventaire avec recherche serveur performante
 *              - Recherche côté Supabase (ilike) après 2+ caractères, debounce 300ms
 *              - Aucun produit chargé au départ (page vide + barre de recherche)
 *              - Bouton "Charger tout" pour consultation complète
 *              - Dropdown "Charger par groupe" pour chargement ciblé
 *              - Badge visuel Inventaire vs Non-inventaire
 *              - En main (stock_qty), En commande (AF), Réservé (BT/BL)
 *              - Modal unifié : Édition + Historique mouvements + Historique prix
 * @version 3.27.0
 * @date 2026-12-15
 * @changelog
 *   3.27.0 - Produits assemblés (kits): case « Produit assemblé (kit) » (enregistrée tout de suite, ouvre l'onglet),
 *            onglet « Composantes » (ProductKitPanel: liste, ajout, quantité par kit, retrait, coûtant calculé,
 *            assemblable), pastille « Kit » sur la ligne, « En main » remplacé par « — » pour un kit (son stock
 *            sort sur ses composantes), « Stock faible » masqué pour un kit
 *   3.26.0 - Bouton « À ajuster » (balance, sarcelle) à côté de « À commander » sur chaque ligne: note le produit
 *            dans l'onglet « À Ajuster » de la page Inventaire (quantité corrigée plus tard, d'un coup)
 *   3.25.0 - Retrait du bouton « Import » (ancien import CSV d'Acomba: il écrasait prix, stock et groupe des fiches sans confirmation)
 *   3.24.1 - « À classer »: la barre de classement en lot (catégorie, marque, Appliquer, suggestions, supprimer) reste collée sous la navigation pendant le défilement de la liste
 *   3.24.0 - « À classer »: bouton « Supprimer la sélection… » (vérification serveur, fenêtre de confirmation: supprimés / gardés avec la raison; seuls les produits jamais utilisés sont supprimés, copie gardée dans deleted_products)
 *   3.23.0 - Catalogue: filtres Catégorie / Marque / Tenu en stock, bouton « À classer (n) » avec sélection multiple et classement en lot (catégorie, marque, « Accepter les suggestions »), pastilles catégorie + marque sur les lignes, catégorie et marque dans la fiche. Fix: la quantité en stock n'est plus arrondie à l'entier à la sauvegarde (1,83 restait 1)
 *   3.22.0 - Bouton « Nouveau produit » dans la barre d'outils (fenêtre components/inventory/NewProductModal.js): code, unité, description, fournisseur, coûtant CAD/USD, vendant, quantité de départ, « Tenu en stock »
 *   3.21.0 - Un seul type de produit: fin des deux listes; case « Tenu en stock » dans la fiche (décochée = « Commande spéciale »), pastilles et compteurs selon cet attribut; plus aucune lecture de non_inventory_items
 *   3.20.0 - Panneau virtuel (PR 1): case « Panneau virtuel » dans la fiche (activation immédiate, décocher
 *            ne supprime rien) → onglet « Panneau » (PanelSpecPanel: dimensions, montage, dégagements,
 *            boîtier/fond de panneau, photos, aperçu à l'échelle); pastille « Panneau » sur les lignes
 *            (ambre = dimensions manquantes); filtre « Panneau virtuel: oui / non / dimensions manquantes »
 *            dans la barre d'outils (/api/panel-specs). Aucune colonne de products n'est touchée
 *   3.19.0 - Détection des doublons (/api/products/duplicates): le bouton « Fusionner » n'apparaît que si
 *            une autre fiche porte un code semblable (tirets/espaces/casse ignorés); pastille « Doublon »
 *            cliquable sur les lignes de la liste; bouton « Doublons (n) » dans la barre d'outils pour
 *            les afficher tous; les fiches semblables sont proposées d'emblée dans la fenêtre de fusion
 *   3.18.0 - Fusion de doublons: bouton « Fusionner » au bas de la fiche (et dans la fenêtre de suppression)
 *            → ProductMergeModal: choix du N° de produit et de la description à garder; mouvements,
 *            documents et historique de prix fusionnés, stock additionné, l'autre fiche supprimée
 *   3.17.0 - Suppression d'une fiche (nettoyage des doublons): petit bouton rouge « Supprimer » au bas
 *            de la fiche, près d'« Annuler ». Vérification serveur AVANT de procéder (/api/products/delete):
 *            mouvements d'inventaire affichés, historique de prix, stock, réservé / en commande,
 *            utilisation dans BT/BL/BA, autres fiches du même code. Confirmation explicite obligatoire.
 *            Les mouvements et les documents ne sont jamais effacés
 *   3.16.0 - Historique: libellé « Varia » pour les mouvements reference_type 'deduction' (fiche de facturation sans facture)
 *   3.15.1 - Mode sombre: pastilles groupe/fournisseur/non-inv./stock faible, section « En main » du modal, onglet Historique des mouvements (cartes IN/OUT, libellés)
 *   3.15.0 - Desktop grand écran (≥ 1536 px): largeur étendue (2xl:max-w-none) pour profiter de l'espace sur les côtés; tablette/cellulaire inchangés
 *   3.14.1 - Historique: libellé « Facture (correction) » pour les mouvements reference_type 'invoice'
 *   3.14.0 - Items associés: carré « As » sur chaque ligne de la liste (violet + compteur si
 *            le produit a des associés) → ouvre la fiche sur le nouvel onglet « Associés »
 *            (liste des associés, ajout/retrait de liens, section « Suggéré par »)
 *   3.12.0 - « Hist. Prix »: affiche aussi la date de chaque prix précédent
 *            (n-1/n-2/n-3) via price_updated_at_1st/2nd/3rd.
 *   3.11.0 - Affiche la date du dernier changement de prix (price_updated_at)
 *            dans l'onglet « Hist. Prix » (carte Prix actuel).
 *   3.10.0 - Édition complète: le Code (product_id) et l'Unité de mesure sont
 *            maintenant modifiables dans le modal d'édition. Le changement de code
 *            passe par /api/products/rename (cascade sur mouvements + matériaux BT/BL
 *            pour préserver l'historique). Liste d'unités partagée (lib/constants/units.js)
 *            incluant "Longueur" (Lg).
 *   3.9.0 - Rafraîchit les quantités En commande/Réservé à chaque chargement
 *           (recherche, charger tout, charger par groupe) et plus seulement au
 *           montage. Corrige l'affichage "+0 en commande" pour un AF créé après
 *           l'ouverture de l'inventaire (la donnée serveur était correcte).
 *   3.8.0 - Calcul "En commande" + "Réservé" déplacé côté serveur via
 *           /api/inventory/reservations (supabaseAdmin) car la table
 *           work_order_materials a une RLS SELECT qui bloque les lectures
 *           client-side (observé: 0 matériaux retournés côté client alors que
 *           12 BTs draft existaient). Fix le bug "items BT draft n'apparaissent
 *           pas en Réservé". Suppression des logs de diagnostic temporaires.
 *   3.7.2 - Fix "Réservé" ignorait les BT/BL dont product_id est NULL mais product_code présent.
 *           WorkOrderForm normalise product_id à NULL si ce n'est ni UUID ni number
 *           (voir WorkOrderForm.js:1135-1159, findExistingProduct fallback). Pour ces cas,
 *           le SKU est conservé dans product_code. Fallback ajouté: pid = product_id || product_code
 *           pour BT et BL dans loadQuantities().
 *   3.7.1 - Fix BT réservé: inclure aussi le statut 'ready_for_signature' (pas seulement 'draft').
 *           Un BT ouvert via l'URL publique pour signature passe de draft → ready_for_signature
 *           (voir api/work-orders/[id]/public/route.js). Sans cet ajout, les BT en attente de
 *           signature disparaissaient du calcul "Réservé".
 *   3.7.0 - Outils de diagnostic des réservations:
 *           - Bouton "Voir détail" à côté de "Réservé (BT/BL non signés)" dans le modal
 *             édition → popup listant chaque BT/BL qui réserve des unités (N°, statut,
 *             client, qté)
 *           - Bouton "Avec réservé" dans la barre d'outils → charge uniquement les items
 *             qui ont au moins une réservation active
 *           - loadQuantities() enrichi: garde aussi le détail par document pour ces
 *             outils (reservationDetails)
 *   3.6.0 - Fix double-comptage "Réservé (BT/BL/Soum.)":
 *           - BT réservé: uniquement statut 'draft' (avant: draft/signed/pending_send)
 *           - BL réservé: uniquement statuts 'draft' et 'ready_for_signature'
 *             (avant: draft/ready_for_signature/signed/pending_send)
 *           - Soumissions: retirées du calcul (items souvent pas en stock, non pertinent)
 *           Raison: dès la signature, l'inventaire est déjà décrémenté (complete-signature
 *           v1.2.0+). Les documents signés ne doivent plus apparaître comme réservés.
 *   3.5.0 - Traçabilité modification manuelle stock: insertion mouvement inventaire (reference_type 'manual_edit')
 *           avec code produit, description, quantité +/-, et nom utilisateur authentifié
 *   3.4.0 - Forcer majuscules sur description au save (toUpperCase au trim)
 *   3.13.0 - Achats en USD: le prix coûtant peut être saisi en dollars américains
 *            (CostPriceField), converti en CAD au taux du marché + frais bancaires.
 *            cost_price reste TOUJOURS en CAD. Badge « USD » sur les articles concernés
 *            et bouton « Recalculer USD » pour remettre à jour tous les coûtants
 *            quand le taux bouge (historique des prix conservé).
 *   3.3.2 - Fix curseur qui saute à la fin lors de la saisie dans les champs avec toUpperCase (CSS textTransform + onBlur)
 *   3.3.1 - Ajout attributs autoCorrect/autoCapitalize/spellCheck sur tous les champs texte
 *   3.3.0 - Prix coûtant et vendant côte à côte, auto-sélection champs numériques au focus
 *   3.2.1 - Ajout traduction 'direct_receipt' → 'Réception directe' dans historique mouvements
 *   3.2.0 - Toast 2s au lieu de alert(), majuscules Description + Fournisseur,
 *         - Renommé "Fournisseur" en "Dernier fournisseur"
 *   3.1.0 - Ajout champ Fournisseur (supplier) dans l'édition + sauvegarde
 *   3.0.0 - Recherche serveur (plus de chargement initial des ~7000 produits)
 *         - Ajout bouton "Charger tout" + dropdown "Charger par groupe"
 *         - Debounce 300ms sur la recherche, min 2 caractères
 *         - Badge source toujours visible (Inventaire / Non-inv.)
 *   2.0.0 - Modal unifié avec onglets (Édition / Historique / Prix)
 *         - Ajout modification description produit
 *         - Ajout historique prix avec décalage (shift) sur changement
 *         - Intégration historique mouvements dans le modal produit
 *   1.3.0 - Ajout modal historique des mouvements d'inventaire par produit (dates IN/OUT)
 *         - Correction affichage stock_qty pour non-inventaire (était caché)
 *   1.2.0 - Recherche cross-liste (produits + non-inventaire) et quantités pour non-inventaire
 *   1.1.0 - Ajout quantités en commande et réservé dans cartes et modal modifier
 *   1.0.0 - Version initiale
 */
import React, { useState, useEffect, useRef, useCallback } from 'react';
import { supabase } from '../lib/supabase';
import { buildPriceShiftUpdates } from '../lib/utils/priceShift';
import { unitOptionsWith } from '../lib/constants/units';
import { normalizeSearchKey } from '../lib/utils/productSearch';
import { DEDUCTION_LABEL } from '../lib/constants/deduction';
import AddToOrderButton from './order-list/AddToOrderButton';
import AddToAdjustButton from './adjust-list/AddToAdjustButton';
import AssociatedItemsButton from './associations/AssociatedItemsButton';
import ProductAssociationsPanel from './associations/ProductAssociationsPanel';
import ProductMergeModal from './inventory/ProductMergeModal';
import NewProductModal from './inventory/NewProductModal';
import ProductKitPanel from './inventory/ProductKitPanel';
import KitBadge from './inventory/KitBadge';
import { KIT_FIELD_LABEL, KIT_TAB_LABEL, KIT_STOCK_HINT } from '../lib/constants/productKit';
import { useCatalog } from './catalog/useCatalog';
import { CategorySelect, BrandSelect } from './catalog/CatalogSelects';
import PanelSpecPanel from './panel/PanelSpecPanel';
import { STOCKED_FIELD_LABEL, STOCKED_LABEL, SPECIAL_ORDER_LABEL, NEW_PRODUCT_LABEL, stockKindLabel } from '../lib/constants/productStock';
import CostPriceField, { useExchangeRate, UsdBadge } from './currency/CostPriceField';
import { CURRENCY_CAD, CURRENCY_USD, safeCurrencyUpdates, formatRate, formatRateDate } from '../lib/utils/currency';
import {
  Search, Package, Edit, DollarSign, Filter, X,
  ChevronDown, Save, AlertCircle, TrendingUp, TrendingDown,
  Eye, Plus, Trash2, RotateCcw, Upload, ShoppingCart, Clock,
  History, ArrowDownCircle, ArrowUpCircle, Loader2, FolderOpen, List, Link2, GitMerge, Ruler, Tags, Check, Boxes
} from 'lucide-react';

export default function InventoryManager() {
  // ===== ÉTATS PRINCIPAUX =====
  const [displayItems, setDisplayItems] = useState([]);       // Items affichés (résultats recherche OU chargement)
  const [loading, setLoading] = useState(false);               // Chargement général
  const [searchLoading, setSearchLoading] = useState(false);   // Chargement recherche
  const [searchTerm, setSearchTerm] = useState('');
  const [productGroups, setProductGroups] = useState([]);
  const [loadMode, setLoadMode] = useState('idle');            // 'idle', 'search', 'all', 'group'
  const [selectedLoadGroup, setSelectedLoadGroup] = useState('');
  const [showFilters, setShowFilters] = useState(false);
  const [itemCount, setItemCount] = useState({ products: 0, nonInventory: 0 });

  // Quantités en commande et réservé par product_id
  const [quantityMap, setQuantityMap] = useState({});
  // Détail des documents qui réservent chaque product_id (BT/BL non signés)
  // Format: { product_id: [{ type: 'BT'|'BL', number, status, client, quantity }] }
  const [reservationDetails, setReservationDetails] = useState({});

  // Modal de diagnostic "Voir détail" sur la ligne Réservé
  const [showReservationModal, setShowReservationModal] = useState(false);
  const [reservationModalProduct, setReservationModalProduct] = useState(null);

  // Recalcul des coûtants achetés en USD (aperçu puis application)
  const [showUsdRecalcModal, setShowUsdRecalcModal] = useState(false);
  const [recalcLoading, setRecalcLoading] = useState(false);
  const [recalcApplying, setRecalcApplying] = useState(false);
  const [recalcPreview, setRecalcPreview] = useState(null);
  const [recalcError, setRecalcError] = useState('');

  // Debounce timer
  const searchTimerRef = useRef(null);

  // Modal d'édition (unifié avec historique)
  const [editingItem, setEditingItem] = useState(null);
  const [editForm, setEditForm] = useState({
    code: '',
    unit: '',
    description: '',
    supplier: '',
    cost_price: '',
    selling_price: '',
    stock_qty: '',
    // Tenu en stock (false = commande spéciale, ancien « non-inventaire »)
    stocked: true,
    // Catalogue
    category_id: null,
    manufacturer_id: null,
    // Achat en devise américaine — cost_price reste toujours en CAD
    purchase_currency: CURRENCY_CAD,
    cost_price_usd: '',
    fx_rate_used: null,
    fx_fee_percent_used: null
  });
  const exchange = useExchangeRate();
  const [saving, setSaving] = useState(false);
  const [marginPercent, setMarginPercent] = useState('');
  // Fenêtre « Nouveau produit »
  const [showNewProduct, setShowNewProduct] = useState(false);

  // ===== Catalogue: catégories, marques, filtres et classement en lot =====
  const catalog = useCatalog();
  // category: id | null · manufacturer: id | 'none' | '' · stocked: '' | 'yes' | 'no' · todo: produits à classer
  const EMPTY_CAT_FILTER = { category: null, manufacturer: '', stocked: '', todo: false };
  const [catFilter, setCatFilter] = useState(EMPTY_CAT_FILTER);
  const catFilterRef = useRef(EMPTY_CAT_FILTER);
  const [selectedCodes, setSelectedCodes] = useState(() => new Set());
  const [bulkCategory, setBulkCategory] = useState(null);
  const [bulkBrand, setBulkBrand] = useState(undefined);   // undefined = ne pas toucher, null = aucune marque
  const [classifying, setClassifying] = useState(false);
  // Suppression en lot: { loading, data: { deletable, kept, missing }, deleting, error }
  const [bulkDelete, setBulkDelete] = useState(null);
  const [modalTab, setModalTab] = useState('edit'); // 'edit', 'history', 'prices', 'associations', 'panel', 'kit'

  // Panneau virtuel: statut par code ('ok' | 'missing' | 'inactive'), filtre de liste, état de la fiche
  const [panelStatuses, setPanelStatuses] = useState({});
  const [panelFilter, setPanelFilter] = useState('');        // '' | 'yes' | 'no' | 'missing'
  const [panelToggling, setPanelToggling] = useState(false);
  // Produit assemblé (kit): case enregistrée tout de suite (comme « Panneau virtuel »)
  const [kitToggling, setKitToggling] = useState(false);
  const [panelDirty, setPanelDirty] = useState(false);

  // États pour l'upload d'inventaire

  // Toast notification (auto-disparaissant)
  const [toast, setToast] = useState(null); // { message, type: 'success' | 'error' }

  // États pour l'historique des mouvements (chargé dans le modal unifié)
  const [historyMovements, setHistoryMovements] = useState([]);
  const [historyLoading, setHistoryLoading] = useState(false);

  // Suppression d'une fiche (doublons): vérification serveur puis confirmation
  const [deleteTarget, setDeleteTarget] = useState(null);   // item visé (fenêtre ouverte si non null)
  const [deleteCheck, setDeleteCheck] = useState(null);     // résultat de la vérification
  const [deleteLoading, setDeleteLoading] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState('');

  // Fusion de doublons (ProductMergeModal)
  const [mergeItem, setMergeItem] = useState(null);
  // Doublons détectés: { [code normalisé]: [fiches] } — codes semblables (tirets/espaces/casse ignorés)
  const [duplicateGroups, setDuplicateGroups] = useState({});

  // Utilisateur authentifié (pour traçabilité mouvements manuels)
  const [currentUser, setCurrentUser] = useState(null);

  // ===== TOAST NOTIFICATION =====
  const showToast = useCallback((message, type = 'success') => {
    setToast({ message, type });
    setTimeout(() => setToast(null), 2000);
  }, []);

  // ===== DOUBLONS (codes semblables) =====
  const loadDuplicates = useCallback(async () => {
    try {
      const res = await fetch('/api/products/duplicates', { cache: 'no-store' });
      const result = await res.json().catch(() => ({}));
      if (!res.ok || !result.success) throw new Error(result.error || 'Erreur doublons');
      const map = {};
      for (const group of result.data.groups || []) map[group.key] = group.items;
      setDuplicateGroups(map);
      return map;
    } catch (err) {
      console.error('Erreur chargement doublons:', err);
      return null;
    }
  }, []);

  // Autres fiches dont le code ressemble à celui de `item` (vide = pas de doublon)
  const getDuplicatesOf = (item) => {
    if (!item) return [];
    const group = duplicateGroups[normalizeSearchKey(item.product_id)] || [];
    return group.filter(p => !(
      p._source === item._source &&
      (item._source !== 'products' && item.id != null && p.id != null
        ? p.id === item.id
        : p.product_id === item.product_id)
    ));
  };

  const duplicateItemsCount = Object.values(duplicateGroups).reduce((sum, items) => sum + items.length, 0);

  const loadDuplicatesOnly = async () => {
    setLoading(true);
    try {
      const map = await loadDuplicates();
      if (!map) {
        showToast('Erreur lors de la recherche des doublons', 'error');
        return;
      }
      const items = Object.keys(map).sort().flatMap(key => map[key]);
      if (items.length === 0) {
        showToast('Aucun doublon trouvé', 'success');
        return;
      }
      setSearchTerm('');
      setDisplayItems(items);
      setLoadMode('duplicates');
      setItemCount({
        products: items.filter(i => !i.is_non_inventory).length,
        nonInventory: items.filter(i => !!i.is_non_inventory).length,
      });
      loadQuantities();
    } finally {
      setLoading(false);
    }
  };

  // ===== CHARGEMENT INITIAL (groupes + quantités + user) =====
  useEffect(() => {
    loadDuplicates();
    loadProductGroups();
    loadQuantities();
    loadPanelStatuses();
    // Récupérer l'utilisateur authentifié
    supabase.auth.getUser().then(({ data: { user } }) => {
      if (user) setCurrentUser(user);
    });
  }, []);

  // ===== DEBOUNCE RECHERCHE =====
  useEffect(() => {
    // Nettoyer le timer précédent
    if (searchTimerRef.current) {
      clearTimeout(searchTimerRef.current);
    }

    // Si moins de 2 caractères, revenir à idle
    if (searchTerm.length < 2) {
      if (loadMode === 'search') {
        if (catFilterActive(catFilterRef.current)) {
          loadCatalogFiltered(catFilterRef.current);
        } else {
          setDisplayItems([]);
          setLoadMode('idle');
          setItemCount({ products: 0, nonInventory: 0 });
        }
      }
      return;
    }

    // Debounce 300ms
    setSearchLoading(true);
    searchTimerRef.current = setTimeout(() => {
      performSearch(searchTerm);
    }, 300);

    return () => {
      if (searchTimerRef.current) {
        clearTimeout(searchTimerRef.current);
      }
    };
  }, [searchTerm]);

  // ===== CHARGER LES GROUPES DISTINCTS =====
  const loadProductGroups = async () => {
    try {
      const response = await fetch('/api/products/groups');
      const result = await response.json();
      if (result.success) {
        setProductGroups(result.data);
      }
    } catch (error) {
      console.error('Erreur chargement groupes:', error);
    }
  };

  // ===== FILTRES DU CATALOGUE (catégorie, marque, tenu en stock, à classer) =====
  const catFilterActive = (flt) => !!(flt.category || flt.manufacturer || flt.stocked || flt.todo);

  const catalogQuery = (flt) => {
    let query = '';
    if (flt.category) query += `&category=${flt.category}`;
    if (flt.manufacturer) query += `&manufacturer=${flt.manufacturer}`;
    if (flt.stocked) query += `&stocked=${flt.stocked}`;
    if (flt.todo) query += '&status=a_valider';
    return query;
  };

  // Même filtre appliqué aux listes déjà chargées (« Charger tout », par groupe, doublons…)
  const matchesCatFilter = (item) => {
    const flt = catFilter;
    if (flt.category) {
      const cat = catalog.byId.get(item.category_id);
      if (!cat || (cat.id !== flt.category && cat.parent_id !== flt.category)) return false;
    }
    if (flt.manufacturer === 'none' && item.manufacturer_id != null) return false;
    if (flt.manufacturer && flt.manufacturer !== 'none' && item.manufacturer_id !== flt.manufacturer) return false;
    if (flt.stocked === 'yes' && item.is_non_inventory) return false;
    if (flt.stocked === 'no' && !item.is_non_inventory) return false;
    if (flt.todo && item.category_status !== 'a_valider') return false;
    return true;
  };

  const loadCatalogFiltered = async (flt) => {
    try {
      setLoading(true);
      loadQuantities();
      const response = await fetch(`/api/products/search?mode=filter${catalogQuery(flt)}`, { cache: 'no-store' });
      const result = await response.json();
      if (!result.success) throw new Error(result.error || 'Erreur');
      setDisplayItems(result.data);
      setLoadMode('catalog');
      setSelectedLoadGroup('');
      setItemCount({
        products: result.data.filter(i => !i.is_non_inventory).length,
        nonInventory: result.data.filter(i => !!i.is_non_inventory).length,
      });
      if (result.truncated) showToast('Liste limitée aux 3000 premiers produits: ajoutez un filtre', 'error');
    } catch (error) {
      console.error('Erreur filtre catalogue:', error);
      showToast('Erreur lors du chargement des produits filtrés', 'error');
    } finally {
      setLoading(false);
    }
  };

  const changeCatFilter = (patch) => {
    const next = { ...catFilterRef.current, ...patch };
    catFilterRef.current = next;
    setCatFilter(next);
    setSelectedCodes(new Set());
    if (searchTerm.length >= 2) {
      performSearch(searchTerm);                       // recherche + filtres, côté serveur
    } else if (catFilterActive(next)) {
      if (loadMode === 'idle' || loadMode === 'catalog') loadCatalogFiltered(next);
    } else if (loadMode === 'catalog') {
      clearResults();
    }
  };

  // ===== CLASSEMENT (un produit ou plusieurs) =====
  const applyClassification = async (codes, payload) => {
    if (!codes || codes.length === 0) return false;
    try {
      setClassifying(true);
      const response = await fetch('/api/products/classify', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ codes, ...payload }),
      });
      const result = await response.json();
      if (!response.ok || !result.success) throw new Error(result.error || 'Erreur');
      const byCode = new Map((result.data || []).map((row) => [row.product_id, row]));
      setDisplayItems(prev => prev.map(item => (byCode.has(item.product_id) ? { ...item, ...byCode.get(item.product_id) } : item)));
      setSelectedCodes(new Set());
      catalog.reload();
      const skipped = result.skipped ? ` (${result.skipped} sans suggestion, laissés tels quels)` : '';
      showToast(`${result.updated} produit(s) classé(s)${skipped}`, 'success');
      return true;
    } catch (error) {
      console.error('Erreur classement:', error);
      showToast(error.message || 'Le classement n\'a pas été enregistré', 'error');
      return false;
    } finally {
      setClassifying(false);
    }
  };

  // ===== SUPPRESSION EN LOT (toujours vérifiée par le serveur, puis confirmée) =====
  const openBulkDelete = async () => {
    const codes = [...selectedCodes];
    if (codes.length === 0) return;
    setBulkDelete({ loading: true, data: null, deleting: false, error: '' });
    try {
      const response = await fetch('/api/products/bulk-delete', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ codes }),
      });
      const result = await response.json();
      if (!response.ok || !result.success) throw new Error(result.details || result.error || 'Erreur');
      setBulkDelete({ loading: false, data: result.data, deleting: false, error: '' });
    } catch (error) {
      setBulkDelete({ loading: false, data: null, deleting: false, error: error.message || 'Vérification impossible' });
    }
  };

  const confirmBulkDelete = async () => {
    const codes = (bulkDelete?.data?.deletable || []).map((p) => p.product_id);
    if (codes.length === 0) return;
    setBulkDelete(prev => ({ ...prev, deleting: true, error: '' }));
    try {
      const response = await fetch('/api/products/bulk-delete', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          codes,
          confirm: true,
          deleted_by: currentUser?.email ? currentUser.email.split('@')[0] : null,
        }),
      });
      const result = await response.json();
      if (!response.ok || !result.success) throw new Error(result.details || result.error || 'Erreur');
      const gone = new Set(result.data.deleted || []);
      setDisplayItems(prev => prev.filter(item => !gone.has(item.product_id)));
      setSelectedCodes(new Set());
      setBulkDelete(null);
      catalog.reload();
      showToast(`${gone.size} produit(s) supprimé(s)`, 'success');
    } catch (error) {
      setBulkDelete(prev => ({ ...prev, deleting: false, error: error.message || 'La suppression a échoué' }));
    }
  };

  const toggleSelected = (code) => {
    setSelectedCodes(prev => {
      const next = new Set(prev);
      if (next.has(code)) next.delete(code); else next.add(code);
      return next;
    });
  };

  const applyBulk = async () => {
    const payload = {};
    if (bulkCategory) payload.category_id = bulkCategory;
    if (bulkBrand !== undefined) payload.manufacturer_id = bulkBrand;
    if (Object.keys(payload).length === 0) {
      showToast('Choisissez une catégorie ou une marque à appliquer', 'error');
      return;
    }
    const ok = await applyClassification([...selectedCodes], payload);
    if (ok) { setBulkCategory(null); setBulkBrand(undefined); }
  };

  // ===== RECHERCHE SERVEUR =====
  const performSearch = async (term) => {
    try {
      setSearchLoading(true);
      loadQuantities(); // Rafraîchir en commande/réservé (peut avoir changé depuis le montage)
      const response = await fetch(`/api/products/search?mode=search&search=${encodeURIComponent(term)}${catalogQuery(catFilterRef.current)}`);
      const result = await response.json();

      if (result.success) {
        setDisplayItems(result.data);
        setLoadMode('search');
        setItemCount({
          products: result.data.filter(i => !i.is_non_inventory).length,
          nonInventory: result.data.filter(i => !!i.is_non_inventory).length,
        });
      } else {
        console.error('Erreur recherche:', result.error);
      }
    } catch (error) {
      console.error('Erreur recherche:', error);
    } finally {
      setSearchLoading(false);
    }
  };

  // ===== CHARGER TOUT =====
  const loadAll = async () => {
    try {
      setLoading(true);
      setSearchTerm('');
      loadQuantities(); // Rafraîchir en commande/réservé (peut avoir changé depuis le montage)
      const response = await fetch('/api/products/search?mode=all');
      const result = await response.json();

      if (result.success) {
        setDisplayItems(result.data);
        setLoadMode('all');
        setItemCount({
          products: result.data.filter(i => !i.is_non_inventory).length,
          nonInventory: result.data.filter(i => !!i.is_non_inventory).length,
        });
      } else {
        alert('Erreur lors du chargement: ' + result.error);
      }
    } catch (error) {
      console.error('Erreur charger tout:', error);
      alert('Erreur lors du chargement de l\'inventaire');
    } finally {
      setLoading(false);
    }
  };

  // ===== CHARGER PAR GROUPE =====
  const loadByGroup = async (group) => {
    if (!group) return;
    try {
      setLoading(true);
      setSelectedLoadGroup(group);
      setSearchTerm('');
      loadQuantities(); // Rafraîchir en commande/réservé (peut avoir changé depuis le montage)
      const response = await fetch(`/api/products/search?mode=group&group=${encodeURIComponent(group)}`);
      const result = await response.json();

      if (result.success) {
        setDisplayItems(result.data);
        setLoadMode('group');
        setItemCount({
          products: result.data.filter(i => !i.is_non_inventory).length,
          nonInventory: result.data.filter(i => !!i.is_non_inventory).length,
        });
      } else {
        alert('Erreur lors du chargement: ' + result.error);
      }
    } catch (error) {
      console.error('Erreur charger groupe:', error);
      alert('Erreur lors du chargement du groupe');
    } finally {
      setLoading(false);
    }
  };

  // ===== PANNEAU VIRTUEL =====
  const isPanelActive = (code) => panelStatuses[code] === 'ok' || panelStatuses[code] === 'missing';

  const matchesPanelFilter = (item) => {
    if (!panelFilter) return true;
    const status = panelStatuses[item.product_id];
    if (panelFilter === 'yes') return status === 'ok' || status === 'missing';
    if (panelFilter === 'missing') return status === 'missing';
    return status !== 'ok' && status !== 'missing'; // 'no'
  };

  const loadPanelStatuses = async () => {
    try {
      const response = await fetch('/api/panel-specs?mode=status');
      const result = await response.json();
      if (response.ok && result.success) setPanelStatuses(result.statuses || {});
      else console.error('Erreur statuts Panneau virtuel:', result.error);
    } catch (error) {
      console.error('Erreur statuts Panneau virtuel:', error);
    }
  };

  // Filtre « oui » / « dimensions manquantes »: charge toutes les fiches concernées.
  // Filtre « non »: s'applique à la liste déjà affichée (recherche, groupe, tout).
  const changePanelFilter = async (value) => {
    setPanelFilter(value);
    if (value !== 'yes' && value !== 'missing') {
      if (loadMode === 'panel') clearResults();
      if (value === 'no' && (loadMode === 'idle' || loadMode === 'panel')) {
        showToast('Cherchez un produit ou chargez un groupe: le filtre s\'applique à la liste affichée', 'success');
      }
      return;
    }
    try {
      setLoading(true);
      setSearchTerm('');
      loadQuantities();
      const response = await fetch(`/api/panel-specs?mode=products&filter=${value}`);
      const result = await response.json();
      if (!response.ok || !result.success) throw new Error(result.error || 'Erreur');
      setPanelStatuses(result.statuses || {});
      setDisplayItems(result.data);
      setLoadMode('panel');
      setItemCount({
        products: result.data.filter(i => !i.is_non_inventory).length,
        nonInventory: result.data.filter(i => !!i.is_non_inventory).length,
      });
    } catch (error) {
      console.error('Erreur filtre Panneau virtuel:', error);
      showToast('Erreur lors du chargement des fiches Panneau virtuel', 'error');
    } finally {
      setLoading(false);
    }
  };

  // Case « Panneau virtuel » de la fiche: enregistrée tout de suite.
  // Décocher met la fiche inactive — les dimensions saisies sont conservées.
  const togglePanelActive = async (item, active) => {
    if (panelToggling) return;
    if (!active && panelDirty && !window.confirm('La fiche Panneau virtuel a des modifications non enregistrées. Continuer ?')) return;
    setPanelToggling(true);
    try {
      const body = { product_code: item.product_id, active, updated_by: currentUser?.id || null };
      // Nouvelle fiche: un « BOITIER » démarre en type Boîtier
      if (active && !panelStatuses[item.product_id] && /bo[iî]tier|enclosure/i.test(item.description || '')) {
        body.kind = 'enclosure';
      }
      const response = await fetch('/api/panel-specs', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      const result = await response.json();
      if (!response.ok || !result.success) throw new Error([result.error, result.details].filter(Boolean).join(' — ') || 'Erreur');
      setPanelStatuses(prev => ({ ...prev, [item.product_id]: result.status }));
      if (active) {
        setModalTab('panel');
      } else {
        setPanelDirty(false);
        if (modalTab === 'panel') setModalTab('edit');
      }
    } catch (error) {
      console.error('Erreur case Panneau virtuel:', error);
      showToast(`Panneau virtuel: ${error.message}`, 'error');
    } finally {
      setPanelToggling(false);
    }
  };

  // Changement d'onglet: ne pas perdre une fiche Panneau virtuel en cours de saisie
  const switchModalTab = (tab) => {
    if (tab === modalTab) return;
    if (modalTab === 'panel' && panelDirty) {
      if (!window.confirm('La fiche Panneau virtuel a des modifications non enregistrées. Quitter l\'onglet sans enregistrer ?')) return;
      setPanelDirty(false);
    }
    setModalTab(tab);
  };

  // ===== EFFACER / RETOUR IDLE =====
  const clearResults = () => {
    setSearchTerm('');
    setDisplayItems([]);
    setLoadMode('idle');
    setSelectedLoadGroup('');
    setItemCount({ products: 0, nonInventory: 0 });
    setSelectedCodes(new Set());
  };

  // ===== CHARGER QUANTITÉS (en commande + réservé + détail par doc) =====
  // Via API serveur (supabaseAdmin) car work_order_materials a une RLS SELECT
  // qui bloque les lectures client-side.
  const loadQuantities = async () => {
    try {
      const response = await fetch('/api/inventory/reservations');
      if (!response.ok) {
        console.error('Erreur chargement réservations:', response.status);
        return;
      }
      const result = await response.json();
      if (result.success) {
        setQuantityMap(result.quantities || {});
        setReservationDetails(result.details || {});
      } else {
        console.error('Erreur API réservations:', result.error);
      }
    } catch (error) {
      console.error('Erreur chargement quantités:', error);
    }
  };

  // ===== CHARGER ITEMS AVEC RÉSERVATIONS (filtre diagnostic) =====
  // ===== Recalcul des coûtants achetés en USD =====
  const openUsdRecalc = async () => {
    setRecalcLoading(true);
    setRecalcError('');
    setRecalcPreview(null);
    setShowUsdRecalcModal(true);
    try {
      const params = new URLSearchParams({
        rate: String(exchange.rate),
        fee: String(exchange.feePercent),
      });
      const res = await fetch(`/api/products/recalc-usd?${params.toString()}`);
      const result = await res.json();
      if (!res.ok || !result.success) {
        setRecalcError(result.error || 'Aperçu impossible');
      } else {
        setRecalcPreview(result);
      }
    } catch (err) {
      setRecalcError(err.message);
    } finally {
      setRecalcLoading(false);
    }
  };

  const applyUsdRecalc = async () => {
    setRecalcApplying(true);
    setRecalcError('');
    try {
      const res = await fetch('/api/products/recalc-usd', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ rate: exchange.rate, fee_percent: exchange.feePercent }),
      });
      const result = await res.json();
      if (!res.ok || result.failed_count > 0) {
        setRecalcError(
          result.error ||
            `${result.failed_count} article(s) non mis à jour: ${(result.failed || [])
              .map(f => `${f.product_id} (${f.error})`)
              .join(', ')}`
        );
        if (!result.updated_count) return;
      }
      showToast(
        `${result.updated_count} coûtant(s) recalculé(s)` +
          (result.unchanged_count ? ` — ${result.unchanged_count} déjà à jour` : '')
      );
      if (!result.failed_count) {
        setShowUsdRecalcModal(false);
        setRecalcPreview(null);
      }
      // Rafraîchir l'affichage courant
      if (loadMode === 'search' && searchTerm.length >= 2) performSearch(searchTerm);
      else if (loadMode === 'all') loadAll();
    } catch (err) {
      setRecalcError(err.message);
    } finally {
      setRecalcApplying(false);
    }
  };

  const loadReservedOnly = async () => {
    const reservedIds = Object.keys(reservationDetails).filter(
      pid => (quantityMap[pid]?.reserved || 0) > 0
    );
    if (reservedIds.length === 0) {
      showToast('Aucun item réservé', 'success');
      return;
    }
    try {
      setLoading(true);
      setSearchTerm('');
      const { data: products, error: reservedErr } = await supabase
        .from('products').select('*').in('product_id', reservedIds);
      if (reservedErr) throw reservedErr;
      const merged = (products || []).map(p => ({ ...p, _source: 'products' }));
      setDisplayItems(merged);
      setLoadMode('reserved');
      setItemCount({
        products: merged.filter(i => !i.is_non_inventory).length,
        nonInventory: merged.filter(i => !!i.is_non_inventory).length,
      });
    } catch (err) {
      console.error('Erreur chargement items réservés:', err);
      showToast('Erreur lors du chargement des items réservés', 'error');
    } finally {
      setLoading(false);
    }
  };

  // ===== UPLOAD INVENTAIRE =====

  // ===== FORMATAGE =====
  const formatMovementDate = (dateString) => {
    if (!dateString) return 'N/A';
    return new Date(dateString).toLocaleDateString('fr-CA', {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit'
    });
  };

  const formatCurrency = (amount) => {
    return new Intl.NumberFormat('en-CA', {
      style: 'currency',
      currency: 'CAD'
    }).format(amount || 0);
  };

  // Date courte fr-CA pour l'historique des prix (ex: 7 août 2026)
  const formatPriceDate = (value) => {
    if (!value) return null;
    return new Date(value).toLocaleDateString('fr-CA', {
      year: 'numeric', month: 'short', day: 'numeric', timeZone: 'America/Toronto',
    });
  };

  const getMarginColor = (costPrice, sellingPrice) => {
    const cost = parseFloat(costPrice) || 0;
    const selling = parseFloat(sellingPrice) || 0;
    if (cost === 0) return 'text-gray-400';
    const margin = ((selling - cost) / cost) * 100;
    if (margin < 10) return 'text-red-600';
    if (margin < 25) return 'text-yellow-600';
    return 'text-green-600';
  };

  const getMarginPercentage = (costPrice, sellingPrice) => {
    const cost = parseFloat(costPrice) || 0;
    const selling = parseFloat(sellingPrice) || 0;
    if (cost === 0) return '-%';
    const margin = ((selling - cost) / cost) * 100;
    return `${margin.toFixed(1)}%`;
  };

  // ===== MODAL ÉDITION =====
  // Case « Produit assemblé (kit) »: écrite tout de suite dans la fiche, puis ouvre l'onglet « Composantes ».
  // Décocher ne supprime jamais les composantes déjà saisies (elles ne servent plus tant que la case est décochée).
  const toggleKit = async (item, checked) => {
    if (!item?.product_id || kitToggling) return;
    if (!checked && !window.confirm(`Décocher « ${KIT_FIELD_LABEL} » pour ${item.product_id} ?\n\nCe produit sortira de l'inventaire comme un produit ordinaire (ses composantes restent enregistrées).`)) return;
    setKitToggling(true);
    try {
      const { data, error } = await supabase
        .from('products')
        .update({ is_kit: checked })
        .eq('product_id', item.product_id)
        .select('product_id, is_kit');
      if (error) throw error;
      if (!data || data.length === 0) throw new Error('aucune ligne modifiée');
      const patch = { is_kit: !!data[0].is_kit };
      setEditingItem(prev => (prev ? { ...prev, ...patch } : prev));
      setDisplayItems(prev => prev.map(it => (it.product_id === item.product_id ? { ...it, ...patch } : it)));
      if (checked) setModalTab('kit');
      else if (modalTab === 'kit') setModalTab('edit');
    } catch (err) {
      console.error('Erreur case Produit assemblé:', err);
      alert(`Impossible de modifier « ${KIT_FIELD_LABEL} »: ${err.message || err}\n\n(Si le message parle d'une colonne « is_kit » inconnue, la migration 20261215_create_product_kits.sql n'est pas encore appliquée dans Supabase.)`);
    } finally {
      setKitToggling(false);
    }
  };

  const openEditModal = async (item, initialTab = 'edit') => {
    setEditingItem(item);
    setEditForm({
      code: item.product_id || '',
      unit: item.unit || '',
      description: item.description || '',
      supplier: item.supplier || '',
      cost_price: item.cost_price?.toString() || '',
      selling_price: item.selling_price?.toString() || '',
      stock_qty: item.stock_qty?.toString() || '',
      stocked: !item.is_non_inventory,
      category_id: item.category_id ?? null,
      manufacturer_id: item.manufacturer_id ?? null,
      purchase_currency: item.purchase_currency === CURRENCY_USD ? CURRENCY_USD : CURRENCY_CAD,
      cost_price_usd: item.cost_price_usd != null ? item.cost_price_usd.toString() : '',
      fx_rate_used: item.fx_rate_used ?? null,
      fx_fee_percent_used: item.fx_fee_percent_used ?? null
    });
    setModalTab(initialTab);
    // Load movement history in background
    setHistoryLoading(true);
    setHistoryMovements([]);
    try {
      const { data: movements, error } = await supabase
        .from('inventory_movements')
        .select('*')
        .eq('product_id', item.product_id)
        .order('created_at', { ascending: false })
        .limit(100);
      if (!error) setHistoryMovements(movements || []);
    } catch (err) {
      console.error('Erreur chargement historique:', err);
    } finally {
      setHistoryLoading(false);
    }
  };

  const closeEditModal = () => {
    if (panelDirty && !window.confirm('La fiche Panneau virtuel a des modifications non enregistrées. Fermer sans enregistrer ?')) return;
    setPanelDirty(false);
    setEditingItem(null);
    setEditForm({
      code: '',
      unit: '',
      description: '',
      supplier: '',
      cost_price: '',
      selling_price: '',
      stock_qty: '',
      stocked: true,
      category_id: null,
      manufacturer_id: null,
      purchase_currency: CURRENCY_CAD,
      cost_price_usd: '',
      fx_rate_used: null,
      fx_fee_percent_used: null
    });
    setModalTab('edit');
    setMarginPercent('');
  };

  const saveChanges = async () => {
    if (!editingItem) return;

    try {
      setSaving(true);

      // ===== Renommage du code (product_id) si modifié =====
      // Passe par un endpoint serveur (cascade sur mouvements + matériaux BT/BL)
      // car product_id est une référence texte sans contrainte FK.
      const oldCode = editingItem.product_id;
      const newCode = (editForm.code || '').trim();
      const codeChanged = newCode && newCode !== oldCode;

      if (codeChanged) {
        const renameRes = await fetch('/api/products/rename', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            oldCode,
            newCode,
            source: 'products',
          }),
        });
        const renameResult = await renameRes.json();
        if (!renameRes.ok || !renameResult.success) {
          showToast(renameResult.error || 'Erreur lors du changement de code', 'error');
          setSaving(false);
          return;
        }
      }

      // Code cible pour toutes les mises à jour suivantes
      const targetCode = codeChanged ? newCode : oldCode;

      const updates = {
        unit: (editForm.unit || '').trim() || null,
        description: editForm.description.trim().toUpperCase(),
        supplier: editForm.supplier.trim() || null,
        cost_price: parseFloat(editForm.cost_price) || 0,
        selling_price: parseFloat(editForm.selling_price) || 0,
        stock_qty: parseFloat(editForm.stock_qty) || 0,
      };

      // Price shift: décaler l'historique si le prix change
      const priceShiftUpdates = buildPriceShiftUpdates(editingItem, {
        cost_price: updates.cost_price,
        selling_price: updates.selling_price,
      });
      Object.assign(updates, priceShiftUpdates);

      // Devise d'achat (USD): cost_price reste en CAD, on mémorise juste l'origine.
      // safeCurrencyUpdates renvoie {} tant que la migration n'est pas passée,
      // pour ne jamais faire échouer une sauvegarde qui marchait avant.
      Object.assign(updates, await safeCurrencyUpdates(supabase, {
        currency: editForm.purchase_currency,
        usdAmount: editForm.cost_price_usd,
        marketRate: exchange.rate,
        feePercent: exchange.feePercent,
      }));

      // Détecter les changements pour l'email
      const changes = [];
      const oldCost = parseFloat(editingItem.cost_price) || 0;
      const oldSelling = parseFloat(editingItem.selling_price) || 0;
      const oldQty = parseFloat(editingItem.stock_qty) || 0;
      const oldDescription = editingItem.description || '';
      const oldSupplier = editingItem.supplier || '';
      const oldUnit = editingItem.unit || '';

      if (codeChanged) {
        changes.push(`Code: "${oldCode}" → "${newCode}"`);
      }
      if ((updates.unit || '') !== oldUnit) {
        changes.push(`Unité: "${oldUnit}" → "${updates.unit || ''}"`);
      }
      if (updates.description !== oldDescription) {
        changes.push(`Description: "${oldDescription}" → "${updates.description}"`);
      }
      if ((updates.supplier || '') !== oldSupplier) {
        changes.push(`Fournisseur: "${oldSupplier}" → "${updates.supplier || ''}"`);
      }
      if (updates.cost_price !== oldCost) {
        const usdNote =
          updates.purchase_currency === CURRENCY_USD && updates.cost_price_usd
            ? ` (${parseFloat(updates.cost_price_usd).toFixed(2)} USD converti)`
            : '';
        changes.push(`Prix coûtant: ${oldCost.toFixed(2)}$ → ${updates.cost_price.toFixed(2)}$${usdNote}`);
      }
      const oldCurrency = editingItem.purchase_currency === CURRENCY_USD ? CURRENCY_USD : CURRENCY_CAD;
      if (updates.purchase_currency !== oldCurrency) {
        changes.push(`Devise d'achat: ${oldCurrency} → ${updates.purchase_currency}`);
      }
      if (updates.selling_price !== oldSelling) {
        changes.push(`Prix vendant: ${oldSelling.toFixed(2)}$ → ${updates.selling_price.toFixed(2)}$`);
      }
      if (updates.stock_qty !== oldQty) {
        changes.push(`Quantité: ${oldQty} → ${updates.stock_qty}`);
      }

      // Catégorie et marque (choisies à la main: le classement automatique n'y touchera plus)
      if ((editForm.category_id ?? null) !== (editingItem.category_id ?? null) && editForm.category_id != null) {
        updates.category_id = editForm.category_id;
        updates.category_status = catalog.isUnclassified(editForm.category_id) ? 'a_valider' : 'manuel';
        updates.category_suggestion_id = null;
        updates.category_alt_id = null;
        changes.push(`Catégorie: "${catalog.categoryLabel(editingItem.category_id, { full: true })}" → "${catalog.categoryLabel(editForm.category_id, { full: true })}"`);
      }
      if ((editForm.manufacturer_id ?? null) !== (editingItem.manufacturer_id ?? null)) {
        updates.manufacturer_id = editForm.manufacturer_id ?? null;
        changes.push(`Marque: "${catalog.brandName(editingItem.manufacturer_id)}" → "${catalog.brandName(editForm.manufacturer_id)}"`);
      }

      // Tenu en stock oui / non: simple attribut de la fiche (aucun effet sur le calcul du stock)
      const wasStocked = !editingItem.is_non_inventory;
      if (editForm.stocked !== wasStocked) {
        updates.is_non_inventory = !editForm.stocked;
        changes.push(`${STOCKED_FIELD_LABEL}: ${wasStocked ? 'oui' : 'non'} → ${editForm.stocked ? 'oui' : 'non'}`);
      }

      const { data, error } = await supabase
        .from('products')
        .update(updates)
        .eq('product_id', targetCode)
        .select();

      if (error) throw error;

      // Créer un mouvement d'inventaire si la quantité a changé
      const qtyDiff = updates.stock_qty - oldQty;
      if (qtyDiff !== 0) {
        const userLabel = currentUser?.email
          ? currentUser.email.split('@')[0]
          : 'utilisateur';
        try {
          await supabase
            .from('inventory_movements')
            .insert({
              product_id: targetCode,
              product_description: updates.description,
              product_group: editingItem.product_group || '',
              unit: updates.unit || 'UN',
              movement_type: qtyDiff > 0 ? 'IN' : 'OUT',
              quantity: Math.abs(qtyDiff),
              unit_cost: updates.cost_price,
              total_cost: Math.abs(qtyDiff) * updates.cost_price,
              reference_type: 'manual_edit',
              reference_id: null,
              reference_number: null,
              notes: `Modification manuelle (${oldQty} → ${updates.stock_qty}) par ${userLabel}`,
              created_at: new Date().toISOString()
            });
        } catch (movementErr) {
          console.error('Erreur création mouvement inventaire:', movementErr);
        }
      }

      // Envoyer email si des changements ont été faits
      if (changes.length > 0) {
        try {
          await fetch('/api/send-inventory-change', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              productId: targetCode,
              description: updates.description,
              changes: changes,
              type: editForm.stocked ? STOCKED_LABEL : SPECIAL_ORDER_LABEL
            })
          });
        } catch (emailError) {
          console.error('Erreur envoi email:', emailError);
        }
      }

      // Mettre à jour localement dans displayItems
      if (data && data.length > 0) {
        const updatedItem = { ...data[0], _source: editingItem._source };
        if ('category_id' in updates || 'manufacturer_id' in updates) catalog.reload();

        setDisplayItems(prev =>
          prev.map(item =>
            // On matche sur l'ANCIEN code (l'item en mémoire) car le code a pu changer
            item.product_id === oldCode && item._source === updatedItem._source
              ? updatedItem
              : item
          )
        );

        showToast('Modifications sauvegardées');
      }

      closeEditModal();

    } catch (error) {
      console.error('Erreur sauvegarde:', error);
      showToast('Erreur lors de la sauvegarde', 'error');
    } finally {
      setSaving(false);
    }
  };

  // ===== SUPPRESSION D'UNE FICHE (DOUBLONS) =====
  const deleteParams = (item) => {
    return { source: 'products', code: item.product_id };
  };

  // Ouvre la fenêtre et lance la vérification (mouvements, historique de prix, documents)
  const openDeleteModal = async (item) => {
    if (!item) return;
    setDeleteTarget(item);
    setDeleteCheck(null);
    setDeleteError('');
    setDeleteLoading(true);
    try {
      const res = await fetch(`/api/products/delete?${new URLSearchParams(deleteParams(item))}`, { cache: 'no-store' });
      const result = await res.json().catch(() => ({}));
      if (!res.ok || !result.success) {
        throw new Error([result.error, result.details].filter(Boolean).join(' — ') || 'Vérification impossible');
      }
      setDeleteCheck(result.data);
    } catch (err) {
      console.error('Erreur vérification suppression:', err);
      setDeleteError(err.message || 'Vérification impossible');
    } finally {
      setDeleteLoading(false);
    }
  };

  const closeDeleteModal = () => {
    if (deleting) return;
    setDeleteTarget(null);
    setDeleteCheck(null);
    setDeleteError('');
  };

  const confirmDeleteProduct = async () => {
    // Jamais de suppression sans vérification réussie affichée à l'écran
    if (!deleteTarget || !deleteCheck || deleting) return;
    const item = deleteTarget;
    setDeleting(true);
    setDeleteError('');
    try {
      const res = await fetch('/api/products/delete', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(deleteParams(item)),
      });
      const result = await res.json().catch(() => ({}));
      if (!res.ok || !result.success) {
        throw new Error([result.error, result.details].filter(Boolean).join(' — ') || 'Suppression refusée');
      }

      // Retirer UNIQUEMENT la fiche supprimée (un doublon du même code reste affiché)
      setDisplayItems(prev => prev.filter(p => {
        if (p._source !== item._source || p.product_id !== item.product_id) return true;
        if (item._source !== 'products' && item.id != null) return p.id !== item.id;
        return false;
      }));
      setItemCount(prev => ({
        products: Math.max(0, prev.products - (item.is_non_inventory ? 0 : 1)),
        nonInventory: Math.max(0, prev.nonInventory - (item.is_non_inventory ? 1 : 0)),
      }));

      setDeleteTarget(null);
      setDeleteCheck(null);
      closeEditModal();
      loadDuplicates();
      loadPanelStatuses();
      showToast(`Produit ${item.product_id} supprimé`);
    } catch (err) {
      console.error('Erreur suppression produit:', err);
      setDeleteError(err.message || 'Suppression refusée');
    } finally {
      setDeleting(false);
    }
  };

  // ===== FUSION DE DOUBLONS =====
  const isSameListItem = (a, b) => {
    if (!a || !b || a._source !== b._source || a.product_id !== b.product_id) return false;
    if (a._source !== 'products' && a.id != null && b.id != null) return a.id === b.id;
    return true;
  };

  const handleMerged = ({ removed, kept, product }) => {
    // Retirer la fiche supprimée, rafraîchir la fiche conservée si elle est à l'écran
    setDisplayItems(prev => prev
      .filter(p => !isSameListItem(p, removed))
      .map(p => (isSameListItem(p, kept) && product ? { ...product, _source: kept._source } : p)));
    setItemCount(prev => ({
      products: Math.max(0, prev.products - (removed.is_non_inventory ? 0 : 1)),
      nonInventory: Math.max(0, prev.nonInventory - (removed.is_non_inventory ? 1 : 0)),
    }));
    setMergeItem(null);
    setDeleteTarget(null);
    setDeleteCheck(null);
    closeEditModal();
    loadQuantities();
    loadDuplicates();
    loadPanelStatuses();
    showToast(`${removed.product_id} fusionné dans ${kept.product_id}`);
  };

  const movementTypeLabel = (type) => ({
    supplier_purchase: 'Achat fournisseur',
    work_order: 'Bon de travail',
    delivery_note: 'Bon de livraison',
    delivery_slip: 'Bon de livraison',
    direct_receipt: 'Réception directe',
    adjustment: 'Ajustement',
    manual_edit: 'Modification manuelle',
    invoice: 'Facture (correction)',
    deduction: DEDUCTION_LABEL,
  }[type] || type || '');

  // Liste affichée, après le filtre « Panneau virtuel »
  const catFiltering = catFilterActive(catFilter);
  const visibleItems = displayItems.filter(item => (!panelFilter || matchesPanelFilter(item)) && (!catFiltering || matchesCatFilter(item)));

  // ===== LABEL DU MODE ACTIF =====
  const getModeLabel = () => {
    switch (loadMode) {
      case 'search':
        return `Résultats pour "${searchTerm}"`;
      case 'all':
        return 'Tous les produits';
      case 'group':
        return `Groupe: ${selectedLoadGroup}`;
      case 'catalog':
        return catFilter.todo ? 'Produits à classer' : 'Produits filtrés';
      case 'duplicates':
        return 'Doublons (codes semblables)';
      case 'reserved':
        return 'Items avec réservations (BT/BL non signés)';
      case 'panel':
        return panelFilter === 'missing' ? 'Panneau virtuel: dimensions manquantes' : 'Panneau virtuel: fiches actives';
      default:
        return null;
    }
  };

  // ===== LABEL STATUT BT/BL (pour modal diagnostic) =====
  const getDocStatusLabel = (status) => {
    const labels = {
      draft: 'Brouillon',
      ready_for_signature: 'À signer',
      signed: 'Signé',
      pending_send: 'En attente',
      sent: 'Envoyé',
      completed: 'Terminé',
      in_progress: 'En cours',
    };
    return labels[status] || status;
  };

  // ===== RENDU =====
  return (
    <div className="max-w-6xl 2xl:max-w-none mx-auto p-2 sm:p-4 space-y-3">

      {/* En-tête */}
      <div className="bg-gradient-to-r from-blue-500 via-purple-500 to-indigo-500 rounded-lg shadow-lg p-3 text-white">
        <div className="flex items-center justify-between">
          <div className="flex-1">
            <h2 className="text-xl font-bold">Gestion Inventaire</h2>
            <p className="text-white/90 text-sm mt-1">
              Recherchez ou chargez vos produits
            </p>
          </div>

          <div className="flex gap-2">
            {loadMode !== 'idle' && (
              <button
                onClick={clearResults}
                className="px-3 py-2 bg-white/10 border border-white/20 rounded-lg text-xs font-medium hover:bg-white/20 flex items-center"
                title="Effacer et revenir à l'accueil"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Barre de recherche + Options de chargement */}
      <div className="bg-white dark:bg-gray-900 rounded-lg shadow-md p-3 space-y-3">
        {/* Recherche */}
        <div className="relative">
          <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 text-gray-400 w-5 h-5" />
          <input
            type="text"
            placeholder="Rechercher par code ou description (min. 2 caractères)..."
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            autoCorrect="off"
            autoCapitalize="off"
            spellCheck={false}
            className="w-full pl-10 pr-10 py-3 rounded-lg border-gray-300 dark:border-gray-600 dark:bg-gray-800 dark:text-gray-100 shadow-sm focus:border-blue-500 focus:ring-blue-500 text-base"
          />
          {searchLoading && (
            <Loader2 className="absolute right-3 top-1/2 transform -translate-y-1/2 text-blue-500 w-5 h-5 animate-spin" />
          )}
          {searchTerm && !searchLoading && (
            <button
              onClick={() => { setSearchTerm(''); if (loadMode === 'search') clearResults(); }}
              className="absolute right-3 top-1/2 transform -translate-y-1/2 text-gray-400 hover:text-gray-600"
            >
              <X className="w-5 h-5" />
            </button>
          )}
        </div>

        {/* Boutons de chargement */}
        <div className="flex flex-col sm:flex-row gap-2">
          {/* Dropdown charger par groupe */}
          <div className="flex-1 relative">
            <select
              value=""
              onChange={(e) => { if (e.target.value) loadByGroup(e.target.value); }}
              className="w-full px-3 py-3 rounded-lg border-gray-300 dark:border-gray-600 dark:bg-gray-800 dark:text-gray-100 shadow-sm focus:border-blue-500 focus:ring-blue-500 text-sm appearance-none bg-white dark:bg-gray-800 cursor-pointer"
              disabled={loading}
            >
              <option value="">Charger par groupe...</option>
              {productGroups.map(group => (
                <option key={group} value={group}>{group}</option>
              ))}
            </select>
            <FolderOpen className="absolute right-3 top-1/2 transform -translate-y-1/2 text-gray-400 w-4 h-4 pointer-events-none" />
          </div>

          {/* Nouveau produit */}
          <button
            type="button"
            onClick={() => setShowNewProduct(true)}
            className="px-4 py-3 bg-blue-600 hover:bg-blue-700 text-white rounded-lg text-sm font-medium flex items-center justify-center gap-2 min-w-[140px] min-h-[44px]"
            title="Créer une nouvelle fiche produit"
          >
            <Plus className="w-4 h-4" />
            {NEW_PRODUCT_LABEL}
          </button>

          {/* Bouton charger tout */}
          <button
            onClick={loadAll}
            disabled={loading}
            className="px-4 py-3 bg-gray-100 dark:bg-gray-800 border border-gray-300 dark:border-gray-600 rounded-lg text-sm font-medium dark:text-gray-200 hover:bg-gray-200 dark:hover:bg-gray-700 disabled:opacity-50 flex items-center justify-center gap-2 min-w-[140px]"
          >
            {loading && loadMode !== 'group' ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <List className="w-4 h-4" />
            )}
            Charger tout
          </button>

          {/* Bouton afficher items réservés */}
          <button
            onClick={loadReservedOnly}
            disabled={loading}
            className="px-4 py-3 bg-orange-50 dark:bg-orange-900/30 border border-orange-300 dark:border-orange-700 rounded-lg text-sm font-medium text-orange-700 dark:text-orange-300 hover:bg-orange-100 dark:hover:bg-orange-900/50 disabled:opacity-50 flex items-center justify-center gap-2 min-w-[140px]"
            title="Afficher seulement les items avec des BT/BL non signés"
          >
            <AlertCircle className="w-4 h-4" />
            Avec réservé
          </button>

          {/* Doublons: fiches dont les codes se ressemblent */}
          <button
            onClick={loadDuplicatesOnly}
            disabled={loading}
            className={`px-4 py-3 border rounded-lg text-sm font-medium disabled:opacity-50 flex items-center justify-center gap-2 min-w-[140px] ${
              duplicateItemsCount > 0
                ? 'bg-indigo-50 dark:bg-indigo-900/30 border-indigo-300 dark:border-indigo-700 text-indigo-700 dark:text-indigo-300 hover:bg-indigo-100 dark:hover:bg-indigo-900/50'
                : 'bg-white dark:bg-gray-800 border-gray-300 dark:border-gray-600 text-gray-500 dark:text-gray-400 hover:bg-gray-50 dark:hover:bg-gray-700'
            }`}
            title="Afficher les fiches dont les codes se ressemblent (tirets, espaces et majuscules ignorés)"
          >
            <GitMerge className="w-4 h-4" />
            Doublons ({duplicateItemsCount})
          </button>

          {/* Filtre Panneau virtuel */}
          <select
            value={panelFilter}
            onChange={(e) => changePanelFilter(e.target.value)}
            disabled={loading}
            title="Filtrer selon la case « Panneau virtuel » de la fiche"
            className={`px-3 py-3 border rounded-lg text-sm font-medium disabled:opacity-50 min-w-[140px] ${
              panelFilter
                ? 'bg-teal-50 dark:bg-teal-900/30 border-teal-400 dark:border-teal-700 text-teal-800 dark:text-teal-200'
                : 'bg-white dark:bg-gray-800 border-gray-300 dark:border-gray-600 text-gray-700 dark:text-gray-200'
            }`}
          >
            <option value="">Panneau virtuel: tous</option>
            <option value="yes">Panneau virtuel: oui</option>
            <option value="no">Panneau virtuel: non</option>
            <option value="missing">Panneau: dim. manquantes</option>
          </select>

          {/* Recalcul des coûtants des articles achetés en USD */}
          <button
            onClick={openUsdRecalc}
            disabled={recalcLoading}
            className="px-4 py-3 bg-blue-50 dark:bg-blue-900/30 border border-blue-300 dark:border-blue-700 rounded-lg text-sm font-medium text-blue-700 dark:text-blue-300 hover:bg-blue-100 dark:hover:bg-blue-900/50 disabled:opacity-50 flex items-center justify-center gap-2 min-w-[140px]"
            title="Recalculer le coûtant CAD des articles achetés en USD, au taux du jour"
          >
            {recalcLoading ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <DollarSign className="w-4 h-4" />
            )}
            Recalculer USD
          </button>
        </div>

        {/* Indicateur du mode actif + compteurs */}
        {/* Filtres du catalogue */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          <CategorySelect
            value={catFilter.category}
            onChange={(id) => changeCatFilter({ category: id })}
            placeholder="Catégorie: toutes"
            allowTop
            includeUnclassified={false}
          />
          <BrandSelect
            value={catFilter.manufacturer === '' ? undefined : catFilter.manufacturer === 'none' ? null : catFilter.manufacturer}
            onChange={(id) => changeCatFilter({ manufacturer: id === undefined ? '' : id === null ? 'none' : id })}
            placeholder="Marque: toutes"
            noneLabel="Sans marque"
            allowCreate={false}
          />
          <select
            value={catFilter.stocked}
            onChange={(e) => changeCatFilter({ stocked: e.target.value })}
            className="w-full min-h-[44px] rounded-lg border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-800 text-gray-900 dark:text-gray-100 shadow-sm px-3 py-2 text-sm"
          >
            <option value="">{STOCKED_FIELD_LABEL}: tous</option>
            <option value="yes">{STOCKED_LABEL}</option>
            <option value="no">{SPECIAL_ORDER_LABEL}</option>
          </select>
          <button
            type="button"
            onClick={() => changeCatFilter({ todo: !catFilter.todo })}
            className={`min-h-[44px] px-4 rounded-lg text-sm font-medium border flex items-center justify-center gap-2 ${
              catFilter.todo
                ? 'bg-amber-500 border-amber-600 text-white'
                : 'bg-amber-50 dark:bg-amber-900/30 border-amber-300 dark:border-amber-700 text-amber-800 dark:text-amber-200 hover:bg-amber-100 dark:hover:bg-amber-900/50'
            }`}
            title="Produits que le classement automatique n'a pas pu classer avec certitude"
          >
            <Tags className="w-4 h-4" />
            À classer ({catalog.toReview})
          </button>
        </div>

        {loadMode !== 'idle' && (
          <div className="flex flex-wrap items-center gap-2 pt-1">
            <span className="text-sm text-gray-600 dark:text-gray-400 font-medium">
              {getModeLabel()}
            </span>
            <span className="text-xs bg-blue-100 dark:bg-blue-900/40 text-blue-700 dark:text-blue-300 px-2 py-0.5 rounded-full">
              {itemCount.products} tenus en stock
            </span>
            <span className="text-xs bg-purple-100 dark:bg-purple-900/40 text-purple-700 dark:text-purple-300 px-2 py-0.5 rounded-full">
              {itemCount.nonInventory} commande spéciale
            </span>
            <span className="text-xs text-gray-500">
              ({(panelFilter || catFiltering) && visibleItems.length !== displayItems.length ? `${visibleItems.length} affichés sur ${displayItems.length}` : `${displayItems.length} total`})
            </span>
          </div>
        )}
      </div>

      {/* État IDLE — Instructions */}
      {loadMode === 'idle' && !loading && (
        <div className="bg-white dark:bg-gray-900 rounded-lg shadow-md py-16 text-center">
          <Search className="w-16 h-16 mx-auto mb-4 text-gray-300 dark:text-gray-600" />
          <h3 className="text-lg font-medium text-gray-600 dark:text-gray-400 mb-2">
            Recherchez un produit pour commencer
          </h3>
          <p className="text-sm text-gray-400 dark:text-gray-500 max-w-md mx-auto">
            Tapez au moins 2 caractères dans la barre de recherche,
            ou utilisez les boutons ci-dessus pour charger les produits par groupe ou en totalité.
          </p>
        </div>
      )}

      {/* Spinner de chargement (charger tout / par groupe) */}
      {loading && (
        <div className="bg-white dark:bg-gray-900 rounded-lg shadow-md py-16 text-center">
          <Loader2 className="w-12 h-12 mx-auto mb-4 text-blue-500 animate-spin" />
          <p className="text-blue-600 font-medium">
            {loadMode === 'all' || (!selectedLoadGroup && loadMode !== 'group')
              ? 'Chargement de tous les produits...'
              : `Chargement du groupe "${selectedLoadGroup}"...`
            }
          </p>
          <p className="text-sm text-gray-400 mt-1">
            Cela peut prendre quelques secondes
          </p>
        </div>
      )}

      {/* Classement en lot (mode « À classer »): reste collé sous la barre de navigation pendant le défilement */}
      {catFilter.todo && loadMode !== 'idle' && (
        <div className="sticky top-16 md:top-20 z-30 rounded-lg border border-amber-300 dark:border-amber-700 bg-amber-50 dark:bg-[#2b2118] shadow-lg p-3 space-y-3">
          <div className="flex flex-wrap items-center gap-2 text-sm text-amber-900 dark:text-amber-200">
            <span className="font-medium">{selectedCodes.size} sélectionné(s)</span>
            <button type="button" className="underline min-h-[44px] px-2"
              onClick={() => setSelectedCodes(new Set(visibleItems.map(i => i.product_id)))}>
              Tout sélectionner ({visibleItems.length})
            </button>
            {selectedCodes.size > 0 && (
              <button type="button" className="underline min-h-[44px] px-2" onClick={() => setSelectedCodes(new Set())}>
                Aucun
              </button>
            )}
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <CategorySelect value={bulkCategory} onChange={setBulkCategory} placeholder="Catégorie à appliquer…" includeUnclassified={false} />
            <BrandSelect value={bulkBrand} onChange={(id) => setBulkBrand(id)} placeholder="Marque: ne pas changer" />
            <button
              type="button"
              onClick={applyBulk}
              disabled={classifying || selectedCodes.size === 0}
              className="min-h-[44px] px-4 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-sm font-medium disabled:opacity-50 flex items-center justify-center gap-2"
            >
              {classifying ? <Loader2 className="w-4 h-4 animate-spin" /> : <Check className="w-4 h-4" />}
              Appliquer à la sélection
            </button>
            <button
              type="button"
              onClick={() => applyClassification([...selectedCodes], { accept: 'suggestion' })}
              disabled={classifying || selectedCodes.size === 0}
              className="min-h-[44px] px-4 rounded-lg border border-amber-400 dark:border-amber-600 text-amber-900 dark:text-amber-200 text-sm font-medium disabled:opacity-50 hover:bg-amber-100 dark:hover:bg-amber-900/40"
              title="Chaque produit sélectionné prend sa propre suggestion (selon la description)"
            >
              Accepter les suggestions
            </button>
          </div>
          <div className="flex justify-end">
            <button
              type="button"
              onClick={openBulkDelete}
              disabled={classifying || selectedCodes.size === 0}
              className="min-h-[44px] px-4 rounded-lg border border-red-300 dark:border-red-700 text-red-700 dark:text-red-300 text-sm font-medium disabled:opacity-50 hover:bg-red-50 dark:hover:bg-red-900/30 flex items-center gap-2"
              title="Supprimer les produits sélectionnés qui n'ont jamais servi (vérification puis confirmation)"
            >
              <Trash2 className="w-4 h-4" />
              Supprimer la sélection…
            </button>
          </div>
        </div>
      )}

      {/* Liste des produits */}
      {!loading && loadMode !== 'idle' && (
        <div className="bg-white dark:bg-gray-900 rounded-lg shadow-md overflow-hidden">
          {visibleItems.length === 0 ? (
            <div className="text-center py-12">
              <Package className="w-16 h-16 mx-auto mb-4 text-gray-300 dark:text-gray-600" />
              <p className="text-gray-500 dark:text-gray-400 text-lg">
                Aucun produit trouvé
              </p>
              {loadMode === 'search' && (
                <p className="text-sm text-gray-400 dark:text-gray-500 mt-1">
                  Essayez un autre terme de recherche
                </p>
              )}
            </div>
          ) : (
            <div className="divide-y divide-gray-200 dark:divide-gray-700">
              {visibleItems.map((item) => {
                const qty = quantityMap[item.product_id] || { onOrder: 0, reserved: 0 };
                const isProduct = !item.is_non_inventory;
                const stockQty = parseInt(item.stock_qty) || 0;
                return (
                  <div
                    key={`${item._source}-${item.product_id}`}
                    className="p-4 hover:bg-blue-50 dark:hover:bg-gray-800 cursor-pointer active:bg-blue-100 dark:active:bg-gray-700 transition-colors"
                    onClick={() => openEditModal(item)}
                  >
                    <div className="flex justify-between items-start">

                      {catFilter.todo && (
                        <label
                          className="min-h-[44px] min-w-[44px] flex items-center justify-center -ml-2 mr-1 cursor-pointer"
                          onClick={(e) => e.stopPropagation()}
                        >
                          <input
                            type="checkbox"
                            checked={selectedCodes.has(item.product_id)}
                            onChange={() => toggleSelected(item.product_id)}
                            className="h-5 w-5 rounded border-gray-300 dark:border-gray-600 text-blue-600"
                            aria-label={`Sélectionner ${item.product_id}`}
                          />
                        </label>
                      )}

                      {/* Informations produit */}
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center space-x-2 mb-1 flex-wrap gap-y-1">
                          <span className="bg-blue-100 dark:bg-blue-900/40 text-blue-800 dark:text-blue-200 px-2 py-1 rounded text-xs font-mono">
                            {item.product_id}
                          </span>
                          {item.category_id != null && (
                            <span
                              className={`px-2 py-1 rounded text-xs ${
                                catalog.isUnclassified(item.category_id)
                                  ? 'bg-amber-100 dark:bg-amber-900/40 text-amber-800 dark:text-amber-200'
                                  : 'bg-gray-100 dark:bg-gray-700 text-gray-700 dark:text-gray-300'
                              }`}
                              title={catalog.categoryLabel(item.category_id, { full: true })}
                            >
                              {catalog.categoryLabel(item.category_id) || '…'}
                            </span>
                          )}
                          {item.manufacturer_id != null && (
                            <span className="bg-sky-50 dark:bg-sky-900/30 text-sky-700 dark:text-sky-300 border border-sky-200 dark:border-sky-800 px-2 py-0.5 rounded text-xs">
                              {catalog.brandName(item.manufacturer_id)}
                            </span>
                          )}
                          {/* Badge source — toujours visible */}
                          <span className={`px-2 py-0.5 rounded text-[10px] font-medium ${
                            isProduct
                              ? 'bg-blue-50 dark:bg-blue-900/20 text-blue-600 dark:text-blue-300 border border-blue-200 dark:border-blue-700'
                              : 'bg-purple-50 dark:bg-purple-900/20 text-purple-600 dark:text-purple-300 border border-purple-200 dark:border-purple-700'
                          }`}>
                            {isProduct ? STOCKED_LABEL : SPECIAL_ORDER_LABEL}
                          </span>
                          <UsdBadge currency={item.purchase_currency} costPriceUsd={item.cost_price_usd} />
                          <KitBadge product={item} onClick={() => openEditModal(item, 'kit')} className="-my-1" />
                          {getDuplicatesOf(item).length > 0 && (
                            <button
                              type="button"
                              onClick={(e) => { e.stopPropagation(); setMergeItem(item); }}
                              title={`Code semblable à: ${getDuplicatesOf(item).map(d => d.product_id).join(', ')} — toucher pour fusionner`}
                              className="px-2 py-1 rounded text-[10px] font-semibold bg-indigo-100 dark:bg-indigo-900/40 text-indigo-700 dark:text-indigo-300 border border-indigo-300 dark:border-indigo-700 hover:bg-indigo-200 dark:hover:bg-indigo-900/60 inline-flex items-center gap-1"
                            >
                              <GitMerge className="w-3 h-3" />
                              Doublon
                            </button>
                          )}
                          <AssociatedItemsButton
                            code={item.product_id}
                            hideWhenEmpty
                            showParentLinks
                            className="-my-2"
                            onClick={() => openEditModal(item, 'associations')}
                          />
                          {isPanelActive(item.product_id) && (
                            <button
                              type="button"
                              onClick={(e) => { e.stopPropagation(); openEditModal(item, 'panel'); }}
                              title={panelStatuses[item.product_id] === 'missing'
                                ? 'Panneau virtuel: dimensions manquantes — toucher pour compléter'
                                : 'Panneau virtuel: fiche complète'}
                              className={`px-2 py-1 rounded text-[10px] font-semibold border inline-flex items-center gap-1 ${
                                panelStatuses[item.product_id] === 'missing'
                                  ? 'bg-amber-100 dark:bg-amber-900/40 text-amber-800 dark:text-amber-300 border-amber-300 dark:border-amber-700'
                                  : 'bg-teal-100 dark:bg-teal-900/40 text-teal-800 dark:text-teal-300 border-teal-300 dark:border-teal-700'
                              }`}
                            >
                              <Ruler className="w-3 h-3" />
                              Panneau
                            </button>
                          )}
                          {stockQty < 10 && isProduct && !item.is_kit && (
                            <span className="bg-red-100 dark:bg-red-900/40 text-red-800 dark:text-red-200 px-2 py-1 rounded text-xs">
                              Stock faible
                            </span>
                          )}
                        </div>

                        <h3 className="text-sm font-medium text-gray-900 dark:text-gray-100 mb-1 pr-2">
                          {item.description || 'Description non disponible'}
                        </h3>

                        <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-gray-600 dark:text-gray-400">
                          {item.unit && <span>Unité: {item.unit}</span>}
                          {item.supplier && <span>Dern. fourn.: {item.supplier}</span>}
                          {item.product_group && <span title="Ancien groupe (historique)">Anc. groupe: {item.product_group}</span>}
                        </div>

                        {/* Suggestions de classement: un tap = catégorie choisie */}
                        {item.category_status === 'a_valider' && (item.category_suggestion_id != null || item.category_alt_id != null) && (
                          <div className="flex flex-wrap items-center gap-2 mt-2" onClick={(e) => e.stopPropagation()}>
                            <span className="text-xs text-amber-700 dark:text-amber-300">Suggestions:</span>
                            {[['selon la description', item.category_suggestion_id], ['selon l\'ancien groupe', item.category_alt_id]]
                              .filter(([, id]) => id != null)
                              .map(([why, id]) => (
                                <button
                                  key={why}
                                  type="button"
                                  disabled={classifying}
                                  onClick={() => applyClassification([item.product_id], { category_id: id })}
                                  title={`${catalog.categoryLabel(id, { full: true })} — ${why}`}
                                  className="min-h-[44px] px-3 rounded-lg border border-amber-400 dark:border-amber-600 bg-white dark:bg-gray-800 text-xs font-medium text-amber-900 dark:text-amber-200 hover:bg-amber-100 dark:hover:bg-amber-900/40 disabled:opacity-50 text-left"
                                >
                                  {catalog.categoryLabel(id, { full: true })}
                                  <span className="block text-[10px] font-normal opacity-70">{why}</span>
                                </button>
                              ))}
                          </div>
                        )}
                      </div>

                      {/* Quantités */}
                      <div className="flex flex-col items-center mx-3 min-w-[70px] text-xs space-y-0.5">
                        <div
                          className={`font-semibold ${stockQty < 10 && isProduct && !item.is_kit ? 'text-red-600' : 'text-gray-900 dark:text-gray-100'}`}
                          title={item.is_kit ? KIT_STOCK_HINT : undefined}
                        >
                          {item.is_kit ? '—' : stockQty}
                        </div>
                        <div className="text-[10px] text-gray-400 uppercase tracking-wide">{item.is_kit ? 'kit' : 'en main'}</div>
                        <div className={`font-medium ${qty.onOrder > 0 ? 'text-blue-600' : 'text-gray-400'}`} title="En commande (AF)">
                          +{qty.onOrder}
                          <span className={`text-[10px] ml-0.5 ${qty.onOrder > 0 ? 'text-blue-400' : 'text-gray-300'}`}>cmd</span>
                        </div>
                        <div className={`font-medium ${qty.reserved > 0 ? 'text-orange-600' : 'text-gray-400'}`} title="Réservé (BT/BL non signés)">
                          -{qty.reserved}
                          <span className={`text-[10px] ml-0.5 ${qty.reserved > 0 ? 'text-orange-400' : 'text-gray-300'}`}>rés</span>
                        </div>
                      </div>

                      {/* Prix et marge */}
                      <div className="flex flex-col items-end space-y-1 ml-3">
                        <div className="text-right">
                          <div className="text-sm font-medium text-gray-900 dark:text-gray-100">
                            {formatCurrency(item.selling_price)}
                          </div>
                          <div className="text-xs text-gray-500 dark:text-gray-400">
                            Coût: {formatCurrency(item.cost_price)}
                          </div>
                        </div>

                        <div className={`text-xs font-medium ${getMarginColor(item.cost_price, item.selling_price)}`}>
                          {getMarginPercentage(item.cost_price, item.selling_price)}
                        </div>
                      </div>
                    </div>

                    {/* Ajouter à la liste À Commander / noter une quantité À Ajuster */}
                    <div className="mt-2 flex justify-end items-center gap-1" onClick={(e) => e.stopPropagation()}>
                      <AddToAdjustButton
                        variant="chip"
                        item={{
                          product_id: item.product_id,
                          product_code: item.product_id,
                          description: item.description || '',
                          unit: item.unit || 'UN',
                        }}
                        source={{ type: 'inventory' }}
                      />
                      <AddToOrderButton
                        variant="chip"
                        item={{
                          product_id: item.product_id,
                          product_code: item.product_id,
                          description: item.description || '',
                          unit: item.unit || 'UN',
                          quantity: 1,
                          cost_price: item.cost_price ?? null,
                          suggested_supplier: item.supplier || null,
                        }}
                        source={{ type: 'inventory' }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* Modal unifié : Édition + Historique + Prix */}
      {editingItem && (
        <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center p-4 z-50">
          <div className="bg-white dark:bg-gray-900 rounded-lg w-full max-w-2xl max-h-[95vh] flex flex-col shadow-xl">
            {/* Header */}
            <div className="bg-blue-50 dark:bg-blue-950 px-6 py-4 border-b dark:border-gray-700">
              <div className="flex justify-between items-start">
                <div>
                  <h3 className="text-lg font-semibold text-blue-900 dark:text-blue-200">
                    {editingItem.product_id}
                  </h3>
                  <p className="text-sm text-blue-700 dark:text-blue-400 mt-1">
                    {editingItem.description}
                  </p>
                </div>
                <button onClick={closeEditModal} className="p-1 hover:bg-blue-100 dark:hover:bg-blue-900 rounded">
                  <X className="w-5 h-5 text-blue-800 dark:text-blue-300" />
                </button>
              </div>
            </div>

            {/* Onglets */}
            <div className="flex border-b dark:border-gray-700">
              <button
                onClick={() => switchModalTab('edit')}
                className={`flex-1 py-2.5 px-3 text-sm font-medium border-b-2 transition-colors ${
                  modalTab === 'edit'
                    ? 'border-blue-500 text-blue-600 dark:text-blue-400 bg-blue-50 dark:bg-blue-950'
                    : 'border-transparent text-gray-500 dark:text-gray-400 hover:text-gray-700 dark:hover:text-gray-300'
                }`}
              >
                <Edit className="w-4 h-4 inline mr-1" />
                Modifier
              </button>
              <button
                onClick={() => switchModalTab('history')}
                className={`flex-1 py-2.5 px-3 text-sm font-medium border-b-2 transition-colors ${
                  modalTab === 'history'
                    ? 'border-gray-700 dark:border-gray-300 text-gray-800 dark:text-gray-200 bg-gray-50 dark:bg-gray-800'
                    : 'border-transparent text-gray-500 dark:text-gray-400 hover:text-gray-700 dark:hover:text-gray-300'
                }`}
              >
                <History className="w-4 h-4 inline mr-1" />
                Mouvements
              </button>
              <button
                onClick={() => switchModalTab('prices')}
                className={`flex-1 py-2.5 px-3 text-sm font-medium border-b-2 transition-colors ${
                  modalTab === 'prices'
                    ? 'border-green-500 text-green-700 dark:text-green-400 bg-green-50 dark:bg-green-950'
                    : 'border-transparent text-gray-500 dark:text-gray-400 hover:text-gray-700 dark:hover:text-gray-300'
                }`}
              >
                <DollarSign className="w-4 h-4 inline mr-1" />
                Hist. Prix
              </button>
              <button
                onClick={() => switchModalTab('associations')}
                className={`flex-1 py-2.5 px-3 text-sm font-medium border-b-2 transition-colors ${
                  modalTab === 'associations'
                    ? 'border-purple-500 text-purple-700 dark:text-purple-400 bg-purple-50 dark:bg-purple-950'
                    : 'border-transparent text-gray-500 dark:text-gray-400 hover:text-gray-700 dark:hover:text-gray-300'
                }`}
              >
                <Link2 className="w-4 h-4 inline mr-1" />
                Associés
              </button>
              {!!editingItem.is_kit && (
                <button
                  onClick={() => switchModalTab('kit')}
                  className={`flex-1 py-2.5 px-3 text-sm font-medium border-b-2 transition-colors ${
                    modalTab === 'kit'
                      ? 'border-cyan-500 text-cyan-700 dark:text-cyan-400 bg-cyan-50 dark:bg-cyan-950'
                      : 'border-transparent text-gray-500 dark:text-gray-400 hover:text-gray-700 dark:hover:text-gray-300'
                  }`}
                >
                  <Boxes className="w-4 h-4 inline mr-1" />
                  {KIT_TAB_LABEL}
                </button>
              )}
              {isPanelActive(editingItem.product_id) && (
                <button
                  onClick={() => switchModalTab('panel')}
                  className={`flex-1 py-2.5 px-3 text-sm font-medium border-b-2 transition-colors ${
                    modalTab === 'panel'
                      ? 'border-teal-500 text-teal-700 dark:text-teal-400 bg-teal-50 dark:bg-teal-950'
                      : 'border-transparent text-gray-500 dark:text-gray-400 hover:text-gray-700 dark:hover:text-gray-300'
                  }`}
                >
                  <Ruler className="w-4 h-4 inline mr-1" />
                  Panneau
                </button>
              )}
            </div>

            {/* Contenu scrollable */}
            <div className="flex-1 overflow-y-auto p-5">

              {/* === ONGLET MODIFIER === */}
              {modalTab === 'edit' && (
                <div className="space-y-4">
                  {/* Case « Panneau virtuel »: enregistrée tout de suite, ouvre l'onglet « Panneau » */}
                  <label className="flex items-center gap-3 min-h-[44px] px-3 py-2 rounded-lg border border-teal-200 dark:border-teal-800 bg-teal-50 dark:bg-teal-950/40 cursor-pointer">
                    {panelToggling ? (
                      <Loader2 className="w-5 h-5 animate-spin text-teal-600 flex-shrink-0" />
                    ) : (
                      <input
                        type="checkbox"
                        checked={isPanelActive(editingItem.product_id)}
                        onChange={(e) => togglePanelActive(editingItem, e.target.checked)}
                        className="w-5 h-5 rounded border-gray-300 dark:border-gray-600 text-teal-600 focus:ring-teal-500 flex-shrink-0"
                      />
                    )}
                    <span className="text-sm text-teal-900 dark:text-teal-200">
                      <span className="font-medium">Panneau virtuel</span>
                      <span className="block text-xs text-teal-700 dark:text-teal-400">
                        {isPanelActive(editingItem.product_id)
                          ? (panelStatuses[editingItem.product_id] === 'missing'
                            ? 'Dimensions manquantes — voir l\'onglet « Panneau »'
                            : 'Fiche complète — voir l\'onglet « Panneau »')
                          : (panelStatuses[editingItem.product_id] === 'inactive'
                            ? 'Décoché: les dimensions déjà saisies sont conservées'
                            : 'Cette pièce (ou ce boîtier) sert dans un panneau de contrôle')}
                      </span>
                    </span>
                  </label>

                  {/* Code (product_id) + Unité côte à côte */}
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">
                        Code
                      </label>
                      <input
                        type="text"
                        value={editForm.code}
                        onChange={(e) => setEditForm({...editForm, code: e.target.value})}
                        onFocus={(e) => e.target.select()}
                        autoCorrect="off"
                        autoCapitalize="off"
                        spellCheck={false}
                        className="w-full rounded-lg border-gray-300 dark:border-gray-600 dark:bg-gray-800 dark:text-gray-100 shadow-sm focus:border-blue-500 focus:ring-blue-500 p-3 font-mono"
                        placeholder="Code produit"
                      />
                    </div>
                    <div>
                      <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">
                        Unité de mesure
                      </label>
                      <select
                        value={editForm.unit}
                        onChange={(e) => setEditForm({...editForm, unit: e.target.value})}
                        className="w-full rounded-lg border-gray-300 dark:border-gray-600 dark:bg-gray-800 dark:text-gray-100 shadow-sm focus:border-blue-500 focus:ring-blue-500 p-3"
                      >
                        {unitOptionsWith(editForm.unit).map(opt => (
                          <option key={opt.value} value={opt.value}>{opt.label}</option>
                        ))}
                      </select>
                    </div>
                  </div>

                  {/* Avertissement changement de code */}
                  {editForm.code.trim() && editForm.code.trim() !== editingItem.product_id && (
                    <div className="flex items-start gap-2 bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 rounded-lg p-3 text-xs text-amber-800 dark:text-amber-300">
                      <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                      <span>
                        Le code passera de <strong className="font-mono">{editingItem.product_id}</strong> à{' '}
                        <strong className="font-mono">{editForm.code.trim()}</strong>. L'historique des
                        mouvements et les BT/BL liés seront mis à jour automatiquement.
                      </span>
                    </div>
                  )}

                  {/* Description (modifiable, majuscules) */}
                  <div>
                    <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">
                      Description
                    </label>
                    <input
                      type="text"
                      value={editForm.description}
                      onChange={(e) => setEditForm({...editForm, description: e.target.value})}
                      onBlur={(e) => setEditForm(prev => ({...prev, description: prev.description.toUpperCase()}))}
                      style={{ textTransform: 'uppercase' }}
                      autoCorrect="on"
                      autoCapitalize="sentences"
                      spellCheck={true}
                      className="w-full rounded-lg border-gray-300 dark:border-gray-600 dark:bg-gray-800 dark:text-gray-100 shadow-sm focus:border-blue-500 focus:ring-blue-500 p-3"
                      placeholder="Description du produit"
                    />
                  </div>

                  {/* Catégorie + marque */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">
                        Catégorie
                      </label>
                      <CategorySelect
                        value={editForm.category_id}
                        onChange={(id) => setEditForm(prev => ({ ...prev, category_id: id }))}
                      />
                    </div>
                    <div>
                      <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">
                        Marque (fabricant)
                      </label>
                      <BrandSelect
                        value={editForm.manufacturer_id ?? undefined}
                        onChange={(id) => setEditForm(prev => ({ ...prev, manufacturer_id: id ?? null }))}
                        placeholder="Aucune marque / inconnue"
                        allowNone={false}
                      />
                    </div>
                  </div>
                  {editingItem.category_status === 'a_valider' && (editingItem.category_suggestion_id != null || editingItem.category_alt_id != null) && (
                    <div className="flex flex-wrap items-center gap-2 -mt-1">
                      <span className="text-xs text-amber-700 dark:text-amber-300">Suggestions:</span>
                      {[editingItem.category_suggestion_id, editingItem.category_alt_id].filter((id) => id != null).map((id) => (
                        <button
                          key={id}
                          type="button"
                          onClick={() => setEditForm(prev => ({ ...prev, category_id: id }))}
                          className="min-h-[44px] px-3 rounded-lg border border-amber-400 dark:border-amber-600 text-xs font-medium text-amber-900 dark:text-amber-200 hover:bg-amber-100 dark:hover:bg-amber-900/40"
                        >
                          {catalog.categoryLabel(id, { full: true })}
                        </button>
                      ))}
                    </div>
                  )}

                  <div>
                    <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">
                      Dernier fournisseur
                    </label>
                    <input
                      type="text"
                      value={editForm.supplier}
                      onChange={(e) => setEditForm({...editForm, supplier: e.target.value})}
                      onBlur={(e) => setEditForm(prev => ({...prev, supplier: (prev.supplier || '').toUpperCase()}))}
                      style={{ textTransform: 'uppercase' }}
                      autoCorrect="on"
                      autoCapitalize="sentences"
                      spellCheck={true}
                      className="w-full rounded-lg border-gray-300 dark:border-gray-600 dark:bg-gray-800 dark:text-gray-100 shadow-sm focus:border-blue-500 focus:ring-blue-500 p-3"
                      placeholder="Mis à jour automatiquement lors d'un AF"
                    />
                  </div>

                  {/* Prix coûtant + vendant (empilés si achat en USD, le champ est plus haut) */}
                  <div className={editForm.purchase_currency === CURRENCY_USD ? 'space-y-3' : 'grid grid-cols-2 gap-3'}>
                    <CostPriceField
                      label="Prix coûtant"
                      currency={editForm.purchase_currency}
                      usdAmount={editForm.cost_price_usd}
                      cadValue={editForm.cost_price}
                      exchange={exchange}
                      onChange={({ currency, usdAmount, cad }) =>
                        setEditForm(prev => ({
                          ...prev,
                          purchase_currency: currency,
                          cost_price_usd: usdAmount,
                          cost_price: currency === CURRENCY_USD ? (cad ?? 0).toString() : cad.toString(),
                        }))
                      }
                    />
                    <div>
                      <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">
                        Prix vendant *
                      </label>
                      <input
                        type="number"
                        step="0.01"
                        min="0"
                        inputMode="decimal"
                        value={editForm.selling_price}
                        onChange={(e) => setEditForm({...editForm, selling_price: e.target.value})}
                        onFocus={(e) => e.target.select()}
                        autoCorrect="off"
                        autoCapitalize="off"
                        spellCheck={false}
                        className="w-full rounded-lg border-gray-300 dark:border-gray-600 dark:bg-gray-800 dark:text-gray-100 shadow-sm focus:border-blue-500 focus:ring-blue-500 p-3"
                        placeholder="0.00"
                        required
                      />
                    </div>
                  </div>

                  {/* Calcul automatique de marge */}
                  {editForm.cost_price && parseFloat(editForm.cost_price) > 0 && (
                    <div className="bg-green-50 dark:bg-green-900/20 p-3 rounded-lg">
                      <label className="block text-sm font-medium text-green-800 dark:text-green-200 mb-2">
                        Calcul automatique par marge %
                      </label>
                      <div className="flex gap-2">
                        <input
                          type="number"
                          step="1"
                          min="0"
                          inputMode="numeric"
                          value={marginPercent}
                          onChange={(e) => setMarginPercent(e.target.value)}
                          onFocus={(e) => e.target.select()}
                          autoCorrect="off"
                          autoCapitalize="off"
                          spellCheck={false}
                          className="flex-1 rounded-lg border-gray-300 shadow-sm focus:border-green-500 focus:ring-green-500 p-2"
                          placeholder="Ex: 25"
                        />
                        <button
                          type="button"
                          onClick={() => {
                            const cost = parseFloat(editForm.cost_price) || 0;
                            const margin = parseFloat(marginPercent) || 0;
                            if (cost > 0 && margin > 0) {
                              const newSellingPrice = cost * (1 + margin / 100);
                              setEditForm({...editForm, selling_price: newSellingPrice.toFixed(2)});
                            }
                          }}
                          disabled={!marginPercent || parseFloat(marginPercent) <= 0}
                          className="px-4 py-2 bg-green-600 text-white rounded-lg hover:bg-green-700 disabled:bg-gray-300 disabled:cursor-not-allowed"
                        >
                          OK
                        </button>
                      </div>
                      <p className="text-xs text-green-600 mt-1">
                        Entrez le % de marge désiré et cliquez OK
                      </p>
                    </div>
                  )}

                  <div>
                    <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">
                      Quantité en stock
                    </label>
                    <input
                      type="number"
                      min="0"
                      inputMode="numeric"
                      value={editForm.stock_qty}
                      onChange={(e) => setEditForm({...editForm, stock_qty: e.target.value})}
                      onFocus={(e) => e.target.select()}
                      autoCorrect="off"
                      autoCapitalize="off"
                      spellCheck={false}
                      className="w-full rounded-lg border-gray-300 dark:border-gray-600 dark:bg-gray-800 dark:text-gray-100 shadow-sm focus:border-blue-500 focus:ring-blue-500 p-3"
                      placeholder="0"
                    />
                  </div>

                  {/* Tenu en stock oui / non (remplace l'ancienne liste « non-inventaire ») */}
                  <label className="flex items-start gap-3 min-h-[44px] cursor-pointer rounded-lg border border-gray-200 dark:border-gray-700 p-3">
                    <input
                      type="checkbox"
                      checked={!!editForm.stocked}
                      onChange={(e) => setEditForm({...editForm, stocked: e.target.checked})}
                      className="mt-0.5 h-5 w-5 rounded border-gray-300 dark:border-gray-600 text-blue-600 focus:ring-blue-500"
                    />
                    <span className="text-sm">
                      <span className="font-medium text-gray-900 dark:text-gray-100">{STOCKED_FIELD_LABEL}</span>
                      <span className="block text-xs text-gray-500 dark:text-gray-400">
                        Décoché = « {SPECIAL_ORDER_LABEL} »: produit commandé au besoin. La quantité en main est suivie de la même façon dans les deux cas.
                      </span>
                    </span>
                  </label>

                  {/* Produit assemblé (kit): enregistré tout de suite, ouvre l'onglet « Composantes » */}
                  <label className="flex items-start gap-3 min-h-[44px] cursor-pointer rounded-lg border border-cyan-200 dark:border-cyan-800 bg-cyan-50 dark:bg-cyan-950/40 p-3">
                    {kitToggling ? (
                      <Loader2 className="w-5 h-5 animate-spin text-cyan-600 flex-shrink-0 mt-0.5" />
                    ) : (
                      <input
                        type="checkbox"
                        checked={!!editingItem.is_kit}
                        onChange={(e) => toggleKit(editingItem, e.target.checked)}
                        className="mt-0.5 h-5 w-5 rounded border-gray-300 dark:border-gray-600 text-cyan-600 focus:ring-cyan-500 flex-shrink-0"
                      />
                    )}
                    <span className="text-sm">
                      <span className="font-medium text-cyan-900 dark:text-cyan-200">{KIT_FIELD_LABEL}</span>
                      <span className="block text-xs text-cyan-800 dark:text-cyan-400">
                        {editingItem.is_kit
                          ? <>Ses composantes sortent de l'inventaire à sa place — voir l'onglet « {KIT_TAB_LABEL} »</>
                          : <>Ce produit est fabriqué avec d'autres produits de l'inventaire (boîtier, disjoncteurs, rail…). Le client ne voit que ce produit; ce sont les composantes qui sortent du stock.</>}
                      </span>
                    </span>
                  </label>

                  {/* Quantités en commande et réservé */}
                  {(() => {
                    const qty = quantityMap[editingItem.product_id] || { onOrder: 0, reserved: 0 };
                    const stockVal = parseInt(editForm.stock_qty) || 0;
                    const dispo = stockVal - qty.reserved;
                    return (
                      <div className="bg-gray-50 dark:bg-gray-800 rounded-lg p-3 space-y-1.5">
                        <div className="text-xs font-medium text-gray-500 dark:text-gray-400 uppercase tracking-wide mb-1">Détail quantités</div>
                        <div className="flex justify-between text-sm">
                          <span className="text-gray-700 dark:text-gray-300">En main (stock)</span>
                          <span className="font-medium text-gray-900 dark:text-gray-100">{stockVal}</span>
                        </div>
                        <div className="flex justify-between text-sm">
                          <span className={qty.onOrder > 0 ? 'text-blue-700' : 'text-gray-400'}>En commande (AF)</span>
                          <span className={`font-medium ${qty.onOrder > 0 ? 'text-blue-700' : 'text-gray-400'}`}>+{qty.onOrder}</span>
                        </div>
                        <div className="flex justify-between items-center text-sm">
                          <span className={qty.reserved > 0 ? 'text-orange-700' : 'text-gray-400'}>Réservé (BT/BL non signés)</span>
                          <div className="flex items-center gap-2">
                            {qty.reserved > 0 && (
                              <button
                                type="button"
                                onClick={() => {
                                  setReservationModalProduct({
                                    product_id: editingItem.product_id,
                                    description: editingItem.description,
                                  });
                                  setShowReservationModal(true);
                                }}
                                className="text-xs px-2 py-0.5 rounded bg-orange-100 text-orange-700 hover:bg-orange-200 dark:bg-orange-900/40 dark:text-orange-300 dark:hover:bg-orange-900/60"
                                title="Voir les BT/BL qui réservent cet item"
                              >
                                Voir détail
                              </button>
                            )}
                            <span className={`font-medium ${qty.reserved > 0 ? 'text-orange-700' : 'text-gray-400'}`}>-{qty.reserved}</span>
                          </div>
                        </div>
                        <div className="border-t pt-1.5 flex justify-between text-sm">
                          <span className={`font-medium ${dispo < 0 ? 'text-red-700' : 'text-green-700'}`}>Disponible réel</span>
                          <span className={`font-bold ${dispo < 0 ? 'text-red-700' : 'text-green-700'}`}>{dispo}</span>
                        </div>
                      </div>
                    );
                  })()}

                  {/* Aperçu de la marge */}
                  {editForm.cost_price && editForm.selling_price && (
                    <div className="bg-gray-50 dark:bg-gray-800 p-3 rounded-lg">
                      <div className="text-sm text-gray-600 dark:text-gray-400 mb-1">Aperçu marge:</div>
                      <div className={`text-lg font-medium ${getMarginColor(editForm.cost_price, editForm.selling_price)}`}>
                        {getMarginPercentage(editForm.cost_price, editForm.selling_price)}
                      </div>
                    </div>
                  )}
                </div>
              )}

              {/* === ONGLET PANNEAU VIRTUEL === */}
              {modalTab === 'panel' && isPanelActive(editingItem.product_id) && (
                <PanelSpecPanel
                  key={editingItem.product_id}
                  productCode={editingItem.product_id}
                  productDescription={editingItem.description || ''}
                  userId={currentUser?.id || null}
                  onDirtyChange={setPanelDirty}
                  onSaved={(spec, status) => setPanelStatuses(prev => ({ ...prev, [editingItem.product_id]: status }))}
                />
              )}

              {/* === ONGLET COMPOSANTES (produit assemblé) === */}
              {modalTab === 'kit' && !!editingItem.is_kit && (
                <ProductKitPanel
                  key={editingItem.product_id}
                  kitCode={editingItem.product_id}
                  kitDescription={editingItem.description || ''}
                  kitCostPrice={editForm.cost_price}
                  userId={currentUser?.id || null}
                  onKitChanged={(d) => {
                    if (d && d.cost_applied && d.cost_price != null) {
                      const cost = parseFloat(d.cost_price) || 0;
                      setEditForm(f => ({ ...f, cost_price: cost.toString() }));
                      setEditingItem(prev => (prev ? { ...prev, cost_price: cost } : prev));
                      setDisplayItems(prev => prev.map(it => (it.product_id === editingItem.product_id ? { ...it, cost_price: cost } : it)));
                    }
                  }}
                />
              )}

              {/* === ONGLET ITEMS ASSOCIÉS === */}
              {modalTab === 'associations' && (
                <ProductAssociationsPanel
                  parentCode={editingItem.product_id}
                  parentDescription={editingItem.description || ''}
                  manage
                  showParents
                />
              )}

              {/* === ONGLET HISTORIQUE MOUVEMENTS === */}
              {modalTab === 'history' && (
                <div>
                  {historyLoading ? (
                    <div className="flex items-center justify-center py-12">
                      <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-gray-600"></div>
                      <span className="ml-3 text-gray-600 dark:text-gray-400">Chargement...</span>
                    </div>
                  ) : historyMovements.length === 0 ? (
                    <div className="text-center py-12 text-gray-500 dark:text-gray-400">
                      <History className="w-12 h-12 mx-auto mb-3 opacity-30" />
                      <p>Aucun mouvement enregistré pour ce produit</p>
                    </div>
                  ) : (
                    <>
                      {/* Résumé IN/OUT */}
                      <div className="grid grid-cols-2 gap-3 mb-4">
                        <div className="bg-green-50 dark:bg-green-900/20 border border-green-200 dark:border-green-700 rounded-lg p-3 text-center">
                          <ArrowDownCircle className="w-5 h-5 mx-auto mb-1 text-green-600" />
                          <div className="text-lg font-bold text-green-700">
                            {historyMovements
                              .filter(m => m.movement_type === 'IN')
                              .reduce((sum, m) => sum + (parseFloat(m.quantity) || 0), 0)
                              .toFixed(2)}
                          </div>
                          <div className="text-xs text-green-600">Total entré (IN)</div>
                        </div>
                        <div className="bg-red-50 dark:bg-red-900/20 border border-red-200 dark:border-red-700 rounded-lg p-3 text-center">
                          <ArrowUpCircle className="w-5 h-5 mx-auto mb-1 text-red-600" />
                          <div className="text-lg font-bold text-red-700">
                            {historyMovements
                              .filter(m => m.movement_type === 'OUT')
                              .reduce((sum, m) => sum + (parseFloat(m.quantity) || 0), 0)
                              .toFixed(2)}
                          </div>
                          <div className="text-xs text-red-600">Total sorti (OUT)</div>
                        </div>
                      </div>

                      {/* Liste des mouvements */}
                      <div className="space-y-2">
                        {historyMovements.map((movement, index) => {
                          const isIn = movement.movement_type === 'IN';
                          return (
                            <div
                              key={movement.id || index}
                              className={`border rounded-lg p-3 ${
                                isIn ? 'bg-green-50 dark:bg-green-900/20 border-green-200 dark:border-green-700' : 'bg-red-50 dark:bg-red-900/20 border-red-200 dark:border-red-700'
                              }`}
                            >
                              <div className="flex justify-between items-start">
                                <div className="flex-1 min-w-0">
                                  <div className="flex items-center gap-2 mb-1">
                                    <span className={`inline-flex items-center px-2 py-0.5 rounded-full text-xs font-bold ${
                                      isIn
                                        ? 'bg-green-200 dark:bg-green-900/60 text-green-800 dark:text-green-200'
                                        : 'bg-red-200 dark:bg-red-900/60 text-red-800 dark:text-red-200'
                                    }`}>
                                      {isIn ? '+ IN' : '- OUT'}
                                    </span>
                                    <span className="text-sm font-medium text-gray-900 dark:text-gray-100">
                                      {parseFloat(movement.quantity).toFixed(2)} {movement.unit}
                                    </span>
                                  </div>
                                  <p className="text-xs text-gray-600 dark:text-gray-400 truncate">
                                    {movement.notes || movement.reference_number || '-'}
                                  </p>
                                  {movement.reference_type && (
                                    <span className="text-[10px] text-gray-400 uppercase">
                                      {movement.reference_type === 'supplier_purchase' && 'Achat fournisseur'}
                                      {movement.reference_type === 'work_order' && 'Bon de travail'}
                                      {movement.reference_type === 'delivery_note' && 'Bon de livraison'}
                                      {movement.reference_type === 'delivery_slip' && 'Bon de livraison'}
                                      {movement.reference_type === 'direct_receipt' && 'Réception directe'}
                                      {movement.reference_type === 'adjustment' && 'Ajustement'}
                                      {movement.reference_type === 'manual_edit' && 'Modification manuelle'}
                                      {movement.reference_type === 'invoice' && 'Facture (correction)'}
                                      {movement.reference_type === 'deduction' && DEDUCTION_LABEL}
                                      {!['supplier_purchase', 'work_order', 'delivery_note', 'delivery_slip', 'direct_receipt', 'adjustment', 'manual_edit', 'invoice', 'deduction'].includes(movement.reference_type) && movement.reference_type}
                                    </span>
                                  )}
                                </div>
                                <div className="text-right ml-3 shrink-0">
                                  <div className="text-xs font-medium text-gray-700 dark:text-gray-300">
                                    {formatMovementDate(movement.created_at)}
                                  </div>
                                  {movement.unit_cost > 0 && (
                                    <div className="text-[10px] text-gray-400">
                                      {formatCurrency(movement.unit_cost)}/{movement.unit}
                                    </div>
                                  )}
                                </div>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </>
                  )}
                </div>
              )}

              {/* === ONGLET HISTORIQUE PRIX === */}
              {modalTab === 'prices' && (
                <div className="space-y-4">
                  {/* Prix actuel */}
                  <div className="bg-blue-50 dark:bg-blue-950 border border-blue-200 dark:border-blue-800 rounded-lg p-4">
                    <div className="text-xs font-medium text-blue-500 dark:text-blue-400 uppercase tracking-wide mb-2">Prix actuel</div>
                    <div className="grid grid-cols-2 gap-4">
                      <div>
                        <div className="text-xs text-gray-500 dark:text-gray-400">Coûtant</div>
                        <div className="text-lg font-bold text-gray-900 dark:text-gray-100">{formatCurrency(editingItem.cost_price)}</div>
                      </div>
                      <div>
                        <div className="text-xs text-gray-500 dark:text-gray-400">Vendant</div>
                        <div className="text-lg font-bold text-gray-900 dark:text-gray-100">{formatCurrency(editingItem.selling_price)}</div>
                      </div>
                    </div>
                    <div className={`text-sm font-medium mt-1 ${getMarginColor(editingItem.cost_price, editingItem.selling_price)}`}>
                      Marge: {getMarginPercentage(editingItem.cost_price, editingItem.selling_price)}
                    </div>
                    {editingItem.price_updated_at && (
                      <div className="text-xs text-gray-500 dark:text-gray-400 mt-2">
                        Dernier changement de prix&nbsp;:{' '}
                        <span className="font-medium text-gray-700 dark:text-gray-300">
                          {new Date(editingItem.price_updated_at).toLocaleDateString('fr-CA', {
                            year: 'numeric', month: 'short', day: 'numeric', timeZone: 'America/Toronto',
                          })}
                        </span>
                      </div>
                    )}
                  </div>

                  {/* Historique des prix */}
                  {(editingItem.cost_price_1st != null || editingItem.selling_price_1st != null) ? (
                    <div className="space-y-3">
                      <div className="text-xs font-medium text-gray-500 dark:text-gray-400 uppercase tracking-wide">Historique (du plus récent au plus ancien)</div>

                      {/* Prix précédent (1st) */}
                      {(editingItem.cost_price_1st != null || editingItem.selling_price_1st != null) && (
                        <div className="bg-gray-50 dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-lg p-3">
                          <div className="flex justify-between items-baseline mb-1">
                            <div className="text-xs font-medium text-gray-400">Prix précédent (n-1)</div>
                            {formatPriceDate(editingItem.price_updated_at_1st) && (
                              <div className="text-xs text-gray-400">le {formatPriceDate(editingItem.price_updated_at_1st)}</div>
                            )}
                          </div>
                          <div className="grid grid-cols-2 gap-4">
                            <div>
                              <div className="text-xs text-gray-400">Coûtant</div>
                              <div className="text-sm font-medium text-gray-700 dark:text-gray-300">
                                {editingItem.cost_price_1st != null ? formatCurrency(editingItem.cost_price_1st) : '-'}
                              </div>
                            </div>
                            <div>
                              <div className="text-xs text-gray-400">Vendant</div>
                              <div className="text-sm font-medium text-gray-700 dark:text-gray-300">
                                {editingItem.selling_price_1st != null ? formatCurrency(editingItem.selling_price_1st) : '-'}
                              </div>
                            </div>
                          </div>
                        </div>
                      )}

                      {/* Prix n-2 (2nd) */}
                      {(editingItem.cost_price_2nd != null || editingItem.selling_price_2nd != null) && (
                        <div className="bg-gray-50 dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-lg p-3">
                          <div className="flex justify-between items-baseline mb-1">
                            <div className="text-xs font-medium text-gray-400">Avant-dernier (n-2)</div>
                            {formatPriceDate(editingItem.price_updated_at_2nd) && (
                              <div className="text-xs text-gray-400">le {formatPriceDate(editingItem.price_updated_at_2nd)}</div>
                            )}
                          </div>
                          <div className="grid grid-cols-2 gap-4">
                            <div>
                              <div className="text-xs text-gray-400">Coûtant</div>
                              <div className="text-sm font-medium text-gray-700 dark:text-gray-300">
                                {editingItem.cost_price_2nd != null ? formatCurrency(editingItem.cost_price_2nd) : '-'}
                              </div>
                            </div>
                            <div>
                              <div className="text-xs text-gray-400">Vendant</div>
                              <div className="text-sm font-medium text-gray-700 dark:text-gray-300">
                                {editingItem.selling_price_2nd != null ? formatCurrency(editingItem.selling_price_2nd) : '-'}
                              </div>
                            </div>
                          </div>
                        </div>
                      )}

                      {/* Prix n-3 (3rd) */}
                      {(editingItem.cost_price_3rd != null || editingItem.selling_price_3rd != null) && (
                        <div className="bg-gray-50 dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-lg p-3">
                          <div className="flex justify-between items-baseline mb-1">
                            <div className="text-xs font-medium text-gray-400">Plus ancien (n-3)</div>
                            {formatPriceDate(editingItem.price_updated_at_3rd) && (
                              <div className="text-xs text-gray-400">le {formatPriceDate(editingItem.price_updated_at_3rd)}</div>
                            )}
                          </div>
                          <div className="grid grid-cols-2 gap-4">
                            <div>
                              <div className="text-xs text-gray-400">Coûtant</div>
                              <div className="text-sm font-medium text-gray-700 dark:text-gray-300">
                                {editingItem.cost_price_3rd != null ? formatCurrency(editingItem.cost_price_3rd) : '-'}
                              </div>
                            </div>
                            <div>
                              <div className="text-xs text-gray-400">Vendant</div>
                              <div className="text-sm font-medium text-gray-700 dark:text-gray-300">
                                {editingItem.selling_price_3rd != null ? formatCurrency(editingItem.selling_price_3rd) : '-'}
                              </div>
                            </div>
                          </div>
                        </div>
                      )}
                    </div>
                  ) : (
                    <div className="text-center py-8 text-gray-500 dark:text-gray-400">
                      <DollarSign className="w-12 h-12 mx-auto mb-3 opacity-30" />
                      <p>Aucun historique de prix enregistré</p>
                      <p className="text-xs mt-1">L'historique se remplira au prochain changement de prix</p>
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* Footer avec boutons */}
            <div className="bg-gray-50 dark:bg-gray-800 px-3 sm:px-6 py-4 flex flex-wrap gap-2 sm:gap-3 border-t dark:border-gray-700">
              {/* Suppression de la fiche (doublons) — vérification + confirmation avant d'effacer */}
              <button
                type="button"
                onClick={() => openDeleteModal(editingItem)}
                disabled={saving}
                title="Supprimer ce produit de la base de données (vérification avant de procéder)"
                className="shrink-0 min-h-[44px] px-3 py-2 text-xs font-medium border border-red-300 dark:border-red-700 text-red-600 dark:text-red-400 rounded-lg hover:bg-red-50 dark:hover:bg-red-900/30 disabled:opacity-50 flex items-center gap-1"
              >
                <Trash2 className="w-4 h-4" />
                Supprimer
              </button>
              {/* Visible seulement si une autre fiche porte un code semblable.
                  Fusion de doublons: garde un N° + une description, fusionne mouvements et historique de prix */}
              {getDuplicatesOf(editingItem).length > 0 && (
              <button
                type="button"
                onClick={() => setMergeItem(editingItem)}
                disabled={saving}
                title="Fusionner ce produit avec son doublon (mouvements, documents et historique de prix regroupés)"
                className="shrink-0 min-h-[44px] px-3 py-2 text-xs font-medium border border-indigo-300 dark:border-indigo-700 text-indigo-700 dark:text-indigo-300 rounded-lg hover:bg-indigo-50 dark:hover:bg-indigo-900/30 disabled:opacity-50 flex items-center gap-1"
              >
                <GitMerge className="w-4 h-4" />
                Fusionner
              </button>
              )}
              <button
                onClick={closeEditModal}
                disabled={saving}
                className="flex-1 min-w-[120px] min-h-[44px] px-4 py-2 border border-gray-300 dark:border-gray-600 rounded-lg hover:bg-gray-100 dark:hover:bg-gray-700 dark:text-gray-300 disabled:opacity-50"
              >
                {modalTab === 'edit' ? 'Annuler' : 'Fermer'}
              </button>
              {modalTab === 'edit' && (
                <button
                  onClick={saveChanges}
                  disabled={saving || !editForm.selling_price}
                  className="flex-1 min-w-[120px] min-h-[44px] px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 disabled:opacity-50 disabled:cursor-not-allowed flex items-center justify-center"
                >
                  {saving ? (
                    <>
                      <div className="animate-spin rounded-full h-4 w-4 border-b-2 border-white mr-2"></div>
                      Sauvegarde...
                    </>
                  ) : (
                    <>
                      <Save className="w-4 h-4 mr-2" />
                      Sauvegarder
                    </>
                  )}
                </button>
              )}
            </div>
          </div>
        </div>
      )}


      {/* Modal diagnostic "Voir détail" - liste des BT/BL qui réservent un item */}
      {/* ===== MODAL RECALCUL DES COÛTANTS USD ===== */}
      {showUsdRecalcModal && (
        <div
          className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center p-4 z-50"
          onClick={(e) => {
            if (e.target === e.currentTarget && !recalcApplying) setShowUsdRecalcModal(false);
          }}
        >
          <div className="bg-white dark:bg-gray-900 rounded-xl w-full max-w-2xl shadow-2xl max-h-[90vh] flex flex-col">
            <div className="bg-gradient-to-r from-blue-600 to-indigo-600 text-white px-6 py-4 rounded-t-xl">
              <h3 className="text-lg font-bold">Recalculer les coûtants achetés en USD</h3>
              <p className="text-blue-100 text-sm mt-1">
                1 USD = {formatRate(exchange.rate)} CAD
                {exchange.source ? ` — ${exchange.source}` : ''}
                {exchange.rateDate ? ` (${formatRateDate(exchange.rateDate)})` : ''}
                {' '}&bull; frais {parseFloat(exchange.feePercent || 0).toFixed(1)} %
              </p>
            </div>

            <div className="p-6 overflow-y-auto flex-1">
              {recalcLoading && (
                <div className="flex items-center gap-2 text-gray-600 dark:text-gray-400">
                  <Loader2 className="w-4 h-4 animate-spin" /> Calcul de l&apos;aperçu…
                </div>
              )}

              {recalcError && (
                <div className="mb-4 p-3 rounded-lg bg-red-50 dark:bg-red-900/30 border border-red-200 dark:border-red-800 text-sm text-red-700 dark:text-red-300">
                  ⚠️ {recalcError}
                </div>
              )}

              {recalcPreview && recalcPreview.total === 0 && (
                <p className="text-sm text-gray-600 dark:text-gray-400">
                  Aucun article n&apos;est marqué comme acheté en USD. Ouvrez la fiche d&apos;un
                  produit et basculez son prix coûtant sur <strong>USD</strong> pour qu&apos;il
                  apparaisse ici.
                </p>
              )}

              {recalcPreview && recalcPreview.total > 0 && (
                <>
                  <p className="text-sm text-gray-700 dark:text-gray-300 mb-3">
                    <strong>{recalcPreview.changed}</strong> coûtant(s) à modifier sur{' '}
                    {recalcPreview.total} article(s) achetés en USD. Le prix vendant n&apos;est pas
                    touché, et l&apos;historique des prix est conservé.
                  </p>
                  <div className="overflow-x-auto border border-gray-200 dark:border-gray-700 rounded-lg">
                    <table className="min-w-full text-sm">
                      <thead className="bg-gray-50 dark:bg-gray-800">
                        <tr className="text-left text-gray-600 dark:text-gray-400">
                          <th className="px-3 py-2">Code</th>
                          <th className="px-3 py-2">USD</th>
                          <th className="px-3 py-2 text-right">Coûtant actuel</th>
                          <th className="px-3 py-2 text-right">Nouveau</th>
                          <th className="px-3 py-2 text-right">Écart</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-gray-200 dark:divide-gray-700">
                        {recalcPreview.items.map((row) => (
                          <tr key={`${row.table}-${row.product_id}`} className="dark:text-gray-200">
                            <td className="px-3 py-2 font-medium">{row.product_id}</td>
                            <td className="px-3 py-2">
                              {row.cost_price_usd != null ? `${row.cost_price_usd.toFixed(2)} $` : '—'}
                            </td>
                            <td className="px-3 py-2 text-right">{formatCurrency(row.old_cost)}</td>
                            <td className="px-3 py-2 text-right">
                              {row.new_cost != null ? formatCurrency(row.new_cost) : '—'}
                            </td>
                            <td
                              className={`px-3 py-2 text-right font-medium ${
                                !row.delta
                                  ? 'text-gray-400'
                                  : row.delta > 0
                                  ? 'text-red-600'
                                  : 'text-green-600'
                              }`}
                            >
                              {row.delta != null
                                ? `${row.delta > 0 ? '+' : ''}${row.delta.toFixed(2)} $`
                                : row.skipped}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </>
              )}
            </div>

            <div className="bg-gray-50 dark:bg-gray-800 px-6 py-4 rounded-b-xl flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowUsdRecalcModal(false)}
                disabled={recalcApplying}
                className="px-4 py-2 border border-gray-300 dark:border-gray-600 rounded-lg dark:text-gray-200 hover:bg-gray-100 dark:hover:bg-gray-700 disabled:opacity-50"
              >
                Annuler
              </button>
              <button
                type="button"
                onClick={applyUsdRecalc}
                disabled={recalcApplying || !recalcPreview || !recalcPreview.changed}
                className="px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 disabled:opacity-50 flex items-center gap-2"
              >
                {recalcApplying && <Loader2 className="w-4 h-4 animate-spin" />}
                {recalcApplying ? 'Application…' : 'Appliquer les nouveaux coûtants'}
              </button>
            </div>
          </div>
        </div>
      )}

      {showReservationModal && reservationModalProduct && (() => {
        const entries = reservationDetails[reservationModalProduct.product_id] || [];
        const total = entries.reduce((sum, e) => sum + (parseFloat(e.quantity) || 0), 0);
        return (
          <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-[60] p-4">
            <div className="bg-white dark:bg-gray-900 rounded-lg w-full max-w-lg max-h-[85vh] flex flex-col">
              <div className="bg-gradient-to-r from-orange-500 to-amber-500 text-white px-5 py-3 rounded-t-lg flex items-center justify-between">
                <div className="min-w-0">
                  <div className="font-semibold truncate">{reservationModalProduct.product_id}</div>
                  <div className="text-xs opacity-90 truncate">{reservationModalProduct.description}</div>
                </div>
                <button
                  onClick={() => { setShowReservationModal(false); setReservationModalProduct(null); }}
                  className="ml-3 p-1 rounded hover:bg-white/20"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
              <div className="p-4 overflow-y-auto">
                <div className="mb-3 text-sm text-gray-600 dark:text-gray-400">
                  Total réservé : <span className="font-semibold text-orange-700 dark:text-orange-400">{total}</span> unité(s)
                  {' '}sur {entries.length} document{entries.length > 1 ? 's' : ''}
                </div>
                {entries.length === 0 ? (
                  <div className="text-center py-8 text-gray-500 dark:text-gray-400 text-sm">
                    Aucune réservation active pour cet item.
                  </div>
                ) : (
                  <div className="space-y-2">
                    {entries.map((e, i) => (
                      <div
                        key={`${e.type}-${e.id}-${i}`}
                        className="border border-gray-200 dark:border-gray-700 rounded-lg p-3 flex items-start justify-between gap-3 bg-white dark:bg-gray-800"
                      >
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className={`text-xs font-bold px-2 py-0.5 rounded ${
                              e.type === 'BT'
                                ? 'bg-indigo-100 text-indigo-700 dark:bg-indigo-900/40 dark:text-indigo-300'
                                : 'bg-teal-100 text-teal-700 dark:bg-teal-900/40 dark:text-teal-300'
                            }`}>
                              {e.type}
                            </span>
                            <span className="font-semibold text-gray-900 dark:text-gray-100 truncate">
                              {e.number}
                            </span>
                            <span className={`text-xs px-2 py-0.5 rounded ${
                              e.status === 'draft'
                                ? 'bg-gray-200 text-gray-700 dark:bg-gray-700 dark:text-gray-300'
                                : 'bg-blue-100 text-blue-700 dark:bg-blue-900/40 dark:text-blue-300'
                            }`}>
                              {getDocStatusLabel(e.status)}
                            </span>
                          </div>
                          <div className="text-sm text-gray-600 dark:text-gray-400 truncate mt-0.5">
                            {e.client}
                          </div>
                        </div>
                        <div className="font-bold text-orange-700 dark:text-orange-400 whitespace-nowrap">
                          -{e.quantity}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
              <div className="border-t dark:border-gray-700 px-4 py-3 flex justify-end bg-gray-50 dark:bg-gray-800 rounded-b-lg">
                <button
                  onClick={() => { setShowReservationModal(false); setReservationModalProduct(null); }}
                  className="px-4 py-2 bg-gray-200 dark:bg-gray-700 dark:text-gray-200 rounded-lg hover:bg-gray-300 dark:hover:bg-gray-600"
                >
                  Fermer
                </button>
              </div>
            </div>
          </div>
        );
      })()}

      {/* Fenêtre de suppression d'une fiche (doublons): vérification puis confirmation */}
      {deleteTarget && (() => {
        const item = deleteTarget;
        const check = deleteCheck;
        const qty = quantityMap[item.product_id] || { onOrder: 0, reserved: 0 };
        const stock = parseFloat(item.stock_qty) || 0;
        const movements = check?.movements || [];
        const movementsTotal = check?.movements_total || 0;
        const twins = check?.twins || [];
        const usage = check?.usage || {};
        const docLines = [
          usage.work_order_lines > 0 && `${usage.work_order_lines} ligne(s) de BT`,
          usage.delivery_note_lines > 0 && `${usage.delivery_note_lines} ligne(s) de BL`,
          usage.purchase_order_lines > 0 && `${usage.purchase_order_lines} ligne(s) de BA`,
        ].filter(Boolean);
        const priceLevels = check?.has_price_history
          ? [['n-1', '1st'], ['n-2', '2nd'], ['n-3', '3rd']].filter(([, k]) =>
              check.product[`cost_price_${k}`] != null || check.product[`selling_price_${k}`] != null)
          : [];
        return (
          <div className="fixed inset-0 bg-black bg-opacity-60 flex items-end sm:items-center justify-center z-[70] p-0 sm:p-4">
            <div className="bg-white dark:bg-gray-900 rounded-t-lg sm:rounded-lg w-full max-w-xl max-h-[92vh] flex flex-col">
              <div className="bg-red-600 text-white px-5 py-3 rounded-t-lg flex items-center justify-between">
                <div className="min-w-0">
                  <div className="font-semibold flex items-center gap-2">
                    <Trash2 className="w-5 h-5 shrink-0" />
                    Supprimer ce produit ?
                  </div>
                  <div className="text-xs opacity-90 truncate">
                    {item.product_id} — {item.description} ({stockKindLabel(item)})
                  </div>
                </div>
                <button
                  onClick={closeDeleteModal}
                  disabled={deleting}
                  className="p-2 min-w-[44px] min-h-[44px] flex items-center justify-center rounded hover:bg-white/20 disabled:opacity-50"
                  aria-label="Fermer"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <div className="flex-1 overflow-y-auto p-4 space-y-3 text-sm">
                {deleteLoading && (
                  <div className="flex items-center justify-center py-10 text-gray-600 dark:text-gray-400">
                    <Loader2 className="w-6 h-6 animate-spin mr-3" />
                    Vérification des mouvements et de l'historique…
                  </div>
                )}

                {deleteError && (
                  <div className="bg-red-50 dark:bg-red-900/30 border border-red-300 dark:border-red-700 text-red-800 dark:text-red-200 rounded-lg p-3">
                    <div className="font-medium">{deleteError}</div>
                    {!check && !deleteLoading && (
                      <button
                        onClick={() => openDeleteModal(item)}
                        className="mt-2 min-h-[44px] px-3 py-2 text-xs border border-red-300 dark:border-red-600 rounded-lg hover:bg-red-100 dark:hover:bg-red-900/50"
                      >
                        Revérifier
                      </button>
                    )}
                  </div>
                )}

                {check && (
                  <>
                    {/* Doublons du même code */}
                    {twins.length > 0 ? (
                      <div className="bg-blue-50 dark:bg-blue-900/20 border border-blue-200 dark:border-blue-700 rounded-lg p-3">
                        <div className="font-medium text-blue-900 dark:text-blue-200">
                          {twins.length} autre(s) fiche(s) avec le même code — elle(s) sera(ont) conservée(s):
                        </div>
                        <ul className="mt-1 space-y-0.5 text-xs text-blue-800 dark:text-blue-300">
                          {twins.map((t, i) => (
                            <li key={`${t._source}-${t.id ?? t.product_id}-${i}`}>
                              • {t.product_id} — {t.description || '(sans description)'} · {stockKindLabel(t)} · en main {parseFloat(t.stock_qty) || 0} · vendant {formatCurrency(t.selling_price)}
                            </li>
                          ))}
                        </ul>
                      </div>
                    ) : (
                      <div className="bg-amber-50 dark:bg-amber-900/20 border border-amber-300 dark:border-amber-700 text-amber-900 dark:text-amber-200 rounded-lg p-3">
                        <span className="font-medium">Aucune autre fiche ne porte ce code.</span>{' '}
                        Ce n'est pas un doublon de code: après suppression, ce produit n'existera plus du tout.
                      </div>
                    )}

                    {/* Avertissements stock / documents */}
                    {(stock !== 0 || qty.reserved > 0 || qty.onOrder > 0 || docLines.length > 0 ||
                      usage.associations > 0 || usage.items_to_order_pending > 0) && (
                      <div className="bg-amber-50 dark:bg-amber-900/20 border border-amber-300 dark:border-amber-700 text-amber-900 dark:text-amber-200 rounded-lg p-3">
                        <div className="font-medium flex items-center gap-1.5">
                          <AlertCircle className="w-4 h-4 shrink-0" /> À vérifier avant de supprimer
                        </div>
                        <ul className="mt-1 space-y-0.5 text-xs">
                          {stock !== 0 && <li>• Quantité en main: <b>{stock}</b> — elle disparaît avec la fiche</li>}
                          {qty.reserved > 0 && <li>• Réservé dans des BT/BL non signés: <b>{qty.reserved}</b></li>}
                          {qty.onOrder > 0 && <li>• En commande (AF): <b>{qty.onOrder}</b></li>}
                          {docLines.length > 0 && <li>• Utilisé dans {docLines.join(', ')} (les documents ne sont pas modifiés)</li>}
                          {usage.items_to_order_pending > 0 && <li>• {usage.items_to_order_pending} ligne(s) dans la liste « À Commander »</li>}
                          {usage.associations > 0 && (
                            <li>• {usage.associations} lien(s) « As »{twins.length === 0 ? ' — ils seront retirés' : ' (conservés pour l\'autre fiche)'}</li>
                          )}
                        </ul>
                      </div>
                    )}

                    {/* Historique de prix */}
                    <div className="border dark:border-gray-700 rounded-lg p-3">
                      <div className="font-medium text-gray-900 dark:text-gray-100 flex items-center gap-1.5">
                        <DollarSign className="w-4 h-4" /> Historique de prix
                      </div>
                      {priceLevels.length === 0 ? (
                        <div className="text-xs text-gray-500 dark:text-gray-400 mt-1">Aucun historique de prix.</div>
                      ) : (
                        <ul className="mt-1 space-y-0.5 text-xs text-gray-700 dark:text-gray-300">
                          {priceLevels.map(([label, k]) => (
                            <li key={k}>
                              • {label}: coûtant {check.product[`cost_price_${k}`] != null ? formatCurrency(check.product[`cost_price_${k}`]) : '-'}
                              {' · '}vendant {check.product[`selling_price_${k}`] != null ? formatCurrency(check.product[`selling_price_${k}`]) : '-'}
                              {check.product[`price_updated_at_${k}`] ? ` · ${formatPriceDate(check.product[`price_updated_at_${k}`])}` : ''}
                            </li>
                          ))}
                          <li className="text-red-700 dark:text-red-400">Cet historique sera perdu avec la fiche.</li>
                        </ul>
                      )}
                    </div>

                    {/* Mouvements d'inventaire */}
                    <div className="border dark:border-gray-700 rounded-lg p-3">
                      <div className="font-medium text-gray-900 dark:text-gray-100 flex items-center gap-1.5">
                        <History className="w-4 h-4" /> Mouvements d'inventaire ({movementsTotal})
                      </div>
                      {movementsTotal === 0 ? (
                        <div className="text-xs text-gray-500 dark:text-gray-400 mt-1">Aucun mouvement pour ce code.</div>
                      ) : (
                        <>
                          <div className="text-xs text-gray-600 dark:text-gray-400 mt-1 mb-2">
                            Les mouvements sont rattachés au <b>code</b> {item.product_id}
                            {twins.length > 0 ? ' (partagés avec l\'autre fiche du même code)' : ''}. Ils restent dans la base après la suppression.
                          </div>
                          <div className="space-y-1.5 max-h-64 overflow-y-auto pr-1">
                            {movements.map((m, i) => {
                              const isIn = m.movement_type === 'IN';
                              return (
                                <div
                                  key={m.id || i}
                                  className={`border rounded p-2 text-xs ${isIn
                                    ? 'bg-green-50 dark:bg-green-900/20 border-green-200 dark:border-green-700'
                                    : 'bg-red-50 dark:bg-red-900/20 border-red-200 dark:border-red-700'}`}
                                >
                                  <div className="flex justify-between gap-2">
                                    <span className="font-bold text-gray-900 dark:text-gray-100">
                                      {isIn ? '+' : '−'}{parseFloat(m.quantity).toFixed(2)} {m.unit}
                                      <span className="ml-2 font-normal text-gray-500 dark:text-gray-400">{movementTypeLabel(m.reference_type)}</span>
                                    </span>
                                    <span className="shrink-0 text-gray-700 dark:text-gray-300">{formatMovementDate(m.created_at)}</span>
                                  </div>
                                  <div className="text-gray-600 dark:text-gray-400 truncate">
                                    {m.notes || m.reference_number || '-'}
                                  </div>
                                </div>
                              );
                            })}
                          </div>
                          {movementsTotal > movements.length && (
                            <div className="text-xs text-gray-500 dark:text-gray-400 mt-2">
                              {movements.length} plus récents affichés sur {movementsTotal}.
                            </div>
                          )}
                        </>
                      )}
                    </div>

                    {/* Alternative: fusionner au lieu de supprimer (rien n'est perdu) — si un code semblable existe */}
                    {getDuplicatesOf(item).length > 0 && (
                    <div className="bg-indigo-50 dark:bg-indigo-900/20 border border-indigo-200 dark:border-indigo-700 rounded-lg p-3 flex flex-col sm:flex-row sm:items-center gap-2">
                      <div className="flex-1 text-xs text-indigo-900 dark:text-indigo-200">
                        <b>Code semblable trouvé: {getDuplicatesOf(item).map(d => d.product_id).join(', ')}.</b> Fusionnez-les plutôt: les mouvements, les documents
                        et l'historique de prix sont regroupés sur la fiche que vous gardez.
                      </div>
                      <button
                        type="button"
                        onClick={() => setMergeItem(item)}
                        disabled={deleting}
                        className="shrink-0 min-h-[44px] px-3 py-2 text-xs font-medium bg-indigo-600 text-white rounded-lg hover:bg-indigo-700 disabled:opacity-50 flex items-center justify-center gap-1"
                      >
                        <GitMerge className="w-4 h-4" />
                        Fusionner…
                      </button>
                    </div>
                    )}

                    <div className="text-xs text-red-700 dark:text-red-400 font-medium">
                      La suppression est définitive: la fiche est effacée de la base de données et ne peut pas être récupérée.
                    </div>
                  </>
                )}
              </div>

              <div className="bg-gray-50 dark:bg-gray-800 px-4 py-3 flex gap-3 border-t dark:border-gray-700 rounded-b-lg">
                <button
                  onClick={closeDeleteModal}
                  disabled={deleting}
                  className="flex-1 min-h-[44px] px-4 py-2 border border-gray-300 dark:border-gray-600 rounded-lg hover:bg-gray-100 dark:hover:bg-gray-700 dark:text-gray-300 disabled:opacity-50"
                >
                  Annuler
                </button>
                <button
                  onClick={confirmDeleteProduct}
                  disabled={!check || deleteLoading || deleting}
                  className="flex-1 min-h-[44px] px-4 py-2 bg-red-600 text-white rounded-lg hover:bg-red-700 disabled:opacity-50 disabled:cursor-not-allowed flex items-center justify-center gap-2"
                >
                  {deleting ? <Loader2 className="w-4 h-4 animate-spin" /> : <Trash2 className="w-4 h-4" />}
                  {deleting ? 'Suppression…' : (movementsTotal > 0 ? 'J\'ai vu les mouvements — Supprimer' : 'Supprimer définitivement')}
                </button>
              </div>
            </div>
          </div>
        );
      })()}

      {/* Fenêtre de suppression en lot */}
      {bulkDelete && (
        <div className="fixed inset-0 bg-black bg-opacity-60 flex items-end sm:items-center justify-center z-[70] p-0 sm:p-4">
          <div className="bg-white dark:bg-gray-900 rounded-t-lg sm:rounded-lg w-full max-w-xl max-h-[92vh] flex flex-col">
            <div className="bg-red-600 text-white px-5 py-3 rounded-t-lg font-semibold flex items-center gap-2">
              <Trash2 className="w-5 h-5" /> Supprimer des produits
            </div>
            <div className="p-5 space-y-4 overflow-y-auto text-sm text-gray-800 dark:text-gray-200">
              {bulkDelete.loading && (
                <p className="flex items-center gap-2"><Loader2 className="w-4 h-4 animate-spin" /> Vérification des produits sélectionnés…</p>
              )}
              {bulkDelete.error && (
                <p className="rounded-lg border border-red-300 dark:border-red-700 bg-red-50 dark:bg-red-900/20 text-red-700 dark:text-red-300 p-3">
                  {bulkDelete.error}
                </p>
              )}
              {bulkDelete.data && (
                <>
                  <div className="rounded-lg border border-red-300 dark:border-red-700 bg-red-50 dark:bg-red-900/20 p-3">
                    <p className="font-semibold text-red-800 dark:text-red-200">
                      {bulkDelete.data.deletable.length} produit(s) seront supprimés
                    </p>
                    <p className="text-xs text-red-700 dark:text-red-300 mt-1">
                      Ils n&apos;ont jamais servi: stock à 0, aucun mouvement, absents de tous les documents. Une copie de chaque fiche est gardée dans la corbeille de la base.
                    </p>
                    {bulkDelete.data.deletable.length > 0 && (
                      <ul className="mt-2 max-h-40 overflow-y-auto text-xs space-y-0.5">
                        {bulkDelete.data.deletable.map((p) => (
                          <li key={p.product_id}><span className="font-mono">{p.product_id}</span> — {p.description}</li>
                        ))}
                      </ul>
                    )}
                  </div>
                  {bulkDelete.data.kept.length > 0 && (
                    <div className="rounded-lg border border-gray-300 dark:border-gray-600 bg-gray-50 dark:bg-gray-800 p-3">
                      <p className="font-semibold">{bulkDelete.data.kept.length} produit(s) seront gardés</p>
                      <p className="text-xs text-gray-600 dark:text-gray-400 mt-1">
                        Ils ont déjà servi. Pour en supprimer un quand même, ouvrez sa fiche et utilisez le bouton « Supprimer ».
                      </p>
                      <ul className="mt-2 max-h-40 overflow-y-auto text-xs space-y-0.5">
                        {bulkDelete.data.kept.map((p) => (
                          <li key={p.product_id}>
                            <span className="font-mono">{p.product_id}</span> — {p.reasons.join(', ')}
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}
                </>
              )}
            </div>
            <div className="px-5 py-3 border-t dark:border-gray-700 flex gap-3">
              <button
                type="button"
                onClick={() => setBulkDelete(null)}
                disabled={bulkDelete.deleting}
                className="flex-1 min-h-[44px] rounded-lg border border-gray-300 dark:border-gray-600 text-gray-700 dark:text-gray-200 font-medium hover:bg-gray-50 dark:hover:bg-gray-800 disabled:opacity-50"
              >
                Annuler
              </button>
              <button
                type="button"
                onClick={confirmBulkDelete}
                disabled={bulkDelete.loading || bulkDelete.deleting || !bulkDelete.data || bulkDelete.data.deletable.length === 0}
                className="flex-1 min-h-[44px] rounded-lg bg-red-600 hover:bg-red-700 text-white font-medium disabled:opacity-50 flex items-center justify-center gap-2"
              >
                {bulkDelete.deleting ? <Loader2 className="w-4 h-4 animate-spin" /> : <Trash2 className="w-4 h-4" />}
                Supprimer {bulkDelete.data ? `(${bulkDelete.data.deletable.length})` : ''}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Fenêtre « Nouveau produit » */}
      {showNewProduct && (
        <NewProductModal
          userLabel={currentUser?.email ? currentUser.email.split('@')[0] : 'utilisateur'}
          onClose={() => setShowNewProduct(false)}
          onCreated={(product) => {
            setShowNewProduct(false);
            showToast(`Produit ${product.product_id} créé`, 'success');
            // Affiche la nouvelle fiche: la recherche serveur se lance sur son code
            setSearchTerm(product.product_id);
          }}
        />
      )}

      {/* Fenêtre de fusion de doublons */}
      {mergeItem && (
        <ProductMergeModal
          item={mergeItem}
          suggestions={getDuplicatesOf(mergeItem)}
          onClose={() => setMergeItem(null)}
          onMerged={handleMerged}
        />
      )}

      {/* Toast notification */}
      {toast && (
        <div className={`fixed bottom-6 left-1/2 transform -translate-x-1/2 z-[100] px-5 py-3 rounded-lg shadow-lg text-white text-sm font-medium transition-opacity ${
          toast.type === 'error' ? 'bg-red-600' : 'bg-green-600'
        }`}>
          {toast.message}
        </div>
      )}

    </div>
  );
}
