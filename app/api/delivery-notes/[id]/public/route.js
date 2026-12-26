/**
 * @file app/api/delivery-notes/[id]/public/route.js
 * @description Route publique pour accès client au BL (page signature)
 *              Bypass auth - accessible sans connexion
 * @version 1.4.0
 * @date 2026-12-26
 * @changelog
 *   1.4.0 - FIX « Sans description »: la fiche produit est relue par product_id OU product_code
 *           (un matériau sauvegardé avec product_id NULL et le code dans product_code n'était jamais enrichi)
 *   1.3.0 - Sécurité: accès par jeton du lien de signature (?k=public_token), session ou secret cron; refus 401 sinon (audit 2026-12-18)
 *   1.2.1 - Fusion des items non-inventaire dans `products` (un seul type de produit): ne lit plus que la table `products`
 *   1.2.0 - Ajout chargement parent_bl_number/child_bl_number pour affichage BO
 *   1.1.0 - Fix: ajout force-dynamic + revalidate=0 pour éviter le cache
 *           Next.js qui retournait des données périmées (quantités, emails)
 *   1.0.0 - Version initiale
 */

import { NextResponse } from 'next/server';
import { authorizeDocumentAccess } from '../../../../../lib/auth/server';
import { supabaseAdmin } from '../../../../../lib/supabaseAdmin';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

export async function GET(request, { params }) {
  try {
    // Sécurité: jeton du lien de signature (?k=) OU session OU secret cron (lib/auth/server.js)
    const access = await authorizeDocumentAccess(request, 'delivery_notes', params.id);
    if (!access.ok) return access.response;
    const deliveryNoteId = parseInt(params.id);

    if (isNaN(deliveryNoteId)) {
      return NextResponse.json({ error: 'ID invalide' }, { status: 400 });
    }

    const { data, error } = await supabaseAdmin
      .from('delivery_notes')
      .select(`
        *,
        client:clients(*),
        linked_po:purchase_orders(*),
        materials:delivery_note_materials(*)
      `)
      .eq('id', deliveryNoteId)
      .single();

    if (error) {
      return NextResponse.json({ error: 'BL non trouvé' }, { status: 404 });
    }

    // Vérifier que le BL est dans un état présentable
    const allowedStatuses = ['ready_for_signature', 'signed', 'completed', 'sent'];

    // Auto-correction si en draft
    if (data.status === 'draft') {
      const { error: updateError } = await supabaseAdmin
        .from('delivery_notes')
        .update({ status: 'ready_for_signature' })
        .eq('id', deliveryNoteId);

      if (!updateError) {
        data.status = 'ready_for_signature';
      }
    }

    if (!allowedStatuses.includes(data.status)) {
      return NextResponse.json({
        error: 'BL non disponible',
        debug: {
          currentStatus: data.status,
          allowedStatuses: allowedStatuses
        }
      }, { status: 403 });
    }

    // Enrichir les matériaux
    if (data.materials && data.materials.length > 0) {
      for (let material of data.materials) {
        const lookupCode = material.product_id || material.product_code;
        if (lookupCode) {
          try {
            const { data: product } = await supabaseAdmin
              .from('products')
              .select('*')
              .eq('product_id', lookupCode)
              .single();

            if (product) {
              material.product = product;
            }
          } catch (err) {
            console.log(`Produit non trouvé: ${material.product_id}`);
          }
        }

        if (!material.product && (material.product_code || material.description)) {
          material.product = {
            product_id: material.product_code || material.product_id,
            description: material.description,
            unit: material.unit,
            selling_price: material.unit_price || 0
          };
        }
      }
    }

    // Charger les bl_number parent/child pour navigation BO
    if (data.parent_bl_id) {
      const { data: parentBL } = await supabaseAdmin
        .from('delivery_notes')
        .select('bl_number')
        .eq('id', data.parent_bl_id)
        .single();
      data.parent_bl_number = parentBL?.bl_number || null;
    }
    if (data.child_bl_id) {
      const { data: childBL } = await supabaseAdmin
        .from('delivery_notes')
        .select('bl_number')
        .eq('id', data.child_bl_id)
        .single();
      data.child_bl_number = childBL?.bl_number || null;
    }

    return NextResponse.json({
      success: true,
      data: data
    });

  } catch (error) {
    console.error('Erreur GET public delivery note:', error);
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}
