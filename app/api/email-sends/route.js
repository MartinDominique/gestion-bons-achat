/**
 * @file app/api/email-sends/route.js
 * @description Suivi de livraison des courriels clients (journal `email_sends`), pour l'écran.
 *              GET (session requise par le middleware):
 *              - ?resend_id=<id>[&check=1] → l'envoi; avec check=1, vérification ACTIVE auprès
 *                de Resend (GET /emails/{id}) et mise à jour du journal (même règle que le webhook:
 *                un « delivered » n'écrase jamais un rejet). Sert au suivi après un envoi
 *                (toutes les 10 s pendant 3 min, composant EmailDeliveryStatus), même si le
 *                webhook n'est pas configuré.
 *              - ?document_type=invoice&ids=1,2,3 → dernier envoi par document ({ [id]: envoi }).
 *              - ?resend_ids=a,b,c → envois par identifiant Resend (historique BCC d'un BA).
 *              - ?client_id=5 → tous les envois du client + dernier par document + has_rejected.
 *              Réponse tolérante si la table est absente ({ available: false }).
 * @version 1.0.0
 * @date 2026-12-22
 * @changelog
 *   1.0.0 - Version initiale (audit suivi de livraison des courriels)
 */
import { NextResponse } from 'next/server';
import { supabaseAdmin } from '../../../lib/supabaseAdmin';
import {
  SEND_COLUMNS, EMAIL_SENDS_TABLE, isMissingTableError, checkWithResend,
  latestSendsByDocument, sendsByResendIds, sendsForClient, notifyOfficeOfRejection,
} from '../../../lib/services/email-log';
import { isErrorStatus } from '../../../lib/utils/emailStatus';

import { Resend } from 'resend';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

const DOCUMENT_TYPES = ['work_order', 'delivery_note', 'invoice', 'statement', 'bcc', 'other'];

function unavailable(error) {
  return NextResponse.json({ success: true, available: false, warning: 'Suivi de livraison inactif: migration 20261222b_create_email_sends.sql non passée.', error });
}

export async function GET(request) {
  try {
    const { searchParams } = new URL(request.url);
    const resendId = searchParams.get('resend_id');
    const documentType = searchParams.get('document_type');
    const ids = searchParams.get('ids');
    const resendIds = searchParams.get('resend_ids');
    const clientId = searchParams.get('client_id');
    const check = searchParams.get('check') === '1';

    // 1. Un envoi par identifiant Resend (+ vérification active)
    if (resendId) {
      const { data: row, error } = await supabaseAdmin
        .from(EMAIL_SENDS_TABLE).select(SEND_COLUMNS).eq('resend_id', resendId).maybeSingle();
      if (error) {
        if (isMissingTableError(error)) return unavailable(error.message);
        return NextResponse.json({ success: false, error: error.message }, { status: 500 });
      }
      if (!row) return NextResponse.json({ success: true, available: true, found: false, send: null });

      let send = row;
      let checked = false;
      let checkError = null;
      if (check && !isErrorStatus(row.status) && process.env.RESEND_API_KEY) {
        const resend = new Resend(process.env.RESEND_API_KEY);
        const res = await checkWithResend(supabaseAdmin, resend, row);
        checked = res.ok;
        checkError = res.error || null;
        if (res.row) send = res.row;
        if (res.newlyRejected) await notifyOfficeOfRejection(resend, send);
      }
      return NextResponse.json({ success: true, available: true, found: true, send, checked, check_error: checkError });
    }

    // 2. Dernier envoi par document
    if (documentType && ids) {
      if (!DOCUMENT_TYPES.includes(documentType)) {
        return NextResponse.json({ success: false, error: 'document_type invalide' }, { status: 400 });
      }
      const list = ids.split(',').map(s => s.trim()).filter(Boolean);
      const res = await latestSendsByDocument(supabaseAdmin, documentType, list);
      if (!res.ok) {
        if (res.missingTable) return unavailable(res.error);
        return NextResponse.json({ success: false, error: res.error }, { status: 500 });
      }
      return NextResponse.json({ success: true, available: true, by_document: res.byDocument });
    }

    // 3. Envois par identifiants Resend
    if (resendIds) {
      const list = resendIds.split(',').map(s => s.trim()).filter(Boolean);
      const res = await sendsByResendIds(supabaseAdmin, list);
      if (!res.ok) {
        if (res.missingTable) return unavailable(res.error);
        return NextResponse.json({ success: false, error: res.error }, { status: 500 });
      }
      return NextResponse.json({ success: true, available: true, by_resend_id: res.byResendId });
    }

    // 4. Dossier client
    if (clientId) {
      const res = await sendsForClient(supabaseAdmin, clientId);
      if (!res.ok) {
        if (res.missingTable) return unavailable(res.error);
        return NextResponse.json({ success: false, error: res.error }, { status: 500 });
      }
      const rejected = Object.values(res.latestByDocument).filter(r => isErrorStatus(r.status));
      return NextResponse.json({
        success: true,
        available: true,
        sends: res.sends,
        latest_by_document: res.latestByDocument,
        has_rejected: rejected.length > 0,
        rejected,
      });
    }

    return NextResponse.json({ success: false, error: 'Paramètre requis: resend_id, document_type+ids, resend_ids ou client_id' }, { status: 400 });
  } catch (e) {
    console.error('Erreur API email-sends:', e);
    return NextResponse.json({ success: false, error: 'Erreur serveur', details: e.message }, { status: 500 });
  }
}
