import React, { useState } from 'react';
import { ShieldCheck, ShieldAlert, Bug, CheckCircle2, Ban } from 'lucide-react';
import { apiFetch } from '../api';
import { SecurityPolicyDto } from '../types';

interface Props {
  token: string;
  policy: SecurityPolicyDto | null;
}

export const SecurityPolicyView: React.FC<Props> = ({ token, policy }) => {
  const [webhookUrl, setWebhookUrl] = useState('http://169.254.169.254/latest/meta-data/');
  const [webhookRes, setWebhookRes] = useState<string | null>(null);
  const [uploadName, setUploadName] = useState('invoice-xss.svg');
  const [uploadRes, setUploadRes] = useState<string | null>(null);

  const testSsrf = async () => {
    try {
      const r = await apiFetch<{ reason: string }>('/api/security/validate-webhook', token, {
        method: 'POST',
        body: JSON.stringify({ url: webhookUrl })
      });
      setWebhookRes(`DIIZINKAN: ${r.reason}`);
    } catch (err) {
      setWebhookRes(`DIBLOKIR OLEH SSRF GUARD: ${err instanceof Error ? err.message : 'Blocked'}`);
    }
  };

  const testUpload = async () => {
    try {
      const r = await apiFetch<{ reason: string }>('/api/security/validate-upload', token, {
        method: 'POST',
        body: JSON.stringify({ fileName: uploadName })
      });
      setUploadRes(`DIIZINKAN: ${r.reason}`);
    } catch (err) {
      setUploadRes(`DIBLOKIR OLEH UPLOAD GUARD: ${err instanceof Error ? err.message : 'Blocked'}`);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <div className="text-xs text-slate-500">Home &gt; Pengaturan &gt; Keamanan, CVE &amp; Responsible Disclosure</div>
        <h2 className="text-xl font-bold text-slate-900">Arsitektur Keamanan &amp; Kebijakan CVE SAKA ERP</h2>
        <p className="text-xs text-slate-500 mt-1">
          Diselaraskan dengan standar keamanan ERP modern (<code className="font-mono">odoo.com/id_ID/security-report#non-qualifying</code>).
        </p>
      </div>

      {policy && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          <div className="bg-white rounded-xl border border-slate-200 p-5 space-y-3 shadow-xs">
            <h3 className="font-bold text-sm text-slate-900 flex items-center gap-2">
              <ShieldCheck className="w-4 h-4 text-emerald-600" /> Kontrol Keamanan Teknis (Aktif di Server)
            </h3>
            <ul className="space-y-2 text-xs text-slate-700">
              {policy.hardeningControls.map((ctrl) => (
                <li key={ctrl} className="flex items-start gap-2">
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                  <span>{ctrl}</span>
                </li>
              ))}
            </ul>

            <div className="pt-3 border-t border-slate-200">
              <h4 className="font-bold text-xs uppercase tracking-wider text-slate-700 flex items-center gap-1.5 mb-2">
                <Bug className="w-3.5 h-3.5 text-blue-600" /> Cakupan Valid / In-Scope CVE (SLA {policy.triageSlaHours} Jam)
              </h4>
              <ul className="space-y-1 text-xs text-slate-600 list-disc pl-5">
                {policy.inScopeCveCategories.map((c) => (
                  <li key={c}>{c}</li>
                ))}
              </ul>
            </div>
          </div>

          <div className="bg-white rounded-xl border border-slate-200 p-5 space-y-3 shadow-xs">
            <h3 className="font-bold text-sm text-slate-900 flex items-center gap-2">
              <ShieldAlert className="w-4 h-4 text-amber-600" /> Non-Qualifying Vulnerabilities (Do Not Report as CVE)
            </h3>
            <ul className="space-y-1.5 text-xs text-slate-600 max-h-72 overflow-y-auto pr-1">
              {policy.nonQualifyingCategories.map((item) => (
                <li key={item} className="flex items-start gap-2">
                  <Ban className="w-3.5 h-3.5 text-slate-400 shrink-0 mt-0.5" />
                  <span>{item}</span>
                </li>
              ))}
            </ul>
          </div>
        </div>
      )}

      {/* Live Security Guard Testers */}
      <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-xs space-y-4">
        <h3 className="font-bold text-sm text-slate-900">Simulasi Uji Kontrol Keamanan Live (API Server)</h3>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="p-4 rounded-lg bg-slate-50 border border-slate-200 space-y-2">
            <label className="block text-xs font-semibold text-slate-700">
              1. Uji SSRF Guard (Coba file://, 127.0.0.1, atau 169.254.169.254)
            </label>
            <div className="flex gap-2">
              <input
                value={webhookUrl}
                onChange={(e) => setWebhookUrl(e.target.value)}
                className="flex-1 px-2.5 py-1.5 border border-slate-300 rounded text-xs font-mono"
              />
              <button
                onClick={testSsrf}
                className="px-3 py-1.5 rounded bg-slate-800 text-white text-xs font-semibold"
              >
                Uji URL
              </button>
            </div>
            {webhookRes && <div className="text-[11px] font-mono text-slate-700">{webhookRes}</div>}
          </div>

          <div className="p-4 rounded-lg bg-slate-50 border border-slate-200 space-y-2">
            <label className="block text-xs font-semibold text-slate-700">
              2. Uji Upload Guard (Coba .svg / .html sebagai non-admin vs admin)
            </label>
            <div className="flex gap-2">
              <input
                value={uploadName}
                onChange={(e) => setUploadName(e.target.value)}
                className="flex-1 px-2.5 py-1.5 border border-slate-300 rounded text-xs font-mono"
              />
              <button
                onClick={testUpload}
                className="px-3 py-1.5 rounded bg-slate-800 text-white text-xs font-semibold"
              >
                Uji File
              </button>
            </div>
            {uploadRes && <div className="text-[11px] font-mono text-slate-700">{uploadRes}</div>}
          </div>
        </div>
      </div>
    </div>
  );
};
