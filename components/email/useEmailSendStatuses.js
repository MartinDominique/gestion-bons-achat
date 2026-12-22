/**
 * @file components/email/useEmailSendStatuses.js
 * @description Hook: dernier statut d'envoi par document pour une liste (1 requête groupée vers
 *              /api/email-sends?document_type=…&ids=…). Retourne { byDocument, available, reload }.
 *              `byDocument[id]` = ligne email_sends (status, status_detail, sent_at, recipients…).
 *              Silencieux si la table est absente (available=false): les listes restent telles quelles.
 * @version 1.0.0
 * @date 2026-12-22
 * @changelog
 *   1.0.0 - Version initiale (audit suivi de livraison des courriels)
 */
'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';

const CHUNK = 200;

/**
 * @param {'work_order'|'delivery_note'|'invoice'|'statement'|'bcc'} documentType
 * @param {Array<number|string>} ids
 * @param {{ enabled?: boolean }} [opts]
 */
export function useEmailSendStatuses(documentType, ids, opts = {}) {
  const enabled = opts.enabled !== false;
  const key = useMemo(() => (ids || []).map(String).filter(Boolean).sort().join(','), [ids]);
  const [byDocument, setByDocument] = useState({});
  const [available, setAvailable] = useState(true);
  const [tick, setTick] = useState(0);

  const reload = useCallback(() => setTick(t => t + 1), []);

  useEffect(() => {
    if (!enabled || !documentType || !key) { setByDocument({}); return undefined; }
    let cancelled = false;
    const all = key.split(',');
    (async () => {
      const merged = {};
      for (let i = 0; i < all.length; i += CHUNK) {
        const chunk = all.slice(i, i + CHUNK);
        try {
          const res = await fetch(`/api/email-sends?document_type=${documentType}&ids=${chunk.join(',')}`, { cache: 'no-store' });
          const json = await res.json().catch(() => ({}));
          if (cancelled) return;
          if (json.available === false) { setAvailable(false); setByDocument({}); return; }
          if (json.success && json.by_document) Object.assign(merged, json.by_document);
        } catch {
          // silencieux: la liste s'affiche sans pastille
        }
      }
      if (!cancelled) { setAvailable(true); setByDocument(merged); }
    })();
    return () => { cancelled = true; };
  }, [documentType, key, enabled, tick]);

  return { byDocument, available, reload };
}

/**
 * Hook: envois par identifiants Resend (historique BCC d'un BA).
 * @param {string[]} resendIds
 */
export function useEmailSendsByResendIds(resendIds) {
  const key = useMemo(() => (resendIds || []).map(String).filter(Boolean).sort().join(','), [resendIds]);
  const [byResendId, setByResendId] = useState({});
  useEffect(() => {
    if (!key) { setByResendId({}); return undefined; }
    let cancelled = false;
    (async () => {
      try {
        const res = await fetch(`/api/email-sends?resend_ids=${encodeURIComponent(key)}`, { cache: 'no-store' });
        const json = await res.json().catch(() => ({}));
        if (!cancelled && json.success && json.by_resend_id) setByResendId(json.by_resend_id);
      } catch { /* silencieux */ }
    })();
    return () => { cancelled = true; };
  }, [key]);
  return byResendId;
}
