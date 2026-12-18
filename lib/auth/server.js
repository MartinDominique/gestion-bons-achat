/**
 * @file lib/auth/server.js
 * @description Helpers d'authentification pour les routes API (runtime Node, App Router).
 *              - getRequestUser(): utilisateur connecté d'après le cookie de session Supabase
 *                (vérifié auprès de Supabase Auth, pas seulement lu dans le cookie)
 *              - authorizeDocumentAccess(): accès à UN BT/BL par le jeton `?k=` du lien de
 *                signature client (work_orders / delivery_notes.public_token), sinon par la session,
 *                sinon par le secret cron. Utilisé par les routes publiques listées dans
 *                lib/auth/publicApiRoutes.js.
 *              - unauthorized(): réponse 401 au format standard { success:false, error }.
 *              Le middleware (middleware.js) refuse déjà toute autre route API sans session; ces
 *              helpers servent de 2e verrou dans les routes sensibles (restore, routes publiques).
 * @version 1.0.0
 * @date 2026-12-18
 * @changelog
 *   1.0.0 - Version initiale (audit sécurité)
 */

import { cookies } from 'next/headers';
import { createServerClient } from '@supabase/ssr';
import { NextResponse } from 'next/server';
import { supabaseAdmin } from '../supabaseAdmin';
import { hasCronSecret } from './publicApiRoutes';

export { hasCronSecret };

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Utilisateur Supabase de la requête courante (cookie de session), ou null. */
export async function getRequestUser() {
  try {
    const store = cookies();
    const supabase = createServerClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL,
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY,
      {
        cookies: {
          getAll: () => store.getAll(),
          setAll: () => {}, // une route API ne réécrit pas les cookies de session
        },
      }
    );
    const { data: { user }, error } = await supabase.auth.getUser();
    if (error || !user) return null;
    return user;
  } catch (err) {
    console.error('[auth] getRequestUser:', err?.message || err);
    return null;
  }
}

export function unauthorized(message = 'Non authentifié: connectez-vous puis réessayez.') {
  return NextResponse.json({ success: false, error: message }, { status: 401 });
}

/** Jeton `?k=` de l'URL (lien de signature client) ou en-tête x-public-token. */
export function readPublicToken(request) {
  try {
    const url = new URL(request.url);
    const token = url.searchParams.get('k') || request.headers.get('x-public-token') || '';
    return UUID_RE.test(token) ? token : null;
  } catch {
    return null;
  }
}

/**
 * Autorise l'accès à un document (BT: table 'work_orders', BL: 'delivery_notes').
 * Ordre: jeton du lien → session utilisateur → secret cron.
 * @returns {{ ok: true, via: 'token'|'session'|'cron' } | { ok: false, response: NextResponse }}
 */
export async function authorizeDocumentAccess(request, table, id) {
  const token = readPublicToken(request);
  if (token && id !== undefined && id !== null && id !== '') {
    const { data, error } = await supabaseAdmin
      .from(table)
      .select('id')
      .eq('id', id)
      .eq('public_token', token)
      .maybeSingle();
    if (!error && data) return { ok: true, via: 'token' };
    if (error) console.error(`[auth] jeton ${table}#${id}:`, error.message);
  }

  const user = await getRequestUser();
  if (user) return { ok: true, via: 'session', user };

  if (hasCronSecret(request)) return { ok: true, via: 'cron' };

  return {
    ok: false,
    response: unauthorized('Lien de signature invalide ou expiré. Demandez un nouveau lien, ou connectez-vous.'),
  };
}
