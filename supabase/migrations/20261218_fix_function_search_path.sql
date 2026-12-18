-- =============================================================================
-- Sécurité: search_path fixe sur les 13 fonctions signalées par le Security Advisor
-- (lint 0011_function_search_path_mutable), 2026-12-18. APPLIQUÉE le 2026-12-18, triggers testés.
--
-- Avec `SET search_path = ''`, PostgreSQL ne résout plus aucun nom non qualifié
-- (sauf pg_catalog, toujours implicite: now(), coalesce(), to_char(), lpad(),
-- jsonb_array_elements(), split_part(), extract()...). Toute table, fonction ou
-- type du schéma public est donc écrit `public.xxx` ci-dessous.
--
-- Les corps sont IDENTIQUES à la production (lus le 2026-12-18 via pg_get_functiondef),
-- seule la qualification des noms et la clause SET search_path changent.
-- Les triggers existants pointent sur ces fonctions par OID: CREATE OR REPLACE les
-- conserve, rien à recréer.
-- =============================================================================

-- 1/13 — delivery_notes: BL-YYMM-### à l'insertion (trigger_generate_bl_number)
CREATE OR REPLACE FUNCTION public.generate_bl_number()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path = ''
AS $function$
DECLARE
  prefix TEXT;
  next_num INTEGER;
BEGIN
  prefix := 'BL-' || TO_CHAR(NEW.delivery_date, 'YYMM') || '-';

  SELECT COALESCE(MAX(
    CAST(SUBSTRING(bl_number FROM LENGTH(prefix) + 1) AS INTEGER)
  ), 0) + 1
  INTO next_num
  FROM public.delivery_notes
  WHERE bl_number LIKE prefix || '%';

  NEW.bl_number := prefix || LPAD(next_num::TEXT, 3, '0');
  RETURN NEW;
END;
$function$;

-- 2/13 — work_orders: calcul du prochain BT-YYYY-### (appelée par set_bt_number)
CREATE OR REPLACE FUNCTION public.generate_bt_number()
 RETURNS text
 LANGUAGE plpgsql
 SET search_path = ''
AS $function$
DECLARE
    year_part text;
    sequence_num integer;
    new_bt_number text;
BEGIN
    year_part := EXTRACT(YEAR FROM CURRENT_DATE)::text;

    SELECT COALESCE(MAX(
        CAST(SPLIT_PART(work_orders.bt_number, '-', 3) AS integer)
    ), 0) + 1
    INTO sequence_num
    FROM public.work_orders
    WHERE work_orders.bt_number LIKE 'BT-' || year_part || '-%';

    new_bt_number := 'BT-' || year_part || '-' || LPAD(sequence_num::text, 3, '0');

    RETURN new_bt_number;
END;
$function$;

-- 3/13 — work_orders: trigger BEFORE INSERT (trigger_set_bt_number)
--        → l'appel interne devient public.generate_bt_number()
CREATE OR REPLACE FUNCTION public.set_bt_number()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path = ''
AS $function$
BEGIN
    IF NEW.bt_number IS NULL OR NEW.bt_number = '' THEN
        NEW.bt_number := public.generate_bt_number();
    END IF;
    RETURN NEW;
END;
$function$;

-- 4/13 — updated_at (delivery_notes)
CREATE OR REPLACE FUNCTION public.update_updated_at()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path = ''
AS $function$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$function$;

-- 5/13 — updated_at (clients, purchase_orders, submissions, client_purchase_orders)
CREATE OR REPLACE FUNCTION public.update_updated_at_column()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path = ''
AS $function$
BEGIN
    NEW.updated_at = NOW();
    RETURN NEW;
END;
$function$;

-- 6/13 — updated_at (work_orders)
CREATE OR REPLACE FUNCTION public.set_updated_at()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path = ''
AS $function$
BEGIN
    NEW.updated_at := now();
    RETURN NEW;
END;
$function$;

-- 7/13 — updated_at (product_associations)
CREATE OR REPLACE FUNCTION public.set_product_associations_updated_at()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path = ''
AS $function$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$function$;

-- 8/13 — updated_at (product_kit_components)
CREATE OR REPLACE FUNCTION public.set_product_kit_components_updated_at()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path = ''
AS $function$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$function$;

-- 9/13 — BT signés à envoyer automatiquement (rpc get_auto_send_candidates, lib/services/auto-send.js)
CREATE OR REPLACE FUNCTION public.get_auto_send_candidates()
 RETURNS TABLE(id uuid, bt_number text, client_email text, status text)
 LANGUAGE plpgsql
 SET search_path = ''
AS $function$
BEGIN
    RETURN QUERY
    SELECT
        wo.id,
        wo.bt_number,
        c.email as client_email,
        wo.status
    FROM public.work_orders wo
    JOIN public.clients c ON wo.client_id = c.id
    WHERE wo.status = 'signed'
    AND wo.signature_data IS NOT NULL
    AND c.email IS NOT NULL
    AND c.email != ''
    AND wo.auto_send_success = false
    ORDER BY wo.signature_timestamp DESC;
END;
$function$;

-- 10/13 — get_ba_items(integer): items d'un BA (client_po_items)
CREATE OR REPLACE FUNCTION public.get_ba_items(ba_id integer)
 RETURNS TABLE(item_id integer, product_id character varying, description text, ordered_qty numeric, delivered_qty numeric, remaining_qty numeric, unit character varying, selling_price numeric, item_status text)
 LANGUAGE plpgsql
 SET search_path = ''
AS $function$
BEGIN
    RETURN QUERY
    SELECT
        cpi.id,
        cpi.product_id,
        cpi.description,
        cpi.quantity,
        cpi.delivered_quantity,
        (cpi.quantity - cpi.delivered_quantity),
        cpi.unit,
        cpi.selling_price,
        CASE
            WHEN cpi.delivered_quantity = 0 THEN 'Non commencé'::text
            WHEN cpi.delivered_quantity >= cpi.quantity THEN 'Complet'::text
            ELSE 'Partiel'::text
        END
    FROM public.client_po_items cpi
    WHERE cpi.purchase_order_id = ba_id
    ORDER BY cpi.product_id;
END;
$function$;

-- 11/13 — get_ba_items(uuid): items JSON d'un achat fournisseur (supplier_purchases)
CREATE OR REPLACE FUNCTION public.get_ba_items(ba_id uuid)
 RETURNS TABLE(product_id text, description text, ordered_qty numeric, delivered_qty numeric, remaining_qty numeric, item_status text, unit text)
 LANGUAGE plpgsql
 SET search_path = ''
AS $function$
BEGIN
  RETURN QUERY
  SELECT
    (item->>'product_id')::text,
    (item->>'description')::text,
    (item->>'quantity')::numeric,
    0::numeric as delivered_qty,  -- À ajuster selon votre logique
    (item->>'quantity')::numeric as remaining_qty,
    'En commande'::text as item_status,
    COALESCE((item->>'unit')::text, 'Un') as unit
  FROM public.supplier_purchases sp,
       jsonb_array_elements(sp.items) as item
  WHERE sp.id = ba_id;
END;
$function$;

-- 12/13 — purchase_orders AFTER UPDATE: copie les items de la soumission liée dans client_po_items
CREATE OR REPLACE FUNCTION public.auto_copy_submission_items()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path = ''
AS $function$
DECLARE
    submission_exists boolean;
BEGIN
    -- Vérifier si une submission est liée ET si client_po_items est vide pour ce BA
    IF NEW.submission_no IS NOT NULL AND OLD.submission_no IS DISTINCT FROM NEW.submission_no THEN

        -- Vérifier que la submission existe
        SELECT EXISTS(
            SELECT 1 FROM public.submissions
            WHERE submission_number = NEW.submission_no
            AND items IS NOT NULL
        ) INTO submission_exists;

        IF submission_exists THEN
            -- Supprimer les anciens items (au cas où on change de soumission)
            DELETE FROM public.client_po_items WHERE purchase_order_id = NEW.id;

            -- Copier les articles de la soumission
            INSERT INTO public.client_po_items (
                purchase_order_id,
                product_id,
                description,
                quantity,
                unit,
                selling_price,
                cost_price,
                delivered_quantity,
                comment
            )
            SELECT
                NEW.id as purchase_order_id,
                (item->>'product_id')::varchar as product_id,
                (item->>'description')::text as description,
                (item->>'quantity')::numeric as quantity,
                COALESCE((item->>'unit')::varchar, 'Un') as unit,
                COALESCE((item->>'selling_price')::numeric, 0) as selling_price,
                COALESCE((item->>'cost_price')::numeric, 0) as cost_price,
                0 as delivered_quantity,
                (item->>'comment')::text as comment
            FROM public.submissions s,
            jsonb_array_elements(s.items) as item
            WHERE s.submission_number = NEW.submission_no;
        END IF;
    END IF;

    RETURN NEW;
END;
$function$;

-- 13/13 — delivery_slip_items AFTER INSERT: cumule la qté livrée + statut du BA
CREATE OR REPLACE FUNCTION public.update_delivered_quantities()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path = ''
AS $function$
BEGIN
    -- Mettre à jour la quantité livrée cumulée
    UPDATE public.client_po_items
    SET delivered_quantity = COALESCE(delivered_quantity, 0) + NEW.quantity_delivered
    WHERE id = NEW.client_po_item_id;

    -- Mettre à jour le statut du BA
    UPDATE public.purchase_orders
    SET status = CASE
        WHEN (
            SELECT COUNT(*)
            FROM public.client_po_items cpi
            WHERE cpi.purchase_order_id = (
                SELECT cpi2.purchase_order_id
                FROM public.client_po_items cpi2
                WHERE cpi2.id = NEW.client_po_item_id
            )
            AND cpi.delivered_quantity < cpi.quantity
        ) = 0 THEN 'delivered'
        ELSE 'partially_delivered'
    END
    WHERE id = (
        SELECT purchase_order_id
        FROM public.client_po_items
        WHERE id = NEW.client_po_item_id
    );

    RETURN NEW;
END;
$function$;

-- Vérification (à exécuter après): plus aucune fonction publique sans search_path
-- SELECT proname FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
--  WHERE n.nspname = 'public' AND p.proconfig IS NULL;
