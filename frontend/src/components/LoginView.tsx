import React, { useEffect, useState } from 'react';
import { ShieldCheck, Lock, ArrowRight, Sparkles, Crown, Database, BookOpen } from 'lucide-react';
import { ConfigProvider, theme } from 'antd';
import { apiFetch } from '../api';
import { LoginResponse } from '../types';
import { DatabaseManagerView } from './DatabaseManagerView';
import { SAKA_VERSION } from './DocsPortalView';

interface Props {
  onLogin: (session: LoginResponse) => void;
  onOpenDocs?: () => void;
}

const DEMO_ACCOUNTS = [
  { label: 'SuperAdmin', email: 'superadmin@saka.local', pass: 'SuperAdmin@Saka2026!', role: 'SUPERADMIN' },
  { label: 'Admin', email: 'admin@saka.local', pass: 'Admin@Saka2026!', role: 'ADMIN' },
  { label: 'Sales Ops', email: 'sales@saka.local', pass: 'Sales@Saka2026!', role: 'SALES' },
  { label: 'Procurement', email: 'purchase@saka.local', pass: 'Purchase@Saka2026!', role: 'PURCHASE' }
];

export const LoginView: React.FC<Props> = ({ onLogin, onOpenDocs }) => {
  const [email, setEmail] = useState('superadmin@saka.local');
  const [password, setPassword] = useState('SuperAdmin@Saka2026!');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [activeDb, setActiveDb] = useState<string>('saka_demo');
  const [showDbManager, setShowDbManager] = useState(() =>
    window.location.pathname.includes('/database/manager')
  );

  useEffect(() => {
    void apiFetch<{ activeDatabase: string }>('/api/databases', null)
      .then((res) => setActiveDb(res.activeDatabase))
      .catch(() => {});
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError(null);
    try {
      const data = await apiFetch<LoginResponse>('/api/auth/login', null, {
        method: 'POST',
        body: JSON.stringify({ email, password })
      });
      onLogin(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Login gagal. Periksa kredensial Anda.');
    } finally {
      setLoading(false);
    }
  };

  if (showDbManager) {
    return (
      <ConfigProvider theme={{ algorithm: theme.darkAlgorithm, token: { colorPrimary: '#714B67' } }}>
        <div className="min-h-screen bg-[#151821] text-slate-100 p-6">
          <div className="max-w-4xl mx-auto bg-[#1f232e] rounded-2xl border border-slate-700 p-6 shadow-2xl">
            <DatabaseManagerView
              onBackToLogin={() => setShowDbManager(false)}
              onDatabaseSwitched={(db) => {
                setActiveDb(db);
                setShowDbManager(false);
              }}
            />
          </div>
        </div>
      </ConfigProvider>
    );
  }

  return (
    <div className="min-h-screen bg-[#151821] flex flex-col justify-center items-center p-6 relative overflow-hidden">
      <div className="absolute inset-0 bg-[radial-gradient(circle_at_top_right,#312e81_0%,transparent_45%),radial-gradient(circle_at_bottom_left,#714b67_0%,transparent_45%)] opacity-35" />

      <div className="w-full max-w-md bg-[#1f232e] text-slate-100 rounded-2xl shadow-2xl border border-slate-700/80 overflow-hidden relative z-10">
        <div className="bg-[#181b24] px-7 py-6 border-b border-slate-700/80">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-[#714B67] to-indigo-600 flex items-center justify-center font-bold text-lg shadow-inner text-white">
                S
              </div>
              <div>
                <div className="flex items-center gap-2">
                  <h1 className="text-lg font-bold tracking-tight text-white">SAKA ERP</h1>
                  <span className="px-2 py-0.5 rounded bg-purple-500/20 text-purple-300 border border-purple-400/30 font-mono text-[10px] font-bold">
                    {SAKA_VERSION}
                  </span>
                </div>
                <p className="text-xs text-slate-400">The Pillar of Modern Enterprise</p>
              </div>
            </div>
            <span className="px-2.5 py-1 rounded-full text-[11px] font-mono font-semibold bg-indigo-500/20 text-indigo-300 border border-indigo-400/30">
              DB: {activeDb}
            </span>
          </div>
        </div>

        <form onSubmit={handleSubmit} className="p-7 space-y-5">
          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider text-slate-400 mb-1.5">
              Email Perusahaan
            </label>
            <input
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-lg bg-[#151821] border border-slate-700 text-sm text-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
              required
            />
          </div>

          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider text-slate-400 mb-1.5">
              Kata Sandi
            </label>
            <input
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-lg bg-[#151821] border border-slate-700 text-sm text-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
              required
            />
          </div>

          {error && (
            <div className="p-3 rounded-lg bg-red-950/60 border border-red-700 text-red-300 text-xs font-medium">
              {error}
            </div>
          )}

          <button
            type="submit"
            disabled={loading}
            className="w-full py-2.5 px-4 bg-[#714B67] hover:bg-[#845978] disabled:opacity-60 text-white font-semibold rounded-lg text-sm flex items-center justify-center gap-2 transition"
          >
            <Lock className="w-4 h-4" />
            {loading ? 'Memverifikasi PBKDF2-SHA512...' : 'Masuk ke Workspace ERP'}
            <ArrowRight className="w-4 h-4" />
          </button>

          <div className="pt-3 border-t border-slate-700/70">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400 mb-2 flex items-center gap-1.5">
              <Sparkles className="w-3.5 h-3.5 text-amber-400" />
              Akun Demo &amp; SuperAdmin
            </p>
            <div className="grid grid-cols-2 gap-2">
              {DEMO_ACCOUNTS.map((acc) => (
                <button
                  key={acc.email}
                  type="button"
                  onClick={() => {
                    setEmail(acc.email);
                    setPassword(acc.pass);
                  }}
                  className={`px-2.5 py-2 rounded-lg border text-left transition ${
                    email === acc.email
                      ? 'border-amber-500/70 bg-amber-500/10'
                      : 'border-slate-700 hover:border-slate-500 bg-[#181b24]'
                  }`}
                >
                  <div className="text-[11px] font-semibold text-white flex items-center gap-1">
                    {acc.role === 'SUPERADMIN' && <Crown className="w-3 h-3 text-amber-400" />}
                    {acc.role}
                  </div>
                  <div className="text-[10px] text-slate-400 truncate">{acc.email}</div>
                </button>
              ))}
            </div>
            <div className="mt-2 px-2.5 py-2 rounded-lg bg-amber-500/10 border border-amber-500/30 text-[11px] font-mono text-amber-200 flex flex-col gap-0.5">
              <div className="font-semibold text-amber-300 flex items-center gap-1">
                <Crown className="w-3 h-3" /> SuperAdmin (Full Core + Prime Access):
              </div>
              <div>User: superadmin@saka.local</div>
              <div>Pass: SuperAdmin@Saka2026!</div>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-700/70 text-xs">
            <span className="flex items-center gap-1.5 text-[11px] text-slate-400">
              <ShieldCheck className="w-3.5 h-3.5 text-emerald-400" />
              PBKDF2 + Tenant Guard
            </span>
            <div className="flex items-center gap-3">
              {onOpenDocs && (
                <button
                  type="button"
                  onClick={onOpenDocs}
                  className="text-purple-300 hover:text-white font-semibold flex items-center gap-1 text-xs"
                >
                  <BookOpen className="w-3.5 h-3.5" />
                  Docs ({SAKA_VERSION})
                </button>
              )}
              <button
                type="button"
                onClick={() => setShowDbManager(true)}
                className="text-indigo-300 hover:text-white font-semibold flex items-center gap-1 text-xs"
              >
                <Database className="w-3.5 h-3.5" />
                Manage Databases
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
};
