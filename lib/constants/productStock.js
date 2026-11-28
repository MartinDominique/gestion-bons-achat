/**
 * @file lib/constants/productStock.js
 * @description Un seul type de « produit » depuis la fusion des items non-inventaire
 *              dans `products` (2026-11-28). Ce qui distinguait les deux listes devient
 *              un simple attribut de la fiche: « Tenu en stock » oui / non.
 *              - Colonne: `products.is_non_inventory` (true = commande spéciale)
 *              - Le stock est suivi de la même façon pour tous les produits: l'attribut
 *                est une étiquette (affichage, filtre), il ne change aucun calcul.
 *              - Changer un libellé ici le change partout dans l'application.
 * @version 1.0.0
 * @date 2026-11-28
 * @changelog
 *   1.0.0 - Version initiale
 */

// Libellé de la case à cocher dans la fiche produit
export const STOCKED_FIELD_LABEL = 'Tenu en stock';

// Pastilles
export const STOCKED_LABEL = 'Tenu en stock';
export const SPECIAL_ORDER_LABEL = 'Commande spéciale';
export const SPECIAL_ORDER_SHORT = 'Cmd spéciale';

// Bouton de création rapide (remplace « Produit non-inventaire »)
export const NEW_PRODUCT_LABEL = 'Nouveau produit';

/** true = produit commandé au besoin (ancien « item non-inventaire »). */
export const isSpecialOrder = (product) => !!(product && product.is_non_inventory);

/** Libellé long de l'attribut d'un produit. */
export const stockKindLabel = (product) =>
  (isSpecialOrder(product) ? SPECIAL_ORDER_LABEL : STOCKED_LABEL);
