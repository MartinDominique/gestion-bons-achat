-- =============================================================================
-- RLS: fin de l'accès « anon » — audit sécurité 2026-12-18.
-- Sections 1 et 2 APPLIQUÉES sur Supabase le 2026-12-18 (migration rls_authenticated_only).
-- Section 3 (buckets privés): `submissions-files` passé en privé le 2026-12-18 (PR #230 déployée);
-- `purchase-orders-pdfs` à passer en privé après le déploiement de PurchaseOrderModal.js v1.5.1.
--
-- Constat: 17 tables ont une policy `USING (true)` sans rôle (= PUBLIC, donc aussi le
-- rôle `anon`) ET le rôle `anon` a tous les droits (SELECT/INSERT/UPDATE/DELETE) sur
-- chaque table du schéma public. Avec la clé anon (publique, livrée au navigateur),
-- n'importe qui peut lire/écrire clients, BT, BL, soumissions, BA, fournisseurs, AF,
-- mouvements d'inventaire... (vérifié: `SET ROLE anon` lit 52 clients, 258 BT, etc.)
--
-- Modèle retenu (une seule entreprise, tous les comptes voient tout):
--   • le rôle `anon` n'a plus AUCUN droit sur le schéma public;
--   • chaque table: UNE policy `FOR ALL TO authenticated USING (true) WITH CHECK (true)`
--     (comportement identique à aujourd'hui pour un utilisateur connecté);
--   • les routes API (service_role) et les pages publiques de signature (via API) ne
--     sont pas touchées: la clé service_role ignore la RLS.
--
-- Prérequis côté code AVANT d'exécuter la section 3 (buckets): SoumissionsManager.js
-- utilise getPublicUrl() sur `submissions-files` → passer à createSignedUrl().
-- =============================================================================

-- ---------------------------------------------------------------------------
-- 1. Le rôle anon perd tous ses droits sur le schéma public (tables, séquences, fonctions)
-- ---------------------------------------------------------------------------
REVOKE ALL ON ALL TABLES    IN SCHEMA public FROM anon;
REVOKE ALL ON ALL SEQUENCES IN SCHEMA public FROM anon;
REVOKE ALL ON ALL FUNCTIONS IN SCHEMA public FROM anon;
ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE ALL ON TABLES    FROM anon;
ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE ALL ON SEQUENCES FROM anon;
ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE ALL ON FUNCTIONS FROM anon;

-- ---------------------------------------------------------------------------
-- 2. Policies: remplacer les policies PUBLIC `USING (true)` par `TO authenticated`
--    (DROP des anciennes, une seule policy par table)
-- ---------------------------------------------------------------------------
DO $$
DECLARE
  t text;
  pol record;
  tables_a_corriger text[] := ARRAY[
    'client_po_items', 'client_purchase_orders', 'clients',
    'delivery_note_materials', 'delivery_notes', 'delivery_slip_items', 'delivery_slips',
    'inventory_movements', 'purchase_orders', 'shipping_addresses', 'submissions',
    'supplier_documents', 'supplier_purchase_receipts', 'supplier_purchases', 'suppliers',
    'work_orders'
  ];
BEGIN
  FOREACH t IN ARRAY tables_a_corriger LOOP
    -- retirer toutes les policies existantes de la table
    FOR pol IN SELECT polname FROM pg_policy WHERE polrelid = ('public.' || quote_ident(t))::regclass LOOP
      EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I', pol.polname, t);
    END LOOP;
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format(
      'CREATE POLICY %I ON public.%I FOR ALL TO authenticated USING (true) WITH CHECK (true)',
      'authenticated_all_access', t
    );
  END LOOP;
END $$;

-- Tables déjà correctes mais avec des policies PUBLIC qui testent auth.uid()/auth.role():
-- fonctionnellement équivalentes; on les restreint au rôle `authenticated` par propreté.
-- (deleted_products, manufacturers, non_inventory_items, product_categories, products:
--  `auth.role() = 'authenticated'` → remplacé par TO authenticated)
DO $$
DECLARE
  t text;
  pol record;
BEGIN
  FOREACH t IN ARRAY ARRAY['deleted_products','manufacturers','non_inventory_items','product_categories','products'] LOOP
    FOR pol IN SELECT polname FROM pg_policy WHERE polrelid = ('public.' || quote_ident(t))::regclass LOOP
      EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I', pol.polname, t);
    END LOOP;
    EXECUTE format(
      'CREATE POLICY %I ON public.%I FOR ALL TO authenticated USING (true) WITH CHECK (true)',
      'authenticated_all_access', t
    );
  END LOOP;
END $$;

-- Inchangées (déjà restrictives: auth.uid() IS NOT NULL ou rôle authenticated):
--   backup_purchase_orders, invoice_payments, invoices, items_to_adjust, items_to_order,
--   notes, panel_layout_versions, panel_layouts, panel_specs, product_associations,
--   product_kit_components, purchase_order_files, settings, work_order_materials.

-- ---------------------------------------------------------------------------
-- 3. Storage: les 2 buckets publics deviennent privés
--    ⚠️ Exécuter seulement APRÈS le déploiement du code en URL signées.
--    submissions-files: FAIT le 2026-12-18 (SoumissionsManager.js v2.12.0 déployé).
--    purchase-orders-pdfs: 8 anciens BA (2025) y ont des fichiers joints lus par leur URL
--    publique → attendre PurchaseOrderModal.js v1.5.1 (URL signées) avant d'exécuter.
-- ---------------------------------------------------------------------------
-- UPDATE storage.buckets SET public = false WHERE id = 'submissions-files';   -- fait 2026-12-18
-- UPDATE storage.buckets SET public = false WHERE id = 'purchase-orders-pdfs';

-- ---------------------------------------------------------------------------
-- Vérification après application (doit retourner 0 ligne):
-- ---------------------------------------------------------------------------
-- SELECT table_name, privilege_type FROM information_schema.role_table_grants
--  WHERE table_schema = 'public' AND grantee = 'anon';
-- SELECT c.relname, pol.polname FROM pg_policy pol JOIN pg_class c ON c.oid = pol.polrelid
--  JOIN pg_namespace n ON n.oid = c.relnamespace
--  WHERE n.nspname = 'public' AND pol.polroles = '{0}' AND pg_get_expr(pol.polqual, pol.polrelid) = 'true';
