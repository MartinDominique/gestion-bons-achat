/**
 * @file components/ThemeProvider.js
 * @description Wrapper pour next-themes ThemeProvider
 *              - Gere le mode sombre/clair avec support systeme
 *              - Client component requis pour next-themes
 *              - Barre de titre de l'application installée (meta theme-color): suit le thème
 *                de l'app (clair / sombre), pas seulement celui de l'appareil
 * @version 1.1.0
 * @date 2026-12-05
 * @changelog
 *   1.1.0 - ThemeColorSync: la barre de titre (theme-color) suit le thème actif
 *           (fin de la barre bleue #1e40af au-dessus de la navigation)
 *   1.0.0 - Version initiale
 */
'use client';

import { useEffect } from 'react';
import { ThemeProvider as NextThemesProvider, useTheme } from 'next-themes';

// Même teinte que la barre de navigation, pour que les deux ne fassent qu'un bandeau
export const THEME_COLOR_DARK = '#0b0b0d';
export const THEME_COLOR_LIGHT = '#ffffff';

function ThemeColorSync() {
  const { resolvedTheme } = useTheme();

  useEffect(() => {
    if (!resolvedTheme) return;
    const color = resolvedTheme === 'dark' ? THEME_COLOR_DARK : THEME_COLOR_LIGHT;
    const metas = document.querySelectorAll('meta[name="theme-color"]');
    if (metas.length === 0) {
      const meta = document.createElement('meta');
      meta.name = 'theme-color';
      meta.content = color;
      document.head.appendChild(meta);
      return;
    }
    metas.forEach((meta) => {
      meta.removeAttribute('media');
      meta.setAttribute('content', color);
    });
  }, [resolvedTheme]);

  return null;
}

export default function ThemeProvider({ children }) {
  return (
    <NextThemesProvider attribute="class" defaultTheme="system" enableSystem>
      <ThemeColorSync />
      {children}
    </NextThemesProvider>
  );
}
