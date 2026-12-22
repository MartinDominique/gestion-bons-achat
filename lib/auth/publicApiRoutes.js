/**
 * @file lib/auth/publicApiRoutes.js
 * @description Liste UNIQUE des routes API accessibles sans session (partagée par middleware.js).
 *              Tout ce qui n'est pas ici exige un utilisateur connecté (ou le secret cron).
 *              - /api/health: voyant BD de la navigation (ne renvoie qu'un état)
 *              - Pages de signature client BT/BL: lecture (public), signature (complete-signature) et
 *                envoi (send-email). Ces routes vérifient ELLES-MÊMES le jeton `?k=` du lien
 *                (lib/auth/server.js → authorizeDocumentAccess) ou la session.
 *              - /api/webhooks/resend: appelé par Resend (suivi de livraison des courriels); la route
 *                vérifie ELLE-MÊME la signature Svix (RESEND_WEBHOOK_SECRET), lib/utils/svixSignature.js.
 *              Fichier sans dépendance Node: il est importé par le middleware (runtime Edge).
 * @version 1.1.0
 * @date 2026-12-22
 * @changelog
 *   1.1.0 - Webhook Resend (/api/webhooks/resend) public, protégé par sa signature
 *   1.0.0 - Version initiale (audit sécurité)
 */

const PUBLIC_API_PATTERNS = [
  /^\/api\/health\/?$/,
  /^\/api\/work-orders\/\d+\/(public|complete-signature|send-email)\/?$/,
  /^\/api\/delivery-notes\/\d+\/(public|complete-signature|send-email)\/?$/,
  /^\/api\/webhooks\/resend\/?$/,
];

/** Pages servies sans session (la page de connexion et les pages de signature client). */
const PUBLIC_PAGE_PATTERNS = [
  /^\/login\/?$/,
  /^\/bons-travail\/\d+\/client\/?$/,
  /^\/bons-travail\/bl\/\d+\/client\/?$/,
];

export function isPublicApiPath(pathname) {
  return PUBLIC_API_PATTERNS.some((re) => re.test(pathname));
}

export function isPublicPagePath(pathname) {
  return PUBLIC_PAGE_PATTERNS.some((re) => re.test(pathname));
}

/** Vrai si la requête porte `Authorization: Bearer <CRON_SECRET>` (Vercel Cron, workflow GitHub du backup, admin). */
export function hasCronSecret(request) {
  const secret = process.env.CRON_SECRET;
  if (!secret) return false;
  const header = request.headers.get('authorization') || '';
  return header === `Bearer ${secret}`;
}
