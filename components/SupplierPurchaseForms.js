/**
 * @file components/SupplierPurchaseForms.js
 * @description Formulaires pour la gestion des achats fournisseurs (AF)
 *              - PurchaseForm: formulaire principal AF
 *              - ProductSearch: recherche produits inventaire
 *              - QuantityModal: modal saisie quantité
 *              - NonInventoryModal: modal produit non-inventaire
 *              - SelectedItemsTable: tableau articles sélectionnés
 *              - PriceUpdateModal: modal mise à jour prix
 *              - SupplierFormModal: formulaire fournisseur (dialog)
 *              - QuickSupplierModal: formulaire rapide fournisseur
 * @version 1.12.0
 * @date 2026-11-28
 * @changelog
 *   1.12.0 - Bouton et fenêtre « Nouveau produit » (remplace « Produit non-inventaire »)
 *   1.11.0 - Destinataire(s) courriel mémorisés avec l'AF (supplier_purchases.recipient_emails):
 *            en rouvrant l'AF, les cases cochées sont celles de l'envoi (avant: retour au
 *            contact principal → PDF réimprimé avec le mauvais contact). PDF: si plusieurs
 *            contacts sont cochés, ils sont TOUS imprimés (avant: seul le 1er, donc le
 *            principal dès qu'il restait coché)
 *   1.10.2 - Mode sombre (suite): boutons + fournisseur / + adresse, boutons de marge 27/30/35 % (produit non-inventaire + modal prix)
 *   1.10.1 - Mode sombre: formulaire Nouveau/Modifier Fournisseur (libellés, champs, listes, cases,
 *            Annuler), boutons Modifier/Supprimer de la liste des fournisseurs, encadré « Marge »
 *            du produit non-inventaire et bouton Annuler de cette fenêtre
 *   1.10.0 - Fenêtre « Mise à jour prix inventaire »: montants affichés en « $ CAD » et, pour une
 *            ligne achetée en USD, rappel du prix US d'origine (« = 377,00 $ US converti ») —
 *            on voit tout de suite si un prix US a été pris pour un prix CAD
 *   1.9.0 - Desktop grand écran (≥ 1536 px): largeur étendue (2xl:max-w-none) pour profiter de l'espace sur les côtés; tablette/cellulaire inchangés
 *   1.8.1 - PDF AF: le contact imprimé (nom + courriel + tél.) est le destinataire coché;
 *           plusieurs cochés → le 1er (principal, #2, #3) prime. Avant: toujours le principal.
 *   1.8.0 - Items associés: colonne « As » dans le tableau des produits sélectionnés (AF).
 *           Un tap ouvre la liste des associés (cases décochées par défaut, qté = défaut ×
 *           qté de la ligne, modifiable); les items cochés s'ajoutent à l'AF (fusion si déjà
 *           présents). Permet aussi d'associer un produit sur place.
 *   1.7.0 - Produits sélectionnés: la devise du coûtant est maintenant explicite.
 *           Bascule « CAD | USD » à deux segments (devise active mise en évidence)
 *           au lieu du bouton « USD » seul, en-tête de colonne « Prix Coût (CAD) »
 *           avec rappel « Cliquer USD pour saisir en $ US », suffixe « $ CAD » à côté
 *           du montant en mode CAD; l'en-tête « Total (CAD) » précise la devise des totaux.
 *   1.6.0 - Achats en USD: bascule CAD/USD sur le coûtant de chaque ligne d'AF
 *           (conversion immédiate en CAD, taux + frais bancaires) et sur le coûtant
 *           du modal « Produit non-inventaire » (CostPriceField partagé, qui remplace
 *           l'ancien mini-calculateur USD). cost_price reste toujours en CAD.
 *   1.5.0 - Cadre « Bon d'achat client lié »: ajout d'un sélecteur « Ou Client » (client associé
 *           même sans BA, auto-rempli depuis le BA lié). Retrait du champ « BA Acomba » du formulaire.
 *   1.4.0 - Fournisseurs: ajout d'un 2e et 3e contact (nom + email + téléphone optionnel)
 *           dans SupplierFormModal + affichage dans la liste. Dans le formulaire d'AF,
 *           sélecteur de destinataire(s) courriel (cases à cocher: contact principal + #2 + #3)
 *           utilisé pour l'envoi mailto au fournisseur.
 *   1.3.0 - PriceUpdateModal: affichage du prix de vente actuel (comparaison) + bouton "Conserver"
 *   1.2.0 - Sauvegarde automatique avant impression/envoi PDF pour corriger date N/A
 *   1.1.0 - Ajout bouton "Gestion des Soumissions" à côté de Frais de livraison (ouvre SplitView)
 *   1.0.2 - Fix curseur qui saute à la fin lors de la saisie dans les champs avec toUpperCase (CSS textTransform + onBlur)
 *   1.0.1 - Ajout attributs autoCorrect/autoCapitalize/spellCheck sur tous les champs texte
 *   1.0.0 - Version initiale
 */
import React from 'react';
import {
  MoreVertical, Eye, Edit, Trash2, FileText, Download, Search,
  Plus, Upload, X, ChevronDown, ShoppingCart, Building2, Truck,
  MapPin, Calendar, Package, DollarSign, Printer, Wrench, MessageSquare, Calculator
} from 'lucide-react';
import { useSplitView } from './SplitView/SplitViewContext';
import CostPriceField, { useExchangeRate, UsdBadge, CurrencyToggle } from './currency/CostPriceField';
import { CURRENCY_CAD, CURRENCY_USD, formatRate } from '../lib/utils/currency';
import AssociatedItemsButton from './associations/AssociatedItemsButton';

import { 
  CARRIERS,
  PURCHASE_STATUSES,
  CANADIAN_PROVINCES,
  getPostalCodePattern,
  getPostalCodePlaceholder,
  formatCurrency,
  formatUnitPrice,
  formatDate,
  exportPDF,
  generatePurchaseNumber
} from './SupplierPurchaseServices';

// ===== BOUTON GESTION SOUMISSIONS (SplitView) =====
const SoumissionsButton = () => {
  let splitView;
  try {
    splitView = useSplitView();
  } catch {
    splitView = null;
  }

  if (!splitView) return null;

  return (
    <div className="flex items-end">
      <button
        type="button"
        onClick={() => splitView.openPanel('soumissions-list', {})}
        className="bg-purple-50 dark:bg-purple-900/20 hover:bg-purple-100 dark:hover:bg-purple-900/40 border border-purple-200 dark:border-purple-700 text-purple-700 dark:text-purple-300 px-4 py-3 rounded-lg font-semibold text-sm transition-colors flex items-center gap-2"
      >
        <FileText className="w-4 h-4" />
        Gestion des Soumissions
      </button>
    </div>
  );
};

// ===== COMPOSANT PRINCIPAL DU FORMULAIRE D'ACHAT =====
export const PurchaseForm = ({ 
  // Props du hook
  purchaseForm,
  setPurchaseForm,
  suppliers,
  shippingAddresses,
  purchaseOrders,
  clients,
  selectedItems,
  setSelectedItems,
  editingPurchase,
  
  // Handlers
  handlePurchaseSubmit,
  savePurchaseOnly,
  resetForm,
  shouldShowBilingual,
  isCanadianSupplier,
  
  // États produits
  productSearchTerm,
  setProductSearchTerm,
  products,
  searchingProducts,
  focusedProductIndex,
  setFocusedProductIndex,
  showQuantityInput,
  setShowQuantityInput,
  selectedProductForQuantity,
  setSelectedProductForQuantity,
  tempQuantity,
  setTempQuantity,
  
  // Handlers produits
  handleProductKeyDown,
  handleQuantityKeyDown,
  selectProductForQuantity,
  addItemToPurchase,
  addAssociatedItemsToPurchase,
  updateItemQuantity,
  updateItemPrice,
  updateItemCostCurrency,
  updateItemUsdCost,
  usdFxFeePercent,
  updateItemNotes,
  removeItemFromPurchase,

  // États modal non-inventaire
  showNonInventoryModal,
  setShowNonInventoryModal,
  nonInventoryForm,
  setNonInventoryForm,
  showUsdCalculatorCost,
  setShowUsdCalculatorCost,
  showUsdCalculatorSelling,
  setShowUsdCalculatorSelling,
  usdAmountCost,
  setUsdAmountCost,
  usdAmountSelling,
  setUsdAmountSelling,
  usdToCadRate,
  loadingExchangeRate,
  exchangeRateError,
  
  // Fonctions modal non-inventaire
  fetchExchangeRate,
  applyProfitMargin,
  useConvertedAmountCost,
  useConvertedAmountSelling,
  addNonInventoryProduct,
  
  // États modals
  setShowSupplierFormModal,
  setShowSupplierModal,
  setShowAddressFormModal,
  setShowAddressModal,
  setShowImportSubmissionModal,
  handleFetchAvailableSubmissions,
  
  // États email
  emailStatus,
  isLoadingEmail,
  
  // Reset forms
  resetSupplierForm,
  resetAddressForm,

  // Modal mise à jour prix
  showPriceUpdateModal,
  priceUpdateItem,
  priceUpdateForm,
  setPriceUpdateForm,
  handlePriceBlur,
  applyPriceUpdateMargin,
  updateInventoryPrice,
  closePriceUpdateModal
}) => {
  
  const selectedSupplier = suppliers.find(s => s.id === purchaseForm.supplier_id);
  const selectedAddress = shippingAddresses.find(a => a.id === purchaseForm.shipping_address_id);

  // Contacts courriel disponibles pour ce fournisseur (primaire + #2 + #3 avec email)
  const supplierContacts = React.useMemo(() => {
    if (!selectedSupplier) return [];
    const list = [];
    if (selectedSupplier.email) {
      list.push({
        key: 'primary',
        name: selectedSupplier.contact_name || selectedSupplier.company_name || 'Contact principal',
        contactName: selectedSupplier.contact_name || '',
        email: selectedSupplier.email,
        phone: selectedSupplier.phone || ''
      });
    }
    if (selectedSupplier.email_2) {
      list.push({
        key: 'c2',
        name: selectedSupplier.contact_name_2 || 'Contact 2',
        contactName: selectedSupplier.contact_name_2 || '',
        email: selectedSupplier.email_2,
        phone: selectedSupplier.phone_2 || ''
      });
    }
    if (selectedSupplier.email_3) {
      list.push({
        key: 'c3',
        name: selectedSupplier.contact_name_3 || 'Contact 3',
        contactName: selectedSupplier.contact_name_3 || '',
        email: selectedSupplier.email_3,
        phone: selectedSupplier.phone_3 || ''
      });
    }
    return list;
  }, [selectedSupplier]);

  // Destinataires cochés — mémorisés AVEC l'AF (purchaseForm.recipient_emails, colonne
  // supplier_purchases.recipient_emails). Jamais enregistré (null/undefined) → contact
  // principal par défaut. Une adresse retirée de la fiche fournisseur depuis est ignorée.
  const selectedRecipientEmails = React.useMemo(() => {
    const available = supplierContacts.map((c) => c.email);
    const stored = purchaseForm.recipient_emails;
    if (Array.isArray(stored)) {
      const valid = stored.filter((e) => available.includes(e));
      if (valid.length > 0 || stored.length === 0) return valid;
    }
    return available.length > 0 ? [available[0]] : [];
  }, [purchaseForm.recipient_emails, supplierContacts]);

  const toggleRecipient = (email) => {
    const next = selectedRecipientEmails.includes(email)
      ? selectedRecipientEmails.filter((e) => e !== email)
      : [...selectedRecipientEmails, email];
    setPurchaseForm((prev) => ({ ...prev, recipient_emails: next }));
  };

  // Fournisseur tel qu'imprimé sur le PDF: le ou les contacts affichés (nom + courriel)
  // sont ceux cochés, dans l'ordre principal, #2, #3. Un seul coché → format habituel
  // (Contact / Email / Tél). Plusieurs cochés → tous listés (pdf_contacts).
  // Aucun coché → contact principal de la fiche (comportement d'origine).
  const pdfSupplier = React.useMemo(() => {
    if (!selectedSupplier) return selectedSupplier;
    const checked = supplierContacts.filter((c) => selectedRecipientEmails.includes(c.email));
    if (checked.length === 0) return selectedSupplier;
    const first = checked[0];
    return {
      ...selectedSupplier,
      contact_name: first.contactName,
      email: first.email,
      phone: first.phone || selectedSupplier.phone,
      pdf_contacts: checked.length > 1 ? checked : null,
    };
  }, [selectedSupplier, supplierContacts, selectedRecipientEmails]);

  const handlePrint = async () => {
    try {
      // Sauvegarder avant impression pour avoir created_at et purchase_number
      let savedData = editingPurchase;
      if (savePurchaseOnly) {
        savedData = await savePurchaseOnly();
      }
      // Inclure les selectedItems actuels dans purchaseForm pour le PDF
      const formWithItems = { ...purchaseForm, items: selectedItems };
      await exportPDF('download', savedData, formWithItems, {
        supplier: pdfSupplier,
        deliveryAddress: selectedAddress,
      });
    } catch (error) {
      console.error('Erreur génération PDF:', error);
      alert('Erreur lors de la génération du PDF');
    }
  };

  // Fonction pour générer PDF et envoyer au fournisseur par email
  const imprimerEtEnvoyerFournisseur = async () => {
    // Validation des champs obligatoires
    const missingFields = [];

    if (!purchaseForm.supplier_id) {
      missingFields.push('Fournisseur');
    }
    if (!purchaseForm.shipping_address_id) {
      missingFields.push('Adresse de livraison');
    }
    if (!purchaseForm.delivery_date) {
      missingFields.push('Date livraison prévue');
    }
    if (selectedItems.length === 0) {
      missingFields.push('Au moins un produit');
    }

    if (missingFields.length > 0) {
      alert(`⚠️ Champs obligatoires manquants:\n\n• ${missingFields.join('\n• ')}`);
      return;
    }

    if (!selectedSupplier) {
      alert('⚠️ Veuillez sélectionner un fournisseur avant d\'envoyer');
      return;
    }

    // Destinataires: contacts cochés, sinon repli sur le courriel principal
    const recipients = (selectedRecipientEmails.length > 0
      ? selectedRecipientEmails
      : [selectedSupplier.email].filter(Boolean));

    if (recipients.length === 0) {
      alert('⚠️ Aucun courriel de destinataire.\nSélectionnez au moins un contact ou ajoutez un email dans la fiche fournisseur.');
      return;
    }

    try {
      // Sauvegarder l'AF avant de générer le PDF.
      // Envoyer au fournisseur = la commande est placée: si l'AF est encore en
      // brouillon, on le passe à "Commandé" pour qu'il compte dans "En commande"
      // de l'inventaire (voir /api/inventory/reservations).
      const nextStatus = purchaseForm.status === 'draft' ? 'ordered' : purchaseForm.status;
      let savedData = editingPurchase;
      if (savePurchaseOnly) {
        savedData = await savePurchaseOnly(nextStatus);
        console.log('AF sauvegardé avant envoi email fournisseur (statut:', nextStatus, ')');
      }

      // Générer et sauvegarder le PDF via jsPDF (inclure selectedItems actuels)
      const formWithItems = { ...purchaseForm, items: selectedItems };
      await exportPDF('download', savedData, formWithItems, {
        supplier: pdfSupplier,
        deliveryAddress: selectedAddress,
      });

      const confirmation = confirm(
        `✅ AF sauvegardé + PDF : ${purchaseForm.purchase_number}.pdf\n\n` +
        `Voulez-vous ouvrir eM Client pour envoyer ce PDF à :\n${recipients.join(', ')} ?`
      );

      if (confirmation) {
        const isBilingual = shouldShowBilingual();
          
          const sujet = isBilingual 
            ? `Purchase Order ${purchaseForm.purchase_number} - Services TMT Inc.`
            : `Bon de Commande ${purchaseForm.purchase_number} - Services TMT Inc.`;
          
          const corpsEmail = isBilingual 
            ? `Hello,

Please find attached our purchase order for your reference.

ORDER SUMMARY:
- PO Number: ${purchaseForm.purchase_number}
- Subtotal: ${formatCurrency(purchaseForm.subtotal)}

Details:
- Number of items: ${selectedItems.length}
${purchaseForm.delivery_date ? `- Expected delivery: ${formatDate(purchaseForm.delivery_date)}` : ''}

Please confirm receipt and expected shipping date.

Thank you!`
            : `Bonjour,

Veuillez trouver ci-joint notre bon de commande.

RÉSUMÉ:
- N° Commande: ${purchaseForm.purchase_number}
- Sous-total: ${formatCurrency(purchaseForm.subtotal)}

Détails:
- Nombre d'articles: ${selectedItems.length}
${purchaseForm.delivery_date ? `- Livraison prévue: ${formatDate(purchaseForm.delivery_date)}` : ''}

Veuillez confirmer la réception et la date d'expédition prévue.

Merci!`;

          const mailtoLink = `mailto:${encodeURIComponent(recipients.join(','))}?subject=${encodeURIComponent(sujet)}&body=${encodeURIComponent(corpsEmail)}`;
          
          // Iframe invisible pour éviter la navigation
          const iframe = document.createElement('iframe');
          iframe.style.display = 'none';
          iframe.src = mailtoLink;
          document.body.appendChild(iframe);
          
          setTimeout(() => {
            if (document.body.contains(iframe)) {
              document.body.removeChild(iframe);
            }
          }, 1000);

          // Notification temporaire
          const notification = document.createElement('div');
          notification.innerHTML = '✅ Email préparé - Attachez le PDF dans eM Client';
          notification.style.cssText = `
            position: fixed;
            top: 20px;
            right: 20px;
            background: #10b981;
            color: white;
            padding: 16px 24px;
            border-radius: 8px;
            font-weight: 600;
            box-shadow: 0 4px 6px rgba(0,0,0,0.1);
            z-index: 9999;
          `;
          document.body.appendChild(notification);
          
          setTimeout(() => {
            if (document.body.contains(notification)) {
              document.body.removeChild(notification);
            }
          }, 3000);
        }

    } catch (error) {
      alert(`❌ Erreur: ${error.message}`);
    }
  };

  return (
    <>
      {/* FORMULAIRE */}
      <div className="max-w-6xl 2xl:max-w-none mx-auto p-4 no-print">
        <div className="bg-white dark:bg-gray-900 rounded-xl shadow-lg border border-orange-200 dark:border-orange-800 overflow-hidden">

        {/* En-tête */}
        <div className="bg-gradient-to-r from-orange-500 to-red-600 text-white p-4 sm:p-6">
          <div className="flex flex-col sm:flex-row sm:justify-between sm:items-center gap-3">
            <div>
              <h2 className="text-xl sm:text-2xl font-bold">
                {editingPurchase ? 'Modifier Achat Fournisseur' : 'Nouvel Achat Fournisseur'}
              </h2>
              <div className="flex flex-col sm:flex-row sm:items-center gap-2 mt-1">
                {purchaseForm.purchase_number && (
                  <p className="text-orange-100 text-sm">
                    N°: {purchaseForm.purchase_number}
                  </p>
                )}
                {/* NOUVEAU - Date de création en mode édition */}
                {editingPurchase && editingPurchase.created_at && (
                  <>
                    {purchaseForm.purchase_number && <span className="hidden sm:inline text-orange-200">•</span>}
                    <div className="text-orange-100 text-sm">
                      <span className="bg-white/20 px-2 py-1 rounded">
                        📅 {formatDate(editingPurchase.created_at)}
                      </span>
                    </div>
                  </>
                )}
              </div>
            </div>
            
              <div className="flex flex-col sm:flex-row gap-2 sm:gap-3">
              <button
                onClick={handlePrint}
                className="w-full sm:w-auto px-4 py-2 bg-white/20 rounded-lg hover:bg-white/30 text-sm font-medium"
              >
                🖨️ Imprimer
              </button>
              <button
                type="button"
                onClick={imprimerEtEnvoyerFournisseur}
                className="w-full sm:w-auto px-4 py-2 bg-green-500 rounded-lg hover:bg-green-600 text-sm font-medium"
              >
                📧 Envoyer au Fournisseur
              </button>
              <button
                type="button"
                onClick={resetForm}
                className="w-full sm:w-auto px-4 py-2 bg-white/10 border border-white/20 rounded-lg hover:bg-white/20 text-sm font-medium"
              >
                Annuler
              </button>
              <button
                type="submit"
                form="purchase-form"
                className="w-full sm:w-auto px-4 py-2 bg-white dark:bg-gray-900 text-orange-600 dark:text-orange-300 rounded-lg hover:bg-gray-100 dark:hover:bg-gray-700 font-medium text-sm"
                disabled={isLoadingEmail}
              >
                {isLoadingEmail ? 'Envoi...' : (editingPurchase ? 'Mettre à jour' : 'Créer')}
              </button>
            </div>
          </div>
        </div>

          {/* Affichage du statut email */}
          {emailStatus && (
            <div className={`mx-6 mt-4 p-4 rounded-lg border ${
              emailStatus.includes('✅')
                ? 'bg-green-50 dark:bg-green-900/30 border-green-200 dark:border-green-700 text-green-800 dark:text-green-200'
                : emailStatus.includes('❌')
                ? 'bg-red-50 dark:bg-red-900/30 border-red-200 dark:border-red-700 text-red-800 dark:text-red-200'
                : 'bg-blue-50 dark:bg-blue-900/30 border-blue-200 dark:border-blue-700 text-blue-800 dark:text-blue-200'
            }`}>
              {emailStatus}
            </div>
          )}
          
          {/* Contenu du formulaire */}
          <div className="p-4 sm:p-6">
            <form 
              id="purchase-form" 
              onSubmit={handlePurchaseSubmit}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && e.target.tagName !== 'TEXTAREA' && e.target.type !== 'submit') {
                  e.preventDefault();
                }
              }}
              className="space-y-6"
            >
              
              {/* Fournisseur et Bon d'achat lié */}
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 sm:gap-6">
                <div className="bg-blue-50 dark:bg-blue-900/20 p-4 rounded-lg border border-blue-200 dark:border-blue-700">
                  <label className="block text-sm font-semibold text-blue-800 dark:text-blue-300 mb-2">
                    Fournisseur *
                  </label>
                  <div className="flex gap-2">
                    <select
                      value={purchaseForm.supplier_id}
                      onChange={(e) => {
                        const supplier = suppliers.find(s => s.id === e.target.value);
                        setPurchaseForm({
                          ...purchaseForm,
                          supplier_id: e.target.value,
                          supplier_name: supplier?.company_name || '',
                          recipient_emails: null // nouveau fournisseur → contact principal par défaut
                        });
                      }}
                      className={`block flex-1 rounded-lg border-blue-300 dark:border-blue-700 dark:bg-gray-800 dark:text-gray-100 shadow-sm focus:border-blue-500 focus:ring-blue-500 text-base p-3 ${
                        editingPurchase ? 'bg-gray-100 dark:bg-gray-700 cursor-not-allowed' : ''
                      }`}
                      required
                      disabled={!!editingPurchase}
                    >
                      <option value="">Sélectionner un fournisseur...</option>
                      {suppliers.map((supplier) => (
                        <option key={supplier.id} value={supplier.id}>
                          {supplier.company_name}
                        </option>
                      ))}
                    </select>
                    
                    <button
                      type="button"
                      onClick={() => {
                        resetSupplierForm();
                        setShowSupplierFormModal(true);
                      }}
                      className="px-3 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 flex-shrink-0"
                      title="Nouveau fournisseur"
                    >
                      <Plus className="w-5 h-5" />
                    </button>
                    
                    <button
                      type="button"
                      onClick={() => setShowSupplierModal(true)}
                      className="px-3 py-2 bg-blue-100 dark:bg-blue-900/40 text-blue-700 dark:text-blue-300 rounded-lg hover:bg-blue-200 dark:hover:bg-blue-900/60 flex-shrink-0"
                      title="Gérer les fournisseurs"
                    >
                      <Building2 className="w-5 h-5" />
                    </button>
                  </div>

                  {/* Destinataire(s) courriel — choix du/des contact(s) pour l'envoi */}
                  {selectedSupplier && supplierContacts.length > 0 && (
                    <div className="mt-3">
                      <label className="block text-sm font-semibold text-blue-800 dark:text-blue-300 mb-2">
                        Destinataire(s) courriel
                      </label>
                      <div className="space-y-1">
                        {supplierContacts.map((c) => (
                          <label
                            key={c.key}
                            className="flex items-center gap-2 p-2 bg-white dark:bg-gray-800 rounded-lg border border-blue-200 dark:border-blue-700 cursor-pointer"
                            style={{ minHeight: '44px' }}
                          >
                            <input
                              type="checkbox"
                              checked={selectedRecipientEmails.includes(c.email)}
                              onChange={() => toggleRecipient(c.email)}
                              className="rounded border-gray-300 text-blue-600 focus:ring-blue-500 w-5 h-5 flex-shrink-0"
                            />
                            <span className="text-sm text-gray-800 dark:text-gray-200 min-w-0">
                              <span className="font-medium">{c.name}</span>
                              <span className="text-gray-500 dark:text-gray-400 break-all"> — {c.email}</span>
                            </span>
                          </label>
                        ))}
                      </div>
                    </div>
                  )}
                </div>

                <LinkedPOSection
                  purchaseForm={purchaseForm}
                  setPurchaseForm={setPurchaseForm}
                  purchaseOrders={purchaseOrders}
                  clients={clients}
                  suppliers={suppliers}
                />
              </div>

              {/* Soumission fournisseur + Date livraison + Statut */}
              <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 sm:gap-6">
                <div className="bg-yellow-50 dark:bg-yellow-900/20 p-4 rounded-lg border border-yellow-200 dark:border-yellow-700">
                  <label className="block text-sm font-semibold text-yellow-800 dark:text-yellow-300 mb-2">
                    Soumission
                  </label>
                  <input
                    type="text"
                    value={purchaseForm.supplier_quote_reference}
                    onChange={(e) => setPurchaseForm({...purchaseForm, supplier_quote_reference: e.target.value})}
                    className="block w-full rounded-lg border-yellow-300 dark:border-yellow-700 dark:bg-gray-800 dark:text-gray-100 shadow-sm focus:border-yellow-500 focus:ring-yellow-500 text-base p-3"
                    placeholder="Réf. soumission fournisseur"
                    autoCorrect="off"
                    autoCapitalize="off"
                    spellCheck={false}
                  />
                </div>

                <div className="bg-indigo-50 dark:bg-indigo-900/20 p-4 rounded-lg border border-indigo-200 dark:border-indigo-700">
                  <label className="block text-sm font-semibold text-indigo-800 dark:text-indigo-300 mb-2">
                    Date livraison prévue *
                  </label>
                  <input
                    type="date"
                    value={purchaseForm.delivery_date}
                    onChange={(e) => setPurchaseForm({...purchaseForm, delivery_date: e.target.value})}
                    className="block w-full rounded-lg border-indigo-300 dark:border-indigo-700 dark:bg-gray-800 dark:text-gray-100 shadow-sm focus:border-indigo-500 focus:ring-indigo-500 text-base p-3"
                  />
                </div>

                <div className="bg-gray-50 dark:bg-gray-800 p-4 rounded-lg border border-gray-200 dark:border-gray-600">
                  <label className="block text-sm font-semibold text-gray-800 dark:text-gray-200 mb-2">
                    Statut
                  </label>
                  <select
                    value={purchaseForm.status}
                    onChange={(e) => setPurchaseForm({...purchaseForm, status: e.target.value})}
                    className="block w-full rounded-lg border-gray-300 dark:border-gray-600 dark:bg-gray-700 dark:text-gray-100 shadow-sm focus:border-indigo-500 focus:ring-indigo-500 text-base p-3"
                  >
                    {Object.entries(PURCHASE_STATUSES).map(([key, label]) => (
                      <option key={key} value={key}>{label}</option>
                    ))}
                  </select>
                </div>
              </div>

              {/* Adresse de livraison et Méthode */}
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 sm:gap-6">
                <div className="bg-purple-50 dark:bg-purple-900/20 p-4 rounded-lg border border-purple-200 dark:border-purple-700">
                  <label className="block text-sm font-semibold text-purple-800 dark:text-purple-300 mb-2">
                    Adresse de livraison *
                  </label>
                  <div className="flex gap-2">
                    <select
                      value={purchaseForm.shipping_address_id}
                      onChange={(e) => setPurchaseForm({...purchaseForm, shipping_address_id: e.target.value})}
                      className="block flex-1 rounded-lg border-purple-300 dark:border-purple-700 dark:bg-gray-800 dark:text-gray-100 shadow-sm focus:border-purple-500 focus:ring-purple-500 text-base p-3"
                      required
                    >
                      <option value="">Sélectionner une adresse...</option>
                      {shippingAddresses.map((address) => (
                        <option key={address.id} value={address.id}>
                          {address.name}
                          {address.is_default && ' ⭐'}
                        </option>
                      ))}
                    </select>
                    
                    <button
                      type="button"
                      onClick={() => {
                        resetAddressForm();
                        setShowAddressFormModal(true);
                      }}
                      className="px-3 py-2 bg-purple-600 text-white rounded-lg hover:bg-purple-700 flex-shrink-0"
                      title="Nouvelle adresse"
                    >
                      <Plus className="w-5 h-5" />
                    </button>
                    
                    <button
                      type="button"
                      onClick={() => setShowAddressModal(true)}
                      className="px-3 py-2 bg-purple-100 dark:bg-purple-900/40 text-purple-700 dark:text-purple-300 rounded-lg hover:bg-purple-200 dark:hover:bg-purple-900/60 flex-shrink-0"
                      title="Gérer les adresses"
                    >
                      <MapPin className="w-5 h-5" />
                    </button>
                  </div>
                </div>

                <div className="bg-orange-50 dark:bg-orange-900/20 p-4 rounded-lg border border-orange-200 dark:border-orange-700">
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="block text-sm font-semibold text-orange-800 dark:text-orange-300 mb-2">
                        Transporteur
                      </label>
                      <select
                        value={purchaseForm.shipping_company}
                        onChange={(e) => setPurchaseForm({...purchaseForm, shipping_company: e.target.value})}
                        className="block w-full rounded-lg border-orange-300 dark:border-orange-700 dark:bg-gray-800 dark:text-gray-100 shadow-sm focus:border-orange-500 focus:ring-orange-500 text-base p-3"
                      >
                        {CARRIERS.map((carrier, index) => (
                          <option key={index} value={carrier}>
                            {carrier || 'Sélectionner...'}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="block text-sm font-semibold text-orange-800 dark:text-orange-300 mb-2">
                        N° Compte
                      </label>
                      <input
                        type="text"
                        value={purchaseForm.shipping_account}
                        onChange={(e) => setPurchaseForm({...purchaseForm, shipping_account: e.target.value})}
                        className="block w-full rounded-lg border-orange-300 dark:border-orange-700 dark:bg-gray-800 dark:text-gray-100 shadow-sm focus:border-orange-500 focus:ring-orange-500 text-base p-3"
                        placeholder="N° compte..."
                        autoCorrect="off"
                        autoCapitalize="off"
                        spellCheck={false}
                      />
                    </div>
                  </div>
                </div>
              </div>

              {/* Frais de livraison + Gestion Soumissions */}
              <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 sm:gap-6">
                <div className="bg-red-50 dark:bg-red-900/20 p-4 rounded-lg border border-red-200 dark:border-red-700">
                  <label className="block text-sm font-semibold text-red-800 dark:text-red-300 mb-2">
                    Frais de livraison
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    value={purchaseForm.shipping_cost}
                    onChange={(e) => setPurchaseForm({...purchaseForm, shipping_cost: e.target.value})}
                    onFocus={(e) => e.target.select()}
                    className="block w-full rounded-lg border-red-300 dark:border-red-700 dark:bg-gray-800 dark:text-gray-100 shadow-sm focus:border-red-500 focus:ring-red-500 text-base p-3"
                    placeholder="0.00"
                  />
                </div>
                <SoumissionsButton />
              </div>

              {/* Recherche produits AVEC BOUTON IMPORT SOUMISSION */}
              <ProductSearch 
                productSearchTerm={productSearchTerm}
                setProductSearchTerm={setProductSearchTerm}
                products={products}
                searchingProducts={searchingProducts}
                focusedProductIndex={focusedProductIndex}
                setFocusedProductIndex={setFocusedProductIndex}
                handleProductKeyDown={handleProductKeyDown}
                selectProductForQuantity={selectProductForQuantity}
                setShowImportSubmissionModal={setShowImportSubmissionModal}
                handleFetchAvailableSubmissions={handleFetchAvailableSubmissions}
                setShowNonInventoryModal={setShowNonInventoryModal}
                setNonInventoryForm={setNonInventoryForm}
                supplierName={purchaseForm.supplier_name}
                fetchExchangeRate={fetchExchangeRate}
              />

              {/* Modal quantité */}
              <QuantityModal 
                showQuantityInput={showQuantityInput}
                setShowQuantityInput={setShowQuantityInput}
                selectedProductForQuantity={selectedProductForQuantity}
                setSelectedProductForQuantity={setSelectedProductForQuantity}
                tempQuantity={tempQuantity}
                setTempQuantity={setTempQuantity}
                handleQuantityKeyDown={handleQuantityKeyDown}
                addItemToPurchase={addItemToPurchase}
                setProductSearchTerm={setProductSearchTerm}
                setFocusedProductIndex={setFocusedProductIndex}
              />

              {/* Modal produit non-inventaire */}
              <NonInventoryModal 
                showNonInventoryModal={showNonInventoryModal}
                setShowNonInventoryModal={setShowNonInventoryModal}
                nonInventoryForm={nonInventoryForm}
                setNonInventoryForm={setNonInventoryForm}
                showUsdCalculatorCost={showUsdCalculatorCost}
                setShowUsdCalculatorCost={setShowUsdCalculatorCost}
                showUsdCalculatorSelling={showUsdCalculatorSelling}
                setShowUsdCalculatorSelling={setShowUsdCalculatorSelling}
                usdAmountCost={usdAmountCost}
                setUsdAmountCost={setUsdAmountCost}
                usdAmountSelling={usdAmountSelling}
                setUsdAmountSelling={setUsdAmountSelling}
                usdToCadRate={usdToCadRate}
                loadingExchangeRate={loadingExchangeRate}
                exchangeRateError={exchangeRateError}
                fetchExchangeRate={fetchExchangeRate}
                applyProfitMargin={applyProfitMargin}
                useConvertedAmountCost={useConvertedAmountCost}
                useConvertedAmountSelling={useConvertedAmountSelling}
                addNonInventoryProduct={addNonInventoryProduct}
                formatCurrency={formatCurrency}
              />    

              {/* Items sélectionnés */}
              <SelectedItemsTable 
                selectedItems={selectedItems}
                addAssociatedItemsToPurchase={addAssociatedItemsToPurchase}
                updateItemQuantity={updateItemQuantity}
                updateItemPrice={updateItemPrice}
                updateItemNotes={updateItemNotes}
                removeItemFromPurchase={removeItemFromPurchase}
                formatCurrency={formatCurrency}
                handlePriceBlur={handlePriceBlur}
                updateItemCostCurrency={updateItemCostCurrency}
                updateItemUsdCost={updateItemUsdCost}
                usdToCadRate={usdToCadRate}
                usdFxFeePercent={usdFxFeePercent}
              />

              {/* Modal mise à jour prix inventaire */}
              <PriceUpdateModal
                showModal={showPriceUpdateModal}
                item={priceUpdateItem}
                form={priceUpdateForm}
                setForm={setPriceUpdateForm}
                applyMargin={applyPriceUpdateMargin}
                onUpdate={updateInventoryPrice}
                onClose={closePriceUpdateModal}
              />

              {/* Notes */}
              <div className="bg-gray-50 dark:bg-gray-800 p-4 rounded-lg border border-gray-200 dark:border-gray-600">
                <label className="block text-sm font-semibold text-gray-800 dark:text-gray-200 mb-2">
                  Notes
                </label>
                <textarea
                  value={purchaseForm.notes}
                  onChange={(e) => setPurchaseForm({...purchaseForm, notes: e.target.value})}
                  onBlur={(e) => setPurchaseForm(prev => ({...prev, notes: (prev.notes || '').toUpperCase()}))}
                  style={{ textTransform: 'uppercase' }}
                  className="block w-full rounded-lg border-gray-300 dark:border-gray-600 dark:bg-gray-700 dark:text-gray-100 shadow-sm focus:border-gray-500 focus:ring-gray-500 text-base p-3"
                  rows="3"
                  placeholder="Notes additionnelles..."
                  autoCorrect="on"
                  autoCapitalize="sentences"
                  spellCheck={true}
                />
              </div>

              {/* Totaux */}
              <div className={`grid grid-cols-1 gap-4 ${isCanadianSupplier() ? 'sm:grid-cols-5' : 'sm:grid-cols-3'}`}>
                <div className="bg-green-100 dark:bg-green-900/20 p-4 rounded-lg border border-green-300 dark:border-green-700">
                  <p className="text-sm font-semibold text-green-800 dark:text-green-300">Sous-total</p>
                  <p className="text-xl font-bold text-green-900 dark:text-green-200">{formatCurrency(purchaseForm.subtotal)}</p>
                </div>

                {isCanadianSupplier() && (
                  <>
                    <div className="bg-blue-100 dark:bg-blue-900/20 p-4 rounded-lg border border-blue-300 dark:border-blue-700">
                      <p className="text-sm font-semibold text-blue-800 dark:text-blue-300">TPS (5%)</p>
                      <p className="text-xl font-bold text-blue-900 dark:text-blue-200">{formatCurrency(purchaseForm.tps)}</p>
                    </div>
                    <div className="bg-cyan-100 dark:bg-cyan-900/20 p-4 rounded-lg border border-cyan-300 dark:border-cyan-700">
                      <p className="text-sm font-semibold text-cyan-800 dark:text-cyan-300">TVQ (9.975%)</p>
                      <p className="text-xl font-bold text-cyan-900 dark:text-cyan-200">{formatCurrency(purchaseForm.tvq)}</p>
                    </div>
                  </>
                )}

                <div className="bg-orange-100 dark:bg-orange-900/20 p-4 rounded-lg border border-orange-300 dark:border-orange-700">
                  <p className="text-sm font-semibold text-orange-800 dark:text-orange-300">Livraison</p>
                  <p className="text-xl font-bold text-orange-900 dark:text-orange-200">{formatCurrency(purchaseForm.shipping_cost)}</p>
                </div>
                <div className="bg-purple-100 dark:bg-purple-900/20 p-4 rounded-lg border border-purple-300 dark:border-purple-700">
                  <p className="text-sm font-semibold text-purple-800 dark:text-purple-300">TOTAL</p>
                  <p className="text-xl font-bold text-purple-900 dark:text-purple-200">{formatCurrency(purchaseForm.total_amount)}</p>
                </div>
              </div>
            </form>
          </div>
        </div>
      </div>
    </>
  );
};

// ===== COMPOSANT RECHERCHE PRODUITS =====
export const ProductSearch = ({
  productSearchTerm,
  setProductSearchTerm,
  products,
  searchingProducts,
  focusedProductIndex,
  setFocusedProductIndex,
  handleProductKeyDown,
  selectProductForQuantity,
  setShowImportSubmissionModal,
  handleFetchAvailableSubmissions,
  setShowNonInventoryModal,
  setNonInventoryForm,
  supplierName,
  fetchExchangeRate
}) => {
  return (
    <div className="bg-indigo-50 dark:bg-indigo-900/20 p-4 rounded-lg border border-indigo-200 dark:border-indigo-700">
      <h3 className="text-base sm:text-lg font-semibold text-indigo-800 dark:text-indigo-300 mb-4">
        Recherche Produits
      </h3>

      <div className="flex flex-col sm:flex-row gap-3 mb-4">
        <div className="flex-1">
          <div className="relative">
            <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 text-gray-400 w-5 h-5" />
            <input
              id="product-search"
              type="text"
              placeholder="Rechercher un produit (min. 2 caractères)..."
              value={productSearchTerm}
              onChange={(e) => {
                setProductSearchTerm(e.target.value);
                setFocusedProductIndex(-1);
              }}
              onKeyDown={handleProductKeyDown}
              className="block w-full pl-10 pr-4 py-3 rounded-lg border-indigo-300 dark:border-indigo-700 dark:bg-gray-800 dark:text-gray-100 shadow-sm focus:border-indigo-500 focus:ring-indigo-500 text-base"
              autoComplete="off"
              autoCorrect="off"
              autoCapitalize="off"
              spellCheck={false}
            />
          </div>
        </div>
        
        <button
          type="button"
          onClick={() => {
            fetchExchangeRate();
            // Auto-remplir le fournisseur depuis l'AF en cours
            if (supplierName && setNonInventoryForm) {
              setNonInventoryForm(prev => ({ ...prev, supplier: supplierName }));
            }
            setShowNonInventoryModal(true);
          }}
          className="w-full sm:w-auto px-4 py-3 bg-orange-600 text-white rounded-lg hover:bg-orange-700 text-sm font-medium flex items-center justify-center"
        >
          <Plus className="w-4 h-4 mr-2" />
          Nouveau produit
        </button>
        
        <button
          type="button"
          onClick={() => {
            handleFetchAvailableSubmissions();
            setShowImportSubmissionModal(true);
          }}
          className="w-full sm:w-auto px-4 py-3 bg-green-600 text-white rounded-lg hover:bg-green-700 text-sm font-medium flex items-center justify-center"
        >
          <Upload className="w-4 h-4 mr-2" />
          Importer depuis Soumission
        </button>
      </div>
      
      {/* Résultats recherche */}
      {searchingProducts && (
        <div className="flex items-center justify-center p-4">
          <div className="animate-spin rounded-full h-6 w-6 border-b-2 border-indigo-600 mr-2"></div>
          <span className="text-indigo-600">Recherche en cours...</span>
        </div>
      )}
      
      {productSearchTerm.length >= 2 && !searchingProducts && products.length > 0 && (
        <div className="mt-3 max-h-60 overflow-y-auto border border-indigo-200 dark:border-indigo-700 rounded-lg bg-white dark:bg-gray-900">
          {products.map((product, index) => (
            <div
              key={product.product_id}
              className={`p-3 border-b dark:border-gray-700 hover:bg-indigo-50 dark:hover:bg-indigo-900/20 cursor-pointer ${
                index === focusedProductIndex ? 'bg-indigo-100 dark:bg-indigo-900/30' : ''
              }`}
              onClick={() => selectProductForQuantity(product)}
            >
              <div className="flex justify-between items-center">
                <div>
                  <p className="font-medium dark:text-gray-100">{product.product_id} - {product.description}</p>
                  <p className="text-sm text-gray-600 dark:text-gray-400">
                    Prix coût: {formatUnitPrice(product.cost_price)} / {product.unit}
                    {' | '}Main: <span className={product.stock_qty > 0 ? 'font-medium text-green-700' : 'text-gray-400'}>{product.stock_qty || 0}</span>
                    {' | '}Cmd: <span className={product.on_order > 0 ? 'font-medium text-blue-700' : 'text-gray-400'}>{product.on_order || 0}</span>
                    {' | '}Rés: <span className={product.reserved > 0 ? 'font-medium text-orange-600' : 'text-gray-400'}>{product.reserved || 0}</span>
                  </p>
                </div>
                <button
                  type="button"
                  className="px-3 py-1 bg-indigo-600 text-white rounded hover:bg-indigo-700 text-sm"
                >
                  Ajouter
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};

// ===== MODAL QUANTITÉ =====
export const QuantityModal = ({
  showQuantityInput,
  setShowQuantityInput,
  selectedProductForQuantity,
  setSelectedProductForQuantity,
  tempQuantity,
  setTempQuantity,
  handleQuantityKeyDown,
  addItemToPurchase,
  setProductSearchTerm,
  setFocusedProductIndex
}) => {
  if (!showQuantityInput || !selectedProductForQuantity) return null;

  return (
    <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50 p-4">
      <div className="bg-white dark:bg-gray-900 rounded-lg w-full max-w-md p-6">
        <h3 className="text-lg font-semibold mb-4 dark:text-gray-100">
          Quantité pour: {selectedProductForQuantity.description}
        </h3>
         <input
            id="quantity-input"
            type="number"
            step="1"
            min="1"
            value={tempQuantity}
            onChange={(e) => setTempQuantity(e.target.value)}
            onKeyDown={handleQuantityKeyDown}
            onFocus={(e) => e.target.select()}
            className="block w-full rounded-lg border-gray-300 dark:border-gray-600 dark:bg-gray-800 dark:text-gray-100 shadow-sm text-base p-3 mb-4"
            autoFocus
          />
        <div className="flex gap-3">
          <button
            type="button"
            onClick={() => {
              setShowQuantityInput(false);
              setSelectedProductForQuantity(null);
              setTempQuantity('1');
            }}
            className="flex-1 px-4 py-2 border border-gray-300 rounded-lg hover:bg-gray-50"
          >
            Annuler
          </button>
          <button
            type="button"
            onClick={() => {
              if (tempQuantity && parseInt(tempQuantity) > 0) {
                addItemToPurchase(selectedProductForQuantity, parseInt(tempQuantity));
                setShowQuantityInput(false);
                setSelectedProductForQuantity(null);
                setTempQuantity('1');
                setProductSearchTerm('');
                setFocusedProductIndex(-1);
              }
            }}
            className="flex-1 px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700"
          >
            Ajouter
          </button>
        </div>
      </div>
    </div>
  );
};

// ===== MODAL PRODUIT NON-INVENTAIRE =====
export const NonInventoryModal = ({
  showNonInventoryModal,
  setShowNonInventoryModal,
  nonInventoryForm,
  setNonInventoryForm,
  showUsdCalculatorCost,
  setShowUsdCalculatorCost,
  showUsdCalculatorSelling,
  setShowUsdCalculatorSelling,
  usdAmountCost,
  setUsdAmountCost,
  usdAmountSelling,
  setUsdAmountSelling,
  usdToCadRate,
  loadingExchangeRate,
  exchangeRateError,
  fetchExchangeRate,
  applyProfitMargin,
  useConvertedAmountCost,
  useConvertedAmountSelling,
  addNonInventoryProduct,
  formatCurrency
}) => {
  const exchange = useExchangeRate();

  if (!showNonInventoryModal) return null;

  return (
    <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50 p-4">
      <div className="bg-white dark:bg-gray-900 rounded-lg w-full max-w-3xl max-h-[90vh] overflow-y-auto">
        <div className="p-4 sm:p-6">
          <h3 className="text-lg font-semibold mb-4 text-orange-600 flex items-center">
            <Plus className="w-5 h-5 mr-2" />
            Nouveau produit
          </h3>
          
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            {/* Code Produit */}
            <div>
              <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2">Code Produit *</label>
              <input
                type="text"
                value={nonInventoryForm.product_id}
                onChange={(e) => setNonInventoryForm({...nonInventoryForm, product_id: e.target.value})}
                onBlur={(e) => setNonInventoryForm(prev => ({...prev, product_id: prev.product_id.toUpperCase()}))}
                style={{ textTransform: 'uppercase' }}
                className="block w-full rounded-lg border-gray-300 dark:border-gray-600 dark:bg-gray-800 dark:text-gray-100 shadow-sm focus:border-orange-500 focus:ring-orange-500 text-base p-3"
                placeholder="Ex: TEMP-001"
                required
                autoCorrect="off"
                autoCapitalize="off"
                spellCheck={false}
              />
            </div>

            {/* Unité */}
            <div>
              <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2">Unité</label>
              <select
                value={nonInventoryForm.unit}
                onChange={(e) => setNonInventoryForm({...nonInventoryForm, unit: e.target.value})}
                className="block w-full rounded-lg border-gray-300 dark:border-gray-600 dark:bg-gray-800 dark:text-gray-100 shadow-sm focus:border-orange-500 focus:ring-orange-500 text-base p-3"
              >
                <option value="Un">Un</option>
                <option value="M">m</option>
                <option value="PI">Pi</option>
                <option value="L">litre</option>
                <option value="H">heure</option>
              </select>
            </div>

            {/* Description */}
            <div className="sm:col-span-2">
              <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2">Description *</label>
              <input
                type="text"
                value={nonInventoryForm.description}
                onChange={(e) => setNonInventoryForm({...nonInventoryForm, description: e.target.value})}
                onBlur={(e) => setNonInventoryForm(prev => ({...prev, description: prev.description.toUpperCase()}))}
                style={{ textTransform: 'uppercase' }}
                className="block w-full rounded-lg border-gray-300 dark:border-gray-600 dark:bg-gray-800 dark:text-gray-100 shadow-sm focus:border-orange-500 focus:ring-orange-500 text-base p-3"
                placeholder="Description du produit..."
                required
                autoCorrect="on"
                autoCapitalize="sentences"
                spellCheck={true}
              />
            </div>

            {/* Dernier fournisseur */}
            <div className="sm:col-span-2">
              <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2">Dernier fournisseur</label>
              <input
                type="text"
                value={nonInventoryForm.supplier || ''}
                onChange={(e) => setNonInventoryForm({...nonInventoryForm, supplier: e.target.value})}
                onBlur={(e) => setNonInventoryForm(prev => ({...prev, supplier: (prev.supplier || '').toUpperCase()}))}
                style={{ textTransform: 'uppercase' }}
                className="block w-full rounded-lg border-gray-300 dark:border-gray-600 dark:bg-gray-800 dark:text-gray-100 shadow-sm focus:border-orange-500 focus:ring-orange-500 text-base p-3"
                placeholder="Rempli automatiquement depuis l'AF en cours"
                autoCorrect="on"
                autoCapitalize="sentences"
                spellCheck={true}
              />
              {nonInventoryForm.supplier && (
                <p className="text-xs text-gray-500 mt-1">Auto-rempli depuis l'AF en cours</p>
              )}
            </div>

            {/* PRIX COÛTANT — saisissable en CAD ou en USD */}
            <CostPriceField
              label="Prix coûtant *"
              currency={nonInventoryForm.purchase_currency}
              usdAmount={nonInventoryForm.cost_price_usd}
              cadValue={nonInventoryForm.cost_price}
              exchange={exchange}
              onChange={({ currency, usdAmount, cad }) =>
                setNonInventoryForm({
                  ...nonInventoryForm,
                  purchase_currency: currency,
                  cost_price_usd: usdAmount,
                  cost_price: (cad ?? 0).toString(),
                })
              }
            />

            {/* PRIX VENDANT SANS USD */}
            <div>
              <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2">Prix Vente CAD *</label>
              <input
                type="number"
                step="0.01"
                min="0"
                value={nonInventoryForm.selling_price}
                onChange={(e) => setNonInventoryForm({...nonInventoryForm, selling_price: e.target.value})}
                onFocus={(e) => e.target.select()}
                className="block w-full rounded-lg border-gray-300 dark:border-gray-600 dark:bg-gray-800 dark:text-gray-100 shadow-sm focus:border-orange-500 focus:ring-orange-500 text-base p-3"
                placeholder="0.00"
                required
              />

              {/* BOUTONS DE PROFIT */}
              {nonInventoryForm.cost_price && parseFloat(nonInventoryForm.cost_price) > 0 && (
                <div className="mt-2">
                  <p className="text-xs text-gray-600 dark:text-gray-400 mb-2">Profit automatique:</p>
                  <div className="flex gap-1">
                    <button
                      type="button"
                      onClick={() => applyProfitMargin(15)}
                      className="flex-1 px-2 py-1 bg-green-100 dark:bg-green-900/40 text-green-700 dark:text-green-300 rounded text-xs hover:bg-green-200 dark:hover:bg-green-900/60 font-medium"
                    >
                      +15%
                    </button>
                    <button
                      type="button"
                      onClick={() => applyProfitMargin(20)}
                      className="flex-1 px-2 py-1 bg-blue-100 dark:bg-blue-900/40 text-blue-700 dark:text-blue-300 rounded text-xs hover:bg-blue-200 dark:hover:bg-blue-900/60 font-medium"
                    >
                      +20%
                    </button>
                    <button
                      type="button"
                      onClick={() => applyProfitMargin(27)}
                      className="flex-1 px-2 py-1 bg-purple-100 dark:bg-purple-900/40 text-purple-700 dark:text-purple-300 rounded text-xs hover:bg-purple-200 dark:hover:bg-purple-900/60 font-medium"
                    >
                      +27%
                    </button>
                  </div>
                </div>
              )}
            </div>

            {/* Marge */}
            {nonInventoryForm.selling_price && nonInventoryForm.cost_price && (
              <div className="sm:col-span-2 p-3 bg-blue-50 dark:bg-blue-900/30 rounded-lg">
                <p className="text-sm text-blue-800 dark:text-blue-200">
                  💰 Marge: {formatCurrency(parseFloat(nonInventoryForm.selling_price || 0) - parseFloat(nonInventoryForm.cost_price || 0))} 
                  ({((parseFloat(nonInventoryForm.selling_price || 0) - parseFloat(nonInventoryForm.cost_price || 0)) / parseFloat(nonInventoryForm.selling_price || 1) * 100).toFixed(1)}%)
                </p>
              </div>
            )}
          </div>

          {/* Boutons */}
          <div className="flex flex-col sm:flex-row gap-3 mt-6">
            <button
              type="button"
              onClick={() => {
                setShowNonInventoryModal(false);
                setNonInventoryForm({
                  product_id: '',
                  description: '',
                  cost_price: '',
                  selling_price: '',
                  unit: 'Un',
                  product_group: 'Divers',
                  supplier: ''
                });
                setShowUsdCalculatorCost(false);
                setShowUsdCalculatorSelling(false);
                setUsdAmountCost('');
                setUsdAmountSelling('');
              }}
              className="w-full sm:w-auto px-4 py-2 border border-gray-300 dark:border-gray-600 rounded-lg text-gray-700 dark:text-gray-300 hover:bg-gray-50 dark:hover:bg-gray-800"
            >
              Annuler
            </button>
            <button
              type="button"
              onClick={addNonInventoryProduct}
              className="w-full sm:flex-1 px-4 py-2 border border-transparent rounded-lg text-white bg-orange-600 hover:bg-orange-700"
            >
              ✅ Sauvegarder et Ajouter
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};

// ===== TABLEAU ITEMS SÉLECTIONNÉS =====
export const SelectedItemsTable = ({
  selectedItems,
  addAssociatedItemsToPurchase,
  updateItemQuantity,
  updateItemPrice,
  updateItemNotes,
  removeItemFromPurchase,
  formatCurrency,
  handlePriceBlur,
  updateItemCostCurrency,
  updateItemUsdCost,
  usdToCadRate,
  usdFxFeePercent
}) => {
  if (selectedItems.length === 0) return null;

  return (
    <div className="bg-yellow-50 dark:bg-yellow-900/20 p-4 rounded-lg border border-yellow-200 dark:border-yellow-700">
      <h3 className="text-base sm:text-lg font-semibold text-yellow-800 dark:text-yellow-300 mb-4">
        Produits Sélectionnés ({selectedItems.length})
      </h3>

      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="bg-yellow-100 dark:bg-yellow-900/30">
            <tr>
              <th className="text-left p-2 dark:text-yellow-200">Code</th>
              <th className="text-left p-2 dark:text-yellow-200">Description</th>
              <th className="text-center p-2 dark:text-yellow-200">Qté</th>
              <th className="text-right p-2 dark:text-yellow-200">
                Prix Coût <span className="whitespace-nowrap">(CAD)</span>
                <span className="block text-[10px] font-normal text-yellow-700 dark:text-yellow-300/80 whitespace-nowrap">
                  Cliquer USD pour saisir en $ US
                </span>
              </th>
              <th className="text-right p-2 dark:text-yellow-200 whitespace-nowrap">Total (CAD)</th>
              <th className="text-left p-2 dark:text-yellow-200">Notes</th>
              <th className="text-center p-2 dark:text-yellow-200" title="Items associés">As</th>
              <th className="text-center p-2 dark:text-yellow-200">Actions</th>
            </tr>
          </thead>
          <tbody>
            {selectedItems.map((item) => (
              <tr key={item.product_id} className="border-b dark:border-gray-700 dark:text-gray-200">
                <td className="p-2">
                  <span className="inline-flex items-center gap-1">
                    {item.product_id}
                    <UsdBadge currency={item.purchase_currency} costPriceUsd={item.cost_price_usd} />
                  </span>
                </td>
                <td className="p-2">{item.description}</td>
                <td className="p-2 text-center">
                  <input
                    type="number"
                    step="1"
                    min="1"
                    value={item.quantity}
                    onChange={(e) => updateItemQuantity(item.product_id, e.target.value)}
                    onFocus={(e) => e.target.select()}
                    className="w-16 text-center rounded border-gray-300"
                  />
                </td>
                <td className="p-2 text-right">
                  {item.purchase_currency === CURRENCY_USD ? (
                    <div className="flex flex-col items-end gap-1">
                      <div className="flex items-center gap-1">
                        <input
                          type="number"
                          step="0.0001"
                          min="0"
                          value={item.cost_price_usd ?? ''}
                          onChange={(e) => updateItemUsdCost(item.product_id, e.target.value)}
                          onFocus={(e) => e.target.select()}
                          onBlur={() => handlePriceBlur && handlePriceBlur(item.product_id, item.cost_price)}
                          className="w-20 text-right rounded border-blue-300 dark:border-blue-700 dark:bg-gray-800"
                          title="Coûtant en dollars américains"
                          autoCorrect="off"
                          autoCapitalize="off"
                          spellCheck={false}
                        />
                        <span className="text-xs font-semibold text-blue-700 dark:text-blue-300 whitespace-nowrap">$ US</span>
                        <CurrencyToggle
                          size="sm"
                          value={CURRENCY_USD}
                          onChange={(code) => updateItemCostCurrency(item.product_id, code)}
                        />
                      </div>
                      <span className="text-[11px] text-green-700 dark:text-green-400 font-medium">
                        = {formatCurrency(item.cost_price)} CAD
                      </span>
                      <span className="text-[10px] text-gray-500 dark:text-gray-400">
                        {formatRate(usdToCadRate)} + {parseFloat(usdFxFeePercent || 0).toFixed(1)} %
                      </span>
                    </div>
                  ) : (
                    <div className="flex items-center justify-end gap-1">
                      <input
                        type="number"
                        step="0.0001"
                        min="0"
                        value={item.cost_price}
                        onChange={(e) => updateItemPrice(item.product_id, e.target.value)}
                        onFocus={(e) => e.target.select()}
                        onBlur={(e) => handlePriceBlur && handlePriceBlur(item.product_id, e.target.value)}
                        className="w-20 text-right rounded border-gray-300 dark:border-gray-600 dark:bg-gray-800"
                        title="Coûtant en dollars canadiens"
                        autoCorrect="off"
                        autoCapitalize="off"
                        spellCheck={false}
                      />
                      <span className="text-xs font-semibold text-gray-600 dark:text-gray-300 whitespace-nowrap">$ CAD</span>
                      <CurrencyToggle
                        size="sm"
                        value={CURRENCY_CAD}
                        onChange={(code) => updateItemCostCurrency(item.product_id, code)}
                      />
                    </div>
                  )}
                </td>
                <td className="p-2 text-right font-medium">
                  {formatCurrency(item.cost_price * item.quantity)}
                </td>
                <td className="p-2">
                  <input
                    type="text"
                    value={item.notes || ''}
                    onChange={(e) => updateItemNotes(item.product_id, e.target.value)}
                    className="w-32 rounded border-gray-300 text-sm p-1"
                    placeholder="Notes..."
                    autoCorrect="on"
                    autoCapitalize="sentences"
                    spellCheck={true}
                  />
                </td>
                <td className="p-2 text-center">
                  <AssociatedItemsButton
                    code={item.product_id}
                    description={item.description || ''}
                    parentQuantity={Math.abs(parseFloat(item.quantity) || 1)}
                    existingCodes={selectedItems.map((i) => i.product_id)}
                    onAddItems={addAssociatedItemsToPurchase}
                  />
                </td>
                <td className="p-2 text-center">
                  <button
                    type="button"
                    onClick={() => removeItemFromPurchase(item.product_id)}
                    className="text-red-600 hover:text-red-800"
                  >
                    ✕
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
};


// ===== MODAL MISE À JOUR PRIX INVENTAIRE =====
export const PriceUpdateModal = ({
  showModal,
  item,
  form,
  setForm,
  applyMargin,
  onUpdate,
  onClose
}) => {
  if (!showModal || !item) return null;

  const priceDiff = item.newCostPrice - item.originalCostPrice;
  const priceDiffPercent = item.originalCostPrice > 0 
    ? ((priceDiff / item.originalCostPrice) * 100).toFixed(1)
    : 0;

  const currentMargin = form.newCostPrice && form.newSellingPrice
    ? (((parseFloat(form.newSellingPrice) - parseFloat(form.newCostPrice)) / parseFloat(form.newSellingPrice)) * 100).toFixed(1)
    : null;

  // Prix de vente actuel dans l'inventaire (pour comparaison)
  const currentSellingPrice = parseFloat(
    item.selling_price ?? item.original_selling_price ?? 0
  ) || 0;
  // Marge actuelle (ancien vendant vs nouveau coûtant) pour aider à décider
  const currentSellingMargin = currentSellingPrice > 0
    ? (((currentSellingPrice - item.newCostPrice) / currentSellingPrice) * 100).toFixed(1)
    : null;

  const handleKeyDown = (e) => {
    // Toujours stopper la propagation pour empêcher le formulaire parent de réagir
    if (e.key === 'Escape') {
      e.stopPropagation();
      onClose();
    } else if (e.key === 'Enter') {
      e.preventDefault();
      e.stopPropagation();
      // Si un prix de vente est défini, appliquer la mise à jour
      if (form.newSellingPrice) {
        onUpdate();
      }
    }
  };

  return (
    <div 
      className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center p-4 z-50"
      onKeyDown={handleKeyDown}
    >
      <div className="bg-white dark:bg-gray-900 rounded-lg w-full max-w-md shadow-xl">
        <div className="bg-amber-50 dark:bg-amber-900/20 px-6 py-4 border-b dark:border-gray-700">
          <h3 className="text-lg font-semibold text-amber-900 dark:text-amber-300">
            Mise à jour prix inventaire
          </h3>
          <p className="text-sm text-amber-700 dark:text-amber-400 mt-1">
            {item.product_id} - {item.description}
          </p>
        </div>

        <div className="p-6 space-y-4">
          <div className="bg-gray-50 dark:bg-gray-800 p-4 rounded-lg space-y-2">
            <div className="flex justify-between items-center">
              <span className="text-sm text-gray-600 dark:text-gray-400">Prix inventaire actuel:</span>
              <span className="font-medium dark:text-gray-200">{item.originalCostPrice?.toFixed(2)} $ CAD</span>
            </div>
            <div className="flex justify-between items-center">
              <span className="text-sm text-gray-600 dark:text-gray-400">Nouveau prix fournisseur:</span>
              <span className={`font-bold ${priceDiff > 0 ? 'text-red-600' : 'text-green-600'}`}>
                {item.newCostPrice?.toFixed(2)} $ CAD
                <span className="ml-2 text-sm">
                  ({priceDiff > 0 ? '↑' : '↓'} {Math.abs(priceDiff).toFixed(2)}$ / {priceDiff > 0 ? '+' : ''}{priceDiffPercent}%)
                </span>
              </span>
            </div>
            {item.purchase_currency === CURRENCY_USD && parseFloat(item.cost_price_usd) > 0 && (
              <div className="flex justify-end">
                <span className="text-xs font-medium text-blue-700 dark:text-blue-300">
                  = {parseFloat(item.cost_price_usd).toFixed(2)} $ US converti en CAD
                </span>
              </div>
            )}
            <div className="flex justify-between items-center pt-2 border-t border-gray-200 dark:border-gray-700">
              <span className="text-sm text-gray-600 dark:text-gray-400">Prix de vente actuel:</span>
              <span className="font-medium text-blue-700 dark:text-blue-300">
                {currentSellingPrice > 0 ? `${currentSellingPrice.toFixed(2)} $` : '—'}
                {currentSellingMargin !== null && (
                  <span className={`ml-2 text-xs ${parseFloat(currentSellingMargin) < 0 ? 'text-red-600' : 'text-gray-500 dark:text-gray-400'}`}>
                    (marge {currentSellingMargin}% au nouveau coûtant)
                  </span>
                )}
              </span>
            </div>
          </div>

          <div className="bg-green-50 dark:bg-green-900/20 p-4 rounded-lg">
            <label className="block text-sm font-medium text-green-800 dark:text-green-300 mb-2">
              Calcul automatique par marge %
            </label>
            <div className="flex gap-2 mb-2">
              <input
                type="number"
                step="1"
                min="0"
                value={form.marginPercent}
                onChange={(e) => setForm({...form, marginPercent: e.target.value})}
                onFocus={(e) => e.target.select()}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    e.stopPropagation();
                    applyMargin(parseFloat(e.target.value) || 0);
                  }
                }}
                className="flex-1 rounded-lg border-gray-300 shadow-sm focus:border-green-500 focus:ring-green-500 p-2"
                placeholder="Ex: 25"
                autoFocus
              />
              <button
                type="button"
                onClick={() => applyMargin(parseFloat(form.marginPercent) || 0)}
                disabled={!form.marginPercent || parseFloat(form.marginPercent) <= 0}
                className="px-4 py-2 bg-green-600 text-white rounded-lg hover:bg-green-700 disabled:bg-gray-300 disabled:cursor-not-allowed"
              >
                OK
              </button>
            </div>
            <div className="flex gap-1">
              {[15, 20, 25, 30].map(pct => (
                <button
                  key={pct}
                  type="button"
                  onClick={() => applyMargin(pct)}
                  className="flex-1 px-2 py-1 bg-green-100 dark:bg-green-900/40 text-green-700 dark:text-green-300 rounded text-xs hover:bg-green-200 dark:hover:bg-green-900/60 font-medium"
                >
                  {pct}%
                </button>
              ))}
            </div>
          </div>

          <div>
            <div className="flex items-center justify-between mb-2">
              <label className="block text-sm font-medium text-gray-700 dark:text-gray-300">
                Nouveau prix de vente *
              </label>
              {currentSellingPrice > 0 && (
                <button
                  type="button"
                  onClick={() => setForm({...form, newSellingPrice: currentSellingPrice.toFixed(2), marginPercent: ''})}
                  className="px-2 py-1 bg-blue-100 dark:bg-blue-900/30 text-blue-700 dark:text-blue-300 rounded text-xs hover:bg-blue-200 dark:hover:bg-blue-900/50 font-medium"
                >
                  Conserver {currentSellingPrice.toFixed(2)} $
                </button>
              )}
            </div>
            <input
              type="number"
              step="0.01"
              min="0"
              value={form.newSellingPrice}
              onChange={(e) => setForm({...form, newSellingPrice: e.target.value})}
              onFocus={(e) => e.target.select()}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  e.stopPropagation();
                  if (form.newSellingPrice) {
                    onUpdate();
                  }
                }
              }}
              className="w-full rounded-lg border-gray-300 dark:border-gray-600 dark:bg-gray-800 dark:text-gray-100 shadow-sm focus:border-amber-500 focus:ring-amber-500 p-3"
              placeholder="0.00"
            />
          </div>

          {currentMargin && (
            <div className="bg-gray-50 dark:bg-gray-800 p-3 rounded-lg">
              <div className="text-sm text-gray-600 dark:text-gray-400 mb-1">Aperçu marge:</div>
              <div className={`text-lg font-medium ${
                parseFloat(currentMargin) >= 20 ? 'text-green-600' : 
                parseFloat(currentMargin) >= 10 ? 'text-amber-600' : 'text-red-600'
              }`}>
                {currentMargin}%
              </div>
            </div>
          )}
        </div>

        <div className="bg-gray-50 dark:bg-gray-800 px-6 py-4 flex gap-3">
          <button
            type="button"
            onClick={onClose}
            className="flex-1 px-4 py-2 border border-gray-300 dark:border-gray-600 rounded-lg hover:bg-gray-100 dark:hover:bg-gray-700 dark:text-gray-300"
          >
            Ignorer (Esc)
          </button>
          <button
            type="button"
            onClick={onUpdate}
            disabled={!form.newSellingPrice}
            className="flex-1 px-4 py-2 bg-amber-600 text-white rounded-lg hover:bg-amber-700 disabled:opacity-50 disabled:cursor-not-allowed"
          >
            Mettre à jour (Enter)
          </button>
        </div>
      </div>
    </div>
  );
};


// ===== MODAL GESTION FOURNISSEURS =====
export const SupplierModal = ({ 
  showModal,
  onClose,
  suppliers,
  editingSupplier,
  setEditingSupplier,
  supplierForm,
  setSupplierForm,
  handleSupplierSubmit,
  handleDeleteSupplier,
  resetSupplierForm
}) => {
  if (!showModal) return null;

  return (
    <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50 p-4">
      <div className="bg-white dark:bg-gray-900 rounded-lg w-full max-w-4xl max-h-[90vh] overflow-hidden flex flex-col">
        <div className="flex justify-between items-center p-6 border-b dark:border-gray-700 bg-orange-50 dark:bg-orange-900/20">
          <h2 className="text-2xl font-bold text-orange-600 dark:text-orange-400">Gestion des Fournisseurs</h2>
          <div className="flex gap-3">
            <button
              onClick={() => {
                resetSupplierForm();
                document.getElementById('supplier-form-modal').showModal();
              }}
              className="px-4 py-2 bg-orange-600 text-white rounded-lg hover:bg-orange-700"
            >
              Nouveau Fournisseur
            </button>
            <button
              onClick={onClose}
              className="px-4 py-2 border border-gray-300 dark:border-gray-600 rounded-lg hover:bg-gray-50 dark:hover:bg-gray-800 dark:text-gray-300"
            >
              Fermer
            </button>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto p-6">
          {suppliers.length === 0 ? (
            <div className="text-center py-8 text-gray-500 dark:text-gray-400">
              <Building2 className="w-16 h-16 mx-auto mb-4 text-gray-300 dark:text-gray-600" />
              <p>Aucun fournisseur enregistré</p>
            </div>
          ) : (
            <div className="space-y-4">
              {suppliers.map((supplier) => (
                <div key={supplier.id} className="border dark:border-gray-700 rounded-lg p-4 hover:bg-gray-50 dark:hover:bg-gray-800">
                  <div className="flex justify-between">
                    <div className="flex-1">
                      <h3 className="font-semibold text-lg dark:text-gray-100">{supplier.company_name}</h3>
                      <div className="text-sm text-gray-600 dark:text-gray-400 mt-2 space-y-1">
                        {supplier.contact_name && <p>Contact: {supplier.contact_name}</p>}
                        {supplier.email && <p>{supplier.email}</p>}
                        {supplier.phone && <p>{supplier.phone}</p>}
                        {(supplier.contact_name_2 || supplier.email_2) && (
                          <p>Contact 2: {[supplier.contact_name_2, supplier.email_2].filter(Boolean).join(' — ')}</p>
                        )}
                        {(supplier.contact_name_3 || supplier.email_3) && (
                          <p>Contact 3: {[supplier.contact_name_3, supplier.email_3].filter(Boolean).join(' — ')}</p>
                        )}
                        {supplier.address && (
                          <p>{supplier.address}, {supplier.city}, {supplier.province} {supplier.postal_code}</p>
                        )}
                        {supplier.notes && <p className="italic">{supplier.notes}</p>}
                      </div>
                    </div>
                    <div className="flex gap-2 ml-4">
                      <button
                        onClick={() => {
                          setEditingSupplier(supplier);
                          setSupplierForm({
                            ...supplier,
                            contact_name_2: supplier.contact_name_2 || '',
                            email_2: supplier.email_2 || '',
                            phone_2: supplier.phone_2 || '',
                            contact_name_3: supplier.contact_name_3 || '',
                            email_3: supplier.email_3 || '',
                            phone_3: supplier.phone_3 || '',
                            preferred_english: supplier.preferred_english || false,
                            tax_id: supplier.tax_id || '',
                            tax_exempt: supplier.tax_exempt || false
                          });
                          document.getElementById('supplier-form-modal').showModal();
                        }}
                        className="px-3 py-2 bg-blue-100 dark:bg-blue-900/40 text-blue-800 dark:text-blue-200 rounded hover:bg-blue-200 dark:hover:bg-blue-900/60"
                      >
                        Modifier
                      </button>
                      <button
                        onClick={() => handleDeleteSupplier(supplier.id)}
                        className="px-3 py-2 bg-red-100 dark:bg-red-900/40 text-red-800 dark:text-red-200 rounded hover:bg-red-200 dark:hover:bg-red-900/60"
                      >
                        Supprimer
                      </button>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Modal Formulaire Fournisseur */}
      <SupplierFormModal 
        editingSupplier={editingSupplier}
        supplierForm={supplierForm}
        setSupplierForm={setSupplierForm}
        handleSupplierSubmit={handleSupplierSubmit}
      />
    </div>
  );
};

// ===== MODAL FORMULAIRE FOURNISSEUR =====
export const SupplierFormModal = ({ 
  editingSupplier,
  supplierForm,
  setSupplierForm,
  handleSupplierSubmit
}) => {
  // 📱 Formatage automatique des numéros de téléphone
  const formatPhoneNumber = (value) => {
    // Enlever tous les caractères non-numériques
    const numbers = value.replace(/\D/g, '');
    
    // Limiter à 10 chiffres
    const limited = numbers.slice(0, 10);
    
    // Formater selon le nombre de chiffres
    if (limited.length <= 3) {
      return limited;
    } else if (limited.length <= 6) {
      return `(${limited.slice(0, 3)}) ${limited.slice(3)}`;
    } else {
      return `(${limited.slice(0, 3)}) ${limited.slice(3, 6)}-${limited.slice(6)}`;
    }
  };

  // Handler spécial pour le champ téléphone
  const handlePhoneChange = (e) => {
    const formatted = formatPhoneNumber(e.target.value);
    setSupplierForm({...supplierForm, phone: formatted});
  };

  // Handler générique pour un champ téléphone secondaire (phone_2, phone_3)
  const handlePhoneFieldChange = (field) => (e) => {
    const formatted = formatPhoneNumber(e.target.value);
    setSupplierForm({...supplierForm, [field]: formatted});
  };

  return (
    <dialog id="supplier-form-modal" className="p-0 rounded-lg backdrop:bg-black backdrop:bg-opacity-50 dark:bg-gray-900">
      <div className="bg-white dark:bg-gray-900 rounded-lg w-full max-w-2xl p-6">
        <h3 className="text-xl font-bold text-orange-600 mb-4">
          {editingSupplier ? 'Modifier Fournisseur' : 'Nouveau Fournisseur'}
        </h3>
        
        <form onSubmit={handleSupplierSubmit} className="space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="md:col-span-2">
              <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2">
                Nom de l'entreprise *
              </label>
              <input
                type="text"
                value={supplierForm.company_name}
                onChange={(e) => setSupplierForm({...supplierForm, company_name: e.target.value})}
                className="w-full rounded-lg border-gray-300 dark:border-gray-600 dark:bg-gray-800 dark:text-gray-100 shadow-sm p-3"
                required
                autoCorrect="on"
                autoCapitalize="sentences"
                spellCheck={true}
              />
            </div>

            <div>
              <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2">
                Nom du contact
              </label>
              <input
                type="text"
                value={supplierForm.contact_name}
                onChange={(e) => setSupplierForm({...supplierForm, contact_name: e.target.value})}
                className="w-full rounded-lg border-gray-300 dark:border-gray-600 dark:bg-gray-800 dark:text-gray-100 shadow-sm p-3"
                autoCorrect="on"
                autoCapitalize="sentences"
                spellCheck={true}
              />
            </div>

            <div>
              <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2">
                Email
              </label>
              <input
                type="email"
                value={supplierForm.email}
                onChange={(e) => setSupplierForm({...supplierForm, email: e.target.value})}
                className="w-full rounded-lg border-gray-300 dark:border-gray-600 dark:bg-gray-800 dark:text-gray-100 shadow-sm p-3"
                autoCorrect="off"
                autoCapitalize="off"
                spellCheck={false}
              />
            </div>

            <div>
              <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2">
                Téléphone
              </label>
              <input
                type="tel"
                value={supplierForm.phone}
                onChange={handlePhoneChange}
                className="w-full rounded-lg border-gray-300 dark:border-gray-600 dark:bg-gray-800 dark:text-gray-100 shadow-sm p-3"
                placeholder="(418) 225-3875"
                autoCorrect="off"
                autoCapitalize="off"
                spellCheck={false}
              />
            </div>

            {/* ===== CONTACT #2 (optionnel) ===== */}
            <div className="md:col-span-2 pt-2 border-t dark:border-gray-700">
              <p className="text-sm font-semibold text-gray-500 dark:text-gray-400 mb-1">
                Contact #2 (optionnel)
              </p>
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2">
                Nom du contact
              </label>
              <input
                type="text"
                value={supplierForm.contact_name_2 || ''}
                onChange={(e) => setSupplierForm({...supplierForm, contact_name_2: e.target.value})}
                className="w-full rounded-lg border-gray-300 dark:border-gray-600 dark:bg-gray-800 dark:text-gray-100 shadow-sm p-3"
                autoCorrect="on"
                autoCapitalize="sentences"
                spellCheck={true}
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2">
                Email
              </label>
              <input
                type="email"
                value={supplierForm.email_2 || ''}
                onChange={(e) => setSupplierForm({...supplierForm, email_2: e.target.value})}
                className="w-full rounded-lg border-gray-300 dark:border-gray-600 dark:bg-gray-800 dark:text-gray-100 shadow-sm p-3"
                autoCorrect="off"
                autoCapitalize="off"
                spellCheck={false}
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2">
                Téléphone (optionnel)
              </label>
              <input
                type="tel"
                value={supplierForm.phone_2 || ''}
                onChange={handlePhoneFieldChange('phone_2')}
                className="w-full rounded-lg border-gray-300 dark:border-gray-600 dark:bg-gray-800 dark:text-gray-100 shadow-sm p-3"
                placeholder="(418) 225-3875"
                autoCorrect="off"
                autoCapitalize="off"
                spellCheck={false}
              />
            </div>

            {/* ===== CONTACT #3 (optionnel) ===== */}
            <div className="md:col-span-2 pt-2 border-t dark:border-gray-700">
              <p className="text-sm font-semibold text-gray-500 dark:text-gray-400 mb-1">
                Contact #3 (optionnel)
              </p>
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2">
                Nom du contact
              </label>
              <input
                type="text"
                value={supplierForm.contact_name_3 || ''}
                onChange={(e) => setSupplierForm({...supplierForm, contact_name_3: e.target.value})}
                className="w-full rounded-lg border-gray-300 dark:border-gray-600 dark:bg-gray-800 dark:text-gray-100 shadow-sm p-3"
                autoCorrect="on"
                autoCapitalize="sentences"
                spellCheck={true}
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2">
                Email
              </label>
              <input
                type="email"
                value={supplierForm.email_3 || ''}
                onChange={(e) => setSupplierForm({...supplierForm, email_3: e.target.value})}
                className="w-full rounded-lg border-gray-300 dark:border-gray-600 dark:bg-gray-800 dark:text-gray-100 shadow-sm p-3"
                autoCorrect="off"
                autoCapitalize="off"
                spellCheck={false}
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2">
                Téléphone (optionnel)
              </label>
              <input
                type="tel"
                value={supplierForm.phone_3 || ''}
                onChange={handlePhoneFieldChange('phone_3')}
                className="w-full rounded-lg border-gray-300 dark:border-gray-600 dark:bg-gray-800 dark:text-gray-100 shadow-sm p-3"
                placeholder="(418) 225-3875"
                autoCorrect="off"
                autoCapitalize="off"
                spellCheck={false}
              />
            </div>

            <div className="md:col-span-2">
              <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2">
                Adresse
              </label>
              <input
                type="text"
                value={supplierForm.address}
                onChange={(e) => setSupplierForm({...supplierForm, address: e.target.value})}
                className="w-full rounded-lg border-gray-300 dark:border-gray-600 dark:bg-gray-800 dark:text-gray-100 shadow-sm p-3"
                autoCorrect="on"
                autoCapitalize="sentences"
                spellCheck={true}
              />
            </div>

            <div>
              <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2">
                Pays
              </label>
              <select
                value={supplierForm.country}
                onChange={(e) => {
                  const newCountry = e.target.value;
                  setSupplierForm({
                    ...supplierForm, 
                    country: newCountry,
                    province: newCountry === 'Canada' ? 'QC' : '',
                    postal_code: ''
                  });
                }}
                className="w-full rounded-lg border-gray-300 dark:border-gray-600 dark:bg-gray-800 dark:text-gray-100 shadow-sm p-3"
              >
                <option value="Canada">Canada</option>
                <option value="USA">USA</option>
                <option value="Mexique">Mexique</option>
              </select>
            </div>

            <div>
              <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2">
                Ville
              </label>
              <input
                type="text"
                value={supplierForm.city}
                onChange={(e) => setSupplierForm({...supplierForm, city: e.target.value})}
                className="w-full rounded-lg border-gray-300 dark:border-gray-600 dark:bg-gray-800 dark:text-gray-100 shadow-sm p-3"
                autoCorrect="on"
                autoCapitalize="sentences"
                spellCheck={true}
              />
            </div>

            <div>
              <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2">
                {supplierForm.country === 'USA' ? 'État' : 'Province'}
              </label>
              {supplierForm.country === 'Canada' ? (
                <select
                  value={supplierForm.province}
                  onChange={(e) => setSupplierForm({...supplierForm, province: e.target.value})}
                  className="w-full rounded-lg border-gray-300 dark:border-gray-600 dark:bg-gray-800 dark:text-gray-100 shadow-sm p-3"
                >
                  {Object.entries(CANADIAN_PROVINCES).map(([code, name]) => (
                    <option key={code} value={code}>{name}</option>
                  ))}
                </select>
              ) : (
                <input
                  type="text"
                  value={supplierForm.province}
                  onChange={(e) => setSupplierForm({...supplierForm, province: e.target.value})}
                  className="w-full rounded-lg border-gray-300 dark:border-gray-600 dark:bg-gray-800 dark:text-gray-100 shadow-sm p-3"
                  placeholder={supplierForm.country === 'USA' ? 'Ex: California, Texas...' : 'État/Province'}
                  autoCorrect="on"
                  autoCapitalize="sentences"
                  spellCheck={true}
                />
              )}
            </div>
            
            <div>
              <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2">
                {supplierForm.country === 'USA' ? 'ZIP Code' : 'Code postal'}
              </label>
              <input
                type="text"
                value={supplierForm.postal_code}
                onChange={(e) => {
                  let value = e.target.value;
                  if (supplierForm.country === 'Canada') {
                    value = value.toUpperCase().replace(/[^A-Z0-9]/g, '');
                    if (value.length >= 4) {
                      value = value.slice(0, 3) + ' ' + value.slice(3, 6);
                    }
                  }
                  setSupplierForm({...supplierForm, postal_code: value});
                }}
                className="w-full rounded-lg border-gray-300 dark:border-gray-600 dark:bg-gray-800 dark:text-gray-100 shadow-sm p-3"
                placeholder={getPostalCodePlaceholder(supplierForm.country)}
                pattern={getPostalCodePattern(supplierForm.country)}
                autoCorrect="off"
                autoCapitalize="off"
                spellCheck={false}
              />
            </div>
            
            <div className="md:col-span-2">
              <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2">
                Notes
              </label>
              <textarea
                value={supplierForm.notes}
                onChange={(e) => setSupplierForm({...supplierForm, notes: e.target.value})}
                className="w-full rounded-lg border-gray-300 dark:border-gray-600 dark:bg-gray-800 dark:text-gray-100 shadow-sm p-3"
                rows="3"
                autoCorrect="on"
                autoCapitalize="sentences"
                spellCheck={true}
              />
            </div>

            <div className="md:col-span-2">
              <label className="flex items-center space-x-2">
                <input
                  type="checkbox"
                  checked={supplierForm.preferred_english}
                  onChange={(e) => setSupplierForm({...supplierForm, preferred_english: e.target.checked})}
                  className="rounded border-gray-300 dark:border-gray-600 dark:bg-gray-800 text-blue-600 focus:ring-blue-500"
                />
                <span className="text-sm font-medium text-gray-700 dark:text-gray-300">
                  Préférence anglais / English preference
                </span>
              </label>
              <p className="text-xs text-gray-500 dark:text-gray-400 mt-1">
                Si coché, les bons de commande seront générés en anglais/français pour ce fournisseur
              </p>
            </div>

            <div className="md:col-span-2">
              <label className="flex items-center space-x-2">
                <input
                  type="checkbox"
                  checked={supplierForm.tax_exempt}
                  onChange={(e) => setSupplierForm({...supplierForm, tax_exempt: e.target.checked})}
                  className="rounded border-gray-300 dark:border-gray-600 dark:bg-gray-800 text-red-600 focus:ring-red-500"
                />
                <span className="text-sm font-medium text-gray-700 dark:text-gray-300">
                  Exempt de taxes / Tax exempt
                </span>
              </label>
              <p className="text-xs text-gray-500 dark:text-gray-400 mt-1">
                Si coché, aucune taxe ne sera appliquée aux commandes de ce fournisseur
              </p>
            </div>

            {supplierForm.country === 'USA' && (
              <div className="md:col-span-2">
                <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2">
                  Tax ID / EIN (optionnel)
                </label>
                <input
                  type="text"
                  value={supplierForm.tax_id}
                  onChange={(e) => setSupplierForm({...supplierForm, tax_id: e.target.value})}
                  className="w-full rounded-lg border-gray-300 dark:border-gray-600 dark:bg-gray-800 dark:text-gray-100 shadow-sm p-3"
                  placeholder="12-3456789"
                  autoCorrect="off"
                  autoCapitalize="off"
                  spellCheck={false}
                />
              </div>
            )}
          </div>
          
          <div className="flex gap-3 justify-end pt-4">
            <button
              type="button"
              onClick={() => document.getElementById('supplier-form-modal').close()}
              className="px-4 py-2 border border-gray-300 dark:border-gray-600 dark:text-gray-300 rounded-lg hover:bg-gray-50 dark:hover:bg-gray-800"
            >
              Annuler
            </button>
            <button
              type="submit"
              className="px-4 py-2 bg-orange-600 text-white rounded-lg hover:bg-orange-700"
            >
              {editingSupplier ? 'Mettre à jour' : 'Créer'}
            </button>
          </div>
        </form>
      </div>
    </dialog>
  );
};

// ===== MODAL FORMULAIRE FOURNISSEUR SIMPLE =====
export const SupplierFormSimpleModal = ({ 
  showModal,
  onClose,
  supplierForm,
  setSupplierForm,
  handleSupplierFormSubmit,
  resetSupplierForm
}) => {
  // 📱 Formatage automatique des numéros de téléphone
  const formatPhoneNumber = (value) => {
    // Enlever tous les caractères non-numériques
    const numbers = value.replace(/\D/g, '');
    
    // Limiter à 10 chiffres
    const limited = numbers.slice(0, 10);
    
    // Formater selon le nombre de chiffres
    if (limited.length <= 3) {
      return limited;
    } else if (limited.length <= 6) {
      return `(${limited.slice(0, 3)}) ${limited.slice(3)}`;
    } else {
      return `(${limited.slice(0, 3)}) ${limited.slice(3, 6)}-${limited.slice(6)}`;
    }
  };

  // Handler spécial pour le champ téléphone
  const handlePhoneChange = (e) => {
    const formatted = formatPhoneNumber(e.target.value);
    setSupplierForm({...supplierForm, phone: formatted});
  };

  if (!showModal) return null;

  return (
    <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center p-4" style={{ zIndex: 9999 }}>
      <div className="bg-white dark:bg-gray-900 rounded-lg w-full max-w-2xl p-6 shadow-2xl">
        <h3 className="text-xl font-bold text-blue-600 mb-4">Nouveau Fournisseur</h3>
        
        <form onSubmit={handleSupplierFormSubmit} className="space-y-4">
          <input
            type="text"
            placeholder="Nom de l'entreprise *"
            value={supplierForm.company_name}
            onChange={(e) => setSupplierForm({...supplierForm, company_name: e.target.value})}
            className="w-full rounded-lg border-gray-300 dark:border-gray-600 dark:bg-gray-800 dark:text-gray-100 p-3"
            required
            autoCorrect="on"
            autoCapitalize="sentences"
            spellCheck={true}
          />

          <div className="grid grid-cols-2 gap-4">
            <input
              type="email"
              placeholder="Email"
              value={supplierForm.email}
              onChange={(e) => setSupplierForm({...supplierForm, email: e.target.value})}
              className="w-full rounded-lg border-gray-300 dark:border-gray-600 dark:bg-gray-800 dark:text-gray-100 p-3"
              autoCorrect="off"
              autoCapitalize="off"
              spellCheck={false}
            />
            <input
              type="tel"
              placeholder="Téléphone"
              value={supplierForm.phone}
              onChange={handlePhoneChange}
              className="w-full rounded-lg border-gray-300 dark:border-gray-600 dark:bg-gray-800 dark:text-gray-100 p-3"
              autoCorrect="off"
              autoCapitalize="off"
              spellCheck={false}
            />
          </div>

          <div className="flex items-center space-x-2 pt-2">
            <input
              type="checkbox"
              checked={supplierForm.preferred_english}
              onChange={(e) => setSupplierForm({...supplierForm, preferred_english: e.target.checked})}
              className="rounded border-gray-300 text-blue-600 focus:ring-blue-500"
            />
            <span className="text-sm text-gray-700 dark:text-gray-300">Préférence anglais / English preference</span>
          </div>
                  
          <div className="flex gap-3 justify-end pt-4">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 border border-gray-300 rounded-lg hover:bg-gray-50"
            >
              Annuler
            </button>
            <button
              type="submit"
              className="px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700"
            >
              Créer
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

// ===== SECTION BA LIÉ AVEC BOUTON +BA ET LIEN CLIQUABLE =====
const LinkedPOSection = ({ purchaseForm, setPurchaseForm, purchaseOrders, clients = [], suppliers }) => {
  let splitView;
  try {
    splitView = useSplitView();
  } catch {
    // SplitView not available (shouldn't happen but safe fallback)
    splitView = null;
  }

  const selectedSupplier = suppliers?.find(s => s.id === purchaseForm.supplier_id);
  const hasSupplier = !!purchaseForm.supplier_id;
  const selectedPO = purchaseOrders.find(p => String(p.id) === String(purchaseForm.linked_po_id));

  const handleOpenNewBA = () => {
    if (!splitView) return;

    const prefill = {};

    splitView.openPanel('purchase-order', {
      editingPO: null,
      keepOpenAfterCreate: true,
      prefill: prefill
    });

    // Listen for BA creation events to update the dropdown
    splitView.registerPanelEventHandler((eventName, eventData) => {
      if (eventName === 'ba-updated') {
        window.dispatchEvent(new CustomEvent('ba-list-updated'));
      }
    });
  };

  const handleOpenLinkedBA = () => {
    if (!splitView || !selectedPO) return;
    splitView.openPanel('purchase-order', {
      editingPO: { id: selectedPO.id, po_number: selectedPO.po_number }
    });
  };

  return (
    <div className="bg-green-50 dark:bg-green-900/20 p-4 rounded-lg border border-green-200 dark:border-green-700">
      <label className="block text-sm font-semibold text-green-800 dark:text-green-300 mb-2">
        Bon d&apos;achat client lié
      </label>
      <div className="flex gap-2">
        <select
          value={purchaseForm.linked_po_id}
          onChange={(e) => {
            const selectedPoId = e.target.value;
            const po = purchaseOrders.find(p => p.id === selectedPoId);

            setPurchaseForm({
              ...purchaseForm,
              linked_po_id: selectedPoId,
              linked_po_number: po?.po_number || '',
              // Auto-remplir le client depuis le BA sélectionné (si présent)
              ...(po
                ? { client_id: po.client_id || '', client_name: po.client_name || '' }
                : {}),
            });
          }}
          className="block w-full rounded-lg border-green-300 dark:border-green-700 dark:bg-gray-800 dark:text-gray-100 shadow-sm focus:border-green-500 focus:ring-green-500 text-base p-3"
        >
          <option value="">Aucun (optionnel)</option>
          {purchaseOrders.map((po) => (
            <option key={po.id} value={po.id}>
              {po.po_number} - {po.client_name} - {po.description ? (po.description.length > 20 ? po.description.substring(0, 20) + '...' : po.description) : ''}
            </option>
          ))}
        </select>

        {/* Bouton ouvrir le BA lié dans le panneau latéral */}
        {splitView && selectedPO && (
          <button
            type="button"
            onClick={handleOpenLinkedBA}
            className="px-3 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 flex-shrink-0 font-medium text-sm"
            title={`Ouvrir ${selectedPO.po_number} dans le panneau latéral`}
          >
            Ouvrir
          </button>
        )}

        {/* Bouton +BA - ouvre le formulaire de création de BA dans le panneau latéral */}
        {splitView && hasSupplier && (
          <button
            type="button"
            onClick={handleOpenNewBA}
            className="px-3 py-2 bg-green-600 text-white rounded-lg hover:bg-green-700 flex-shrink-0 font-medium text-sm"
            title="Créer un nouveau Bon d'Achat Client dans le panneau latéral"
          >
            +BA
          </button>
        )}
      </div>

      {/* Ou Client — pour savoir pour qui la commande est passée, même sans BA */}
      <div className="mt-3">
        <label className="block text-sm font-semibold text-green-800 dark:text-green-300 mb-2">
          Ou Client (si aucun BA)
        </label>
        <select
          value={purchaseForm.client_id || ''}
          onChange={(e) => {
            const selectedClientId = e.target.value;
            const client = clients.find(c => String(c.id) === String(selectedClientId));
            setPurchaseForm({
              ...purchaseForm,
              client_id: selectedClientId,
              client_name: client?.name || '',
            });
          }}
          className="block w-full rounded-lg border-green-300 dark:border-green-700 dark:bg-gray-800 dark:text-gray-100 shadow-sm focus:border-green-500 focus:ring-green-500 text-base p-3"
        >
          <option value="">Aucun (optionnel)</option>
          {clients.map((client) => (
            <option key={client.id} value={client.id}>
              {client.name}{client.company ? ` (${client.company})` : ''}
            </option>
          ))}
        </select>
        {/* Repli: client hérité d'un BA lié sans correspondance dans la liste */}
        {!purchaseForm.client_id && purchaseForm.client_name && (
          <p className="text-xs text-green-700 dark:text-green-400 mt-1">
            Client : {purchaseForm.client_name}
          </p>
        )}
      </div>
    </div>
  );
};
