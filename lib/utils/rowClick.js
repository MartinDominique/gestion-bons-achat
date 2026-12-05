/**
 * @file lib/utils/rowClick.js
 * @description Clic sur une ligne de liste = ouvrir la sélection (comportement uniforme de tous les modules).
 *              - rowClick(fn): gestionnaire onClick à poser sur la ligne (<tr> ou carte)
 *              - Ignore le clic s'il tombe sur un bouton, un lien, un sélecteur ou un champ de la ligne
 *                (Poubelle, Réception, Statut, courriel, etc.): ces contrôles gardent leur propre action
 *              - Ignore le clic qui termine une sélection de texte (copier un numéro)
 *              - ROW_CLICK_CLASS: classes à ajouter à la ligne (curseur main, tap sans délai)
 *              - Zone à exclure sans contrôle natif: attribut data-no-row-click
 * @version 1.0.0
 * @date 2026-12-04
 * @changelog
 *   1.0.0 - Version initiale (uniformisation des listes)
 */

const INTERACTIVE = 'a, button, select, input, textarea, label, summary, [role="button"], [data-no-row-click]';

export const ROW_CLICK_CLASS = 'cursor-pointer touch-manipulation';

export function rowClick(fn) {
  return (e) => {
    if (e.defaultPrevented) return;
    const row = e.currentTarget;
    const hit = e.target && e.target.closest ? e.target.closest(INTERACTIVE) : null;
    if (hit && hit !== row && row.contains(hit)) return;
    if (typeof window !== 'undefined' && window.getSelection) {
      const selection = window.getSelection();
      if (selection && !selection.isCollapsed && String(selection).trim().length > 0) return;
    }
    fn(e);
  };
}
