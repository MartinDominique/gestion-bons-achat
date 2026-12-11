/**
 * @file components/delivery-notes/DeliveryNoteForm.js
 * @description Formulaire de création/édition d'un Bon de Livraison (BL)
 *              - Sélection client identique au BT (select natif + boutons modifier/ajouter)
 *              - Emails destinataires sous la section client
 *              - Prix Jobé avant matériaux
 *              - Date de livraison + description (MAJUSCULES)
 *              - BA client manuel (MAJUSCULES)
 *              - Matériaux (réutilise MaterialSelector)
 *              - Support Backorder (BO): colonnes commandé/livré/BO, bandeau, liens parent/child
 *              Mobile-first: 95% usage tablette/mobile
 * @version 3.7.0
 * @date 2026-12-11
 * @changelog
 *   3.7.0 - Expédition SANS signature (colis / pochette): case « Expédition sans signature »
 *           (sous Prix Jobé). Cochée, le bouton bleu devient « Expédier et imprimer »:
 *           confirmation → sauvegarde → POST /api/delivery-notes/[id]/ship (stock sorti, BA,
 *           backorder, courriel) → PDF « bordereau pliable » ouvert dans un nouvel onglet pour
 *           impression. Bouton « Imprimer » (PDF) sur tout BL finalisé, badge « Sans signature ».
 *   3.6.0 - Avis « produit en double » au haut de la section « Matériaux livrés »: bandeau rose
 *           listant les produits présents sur plus d'une ligne (tableau B/O + items manuels
 *           confondus); lignes concernées surlignées + pastille « ×n ». Signalement seulement.
 *   3.5.0 - Import Achats Fournisseurs identique au BT: charge TOUS les achats fournisseurs
 *           (plus seulement ceux liés au client) + barre de recherche + filtre optionnel
 *           "achats liés au client". Permet d'importer un item commandé chez un fournisseur
 *           sans BA/client attitré (comme dans le Bon de Travail).
 *   3.4.0 - Désactive le pull-to-refresh natif pendant la saisie (DisablePullToRefresh) pour éviter la perte de données sur mobile/tablette
 *   3.3.2 - Fix bouton supprimer hors champ sur PC/desktop: tableau BO resserré
 *           (inputs w-16, paddings px-2, description max-w-180) pour que la colonne
 *           supprimer rentre dans le formulaire malgré les spinners des champs number.
 *   3.3.1 - Fix bouton supprimer invisible sur tablette/mobile: la 6e colonne débordait
 *           et était masquée par overflow-hidden. Bouton supprimer déplacé dans la cellule
 *           Article (mobile) + conteneur en overflow-x-auto (desktop).
 *   3.3.0 - Tableau BO: bouton supprimer par ligne (retrait d'un item importé d'une
 *           soumission/AF) + colonne "Commandé" (ordered_quantity) maintenant éditable.
 *           Filtres BO basés sur présence de ordered_quantity (!= null) au lieu de > 0
 *           pour éviter qu'un item saute vers le sélecteur manuel pendant l'édition.
 *   3.2.0 - Fix unit_price dans buildPayload: fallback product.selling_price pour que le prix
 *           soit sauvegardé correctement dans delivery_note_materials
 *   3.1.1 - Fix curseur qui saute à la fin lors de la saisie dans les champs avec toUpperCase (CSS textTransform + onBlur)
 *   3.1.0 - Ajout attributs autoCorrect/autoCapitalize/spellCheck sur tous les champs texte
 *   3.0.0 - Refonte affichage BO: suppression section dupliquée "SUIVI COMMANDE / BACKORDER",
 *           fusion en une seule liste (tableau compact BO + cartes manuelles via MaterialSelector),
 *           bandeau livraison partielle déplacé en haut du formulaire, colonne "Déjà livré"
 *           conditionnelle (uniquement si BL de suivi avec previously_delivered > 0)
 *   2.9.0 - Champ "Déjà livré" éditable dans tableau résumé BO (transition + corrections)
 *   2.8.1 - Fix: permettre quantité 0 dans buildPayload (|| 1 convertissait 0 en 1)
 *   2.8.0 - Ajout support backorder (BO): tableau résumé BO après MaterialSelector,
 *           bandeau livraison partielle, liens parent/child BL, ordered_quantity
 *           et previously_delivered dans buildPayload et import soumission/AF
 *   2.7.0 - Ajout support dark mode (Tailwind dark: variants)
 *   2.6.0 - Fix: sélection emails par noms de champs (__fields: metadata dans
 *           recipient_emails) au lieu de matching par adresses. Résout le cas
 *           où un client a la même adresse dans plusieurs champs (Principal/Admin).
 *   2.5.3 - Fix: initialiser selectedEmails depuis deliveryNote.recipient_emails
 *           dès le useState (pas seulement dans useEffect) pour éviter race condition.
 *           Re-appliquer aussi après loadClients comme safety net.
 *   2.5.2 - Fix: réutilisation même onglet client via clientWindowRef (évite
 *           onglets multiples avec données périmées lors de re-présentation).
 *           Fix: restauration emails robuste (gère null/undefined recipient_emails)
 *   2.5.1 - Fix: restauration état checkboxes emails en mode édition depuis
 *           recipient_emails sauvegardés (ne plus afficher par défaut tous cochés)
 *   2.5.0 - Fix workflow signature: window.open() au lieu de router.push()
 *           pour page client (identique au BT). Ajout polling statut +
 *           focus listener pour auto-fermeture après signature.
 *   2.4.0 - Ajout bouton "Ajout de fournisseur" + modal import achats fournisseurs
 *           Import sélectif d'articles depuis achats fournisseurs liés au client
 *   2.3.0 - Ajout bouton "Ajout de soumission" + modal import soumissions
 *           Import sélectif d'articles depuis soumissions acceptées du client
 *   2.2.0 - Boutons bas identiques au haut (vert/bleu/rouge)
 *           Fix chargement BA: par client_name (comme BT) au lieu de client_id
 *           Ajout description + montant au dropdown BA
 *   2.1.0 - Ajout boutons Sauvegarder/Présenter/Annuler en haut du formulaire
 *           (disposition identique au BT: vert/bleu/rouge)
 *   2.0.0 - Refonte sélection client (copie BT), uppercase BA/description,
 *           réorganisation sections, boutons modifier/ajouter client
 *   1.1.0 - Fix props ClientSelect (selectedClient + onClientSelect)
 *   1.0.0 - Version initiale
 */

'use client';

import { useState, useEffect, useRef } from 'react';
import { useRouter } from 'next/navigation';
import {
  Package, Calendar, FileText, User, Mail,
  Save, Eye, X, Plus, Truck, PenTool, Check, AlertTriangle, Link2, Trash2, Search, Printer
} from 'lucide-react';
import ClientModal from '../ClientModal';
import MaterialSelector from '../work-orders/MaterialSelector';
import DuplicateMaterialsFlag, { DuplicateLineBadge, DUPLICATE_ROW_CLASS } from '../work-orders/DuplicateMaterialsFlag';
import { materialCodeKey, findDuplicateMaterials } from '../../lib/utils/duplicateMaterials';
import DisablePullToRefresh from '../DisablePullToRefresh';
import { supabase } from '../../lib/supabase';
import toast from 'react-hot-toast';

export default function DeliveryNoteForm({
  mode = 'create',
  deliveryNote = null,
  onSave,
  onCancel,
  onFormChange,
  saving = false
}) {
  const router = useRouter();
  const isEdit = mode === 'edit';
  const isFinalized = ['signed', 'sent', 'pending_send'].includes(deliveryNote?.status);

  // =============================================
  // STATE
  // =============================================

  // Clients
  const [clients, setClients] = useState([]);
  const [selectedClient, setSelectedClient] = useState(null);
  const [clientId, setClientId] = useState('');
  const [showClientModal, setShowClientModal] = useState(false);
  const [editingClient, setEditingClient] = useState(null);

  // BA lié
  const [linkedPoId, setLinkedPoId] = useState('');
  const [linkedPoMode, setLinkedPoMode] = useState('list'); // 'list' or 'manual'
  const [purchaseOrders, setPurchaseOrders] = useState([]);
  const [isManualPo, setIsManualPo] = useState(false);

  // Livraison
  const [deliveryDate, setDeliveryDate] = useState(() => {
    const now = new Date();
    const offset = now.getTimezoneOffset() * 60000;
    const localDate = new Date(now.getTime() - offset);
    return localDate.toISOString().split('T')[0];
  });
  const [deliveryDescription, setDeliveryDescription] = useState('');

  // Matériaux
  const [materials, setMaterials] = useState([]);

  // Options
  const [isPrixJobe, setIsPrixJobe] = useState(false);
  // Expédition sans signature (colis / pochette « bordereau d'expédition »)
  const [noSignature, setNoSignature] = useState(false);
  const [shipping, setShipping] = useState(false);

  // =============================================
  // HELPERS: Sélection emails par noms de champs
  // Stocke "__fields:email,email_admin" dans recipient_emails pour
  // distinguer quels champs sont cochés (résout le cas où un client
  // a la même adresse email dans plusieurs champs).
  // =============================================
  const parseFieldSelection = (recipientEmails) => {
    if (!Array.isArray(recipientEmails)) return null;
    const entry = recipientEmails.find(e => typeof e === 'string' && e.startsWith('__fields:'));
    if (!entry) return null;
    const fields = entry.replace('__fields:', '').split(',').filter(Boolean);
    return {
      email: fields.includes('email'),
      email_2: fields.includes('email_2'),
      email_admin: fields.includes('email_admin'),
    };
  };

  // Emails - initialiser depuis __fields: metadata ou fallback adresses
  const [selectedEmails, setSelectedEmails] = useState(() => {
    if (isEdit && Array.isArray(deliveryNote?.recipient_emails)) {
      // Priorité 1: metadata __fields: (fiable même si mêmes adresses)
      const fromFields = parseFieldSelection(deliveryNote.recipient_emails);
      if (fromFields) return fromFields;
      // Priorité 2: fallback matching par adresses (ancien format)
      if (deliveryNote?.client) {
        const saved = deliveryNote.recipient_emails;
        return {
          email: !!(deliveryNote.client.email && saved.includes(deliveryNote.client.email)),
          email_2: !!(deliveryNote.client.email_2 && saved.includes(deliveryNote.client.email_2)),
          email_admin: !!(deliveryNote.client.email_admin && saved.includes(deliveryNote.client.email_admin)),
        };
      }
    }
    return { email: true, email_2: false, email_admin: true };
  });

  // UI
  const [savedId, setSavedId] = useState(null);
  const [currentBLStatus, setCurrentBLStatus] = useState(null);
  // Ref pour réutiliser le même onglet client (éviter onglets multiples)
  const clientWindowRef = useRef(null);

  // Soumissions import
  const [showSubmissionModal, setShowSubmissionModal] = useState(false);
  const [submissions, setSubmissions] = useState([]);
  const [isLoadingSubmissions, setIsLoadingSubmissions] = useState(false);
  const [selectedSubmissionForImport, setSelectedSubmissionForImport] = useState(null);
  const [selectedSubmissionItems, setSelectedSubmissionItems] = useState([]);

  // Achats fournisseurs import
  const [showSupplierImportModal, setShowSupplierImportModal] = useState(false);
  const [clientSupplierPurchases, setClientSupplierPurchases] = useState([]);
  const [selectedPurchaseForImport, setSelectedPurchaseForImport] = useState(null);
  const [selectedItemsForImport, setSelectedItemsForImport] = useState([]);
  const [isLoadingSupplierPurchases, setIsLoadingSupplierPurchases] = useState(false);
  const [supplierSearchTerm, setSupplierSearchTerm] = useState('');
  const [filterByCurrentClient, setFilterByCurrentClient] = useState(false);

  // =============================================
  // LOAD CLIENTS (identique au BT)
  // =============================================

  const loadClients = async () => {
    try {
      const response = await fetch('/api/clients');
      if (response.ok) {
        const data = await response.json();
        setClients(data);

        if (isEdit && deliveryNote?.client_id) {
          const client = data.find(c => c.id === deliveryNote.client_id);
          if (client) {
            setSelectedClient(client);
            // Re-appliquer la sélection emails (safety net après chargement async)
            if (Array.isArray(deliveryNote.recipient_emails)) {
              const fromFields = parseFieldSelection(deliveryNote.recipient_emails);
              if (fromFields) {
                setSelectedEmails(fromFields);
              } else {
                const saved = deliveryNote.recipient_emails;
                setSelectedEmails({
                  email: !!(client.email && saved.includes(client.email)),
                  email_2: !!(client.email_2 && saved.includes(client.email_2)),
                  email_admin: !!(client.email_admin && saved.includes(client.email_admin)),
                });
              }
            }
          }
        }
      }
    } catch (error) {
      console.error('Erreur chargement clients:', error);
    }
  };

  useEffect(() => {
    loadClients();
  }, []);

  // =============================================
  // INITIALIZE FROM EXISTING DATA (EDIT MODE)
  // =============================================

  useEffect(() => {
    if (isEdit && deliveryNote) {
      setClientId(deliveryNote.client_id?.toString() || '');
      setSelectedClient(deliveryNote.client || null);
      setLinkedPoId(deliveryNote.linked_po_id || '');
      setDeliveryDate(deliveryNote.delivery_date || new Date().toISOString().split('T')[0]);
      setDeliveryDescription(deliveryNote.delivery_description || '');
      setIsPrixJobe(deliveryNote.is_prix_jobe || false);
      setNoSignature(deliveryNote.no_signature === true);
      setSavedId(deliveryNote.id);

      // Restaurer les emails sélectionnés
      if (Array.isArray(deliveryNote.recipient_emails)) {
        const fromFields = parseFieldSelection(deliveryNote.recipient_emails);
        if (fromFields) {
          setSelectedEmails(fromFields);
        } else if (deliveryNote.client) {
          const savedEmails = deliveryNote.recipient_emails;
          setSelectedEmails({
            email: !!(deliveryNote.client.email && savedEmails.includes(deliveryNote.client.email)),
            email_2: !!(deliveryNote.client.email_2 && savedEmails.includes(deliveryNote.client.email_2)),
            email_admin: !!(deliveryNote.client.email_admin && savedEmails.includes(deliveryNote.client.email_admin)),
          });
        }
      }

      // Charger les matériaux (avec support BO)
      if (deliveryNote.materials && deliveryNote.materials.length > 0) {
        const formattedMaterials = deliveryNote.materials.map((m, idx) => ({
          id: m.id || `existing-${idx}`,
          product_id: m.product_id || m.product_code || '',
          code: m.code || m.product_id || '',
          description: m.description || m.product?.description || '',
          quantity: m.quantity || 1,
          unit: m.unit || 'UN',
          unit_price: m.unit_price || m.product?.selling_price || 0,
          showPrice: m.show_price || false,
          show_price: m.show_price || false,
          notes: m.notes || '',
          product: m.product || null,
          // Champs backorder
          ordered_quantity: m.ordered_quantity != null ? parseFloat(m.ordered_quantity) : null,
          previously_delivered: m.previously_delivered != null ? parseFloat(m.previously_delivered) : 0,
        }));
        setMaterials(formattedMaterials);
      }

      if (deliveryNote.linked_po_id) {
        setLinkedPoMode('list');
      }
    }
  }, [isEdit, deliveryNote]);

  // =============================================
  // LOAD PURCHASE ORDERS WHEN CLIENT CHANGES
  // =============================================

  useEffect(() => {
    if (selectedClient?.name) {
      loadPurchaseOrders(selectedClient.name);
    } else {
      setPurchaseOrders([]);
    }
  }, [selectedClient]);

  const loadPurchaseOrders = async (clientName) => {
    try {
      const { data, error } = await supabase
        .from('purchase_orders')
        .select('id, po_number, description, amount, date, created_at')
        .eq('client_name', clientName)
        .order('created_at', { ascending: false });

      if (error) throw error;
      setPurchaseOrders(data || []);
    } catch (err) {
      console.error('Erreur chargement POs:', err);
      setPurchaseOrders([]);
    }
  };

  // =============================================
  // SURVEILLANCE STATUT BL (identique au BT)
  // Polling toutes les 3 sec quand status = ready_for_signature
  // =============================================

  useEffect(() => {
    const blId = savedId || deliveryNote?.id;

    if (currentBLStatus === 'ready_for_signature' && blId) {
      let intervalId = null;

      const checkStatus = async () => {
        try {
          const response = await fetch(`/api/delivery-notes/${blId}?t=${Date.now()}`, {
            cache: 'no-store'
          });
          if (response.ok) {
            const responseData = await response.json();
            const currentStatus = responseData.data?.status || responseData.status;

            if (['signed', 'sent', 'pending_send'].includes(currentStatus)) {
              if (intervalId) clearInterval(intervalId);

              toast.success('Le client a signé le bon de livraison!', { duration: 2000 });

              setTimeout(() => {
                router.push('/bons-travail');
              }, 2000);
            }
          }
        } catch (error) {
          console.error('Erreur vérification statut BL:', error);
        }
      };

      checkStatus();
      intervalId = setInterval(checkStatus, 3000);

      return () => {
        if (intervalId) clearInterval(intervalId);
      };
    }
  }, [currentBLStatus, savedId, deliveryNote?.id, router]);

  // Focus listener: vérifier statut quand l'onglet reprend le focus
  useEffect(() => {
    const blId = savedId || deliveryNote?.id;

    if (blId) {
      const handleFocus = async () => {
        try {
          const response = await fetch(`/api/delivery-notes/${blId}?t=${Date.now()}`, {
            cache: 'no-store'
          });
          if (response.ok) {
            const responseData = await response.json();
            const updatedStatus = responseData.data?.status || responseData.status;

            if (updatedStatus && updatedStatus !== currentBLStatus) {
              setCurrentBLStatus(updatedStatus);

              if (['signed', 'sent', 'pending_send'].includes(updatedStatus)) {
                toast.success('Le bon de livraison a été traité avec succès!', { duration: 2000 });

                setTimeout(() => {
                  router.push('/bons-travail');
                }, 2000);
              }
            }
          }
        } catch (error) {
          console.error('Erreur rechargement statut BL:', error);
        }
      };

      window.addEventListener('focus', handleFocus);

      return () => {
        window.removeEventListener('focus', handleFocus);
      };
    }
  }, [savedId, deliveryNote?.id, currentBLStatus, router]);

  // =============================================
  // HANDLE CLIENT SELECT (identique au BT)
  // =============================================

  const handleClientSelect = (cId) => {
    const client = clients.find(c => c.id === parseInt(cId));
    setSelectedClient(client || null);
    setClientId(cId);
    setLinkedPoId('');
    setIsManualPo(false);

    // Pré-remplir les emails
    if (client) {
      setSelectedEmails({
        email: !!client.email,
        email_2: false,
        email_admin: !!client.email_admin
      });
    } else {
      setSelectedEmails({ email: true, email_2: false, email_admin: true });
    }

    onFormChange?.();
  };

  // =============================================
  // CLIENT MODAL HANDLERS
  // =============================================

  const handleNewClient = () => {
    setEditingClient(null);
    setShowClientModal(true);
  };

  const handleEditClient = () => {
    if (!selectedClient) {
      toast.error('Veuillez sélectionner un client à modifier');
      return;
    }
    setEditingClient(selectedClient);
    setShowClientModal(true);
  };

  const handleClientSaved = async (savedClient) => {
    setClients(prevClients => {
      const exists = prevClients.find(c => c.id === savedClient.id);
      if (exists) {
        return prevClients.map(c => c.id === savedClient.id ? savedClient : c);
      }
      return [...prevClients, savedClient].sort((a, b) => a.name.localeCompare(b.name));
    });

    setTimeout(() => {
      setSelectedClient(savedClient);
      setClientId(String(savedClient.id));
    }, 50);

    toast.success(`Client ${savedClient.name} ${editingClient ? 'modifié' : 'créé'} avec succès!`);

    setTimeout(() => loadClients(), 1000);
  };

  // =============================================
  // HANDLE EMAIL TOGGLE
  // =============================================

  const handleEmailSelection = (emailField) => {
    setSelectedEmails(prev => ({
      ...prev,
      [emailField]: !prev[emailField]
    }));
    onFormChange?.();
  };

  const getSelectedEmailAddresses = () => {
    if (!selectedClient) return [];
    const emails = [];
    if (selectedEmails.email && selectedClient.email) emails.push(selectedClient.email);
    if (selectedEmails.email_2 && selectedClient.email_2) emails.push(selectedClient.email_2);
    if (selectedEmails.email_admin && selectedClient.email_admin) emails.push(selectedClient.email_admin);
    // Ajouter metadata __fields: pour restauration fiable (même si adresses identiques)
    const selectedFields = Object.entries(selectedEmails)
      .filter(([_, v]) => v)
      .map(([k]) => k)
      .join(',');
    if (selectedFields) {
      emails.push(`__fields:${selectedFields}`);
    }
    return emails;
  };

  // =============================================
  // BUILD PAYLOAD
  // =============================================

  const buildPayload = () => {
    const payload = {
      client_id: clientId,
      client_name: selectedClient?.name || '',
      linked_po_id: linkedPoId || null,
      is_manual_po: isManualPo,
      delivery_date: deliveryDate,
      delivery_description: deliveryDescription,
      materials: materials.map(m => {
        const mat = {
          product_id: m.product_id || m.code || null,
          code: m.code || m.product_id || '',
          description: m.description || '',
          quantity: isNaN(parseFloat(m.quantity)) ? 1 : parseFloat(m.quantity),
          unit: m.unit || 'UN',
          unit_price: parseFloat(m.unit_price) || parseFloat(m.product?.selling_price) || 0,
          showPrice: m.showPrice || m.show_price || false,
          show_price: m.showPrice || m.show_price || false,
          notes: m.notes || '',
        };
        // Champs backorder (uniquement si ordered_quantity existe)
        if (m.ordered_quantity != null) {
          mat.ordered_quantity = parseFloat(m.ordered_quantity);
          mat.previously_delivered = parseFloat(m.previously_delivered) || 0;
        }
        return mat;
      }),
      is_prix_jobe: isPrixJobe,
      no_signature: noSignature,
      recipient_emails: getSelectedEmailAddresses(),
    };
    // Lien parent BL si c'est un suivi BO
    if (deliveryNote?.parent_bl_id) {
      payload.parent_bl_id = deliveryNote.parent_bl_id;
    }
    return payload;
  };

  // =============================================
  // FONCTIONS IMPORT SOUMISSIONS
  // =============================================

  const loadClientSubmissions = async () => {
    if (!selectedClient) {
      toast.error('Veuillez d\'abord sélectionner un client');
      return;
    }

    setIsLoadingSubmissions(true);
    try {
      const { data, error } = await supabase
        .from('submissions')
        .select('*')
        .eq('client_name', selectedClient.name)
        .eq('status', 'accepted')
        .order('created_at', { ascending: false });

      if (error) throw error;

      if (!data || data.length === 0) {
        toast.error('Aucune soumission acceptée trouvée pour ce client');
        setIsLoadingSubmissions(false);
        return;
      }

      setSubmissions(data);
      setShowSubmissionModal(true);
    } catch (error) {
      console.error('Erreur chargement soumissions:', error);
      toast.error('Erreur lors du chargement des soumissions');
    } finally {
      setIsLoadingSubmissions(false);
    }
  };

  const selectSubmissionForImport = (submission) => {
    setSelectedSubmissionForImport(submission);
    setSelectedSubmissionItems([]);
  };

  const toggleSubmissionItemSelection = (itemIndex) => {
    setSelectedSubmissionItems(prev => {
      const newSelection = [...prev];
      const existingIndex = newSelection.indexOf(itemIndex);
      if (existingIndex > -1) {
        newSelection.splice(existingIndex, 1);
      } else {
        newSelection.push(itemIndex);
      }
      return newSelection;
    });
  };

  const toggleAllSubmissionItemsSelection = () => {
    if (!selectedSubmissionForImport?.items) return;
    if (selectedSubmissionItems.length === selectedSubmissionForImport.items.length) {
      setSelectedSubmissionItems([]);
    } else {
      setSelectedSubmissionItems(selectedSubmissionForImport.items.map((_, index) => index));
    }
  };

  const importSelectedSubmissionItems = () => {
    if (!selectedSubmissionForImport || selectedSubmissionItems.length === 0) {
      toast.error('Veuillez sélectionner au moins un article');
      return;
    }

    try {
      const itemsToImport = selectedSubmissionItems.map((itemIndex, arrayIndex) => {
        const item = selectedSubmissionForImport.items[itemIndex];
        const sourceCode = item.product_id || item.code || '';
        const description = item.name || item.description || 'Article importé depuis soumission';

        const qty = parseFloat(item.quantity || 0);
        return {
          id: 'sub-' + Date.now() + '-' + arrayIndex,
          product_id: sourceCode || null,
          code: sourceCode,
          description: sourceCode ? `[${sourceCode}] ${description}` : description,
          product: {
            id: sourceCode || 'temp-prod-' + Date.now() + '-' + arrayIndex,
            product_id: sourceCode,
            description: description,
            selling_price: parseFloat(item.price || item.selling_price || item.unit_price || 0),
            unit: item.unit || 'UN',
          },
          quantity: qty,
          unit: item.unit || 'UN',
          unit_price: parseFloat(item.price || item.selling_price || item.unit_price || 0),
          showPrice: false,
          show_price: false,
          notes: `Importé de soumission #${selectedSubmissionForImport.submission_number}`,
          from_submission: true,
          submission_number: selectedSubmissionForImport.submission_number,
          // Backorder: quantité commandée = quantité de la soumission
          ordered_quantity: qty,
          previously_delivered: 0,
        };
      });

      const updatedMaterials = [...materials, ...itemsToImport];
      setMaterials(updatedMaterials);
      onFormChange?.();

      setShowSubmissionModal(false);
      setSelectedSubmissionForImport(null);
      setSelectedSubmissionItems([]);

      toast.success(`${itemsToImport.length} matériaux importés de la soumission #${selectedSubmissionForImport.submission_number}`);
    } catch (error) {
      console.error('Erreur import articles soumission:', error);
      toast.error('Erreur lors de l\'import des articles');
    }
  };

  // =============================================
  // FONCTIONS IMPORT ACHATS FOURNISSEURS
  // =============================================

  const loadClientSupplierPurchases = async () => {
    setIsLoadingSupplierPurchases(true);
    setSupplierSearchTerm(''); // Reset recherche
    setFilterByCurrentClient(false); // Reset filtre
    try {
      // ✅ Charger TOUS les achats fournisseurs (identique au BT) — permet d'importer
      //    un item commandé chez un fournisseur sans BA/client attitré.
      const { data, error } = await supabase
        .from('supplier_purchases')
        .select('*')
        .order('created_at', { ascending: false })
        .limit(200);

      if (error) throw error;

      const purchasesWithItems = (data || []).filter(p => p.items && p.items.length > 0);

      if (purchasesWithItems.length === 0) {
        toast.error('Aucun achat fournisseur trouvé');
        setIsLoadingSupplierPurchases(false);
        return;
      }

      setClientSupplierPurchases(purchasesWithItems);
      setShowSupplierImportModal(true);
    } catch (error) {
      console.error('Erreur chargement achats fournisseurs:', error);
      toast.error('Erreur lors du chargement des achats fournisseurs');
    } finally {
      setIsLoadingSupplierPurchases(false);
    }
  };

  // Filtrer les achats affichés (recherche + filtre client optionnel), identique au BT
  const getFilteredSupplierPurchases = () => {
    let filtered = clientSupplierPurchases;

    // Filtre par client actuel si activé
    if (filterByCurrentClient && selectedClient) {
      const clientName = selectedClient.name?.toLowerCase() || '';
      filtered = filtered.filter(p =>
        p.linked_po_number?.toLowerCase().includes(clientName) ||
        p.supplier_name?.toLowerCase().includes(clientName) ||
        p.client_name?.toLowerCase().includes(clientName) ||
        p.notes?.toLowerCase().includes(clientName)
      );
    }

    // Filtre par terme de recherche
    if (supplierSearchTerm.trim()) {
      const search = supplierSearchTerm.toLowerCase();
      filtered = filtered.filter(p =>
        p.purchase_number?.toLowerCase().includes(search) ||
        p.supplier_name?.toLowerCase().includes(search) ||
        p.linked_po_number?.toLowerCase().includes(search) ||
        p.items?.some(item =>
          item.product_id?.toLowerCase().includes(search) ||
          item.description?.toLowerCase().includes(search)
        )
      );
    }

    return filtered;
  };

  const selectPurchaseForImport = (purchase) => {
    setSelectedPurchaseForImport(purchase);
    setSelectedItemsForImport([]);
  };

  const toggleItemSelection = (itemIndex) => {
    setSelectedItemsForImport(prev => {
      const newSelection = [...prev];
      const existingIndex = newSelection.indexOf(itemIndex);
      if (existingIndex > -1) {
        newSelection.splice(existingIndex, 1);
      } else {
        newSelection.push(itemIndex);
      }
      return newSelection;
    });
  };

  const toggleAllItemsSelection = () => {
    if (!selectedPurchaseForImport?.items) return;
    if (selectedItemsForImport.length === selectedPurchaseForImport.items.length) {
      setSelectedItemsForImport([]);
    } else {
      setSelectedItemsForImport(selectedPurchaseForImport.items.map((_, index) => index));
    }
  };

  const importSelectedSupplierItems = () => {
    if (!selectedPurchaseForImport || selectedItemsForImport.length === 0) {
      toast.error('Veuillez sélectionner au moins un article');
      return;
    }

    try {
      const itemsToImport = selectedItemsForImport.map((itemIndex, arrayIndex) => {
        const supplierItem = selectedPurchaseForImport.items[itemIndex];
        const sourceCode = supplierItem.product_id || supplierItem.code || supplierItem.sku || '';
        const description = supplierItem.description || supplierItem.name || supplierItem.product_name || 'Article importé';

        const qty = parseFloat(supplierItem.quantity || supplierItem.qty || 1);
        return {
          id: 'supplier-' + Date.now() + '-' + arrayIndex,
          product_id: sourceCode || null,
          code: sourceCode,
          description: sourceCode ? `[${sourceCode}] ${description}` : description,
          product: {
            id: sourceCode || 'temp-prod-' + Date.now() + '-' + arrayIndex,
            product_id: sourceCode,
            description: description,
            selling_price: parseFloat(supplierItem.cost_price || supplierItem.price || supplierItem.unit_price || 0),
            unit: supplierItem.unit || supplierItem.unity || 'UN',
          },
          quantity: qty,
          unit: supplierItem.unit || supplierItem.unity || 'UN',
          unit_price: parseFloat(supplierItem.cost_price || supplierItem.price || supplierItem.unit_price || 0),
          showPrice: false,
          show_price: false,
          notes: `Importé de AF #${selectedPurchaseForImport.purchase_number}`,
          from_supplier_purchase: true,
          supplier_purchase_number: selectedPurchaseForImport.purchase_number,
          // Backorder: quantité commandée = quantité de l'AF
          ordered_quantity: qty,
          previously_delivered: 0,
        };
      });

      const updatedMaterials = [...materials, ...itemsToImport];
      setMaterials(updatedMaterials);
      onFormChange?.();

      setShowSupplierImportModal(false);
      setSelectedPurchaseForImport(null);
      setSelectedItemsForImport([]);

      toast.success(`${itemsToImport.length} matériaux importés de l'AF #${selectedPurchaseForImport.purchase_number}`);
    } catch (error) {
      console.error('Erreur import articles fournisseur:', error);
      toast.error('Erreur lors de l\'import des articles');
    }
  };

  // =============================================
  // SAVE ACTIONS
  // =============================================

  const handleSaveDraft = async () => {
    const payload = buildPayload();
    payload.status = 'draft';
    const result = await onSave(payload, 'draft');
    if (result?.id) {
      setSavedId(result.id);
    }
  };

  const handlePresentToClient = async () => {
    if (!clientId) {
      alert('Veuillez sélectionner un client avant de présenter pour signature.');
      return;
    }

    const payload = buildPayload();
    payload.status = 'ready_for_signature';

    const result = await onSave(payload, 'ready_for_signature');

    if (result) {
      const blId = result.id || savedId;
      if (blId) {
        setSavedId(blId);
        setCurrentBLStatus('ready_for_signature');

        // Réutiliser le même onglet client (éviter multiples onglets avec données périmées)
        const clientUrl = `/bons-travail/bl/${blId}/client?t=${Date.now()}`;
        if (clientWindowRef.current && !clientWindowRef.current.closed) {
          clientWindowRef.current.location.href = clientUrl;
          clientWindowRef.current.focus();
        } else {
          clientWindowRef.current = window.open(clientUrl, '_blank');
        }
      }
    }
  };

  // =============================================
  // EXPÉDITION SANS SIGNATURE (colis / pochette)
  // Sauvegarde → ship (stock, BA, BO, courriel) → PDF pliable à imprimer
  // =============================================

  const openPdf = (blId) => {
    const url = `/api/delivery-notes/${blId}/pdf?t=${Date.now()}`;
    const win = window.open(url, '_blank');
    if (!win) {
      // Bloqué par le navigateur: on reste sur la page avec un lien
      toast((t) => (
        <span>
          PDF prêt.{' '}
          <a href={url} target="_blank" rel="noreferrer" className="underline font-semibold" onClick={() => toast.dismiss(t.id)}>
            Ouvrir le bordereau
          </a>
        </span>
      ), { duration: 15000 });
    }
    return win;
  };

  const handleShipWithoutSignature = async () => {
    if (!clientId) {
      alert('Veuillez sélectionner un client avant d\'expédier.');
      return;
    }
    if (materials.length === 0) {
      alert('Ajoutez au moins un matériau avant d\'expédier.');
      return;
    }
    const recipients = getSelectedEmailAddresses().filter(e => !String(e).startsWith('__fields:'));
    const msg = 'Expédier ce bon de livraison SANS signature du client ?\n\n'
      + '• Le stock des matériaux sera sorti de l\'inventaire\n'
      + '• Le BL sera finalisé (plus modifiable)\n'
      + (recipients.length > 0
        ? `• Courriel envoyé à: ${recipients.join(', ')} (+ bureau)\n`
        : '• Aucun courriel client (copie bureau seulement)\n')
      + '• Le bordereau pliable s\'ouvrira pour impression';
    if (!window.confirm(msg)) return;

    // Onglet ouvert DANS le geste utilisateur (sinon bloqué sur tablette), rempli à la fin
    const pdfWindow = window.open('', '_blank');
    if (pdfWindow) {
      pdfWindow.document.write('<p style="font-family:sans-serif;padding:20px">Préparation du bordereau…</p>');
    }

    setShipping(true);
    try {
      const payload = buildPayload();
      payload.status = 'draft';
      payload.no_signature = true;
      const saved = await onSave(payload, 'draft', { stay: true });
      const blId = saved?.id || savedId || deliveryNote?.id;
      if (!blId) {
        if (pdfWindow) pdfWindow.close();
        return; // onSave a déjà affiché l'erreur
      }
      setSavedId(blId);

      const res = await fetch(`/api/delivery-notes/${blId}/ship`, { method: 'POST' });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.success) {
        if (pdfWindow) pdfWindow.close();
        alert('Expédition impossible: ' + (data.error || `Erreur serveur (${res.status})`));
        return;
      }

      const url = `/api/delivery-notes/${blId}/pdf?t=${Date.now()}`;
      if (pdfWindow) {
        pdfWindow.location.href = url;
      } else {
        openPdf(blId);
      }

      setCurrentBLStatus(data.status);
      if (data.warning) alert(data.warning);
      const sent = data.autoSendResult?.success;
      toast.success(
        sent ? 'BL expédié sans signature. Courriel envoyé.' : 'BL expédié sans signature (courriel non envoyé: ' + (data.autoSendResult?.reason || data.autoSendResult?.error || 'à envoyer manuellement') + ').',
        { duration: 4000 }
      );
      if (data.backorder?.followUpBlNumber) {
        toast(`BL de suivi créé: ${data.backorder.followUpBlNumber} (${data.backorder.boItemCount} item(s) en B/O)`, { duration: 6000 });
      }
      setTimeout(() => router.push('/bons-travail'), 1500);
    } catch (err) {
      if (pdfWindow) pdfWindow.close();
      alert('Erreur expédition: ' + (err.message || err));
    } finally {
      setShipping(false);
    }
  };

  // =============================================
  // RETRAIT D'UN MATÉRIAU IMPORTÉ (tableau BO)
  // Confirmation explicite avant suppression (mobile-first)
  // =============================================

  const removeMaterialAtIndex = (matIndex) => {
    const mat = materials[matIndex];
    if (!mat) return;
    const label = mat.description || mat.product?.description || 'cet article';
    if (!window.confirm(`Retirer « ${label} » du bon de livraison ?`)) return;
    setMaterials(materials.filter((_, i) => i !== matIndex));
    onFormChange?.();
  };

  // =============================================
  // RENDER
  // =============================================

  return (
    <div className="bg-white dark:bg-gray-900 rounded-lg shadow p-6 max-w-4xl mx-auto">
      {/* Désactive le pull-to-refresh natif pendant la saisie (évite la perte de données) */}
      <DisablePullToRefresh />

      {/* Liens parent/child BO */}
      {deliveryNote?.parent_bl_id && (
        <div className="bg-blue-50 dark:bg-blue-900/20 border border-blue-200 dark:border-blue-800 rounded-lg p-3 mb-4 flex items-center gap-2">
          <Link2 className="text-blue-600 dark:text-blue-400 flex-shrink-0" size={16} />
          <span className="text-sm text-blue-800 dark:text-blue-200">
            Suite de{' '}
            <button
              type="button"
              onClick={() => router.push(`/bons-travail/bl/${deliveryNote.parent_bl_id}/modifier`)}
              className="font-bold underline hover:text-blue-600 dark:hover:text-blue-300"
            >
              {deliveryNote.parent_bl_number || `BL #${deliveryNote.parent_bl_id}`}
            </button>
            {' '}— Backorder
          </span>
        </div>
      )}
      {deliveryNote?.child_bl_id && (
        <div className="bg-orange-50 dark:bg-orange-900/20 border border-orange-200 dark:border-orange-800 rounded-lg p-3 mb-4 flex items-center gap-2">
          <Package className="text-orange-600 dark:text-orange-400 flex-shrink-0" size={16} />
          <span className="text-sm text-orange-800 dark:text-orange-200">
            BL de suivi :{' '}
            <button
              type="button"
              onClick={() => router.push(`/bons-travail/bl/${deliveryNote.child_bl_id}/modifier`)}
              className="font-bold underline hover:text-orange-600 dark:hover:text-orange-300"
            >
              {deliveryNote.child_bl_number || `BL #${deliveryNote.child_bl_id}`}
            </button>
          </span>
        </div>
      )}

      {/* Bandeau livraison partielle — affiché en haut si des items BO ont un reste > 0 */}
      {(() => {
        const boItems = materials.filter(m => {
          if (!(m.ordered_quantity != null && m.ordered_quantity > 0)) return false;
          const bo = (parseFloat(m.ordered_quantity) || 0) - (parseFloat(m.previously_delivered) || 0) - (parseFloat(m.quantity) || 0);
          return bo > 0;
        });
        if (boItems.length === 0) return null;
        return (
          <div className="bg-amber-50 dark:bg-amber-900/20 border border-amber-300 dark:border-amber-700 rounded-lg p-3 mb-4 flex items-start gap-2">
            <AlertTriangle className="text-amber-600 dark:text-amber-400 flex-shrink-0 mt-0.5" size={18} />
            <div>
              <p className="text-sm font-semibold text-amber-800 dark:text-amber-200">
                Livraison partielle — {boItems.length} item(s) à suivre. Un BL de suivi sera créé après signature.
              </p>
            </div>
          </div>
        );
      })()}

      {/* Header avec boutons - identique au BT */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 mb-6">
        <h2 className="text-xl font-bold text-gray-900 dark:text-gray-100">
          {mode === 'create' ? 'Nouveau Bon de Livraison' : `Édition ${deliveryNote?.bl_number}`}
          {deliveryNote?.no_signature && (
            <span className="ml-2 align-middle inline-flex px-2 py-0.5 text-xs font-semibold rounded-full bg-teal-100 dark:bg-teal-900/40 text-teal-700 dark:text-teal-300" title="Expédié sans signature du client (colis)">
              Sans signature
            </span>
          )}
        </h2>

        {/* Boutons workflow - en haut (colonne sur mobile, ligne sur tablet/PC) */}
        <div className="flex flex-col sm:flex-row gap-2">
          {isFinalized ? (
            <>
              <button
                type="button"
                onClick={() => openPdf(deliveryNote.id)}
                className="bg-white dark:bg-gray-800 border border-teal-500 text-teal-700 dark:text-teal-300 px-4 py-2 rounded-lg hover:bg-teal-50 dark:hover:bg-teal-900/20 flex items-center justify-center font-medium text-sm"
                style={{ minHeight: '44px' }}
                title="Ouvrir le PDF du bon de livraison pour impression"
              >
                <Printer className="mr-2" size={16} />
                Imprimer
              </button>
              <button
                type="button"
                onClick={onCancel}
                className="bg-green-600 text-white px-4 py-2 rounded-lg hover:bg-green-700 flex items-center justify-center font-medium text-sm"
                style={{ minHeight: '44px' }}
              >
                <Check className="mr-2" size={16} />
                Terminer
              </button>
            </>
          ) : (
            <>
              <button
                type="button"
                onClick={handleSaveDraft}
                disabled={saving || shipping || !clientId}
                className="bg-green-600 text-white px-4 py-2 rounded-lg hover:bg-green-700 disabled:opacity-50 flex items-center justify-center font-medium text-sm"
              >
                <Save className="mr-2" size={16} />
                {saving ? 'Sauvegarde...' : 'Sauvegarder'}
              </button>

              {noSignature ? (
                <button
                  type="button"
                  onClick={handleShipWithoutSignature}
                  disabled={saving || shipping || !clientId || materials.length === 0}
                  className="bg-teal-600 text-white px-4 py-2 rounded-lg hover:bg-teal-700 disabled:opacity-50 flex items-center justify-center font-medium text-sm"
                >
                  <Printer className="mr-2" size={16} />
                  {shipping ? 'Expédition...' : 'Expédier et imprimer'}
                </button>
              ) : (
                <button
                  type="button"
                  onClick={handlePresentToClient}
                  disabled={saving || shipping || !clientId || materials.length === 0}
                  className="bg-blue-600 text-white px-4 py-2 rounded-lg hover:bg-blue-700 disabled:opacity-50 flex items-center justify-center font-medium text-sm"
                >
                  <FileText className="mr-2" size={16} />
                  {saving ? 'Préparation...' : 'Présenter'}
                </button>
              )}

              <button
                type="button"
                onClick={onCancel}
                className="bg-white dark:bg-gray-800 border border-red-300 dark:border-red-700 text-red-600 dark:text-red-400 px-4 py-2 rounded-lg hover:bg-red-50 dark:hover:bg-red-900/20 font-medium text-sm"
              >
                Annuler
              </button>
            </>
          )}
        </div>
      </div>

      <div className="space-y-4">
      {/* ==========================================
          SECTION 1: CLIENT + EMAILS (copie du BT)
          ========================================== */}
      <div className="bg-blue-50 dark:bg-blue-900/20 rounded-xl shadow-lg p-4 sm:p-6 border border-gray-200 dark:border-gray-700 space-y-4">
        <div>
          <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2">
            <User className="inline mr-2" size={16} />
            Client *
          </label>

          <div className="flex gap-2">
            <select
              className={`flex-1 min-w-0 px-3 py-2 border rounded-lg focus:ring-2 focus:ring-blue-500 ${
                isEdit ? 'bg-gray-100 dark:bg-gray-700 cursor-not-allowed border-gray-300 dark:border-gray-600' : 'border-gray-300 dark:border-gray-600 dark:bg-gray-800 dark:text-gray-100'
              }`}
              style={{ maxWidth: 'calc(100vw - 240px)' }}
              value={clientId}
              onChange={(e) => handleClientSelect(e.target.value)}
              disabled={isEdit}
            >
              <option value="">Sélectionner un client</option>
              {clients.map(client => (
                <option key={client.id} value={client.id}>
                  {client.name.length > 40 ? client.name.substring(0, 40) + '...' : client.name}
                </option>
              ))}
            </select>

            <button
              type="button"
              onClick={() => {
                loadClients();
                toast.success('Liste des clients actualisée');
              }}
              className="flex-shrink-0 w-12 h-12 bg-gray-600 dark:bg-gray-700 text-white rounded-lg hover:bg-gray-700 dark:hover:bg-gray-600 flex items-center justify-center"
              title="Actualiser la liste des clients"
            >
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <polyline points="23 4 23 10 17 10"></polyline>
                <path d="M20.49 15a9 9 0 1 1-2.12-9.36L23 10"></path>
              </svg>
            </button>

            <button
              type="button"
              onClick={handleEditClient}
              disabled={!selectedClient}
              className={`flex-shrink-0 w-12 h-12 rounded-lg flex items-center justify-center ${
                selectedClient
                  ? 'bg-blue-600 text-white hover:bg-blue-700'
                  : 'bg-gray-300 dark:bg-gray-700 text-gray-500 dark:text-gray-400 cursor-not-allowed'
              }`}
              title={selectedClient ? 'Modifier le client sélectionné' : 'Sélectionnez un client d\'abord'}
            >
              <PenTool size={20} />
            </button>

            <button
              type="button"
              onClick={handleNewClient}
              className="flex-shrink-0 w-12 h-12 bg-green-600 text-white rounded-lg hover:bg-green-700 flex items-center justify-center"
              title="Créer un nouveau client"
            >
              <Plus size={20} />
            </button>
          </div>

          {selectedClient && (
            <div className="mt-2 p-2 bg-white dark:bg-gray-800 rounded text-sm text-blue-800 dark:text-blue-200">
              {selectedClient.address && <div>{selectedClient.address}</div>}
              {selectedClient.email && <div>{selectedClient.email}</div>}
            </div>
          )}
        </div>

        {/* Emails destinataires (sous le client) */}
        {selectedClient && (selectedClient.email || selectedClient.email_2 || selectedClient.email_admin) && (
          <div className="bg-white dark:bg-gray-800 border border-blue-200 dark:border-blue-800 rounded-lg p-4">
            <h3 className="text-sm font-semibold text-blue-900 dark:text-blue-200 mb-3 flex items-center">
              <Mail className="mr-2" size={16} />
              Emails pour envoi du bon de livraison
            </h3>
            <div className="space-y-2">
              {selectedClient.email && (
                <label className="flex items-center space-x-3 cursor-pointer hover:bg-blue-50 dark:hover:bg-blue-900/30 p-2 rounded transition"
                  style={{ minHeight: '44px' }}>
                  <input
                    type="checkbox"
                    checked={selectedEmails.email}
                    onChange={() => handleEmailSelection('email')}
                    className="w-4 h-4 text-blue-600 rounded focus:ring-2 focus:ring-blue-500"
                  />
                  <div className="flex-1">
                    <span className="text-sm font-medium text-gray-900 dark:text-gray-100">Principal</span>
                    <span className="text-sm text-gray-600 dark:text-gray-400 ml-2">{selectedClient.email}</span>
                  </div>
                </label>
              )}

              {selectedClient.email_2 && (
                <label className="flex items-center space-x-3 cursor-pointer hover:bg-blue-50 p-2 rounded transition"
                  style={{ minHeight: '44px' }}>
                  <input
                    type="checkbox"
                    checked={selectedEmails.email_2}
                    onChange={() => handleEmailSelection('email_2')}
                    className="w-4 h-4 text-blue-600 rounded focus:ring-2 focus:ring-blue-500"
                  />
                  <div className="flex-1">
                    <span className="text-sm font-medium text-gray-900 dark:text-gray-100">Secondaire</span>
                    <span className="text-sm text-gray-600 dark:text-gray-400 ml-2">{selectedClient.email_2}</span>
                  </div>
                </label>
              )}

              {selectedClient.email_admin && (
                <label className="flex items-center space-x-3 cursor-pointer hover:bg-blue-50 p-2 rounded transition"
                  style={{ minHeight: '44px' }}>
                  <input
                    type="checkbox"
                    checked={selectedEmails.email_admin}
                    onChange={() => handleEmailSelection('email_admin')}
                    className="w-4 h-4 text-blue-600 rounded focus:ring-2 focus:ring-blue-500"
                  />
                  <div className="flex-1">
                    <span className="text-sm font-medium text-gray-900 dark:text-gray-100">Administration</span>
                    <span className="text-sm text-gray-600 dark:text-gray-400 ml-2">{selectedClient.email_admin}</span>
                  </div>
                </label>
              )}
            </div>

            <div className="mt-3 pt-3 border-t border-blue-200 dark:border-blue-800">
              <p className="text-xs text-blue-700 dark:text-blue-300">
                {Object.values(selectedEmails).filter(Boolean).length} email(s) sélectionné(s) pour l&apos;envoi
              </p>
            </div>
          </div>
        )}

        {/* Prix Jobé (sous les emails, dans la section client) */}
        {selectedClient && (
          <div className="bg-amber-50 dark:bg-amber-900/20 border-2 border-amber-300 dark:border-amber-700 rounded-lg p-4">
            <label className="flex items-start gap-3 cursor-pointer">
              <input
                type="checkbox"
                checked={isPrixJobe}
                onChange={(e) => { setIsPrixJobe(e.target.checked); onFormChange?.(); }}
                className="mt-1 w-5 h-5 text-amber-600 rounded focus:ring-2 focus:ring-amber-500"
              />
              <div className="flex-1">
                <div className="font-semibold text-amber-900 dark:text-amber-200 flex items-center gap-2">
                  Prix Jobé
                </div>
                <p className="text-sm text-amber-700 dark:text-amber-300 mt-1">
                  Le client recevra un BL simplifié (sans prix des matériels).
                </p>
                <p className="text-xs text-amber-600 dark:text-amber-400 mt-1">
                  Le bureau recevra les 2 versions: simplifiée + complète
                </p>
              </div>
            </label>
          </div>
        )}

        {/* Expédition sans signature (colis / pochette « bordereau d'expédition ») */}
        {selectedClient && (
          <div className={`rounded-lg p-4 border-2 ${noSignature ? 'bg-teal-50 dark:bg-teal-900/20 border-teal-400 dark:border-teal-600' : 'bg-white dark:bg-gray-800 border-gray-200 dark:border-gray-700'}`}>
            <label className="flex items-start gap-3 cursor-pointer" style={{ minHeight: '44px' }}>
              <input
                type="checkbox"
                checked={noSignature}
                disabled={isFinalized}
                onChange={(e) => { setNoSignature(e.target.checked); onFormChange?.(); }}
                className="mt-1 w-5 h-5 text-teal-600 rounded focus:ring-2 focus:ring-teal-500"
              />
              <div className="flex-1">
                <div className="font-semibold text-gray-900 dark:text-gray-100 flex items-center gap-2">
                  <Package size={16} className="text-teal-600 dark:text-teal-400" />
                  Expédition sans signature (colis / pochette)
                </div>
                <p className="text-sm text-gray-600 dark:text-gray-400 mt-1">
                  Le client n&apos;est pas présent: le BL est finalisé sans signature et le bordereau
                  pliable s&apos;imprime (en-tête + adresse visibles une fois plié en 3 puis en 2).
                </p>
              </div>
            </label>
          </div>
        )}
      </div>

      {/* ==========================================
          SECTION 2: DÉTAILS LIVRAISON
          ========================================== */}
      <div className="bg-white dark:bg-gray-900 rounded-xl shadow-lg p-4 sm:p-6 border border-gray-200 dark:border-gray-700">
        <h2 className="text-lg font-bold text-gray-900 dark:text-gray-100 mb-4 flex items-center">
          <Truck className="mr-2 text-orange-500" size={20} />
          Détails de la livraison
        </h2>

        <div className="space-y-4">
          {/* Date de livraison */}
          <div>
            <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">
              <Calendar className="inline mr-1" size={14} />
              Date de livraison
            </label>
            <input
              type="date"
              value={deliveryDate}
              onChange={(e) => { setDeliveryDate(e.target.value); onFormChange?.(); }}
              className="w-full sm:w-64 px-3 py-3 border border-gray-300 dark:border-gray-600 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-500 text-base bg-white dark:bg-gray-800 text-gray-900 dark:text-gray-100"
              style={{ minHeight: '44px' }}
            />
          </div>

          {/* BA lié (sous la date) */}
          <div>
            <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">
              <FileText className="inline mr-1" size={14} />
              BA Client (optionnel)
            </label>

            <div className="flex gap-2 mb-2">
              <button
                type="button"
                onClick={() => { setLinkedPoMode('list'); setIsManualPo(false); onFormChange?.(); }}
                className={`px-3 py-1 rounded text-xs font-medium ${
                  linkedPoMode === 'list'
                    ? 'bg-teal-100 dark:bg-teal-900/30 text-teal-700 dark:text-teal-300 border border-teal-300 dark:border-teal-700'
                    : 'bg-gray-100 dark:bg-gray-700 text-gray-600 dark:text-gray-400 border border-gray-200 dark:border-gray-600'
                }`}
                style={{ minHeight: '44px' }}
              >
                Liste
              </button>
              <button
                type="button"
                onClick={() => { setLinkedPoMode('manual'); setIsManualPo(true); onFormChange?.(); }}
                className={`px-3 py-1 rounded text-xs font-medium ${
                  linkedPoMode === 'manual'
                    ? 'bg-teal-100 text-teal-700 border border-teal-300'
                    : 'bg-gray-100 dark:bg-gray-700 text-gray-600 dark:text-gray-400 border border-gray-200 dark:border-gray-600'
                }`}
                style={{ minHeight: '44px' }}
              >
                Manuel
              </button>
            </div>

            {linkedPoMode === 'list' ? (
              <select
                value={linkedPoId}
                onChange={(e) => { setLinkedPoId(e.target.value); onFormChange?.(); }}
                className="w-full px-3 py-3 border border-gray-300 dark:border-gray-600 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-500 text-base bg-white dark:bg-gray-800 text-gray-900 dark:text-gray-100"
                style={{ minHeight: '44px' }}
              >
                <option value="">-- Aucun BA --</option>
                {purchaseOrders.map(po => (
                  <option key={po.id} value={po.id}>
                    {po.po_number} - {po.description ? po.description.substring(0, 20) + '...' : 'Sans desc.'} - {new Intl.NumberFormat('fr-CA', { style: 'currency', currency: 'CAD' }).format(po.amount || 0)}
                  </option>
                ))}
              </select>
            ) : (
              <input
                type="text"
                value={linkedPoId}
                onChange={(e) => { setLinkedPoId(e.target.value); onFormChange?.(); }}
                onBlur={(e) => setLinkedPoId(e.target.value.toUpperCase())}
                placeholder="Entrer le # BA ou Job client"
                autoCorrect="off"
                autoCapitalize="off"
                spellCheck={false}
                className="w-full px-3 py-3 border border-gray-300 dark:border-gray-600 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-500 text-base uppercase bg-white dark:bg-gray-800 text-gray-900 dark:text-gray-100"
                style={{ minHeight: '44px', textTransform: 'uppercase' }}
              />
            )}
          </div>
        </div>

        {/* Description */}
        <div className="mt-4">
          <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">
            Description de la livraison
          </label>
          <textarea
            value={deliveryDescription}
            onChange={(e) => { setDeliveryDescription(e.target.value); onFormChange?.(); }}
            onBlur={(e) => setDeliveryDescription(e.target.value.toUpperCase())}
            placeholder="DESCRIPTION DU MATÉRIEL LIVRÉ..."
            rows={3}
            autoCorrect="on"
            autoCapitalize="sentences"
            spellCheck={true}
            className="w-full px-3 py-3 border border-gray-300 dark:border-gray-600 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-500 text-base resize-none uppercase bg-white dark:bg-gray-800 text-gray-900 dark:text-gray-100"
            style={{ textTransform: 'uppercase' }}
          />
        </div>
      </div>

      {/* ==========================================
          SECTION 3: MATÉRIAUX
          ========================================== */}
      <div className="bg-white dark:bg-gray-900 rounded-xl shadow-lg p-4 sm:p-6 border border-gray-200 dark:border-gray-700">
        <h2 className="text-lg font-bold text-gray-900 dark:text-gray-100 mb-4 flex items-center">
          <Package className="mr-2 text-blue-600" size={20} />
          Matériaux livrés
          {materials.length > 0 && (
            <span className="ml-2 bg-blue-100 dark:bg-blue-900/30 text-blue-700 dark:text-blue-300 px-2 py-0.5 rounded-full text-sm">
              {materials.length}
            </span>
          )}
        </h2>

        <DuplicateMaterialsFlag materials={materials} className="mb-4" />

        <div className="flex flex-wrap gap-2 mb-4">
          <button
            type="button"
            onClick={loadClientSubmissions}
            disabled={!selectedClient || isLoadingSubmissions}
            className="bg-blue-500 dark:bg-blue-600 text-white px-4 py-2 rounded-lg hover:bg-blue-600 dark:hover:bg-blue-700 disabled:bg-gray-400 dark:disabled:bg-gray-600 disabled:cursor-not-allowed flex items-center gap-2 text-sm"
            title={!selectedClient ? "Sélectionnez d'abord un client" : "Importer depuis une soumission"}
            style={{ minHeight: '44px' }}
          >
            <FileText size={16} />
            {isLoadingSubmissions ? 'Chargement...' : 'Ajout de soumission'}
          </button>
          <button
            type="button"
            onClick={loadClientSupplierPurchases}
            disabled={!selectedClient || isLoadingSupplierPurchases}
            className="bg-purple-600 dark:bg-purple-700 text-white px-4 py-2 rounded-lg hover:bg-purple-700 dark:hover:bg-purple-800 disabled:bg-gray-400 dark:disabled:bg-gray-600 disabled:cursor-not-allowed flex items-center gap-2 text-sm"
            title={!selectedClient ? "Sélectionnez d'abord un client" : "Importer depuis un achat fournisseur"}
            style={{ minHeight: '44px' }}
          >
            <Package size={16} />
            {isLoadingSupplierPurchases ? 'Chargement...' : 'Ajout de fournisseur'}
          </button>
        </div>

        {/* Tableau compact BO — items importés avec ordered_quantity */}
        {(() => {
          const boMaterials = materials.filter(m => m.ordered_quantity != null);
          if (boMaterials.length === 0) return null;
          // Produits présents sur plus d'une ligne du BL (B/O + manuels): code → nb de lignes
          const dupCounts = new Map(findDuplicateMaterials(materials).map(d => [d.code, d.count]));

          return (
            <div className="bg-gray-50 dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-lg overflow-x-auto mb-4">
              {/* Version mobile/tablette */}
              <div className="lg:hidden">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="text-[10px] text-gray-500 dark:text-gray-400 bg-gray-100 dark:bg-gray-700 border-b border-gray-200 dark:border-gray-600">
                      <th className="px-2 py-2 text-left">Article</th>
                      <th className="px-1 py-2 text-center w-16">CMD</th>
                      <th className="px-1 py-2 text-center w-14">Déjà</th>
                      <th className="px-1 py-2 text-center w-16">Expédié</th>
                      <th className="px-1 py-2 text-center w-14">B/O</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-200 dark:divide-gray-700">
                    {boMaterials.map((m, idx) => {
                      const ordered = parseFloat(m.ordered_quantity) || 0;
                      const prevDel = parseFloat(m.previously_delivered) || 0;
                      const qty = parseFloat(m.quantity) || 0;
                      const bo = Math.max(0, ordered - prevDel - qty);
                      const matIndex = materials.findIndex(mat => mat === m);
                      const code = m.code || m.product_code || m.product?.product_id || m.product_id || '';

                      return (
                        <tr key={idx} className={dupCounts.has(materialCodeKey(m)) ? DUPLICATE_ROW_CLASS : ''}>
                          <td className="px-2 py-2">
                            <div className="flex items-start gap-2">
                              <div className="flex-1 min-w-0">
                                {code && (
                                  <span className="font-mono text-[10px] font-bold text-blue-700 dark:text-blue-300 block">
                                    {code} <DuplicateLineBadge count={dupCounts.get(materialCodeKey(m))} />
                                  </span>
                                )}
                                <span className="text-xs text-gray-900 dark:text-gray-100 line-clamp-2">
                                  {m.description || m.product?.description || 'Article'}
                                </span>
                              </div>
                              <button
                                type="button"
                                onClick={() => removeMaterialAtIndex(matIndex)}
                                className="flex-shrink-0 inline-flex items-center justify-center w-9 h-9 text-red-500 hover:text-red-700 hover:bg-red-50 dark:hover:bg-red-900/20 rounded"
                                title="Retirer cet article"
                                aria-label="Retirer cet article"
                              >
                                <Trash2 size={16} />
                              </button>
                            </div>
                          </td>
                          <td className="px-1 py-2 text-center">
                            <input
                              type="number"
                              inputMode="numeric"
                              value={m.ordered_quantity ?? 0}
                              onFocus={(e) => e.target.select()}
                              onChange={(e) => {
                                const val = Math.max(0, parseFloat(e.target.value) || 0);
                                const updated = [...materials];
                                updated[matIndex] = { ...updated[matIndex], ordered_quantity: val };
                                setMaterials(updated);
                                onFormChange?.();
                              }}
                              autoCorrect="off"
                              autoCapitalize="off"
                              spellCheck={false}
                              className="w-14 text-center text-xs font-semibold text-gray-700 dark:text-gray-300 bg-white dark:bg-gray-700 border border-gray-300 dark:border-gray-600 rounded px-1 py-1"
                              style={{ minHeight: '44px' }}
                              min="0"
                            />
                          </td>
                          <td className="px-1 py-2 text-center">
                            <input
                              type="number"
                              inputMode="numeric"
                              value={m.previously_delivered ?? 0}
                              onFocus={(e) => e.target.select()}
                              onChange={(e) => {
                                const val = Math.max(0, parseFloat(e.target.value) || 0);
                                const updated = [...materials];
                                updated[matIndex] = { ...updated[matIndex], previously_delivered: val };
                                setMaterials(updated);
                                onFormChange?.();
                              }}
                              autoCorrect="off"
                              autoCapitalize="off"
                              spellCheck={false}
                              className="w-14 text-center text-xs text-gray-600 dark:text-gray-300 bg-white dark:bg-gray-700 border border-gray-300 dark:border-gray-600 rounded px-1 py-1"
                              style={{ minHeight: '44px' }}
                              min="0"
                            />
                          </td>
                          <td className="px-1 py-2 text-center">
                            <input
                              type="number"
                              inputMode="numeric"
                              value={m.quantity ?? 0}
                              onFocus={(e) => e.target.select()}
                              onChange={(e) => {
                                const val = Math.max(0, parseFloat(e.target.value) || 0);
                                const updated = [...materials];
                                updated[matIndex] = { ...updated[matIndex], quantity: val };
                                setMaterials(updated);
                                onFormChange?.();
                              }}
                              autoCorrect="off"
                              autoCapitalize="off"
                              spellCheck={false}
                              className="w-14 text-center text-sm font-bold text-blue-700 dark:text-blue-300 bg-white dark:bg-gray-700 border border-gray-300 dark:border-gray-600 rounded px-1 py-1"
                              style={{ minHeight: '44px' }}
                              min="0"
                            />
                          </td>
                          <td className="px-1 py-2 text-center text-xs font-semibold text-gray-900 dark:text-gray-100">
                            {bo}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              {/* Version desktop */}
              <div className="hidden lg:block">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="text-xs text-gray-500 dark:text-gray-400 bg-gray-100 dark:bg-gray-700 border-b border-gray-200 dark:border-gray-600">
                      <th className="px-2 py-2 text-left">Code</th>
                      <th className="px-2 py-2 text-left">Description</th>
                      <th className="px-2 py-2 text-center">U/M</th>
                      <th className="px-2 py-2 text-center">Commandé</th>
                      <th className="px-2 py-2 text-center">Déjà livré</th>
                      <th className="px-2 py-2 text-center">Expédié</th>
                      <th className="px-2 py-2 text-center">B/O</th>
                      <th className="px-2 py-2 text-center w-12"></th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-100 dark:divide-gray-700">
                    {boMaterials.map((m, idx) => {
                      const ordered = parseFloat(m.ordered_quantity) || 0;
                      const prevDel = parseFloat(m.previously_delivered) || 0;
                      const qty = parseFloat(m.quantity) || 0;
                      const bo = Math.max(0, ordered - prevDel - qty);
                      const matIndex = materials.findIndex(mat => mat === m);

                      return (
                        <tr key={idx} className={dupCounts.has(materialCodeKey(m)) ? DUPLICATE_ROW_CLASS : ''}>
                          <td className="px-2 py-2 font-mono text-xs font-bold text-gray-900 dark:text-gray-100">
                            {m.code || m.product_code || m.product?.product_id || m.product_id || '—'}
                            {' '}<DuplicateLineBadge count={dupCounts.get(materialCodeKey(m))} />
                          </td>
                          <td className="px-2 py-2 text-gray-900 dark:text-gray-100 truncate max-w-[180px]">
                            {m.description || m.product?.description || 'Article'}
                          </td>
                          <td className="px-2 py-2 text-center text-gray-600 dark:text-gray-400">
                            {m.unit || m.product?.unit || 'UN'}
                          </td>
                          <td className="px-2 py-2 text-center">
                            <input
                              type="number"
                              inputMode="numeric"
                              value={m.ordered_quantity ?? 0}
                              onFocus={(e) => e.target.select()}
                              onChange={(e) => {
                                const val = Math.max(0, parseFloat(e.target.value) || 0);
                                const updated = [...materials];
                                updated[matIndex] = { ...updated[matIndex], ordered_quantity: val };
                                setMaterials(updated);
                                onFormChange?.();
                              }}
                              autoCorrect="off"
                              autoCapitalize="off"
                              spellCheck={false}
                              className="w-16 text-center text-sm font-semibold text-gray-900 dark:text-gray-100 bg-white dark:bg-gray-700 border border-gray-300 dark:border-gray-600 rounded px-1 py-1"
                              style={{ minHeight: '44px' }}
                              min="0"
                            />
                          </td>
                          <td className="px-2 py-2 text-center">
                            <input
                              type="number"
                              inputMode="numeric"
                              value={m.previously_delivered ?? 0}
                              onFocus={(e) => e.target.select()}
                              onChange={(e) => {
                                const val = Math.max(0, parseFloat(e.target.value) || 0);
                                const updated = [...materials];
                                updated[matIndex] = { ...updated[matIndex], previously_delivered: val };
                                setMaterials(updated);
                                onFormChange?.();
                              }}
                              autoCorrect="off"
                              autoCapitalize="off"
                              spellCheck={false}
                              className="w-16 text-center text-sm text-gray-600 dark:text-gray-300 bg-white dark:bg-gray-700 border border-gray-300 dark:border-gray-600 rounded px-1 py-1"
                              style={{ minHeight: '44px' }}
                              min="0"
                            />
                          </td>
                          <td className="px-2 py-2 text-center">
                            <input
                              type="number"
                              inputMode="numeric"
                              value={m.quantity ?? 0}
                              onFocus={(e) => e.target.select()}
                              onChange={(e) => {
                                const val = Math.max(0, parseFloat(e.target.value) || 0);
                                const updated = [...materials];
                                updated[matIndex] = { ...updated[matIndex], quantity: val };
                                setMaterials(updated);
                                onFormChange?.();
                              }}
                              autoCorrect="off"
                              autoCapitalize="off"
                              spellCheck={false}
                              className="w-16 text-center text-sm font-bold text-blue-700 dark:text-blue-300 bg-white dark:bg-gray-700 border border-gray-300 dark:border-gray-600 rounded px-1 py-1"
                              style={{ minHeight: '44px' }}
                              min="0"
                            />
                          </td>
                          <td className="px-2 py-2 text-center font-semibold text-gray-900 dark:text-gray-100">
                            {bo}
                          </td>
                          <td className="px-2 py-2 text-center">
                            <button
                              type="button"
                              onClick={() => removeMaterialAtIndex(matIndex)}
                              className="inline-flex items-center justify-center w-9 h-9 text-red-500 hover:text-red-700 hover:bg-red-50 dark:hover:bg-red-900/20 rounded"
                              title="Retirer cet article"
                              aria-label="Retirer cet article"
                            >
                              <Trash2 size={16} />
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          );
        })()}

        {/* MaterialSelector — items manuels (sans ordered_quantity) */}
        {(() => {
          const nonBoMaterials = materials.filter(m => m.ordered_quantity == null);
          const boMaterials = materials.filter(m => m.ordered_quantity != null);
          return (
            <MaterialSelector
              materials={nonBoMaterials}
              allMaterials={materials}
              onMaterialsChange={(newNonBo) => {
                setMaterials([...boMaterials, ...newNonBo]);
                onFormChange?.();
              }}
              sourceType="delivery_note"
              sourceId={deliveryNote?.id || null}
              sourceNumber={deliveryNote?.bl_number || null}
              sourceClientName={selectedClient?.name || null}
            />
          );
        })()}
      </div>

      {/* ==========================================
          SECTION 4: BOUTONS D'ACTION (identiques au haut)
          ========================================== */}
      <div className="bg-white dark:bg-gray-900 rounded-xl shadow-lg p-4 sm:p-6 border border-gray-200 dark:border-gray-700">
        <div className="flex flex-col sm:flex-row gap-2">
          {isFinalized ? (
            <>
              <button
                type="button"
                onClick={() => openPdf(deliveryNote.id)}
                className="bg-white dark:bg-gray-800 border border-teal-500 text-teal-700 dark:text-teal-300 px-6 py-3 rounded-lg hover:bg-teal-50 dark:hover:bg-teal-900/20 flex items-center justify-center font-medium"
                style={{ minHeight: '44px' }}
                title="Ouvrir le PDF du bon de livraison pour impression"
              >
                <Printer className="mr-2" size={16} />
                Imprimer le BL
              </button>
              <button
                type="button"
                onClick={onCancel}
                className="bg-green-600 text-white px-6 py-3 rounded-lg hover:bg-green-700 flex items-center justify-center font-medium"
                style={{ minHeight: '44px' }}
              >
                <Check className="mr-2" size={16} />
                Terminer
              </button>
            </>
          ) : (
            <>
              <button
                type="button"
                onClick={handleSaveDraft}
                disabled={saving || shipping || !clientId}
                className="bg-green-600 text-white px-6 py-3 rounded-lg hover:bg-green-700 disabled:opacity-50 flex items-center justify-center font-medium"
                style={{ minHeight: '44px' }}
              >
                <Save className="mr-2" size={16} />
                {saving ? 'Sauvegarde...' : 'Sauvegarder'}
              </button>

              {noSignature ? (
                <button
                  type="button"
                  onClick={handleShipWithoutSignature}
                  disabled={saving || shipping || !clientId || materials.length === 0}
                  className="bg-teal-600 text-white px-6 py-3 rounded-lg hover:bg-teal-700 disabled:opacity-50 flex items-center justify-center font-medium"
                  style={{ minHeight: '44px' }}
                >
                  <Printer className="mr-2" size={16} />
                  {shipping ? 'Expédition...' : 'Expédier sans signature et imprimer'}
                </button>
              ) : (
                <button
                  type="button"
                  onClick={handlePresentToClient}
                  disabled={saving || shipping || !clientId || materials.length === 0}
                  className="bg-blue-600 text-white px-6 py-3 rounded-lg hover:bg-blue-700 disabled:opacity-50 flex items-center justify-center font-medium"
                  style={{ minHeight: '44px' }}
                >
                  <FileText className="mr-2" size={16} />
                  {saving ? 'Préparation...' : 'Présenter au client'}
                </button>
              )}

              <button
                type="button"
                onClick={onCancel}
                className="bg-white dark:bg-gray-800 border border-red-300 dark:border-red-700 text-red-600 dark:text-red-400 px-6 py-3 rounded-lg hover:bg-red-50 dark:hover:bg-red-900/20 font-medium"
                style={{ minHeight: '44px' }}
              >
                Annuler
              </button>
            </>
          )}
        </div>

        {/* Indicateurs */}
        {!clientId && (
          <p className="mt-2 text-sm text-orange-600 dark:text-orange-400">
            Sélectionnez un client pour activer les boutons
          </p>
        )}
        {clientId && materials.length === 0 && (
          <p className="mt-2 text-sm text-orange-600">
            Ajoutez au moins un matériau pour pouvoir {noSignature ? 'expédier' : 'présenter au client'}
          </p>
        )}
      </div>

      {/* ==========================================
          CLIENT MODAL (identique au BT)
          ========================================== */}
      {showClientModal && (
        <ClientModal
          open={showClientModal}
          onClose={() => setShowClientModal(false)}
          onSaved={handleClientSaved}
          client={editingClient}
        />
      )}

      {/* ==========================================
          MODAL IMPORT SOUMISSIONS
          ========================================== */}
      {showSubmissionModal && (
        <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50 p-4">
          <div className="bg-white dark:bg-gray-900 rounded-lg max-w-4xl w-full max-h-[90vh] flex flex-col">
            <div className="p-6 border-b dark:border-gray-700 flex justify-between items-center">
              <h2 className="text-xl font-bold text-gray-900 dark:text-gray-100 flex items-center gap-2">
                <FileText className="text-blue-600" size={24} />
                Import depuis Soumissions
              </h2>
              <button
                onClick={() => {
                  setShowSubmissionModal(false);
                  setSelectedSubmissionForImport(null);
                  setSelectedSubmissionItems([]);
                }}
                className="text-gray-400 hover:text-gray-600 dark:text-gray-500 dark:hover:text-gray-300"
              >
                <X size={24} />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-6">
              {!selectedSubmissionForImport ? (
                <div className="space-y-3">
                  <p className="text-sm text-gray-600 dark:text-gray-400 mb-4">
                    Sélectionnez une soumission pour voir ses articles
                  </p>
                  {submissions.map((submission) => (
                    <div
                      key={submission.id}
                      onClick={() => selectSubmissionForImport(submission)}
                      className="p-4 border border-gray-200 dark:border-gray-700 rounded-lg hover:border-blue-500 dark:hover:border-blue-500 hover:bg-blue-50 dark:hover:bg-blue-900/20 cursor-pointer transition bg-white dark:bg-gray-800"
                    >
                      <div className="flex justify-between items-start">
                        <div>
                          <h3 className="font-semibold text-gray-900 dark:text-gray-100">
                            Soumission #{submission.submission_number}
                          </h3>
                          <p className="text-sm text-gray-600 dark:text-gray-400 mt-1">
                            {new Date(submission.created_at).toLocaleDateString('fr-CA')}
                          </p>
                          {submission.description && (
                            <p className="text-sm text-gray-500 dark:text-gray-400 mt-1">{submission.description}</p>
                          )}
                        </div>
                        <div className="text-right">
                          <div className="text-sm text-gray-500 dark:text-gray-400">
                            {submission.items?.length || 0} articles
                          </div>
                          <div className="text-lg font-bold text-gray-900 dark:text-gray-100 mt-1">
                            {new Intl.NumberFormat('fr-CA', {
                              style: 'currency',
                              currency: 'CAD'
                            }).format(submission.total || 0)}
                          </div>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="space-y-4">
                  <div className="flex items-center justify-between mb-4">
                    <button
                      onClick={() => {
                        setSelectedSubmissionForImport(null);
                        setSelectedSubmissionItems([]);
                      }}
                      className="text-blue-600 dark:text-blue-400 hover:text-blue-700 dark:hover:text-blue-300 flex items-center gap-2"
                    >
                      &larr; Retour aux soumissions
                    </button>
                    <button
                      onClick={toggleAllSubmissionItemsSelection}
                      className="text-sm text-blue-600 dark:text-blue-400 hover:text-blue-700 dark:hover:text-blue-300"
                    >
                      {selectedSubmissionItems.length === selectedSubmissionForImport.items.length
                        ? 'Tout désélectionner'
                        : 'Tout sélectionner'}
                    </button>
                  </div>

                  <div className="bg-blue-50 dark:bg-blue-900/20 p-4 rounded-lg mb-4">
                    <h3 className="font-semibold text-gray-900 dark:text-gray-100">
                      Soumission #{selectedSubmissionForImport.submission_number}
                    </h3>
                    <p className="text-sm text-gray-600 dark:text-gray-400">
                      {selectedSubmissionItems.length} / {selectedSubmissionForImport.items?.length || 0} articles sélectionnés
                    </p>
                  </div>

                  <div className="space-y-2">
                    {selectedSubmissionForImport.items?.map((item, index) => (
                      <label
                        key={index}
                        className={`flex items-start gap-3 p-3 border rounded-lg cursor-pointer transition ${
                          selectedSubmissionItems.includes(index)
                            ? 'border-blue-500 dark:border-blue-400 bg-blue-50 dark:bg-blue-900/20'
                            : 'border-gray-200 dark:border-gray-700 hover:border-gray-300 dark:hover:border-gray-600 dark:bg-gray-800'
                        }`}
                      >
                        <input
                          type="checkbox"
                          checked={selectedSubmissionItems.includes(index)}
                          onChange={() => toggleSubmissionItemSelection(index)}
                          className="mt-1 w-4 h-4 text-blue-600 rounded focus:ring-2 focus:ring-blue-500"
                        />
                        <div className="flex-1 min-w-0">
                          <div className="flex justify-between items-start gap-2">
                            <div className="flex-1">
                              <div className="font-medium text-gray-900 dark:text-gray-100">
                                {item.product_id || item.code ? `[${item.product_id || item.code}] ` : ''}
                                {item.name || item.description}
                              </div>
                              <div className="text-sm text-gray-600 dark:text-gray-400 mt-1">
                                Qté: {item.quantity} {item.unit || 'UN'}
                              </div>
                            </div>
                            <div className="text-right">
                              <div className="font-semibold text-gray-900 dark:text-gray-100">
                                {new Intl.NumberFormat('fr-CA', {
                                  style: 'currency',
                                  currency: 'CAD'
                                }).format(item.price || item.selling_price || item.unit_price || 0)}
                              </div>
                              <div className="text-xs text-gray-500 dark:text-gray-400">par {item.unit || 'UN'}</div>
                            </div>
                          </div>
                        </div>
                      </label>
                    ))}
                  </div>
                </div>
              )}
            </div>

            <div className="p-6 border-t dark:border-gray-700 flex justify-end gap-3">
              <button
                onClick={() => {
                  setShowSubmissionModal(false);
                  setSelectedSubmissionForImport(null);
                  setSelectedSubmissionItems([]);
                }}
                className="px-4 py-2 border border-gray-300 dark:border-gray-600 rounded-lg hover:bg-gray-50 dark:hover:bg-gray-700 dark:text-gray-300 dark:bg-gray-800"
                style={{ minHeight: '44px' }}
              >
                Annuler
              </button>
              {selectedSubmissionForImport && (
                <button
                  onClick={importSelectedSubmissionItems}
                  disabled={selectedSubmissionItems.length === 0}
                  className="px-4 py-2 bg-blue-600 dark:bg-blue-700 text-white rounded-lg hover:bg-blue-700 dark:hover:bg-blue-800 disabled:bg-gray-400 dark:disabled:bg-gray-600 disabled:cursor-not-allowed"
                  style={{ minHeight: '44px' }}
                >
                  Importer {selectedSubmissionItems.length} article{selectedSubmissionItems.length > 1 ? 's' : ''}
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* ==========================================
          MODAL IMPORT ACHATS FOURNISSEURS
          ========================================== */}
      {showSupplierImportModal && (
        <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50 p-4">
          <div className="bg-white dark:bg-gray-900 rounded-lg max-w-4xl w-full max-h-[90vh] flex flex-col">
            <div className="bg-purple-600 text-white p-6 rounded-t-lg flex justify-between items-center">
              <h2 className="text-xl font-bold flex items-center gap-2">
                <Package size={24} />
                Import depuis Achats Fournisseurs
              </h2>
              <button
                onClick={() => {
                  setShowSupplierImportModal(false);
                  setSelectedPurchaseForImport(null);
                  setSelectedItemsForImport([]);
                }}
                className="text-white hover:bg-white/20 rounded-lg p-2"
              >
                <X size={24} />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-6">
              {!selectedPurchaseForImport ? (
                <div className="space-y-3">
                  {/* Barre de recherche et filtres (identique au BT) */}
                  <div className="sticky top-0 bg-white dark:bg-gray-900 pb-4 space-y-3">
                    {/* Recherche */}
                    <div className="relative">
                      <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 text-gray-400" size={18} />
                      <input
                        type="text"
                        placeholder="Rechercher par # achat, fournisseur, produit..."
                        value={supplierSearchTerm}
                        onChange={(e) => setSupplierSearchTerm(e.target.value)}
                        className="w-full pl-10 pr-4 py-2 border border-gray-300 dark:border-gray-600 rounded-lg focus:ring-2 focus:ring-purple-500 focus:border-purple-500 dark:bg-gray-800 dark:text-gray-100"
                        autoCorrect="off"
                        autoCapitalize="off"
                        spellCheck={false}
                      />
                    </div>

                    {/* Filtre par client */}
                    {selectedClient && (
                      <label className="flex items-center gap-2 text-sm cursor-pointer">
                        <input
                          type="checkbox"
                          checked={filterByCurrentClient}
                          onChange={(e) => setFilterByCurrentClient(e.target.checked)}
                          className="w-4 h-4 text-purple-600 rounded focus:ring-purple-500"
                        />
                        <span className="text-gray-700 dark:text-gray-300">
                          Afficher seulement les achats liés à <strong>{selectedClient.name}</strong>
                        </span>
                      </label>
                    )}

                    {/* Compteur résultats */}
                    <p className="text-sm text-gray-500 dark:text-gray-400">
                      {getFilteredSupplierPurchases().length} achat(s) trouvé(s)
                      {filterByCurrentClient && selectedClient && ` pour ${selectedClient.name}`}
                    </p>
                  </div>

                  {/* Liste des achats */}
                  {getFilteredSupplierPurchases().length === 0 ? (
                    <div className="text-center py-8 text-gray-500 dark:text-gray-400">
                      <Package className="mx-auto mb-2 text-gray-300" size={48} />
                      <p>Aucun achat trouvé</p>
                      {filterByCurrentClient && (
                        <button
                          onClick={() => setFilterByCurrentClient(false)}
                          className="mt-2 text-purple-600 hover:underline text-sm"
                        >
                          Voir tous les achats
                        </button>
                      )}
                    </div>
                  ) : (
                    getFilteredSupplierPurchases().map((purchase) => (
                    <div
                      key={purchase.id}
                      onClick={() => selectPurchaseForImport(purchase)}
                      className="p-4 border border-gray-200 dark:border-gray-700 rounded-lg hover:border-purple-500 dark:hover:border-purple-500 hover:bg-purple-50 dark:hover:bg-purple-900/20 cursor-pointer transition bg-white dark:bg-gray-800"
                    >
                      <div className="flex justify-between items-start">
                        <div>
                          <h3 className="font-semibold text-gray-900 dark:text-gray-100">
                            AF #{purchase.purchase_number}
                          </h3>
                          <p className="text-sm text-gray-600 dark:text-gray-400 mt-1">
                            {purchase.supplier_name}
                          </p>
                          {purchase.linked_po_number && (
                            <p className="text-xs text-purple-600 mt-1">
                              🔗 PO: {purchase.linked_po_number}
                            </p>
                          )}
                          <p className="text-sm text-gray-500 dark:text-gray-400 mt-1">
                            {new Date(purchase.created_at).toLocaleDateString('fr-CA')}
                          </p>
                        </div>
                        <div className="text-right">
                          <div className="text-sm text-gray-500 dark:text-gray-400">
                            {purchase.items?.length || 0} articles
                          </div>
                          <div className="text-lg font-bold text-gray-900 dark:text-gray-100 mt-1">
                            {new Intl.NumberFormat('fr-CA', {
                              style: 'currency',
                              currency: 'CAD'
                            }).format(purchase.total_amount || 0)}
                          </div>
                        </div>
                      </div>
                    </div>
                    ))
                  )}
                </div>
              ) : (
                <div className="space-y-4">
                  <div className="flex items-center justify-between mb-4">
                    <button
                      onClick={() => {
                        setSelectedPurchaseForImport(null);
                        setSelectedItemsForImport([]);
                      }}
                      className="text-purple-600 dark:text-purple-400 hover:text-purple-700 dark:hover:text-purple-300 flex items-center gap-2"
                    >
                      &larr; Retour aux achats fournisseurs
                    </button>
                    <button
                      onClick={toggleAllItemsSelection}
                      className="text-sm text-purple-600 dark:text-purple-400 hover:text-purple-700 dark:hover:text-purple-300"
                    >
                      {selectedItemsForImport.length === selectedPurchaseForImport.items.length
                        ? 'Tout désélectionner'
                        : 'Tout sélectionner'}
                    </button>
                  </div>

                  <div className="bg-purple-50 dark:bg-purple-900/20 p-4 rounded-lg mb-4">
                    <h3 className="font-semibold text-gray-900 dark:text-gray-100">
                      AF #{selectedPurchaseForImport.purchase_number} - {selectedPurchaseForImport.supplier_name}
                    </h3>
                    <p className="text-sm text-gray-600 dark:text-gray-400">
                      {selectedItemsForImport.length} / {selectedPurchaseForImport.items?.length || 0} articles sélectionnés
                    </p>
                  </div>

                  <div className="space-y-2">
                    {selectedPurchaseForImport.items?.map((item, index) => {
                      const quantity = parseFloat(item.quantity || item.qty || 1);
                      const unitPrice = parseFloat(item.cost_price || item.price || item.unit_price || 0);

                      return (
                        <label
                          key={index}
                          className={`flex items-start gap-3 p-3 border rounded-lg cursor-pointer transition ${
                            selectedItemsForImport.includes(index)
                              ? 'border-purple-500 dark:border-purple-400 bg-purple-50 dark:bg-purple-900/20'
                              : 'border-gray-200 hover:border-gray-300'
                          }`}
                        >
                          <input
                            type="checkbox"
                            checked={selectedItemsForImport.includes(index)}
                            onChange={() => toggleItemSelection(index)}
                            className="mt-1 w-4 h-4 text-purple-600 rounded focus:ring-2 focus:ring-purple-500"
                          />
                          <div className="flex-1 min-w-0">
                            <div className="flex justify-between items-start gap-2">
                              <div className="flex-1">
                                <div className="font-medium text-gray-900 dark:text-gray-100">
                                  {item.product_id || item.code || item.sku ? `[${item.product_id || item.code || item.sku}] ` : ''}
                                  {item.description || item.name || item.product_name}
                                </div>
                                <div className="text-sm text-gray-600 dark:text-gray-400 mt-1">
                                  Qté: {quantity} {item.unit || item.unity || 'UN'}
                                </div>
                              </div>
                              <div className="text-right">
                                <div className="font-semibold text-gray-900 dark:text-gray-100">
                                  {new Intl.NumberFormat('fr-CA', {
                                    style: 'currency',
                                    currency: 'CAD'
                                  }).format(unitPrice)}
                                </div>
                                <div className="text-xs text-gray-500 dark:text-gray-400">par {item.unit || item.unity || 'UN'}</div>
                              </div>
                            </div>
                          </div>
                        </label>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>

            <div className="p-6 border-t flex justify-end gap-3">
              <button
                onClick={() => {
                  setShowSupplierImportModal(false);
                  setSelectedPurchaseForImport(null);
                  setSelectedItemsForImport([]);
                }}
                className="px-4 py-2 border border-gray-300 dark:border-gray-600 rounded-lg hover:bg-gray-50 dark:hover:bg-gray-700 dark:text-gray-300 dark:bg-gray-800"
                style={{ minHeight: '44px' }}
              >
                Annuler
              </button>
              {selectedPurchaseForImport && (
                <button
                  onClick={importSelectedSupplierItems}
                  disabled={selectedItemsForImport.length === 0}
                  className="px-4 py-2 bg-purple-600 dark:bg-purple-700 text-white rounded-lg hover:bg-purple-700 dark:hover:bg-purple-800 disabled:bg-gray-400 dark:disabled:bg-gray-600 disabled:cursor-not-allowed"
                  style={{ minHeight: '44px' }}
                >
                  Importer {selectedItemsForImport.length} article{selectedItemsForImport.length > 1 ? 's' : ''}
                </button>
              )}
            </div>
          </div>
        </div>
      )}
      </div>
    </div>
  );
}
