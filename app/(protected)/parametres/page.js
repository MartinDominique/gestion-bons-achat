/**
 * @file app/(protected)/parametres/page.js
 * @description Page de paramètres de l'application
 *              - Section Apparence (thème clair/sombre)
 *              - Section Taux & Tarifs horaires (taux régulier, 1.5x, 2x, augmentation)
 *              - Section Facturation (numéros taxes, taux TPS/TVQ, conditions, N° facture)
 *              - Section Sauvegarde & Restauration (procédure + lien vers /admin/restore)
 *              - Onglet « Infos »: manuel d'administration (components/settings/InfoPanel.js)
 * @version 2.11.0
 * @date 2026-12-18
 * @changelog
 *   2.11.0 - Onglet « Infos »: manuel d'administration (ajouter / retirer un utilisateur dans le
 *            Dashboard Supabase, mot de passe oublié, sécurité, sauvegarde, voyant BD, dépannage, liens)
 *   2.10.1 - Texte du numéro de facture: plus de mention d'Acomba
 *   2.10.0 - Onglets « Général » / « Catégories de produits » (renommer une catégorie: components/catalog/CategoryRenamePanel.js)
 *   2.9.0 - Section Facturation: case « Permettre la suppression d'un paiement depuis la fenêtre
 *           Paiements (onglet Factures) » (allow_payment_delete_from_invoices, décochée par défaut);
 *           avertissement affiché si la migration SQL n'est pas passée (warning serveur)
 *   2.8.0 - Sélecteur « Conditions de paiement par défaut » alimenté par la liste canonique
 *           lib/constants/paymentTerms (même source que la fiche client, l'éditeur de facture
 *           et le calcul de l'échéance)
 *   2.7.0 - Ajout champ Coût horaire interne M.O. (labor_cost_hourly_rate) - détail du forfait Prix Jobé
 *   2.6.0 - Ajout section Change USD -> CAD (frais bancaires % + taux courant du jour)
 *   2.5.0 - Ajout section Sauvegarde & Restauration (procédure pas-à-pas + bouton vers la page de restauration)
 *   2.4.0 - Ajout champ Courriel du comptable (rapports comptables ventes/paiements)
 *   2.3.0 - Ajout champs Taux d'intérêt de retard + Note de pied de relevé (état de compte)
 *   2.2.0 - Ajout champ Marge de profit minimale (min_margin_percent) - alerte facturation
 *   2.1.0 - Ajout champ Message de propriété (invoice_ownership_note)
 *   2.0.1 - Ajout attributs autoCorrect/autoCapitalize/spellCheck sur les champs texte
 *   2.0.0 - Ajout sections Taux & Tarifs et Facturation (Phase A Fondations)
 *   1.0.0 - Version initiale - Sélecteur de thème
 */

'use client';

import { useTheme } from 'next-themes';
import { useState, useEffect, useCallback } from 'react';
import { Sun, Moon, Monitor, DollarSign, FileText, Save, RefreshCw, AlertTriangle, Database, Download, Upload, Mail } from 'lucide-react';
import { effectiveUsdToCadRate, formatRate, formatRateDate } from '../../../lib/utils/currency';
import { PAYMENT_TERMS, DEFAULT_PAYMENT_TERMS } from '../../../lib/constants/paymentTerms';
import CategoryRenamePanel from '../../../components/catalog/CategoryRenamePanel';
import InfoPanel from '../../../components/settings/InfoPanel';

export default function ParametresPage() {
  const [tab, setTab] = useState('general'); // 'general' | 'categories' | 'infos'
  const { theme, setTheme } = useTheme();
  const [mounted, setMounted] = useState(false);

  // Settings state
  const [settings, setSettings] = useState(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [error, setError] = useState(null);
  const [successMsg, setSuccessMsg] = useState('');

  // Taux de change du jour (affichage seulement — sert à valider les frais bancaires)
  const [fxRate, setFxRate] = useState(null);
  const [fxLoading, setFxLoading] = useState(false);

  const fetchFxRate = useCallback(async () => {
    setFxLoading(true);
    try {
      const res = await fetch('/api/exchange-rate');
      const result = await res.json();
      if (result?.success) setFxRate(result);
    } catch (err) {
      console.error('Taux de change indisponible:', err);
    } finally {
      setFxLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchFxRate();
  }, [fetchFxRate]);

  useEffect(() => {
    setMounted(true);
  }, []);

  // Charger les paramètres
  const fetchSettings = useCallback(async () => {
    try {
      setLoading(true);
      setError(null);
      const res = await fetch('/api/settings');
      const json = await res.json();
      if (json.success) {
        setSettings(json.data);
      } else {
        setError(json.error || 'Erreur lors du chargement');
      }
    } catch (err) {
      console.error('Erreur chargement paramètres:', err);
      setError('Impossible de charger les paramètres');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchSettings();
  }, [fetchSettings]);

  // Sauvegarder les paramètres
  const saveSettings = async () => {
    try {
      setSaving(true);
      setError(null);
      setSuccessMsg('');

      const res = await fetch('/api/settings', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(settings),
      });
      const json = await res.json();

      if (json.success) {
        setSettings(json.data);
        setDirty(false);
        if (json.warning) {
          setError(json.warning);
          setSuccessMsg('Paramètres sauvegardés (sauf l\'option signalée)');
        } else {
          setSuccessMsg('Paramètres sauvegardés');
        }
        setTimeout(() => setSuccessMsg(''), 3000);
      } else {
        setError(json.error || 'Erreur lors de la sauvegarde');
      }
    } catch (err) {
      console.error('Erreur sauvegarde paramètres:', err);
      setError('Impossible de sauvegarder');
    } finally {
      setSaving(false);
    }
  };

  // Helper pour mettre à jour un champ
  const updateField = (field, value) => {
    setSettings(prev => ({ ...prev, [field]: value }));
    setDirty(true);
  };

  // Calculs dérivés
  const rate = settings?.default_hourly_rate || 0;
  const rate15 = (rate * 1.5).toFixed(2);
  const rate2 = (rate * 2).toFixed(2);
  const increasePct = settings?.hourly_rate_increase_pct || 0;
  const newRate = increasePct > 0 ? (rate * (1 + increasePct / 100)).toFixed(2) : null;

  if (!mounted) {
    return (
      <div className="max-w-3xl mx-auto p-6">
        <h1 className="text-2xl font-bold mb-6 text-gray-900 dark:text-gray-100">Parametres</h1>
        <div className="animate-pulse bg-gray-200 dark:bg-gray-700 h-48 rounded-xl"></div>
      </div>
    );
  }

  const themeOptions = [
    { value: 'system', label: 'Systeme (auto)', description: 'Suit les preferences de votre appareil', icon: Monitor },
    { value: 'light', label: 'Clair', description: 'Theme clair en permanence', icon: Sun },
    { value: 'dark', label: 'Sombre', description: 'Theme sombre en permanence', icon: Moon },
  ];

  // Liste canonique partagée (fiche client, éditeur de facture, calcul de l'échéance)
  const paymentTermsOptions = PAYMENT_TERMS.map(t => t.value);

  return (
    <div className="max-w-3xl mx-auto p-6 space-y-6">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-bold text-gray-900 dark:text-gray-100">Paramètres</h1>
        {dirty && (
          <button
            onClick={saveSettings}
            disabled={saving}
            className="flex items-center gap-2 px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-lg transition-colors disabled:opacity-50 font-medium"
          >
            {saving ? (
              <RefreshCw className="w-4 h-4 animate-spin" />
            ) : (
              <Save className="w-4 h-4" />
            )}
            {saving ? 'Sauvegarde...' : 'Sauvegarder'}
          </button>
        )}
      </div>

      {/* Onglets */}
      <div className="flex flex-wrap gap-2 border-b border-gray-200 dark:border-gray-700" role="tablist">
        {[['general', 'Général'], ['categories', 'Catégories de produits'], ['infos', 'Infos']].map(([key, label]) => (
          <button
            key={key}
            type="button"
            role="tab"
            aria-selected={tab === key}
            onClick={() => setTab(key)}
            className={`min-h-[44px] px-4 text-sm font-medium border-b-2 -mb-px ${
              tab === key
                ? 'border-blue-600 text-blue-700 dark:text-blue-300'
                : 'border-transparent text-gray-600 dark:text-gray-400 hover:text-gray-900 dark:hover:text-gray-200'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {tab === 'categories' && <CategoryRenamePanel />}
      {tab === 'infos' && <InfoPanel />}

      {tab === 'general' && (<>
      {/* Messages */}
      {error && (
        <div className="bg-red-50 dark:bg-red-900/30 border border-red-200 dark:border-red-700 text-red-700 dark:text-red-300 px-4 py-3 rounded-lg flex items-center gap-2">
          <AlertTriangle className="w-4 h-4 flex-shrink-0" />
          {error}
        </div>
      )}
      {successMsg && (
        <div className="bg-green-50 dark:bg-green-900/30 border border-green-200 dark:border-green-700 text-green-700 dark:text-green-300 px-4 py-3 rounded-lg">
          {successMsg}
        </div>
      )}

      {/* ======== SECTION APPARENCE ======== */}
      <div className="bg-white dark:bg-gray-800 rounded-xl shadow-lg border border-gray-200 dark:border-gray-700 p-6">
        <h2 className="text-lg font-semibold text-gray-800 dark:text-gray-200 mb-4">Apparence</h2>
        <p className="text-sm text-gray-600 dark:text-gray-400 mb-6">
          Choisissez le thème de l&apos;application. Le mode &quot;Système&quot; s&apos;adapte automatiquement
          aux préférences de votre appareil.
        </p>
        <div className="grid gap-3">
          {themeOptions.map(({ value, label, description, icon: Icon }) => {
            const isActive = theme === value;
            return (
              <button
                key={value}
                onClick={() => setTheme(value)}
                className={`flex items-center gap-4 p-4 rounded-lg border-2 transition-all text-left ${
                  isActive
                    ? 'border-blue-500 bg-blue-50 dark:bg-blue-900/30 dark:border-blue-400'
                    : 'border-gray-200 dark:border-gray-600 hover:border-gray-300 dark:hover:border-gray-500 hover:bg-gray-50 dark:hover:bg-gray-700'
                }`}
              >
                <div className={`p-2 rounded-lg ${
                  isActive
                    ? 'bg-blue-100 text-blue-600 dark:bg-blue-800 dark:text-blue-300'
                    : 'bg-gray-100 text-gray-500 dark:bg-gray-700 dark:text-gray-400'
                }`}>
                  <Icon className="w-5 h-5" />
                </div>
                <div>
                  <p className={`font-medium ${
                    isActive ? 'text-blue-700 dark:text-blue-300' : 'text-gray-900 dark:text-gray-100'
                  }`}>{label}</p>
                  <p className="text-sm text-gray-500 dark:text-gray-400">{description}</p>
                </div>
                {isActive && (
                  <div className="ml-auto">
                    <div className="w-5 h-5 bg-blue-500 rounded-full flex items-center justify-center">
                      <svg className="w-3 h-3 text-white" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={3}>
                        <path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" />
                      </svg>
                    </div>
                  </div>
                )}
              </button>
            );
          })}
        </div>
      </div>

      {/* ======== SECTION TAUX & TARIFS ======== */}
      <div className="bg-white dark:bg-gray-800 rounded-xl shadow-lg border border-gray-200 dark:border-gray-700 p-6">
        <h2 className="text-lg font-semibold text-gray-800 dark:text-gray-200 mb-4 flex items-center gap-2">
          <DollarSign className="w-5 h-5 text-green-600 dark:text-green-400" />
          Taux & Tarifs horaires
        </h2>

        {loading ? (
          <div className="animate-pulse space-y-4">
            <div className="h-10 bg-gray-200 dark:bg-gray-700 rounded-lg w-1/2"></div>
            <div className="h-10 bg-gray-200 dark:bg-gray-700 rounded-lg w-1/3"></div>
          </div>
        ) : (
          <div className="space-y-6">
            {/* Taux horaires */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div>
                <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">
                  Taux régulier (1x)
                </label>
                <div className="relative">
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    className="w-full px-3 py-2 pr-10 border border-gray-300 dark:border-gray-600 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-blue-500 bg-white dark:bg-gray-700 text-gray-900 dark:text-gray-100"
                    value={settings?.default_hourly_rate ?? ''}
                    onChange={(e) => updateField('default_hourly_rate', parseFloat(e.target.value) || 0)}
                    onFocus={(e) => e.target.select()}
                    inputMode="decimal"
                    placeholder="0.00"
                    autoCorrect="off"
                    autoCapitalize="off"
                    spellCheck={false}
                  />
                  <span className="absolute right-3 top-1/2 -translate-y-1/2 text-sm text-gray-500 dark:text-gray-400">$/h</span>
                </div>
              </div>

              <div>
                <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">
                  Temps et demi (1.5x)
                </label>
                <div className="relative">
                  <input
                    type="text"
                    readOnly
                    className="w-full px-3 py-2 pr-10 border border-gray-200 dark:border-gray-600 rounded-lg bg-gray-100 dark:bg-gray-600 text-gray-600 dark:text-gray-300 cursor-not-allowed"
                    value={rate15}
                  />
                  <span className="absolute right-3 top-1/2 -translate-y-1/2 text-sm text-gray-400">$/h</span>
                </div>
                <p className="text-xs text-gray-500 dark:text-gray-400 mt-1">Soirs + Samedis + Dimanches</p>
              </div>

              <div>
                <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">
                  Temps double (2x)
                </label>
                <div className="relative">
                  <input
                    type="text"
                    readOnly
                    className="w-full px-3 py-2 pr-10 border border-gray-200 dark:border-gray-600 rounded-lg bg-gray-100 dark:bg-gray-600 text-gray-600 dark:text-gray-300 cursor-not-allowed"
                    value={rate2}
                  />
                  <span className="absolute right-3 top-1/2 -translate-y-1/2 text-sm text-gray-400">$/h</span>
                </div>
                <p className="text-xs text-gray-500 dark:text-gray-400 mt-1">Jours fériés</p>
              </div>
            </div>

            {/* Augmentation annuelle */}
            <div className="border-t border-gray-200 dark:border-gray-700 pt-4">
              <h3 className="text-sm font-semibold text-gray-700 dark:text-gray-300 mb-3">Augmentation annuelle</h3>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">
                    Augmentation prévue
                  </label>
                  <div className="relative">
                    <input
                      type="number"
                      step="0.1"
                      min="0"
                      className="w-full px-3 py-2 pr-8 border border-gray-300 dark:border-gray-600 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-blue-500 bg-white dark:bg-gray-700 text-gray-900 dark:text-gray-100"
                      value={settings?.hourly_rate_increase_pct ?? ''}
                      onChange={(e) => updateField('hourly_rate_increase_pct', parseFloat(e.target.value) || 0)}
                      onFocus={(e) => e.target.select()}
                      inputMode="decimal"
                      placeholder="0.0"
                      autoCorrect="off"
                      autoCapitalize="off"
                      spellCheck={false}
                    />
                    <span className="absolute right-3 top-1/2 -translate-y-1/2 text-sm text-gray-500 dark:text-gray-400">%</span>
                  </div>
                </div>
                <div>
                  <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">
                    Date d&apos;application
                  </label>
                  <input
                    type="date"
                    className="w-full px-3 py-2 border border-gray-300 dark:border-gray-600 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-blue-500 bg-white dark:bg-gray-700 text-gray-900 dark:text-gray-100"
                    value={settings?.hourly_rate_increase_date || ''}
                    onChange={(e) => updateField('hourly_rate_increase_date', e.target.value || null)}
                  />
                </div>
              </div>
              {newRate && (
                <p className="text-sm text-blue-600 dark:text-blue-400 mt-2">
                  Aperçu : {rate.toFixed(2)} $ → {newRate} $/h (+{(newRate - rate).toFixed(2)} $)
                </p>
              )}
            </div>
          </div>
        )}
      </div>

      {/* ======== SECTION FACTURATION ======== */}
      <div className="bg-white dark:bg-gray-800 rounded-xl shadow-lg border border-gray-200 dark:border-gray-700 p-6">
        <h2 className="text-lg font-semibold text-gray-800 dark:text-gray-200 mb-4 flex items-center gap-2">
          <FileText className="w-5 h-5 text-purple-600 dark:text-purple-400" />
          Facturation
        </h2>

        {loading ? (
          <div className="animate-pulse space-y-4">
            <div className="h-10 bg-gray-200 dark:bg-gray-700 rounded-lg w-2/3"></div>
            <div className="h-10 bg-gray-200 dark:bg-gray-700 rounded-lg w-1/2"></div>
          </div>
        ) : (
          <div className="space-y-6">
            {/* Numéros de taxes */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">
                  Numéro TPS
                </label>
                <input
                  type="text"
                  className="w-full px-3 py-2 border border-gray-300 dark:border-gray-600 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-blue-500 bg-white dark:bg-gray-700 text-gray-900 dark:text-gray-100"
                  value={settings?.invoice_tps_number ?? ''}
                  onChange={(e) => updateField('invoice_tps_number', e.target.value)}
                  onFocus={(e) => e.target.select()}
                  placeholder="123456789 RT0001"
                  autoCorrect="off"
                  autoCapitalize="off"
                  spellCheck={false}
                />
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">
                  Numéro TVQ
                </label>
                <input
                  type="text"
                  className="w-full px-3 py-2 border border-gray-300 dark:border-gray-600 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-blue-500 bg-white dark:bg-gray-700 text-gray-900 dark:text-gray-100"
                  value={settings?.invoice_tvq_number ?? ''}
                  onChange={(e) => updateField('invoice_tvq_number', e.target.value)}
                  onFocus={(e) => e.target.select()}
                  placeholder="1234567890 TQ0001"
                  autoCorrect="off"
                  autoCapitalize="off"
                  spellCheck={false}
                />
              </div>
            </div>

            {/* Taux de taxes */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">
                  Taux TPS
                </label>
                <div className="relative">
                  <input
                    type="number"
                    step="0.001"
                    min="0"
                    max="100"
                    className="w-full px-3 py-2 pr-8 border border-gray-300 dark:border-gray-600 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-blue-500 bg-white dark:bg-gray-700 text-gray-900 dark:text-gray-100"
                    value={settings?.tps_rate ?? ''}
                    onChange={(e) => updateField('tps_rate', parseFloat(e.target.value) || 0)}
                    onFocus={(e) => e.target.select()}
                    inputMode="decimal"
                    autoCorrect="off"
                    autoCapitalize="off"
                    spellCheck={false}
                  />
                  <span className="absolute right-3 top-1/2 -translate-y-1/2 text-sm text-gray-500 dark:text-gray-400">%</span>
                </div>
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">
                  Taux TVQ
                </label>
                <div className="relative">
                  <input
                    type="number"
                    step="0.001"
                    min="0"
                    max="100"
                    className="w-full px-3 py-2 pr-8 border border-gray-300 dark:border-gray-600 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-blue-500 bg-white dark:bg-gray-700 text-gray-900 dark:text-gray-100"
                    value={settings?.tvq_rate ?? ''}
                    onChange={(e) => updateField('tvq_rate', parseFloat(e.target.value) || 0)}
                    onFocus={(e) => e.target.select()}
                    inputMode="decimal"
                    autoCorrect="off"
                    autoCapitalize="off"
                    spellCheck={false}
                  />
                  <span className="absolute right-3 top-1/2 -translate-y-1/2 text-sm text-gray-500 dark:text-gray-400">%</span>
                </div>
              </div>
            </div>

            {/* Marge de profit minimale */}
            <div className="border-t border-gray-200 dark:border-gray-700 pt-4">
              <div className="max-w-xs">
                <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">
                  Marge de profit minimale
                </label>
                <div className="relative">
                  <input
                    type="number"
                    step="1"
                    min="0"
                    max="1000"
                    className="w-full px-3 py-2 pr-8 border border-gray-300 dark:border-gray-600 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-blue-500 bg-white dark:bg-gray-700 text-gray-900 dark:text-gray-100"
                    value={settings?.min_margin_percent ?? ''}
                    onChange={(e) => updateField('min_margin_percent', parseFloat(e.target.value) || 0)}
                    onFocus={(e) => e.target.select()}
                    inputMode="decimal"
                    placeholder="10"
                    autoCorrect="off"
                    autoCapitalize="off"
                    spellCheck={false}
                  />
                  <span className="absolute right-3 top-1/2 -translate-y-1/2 text-sm text-gray-500 dark:text-gray-400">%</span>
                </div>
                <p className="text-xs text-gray-500 dark:text-gray-400 mt-1">
                  Sur une facture, le prix vendant d&apos;un article passe en rouge si sa marge
                  est sous ce seuil. Alerte interne seulement &mdash; jamais affichée au client.
                </p>
              </div>
            </div>

            {/* Coût horaire interne de la main d'oeuvre (Prix Jobé) */}
            <div className="border-t border-gray-200 dark:border-gray-700 pt-4">
              <div className="max-w-xs">
                <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">
                  Coût horaire interne (main d&apos;oeuvre)
                </label>
                <div className="relative">
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    max="1000"
                    className="w-full px-3 py-2 pr-12 border border-gray-300 dark:border-gray-600 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-blue-500 bg-white dark:bg-gray-700 text-gray-900 dark:text-gray-100"
                    value={settings?.labor_cost_hourly_rate ?? ''}
                    onChange={(e) => updateField('labor_cost_hourly_rate', parseFloat(e.target.value) || 0)}
                    onFocus={(e) => e.target.select()}
                    inputMode="decimal"
                    placeholder="0"
                    autoCorrect="off"
                    autoCapitalize="off"
                    spellCheck={false}
                  />
                  <span className="absolute right-3 top-1/2 -translate-y-1/2 text-sm text-gray-500 dark:text-gray-400">$/h</span>
                </div>
                <p className="text-xs text-gray-500 dark:text-gray-400 mt-1">
                  Ce qu&apos;une heure de main d&apos;oeuvre <strong>coûte</strong> à l&apos;entreprise
                  (salaire + charges). Sert au « Détail du forfait » d&apos;une facture Prix Jobé pour
                  calculer le coûtant M.O., le coûtant total et la marge de la job. Taux unique, sans
                  majoration soir/fin de semaine. 0 = non configuré. Interne seulement.
                </p>
              </div>
            </div>

            {/* Change USD -> CAD (achats en devise américaine) */}
            <div className="border-t border-gray-200 dark:border-gray-700 pt-4">
              <h3 className="text-sm font-semibold text-gray-900 dark:text-gray-100 mb-2">
                Change USD &rarr; CAD
              </h3>
              <div className="max-w-xs">
                <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">
                  Frais bancaires sur le change
                </label>
                <div className="relative">
                  <input
                    type="number"
                    step="0.1"
                    min="0"
                    max="25"
                    className="w-full px-3 py-2 pr-8 border border-gray-300 dark:border-gray-600 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-blue-500 bg-white dark:bg-gray-700 text-gray-900 dark:text-gray-100"
                    value={settings?.usd_fx_fee_percent ?? ''}
                    onChange={(e) => updateField('usd_fx_fee_percent', parseFloat(e.target.value) || 0)}
                    onFocus={(e) => e.target.select()}
                    inputMode="decimal"
                    placeholder="3.5"
                    autoCorrect="off"
                    autoCapitalize="off"
                    spellCheck={false}
                  />
                  <span className="absolute right-3 top-1/2 -translate-y-1/2 text-sm text-gray-500 dark:text-gray-400">%</span>
                </div>
              </div>

              <p className="text-xs text-gray-500 dark:text-gray-400 mt-2 max-w-2xl">
                Marge que la banque ajoute au taux du marché sur une conversion USD &rarr; CAD.
                Elle n&apos;apparaît jamais comme frais séparé sur le relevé &mdash; elle est cachée
                dans le taux obtenu. BMO applique généralement de <strong>2,5 % à 3,5 %</strong>
                (la marge monte quand le montant converti est petit).
              </p>
              <p className="text-xs text-gray-500 dark:text-gray-400 mt-1 max-w-2xl">
                <strong>Pour trouver votre vrai pourcentage :</strong> prenez une conversion BMO
                récente, divisez le taux que BMO vous a donné par le taux de la Banque du Canada
                de cette journée-là, puis inscrivez l&apos;écart ici.
              </p>

              {/* Taux courant */}
              <div className="mt-3 p-3 rounded-lg bg-blue-50 dark:bg-blue-900/20 border border-blue-200 dark:border-blue-800 max-w-2xl">
                <div className="flex items-center justify-between gap-3 flex-wrap">
                  <div className="text-sm text-blue-900 dark:text-blue-200">
                    {fxRate ? (
                      <>
                        <div>
                          Taux du marché : <strong>1 USD = {formatRate(fxRate.rate)} CAD</strong>
                          {fxRate.rate_date && (
                            <span className="text-blue-700 dark:text-blue-300">
                              {' '}({formatRateDate(fxRate.rate_date)})
                            </span>
                          )}
                        </div>
                        <div className="mt-1">
                          Taux effectif avec {parseFloat(settings?.usd_fx_fee_percent ?? 0).toFixed(1)} % de frais :{' '}
                          <strong>
                            {formatRate(effectiveUsdToCadRate(fxRate.rate, settings?.usd_fx_fee_percent ?? 0))} CAD
                          </strong>
                        </div>
                        <div className="text-xs text-blue-700 dark:text-blue-300 mt-1">
                          Source : {fxRate.source}
                          {fxRate.stale && ' — sources en ligne injoignables, taux en cache'}
                        </div>
                      </>
                    ) : (
                      <span>{fxLoading ? 'Chargement du taux…' : 'Taux indisponible'}</span>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={fetchFxRate}
                    disabled={fxLoading}
                    className="px-3 py-2 text-sm rounded-lg border border-blue-300 dark:border-blue-700 text-blue-700 dark:text-blue-300 hover:bg-blue-100 dark:hover:bg-blue-900/40 disabled:opacity-50 flex items-center gap-2"
                  >
                    <RefreshCw className={`w-4 h-4 ${fxLoading ? 'animate-spin' : ''}`} />
                    Actualiser
                  </button>
                </div>
              </div>
            </div>

            {/* Taux d'intérêt de retard (état de compte) */}
            <div className="border-t border-gray-200 dark:border-gray-700 pt-4">
              <div className="max-w-xs">
                <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">
                  Taux d&apos;intérêt sur factures en retard
                </label>
                <div className="relative">
                  <input
                    type="number"
                    step="0.5"
                    min="0"
                    max="100"
                    className="w-full px-3 py-2 pr-16 border border-gray-300 dark:border-gray-600 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-blue-500 bg-white dark:bg-gray-700 text-gray-900 dark:text-gray-100"
                    value={settings?.late_interest_annual_rate ?? ''}
                    onChange={(e) => updateField('late_interest_annual_rate', parseFloat(e.target.value) || 0)}
                    onFocus={(e) => e.target.select()}
                    inputMode="decimal"
                    placeholder="18"
                    autoCorrect="off"
                    autoCapitalize="off"
                    spellCheck={false}
                  />
                  <span className="absolute right-3 top-1/2 -translate-y-1/2 text-sm text-gray-500 dark:text-gray-400">%/an</span>
                </div>
                <p className="text-xs text-gray-500 dark:text-gray-400 mt-1">
                  Appliqué sur l&apos;état de compte aux factures dépassant leur échéance
                  (intérêt = solde &times; taux &times; jours de retard / 365). 18 %/an = 1,5 %/mois.
                </p>
              </div>
            </div>

            {/* Note de pied de l'état de compte */}
            <div>
              <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">
                Note en pied d&apos;état de compte
              </label>
              <textarea
                rows="2"
                className="w-full px-3 py-2 border border-gray-300 dark:border-gray-600 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-blue-500 bg-white dark:bg-gray-700 text-gray-900 dark:text-gray-100 resize-none"
                value={settings?.statement_footer_note ?? ''}
                onChange={(e) => updateField('statement_footer_note', e.target.value)}
                placeholder="Merci de régler les factures en souffrance dans les meilleurs délais."
                autoCorrect="on"
                autoCapitalize="sentences"
                spellCheck={true}
              />
              <p className="text-xs text-gray-500 dark:text-gray-400 mt-1">
                Affichée au bas du relevé envoyé au client.
              </p>
            </div>

            {/* Conditions de paiement */}
            <div>
              <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">
                Conditions de paiement par défaut
              </label>
              <select
                className="w-full px-3 py-2 border border-gray-300 dark:border-gray-600 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-blue-500 bg-white dark:bg-gray-700 text-gray-900 dark:text-gray-100"
                value={settings?.default_payment_terms || DEFAULT_PAYMENT_TERMS}
                onChange={(e) => updateField('default_payment_terms', e.target.value)}
              >
                {paymentTermsOptions.map(opt => (
                  <option key={opt} value={opt}>{opt}</option>
                ))}
              </select>
            </div>

            {/* Note pied de facture */}
            <div>
              <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">
                Note en pied de facture
              </label>
              <textarea
                rows="2"
                className="w-full px-3 py-2 border border-gray-300 dark:border-gray-600 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-blue-500 bg-white dark:bg-gray-700 text-gray-900 dark:text-gray-100 resize-none"
                value={settings?.invoice_footer_note ?? ''}
                onChange={(e) => updateField('invoice_footer_note', e.target.value)}
                placeholder="Merci de votre confiance!"
                autoCorrect="on"
                autoCapitalize="sentences"
                spellCheck={true}
              />
            </div>

            {/* Message de propriété (bas de facture) */}
            <div>
              <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">
                Message de propriété (bas de facture)
              </label>
              <textarea
                rows="2"
                className="w-full px-3 py-2 border border-gray-300 dark:border-gray-600 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-blue-500 bg-white dark:bg-gray-700 text-gray-900 dark:text-gray-100 resize-none"
                value={settings?.invoice_ownership_note ?? ''}
                onChange={(e) => updateField('invoice_ownership_note', e.target.value)}
                placeholder="Toutes marchandises restent la propriété de Services TMT Inc. jusqu'au paiement final."
                autoCorrect="on"
                autoCapitalize="sentences"
                spellCheck={true}
              />
              <p className="text-xs text-gray-500 dark:text-gray-400 mt-1">
                Affiché en gras au bas de la facture PDF.
              </p>
            </div>

            {/* Poubelle dans la fenêtre « Paiements » (onglet Factures) */}
            <div className="border-t border-gray-200 dark:border-gray-700 pt-4">
              <label className="flex items-start gap-3 cursor-pointer max-w-2xl">
                <input
                  type="checkbox"
                  className="mt-1 h-5 w-5 rounded border-gray-300 dark:border-gray-600 text-emerald-600 focus:ring-emerald-500"
                  checked={!!settings?.allow_payment_delete_from_invoices}
                  onChange={(e) => updateField('allow_payment_delete_from_invoices', e.target.checked)}
                />
                <span>
                  <span className="block text-sm font-medium text-gray-700 dark:text-gray-300">
                    Permettre la suppression d&apos;un paiement depuis la fenêtre « Paiements » (onglet Factures)
                  </span>
                  <span className="block text-xs text-gray-500 dark:text-gray-400 mt-1">
                    Décochée (défaut): la fenêtre « Paiements » d&apos;une facture est en <strong>consultation
                    seulement</strong>, aucune poubelle. Cochée: une poubelle rouge apparaît sur chaque paiement;
                    la suppression (après confirmation) retire la ligne de paiement et la facture redevient due
                    (« Envoyée » ou « Partielle »), donc réapparaît à l&apos;état de compte. Irréversible: le paiement
                    doit être ressaisi. Conseil: cocher le temps d&apos;une correction, puis décocher.
                  </span>
                </span>
              </label>
            </div>

            {/* Courriel du comptable (rapports comptables) */}
            <div className="border-t border-gray-200 dark:border-gray-700 pt-4">
              <div className="max-w-md">
                <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">
                  Courriel du comptable
                </label>
                <input
                  type="email"
                  className="w-full px-3 py-2 border border-gray-300 dark:border-gray-600 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-blue-500 bg-white dark:bg-gray-700 text-gray-900 dark:text-gray-100"
                  value={settings?.accountant_email ?? ''}
                  onChange={(e) => updateField('accountant_email', e.target.value)}
                  onFocus={(e) => e.target.select()}
                  placeholder="comptable@exemple.com"
                  autoCorrect="off"
                  autoCapitalize="off"
                  spellCheck={false}
                />
                <p className="text-xs text-gray-500 dark:text-gray-400 mt-1">
                  Destinataire des rapports de ventes et de paiements (PDF). Une copie est
                  toujours envoyée au bureau.
                </p>
              </div>
            </div>

            {/* Prochain numéro de facture */}
            <div className="border-t border-gray-200 dark:border-gray-700 pt-4">
              <div className="max-w-xs">
                <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">
                  Prochain numéro de facture
                </label>
                <input
                  type="number"
                  min="1"
                  className="w-full px-3 py-2 border border-gray-300 dark:border-gray-600 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-blue-500 bg-white dark:bg-gray-700 text-gray-900 dark:text-gray-100"
                  value={settings?.invoice_next_number ?? ''}
                  onChange={(e) => updateField('invoice_next_number', parseInt(e.target.value) || 1)}
                  onFocus={(e) => e.target.select()}
                  inputMode="numeric"
                  autoCorrect="off"
                  autoCapitalize="off"
                  spellCheck={false}
                />
                <p className="text-xs text-gray-500 dark:text-gray-400 mt-1">
                  Numéro de la prochaine facture. S&apos;incrémente automatiquement après chaque facture.
                </p>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* ======== SECTION SAUVEGARDE & RESTAURATION ======== */}
      <div className="bg-white dark:bg-gray-800 rounded-xl shadow-lg border border-gray-200 dark:border-gray-700 p-6">
        <h2 className="text-lg font-semibold text-gray-800 dark:text-gray-200 mb-4 flex items-center gap-2">
          <Database className="w-5 h-5 text-blue-600 dark:text-blue-400" />
          Sauvegarde & Restauration
        </h2>

        {/* Comment fonctionne le backup */}
        <div className="bg-blue-50 dark:bg-blue-900/20 border border-blue-200 dark:border-blue-800 rounded-lg p-4 mb-6">
          <div className="flex items-start gap-3">
            <Mail className="w-5 h-5 text-blue-600 dark:text-blue-400 flex-shrink-0 mt-0.5" />
            <div className="text-sm text-gray-700 dark:text-gray-300">
              <p className="font-medium text-gray-900 dark:text-gray-100 mb-1">Sauvegarde automatique quotidienne</p>
              <p>
                Chaque jour vers 15 h (heure du Québec), un courriel
                <strong> « 💾 Backup Services TMT »</strong> est envoyé à
                <strong> servicestmt@gmail.com</strong>, avec toute la base de données
                en pièce jointe (fichier compressé <code className="px-1 rounded bg-blue-100 dark:bg-blue-800/50">.json.gz</code>).
                Conservez ces courriels : c&apos;est à partir d&apos;eux qu&apos;on restaure.
              </p>
            </div>
          </div>
        </div>

        {/* Procédure de restauration */}
        <div>
          <h3 className="text-sm font-semibold text-gray-700 dark:text-gray-300 mb-3">
            Procédure de restauration (en cas de perte de données)
          </h3>
          <ol className="space-y-3 text-sm text-gray-700 dark:text-gray-300">
            <li className="flex gap-3">
              <span className="flex-shrink-0 w-6 h-6 rounded-full bg-blue-100 dark:bg-blue-900/50 text-blue-700 dark:text-blue-300 font-semibold flex items-center justify-center text-xs">1</span>
              <span>
                Ouvrez la boîte <strong>servicestmt@gmail.com</strong> et repérez le dernier courriel
                <strong> « 💾 Backup Services TMT »</strong> (celui de la date voulue).
              </span>
            </li>
            <li className="flex gap-3">
              <span className="flex-shrink-0 w-6 h-6 rounded-full bg-blue-100 dark:bg-blue-900/50 text-blue-700 dark:text-blue-300 font-semibold flex items-center justify-center text-xs">2</span>
              <span>
                Téléchargez la pièce jointe <code className="px-1 rounded bg-gray-100 dark:bg-gray-700">backup-services-tmt-AAAA-MM-JJ.json.gz</code>.
              </span>
            </li>
            <li className="flex gap-3">
              <span className="flex-shrink-0 w-6 h-6 rounded-full bg-blue-100 dark:bg-blue-900/50 text-blue-700 dark:text-blue-300 font-semibold flex items-center justify-center text-xs">3</span>
              <span>
                <strong>Décompressez</strong> le fichier pour obtenir le <code className="px-1 rounded bg-gray-100 dark:bg-gray-700">.json</code> :
                sur Mac, double-cliquez sur le <code className="px-1 rounded bg-gray-100 dark:bg-gray-700">.gz</code> ;
                sur Windows, clic droit puis « Extraire » (ou avec 7-Zip). La page de restauration
                n&apos;accepte que le fichier <code className="px-1 rounded bg-gray-100 dark:bg-gray-700">.json</code> décompressé.
              </span>
            </li>
            <li className="flex gap-3">
              <span className="flex-shrink-0 w-6 h-6 rounded-full bg-blue-100 dark:bg-blue-900/50 text-blue-700 dark:text-blue-300 font-semibold flex items-center justify-center text-xs">4</span>
              <span>
                Ouvrez la <strong>page de restauration</strong> (bouton ci-dessous) et sélectionnez le fichier
                <code className="px-1 rounded bg-gray-100 dark:bg-gray-700">.json</code>.
              </span>
            </li>
            <li className="flex gap-3">
              <span className="flex-shrink-0 w-6 h-6 rounded-full bg-blue-100 dark:bg-blue-900/50 text-blue-700 dark:text-blue-300 font-semibold flex items-center justify-center text-xs">5</span>
              <span>
                Choisissez les <strong>tables à restaurer</strong> (toutes par défaut). Vous pouvez n&apos;en
                restaurer qu&apos;une seule si une seule a été touchée.
              </span>
            </li>
            <li className="flex gap-3">
              <span className="flex-shrink-0 w-6 h-6 rounded-full bg-blue-100 dark:bg-blue-900/50 text-blue-700 dark:text-blue-300 font-semibold flex items-center justify-center text-xs">6</span>
              <span>
                Tapez <strong>RESTAURER</strong> pour confirmer, puis lancez. Un
                <strong> backup de sécurité</strong> des données actuelles est automatiquement créé et
                envoyé par courriel <strong>avant</strong> tout écrasement.
              </span>
            </li>
          </ol>
        </div>

        {/* Avertissement */}
        <div className="bg-amber-50 dark:bg-amber-900/20 border border-amber-200 dark:border-amber-800 rounded-lg p-4 mt-6 flex items-start gap-3">
          <AlertTriangle className="w-5 h-5 text-amber-600 dark:text-amber-400 flex-shrink-0 mt-0.5" />
          <p className="text-sm text-amber-800 dark:text-amber-300">
            La restauration <strong>écrase</strong> les données actuelles des tables sélectionnées.
            Faites-la seulement en cas de réel besoin. En cas de doute, restaurez d&apos;abord une seule
            table, ou demandez de l&apos;aide.
          </p>
        </div>

        {/* Bouton vers la page de restauration */}
        <div className="mt-6 flex flex-col sm:flex-row gap-3">
          <a
            href="/admin/restore"
            className="inline-flex items-center justify-center gap-2 px-5 py-3 bg-blue-600 hover:bg-blue-700 text-white rounded-lg transition-colors font-medium"
          >
            <Upload className="w-4 h-4" />
            Ouvrir la page de restauration
          </a>
          <a
            href="https://mail.google.com/mail/u/0/#search/Backup+Services+TMT"
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center justify-center gap-2 px-5 py-3 border border-gray-300 dark:border-gray-600 text-gray-700 dark:text-gray-300 hover:bg-gray-50 dark:hover:bg-gray-700 rounded-lg transition-colors font-medium"
          >
            <Download className="w-4 h-4" />
            Trouver les courriels de backup
          </a>
        </div>
      </div>

      {/* Bouton sauvegarder en bas (sticky pour mobile) */}
      {dirty && (
        <div className="sticky bottom-4 flex justify-end">
          <button
            onClick={saveSettings}
            disabled={saving}
            className="flex items-center gap-2 px-6 py-3 bg-blue-600 hover:bg-blue-700 text-white rounded-xl transition-colors disabled:opacity-50 font-medium shadow-lg"
          >
            {saving ? (
              <RefreshCw className="w-5 h-5 animate-spin" />
            ) : (
              <Save className="w-5 h-5" />
            )}
            {saving ? 'Sauvegarde...' : 'Sauvegarder les paramètres'}
          </button>
        </div>
      )}
      </>)}
    </div>
  );
}
