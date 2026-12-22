/**
 * @file app/bons-travail/page.js
 * @description Page de liste unifiée des Bons de Travail (BT) et Bons de Livraison (BL)
 *              - Affiche BT + BL dans une liste chronologique mixte
 *              - Filtre par type (BT/BL), statut, recherche
 *              - Actions: modifier, supprimer, envoyer
 *              - Statistiques combinées
 *              - Badge BO et indicateur BL de suivi
 * @version 2.12.0
 * @date 2026-12-22
 * @changelog
 *   2.12.0 - Suivi de livraison des courriels: pastille du dernier envoi sur chaque BT/BL envoyé (Livré / Accepté /
 *            Rejeté + raison, journal email_sends); bouton « Renvoyer le courriel » quand le dernier envoi est
 *            rejeté (adresse corrigeable), puis suivi actif 3 min (EmailDeliveryStatus)
 *   2.11.0 - « Imprimer » d'un BL expédié sans signature ouvre la page d'aperçu /expedition (impression directe)
 *   2.10.0 - BL: bouton « Imprimer » (PDF du BL, bordereau pliable si expédié sans signature) sur
 *            tout BL finalisé (signé / en attente / envoyé), tableau desktop + cartes mobile (44 px);
 *            badge « Sans sign. » pour un BL expédié sans signature du client
 *   2.9.1 - Retrait des boutons redondants avec le clic sur la ligne (oeil « Voir » et crayon « Modifier » du tableau desktop)
 *   2.9.0 - Uniformisation des listes: clic sur la ligne = ouvrir (lib/utils/rowClick.js); les boutons de la ligne gardent leur action (tableau desktop; les cartes mobile l'avaient déjà)
 *   2.8.0 - Indicateur facture: pastille violette + mention « Varia » (BT/BL fermé par déduction,
 *           invoice_id = -2, aucune facture créée); libellés centralisés (lib/constants/deduction)
 *   2.7.0 - Desktop grand écran (≥ 1536 px): largeur étendue (2xl:max-w-none) pour profiter de l'espace sur les côtés; tablette/cellulaire inchangés
 *   2.6.0 - Rafraîchissement auto de la liste au retour en avant-plan (visibilitychange/focus): un BT punché d'un autre appareil apparaît sans pull-to-refresh manuel
 *   2.5.0 - Tri BT par date de session la plus récente (time_entries), pas seulement work_date
 *   2.4.0 - Ajout recherche par Description + persistance état recherche/filtres/scroll (sessionStorage)
 *   2.3.2 - Retrait notification redondante après suppression BT/BL (confirm suffit)
 *   2.3.1 - Ajout attributs autoCorrect/autoCapitalize/spellCheck sur champ recherche
 *   2.3.0 - Ajout badge BO orange pour BL avec child_bl_id (backorder en cours)
 *           Ajout indicateur "Suite de BL-XXXX" pour BL de suivi (parent_bl_id)
 *   2.2.0 - Indicateur facture distingue Acomba (ambre) vs App (vert)
 *   2.1.0 - Fix filtre type multi-select + restauration layout tablette style main
 *   2.0.0 - Ajout support BL dans la liste unifiée
 *   1.0.0 - Version initiale (BT seulement)
 */

'use client';

import { useState, useEffect, useMemo, useRef } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Plus, Calendar, Clock, User, FileText, Trash2, Send, Search, Truck, Package, DollarSign, Printer } from 'lucide-react';
import ConnectionStatus from '../../components/ConnectionStatus';
import { invoiceIndicator, isDeduction, DEDUCTION_LABEL } from '../../lib/constants/deduction';
import { rowClick, ROW_CLICK_CLASS } from '../../lib/utils/rowClick';
import EmailDeliveryStatus from '../../components/email/EmailDeliveryStatus';
import EmailStatusBadge from '../../components/email/EmailStatusBadge';
import { useEmailSendStatuses } from '../../components/email/useEmailSendStatuses';
import { isErrorStatus } from '../../lib/utils/emailStatus';

export default function BonsTravailPage() {
  const [workOrders, setWorkOrders] = useState([]);
  const [deliveryNotes, setDeliveryNotes] = useState([]);
  const [loading, setLoading] = useState(true);
  const [actionLoading, setActionLoading] = useState({});

  // Suivi de livraison des courriels (journal email_sends): dernier envoi par BT / BL envoyé
  const sentBtIds = useMemo(() => workOrders.filter(w => ['sent', 'completed'].includes(w.status)).map(w => w.id), [workOrders]);
  const sentBlIds = useMemo(() => deliveryNotes.filter(d => d.status === 'sent').map(d => d.id), [deliveryNotes]);
  const { byDocument: btSends, reload: reloadBtSends } = useEmailSendStatuses('work_order', sentBtIds);
  const { byDocument: blSends, reload: reloadBlSends } = useEmailSendStatuses('delivery_note', sentBlIds);
  const [lastEmailSend, setLastEmailSend] = useState(null);
  const emailSendFor = (item) => (item._type === 'bl' ? blSends[item.id] : btSends[item.id]);
  const lastSendRejected = (item) => { const s = emailSendFor(item); return !!s && isErrorStatus(s.status); };

  // Renvoyer le courriel d'un BT/BL dont le dernier envoi a été rejeté (adresse corrigeable)
  const handleResendEmail = async (item) => {
    const prev = emailSendFor(item);
    const suggested = Array.isArray(prev?.recipients) && prev.recipients.length > 0
      ? prev.recipients.join(', ')
      : (Array.isArray(item.recipient_emails) ? item.recipient_emails.filter(e => typeof e === 'string' && !e.startsWith('__fields:')).join(', ') : '');
    const typed = window.prompt(
      `Renvoyer ${item._number} par courriel.\n\nLe dernier envoi a été rejeté${prev?.status_detail ? `: ${prev.status_detail}` : ''}.\n`
      + 'Vérifiez ou corrigez l\'adresse (plusieurs adresses séparées par des virgules). Si le rejet est dur, retirez d\'abord l\'adresse de la liste Suppressions de Resend.',
      suggested
    );
    if (typed === null) return;
    const emails = typed.split(',').map(e => e.trim()).filter(Boolean);
    if (emails.length === 0) { alert('Aucune adresse saisie.'); return; }
    const key = `${item._type}-${item.id}`;
    setActionLoading(prev => ({ ...prev, [key]: 'sending' }));
    try {
      const url = item._type === 'bl' ? `/api/delivery-notes/${item.id}/send-email` : `/api/work-orders/${item.id}/send-email`;
      const res = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ clientEmail: emails, sendToBureau: true }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || data.error) { alert('Renvoi impossible: ' + (data.error || data.details || `erreur ${res.status}`)); return; }
      if (data.warning) alert(data.warning);
      setLastEmailSend({
        ...(data.email_send || {}),
        recipients: emails.join(', '),
        document_label: item._number,
        at: Date.now(),
      });
      fetchData();
    } catch (err) {
      alert('Renvoi impossible: ' + (err.message || err));
    } finally {
      setActionLoading(prev => { const n = { ...prev }; delete n[key]; return n; });
    }
  };
  const [searchTerm, setSearchTerm] = useState(() => {
    if (typeof window !== 'undefined') {
      return sessionStorage.getItem('bt-search-term') || '';
    }
    return '';
  });
  const [searchType, setSearchType] = useState(() => {
    if (typeof window !== 'undefined') {
      return sessionStorage.getItem('bt-search-type') || 'client';
    }
    return 'client';
  });
  const [typeFilter, setTypeFilter] = useState(() => {
    if (typeof window !== 'undefined') {
      try {
        const saved = sessionStorage.getItem('bt-type-filter');
        if (saved) {
          const parsed = JSON.parse(saved);
          if (Array.isArray(parsed)) return parsed;
        }
      } catch (e) { /* ignore */ }
    }
    return [];
  });
  const [statusFilter, setStatusFilter] = useState(() => {
    if (typeof window !== 'undefined') {
      try {
        const saved = localStorage.getItem('bt-status-filter');
        if (saved) {
          const parsed = JSON.parse(saved);
          if (Array.isArray(parsed)) return parsed;
        }
      } catch (e) { /* ignore */ }
    }
    return [];
  });
  const router = useRouter();
  const scrollRestoredRef = useRef(false);

  // Formater heures
  const formatHoursToHM = (decimalHours) => {
    if (!decimalHours) return '-';
    const hours = Math.floor(decimalHours);
    const minutes = Math.round((decimalHours - hours) * 60);
    if (minutes === 0) return `${hours}h`;
    return `${hours}h ${minutes}min`;
  };

  // Tronquer texte
  const truncateText = (text, maxLength = 50) => {
    if (!text) return '-';
    if (text.length <= maxLength) return text;
    return text.substring(0, maxLength) + '...';
  };

  // Charger les données
  const fetchData = async () => {
    try {
      const [woResponse, blResponse] = await Promise.all([
        fetch('/api/work-orders?limit=10000'),
        fetch('/api/delivery-notes?limit=10000')
      ]);

      // Work Orders
      if (woResponse.ok) {
        const data = await woResponse.json();
        let woData = [];
        if (Array.isArray(data)) woData = data;
        else if (data.data && Array.isArray(data.data)) woData = data.data;
        else if (data.success && data.data) woData = data.data;
        setWorkOrders(woData);
      }

      // Delivery Notes
      if (blResponse.ok) {
        const data = await blResponse.json();
        let blData = [];
        if (Array.isArray(data)) blData = data;
        else if (data.data && Array.isArray(data.data)) blData = data.data;
        else if (data.success && data.data) blData = data.data;
        setDeliveryNotes(blData);
      }
    } catch (error) {
      console.error('Erreur chargement:', error);
    } finally {
      setLoading(false);
    }
  };

  // Persister les filtres dans sessionStorage (survit à la navigation, pas au refresh de l'onglet)
  useEffect(() => {
    if (typeof window !== 'undefined') {
      localStorage.setItem('bt-status-filter', JSON.stringify(statusFilter));
    }
  }, [statusFilter]);

  useEffect(() => {
    if (typeof window !== 'undefined') {
      sessionStorage.setItem('bt-search-term', searchTerm);
    }
  }, [searchTerm]);

  useEffect(() => {
    if (typeof window !== 'undefined') {
      sessionStorage.setItem('bt-search-type', searchType);
    }
  }, [searchType]);

  useEffect(() => {
    if (typeof window !== 'undefined') {
      sessionStorage.setItem('bt-type-filter', JSON.stringify(typeFilter));
    }
  }, [typeFilter]);

  // Sauvegarder la position de scroll avant navigation
  useEffect(() => {
    const saveScroll = () => {
      sessionStorage.setItem('bt-scroll-y', String(window.scrollY));
    };
    window.addEventListener('beforeunload', saveScroll);
    // Sauvegarder aussi lors du clic (navigation SPA)
    const handleClick = () => {
      sessionStorage.setItem('bt-scroll-y', String(window.scrollY));
    };
    document.addEventListener('click', handleClick, true);
    return () => {
      saveScroll();
      window.removeEventListener('beforeunload', saveScroll);
      document.removeEventListener('click', handleClick, true);
    };
  }, []);

  // Restaurer la position de scroll après le chargement
  useEffect(() => {
    if (!loading && !scrollRestoredRef.current) {
      scrollRestoredRef.current = true;
      const savedScroll = sessionStorage.getItem('bt-scroll-y');
      if (savedScroll) {
        requestAnimationFrame(() => {
          window.scrollTo(0, parseInt(savedScroll, 10));
        });
      }
    }
  }, [loading]);

  const toggleStatusFilter = (status) => {
    setStatusFilter(prev => {
      if (prev.includes(status)) return prev.filter(s => s !== status);
      return [...prev, status];
    });
  };

  const toggleTypeFilter = (type) => {
    setTypeFilter(prev => {
      if (prev.includes(type)) return prev.filter(t => t !== type);
      return [...prev, type];
    });
  };

  useEffect(() => {
    fetchData();
  }, []);

  // Rafraîchit automatiquement la liste quand on revient sur l'app (changement
  // d'onglet, retour en avant-plan sur tablette/cell). Ainsi un BT punché depuis
  // un autre appareil apparaît sans avoir à tirer la page manuellement.
  useEffect(() => {
    const refreshOnReturn = () => {
      if (document.visibilityState === 'visible') {
        fetchData();
      }
    };
    document.addEventListener('visibilitychange', refreshOnReturn);
    window.addEventListener('focus', refreshOnReturn);
    return () => {
      document.removeEventListener('visibilitychange', refreshOnReturn);
      window.removeEventListener('focus', refreshOnReturn);
    };
  }, []);

  // Liste combinée BT + BL
  const combinedList = useMemo(() => {
    const btItems = workOrders.map(wo => {
      // Date d'activité la plus récente : on regarde la date de toutes les
      // sessions de travail (time_entries), pas seulement work_date. Ainsi un
      // BT ancien qui reçoit une nouvelle session remonte en haut de la liste.
      const sessionDates = Array.isArray(wo.time_entries)
        ? wo.time_entries.map(e => e?.date).filter(Boolean)
        : [];
      const activityDates = [wo.work_date, ...sessionDates].filter(Boolean);
      const latestActivity = activityDates.length
        ? activityDates.reduce((a, b) => (b > a ? b : a))
        : '';
      return {
        ...wo,
        _type: 'bt',
        _number: wo.bt_number,
        _date: wo.work_date,
        _description: wo.work_description,
        _clientName: wo.client?.name || 'Client inconnu',
        _sortDate: latestActivity || wo.created_at || '',
      };
    });

    const blItems = deliveryNotes.map(bl => ({
      ...bl,
      _type: 'bl',
      _number: bl.bl_number,
      _date: bl.delivery_date,
      _description: bl.delivery_description,
      _clientName: bl.client?.name || bl.client_name || 'Client inconnu',
      _sortDate: bl.delivery_date || bl.created_at || '',
      _hasBackorder: !!bl.child_bl_id,
      _isFollowUp: !!bl.parent_bl_id,
    }));

    const all = [...btItems, ...blItems];
    // Trier par date d'activité la plus récente en premier (BT: dernière
    // session de travail; BL: date de livraison)
    all.sort((a, b) => {
      if (b._sortDate > a._sortDate) return 1;
      if (b._sortDate < a._sortDate) return -1;
      return 0;
    });

    return all;
  }, [workOrders, deliveryNotes]);

  // Filtrage
  const filteredItems = useMemo(() => {
    let filtered = combinedList;

    // 1. Filtre par type (multi-select)
    if (typeFilter.length > 0 && typeFilter.length < 2) {
      filtered = filtered.filter(item => typeFilter.includes(item._type));
    }

    // 2. Filtre par statut
    if (statusFilter.length > 0) {
      filtered = filtered.filter(item => statusFilter.includes(item.status));
    }

    // 3. Recherche
    if (searchTerm.trim()) {
      const searchLower = searchTerm.toLowerCase().trim();
      filtered = filtered.filter(item => {
        switch (searchType) {
          case 'client':
            return item._clientName?.toLowerCase().includes(searchLower);
          case 'bt_number':
            return item._number?.toLowerCase().includes(searchLower);
          case 'date':
            return item._date?.includes(searchLower);
          case 'description':
            return item._description?.toLowerCase().includes(searchLower);
          default:
            return true;
        }
      });
    }

    return filtered;
  }, [combinedList, searchTerm, searchType, statusFilter, typeFilter]);

  // Supprimer
  const handleDelete = async (item) => {
    const label = item._type === 'bt' ? `bon de travail ${item.bt_number}` : `bon de livraison ${item.bl_number}`;
    if (!confirm(`Supprimer le ${label} ?\n\nCette action est irréversible.`)) return;

    const key = `${item._type}-${item.id}`;
    setActionLoading(prev => ({ ...prev, [key]: 'deleting' }));

    try {
      const endpoint = item._type === 'bt'
        ? `/api/work-orders?id=${item.id}`
        : `/api/delivery-notes?id=${item.id}`;

      const response = await fetch(endpoint, { method: 'DELETE' });

      if (response.ok) {
        if (item._type === 'bt') {
          setWorkOrders(prev => prev.filter(wo => wo.id !== item.id));
        } else {
          setDeliveryNotes(prev => prev.filter(bl => bl.id !== item.id));
        }

      } else {
        const error = await response.json();
        alert(`Erreur suppression: ${error.error}`);
      }
    } catch (error) {
      alert('Erreur lors de la suppression');
    } finally {
      setActionLoading(prev => {
        const newState = { ...prev };
        delete newState[key];
        return newState;
      });
    }
  };

  // Modifier
  // PDF du BL (bordereau pliable si expédié sans signature) dans un nouvel onglet
  const canPrintBL = (item) => item._type === 'bl' && ['signed', 'pending_send', 'sent'].includes(item.status);
  const handlePrintBL = (item) => {
    if (item.no_signature) {
      // Bordereau pliable: page d'aperçu avec impression directe (l'onglet PDF ne s'imprimait pas sur tablette)
      router.push(`/bons-travail/bl/${item.id}/expedition`);
    } else {
      window.open(`/api/delivery-notes/${item.id}/pdf?t=${Date.now()}`, '_blank');
    }
  };

  const handleEdit = (item) => {
    if (item._type === 'bt') {
      router.push(`/bons-travail/${item.id}/modifier`);
    } else {
      router.push(`/bons-travail/bl/${item.id}/modifier`);
    }
  };

  const formatDate = (dateStr) => {
    if (!dateStr) return '-';
    const [year, month, day] = dateStr.split('-');
    const date = new Date(year, month - 1, day);
    return date.toLocaleDateString('fr-CA');
  };

  const getStatusColor = (status) => {
    const colors = {
      draft: 'bg-gray-100 text-gray-800 dark:bg-gray-700 dark:text-gray-200',
      in_progress: 'bg-blue-100 text-blue-800 dark:bg-blue-900/40 dark:text-blue-300',
      ready_for_signature: 'bg-blue-100 text-blue-800 dark:bg-blue-900/40 dark:text-blue-300',
      signed: 'bg-green-100 text-green-800 dark:bg-green-900/40 dark:text-green-300',
      completed: 'bg-green-100 text-green-800 dark:bg-green-900/40 dark:text-green-300',
      pending_send: 'bg-orange-100 text-orange-800 dark:bg-orange-900/40 dark:text-orange-300',
      sent: 'bg-purple-100 text-purple-800 dark:bg-purple-900/40 dark:text-purple-300',
      archived: 'bg-gray-100 text-gray-800 dark:bg-gray-700 dark:text-gray-200'
    };
    return colors[status] || 'bg-gray-100 text-gray-800 dark:bg-gray-700 dark:text-gray-200';
  };

  const getStatusLabel = (status) => {
    const labels = {
      draft: 'Brouillon',
      in_progress: 'En cours',
      ready_for_signature: 'A signer',
      signed: 'Signe',
      completed: 'Termine',
      pending_send: 'En attente',
      sent: 'Envoye',
      archived: 'Archive'
    };
    return labels[status] || status;
  };

  const canDelete = (status) => ['draft'].includes(status);

  const getSearchPlaceholder = () => {
    switch (searchType) {
      case 'client': return 'Rechercher par nom de client...';
      case 'bt_number': return 'Rechercher par numero de BT/BL...';
      case 'date': return 'Rechercher par date (YYYY-MM-DD)...';
      case 'description': return 'Rechercher dans les descriptions...';
      default: return 'Rechercher...';
    }
  };

  // Compteurs
  const totalBT = workOrders.length;
  const totalBL = deliveryNotes.length;
  const totalAll = totalBT + totalBL;
  const totalDrafts = combinedList.filter(i => i.status === 'draft').length;
  const totalSent = combinedList.filter(i => i.status === 'sent').length;
  const totalSigned = combinedList.filter(i => i.status === 'signed' || i.status === 'completed').length;

  if (loading) {
    return (
      <div className="min-h-screen bg-gradient-to-br from-teal-50 via-blue-50 to-indigo-100 dark:from-gray-950 dark:via-gray-900 dark:to-gray-950">
        <div className="container 2xl:max-w-none mx-auto px-4 py-8">
          <div className="flex items-center justify-center min-h-64">
            <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-teal-600"></div>
            <span className="ml-2 text-teal-700 dark:text-teal-400">Chargement...</span>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-gradient-to-br from-teal-50 via-blue-50 to-indigo-100 dark:from-gray-950 dark:via-gray-900 dark:to-gray-950">
      <div className="container 2xl:max-w-none mx-auto px-4 py-8">
        {/* Header */}
        <div className="bg-gradient-to-r from-orange-500 via-orange-400 to-gray-500 dark:from-orange-600 dark:via-orange-500 dark:to-gray-600 rounded-2xl shadow-xl dark:shadow-gray-950/50 p-4 sm:p-5 mb-6">
          {/* Ligne 1: Titre + Boutons */}
          <div className="flex flex-col sm:flex-row sm:justify-between sm:items-center gap-3">
            <h1 className="text-2xl sm:text-3xl font-bold text-white">Bons de Travail & Livraison</h1>
            <div className="flex gap-2 flex-wrap items-center">
              <Link
                href="/bons-travail/nouveau"
                className="bg-white text-teal-600 px-4 py-2 rounded-lg hover:bg-blue-50 transition-all duration-200 flex items-center font-semibold shadow-lg text-sm whitespace-nowrap"
              >
                <Plus className="mr-1" size={18} />
                Nouveau BT
              </Link>
              <Link
                href="/bons-travail/nouveau-bl"
                className="bg-white text-orange-600 px-4 py-2 rounded-lg hover:bg-orange-50 transition-all duration-200 flex items-center font-semibold shadow-lg text-sm whitespace-nowrap"
              >
                <Plus className="mr-1" size={18} />
                Nouveau BL
              </Link>
              <ConnectionStatus className="hidden sm:flex" />
            </div>
          </div>

          {/* Ligne 2: Résumé compact */}
          <div className="flex items-center gap-4 mt-3 text-sm text-white/90 flex-wrap">
            <span className="font-semibold text-white">{totalAll} total <span className="font-normal text-white/70">({totalBT} BT + {totalBL} BL)</span></span>
            <span className="text-white/40">|</span>
            <span>{totalDrafts} brouillons</span>
            <span className="text-white/40">|</span>
            <span>{totalSigned} signés</span>
            <span className="text-white/40">|</span>
            <span>{totalSent} envoyés</span>
          </div>
        </div>

        {/* Filtre par type BT/BL */}
        <div className="bg-white/70 dark:bg-gray-800/70 backdrop-blur-sm rounded-xl shadow-lg dark:shadow-gray-950/50 p-4 mb-4 border border-white/50 dark:border-gray-700/50">
          <h3 className="text-sm font-semibold text-gray-700 dark:text-gray-300 mb-3">Filtrer par type:</h3>
          <div className="flex gap-2 mb-4">
            <button
              onClick={() => setTypeFilter([])}
              className={`px-4 py-2 rounded-lg font-medium text-sm transition-all ${
                typeFilter.length === 0
                  ? 'bg-gradient-to-r from-teal-500 to-blue-600 text-white shadow-md'
                  : 'bg-white dark:bg-gray-700 text-gray-700 dark:text-gray-200 border border-gray-300 dark:border-gray-600 hover:bg-gray-50 dark:hover:bg-gray-600'
              }`}
            >
              Tous ({totalAll})
            </button>
            <button
              onClick={() => toggleTypeFilter('bt')}
              className={`px-4 py-2 rounded-lg font-medium text-sm transition-all flex items-center gap-1 ${
                typeFilter.includes('bt')
                  ? 'bg-gradient-to-r from-teal-500 to-teal-600 text-white shadow-md ring-2 ring-teal-400 ring-offset-1 dark:ring-offset-gray-800'
                  : 'bg-white dark:bg-gray-700 text-gray-700 dark:text-gray-200 border border-gray-300 dark:border-gray-600 hover:bg-gray-50 dark:hover:bg-gray-600'
              }`}
            >
              <FileText size={14} /> BT ({totalBT})
            </button>
            <button
              onClick={() => toggleTypeFilter('bl')}
              className={`px-4 py-2 rounded-lg font-medium text-sm transition-all flex items-center gap-1 ${
                typeFilter.includes('bl')
                  ? 'bg-gradient-to-r from-orange-500 to-orange-600 text-white shadow-md ring-2 ring-orange-400 ring-offset-1 dark:ring-offset-gray-800'
                  : 'bg-white dark:bg-gray-700 text-gray-700 dark:text-gray-200 border border-gray-300 dark:border-gray-600 hover:bg-gray-50 dark:hover:bg-gray-600'
              }`}
            >
              <Truck size={14} /> BL ({totalBL})
            </button>
          </div>

          <h3 className="text-sm font-semibold text-gray-700 dark:text-gray-300 mb-3">Filtrer par statut:</h3>
          <div className="flex flex-wrap gap-2">
            <button
              onClick={() => setStatusFilter([])}
              className={`px-4 py-2 rounded-lg font-medium text-sm transition-all ${
                statusFilter.length === 0
                  ? 'bg-gradient-to-r from-teal-500 to-blue-600 text-white shadow-md'
                  : 'bg-white dark:bg-gray-700 text-gray-700 dark:text-gray-200 border border-gray-300 dark:border-gray-600 hover:bg-gray-50 dark:hover:bg-gray-600'
              }`}
            >
              Tous
            </button>
            {['draft', 'ready_for_signature', 'signed', 'pending_send', 'sent'].map(status => (
              <button
                key={status}
                onClick={() => toggleStatusFilter(status)}
                className={`px-4 py-2 rounded-lg font-medium text-sm transition-all ${
                  statusFilter.includes(status)
                    ? `bg-gradient-to-r ${
                        status === 'draft' ? 'from-gray-500 to-gray-600' :
                        status === 'ready_for_signature' ? 'from-blue-500 to-blue-600' :
                        status === 'signed' ? 'from-green-500 to-green-600' :
                        status === 'pending_send' ? 'from-orange-500 to-orange-600' :
                        'from-purple-500 to-purple-600'
                      } text-white shadow-md ring-2 ring-offset-1 dark:ring-offset-gray-800 ${
                        status === 'draft' ? 'ring-gray-400' :
                        status === 'ready_for_signature' ? 'ring-blue-400' :
                        status === 'signed' ? 'ring-green-400' :
                        status === 'pending_send' ? 'ring-orange-400' :
                        'ring-purple-400'
                      }`
                    : 'bg-white dark:bg-gray-700 text-gray-700 dark:text-gray-200 border border-gray-300 dark:border-gray-600 hover:bg-gray-50 dark:hover:bg-gray-600'
                }`}
              >
                {getStatusLabel(status)} ({combinedList.filter(i => i.status === status).length})
              </button>
            ))}
          </div>

          {statusFilter.length > 0 && (
            <div className="mt-3 text-sm text-blue-700 dark:text-blue-300 bg-blue-50 dark:bg-blue-900/30 px-3 py-2 rounded-lg border border-blue-200 dark:border-blue-800 flex items-center justify-between">
              <span>
                <span className="font-semibold">{filteredItems.length}</span> resultat(s)
              </span>
              <button onClick={() => setStatusFilter([])} className="text-blue-600 hover:text-blue-800 font-medium underline">
                Reinitialiser
              </button>
            </div>
          )}
        </div>

        {/* Recherche */}
        <div className="bg-white/70 dark:bg-gray-800/70 backdrop-blur-sm rounded-xl shadow-lg dark:shadow-gray-950/50 p-6 mb-6 border border-white/50 dark:border-gray-700/50">
          <div className="flex flex-col sm:flex-row gap-4">
            <div className="sm:w-48">
              <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">Rechercher par</label>
              <select
                value={searchType}
                onChange={(e) => setSearchType(e.target.value)}
                className="w-full px-3 py-2 border border-gray-300 dark:border-gray-600 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-500 bg-white dark:bg-gray-700 dark:text-gray-200"
              >
                <option value="client">Client</option>
                <option value="bt_number"># BT/BL</option>
                <option value="description">Description</option>
                <option value="date">Date</option>
              </select>
            </div>
            <div className="flex-1">
              <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">Terme de recherche</label>
              <div className="relative">
                <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none">
                  <Search className="h-5 w-5 text-gray-400 dark:text-gray-500" />
                </div>
                <input
                  type="text"
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  placeholder={getSearchPlaceholder()}
                  className="w-full pl-10 pr-4 py-2 border border-gray-300 dark:border-gray-600 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-500 bg-white dark:bg-gray-700 dark:text-gray-200 dark:placeholder-gray-400"
                  autoCorrect="off"
                  autoCapitalize="off"
                  spellCheck={false}
                />
              </div>
            </div>
            {searchTerm && (
              <div className="sm:w-auto flex items-end">
                <button
                  onClick={() => { setSearchTerm(''); sessionStorage.removeItem('bt-scroll-y'); }}
                  className="px-4 py-2 text-gray-600 dark:text-gray-300 hover:text-gray-800 dark:hover:text-gray-100 border border-gray-300 dark:border-gray-600 rounded-lg hover:bg-gray-50 dark:hover:bg-gray-700"
                >
                  Effacer
                </button>
              </div>
            )}
          </div>
          {searchTerm && (
            <div className="mt-3 text-sm text-gray-600 dark:text-gray-300 bg-blue-50 dark:bg-blue-900/30 px-3 py-2 rounded-lg border border-blue-200 dark:border-blue-800">
              <span className="font-semibold text-blue-700">{filteredItems.length}</span> resultat(s) pour "{searchTerm}"
            </div>
          )}
        </div>

        {/* Suivi de livraison du dernier courriel renvoyé depuis la liste (3 min) */}
        {lastEmailSend && (
          <div className="mb-4 flex items-start gap-2">
            <EmailDeliveryStatus
              key={lastEmailSend.resend_id || lastEmailSend.at}
              resendId={lastEmailSend.resend_id}
              recipients={lastEmailSend.recipients}
              documentLabel={lastEmailSend.document_label}
              journalWarning={lastEmailSend.journal_warning}
              onStatus={() => { reloadBtSends(); reloadBlSends(); }}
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

        {/* Liste */}
        <div className="bg-white/70 dark:bg-gray-800/70 backdrop-blur-sm rounded-xl shadow-lg dark:shadow-gray-950/50 border border-white/50 dark:border-gray-700/50 overflow-hidden">
          {filteredItems.length === 0 ? (
            <div className="p-8 text-center">
              <div className="bg-gradient-to-r from-gray-200 to-gray-300 w-16 h-16 rounded-full flex items-center justify-center mx-auto mb-4">
                <FileText size={32} className="text-gray-500" />
              </div>
              {searchTerm ? (
                <>
                  <p className="text-gray-600 dark:text-gray-400 mb-4 text-lg">Aucun resultat pour "{searchTerm}"</p>
                  <button onClick={() => setSearchTerm('')} className="text-teal-600 hover:text-teal-700 font-medium">
                    Effacer la recherche
                  </button>
                </>
              ) : (
                <>
                  <p className="text-gray-600 dark:text-gray-400 mb-4 text-lg">Aucun bon pour le moment</p>
                  <div className="flex gap-3 justify-center">
                    <Link
                      href="/bons-travail/nouveau"
                      className="bg-gradient-to-r from-teal-500 to-blue-600 text-white px-6 py-3 rounded-lg inline-flex items-center font-medium"
                    >
                      <Plus className="mr-2" size={20} /> Nouveau BT
                    </Link>
                    <Link
                      href="/bons-travail/nouveau-bl"
                      className="bg-gradient-to-r from-orange-500 to-orange-600 text-white px-6 py-3 rounded-lg inline-flex items-center font-medium"
                    >
                      <Plus className="mr-2" size={20} /> Nouveau BL
                    </Link>
                  </div>
                </>
              )}
            </div>
          ) : (
            <>
              {/* Version MOBILE / TABLETTE - Cartes compactes (style main) */}
              <div className="lg:hidden">
                {filteredItems.map((item) => {
                  const key = `${item._type}-${item.id}`;
                  const isBL = item._type === 'bl';
                  const dateStr = item._date;
                  const isOld = dateStr && (new Date() - new Date(dateStr)) > (15 * 24 * 60 * 60 * 1000) && item.status !== 'sent';

                  return (
                    <div
                      key={key}
                      onClick={rowClick(() => handleEdit(item))}
                      className={`touch-manipulation p-3 border-b dark:border-b-gray-700 last:border-b-0 hover:bg-blue-50 dark:hover:bg-blue-900/20 active:bg-blue-100 dark:active:bg-blue-900/30 cursor-pointer ${
                        isOld ? 'bg-red-50 dark:bg-red-900/20 border-l-4 border-l-red-500' : ''
                      }`}
                    >
                      {/* Ligne 1: BT/BL# + Indicateur facture + Statut */}
                      <div className="flex items-center justify-between mb-2">
                        <div className="flex items-center gap-1.5">
                          <span className={`font-mono text-sm font-bold flex items-center gap-1.5 ${
                            isBL
                              ? 'text-orange-600'
                              : 'bg-gradient-to-r from-teal-500 to-blue-600 bg-clip-text text-transparent'
                          }`}>
                            {item._number}
                            {!isBL && item.has_active_session && (
                              <span className="relative flex h-2.5 w-2.5" title="Session en cours">
                                <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-yellow-400 opacity-75"></span>
                                <span className="relative inline-flex rounded-full h-2.5 w-2.5 bg-yellow-500"></span>
                              </span>
                            )}
                          </span>
                          {isBL && item._hasBackorder && (
                            <span className="bg-amber-100 dark:bg-amber-900/40 text-amber-700 dark:text-amber-300 text-[10px] font-bold px-1.5 py-0.5 rounded" title="Backorder en cours">
                              BO
                            </span>
                          )}
                          {isBL && item._isFollowUp && (
                            <span className="text-[10px] text-blue-600 dark:text-blue-400 font-medium" title="BL de suivi backorder">
                              Suite
                            </span>
                          )}
                          {isBL && item.no_signature && (
                            <span className="bg-teal-100 dark:bg-teal-900/40 text-teal-700 dark:text-teal-300 text-[10px] font-bold px-1.5 py-0.5 rounded" title="Expédié sans signature du client (colis)">
                              Sans sign.
                            </span>
                          )}
                        </div>
                        <div className="flex items-center gap-2">
                          {canPrintBL(item) && (
                            <button
                              type="button"
                              onClick={() => handlePrintBL(item)}
                              className="w-11 h-11 -my-2 flex items-center justify-center rounded-lg text-teal-700 dark:text-teal-300 hover:bg-teal-50 dark:hover:bg-teal-900/30"
                              title="Imprimer le BL (PDF)"
                              aria-label="Imprimer le BL"
                            >
                              <Printer size={18} />
                            </button>
                          )}
                          {['signed', 'completed', 'sent'].includes(item.status) && (() => {
                            const ind = invoiceIndicator(item.invoice_id);
                            return (
                              <>
                                <span
                                  className={`inline-flex h-2.5 w-2.5 rounded-full ${ind.dot}`}
                                  title={ind.title}
                                />
                                {isDeduction(item.invoice_id) && (
                                  <span
                                    className="inline-flex px-1.5 py-0.5 text-[10px] font-semibold rounded-full bg-violet-100 dark:bg-violet-900/40 text-violet-700 dark:text-violet-300"
                                    title="Fermé par déduction (aucune facture)"
                                  >
                                    {DEDUCTION_LABEL}
                                  </span>
                                )}
                              </>
                            );
                          })()}
                          <span className={`inline-flex px-2 py-0.5 text-xs font-semibold rounded-full ${getStatusColor(item.status)}`}>
                            {getStatusLabel(item.status)}
                          </span>
                          <EmailStatusBadge send={emailSendFor(item)} showLabel={false} />
                        </div>
                      </div>
                      {lastSendRejected(item) && (
                        <div className="mb-2 flex items-center justify-between gap-2 rounded-lg bg-red-50 dark:bg-red-900/30 border border-red-200 dark:border-red-800 px-2 py-1.5">
                          <span className="text-xs text-red-800 dark:text-red-200 min-w-0 truncate" title={emailSendFor(item)?.status_detail || ''}>
                            Courriel rejeté{emailSendFor(item)?.status_detail ? `: ${emailSendFor(item).status_detail}` : ''}
                          </span>
                          <button
                            type="button"
                            onClick={() => handleResendEmail(item)}
                            disabled={actionLoading[`${item._type}-${item.id}`] === 'sending'}
                            className="min-h-[44px] px-3 rounded-lg text-xs font-semibold bg-red-600 text-white hover:bg-red-700 disabled:opacity-50 flex items-center gap-1 flex-shrink-0"
                          >
                            <Send size={14} /> Renvoyer
                          </button>
                        </div>
                      )}

                      {/* Ligne 2: Client */}
                      <div className="flex items-center text-sm text-gray-700 dark:text-gray-300 mb-1">
                        <User className="mr-1 flex-shrink-0" size={14} />
                        <span className="truncate font-medium">{item._clientName}</span>
                      </div>

                      {/* Ligne 3: Date + Heures (BT) ou Livraison (BL) */}
                      <div className="flex items-center justify-between text-xs text-gray-500 dark:text-gray-400">
                        <div className="flex items-center">
                          <Calendar className="mr-1" size={12} />
                          {formatDate(dateStr)}
                        </div>
                        {!isBL ? (
                          <div className="flex items-center">
                            <Clock className="mr-1" size={12} />
                            {formatHoursToHM(item.total_hours)}
                          </div>
                        ) : (
                          <div className="flex items-center text-orange-600">
                            <Package className="mr-1" size={12} />
                            Livraison
                          </div>
                        )}
                      </div>

                      {/* Description */}
                      {item._description && (
                        <p className="mt-1 text-xs text-gray-600 dark:text-gray-400 truncate">
                          {truncateText(item._description, 50)}
                        </p>
                      )}
                    </div>
                  );
                })}
              </div>

              {/* Version DESKTOP - Tableau (style main avec px-6) */}
              <div className="hidden lg:block overflow-x-auto">
                <table className="w-full">
                  <thead className="bg-gradient-to-r from-gray-50 to-blue-50 dark:from-gray-800 dark:to-gray-800">
                    <tr>
                      <th className="px-6 py-4 text-left text-sm font-semibold text-gray-700 dark:text-gray-300">BT/BL #</th>
                      <th className="px-6 py-4 text-left text-sm font-semibold text-gray-700 dark:text-gray-300">Client</th>
                      <th className="px-6 py-4 text-left text-sm font-semibold text-gray-700 dark:text-gray-300">Date</th>
                      <th className="px-6 py-4 text-left text-sm font-semibold text-gray-700 dark:text-gray-300">Heures</th>
                      <th className="px-6 py-4 text-left text-sm font-semibold text-gray-700 dark:text-gray-300">Statut</th>
                      <th className="px-6 py-4 text-left text-sm font-semibold text-gray-700 dark:text-gray-300">Description</th>
                      <th className="px-6 py-4 text-right text-sm font-semibold text-gray-700 dark:text-gray-300">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-200 dark:divide-gray-700">
                    {filteredItems.map((item, index) => {
                      const key = `${item._type}-${item.id}`;
                      const isBL = item._type === 'bl';
                      const dateStr = item._date;
                      const isOld = dateStr && (new Date() - new Date(dateStr)) > (15 * 24 * 60 * 60 * 1000) && item.status !== 'sent';

                      return (
                        <tr key={key} onClick={rowClick(() => handleEdit(item))} className={`${ROW_CLICK_CLASS} hover:bg-gradient-to-r hover:from-blue-50 hover:to-indigo-50 dark:hover:from-blue-900/20 dark:hover:to-indigo-900/20 transition-all duration-200 ${
                          isOld ? 'bg-red-100 dark:bg-red-900/20 border-l-4 border-l-red-500' : index % 2 === 0 ? 'bg-white/50 dark:bg-gray-800/50' : 'bg-gray-50/50 dark:bg-gray-900/30'
                        }`}>
                          <td className="px-6 py-4 whitespace-nowrap">
                            <div className="flex items-center gap-2">
                              <span className={`font-mono text-sm font-bold flex items-center gap-2 ${
                                isBL ? 'text-orange-600' : 'bg-gradient-to-r from-teal-500 to-blue-600 bg-clip-text text-transparent'
                              }`}>
                                {['signed', 'completed', 'sent'].includes(item.status) && (
                                  <span
                                    className={`inline-flex h-2.5 w-2.5 rounded-full flex-shrink-0 ${invoiceIndicator(item.invoice_id).dot}`}
                                    title={invoiceIndicator(item.invoice_id).title}
                                  />
                                )}
                                {item._number}
                                {isDeduction(item.invoice_id) && (
                                  <span
                                    className="inline-flex px-1.5 py-0.5 text-[10px] font-semibold rounded-full bg-violet-100 dark:bg-violet-900/40 text-violet-700 dark:text-violet-300"
                                    title="Fermé par déduction (aucune facture)"
                                  >
                                    {DEDUCTION_LABEL}
                                  </span>
                                )}
                                {!isBL && item.has_active_session && (
                                  <span className="relative flex h-3 w-3" title="Session en cours">
                                    <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-yellow-400 opacity-75"></span>
                                    <span className="relative inline-flex rounded-full h-3 w-3 bg-yellow-500"></span>
                                  </span>
                                )}
                              </span>
                              {isBL && item._hasBackorder && (
                                <span className="bg-amber-100 dark:bg-amber-900/40 text-amber-700 dark:text-amber-300 text-[10px] font-bold px-1.5 py-0.5 rounded" title="Backorder en cours">
                                  BO
                                </span>
                              )}
                              {isBL && item._isFollowUp && (
                                <span className="text-[10px] text-blue-600 dark:text-blue-400 font-medium" title="BL de suivi backorder">
                                  Suite
                                </span>
                              )}
                              {isBL && item.no_signature && (
                                <span className="bg-teal-100 dark:bg-teal-900/40 text-teal-700 dark:text-teal-300 text-[10px] font-bold px-1.5 py-0.5 rounded" title="Expédié sans signature du client (colis)">
                                  Sans sign.
                                </span>
                              )}
                            </div>
                          </td>
                          <td className="px-6 py-4">
                            <span className="text-gray-900 dark:text-gray-100 font-medium">{item._clientName}</span>
                          </td>
                          <td className="px-6 py-4 whitespace-nowrap">
                            <div className="flex items-center text-sm">
                              <Calendar className="mr-2 text-teal-500" size={14} />
                              <span className="font-medium">{formatDate(dateStr)}</span>
                            </div>
                          </td>
                          <td className="px-6 py-4 whitespace-nowrap text-sm">
                            {!isBL ? (
                              <span className="bg-gradient-to-r from-green-400 to-teal-500 bg-clip-text text-transparent font-bold">
                                {formatHoursToHM(item.total_hours)}
                              </span>
                            ) : (
                              <span className="text-orange-600 font-medium flex items-center gap-1">
                                <Package size={14} /> Livraison
                              </span>
                            )}
                          </td>
                          <td className="px-6 py-4 whitespace-nowrap">
                            <div className="flex flex-col items-start gap-1">
                              <span className={`inline-flex px-3 py-1 text-xs font-semibold rounded-full ${getStatusColor(item.status)}`}>
                                {getStatusLabel(item.status)}
                              </span>
                              <EmailStatusBadge send={emailSendFor(item)} />
                            </div>
                          </td>
                          <td className="px-6 py-4 text-sm text-gray-600 dark:text-gray-400 w-48">
                            <div title={item._description || 'Aucune description'} className="cursor-pointer">
                              {truncateText(item._description, 60)}
                            </div>
                          </td>
                          <td className="px-6 py-4 whitespace-nowrap text-right text-sm font-medium">
                            <div className="flex items-center justify-end space-x-2">
                              {lastSendRejected(item) && (
                                <button
                                  type="button"
                                  onClick={() => handleResendEmail(item)}
                                  disabled={actionLoading[key] === 'sending'}
                                  className="bg-red-600 text-white hover:bg-red-700 p-2 rounded-lg transition-all duration-200 disabled:opacity-50 flex items-center gap-1 text-xs font-semibold"
                                  title={`Dernier courriel rejeté${emailSendFor(item)?.status_detail ? `: ${emailSendFor(item).status_detail}` : ''} — renvoyer`}
                                >
                                  <Send size={16} /> Renvoyer
                                </button>
                              )}
                              {canPrintBL(item) && (
                                <button
                                  type="button"
                                  onClick={() => handlePrintBL(item)}
                                  className="bg-teal-100 dark:bg-teal-900/40 text-teal-700 dark:text-teal-300 hover:bg-teal-200 dark:hover:bg-teal-900/60 p-2 rounded-lg transition-all duration-200"
                                  title="Imprimer le BL (PDF)"
                                >
                                  <Printer size={16} />
                                </button>
                              )}
                              {canDelete(item.status) && (
                                <button
                                  onClick={(e) => { e.stopPropagation(); handleDelete(item); }}
                                  className="bg-red-100 dark:bg-red-900/40 text-red-600 dark:text-red-400 hover:bg-red-200 dark:hover:bg-red-900/60 hover:text-red-700 p-2 rounded-lg transition-all duration-200"
                                  title="Supprimer"
                                  disabled={actionLoading[key]}
                                >
                                  {actionLoading[key] === 'deleting' ? (
                                    <div className="animate-spin rounded-full h-4 w-4 border-b-2 border-red-600"></div>
                                  ) : (
                                    <Trash2 size={16} />
                                  )}
                                </button>
                              )}
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
