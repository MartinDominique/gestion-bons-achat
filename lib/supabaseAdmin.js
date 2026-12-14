/**
 * @file lib/supabaseAdmin.js
 * @description Client Supabase serveur (clé service_role, contourne la RLS) partagé par les routes API.
 *              - Repli sur la clé anon si SUPABASE_SERVICE_ROLE_KEY est absente.
 *              - `fetch` SANS cache (lib/supabaseFetch.js): Next.js 14 mettait en cache, pour toujours
 *                et d'un déploiement à l'autre, les lectures Supabase des routes GET seules sans
 *                `revalidate = 0` (ex.: /api/inventory/reservations figé → « En commande +0 »).
 * @version 1.1.0
 * @date 2026-12-14
 * @changelog
 *   1.1.0 - `global.fetch = noStoreFetch`: plus aucune lecture Supabase servie par le Data Cache de Next.js
 *   1.0.0 - Version initiale
 */

import { createClient } from '@supabase/supabase-js';
import { noStoreFetch } from './supabaseFetch';

// Créer un client admin qui bypass l'authentification
export const supabaseAdmin = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL,
  process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY,
  {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
    },
    global: { fetch: noStoreFetch },
  }
);
