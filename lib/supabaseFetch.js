/**
 * @file lib/supabaseFetch.js
 * @description `fetch` SANS cache pour les clients Supabase créés côté serveur (routes API, services).
 *              - Next.js 14 remplace `fetch` global dans les routes API et met en cache (Data Cache,
 *                persistant d'un déploiement Vercel à l'autre) toute réponse GET 200 d'une route dont
 *                `revalidate` n'est pas 0. `export const dynamic = 'force-dynamic'` seul NE suffit PAS:
 *                la route s'exécute à chaque appel, mais ses lectures Supabase viennent du cache figé
 *                (bug « En commande +0 » / « Réservé −0 » de l'Inventaire, 2026-12-14).
 *              - `noStoreFetch` force `cache: 'no-store'` sur chaque requête supabase-js: Next.js ne
 *                lit ni n'écrit jamais son Data Cache pour ces requêtes, quelles que soient les
 *                directives de la route.
 *              - Inoffensif dans le navigateur (lib/supabase.js): les réponses Supabase n'ont de toute
 *                façon pas à être mises en cache HTTP.
 * @version 1.0.0
 * @date 2026-12-14
 * @changelog
 *   1.0.0 - Version initiale
 */

/** `fetch` global (patché par Next.js côté serveur) appelé avec `cache: 'no-store'`. */
export function noStoreFetch(input, init) {
  return fetch(input, { ...(init || {}), cache: 'no-store' });
}

/** Options à passer à `createClient(url, key, NO_STORE_FETCH_OPTIONS)` (fusionner si d'autres options). */
export const NO_STORE_FETCH_OPTIONS = { global: { fetch: noStoreFetch } };
