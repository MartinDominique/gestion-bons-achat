/**
 * @file app/api/manufacturers/route.js
 * @description Marques (fabricants) des produits. La marque n'est PAS le fournisseur:
 *              un même distributeur vend plusieurs marques.
 *              - GET  → liste des marques actives, triée par nom
 *              - POST { name } → crée une marque; si le nom (ou un alias) existe déjà,
 *                casse et accents ignorés, retourne la marque existante
 * @version 1.0.1
 * @date 2026-12-14
 * @changelog
 *   1.0.1 - `export const revalidate = 0` (avec force-dynamic): sans lui, Next.js 14 mettait en cache pour toujours les lectures Supabase d'une route GET seule
 *   1.0.0 - Version initiale
 */
import { NextResponse } from 'next/server';
import { supabaseAdmin } from '../../../lib/supabaseAdmin';

export const dynamic = 'force-dynamic';
// OBLIGATOIRE aussi: sans revalidate = 0, Next.js 14 met en cache (pour toujours) les lectures
// Supabase d'une route GET seule, même avec force-dynamic (voir lib/supabaseFetch.js).
export const revalidate = 0;

const fail = (message, status = 400, details) =>
  NextResponse.json({ success: false, error: message, ...(details ? { details } : {}) }, { status });

const key = (text) => String(text || '')
  .normalize('NFD').replace(/[̀-ͯ]/g, '')
  .toLowerCase().replace(/[^a-z0-9]/g, '');

async function listAll() {
  const { data, error } = await supabaseAdmin
    .from('manufacturers').select('id, name, aliases, active').order('name', { ascending: true });
  if (error) throw error;
  return data || [];
}

export async function GET() {
  try {
    const rows = await listAll();
    return NextResponse.json(
      { success: true, data: rows.filter((m) => m.active) },
      { headers: { 'Cache-Control': 'no-store' } }
    );
  } catch (error) {
    console.error('Erreur marques:', error);
    return fail('Erreur lors du chargement des marques.', 500, error.message);
  }
}

export async function POST(request) {
  try {
    const body = await request.json();
    const name = String(body?.name || '').trim().replace(/\s+/g, ' ');
    if (!name) return fail('Le nom de la marque est requis.');
    if (name.length > 60) return fail('Le nom est trop long (60 caractères maximum).');

    const wanted = key(name);
    const existing = (await listAll()).find(
      (m) => key(m.name) === wanted || (m.aliases || []).some((a) => key(a) === wanted)
    );
    if (existing) return NextResponse.json({ success: true, data: existing, existed: true });

    const { data, error } = await supabaseAdmin
      .from('manufacturers').insert({ name }).select('id, name, aliases, active').single();
    if (error) throw error;
    return NextResponse.json({ success: true, data, existed: false });
  } catch (error) {
    console.error('Erreur création marque:', error);
    return fail('Erreur lors de la création de la marque.', 500, error.message);
  }
}
