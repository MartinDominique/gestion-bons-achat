/**
 * @file lib/supabaseAdmin.js
 * @description Client Supabase serveur (clé service_role, contourne la RLS) partagé par les routes API.
 *              - Aucun repli sur la clé anon: SUPABASE_SERVICE_ROLE_KEY absente = erreur visible.
 *              - `fetch` SANS cache (lib/supabaseFetch.js): Next.js 14 mettait en cache, pour toujours
 *                et d'un déploiement à l'autre, les lectures Supabase des routes GET seules sans
 *                `revalidate = 0` (ex.: /api/inventory/reservations figé → « En commande +0 »).
 * @version 1.2.0
 * @date 2026-12-18
 * @changelog
 *   1.2.0 - Sécurité: retrait du repli sur la clé anon (une clé service_role manquante doit échouer explicitement)
 *   1.1.0 - `global.fetch = noStoreFetch`: plus aucune lecture Supabase servie par le Data Cache de Next.js
 *   1.0.0 - Version initiale
 */

import { createClient } from '@supabase/supabase-js';
import { noStoreFetch } from './supabaseFetch';

// Client admin (service_role): contourne la RLS, donc réservé au serveur. AUCUN repli sur la clé anon:
// une clé manquante doit se voir tout de suite (erreurs 401 explicites de Supabase), pas masquer
// une mauvaise configuration.
if (!process.env.SUPABASE_SERVICE_ROLE_KEY) {
  console.error('[supabaseAdmin] SUPABASE_SERVICE_ROLE_KEY manquante: les routes API serveur échoueront.');
}
export const supabaseAdmin = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL,
  process.env.SUPABASE_SERVICE_ROLE_KEY || 'SUPABASE_SERVICE_ROLE_KEY_MANQUANTE',
  {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
    },
    global: { fetch: noStoreFetch },
  }
);
