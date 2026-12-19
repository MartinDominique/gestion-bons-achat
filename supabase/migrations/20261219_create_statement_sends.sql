-- ============================================
-- État de compte — Historique des relevés envoyés (table statement_sends)
-- Date: 2026-12-19
-- Description: Une ligne par état de compte ENVOYÉ par courriel (jamais pour un simple
--              aperçu PDF). Sert à prouver, pour un client qui paie mal, quand et quoi
--              lui a été envoyé (date du relevé, destinataires, solde, intérêts facturés ou
--              non, factures incluses avec leur retard à ce moment) avant de lui charger
--              des intérêts. Les montants et la liste des factures sont FIGÉS (snapshot):
--              ils ne bougent pas si des paiements arrivent ensuite.
--              client_id = fiche PAYEUR (compte payeur commun), référence souple sans FK:
--              l'historique survit à la suppression d'une fiche client.
--              pdf_path = chemin dans le bucket privé `invoices` (préfixe statements/),
--              horodaté: chaque envoi garde son propre PDF (URL signée à la demande).
-- APPLIQUÉE sur Supabase le 2026-12-19.
-- ============================================

CREATE TABLE IF NOT EXISTS public.statement_sends (
  id BIGSERIAL PRIMARY KEY,

  client_id BIGINT NOT NULL,                  -- fiche payeur (sans FK, voir en-tête)
  client_name TEXT,                           -- nom affiché sur le relevé au moment de l'envoi
  statement_date DATE NOT NULL,               -- « relevé au » (as_of)
  sent_at TIMESTAMPTZ NOT NULL DEFAULT NOW(), -- moment réel de l'envoi

  sent_to JSONB NOT NULL DEFAULT '[]'::jsonb, -- destinataires ["a@b.com", ...]
  cc TEXT,                                    -- copie au bureau (COMPANY_EMAIL)

  include_interest BOOLEAN NOT NULL DEFAULT true,  -- false = relevé « sans intérêts » (geste commercial)
  interest_rate NUMERIC,                      -- taux annuel en vigueur à l'envoi (%)
  balance NUMERIC NOT NULL DEFAULT 0,         -- solde dû (factures − crédits)
  interest NUMERIC NOT NULL DEFAULT 0,        -- intérêts calculés (facturés seulement si include_interest)
  total_due NUMERIC NOT NULL DEFAULT 0,       -- total réclamé au client
  open_count INTEGER NOT NULL DEFAULT 0,      -- factures dues sur le relevé
  credit_count INTEGER NOT NULL DEFAULT 0,    -- notes de crédit sur le relevé

  -- Factures figurant sur le relevé, figées:
  -- [{ invoice_id, invoice_number, source_number, invoice_date, due_date, balance,
  --    days_overdue, interest, is_credit }]
  invoices JSONB NOT NULL DEFAULT '[]'::jsonb,

  pdf_path TEXT,                              -- Storage: statements/AAAA/MM/...-HHMMSS.pdf
  user_id UUID,                               -- qui a envoyé (métadonnée)
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_statement_sends_client ON public.statement_sends(client_id, sent_at DESC);
CREATE INDEX IF NOT EXISTS idx_statement_sends_sent_at ON public.statement_sends(sent_at);
-- Recherche « cette facture figurait-elle sur un relevé? » (par invoice_id dans le JSON)
CREATE INDEX IF NOT EXISTS idx_statement_sends_invoices ON public.statement_sends USING GIN (invoices);

COMMENT ON TABLE public.statement_sends IS 'Historique des états de compte envoyés par courriel (snapshot figé par envoi). Aperçus PDF non enregistrés.';

-- RLS: modèle « connecté = tout, non connecté = rien » (audit 2026-12-18)
ALTER TABLE public.statement_sends ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS authenticated_all_access ON public.statement_sends;
CREATE POLICY authenticated_all_access ON public.statement_sends
  FOR ALL TO authenticated USING (true) WITH CHECK (true);

REVOKE ALL ON public.statement_sends FROM anon;
REVOKE ALL ON SEQUENCE public.statement_sends_id_seq FROM anon;
