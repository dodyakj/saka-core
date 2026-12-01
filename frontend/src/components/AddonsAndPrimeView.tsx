import React, { useState } from 'react';
import { Crown, KeyRound, Puzzle, CheckCircle2, Lock, Sparkles } from 'lucide-react';
import { apiFetch } from '../api';
import { AddonDto, ErpAppDescriptor } from '../types';

interface Props {
  token: string;
  edition: 'CORE' | 'PRIME';
  primePluginLoaded: boolean;
  addons: AddonDto[];
  primeApps: ErpAppDescriptor[];
  selectedPrimeAppId?: string | null;
  onRefresh: () => Promise<void>;
  onMessage: (msg: string, isError?: boolean) => void;
}

export const AddonsAndPrimeView: React.FC<Props> = ({
  token,
  edition,
  primePluginLoaded,
  addons,
  primeApps,
  selectedPrimeAppId,
  onRefresh,
  onMessage
}) => {
  const [licenseInput, setLicenseInput] = useState('');
  const [activating, setActivating] = useState(false);
  const [probeResult, setProbeResult] = useState<string | null>(null);

  const focusedApp = primeApps.find((a) => a.id === selectedPrimeAppId) ?? primeApps[0];

  const handleActivateLicense = async (e: React.FormEvent) => {
    e.preventDefault();
    setActivating(true);
    try {
      const res = await apiFetch<{ message: string }>('/api/license/activate', token, {
        method: 'POST',
        body: JSON.stringify({ licenseContent: licenseInput })
      });
      await onRefresh();
      setLicenseInput('');
      onMessage(res.message);
    } catch (err) {
      onMessage(err instanceof Error ? err.message : 'Aktivasi lisensi gagal.', true);
    } finally {
      setActivating(false);
    }
  };

  const handleProbePrimeEndpoint = async (featureRoute: string) => {
    setProbeResult(null);
    try {
      const res = await apiFetch<unknown>(featureRoute, token);
      setProbeResult(JSON.stringify(res, null, 2));
      onMessage('Endpoint SAKA Prime merespons (Lisensi & Plugin Prime aktif).');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Akses ditolak';
      setProbeResult(`Server-Side Gate Response: ${msg}`);
      onMessage(msg, true);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <div className="text-xs text-slate-500">Home &gt; SAKA App Store &amp; Enterprise Prime</div>
        <h2 className="text-xl font-bold text-slate-900">SAKA App Store, Add-ons &amp; Lisensi Prime</h2>
      </div>

      {/* Seamless Upsell / Prime Preview Banner */}
      <div className="bg-gradient-to-r from-[#1E293B] to-slate-800 text-white rounded-xl p-6 border border-slate-700 shadow-sm">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="max-w-2xl">
            <div className="inline-flex items-center gap-2 px-2.5 py-1 rounded-full bg-amber-500/20 text-amber-300 text-xs font-semibold mb-3">
              <Crown className="w-3.5 h-3.5" />
              {edition === 'PRIME' && primePluginLoaded
                ? 'SAKA PRIME AKTIF (Enterprise Edition)'
                : 'Pratinjau Interaktif SAKA Prime (Seamless Upsell UX)'}
            </div>
            <h3 className="text-lg font-bold">
              {focusedApp ? focusedApp.name : 'SAKA Prime Enterprise Modules'}
            </h3>
            <p className="text-xs text-slate-300 mt-1 leading-relaxed">
              {focusedApp?.description} — Setara <strong>{focusedApp?.odooEquivalent}</strong>. Di dalam arsitektur
              Dual-Repository, modul Prime berasal dari repo <code className="font-mono text-amber-300">saka-prime</code>{' '}
              dan dikunci di server dengan atribut <code className="font-mono text-amber-300">[RequiresPrimeEdition]</code>.
            </p>
            <div className="mt-4 flex flex-wrap gap-2">
              <button
                onClick={() => handleProbePrimeEndpoint('/api/prime/mrp/work-orders')}
                className="px-3 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-xs font-semibold flex items-center gap-1.5"
              >
                <Sparkles className="w-3.5 h-3.5" /> Uji Endpoint MRP II (Prime Gate)
              </button>
              <button
                onClick={() => handleProbePrimeEndpoint('/api/prime/insight/forecast')}
                className="px-3 py-1.5 rounded-lg bg-slate-700 hover:bg-slate-600 text-white text-xs font-semibold"
              >
                Uji Endpoint SAKA Insight AI
              </button>
            </div>
            {probeResult && (
              <pre className="mt-3 p-3 rounded-lg bg-slate-950/70 border border-slate-700 text-[11px] font-mono text-amber-200 overflow-x-auto">
                {probeResult}
              </pre>
            )}
          </div>

          <div className="bg-slate-900/70 rounded-xl p-4 border border-slate-700 w-full md:w-80">
            <div className="text-xs font-semibold text-amber-300 flex items-center gap-1.5 mb-2">
              <KeyRound className="w-4 h-4" /> Aktivasi File Lisensi (saka-prime.lic)
            </div>
            <form onSubmit={handleActivateLicense} className="space-y-2.5">
              <textarea
                rows={3}
                value={licenseInput}
                onChange={(e) => setLicenseInput(e.target.value)}
                placeholder='Tempel JSON isi saka-prime.lic yang ditandatangani RSA-SHA256...'
                className="w-full p-2 rounded-lg bg-slate-950 border border-slate-700 text-[11px] font-mono text-slate-200 focus:outline-none focus:border-amber-500"
              />
              <button
                type="submit"
                disabled={activating || !licenseInput.trim()}
                className="w-full py-2 rounded-lg bg-amber-600 hover:bg-amber-700 disabled:opacity-50 text-white text-xs font-semibold"
              >
                {activating ? 'Memverifikasi RSA-SHA256...' : 'Aktivasi Lisensi SAKA Prime'}
              </button>
            </form>
            <div className="mt-2 text-[10px] text-slate-400">
              Status Plugin Assembly: {primePluginLoaded ? 'Terpasang (Saka.Prime.Module.dll)' : 'Core Only'}
            </div>
          </div>
        </div>
      </div>

      {/* Add-ons Catalog (saka-addon.json) */}
      <div className="bg-white rounded-xl border border-slate-200 p-6 shadow-xs">
        <div className="flex items-center justify-between mb-4">
          <div>
            <h3 className="text-base font-bold text-slate-900 flex items-center gap-2">
              <Puzzle className="w-4 h-4 text-blue-600" />
              Daftar Add-ons Terdeteksi (<code className="font-mono text-xs">saka-addon.json</code>)
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Setiap add-on mengisolasi schema PostgreSQL tersendiri (<code className="font-mono">addon_*</code>) dan
              memperluas UI melalui slot registry.
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {addons.map((addon) => (
            <div key={addon.id} className="p-4 rounded-xl border border-slate-200 bg-slate-50/50 space-y-2">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <h4 className="font-bold text-sm text-slate-900">{addon.name}</h4>
                  <div className="text-[11px] font-mono text-slate-500">
                    {addon.id} • v{addon.version} • schema: {addon.schemaName}
                  </div>
                </div>
                {addon.requiredEdition === 'PRIME' ? (
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-amber-100 text-amber-800">
                    <Lock className="w-3 h-3" /> PRIME
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-emerald-100 text-emerald-800">
                    <CheckCircle2 className="w-3 h-3" /> CORE FREE
                  </span>
                )}
              </div>
              <p className="text-xs text-slate-600">{addon.description}</p>
              <div className="flex flex-wrap gap-1.5 pt-1">
                {addon.uiSlots.map((slot) => (
                  <span key={slot} className="px-2 py-0.5 rounded bg-white border border-slate-200 text-[10px] font-mono text-slate-600">
                    slot:{slot}
                  </span>
                ))}
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};
