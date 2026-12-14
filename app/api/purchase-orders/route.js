/**
 * @file app/api/purchase-orders/route.js
 * @description Liste des BA (bons d'achat client).
 * @version 1.0.1
 * @date 2026-12-14
 * @changelog
 *   1.0.1 - `force-dynamic` + `revalidate = 0` (route GET seule: lectures Supabase jamais mises en cache par Next.js 14)
 *   1.0.0 - Version initiale (sans en-tête)
 */

// /app/api/purchase-orders/route.js
import { supabaseAdmin } from '../../../lib/supabaseAdmin';

// OBLIGATOIRE: route GET qui lit la base → jamais statique, lectures Supabase jamais mises en cache
// par Next.js 14 (voir CLAUDE.md « Routes API GET » et lib/supabaseFetch.js).
export const dynamic = 'force-dynamic';
export const revalidate = 0;

export async function GET(request) {
  try {
    const { searchParams } = new URL(request.url);
    const client_id = searchParams.get('client_id');
    
    let query = supabaseAdmin
      .from('purchase_orders')
      .select('id, po_number, status, total_amount, client_id, created_at')
      .order('created_at', { ascending: false });
    
    // Si client_id spécifié, filtrer par client
    if (client_id) {
      query = query.eq('client_id', parseInt(client_id));
    }
    
    const { data, error } = await query;
    
    if (error) {
      console.error('Erreur lecture purchase_orders:', error);
      return Response.json({ error: error.message }, { status: 500 });
    }
    
    return Response.json(data || []);
    
  } catch (error) {
    console.error('Erreur API purchase-orders:', error);
    return Response.json({ error: 'Erreur serveur' }, { status: 500 });
  }
}
