/**
 * @file app/api/clients/route.js
 * @description Liste des clients (GET) pour les sélecteurs de l'app.
 * @version 1.1.0
 * @date 2026-12-18
 * @changelog
 *   1.1.0 - Fix: la lecture passait par le client anon côté serveur → 401 « permission denied »
 *           depuis la migration RLS (anon sans droits). Lecture via supabaseAdmin (route protégée
 *           par le middleware)
 *   1.0.0 - Version initiale (sans en-tête)
 */
import { NextResponse } from 'next/server';
import { supabaseAdmin } from '../../../lib/supabaseAdmin';

// ⭐ CRITIQUE: Forcer Next.js à ne PAS cacher cette route
export const dynamic = 'force-dynamic';
export const revalidate = 0;
export const fetchCache = 'force-no-store';

export async function GET() {
  try {
    
    // ⭐ AJOUT: Log pour diagnostiquer
    console.log('🔍 API /api/clients appelée à', new Date().toISOString());
    
    const { data, error } = await supabaseAdmin
      .from('clients')
      .select('*')
      .order('name', { ascending: true });

    if (error) {
      throw error;
    }

    console.log(`✅ API retourne ${data?.length || 0} clients`);

    // ⭐ AJOUTER ces headers pour désactiver le cache:
    return NextResponse.json(data || [], {
      headers: {
        'Cache-Control': 'no-store, no-cache, must-revalidate, max-age=0',
        'Pragma': 'no-cache',
        'Expires': '0'
      }
    });

  } catch (error) {
    console.error('Erreur récupération clients:', error);
    return NextResponse.json(
      { error: 'Erreur récupération clients' },
      { status: 500 }
    );
  }
}
