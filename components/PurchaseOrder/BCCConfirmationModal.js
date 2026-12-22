/**
 * @file components/PurchaseOrder/BCCConfirmationModal.js
 * @description Modal de confirmation de commande client (BCC)
 *              - Affiche les articles du BA avec quantités commandées, B/O, livrées
 *              - Permet d'ajouter un délai de livraison par article
 *              - Sélection des destinataires email (contacts client)
 *              - Génère un PDF BCC et l'envoie par email via l'API
 * @version 1.9.0
 * @date 2026-12-22
 * @changelog
 *   1.9.0 - Suivi de livraison: après l'envoi, suivi actif 3 min (EmailDeliveryStatus); pastille du statut
 *           (Livré / Rejeté + raison) sur chaque BCC de l'historique (par identifiant Resend)
 *   1.8.1 - Fusion des items non-inventaire dans `products` (un seul type de produit): ne lit plus que la table `products`
 *   1.8.0 - Fix inventaire: « En Main » affichait le stock BRUT (stock_qty) même si ce stock était
 *           déjà réservé sur un BT/BL non signé d'un autre dossier (ex. 151 m de fil « en main »
 *           alors que 152 m étaient sur un BL brouillon). Désormais:
 *           - Colonne « Dispo » = en main − réservé (BT/BL draft/ready_for_signature) via
 *             /api/inventory/reservations; les réservations des BT/BL liés au MÊME BA sont
 *             exclues (c'est la commande de ce client). Détail « x en main − y rés. » affiché.
 *           - B/O = max(B/O fournisseur, manque réel = qté cmd − livrée − dispo), plafonné à la
 *             qté commandée. Le PDF client reçoit la quantité disponible dans « En Main ».
 *           - Si les réservations ne se chargent pas: avertissement + stock brut (ancien calcul).
 *   1.7.0 - Destinataires: TOUS les courriels du dossier client sont proposés (Facturation,
 *           Principal, Contact #2, Contact #3, Administration, adresses supplémentaires) —
 *           le contact #3 et les adresses supplémentaires n'apparaissaient pas
 *   1.6.1 - Fix B/O: plafonne la quantité B/O affichée au client à la quantité commandée par le client
 *           (évite d'afficher les unités commandées en surplus au fournisseur pour l'inventaire)
 *   1.6.0 - Quantité éditable dans BCC: modifie aussi la quantité dans l'onglet Articles du BA
 *   1.5.1 - Ajout attributs autoCorrect/autoCapitalize/spellCheck sur textarea notes
 *   1.5.0 - Ajout support dark mode
 *   1.4.0 - Ajout comptabilisation des BL (delivery_note_materials) dans colonne "Livrée"
 *   1.3.0 - Historique BCC détaillé: articles dépliables (code, qté, délai) + bouton "Renvoyer" orange
 *   1.2.0 - Fix B/O: lecture vraies réceptions (supplier_purchase_receipts) + ajout colonne "En Main" (stock)
 *   1.1.0 - Ajout affichage historique des envois BCC precedents
 *   1.0.0 - Version initiale - Création du modal BCC
 */

import React, { useState, useEffect, useMemo } from 'react';
import { supabase } from '../../lib/supabase';
import { X, Send, Loader2, Mail, Package, AlertCircle, FileText, Plus, Trash2, Clock, CheckCircle, ChevronDown, ChevronUp, RefreshCw } from 'lucide-react';
import EmailDeliveryStatus from '../email/EmailDeliveryStatus';
import EmailStatusBadge from '../email/EmailStatusBadge';
import { useEmailSendsByResendIds } from '../email/useEmailSendStatuses';

const BCCConfirmationModal = ({ isOpen, onClose, purchaseOrder, items: baItems, supplierPurchases, onBCCSent, onQuantityChange }) => {
  // États du formulaire BCC
  const [bccItems, setBccItems] = useState([]);
  const [recipientEmails, setRecipientEmails] = useState([]);
  const [newEmail, setNewEmail] = useState('');
  const [notes, setNotes] = useState('');
  const [isSending, setIsSending] = useState(false);
  const [sendResult, setSendResult] = useState(null);
  const [error, setError] = useState('');
  const [isLoading, setIsLoading] = useState(true);

  // État pour déplier/replier l'historique BCC
  const [expandedHistory, setExpandedHistory] = useState({});
  // Statut de livraison de chaque BCC déjà envoyé (journal email_sends, par identifiant Resend)
  const historySends = useEmailSendsByResendIds((purchaseOrder?.bcc_history || []).map(e => e.message_id).filter(Boolean));

  // Données du client
  const [clientData, setClientData] = useState(null);

  // Réservations BT/BL non chargées (repli sur le stock brut)
  const [reservationsWarning, setReservationsWarning] = useState('');

  // Charger les données au montage
  useEffect(() => {
    if (isOpen && purchaseOrder) {
      loadBCCData();
    }
  }, [isOpen, purchaseOrder]);

  /**
   * Charge toutes les données nécessaires pour le BCC:
   * - Articles du BA (baItems)
   * - Articles des AF liés (supplierPurchases)
   * - Quantités livrées (delivery_slips + delivery_slip_items)
   * - Contacts client
   */
  const loadBCCData = async () => {
    try {
      setIsLoading(true);
      setError('');
      setReservationsWarning('');

      // 1. Charger le client pour les contacts email
      let client = null;

      // Essayer par client_id d'abord, puis par client_name
      if (purchaseOrder.client_id) {
        const { data } = await supabase
          .from('clients')
          .select('*')
          .eq('id', purchaseOrder.client_id)
          .single();
        client = data;
      }

      if (!client && purchaseOrder.client_name) {
        const { data } = await supabase
          .from('clients')
          .select('*')
          .eq('name', purchaseOrder.client_name)
          .single();
        client = data;
      }

      if (client) {
        setClientData(client);
        // Pré-remplir les emails disponibles - ne pas pré-sélectionner
        // L'utilisateur choisira les destinataires
      }

      // Aussi récupérer l'email directement du BA si disponible
      if (purchaseOrder.client_email && !client?.email?.includes(purchaseOrder.client_email)) {
        // L'email du formulaire BA est différent, on le garde comme option
      }

      // 2. Charger les livraisons pour connaître les quantités déjà livrées
      let deliveredQuantities = {};
      if (purchaseOrder.id) {
        // 2a. Depuis les delivery_slips (ancien système)
        const { data: slips } = await supabase
          .from('delivery_slips')
          .select('id')
          .eq('purchase_order_id', purchaseOrder.id);

        if (slips && slips.length > 0) {
          const slipIds = slips.map(s => s.id);
          const { data: slipItems } = await supabase
            .from('delivery_slip_items')
            .select('product_id, quantity')
            .in('delivery_slip_id', slipIds);

          if (slipItems) {
            slipItems.forEach(si => {
              const key = si.product_id;
              deliveredQuantities[key] = (deliveredQuantities[key] || 0) + parseFloat(si.quantity || 0);
            });
          }
        }

        // 2b. Depuis les BL (delivery_notes) liés à ce BA
        const { data: linkedBLs } = await supabase
          .from('delivery_notes')
          .select('id')
          .eq('linked_po_id', purchaseOrder.id)
          .eq('status', 'sent');

        if (linkedBLs && linkedBLs.length > 0) {
          const blIds = linkedBLs.map(bl => bl.id);
          const { data: blMaterials } = await supabase
            .from('delivery_note_materials')
            .select('product_id, quantity')
            .in('delivery_note_id', blIds);

          if (blMaterials) {
            blMaterials.forEach(bm => {
              const key = bm.product_id;
              if (key) {
                deliveredQuantities[key] = (deliveredQuantities[key] || 0) + parseFloat(bm.quantity || 0);
              }
            });
          }
        }
      }

      // 3. Calculer les quantités en backorder depuis les AF + réceptions réelles
      let afQuantities = {}; // { product_id: { ordered: X, received: Y } }
      if (supplierPurchases && supplierPurchases.length > 0) {
        // Quantités commandées depuis les items AF
        supplierPurchases.forEach(sp => {
          if (sp.items && Array.isArray(sp.items)) {
            sp.items.forEach(afItem => {
              const code = afItem.product_id || afItem.code || afItem.sku || '';
              if (!code) return;
              if (!afQuantities[code]) {
                afQuantities[code] = { ordered: 0, received: 0 };
              }
              afQuantities[code].ordered += parseFloat(afItem.quantity || afItem.qty || 0);
            });
          }
        });

        // Quantités réellement reçues depuis supplier_purchase_receipts
        const afIds = supplierPurchases.map(sp => sp.id);
        const { data: receipts } = await supabase
          .from('supplier_purchase_receipts')
          .select('supplier_purchase_id, items_received')
          .in('supplier_purchase_id', afIds);

        (receipts || []).forEach(receipt => {
          (receipt.items_received || []).forEach(ri => {
            const code = ri.product_id || '';
            if (!code) return;
            if (!afQuantities[code]) {
              afQuantities[code] = { ordered: 0, received: 0 };
            }
            afQuantities[code].received += parseFloat(ri.quantity_received || 0);
          });
        });
      }

      // 3b. Charger le stock actuel des produits (En Main)
      let stockByProduct = {};
      const productCodes = (baItems || []).map(i => i.product_id).filter(Boolean);
      if (productCodes.length > 0) {
        const { data: productsStock } = await supabase
          .from('products')
          .select('product_id, stock_qty')
          .in('product_id', productCodes);

        (productsStock || []).forEach(p => {
          stockByProduct[p.product_id] = parseFloat(p.stock_qty) || 0;
        });

      }

      // 3c. Réservé sur BT/BL non signés (draft / ready_for_signature) — calcul serveur
      //     (supabaseAdmin, même source que « Réservé » de l'Inventaire). Un matériau
      //     réservé n'est PAS disponible pour ce client. Exception: les BT/BL liés au
      //     MÊME BA (c'est précisément la commande qu'on confirme), ignorés ici.
      //     Clé insensible à la casse: le BT/BL stocke product_id || product_code.
      const reservedByCode = {};
      try {
        const resResponse = await fetch('/api/inventory/reservations', { cache: 'no-store' });
        const resResult = resResponse.ok ? await resResponse.json() : null;
        if (!resResult?.success) {
          throw new Error(resResult?.error || `HTTP ${resResponse.status}`);
        }
        const currentPoId = purchaseOrder?.id != null ? String(purchaseOrder.id) : null;
        Object.entries(resResult.details || {}).forEach(([pid, docs]) => {
          const key = String(pid).trim().toUpperCase();
          (docs || []).forEach(d => {
            if (d.type !== 'BT' && d.type !== 'BL') return;
            if (currentPoId && d.linked_po_id != null && String(d.linked_po_id) === currentPoId) return;
            reservedByCode[key] = (reservedByCode[key] || 0) + (parseFloat(d.quantity) || 0);
          });
        });
      } catch (resErr) {
        console.error('Erreur chargement réservations BT/BL (BCC):', resErr);
        setReservationsWarning(
          'Réservations BT/BL non chargées: la colonne « Dispo » affiche le stock brut (en main), ' +
          'sans déduire les BT/BL non signés. Détail: ' + (resErr.message || resErr)
        );
      }

      // 4. Construire les items BCC à partir des articles du BA
      const bccData = (baItems || []).map(item => {
        const code = item.product_id || '';
        const qtyCmd = parseFloat(item.quantity || 0);
        const unitPrice = parseFloat(item.selling_price || 0);
        const qtyDelivered = deliveredQuantities[code] || 0;
        const afInfo = afQuantities[code] || { ordered: 0, received: 0 };
        const qtyOnHand = stockByProduct[code] || 0;
        const qtyReserved = reservedByCode[String(code).trim().toUpperCase()] || 0;
        // Disponible réel pour CE client = en main − réservé par d'autres BT/BL non signés
        const qtyAvailable = Math.max(0, qtyOnHand - qtyReserved);
        // B/O fournisseur: commandé à l'AF mais pas encore reçu
        const afBackorder = Math.max(0, afInfo.ordered - afInfo.received);
        // Manque réel: ce qu'il reste à livrer moins ce qui est disponible
        const shortage = Math.max(0, qtyCmd - qtyDelivered - qtyAvailable);
        // Le B/O affiché au client ne doit JAMAIS dépasser ce qu'il a commandé.
        // (On peut commander plus d'unités au fournisseur pour l'inventaire, mais
        //  ces unités supplémentaires ne concernent pas le client.)
        const qtyBackorder = Math.min(qtyCmd, Math.max(afBackorder, shortage));

        return {
          code: code,
          description: item.description || '',
          qty_ordered: qtyCmd,
          unit: item.unit || 'unité',
          unit_price: unitPrice,
          line_price: qtyCmd * unitPrice,
          qty_on_hand: qtyOnHand,
          qty_reserved: qtyReserved,
          qty_in_stock: qtyAvailable, // « Dispo » à l'écran, « En Main » sur le PDF client
          qty_backorder: qtyBackorder,
          qty_delivered: qtyDelivered,
          delivery_estimate: '',
          notes: '',
          include: true,
        };
      });

      setBccItems(bccData);
    } catch (err) {
      console.error('Erreur chargement données BCC:', err);
      setError('Erreur lors du chargement des données: ' + err.message);
    } finally {
      setIsLoading(false);
    }
  };

  // Calculer les totaux
  const totals = useMemo(() => {
    const includedItems = bccItems.filter(item => item.include);
    const subtotal = includedItems.reduce((sum, item) => sum + item.line_price, 0);
    const tps = subtotal * 0.05;
    const tvq = subtotal * 0.09975;
    const total = subtotal + tps + tvq;
    return { subtotal, tps, tvq, total };
  }, [bccItems]);

  // Mettre à jour un item BCC
  const updateBccItem = (index, field, value) => {
    setBccItems(prev => {
      const updated = [...prev];
      updated[index] = { ...updated[index], [field]: value };
      // Recalculer line_price si qty ou price changent
      if (field === 'qty_ordered' || field === 'unit_price') {
        const qty = field === 'qty_ordered' ? parseFloat(value) || 0 : updated[index].qty_ordered;
        const price = field === 'unit_price' ? parseFloat(value) || 0 : updated[index].unit_price;
        updated[index].line_price = qty * price;
      }
      // Propager le changement de quantité vers l'onglet Articles
      if (field === 'qty_ordered' && onQuantityChange) {
        onQuantityChange(updated[index].code, parseFloat(value) || 0);
      }
      return updated;
    });
  };

  // Gestion des emails
  const addEmail = () => {
    const email = newEmail.trim().toLowerCase();
    if (email && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) && !recipientEmails.includes(email)) {
      setRecipientEmails(prev => [...prev, email]);
      setNewEmail('');
    }
  };

  const removeEmail = (email) => {
    setRecipientEmails(prev => prev.filter(e => e !== email));
  };

  const toggleClientEmail = (email) => {
    if (recipientEmails.includes(email)) {
      removeEmail(email);
    } else {
      setRecipientEmails(prev => [...prev, email]);
    }
  };

  // Envoyer le BCC
  const sendBCC = async () => {
    if (recipientEmails.length === 0) {
      setError('Veuillez ajouter au moins un destinataire.');
      return;
    }

    const includedItems = bccItems.filter(item => item.include);
    if (includedItems.length === 0) {
      setError('Veuillez inclure au moins un article dans la confirmation.');
      return;
    }

    try {
      setIsSending(true);
      setError('');
      setSendResult(null);

      const response = await fetch(`/api/purchase-orders/${purchaseOrder.id}/send-confirmation`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          purchase_order: {
            id: purchaseOrder.id,
            po_number: purchaseOrder.po_number,
            client_name: purchaseOrder.client_name || clientData?.name || '',
            client_id: purchaseOrder.client_id,
            date: purchaseOrder.date,
            description: purchaseOrder.description || '',
          },
          client: clientData ? {
            name: clientData.name,
            address: clientData.address || '',
            phone: clientData.phone || '',
            email: clientData.email || '',
          } : null,
          bcc_items: includedItems.map(item => ({
            code: item.code,
            description: item.description,
            qty_ordered: item.qty_ordered,
            unit: item.unit,
            unit_price: item.unit_price,
            line_price: item.line_price,
            qty_in_stock: item.qty_in_stock,
            qty_backorder: item.qty_backorder,
            qty_delivered: item.qty_delivered,
            delivery_estimate: item.delivery_estimate,
            notes: item.notes,
          })),
          totals: totals,
          recipient_emails: recipientEmails,
          notes: notes,
        }),
      });

      const result = await response.json();

      if (!response.ok || !result.success) {
        throw new Error(result.error || 'Erreur lors de l\'envoi');
      }

      setSendResult({
        success: true,
        message: `Confirmation envoyee a ${recipientEmails.join(', ')}`,
        messageId: result.messageId,
        emailSend: { ...(result.email_send || {}), recipients: recipientEmails.join(', ') },
        warning: result.warning || null,
      });

      // Notifier le parent pour rafraîchir les données (compteur BCC, historique, fichiers)
      if (onBCCSent) {
        onBCCSent();
      }

    } catch (err) {
      console.error('Erreur envoi BCC:', err);
      setError('Erreur lors de l\'envoi: ' + err.message);
    } finally {
      setIsSending(false);
    }
  };

  // Formater montant
  const fmt = (amount) => '$' + (parseFloat(amount) || 0).toFixed(2);

  // Infobulle de la colonne « Dispo »
  const stockTitle = (item) =>
    item.qty_reserved > 0
      ? `En main: ${item.qty_on_hand} · Réservé sur BT/BL non signés (autres dossiers): ${item.qty_reserved} · Disponible: ${item.qty_in_stock}`
      : `En main: ${item.qty_on_hand ?? item.qty_in_stock} (aucune réservation BT/BL)`;

  // Emails disponibles du client (tous les contacts)
  const availableEmails = useMemo(() => {
    const emails = [];
    const seen = new Set();

    const addEmail = (email, label) => {
      if (email && !seen.has(email.toLowerCase())) {
        seen.add(email.toLowerCase());
        emails.push({ email, label });
      }
    };

    // Emails du dossier client — même liste complète que l'état de compte
    if (clientData) {
      addEmail(clientData.email, clientData.contact_name || 'Contact principal');
      addEmail(clientData.email_2, clientData.contact_name_2 || 'Contact #2');
      addEmail(clientData.email_3, clientData.contact_name_3 || 'Contact #3');
      addEmail(clientData.email_admin, clientData.contact_name_admin || 'Administration');
      addEmail(clientData.email_billing, 'Facturation');
      (Array.isArray(clientData.additional_emails) ? clientData.additional_emails : []).forEach(a => {
        addEmail(a?.email, a?.label || 'Supplémentaire');
      });
    }

    // Email du formulaire BA (si different)
    if (purchaseOrder?.client_email) {
      addEmail(purchaseOrder.client_email, 'Email BA');
    }

    return emails;
  }, [clientData, purchaseOrder]);

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 bg-black/50 z-[60] flex items-center justify-center p-2 sm:p-4">
      <div className="bg-white dark:bg-gray-900 rounded-xl shadow-2xl w-full max-w-4xl max-h-[95vh] flex flex-col">
        {/* Header */}
        <div className="bg-gradient-to-r from-emerald-600 to-teal-600 text-white p-4 rounded-t-xl flex-shrink-0">
          <div className="flex justify-between items-center">
            <div>
              <h2 className="text-lg sm:text-xl font-bold flex items-center gap-2">
                <FileText className="w-5 h-5" />
                Confirmation de Commande (BCC)
              </h2>
              <p className="text-white/80 text-sm mt-1">
                BA #{purchaseOrder?.po_number} - {purchaseOrder?.client_name}
              </p>
            </div>
            <button
              onClick={onClose}
              className="text-white hover:bg-white/20 rounded-lg p-2 transition-colors"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Contenu scrollable */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-6 min-h-0">
          {/* Message d'erreur */}
          {error && (
            <div className="bg-red-50 dark:bg-red-900/20 border border-red-200 dark:border-red-700 text-red-700 dark:text-red-400 px-4 py-3 rounded-lg flex items-start gap-2">
              <AlertCircle className="w-5 h-5 flex-shrink-0 mt-0.5" />
              <div>
                <p className="text-sm">{error}</p>
                <button onClick={() => setError('')} className="text-xs underline mt-1">Fermer</button>
              </div>
            </div>
          )}

          {/* Message de succès */}
          {sendResult?.success && (
            <div className="bg-green-50 dark:bg-green-900/20 border border-green-200 dark:border-green-700 text-green-700 dark:text-green-300 px-4 py-3 rounded-lg">
              <p className="font-medium">Confirmation envoyee avec succes!</p>
              <p className="text-sm mt-1">{sendResult.message}</p>
              <EmailDeliveryStatus
                className="mt-3"
                resendId={sendResult.emailSend?.resend_id || sendResult.messageId || null}
                recipients={sendResult.emailSend?.recipients}
                documentLabel={sendResult.emailSend?.document_label}
                journalWarning={sendResult.emailSend?.journal_warning}
              />
              <button
                onClick={onClose}
                className="mt-3 bg-green-600 text-white px-4 py-2 rounded-lg text-sm hover:bg-green-700"
              >
                Fermer
              </button>
            </div>
          )}

          {/* Historique des envois BCC précédents */}
          {purchaseOrder?.bcc_history && purchaseOrder.bcc_history.length > 0 && !sendResult?.success && (
            <div className="bg-amber-50 dark:bg-amber-900/20 border border-amber-300 dark:border-amber-700 rounded-lg p-3">
              <h4 className="text-sm font-semibold text-amber-800 dark:text-amber-300 flex items-center gap-2 mb-2">
                <AlertCircle className="w-4 h-4" />
                {purchaseOrder.bcc_history.length} BCC déjà envoyé(s)
              </h4>
              <div className="space-y-2">
                {purchaseOrder.bcc_history.map((entry, idx) => {
                  const isExpanded = expandedHistory[idx];
                  const hasItems = entry.items && entry.items.length > 0;
                  return (
                    <div key={idx} className="bg-white dark:bg-gray-800 border border-amber-200 dark:border-amber-700 rounded-lg overflow-hidden">
                      {/* Ligne résumé - cliquable pour déplier */}
                      <button
                        onClick={() => setExpandedHistory(prev => ({ ...prev, [idx]: !prev[idx] }))}
                        className="w-full flex flex-wrap items-center gap-2 px-3 py-2 text-xs text-amber-800 dark:text-amber-300 hover:bg-amber-50 dark:hover:bg-amber-900/20 transition-colors text-left"
                      >
                        {isExpanded ? (
                          <ChevronUp className="w-3.5 h-3.5 flex-shrink-0 text-amber-600 dark:text-amber-400" />
                        ) : (
                          <ChevronDown className="w-3.5 h-3.5 flex-shrink-0 text-amber-600 dark:text-amber-400" />
                        )}
                        <span className="font-bold text-amber-900 dark:text-amber-200">BCC #{idx + 1}</span>
                        <EmailStatusBadge send={historySends[entry.message_id]} />
                        <Clock className="w-3 h-3 flex-shrink-0 ml-1" />
                        <span className="font-medium">
                          {new Date(entry.sent_at).toLocaleDateString('fr-CA', {
                            timeZone: 'America/Toronto', day: 'numeric', month: 'short', year: 'numeric',
                            hour: '2-digit', minute: '2-digit'
                          })}
                        </span>
                        <span className="text-amber-600 dark:text-amber-400">—</span>
                        <span>{entry.items_count} article(s)</span>
                        <span className="text-amber-600 dark:text-amber-400">—</span>
                        <span className="font-medium">${(parseFloat(entry.total) || 0).toFixed(2)}</span>
                        <span className="text-amber-600 dark:text-amber-400 truncate max-w-[200px]" title={entry.recipients?.join(', ')}>
                          → {entry.recipients?.join(', ')}
                        </span>
                      </button>

                      {/* Détail déplié */}
                      {isExpanded && (
                        <div className="border-t border-amber-200 dark:border-amber-700 px-3 py-2 bg-amber-50/50 dark:bg-amber-900/10">
                          {hasItems ? (
                            <table className="w-full text-xs">
                              <thead>
                                <tr className="text-amber-700 dark:text-amber-300">
                                  <th className="text-left py-1 pr-2 font-semibold"># Item</th>
                                  <th className="text-left py-1 pr-2 font-semibold hidden sm:table-cell">Description</th>
                                  <th className="text-center py-1 pr-2 font-semibold">Qté Cmd</th>
                                  <th className="text-left py-1 font-semibold">Délai</th>
                                </tr>
                              </thead>
                              <tbody className="text-gray-700 dark:text-gray-300">
                                {entry.items.map((item, itemIdx) => (
                                  <tr key={itemIdx} className="border-t border-amber-100 dark:border-amber-800">
                                    <td className="py-1 pr-2 font-mono font-medium text-gray-900 dark:text-gray-100">{item.code}</td>
                                    <td className="py-1 pr-2 hidden sm:table-cell truncate max-w-[180px]" title={item.description}>{item.description}</td>
                                    <td className="py-1 pr-2 text-center font-medium">{item.qty_ordered}</td>
                                    <td className="py-1">{item.delivery_estimate || <span className="text-gray-400 dark:text-gray-500 italic">non spécifié</span>}</td>
                                  </tr>
                                ))}
                              </tbody>
                            </table>
                          ) : (
                            <p className="text-xs text-amber-600 dark:text-amber-400 italic">Détail des articles non disponible (envoi antérieur à la mise à jour).</p>
                          )}
                          {/* Destinataires */}
                          <div className="mt-2 pt-2 border-t border-amber-100 dark:border-amber-800 text-xs text-amber-700 dark:text-amber-300">
                            <span className="font-semibold">Envoyé à:</span> {entry.recipients?.join(', ')}
                          </div>
                          {entry.notes && (
                            <div className="mt-1 text-xs text-gray-600 dark:text-gray-400">
                              <span className="font-semibold">Notes:</span> {entry.notes}
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {isLoading ? (
            <div className="flex items-center justify-center py-12">
              <Loader2 className="w-8 h-8 animate-spin text-emerald-600" />
              <span className="ml-3 text-gray-600 dark:text-gray-400">Chargement des donnees...</span>
            </div>
          ) : !sendResult?.success && (
            <>
              {/* Section Articles */}
              <div>
                <h3 className="text-base font-semibold text-gray-900 dark:text-gray-100 mb-3 flex items-center gap-2">
                  <Package className="w-5 h-5 text-emerald-600" />
                  Articles de la commande
                </h3>

                {reservationsWarning && (
                  <div className="mb-3 flex items-start gap-2 text-xs text-amber-800 dark:text-amber-200 bg-amber-50 dark:bg-amber-900/20 border border-amber-200 dark:border-amber-700 rounded-lg p-2">
                    <AlertCircle className="w-4 h-4 flex-shrink-0 mt-0.5" />
                    <span>{reservationsWarning}</span>
                  </div>
                )}

                {/* Table desktop */}
                <div className="hidden sm:block overflow-x-auto border border-gray-200 dark:border-gray-700 rounded-lg">
                  <table className="w-full text-sm">
                    <thead className="bg-gray-50 dark:bg-gray-800">
                      <tr>
                        <th className="px-2 py-2 text-left text-xs font-medium text-gray-600 dark:text-gray-400 w-8">
                          <input
                            type="checkbox"
                            checked={bccItems.every(i => i.include)}
                            onChange={(e) => {
                              setBccItems(prev => prev.map(item => ({ ...item, include: e.target.checked })));
                            }}
                            className="rounded"
                          />
                        </th>
                        <th className="px-2 py-2 text-left text-xs font-medium text-gray-600 dark:text-gray-400">Code</th>
                        <th className="px-2 py-2 text-left text-xs font-medium text-gray-600 dark:text-gray-400">Description</th>
                        <th className="px-2 py-2 text-center text-xs font-medium text-gray-600 dark:text-gray-400">Qte Cmd</th>
                        <th className="px-2 py-2 text-center text-xs font-medium text-gray-600 dark:text-gray-400">Prix Unit.</th>
                        <th className="px-2 py-2 text-center text-xs font-medium text-gray-600 dark:text-gray-400">Prix Ligne</th>
                        <th className="px-2 py-2 text-center text-xs font-medium text-gray-600 dark:text-gray-400" title="Disponible = en main − réservé sur BT/BL non signés (autres dossiers)">Dispo</th>
                        <th className="px-2 py-2 text-center text-xs font-medium text-gray-600 dark:text-gray-400">B/O</th>
                        <th className="px-2 py-2 text-center text-xs font-medium text-gray-600 dark:text-gray-400">Livree</th>
                        <th className="px-2 py-2 text-left text-xs font-medium text-gray-600 dark:text-gray-400">Delai</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-gray-100 dark:divide-gray-700">
                      {bccItems.map((item, index) => (
                        <tr key={index} className={`${item.include ? 'bg-white dark:bg-gray-900' : 'bg-gray-50 dark:bg-gray-800 opacity-60'}`}>
                          <td className="px-2 py-2">
                            <input
                              type="checkbox"
                              checked={item.include}
                              onChange={(e) => updateBccItem(index, 'include', e.target.checked)}
                              className="rounded"
                            />
                          </td>
                          <td className="px-2 py-2 text-xs font-mono font-medium text-gray-900 dark:text-gray-100">
                            {item.code}
                          </td>
                          <td className="px-2 py-2 text-xs text-gray-700 dark:text-gray-300 max-w-[200px] truncate" title={item.description}>
                            {item.description}
                          </td>
                          <td className="px-2 py-2 text-center">
                            <input
                              type="number"
                              value={item.qty_ordered}
                              onChange={(e) => updateBccItem(index, 'qty_ordered', e.target.value)}
                              onFocus={(e) => e.target.select()}
                              className="w-16 px-1 py-1 text-xs font-medium text-center border border-gray-200 dark:border-gray-600 rounded focus:ring-1 focus:ring-emerald-500 focus:border-emerald-500 bg-white dark:bg-gray-800 text-gray-900 dark:text-gray-100"
                              min="0"
                              step="1"
                              inputMode="numeric"
                              autoCorrect="off"
                              autoCapitalize="off"
                              spellCheck={false}
                            />
                          </td>
                          <td className="px-2 py-2 text-center text-xs text-gray-700 dark:text-gray-300">
                            {fmt(item.unit_price)}
                          </td>
                          <td className="px-2 py-2 text-center text-xs font-medium text-green-700 dark:text-green-400">
                            {fmt(item.line_price)}
                          </td>
                          <td className="px-2 py-2 text-center" title={stockTitle(item)}>
                            {item.qty_in_stock > 0 ? (
                              <span className="text-xs font-medium text-emerald-700 dark:text-emerald-400">{item.qty_in_stock}</span>
                            ) : (
                              <span className="text-xs text-gray-400 dark:text-gray-500">0</span>
                            )}
                            {item.qty_reserved > 0 && (
                              <div className="text-[10px] leading-tight text-orange-600 dark:text-orange-400 whitespace-nowrap">
                                {item.qty_on_hand} en main − {item.qty_reserved} rés.
                              </div>
                            )}
                          </td>
                          <td className="px-2 py-2 text-center">
                            {item.qty_backorder > 0 ? (
                              <span className="bg-orange-100 dark:bg-orange-900/30 text-orange-800 dark:text-orange-300 text-xs px-1.5 py-0.5 rounded-full font-medium">
                                {item.qty_backorder}
                              </span>
                            ) : (
                              <span className="text-xs text-gray-400 dark:text-gray-500">0</span>
                            )}
                          </td>
                          <td className="px-2 py-2 text-center">
                            {item.qty_delivered > 0 ? (
                              <span className="bg-green-100 dark:bg-green-900/30 text-green-800 dark:text-green-300 text-xs px-1.5 py-0.5 rounded-full font-medium">
                                {item.qty_delivered}
                              </span>
                            ) : (
                              <span className="text-xs text-gray-400 dark:text-gray-500">0</span>
                            )}
                          </td>
                          <td className="px-2 py-2">
                            <input
                              type="text"
                              value={item.delivery_estimate}
                              onChange={(e) => updateBccItem(index, 'delivery_estimate', e.target.value)}
                              placeholder="Ex: 2-3 sem."
                              className="w-24 px-2 py-1 text-xs border border-gray-200 dark:border-gray-600 rounded focus:ring-1 focus:ring-emerald-500 focus:border-emerald-500 bg-white dark:bg-gray-800 text-gray-900 dark:text-gray-100"
                              disabled={!item.include}
                            />
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                <p className="hidden sm:block mt-1 text-[11px] text-gray-500 dark:text-gray-400">
                  Dispo = en main − réservé sur BT/BL non signés d'autres dossiers (les BT/BL de ce BA ne sont pas déduits).
                  Sur le PDF client, cette quantité apparaît dans la colonne « En Main ».
                </p>

                {/* Cards mobile */}
                <div className="sm:hidden space-y-3">
                  {bccItems.map((item, index) => (
                    <div
                      key={index}
                      className={`border rounded-lg p-3 ${item.include ? 'border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800' : 'border-gray-100 dark:border-gray-700 bg-gray-50 dark:bg-gray-800 opacity-60'}`}
                    >
                      <div className="flex items-start gap-2">
                        <input
                          type="checkbox"
                          checked={item.include}
                          onChange={(e) => updateBccItem(index, 'include', e.target.checked)}
                          className="rounded mt-1"
                        />
                        <div className="flex-1 min-w-0">
                          <div className="flex justify-between items-start">
                            <div className="font-mono text-xs font-bold text-gray-900 dark:text-gray-100">{item.code}</div>
                            <div className="text-xs font-bold text-green-700 dark:text-green-400">{fmt(item.line_price)}</div>
                          </div>
                          <div className="text-xs text-gray-600 dark:text-gray-400 truncate mt-0.5">{item.description}</div>

                          <div className="flex flex-wrap gap-2 mt-2 text-xs">
                            <span className="bg-blue-50 dark:bg-blue-900/20 text-blue-700 dark:text-blue-300 px-1.5 py-0.5 rounded inline-flex items-center gap-1">
                              Cmd:
                              <input
                                type="number"
                                value={item.qty_ordered}
                                onChange={(e) => updateBccItem(index, 'qty_ordered', e.target.value)}
                                onFocus={(e) => e.target.select()}
                                className="w-12 px-1 py-0 text-xs font-medium text-center border border-blue-300 dark:border-blue-600 rounded bg-white dark:bg-gray-800 text-blue-700 dark:text-blue-300 focus:ring-1 focus:ring-emerald-500"
                                min="0"
                                step="1"
                                inputMode="numeric"
                                autoCorrect="off"
                                autoCapitalize="off"
                                spellCheck={false}
                              />
                            </span>
                            <span className="bg-gray-50 dark:bg-gray-700 text-gray-600 dark:text-gray-400 px-1.5 py-0.5 rounded">
                              {fmt(item.unit_price)}/u
                            </span>
                            <span className={`px-1.5 py-0.5 rounded ${item.qty_in_stock > 0 ? 'bg-emerald-50 dark:bg-emerald-900/20 text-emerald-700 dark:text-emerald-400 font-medium' : 'bg-gray-50 dark:bg-gray-700 text-gray-400 dark:text-gray-500'}`} title={stockTitle(item)}>
                              Dispo: {item.qty_in_stock}
                            </span>
                            {item.qty_reserved > 0 && (
                              <span className="bg-orange-50 dark:bg-orange-900/20 text-orange-700 dark:text-orange-300 px-1.5 py-0.5 rounded">
                                {item.qty_on_hand} en main − {item.qty_reserved} rés.
                              </span>
                            )}
                            {item.qty_backorder > 0 && (
                              <span className="bg-orange-100 dark:bg-orange-900/30 text-orange-800 dark:text-orange-300 px-1.5 py-0.5 rounded font-medium">
                                B/O: {item.qty_backorder}
                              </span>
                            )}
                            {item.qty_delivered > 0 && (
                              <span className="bg-green-100 dark:bg-green-900/30 text-green-800 dark:text-green-300 px-1.5 py-0.5 rounded font-medium">
                                Livree: {item.qty_delivered}
                              </span>
                            )}
                          </div>

                          <input
                            type="text"
                            value={item.delivery_estimate}
                            onChange={(e) => updateBccItem(index, 'delivery_estimate', e.target.value)}
                            placeholder="Delai livraison (ex: 2-3 sem.)"
                            className="mt-2 w-full px-2 py-1.5 text-xs border border-gray-200 dark:border-gray-600 rounded focus:ring-1 focus:ring-emerald-500 bg-white dark:bg-gray-800 text-gray-900 dark:text-gray-100"
                            disabled={!item.include}
                          />
                        </div>
                      </div>
                    </div>
                  ))}
                </div>

                {bccItems.length === 0 && (
                  <div className="text-center py-8 text-gray-500 dark:text-gray-400 text-sm">
                    Aucun article dans ce bon d'achat.
                  </div>
                )}
              </div>

              {/* Section Totaux */}
              <div className="bg-gray-50 dark:bg-gray-800 rounded-lg p-4">
                <div className="max-w-xs ml-auto space-y-1 text-sm">
                  <div className="flex justify-between">
                    <span className="text-gray-600 dark:text-gray-400">Sous-total:</span>
                    <span className="font-medium text-gray-900 dark:text-gray-100">{fmt(totals.subtotal)}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-gray-600 dark:text-gray-400">TPS (5%):</span>
                    <span className="text-gray-900 dark:text-gray-100">{fmt(totals.tps)}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-gray-600 dark:text-gray-400">TVQ (9.975%):</span>
                    <span className="text-gray-900 dark:text-gray-100">{fmt(totals.tvq)}</span>
                  </div>
                  <div className="border-t border-gray-300 dark:border-gray-600 pt-1 mt-1 flex justify-between">
                    <span className="font-bold text-gray-900 dark:text-gray-100">Total:</span>
                    <span className="font-bold text-emerald-700 dark:text-emerald-400 text-base">{fmt(totals.total)}</span>
                  </div>
                </div>
              </div>

              {/* Section Destinataires */}
              <div>
                <h3 className="text-base font-semibold text-gray-900 dark:text-gray-100 mb-3 flex items-center gap-2">
                  <Mail className="w-5 h-5 text-emerald-600" />
                  Destinataires
                </h3>

                {/* Contacts du dossier client */}
                {availableEmails.length > 0 && (
                  <div className="mb-3 bg-blue-50 dark:bg-blue-900/20 border border-blue-200 dark:border-blue-700 rounded-lg p-3">
                    <p className="text-xs font-medium text-blue-700 dark:text-blue-300 mb-2">Emails du dossier client (cliquer pour selectionner):</p>
                    <div className="flex flex-wrap gap-2">
                      {availableEmails.map(({ email, label }) => (
                        <button
                          key={email}
                          onClick={() => toggleClientEmail(email)}
                          className={`text-xs px-3 py-2 rounded-lg border-2 transition-all min-h-[44px] ${
                            recipientEmails.includes(email)
                              ? 'bg-emerald-100 dark:bg-emerald-900/30 border-emerald-400 dark:border-emerald-600 text-emerald-800 dark:text-emerald-200 shadow-sm font-medium'
                              : 'bg-white dark:bg-gray-800 border-gray-200 dark:border-gray-600 text-gray-600 dark:text-gray-400 hover:border-emerald-300 hover:bg-emerald-50 dark:hover:bg-emerald-900/20'
                          }`}
                        >
                          <span className="block font-medium">{recipientEmails.includes(email) ? '✓ ' : ''}{label}</span>
                          <span className="block text-[10px] opacity-75">{email}</span>
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                {availableEmails.length === 0 && (
                  <div className="mb-3 bg-yellow-50 dark:bg-yellow-900/20 border border-yellow-200 dark:border-yellow-700 rounded-lg p-3">
                    <p className="text-xs text-yellow-700 dark:text-yellow-300">Aucun email dans le dossier client. Ajoutez un email manuellement ci-dessous.</p>
                  </div>
                )}

                {/* Ajouter un email manuellement */}
                <div className="mt-2">
                  <p className="text-xs text-gray-500 dark:text-gray-400 mb-1">Ajouter un autre email:</p>
                  <div className="flex gap-2">
                    <input
                      type="email"
                      value={newEmail}
                      onChange={(e) => setNewEmail(e.target.value)}
                      onKeyDown={(e) => e.key === 'Enter' && addEmail()}
                      placeholder="Entrer un email non dans le dossier..."
                      className="flex-1 px-3 py-2 text-sm border border-gray-200 dark:border-gray-600 rounded-lg focus:ring-1 focus:ring-emerald-500 focus:border-emerald-500 min-h-[44px] bg-white dark:bg-gray-800 text-gray-900 dark:text-gray-100"
                      inputMode="email"
                    />
                    <button
                      onClick={addEmail}
                      disabled={!newEmail.trim()}
                      className="px-4 py-2 bg-emerald-600 text-white rounded-lg hover:bg-emerald-700 disabled:bg-gray-300 dark:disabled:bg-gray-600 transition-colors min-h-[44px] text-sm"
                    >
                      Ajouter
                    </button>
                  </div>
                </div>

                {/* Liste emails sélectionnés */}
                {recipientEmails.length > 0 && (
                  <div className="mt-2 flex flex-wrap gap-1">
                    {recipientEmails.map(email => (
                      <span
                        key={email}
                        className="inline-flex items-center gap-1 bg-emerald-50 dark:bg-emerald-900/30 text-emerald-800 dark:text-emerald-200 text-xs px-2 py-1 rounded-full"
                      >
                        {email}
                        <button
                          onClick={() => removeEmail(email)}
                          className="text-emerald-600 dark:text-emerald-400 hover:text-red-600 ml-1"
                        >
                          <X className="w-3 h-3" />
                        </button>
                      </span>
                    ))}
                  </div>
                )}

                {recipientEmails.length === 0 && (
                  <p className="text-xs text-orange-600 dark:text-orange-400 mt-2 flex items-center gap-1">
                    <AlertCircle className="w-3 h-3" />
                    Au moins un destinataire est requis
                  </p>
                )}
              </div>

              {/* Notes */}
              <div>
                <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">
                  Notes / Message (optionnel)
                </label>
                <textarea
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Message additionnel pour le client..."
                  rows={3}
                  autoCorrect="on"
                  autoCapitalize="sentences"
                  spellCheck={true}
                  className="w-full px-3 py-2 text-sm border border-gray-200 dark:border-gray-600 rounded-lg focus:ring-1 focus:ring-emerald-500 focus:border-emerald-500 bg-white dark:bg-gray-800 text-gray-900 dark:text-gray-100"
                />
              </div>
            </>
          )}
        </div>

        {/* Footer avec bouton envoyer */}
        {!sendResult?.success && (
          <div className="border-t border-gray-200 dark:border-gray-700 p-4 flex-shrink-0 bg-gray-50 dark:bg-gray-800 rounded-b-xl">
            <div className="flex flex-col sm:flex-row justify-between items-center gap-3">
              <p className="text-xs text-gray-500 dark:text-gray-400">
                Le PDF sera genere et envoye par email au(x) destinataire(s) selectionne(s), avec copie au bureau.
              </p>
              <div className="flex gap-2 w-full sm:w-auto">
                <button
                  onClick={onClose}
                  className="flex-1 sm:flex-none px-4 py-2.5 border border-gray-300 dark:border-gray-600 rounded-lg text-gray-700 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-700 text-sm transition-colors"
                >
                  Annuler
                </button>
                <button
                  onClick={sendBCC}
                  disabled={isSending || recipientEmails.length === 0 || bccItems.filter(i => i.include).length === 0}
                  className={`flex-1 sm:flex-none px-5 py-2.5 text-white rounded-lg disabled:bg-gray-400 disabled:cursor-not-allowed flex items-center justify-center gap-2 text-sm font-medium transition-colors min-h-[44px] ${
                    purchaseOrder?.bcc_sent_count > 0
                      ? 'bg-amber-600 hover:bg-amber-700'
                      : 'bg-emerald-600 hover:bg-emerald-700'
                  }`}
                >
                  {isSending ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      Envoi en cours...
                    </>
                  ) : purchaseOrder?.bcc_sent_count > 0 ? (
                    <>
                      <RefreshCw className="w-4 h-4" />
                      Renvoyer la confirmation
                    </>
                  ) : (
                    <>
                      <Send className="w-4 h-4" />
                      Envoyer la confirmation
                    </>
                  )}
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};

export default BCCConfirmationModal;
