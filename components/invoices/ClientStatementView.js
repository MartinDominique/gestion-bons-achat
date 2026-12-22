/**
 * @file components/invoices/ClientStatementView.js
 * @description Vue détaillée de l'état de compte d'un client (modale plein écran)
 *              - Liste des factures impayées (solde, retard, intérêts, vieillissement)
 *              - Saisie d'un paiement (chèque/virement/comptant) couvrant une ou
 *                plusieurs factures, avec escompte 2% optionnel par facture
 *              - Historique des paiements appliqués (suppression possible)
 *              - Destinataire affiché dans la barre du bas (avant même d'ouvrir l'envoi)
 *              - Envoi par courriel: destinataires du dossier client à cocher (nom + rôle),
 *                ajout d'adresses hors dossier, récapitulatif « Envoi à », et mémorisation
 *                automatique des nouvelles adresses au dossier client
 *              - Date du relevé sélectionnable (ex. 31 juillet): l'écran, l'aperçu PDF et
 *                le courriel montrent alors le compte tel qu'il était à cette date
 *              - Case « Facturer les intérêts de retard »: décochée = relevé sans intérêts
 *                (geste commercial pour un bon client en léger retard)
 *              - Notes de crédit (factures à total négatif): affichées en vert avec le
 *                badge « Crédit », déduites du solde, réglables par un remboursement ou
 *                l'application du crédit (montant négatif)
 *              - Deux dates, deux rôles: le RELEVÉ (retard, intérêts, vieillissement, PDF,
 *                courriel) est calculé à la date du relevé; la SAISIE D'UN PAIEMENT (retard,
 *                intérêt couru, escompte de chaque facture cochée) et l'historique des
 *                paiements sont calculés à la date du paiement (saisie en différé possible)
 *              - Section « Historique » (StatementHistory.js): relevés envoyés (quand, à qui,
 *                quoi, PDF) et tous les paiements reçus, factures payées comprises; mention
 *                « Relevé envoyé 3× · dernier 15 nov. » sur chaque facture due
 *              - Mobile-first: champs numériques auto-select, touch targets 44px
 * @version 1.15.0
 * @date 2026-12-22
 * @changelog
 *   1.15.0 - Suivi de livraison des courriels: après l'envoi du relevé, suivi actif 3 min (EmailDeliveryStatus:
 *            « accepté par le serveur du destinataire » → « rejeté » si Resend change d'avis); pastille du statut
 *            sur chaque relevé de l'historique; bandeau rouge si le DERNIER relevé envoyé a été rejeté (raison +
 *            marche à suivre, renvoi par « Envoyer le relevé… »)
 *   1.14.0 - Historique des relevés envoyés et des paiements (demande Martin 2026-12-19, pour
 *            documenter ce qui a été envoyé aux clients qui paient mal avant de charger des
 *            intérêts): section « Historique » sous la liste (visible même si le compte est à
 *            jour), chargée via /api/statements/[clientId]/history et rafraîchie après un envoi,
 *            un paiement ou une suppression; sur chaque facture due, « Relevé envoyé n× · dernier
 *            <date> »; avertissement si l'envoi est parti sans que l'historique soit enregistré
 *   1.13.0 - Retard à la date du paiement (demande Martin 2026-12-03): une facture cochée
 *            affiche « Au paiement du 25 nov.: 4 j de retard · intérêt couru 0,59 $ » (ou
 *            « reçu avant l'échéance ») calculé avec la date saisie, en plus du retard du
 *            relevé; l'escompte 2 % compte les jours entre la facture et le PAIEMENT (avant:
 *            la date du jour, ni relevé ni paiement) avec l'admissibilité selon la condition
 *            « 2% 10 »; chaque paiement de l'historique indique « reçu n j après l'échéance »
 *            / « avant l'échéance »; avis si le paiement est daté après la date du relevé
 *            (il n'apparaîtra pas sur ce relevé) ou dans le futur. Calculs: lib/utils/paymentDelay.js
 *   1.12.0 - Compte payeur commun: relevé combiné de plusieurs fiches client (ex. usines
 *            U1 + U2) sous un seul nom; pastille de la fiche d'origine sur chaque facture,
 *            rappel « Regroupe: … » en en-tête, courriels des autres fiches proposés
 *            comme destinataires (non cochés). Un paiement se répartit sur les factures
 *            cochées, peu importe la fiche
 *   1.11.0 - En-tête: pastille « Conditions: Net 30 jours » toujours affichée (condition de
 *            la fiche client, sinon défaut des Paramètres — même source que le PDF)
 *   1.10.0 - Après un paiement enregistré: écran de confirmation (montant, factures, mode)
 *            pendant quelques secondes, puis fermeture automatique de la fiche client →
 *            retour direct à la liste des états de compte. Bouton « Rester sur ce client »
 *            pour annuler la fermeture (ex. autre paiement à saisir)
 *   1.9.0 - Messages succès/erreur en toast flottant (components/Toast.js) au lieu d'une bande
 *           sous l'en-tête: le contenu ne bouge plus quand le message apparaît/disparaît
 *   1.8.0 - Anti-double paiement: après une ERREUR d'enregistrement, l'état de compte est
 *           rechargé (l'écran ne montre plus une facture « impayée » alors que le paiement
 *           est passé côté serveur → plus de 2e saisie en double); message d'erreur avec
 *           le détail serveur; refus local d'un montant supérieur au solde de la facture
 *   1.7.0 - Factures de crédit visibles au relevé: tuile « Crédits au dossier », solde net
 *           (vert si créditeur), badge « Crédit » par ligne, escompte masqué sur un crédit
 *           et saisie d'un règlement de crédit (montant négatif)
 *   1.6.0 - Destinataire visible sans ouvrir la fenêtre: ligne « Envoi à … — modifier » dans
 *           la barre du bas (cliquable, ouvre le choix des destinataires); bouton renommé
 *           « Envoyer le relevé… » pour signaler qu'une fenêtre s'ouvre avant tout envoi
 *   1.5.0 - Fenêtre d'envoi refaite: rôle affiché par adresse (Facturation/Principal/#2/#3/
 *           Administration/Supplémentaire), ajout de plusieurs adresses hors dossier
 *           (pastilles retirables), case « Ajouter au dossier client » (save_to_client),
 *           récapitulatif « Envoi à (n) » + copie au bureau
 *   1.4.0 - Case à cocher « Facturer les intérêts de retard » (décochée = aucun intérêt sur
 *           l'écran, l'aperçu PDF et le courriel); remise à cochée à chaque rechargement
 *   1.3.0 - Sélecteur « Date du relevé » (+ raccourcis Aujourd'hui / Fin du mois dernier),
 *           transmis à l'aperçu PDF et à l'envoi courriel (as_of)
 *   1.2.0 - Mode de paiement Interac ajouté (liste partagée lib/constants/paymentMethods)
 *           + pastilles sous le nom du client (mode de paiement habituel, conditions de
 *           paiement) et pré-sélection du mode habituel à la saisie d'un paiement
 *   1.1.0 - Rendu via portail (document.body) pour échapper au conteneur
 *           overflow-hidden + backdrop-blur de l'onglet (en-tête/boutons coupés)
 *   1.0.0 - Version initiale (module État de compte client)
 */

'use client';

import { useState, useEffect, useCallback, useRef, useMemo } from 'react';
import { createPortal } from 'react-dom';
import {
  X, RefreshCw, CheckCircle, Trash2, Send, Eye,
  DollarSign, Clock, Mail, Plus, CreditCard, Calendar,
} from 'lucide-react';
import { PAYMENT_METHODS, paymentMethodLabel } from '../../lib/constants/paymentMethods';
import { paymentTermsDefinition } from '../../lib/constants/paymentTerms';
import { paymentDelay, delayLabel, interestForDays, daysBetween } from '../../lib/utils/paymentDelay';
import Toast from '../Toast';
import StatementHistory from './StatementHistory';
import EmailDeliveryStatus from '../email/EmailDeliveryStatus';
import { useEmailSendStatuses } from '../email/useEmailSendStatuses';
import { isErrorStatus, emailStatusSentence } from '../../lib/utils/emailStatus';

const METHODS = PAYMENT_METHODS;

// Durée d'affichage de la confirmation de paiement avant la fermeture automatique
const PAYMENT_CONFIRM_MS = 3000;

const BUCKET_LABELS = {
  current: 'Courant',
  d1_30: '1-30 jours',
  d31_60: '31-60 jours',
  d61_90: '61-90 jours',
  d90_plus: '90+ jours',
};

// Date du jour au fuseau Québec (évite le décalage UTC en soirée)
const todayStr = () =>
  new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Toronto',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date());

// Dernier jour du mois précédent (raccourci « fin du mois dernier »)
const endOfLastMonthStr = () => {
  const [y, m] = todayStr().split('-').map(Number);
  const d = new Date(Date.UTC(y, m - 1, 0)); // jour 0 du mois courant = dernier jour du mois précédent
  return d.toISOString().split('T')[0];
};

const fmtCurrency = (amount) =>
  new Intl.NumberFormat('fr-CA', { style: 'currency', currency: 'CAD' }).format(amount || 0);

const MONTHS_FR = ['', 'jan.', 'fév.', 'mars', 'avr.', 'mai', 'juin', 'juil.', 'août', 'sept.', 'oct.', 'nov.', 'déc.'];
const fmtDate = (dateStr) => {
  if (!dateStr) return '-';
  const [y, m, d] = dateStr.split('-');
  return `${parseInt(d)} ${MONTHS_FR[parseInt(m)]} ${y}`;
};

export default function ClientStatementView({ clientId, onClose, onChanged }) {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [success, setSuccess] = useState(null);
  const [busy, setBusy] = useState(false);
  const [mounted, setMounted] = useState(false);
  // Confirmation après paiement: { total, invoices: [N°...], method } → fermeture auto
  const [paymentDone, setPaymentDone] = useState(null);

  // Date du relevé (« au »): par défaut aujourd'hui, modifiable (ex. 31 juillet)
  const [asOf, setAsOf] = useState(todayStr());
  const isPastStatement = asOf !== todayStr();

  // Intérêts de retard: facturés par défaut, décochable (bon client en léger retard)
  const [chargeInterest, setChargeInterest] = useState(true);

  useEffect(() => { setMounted(true); }, []);

  // Paiement en cours de saisie (partagé entre les factures cochées)
  const [pay, setPay] = useState({
    payment_date: todayStr(),
    method: 'cheque',
    reference: '',
    notes: '',
  });
  // Allocations par facture: { [invoiceId]: { selected, amount, escompte } }
  const [alloc, setAlloc] = useState({});

  // Envoi du relevé
  const [showSend, setShowSend] = useState(false);
  const [selectedEmails, setSelectedEmails] = useState([]);
  const [customEmail, setCustomEmail] = useState('');
  // Adresses ajoutées à la volée (hors dossier client) + mémorisation au dossier
  const [extraEmails, setExtraEmails] = useState([]);
  const [saveToClient, setSaveToClient] = useState(true);

  // Historique (relevés envoyés + paiements): chargé à part, jamais bloquant pour le relevé
  const [history, setHistory] = useState(null);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [historyError, setHistoryError] = useState(null);

  // Suivi de livraison: statut du courriel de chaque relevé envoyé (journal email_sends) + dernier envoi
  const statementSendIds = useMemo(() => (history?.sends || []).map(s => s.id), [history]);
  const { byDocument: statementSendStatuses, reload: reloadStatementSendStatuses } = useEmailSendStatuses('statement', statementSendIds);
  const [lastEmailSend, setLastEmailSend] = useState(null);
  const lastSendRejected = useMemo(() => {
    const last = history?.sends?.[0];
    const st = last ? statementSendStatuses[last.id] : null;
    return st && isErrorStatus(st.status) ? { send: last, status: st } : null;
  }, [history, statementSendStatuses]);
  const [pdfBusy, setPdfBusy] = useState(null);

  const loadHistory = useCallback(async () => {
    setHistoryLoading(true);
    setHistoryError(null);
    try {
      const res = await fetch(`/api/statements/${clientId}/history`);
      const json = await res.json();
      if (json.success) setHistory(json.data);
      else setHistoryError(json.error || 'Historique indisponible');
    } catch (err) {
      setHistoryError('Historique indisponible (connexion)');
    } finally {
      setHistoryLoading(false);
    }
  }, [clientId]);

  useEffect(() => { loadHistory(); }, [loadHistory]);

  // PDF d'un relevé déjà envoyé (URL signée fraîche, bucket privé)
  const openSendPdf = async (sendId) => {
    setPdfBusy(sendId);
    try {
      const res = await fetch(`/api/statements/${clientId}/history?pdf=${sendId}`);
      const json = await res.json();
      if (json.success && json.pdf_url) window.open(json.pdf_url, '_blank');
      else setError(json.error || 'PDF indisponible');
    } catch (err) {
      setError('Erreur de connexion');
    } finally {
      setPdfBusy(null);
    }
  };

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(`/api/statements/${clientId}?as_of=${asOf}`);
      const json = await res.json();
      if (json.success) {
        setData(json.data);
        // Repartir du comportement normal (intérêts facturés) à chaque rechargement
        setChargeInterest(true);
        // Pré-sélectionner le mode de paiement habituel du client (fiche client)
        const usual = json.data?.client?.preferred_payment_method;
        if (usual) setPay(p => ({ ...p, method: usual }));
        // Réinitialiser les allocations
        const a = {};
        (json.data.invoices || []).forEach(inv => {
          a[inv.id] = { selected: false, amount: '', escompte: false };
        });
        setAlloc(a);
      } else {
        setError(json.error || 'Erreur de chargement');
      }
    } catch (err) {
      setError('Erreur de connexion');
    } finally {
      setLoading(false);
    }
  }, [clientId, asOf]);

  useEffect(() => { load(); }, [load]);

  // Messages succès/erreur: toasts flottants (fermeture auto gérée par <Toast>)
  const clearSuccess = useCallback(() => setSuccess(null), []);
  const clearError = useCallback(() => setError(null), []);

  // Paiement confirmé: laisser la confirmation visible quelques secondes, puis fermer
  // la fiche client pour revenir à la liste des états de compte.
  // (ref: onClose change à chaque rendu du parent, ce qui relancerait le délai)
  const onCloseRef = useRef(onClose);
  useEffect(() => { onCloseRef.current = onClose; }, [onClose]);
  useEffect(() => {
    if (!paymentDone) return;
    const t = setTimeout(() => onCloseRef.current?.(), PAYMENT_CONFIRM_MS);
    return () => clearTimeout(t);
  }, [paymentDone]);

  // Escompte 2% = 2% du sous-total (avant taxes) de la facture (jamais sur un crédit)
  const discountFor = (inv) =>
    inv.is_credit ? 0 : Math.round((Number(inv.subtotal) || 0) * 0.02 * 100) / 100;

  const toggleSelect = (inv) => {
    setAlloc(prev => {
      const cur = prev[inv.id] || {};
      const selected = !cur.selected;
      return {
        ...prev,
        [inv.id]: {
          selected,
          escompte: cur.escompte || false,
          amount: selected && !cur.amount ? String(inv.balance.toFixed(2)) : cur.amount,
        },
      };
    });
  };

  const setAmount = (invId, value) => {
    setAlloc(prev => ({ ...prev, [invId]: { ...prev[invId], amount: value } }));
  };

  const toggleEscompte = (inv) => {
    setAlloc(prev => {
      const cur = prev[inv.id] || {};
      const escompte = !cur.escompte;
      const disc = discountFor(inv);
      // Si escompte activé: montant à payer = solde - escompte
      const amount = escompte
        ? String(Math.max(0, inv.balance - disc).toFixed(2))
        : String(inv.balance.toFixed(2));
      return { ...prev, [inv.id]: { ...cur, escompte, selected: true, amount } };
    });
  };

  const selectedInvoices = (data?.invoices || []).filter(inv => alloc[inv.id]?.selected);
  const paymentTotal = selectedInvoices.reduce(
    (s, inv) => s + (parseFloat(alloc[inv.id]?.amount) || 0), 0
  );

  const submitPayment = async () => {
    if (selectedInvoices.length === 0) {
      setError('Sélectionnez au moins une facture à payer');
      return;
    }
    // Vérification locale avant tout appel: un paiement ne peut pas dépasser le solde
    // (une facture ordinaire s'encaisse au plus jusqu'à son solde; un crédit se règle
    // au plus jusqu'à son montant). Évite un surpaiement qui deviendrait un « crédit ».
    for (const inv of selectedInvoices) {
      const a = alloc[inv.id];
      const signed = (parseFloat(a.amount) || 0) + (a.escompte ? discountFor(inv) : 0);
      const over = inv.is_credit ? signed < inv.balance - 0.01 : signed > inv.balance + 0.01;
      if (over) {
        setError(`Facture ${inv.invoice_number}: le montant (${fmtCurrency(signed)}) dépasse le solde restant (${fmtCurrency(inv.balance)}).`);
        return;
      }
    }
    setBusy(true);
    setError(null);
    let recordedCount = 0;
    let recordedTotal = 0;
    const recordedNumbers = [];
    const methodUsed = pay.method;
    try {
      for (const inv of selectedInvoices) {
        const a = alloc[inv.id];
        const amount = parseFloat(a.amount) || 0;
        const discount = a.escompte ? discountFor(inv) : 0;
        // Un crédit se règle par un montant négatif (remboursement / application)
        if (Math.abs(amount) < 0.005 && discount <= 0) continue;
        let json;
        try {
          const res = await fetch('/api/invoice-payments', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              invoice_id: inv.id,
              amount,
              discount_applied: discount,
              payment_date: pay.payment_date,
              method: pay.method,
              reference: pay.reference,
              notes: pay.notes,
            }),
          });
          json = await res.json();
        } catch (netErr) {
          // Réponse jamais reçue: le serveur a peut-être quand même enregistré le paiement.
          json = { success: false, error: 'Erreur de connexion — vérifiez ci-dessous si le paiement est passé avant de le ressaisir' };
        }
        if (!json.success) {
          const detail = json.details ? ` (${json.details})` : '';
          const before = recordedCount > 0
            ? ` Les ${recordedCount} paiement(s) précédent(s) de cette saisie ont été enregistrés.`
            : '';
          const message = `Facture ${inv.invoice_number}: ${json.error || 'erreur'}${detail}${before}`;
          // Recharger pour afficher l'état RÉEL du compte (un paiement passé côté serveur
          // malgré l'erreur disparaît de la liste: impossible de le saisir une 2e fois).
          // load() efface l'erreur: le message est posé APRÈS le rechargement.
          await load();
          onChanged?.();
          setError(message);
          setBusy(false);
          return;
        }
        recordedCount += 1;
        recordedTotal += amount;
        recordedNumbers.push(inv.invoice_number);
      }
      setPay({
        payment_date: todayStr(),
        method: data?.client?.preferred_payment_method || 'cheque',
        reference: '',
        notes: '',
      });
      onChanged?.();
      if (recordedCount > 0) {
        // Confirmation plein cadre puis fermeture automatique (voir useEffect)
        setPaymentDone({ total: recordedTotal, invoices: recordedNumbers, method: methodUsed });
      } else {
        await load();
      }
    } catch (err) {
      setError('Erreur de connexion');
    } finally {
      setBusy(false);
    }
  };

  const deletePayment = async (paymentId, invoiceNumber) => {
    if (!confirm(`Supprimer ce paiement de la facture ${invoiceNumber}?\n\nCette action est irréversible.`)) return;
    setBusy(true);
    try {
      const res = await fetch(`/api/invoice-payments/${paymentId}`, { method: 'DELETE' });
      const json = await res.json();
      if (json.success) {
        setSuccess('Paiement supprimé');
        await load();
        loadHistory();
        onChanged?.();
      } else {
        setError(json.error || 'Erreur suppression');
      }
    } catch (err) {
      setError('Erreur de connexion');
    } finally {
      setBusy(false);
    }
  };

  const previewStatement = async () => {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(`/api/statements/${clientId}/send-email`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ print_only: true, as_of: asOf, include_interest: chargeInterest }),
      });
      const json = await res.json();
      if (json.success) {
        if (json.pdf_url) window.open(json.pdf_url, '_blank');
        else setError('PDF généré mais URL indisponible');
      } else {
        setError(json.error || 'Erreur génération PDF');
      }
    } catch (err) {
      setError('Erreur de connexion');
    } finally {
      setBusy(false);
    }
  };

  const sendStatement = async () => {
    // Inclure une adresse tapée mais pas encore ajoutée (évite de la perdre)
    const pending = customEmail.trim();
    const emails = [...selectedEmails, ...extraEmails];
    if (pending && !emails.some(e => e.toLowerCase() === pending.toLowerCase())) {
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(pending)) {
        setError('Adresse courriel invalide');
        return;
      }
      emails.push(pending);
    }
    if (emails.length === 0) {
      setError('Sélectionnez au moins un destinataire');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(`/api/statements/${clientId}/send-email`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          emails,
          as_of: asOf,
          include_interest: chargeInterest,
          save_to_client: saveToClient,
        }),
      });
      const json = await res.json();
      if (json.success) {
        setSuccess(json.message || 'État de compte envoyé');
        if (json.warning) setError(json.warning);
        setShowSend(false);
        setCustomEmail('');
        setExtraEmails([]);
        // Suivi de livraison (3 min): accepté par le serveur du destinataire → rejeté si Resend change d'avis
        setLastEmailSend({
          ...(json.email_send || {}),
          recipients: Array.isArray(json.sentTo) ? json.sentTo.join(', ') : '',
          at: Date.now(),
        });
        // Le relevé vient d'être envoyé: l'historique a une ligne de plus
        loadHistory();
        // Le dossier client vient d'être enrichi: recharger pour proposer les nouvelles adresses
        if (json.saved_emails?.length > 0) load();
      } else {
        setError(json.error || 'Erreur envoi');
      }
    } catch (err) {
      setError('Erreur de connexion');
    } finally {
      setBusy(false);
    }
  };

  // Destinataires disponibles (courriels du dossier client, incl. adresses supplémentaires)
  const availableEmails = (() => {
    const c = data?.client;
    if (!c) return [];
    const items = [
      { email: c.email_billing, label: 'Facturation', role: 'Facturation' },
      { email: c.email, label: c.contact_name || 'Contact principal', role: 'Principal' },
      { email: c.email_2, label: c.contact_name_2 || 'Contact #2', role: 'Contact #2' },
      { email: c.email_3, label: c.contact_name_3 || 'Contact #3', role: 'Contact #3' },
      { email: c.email_admin, label: c.contact_name_admin || 'Administration', role: 'Administration' },
      ...(Array.isArray(c.additional_emails) ? c.additional_emails : []).map(a => ({
        email: a?.email,
        label: a?.label || 'Administration',
        role: 'Supplémentaire',
      })),
      // Compte payeur commun: courriels des autres fiches du groupe
      ...(Array.isArray(data?.group?.emails) ? data.group.emails : []),
    ].filter(x => x.email);
    // Dédoublonner par adresse (insensible à la casse)
    const seen = new Set();
    return items.filter(x => {
      const k = x.email.trim().toLowerCase();
      if (seen.has(k)) return false;
      seen.add(k);
      return true;
    });
  })();

  // Adresse pré-cochée à l'envoi: facturation en priorité, sinon la première du dossier
  const defaultRecipient = availableEmails.find(e => e.role === 'Facturation') || availableEmails[0];

  const openSend = () => {
    const def = defaultRecipient;
    setSelectedEmails(def ? [def.email] : []);
    setCustomEmail('');
    setExtraEmails([]);
    setSaveToClient(true);
    setShowSend(true);
  };

  const toggleEmail = (email) => {
    setSelectedEmails(prev => prev.includes(email) ? prev.filter(e => e !== email) : [...prev, email]);
  };

  // Adresses hors dossier client ajoutées à la volée
  const knownEmail = (email) => {
    const k = email.trim().toLowerCase();
    return availableEmails.some(e => e.email.trim().toLowerCase() === k)
      || extraEmails.some(e => e.toLowerCase() === k);
  };

  const addExtraEmail = () => {
    const value = customEmail.trim();
    if (!value) return;
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value)) {
      setError('Adresse courriel invalide');
      return;
    }
    if (knownEmail(value)) {
      setError('Cette adresse est déjà dans la liste');
      return;
    }
    setExtraEmails(prev => [...prev, value]);
    setCustomEmail('');
    setError(null);
  };

  const removeExtraEmail = (email) => {
    setExtraEmails(prev => prev.filter(e => e !== email));
  };

  // Liste définitive des destinataires (dossier coché + ajouts)
  const finalRecipients = [...selectedEmails, ...extraEmails];
  // Adresses qui seront mémorisées au dossier client
  const newForClient = extraEmails.filter(e => !availableEmails.some(
    a => a.email.trim().toLowerCase() === e.toLowerCase()
  ));

  const rawTotals = data?.totals || {
    balance: 0, charges: 0, credits: 0, interest: 0,
    total_with_interest: 0, open_count: 0, credit_count: 0,
  };
  // Notes de crédit au dossier (factures à total négatif encore ouvertes)
  const hasCredits = (rawTotals.credit_count || 0) > 0;
  const isCreditBalance = (rawTotals.balance || 0) < -0.005;
  // Intérêts non facturés: le total à payer se limite au solde des factures
  const totals = chargeInterest
    ? rawTotals
    : { ...rawTotals, interest: 0, total_with_interest: rawTotals.balance };
  const waivedInterest = chargeInterest ? 0 : rawTotals.interest;
  const aging = data?.aging || {};

  if (!mounted) return null;

  const modalContent = (
    <div className="fixed inset-0 z-50 bg-black/50 flex items-stretch sm:items-center justify-center sm:p-4 overflow-y-auto">
      <div className="relative bg-white dark:bg-gray-900 w-full sm:max-w-5xl sm:rounded-2xl shadow-2xl flex flex-col max-h-screen sm:max-h-[95vh]">
        {/* Confirmation de paiement (recouvre la fiche, puis fermeture automatique) */}
        {paymentDone && (
          <div
            role="status"
            aria-live="polite"
            className="absolute inset-0 z-20 flex flex-col items-center justify-center gap-3 px-6 text-center bg-white/95 dark:bg-gray-900/95 sm:rounded-2xl"
          >
            <CheckCircle className="w-16 h-16 text-emerald-500" />
            <p className="text-xl font-bold text-gray-900 dark:text-gray-100">Paiement enregistré</p>
            <p className="text-2xl font-semibold text-emerald-600 dark:text-emerald-400">
              {fmtCurrency(paymentDone.total)}
            </p>
            <p className="text-sm text-gray-600 dark:text-gray-400">
              {data?.client?.name ? `${data.client.name} · ` : ''}
              {paymentMethodLabel(paymentDone.method)}
              {' · '}
              {paymentDone.invoices.length > 1 ? 'Factures ' : 'Facture '}
              {paymentDone.invoices.join(', ')}
            </p>
            <p className="text-xs text-gray-500 dark:text-gray-400">
              Retour à la liste des états de compte…
            </p>
            <div className="w-48 h-1.5 rounded-full bg-gray-200 dark:bg-gray-700 overflow-hidden">
              <div
                className="h-full bg-emerald-500"
                style={{ animation: `payment-confirm-bar ${PAYMENT_CONFIRM_MS}ms linear forwards` }}
              />
            </div>
            <style>{`@keyframes payment-confirm-bar { from { width: 0% } to { width: 100% } }`}</style>
            <div className="flex flex-wrap justify-center gap-2 mt-2">
              <button
                type="button"
                onClick={() => onClose?.()}
                className="min-h-[44px] px-4 py-2 rounded-lg text-sm font-medium bg-emerald-600 text-white hover:bg-emerald-700"
              >
                Fermer maintenant
              </button>
              <button
                type="button"
                onClick={() => { setPaymentDone(null); load(); }}
                className="min-h-[44px] px-4 py-2 rounded-lg text-sm font-medium border border-gray-300 dark:border-gray-600 text-gray-700 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-800"
              >
                Rester sur ce client
              </button>
            </div>
          </div>
        )}

        {/* Header */}
        <div className="flex items-center justify-between px-4 sm:px-6 py-4 border-b dark:border-gray-700 bg-gradient-to-r from-emerald-600 to-teal-600 sm:rounded-t-2xl">
          <div className="flex items-center gap-3 min-w-0">
            <DollarSign className="w-6 h-6 text-white flex-shrink-0" />
            <div className="min-w-0">
              <h2 className="text-lg font-bold text-white truncate">État de compte</h2>
              <p className="text-emerald-50 text-sm truncate">{data?.client?.name || '...'}</p>
              {data?.group?.is_group && (
                <p className="text-emerald-100 text-xs truncate" title={data.group.members.map(m => m.name).join(' + ')}>
                  Regroupe: {data.group.members.map(m => m.name).join(' + ')}
                </p>
              )}
              {/* Description du client: mode de paiement habituel + conditions */}
              <div className="flex flex-wrap items-center gap-1.5 mt-1">
                <span className="inline-flex items-center gap-1 bg-white/20 text-white text-[11px] sm:text-xs px-2 py-0.5 rounded-full">
                  <CreditCard className="w-3 h-3" />
                  Paiement habituel:{' '}
                  {data?.client?.preferred_payment_method
                    ? paymentMethodLabel(data.client.preferred_payment_method)
                    : 'non spécifié'}
                </span>
                {(data?.payment_terms || data?.client?.payment_terms) && (
                  <span className="inline-flex items-center gap-1 bg-white/20 text-white text-[11px] sm:text-xs px-2 py-0.5 rounded-full">
                    <Clock className="w-3 h-3" />
                    Conditions: {data.payment_terms || data.client.payment_terms}
                  </span>
                )}
              </div>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-2 rounded-lg text-white hover:bg-white/20 transition-colors"
            title="Fermer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Date du relevé (« au ») */}
        <div className="px-4 sm:px-6 py-3 border-b dark:border-gray-700 bg-gray-50 dark:bg-gray-800/50">
          <div className="flex flex-wrap items-center gap-2">
            <label
              htmlFor="statement-as-of"
              className="text-sm font-medium text-gray-700 dark:text-gray-300 inline-flex items-center gap-1.5"
            >
              <Calendar className="w-4 h-4 text-gray-500 dark:text-gray-400" />
              Date du relevé
            </label>
            <input
              id="statement-as-of"
              type="date"
              value={asOf}
              max={todayStr()}
              onChange={(e) => { if (e.target.value) setAsOf(e.target.value); }}
              disabled={busy}
              className="min-h-[44px] px-3 py-2 border border-gray-300 dark:border-gray-600 rounded-lg text-sm bg-white dark:bg-gray-800 text-gray-900 dark:text-gray-100 disabled:opacity-50"
            />
            <button
              type="button"
              onClick={() => setAsOf(endOfLastMonthStr())}
              disabled={busy}
              className="min-h-[44px] px-3 py-2 rounded-lg text-sm font-medium border border-gray-300 dark:border-gray-600 text-gray-700 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-700 transition-colors disabled:opacity-50"
              title="Dernier jour du mois précédent"
            >
              Fin du mois dernier
            </button>
            {isPastStatement && (
              <button
                type="button"
                onClick={() => setAsOf(todayStr())}
                disabled={busy}
                className="min-h-[44px] px-3 py-2 rounded-lg text-sm font-medium border border-gray-300 dark:border-gray-600 text-gray-700 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-700 transition-colors disabled:opacity-50"
              >
                Aujourd&apos;hui
              </button>
            )}
          </div>
          {/* Intérêts de retard: facturés ou non (geste commercial) */}
          {rawTotals.interest > 0 && (
            <label className="mt-2 flex items-start gap-2.5 cursor-pointer select-none min-h-[44px] py-1">
              <input
                type="checkbox"
                checked={chargeInterest}
                onChange={(e) => setChargeInterest(e.target.checked)}
                disabled={busy}
                className="w-5 h-5 mt-0.5 rounded accent-emerald-600 flex-shrink-0"
              />
              <span className="text-sm text-gray-700 dark:text-gray-300">
                Facturer les intérêts de retard
                <span className="text-gray-500 dark:text-gray-400">
                  {' '}({data?.interest_rate}%/an ={' '}
                  {fmtCurrency(rawTotals.interest)})
                </span>
                {!chargeInterest && (
                  <span className="block text-xs text-emerald-700 dark:text-emerald-400 mt-0.5">
                    Intérêts retirés: le relevé, l&apos;aperçu PDF et le courriel n&apos;en feront
                    aucune mention. Total à payer: {fmtCurrency(rawTotals.balance)}.
                  </span>
                )}
              </span>
            </label>
          )}
          {isPastStatement && (
            <p className="mt-2 text-xs sm:text-sm text-amber-700 dark:text-amber-400 flex items-start gap-1.5">
              <Clock className="w-4 h-4 flex-shrink-0 mt-0.5" />
              <span>
                Relevé au <strong>{fmtDate(asOf)}</strong> : les factures émises après cette date et les
                paiements reçus après cette date sont exclus. L&apos;aperçu PDF et le courriel utilisent
                cette même date.
              </span>
            </p>
          )}
        </div>

        {/* Messages: toasts flottants (aucune place prise dans la modale → rien ne bouge) */}
        <Toast message={success} type="success" onClose={clearSuccess} />
        <Toast message={error} type="error" onClose={clearError} />

        {/* Body */}
        <div className="flex-1 overflow-y-auto px-4 sm:px-6 py-4 space-y-5">
          {/* Suivi de livraison du relevé qui vient d'être envoyé */}
          {lastEmailSend && (
            <EmailDeliveryStatus
              key={lastEmailSend.resend_id || lastEmailSend.at}
              resendId={lastEmailSend.resend_id}
              recipients={lastEmailSend.recipients}
              documentLabel={lastEmailSend.document_label}
              journalWarning={lastEmailSend.journal_warning}
              onStatus={() => reloadStatementSendStatuses()}
            />
          )}
          {/* Dernier relevé envoyé REJETÉ par le serveur du client: le client ne l'a pas reçu */}
          {lastSendRejected && (
            <div className="rounded-xl border border-red-300 dark:border-red-800 bg-red-50 dark:bg-red-900/30 px-4 py-3 text-sm text-red-900 dark:text-red-100" role="alert">
              <p className="font-semibold">
                Dernier état de compte NON reçu par le client ({fmtDate(lastSendRejected.send.sent_at)}
                {lastSendRejected.send.sent_to?.length ? ` à ${lastSendRejected.send.sent_to.join(', ')}` : ''})
              </p>
              <p className="mt-0.5">{emailStatusSentence(lastSendRejected.status.status, lastSendRejected.status.status_detail)}</p>
              <p className="mt-1 text-xs text-red-800 dark:text-red-200">
                Vérifier l&apos;adresse courriel du client. Si le rejet est dur (adresse inexistante, politique de
                l&apos;organisation), retirer l&apos;adresse de la liste Suppressions de Resend avant de renvoyer, sinon
                le renvoi rebondit aussitôt. Puis « Envoyer le relevé… » ci-dessous.
              </p>
            </div>
          )}
          {loading ? (
            <div className="p-8 text-center">
              <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-emerald-600 mx-auto"></div>
              <p className="mt-3 text-gray-600 dark:text-gray-400">Chargement...</p>
            </div>
          ) : !data || data.invoices.length === 0 ? (
            <div className="p-8 text-center">
              <CheckCircle className="w-12 h-12 text-green-400 mx-auto mb-3" />
              <p className="text-gray-700 dark:text-gray-300 text-lg">
                Aucune facture impayée ni crédit{isPastStatement ? ` au ${fmtDate(asOf)}` : ''}
              </p>
              <p className="text-gray-500 dark:text-gray-500 text-sm mt-1">
                {isPastStatement
                  ? 'Aucun solde dû à cette date. Changez la date du relevé pour voir une autre période.'
                  : 'Le compte de ce client est à jour.'}
              </p>
            </div>
          ) : (
            <>
              {/* Bandeau résumé */}
              <div className={`grid grid-cols-2 gap-3 ${hasCredits ? 'sm:grid-cols-5' : 'sm:grid-cols-4'}`}>
                <div className="bg-gray-50 dark:bg-gray-800 rounded-lg p-3">
                  <div className="text-xs text-gray-500 dark:text-gray-400">Solde dû</div>
                  <div className={`text-lg font-bold ${
                    isCreditBalance ? 'text-emerald-600 dark:text-emerald-400' : 'text-gray-900 dark:text-gray-100'
                  }`}>{fmtCurrency(totals.balance)}</div>
                  {isCreditBalance && (
                    <div className="text-[10px] text-emerald-700 dark:text-emerald-400">crédit en faveur du client</div>
                  )}
                </div>
                {hasCredits && (
                  <div className="bg-emerald-50 dark:bg-emerald-900/20 rounded-lg p-3">
                    <div className="text-xs text-emerald-700 dark:text-emerald-400">Crédits au dossier</div>
                    <div className="text-lg font-bold text-emerald-700 dark:text-emerald-300">
                      − {fmtCurrency(rawTotals.credits)}
                    </div>
                    <div className="text-[10px] text-emerald-700 dark:text-emerald-400">
                      {rawTotals.credit_count} note(s) de crédit
                    </div>
                  </div>
                )}
                <div className="bg-gray-50 dark:bg-gray-800 rounded-lg p-3">
                  <div className="text-xs text-gray-500 dark:text-gray-400">Intérêts ({data.interest_rate}%/an)</div>
                  <div className={`text-lg font-bold ${
                    chargeInterest
                      ? 'text-amber-600 dark:text-amber-400'
                      : 'text-gray-400 dark:text-gray-500 line-through'
                  }`}>
                    {fmtCurrency(chargeInterest ? totals.interest : waivedInterest)}
                  </div>
                  {!chargeInterest && (
                    <div className="text-[10px] text-emerald-700 dark:text-emerald-400">non facturés</div>
                  )}
                </div>
                <div className="bg-emerald-50 dark:bg-emerald-900/20 rounded-lg p-3">
                  <div className="text-xs text-emerald-700 dark:text-emerald-400">Total à payer</div>
                  <div className="text-lg font-bold text-emerald-700 dark:text-emerald-300">{fmtCurrency(totals.total_with_interest)}</div>
                </div>
                <div className="bg-gray-50 dark:bg-gray-800 rounded-lg p-3">
                  <div className="text-xs text-gray-500 dark:text-gray-400">Factures dues</div>
                  <div className="text-lg font-bold text-gray-900 dark:text-gray-100">{totals.open_count}</div>
                </div>
              </div>

              {/* Vieillissement */}
              <div>
                <h3 className="text-sm font-semibold text-gray-700 dark:text-gray-300 mb-2">Vieillissement des comptes</h3>
                <div className="grid grid-cols-5 gap-1 text-center">
                  {['current', 'd1_30', 'd31_60', 'd61_90', 'd90_plus'].map(k => (
                    <div key={k} className={`rounded-lg p-2 border ${
                      k === 'd90_plus' && aging[k] > 0
                        ? 'border-red-300 bg-red-50 dark:bg-red-900/20 dark:border-red-800'
                        : 'border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-gray-800'
                    }`}>
                      <div className="text-[10px] sm:text-xs text-gray-500 dark:text-gray-400">{BUCKET_LABELS[k]}</div>
                      <div className="text-xs sm:text-sm font-semibold text-gray-900 dark:text-gray-100">{fmtCurrency(aging[k])}</div>
                    </div>
                  ))}
                </div>
              </div>

              {/* Saisie d'un paiement */}
              <div className="border border-emerald-200 dark:border-emerald-800 rounded-xl p-3 sm:p-4 bg-emerald-50/40 dark:bg-emerald-900/10">
                <h3 className="text-sm font-semibold text-gray-800 dark:text-gray-200 mb-3 flex items-center gap-2">
                  <Plus className="w-4 h-4" /> Enregistrer un paiement reçu
                </h3>
                <div className="grid grid-cols-1 sm:grid-cols-4 gap-2 mb-3">
                  <div>
                    <label className="block text-xs text-gray-500 dark:text-gray-400 mb-1">Date</label>
                    <input
                      type="date"
                      value={pay.payment_date}
                      onChange={(e) => setPay(p => ({ ...p, payment_date: e.target.value }))}
                      className="w-full px-2 py-2 rounded-lg border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-800 text-gray-900 dark:text-gray-100 text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-xs text-gray-500 dark:text-gray-400 mb-1">Méthode</label>
                    <select
                      value={pay.method}
                      onChange={(e) => setPay(p => ({ ...p, method: e.target.value }))}
                      className="w-full px-2 py-2 rounded-lg border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-800 text-gray-900 dark:text-gray-100 text-sm"
                    >
                      {METHODS.map(m => <option key={m.value} value={m.value}>{m.label}</option>)}
                    </select>
                    {data?.client?.preferred_payment_method && (
                      <p className="text-[11px] text-gray-500 dark:text-gray-400 mt-1">
                        Habituel: {paymentMethodLabel(data.client.preferred_payment_method)}
                      </p>
                    )}
                  </div>
                  <div>
                    <label className="block text-xs text-gray-500 dark:text-gray-400 mb-1">N° chèque / virement</label>
                    <input
                      type="text"
                      value={pay.reference}
                      onChange={(e) => setPay(p => ({ ...p, reference: e.target.value }))}
                      onFocus={(e) => e.target.select()}
                      placeholder="Ex: 1042"
                      autoCorrect="off" autoCapitalize="off" spellCheck={false}
                      className="w-full px-2 py-2 rounded-lg border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-800 text-gray-900 dark:text-gray-100 text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-xs text-gray-500 dark:text-gray-400 mb-1">Note (optionnel)</label>
                    <input
                      type="text"
                      value={pay.notes}
                      onChange={(e) => setPay(p => ({ ...p, notes: e.target.value }))}
                      onFocus={(e) => e.target.select()}
                      autoCorrect="on" autoCapitalize="sentences" spellCheck={true}
                      className="w-full px-2 py-2 rounded-lg border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-800 text-gray-900 dark:text-gray-100 text-sm"
                    />
                  </div>
                </div>
                <p className="text-xs text-gray-500 dark:text-gray-400 mb-1">
                  Cochez les factures réglées par ce paiement, ajustez le montant appliqué au besoin (paiement partiel possible).
                </p>
                <p className="text-xs text-gray-500 dark:text-gray-400">
                  Le retard, l&apos;intérêt couru et l&apos;escompte d&apos;une facture cochée sont calculés à la{' '}
                  <strong className="text-gray-700 dark:text-gray-300">date du paiement</strong> ci-dessus
                  (saisie en différé possible), pas à la date du relevé.
                </p>
                {pay.payment_date && pay.payment_date > asOf && (
                  <p className="mt-2 text-xs font-medium text-amber-700 dark:text-amber-400">
                    Paiement daté après la date du relevé ({fmtDate(asOf)}): il sera bien enregistré, mais
                    n&apos;apparaîtra pas sur ce relevé (la facture y restera due). Mettez le relevé à
                    « Aujourd&apos;hui » pour le voir.
                  </p>
                )}
                {pay.payment_date && pay.payment_date > todayStr() && (
                  <p className="mt-1 text-xs font-medium text-amber-700 dark:text-amber-400">
                    Date de paiement dans le futur: vérifiez la date reçue.
                  </p>
                )}
              </div>

              {/* Liste des factures impayées */}
              <div className="space-y-2">
                {data.invoices.map(inv => {
                  const a = alloc[inv.id] || {};
                  const disc = discountFor(inv);
                  const isCredit = !!inv.is_credit;
                  // Situation À LA DATE DU PAIEMENT saisie (pas à la date du relevé)
                  const atPay = paymentDelay(inv.due_date, pay.payment_date);
                  const accrued = isCredit ? 0 : interestForDays(inv.balance, atPay.late, data?.interest_rate);
                  // Escompte: jours entre la facture et le paiement + admissibilité (« 2% 10 »)
                  const dSince = daysBetween(inv.invoice_date, pay.payment_date);
                  const termsDef = paymentTermsDefinition(inv.payment_terms || data?.payment_terms);
                  const discountDays = termsDef?.discount_days || null;
                  const discountOk = discountDays !== null && dSince !== null ? dSince <= discountDays : null;
                  // Relevés déjà envoyés contenant cette facture (historique)
                  const sentInfo = history?.invoice_sends?.[inv.id] || null;
                  return (
                    <div
                      key={inv.id}
                      className={`rounded-xl border p-3 transition-colors ${
                        a.selected
                          ? 'border-emerald-400 dark:border-emerald-600 bg-emerald-50/60 dark:bg-emerald-900/15'
                          : isCredit
                            ? 'border-emerald-200 dark:border-emerald-800 bg-emerald-50/30 dark:bg-emerald-900/10'
                            : 'border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800'
                      }`}
                    >
                      <div className="flex items-start gap-3">
                        <input
                          type="checkbox"
                          checked={!!a.selected}
                          onChange={() => toggleSelect(inv)}
                          className="mt-1 w-5 h-5 rounded accent-emerald-600 flex-shrink-0"
                        />
                        <div className="flex-1 min-w-0">
                          <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                            <span className="font-mono font-bold text-gray-900 dark:text-gray-100">
                              {isCredit ? 'Crédit' : 'Facture'} {inv.invoice_number}
                            </span>
                            {inv.source_number && (
                              <span className="text-xs text-gray-500 dark:text-gray-400 font-mono">{inv.source_number}</span>
                            )}
                            {inv.client_label && (
                              <span className="inline-flex items-center rounded-full bg-sky-100 dark:bg-sky-900/40 text-sky-700 dark:text-sky-300 text-xs font-medium px-2 py-0.5">
                                {inv.client_label}
                              </span>
                            )}
                            {isCredit ? (
                              <span className="inline-flex items-center rounded-full bg-emerald-100 dark:bg-emerald-900/40 text-emerald-700 dark:text-emerald-300 text-xs font-medium px-2 py-0.5">
                                Crédit au client
                              </span>
                            ) : inv.days_overdue > 0 ? (
                              <span className="inline-flex items-center gap-1 text-xs font-medium text-red-600 dark:text-red-400">
                                <Clock className="w-3 h-3" /> {inv.days_overdue} j de retard
                              </span>
                            ) : (
                              <span className="text-xs text-gray-400">Échéance {fmtDate(inv.due_date)}</span>
                            )}
                          </div>
                          <div className="flex flex-wrap gap-x-4 gap-y-0.5 mt-1 text-xs text-gray-600 dark:text-gray-400">
                            <span>Date: {fmtDate(inv.invoice_date)}</span>
                            <span>Total: {fmtCurrency(inv.total)}</span>
                            {Math.abs(inv.amount_paid) > 0.005 && (
                              <span>{isCredit ? 'Déjà appliqué' : 'Déjà payé'}: {fmtCurrency(inv.amount_paid)}</span>
                            )}
                            <span className={`font-semibold ${
                              isCredit ? 'text-emerald-700 dark:text-emerald-400' : 'text-gray-900 dark:text-gray-100'
                            }`}>Solde: {fmtCurrency(inv.balance)}</span>
                            {inv.interest > 0 && (
                              <span className={chargeInterest
                                ? 'text-amber-600 dark:text-amber-400'
                                : 'text-gray-400 dark:text-gray-500 line-through'}>
                                Intérêt: {fmtCurrency(inv.interest)}
                              </span>
                            )}
                            {sentInfo && (
                              <span
                                className="inline-flex items-center gap-1 text-indigo-700 dark:text-indigo-300"
                                title="Nombre de relevés envoyés par courriel où cette facture figurait"
                              >
                                <Send className="w-3 h-3" />
                                Relevé envoyé {sentInfo.count}× · dernier {fmtDate(String(sentInfo.last_sent_at).slice(0, 10))}
                              </span>
                            )}
                          </div>

                          {/* Paiements déjà appliqués */}
                          {inv.payments && inv.payments.length > 0 && (
                            <div className="mt-2 space-y-1">
                              {inv.payments.map(p => (
                                <div key={p.id} className="flex items-center gap-2 text-xs text-gray-500 dark:text-gray-400">
                                  <CheckCircle className="w-3 h-3 text-green-500 flex-shrink-0" />
                                  <span>
                                    {fmtDate(p.payment_date)} — {fmtCurrency(p.amount)}
                                    {p.discount_applied > 0 && ` (+ escompte ${fmtCurrency(p.discount_applied)})`}
                                    {' '}· {METHODS.find(m => m.value === p.method)?.label || p.method}
                                    {p.reference && ` #${p.reference}`}
                                    {!isCredit && delayLabel(inv.due_date, p.payment_date) && (
                                      <span className={
                                        paymentDelay(inv.due_date, p.payment_date).late > 0
                                          ? 'text-red-500 dark:text-red-400'
                                          : 'text-emerald-600 dark:text-emerald-400'
                                      }>
                                        {' '}· {delayLabel(inv.due_date, p.payment_date)}
                                      </span>
                                    )}
                                  </span>
                                  <button
                                    onClick={() => deletePayment(p.id, inv.invoice_number)}
                                    disabled={busy}
                                    className="ml-auto p-1 rounded text-red-500 hover:bg-red-50 dark:hover:bg-red-900/30 disabled:opacity-50"
                                    title="Supprimer ce paiement"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                  </button>
                                </div>
                              ))}
                            </div>
                          )}

                          {/* Situation à la date du paiement (≠ date du relevé) */}
                          {a.selected && !isCredit && (
                            <div className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs">
                              <span className="inline-flex items-center gap-1 text-gray-600 dark:text-gray-400">
                                <Clock className="w-3 h-3" />
                                Au paiement du <strong className="text-gray-800 dark:text-gray-200">{fmtDate(pay.payment_date)}</strong>:
                              </span>
                              {atPay.status === 'late' ? (
                                <span className="font-medium text-red-600 dark:text-red-400">
                                  {atPay.late} j de retard
                                  {accrued > 0 && ` · intérêt couru ${fmtCurrency(accrued)}`}
                                </span>
                              ) : atPay.status === 'early' ? (
                                <span className="font-medium text-emerald-700 dark:text-emerald-400">
                                  reçu {atPay.early} j avant l&apos;échéance ({fmtDate(inv.due_date)})
                                </span>
                              ) : atPay.status === 'on_time' ? (
                                <span className="font-medium text-emerald-700 dark:text-emerald-400">
                                  reçu le jour de l&apos;échéance
                                </span>
                              ) : (
                                <span className="text-amber-600 dark:text-amber-400">date de paiement invalide</span>
                              )}
                              {atPay.status !== 'unknown' && atPay.late !== inv.days_overdue && (
                                <span className="text-gray-400 dark:text-gray-500">
                                  (relevé au {fmtDate(asOf)}: {inv.days_overdue > 0 ? `${inv.days_overdue} j de retard` : 'pas en retard'})
                                </span>
                              )}
                            </div>
                          )}

                          {/* Saisie montant si sélectionnée */}
                          {a.selected && (
                            <div className="mt-2 flex flex-wrap items-end gap-3">
                              <div>
                                <label className="block text-xs text-gray-500 dark:text-gray-400 mb-1">
                                  {isCredit ? 'Montant du crédit réglé (négatif)' : 'Montant appliqué'}
                                </label>
                                <div className="relative">
                                  <span className="absolute left-2 top-1/2 -translate-y-1/2 text-sm text-gray-400">$</span>
                                  <input
                                    type="number"
                                    step="0.01"
                                    {...(isCredit ? { max: 0 } : { min: 0 })}
                                    value={a.amount}
                                    onChange={(e) => setAmount(inv.id, e.target.value)}
                                    onFocus={(e) => e.target.select()}
                                    inputMode="decimal"
                                    className="w-32 pl-5 pr-2 py-2 rounded-lg border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-800 text-gray-900 dark:text-gray-100 text-sm"
                                  />
                                </div>
                                {isCredit && (
                                  <p className="text-[11px] text-gray-500 dark:text-gray-400 mt-1 max-w-[16rem]">
                                    Crédit remboursé au client ou appliqué à une autre facture: le crédit
                                    disparaît alors du relevé.
                                  </p>
                                )}
                              </div>
                              {!isCredit && (
                                <label className="flex items-center gap-2 cursor-pointer py-2">
                                  <input
                                    type="checkbox"
                                    checked={!!a.escompte}
                                    onChange={() => toggleEscompte(inv)}
                                    className="w-4 h-4 rounded accent-emerald-600"
                                  />
                                  <span className="text-xs text-gray-700 dark:text-gray-300">
                                    Escompte 2% ({fmtCurrency(disc)})
                                    {dSince !== null && (
                                      <span className="text-gray-400"> · payé {dSince} j après la facture</span>
                                    )}
                                    {discountOk === true && (
                                      <span className="text-emerald-600 dark:text-emerald-400"> · admissible (≤ {discountDays} j)</span>
                                    )}
                                    {discountOk === false && (
                                      <span className="text-amber-600 dark:text-amber-400"> · hors délai (&gt; {discountDays} j)</span>
                                    )}
                                  </span>
                                </label>
                              )}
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

          {/* Historique: relevés envoyés + paiements reçus (aussi quand le compte est à jour) */}
          {!loading && data && (
            <StatementHistory
              history={history}
              loading={historyLoading}
              error={historyError}
              onOpenPdf={openSendPdf}
              pdfBusy={pdfBusy}
              sendStatuses={statementSendStatuses}
            />
          )}
        </div>

        {/* Footer actions */}
        {!loading && data && data.invoices.length > 0 && (
          <div className="border-t dark:border-gray-700 px-4 sm:px-6 py-3 bg-gray-50 dark:bg-gray-800/50 sm:rounded-b-2xl space-y-2">
            {/* Qui recevra le relevé (modifiable à l'envoi) */}
            <div className="flex flex-col sm:flex-row sm:items-center gap-1 sm:gap-3">
              <button
                type="button"
                onClick={openSend}
                disabled={busy}
                className="text-left text-xs sm:text-sm text-gray-600 dark:text-gray-400 flex items-start sm:items-center gap-1.5 min-w-0 hover:text-indigo-700 dark:hover:text-indigo-400 transition-colors disabled:opacity-50"
                title="Choisir les destinataires"
              >
                <Mail className="w-4 h-4 flex-shrink-0 mt-0.5 sm:mt-0" />
                {defaultRecipient ? (
                  <span className="min-w-0">
                    Envoi à <strong className="text-gray-900 dark:text-gray-100">{defaultRecipient.email}</strong>
                    <span className="text-gray-500 dark:text-gray-500"> ({defaultRecipient.role})</span>
                    {availableEmails.length > 1 && (
                      <span className="text-gray-500 dark:text-gray-500">
                        {' '}+ {availableEmails.length - 1} autre{availableEmails.length > 2 ? 's' : ''} au dossier
                      </span>
                    )}
                    <span className="underline decoration-dotted"> — modifier</span>
                  </span>
                ) : (
                  <span className="text-amber-600 dark:text-amber-400">
                    Aucun courriel au dossier client — à saisir à l&apos;envoi
                  </span>
                )}
              </button>
              {selectedInvoices.length > 0 && (
                <div className="text-sm text-gray-700 dark:text-gray-300 sm:ml-auto">
                  {selectedInvoices.length} facture(s) · Paiement total: <strong>{fmtCurrency(paymentTotal)}</strong>
                </div>
              )}
            </div>

            <div className="flex flex-col sm:flex-row items-stretch sm:items-center sm:justify-end gap-2">
            <button
              onClick={submitPayment}
              disabled={busy || selectedInvoices.length === 0}
              className="min-h-[44px] bg-emerald-600 text-white px-4 py-2 rounded-lg text-sm font-medium hover:bg-emerald-700 transition-colors inline-flex items-center justify-center gap-2 disabled:opacity-50"
            >
              {busy ? <RefreshCw className="w-4 h-4 animate-spin" /> : <DollarSign className="w-4 h-4" />}
              Enregistrer le paiement
            </button>
            <button
              onClick={previewStatement}
              disabled={busy}
              className="min-h-[44px] bg-blue-100 dark:bg-blue-900/30 text-blue-700 dark:text-blue-400 px-4 py-2 rounded-lg text-sm font-medium hover:bg-blue-200 dark:hover:bg-blue-900/50 transition-colors inline-flex items-center justify-center gap-2 disabled:opacity-50"
            >
              <Eye className="w-4 h-4" /> Aperçu PDF
            </button>
            <button
              onClick={openSend}
              disabled={busy}
              className="min-h-[44px] bg-indigo-600 text-white px-4 py-2 rounded-lg text-sm font-medium hover:bg-indigo-700 transition-colors inline-flex items-center justify-center gap-2 disabled:opacity-50"
            >
              <Send className="w-4 h-4" /> Envoyer le relevé…
            </button>
            </div>
          </div>
        )}
      </div>

      {/* Sous-modale envoi */}
      {showSend && (
        <div className="fixed inset-0 z-[60] bg-black/50 flex items-center justify-center p-4" onClick={() => setShowSend(false)}>
          <div className="bg-white dark:bg-gray-900 rounded-2xl shadow-2xl w-full max-w-md p-5" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-lg font-bold text-gray-900 dark:text-gray-100 flex items-center gap-2">
                <Mail className="w-5 h-5" /> Envoyer l&apos;état de compte
              </h3>
              <button onClick={() => setShowSend(false)} className="p-2 rounded-lg text-gray-500 hover:bg-gray-100 dark:hover:bg-gray-800">
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="mb-3 rounded-lg bg-indigo-50 dark:bg-indigo-900/20 border border-indigo-200 dark:border-indigo-800 px-3 py-2 text-sm text-indigo-800 dark:text-indigo-300 flex items-center gap-2">
              <Calendar className="w-4 h-4 flex-shrink-0" />
              <span>
                Relevé au <strong>{fmtDate(asOf)}</strong> · {rawTotals.open_count || 0} facture(s)
                {hasCredits && <> · {rawTotals.credit_count} crédit(s) (− {fmtCurrency(rawTotals.credits)})</>} ·{' '}
                {fmtCurrency(totals.total_with_interest)}
                {!chargeInterest && rawTotals.interest > 0 && (
                  <span className="block text-xs mt-0.5">
                    Sans intérêts de retard ({fmtCurrency(rawTotals.interest)} non facturés)
                  </span>
                )}
              </span>
            </div>
            <p className="text-sm text-gray-600 dark:text-gray-400 mb-2">Courriels au dossier client:</p>
            <div className="space-y-2 mb-3">
              {availableEmails.length === 0 && (
                <p className="text-sm text-amber-600 dark:text-amber-400">Aucun courriel au dossier client. Ajoutez une adresse ci-dessous.</p>
              )}
              {availableEmails.map(e => (
                <label key={e.email} className="flex items-center gap-3 p-2 rounded-lg border border-gray-200 dark:border-gray-700 cursor-pointer hover:bg-gray-50 dark:hover:bg-gray-800 min-h-[44px]">
                  <input
                    type="checkbox"
                    checked={selectedEmails.includes(e.email)}
                    onChange={() => toggleEmail(e.email)}
                    className="w-5 h-5 rounded accent-indigo-600 flex-shrink-0"
                  />
                  <span className="min-w-0 flex-1">
                    <span className="block text-sm font-medium text-gray-900 dark:text-gray-100 truncate">{e.email}</span>
                    <span className="block text-xs text-gray-500 dark:text-gray-400 truncate">
                      {e.label}{e.label !== e.role ? ` · ${e.role}` : ''}
                    </span>
                  </span>
                </label>
              ))}
            </div>

            {/* Adresses ajoutées à la volée */}
            <div className="mb-3">
              <label htmlFor="statement-extra-email" className="block text-xs text-gray-500 dark:text-gray-400 mb-1">
                Ajouter une autre adresse (hors dossier)
              </label>
              <div className="flex gap-2">
                <input
                  id="statement-extra-email"
                  type="email"
                  value={customEmail}
                  onChange={(e) => setCustomEmail(e.target.value)}
                  onFocus={(e) => e.target.select()}
                  onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); addExtraEmail(); } }}
                  placeholder="courriel@exemple.com"
                  inputMode="email"
                  autoCorrect="off" autoCapitalize="off" spellCheck={false}
                  className="flex-1 min-h-[44px] px-3 py-2 rounded-lg border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-800 text-gray-900 dark:text-gray-100 text-sm"
                />
                <button
                  type="button"
                  onClick={addExtraEmail}
                  disabled={!customEmail.trim()}
                  className="min-h-[44px] px-3 rounded-lg text-sm font-medium bg-gray-100 dark:bg-gray-700 text-gray-700 dark:text-gray-200 hover:bg-gray-200 dark:hover:bg-gray-600 inline-flex items-center gap-1 disabled:opacity-50"
                >
                  <Plus className="w-4 h-4" /> Ajouter
                </button>
              </div>
              {extraEmails.length > 0 && (
                <div className="flex flex-wrap gap-1.5 mt-2">
                  {extraEmails.map(e => (
                    <span key={e} className="inline-flex items-center gap-1 bg-indigo-100 dark:bg-indigo-900/40 text-indigo-800 dark:text-indigo-300 text-xs px-2 py-1 rounded-full">
                      {e}
                      <button
                        type="button"
                        onClick={() => removeExtraEmail(e)}
                        className="p-0.5 rounded-full hover:bg-indigo-200 dark:hover:bg-indigo-800"
                        title="Retirer"
                      >
                        <X className="w-3 h-3" />
                      </button>
                    </span>
                  ))}
                </div>
              )}
            </div>

            {/* Mémoriser au dossier client */}
            {newForClient.length > 0 && (
              <label className="flex items-start gap-2.5 mb-3 cursor-pointer select-none min-h-[44px] py-1">
                <input
                  type="checkbox"
                  checked={saveToClient}
                  onChange={(e) => setSaveToClient(e.target.checked)}
                  className="w-5 h-5 mt-0.5 rounded accent-emerald-600 flex-shrink-0"
                />
                <span className="text-sm text-gray-700 dark:text-gray-300">
                  Ajouter {newForClient.length > 1 ? 'ces adresses' : 'cette adresse'} au dossier client
                  <span className="block text-xs text-gray-500 dark:text-gray-400 mt-0.5">
                    {data?.client?.email_admin
                      ? 'Sera enregistrée comme adresse d\u2019administration supplémentaire.'
                      : 'Le champ Administration du dossier est vide: l\u2019adresse ira là.'}
                  </span>
                </span>
              </label>
            )}

            {/* Récapitulatif: à qui ça part */}
            <div className="mb-4 rounded-lg border border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-gray-800/50 px-3 py-2">
              <div className="text-xs font-medium text-gray-500 dark:text-gray-400 mb-1">
                Envoi à ({finalRecipients.length})
              </div>
              {finalRecipients.length === 0 ? (
                <p className="text-sm text-amber-600 dark:text-amber-400">Aucun destinataire sélectionné</p>
              ) : (
                <ul className="space-y-0.5">
                  {finalRecipients.map(e => (
                    <li key={e} className="text-sm text-gray-900 dark:text-gray-100 truncate flex items-center gap-1.5">
                      <Mail className="w-3 h-3 flex-shrink-0 text-gray-400" /> {e}
                    </li>
                  ))}
                </ul>
              )}
              <p className="text-xs text-gray-500 dark:text-gray-400 mt-1">+ copie au bureau</p>
            </div>
            <div className="flex gap-2 justify-end">
              <button onClick={() => setShowSend(false)} className="min-h-[44px] px-4 py-2 rounded-lg text-sm font-medium bg-gray-100 dark:bg-gray-700 text-gray-700 dark:text-gray-200 hover:bg-gray-200 dark:hover:bg-gray-600">
                Annuler
              </button>
              <button
                onClick={sendStatement}
                disabled={busy || (finalRecipients.length === 0 && !customEmail.trim())}
                className="min-h-[44px] px-4 py-2 rounded-lg text-sm font-medium bg-indigo-600 text-white hover:bg-indigo-700 inline-flex items-center gap-2 disabled:opacity-50"
              >
                {busy ? <RefreshCw className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
                Envoyer
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );

  return createPortal(modalContent, document.body);
}
