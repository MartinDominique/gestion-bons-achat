/**
 * @file components/invoices/InvoiceEditor.js
 * @description Éditeur de facture avec lignes éditables et calculs automatiques
 *              - Pré-remplit les lignes depuis un BT ou BL source
 *              - Lignes: main d'oeuvre, transport, matériaux, forfait, autre
 *              - Calculs TPS/TVQ en temps réel
 *              - Affiche coûtant unitaire et quantité en main pour les matériaux
 *              - Code produit cliquable ouvrant le vrai modal d'inventaire (éditable)
 *              - Actions: sauvegarder, envoyer, annuler
 *              - Voyant marge faible: carré du prix vendant en rouge si marge < seuil
 *                (seuil configurable dans Paramètres, défaut 10%) OU si le prix vendant
 *                est à 0 $ (même coûtant à 0 / inconnu) + bandeau récapitulatif.
 *                Alerte interne seulement — n'apparaît JAMAIS sur la facture client (PDF).
 *              - Sélection des destinataires d'envoi: liste des emails du client (cases
 *                à cocher) + ajout d'une adresse personnalisée, au-dessus des boutons d'action.
 *              - Consultation BA/Soumission liés: badges cliquables (N° BA et N° soumission)
 *                dans l'entête ouvrant un panneau latéral en lecture seule (prix de vente
 *                déjà donnés au client), côte-à-côte sur desktop / superposition sur mobile.
 *              - Lignes de main d'oeuvre: la date du TimeTracker est toujours ajoutée au
 *                libellé (confirmation de la date des travaux du BT), suivie de la
 *                description de session si elle est saisie, le tout sur une seule ligne
 *                (« Main d'oeuvre — Régulier — 15 août 2026 — Panneau #3 »).
 *              - Prix Jobé (forfait): section « Détail du forfait » 100 % INTERNE listant les
 *                composantes du BT/BL (M.O. heures × taux, transport, matériaux qté/vendant/
 *                coûtant/marge). Le prix forfaitaire est pré-rempli avec le total du détail
 *                et reste modifiable; la facture client ne montre que la ligne forfait.
 *                Le détail est conservé dans invoices.jobe_detail_items (jamais sur le PDF).
 *              - Recherche d'article (InvoiceProductSearch, même recherche tolérante que BT/BL)
 *                pour ajouter une ligne matériau à la facture ou au détail du forfait.
 *              - Inventaire synchronisé après chaque sauvegarde (POST sync-inventory): article
 *                retiré/ajouté/quantité changée dans la facture → retour ou sortie de stock
 *                par rapport au BT/BL (mouvements 'invoice', idempotent). Résumé affiché.
 *              - Case « Varia » (déduction, création depuis un BT/BL seulement) au-dessus de
 *                « Prix forfaitaire (Jobe) ». Cocher ouvre une fenêtre de confirmation. Une fois
 *                cochée, « Sauvegarder » n'enregistre AUCUNE facture (pas de numéro, rien dans
 *                l'archive, l'état de compte ni les rapports): POST /api/invoices/deduction
 *                ajuste l'inventaire selon les quantités de la fiche et marque le BT/BL
 *                « Varia » (invoice_id = -2). « Imprimer » et « Sauvegarder & Envoyer » restent
 *                affichés mais répondent « NE FONCTIONNE PAS ».
 * @version 2.21.0
 * @date 2026-12-22
 * @changelog
 *   2.21.0 - Suivi de livraison: après « Sauvegarder & Envoyer », l'identifiant Resend (`email_send`) est
 *            transmis à onClose(true, { emailSend }) pour que la liste affiche le suivi (EmailDeliveryStatus)
 *   2.20.0 - Badge interne « Coût màj: 26/12 ▲ » à la suite de « Coûtant · En main · Marge » (lignes matériaux
 *            + détail du forfait, desktop et cellulaire): date AA/MM de la dernière mise à jour du coûtant de
 *            la fiche + flèche rouge (monté) / verte (baissé). Jamais sur la facture client
 *            (components/inventory/CostUpdateBadge.js)
 *   2.19.0 - Produits assemblés (kits): « En main: kit » sur les lignes matériau d'un kit (son stock sort sur ses
 *            composantes à la sauvegarde, via sync-inventory). La facture client ne montre toujours que le kit
 *   2.18.1 - Fusion des items non-inventaire dans `products` (un seul type de produit): ne lit plus que la table `products`
 *   2.18.0 - Voyant rouge aussi quand le prix vendant d'un matériau est à 0 $ (coûtant à 0 ou
 *            inconnu compris): carré rouge + icône + bandeau « n article(s) avec un prix
 *            vendant à 0 $ », infobulle « Prix vendant à 0 $ — à vérifier ». Avant, un item
 *            à 0 $ / 0 $ passait sans aucun signal. Prix négatif (crédit) non signalé.
 *   2.17.1 - La case s'appelle « Varia » (même mot que la mention), plus « Déduction »
 *   2.17.0 - Déduction « Varia »: case + fenêtre de confirmation, sauvegarde sans facture
 *            (inventaire ajusté + BT/BL marqué), Imprimer/Envoyer neutralisés avec mention
 *   2.16.0 - Conditions de paiement: liste du sélecteur et condition par défaut tirées de
 *            lib/constants/paymentTerms (client → Paramètres → Net 30 jours), même source
 *            que le calcul de l'échéance côté serveur
 *   2.15.1 - Résultats de la recherche d'article visibles (liste dans le flux, plus coupée
 *            par le cadre des lignes)
 *   2.15.0 - Recherche d'article (code/description, vendant, coûtant, En main) pour ajouter
 *            un matériau dans la facture et dans le détail du forfait (fusion des quantités
 *            si l'article est déjà présent). Après chaque sauvegarde, l'inventaire est
 *            ajusté selon les matériaux facturés vs ceux du BT/BL (retour en stock d'un
 *            article retiré, sortie d'un article ajouté) et un résumé est affiché.
 *   2.14.0 - Détail du forfait: coûtant M.O. (heures × coût horaire interne des Paramètres),
 *            coûtant total, profit brut et marge estimée de la job; alerte si le prix facturé
 *            est sous le coûtant total. Facture Jobé existante rouverte avec un forfait à 0 $:
 *            le prix est proposé automatiquement à partir du total du détail reconstruit.
 *   2.13.0 - Prix Jobé: la facture n'arrivait plus avec AUCUN prix (ligne forfait à 0 $, sans
 *            aucune composante visible). Ajout du « Détail du forfait » interne (toutes les
 *            composantes du BT/BL avec qté, vendant, coûtant, marge, total), pré-remplissage
 *            du prix forfaitaire avec le total du détail, comparaison prix facturé vs détail
 *            vs coûtant matériaux, bouton « Utiliser ce total », régénération depuis le BT/BL.
 *            Le détail est sauvegardé (jobe_detail_items) et relu à la réouverture; PDF client,
 *            rapports et état de compte inchangés (ils ne lisent que line_items).
 *   2.12.0 - Destinataires: ajout du Contact #3 et des adresses supplémentaires du dossier client
 *           (même liste complète que l'état de compte et le BCC)
 *   2.11.3 - « Erreur création facture »: le détail serveur (ex. numéro en double) est
 *            affiché dans le message au lieu d'un libellé opaque
 *   2.11.2 - Création: alerte si le lien BT/BL ↔ facture ou le prochain numéro n'a pas pu
 *            être écrit (warning renvoyé par POST /api/invoices)
 *   2.11.1 - Envoi/Impression: alerte « courriel envoyé mais statut non enregistré »
 *            (status_updated:false renvoyé par send-email quand la base ne répond pas)
 *   2.11.0 - Date du TimeTracker TOUJOURS affichée sur les lignes de main d'oeuvre, y compris
 *            sur un BT à session unique (nécessaire pour confirmer la date des travaux)
 *   2.10.0 - Libellé main d'oeuvre enrichi de la date + description du TimeTracker quand le BT
 *            a plusieurs sessions (date seule si pas de description, rien si session unique)
 *   2.9.0 - Case à cocher "Inclure la signature sur la facture" (visible si BT/BL signé,
 *           cochée par défaut, décochable pour les cas sans signature client réelle)
 *   2.8.0 - Désactive le pull-to-refresh natif pendant l'édition (DisablePullToRefresh) pour éviter la perte de données sur mobile/tablette
 *   2.7.2 - Fix prix matériaux importés d'un AF: le unit_price stocké est le coûtant
 *           fournisseur. La facture utilise désormais le prix vendant de l'inventaire
 *           pour ces lignes (BT et BL), au lieu d'afficher le coûtant comme prix de vente.
 *   2.7.1 - Détection des soumissions importées au niveau des matériaux (note
 *           « Importé de soumission #... » / champ from_submission), en plus de la
 *           soumission du BA lié. Support de plusieurs badges de soumission.
 *   2.7.0 - Badges cliquables BA / Soumission dans l'entête → panneau de consultation
 *           latéral (InvoiceReferencePanel) pour vérifier les prix de vente client.
 *   2.6.0 - Sélection des destinataires email avant envoi (cases à cocher emails client
 *           + ajout adresse personnalisée). Emails sélectionnés transmis à send-email.
 *   2.5.0 - Voyant marge faible: carré prix vendant rouge + icône avertissement + bandeau
 *           récapitulatif quand marge < seuil min_margin_percent (Paramètres). Interne seulement.
 *   2.4.1 - Ajout traduction reference_type 'manual_edit' → 'Modification manuelle' dans historique mouvements
 *   2.4.0 - Fix prix matériaux BL: priorisation prix BA (client_po_items) > BL > inventaire
 *           Alignement fallbacks description/code produit BL avec BT
 *   2.3.0 - Ajout bouton "Imprimer" (génère PDF + marque envoyée, sans email)
 *           Affichage description BT/BL dans l'éditeur de facture
 *           Description BT/BL incluse dans le PDF facture
 *   2.2.0 - Actualisation auto du prix vendant sur les lignes facture après modification
 *           du produit dans le modal inventaire (coûtant, vendant, qté en main)
 *   2.1.0 - Modal produit remplacé par le vrai modal d'inventaire (éditable, 3 onglets)
 *           Fix affichage coûtant/qté en main sur lignes matériaux
 *   2.0.0 - Ajout coûtant unitaire + qté en main sur lignes matériaux,
 *           code produit cliquable ouvrant modal fiche produit (lecture seule)
 *   1.1.0 - Facture envoyée (sent) verrouillée en lecture seule
 *   1.0.1 - Ajout attributs autoCorrect/autoCapitalize/spellCheck sur tous les champs texte
 *   1.0.0 - Version initiale (Phase B Facturation MVP)
 */

'use client';

import { useState, useEffect, useMemo, useCallback } from 'react';
import { X, Plus, Trash2, Save, Send, DollarSign, FileText, AlertCircle, AlertTriangle, Lock, Package, History, Edit, ArrowDownCircle, ArrowUpCircle, Printer, Mail, ShoppingCart, EyeOff, RefreshCw, Calculator } from 'lucide-react';
import CostUpdateBadge from '../inventory/CostUpdateBadge';
import { supabase } from '../../lib/supabase';
import { buildPriceShiftUpdates } from '../../lib/utils/priceShift';
import { PAYMENT_TERMS, DEFAULT_PAYMENT_TERMS, resolvePaymentTerms } from '../../lib/constants/paymentTerms';
import { DEDUCTION_LABEL } from '../../lib/constants/deduction';
import InvoiceReferencePanel from './InvoiceReferencePanel';
import InvoiceProductSearch from './InvoiceProductSearch';
import DisablePullToRefresh from '../DisablePullToRefresh';

/**
 * Calcule le taux horaire selon le type de surcharge
 */
function getRate(baseRate, surchargeType) {
  switch (surchargeType) {
    case 'holiday':
      return baseRate * 2.0;
    case 'sunday':
    case 'saturday':
    case 'evening':
      return baseRate * 1.5;
    default:
      return baseRate;
  }
}

/**
 * Label de surcharge
 */
function getSurchargeLabel(surchargeType) {
  const labels = {
    saturday: 'Samedi (1.5\u00d7)',
    sunday: 'Dimanche (1.5\u00d7)',
    evening: 'Soir (1.5\u00d7)',
    holiday: 'Jour férié (2\u00d7)',
  };
  return labels[surchargeType] || 'Régulier';
}

/**
 * Formate une date de session du TimeTracker (YYYY-MM-DD) en « JJ MMM YYYY ».
 * Parsing manuel: `new Date('2026-08-15')` est interprété en UTC et afficherait
 * la veille en America/Toronto.
 */
function formatSessionDate(dateString) {
  if (!dateString) return '';
  const match = String(dateString).match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!match) return String(dateString);
  const [, year, month, day] = match;
  const d = new Date(Number(year), Number(month) - 1, Number(day));
  if (isNaN(d.getTime())) return String(dateString);
  return d.toLocaleDateString('fr-CA', { day: '2-digit', month: 'short', year: 'numeric' });
}

/**
 * Construit le libellé d'une ligne de main d'oeuvre.
 * Règles (demande Martin, 2026-08-20) — tout sur une seule ligne:
 *   - La date du TimeTracker est TOUJOURS affichée (même sur un BT à session unique):
 *     elle sert à confirmer la date des travaux du BT au moment de facturer.
 *   - La description de session s'ajoute après la date quand elle est saisie.
 *   → « Main d'oeuvre — Régulier — 15 août 2026 — Panneau #3 »
 *   → « Main d'oeuvre — Régulier — 15 août 2026 » (sans description)
 */
function buildLaborLabel(entry, surchargeType) {
  const parts = [`Main d'\u0153uvre \u2014 ${getSurchargeLabel(surchargeType)}`];
  const sessionDate = formatSessionDate(entry?.date);
  if (sessionDate) parts.push(sessionDate);
  const sessionDescription = (entry?.session_description || '').trim();
  if (sessionDescription) parts.push(sessionDescription);
  return parts.join(' \u2014 ');
}

/**
 * Extrait les numéros de soumission liés à un BT/BL.
 * Sources:
 *   - Soumission du BA lié (linked_po.submission_no)
 *   - Soumissions importées au niveau des matériaux:
 *       • champ direct from_submission/submission_number (en mémoire)
 *       • note persistée « Importé de soumission #2605-001 (...) »
 * Retourne un tableau de numéros distincts (ordre d'apparition conservé).
 */
function extractSubmissionNumbers(btOrBl) {
  const found = [];
  const add = (raw) => {
    if (!raw) return;
    const n = String(raw).trim().replace(/^#/, '');
    if (n && !found.includes(n)) found.push(n);
  };

  // Soumission du BA lié
  add(btOrBl?.linked_po?.submission_no);

  // Soumissions importées dans les matériaux
  const materials = btOrBl?.materials || [];
  materials.forEach((m) => {
    if (m?.from_submission && m?.submission_number) add(m.submission_number);
    const note = m?.notes || '';
    const match = note.match(/Importé de soumission\s+#?\s*([^\s(]+)/i);
    if (match) add(match[1]);
  });

  return found;
}

/**
 * Détecte un matériau importé depuis un Achat Fournisseur (AF).
 * À l'import AF (WorkOrderForm/DeliveryNoteForm), le unit_price stocké est le COÛTANT
 * fournisseur, pas le prix de vente. On le repère via le flag from_supplier_purchase
 * (en mémoire) ou la note persistée « Importé de #... » / « Importé de AF #... ».
 * (À ne pas confondre avec « Importé de soumission #... » qui porte le bon prix de vente.)
 */
function isImportedFromSupplier(mat) {
  if (!mat) return false;
  if (mat.from_supplier_purchase) return true;
  return /Importé de (AF )?#/i.test(mat.notes || '');
}

/**
 * Génère les lignes de facture depuis un BT source
 */
function generateBTLines(bt, settings) {
  const lines = [];
  const baseRate = bt.client?.hourly_rate_regular || settings?.default_hourly_rate || 0;
  const transportFee = bt.client?.transport_fee || 0;

  // Time entries → lignes main d'oeuvre
  if (bt.time_entries && bt.time_entries.length > 0) {
    bt.time_entries.forEach((entry, idx) => {
      const surchargeType = entry.surcharge_type || null;
      const rate = getRate(baseRate, surchargeType);
      const hours = entry.total_hours || 0;
      const lineTotal = Math.round(hours * rate * 100) / 100;

      const label = buildLaborLabel(entry, surchargeType);

      lines.push({
        id: `labor-${entry.date}-${entry.start_time || idx}`,
        type: 'labor',
        description: label,
        detail: `${hours}h \u00d7 ${rate.toFixed(2)} $/h`,
        quantity: hours,
        unit_price: rate,
        total: lineTotal,
        session_date: entry.date,
      });

      // Transport si applicable
      if (entry.include_transport_fee && transportFee > 0) {
        lines.push({
          id: `transport-${entry.date}-${idx}`,
          type: 'transport',
          description: 'Frais de déplacement',
          detail: entry.date || '',
          quantity: 1,
          unit_price: transportFee,
          total: transportFee,
          session_date: entry.date,
        });
      } else if (entry.include_transport_fee && transportFee === 0) {
        lines.push({
          id: `transport-${entry.date}-${idx}`,
          type: 'transport',
          description: 'Frais de déplacement',
          detail: entry.date || '',
          quantity: 1,
          unit_price: 0,
          total: 0,
          session_date: entry.date,
        });
      }
    });
  }

  // Matériaux
  if (bt.materials && bt.materials.length > 0) {
    bt.materials.forEach((mat) => {
      const qty = mat.quantity || 0;
      // Items importés d'un AF: unit_price stocké = coûtant fournisseur → on utilise
      // plutôt le prix vendant de l'inventaire (mat.product enrichi par le GET).
      const price = isImportedFromSupplier(mat)
        ? (mat.product?.selling_price || mat.unit_price || 0)
        : (mat.unit_price || mat.product?.selling_price || 0);
      const pid = mat.product_id || mat.code || null;
      lines.push({
        id: `mat-${pid || mat.id || Math.random()}`,
        type: 'material',
        description: mat.description || mat.product?.description || 'Article',
        detail: mat.product_code || mat.code || mat.product_id || '',
        quantity: qty,
        unit_price: price,
        total: Math.round(qty * price * 100) / 100,
        product_id: pid,
      });
    });
  }

  return lines;
}

/**
 * Génère les lignes de facture depuis un BL source
 * Priorité prix: BA (client_po_items) > BL material > produit inventaire
 */
function generateBLLines(bl) {
  const lines = [];

  // Construire un map des prix BA par product_id
  const baPriceMap = {};
  if (bl.linked_po?.items) {
    bl.linked_po.items.forEach(item => {
      if (item.product_id && item.selling_price) {
        baPriceMap[item.product_id] = parseFloat(item.selling_price);
      }
    });
  }

  if (bl.materials && bl.materials.length > 0) {
    bl.materials.forEach((mat) => {
      const qty = mat.quantity || 0;
      const pid = mat.product_id || mat.code || null;
      // Priorité: prix BA > (prix BL material OU vendant inventaire si importé d'un AF) > inventaire
      // Items importés d'un AF: unit_price stocké = coûtant → on préfère le vendant inventaire.
      const baPrice = pid ? baPriceMap[pid] : undefined;
      const fallbackPrice = isImportedFromSupplier(mat)
        ? (mat.product?.selling_price || mat.unit_price || 0)
        : (mat.unit_price || mat.product?.selling_price || 0);
      const price = baPrice || fallbackPrice;
      lines.push({
        id: `mat-${pid || mat.id || Math.random()}`,
        type: 'material',
        description: mat.description || mat.product?.description || 'Article',
        detail: mat.product_code || mat.code || mat.product_id || '',
        quantity: qty,
        unit_price: price,
        total: Math.round(qty * price * 100) / 100,
        product_id: pid,
      });
    });
  }

  return lines;
}

/**
 * Lignes détaillées d'un document source (BT ou BL), sans distinction Jobé ou non.
 * Sert au pré-remplissage normal ET au « Détail du forfait » interne d'une facture Prix Jobé.
 */
function generateSourceLines(type, btOrBl, settings) {
  if (!btOrBl) return [];
  return type === 'bt' ? generateBTLines(btOrBl, settings) : generateBLLines(btOrBl);
}

const round2 = (n) => Math.round((parseFloat(n) || 0) * 100) / 100;

/**
 * Ajoute un article (fiche produit) à une liste de lignes: si une ligne matériau porte déjà
 * ce code, sa quantité est augmentée de 1 (fusion, comme BT/BL); sinon une ligne est créée
 * (qté 1, prix vendant de l'inventaire).
 */
function addProductToLines(lines, product) {
  const code = String(product.product_id || '').trim();
  if (!code) return lines;
  const idx = lines.findIndex(l => l.type === 'material' && String(l.product_id || l.detail || '').trim() === code);
  if (idx >= 0) {
    return lines.map((l, i) => {
      if (i !== idx) return l;
      const qty = (parseFloat(l.quantity) || 0) + 1;
      const price = parseFloat(l.unit_price) || 0;
      return { ...l, quantity: qty, total: round2(qty * price) };
    });
  }
  const price = parseFloat(product.selling_price) || 0;
  return [...lines, {
    id: `mat-${code}-${Date.now()}`,
    type: 'material',
    description: product.description || code,
    detail: code,
    quantity: 1,
    unit_price: price,
    total: round2(price),
    product_id: code,
    unit: product.unit || 'UN',
  }];
}

const sumTotals = (lines) => round2(lines.reduce((sum, l) => sum + (parseFloat(l.total) || 0), 0));

export default function InvoiceEditor({ source, invoice, settings, onClose }) {
  const isEditing = !!invoice;
  const sourceType = source?.type || (invoice?.source_type === 'work_order' ? 'bt' : 'bl');
  const sourceData = source?.data;

  // State
  const [lineItems, setLineItems] = useState([]);
  const [invoiceDate, setInvoiceDate] = useState(new Date().toISOString().split('T')[0]);
  const [paymentTerms, setPaymentTerms] = useState(DEFAULT_PAYMENT_TERMS);
  const [notes, setNotes] = useState('');
  const [isPrixJobe, setIsPrixJobe] = useState(false);
  // Déduction « Varia »: la fiche ne produit AUCUNE facture (création depuis BT/BL seulement).
  // Seuls « Sauvegarder » (→ /api/invoices/deduction) et « Annuler » fonctionnent.
  const [isDeduction, setIsDeduction] = useState(false);
  const [showDeductionConfirm, setShowDeductionConfirm] = useState(false);
  // Détail INTERNE du forfait (Prix Jobé): composantes M.O./transport/matériaux du BT/BL.
  // Jamais transmis au client — sert à vérifier et à fixer le prix forfaitaire.
  const [jobeDetail, setJobeDetail] = useState([]);
  // Document source rechargé en mode édition (régénération du détail au besoin)
  const [fetchedSource, setFetchedSource] = useState(null);
  const [saving, setSaving] = useState(false);
  const [sending, setSending] = useState(false);
  const [printing, setPrinting] = useState(false);
  const [error, setError] = useState(null);
  const [success, setSuccess] = useState(null);
  const [sourceDescription, setSourceDescription] = useState('');
  // Nom du signataire du BT/BL source (null si non signé)
  const [sourceSignatureName, setSourceSignatureName] = useState(null);
  // Inclure ou non la signature sur le PDF de la facture
  const [showSignature, setShowSignature] = useState(true);

  // Références BA / Soumission liées au BT/BL source (consultation des prix client)
  // { baId, baNumber, submissionNumbers: string[] }
  // submissionNumbers = soumission du BA lié + soumissions importées au niveau des matériaux
  const [linkedRef, setLinkedRef] = useState({ baId: null, baNumber: null, submissionNumbers: [] });
  // Panneau de consultation ouvert: null | { type:'ba' } | { type:'soumission', number }
  const [referenceView, setReferenceView] = useState(null);

  // Destinataires email pour l'envoi de la facture
  // [{ email, label, checked }]
  const [emailRecipients, setEmailRecipients] = useState([]);
  const [newEmail, setNewEmail] = useState('');

  // Product data map: product_id → { cost_price, stock_qty, ... }
  const [productDataMap, setProductDataMap] = useState({});

  // Product modal (vrai modal inventaire éditable)
  const [editingProduct, setEditingProduct] = useState(null);
  const [productEditForm, setProductEditForm] = useState({ description: '', supplier: '', cost_price: '', selling_price: '', stock_qty: '' });
  const [productSaving, setProductSaving] = useState(false);
  const [productModalTab, setProductModalTab] = useState('edit');
  const [productMarginPercent, setProductMarginPercent] = useState('');
  const [productHistoryMovements, setProductHistoryMovements] = useState([]);
  const [productHistoryLoading, setProductHistoryLoading] = useState(false);

  // Tax rates from settings
  const tpsRate = settings?.tps_rate || 5.0;
  const tvqRate = settings?.tvq_rate || 9.975;

  // Seuil de marge minimale (alerte interne, jamais sur la facture client)
  const minMarginPercent = settings?.min_margin_percent ?? 10;
  // Coût horaire interne de la M.O. (Paramètres) — 0 = non configuré
  const laborCostRate = parseFloat(settings?.labor_cost_hourly_rate) || 0;

  // Facture envoyée = verrouillée en lecture seule
  const isLocked = invoice?.status === 'sent' || invoice?.status === 'paid';

  // Initialize from source or existing invoice
  useEffect(() => {
    if (invoice) {
      setLineItems(invoice.line_items || []);
      setInvoiceDate(invoice.invoice_date || new Date().toISOString().split('T')[0]);
      setPaymentTerms(resolvePaymentTerms(invoice.payment_terms));
      setNotes(invoice.notes || '');
      setIsPrixJobe(invoice.is_prix_jobe || false);
      const storedDetail = Array.isArray(invoice.jobe_detail_items) ? invoice.jobe_detail_items : [];
      setJobeDetail(storedDetail);
      setFetchedSource(null);
      // Charger la description du BT/BL source si disponible
      if (invoice.source_type && invoice.source_id) {
        const endpoint = invoice.source_type === 'work_order'
          ? `/api/work-orders/${invoice.source_id}`
          : `/api/delivery-notes/${invoice.source_id}`;
        fetch(endpoint)
          .then(r => r.json())
          .then(result => {
            if (result.success && result.data) {
              const desc = result.data.work_description || result.data.delivery_description || '';
              setSourceDescription(desc);
              const sigName = result.data.client_signature_name || null;
              setSourceSignatureName(sigName);
              setShowSignature(!!sigName);
              const lp = result.data.linked_po;
              setLinkedRef({
                baId: result.data.linked_po_id || lp?.id || null,
                baNumber: lp?.po_number || null,
                submissionNumbers: extractSubmissionNumbers(result.data),
              });
              setFetchedSource(result.data);
              // Facture Jobé sans détail enregistré (créée avant 2.13.0, ou migration non
              // passée): on reconstruit le détail depuis le BT/BL source.
              if (invoice.is_prix_jobe && storedDetail.length === 0) {
                const srcType = invoice.source_type === 'work_order' ? 'bt' : 'bl';
                const rebuilt = generateSourceLines(srcType, result.data, settings);
                setJobeDetail(rebuilt);
                // Brouillon Jobé créé avant 2.13.0 (forfait resté à 0 $): proposer le total
                // du détail comme prix forfaitaire, sans toucher un prix déjà saisi.
                const locked = invoice.status === 'sent' || invoice.status === 'paid';
                const existing = Array.isArray(invoice.line_items) ? invoice.line_items : [];
                const forfaitTotal = sumTotals(existing.filter(l => l.type === 'forfait'));
                const suggested = sumTotals(rebuilt);
                if (!locked && suggested > 0 && forfaitTotal === 0 && existing.some(l => l.type === 'forfait')) {
                  let done = false;
                  setLineItems(prev => prev.map(l => {
                    if (done || l.type !== 'forfait') return l;
                    done = true;
                    return { ...l, quantity: 1, unit_price: suggested, total: suggested };
                  }));
                }
              }
            }
          })
          .catch(() => {});
      }
    } else if (sourceData) {
      const btOrBl = sourceData;
      const isPJ = btOrBl.is_prix_jobe || false;
      setIsPrixJobe(isPJ);

      // Récupérer la description et la signature du BT/BL
      const desc = btOrBl.work_description || btOrBl.delivery_description || '';
      setSourceDescription(desc);
      const sigName = btOrBl.client_signature_name || null;
      setSourceSignatureName(sigName);
      setShowSignature(!!sigName);

      // Références BA / Soumission liées (consultation prix client)
      const lp = btOrBl.linked_po;
      setLinkedRef({
        baId: btOrBl.linked_po_id || lp?.id || null,
        baNumber: lp?.po_number || null,
        submissionNumbers: extractSubmissionNumbers(btOrBl),
      });

      if (isPJ) {
        // Détail interne = toutes les composantes du BT/BL; le prix forfaitaire proposé
        // est le total de ce détail (modifiable). Le client ne verra que la ligne forfait.
        const detail = generateSourceLines(source.type, btOrBl, settings);
        const suggested = sumTotals(detail);
        setJobeDetail(detail);
        setLineItems([{
          id: 'forfait-1',
          type: 'forfait',
          description: btOrBl.work_description || btOrBl.delivery_description || 'Travaux forfaitaires',
          detail: '',
          quantity: 1,
          unit_price: suggested,
          total: suggested,
        }]);
      } else {
        setJobeDetail([]);
        const lines = generateSourceLines(source.type, btOrBl, settings);
        setLineItems(lines);
      }

      // Condition du client → défaut des Paramètres → Net 30 jours (source unique)
      setPaymentTerms(resolvePaymentTerms(btOrBl.client?.payment_terms, settings?.default_payment_terms));
      setNotes(settings?.invoice_footer_note || '');
    }
  }, [invoice, sourceData, source?.type, settings]);

  // Construire la liste des destinataires email à partir des emails du client
  // Ordre de priorité (cascade): Facturation > Administration > Principal > Secondaire
  // Le premier disponible est coché par défaut (= comportement d'envoi actuel)
  useEffect(() => {
    const client = invoice?.client || sourceData?.client;
    if (!client) {
      setEmailRecipients([]);
      return;
    }

    const candidates = [
      { email: client.email_billing, label: 'Facturation' },
      { email: client.email_admin, label: 'Administration' },
      { email: client.email, label: 'Principal' },
      { email: client.email_2, label: 'Contact #2' },
      { email: client.email_3, label: 'Contact #3' },
      ...(Array.isArray(client.additional_emails) ? client.additional_emails : []).map(a => ({
        email: a?.email,
        label: a?.label || 'Supplémentaire',
      })),
    ].filter(c => c.email && String(c.email).trim());

    const seen = new Set();
    const unique = [];
    candidates.forEach(c => {
      const key = c.email.trim().toLowerCase();
      if (seen.has(key)) return;
      seen.add(key);
      unique.push({ email: c.email.trim(), label: c.label });
    });

    setEmailRecipients(unique.map((c, i) => ({ ...c, checked: i === 0 })));
  }, [invoice, sourceData]);

  // Fetch product data (cost_price, stock_qty) for material lines
  // (lignes de la facture + lignes du détail interne du forfait)
  useEffect(() => {
    const allLines = [...lineItems, ...jobeDetail];
    if (allLines.length === 0) return;

    // Collect all product_ids from material lines
    const allIds = [];
    allLines.forEach(l => {
      if (l.type !== 'material') return;
      const pid = l.product_id || l.detail;
      if (pid && !allIds.includes(pid)) allIds.push(pid);
    });

    if (allIds.length === 0) return;

    const fetchProductData = async () => {
      try {
        const { data: products } = await supabase
          .from('products')
          .select('product_id, description, cost_price, selling_price, stock_qty, supplier, is_kit, cost_price_1st, selling_price_1st, cost_price_2nd, selling_price_2nd, cost_price_3rd, selling_price_3rd, cost_price_updated_at')
          .in('product_id', allIds);

        const map = {};
        if (products) {
          products.forEach(p => { map[p.product_id] = { ...p, _source: 'products' }; });
        }
        setProductDataMap(map);
      } catch (err) {
        console.error('Erreur chargement données produits:', err);
      }
    };

    fetchProductData();
  }, [lineItems, jobeDetail]);

  // Open product modal (same as InventoryManager)
  const handleOpenProductModal = useCallback(async (productId) => {
    if (!productId) return;

    // Try to find from cache first, otherwise fetch
    let product = productDataMap[productId];

    if (!product) {
      const { data } = await supabase
        .from('products')
        .select('*')
        .eq('product_id', productId)
        .single();

      if (data) {
        product = { ...data, _source: 'products' };
      }
    }

    if (!product) return;

    setEditingProduct(product);
    setProductEditForm({
      description: product.description || '',
      supplier: product.supplier || '',
      cost_price: product.cost_price?.toString() || '',
      selling_price: product.selling_price?.toString() || '',
      stock_qty: product.stock_qty?.toString() || '',
    });
    setProductModalTab('edit');
    setProductMarginPercent('');

    // Load movement history
    setProductHistoryLoading(true);
    setProductHistoryMovements([]);
    try {
      const { data: movements } = await supabase
        .from('inventory_movements')
        .select('*')
        .eq('product_id', productId)
        .order('created_at', { ascending: false })
        .limit(100);
      setProductHistoryMovements(movements || []);
    } catch (err) {
      console.error('Erreur chargement historique:', err);
    } finally {
      setProductHistoryLoading(false);
    }
  }, [productDataMap]);

  // Save product changes (same logic as InventoryManager)
  const saveProductChanges = async () => {
    if (!editingProduct) return;

    try {
      setProductSaving(true);
      const tableName = 'products';

      const updates = {
        description: productEditForm.description.trim().toUpperCase(),
        supplier: productEditForm.supplier.trim() || null,
        cost_price: parseFloat(productEditForm.cost_price) || 0,
        selling_price: parseFloat(productEditForm.selling_price) || 0,
        stock_qty: parseInt(productEditForm.stock_qty) || 0,
      };

      // Price shift
      const priceShiftUpdates = buildPriceShiftUpdates(editingProduct, {
        cost_price: updates.cost_price,
        selling_price: updates.selling_price,
      });
      Object.assign(updates, priceShiftUpdates);

      const { data, error: saveError } = await supabase
        .from(tableName)
        .update(updates)
        .eq('product_id', editingProduct.product_id)
        .select();

      if (saveError) throw saveError;

      // Update local product data map + mettre à jour le prix vendant sur les lignes de facture
      if (data && data.length > 0) {
        const updatedProduct = { ...data[0], _source: editingProduct._source };
        setProductDataMap(prev => ({ ...prev, [editingProduct.product_id]: updatedProduct }));

        // Actualiser unit_price sur toutes les lignes matériaux qui utilisent ce produit
        // (lignes de la facture + détail interne du forfait)
        const newSellingPrice = parseFloat(updatedProduct.selling_price) || 0;
        const refreshLines = (lines) => lines.map(line => {
          if (line.type !== 'material') return line;
          const pid = line.product_id || line.detail;
          if (pid !== editingProduct.product_id) return line;
          const qty = parseFloat(line.quantity) || 0;
          return {
            ...line,
            unit_price: newSellingPrice,
            total: Math.round(qty * newSellingPrice * 100) / 100,
          };
        });
        setLineItems(refreshLines);
        setJobeDetail(refreshLines);
      }

      setEditingProduct(null);
    } catch (err) {
      console.error('Erreur sauvegarde produit:', err);
    } finally {
      setProductSaving(false);
    }
  };

  const closeProductModal = () => {
    setEditingProduct(null);
    setProductEditForm({ description: '', supplier: '', cost_price: '', selling_price: '', stock_qty: '' });
    setProductModalTab('edit');
    setProductMarginPercent('');
  };

  // Calculs automatiques
  const totals = useMemo(() => {
    const subtotal = lineItems.reduce((sum, line) => sum + (parseFloat(line.total) || 0), 0);
    const tps = Math.round(subtotal * (tpsRate / 100) * 100) / 100;
    const tvq = Math.round(subtotal * (tvqRate / 100) * 100) / 100;
    const total = Math.round((subtotal + tps + tvq) * 100) / 100;

    const totalLabor = lineItems.filter(l => l.type === 'labor').reduce((sum, l) => sum + (parseFloat(l.total) || 0), 0);
    const totalTransport = lineItems.filter(l => l.type === 'transport').reduce((sum, l) => sum + (parseFloat(l.total) || 0), 0);
    const totalMaterials = lineItems.filter(l => l.type === 'material').reduce((sum, l) => sum + (parseFloat(l.total) || 0), 0);

    return { subtotal, tps, tvq, total, totalLabor, totalTransport, totalMaterials };
  }, [lineItems, tpsRate, tvqRate]);

  const updateLine = useCallback((index, field, value) => {
    setLineItems(prev => {
      const updated = [...prev];
      const line = { ...updated[index] };
      line[field] = value;
      if (field === 'quantity' || field === 'unit_price') {
        const qty = parseFloat(field === 'quantity' ? value : line.quantity) || 0;
        const price = parseFloat(field === 'unit_price' ? value : line.unit_price) || 0;
        line.total = Math.round(qty * price * 100) / 100;
      }
      updated[index] = line;
      return updated;
    });
  }, []);

  const removeLine = useCallback((index) => {
    setLineItems(prev => prev.filter((_, i) => i !== index));
  }, []);

  const addLine = useCallback(() => {
    setLineItems(prev => [...prev, {
      id: `other-${Date.now()}`,
      type: 'other',
      description: '',
      detail: '',
      quantity: 1,
      unit_price: 0,
      total: 0,
    }]);
  }, []);

  // Ajouter un article trouvé par la recherche aux lignes de la facture
  const addProductLine = useCallback((product) => {
    setLineItems(prev => addProductToLines(prev, product));
  }, []);

  // ---- Détail interne du forfait (Prix Jobé) ----
  const addProductToDetail = useCallback((product) => {
    setJobeDetail(prev => addProductToLines(prev, product));
  }, []);

  const updateDetailLine = useCallback((index, field, value) => {
    setJobeDetail(prev => {
      const updated = [...prev];
      const line = { ...updated[index] };
      line[field] = value;
      if (field === 'quantity' || field === 'unit_price') {
        const qty = parseFloat(field === 'quantity' ? value : line.quantity) || 0;
        const price = parseFloat(field === 'unit_price' ? value : line.unit_price) || 0;
        line.total = Math.round(qty * price * 100) / 100;
      }
      updated[index] = line;
      return updated;
    });
  }, []);

  const removeDetailLine = useCallback((index) => {
    setJobeDetail(prev => prev.filter((_, i) => i !== index));
  }, []);

  const addDetailLine = useCallback(() => {
    setJobeDetail(prev => [...prev, {
      id: `detail-other-${Date.now()}`,
      type: 'other',
      description: '',
      detail: '',
      quantity: 1,
      unit_price: 0,
      total: 0,
    }]);
  }, []);

  // Régénère le détail depuis le BT/BL (source en création, ou rechargé en édition)
  const regenerateDetailFromSource = useCallback(() => {
    const src = sourceData || fetchedSource;
    if (!src) return;
    if (jobeDetail.length > 0 && !confirm('Remplacer le détail actuel par les composantes du document source ?')) return;
    setJobeDetail(generateSourceLines(sourceType, src, settings));
  }, [sourceData, fetchedSource, sourceType, settings, jobeDetail.length]);

  // Cocher « Prix forfaitaire » sur une facture qui n'a pas encore de détail → on le construit
  const handleTogglePrixJobe = useCallback((checked) => {
    setIsPrixJobe(checked);
    if (checked && jobeDetail.length === 0) {
      const src = sourceData || fetchedSource;
      if (src) setJobeDetail(generateSourceLines(sourceType, src, settings));
    }
  }, [jobeDetail.length, sourceData, fetchedSource, sourceType, settings]);

  // Reporte le total du détail sur la ligne forfait de la facture (qté 1)
  const applyDetailTotalToForfait = useCallback(() => {
    const total = sumTotals(jobeDetail);
    setLineItems(prev => {
      const idx = prev.findIndex(l => l.type === 'forfait');
      if (idx === -1) {
        return [{
          id: 'forfait-1',
          type: 'forfait',
          description: sourceDescription || 'Travaux forfaitaires',
          detail: '',
          quantity: 1,
          unit_price: total,
          total,
        }, ...prev];
      }
      return prev.map((l, i) => i === idx ? { ...l, quantity: 1, unit_price: total, total } : l);
    });
  }, [jobeDetail, sourceDescription]);

  // Cocher/décocher un destinataire email
  const toggleRecipient = useCallback((index) => {
    setEmailRecipients(prev => prev.map((r, i) => i === index ? { ...r, checked: !r.checked } : r));
  }, []);

  // Ajouter une adresse email personnalisée à la liste des destinataires
  const addEmailRecipient = useCallback(() => {
    const email = newEmail.trim();
    if (!email) return;
    const valid = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
    if (!valid) {
      setError('Adresse email invalide');
      return;
    }
    const key = email.toLowerCase();
    setEmailRecipients(prev => {
      const existing = prev.findIndex(r => r.email.toLowerCase() === key);
      if (existing >= 0) {
        // Déjà présente: simplement la cocher
        return prev.map((r, i) => i === existing ? { ...r, checked: true } : r);
      }
      return [...prev, { email, label: 'Ajoutée', checked: true }];
    });
    setNewEmail('');
  }, [newEmail]);

  // Adresses cochées (transmises à send-email)
  const selectedEmails = useMemo(
    () => emailRecipients.filter(r => r.checked).map(r => r.email),
    [emailRecipients]
  );

  // Détail du forfait à enregistrer (Prix Jobé seulement). Le coûtant est figé sur chaque
  // ligne matériau au moment de la sauvegarde (trace de la marge à la facturation).
  const buildJobeDetailPayload = () => {
    if (!isPrixJobe) return null;
    return jobeDetail.map(line => {
      if (line.type === 'labor') {
        // Coût horaire interne figé (Paramètres), sinon valeur déjà enregistrée
        const cost = laborCostRate > 0 ? laborCostRate : parseFloat(line.cost_price);
        return { ...line, cost_price: Number.isFinite(cost) ? cost : null };
      }
      if (line.type !== 'material') return line;
      const pid = line.product_id || line.detail;
      const info = pid ? productDataMap[pid] : null;
      const cost = info ? parseFloat(info.cost_price) : parseFloat(line.cost_price);
      return { ...line, cost_price: Number.isFinite(cost) ? cost : null };
    });
  };

  // Après sauvegarde: ajuster l'inventaire selon les matériaux facturés vs ceux du BT/BL
  // (article retiré → retour en stock, article ajouté / qté augmentée → sortie). Idempotent.
  const syncInventory = async (invoiceId) => {
    if (!invoiceId || isLocked) return;
    try {
      const res = await fetch(`/api/invoices/${invoiceId}/sync-inventory`, { method: 'POST' });
      const data = await res.json();
      if (!data.success) {
        alert(`Facture sauvegardée, MAIS l'inventaire n'a pas pu être ajusté: ${data.details || data.error || 'erreur'}`);
        return;
      }
      const adj = data.adjustments || [];
      const skipped = data.skipped || [];
      if (adj.length === 0 && skipped.length === 0) return;
      const lines = adj.map(a => {
        const q = Math.abs(a.delta);
        return `${a.delta > 0 ? '−' : '+'}${q}  ${a.product_id} — ${a.description || ''}  (en main: ${a.previous_stock} → ${a.new_stock})`;
      });
      const skippedLines = skipped.map(x => `⚠ ${x.product_id}: ${x.reason}`);
      alert(`Inventaire ajusté selon la facture (vs ${sourceType === 'bt' ? 'BT' : 'BL'}):\n${[...lines, ...skippedLines].join('\n')}`);
    } catch (err) {
      console.error('Sync inventaire facture:', err);
      alert("Facture sauvegardée, MAIS l'inventaire n'a pas pu être ajusté (connexion).");
    }
  };

  // Déduction « Varia »: mention affichée quand Imprimer / Sauvegarder & Envoyer sont pressés
  const DEDUCTION_BLOCKED_MESSAGE =
    `NE FONCTIONNE PAS : la case « ${DEDUCTION_LABEL} » est cochée.\n` +
    `Seuls « Sauvegarder » et « Annuler » s'appliquent à une fiche ${DEDUCTION_LABEL}.`;

  const notifyDeductionBlocked = () => {
    setError(DEDUCTION_BLOCKED_MESSAGE);
    alert(DEDUCTION_BLOCKED_MESSAGE);
  };

  // Déduction « Varia »: aucune facture enregistrée. L'inventaire est ajusté selon les
  // quantités de la fiche et le BT/BL est marqué « Varia » (sort de « À facturer »).
  const handleDeduction = async () => {
    if (!sourceData) {
      setError('Déduction impossible: document source introuvable');
      return;
    }
    setSaving(true);
    setError(null);

    const btOrBl = sourceData;
    const docLabel = source.type === 'bt' ? 'BT' : 'BL';
    const sourceNumber = source.type === 'bt' ? btOrBl.bt_number : btOrBl.bl_number;
    const cleanedLineItems = lineItems.map(({ product_id, ...rest }) => ({ ...rest, product_id }));

    try {
      const res = await fetch('/api/invoices/deduction', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          source_type: source.type === 'bt' ? 'work_order' : 'delivery_note',
          source_id: btOrBl.id,
          source_number: sourceNumber,
          line_items: cleanedLineItems,
          is_prix_jobe: isPrixJobe,
          jobe_detail_items: isPrixJobe ? buildJobeDetailPayload() : null,
        }),
      });
      const data = await res.json();
      if (!data.success) {
        setError(`${data.error || 'Erreur déduction'}${data.details ? ` — ${data.details}` : ''}`);
        setSaving(false);
        return;
      }

      const adj = data.adjustments || [];
      const skipped = data.skipped || [];
      if (adj.length > 0 || skipped.length > 0 || data.reason) {
        const lines = adj.map(a => {
          const q = Math.abs(a.delta);
          return `${a.delta > 0 ? '−' : '+'}${q}  ${a.product_id} — ${a.description || ''}  (en main: ${a.previous_stock} → ${a.new_stock})`;
        });
        const skippedLines = skipped.map(x => `⚠ ${x.product_id}: ${x.reason}`);
        const header = data.reason
          ? data.reason
          : `Inventaire ajusté selon la fiche (vs ${docLabel}):`;
        alert(`${header}\n${[...lines, ...skippedLines].join('\n')}`.trim());
      }

      setTimeout(() => onClose(true, {
        message: data.message || `Déduction appliquée: ${docLabel} ${sourceNumber} marqué « ${DEDUCTION_LABEL} »`,
      }), 300);
    } catch (err) {
      console.error('Erreur déduction:', err);
      setError('Erreur de connexion au serveur');
    } finally {
      setSaving(false);
    }
  };

  // Sauvegarder facture (retirer product_id des line_items avant sauvegarde)
  const handleSave = async (andSend = false) => {
    // Déduction « Varia »: Sauvegarder → déduction, Envoyer → mention « NE FONCTIONNE PAS »
    if (isDeduction) {
      if (andSend) { notifyDeductionBlocked(); return; }
      await handleDeduction();
      return;
    }

    // Si on envoie et qu'il y a des destinataires possibles mais aucun coché → bloquer
    if (andSend && emailRecipients.length > 0 && selectedEmails.length === 0) {
      setError('Sélectionnez au moins une adresse email, ou utilisez « Imprimer » pour générer le PDF sans envoi.');
      return;
    }

    if (andSend) { setSending(true); } else { setSaving(true); }
    setError(null);

    const cleanedLineItems = lineItems.map(({ product_id, ...rest }) => rest);
    const jobeDetailPayload = buildJobeDetailPayload();

    let closeInfo = undefined;
    try {
      let invoiceId = invoice?.id;

      if (isEditing) {
        const res = await fetch(`/api/invoices/${invoiceId}`, {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            invoice_date: invoiceDate,
            payment_terms: paymentTerms,
            line_items: cleanedLineItems,
            subtotal: totals.subtotal,
            tps_rate: tpsRate,
            tvq_rate: tvqRate,
            tps_amount: totals.tps,
            tvq_amount: totals.tvq,
            total: totals.total,
            total_materials: totals.totalMaterials,
            total_labor: totals.totalLabor,
            total_transport: totals.totalTransport,
            is_prix_jobe: isPrixJobe,
            notes,
            jobe_detail_items: jobeDetailPayload,
          }),
        });
        const data = await res.json();
        if (!data.success) {
          setError(data.error || 'Erreur mise à jour');
          setSaving(false); setSending(false);
          return;
        }
        if (data.warning) alert(data.warning);
      } else {
        const btOrBl = sourceData;
        const res = await fetch('/api/invoices', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            client_id: btOrBl.client_id || btOrBl.client?.id,
            client_name: btOrBl.client?.name || btOrBl.client_name || '',
            client_address: btOrBl.client?.address || '',
            source_type: source.type === 'bt' ? 'work_order' : 'delivery_note',
            source_id: btOrBl.id,
            source_number: source.type === 'bt' ? btOrBl.bt_number : btOrBl.bl_number,
            invoice_date: invoiceDate,
            payment_terms: paymentTerms,
            line_items: cleanedLineItems,
            subtotal: totals.subtotal,
            tps_rate: tpsRate,
            tvq_rate: tvqRate,
            tps_amount: totals.tps,
            tvq_amount: totals.tvq,
            total: totals.total,
            total_materials: totals.totalMaterials,
            total_labor: totals.totalLabor,
            total_transport: totals.totalTransport,
            is_prix_jobe: isPrixJobe,
            notes,
            jobe_detail_items: jobeDetailPayload,
          }),
        });
        const data = await res.json();
        if (!data.success) {
          setError(`${data.error || 'Erreur création'}${data.details ? ` — ${data.details}` : ''}`);
          setSaving(false); setSending(false);
          return;
        }
        invoiceId = data.data.id;
        if (data.warning) alert(data.warning);
      }

      await syncInventory(invoiceId);

      if (andSend && invoiceId) {
        const sendRes = await fetch(`/api/invoices/${invoiceId}/send-email`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
          ...(selectedEmails.length > 0 ? { emails: selectedEmails } : {}),
          show_signature: showSignature,
        }),
        });
        const sendData = await sendRes.json();
        if (!sendData.success) {
          setError(`Facture sauvegardée, mais erreur envoi: ${sendData.error}`);
          setSaving(false); setSending(false);
          return;
        }
        if (sendData.status_updated === false && sendData.warning) {
          // Le courriel est parti, mais la base n'a pas enregistré le statut: l'éditeur
          // se ferme, donc un alert (bloquant, visible sur tablette) évite un renvoi.
          alert(sendData.warning);
        }
        setSuccess(sendData.message || 'Facture envoyée');
        // Suivi de livraison affiché par la liste (l'éditeur se ferme tout de suite)
        closeInfo = {
          message: sendData.message || 'Facture envoyée',
          emailSend: {
            ...(sendData.email_send || {}),
            recipients: Array.isArray(sendData.sentTo) ? sendData.sentTo.join(', ') : (sendData.sentTo || ''),
          },
        };
      }

      setTimeout(() => onClose(true, closeInfo), 500);

    } catch (err) {
      console.error('Erreur sauvegarde:', err);
      setError('Erreur de connexion au serveur');
    } finally {
      setSaving(false);
      setSending(false);
    }
  };

  // Imprimer: sauvegarder + générer PDF sans email + ouvrir PDF
  const handlePrint = async () => {
    // Déduction « Varia »: aucune facture, donc aucun PDF
    if (isDeduction) { notifyDeductionBlocked(); return; }
    setPrinting(true);
    setError(null);

    const cleanedLineItems = lineItems.map(({ product_id, ...rest }) => rest);
    const jobeDetailPayload = buildJobeDetailPayload();

    try {
      let invoiceId = invoice?.id;

      // Sauvegarder d'abord
      if (isEditing) {
        const res = await fetch(`/api/invoices/${invoiceId}`, {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            invoice_date: invoiceDate,
            payment_terms: paymentTerms,
            line_items: cleanedLineItems,
            subtotal: totals.subtotal,
            tps_rate: tpsRate,
            tvq_rate: tvqRate,
            tps_amount: totals.tps,
            tvq_amount: totals.tvq,
            total: totals.total,
            total_materials: totals.totalMaterials,
            total_labor: totals.totalLabor,
            total_transport: totals.totalTransport,
            is_prix_jobe: isPrixJobe,
            notes,
            jobe_detail_items: jobeDetailPayload,
          }),
        });
        const data = await res.json();
        if (!data.success) {
          setError(data.error || 'Erreur mise à jour');
          setPrinting(false);
          return;
        }
        if (data.warning) alert(data.warning);
      } else {
        const btOrBl = sourceData;
        const res = await fetch('/api/invoices', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            client_id: btOrBl.client_id || btOrBl.client?.id,
            client_name: btOrBl.client?.name || btOrBl.client_name || '',
            client_address: btOrBl.client?.address || '',
            source_type: source.type === 'bt' ? 'work_order' : 'delivery_note',
            source_id: btOrBl.id,
            source_number: source.type === 'bt' ? btOrBl.bt_number : btOrBl.bl_number,
            invoice_date: invoiceDate,
            payment_terms: paymentTerms,
            line_items: cleanedLineItems,
            subtotal: totals.subtotal,
            tps_rate: tpsRate,
            tvq_rate: tvqRate,
            tps_amount: totals.tps,
            tvq_amount: totals.tvq,
            total: totals.total,
            total_materials: totals.totalMaterials,
            total_labor: totals.totalLabor,
            total_transport: totals.totalTransport,
            is_prix_jobe: isPrixJobe,
            notes,
            jobe_detail_items: jobeDetailPayload,
          }),
        });
        const data = await res.json();
        if (!data.success) {
          setError(`${data.error || 'Erreur création'}${data.details ? ` — ${data.details}` : ''}`);
          setPrinting(false);
          return;
        }
        invoiceId = data.data.id;
        if (data.warning) alert(data.warning);
      }

      await syncInventory(invoiceId);

      // Appeler send-email en mode print_only
      const sendRes = await fetch(`/api/invoices/${invoiceId}/send-email`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ print_only: true, show_signature: showSignature }),
      });
      const sendData = await sendRes.json();
      if (!sendData.success) {
        setError(`Facture sauvegardée, mais erreur génération PDF: ${sendData.error}`);
        setPrinting(false);
        return;
      }
      if (sendData.status_updated === false && sendData.warning) {
        alert(sendData.warning);
      }

      // Ouvrir le PDF pour impression
      if (sendData.pdf_url) {
        window.open(sendData.pdf_url, '_blank');
      }

      setSuccess(sendData.message || 'Facture prête pour impression');
      setTimeout(() => onClose(true), 1000);

    } catch (err) {
      console.error('Erreur impression:', err);
      setError('Erreur de connexion au serveur');
    } finally {
      setPrinting(false);
    }
  };

  const formatCurrency = (amount) => {
    return new Intl.NumberFormat('fr-CA', { style: 'currency', currency: 'CAD' }).format(amount || 0);
  };

  const formatMovementDate = (dateString) => {
    if (!dateString) return 'N/A';
    return new Date(dateString).toLocaleDateString('fr-CA', {
      year: 'numeric', month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit'
    });
  };

  const getMarginColor = (costPrice, sellingPrice) => {
    const cost = parseFloat(costPrice) || 0;
    const selling = parseFloat(sellingPrice) || 0;
    if (cost === 0) return 'text-gray-400';
    const margin = ((selling - cost) / cost) * 100;
    if (margin < 10) return 'text-red-600 dark:text-red-400';
    if (margin < 25) return 'text-yellow-600 dark:text-yellow-400';
    return 'text-green-600 dark:text-green-400';
  };

  const getMarginPercentage = (costPrice, sellingPrice) => {
    const cost = parseFloat(costPrice) || 0;
    const selling = parseFloat(sellingPrice) || 0;
    if (cost === 0) return '-%';
    return `${(((selling - cost) / cost) * 100).toFixed(1)}%`;
  };

  // True si le prix vendant est à 0 $ (champ vide compris). Un prix négatif (facture de
  // crédit) n'est pas signalé.
  const isZeroPrice = (sellingPrice) => (parseFloat(sellingPrice) || 0) === 0;

  // True si la ligne doit être signalée en rouge:
  //   - prix vendant à 0 $ (même si le coûtant est 0 ou inconnu — oubli de prix probable)
  //   - sinon marge sous le seuil minimal (coûtant connu et > 0 requis)
  const isLowMargin = (costPrice, sellingPrice) => {
    if (isZeroPrice(sellingPrice)) return true;
    const cost = parseFloat(costPrice) || 0;
    const selling = parseFloat(sellingPrice) || 0;
    if (cost <= 0) return false;
    const margin = ((selling - cost) / cost) * 100;
    return margin < minMarginPercent;
  };

  // Infobulle du carré rouge selon la raison
  const priceAlertTitle = (sellingPrice) => isZeroPrice(sellingPrice)
    ? 'Prix vendant à 0 $ — à vérifier'
    : `Marge sous le seuil de ${minMarginPercent}%`;

  // Suffixe affiché après « Marge: » quand la ligne est signalée
  const marginSuffix = (sellingPrice) => isZeroPrice(sellingPrice)
    ? ' (0 $)'
    : ` (< ${minMarginPercent}%)`;

  // Helper: get product info for a material line
  const getProductInfo = (line) => {
    const pid = line.product_id || line.detail;
    return pid ? productDataMap[pid] : null;
  };

  // Nombre de lignes matériaux signalées: vendant à 0 $ (zeroPrice) ou marge sous le seuil
  // (lowMargin). Lignes de la facture + détail interne du forfait quand Prix Jobé.
  const priceAlerts = useMemo(() => {
    const lines = isPrixJobe ? [...lineItems, ...jobeDetail] : lineItems;
    return lines.reduce((acc, line) => {
      if (line.type !== 'material') return acc;
      const pid = line.product_id || line.detail;
      const info = pid ? productDataMap[pid] : null;
      const cost = info ? info.cost_price : line.cost_price;
      if (isZeroPrice(line.unit_price)) acc.zeroPrice += 1;
      else if (cost != null && isLowMargin(cost, line.unit_price)) acc.lowMargin += 1;
      return acc;
    }, { zeroPrice: 0, lowMargin: 0 });
  }, [lineItems, jobeDetail, isPrixJobe, productDataMap, minMarginPercent]);
  const lowMarginCount = priceAlerts.zeroPrice + priceAlerts.lowMargin;

  // Coûtant unitaire d'une ligne du détail:
  //   - matériau: fiche produit (vivant) sinon coûtant figé à la sauvegarde
  //   - M.O.: coût horaire interne (Paramètres) sinon valeur figée à la sauvegarde
  //   - transport/autre: inconnu
  const getDetailCost = (line) => {
    if (line.type === 'labor') {
      const cost = laborCostRate > 0 ? laborCostRate : parseFloat(line.cost_price);
      return Number.isFinite(cost) && cost > 0 ? cost : null;
    }
    if (line.type !== 'material') return null;
    const info = getProductInfo(line);
    const cost = info ? parseFloat(info.cost_price) : parseFloat(line.cost_price);
    return Number.isFinite(cost) ? cost : null;
  };

  // Sommaire du détail interne du forfait (Prix Jobé) — comparaison avec le prix facturé
  const jobeSummary = useMemo(() => {
    const byType = (t) => sumTotals(jobeDetail.filter(l => l.type === t));
    const labor = byType('labor');
    const transport = byType('transport');
    const materials = byType('material');
    const other = sumTotals(jobeDetail.filter(l => !['labor', 'transport', 'material'].includes(l.type)));
    const total = round2(labor + transport + materials + other);
    let materialsCost = 0;
    let unknownCostCount = 0;
    let laborCost = 0;
    let laborHours = 0;
    let laborCostKnown = true;
    jobeDetail.forEach(l => {
      if (l.type === 'labor') {
        const hours = parseFloat(l.quantity) || 0;
        laborHours += hours;
        const cost = getDetailCost(l);
        if (cost === null) { laborCostKnown = false; return; }
        laborCost += cost * hours;
        return;
      }
      if (l.type !== 'material') return;
      const cost = getDetailCost(l);
      if (cost === null) { unknownCostCount++; return; }
      materialsCost += cost * (parseFloat(l.quantity) || 0);
    });
    materialsCost = round2(materialsCost);
    laborCost = round2(laborCost);
    laborHours = round2(laborHours);
    if (laborHours === 0) laborCostKnown = true;
    const totalCost = round2(materialsCost + laborCost);
    const billed = round2(totals.subtotal);
    const gap = round2(billed - total);
    const gapPercent = total > 0 ? (gap / total) * 100 : null;
    const profit = round2(billed - totalCost);
    const marginPercent = totalCost > 0 ? (profit / totalCost) * 100 : null;
    const belowCost = totalCost > 0 && billed < totalCost;
    return {
      labor, transport, materials, other, total,
      materialsCost, unknownCostCount, laborCost, laborHours, laborCostKnown, totalCost,
      billed, gap, gapPercent, profit, marginPercent, belowCost,
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [jobeDetail, productDataMap, totals.subtotal, laborCostRate]);

  const canRegenerateDetail = !!(sourceData || fetchedSource);

  const sourceNumber = invoice?.source_number || (sourceData && (source.type === 'bt' ? sourceData.bt_number : sourceData.bl_number)) || '';
  const clientName = invoice?.client_name || sourceData?.client?.name || sourceData?.client_name || '';

  const hasReferences = !!(linkedRef.baNumber || (linkedRef.submissionNumbers && linkedRef.submissionNumbers.length > 0));

  return (
    <div className="fixed inset-0 bg-black/50 flex items-start justify-center z-50 p-2 sm:p-4 overflow-y-auto">
      {/* Désactive le pull-to-refresh natif pendant la saisie (évite la perte de données) */}
      <DisablePullToRefresh />
      <div className={`flex gap-3 w-full my-4 justify-center ${referenceView ? 'max-w-[1500px]' : 'max-w-4xl'}`}>
      <div className="bg-white dark:bg-gray-900 rounded-xl w-full flex-1 min-w-0 max-w-4xl shadow-2xl">

        {/* Header */}
        <div className="flex items-start justify-between gap-2 p-4 border-b dark:border-gray-700 bg-emerald-50 dark:bg-emerald-900/20 rounded-t-xl">
          <div className="min-w-0">
            <h2 className="text-lg font-bold text-gray-900 dark:text-gray-100 flex items-center gap-2">
              <DollarSign className="w-5 h-5 text-emerald-600" />
              {isEditing ? `Facture ${invoice.invoice_number}` : 'Nouvelle facture'}
            </h2>
            <p className="text-sm text-gray-600 dark:text-gray-400 mt-0.5">
              {sourceNumber} — {clientName}
            </p>

            {/* Badges cliquables BA / Soumission (consultation des prix client) */}
            {hasReferences && (
              <div className="flex flex-wrap items-center gap-2 mt-2">
                {linkedRef.baNumber && (
                  <button
                    type="button"
                    onClick={() => setReferenceView(referenceView?.type === 'ba' ? null : { type: 'ba' })}
                    title="Consulter le bon d'achat client (prix de vente)"
                    className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold border transition-colors ${
                      referenceView?.type === 'ba'
                        ? 'bg-blue-600 text-white border-blue-600'
                        : 'bg-blue-50 dark:bg-blue-900/30 text-blue-700 dark:text-blue-300 border-blue-200 dark:border-blue-800 hover:bg-blue-100 dark:hover:bg-blue-900/50'
                    }`}
                  >
                    <ShoppingCart className="w-3.5 h-3.5" />
                    BA {linkedRef.baNumber}
                  </button>
                )}
                {(linkedRef.submissionNumbers || []).map((num) => {
                  const active = referenceView?.type === 'soumission' && referenceView.number === num;
                  return (
                    <button
                      key={num}
                      type="button"
                      onClick={() => setReferenceView(active ? null : { type: 'soumission', number: num })}
                      title="Consulter la soumission (prix de vente)"
                      className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold border transition-colors ${
                        active
                          ? 'bg-purple-600 text-white border-purple-600'
                          : 'bg-purple-50 dark:bg-purple-900/30 text-purple-700 dark:text-purple-300 border-purple-200 dark:border-purple-800 hover:bg-purple-100 dark:hover:bg-purple-900/50'
                      }`}
                    >
                      <FileText className="w-3.5 h-3.5" />
                      Soumission {num}
                    </button>
                  );
                })}
              </div>
            )}
          </div>
          <button
            onClick={() => onClose(false)}
            className="p-2 hover:bg-gray-200 dark:hover:bg-gray-700 rounded-lg transition-colors flex-shrink-0"
          >
            <X className="w-5 h-5 text-gray-500" />
          </button>
        </div>

        <div className="p-4 space-y-4 max-h-[75vh] overflow-y-auto">

          {isLocked && (
            <div className="bg-amber-50 dark:bg-amber-900/20 border border-amber-200 dark:border-amber-800 rounded-lg p-3 text-sm text-amber-700 dark:text-amber-400 flex items-center gap-2">
              <Lock className="w-4 h-4 flex-shrink-0" />
              Cette facture a été envoyée et ne peut plus être modifiée.
            </div>
          )}

          {error && (
            <div className="bg-red-50 dark:bg-red-900/20 border border-red-200 dark:border-red-800 rounded-lg p-3 text-sm text-red-700 dark:text-red-400 flex items-center gap-2">
              <AlertCircle className="w-4 h-4 flex-shrink-0" />
              {error}
            </div>
          )}
          {success && (
            <div className="bg-green-50 dark:bg-green-900/20 border border-green-200 dark:border-green-800 rounded-lg p-3 text-sm text-green-700 dark:text-green-400">
              {success}
            </div>
          )}

          {/* Bandeau alerte prix vendant (interne — jamais sur la facture client):
              vendant à 0 $ et/ou marge sous le seuil */}
          {lowMarginCount > 0 && (
            <div className="bg-red-50 dark:bg-red-900/20 border border-red-200 dark:border-red-800 rounded-lg p-3 text-sm text-red-700 dark:text-red-400 flex items-start gap-2">
              <AlertTriangle className="w-4 h-4 flex-shrink-0 mt-0.5" />
              <span>
                {priceAlerts.zeroPrice > 0 && (
                  <><strong>{priceAlerts.zeroPrice} article{priceAlerts.zeroPrice > 1 ? 's' : ''}</strong> avec un prix vendant à 0&nbsp;$</>
                )}
                {priceAlerts.zeroPrice > 0 && priceAlerts.lowMargin > 0 && ' et '}
                {priceAlerts.lowMargin > 0 && (
                  <><strong>{priceAlerts.lowMargin} article{priceAlerts.lowMargin > 1 ? 's' : ''}</strong> sous la marge minimale de {minMarginPercent}&nbsp;%</>
                )}
                {' '}(carré du prix vendant en rouge).
                Vérifiez le prix vendant ou laissez tel quel si c&apos;est voulu. Cette alerte reste interne et n&apos;apparaît pas sur la facture client.
              </span>
            </div>
          )}

          {/* Infos facture */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">Date de facture</label>
              <input
                type="date"
                value={invoiceDate}
                onChange={(e) => setInvoiceDate(e.target.value)}
                disabled={isLocked}
                className={`w-full px-3 py-2 border border-gray-300 dark:border-gray-600 rounded-lg bg-white dark:bg-gray-800 dark:text-gray-200 focus:ring-2 focus:ring-emerald-500 focus:border-emerald-500 ${isLocked ? 'opacity-60 cursor-not-allowed' : ''}`}
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">Conditions de paiement</label>
              <select
                value={paymentTerms}
                onChange={(e) => setPaymentTerms(e.target.value)}
                disabled={isLocked}
                className={`w-full px-3 py-2 border border-gray-300 dark:border-gray-600 rounded-lg bg-white dark:bg-gray-800 dark:text-gray-200 focus:ring-2 focus:ring-emerald-500 focus:border-emerald-500 ${isLocked ? 'opacity-60 cursor-not-allowed' : ''}`}
              >
                {PAYMENT_TERMS.map(t => (
                  <option key={t.value} value={t.value}>{t.label}</option>
                ))}
              </select>
            </div>
            <div className="flex flex-col justify-end gap-2">
              {/* Déduction « Varia » — création depuis un BT/BL seulement (jamais sur une facture existante) */}
              {!isEditing && !isLocked && (
                <label
                  className="flex items-center gap-2 cursor-pointer min-h-[44px] sm:min-h-0 py-1"
                  title={`Aucune facture ne sera créée: inventaire ajusté + BT/BL marqué « ${DEDUCTION_LABEL} »`}
                >
                  <input
                    type="checkbox"
                    checked={isDeduction}
                    onChange={(e) => {
                      if (e.target.checked) {
                        // Cocher = fenêtre de confirmation (action irréversible à la sauvegarde)
                        setShowDeductionConfirm(true);
                      } else {
                        setIsDeduction(false);
                        setError(null);
                      }
                    }}
                    className="w-4 h-4 rounded border-gray-300 dark:border-gray-600 text-violet-600 focus:ring-violet-500"
                  />
                  <span className={`text-sm font-medium ${isDeduction ? 'text-violet-700 dark:text-violet-300' : 'text-gray-700 dark:text-gray-300'}`}>
                    {DEDUCTION_LABEL}
                    {isDeduction && (
                      <span className="ml-1.5 inline-flex px-1.5 py-0.5 rounded-full text-[11px] font-semibold bg-violet-100 dark:bg-violet-900/40 text-violet-700 dark:text-violet-300">
                        aucune facture
                      </span>
                    )}
                  </span>
                </label>
              )}
              <label className={`flex items-center gap-2 ${isLocked ? 'cursor-not-allowed' : 'cursor-pointer'}`}>
                <input
                  type="checkbox"
                  checked={isPrixJobe}
                  onChange={(e) => handleTogglePrixJobe(e.target.checked)}
                  disabled={isLocked}
                  className={`w-4 h-4 rounded border-gray-300 dark:border-gray-600 text-emerald-600 focus:ring-emerald-500 ${isLocked ? 'opacity-60' : ''}`}
                />
                <span className="text-sm text-gray-700 dark:text-gray-300">Prix forfaitaire (Jobe)</span>
              </label>
            </div>
          </div>

          {/* Tableau des lignes */}
          <div className="border dark:border-gray-700 rounded-lg overflow-hidden">
            {/* Header desktop */}
            <div className="hidden sm:grid grid-cols-12 gap-2 bg-gray-50 dark:bg-gray-800 px-3 py-2 text-xs font-semibold text-gray-600 dark:text-gray-400 uppercase">
              <div className="col-span-4">Description</div>
              <div className="col-span-2">Détail</div>
              <div className="col-span-2 text-center">Quantité</div>
              <div className="col-span-2 text-right">Prix unit.</div>
              <div className="col-span-1 text-right">Total</div>
              <div className="col-span-1 text-center"></div>
            </div>

            {lineItems.length === 0 ? (
              <div className="p-6 text-center text-gray-500 dark:text-gray-400">
                Aucune ligne. Cherchez un article ci-dessous ou cliquez &quot;+ Ligne libre&quot; pour commencer.
              </div>
            ) : (
              lineItems.map((line, index) => {
                const productInfo = line.type === 'material' ? getProductInfo(line) : null;
                const productCode = line.product_id || line.detail;
                const lowMargin = line.type === 'material' && isLowMargin(productInfo?.cost_price, line.unit_price);

                return (
                <div
                  key={line.id || index}
                  className={`border-t dark:border-gray-700 px-3 py-2 ${
                    line.type === 'labor' ? 'bg-blue-50/50 dark:bg-blue-900/10' :
                    line.type === 'transport' ? 'bg-yellow-50/50 dark:bg-yellow-900/10' :
                    line.type === 'material' ? 'bg-white dark:bg-gray-900' :
                    line.type === 'forfait' ? 'bg-purple-50/50 dark:bg-purple-900/10' :
                    'bg-gray-50/50 dark:bg-gray-800/50'
                  }`}
                >
                  {/* Mobile layout */}
                  <div className="sm:hidden space-y-2">
                    <div className="flex items-start justify-between gap-2">
                      <input
                        type="text"
                        value={line.description}
                        onChange={(e) => updateLine(index, 'description', e.target.value)}
                        readOnly={isLocked}
                        className={`flex-1 px-2 py-1.5 border border-gray-300 dark:border-gray-600 rounded bg-white dark:bg-gray-800 dark:text-gray-200 text-sm ${isLocked ? 'opacity-60' : ''}`}
                        placeholder="Description"
                        autoCorrect="on"
                        autoCapitalize="sentences"
                        spellCheck={true}
                      />
                      {!isLocked && (
                        <button
                          onClick={() => removeLine(index)}
                          className="p-1.5 text-red-500 hover:bg-red-50 dark:hover:bg-red-900/30 rounded"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      )}
                    </div>
                    {/* Mobile: product code clickable */}
                    {line.type === 'material' && productCode && (
                      <button
                        onClick={() => handleOpenProductModal(productCode)}
                        className="text-xs text-blue-600 dark:text-blue-400 hover:underline font-mono flex items-center gap-1"
                      >
                        <Package className="w-3 h-3" />
                        {productCode}
                      </button>
                    )}
                    <div className="grid grid-cols-3 gap-2">
                      <div>
                        <label className="text-xs text-gray-500 dark:text-gray-400">Qté</label>
                        <input
                          type="number"
                          value={line.quantity}
                          onChange={(e) => updateLine(index, 'quantity', e.target.value)}
                          onFocus={(e) => e.target.select()}
                          readOnly={isLocked}
                          className={`w-full px-2 py-1.5 border border-gray-300 dark:border-gray-600 rounded bg-white dark:bg-gray-800 dark:text-gray-200 text-sm text-center ${isLocked ? 'opacity-60' : ''}`}
                          inputMode="decimal"
                          step="0.01"
                          autoCorrect="off"
                          autoCapitalize="off"
                          spellCheck={false}
                        />
                      </div>
                      <div>
                        <label className={`text-xs flex items-center gap-1 ${lowMargin ? 'text-red-600 dark:text-red-400 font-medium' : 'text-gray-500 dark:text-gray-400'}`}>
                          {lowMargin && <AlertTriangle className="w-3 h-3" />}
                          Prix
                        </label>
                        <input
                          type="number"
                          value={line.unit_price}
                          onChange={(e) => updateLine(index, 'unit_price', e.target.value)}
                          onFocus={(e) => e.target.select()}
                          readOnly={isLocked}
                          title={lowMargin ? priceAlertTitle(line.unit_price) : undefined}
                          className={`w-full px-2 py-1.5 border rounded text-sm text-right ${isLocked ? 'opacity-60' : ''} ${
                            lowMargin
                              ? 'border-red-500 dark:border-red-500 bg-red-50 dark:bg-red-900/30 text-red-700 dark:text-red-300 font-semibold'
                              : 'border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-800 dark:text-gray-200'
                          }`}
                          inputMode="decimal"
                          step="0.01"
                          autoCorrect="off"
                          autoCapitalize="off"
                          spellCheck={false}
                        />
                      </div>
                      <div>
                        <label className="text-xs text-gray-500 dark:text-gray-400">Total</label>
                        <div className="px-2 py-1.5 text-sm font-semibold text-right text-gray-900 dark:text-gray-100">
                          {formatCurrency(line.total)}
                        </div>
                      </div>
                    </div>
                    {/* Mobile: cost price + stock info */}
                    {line.type === 'material' && productInfo && (
                      <div className="flex items-center gap-3 text-xs text-gray-500 dark:text-gray-400 bg-gray-50 dark:bg-gray-800 rounded px-2 py-1.5">
                        <span>Coûtant: <span className="font-medium text-gray-700 dark:text-gray-300">{formatCurrency(productInfo.cost_price)}</span></span>
                        <span>En main: <span className="font-medium text-gray-700 dark:text-gray-300" title={productInfo.is_kit ? 'Produit assemblé: le stock sort sur ses composantes' : undefined}>{productInfo.is_kit ? 'kit' : (parseFloat(productInfo.stock_qty) || 0)}</span></span>
                        <span className={`font-medium flex items-center gap-1 ${lowMargin ? 'text-red-600 dark:text-red-400' : getMarginColor(productInfo.cost_price, line.unit_price)}`}>
                          {lowMargin && <AlertTriangle className="w-3 h-3" />}
                          {getMarginPercentage(productInfo.cost_price, line.unit_price)}
                        </span>
                        <CostUpdateBadge product={productInfo} label="Coût màj:" />
                      </div>
                    )}
                  </div>

                  {/* Desktop layout */}
                  <div className="hidden sm:block">
                    <div className="grid grid-cols-12 gap-2 items-center">
                      <div className="col-span-4">
                        <input
                          type="text"
                          value={line.description}
                          onChange={(e) => updateLine(index, 'description', e.target.value)}
                          readOnly={isLocked}
                          className={`w-full px-2 py-1.5 border border-gray-300 dark:border-gray-600 rounded bg-white dark:bg-gray-800 dark:text-gray-200 text-sm ${isLocked ? 'opacity-60' : ''}`}
                          placeholder="Description"
                          autoCorrect="on"
                          autoCapitalize="sentences"
                          spellCheck={true}
                        />
                      </div>
                      <div className="col-span-2">
                        {line.type === 'material' && productCode ? (
                          <button
                            onClick={() => handleOpenProductModal(productCode)}
                            className="w-full px-2 py-1.5 border border-blue-300 dark:border-blue-600 rounded bg-blue-50 dark:bg-blue-900/20 text-sm text-blue-700 dark:text-blue-400 hover:bg-blue-100 dark:hover:bg-blue-900/40 transition-colors text-left truncate flex items-center gap-1 cursor-pointer"
                            title="Voir la fiche produit"
                          >
                            <Package className="w-3.5 h-3.5 flex-shrink-0" />
                            <span className="truncate font-mono text-xs">{productCode}</span>
                          </button>
                        ) : (
                          <input
                            type="text"
                            value={line.detail || ''}
                            onChange={(e) => updateLine(index, 'detail', e.target.value)}
                            readOnly={isLocked}
                            className={`w-full px-2 py-1.5 border border-gray-300 dark:border-gray-600 rounded bg-white dark:bg-gray-800 dark:text-gray-200 text-sm ${isLocked ? 'opacity-60' : ''}`}
                            placeholder="Détail"
                            autoCorrect="on"
                            autoCapitalize="sentences"
                            spellCheck={true}
                          />
                        )}
                      </div>
                      <div className="col-span-2 text-center">
                        <input
                          type="number"
                          value={line.quantity}
                          onChange={(e) => updateLine(index, 'quantity', e.target.value)}
                          onFocus={(e) => e.target.select()}
                          readOnly={isLocked}
                          className={`w-full px-2 py-1.5 border border-gray-300 dark:border-gray-600 rounded bg-white dark:bg-gray-800 dark:text-gray-200 text-sm text-center ${isLocked ? 'opacity-60' : ''}`}
                          inputMode="decimal"
                          step="0.01"
                          autoCorrect="off"
                          autoCapitalize="off"
                          spellCheck={false}
                        />
                      </div>
                      <div className="col-span-2 text-right">
                        <div className="relative">
                          <input
                            type="number"
                            value={line.unit_price}
                            onChange={(e) => updateLine(index, 'unit_price', e.target.value)}
                            onFocus={(e) => e.target.select()}
                            readOnly={isLocked}
                            title={lowMargin ? priceAlertTitle(line.unit_price) : undefined}
                            className={`w-full px-2 py-1.5 border rounded text-sm text-right ${isLocked ? 'opacity-60' : ''} ${
                              lowMargin
                                ? 'border-red-500 dark:border-red-500 bg-red-50 dark:bg-red-900/30 text-red-700 dark:text-red-300 font-semibold pr-7'
                                : 'border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-800 dark:text-gray-200'
                            }`}
                            inputMode="decimal"
                            step="0.01"
                            autoCorrect="off"
                            autoCapitalize="off"
                            spellCheck={false}
                          />
                          {lowMargin && (
                            <AlertTriangle className="w-4 h-4 text-red-600 dark:text-red-400 absolute right-2 top-1/2 -translate-y-1/2 pointer-events-none" />
                          )}
                        </div>
                      </div>
                      <div className="col-span-1 text-right text-sm font-semibold text-gray-900 dark:text-gray-100">
                        {formatCurrency(line.total)}
                      </div>
                      <div className="col-span-1 text-center">
                        {!isLocked && (
                          <button
                            onClick={() => removeLine(index)}
                            className="p-1.5 text-red-500 hover:bg-red-50 dark:hover:bg-red-900/30 rounded transition-colors"
                            title="Supprimer la ligne"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        )}
                      </div>
                    </div>
                    {/* Desktop: cost price + stock info row */}
                    {line.type === 'material' && productInfo && (
                      <div className="grid grid-cols-12 gap-2 mt-0.5">
                        <div className="col-span-4"></div>
                        <div className="col-span-8 flex items-center gap-4 text-xs text-gray-500 dark:text-gray-400 pl-1">
                          <span>Coûtant: <span className="font-medium text-gray-700 dark:text-gray-300">{formatCurrency(productInfo.cost_price)}</span></span>
                          <span>En main: <span className="font-medium text-gray-700 dark:text-gray-300" title={productInfo.is_kit ? 'Produit assemblé: le stock sort sur ses composantes' : undefined}>{productInfo.is_kit ? 'kit' : (parseFloat(productInfo.stock_qty) || 0)}</span></span>
                          <span className={`font-medium flex items-center gap-1 ${lowMargin ? 'text-red-600 dark:text-red-400' : getMarginColor(productInfo.cost_price, line.unit_price)}`}>
                            {lowMargin && <AlertTriangle className="w-3 h-3" />}
                            Marge: {getMarginPercentage(productInfo.cost_price, line.unit_price)}
                            {lowMargin && marginSuffix(line.unit_price)}
                          </span>
                          <CostUpdateBadge product={productInfo} label="Coût màj:" />
                          {productInfo.supplier && (
                            <span>Fourn.: <span className="font-medium text-gray-700 dark:text-gray-300">{productInfo.supplier}</span></span>
                          )}
                        </div>
                      </div>
                    )}
                  </div>
                </div>
                );
              })
            )}

            {!isLocked && (
              <div className="border-t dark:border-gray-700 px-3 py-2 flex flex-col sm:flex-row sm:items-center gap-2">
                <div className="flex-1 min-w-0">
                  <InvoiceProductSearch onSelect={addProductLine} placeholder="Ajouter un article de l'inventaire (code ou description)..." />
                </div>
                <button
                  onClick={addLine}
                  className="min-h-[44px] px-3 text-sm text-emerald-600 dark:text-emerald-400 hover:text-emerald-700 dark:hover:text-emerald-300 font-medium flex items-center gap-1 whitespace-nowrap"
                  title="Ligne libre (texte, montant)"
                >
                  <Plus className="w-4 h-4" /> Ligne libre
                </button>
              </div>
            )}
          </div>

          {/* Totaux */}
          <div className="bg-gray-50 dark:bg-gray-800 rounded-lg p-4">
            <div className="max-w-xs ml-auto space-y-2">
              <div className="flex justify-between text-sm text-gray-700 dark:text-gray-300">
                <span>Sous-total:</span>
                <span className="font-medium">{formatCurrency(totals.subtotal)}</span>
              </div>
              <div className="flex justify-between text-sm text-gray-600 dark:text-gray-400">
                <span>TPS ({tpsRate}%):</span>
                <span>{formatCurrency(totals.tps)}</span>
              </div>
              <div className="flex justify-between text-sm text-gray-600 dark:text-gray-400">
                <span>TVQ ({tvqRate}%):</span>
                <span>{formatCurrency(totals.tvq)}</span>
              </div>
              <div className="border-t dark:border-gray-600 pt-2 flex justify-between text-base font-bold text-gray-900 dark:text-gray-100">
                <span>TOTAL:</span>
                <span>{formatCurrency(totals.total)}</span>
              </div>
            </div>

            <div className="mt-3 pt-3 border-t dark:border-gray-600 flex gap-4 text-xs text-gray-500 dark:text-gray-400 justify-end flex-wrap">
              <span>M.O.: {formatCurrency(totals.totalLabor)}</span>
              <span>Transport: {formatCurrency(totals.totalTransport)}</span>
              <span>Matériaux: {formatCurrency(totals.totalMaterials)}</span>
            </div>
          </div>

          {/* Détail INTERNE du forfait (Prix Jobé) — jamais sur la facture client */}
          {isPrixJobe && (
            <div className="border-2 border-purple-200 dark:border-purple-800 rounded-lg overflow-hidden">
              <div className="bg-purple-50 dark:bg-purple-900/20 px-3 py-2 flex flex-wrap items-center justify-between gap-2">
                <div className="min-w-0">
                  <h3 className="text-sm font-bold text-purple-800 dark:text-purple-300 flex items-center gap-1.5">
                    <Calculator className="w-4 h-4" />
                    Détail du forfait (interne)
                  </h3>
                  <p className="text-xs text-purple-700/80 dark:text-purple-300/80 flex items-center gap-1 mt-0.5">
                    <EyeOff className="w-3.5 h-3.5 flex-shrink-0" />
                    N&apos;apparaît pas sur la facture client — sert à vérifier les composantes et à fixer le prix forfaitaire.
                  </p>
                </div>
                {!isLocked && (
                  <div className="flex items-center gap-2 flex-wrap">
                    {canRegenerateDetail && (
                      <button
                        type="button"
                        onClick={regenerateDetailFromSource}
                        className="min-h-[44px] sm:min-h-0 px-2.5 py-1.5 text-xs font-medium text-purple-700 dark:text-purple-300 border border-purple-300 dark:border-purple-700 rounded-lg hover:bg-purple-100 dark:hover:bg-purple-900/40 flex items-center gap-1"
                        title={`Reconstruire le détail depuis le ${sourceType === 'bt' ? 'BT' : 'BL'}`}
                      >
                        <RefreshCw className="w-3.5 h-3.5" />
                        Depuis le {sourceType === 'bt' ? 'BT' : 'BL'}
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={addDetailLine}
                      className="min-h-[44px] sm:min-h-0 px-2.5 py-1.5 text-xs font-medium text-purple-700 dark:text-purple-300 border border-purple-300 dark:border-purple-700 rounded-lg hover:bg-purple-100 dark:hover:bg-purple-900/40 flex items-center gap-1"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      Ajouter ligne
                    </button>
                  </div>
                )}
              </div>

              {!isLocked && (
                <div className="px-3 py-2 border-t border-purple-200 dark:border-purple-800 bg-white dark:bg-gray-900">
                  <InvoiceProductSearch onSelect={addProductToDetail} placeholder="Ajouter un article au détail (code ou description)..." compact />
                </div>
              )}

              {/* En-tête desktop */}
              <div className="hidden sm:grid grid-cols-12 gap-2 bg-gray-50 dark:bg-gray-800 px-3 py-1.5 text-[11px] font-semibold text-gray-600 dark:text-gray-400 uppercase border-t border-purple-200 dark:border-purple-800">
                <div className="col-span-4">Description</div>
                <div className="col-span-2">Code / Détail</div>
                <div className="col-span-1 text-center">Qté</div>
                <div className="col-span-2 text-right">Vendant</div>
                <div className="col-span-1 text-right">Coûtant</div>
                <div className="col-span-1 text-right">Total</div>
                <div className="col-span-1"></div>
              </div>

              {jobeDetail.length === 0 ? (
                <div className="p-4 text-center text-sm text-gray-500 dark:text-gray-400 border-t border-purple-200 dark:border-purple-800">
                  Aucune composante. {canRegenerateDetail ? `Utilisez « Depuis le ${sourceType === 'bt' ? 'BT' : 'BL'} », la recherche d'article ou « Ajouter ligne ».` : 'Utilisez la recherche d\'article ou « Ajouter ligne ».'}
                </div>
              ) : (
                jobeDetail.map((line, index) => {
                  const cost = getDetailCost(line);
                  const productInfo = line.type === 'material' ? getProductInfo(line) : null;
                  const productCode = line.type === 'material' ? (line.product_id || line.detail) : null;
                  const lowMargin = line.type === 'material' && isLowMargin(cost, line.unit_price);
                  const qtyNum = parseFloat(line.quantity) || 0;
                  const inputBase = `border rounded bg-white dark:bg-gray-800 dark:text-gray-200 text-sm ${isLocked ? 'opacity-60' : ''}`;
                  const priceClass = lowMargin
                    ? 'border-red-500 dark:border-red-500 bg-red-50 dark:bg-red-900/30 text-red-700 dark:text-red-300 font-semibold'
                    : 'border-gray-300 dark:border-gray-600';
                  const rowBg = line.type === 'labor' ? 'bg-blue-50/50 dark:bg-blue-900/10'
                    : line.type === 'transport' ? 'bg-yellow-50/50 dark:bg-yellow-900/10'
                    : line.type === 'material' ? 'bg-white dark:bg-gray-900'
                    : 'bg-gray-50/50 dark:bg-gray-800/50';
                  const typeLabel = line.type === 'labor' ? 'M.O.' : line.type === 'transport' ? 'Transport' : line.type === 'material' ? 'Matériau' : 'Autre';

                  return (
                    <div key={`${line.id || 'd'}-${index}`} className={`border-t border-purple-100 dark:border-purple-900/40 px-3 py-1.5 ${rowBg}`}>
                      {/* Mobile */}
                      <div className="sm:hidden space-y-1.5">
                        <div className="flex items-start justify-between gap-2">
                          <div className="flex-1 min-w-0">
                            <span className="text-[10px] uppercase font-semibold text-gray-500 dark:text-gray-400">{typeLabel}</span>
                            <input
                              type="text"
                              value={line.description}
                              onChange={(e) => updateDetailLine(index, 'description', e.target.value)}
                              readOnly={isLocked}
                              className={`w-full px-2 py-1.5 ${inputBase} border-gray-300 dark:border-gray-600`}
                              placeholder="Description"
                              autoCorrect="on"
                              autoCapitalize="sentences"
                              spellCheck={true}
                            />
                          </div>
                          {!isLocked && (
                            <button onClick={() => removeDetailLine(index)} className="p-2 mt-3 text-red-500 hover:bg-red-50 dark:hover:bg-red-900/30 rounded" title="Retirer">
                              <Trash2 className="w-4 h-4" />
                            </button>
                          )}
                        </div>
                        {productCode && (
                          <button onClick={() => handleOpenProductModal(productCode)} className="text-xs text-blue-600 dark:text-blue-400 hover:underline font-mono flex items-center gap-1">
                            <Package className="w-3 h-3" />
                            {productCode}
                          </button>
                        )}
                        {!productCode && line.detail && (
                          <div className="text-xs text-gray-500 dark:text-gray-400">{line.detail}</div>
                        )}
                        <div className="grid grid-cols-4 gap-2">
                          <div>
                            <label className="text-[10px] text-gray-500 dark:text-gray-400">Qté</label>
                            <input type="number" value={line.quantity} onChange={(e) => updateDetailLine(index, 'quantity', e.target.value)} onFocus={(e) => e.target.select()} readOnly={isLocked}
                              className={`w-full px-1.5 py-1.5 text-center ${inputBase} border-gray-300 dark:border-gray-600`} inputMode="decimal" step="0.01" autoCorrect="off" autoCapitalize="off" spellCheck={false} />
                          </div>
                          <div>
                            <label className={`text-[10px] ${lowMargin ? 'text-red-600 dark:text-red-400 font-medium' : 'text-gray-500 dark:text-gray-400'}`}>Vendant</label>
                            <input type="number" value={line.unit_price} onChange={(e) => updateDetailLine(index, 'unit_price', e.target.value)} onFocus={(e) => e.target.select()} readOnly={isLocked}
                              className={`w-full px-1.5 py-1.5 text-right ${inputBase} ${priceClass}`} inputMode="decimal" step="0.01" autoCorrect="off" autoCapitalize="off" spellCheck={false} />
                          </div>
                          <div>
                            <label className="text-[10px] text-gray-500 dark:text-gray-400">Coûtant</label>
                            <div className="px-1.5 py-1.5 text-sm text-right text-gray-700 dark:text-gray-300">{cost !== null ? formatCurrency(cost) : '—'}</div>
                          </div>
                          <div>
                            <label className="text-[10px] text-gray-500 dark:text-gray-400">Total</label>
                            <div className="px-1.5 py-1.5 text-sm font-semibold text-right text-gray-900 dark:text-gray-100">{formatCurrency(line.total)}</div>
                          </div>
                        </div>
                        {line.type === 'material' && cost !== null && (
                          <div className="flex items-center gap-3 text-xs text-gray-500 dark:text-gray-400">
                            {productInfo && <span>En main: <span className="font-medium text-gray-700 dark:text-gray-300" title={productInfo.is_kit ? 'Produit assemblé: le stock sort sur ses composantes' : undefined}>{productInfo.is_kit ? 'kit' : (parseFloat(productInfo.stock_qty) || 0)}</span></span>}
                            <span className={`font-medium flex items-center gap-1 ${lowMargin ? 'text-red-600 dark:text-red-400' : getMarginColor(cost, line.unit_price)}`}>
                              {lowMargin && <AlertTriangle className="w-3 h-3" />}
                              Marge: {getMarginPercentage(cost, line.unit_price)}
                            </span>
                            {productInfo && <CostUpdateBadge product={productInfo} label="Coût màj:" />}
                          </div>
                        )}
                      </div>

                      {/* Desktop */}
                      <div className="hidden sm:block">
                        <div className="grid grid-cols-12 gap-2 items-center">
                          <div className="col-span-4">
                            <input
                              type="text"
                              value={line.description}
                              onChange={(e) => updateDetailLine(index, 'description', e.target.value)}
                              readOnly={isLocked}
                              className={`w-full px-2 py-1 ${inputBase} border-gray-300 dark:border-gray-600`}
                              placeholder="Description"
                              autoCorrect="on"
                              autoCapitalize="sentences"
                              spellCheck={true}
                            />
                          </div>
                          <div className="col-span-2">
                            {productCode ? (
                              <button
                                onClick={() => handleOpenProductModal(productCode)}
                                className="w-full px-2 py-1 border border-blue-300 dark:border-blue-600 rounded bg-blue-50 dark:bg-blue-900/20 text-sm text-blue-700 dark:text-blue-400 hover:bg-blue-100 dark:hover:bg-blue-900/40 transition-colors text-left truncate flex items-center gap-1 cursor-pointer"
                                title="Voir la fiche produit"
                              >
                                <Package className="w-3.5 h-3.5 flex-shrink-0" />
                                <span className="truncate font-mono text-xs">{productCode}</span>
                              </button>
                            ) : (
                              <input
                                type="text"
                                value={line.detail || ''}
                                onChange={(e) => updateDetailLine(index, 'detail', e.target.value)}
                                readOnly={isLocked}
                                className={`w-full px-2 py-1 ${inputBase} border-gray-300 dark:border-gray-600`}
                                placeholder={typeLabel}
                                autoCorrect="on"
                                autoCapitalize="sentences"
                                spellCheck={true}
                              />
                            )}
                          </div>
                          <div className="col-span-1">
                            <input type="number" value={line.quantity} onChange={(e) => updateDetailLine(index, 'quantity', e.target.value)} onFocus={(e) => e.target.select()} readOnly={isLocked}
                              className={`w-full px-1.5 py-1 text-center ${inputBase} border-gray-300 dark:border-gray-600`} inputMode="decimal" step="0.01" autoCorrect="off" autoCapitalize="off" spellCheck={false} />
                          </div>
                          <div className="col-span-2">
                            <div className="relative">
                              <input type="number" value={line.unit_price} onChange={(e) => updateDetailLine(index, 'unit_price', e.target.value)} onFocus={(e) => e.target.select()} readOnly={isLocked}
                                title={lowMargin ? priceAlertTitle(line.unit_price) : undefined}
                                className={`w-full px-2 py-1 text-right ${inputBase} ${priceClass} ${lowMargin ? 'pr-7' : ''}`} inputMode="decimal" step="0.01" autoCorrect="off" autoCapitalize="off" spellCheck={false} />
                              {lowMargin && <AlertTriangle className="w-4 h-4 text-red-600 dark:text-red-400 absolute right-2 top-1/2 -translate-y-1/2 pointer-events-none" />}
                            </div>
                          </div>
                          <div className="col-span-1 text-right text-sm text-gray-700 dark:text-gray-300" title={cost !== null ? `${line.type === 'labor' ? 'Coût interne / h — total' : 'Coûtant total'}: ${formatCurrency(cost * qtyNum)}` : (line.type === 'labor' ? 'Coût horaire interne non configuré (Paramètres)' : undefined)}>
                            {cost !== null ? formatCurrency(cost) : <span className="text-gray-400">—</span>}
                          </div>
                          <div className="col-span-1 text-right text-sm font-semibold text-gray-900 dark:text-gray-100">
                            {formatCurrency(line.total)}
                          </div>
                          <div className="col-span-1 text-center">
                            {!isLocked && (
                              <button onClick={() => removeDetailLine(index)} className="p-1.5 text-red-500 hover:bg-red-50 dark:hover:bg-red-900/30 rounded transition-colors" title="Retirer du détail">
                                <Trash2 className="w-4 h-4" />
                              </button>
                            )}
                          </div>
                        </div>
                        {line.type === 'material' && cost !== null && (
                          <div className="grid grid-cols-12 gap-2 mt-0.5">
                            <div className="col-span-4"></div>
                            <div className="col-span-8 flex items-center gap-4 text-xs text-gray-500 dark:text-gray-400 pl-1">
                              {productInfo && <span>En main: <span className="font-medium text-gray-700 dark:text-gray-300" title={productInfo.is_kit ? 'Produit assemblé: le stock sort sur ses composantes' : undefined}>{productInfo.is_kit ? 'kit' : (parseFloat(productInfo.stock_qty) || 0)}</span></span>}
                              <span className={`font-medium flex items-center gap-1 ${lowMargin ? 'text-red-600 dark:text-red-400' : getMarginColor(cost, line.unit_price)}`}>
                                {lowMargin && <AlertTriangle className="w-3 h-3" />}
                                Marge: {getMarginPercentage(cost, line.unit_price)}
                                {lowMargin && marginSuffix(line.unit_price)}
                              </span>
                              {productInfo && <CostUpdateBadge product={productInfo} label="Coût màj:" />}
                              {productInfo?.supplier && <span>Fourn.: <span className="font-medium text-gray-700 dark:text-gray-300">{productInfo.supplier}</span></span>}
                            </div>
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })
              )}

              {/* Sommaire du détail + comparaison avec le prix facturé */}
              <div className="border-t border-purple-200 dark:border-purple-800 bg-purple-50/60 dark:bg-purple-900/10 px-3 py-3">
                <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-3">
                  <div className="text-xs text-gray-600 dark:text-gray-400 space-y-1">
                    <div className="flex flex-wrap gap-x-4 gap-y-1">
                      <span>M.O.: <span className="font-medium text-gray-800 dark:text-gray-200">{formatCurrency(jobeSummary.labor)}</span></span>
                      <span>Transport: <span className="font-medium text-gray-800 dark:text-gray-200">{formatCurrency(jobeSummary.transport)}</span></span>
                      <span>Matériaux (vendant): <span className="font-medium text-gray-800 dark:text-gray-200">{formatCurrency(jobeSummary.materials)}</span></span>
                      {jobeSummary.other !== 0 && (
                        <span>Autre: <span className="font-medium text-gray-800 dark:text-gray-200">{formatCurrency(jobeSummary.other)}</span></span>
                      )}
                    </div>
                    <div className="flex flex-wrap gap-x-4 gap-y-1 pt-1 border-t border-purple-200/60 dark:border-purple-800/60">
                      <span>
                        Coûtant matériaux: <span className="font-medium text-gray-800 dark:text-gray-200">{formatCurrency(jobeSummary.materialsCost)}</span>
                        {jobeSummary.unknownCostCount > 0 && (
                          <span className="ml-1 text-amber-600 dark:text-amber-400">({jobeSummary.unknownCostCount} sans coûtant)</span>
                        )}
                      </span>
                      <span>
                        Coûtant M.O.:{' '}
                        {jobeSummary.laborCostKnown ? (
                          <span className="font-medium text-gray-800 dark:text-gray-200">
                            {formatCurrency(jobeSummary.laborCost)}
                            {jobeSummary.laborHours > 0 && laborCostRate > 0 && ` (${jobeSummary.laborHours} h × ${formatCurrency(laborCostRate)}/h)`}
                          </span>
                        ) : (
                          <span className="text-amber-600 dark:text-amber-400" title="Définir le coût horaire interne dans Paramètres → Facturation">
                            inconnu — coût horaire interne non configuré (Paramètres)
                          </span>
                        )}
                      </span>
                      <span>
                        Coûtant total: <span className="font-semibold text-gray-800 dark:text-gray-200">{formatCurrency(jobeSummary.totalCost)}</span>
                      </span>
                    </div>
                  </div>
                  <div className="sm:min-w-[260px] space-y-1 text-sm">
                    <div className="flex justify-between text-gray-800 dark:text-gray-200">
                      <span>Total du détail (vendant):</span>
                      <span className="font-bold">{formatCurrency(jobeSummary.total)}</span>
                    </div>
                    <div className="flex justify-between text-gray-800 dark:text-gray-200">
                      <span>Prix facturé au client:</span>
                      <span className="font-bold">{formatCurrency(jobeSummary.billed)}</span>
                    </div>
                    <div className={`flex justify-between font-medium ${
                      jobeSummary.belowCost ? 'text-red-600 dark:text-red-400'
                        : jobeSummary.gap < 0 ? 'text-amber-600 dark:text-amber-400'
                        : 'text-green-600 dark:text-green-400'
                    }`}>
                      <span>Écart vs détail:</span>
                      <span>
                        {jobeSummary.gap > 0 ? '+' : ''}{formatCurrency(jobeSummary.gap)}
                        {jobeSummary.gapPercent !== null && ` (${jobeSummary.gapPercent > 0 ? '+' : ''}${jobeSummary.gapPercent.toFixed(1)} %)`}
                      </span>
                    </div>
                    {jobeSummary.totalCost > 0 && (
                      <div className={`flex justify-between font-medium border-t border-purple-200/60 dark:border-purple-800/60 pt-1 ${
                        jobeSummary.belowCost ? 'text-red-600 dark:text-red-400'
                          : (jobeSummary.marginPercent !== null && jobeSummary.marginPercent < minMarginPercent) ? 'text-amber-600 dark:text-amber-400'
                          : 'text-green-600 dark:text-green-400'
                      }`}>
                        <span>Profit brut / marge:</span>
                        <span>
                          {jobeSummary.profit > 0 ? '+' : ''}{formatCurrency(jobeSummary.profit)}
                          {jobeSummary.marginPercent !== null && ` (${jobeSummary.marginPercent.toFixed(1)} %)`}
                          {!jobeSummary.laborCostKnown && ' *'}
                        </span>
                      </div>
                    )}
                    {jobeSummary.totalCost > 0 && !jobeSummary.laborCostKnown && (
                      <div className="text-[11px] text-amber-600 dark:text-amber-400 text-right">* sans le coûtant M.O. (non configuré)</div>
                    )}
                  </div>
                </div>

                {jobeSummary.belowCost && (
                  <div className="mt-2 text-xs text-red-700 dark:text-red-400 flex items-start gap-1.5">
                    <AlertTriangle className="w-4 h-4 flex-shrink-0" />
                    <span>Le prix facturé ({formatCurrency(jobeSummary.billed)}) est <strong>inférieur au coûtant total</strong> ({formatCurrency(jobeSummary.totalCost)} — matériaux {formatCurrency(jobeSummary.materialsCost)} + M.O. {formatCurrency(jobeSummary.laborCost)}). Alerte interne seulement.</span>
                  </div>
                )}

                {!isLocked && (
                  <div className="mt-3 flex flex-col sm:flex-row sm:items-center gap-2">
                    <button
                      type="button"
                      onClick={applyDetailTotalToForfait}
                      disabled={Math.abs(jobeSummary.gap) < 0.005 && lineItems.some(l => l.type === 'forfait')}
                      className="min-h-[44px] px-3 py-2 bg-purple-600 text-white rounded-lg hover:bg-purple-700 transition-colors text-sm font-medium flex items-center justify-center gap-1.5 disabled:opacity-40 disabled:cursor-not-allowed"
                      title="Reporter le total du détail sur la ligne « forfait » de la facture"
                    >
                      <Calculator className="w-4 h-4" />
                      Utiliser ce total comme prix forfaitaire ({formatCurrency(jobeSummary.total)})
                    </button>
                    <span className="text-xs text-gray-500 dark:text-gray-400">
                      Ou modifiez directement le prix unitaire de la ligne forfait ci-dessus.
                    </span>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* Description BT/BL */}
          {sourceDescription && (
            <div>
              <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">
                Description ({sourceType === 'bt' ? 'BT' : 'BL'})
              </label>
              <div className="w-full px-3 py-2 border border-gray-200 dark:border-gray-700 rounded-lg bg-gray-50 dark:bg-gray-800/50 text-sm text-gray-700 dark:text-gray-300 whitespace-pre-wrap">
                {sourceDescription}
              </div>
            </div>
          )}

          {/* Notes */}
          <div>
            <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">Notes</label>
            <textarea
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              rows={2}
              readOnly={isLocked}
              className={`w-full px-3 py-2 border border-gray-300 dark:border-gray-600 rounded-lg bg-white dark:bg-gray-800 dark:text-gray-200 focus:ring-2 focus:ring-emerald-500 focus:border-emerald-500 text-sm ${isLocked ? 'opacity-60' : ''}`}
              placeholder="Notes optionnelles..."
              autoCorrect="on"
              autoCapitalize="sentences"
              spellCheck={true}
            />
          </div>

          {/* Destinataires de l'envoi par email */}
          {!isLocked && (
            <div>
              <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1 flex items-center gap-1.5">
                <Mail className="w-4 h-4 text-emerald-600" />
                Envoyer la facture à
              </label>
              <div className="border border-gray-300 dark:border-gray-600 rounded-lg bg-white dark:bg-gray-800 p-3 space-y-2">
                {emailRecipients.length === 0 ? (
                  <p className="text-sm text-amber-600 dark:text-amber-400 flex items-start gap-1.5">
                    <AlertTriangle className="w-4 h-4 flex-shrink-0 mt-0.5" />
                    Aucune adresse email enregistrée pour ce client. Ajoutez-en une ci-dessous,
                    ou utilisez « Imprimer » pour générer le PDF sans envoi.
                  </p>
                ) : (
                  emailRecipients.map((r, idx) => (
                    <label
                      key={`${r.email}-${idx}`}
                      className="flex items-center gap-2 cursor-pointer py-1"
                    >
                      <input
                        type="checkbox"
                        checked={r.checked}
                        onChange={() => toggleRecipient(idx)}
                        className="w-4 h-4 rounded border-gray-300 dark:border-gray-600 text-emerald-600 focus:ring-emerald-500"
                      />
                      <span className="text-sm text-gray-800 dark:text-gray-200 break-all">{r.email}</span>
                      <span className="text-xs px-1.5 py-0.5 rounded-full bg-gray-100 dark:bg-gray-700 text-gray-600 dark:text-gray-300 whitespace-nowrap">
                        {r.label}
                      </span>
                    </label>
                  ))
                )}

                {/* Ajouter une adresse personnalisée */}
                <div className="flex flex-col sm:flex-row gap-2 pt-2 border-t dark:border-gray-700">
                  <input
                    type="email"
                    value={newEmail}
                    onChange={(e) => setNewEmail(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        addEmailRecipient();
                      }
                    }}
                    placeholder="Ajouter une adresse email..."
                    inputMode="email"
                    autoCorrect="off"
                    autoCapitalize="off"
                    spellCheck={false}
                    className="flex-1 px-3 py-2 border border-gray-300 dark:border-gray-600 rounded-lg bg-white dark:bg-gray-800 dark:text-gray-200 text-sm focus:ring-2 focus:ring-emerald-500 focus:border-emerald-500"
                  />
                  <button
                    type="button"
                    onClick={addEmailRecipient}
                    disabled={!newEmail.trim()}
                    className="px-3 py-2 bg-emerald-600 text-white rounded-lg hover:bg-emerald-700 transition-colors text-sm font-medium flex items-center justify-center gap-1.5 disabled:opacity-50"
                  >
                    <Plus className="w-4 h-4" />
                    Ajouter
                  </button>
                </div>
              </div>
            </div>
          )}
          {/* Option signature sur la facture */}
          {!isLocked && sourceSignatureName && (
            <label className="flex items-center gap-2 cursor-pointer py-1">
              <input
                type="checkbox"
                checked={showSignature}
                onChange={(e) => setShowSignature(e.target.checked)}
                className="w-4 h-4 rounded border-gray-300 dark:border-gray-600 text-emerald-600 focus:ring-emerald-500"
              />
              <span className="text-sm text-gray-700 dark:text-gray-300">
                Inclure la signature sur la facture
                <span className="ml-1 text-gray-400 dark:text-gray-500 font-normal">
                  (signé par {sourceSignatureName})
                </span>
              </span>
            </label>
          )}
        </div>

        {/* Footer avec actions */}
        <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-end gap-2 p-4 border-t dark:border-gray-700 bg-gray-50 dark:bg-gray-800 rounded-b-xl">
          <button
            onClick={() => onClose(false)}
            className="px-4 py-2.5 text-gray-700 dark:text-gray-300 border border-gray-300 dark:border-gray-600 rounded-lg hover:bg-gray-100 dark:hover:bg-gray-700 transition-colors text-sm font-medium"
          >
            {isLocked ? 'Fermer' : 'Annuler'}
          </button>
          {!isLocked && (
            <>
              <button
                onClick={() => handleSave(false)}
                disabled={saving || sending || printing}
                className="px-4 py-2.5 bg-gray-600 text-white rounded-lg hover:bg-gray-700 transition-colors text-sm font-medium flex items-center justify-center gap-1.5 disabled:opacity-50"
              >
                <Save className="w-4 h-4" />
                {saving ? 'Sauvegarde...' : 'Sauvegarder'}
              </button>
              <button
                onClick={handlePrint}
                disabled={saving || sending || printing}
                className="px-4 py-2.5 bg-indigo-600 text-white rounded-lg hover:bg-indigo-700 transition-colors text-sm font-medium flex items-center justify-center gap-1.5 disabled:opacity-50"
                title={isDeduction ? `NE FONCTIONNE PAS avec « ${DEDUCTION_LABEL} » cochée` : 'Générer le PDF et marquer comme envoyée (sans email)'}
              >
                <Printer className="w-4 h-4" />
                {printing ? 'Impression...' : 'Imprimer'}
              </button>
              <button
                onClick={() => handleSave(true)}
                disabled={saving || sending || printing}
                className="px-4 py-2.5 bg-emerald-600 text-white rounded-lg hover:bg-emerald-700 transition-colors text-sm font-medium flex items-center justify-center gap-1.5 disabled:opacity-50"
                title={isDeduction ? `NE FONCTIONNE PAS avec « ${DEDUCTION_LABEL} » cochée` : undefined}
              >
                <Send className="w-4 h-4" />
                {sending ? 'Envoi...' : 'Sauvegarder & Envoyer'}
              </button>
            </>
          )}
        </div>
      </div>

      {/* Fenêtre de confirmation — Déduction « Varia » (bloquante: Confirmer / Annuler) */}
      {showDeductionConfirm && (
        <div
          className="fixed inset-0 bg-black/60 flex items-center justify-center p-4 z-[70]"
          onClick={() => setShowDeductionConfirm(false)}
        >
          <div
            className="bg-white dark:bg-gray-900 rounded-xl shadow-2xl w-full max-w-md p-5 space-y-4"
            onClick={(e) => e.stopPropagation()}
            role="dialog"
            aria-modal="true"
          >
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-full bg-violet-100 dark:bg-violet-900/40 flex items-center justify-center flex-shrink-0">
                <AlertTriangle className="w-5 h-5 text-violet-600 dark:text-violet-300" />
              </div>
              <div>
                <h3 className="text-lg font-bold text-gray-900 dark:text-gray-100">
                  {DEDUCTION_LABEL} — fiche sans facture
                </h3>
                <p className="text-sm text-gray-600 dark:text-gray-400 mt-1">
                  {sourceType === 'bt' ? 'BT' : 'BL'} {sourceType === 'bt' ? sourceData?.bt_number : sourceData?.bl_number}
                </p>
              </div>
            </div>
            <ul className="text-sm text-gray-700 dark:text-gray-300 space-y-1.5 list-disc pl-5">
              <li>Cette fiche ne deviendra <strong>pas</strong> une facture : aucun numéro, rien dans l&apos;archive des Factures, l&apos;état de compte ni les rapports.</li>
              <li>À la sauvegarde, l&apos;inventaire sera ajusté selon les quantités de la fiche.</li>
              <li>Le {sourceType === 'bt' ? 'BT' : 'BL'} sortira de « À facturer » et portera la mention « {DEDUCTION_LABEL} ».</li>
              <li>Seuls « Sauvegarder » et « Annuler » fonctionnent. « Imprimer » et « Sauvegarder &amp; Envoyer » ne font rien.</li>
            </ul>
            <div className="flex flex-col sm:flex-row gap-2 sm:justify-end pt-1">
              <button
                type="button"
                onClick={() => setShowDeductionConfirm(false)}
                className="min-h-[44px] px-4 py-2.5 text-gray-700 dark:text-gray-300 border border-gray-300 dark:border-gray-600 rounded-lg hover:bg-gray-100 dark:hover:bg-gray-800 transition-colors text-sm font-medium"
              >
                Annuler
              </button>
              <button
                type="button"
                onClick={() => { setIsDeduction(true); setShowDeductionConfirm(false); setError(null); }}
                className="min-h-[44px] px-4 py-2.5 bg-violet-600 text-white rounded-lg hover:bg-violet-700 transition-colors text-sm font-semibold"
              >
                Confirmer {DEDUCTION_LABEL}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Panneau de consultation BA / Soumission — côte-à-côte (desktop ≥1024px) */}
      {referenceView && (
        <div className="hidden lg:flex flex-col w-[460px] flex-shrink-0 bg-white dark:bg-gray-900 rounded-xl shadow-2xl self-start sticky top-0 max-h-[calc(100vh-3rem)]">
          <InvoiceReferencePanel
            type={referenceView.type}
            baId={linkedRef.baId}
            baNumber={linkedRef.baNumber}
            submissionNumber={referenceView.type === 'soumission' ? referenceView.number : null}
            onClose={() => setReferenceView(null)}
          />
        </div>
      )}
      </div>

      {/* Panneau de consultation — superposition glissante (tablette / mobile <1024px) */}
      {referenceView && (
        <div className="lg:hidden fixed inset-0 z-[55] flex">
          <div className="absolute inset-0 bg-black/50" onClick={() => setReferenceView(null)} />
          <div className="absolute right-0 top-0 bottom-0 w-full sm:w-[85%] sm:max-w-md bg-white dark:bg-gray-900 shadow-2xl animate-slide-in-right flex flex-col">
            <InvoiceReferencePanel
              type={referenceView.type}
              baId={linkedRef.baId}
              baNumber={linkedRef.baNumber}
              submissionNumber={referenceView.type === 'soumission' ? referenceView.number : null}
              onClose={() => setReferenceView(null)}
            />
          </div>
        </div>
      )}

      {/* ====== Modal produit — Vrai modal inventaire (éditable, 3 onglets) ====== */}
      {editingProduct && (
        <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center p-4 z-[60]">
          <div className="bg-white dark:bg-gray-900 rounded-lg w-full max-w-2xl max-h-[95vh] flex flex-col shadow-xl">
            {/* Header */}
            <div className="bg-blue-50 dark:bg-blue-950 px-6 py-4 border-b dark:border-gray-700">
              <div className="flex justify-between items-start">
                <div>
                  <h3 className="text-lg font-semibold text-blue-900 dark:text-blue-200">
                    {editingProduct.product_id}
                  </h3>
                  <p className="text-sm text-blue-700 dark:text-blue-400 mt-1">
                    {editingProduct.description}
                  </p>
                </div>
                <button onClick={closeProductModal} className="p-1 hover:bg-blue-100 dark:hover:bg-blue-900 rounded">
                  <X className="w-5 h-5 text-blue-800 dark:text-blue-300" />
                </button>
              </div>
            </div>

            {/* Onglets */}
            <div className="flex border-b dark:border-gray-700">
              <button
                onClick={() => setProductModalTab('edit')}
                className={`flex-1 py-2.5 px-3 text-sm font-medium border-b-2 transition-colors ${
                  productModalTab === 'edit'
                    ? 'border-blue-500 text-blue-600 dark:text-blue-400 bg-blue-50 dark:bg-blue-950'
                    : 'border-transparent text-gray-500 dark:text-gray-400 hover:text-gray-700 dark:hover:text-gray-300'
                }`}
              >
                <Edit className="w-4 h-4 inline mr-1" />
                Modifier
              </button>
              <button
                onClick={() => setProductModalTab('history')}
                className={`flex-1 py-2.5 px-3 text-sm font-medium border-b-2 transition-colors ${
                  productModalTab === 'history'
                    ? 'border-gray-700 dark:border-gray-300 text-gray-800 dark:text-gray-200 bg-gray-50 dark:bg-gray-800'
                    : 'border-transparent text-gray-500 dark:text-gray-400 hover:text-gray-700 dark:hover:text-gray-300'
                }`}
              >
                <History className="w-4 h-4 inline mr-1" />
                Mouvements
              </button>
              <button
                onClick={() => setProductModalTab('prices')}
                className={`flex-1 py-2.5 px-3 text-sm font-medium border-b-2 transition-colors ${
                  productModalTab === 'prices'
                    ? 'border-green-500 text-green-700 dark:text-green-400 bg-green-50 dark:bg-green-950'
                    : 'border-transparent text-gray-500 dark:text-gray-400 hover:text-gray-700 dark:hover:text-gray-300'
                }`}
              >
                <DollarSign className="w-4 h-4 inline mr-1" />
                Hist. Prix
              </button>
            </div>

            {/* Contenu scrollable */}
            <div className="flex-1 overflow-y-auto p-5">

              {/* === ONGLET MODIFIER === */}
              {productModalTab === 'edit' && (
                <div className="space-y-4">
                  <div>
                    <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">Description</label>
                    <input
                      type="text"
                      value={productEditForm.description}
                      onChange={(e) => setProductEditForm({...productEditForm, description: e.target.value})}
                      onBlur={() => setProductEditForm(prev => ({...prev, description: prev.description.toUpperCase()}))}
                      style={{ textTransform: 'uppercase' }}
                      autoCorrect="on"
                      autoCapitalize="sentences"
                      spellCheck={true}
                      className="w-full rounded-lg border-gray-300 dark:border-gray-600 dark:bg-gray-800 dark:text-gray-100 shadow-sm focus:border-blue-500 focus:ring-blue-500 p-3"
                      placeholder="Description du produit"
                    />
                  </div>

                  <div>
                    <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">Dernier fournisseur</label>
                    <input
                      type="text"
                      value={productEditForm.supplier}
                      onChange={(e) => setProductEditForm({...productEditForm, supplier: e.target.value})}
                      onBlur={() => setProductEditForm(prev => ({...prev, supplier: (prev.supplier || '').toUpperCase()}))}
                      style={{ textTransform: 'uppercase' }}
                      autoCorrect="on"
                      autoCapitalize="sentences"
                      spellCheck={true}
                      className="w-full rounded-lg border-gray-300 dark:border-gray-600 dark:bg-gray-800 dark:text-gray-100 shadow-sm focus:border-blue-500 focus:ring-blue-500 p-3"
                      placeholder="Mis à jour automatiquement lors d'un AF"
                    />
                  </div>

                  {/* Prix coûtant + vendant côte à côte */}
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">Prix coûtant</label>
                      <input
                        type="number"
                        step="0.01"
                        min="0"
                        inputMode="decimal"
                        value={productEditForm.cost_price}
                        onChange={(e) => setProductEditForm({...productEditForm, cost_price: e.target.value})}
                        onFocus={(e) => e.target.select()}
                        autoCorrect="off"
                        autoCapitalize="off"
                        spellCheck={false}
                        className="w-full rounded-lg border-gray-300 dark:border-gray-600 dark:bg-gray-800 dark:text-gray-100 shadow-sm focus:border-blue-500 focus:ring-blue-500 p-3"
                        placeholder="0.00"
                      />
                    </div>
                    <div>
                      <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">Prix vendant *</label>
                      <input
                        type="number"
                        step="0.01"
                        min="0"
                        inputMode="decimal"
                        value={productEditForm.selling_price}
                        onChange={(e) => setProductEditForm({...productEditForm, selling_price: e.target.value})}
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
                  {productEditForm.cost_price && parseFloat(productEditForm.cost_price) > 0 && (
                    <div className="bg-green-50 dark:bg-green-950 p-3 rounded-lg">
                      <label className="block text-sm font-medium text-green-800 dark:text-green-300 mb-2">Calcul automatique par marge %</label>
                      <div className="flex gap-2">
                        <input
                          type="number"
                          step="1"
                          min="0"
                          inputMode="numeric"
                          value={productMarginPercent}
                          onChange={(e) => setProductMarginPercent(e.target.value)}
                          onFocus={(e) => e.target.select()}
                          autoCorrect="off"
                          autoCapitalize="off"
                          spellCheck={false}
                          className="flex-1 rounded-lg border-gray-300 dark:border-gray-600 dark:bg-gray-800 dark:text-gray-100 shadow-sm focus:border-green-500 focus:ring-green-500 p-2"
                          placeholder="Ex: 25"
                        />
                        <button
                          type="button"
                          onClick={() => {
                            const cost = parseFloat(productEditForm.cost_price) || 0;
                            const margin = parseFloat(productMarginPercent) || 0;
                            if (cost > 0 && margin > 0) {
                              const newSellingPrice = cost * (1 + margin / 100);
                              setProductEditForm({...productEditForm, selling_price: newSellingPrice.toFixed(2)});
                            }
                          }}
                          disabled={!productMarginPercent || parseFloat(productMarginPercent) <= 0}
                          className="px-4 py-2 bg-green-600 text-white rounded-lg hover:bg-green-700 disabled:bg-gray-300 disabled:cursor-not-allowed"
                        >
                          OK
                        </button>
                      </div>
                      <p className="text-xs text-green-600 dark:text-green-400 mt-1">Entrez le % de marge désiré et cliquez OK</p>
                    </div>
                  )}

                  <div>
                    <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">Quantité en stock</label>
                    <input
                      type="number"
                      min="0"
                      inputMode="numeric"
                      value={productEditForm.stock_qty}
                      onChange={(e) => setProductEditForm({...productEditForm, stock_qty: e.target.value})}
                      onFocus={(e) => e.target.select()}
                      autoCorrect="off"
                      autoCapitalize="off"
                      spellCheck={false}
                      className="w-full rounded-lg border-gray-300 dark:border-gray-600 dark:bg-gray-800 dark:text-gray-100 shadow-sm focus:border-blue-500 focus:ring-blue-500 p-3"
                      placeholder="0"
                    />
                  </div>

                  {/* Aperçu marge */}
                  {productEditForm.cost_price && productEditForm.selling_price && (
                    <div className="bg-gray-50 dark:bg-gray-800 p-3 rounded-lg">
                      <div className="text-sm text-gray-600 dark:text-gray-400 mb-1">Aperçu marge:</div>
                      <div className={`text-lg font-medium ${getMarginColor(productEditForm.cost_price, productEditForm.selling_price)}`}>
                        {getMarginPercentage(productEditForm.cost_price, productEditForm.selling_price)}
                      </div>
                    </div>
                  )}
                </div>
              )}

              {/* === ONGLET HISTORIQUE MOUVEMENTS === */}
              {productModalTab === 'history' && (
                <div>
                  {productHistoryLoading ? (
                    <div className="flex items-center justify-center py-12">
                      <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-gray-600"></div>
                      <span className="ml-3 text-gray-600 dark:text-gray-400">Chargement...</span>
                    </div>
                  ) : productHistoryMovements.length === 0 ? (
                    <div className="text-center py-12 text-gray-500 dark:text-gray-400">
                      <History className="w-12 h-12 mx-auto mb-3 opacity-30" />
                      <p>Aucun mouvement enregistré pour ce produit</p>
                    </div>
                  ) : (
                    <>
                      {/* Résumé IN/OUT */}
                      <div className="grid grid-cols-2 gap-3 mb-4">
                        <div className="bg-green-50 dark:bg-green-950 border border-green-200 dark:border-green-800 rounded-lg p-3 text-center">
                          <ArrowDownCircle className="w-5 h-5 mx-auto mb-1 text-green-600 dark:text-green-400" />
                          <div className="text-lg font-bold text-green-700 dark:text-green-300">
                            {productHistoryMovements.filter(m => m.movement_type === 'IN').reduce((sum, m) => sum + (parseFloat(m.quantity) || 0), 0).toFixed(2)}
                          </div>
                          <div className="text-xs text-green-600 dark:text-green-400">Total entré (IN)</div>
                        </div>
                        <div className="bg-red-50 dark:bg-red-950 border border-red-200 dark:border-red-800 rounded-lg p-3 text-center">
                          <ArrowUpCircle className="w-5 h-5 mx-auto mb-1 text-red-600 dark:text-red-400" />
                          <div className="text-lg font-bold text-red-700 dark:text-red-300">
                            {productHistoryMovements.filter(m => m.movement_type === 'OUT').reduce((sum, m) => sum + (parseFloat(m.quantity) || 0), 0).toFixed(2)}
                          </div>
                          <div className="text-xs text-red-600 dark:text-red-400">Total sorti (OUT)</div>
                        </div>
                      </div>

                      {/* Liste des mouvements */}
                      <div className="space-y-2">
                        {productHistoryMovements.map((movement, idx) => {
                          const isIn = movement.movement_type === 'IN';
                          return (
                            <div
                              key={movement.id || idx}
                              className={`border rounded-lg p-3 ${
                                isIn ? 'bg-green-50 dark:bg-green-950 border-green-200 dark:border-green-800' : 'bg-red-50 dark:bg-red-950 border-red-200 dark:border-red-800'
                              }`}
                            >
                              <div className="flex justify-between items-start">
                                <div className="flex-1 min-w-0">
                                  <div className="flex items-center gap-2 mb-1">
                                    <span className={`inline-flex items-center px-2 py-0.5 rounded-full text-xs font-bold ${
                                      isIn ? 'bg-green-200 dark:bg-green-800 text-green-800 dark:text-green-200' : 'bg-red-200 dark:bg-red-800 text-red-800 dark:text-red-200'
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
                                    <span className="text-[10px] text-gray-400 dark:text-gray-500 uppercase">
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
                                    <div className="text-[10px] text-gray-400 dark:text-gray-500">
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
              {productModalTab === 'prices' && (
                <div className="space-y-4">
                  {/* Prix actuel */}
                  <div className="bg-blue-50 dark:bg-blue-950 border border-blue-200 dark:border-blue-800 rounded-lg p-4">
                    <div className="text-xs font-medium text-blue-500 dark:text-blue-400 uppercase tracking-wide mb-2">Prix actuel</div>
                    <div className="grid grid-cols-2 gap-4">
                      <div>
                        <div className="text-xs text-gray-500 dark:text-gray-400">Coûtant</div>
                        <div className="text-lg font-bold text-gray-900 dark:text-gray-100">{formatCurrency(editingProduct.cost_price)}</div>
                      </div>
                      <div>
                        <div className="text-xs text-gray-500 dark:text-gray-400">Vendant</div>
                        <div className="text-lg font-bold text-gray-900 dark:text-gray-100">{formatCurrency(editingProduct.selling_price)}</div>
                      </div>
                    </div>
                    <div className={`text-sm font-medium mt-1 ${getMarginColor(editingProduct.cost_price, editingProduct.selling_price)}`}>
                      Marge: {getMarginPercentage(editingProduct.cost_price, editingProduct.selling_price)}
                    </div>
                  </div>

                  {/* Historique des prix */}
                  {(editingProduct.cost_price_1st != null || editingProduct.selling_price_1st != null) ? (
                    <div className="space-y-3">
                      <div className="text-xs font-medium text-gray-500 dark:text-gray-400 uppercase tracking-wide">Historique (du plus récent au plus ancien)</div>

                      {(editingProduct.cost_price_1st != null || editingProduct.selling_price_1st != null) && (
                        <div className="bg-gray-50 dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-lg p-3">
                          <div className="text-xs font-medium text-gray-400 mb-1">Prix précédent (n-1)</div>
                          <div className="grid grid-cols-2 gap-4">
                            <div>
                              <div className="text-xs text-gray-400">Coûtant</div>
                              <div className="text-sm font-medium text-gray-700 dark:text-gray-300">
                                {editingProduct.cost_price_1st != null ? formatCurrency(editingProduct.cost_price_1st) : '-'}
                              </div>
                            </div>
                            <div>
                              <div className="text-xs text-gray-400">Vendant</div>
                              <div className="text-sm font-medium text-gray-700 dark:text-gray-300">
                                {editingProduct.selling_price_1st != null ? formatCurrency(editingProduct.selling_price_1st) : '-'}
                              </div>
                            </div>
                          </div>
                        </div>
                      )}

                      {(editingProduct.cost_price_2nd != null || editingProduct.selling_price_2nd != null) && (
                        <div className="bg-gray-50 dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-lg p-3">
                          <div className="text-xs font-medium text-gray-400 mb-1">Avant-dernier (n-2)</div>
                          <div className="grid grid-cols-2 gap-4">
                            <div>
                              <div className="text-xs text-gray-400">Coûtant</div>
                              <div className="text-sm font-medium text-gray-700 dark:text-gray-300">
                                {editingProduct.cost_price_2nd != null ? formatCurrency(editingProduct.cost_price_2nd) : '-'}
                              </div>
                            </div>
                            <div>
                              <div className="text-xs text-gray-400">Vendant</div>
                              <div className="text-sm font-medium text-gray-700 dark:text-gray-300">
                                {editingProduct.selling_price_2nd != null ? formatCurrency(editingProduct.selling_price_2nd) : '-'}
                              </div>
                            </div>
                          </div>
                        </div>
                      )}

                      {(editingProduct.cost_price_3rd != null || editingProduct.selling_price_3rd != null) && (
                        <div className="bg-gray-50 dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-lg p-3">
                          <div className="text-xs font-medium text-gray-400 mb-1">Plus ancien (n-3)</div>
                          <div className="grid grid-cols-2 gap-4">
                            <div>
                              <div className="text-xs text-gray-400">Coûtant</div>
                              <div className="text-sm font-medium text-gray-700 dark:text-gray-300">
                                {editingProduct.cost_price_3rd != null ? formatCurrency(editingProduct.cost_price_3rd) : '-'}
                              </div>
                            </div>
                            <div>
                              <div className="text-xs text-gray-400">Vendant</div>
                              <div className="text-sm font-medium text-gray-700 dark:text-gray-300">
                                {editingProduct.selling_price_3rd != null ? formatCurrency(editingProduct.selling_price_3rd) : '-'}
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
                      <p className="text-xs mt-1">L&apos;historique se remplira au prochain changement de prix</p>
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* Footer avec boutons */}
            <div className="bg-gray-50 dark:bg-gray-800 px-6 py-4 flex gap-3 border-t dark:border-gray-700">
              <button
                onClick={closeProductModal}
                disabled={productSaving}
                className="flex-1 px-4 py-2 border border-gray-300 dark:border-gray-600 rounded-lg hover:bg-gray-100 dark:hover:bg-gray-700 dark:text-gray-300 disabled:opacity-50"
              >
                {productModalTab === 'edit' ? 'Annuler' : 'Fermer'}
              </button>
              {productModalTab === 'edit' && (
                <button
                  onClick={saveProductChanges}
                  disabled={productSaving || !productEditForm.selling_price}
                  className="flex-1 px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 disabled:opacity-50 disabled:cursor-not-allowed flex items-center justify-center"
                >
                  {productSaving ? (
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
    </div>
  );
}
