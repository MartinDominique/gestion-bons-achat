/**
 * @file app/api/send-daily-report/route.js
 * @description Envoi automatique du rapport quotidien des achats fournisseurs (AF en cours)
 *              par courriel (Resend). Le gabarit HTML vit dans
 *              lib/services/daily-purchase-report.js (pur, testé).
 * @version 1.3.3
 * @date 2026-12-18
 * @changelog
 *   1.3.3 - Fix: client Supabase créé avec la clé anon → lectures refusées (401) depuis la migration
 *           RLS (anon sans droits). Clé service_role (route protégée par le secret cron)
 *   1.3.2 - Client Supabase créé avec `fetch` sans cache (lib/supabaseFetch.js): Next.js 14 pouvait servir ses lectures depuis le Data Cache figé + revalidate = 0
 *   1.3.1 - Fix build Vercel: import relatif au lieu de l'alias `@/` (aucun alias n'est
 *           configuré dans ce projet → « Module not found », tous les déploiements
 *           échouaient depuis la v1.3.0)
 *   1.3.0 - Courriel lisible sur Gmail mobile (demande Martin 2026-12-04): gabarit déplacé
 *           dans lib/services/daily-purchase-report.js. Corrige: (1) la règle CSS
 *           `.mobile-card-item { background: white !important }` écrasait le fond
 *           rouge/orange des cartes mobiles → aucune couleur visible; (2) colonnes en
 *           `display: flex`, ignoré par Gmail → textes collés. Cartes compactes en <table>,
 *           alerte en texte + emoji (🔴 Retard n j / Aujourd'hui, 🟠 Demain) qui survit au
 *           mode sombre, alertes calculées à la date du Québec, résumé des alertes dans
 *           l'en-tête et l'objet du courriel
 *   1.2.0 - Colonne « Client » (client_name) à la place de « BA Acomba »
 *   1.1.0 - `export const dynamic = 'force-dynamic'`: sans cette directive, Next.js 14
 *           met en cache statique une route GET() sans paramètre => le rapport pouvait
 *           être généré à partir de données figées au dernier déploiement
 *   1.0.0 - Version initiale
 */

import { createClient } from '@supabase/supabase-js';
import { noStoreFetch } from '../../../lib/supabaseFetch';
import { Resend } from 'resend';
import { NextResponse } from 'next/server';
import { buildDailyReportHtml, buildSubject } from '../../../lib/services/daily-purchase-report';

const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL,
  process.env.SUPABASE_SERVICE_ROLE_KEY,
  { global: { fetch: noStoreFetch } }
);

const resend = new Resend(process.env.RESEND_API_KEY);

// OBLIGATOIRE: route GET() sans paramètre => sinon cache statique Next.js 14
export const dynamic = 'force-dynamic';
// OBLIGATOIRE aussi: sans revalidate = 0, Next.js 14 met en cache (pour toujours) les lectures
// Supabase d'une route GET seule, même avec force-dynamic (voir lib/supabaseFetch.js).
export const revalidate = 0;

const REPORT_TO = ['servicestmt@gmail.com'];

async function loadPurchases() {
  // Achats en cours (draft, in_order, ordered) triés par date de création
  const { data, error } = await supabase
    .from('supplier_purchases')
    .select(`
      id,
      purchase_number,
      supplier_name,
      client_name,
      linked_po_number,
      created_at,
      delivery_date,
      total_amount,
      status
    `)
    .in('status', ['draft', 'in_order', 'ordered'])
    .order('created_at', { ascending: true });

  if (error) throw Object.assign(new Error('Erreur Supabase'), { details: error });
  return data || [];
}

// Fonction principale pour générer et envoyer le rapport
async function sendDailyReport() {
  try {
    console.log('🚀 Début envoi rapport quotidien des achats fournisseurs');

    const purchases = await loadPurchases();
    console.log(`📊 ${purchases.length} achat(s) en cours trouvés`);

    // Ne pas envoyer si 0 achats
    if (purchases.length === 0) {
      console.log("ℹ️ Aucun achat en cours - Pas d'email envoyé");
      return NextResponse.json({
        success: true,
        message: 'Aucun achat en cours - Email non envoyé',
        purchaseCount: 0,
      });
    }

    const emailHtml = buildDailyReportHtml(purchases);
    const subject = buildSubject(purchases);

    console.log('📧 Envoi email depuis: noreply@servicestmt.ca');
    console.log('📧 Destinataires:', REPORT_TO);

    const { data, error: resendError } = await resend.emails.send({
      from: 'Système TMT <noreply@servicestmt.ca>',
      to: REPORT_TO,
      subject,
      html: emailHtml,
      reply_to: 'info.servicestmt@gmail.com',
    });

    if (resendError) {
      console.error('❌ Erreur Resend:', resendError);
      return NextResponse.json({ error: 'Erreur envoi email', details: resendError }, { status: 500 });
    }

    console.log('✅ Email envoyé avec succès! ID:', data?.id);

    return NextResponse.json({
      success: true,
      message: `Email envoyé avec succès. ${purchases.length} achat(s) traités.`,
      emailId: data?.id,
      purchaseCount: purchases.length,
    });
  } catch (error) {
    console.error('💥 Erreur générale:', error, error.details || '');
    return NextResponse.json(
      { error: error.message || 'Erreur serveur', details: error.details || error.message },
      { status: 500 }
    );
  }
}

// Export GET pour Vercel Cron Jobs
export async function GET() {
  console.log('📅 Cron job déclenché (GET)');
  return await sendDailyReport();
}

// Export POST pour appels manuels via bouton
export async function POST(request) {
  console.log('🔘 Appel manuel déclenché (POST)');
  return await sendDailyReport();
}
