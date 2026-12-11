/**
 * @file components/SplitView/ClientSplitViewWrapper.js
 * @description Client-side wrapper that provides the SplitView context
 *              and layout to the app. Used in root layout since layout.js
 *              is a server component.
 *              - Desktop (≥1024px): 55/45 split side-by-side
 *              - Tablet/Mobile (<1024px): Overlay panel sliding from right
 * @version 2.2.1
 * @date 2026-12-11
 * @changelog
 *   2.2.1 - /bons-travail/bl/[id]/expedition (aperçu du bordereau sans signature) en page opaque
 *   2.2.0 - Carte de contenu semi-transparente (classe `app-glass`, voir app/globals.css): on voit le fond
 *           hexagones à travers les pages de LISTE, même sur tablette où la carte prend toute la largeur.
 *           Les pages de saisie (nouveau / modifier / signature client / éditeur de panneau) restent opaques
 *   2.1.1 - Panneau fermé: overflow-x-clip au lieu de overflow-hidden, pour que les barres `sticky` des pages (ex. classement en lot de l'Inventaire) collent sous la navigation
 *   2.1.0 - Desktop grand écran (≥ 1536 px): conteneur principal de tous les modules élargi de 1152 à 1800 px (2xl:max-w-[1800px]); tablette/cellulaire inchangés
 *   2.0.0 - Overlay mode pour tablette/mobile, fix panneau invisible
 *   1.0.0 - Version initiale
 */

'use client';

import React, { useEffect, useState, useCallback } from 'react';
import { usePathname } from 'next/navigation';

// Pages de saisie: carte opaque (lisibilité sur le terrain). Tout le reste: verre.
const OPAQUE_ROUTES = [/\/nouveau(-bl)?$/, /\/modifier$/, /\/client$/, /\/expedition$/, /^\/panneaux\/[^/]+/, /^\/login/];

import { SplitViewProvider, useSplitView } from './SplitViewContext';
import SplitViewPanel from './SplitViewPanel';

function SplitViewInner({ children }) {
  const { panelOpen, closePanel } = useSplitView();
  const [isDesktop, setIsDesktop] = useState(true);
  const pathname = usePathname() || '';
  const glass = !OPAQUE_ROUTES.some((re) => re.test(pathname));

  useEffect(() => {
    const checkScreen = () => {
      setIsDesktop(window.innerWidth >= 1024);
    };
    checkScreen();
    window.addEventListener('resize', checkScreen);
    return () => window.removeEventListener('resize', checkScreen);
  }, []);

  return (
    <>
      {/* Panneau fermé: overflow-x-clip (coupe un débordement horizontal SANS créer de conteneur de
          défilement, sinon un élément `sticky` de la page ne colle jamais). Panneau ouvert: hauteur fixe. */}
      <div className={`flex ${panelOpen && isDesktop ? 'h-[calc(100vh-64px)] overflow-hidden' : 'overflow-x-clip'}`}>
        {/* Main content area - ne rétrécit que sur desktop */}
        <div
          className={`transition-all duration-300 ease-in-out ${
            panelOpen && isDesktop
              ? 'w-[55%] min-w-0 overflow-y-auto'
              : 'w-full'
          }`}
        >
          <main className={`${panelOpen && isDesktop ? 'max-w-none mx-4' : 'max-w-6xl 2xl:max-w-[1800px] mx-auto'} p-6 ${glass ? 'app-glass bg-white/60 dark:bg-gray-950/40' : 'bg-white dark:bg-gray-900 shadow dark:shadow-gray-950/50'} rounded-lg transition-all duration-300`}>
            {children}
          </main>
        </div>

        {/* Split view panel (right side) - desktop seulement */}
        {panelOpen && isDesktop && (
          <div className="w-[45%] min-w-0 overflow-hidden transition-all duration-300 ease-in-out">
            <SplitViewPanel />
          </div>
        )}
      </div>

      {/* Overlay panel - tablette et mobile */}
      {panelOpen && !isDesktop && (
        <div className="fixed inset-0 z-50 flex">
          {/* Backdrop */}
          <div
            className="absolute inset-0 bg-black/50"
            onClick={closePanel}
          />
          {/* Panel glissant depuis la droite */}
          <div className="absolute right-0 top-0 bottom-0 w-full sm:w-[85%] sm:max-w-lg shadow-2xl animate-slide-in-right">
            <SplitViewPanel />
          </div>
        </div>
      )}
    </>
  );
}

export default function ClientSplitViewWrapper({ children }) {
  return (
    <SplitViewProvider>
      <SplitViewInner>{children}</SplitViewInner>
    </SplitViewProvider>
  );
}
