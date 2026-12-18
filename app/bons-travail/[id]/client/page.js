/**
 * @file app/bons-travail/[id]/client/page.js
 * @description Page publique de présentation du BT au client pour signature
 *              - Charge les données depuis l'API publique (pas d'auth requise)
 *              - Cache-busting pour toujours obtenir les données les plus récentes
 * @version 1.2.0
 * @date 2026-12-18
 * @changelog
 *   1.2.0 - Sécurité: jeton `?k=` du lien transmis à /api/work-orders/[id]/public
 *   1.1.1 - Mode sombre: messages Chargement / non trouvé
 *   1.1.0 - Fix: ajout cache-busting (timestamp) et cache:'no-store' au fetch
 *           Corrige le bug où la vue client affichait des données obsolètes
 *   1.0.0 - Version initiale
 */

'use client';

import { useState, useEffect } from 'react';
import { useParams } from 'next/navigation';
import WorkOrderClientView from '../../../../components/work-orders/WorkOrderClientView';
import { Loader2 } from 'lucide-react';

export default function ClientViewPage() {
  const params = useParams();
  const [workOrder, setWorkOrder] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  useEffect(() => {
    loadWorkOrder();
  }, [params.id]);

  const loadWorkOrder = async () => {
    try {
      setLoading(true);
      setError(null);
      
      // Utiliser la route publique qui ne nécessite pas d'auth
      // ⚠️ CRITIQUE: cache-busting + no-store pour toujours obtenir les données fraîches
      // Jeton du lien de signature (?k=): exigé par la route publique depuis l'audit sécurité
      const k = new URLSearchParams(window.location.search).get('k');
      const tokenParam = k ? `&k=${encodeURIComponent(k)}` : '';
      const response = await fetch(`/api/work-orders/${params.id}/public?t=${Date.now()}${tokenParam}`, {
        cache: 'no-store'
      });
      
      if (!response.ok) {
        const errorData = await response.json();
        throw new Error(errorData.error || 'Erreur chargement BT');
      }
      
      const data = await response.json();
      console.log('CLIENT VIEW - Données BT chargées:', {
        id: data.data?.id,
        bt_number: data.data?.bt_number,
        time_entries_count: data.data?.time_entries?.length || 0,
        materials_count: data.data?.materials?.length || 0,
        status: data.data?.status
      });
      setWorkOrder(data.data);
      
    } catch (error) {
      console.error('Erreur chargement BT:', error);
      setError(error.message);
    } finally {
      setLoading(false);
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <div className="text-center">
          <Loader2 className="h-8 w-8 animate-spin mx-auto mb-4 text-blue-600" />
          <p className="text-gray-600 dark:text-gray-400">Chargement du bon de travail...</p>
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <div className="text-center">
          <p className="text-red-600 mb-4">{error}</p>
          <button 
            onClick={() => window.location.reload()}
            className="px-4 py-2 bg-blue-600 text-white rounded hover:bg-blue-700"
          >
            Réessayer
          </button>
        </div>
      </div>
    );
  }

  if (!workOrder) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <p className="text-gray-600 dark:text-gray-400">Bon de travail non trouvé</p>
      </div>
    );
  }

  return <WorkOrderClientView workOrder={workOrder} />;
}
