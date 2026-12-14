/**
 * @file lib/supabase.js
 * @description Client Supabase navigateur (clé anon, RLS appliquée) + export `supabase` partagé.
 *              - Aussi importé par quelques routes API serveur (clients, bons-travail/[id]): le `fetch`
 *                sans cache (lib/supabaseFetch.js) évite que Next.js 14 serve ces lectures depuis son
 *                Data Cache. Dans le navigateur, `cache: 'no-store'` est sans effet indésirable.
 * @version 1.1.0
 * @date 2026-12-14
 * @changelog
 *   1.1.0 - `global.fetch = noStoreFetch` (voir lib/supabaseFetch.js)
 *   1.0.0 - Version initiale
 */

import { createBrowserClient } from '@supabase/ssr'
import { noStoreFetch } from './supabaseFetch'

export function createClient() {
  return createBrowserClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY,
    { global: { fetch: noStoreFetch } }
  )
}

// Export direct pour compatibilité avec le code existant
export const supabase = createClient()
