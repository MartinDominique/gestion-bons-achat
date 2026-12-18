/**
 * @file middleware.js
 * @description Garde d'authentification de TOUTE l'application (pages + routes API), runtime Edge.
 *              Règle: refus par défaut. Une route /api/* répond 401 sans session Supabase valide,
 *              sauf (1) en-tête `Authorization: Bearer <CRON_SECRET>` (Vercel Cron, workflow GitHub
 *              du backup, admin) et (2) les routes publiques de lib/auth/publicApiRoutes.js (voyant BD,
 *              pages de signature client), qui vérifient elles-mêmes le jeton du lien.
 *              Une page sans session est redirigée vers /login, sauf les pages publiques (connexion,
 *              signature client BT/BL). Un utilisateur connecté qui ouvre /login est renvoyé à /notes.
 *              La session est VÉRIFIÉE auprès de Supabase Auth (getUser), pas seulement lue dans le
 *              cookie; si Supabase Auth est injoignable, repli sur le cookie non expiré pour ne pas
 *              bloquer l'app pendant une panne.
 * @version 2.0.0
 * @date 2026-12-18
 * @changelog
 *   2.0.0 - Audit sécurité: toutes les routes API et toutes les pages exigent une session (avant:
 *           86 routes API ouvertes, seules /bons-achat et /soumissions redirigeaient vers /login)
 *   1.0.0 - Version initiale (redirection /login pour /bons-achat et /soumissions)
 */

import { createServerClient } from '@supabase/ssr';
import { NextResponse } from 'next/server';
import { isPublicApiPath, isPublicPagePath, hasCronSecret } from './lib/auth/publicApiRoutes';

function isNetworkError(error) {
  if (!error) return false;
  const status = Number(error.status || 0);
  return error.name === 'AuthRetryableFetchError' || status === 0 || status >= 500;
}

export async function middleware(req) {
  const path = req.nextUrl.pathname;
  const isApi = path.startsWith('/api/');

  // 1. Appels automatisés (cron Vercel, workflow GitHub, admin) avec le secret
  if (isApi && hasCronSecret(req)) return NextResponse.next();

  // 2. Routes API publiques (elles vérifient elles-mêmes le jeton du lien de signature)
  if (isApi && isPublicApiPath(path)) return NextResponse.next();

  // 3. Pages publiques (signature client): aucune session requise
  const publicPage = !isApi && isPublicPagePath(path);
  if (publicPage && path !== '/login') return NextResponse.next();

  // 4. Session Supabase (cookies)
  let res = NextResponse.next({ request: { headers: req.headers } });
  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY,
    {
      cookies: {
        getAll: () => req.cookies.getAll(),
        setAll: (cookiesToSet) => {
          cookiesToSet.forEach(({ name, value }) => req.cookies.set(name, value));
          res = NextResponse.next({ request: { headers: req.headers } });
          cookiesToSet.forEach(({ name, value, options }) => res.cookies.set(name, value, options));
        },
      },
    }
  );

  let user = null;
  try {
    const { data, error } = await supabase.auth.getUser();
    if (data?.user) {
      user = data.user;
    } else if (isNetworkError(error)) {
      // Supabase Auth injoignable: repli sur la session du cookie (non expirée) pour ne pas bloquer l'app
      const { data: sessionData } = await supabase.auth.getSession();
      user = sessionData?.session?.user || null;
    }
  } catch (err) {
    console.error('[middleware] vérification de session:', err?.message || err);
  }

  if (path === '/login') {
    return user ? NextResponse.redirect(new URL('/notes', req.url)) : res;
  }

  if (!user) {
    if (isApi) {
      return NextResponse.json(
        { success: false, error: 'Non authentifié: connectez-vous puis réessayez.' },
        { status: 401 }
      );
    }
    const loginUrl = new URL('/login', req.url);
    return NextResponse.redirect(loginUrl);
  }

  return res;
}

export const config = {
  // Tout sauf les fichiers statiques de Next.js et les ressources publiques (images, manifeste, polices...)
  matcher: [
    '/((?!_next/static|_next/image|favicon.ico|manifest.json|sw.js|.*\\.(?:png|jpg|jpeg|gif|svg|ico|webp|avif|woff2?|ttf|css|js|map|txt|xml)$).*)',
  ],
};
