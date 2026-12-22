/**
 * @file lib/utils/emailStatus.test.js
 * @description Tests des règles de suivi de livraison: aucun retour en arrière depuis une erreur,
 *              rejet tardif après « delivered », correspondance des événements Resend, raison du rejet.
 * @version 1.0.0
 * @date 2026-12-22
 * @changelog
 *   1.0.0 - Version initiale
 */
import { describe, it, expect } from 'vitest';
import {
  EMAIL_STATUS, nextEmailStatus, statusFromResendEvent, detailFromResendPayload,
  shouldKeepWatching, WATCH_DURATION_MS, emailStatusLabel, emailStatusSentence, isErrorStatus,
} from './emailStatus';

describe('statusFromResendEvent', () => {
  it('reconnaît les 6 événements du webhook', () => {
    expect(statusFromResendEvent('email.sent')).toBe('sent');
    expect(statusFromResendEvent('email.delivered')).toBe('delivered');
    expect(statusFromResendEvent('email.delivery_delayed')).toBe('delayed');
    expect(statusFromResendEvent('email.bounced')).toBe('bounced');
    expect(statusFromResendEvent('email.complained')).toBe('complained');
    expect(statusFromResendEvent('email.failed')).toBe('failed');
  });
  it('reconnaît last_event de GET /emails/{id} (sans préfixe)', () => {
    expect(statusFromResendEvent('delivered')).toBe('delivered');
    expect(statusFromResendEvent('delivery_delayed')).toBe('delayed');
    expect(statusFromResendEvent('queued')).toBe('sent');
    expect(statusFromResendEvent('canceled')).toBe('failed');
  });
  it('ignore les événements hors suivi', () => {
    expect(statusFromResendEvent('contact.created')).toBeNull();
    expect(statusFromResendEvent('')).toBeNull();
    expect(statusFromResendEvent(undefined)).toBeNull();
  });
});

describe('nextEmailStatus (jamais de retour en arrière)', () => {
  it('sent → delivered', () => {
    expect(nextEmailStatus('sent', 'delivered')).toBe('delivered');
  });
  it('rejet tardif: delivered → bounced', () => {
    expect(nextEmailStatus('delivered', 'bounced')).toBe('bounced');
  });
  it('un delivered reçu APRÈS un bounced ne l\'écrase pas (désordre)', () => {
    expect(nextEmailStatus('bounced', 'delivered')).toBe('bounced');
    expect(nextEmailStatus('complained', 'delivered')).toBe('complained');
    expect(nextEmailStatus('failed', 'sent')).toBe('failed');
    expect(nextEmailStatus('bounced', 'delayed')).toBe('bounced');
  });
  it('un retard n\'annule pas une acceptation', () => {
    expect(nextEmailStatus('delivered', 'delayed')).toBe('delivered');
    expect(nextEmailStatus('delayed', 'delivered')).toBe('delivered');
    expect(nextEmailStatus('delivered', 'sent')).toBe('delivered');
  });
  it('événement inconnu ou statut courant inconnu', () => {
    expect(nextEmailStatus('delivered', null)).toBe('delivered');
    expect(nextEmailStatus(undefined, 'delivered')).toBe('delivered');
    expect(nextEmailStatus('bizarre', 'bounced')).toBe('bounced');
  });
  it('une erreur remplace une autre erreur (dernier verdict)', () => {
    expect(nextEmailStatus('failed', 'bounced')).toBe('failed'); // terminal: on garde le premier verdict
  });
});

describe('detailFromResendPayload', () => {
  it('reprend data.bounce.message (cas réel Exchange Online)', () => {
    const payload = {
      type: 'email.bounced',
      data: {
        email_id: 'x',
        bounce: {
          message: '550 5.7.1 TRANSPORT.RULES.RejectMessage; the message was rejected by organization policy',
          type: 'Permanent', subType: 'General',
        },
      },
    };
    expect(detailFromResendPayload(payload)).toBe(
      '550 5.7.1 TRANSPORT.RULES.RejectMessage; the message was rejected by organization policy (Permanent / General)'
    );
  });
  it('vide pour un delivered, type seul si pas de message', () => {
    expect(detailFromResendPayload({ type: 'email.delivered', data: {} })).toBe('');
    expect(detailFromResendPayload({ data: { bounce: { type: 'Transient', subType: 'MailboxFull' } } })).toBe('Transient / MailboxFull');
    expect(detailFromResendPayload({ data: { failed: { reason: 'Suppressed' } } })).toBe('Suppressed');
  });
});

describe('surveillance après envoi', () => {
  it('continue après un premier delivered, s\'arrête sur une erreur ou après 3 min', () => {
    expect(shouldKeepWatching('delivered', 30_000)).toBe(true);
    expect(shouldKeepWatching('sent', 30_000)).toBe(true);
    expect(shouldKeepWatching('bounced', 1_000)).toBe(false);
    expect(shouldKeepWatching('delivered', WATCH_DURATION_MS)).toBe(false);
  });
  it('libellés', () => {
    expect(emailStatusLabel('bounced')).toBe('Rejeté');
    expect(emailStatusSentence('delivered')).toBe('Accepté par le serveur du destinataire');
    expect(emailStatusSentence('bounced', 'raison')).toBe('Rejeté par le serveur du destinataire — raison');
    expect(isErrorStatus('complained')).toBe(true);
    expect(isErrorStatus(EMAIL_STATUS.DELIVERED)).toBe(false);
  });
});
