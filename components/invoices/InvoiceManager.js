/**
 * @file components/invoices/InvoiceManager.js
 * @description Composant principal du module Facturation
 *              - Onglet "À facturer": BT/BL signés sans facture
 *              - Onglet "Factures": Liste des factures créées
 *              - Actions: créer, voir, renvoyer, marquer payée
 *              - Numéros de référence cliquables (SplitView)
 *              - Onglet "État de compte": soldes clients, paiements, relevés
 *              - Onglet "Rapports compta": ventes + paiements (PDF + envoi au comptable)
 *              - Onglet "Factures": pastille « Payée le … · Chèque #… » → fenêtre « Paiements »
 *                (date, mode, N° chèque/virement, note, factures réglées par le même paiement)
 *              - Onglet "Âge des comptes": sommaire par client + détail par facture (tranches Acomba)
 * @version 2.12.0
 * @date 2026-12-22
 * @changelog
 *   2.12.0 - Suivi de livraison des courriels: pastille du dernier envoi sur chaque facture (Livré / Accepté /
 *            Rejeté + raison, hook useEmailSendStatuses) et, après « Envoyer » / « Renvoyer », suivi actif
 *            3 min (EmailDeliveryStatus: « accepté par le serveur du destinataire » → « rejeté » si Resend change d'avis)
 *   2.11.0 - Onglet « Âge des comptes » (components/invoices/AgingReport.js): à côté de l'état de
 *            compte, lecture seule, PDF/CSV sommaire et détails
 *   2.10.1 - Retrait des boutons redondants avec le clic sur la ligne (oeil « Voir » de l'onglet Factures, desktop + mobile)
 *   2.10.0 - Uniformisation des listes: clic sur la ligne = ouvrir (À facturer → fiche de facturation, Factures → la facture), via lib/utils/rowClick.js; N° BT/BL, pastille de paiement, PDF, Imprimer, Envoyer, État de compte et Supprimer gardent leur action
 *   2.9.2 - Fenêtre « Paiements »: poubelle visible seulement si settings.allow_payment_delete_from_invoices
 *   2.9.1 - Cellulaire (< 640 px): la rangée des 4 onglets passe à la ligne (flex-wrap, 44 px) et
 *           les filtres « Du / au » prennent toute la largeur (champs date en flex-1, min-w-0,
 *           bouton Réinitialiser pleine largeur, champs recherche/date 44 px) — avant, l'onglet
 *           « Rapports compta » et les champs de date dépassaient la carte et étaient coupés à
 *           390-412 px (onglets Factures + À facturer). Desktop/tablette (≥ 640 px) inchangés
 *   2.9.0 - FIX recherche onglet « Factures »: le champ perdait le focus à chaque frappe.
 *           Cause: pendant le chargement (déclenché 400 ms après la frappe), le spinner
 *           remplaçait TOUT le contenu de l'onglet, champ de recherche compris → champ
 *           démonté/remonté, focus perdu, et le select-au-focus faisait repartir la saisie
 *           à zéro (« 23 » → « 230 » → « 2304 », jamais le numéro complet). Les filtres
 *           restent montés; seul le tableau affiche le spinner.
 *         - Paiements par facture: pastille « Payée le 5 fév. 2026 · Chèque #1234 » (ou
 *           « Reçu x $ le … » si partielle) sous le statut, desktop + mobile → fenêtre
 *           InvoicePaymentsModal (date, mode, N°, note, escompte, factures réglées par le
 *           même paiement, suppression avec confirmation). Liste chargée avec
 *           ?with_payments=1 (1 requête groupée)
 *   2.8.0 - Fermeture de l'éditeur avec message personnalisé (toast « Déduction appliquée … Varia »
 *           quand la fiche n'a produit aucune facture)
 *   2.7.0 - Desktop grand écran (≥ 1536 px): largeur étendue (2xl:max-w-none) pour profiter de l'espace sur les côtés; tablette/cellulaire inchangés
 *   2.6.0 - Messages succès/erreur en toast flottant (components/Toast.js) au lieu d'une
 *           bande en haut de la liste: la liste ne bouge plus quand le message apparaît
 *           ou disparaît (tap manqué sur « Créer facture » au retrait de la bande)
 *   2.5.0 - Onglet « À facturer »: auto-réparation des liens manquants (POST
 *           /api/invoices/relink) avant le chargement — un BT/BL dont la facture existe
 *           mais dont invoice_id n'a pas été écrit disparaît de la liste, avec message
 *   2.4.0 - Onglet « À facturer »/« Factures »: une réponse serveur en erreur (500, base
 *           de données lente/indisponible) affiche un message explicite au lieu d'une
 *           liste vide silencieuse; les données déjà affichées sont conservées.
 *           Envoi/Impression: avertissement « courriel envoyé mais statut non enregistré »
 *           (status_updated:false) affiché en rouge — ne pas renvoyer
 *   2.3.0 - Retrait boutons "Acomba" (mark-external individuel + bulk) de l'onglet "À facturer"
 *           (facturation désormais 100% dans l'app)
 *   2.2.0 - Retrait du bloc "Rapport Acomba" (PDF + CSV mensuel) de l'onglet Factures
 *           (remplacé par l'onglet "Rapports compta"). Fichiers AcombaReportExport.js
 *           et /api/invoices/report supprimés.
 *   2.1.0 - Ajout onglet "Rapports compta" (ventes + paiements, PDF + envoi au comptable)
 *   2.0.0 - Ajout onglet "État de compte" (StatementManager), statut "partiel",
 *           rond vert repensé (indicateur payé/partiel/dû → ouvre l'état de compte)
 *   1.9.0 - Recherche onglet "À facturer": texte (# BT/BL/client), plage de dates, type BT/BL (filtrage client-side, non persisté)
 *   1.8.0 - Recherche onglet "Factures": texte (# facture/BT/BL/client), plage de dates, type BT/BL (non persistés)
 *   1.7.0 - Enrichissement aperçu "À facturer": description, heures, transport, nb matériaux
 *   1.6.0 - Ajout bouton "Imprimer" sur factures (génère PDF + marque envoyée, sans email)
 *   1.5.0 - Fix: handleCreateInvoice utilise endpoint individuel pour récupérer matériaux + client complet (transport_fee, hourly_rate)
 *   1.4.0 - Ajout ReferenceLink sur N° BT/BL (Phase E — Numéros cliquables)
 *   1.3.0 - Ajout Rapport Acomba (PDF + CSV) + sélecteur de mois (Phase C)
 *   1.2.0 - Ajout "Marquer facturé (Acomba)" individuel + bulk
 *   1.1.0 - Ajout bouton Télécharger PDF (Supabase Storage)
 *   1.0.0 - Version initiale (Phase B Facturation MVP)
 */

'use client';

import { useState, useEffect, useCallback, useMemo } from 'react';
import { Receipt, FileText, Truck, DollarSign, RefreshCw, CheckCircle, Send, Clock, Download, Printer, Package, Search, X, Wallet, BarChart3, Hourglass } from 'lucide-react';
import InvoiceEditor from './InvoiceEditor';
import EmailDeliveryStatus from '../email/EmailDeliveryStatus';
import EmailStatusBadge from '../email/EmailStatusBadge';
import { useEmailSendStatuses } from '../email/useEmailSendStatuses';
import Toast from '../Toast';
import StatementManager from './StatementManager';
import AccountingReports from './AccountingReports';
import AgingReport from './AgingReport';
import InvoicePaymentsModal, { paymentSummary } from './InvoicePaymentsModal';
import { ReferenceLink } from '../SplitView';
import { rowClick, ROW_CLICK_CLASS } from '../../lib/utils/rowClick';

export default function InvoiceManager() {
  const [activeTab, setActiveTab] = useState('to_invoice');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [success, setSuccess] = useState(null);

  // "À facturer" data
  const [uninvoicedBT, setUninvoicedBT] = useState([]);
  const [uninvoicedBL, setUninvoicedBL] = useState([]);

  // "Factures" data
  const [invoices, setInvoices] = useState([]);
  const [invoiceFilter, setInvoiceFilter] = useState('all');
  const [invoicePagination, setInvoicePagination] = useState(null);

  // Recherche/filtres "Factures" (NON persistés: réinitialisés au démontage de l'onglet)
  const [searchInput, setSearchInput] = useState(''); // texte brut (# facture, # BT/BL, client)
  const [searchTerm, setSearchTerm] = useState('');    // texte appliqué (debounce)
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [sourceTypeFilter, setSourceTypeFilter] = useState('all'); // all | work_order | delivery_note

  // Recherche/filtres "À facturer" (filtrage client-side, NON persistés)
  const [tiSearch, setTiSearch] = useState('');        // texte brut (# BT/BL, client)
  const [tiDateFrom, setTiDateFrom] = useState('');
  const [tiDateTo, setTiDateTo] = useState('');
  const [tiTypeFilter, setTiTypeFilter] = useState('all'); // all | bt | bl

  // Debounce du champ de recherche (400ms) pour éviter une requête par frappe
  useEffect(() => {
    const timer = setTimeout(() => setSearchTerm(searchInput.trim()), 400);
    return () => clearTimeout(timer);
  }, [searchInput]);

  // Invoice editor
  const [showEditor, setShowEditor] = useState(false);
  const [editorSource, setEditorSource] = useState(null);
  const [editingInvoice, setEditingInvoice] = useState(null);

  // Actions loading state
  const [actionLoading, setActionLoading] = useState({});

  // État de compte: ouverture auto d'un client (depuis l'indicateur de facture)
  const [autoOpenClientId, setAutoOpenClientId] = useState(null);

  // Fenêtre « Paiements » d'une facture (onglet Factures)
  const [paymentsInvoice, setPaymentsInvoice] = useState(null);

  // Ouvrir l'état de compte d'un client (depuis le rond de statut d'une facture)
  const openClientStatement = (clientId) => {
    if (!clientId) return;
    setAutoOpenClientId(clientId);
    setActiveTab('statements');
  };

  // Settings
  const [settings, setSettings] = useState(null);

  // Suivi de livraison du dernier courriel envoyé depuis cet écran (Envoyer / Renvoyer / éditeur)
  const [lastEmailSend, setLastEmailSend] = useState(null);
  const invoiceIds = useMemo(() => invoices.map(i => i.id), [invoices]);
  const { byDocument: invoiceSends, reload: reloadInvoiceSends } = useEmailSendStatuses('invoice', invoiceIds, { enabled: activeTab === 'invoices' });

  // Messages succès/erreur: affichés en toast flottant (fermeture auto gérée par <Toast>)
  const clearSuccess = useCallback(() => setSuccess(null), []);
  const clearError = useCallback(() => setError(null), []);

  // Load settings
  useEffect(() => {
    fetch('/api/settings')
      .then(r => r.json())
      .then(result => {
        if (result.success) setSettings(result.data);
      })
      .catch(err => console.error('Erreur chargement settings:', err));
  }, []);

  // Load data
  const fetchData = useCallback(async () => {
    // Les onglets "État de compte" et "Rapports compta" gèrent leur propre chargement
    if (activeTab === 'statements' || activeTab === 'reports' || activeTab === 'aging') {
      setLoading(false);
      return;
    }

    setLoading(true);
    setError(null);

    try {
      if (activeTab === 'to_invoice') {
        // Auto-réparation: une facture créée pendant un raté de la base peut avoir laissé
        // le BT/BL sans invoice_id (donc encore listé ici). Best-effort, silencieux si rien.
        try {
          const relink = await fetch('/api/invoices/relink', { method: 'POST' });
          const rj = relink.ok ? await relink.json() : null;
          if (rj?.success && rj.count > 0) {
            setSuccess(`Lien(s) facture réparé(s): ${rj.repaired.map(r => `${r.source_number} → ${r.invoice_number}`).join(', ')}`);
          }
        } catch (relinkErr) {
          console.warn('Réparation des liens facture ignorée:', relinkErr);
        }

        // Charger les BT et BL signés/complétés sans facture
        const [btRes, blRes] = await Promise.all([
          fetch('/api/work-orders?limit=10000'),
          fetch('/api/delivery-notes?limit=10000'),
        ]);

        const failed = [];

        if (btRes.ok) {
          const data = await btRes.json();
          const items = data.data || data || [];
          // Filtrer: signés/complétés/envoyés ET pas encore facturés
          const uninvoiced = items.filter(wo =>
            ['signed', 'completed', 'sent'].includes(wo.status) && !wo.invoice_id
          );
          setUninvoicedBT(uninvoiced);
        } else {
          failed.push('BT');
        }

        if (blRes.ok) {
          const data = await blRes.json();
          const items = data.data || data || [];
          const uninvoiced = items.filter(bl =>
            ['signed', 'sent'].includes(bl.status) && !bl.invoice_id
          );
          setUninvoicedBL(uninvoiced);
        } else {
          failed.push('BL');
        }

        // Une liste vide à cause d'un 500 n'est PAS « rien à facturer »: le dire
        // clairement (base de données lente/indisponible) et garder ce qui est affiché.
        if (failed.length > 0) {
          setError(`La base de données n'a pas répondu pour les ${failed.join(' et ')} (erreur serveur). La liste « À facturer » peut être incomplète — attendez que le voyant BD soit vert, puis « Actualiser ».`);
        }
      } else {
        // Charger les factures
        const params = new URLSearchParams();
        params.set('limit', '100');
        params.set('with_payments', '1');
        if (invoiceFilter !== 'all') {
          params.set('status', invoiceFilter);
        }
        if (searchTerm) {
          params.set('search', searchTerm);
        }
        if (sourceTypeFilter !== 'all') {
          params.set('source_type', sourceTypeFilter);
        }
        if (dateFrom) {
          params.set('date_from', dateFrom);
        }
        if (dateTo) {
          params.set('date_to', dateTo);
        }

        const res = await fetch(`/api/invoices?${params.toString()}`);
        const data = res.ok ? await res.json() : null;
        if (data?.success) {
          setInvoices(data.data || []);
          setInvoicePagination(data.pagination);
        } else {
          setError(`La base de données n'a pas répondu (erreur serveur). La liste des factures affichée peut être périmée — attendez que le voyant BD soit vert, puis « Actualiser ».`);
        }
      }
    } catch (err) {
      console.error('Erreur fetch:', err);
      setError('Erreur de connexion au serveur');
    } finally {
      setLoading(false);
    }
  }, [activeTab, invoiceFilter, searchTerm, sourceTypeFilter, dateFrom, dateTo]);

  useEffect(() => {
    fetchData();
  }, [fetchData]);

  // Créer facture — ouvrir l'éditeur avec les données pré-remplies
  const handleCreateInvoice = async (item, type) => {
    try {
      // Récupérer le document source complet via l'endpoint individuel
      // (inclut materials + client complet avec transport_fee, hourly_rate_regular, etc.)
      const endpoint = type === 'bt'
        ? `/api/work-orders/${item.id}`
        : `/api/delivery-notes/${item.id}`;

      const res = await fetch(endpoint);
      let sourceData = item;

      if (res.ok) {
        const result = await res.json();
        if (result.success && result.data) {
          sourceData = result.data;
        }
      }

      setEditorSource({
        type,
        data: sourceData,
        settings,
      });
      setEditingInvoice(null);
      setShowEditor(true);
    } catch (err) {
      setError('Erreur chargement des détails');
    }
  };

  // Voir une facture existante
  const handleViewInvoice = async (invoice) => {
    try {
      const res = await fetch(`/api/invoices/${invoice.id}`);
      if (res.ok) {
        const data = await res.json();
        if (data.success) {
          setEditingInvoice(data.data);
          setEditorSource(null);
          setShowEditor(true);
        }
      }
    } catch (err) {
      setError('Erreur chargement facture');
    }
  };

  // Fermer l'éditeur
  // info.message (optionnel): toast personnalisé, ex. déduction « Varia » (aucune facture créée)
  const handleEditorClose = (saved, info) => {
    setShowEditor(false);
    setEditorSource(null);
    setEditingInvoice(null);
    if (saved) {
      fetchData();
      setSuccess(info?.message || 'Facture sauvegardée avec succès');
      if (info?.emailSend?.resend_id || info?.emailSend?.journal_warning) {
        setLastEmailSend({ ...info.emailSend, at: Date.now() });
        setActiveTab('invoices');
      }
    }
  };


  // Imprimer (générer PDF sans email, marquer envoyée)
  const handlePrintInvoice = async (invoice) => {
    setActionLoading(prev => ({ ...prev, [`print-${invoice.id}`]: true }));
    try {
      const res = await fetch(`/api/invoices/${invoice.id}/send-email`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ print_only: true }),
      });
      const data = await res.json();
      if (data.success) {
        if (data.pdf_url) {
          window.open(data.pdf_url, '_blank');
        }
        if (data.status_updated === false && data.warning) setError(data.warning);
        else setSuccess(data.message || 'PDF généré');
        fetchData();
      } else {
        setError(data.error || 'Erreur génération PDF');
      }
    } catch (err) {
      setError('Erreur connexion');
    } finally {
      setActionLoading(prev => {
        const n = { ...prev };
        delete n[`print-${invoice.id}`];
        return n;
      });
    }
  };

  // Renvoyer par email
  const handleResend = async (invoice) => {
    if (!confirm(`Renvoyer la facture ${invoice.invoice_number} par email?`)) return;

    setActionLoading(prev => ({ ...prev, [`send-${invoice.id}`]: true }));
    try {
      const res = await fetch(`/api/invoices/${invoice.id}/send-email`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({}),
      });
      const data = await res.json();
      if (data.success) {
        // Courriel parti mais statut non enregistré (base lente): avertir, ne pas renvoyer
        if (data.status_updated === false && data.warning) setError(data.warning);
        else setSuccess(data.message || 'Facture envoyée');
        // Suivi de livraison (3 min): accepté par le serveur du destinataire → rejeté si Resend change d'avis
        setLastEmailSend({
          ...(data.email_send || {}),
          recipients: Array.isArray(data.sentTo) ? data.sentTo.join(', ') : (data.sentTo || ''),
          document_label: data.email_send?.document_label || `Facture ${invoice.invoice_number}`,
          at: Date.now(),
        });
        fetchData();
      } else {
        setError(data.error || 'Erreur envoi');
      }
    } catch (err) {
      setError('Erreur connexion');
    } finally {
      setActionLoading(prev => {
        const n = { ...prev };
        delete n[`send-${invoice.id}`];
        return n;
      });
    }
  };

  // Supprimer (brouillon seulement)
  const handleDelete = async (invoice) => {
    if (!confirm(`Supprimer la facture ${invoice.invoice_number}?\n\nCette action est irréversible.`)) return;

    setActionLoading(prev => ({ ...prev, [`del-${invoice.id}`]: true }));
    try {
      const res = await fetch(`/api/invoices/${invoice.id}`, { method: 'DELETE' });
      const data = await res.json();
      if (data.success) {
        setSuccess(data.message || 'Facture supprimée');
        fetchData();
      } else {
        setError(data.error || 'Erreur suppression');
      }
    } catch (err) {
      setError('Erreur connexion');
    } finally {
      setActionLoading(prev => {
        const n = { ...prev };
        delete n[`del-${invoice.id}`];
        return n;
      });
    }
  };

  // Réinitialiser tous les filtres de recherche des factures
  const resetInvoiceFilters = () => {
    setSearchInput('');
    setSearchTerm('');
    setDateFrom('');
    setDateTo('');
    setSourceTypeFilter('all');
    setInvoiceFilter('all');
  };

  const hasActiveSearchFilters =
    !!searchInput || !!dateFrom || !!dateTo || sourceTypeFilter !== 'all' || invoiceFilter !== 'all';

  // Réinitialiser les filtres de l'onglet "À facturer"
  const resetToInvoiceFilters = () => {
    setTiSearch('');
    setTiDateFrom('');
    setTiDateTo('');
    setTiTypeFilter('all');
  };

  const hasActiveToInvoiceFilters =
    !!tiSearch || !!tiDateFrom || !!tiDateTo || tiTypeFilter !== 'all';

  const formatDate = (dateStr) => {
    if (!dateStr) return '-';
    const [year, month, day] = dateStr.split('-');
    const months = ['', 'jan.', 'fév.', 'mars', 'avr.', 'mai', 'juin', 'juil.', 'août', 'sept.', 'oct.', 'nov.', 'déc.'];
    return `${parseInt(day)} ${months[parseInt(month)]} ${year}`;
  };

  const formatCurrency = (amount) => {
    return new Intl.NumberFormat('fr-CA', { style: 'currency', currency: 'CAD' }).format(amount || 0);
  };

  const getStatusBadge = (status) => {
    const badges = {
      draft: { label: 'Brouillon', color: 'bg-gray-100 text-gray-800 dark:bg-gray-700 dark:text-gray-200' },
      sent: { label: 'Envoyée', color: 'bg-blue-100 text-blue-800 dark:bg-blue-900/40 dark:text-blue-300' },
      partial: { label: 'Partielle', color: 'bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-300' },
      paid: { label: 'Payée', color: 'bg-green-100 text-green-800 dark:bg-green-900/40 dark:text-green-300' },
    };
    const badge = badges[status] || badges.draft;
    return (
      <span className={`inline-flex px-2 py-0.5 text-xs font-semibold rounded-full ${badge.color}`}>
        {badge.label}
      </span>
    );
  };

  // Indicateur de paiement cliquable: vert (payée) / ambre (partielle) / gris (due).
  // Un clic ouvre l'état de compte du client (gestion des paiements).
  const renderPaymentIndicator = (invoice, full = false) => {
    const status = invoice.status;
    const cfg = status === 'paid'
      ? { cls: 'bg-green-100 dark:bg-green-900/30 text-green-600 dark:text-green-400 hover:bg-green-200 dark:hover:bg-green-900/50', title: 'Payée — voir l\'état de compte', label: 'Payée' }
      : status === 'partial'
        ? { cls: 'bg-amber-100 dark:bg-amber-900/30 text-amber-600 dark:text-amber-400 hover:bg-amber-200 dark:hover:bg-amber-900/50', title: 'Partiellement payée — voir l\'état de compte', label: 'Partielle' }
        : { cls: 'bg-gray-100 dark:bg-gray-700 text-gray-400 dark:text-gray-500 hover:bg-gray-200 dark:hover:bg-gray-600', title: 'Non payée — voir l\'état de compte', label: 'État de compte' };
    return (
      <button
        onClick={() => openClientStatement(invoice.client_id)}
        className={`${cfg.cls} transition-colors ${full ? 'flex-1 py-1.5 rounded text-xs font-medium flex items-center justify-center gap-1' : 'p-2 rounded-lg'}`}
        title={cfg.title}
      >
        <CheckCircle className="w-4 h-4" />
        {full && cfg.label}
      </button>
    );
  };

  // Pastille « Payée le … · Chèque #… » (payée) / « Reçu x $ le … » (partielle):
  // ouvre la fenêtre « Paiements » de la facture (détail complet + autres factures réglées
  // par le même paiement). Rien pour une facture due ou en brouillon.
  const renderPaymentChip = (invoice, className = '') => {
    if (invoice.status !== 'paid' && invoice.status !== 'partial') return null;
    const pays = invoice.payments || [];
    const last = pays[0] || null;
    const isPaid = invoice.status === 'paid';
    let text;
    if (last) {
      const received = pays.reduce((s, p) => s + (Number(p.amount) || 0) + (Number(p.discount_applied) || 0), 0);
      text = isPaid
        ? `Payée le ${paymentSummary(last)}`
        : `Reçu ${formatCurrency(received)} le ${paymentSummary(last)}`;
      if (pays.length > 1) text += ` (+${pays.length - 1})`;
    } else {
      text = isPaid ? 'Payée — détail du paiement' : 'Partielle — détail';
    }
    return (
      <button
        type="button"
        onClick={() => setPaymentsInvoice(invoice)}
        className={`inline-flex items-center gap-1 max-w-full px-2 py-0.5 rounded-md text-[11px] leading-tight font-medium transition-colors ${
          isPaid
            ? 'bg-green-50 text-green-800 hover:bg-green-100 dark:bg-green-900/20 dark:text-green-300 dark:hover:bg-green-900/40'
            : 'bg-amber-50 text-amber-800 hover:bg-amber-100 dark:bg-amber-900/20 dark:text-amber-300 dark:hover:bg-amber-900/40'
        } ${className}`}
        title="Voir les paiements de cette facture"
      >
        <Wallet className="w-3 h-3 flex-shrink-0" />
        <span className="truncate">{text}</span>
      </button>
    );
  };

  // Helper: déterminer le type SplitView à partir du source_type ou du préfixe du numéro
  const getRefLinkProps = (sourceNumber, sourceType) => {
    if (sourceType === 'work_order' || (sourceNumber && sourceNumber.startsWith('BT-'))) {
      return { type: 'work-order', variant: 'green', data: { btNumber: sourceNumber } };
    }
    if (sourceType === 'delivery_note' || (sourceNumber && sourceNumber.startsWith('BL-'))) {
      return { type: 'delivery-note', variant: 'orange', data: { blNumber: sourceNumber } };
    }
    return null;
  };

  // Combiner et trier les items à facturer
  const toInvoiceItems = [
    ...uninvoicedBT.map(bt => ({
      ...bt,
      _type: 'bt',
      _number: bt.bt_number,
      _date: bt.work_date,
      _clientName: bt.client?.name || 'Client inconnu',
      _description: bt.work_description || '',
      _totalHours: bt.total_hours || 0,
      _hasTransport: bt.time_entries?.some(e => e.include_transport_fee) || false,
      _materialCount: bt.materials?.length || 0,
    })),
    ...uninvoicedBL.map(bl => ({
      ...bl,
      _type: 'bl',
      _number: bl.bl_number,
      _date: bl.delivery_date,
      _clientName: bl.client?.name || bl.client_name || 'Client inconnu',
      _description: bl.delivery_description || '',
      _totalHours: 0,
      _hasTransport: false,
      _materialCount: bl.materials?.length || 0,
    })),
  ].sort((a, b) => (b._date || '').localeCompare(a._date || ''));

  // Application des filtres de recherche "À facturer" (client-side)
  const filteredToInvoiceItems = toInvoiceItems.filter(item => {
    if (tiTypeFilter !== 'all' && item._type !== tiTypeFilter) return false;
    if (tiDateFrom && (item._date || '') < tiDateFrom) return false;
    if (tiDateTo && (item._date || '') > tiDateTo) return false;
    if (tiSearch) {
      const q = tiSearch.trim().toLowerCase();
      const haystack = `${item._number || ''} ${item._clientName || ''}`.toLowerCase();
      if (!haystack.includes(q)) return false;
    }
    return true;
  });

  return (
    <div className="min-h-screen bg-gradient-to-br from-teal-50 via-blue-50 to-indigo-100 dark:from-gray-950 dark:via-gray-900 dark:to-gray-950">
      <div className="container 2xl:max-w-none mx-auto px-4 py-8">

        {/* Header */}
        <div className="bg-gradient-to-r from-emerald-600 via-emerald-500 to-teal-500 dark:from-emerald-700 dark:via-emerald-600 dark:to-teal-600 rounded-2xl shadow-xl dark:shadow-gray-950/50 p-4 sm:p-5 mb-6">
          <div className="flex flex-col sm:flex-row sm:justify-between sm:items-center gap-3">
            <div className="flex items-center gap-3">
              <Receipt className="w-7 h-7 text-white" />
              <h1 className="text-2xl sm:text-3xl font-bold text-white">Facturation</h1>
            </div>
            <button
              onClick={fetchData}
              disabled={loading}
              className="bg-white text-emerald-600 px-4 py-2 rounded-lg hover:bg-emerald-50 transition-all duration-200 flex items-center font-semibold shadow-lg text-sm whitespace-nowrap disabled:opacity-50"
            >
              <RefreshCw className={`mr-1 w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
              Actualiser
            </button>
          </div>

          {/* Résumé */}
          <div className="flex items-center gap-4 mt-3 text-sm text-white/90 flex-wrap">
            <span className="font-semibold text-white">
              {toInvoiceItems.length} à facturer
            </span>
            <span className="text-white/40">|</span>
            <span>{invoices.filter(i => i.status === 'sent' || i.status === 'partial').length} en attente</span>
            <span className="text-white/40">|</span>
            <span>{invoices.filter(i => i.status === 'paid').length} payées</span>
          </div>
        </div>

        {/* Messages: toasts flottants (n'occupent aucune place dans la page → la liste ne bouge pas) */}
        <Toast message={success} type="success" onClose={clearSuccess} />
        <Toast message={error} type="error" onClose={clearError} />

        {/* Suivi de livraison du dernier courriel (reste affiché, surveille un rejet tardif 3 min) */}
        {lastEmailSend && (
          <div className="mb-4 flex items-start gap-2">
            <EmailDeliveryStatus
              key={lastEmailSend.resend_id || lastEmailSend.at}
              resendId={lastEmailSend.resend_id}
              recipients={lastEmailSend.recipients}
              documentLabel={lastEmailSend.document_label}
              journalWarning={lastEmailSend.journal_warning}
              onStatus={() => reloadInvoiceSends()}
              className="flex-1"
            />
            <button
              type="button"
              onClick={() => setLastEmailSend(null)}
              className="min-h-[44px] min-w-[44px] px-2 rounded-lg text-gray-500 hover:bg-gray-100 dark:hover:bg-gray-800"
              title="Masquer le suivi"
              aria-label="Masquer le suivi"
            >
              ×
            </button>
          </div>
        )}

        {/* Onglets — flex-wrap: sur cellulaire les 4 onglets passent sur 2 lignes au lieu de
            déborder de la carte (v2.9.1); 44 px tactile */}
        <div className="flex flex-wrap gap-2 mb-4">
          <button
            onClick={() => setActiveTab('to_invoice')}
            className={`min-h-[44px] px-4 py-2.5 rounded-lg font-medium text-sm transition-all flex items-center gap-2 ${
              activeTab === 'to_invoice'
                ? 'bg-gradient-to-r from-emerald-500 to-teal-600 text-white shadow-md'
                : 'bg-white dark:bg-gray-800 text-gray-700 dark:text-gray-200 border border-gray-300 dark:border-gray-600 hover:bg-gray-50 dark:hover:bg-gray-700'
            }`}
          >
            <Clock className="w-4 h-4" />
            À facturer
            {toInvoiceItems.length > 0 && (
              <span className={`ml-1 px-1.5 py-0.5 text-xs rounded-full ${
                activeTab === 'to_invoice'
                  ? 'bg-white/20 text-white'
                  : 'bg-red-100 text-red-700 dark:bg-red-900/40 dark:text-red-300'
              }`}>
                {toInvoiceItems.length}
              </span>
            )}
          </button>
          <button
            onClick={() => setActiveTab('invoices')}
            className={`min-h-[44px] px-4 py-2.5 rounded-lg font-medium text-sm transition-all flex items-center gap-2 ${
              activeTab === 'invoices'
                ? 'bg-gradient-to-r from-emerald-500 to-teal-600 text-white shadow-md'
                : 'bg-white dark:bg-gray-800 text-gray-700 dark:text-gray-200 border border-gray-300 dark:border-gray-600 hover:bg-gray-50 dark:hover:bg-gray-700'
            }`}
          >
            <Receipt className="w-4 h-4" />
            Factures
          </button>
          <button
            onClick={() => setActiveTab('statements')}
            className={`min-h-[44px] px-4 py-2.5 rounded-lg font-medium text-sm transition-all flex items-center gap-2 ${
              activeTab === 'statements'
                ? 'bg-gradient-to-r from-emerald-500 to-teal-600 text-white shadow-md'
                : 'bg-white dark:bg-gray-800 text-gray-700 dark:text-gray-200 border border-gray-300 dark:border-gray-600 hover:bg-gray-50 dark:hover:bg-gray-700'
            }`}
          >
            <Wallet className="w-4 h-4" />
            État de compte
          </button>
          <button
            onClick={() => setActiveTab('reports')}
            className={`min-h-[44px] px-4 py-2.5 rounded-lg font-medium text-sm transition-all flex items-center gap-2 ${
              activeTab === 'reports'
                ? 'bg-gradient-to-r from-emerald-500 to-teal-600 text-white shadow-md'
                : 'bg-white dark:bg-gray-800 text-gray-700 dark:text-gray-200 border border-gray-300 dark:border-gray-600 hover:bg-gray-50 dark:hover:bg-gray-700'
            }`}
          >
            <BarChart3 className="w-4 h-4" />
            Rapports compta
          </button>
          <button
            onClick={() => setActiveTab('aging')}
            className={`min-h-[44px] px-4 py-2.5 rounded-lg font-medium text-sm transition-all flex items-center gap-2 ${
              activeTab === 'aging'
                ? 'bg-gradient-to-r from-emerald-500 to-teal-600 text-white shadow-md'
                : 'bg-white dark:bg-gray-800 text-gray-700 dark:text-gray-200 border border-gray-300 dark:border-gray-600 hover:bg-gray-50 dark:hover:bg-gray-700'
            }`}
          >
            <Hourglass className="w-4 h-4" />
            Âge des comptes
          </button>
        </div>

        {/* Contenu */}
        <div className="bg-white/70 dark:bg-gray-800/70 backdrop-blur-sm rounded-xl shadow-lg dark:shadow-gray-950/50 border border-white/50 dark:border-gray-700/50 overflow-hidden">

          {activeTab === 'statements' ? (
            /* ===== ONGLET "ÉTAT DE COMPTE" ===== */
            <StatementManager
              autoOpenClientId={autoOpenClientId}
              onAutoOpenConsumed={() => setAutoOpenClientId(null)}
            />
          ) : activeTab === 'reports' ? (
            /* ===== ONGLET "RAPPORTS COMPTA" ===== */
            <AccountingReports settings={settings} />
          ) : activeTab === 'aging' ? (
            /* ===== ONGLET "ÂGE DES COMPTES" ===== */
            <AgingReport />
          ) : activeTab === 'to_invoice' ? (
            /* ===== ONGLET "À FACTURER" ===== */
            loading ? (
              <div className="p-8 text-center">
                <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-emerald-600 mx-auto"></div>
                <p className="mt-3 text-gray-600 dark:text-gray-400">Chargement...</p>
              </div>
            ) : toInvoiceItems.length === 0 ? (
              <div className="p-8 text-center">
                <CheckCircle className="w-12 h-12 text-green-400 mx-auto mb-3" />
                <p className="text-gray-600 dark:text-gray-400 text-lg">Tout est facturé!</p>
                <p className="text-gray-500 dark:text-gray-500 text-sm mt-1">
                  Aucun BT ou BL en attente de facturation.
                </p>
              </div>
            ) : (
              <>
                {/* Recherche / filtres "À facturer" */}
                <div className="p-4 border-b dark:border-gray-700 space-y-3">
                  {/* Ligne 0: Recherche (texte + dates) */}
                  <div className="flex flex-col sm:flex-row flex-wrap gap-2 sm:items-center">
                    <div className="relative flex-1 min-w-[200px]">
                      <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400 pointer-events-none" />
                      <input
                        type="text"
                        value={tiSearch}
                        onChange={(e) => setTiSearch(e.target.value)}
                        onFocus={(e) => e.target.select()}
                        placeholder="Rechercher: # BT/BL, client..."
                        autoCorrect="off"
                        autoCapitalize="off"
                        spellCheck={false}
                        className="w-full min-h-[44px] sm:min-h-0 pl-9 pr-9 py-2 rounded-lg border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-800 text-gray-900 dark:text-gray-100 text-sm focus:ring-2 focus:ring-emerald-500 focus:border-emerald-500"
                      />
                      {tiSearch && (
                        <button
                          onClick={() => setTiSearch('')}
                          className="absolute right-2 top-1/2 -translate-y-1/2 p-1 rounded-full text-gray-400 hover:text-gray-600 dark:hover:text-gray-200 hover:bg-gray-100 dark:hover:bg-gray-700"
                          title="Effacer"
                        >
                          <X className="w-4 h-4" />
                        </button>
                      )}
                    </div>

                    <div className="flex items-center gap-1.5 w-full sm:w-auto min-w-0">
                      <span className="text-sm font-medium text-gray-700 dark:text-gray-300">Du</span>
                      <input
                        type="date"
                        value={tiDateFrom}
                        onChange={(e) => setTiDateFrom(e.target.value)}
                        className="flex-1 sm:flex-none min-w-0 min-h-[44px] sm:min-h-0 px-2 py-2 rounded-lg border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-800 text-gray-900 dark:text-gray-100 text-sm focus:ring-2 focus:ring-emerald-500 focus:border-emerald-500"
                      />
                      <span className="text-sm font-medium text-gray-700 dark:text-gray-300">au</span>
                      <input
                        type="date"
                        value={tiDateTo}
                        onChange={(e) => setTiDateTo(e.target.value)}
                        className="flex-1 sm:flex-none min-w-0 min-h-[44px] sm:min-h-0 px-2 py-2 rounded-lg border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-800 text-gray-900 dark:text-gray-100 text-sm focus:ring-2 focus:ring-emerald-500 focus:border-emerald-500"
                      />
                    </div>

                    {hasActiveToInvoiceFilters && (
                      <button
                        onClick={resetToInvoiceFilters}
                        className="w-full sm:w-auto justify-center min-h-[44px] sm:min-h-0 px-3 py-2 rounded-lg text-xs font-medium bg-gray-100 dark:bg-gray-700 text-gray-700 dark:text-gray-200 hover:bg-gray-200 dark:hover:bg-gray-600 transition-colors inline-flex items-center gap-1.5 whitespace-nowrap"
                        title="Réinitialiser les filtres"
                      >
                        <X className="w-3.5 h-3.5" />
                        Réinitialiser
                      </button>
                    )}
                  </div>

                  {/* Ligne 1: Type (BT / BL) */}
                  <div className="flex flex-wrap gap-2 items-center">
                    <span className="text-sm font-medium text-gray-700 dark:text-gray-300 mr-2">Type:</span>
                    {[
                      { value: 'all', label: 'Tous', Icon: Receipt },
                      { value: 'bt', label: 'BT', Icon: FileText },
                      { value: 'bl', label: 'BL', Icon: Truck },
                    ].map(f => (
                      <button
                        key={f.value}
                        onClick={() => setTiTypeFilter(f.value)}
                        className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-all inline-flex items-center gap-1.5 ${
                          tiTypeFilter === f.value
                            ? 'bg-emerald-600 text-white shadow-sm'
                            : 'bg-gray-100 dark:bg-gray-700 text-gray-700 dark:text-gray-200 hover:bg-gray-200 dark:hover:bg-gray-600'
                        }`}
                      >
                        <f.Icon className="w-3.5 h-3.5" />
                        {f.label}
                      </button>
                    ))}
                    <span className="text-xs text-gray-500 dark:text-gray-400 ml-auto">
                      {filteredToInvoiceItems.length} / {toInvoiceItems.length}
                    </span>
                  </div>
                </div>

                {filteredToInvoiceItems.length === 0 ? (
                  <div className="p-8 text-center">
                    <Search className="w-10 h-10 text-gray-300 dark:text-gray-600 mx-auto mb-3" />
                    <p className="text-gray-600 dark:text-gray-400">Aucun BT/BL ne correspond à votre recherche</p>
                    <button
                      onClick={resetToInvoiceFilters}
                      className="mt-3 px-3 py-1.5 rounded-lg text-xs font-medium bg-gray-100 dark:bg-gray-700 text-gray-700 dark:text-gray-200 hover:bg-gray-200 dark:hover:bg-gray-600 transition-colors inline-flex items-center gap-1.5"
                    >
                      <X className="w-3.5 h-3.5" />
                      Réinitialiser les filtres
                    </button>
                  </div>
                ) : (
                <>
                {/* Mobile */}
                <div className="lg:hidden">
                  {filteredToInvoiceItems.map(item => (
                    <div
                      key={`${item._type}-${item.id}`}
                      onClick={rowClick(() => handleCreateInvoice(item, item._type))}
                      className={`p-3 border-b dark:border-b-gray-700 last:border-b-0 active:bg-emerald-50 dark:active:bg-emerald-900/10 ${ROW_CLICK_CLASS}`}
                    >
                      <div className="flex items-center justify-between mb-2">
                        <span className="flex items-center gap-1">
                          {item._type === 'bt' ? <FileText className="inline w-3.5 h-3.5 text-teal-600" /> : <Truck className="inline w-3.5 h-3.5 text-orange-600" />}
                          <ReferenceLink
                            type={item._type === 'bt' ? 'work-order' : 'delivery-note'}
                            label={item._number}
                            data={item._type === 'bt' ? { btNumber: item._number } : { blNumber: item._number }}
                            variant={item._type === 'bt' ? 'green' : 'orange'}
                          />
                        </span>
                        <div className="flex gap-1.5">
                          <button
                            onClick={() => handleCreateInvoice(item, item._type)}
                            className="bg-emerald-600 text-white px-3 py-1.5 rounded-lg text-xs font-medium hover:bg-emerald-700 transition-colors flex items-center gap-1"
                          >
                            <DollarSign className="w-3.5 h-3.5" />
                            Facturer
                          </button>
                        </div>
                      </div>
                      <div className="text-sm text-gray-700 dark:text-gray-300 font-medium">{item._clientName}</div>
                      <div className="text-xs text-gray-500 dark:text-gray-400 mt-1">{formatDate(item._date)}</div>
                      {item._description && (
                        <div className="text-xs text-gray-500 dark:text-gray-400 mt-1 truncate max-w-[280px]">{item._description}</div>
                      )}
                      <div className="flex items-center gap-3 mt-1.5 text-xs text-gray-500 dark:text-gray-400">
                        {item._type === 'bt' && item._totalHours > 0 && (
                          <span className="flex items-center gap-1">
                            <Clock className="w-3 h-3" />
                            {item._totalHours}h
                          </span>
                        )}
                        {item._hasTransport && (
                          <span className="flex items-center gap-1">
                            <Truck className="w-3 h-3" />
                            Transport
                          </span>
                        )}
                        {item._materialCount > 0 && (
                          <span className="flex items-center gap-1">
                            <Package className="w-3 h-3" />
                            {item._materialCount} article{item._materialCount > 1 ? 's' : ''}
                          </span>
                        )}
                      </div>
                    </div>
                  ))}
                </div>

                {/* Desktop */}
                <div className="hidden lg:block overflow-x-auto">
                  <table className="w-full">
                    <thead className="bg-gradient-to-r from-gray-50 to-emerald-50 dark:from-gray-800 dark:to-gray-800">
                      <tr>
                        <th className="px-4 py-4 text-left text-sm font-semibold text-gray-700 dark:text-gray-300">Type</th>
                        <th className="px-4 py-4 text-left text-sm font-semibold text-gray-700 dark:text-gray-300">N°</th>
                        <th className="px-4 py-4 text-left text-sm font-semibold text-gray-700 dark:text-gray-300">Date</th>
                        <th className="px-4 py-4 text-left text-sm font-semibold text-gray-700 dark:text-gray-300">Client</th>
                        <th className="px-4 py-4 text-left text-sm font-semibold text-gray-700 dark:text-gray-300">Détails</th>
                        <th className="px-4 py-4 text-right text-sm font-semibold text-gray-700 dark:text-gray-300">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-gray-200 dark:divide-gray-700">
                      {filteredToInvoiceItems.map((item, index) => (
                        <tr key={`${item._type}-${item.id}`}
                          onClick={rowClick(() => handleCreateInvoice(item, item._type))}
                          className={`${ROW_CLICK_CLASS} hover:bg-emerald-50 dark:hover:bg-emerald-900/10 transition-colors ${
                            index % 2 === 0 ? 'bg-white/50 dark:bg-gray-800/50' : 'bg-gray-50/50 dark:bg-gray-900/30'
                          }`}
                        >
                          <td className="px-4 py-3">
                            <span className={`inline-flex items-center gap-1 px-2 py-1 rounded text-xs font-semibold ${
                              item._type === 'bt'
                                ? 'bg-teal-100 text-teal-700 dark:bg-teal-900/40 dark:text-teal-300'
                                : 'bg-orange-100 text-orange-700 dark:bg-orange-900/40 dark:text-orange-300'
                            }`}>
                              {item._type === 'bt' ? <FileText className="w-3 h-3" /> : <Truck className="w-3 h-3" />}
                              {item._type.toUpperCase()}
                            </span>
                          </td>
                          <td className="px-4 py-3">
                            <ReferenceLink
                              type={item._type === 'bt' ? 'work-order' : 'delivery-note'}
                              label={item._number}
                              data={item._type === 'bt' ? { btNumber: item._number } : { blNumber: item._number }}
                              variant={item._type === 'bt' ? 'green' : 'orange'}
                            />
                          </td>
                          <td className="px-4 py-3 text-sm text-gray-600 dark:text-gray-400">
                            {formatDate(item._date)}
                          </td>
                          <td className="px-4 py-3 text-sm text-gray-900 dark:text-gray-100 font-medium">
                            {item._clientName}
                          </td>
                          <td className="px-4 py-3">
                            {item._description && (
                              <div className="text-xs text-gray-500 dark:text-gray-400 truncate max-w-[250px]" title={item._description}>{item._description}</div>
                            )}
                            <div className="flex items-center gap-2 mt-0.5 text-xs text-gray-500 dark:text-gray-400">
                              {item._type === 'bt' && item._totalHours > 0 && (
                                <span className="flex items-center gap-0.5">
                                  <Clock className="w-3 h-3" />
                                  {item._totalHours}h
                                </span>
                              )}
                              {item._hasTransport && (
                                <span className="flex items-center gap-0.5">
                                  <Truck className="w-3 h-3" />
                                  Transp.
                                </span>
                              )}
                              {item._materialCount > 0 && (
                                <span className="flex items-center gap-0.5">
                                  <Package className="w-3 h-3" />
                                  {item._materialCount}
                                </span>
                              )}
                            </div>
                          </td>
                          <td className="px-4 py-3 text-right">
                            <div className="flex items-center justify-end gap-1.5">
                              <button
                                onClick={() => handleCreateInvoice(item, item._type)}
                                className="bg-emerald-600 text-white px-4 py-2 rounded-lg text-sm font-medium hover:bg-emerald-700 transition-colors inline-flex items-center gap-1.5"
                              >
                                <DollarSign className="w-4 h-4" />
                                Créer facture
                              </button>
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                </>
                )}
              </>
            )
          ) : (
            /* ===== ONGLET "FACTURES" ===== */
            <>
              {/* Filtres */}
              <div className="p-4 border-b dark:border-gray-700 space-y-3">
                {/* Ligne 0: Recherche (texte + dates + type) */}
                <div className="flex flex-col sm:flex-row flex-wrap gap-2 sm:items-center">
                  {/* Recherche texte: # facture, # BT/BL, client */}
                  <div className="relative flex-1 min-w-[200px]">
                    <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400 pointer-events-none" />
                    <input
                      type="text"
                      value={searchInput}
                      onChange={(e) => setSearchInput(e.target.value)}
                      onFocus={(e) => e.target.select()}
                      placeholder="Rechercher: # facture, # BT/BL, client..."
                      autoCorrect="off"
                      autoCapitalize="off"
                      spellCheck={false}
                      className="w-full min-h-[44px] sm:min-h-0 pl-9 pr-9 py-2 rounded-lg border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-800 text-gray-900 dark:text-gray-100 text-sm focus:ring-2 focus:ring-emerald-500 focus:border-emerald-500"
                    />
                    {searchInput && (
                      <button
                        onClick={() => setSearchInput('')}
                        className="absolute right-2 top-1/2 -translate-y-1/2 p-1 rounded-full text-gray-400 hover:text-gray-600 dark:hover:text-gray-200 hover:bg-gray-100 dark:hover:bg-gray-700"
                        title="Effacer"
                      >
                        <X className="w-4 h-4" />
                      </button>
                    )}
                  </div>

                  {/* Plage de dates */}
                  <div className="flex items-center gap-1.5 w-full sm:w-auto min-w-0">
                    <span className="text-sm font-medium text-gray-700 dark:text-gray-300">Du</span>
                    <input
                      type="date"
                      value={dateFrom}
                      onChange={(e) => setDateFrom(e.target.value)}
                      className="flex-1 sm:flex-none min-w-0 min-h-[44px] sm:min-h-0 px-2 py-2 rounded-lg border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-800 text-gray-900 dark:text-gray-100 text-sm focus:ring-2 focus:ring-emerald-500 focus:border-emerald-500"
                    />
                    <span className="text-sm font-medium text-gray-700 dark:text-gray-300">au</span>
                    <input
                      type="date"
                      value={dateTo}
                      onChange={(e) => setDateTo(e.target.value)}
                      className="flex-1 sm:flex-none min-w-0 min-h-[44px] sm:min-h-0 px-2 py-2 rounded-lg border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-800 text-gray-900 dark:text-gray-100 text-sm focus:ring-2 focus:ring-emerald-500 focus:border-emerald-500"
                    />
                  </div>

                  {hasActiveSearchFilters && (
                    <button
                      onClick={resetInvoiceFilters}
                      className="w-full sm:w-auto justify-center min-h-[44px] sm:min-h-0 px-3 py-2 rounded-lg text-xs font-medium bg-gray-100 dark:bg-gray-700 text-gray-700 dark:text-gray-200 hover:bg-gray-200 dark:hover:bg-gray-600 transition-colors inline-flex items-center gap-1.5 whitespace-nowrap"
                      title="Réinitialiser les filtres"
                    >
                      <X className="w-3.5 h-3.5" />
                      Réinitialiser
                    </button>
                  )}
                </div>

                {/* Ligne 0b: Type de source (BT / BL) */}
                <div className="flex flex-wrap gap-2 items-center">
                  <span className="text-sm font-medium text-gray-700 dark:text-gray-300 mr-2">Type:</span>
                  {[
                    { value: 'all', label: 'Tous', Icon: Receipt },
                    { value: 'work_order', label: 'BT', Icon: FileText },
                    { value: 'delivery_note', label: 'BL', Icon: Truck },
                  ].map(f => (
                    <button
                      key={f.value}
                      onClick={() => setSourceTypeFilter(f.value)}
                      className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-all inline-flex items-center gap-1.5 ${
                        sourceTypeFilter === f.value
                          ? 'bg-emerald-600 text-white shadow-sm'
                          : 'bg-gray-100 dark:bg-gray-700 text-gray-700 dark:text-gray-200 hover:bg-gray-200 dark:hover:bg-gray-600'
                      }`}
                    >
                      <f.Icon className="w-3.5 h-3.5" />
                      {f.label}
                    </button>
                  ))}
                </div>

                {/* Ligne 1: Filtres statut */}
                <div className="flex flex-wrap gap-2 items-center">
                  <span className="text-sm font-medium text-gray-700 dark:text-gray-300 mr-2">Statut:</span>
                  {[
                    { value: 'all', label: 'Toutes' },
                    { value: 'draft', label: 'Brouillons' },
                    { value: 'sent', label: 'Envoyées' },
                    { value: 'partial', label: 'Partielles' },
                    { value: 'paid', label: 'Payées' },
                  ].map(f => (
                    <button
                      key={f.value}
                      onClick={() => setInvoiceFilter(f.value)}
                      className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-all ${
                        invoiceFilter === f.value
                          ? 'bg-emerald-600 text-white shadow-sm'
                          : 'bg-gray-100 dark:bg-gray-700 text-gray-700 dark:text-gray-200 hover:bg-gray-200 dark:hover:bg-gray-600'
                      }`}
                    >
                      {f.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Le spinner ne remplace QUE la liste: la barre de recherche ci-dessus reste
                  montée, donc le champ garde le focus pendant le chargement (v2.9.0) */}
              {loading ? (
                <div className="p-8 text-center" aria-live="polite">
                  <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-emerald-600 mx-auto"></div>
                  <p className="mt-3 text-gray-600 dark:text-gray-400">Chargement...</p>
                </div>
              ) : invoices.length === 0 ? (
                <div className="p-8 text-center">
                  <Receipt className="w-12 h-12 text-gray-300 dark:text-gray-600 mx-auto mb-3" />
                  <p className="text-gray-600 dark:text-gray-400">
                    {hasActiveSearchFilters ? 'Aucune facture ne correspond à votre recherche' : 'Aucune facture trouvée'}
                  </p>
                  {hasActiveSearchFilters && (
                    <button
                      onClick={resetInvoiceFilters}
                      className="mt-3 px-3 py-1.5 rounded-lg text-xs font-medium bg-gray-100 dark:bg-gray-700 text-gray-700 dark:text-gray-200 hover:bg-gray-200 dark:hover:bg-gray-600 transition-colors inline-flex items-center gap-1.5"
                    >
                      <X className="w-3.5 h-3.5" />
                      Réinitialiser les filtres
                    </button>
                  )}
                </div>
              ) : (
                <>
                  {/* Mobile */}
                  <div className="lg:hidden">
                    {invoices.map(invoice => (
                      <div
                        key={invoice.id}
                        onClick={rowClick(() => handleViewInvoice(invoice))}
                        className={`p-3 border-b dark:border-b-gray-700 last:border-b-0 active:bg-emerald-50 dark:active:bg-emerald-900/10 ${ROW_CLICK_CLASS}`}
                      >
                        <div className="flex items-center justify-between mb-2">
                          <span className="font-mono text-sm font-bold text-gray-900 dark:text-gray-100">
                            {invoice.invoice_number}
                          </span>
                          <div className="flex flex-col items-end gap-1">
                            {getStatusBadge(invoice.status)}
                            <EmailStatusBadge send={invoiceSends[invoice.id]} />
                          </div>
                        </div>
                        <div className="text-sm text-gray-700 dark:text-gray-300 font-medium">{invoice.client_name}</div>
                        <div className="flex items-center justify-between mt-1">
                          <span className="text-xs text-gray-500 dark:text-gray-400">{formatDate(invoice.invoice_date)}</span>
                          <span className="font-semibold text-sm text-gray-900 dark:text-gray-100">{formatCurrency(invoice.total)}</span>
                        </div>
                        {renderPaymentChip(invoice, 'mt-1.5 min-h-[44px] w-full justify-start')}
                        <div className="flex gap-2 mt-2">
                          {invoice.pdf_url && (
                            <a
                              href={invoice.pdf_url}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="flex-1 bg-gray-100 dark:bg-gray-700 text-gray-600 dark:text-gray-300 py-1.5 rounded text-xs font-medium hover:bg-gray-200 dark:hover:bg-gray-600 transition-colors flex items-center justify-center gap-1"
                            >
                              <Download className="w-3.5 h-3.5" /> PDF
                            </a>
                          )}
                          {invoice.status !== 'paid' && (
                            <>
                              <button
                                onClick={() => handlePrintInvoice(invoice)}
                                disabled={actionLoading[`print-${invoice.id}`]}
                                className="flex-1 bg-indigo-100 dark:bg-indigo-900/30 text-indigo-600 dark:text-indigo-400 py-1.5 rounded text-xs font-medium hover:bg-indigo-200 dark:hover:bg-indigo-900/50 transition-colors flex items-center justify-center gap-1 disabled:opacity-50"
                              >
                                <Printer className="w-3.5 h-3.5" />
                                {actionLoading[`print-${invoice.id}`] ? '...' : 'Imprimer'}
                              </button>
                              <button
                                onClick={() => handleResend(invoice)}
                                disabled={actionLoading[`send-${invoice.id}`]}
                                className="flex-1 bg-emerald-100 dark:bg-emerald-900/30 text-emerald-600 dark:text-emerald-400 py-1.5 rounded text-xs font-medium hover:bg-emerald-200 dark:hover:bg-emerald-900/50 transition-colors flex items-center justify-center gap-1 disabled:opacity-50"
                              >
                                <Send className="w-3.5 h-3.5" />
                                {invoice.status === 'draft' ? 'Envoyer' : 'Renvoyer'}
                              </button>
                            </>
                          )}
                          {renderPaymentIndicator(invoice, true)}
                        </div>
                      </div>
                    ))}
                  </div>

                  {/* Desktop */}
                  <div className="hidden lg:block overflow-x-auto">
                    <table className="w-full">
                      <thead className="bg-gradient-to-r from-gray-50 to-emerald-50 dark:from-gray-800 dark:to-gray-800">
                        <tr>
                          <th className="px-6 py-4 text-left text-sm font-semibold text-gray-700 dark:text-gray-300">N° Facture</th>
                          <th className="px-6 py-4 text-left text-sm font-semibold text-gray-700 dark:text-gray-300">Date</th>
                          <th className="px-6 py-4 text-left text-sm font-semibold text-gray-700 dark:text-gray-300">Client</th>
                          <th className="px-6 py-4 text-left text-sm font-semibold text-gray-700 dark:text-gray-300">Réf.</th>
                          <th className="px-6 py-4 text-right text-sm font-semibold text-gray-700 dark:text-gray-300">Total</th>
                          <th className="px-6 py-4 text-center text-sm font-semibold text-gray-700 dark:text-gray-300">Statut</th>
                          <th className="px-6 py-4 text-right text-sm font-semibold text-gray-700 dark:text-gray-300">Actions</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-gray-200 dark:divide-gray-700">
                        {invoices.map((invoice, index) => (
                          <tr key={invoice.id}
                            onClick={rowClick(() => handleViewInvoice(invoice))}
                            className={`${ROW_CLICK_CLASS} hover:bg-emerald-50 dark:hover:bg-emerald-900/10 transition-colors ${
                              index % 2 === 0 ? 'bg-white/50 dark:bg-gray-800/50' : 'bg-gray-50/50 dark:bg-gray-900/30'
                            }`}
                          >
                            <td className="px-6 py-3 font-mono text-sm font-bold text-gray-900 dark:text-gray-100">
                              {invoice.invoice_number}
                            </td>
                            <td className="px-6 py-3 text-sm text-gray-600 dark:text-gray-400">
                              {formatDate(invoice.invoice_date)}
                            </td>
                            <td className="px-6 py-3 text-sm text-gray-900 dark:text-gray-100 font-medium">
                              {invoice.client_name}
                            </td>
                            <td className="px-6 py-3">
                              {(() => {
                                const ref = getRefLinkProps(invoice.source_number, invoice.source_type);
                                return ref ? (
                                  <ReferenceLink
                                    type={ref.type}
                                    label={invoice.source_number}
                                    data={ref.data}
                                    variant={ref.variant}
                                  />
                                ) : (
                                  <span className="text-sm text-gray-500 dark:text-gray-400 font-mono">{invoice.source_number}</span>
                                );
                              })()}
                            </td>
                            <td className="px-6 py-3 text-right text-sm font-semibold text-gray-900 dark:text-gray-100">
                              {formatCurrency(invoice.total)}
                            </td>
                            <td className="px-6 py-3 text-center">
                              <div className="flex flex-col items-center gap-1">
                                {getStatusBadge(invoice.status)}
                                <EmailStatusBadge send={invoiceSends[invoice.id]} />
                                {renderPaymentChip(invoice, 'min-h-[32px] max-w-[220px]')}
                              </div>
                            </td>
                            <td className="px-6 py-3 text-right">
                              <div className="flex items-center justify-end gap-1.5">
                                {invoice.pdf_url && (
                                  <a
                                    href={invoice.pdf_url}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="bg-gray-100 dark:bg-gray-700 text-gray-600 dark:text-gray-300 p-2 rounded-lg hover:bg-gray-200 dark:hover:bg-gray-600 transition-colors"
                                    title="Télécharger PDF"
                                  >
                                    <Download className="w-4 h-4" />
                                  </a>
                                )}
                                {invoice.status !== 'paid' && (
                                  <>
                                    <button
                                      onClick={() => handlePrintInvoice(invoice)}
                                      disabled={actionLoading[`print-${invoice.id}`]}
                                      className="bg-indigo-100 dark:bg-indigo-900/30 text-indigo-600 dark:text-indigo-400 p-2 rounded-lg hover:bg-indigo-200 dark:hover:bg-indigo-900/50 transition-colors disabled:opacity-50"
                                      title="Imprimer (sans email)"
                                    >
                                      <Printer className="w-4 h-4" />
                                    </button>
                                    <button
                                      onClick={() => handleResend(invoice)}
                                      disabled={actionLoading[`send-${invoice.id}`]}
                                      className="bg-emerald-100 dark:bg-emerald-900/30 text-emerald-600 dark:text-emerald-400 p-2 rounded-lg hover:bg-emerald-200 dark:hover:bg-emerald-900/50 transition-colors disabled:opacity-50"
                                      title={invoice.status === 'draft' ? 'Envoyer' : 'Renvoyer'}
                                    >
                                      <Send className="w-4 h-4" />
                                    </button>
                                  </>
                                )}
                                {renderPaymentIndicator(invoice)}
                                {invoice.status === 'draft' && (
                                  <button
                                    onClick={() => handleDelete(invoice)}
                                    disabled={actionLoading[`del-${invoice.id}`]}
                                    className="bg-red-100 dark:bg-red-900/30 text-red-600 dark:text-red-400 p-2 rounded-lg hover:bg-red-200 dark:hover:bg-red-900/50 transition-colors disabled:opacity-50"
                                    title="Supprimer"
                                  >
                                    <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
                                    </svg>
                                  </button>
                                )}
                              </div>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </>
              )}
            </>
          )}
        </div>
      </div>

      {/* Fenêtre « Paiements » d'une facture */}
      <InvoicePaymentsModal
        open={!!paymentsInvoice}
        invoice={paymentsInvoice}
        onClose={() => setPaymentsInvoice(null)}
        onOpenStatement={openClientStatement}
        onChanged={fetchData}
        allowDelete={!!settings?.allow_payment_delete_from_invoices}
      />

      {/* Modal InvoiceEditor */}
      {showEditor && (
        <InvoiceEditor
          source={editorSource}
          invoice={editingInvoice}
          settings={settings}
          onClose={handleEditorClose}
        />
      )}
    </div>
  );
}
