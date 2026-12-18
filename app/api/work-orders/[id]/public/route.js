/**
 * @file app/api/work-orders/[id]/public/route.js
 * @description Route publique pour accéder à un BT (vue client signature)
 *              - Bypass authentification via supabaseAdmin
 *              - Auto-correction statut draft → ready_for_signature
 *              - Enrichissement matériaux avec infos produit
 * @version 1.2.0
 * @date 2026-12-18
 * @changelog
 *   1.2.0 - Sécurité: accès par jeton du lien de signature (?k=public_token), session ou secret cron; refus 401 sinon (audit 2026-12-18)
 *   1.1.1 - Fusion des items non-inventaire dans `products` (un seul type de produit): ne lit plus que la table `products`
 *   1.1.0 - Fix cache: ajout dynamic=force-dynamic, revalidate=0, Cache-Control no-store
 *           Corrige le bug où la vue client affichait des données obsolètes (sessions/matériaux manquants)
 *   1.0.0 - Version initiale
 */

import { NextResponse } from 'next/server';
import { authorizeDocumentAccess } from '../../../../../lib/auth/server';
import { supabaseAdmin } from '../../../../../lib/supabaseAdmin';

// ⚠️ CRITIQUE: Désactiver tout cache Next.js pour cette route
// Sans ces directives, Vercel/Next.js peut servir des données obsolètes
// ce qui cause l'affichage incomplet des sessions et matériaux
export const dynamic = 'force-dynamic';
export const revalidate = 0;

export async function GET(request, { params }) {
  try {
    // Sécurité: jeton du lien de signature (?k=) OU session OU secret cron (lib/auth/server.js)
    const access = await authorizeDocumentAccess(request, 'work_orders', params.id);
    if (!access.ok) return access.response;
    const workOrderId = parseInt(params.id);
    
    if (isNaN(workOrderId)) {
      return NextResponse.json({ error: 'ID invalide' }, { status: 400 });
    }

    // Utiliser supabaseAdmin qui bypass l'authentification
    const { data, error } = await supabaseAdmin
      .from('work_orders')
      .select(`
        *,
        client:clients(*),
        linked_po:purchase_orders(*),
        materials:work_order_materials(*)
      `)
      .eq('id', workOrderId)
      .single();

    if (error) {
      console.error('Erreur récupération BT public:', error);
      return NextResponse.json({ error: 'BT non trouvé' }, { status: 404 });
    }

    // DÉBOGAGE : Afficher le statut exact
    console.log('BT ID:', workOrderId);
    console.log('Status exact:', data.status);
    console.log('Type du status:', typeof data.status);
    console.log('Longueur du status:', data.status?.length);

    // Vérifier que le BT est dans un état présentable
    const allowedStatuses = ['ready_for_signature', 'signed', 'completed', 'sent'];
    
    // Auto-correction: Si le BT est en draft mais qu'on accède à la page publique,
    // c'est que le changement de statut a échoué. On le corrige automatiquement.
    if (data.status === 'draft') {
      console.log('⚠️ BT en draft accédé via URL publique - Correction automatique vers ready_for_signature');
      const { error: updateError } = await supabaseAdmin
        .from('work_orders')
        .update({ status: 'ready_for_signature' })
        .eq('id', workOrderId);
      
      if (updateError) {
        console.error('Erreur mise à jour statut:', updateError);
      } else {
        data.status = 'ready_for_signature';
        console.log('✅ Statut corrigé automatiquement');
      }
    }
    
    if (!allowedStatuses.includes(data.status)) {
      console.error('Status refusé:', data.status, '- Attendu:', allowedStatuses);
      return NextResponse.json({ 
        error: 'BT non disponible',
        debug: {
          currentStatus: data.status,
          allowedStatuses: allowedStatuses
        }
      }, { status: 403 });
    }

    // Enrichir les matériaux avec les infos produit
    if (data.materials && data.materials.length > 0) {
      for (let material of data.materials) {
        if (material.product_id) {
          try {
            const { data: product } = await supabaseAdmin
              .from('products')
              .select('*')
              .eq('product_id', material.product_id)
              .single();
            
            if (product) {
              material.product = product;
            }
          } catch (err) {
            console.log(`Produit non trouvé: ${material.product_id}`);
          }
        }
        
        // Si pas de product mais des infos stockées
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

    console.log('📋 PUBLIC API - BT', workOrderId, ':', {
      time_entries: data.time_entries?.length || 0,
      materials: data.materials?.length || 0,
      status: data.status
    });

    const response = NextResponse.json({
      success: true,
      data: data
    });

    // ⚠️ CRITIQUE: Headers anti-cache pour empêcher toute mise en cache
    response.headers.set('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
    response.headers.set('Pragma', 'no-cache');
    response.headers.set('Expires', '0');

    return response;

  } catch (error) {
    console.error('Erreur GET public work order:', error);
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}
