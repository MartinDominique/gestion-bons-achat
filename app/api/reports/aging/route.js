/**
 * @file app/api/reports/aging/route.js
 * @description API du rapport « Âge des comptes clients » (lecture seule).
 *              - GET ?as_of=YYYY-MM-DD (défaut: aujourd'hui, Québec) &basis=invoice|due
 *              - Calcul dans lib/services/aging-report.js (mêmes soldes que l'état de compte)
 *              - Protégée par le middleware (session Supabase obligatoire)
 * @version 1.0.0
 * @date 2026-12-21
 * @changelog
 *   1.0.0 - Version initiale
 */

import { NextResponse } from 'next/server';
import { supabaseAdmin } from '../../../../lib/supabaseAdmin';
import { buildAgingReport } from '../../../../lib/services/aging-report';

// Route GET seule qui lit la base: les deux directives sont OBLIGATOIRES (voir CLAUDE.md)
export const dynamic = 'force-dynamic';
export const revalidate = 0;

/**
 * GET /api/reports/aging
 */
export async function GET(request) {
  try {
    const { searchParams } = new URL(request.url);
    const asOf = searchParams.get('as_of') || undefined;
    const basis = searchParams.get('basis') || undefined;

    const report = await buildAgingReport(supabaseAdmin, { asOf, basis });

    return NextResponse.json({ success: true, data: report });
  } catch (error) {
    console.error('Erreur rapport âge des comptes:', error);
    return NextResponse.json(
      { success: false, error: error.message || 'Erreur lors du calcul du rapport' },
      { status: 500 }
    );
  }
}
