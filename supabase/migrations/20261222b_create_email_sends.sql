-- =====================================================================================
-- Suivi de livraison des courriels clients — table email_sends (journal des envois Resend)
-- Date: 2026-12-22
-- Contexte (audit): aucun journal unifié des courriels envoyés aux clients. Les BT gardaient
-- l'identifiant Resend (work_orders.email_message_id), les BL écrivaient des colonnes qui
-- N'EXISTENT PAS en production (email_sent_at…, échec silencieux), les factures et les états de
-- compte ne gardaient aucun identifiant Resend. Sans identifiant, aucun webhook ne peut marquer
-- un courriel « rejeté »: l'app disait « envoyé » même quand Resend affichait « Bounced ».
--
-- Une ligne par courriel REMIS À RESEND (appel API réussi), quel que soit le document.
-- Le statut évolue ensuite par le webhook Resend (/api/webhooks/resend) ou par une
-- vérification active (GET /emails/{id}) depuis l'écran, par identifiant Resend.
--
-- Garde-fou contre la « cause 1 » (insert qui échoue en silence): UNE SEULE colonne NOT NULL
-- sans défaut (document_type), toujours fournie par lib/services/email-log.js, qui vérifie
-- l'erreur et la remonte à l'écran (`warning`).
-- =====================================================================================

CREATE TABLE IF NOT EXISTS public.email_sends (
  id BIGSERIAL PRIMARY KEY,
  resend_id TEXT,                                   -- identifiant Resend (data.id) — clé du webhook
  document_type TEXT NOT NULL
    CHECK (document_type IN ('work_order', 'delivery_note', 'invoice', 'statement', 'bcc', 'other')),
  document_id BIGINT,                               -- id du document (BT, BL, facture, statement_sends.id, BA)
  document_number TEXT,                             -- BT-2612-001, BL-…, N° de facture, « Relevé au … », « BCC BA-… »
  client_id BIGINT,                                 -- fiche client (sans FK: une fiche peut être fusionnée)
  client_name TEXT,
  recipients JSONB NOT NULL DEFAULT '[]'::jsonb,    -- ["a@b.com", …] (À)
  cc JSONB NOT NULL DEFAULT '[]'::jsonb,            -- copies (bureau)
  subject TEXT,
  status TEXT NOT NULL DEFAULT 'sent'
    CHECK (status IN ('sent', 'delivered', 'delayed', 'bounced', 'complained', 'failed')),
  status_detail TEXT,                               -- raison du rejet (data.bounce.message)
  last_event_at TIMESTAMPTZ,                        -- date du dernier événement Resend appliqué
  events JSONB NOT NULL DEFAULT '[]'::jsonb,        -- [{type, at, detail, source}] dans l'ordre reçu
  sent_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  user_id UUID,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Le webhook retrouve l'envoi par son identifiant Resend (unique quand présent)
CREATE UNIQUE INDEX IF NOT EXISTS idx_email_sends_resend_id
  ON public.email_sends (resend_id) WHERE resend_id IS NOT NULL;
-- Dernier envoi d'un document (listes BT/BL, Factures, dossier BA)
CREATE INDEX IF NOT EXISTS idx_email_sends_document
  ON public.email_sends (document_type, document_id, sent_at DESC);
-- Dossier client: tous les envois, rejets en tête
CREATE INDEX IF NOT EXISTS idx_email_sends_client
  ON public.email_sends (client_id, sent_at DESC);
CREATE INDEX IF NOT EXISTS idx_email_sends_status
  ON public.email_sends (status) WHERE status IN ('bounced', 'complained', 'failed');

COMMENT ON TABLE public.email_sends IS
  'Journal des courriels remis à Resend (BT, BL, factures, états de compte, BCC) + statut de livraison mis à jour par le webhook Resend / GET /emails/{id}. Une erreur (bounced/complained/failed) n''est jamais écrasée par un delivered.';

-- updated_at automatique (fonction avec search_path vide, règle 20261218)
CREATE OR REPLACE FUNCTION public.email_sends_set_updated_at()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_email_sends_updated_at ON public.email_sends;
CREATE TRIGGER trg_email_sends_updated_at
  BEFORE UPDATE ON public.email_sends
  FOR EACH ROW EXECUTE FUNCTION public.email_sends_set_updated_at();

-- RLS: modèle « connecté = tout, non connecté = rien » (migration 20261218b)
ALTER TABLE public.email_sends ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS authenticated_all_access ON public.email_sends;
CREATE POLICY authenticated_all_access ON public.email_sends
  FOR ALL TO authenticated USING (true) WITH CHECK (true);

REVOKE ALL ON public.email_sends FROM anon;
REVOKE ALL ON SEQUENCE public.email_sends_id_seq FROM anon;

-- Vérification: SELECT table_name FROM information_schema.role_table_grants
--               WHERE table_schema='public' AND grantee='anon';  → doit rester vide
