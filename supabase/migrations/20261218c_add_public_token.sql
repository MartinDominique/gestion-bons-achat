-- Sécurité (2026-12-18): jeton aléatoire par document pour les liens de signature client.
-- Les pages publiques /bons-travail/[id]/client et /bons-travail/bl/[id]/client exigent ?k=<public_token>:
-- l'id entier séquentiel ne suffit plus pour lire un BT/BL, le signer ou déclencher son envoi.
-- APPLIQUÉE sur Supabase le 2026-12-18.
ALTER TABLE public.work_orders   ADD COLUMN IF NOT EXISTS public_token uuid NOT NULL DEFAULT gen_random_uuid();
ALTER TABLE public.delivery_notes ADD COLUMN IF NOT EXISTS public_token uuid NOT NULL DEFAULT gen_random_uuid();
CREATE UNIQUE INDEX IF NOT EXISTS work_orders_public_token_key   ON public.work_orders (public_token);
CREATE UNIQUE INDEX IF NOT EXISTS delivery_notes_public_token_key ON public.delivery_notes (public_token);
COMMENT ON COLUMN public.work_orders.public_token   IS 'Jeton du lien de signature client (?k=). Jamais exposé sans session, sauf via le lien lui-même.';
COMMENT ON COLUMN public.delivery_notes.public_token IS 'Jeton du lien de signature client (?k=). Jamais exposé sans session, sauf via le lien lui-même.';
