/**
 * @file components/settings/InfoPanel.js
 * @description Paramètres → onglet « Infos »: manuel d'administration de l'application
 *              (aide-mémoire pour Martin et l'adjointe, sans rien de technique à retenir).
 *              - Utilisateurs: ajouter un compte, retirer un accès, mot de passe oublié
 *                (tout se fait dans le Dashboard Supabase, l'inscription depuis l'app est fermée)
 *              - Sécurité: ce qui est en place et ce qu'il ne faut jamais réactiver
 *              - Sauvegarde et restauration (renvoi à l'onglet Général)
 *              - Voyant BD et dépannage des erreurs courantes
 *              - Liens utiles (Dashboard Supabase, Vercel, GitHub) et où est la documentation
 *              Texte seulement: aucun appel à la base, aucune donnée sensible (jamais de clé ni de secret).
 * @version 1.1.0
 * @date 2026-12-18
 * @changelog
 *   1.1.0 - Section « Courriels aux clients »: ce que veulent dire Envoyé / Accepté / Livré / Rejeté, quoi faire
 *            après un rejet (adresse, liste Suppressions de Resend, renvoyer), et comment brancher le webhook
 *            Resend (Dashboard Resend + variable RESEND_WEBHOOK_SECRET dans Vercel)
 *   1.0.0 - Version initiale (demande de Martin: « comment ajouter un utilisateur », pour plus tard)
 */
'use client';

import React from 'react';
import {
  Users, UserPlus, UserMinus, KeyRound, ShieldCheck, Database, Activity,
  LifeBuoy, ExternalLink, BookOpen, AlertTriangle, Info, Mail,
} from 'lucide-react';

const SUPABASE_DASHBOARD = 'https://supabase.com/dashboard/project/mhfqzojqrsqwfisdbhnc';
const SUPABASE_USERS = `${SUPABASE_DASHBOARD}/auth/users`;
const VERCEL_DASHBOARD = 'https://vercel.com/dashboard';
const GITHUB_REPO = 'https://github.com/MartinDominique/gestion-bons-achat';
const RESEND_DASHBOARD = 'https://resend.com/emails';
const RESEND_WEBHOOKS = 'https://resend.com/webhooks';
const RESEND_SUPPRESSIONS = 'https://resend.com/suppressions';
const WEBHOOK_URL = 'https://gestion-bons-achat.vercel.app/api/webhooks/resend';

const SECTIONS = [
  { id: 'utilisateurs', label: 'Utilisateurs', icon: Users },
  { id: 'securite', label: 'Sécurité', icon: ShieldCheck },
  { id: 'sauvegarde', label: 'Sauvegarde', icon: Database },
  { id: 'depannage', label: 'Voyant BD & dépannage', icon: Activity },
  { id: 'courriels', label: 'Courriels aux clients', icon: Mail },
  { id: 'liens', label: 'Liens & documentation', icon: BookOpen },
];

function Card({ id, icon: Icon, title, children }) {
  return (
    <section
      id={id}
      className="bg-white dark:bg-gray-800 rounded-xl shadow-lg border border-gray-200 dark:border-gray-700 p-6 scroll-mt-24"
    >
      <h2 className="text-lg font-semibold text-gray-800 dark:text-gray-200 mb-4 flex items-center gap-2">
        <Icon className="w-5 h-5 text-blue-600 dark:text-blue-400" />
        {title}
      </h2>
      {children}
    </section>
  );
}

function Steps({ items }) {
  return (
    <ol className="space-y-3 text-sm text-gray-700 dark:text-gray-300">
      {items.map((item, i) => (
        <li key={i} className="flex gap-3">
          <span className="flex-shrink-0 w-6 h-6 rounded-full bg-blue-100 dark:bg-blue-900/50 text-blue-700 dark:text-blue-300 font-semibold flex items-center justify-center text-xs">
            {i + 1}
          </span>
          <span>{item}</span>
        </li>
      ))}
    </ol>
  );
}

function SubTitle({ icon: Icon, children }) {
  return (
    <h3 className="text-sm font-semibold text-gray-700 dark:text-gray-300 mb-3 flex items-center gap-2">
      {Icon && <Icon className="w-4 h-4 text-gray-500 dark:text-gray-400" />}
      {children}
    </h3>
  );
}

function Note({ tone = 'info', children }) {
  const styles = tone === 'warn'
    ? 'bg-amber-50 dark:bg-amber-900/20 border-amber-200 dark:border-amber-800 text-amber-800 dark:text-amber-300'
    : 'bg-blue-50 dark:bg-blue-900/20 border-blue-200 dark:border-blue-800 text-gray-700 dark:text-gray-300';
  const Icon = tone === 'warn' ? AlertTriangle : Info;
  const iconColor = tone === 'warn' ? 'text-amber-600 dark:text-amber-400' : 'text-blue-600 dark:text-blue-400';
  return (
    <div className={`border rounded-lg p-4 flex items-start gap-3 text-sm ${styles}`}>
      <Icon className={`w-5 h-5 flex-shrink-0 mt-0.5 ${iconColor}`} />
      <div>{children}</div>
    </div>
  );
}

function ExtLink({ href, children }) {
  return (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      className="inline-flex items-center gap-1 text-blue-700 dark:text-blue-300 hover:underline font-medium"
    >
      {children}
      <ExternalLink className="w-3.5 h-3.5" />
    </a>
  );
}

function Path({ children }) {
  return <code className="px-1 rounded bg-gray-100 dark:bg-gray-700 text-gray-900 dark:text-gray-100">{children}</code>;
}

export default function InfoPanel() {
  return (
    <div className="space-y-6">
      {/* Sommaire */}
      <nav
        aria-label="Sommaire"
        className="bg-white dark:bg-gray-800 rounded-xl shadow-lg border border-gray-200 dark:border-gray-700 p-4"
      >
        <p className="text-xs uppercase tracking-wide text-gray-500 dark:text-gray-400 mb-2">
          Manuel d&apos;administration
        </p>
        <div className="flex flex-wrap gap-2">
          {SECTIONS.map(({ id, label, icon: Icon }) => (
            <a
              key={id}
              href={`#${id}`}
              className="inline-flex items-center gap-2 min-h-[44px] px-3 rounded-lg bg-gray-100 dark:bg-gray-700 text-gray-800 dark:text-gray-200 text-sm hover:bg-gray-200 dark:hover:bg-gray-600"
            >
              <Icon className="w-4 h-4" />
              {label}
            </a>
          ))}
        </div>
      </nav>

      {/* ======== UTILISATEURS ======== */}
      <Card id="utilisateurs" icon={Users} title="Utilisateurs (comptes de connexion)">
        <Note>
          L&apos;inscription depuis l&apos;application est <strong>fermée</strong> depuis l&apos;audit de sécurité
          du 18 déc. 2026: personne ne peut se créer un compte depuis la page de connexion. Les comptes
          se gèrent dans le <strong>Dashboard Supabase</strong> (le service qui héberge la base de données).
          Tous les utilisateurs voient les <strong>mêmes données</strong>: il n&apos;y a pas encore de permissions
          par personne.
        </Note>

        <div className="mt-6">
          <SubTitle icon={UserPlus}>Ajouter un utilisateur (ex.: l&apos;adjointe)</SubTitle>
          <Steps items={[
            <>Ouvrez <ExtLink href={SUPABASE_USERS}>Supabase → Authentication → Users</ExtLink> et
              connectez-vous avec le compte Supabase de l&apos;entreprise (il demande un code à 6 chiffres).</>,
            <>Cliquez sur <strong>« Add user »</strong> (en haut à droite), puis <strong>« Create new user »</strong>.</>,
            <>Entrez le <strong>courriel</strong> de la personne et un <strong>mot de passe</strong> temporaire
              (12 caractères ou plus, avec chiffres et symboles). Cochez <strong>« Auto Confirm User »</strong>
              pour qu&apos;elle n&apos;ait pas à confirmer son courriel.</>,
            <>Cliquez sur <strong>« Create user »</strong>. Le compte est actif tout de suite.</>,
            <>Donnez à la personne l&apos;adresse de l&apos;application et son mot de passe <strong>de vive voix</strong>
              (jamais par courriel ni texto), puis demandez-lui de le changer si elle le souhaite
              (voir « Mot de passe oublié » ci-dessous).</>,
          ]} />
        </div>

        <div className="mt-6">
          <SubTitle icon={UserMinus}>Retirer un accès (départ d&apos;un employé)</SubTitle>
          <Steps items={[
            <>Dans <ExtLink href={SUPABASE_USERS}>Authentication → Users</ExtLink>, repérez la personne
              par son courriel.</>,
            <>Ouvrez le menu « ⋯ » au bout de la ligne, puis <strong>« Delete user »</strong> (ou
              <strong> « Ban user »</strong> pour bloquer sans supprimer).</>,
            <>Confirmez. La personne est déconnectée de tous ses appareils au plus tard dans l&apos;heure
              qui suit, et ne peut plus se reconnecter.</>,
          ]} />
          <div className="mt-3">
            <Note tone="warn">
              Les BT, BL et factures créés par cette personne restent dans l&apos;application: supprimer un
              compte n&apos;efface aucune donnée de travail.
            </Note>
          </div>
        </div>

        <div className="mt-6">
          <SubTitle icon={KeyRound}>Mot de passe oublié ou à changer</SubTitle>
          <Steps items={[
            <>Dans <ExtLink href={SUPABASE_USERS}>Authentication → Users</ExtLink>, ouvrez le menu « ⋯ »
              de la personne.</>,
            <>Choisissez <strong>« Send password recovery »</strong>: elle reçoit un courriel avec un lien
              pour choisir un nouveau mot de passe. Ou choisissez <strong>« Reset password »</strong> pour
              lui en donner un vous-même, de vive voix.</>,
            <>Si elle ne reçoit rien: vérifier ses pourriels, puis utiliser « Reset password ».</>,
          ]} />
        </div>
      </Card>

      {/* ======== SÉCURITÉ ======== */}
      <Card id="securite" icon={ShieldCheck} title="Sécurité: ce qui est en place">
        <ul className="space-y-2 text-sm text-gray-700 dark:text-gray-300 list-disc pl-5">
          <li><strong>Connecté = tout, non connecté = rien.</strong> Sans session valide, chaque page renvoie à
            la connexion et chaque appel de données est refusé. La base elle-même refuse le rôle « anonyme ».</li>
          <li><strong>Liens de signature client</strong> (BT et BL): chaque lien porte un jeton aléatoire unique.
            Un ancien lien sans jeton ne donne plus rien.</li>
          <li><strong>Fichiers</strong> (PDF de factures, pièces jointes des soumissions et des BA, photos):
            dossiers privés, ouverts par des liens temporaires d&apos;une heure.</li>
          <li><strong>Inscription fermée</strong>, code à 6 chiffres sur le compte Supabase de l&apos;entreprise,
            secrets masqués dans Vercel, base de données à jour.</li>
          <li>Rapport complet: <Path>docs/SECURITE_AUDIT_2026-12-18.md</Path> dans le dépôt GitHub.</li>
        </ul>
        <div className="mt-4">
          <Note tone="warn">
            <p className="font-medium mb-1">À ne jamais faire</p>
            <ul className="list-disc pl-5 space-y-1">
              <li>Réactiver « Allow new users to sign up » dans Supabase (Authentication → Sign In / Providers).</li>
              <li>Rendre un dossier de fichiers (bucket Storage) « public ».</li>
              <li>Partager une clé, un mot de passe ou un lien de signature par courriel non sollicité.</li>
              <li>Donner le mot de passe du compte Supabase à qui que ce soit: il donne accès à <strong>toute</strong> la base.</li>
            </ul>
          </Note>
        </div>
      </Card>

      {/* ======== SAUVEGARDE ======== */}
      <Card id="sauvegarde" icon={Database} title="Sauvegarde et restauration">
        <p className="text-sm text-gray-700 dark:text-gray-300">
          Chaque jour vers 15 h (heure du Québec), un courriel <strong>« 💾 Backup Services TMT »</strong> arrive
          dans la boîte <strong>servicestmt@gmail.com</strong> avec toute la base en pièce jointe. Un courriel
          dont le sujet contient <strong>« ⚠️ INCOMPLET »</strong>, ou un courriel d&apos;échec de GitHub, veut
          dire qu&apos;une table n&apos;a pas pu être lue: vérifier le voyant BD, puis réessayer le lendemain ou
          demander de l&apos;aide.
        </p>
        <p className="text-sm text-gray-700 dark:text-gray-300 mt-3">
          La procédure de restauration pas à pas est dans l&apos;onglet <strong>Général</strong>, section
          « Sauvegarde &amp; Restauration ». Les pièces jointes des anciens BA (PDF enregistrés avant 2026)
          ne sont pas dans la sauvegarde quotidienne.
        </p>
      </Card>

      {/* ======== VOYANT BD & DÉPANNAGE ======== */}
      <Card id="depannage" icon={Activity} title="Voyant BD et dépannage">
        <SubTitle>Le petit rond dans la barre de navigation</SubTitle>
        <ul className="space-y-2 text-sm text-gray-700 dark:text-gray-300">
          <li className="flex items-start gap-3">
            <span className="mt-1 w-3 h-3 rounded-full bg-green-500 flex-shrink-0" />
            <span><strong>Vert</strong>: la base répond normalement.</span>
          </li>
          <li className="flex items-start gap-3">
            <span className="mt-1 w-3 h-3 rounded-full bg-orange-500 flex-shrink-0" />
            <span><strong>Orange</strong>: la base est lente. Attendre avant d&apos;enregistrer un paiement ou
              d&apos;envoyer une facture, sinon on risque un doublon.</span>
          </li>
          <li className="flex items-start gap-3">
            <span className="mt-1 w-3 h-3 rounded-full bg-red-500 flex-shrink-0" />
            <span><strong>Rouge</strong>: la base ne répond pas. Attendre qu&apos;il redevienne vert (souvent
              quelques minutes), puis « Actualiser ». Un tap sur le voyant revérifie tout de suite.</span>
          </li>
        </ul>

        <div className="mt-6">
          <SubTitle icon={LifeBuoy}>Erreurs courantes</SubTitle>
          <dl className="space-y-3 text-sm text-gray-700 dark:text-gray-300">
            <div>
              <dt className="font-medium text-gray-900 dark:text-gray-100">La page revient toujours à la connexion</dt>
              <dd>La session est expirée. Se reconnecter. Si ça persiste sur la tablette, fermer complètement
                l&apos;onglet du navigateur et rouvrir l&apos;application.</dd>
            </div>
            <div>
              <dt className="font-medium text-gray-900 dark:text-gray-100">« La base de données n&apos;a pas répondu… » (bandeau rouge)</dt>
              <dd>Regarder le voyant BD. S&apos;il est vert et que l&apos;erreur persiste après « Actualiser », c&apos;est
                un problème de l&apos;application: noter l&apos;heure et la page, et demander de l&apos;aide.</dd>
            </div>
            <div>
              <dt className="font-medium text-gray-900 dark:text-gray-100">Le client dit que son lien de signature ne fonctionne pas</dt>
              <dd>Rouvrir le BT ou le BL dans l&apos;application et renvoyer le lien depuis le formulaire: le
                nouveau lien contient le jeton de sécurité.</dd>
            </div>
            <div>
              <dt className="font-medium text-gray-900 dark:text-gray-100">Un courriel (BT, BL, facture) n&apos;est pas parti</dt>
              <dd>Vérifier le statut du document dans la liste avant de renvoyer. Si le document est marqué
                « envoyé », le client l&apos;a reçu même si l&apos;écran a affiché une erreur.</dd>
            </div>
            <div>
              <dt className="font-medium text-gray-900 dark:text-gray-100">Les quantités d&apos;inventaire sont fausses</dt>
              <dd>Noter l&apos;article avec le bouton « À ajuster » (balance), puis corriger en lot dans Inventaire →
                onglet « À Ajuster ».</dd>
            </div>
          </dl>
        </div>
      </Card>

      {/* ======== LIENS & DOCUMENTATION ======== */}
      <Card id="courriels" icon={Mail} title="Courriels aux clients: est-ce que le client l'a reçu?">
        <p className="text-sm text-gray-700 dark:text-gray-300 mb-3">
          Les factures, états de compte, BT, BL et confirmations de commande (BCC) partent par Resend. Depuis le
          2026-12-22, chaque envoi est noté dans un journal et son sort est affiché à côté du document
          (liste des BT/BL, onglet Factures, historique de l&apos;état de compte, fenêtre BCC).
        </p>
        <SubTitle>Ce que veulent dire les pastilles</SubTitle>
        <ul className="space-y-2 text-sm text-gray-700 dark:text-gray-300">
          <li className="flex items-start gap-3">
            <span className="mt-1 w-3 h-3 rounded-full bg-gray-400 flex-shrink-0" />
            <span><strong>Envoyé</strong>: remis à Resend. Rien ne dit encore que le serveur du client l&apos;a pris.</span>
          </li>
          <li className="flex items-start gap-3">
            <span className="mt-1 w-3 h-3 rounded-full bg-blue-500 flex-shrink-0" />
            <span><strong>Accepté par le serveur du destinataire</strong>: le serveur du client a dit oui. Certains
              serveurs (Microsoft 365, Google Workspace) acceptent d&apos;abord, puis rejettent quelques secondes ou
              minutes plus tard. L&apos;écran surveille donc encore 3 minutes après un envoi.</span>
          </li>
          <li className="flex items-start gap-3">
            <span className="mt-1 w-3 h-3 rounded-full bg-green-500 flex-shrink-0" />
            <span><strong>Livré</strong>: accepté et aucun rejet signalé.</span>
          </li>
          <li className="flex items-start gap-3">
            <span className="mt-1 w-3 h-3 rounded-full bg-red-500 flex-shrink-0" />
            <span><strong>Rejeté</strong> (avec la raison): le client ne l&apos;a <strong>pas</strong> reçu. Un courriel
              d&apos;alerte arrive au bureau. Un rejet n&apos;est jamais effacé par un « livré » qui arriverait après coup.</span>
          </li>
        </ul>
        <SubTitle>Quoi faire après un rejet</SubTitle>
        <Steps items={[
          <>Lire la raison affichée (ex. « 550 5.7.1 … rejected by organization policy » = le serveur du client refuse
            notre courriel; « address does not exist » = mauvaise adresse). Au besoin, demander au client une autre adresse.</>,
          <>Corriger l&apos;adresse dans la fiche client (Clients → Modifier).</>,
          <>Si le rejet est <strong>dur</strong> (adresse inexistante, politique de l&apos;organisation), Resend a sûrement mis
            l&apos;adresse dans sa liste <ExtLink href={RESEND_SUPPRESSIONS}>Suppressions</ExtLink>. <strong>La retirer avant de
            renvoyer</strong>, sinon le renvoi rebondit tout de suite sans jamais partir vers le client.</>,
          <>Renvoyer: bouton rouge « Renvoyer » dans la liste des BT/BL, « Renvoyer » dans l&apos;onglet Factures,
            « Envoyer le relevé… » dans l&apos;état de compte, « Renvoyer » dans la fenêtre BCC. La surveillance de 3 minutes repart.</>,
        ]} />
        <SubTitle>Brancher le webhook Resend (une fois, pour les rejets tardifs)</SubTitle>
        <p className="text-sm text-gray-700 dark:text-gray-300 mb-2">
          Sans webhook, l&apos;app interroge Resend elle-même pendant les 3 minutes qui suivent un envoi (et à chaque
          ouverture d&apos;une liste). Avec le webhook, Resend prévient l&apos;app dès qu&apos;un courriel est livré ou
          rejeté, même des heures plus tard, et le bureau reçoit l&apos;alerte sans que personne ait l&apos;écran ouvert.
        </p>
        <Steps items={[
          <>Dans <ExtLink href={RESEND_WEBHOOKS}>Resend → Webhooks</ExtLink>, « Add Webhook ». URL:
            <code className="ml-1 px-1 rounded bg-gray-100 dark:bg-gray-700 text-xs break-all">{WEBHOOK_URL}</code></>,
          <>Cocher les événements <strong>email.sent, email.delivered, email.delivery_delayed, email.bounced,
            email.complained, email.failed</strong>, puis enregistrer. Resend affiche un « Signing secret » qui commence
            par <code className="px-1 rounded bg-gray-100 dark:bg-gray-700 text-xs">whsec_</code>: le copier.</>,
          <>Dans <ExtLink href={VERCEL_DASHBOARD}>Vercel</ExtLink> → projet → Settings → Environment Variables, ajouter
            <code className="mx-1 px-1 rounded bg-gray-100 dark:bg-gray-700 text-xs">RESEND_WEBHOOK_SECRET</code>
            avec cette valeur, type <strong>Sensitive</strong>, puis redéployer (Deployments → ⋯ → Redeploy).</>,
          <>Vérifier: dans Resend → Webhooks → le webhook → « Send test event », la réponse doit être 200. Tant que la
            variable manque, l&apos;app répond 503 et ignore les appels (aucun risque).</>,
        ]} />
        <Note tone="info">
          Le journal des envois (table <code>email_sends</code>) est dans la sauvegarde quotidienne. Il ne contient
          que les adresses et le sort du courriel, jamais le contenu ni le PDF. Les envois faits avant le 2026-12-22
          n&apos;ont pas de pastille.
        </Note>
      </Card>

      <Card id="liens" icon={BookOpen} title="Liens utiles et documentation">
        <ul className="space-y-3 text-sm text-gray-700 dark:text-gray-300">
          <li>
            <ExtLink href={SUPABASE_DASHBOARD}>Dashboard Supabase</ExtLink>
            <span className="block text-gray-600 dark:text-gray-400">Base de données, utilisateurs, fichiers, journaux. Compte protégé par code à 6 chiffres.</span>
          </li>
          <li>
            <ExtLink href={VERCEL_DASHBOARD}>Dashboard Vercel</ExtLink>
            <span className="block text-gray-600 dark:text-gray-400">Hébergement de l&apos;application, déploiements, variables (secrets), rapports automatiques (crons).</span>
          </li>
          <li>
            <ExtLink href={RESEND_DASHBOARD}>Dashboard Resend</ExtLink>
            <span className="block text-gray-600 dark:text-gray-400">Courriels envoyés (sort de chacun, raison d&apos;un rejet), webhooks, liste Suppressions.</span>
          </li>
          <li>
            <ExtLink href={GITHUB_REPO}>Dépôt GitHub</ExtLink>
            <span className="block text-gray-600 dark:text-gray-400">Code source, historique des changements, sauvegarde quotidienne (onglet Actions).</span>
          </li>
        </ul>

        <div className="mt-6">
          <SubTitle>Documentation technique (dans le dépôt GitHub)</SubTitle>
          <ul className="space-y-2 text-sm text-gray-700 dark:text-gray-300 list-disc pl-5">
            <li><Path>CLAUDE.md</Path>: guide complet de l&apos;application (modules, règles, base de données, historique des
              fonctionnalités). C&apos;est le document à montrer à un développeur ou à un assistant IA.</li>
            <li><Path>RECOMMANDATIONS.md</Path>: plan d&apos;action et détail de chaque fonctionnalité livrée.</li>
            <li><Path>docs/SECURITE_AUDIT_2026-12-18.md</Path>: rapport de l&apos;audit de sécurité et état des lieux.</li>
            <li><Path>supabase/migrations/</Path>: toutes les modifications de la base de données, datées.</li>
          </ul>
        </div>

        <p className="text-xs text-gray-500 dark:text-gray-400 mt-6">
          Services TMT Inc. · 3195 42e Rue Nord, Saint-Georges (Québec) G5Z 0V9 · (418) 225-3875 · info.servicestmt@gmail.com
        </p>
      </Card>
    </div>
  );
}
