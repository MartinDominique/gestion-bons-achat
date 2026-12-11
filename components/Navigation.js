/**
 * @file components/Navigation.js
 * @description Navigation principale de l'application.
 *              - Desktop: barre complète avec tous les modules
 *              - Tablette/Mobile: modules principaux (BA, BT, Clients) + menu "Plus"
 *              - Menu Plus (bottom sheet): Soumissions, Inventaire, Achat, Stats, Facturation, Paramètres
 *              - Aucun défilement horizontal: libellés courts de 1024 à 1699 px, complets à
 *                partir de 1700 px (avec « Se déconnecter » en texte), courriel dans l'infobulle
 *                du bouton; retour à la ligne en dernier recours. Mobile (< 640 px): logo et
 *                boutons compactés, « Se déconnecter » déplacé dans le menu « Plus ».
 * @version 2.7.0
 * @date 2026-12-11
 * @changelog
 *   2.7.0 - Pastille orange « À ajuster » sur l'onglet Inventaire (desktop + menu Plus; le bouton Plus
 *           additionne À commander + À ajuster), rafraîchie à l'événement 'items-to-adjust-changed'
 *   2.6.1 - Fix: à 1024 px, « Param. » tombait sur une 2e ligne depuis la v2.6.0 (logo plus large sans
 *           sa marge négative). De 1024 à 1279 px: logo, icônes, texte et marges resserrés pour que les 10 modules
 *           tiennent sur une ligne même avec les pastilles Notes et Achat. Noms complets à partir
 *           de 1800 px (au lieu de 1700: avec deux pastilles à 2 chiffres, ça débordait à 1700-1720 px)
 *   2.6.0 - Look « hexagones »: barre en verre fumé (semi-transparente + flou, filet clair en bas),
 *           logo entier avec coins arrondis (plus de marge négative qui le coupait à gauche)
 *   2.5.0 - Module « Panneaux » (Panneau virtuel: dispositions de panneaux de contrôle) + route protégée /panneaux
 *   2.4.0 - Fin du défilement horizontal causé par la barre desktop (10 modules + courriel +
 *           « Se déconnecter » ≈ 2000 px): libellés courts (1024-1699 px), complets (≥ 1700 px),
 *           texte plus petit, conteneur pleine largeur (plus de plafond 1280 px), flex-wrap de secours, courriel
 *           retiré de la barre (infobulle du bouton), « Se déconnecter » en icône sous 1700 px.
 *           Mobile (< 640 px): logo 56 px, boutons 44 px, voyant BD sans texte, « Se déconnecter »
 *           dans le menu « Plus » (la barre débordait et chevauchait le logo à 390 px)
 *   2.3.0 - Voyant d'état de la base de données (DbStatusBadge) à côté du logo
 *   2.2.0 - Pastille compteur « À commander » sur l'onglet Achat (desktop + menu Plus)
 *   2.1.0 - Ajout onglet Notes (1er) + badge notes urgentes + route /notes protégée
 *   2.0.0 - Navigation mobile Option A: menu "Plus" pour modules bureau
 *   1.0.0 - Version initiale
 */

'use client';

import { Package, FileText, LogOut, Users, Menu, X, ShoppingCart, Truck, Warehouse, Settings, BarChart3, Receipt, MoreHorizontal, StickyNote, LayoutGrid } from 'lucide-react';
import Link from 'next/link';
import Image from 'next/image';
import { usePathname, useRouter } from 'next/navigation';
import { createClient } from '../lib/supabase';
import { useEffect, useState } from 'react';
import InventoryManager from './InventoryManager.js';
import DbStatusBadge from './DbStatusBadge';
import ClientManager from './ClientManager';
import { countUrgent } from '../lib/utils/notes';

const pages = [
  { id: 'notes', name: 'Notes', shortName: "Notes", icon: StickyNote },
  { id: 'bons-achat', name: "Clients", shortName: "BA", icon: Package },
  { id: 'soumissions', name: 'Soumissions', shortName: "Soum.", icon: FileText },
  { id: 'inventaire', name: 'Inventaire', shortName: "Inv.", icon: Warehouse },
  { id: 'achat-materiels', name: 'Achat', shortName: "Achat", icon: ShoppingCart },
  { id: 'panneaux', name: 'Panneaux', shortName: "Pann.", icon: LayoutGrid },
  { id: 'bons-travail', name: 'Bons Travail', shortName: "BT", icon: FileText },
  { id: 'statistiques', name: 'Statistiques', shortName: "Stats", icon: BarChart3 },
  { id: 'facturation', name: 'Facturation', shortName: "Fact.", icon: Receipt },
];

// Pages principales visibles dans la barre mobile
const mobilePrimaryIds = ['notes', 'bons-achat', 'bons-travail'];
const mobilePages = pages.filter(p => mobilePrimaryIds.includes(p.id));
const plusMenuPages = [
  ...pages.filter(p => !mobilePrimaryIds.includes(p.id)),
  { id: 'parametres', name: 'Paramètres', shortName: "Param.", icon: Settings },
];

export default function Navigation() {
  const pathname = usePathname();
  const router = useRouter();
  const supabase = createClient();
  const [user, setUser] = useState(null);
  const [authLoading, setAuthLoading] = useState(true);
  const [showClientManager, setShowClientManager] = useState(false);
  const [showPlusMenu, setShowPlusMenu] = useState(false);
  const [urgentNotes, setUrgentNotes] = useState(0);
  const [orderCount, setOrderCount] = useState(0);
  const [adjustCount, setAdjustCount] = useState(0);

  // Compteur de notes urgentes (échéance 0-1 jour) pour le badge.
  // Rechargé à chaque changement de page pour refléter les complétions.
  useEffect(() => {
    let cancelled = false;
    if (!user) return;
    fetch('/api/notes?completed=false')
      .then((r) => r.json())
      .then((json) => {
        if (!cancelled && json.success) setUrgentNotes(countUrgent(json.data || []));
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [user, pathname]);

  // Compteur d'items « À commander » (liste de réapprovisionnement) pour la pastille.
  useEffect(() => {
    let cancelled = false;
    if (!user) return;
    fetch('/api/items-to-order?status=pending')
      .then((r) => r.json())
      .then((json) => {
        if (!cancelled && json.success) setOrderCount((json.data || []).length);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [user, pathname]);

  // Compteur d'articles « À ajuster » (quantités d'inventaire à corriger) pour la pastille
  // de l'onglet Inventaire. Rechargé à chaque page et dès qu'un bouton « À ajuster » est tapé
  // (événement 'items-to-adjust-changed', voir components/adjust-list/AddToAdjustButton.js).
  useEffect(() => {
    let cancelled = false;
    if (!user) return;
    const load = () => {
      fetch('/api/items-to-adjust?count=1')
        .then((r) => r.json())
        .then((json) => {
          if (!cancelled && json.success) setAdjustCount(json.count || 0);
        })
        .catch(() => {});
    };
    load();
    window.addEventListener('items-to-adjust-changed', load);
    return () => {
      cancelled = true;
      window.removeEventListener('items-to-adjust-changed', load);
    };
  }, [user, pathname]);

  // Vérifier si la page active est dans le menu Plus (pour highlight du bouton)
  const isPlusPageActive = plusMenuPages.some(p => pathname.startsWith('/' + p.id));

 // Routes où la navigation doit être CACHÉE complètement
const shouldHideNav = pathname.includes('/bons-travail/') && 
  (pathname.includes('/nouveau') || pathname.includes('/client') || pathname.includes('/modifier'));

  // Sauvegarder la dernière page visitée
  useEffect(() => {
    const currentPage = pages.find(page => pathname.startsWith('/' + page.id));
    
    if (currentPage) {
      localStorage.setItem('lastVisitedPage', currentPage.id);
      console.log('Page sauvegardée:', currentPage.id);
    }
  }, [pathname]);

  useEffect(() => {
    const checkAuth = async () => {
      try {
        const { data: { user }, error } = await supabase.auth.getUser();
        
        if (error) {
          console.error('Erreur auth:', error);
          setUser(null);
        } else {
          setUser(user);
        }

        const protectedRoutes = ['/notes', '/bons-', '/soumissions', '/bons-travail', '/inventaire', '/achat-materiels', '/statistiques', '/facturation', '/panneaux'];
        const isProtectedRoute = protectedRoutes.some(route => pathname.startsWith(route));
        
        if (isProtectedRoute && !user) {
          console.log('Accès non autorisé à:', pathname);
          router.push('/login');
        }
        
        // Rediriger vers la dernière page visitée si on est sur la racine
        if (user && pathname === '/') {
          const lastPage = localStorage.getItem('lastVisitedPage');
          if (lastPage) {
            console.log('Redirection vers la dernière page visitée:', lastPage);
            router.push('/' + lastPage);
          } else {
            router.push('/bons-achat');
          }
        }
        
      } catch (error) {
        console.error('Erreur lors de la vérification:', error);
        setUser(null);
        router.push('/login');
      } finally {
        setAuthLoading(false);
      }
    };

    checkAuth();

    const { data: { subscription } } = supabase.auth.onAuthStateChange((event, session) => {
      console.log('Auth event:', event);
      setUser(session?.user || null);
      
      if (event === 'SIGNED_OUT' || !session) {
        router.push('/login');
      }
    });

    return () => {
      subscription.unsubscribe();
    };
  }, [supabase.auth, pathname, router]);

  const handleSignOut = async () => {
    try {
      await supabase.auth.signOut();
      router.push('/login');
    } catch (error) {
      console.error('Erreur déconnexion:', error);
    }
  };

  if (authLoading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-gray-50 dark:bg-gray-950">
        <div className="text-center">
          <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-blue-600 mx-auto"></div>
          <p className="mt-4 text-gray-600 dark:text-gray-400">Vérification de l'authentification...</p>
        </div>
      </div>
    );
  }

  if (!user) {
    return null;
  }

  if (shouldHideNav) {
  return null;
}

return (
  <>
    {/* Navigation principale */}
    <nav className="sticky top-0 z-40 shadow-md dark:shadow-black/60 mb-6 print:shadow-none">
        {/* Verre fumé: calque séparé (pas sur <nav>) pour que le flou ne devienne jamais le
            repère des éléments « fixed »; filet clair en bas = arête des hexagones */}
        <div
          aria-hidden="true"
          className="absolute inset-0 -z-10 bg-white/80 dark:bg-black/60 backdrop-blur-md border-b border-gray-900/10 dark:border-white/15 print:hidden"
        />
        <div className="w-full px-3 sm:px-4">
          <div className="flex items-center justify-between min-h-[4rem] md:min-h-[5rem] gap-1">
            
            {/* Logo */}
            <div className="flex items-center flex-shrink-0">
              <div className="flex-shrink-0">
                <Image
                  src="/logo.png"
                  alt="Services TMT Logo"
                  width={315}
                  height={142}
                  className="w-14 h-auto sm:w-20 md:w-28 lg:w-16 xl:w-24 rounded-xl object-contain shadow ring-1 ring-black/10 dark:ring-white/20"
                  priority
                />
              </div>
              {/* Voyant base de données: vert OK / orange lente / rouge hors ligne */}
              <div className="ml-0.5 md:ml-3">
                <DbStatusBadge />
              </div>
            </div>

            {/* Navigation desktop (grand écran) */}
            {/* Libellés courts de lg à xl, complets à partir de 2xl; flex-wrap = filet de
                sécurité (2 lignes plutôt qu'un défilement horizontal de la page) */}
            <div className="hidden lg:flex lg:items-center lg:flex-wrap lg:justify-center gap-0 xl:gap-1 flex-1 min-w-0 mx-1 xl:mx-2">
              {pages.map(({ id, name, shortName, icon: Icon }) => {
                const active = pathname.startsWith('/' + id);
                return (
                  <Link
                    key={id}
                    href={`/${id}`}
                    title={name}
                    className={`relative flex items-center px-1 xl:px-2.5 min-[1800px]:px-3 py-2 rounded-lg text-[13px] xl:text-sm font-medium whitespace-nowrap transition-colors ${
                      active
                        ? 'bg-blue-100 dark:bg-blue-900/40 text-blue-700 dark:text-blue-300 border-2 border-blue-300 dark:border-blue-700'
                        : 'text-gray-600 dark:text-gray-300 hover:text-gray-900 dark:hover:text-white hover:bg-gray-100 dark:hover:bg-gray-800'
                    }`}
                  >
                    <Icon className="w-4 h-4 mr-1 xl:w-5 xl:h-5 xl:mr-1.5 flex-shrink-0" />
                    <span className="min-[1800px]:hidden">{shortName}</span>
                    <span className="hidden min-[1800px]:inline">{name}</span>
                    {id === 'notes' && urgentNotes > 0 && (
                      <span className="ml-1 xl:ml-2 inline-flex items-center justify-center min-w-[20px] h-5 px-1.5 rounded-full text-xs font-bold bg-red-600 text-white">
                        {urgentNotes}
                      </span>
                    )}
                    {id === 'achat-materiels' && orderCount > 0 && (
                      <span className="ml-1 xl:ml-2 inline-flex items-center justify-center min-w-[20px] h-5 px-1.5 rounded-full text-xs font-bold bg-orange-600 text-white">
                        {orderCount}
                      </span>
                    )}
                    {id === 'inventaire' && adjustCount > 0 && (
                      <span className="ml-1 xl:ml-2 inline-flex items-center justify-center min-w-[20px] h-5 px-1.5 rounded-full text-xs font-bold bg-orange-600 text-white" title={`${adjustCount} quantité(s) à ajuster`}>
                        {adjustCount}
                      </span>
                    )}
                  </Link>
                );
              })}

              <button
                onClick={() => setShowClientManager(true)}
                title="Gestion des Clients"
                className="flex items-center px-1 xl:px-2.5 min-[1800px]:px-3 py-2 rounded-lg text-[13px] xl:text-sm font-medium whitespace-nowrap text-green-600 dark:text-green-400 hover:text-green-900 dark:hover:text-green-300 hover:bg-green-100 dark:hover:bg-green-900/30 transition-colors"
              >
                <Users className="w-4 h-4 mr-1 xl:w-5 xl:h-5 xl:mr-1.5 flex-shrink-0" />
                <span className="min-[1800px]:hidden">Clients</span>
                <span className="hidden min-[1800px]:inline">Gestion Clients</span>
              </button>

              <Link
                href="/parametres"
                title="Paramètres"
                className={`flex items-center px-1 xl:px-2.5 min-[1800px]:px-3 py-2 rounded-lg text-[13px] xl:text-sm font-medium whitespace-nowrap transition-colors ${
                  pathname.startsWith('/parametres')
                    ? 'bg-blue-100 dark:bg-blue-900/40 text-blue-700 dark:text-blue-300 border-2 border-blue-300 dark:border-blue-700'
                    : 'text-gray-600 dark:text-gray-300 hover:text-gray-900 dark:hover:text-white hover:bg-gray-100 dark:hover:bg-gray-800'
                }`}
              >
                <Settings className="w-4 h-4 mr-1 xl:w-5 xl:h-5 xl:mr-1.5 flex-shrink-0" />
                <span className="min-[1800px]:hidden">Param.</span>
                <span className="hidden min-[1800px]:inline">Paramètres</span>
              </Link>
            </div>

            {/* Navigation tablette ET mobile (modules principaux + menu Plus) */}
            <div className="flex lg:hidden flex-1 min-w-0 items-center justify-center gap-0.5 sm:gap-2 mx-1 sm:mx-2">
              {mobilePages.map(({ id, name, shortName, icon: Icon }) => {
                const active = pathname.startsWith('/' + id);
                return (
                  <Link
                    key={id}
                    href={`/${id}`}
                    className={`relative flex flex-col items-center px-1 sm:px-4 py-2 rounded-lg font-medium transition-colors min-w-[44px] sm:min-w-[72px] flex-shrink-0 ${
                      active
                        ? 'bg-blue-100 dark:bg-blue-900/40 text-blue-700 dark:text-blue-300 border-2 border-blue-300 dark:border-blue-700'
                        : 'text-gray-600 dark:text-gray-300 hover:text-gray-900 dark:hover:text-white hover:bg-gray-100 dark:hover:bg-gray-800'
                    }`}
                    title={name}
                  >
                    <Icon className="w-5 h-5 sm:w-6 sm:h-6 mb-1" />
                    <span className="text-[10px] sm:text-xs leading-tight text-center">{shortName}</span>
                    {id === 'notes' && urgentNotes > 0 && (
                      <span className="absolute top-0.5 right-1 inline-flex items-center justify-center min-w-[18px] h-[18px] px-1 rounded-full text-[10px] font-bold bg-red-600 text-white">
                        {urgentNotes}
                      </span>
                    )}
                  </Link>
                );
              })}

              <button
                onClick={() => setShowClientManager(true)}
                className="flex flex-col items-center px-1 sm:px-4 py-2 rounded-lg font-medium text-green-600 dark:text-green-400 hover:text-green-900 dark:hover:text-green-300 hover:bg-green-100 dark:hover:bg-green-900/30 transition-colors min-w-[44px] sm:min-w-[72px] flex-shrink-0"
                title="Gestion des Clients"
              >
                <Users className="w-5 h-5 sm:w-6 sm:h-6 mb-1" />
                <span className="text-[10px] sm:text-xs leading-tight text-center">Clients</span>
              </button>

              {/* Bouton Plus - ouvre le menu avec les modules bureau */}
              <button
                onClick={() => setShowPlusMenu(true)}
                className={`flex flex-col items-center px-1 sm:px-4 py-2 rounded-lg font-medium transition-colors min-w-[44px] sm:min-w-[72px] flex-shrink-0 relative ${
                  isPlusPageActive
                    ? 'bg-blue-100 dark:bg-blue-900/40 text-blue-700 dark:text-blue-300 border-2 border-blue-300 dark:border-blue-700'
                    : 'text-gray-600 dark:text-gray-300 hover:text-gray-900 dark:hover:text-white hover:bg-gray-100 dark:hover:bg-gray-800'
                }`}
                title="Plus de modules"
              >
                <MoreHorizontal className="w-5 h-5 sm:w-6 sm:h-6 mb-1" />
                <span className="text-[10px] sm:text-xs leading-tight text-center">Plus</span>
                {orderCount + adjustCount > 0 && (
                  <span className="absolute top-0.5 right-1 inline-flex items-center justify-center min-w-[18px] h-[18px] px-1 rounded-full text-[10px] font-bold bg-orange-600 text-white">
                    {orderCount + adjustCount}
                  </span>
                )}
              </button>
            </div>

            {/* Actions à droite */}
            <div className="flex items-center space-x-2 flex-shrink-0">
              {/* Info utilisateur desktop */}
              {user && (
                <div className="hidden sm:flex items-center min-w-0">
                  {/* Courriel retiré de la barre (dans l'infobulle): il faisait déborder la page */}
                  <button
                    onClick={handleSignOut}
                    title={`Se déconnecter (${user.email})`}
                    className="flex items-center min-w-[44px] min-h-[44px] justify-center text-red-600 hover:text-red-800 transition-colors p-2 whitespace-nowrap"
                  >
                    <LogOut className="w-5 h-5 min-[1800px]:w-4 min-[1800px]:h-4 min-[1800px]:mr-1" />
                    <span className="hidden min-[1800px]:block text-sm">Se déconnecter</span>
                  </button>
                </div>
              )}
              {/* Mobile (< 640 px): « Se déconnecter » est dans le menu « Plus » (place limitée) */}
            </div>
          </div>
        </div>
      </nav>

      {/* Modal ClientManager */}
      {showClientManager && (
        <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50 p-4">
          <div className="bg-white dark:bg-gray-900 rounded-lg w-full max-w-6xl max-h-[90vh] overflow-hidden">
            <ClientManager onClose={() => setShowClientManager(false)} />
          </div>
        </div>
      )}

      {/* Menu Plus - Bottom sheet mobile/tablette */}
      {showPlusMenu && (
        <div className="lg:hidden fixed inset-0 z-50" onClick={() => setShowPlusMenu(false)}>
          {/* Backdrop */}
          <div className="absolute inset-0 bg-black/40" />
          {/* Bottom sheet */}
          <div
            className="absolute bottom-0 left-0 right-0 bg-white dark:bg-gray-900 rounded-t-2xl shadow-2xl animate-slide-up"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Poignée */}
            <div className="flex justify-center pt-3 pb-2">
              <div className="w-10 h-1.5 bg-gray-300 dark:bg-gray-600 rounded-full" />
            </div>
            {/* Titre */}
            <div className="px-5 pb-3 flex items-center justify-between">
              <span className="text-sm font-semibold text-gray-700 dark:text-gray-300">Modules</span>
              <button
                onClick={() => setShowPlusMenu(false)}
                className="p-1.5 rounded-lg hover:bg-gray-100 dark:hover:bg-gray-800 transition-colors text-gray-500 dark:text-gray-400"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            {/* Grille de modules */}
            <div className="grid grid-cols-3 gap-2 px-4 pb-8">
              {plusMenuPages.map(({ id, name, icon: Icon }) => {
                const active = pathname.startsWith('/' + id);
                return (
                  <Link
                    key={id}
                    href={`/${id}`}
                    onClick={() => setShowPlusMenu(false)}
                    className={`relative flex flex-col items-center p-3 rounded-xl transition-colors ${
                      active
                        ? 'bg-blue-100 dark:bg-blue-900/40 text-blue-700 dark:text-blue-300'
                        : 'text-gray-600 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-800'
                    }`}
                  >
                    <Icon className="w-7 h-7 mb-2" />
                    <span className="text-xs text-center font-medium">{name}</span>
                    {id === 'achat-materiels' && orderCount > 0 && (
                      <span className="absolute top-1 right-2 inline-flex items-center justify-center min-w-[20px] h-5 px-1.5 rounded-full text-xs font-bold bg-orange-600 text-white">
                        {orderCount}
                      </span>
                    )}
                    {id === 'inventaire' && adjustCount > 0 && (
                      <span className="absolute top-1 right-2 inline-flex items-center justify-center min-w-[20px] h-5 px-1.5 rounded-full text-xs font-bold bg-orange-600 text-white">
                        {adjustCount}
                      </span>
                    )}
                  </Link>
                );
              })}
            </div>
            {/* Déconnexion (seule porte de sortie sur cellulaire, où la barre n'a plus de bouton) */}
            <div className="px-4 pb-6 -mt-4 border-t border-gray-200 dark:border-gray-700 pt-3">
              <button
                onClick={() => { setShowPlusMenu(false); handleSignOut(); }}
                className="w-full min-h-[44px] flex items-center justify-center gap-2 rounded-xl text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-900/20 font-medium transition-colors"
              >
                <LogOut className="w-5 h-5" />
                Se déconnecter
                {user?.email && <span className="text-xs text-gray-500 dark:text-gray-400 font-normal truncate">({user.email})</span>}
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
