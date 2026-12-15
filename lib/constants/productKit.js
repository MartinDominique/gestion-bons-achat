/**
 * @file lib/constants/productKit.js
 * @description Produits assemblés (kits): libellés et helpers partagés par l'Inventaire, les
 *              BT/BL (MaterialSelector), la facturation et les soumissions.
 *              - Un kit est une fiche `products` avec `is_kit = true` et des composantes dans
 *                `product_kit_components`. Le client ne voit que le kit; à la sortie de stock,
 *                ce sont les composantes qui sortent (lib/utils/kitExpansion.js).
 *              - Changer un libellé ici le change partout.
 * @version 1.0.0
 * @date 2026-12-15
 * @changelog
 *   1.0.0 - Version initiale
 */

// Case à cocher de la fiche produit
export const KIT_FIELD_LABEL = 'Produit assemblé (kit)';

// Pastilles
export const KIT_LABEL = 'Produit assemblé';
export const KIT_SHORT = 'Kit';

// Onglet de la fiche Inventaire
export const KIT_TAB_LABEL = 'Composantes';

/** true si la fiche est un produit assemblé (ses composantes sortent de l'inventaire à sa place). */
export const isKit = (product) => !!(product && product.is_kit);

/** Phrase d'aide affichée près du « En main » d'un kit. */
export const KIT_STOCK_HINT = 'Kit: le stock sort sur ses composantes';
