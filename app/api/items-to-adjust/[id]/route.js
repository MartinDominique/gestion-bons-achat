/**
 * @file app/api/items-to-adjust/[id]/route.js
 * @description Un article de la liste « À Ajuster ».
 *              - PUT: note libre (rien d'autre n'est modifiable: le stock se corrige via ./apply)
 *              - DELETE: retire l'article de la liste SANS toucher au stock (fausse alerte)
 * @version 1.0.0
 * @date 2026-12-11
 * @changelog
 *   1.0.0 - Version initiale (liste « À Ajuster »)
 */

import { NextResponse } from 'next/server';
import { supabaseAdmin } from '../../../../lib/supabaseAdmin';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

export async function PUT(request, { params }) {
  try {
    const { id } = params;
    const body = await request.json();
    const updates = { updated_at: new Date().toISOString() };
    if (body.notes !== undefined) updates.notes = body.notes ? String(body.notes).trim() : null;

    const { data, error } = await supabaseAdmin
      .from('items_to_adjust')
      .update(updates)
      .eq('id', id)
      .select()
      .single();
    if (error) {
      return NextResponse.json({ success: false, error: `Erreur lors de la mise à jour: ${error.message}` }, { status: 500 });
    }
    return NextResponse.json({ success: true, data });
  } catch (err) {
    console.error('Erreur PUT /api/items-to-adjust/[id]:', err);
    return NextResponse.json({ success: false, error: 'Erreur serveur' }, { status: 500 });
  }
}

export async function DELETE(request, { params }) {
  try {
    const { id } = params;
    const { error } = await supabaseAdmin.from('items_to_adjust').delete().eq('id', id);
    if (error) {
      return NextResponse.json({ success: false, error: `Erreur lors du retrait: ${error.message}` }, { status: 500 });
    }
    return NextResponse.json({ success: true });
  } catch (err) {
    console.error('Erreur DELETE /api/items-to-adjust/[id]:', err);
    return NextResponse.json({ success: false, error: 'Erreur serveur' }, { status: 500 });
  }
}
