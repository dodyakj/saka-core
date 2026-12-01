import React, { useState } from 'react';
import { ShieldCheck, Lock, ArrowRight, Sparkles } from 'lucide-react';
import { apiFetch } from '../api';
import { LoginResponse } from '../types';

interface Props {
  onLogin: (session: LoginResponse) => void;
}

const DEMO_ACCOUNTS = [
  { label: 'Admin (All Modules)', email: 'admin@saka.local', pass: 'Admin@Saka2026!', role: 'ADMIN' },
  { label: 'Sales Ops', email: 'sales@saka.local', pass: 'Sales@Saka2026!', role: 'SALES' },
  { label: 'Procurement', email: 'purchase@saka.local', pass: 'Purchase@Saka2026!', role: 'PURCHASE' }
];

export const LoginView: React.FC<Props> = ({ onLogin }) => {
  const [email, setEmail] = useState('admin@saka.local');
  const [password, setPassword] = useState('Admin@Saka2026!');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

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

  return (
    <div className="min-h-screen bg-slate-900 flex flex-col justify-center items-center p-6 relative overflow-hidden">
      <div className="absolute inset-0 bg-[radial-gradient(circle_at_top_right,#1e3a8a_0%,transparent_45%),radial-gradient(circle_at_bottom_left,#92400e_0%,transparent_40%)] opacity-35" />

      <div className="w-full max-w-md bg-white rounded-2xl shadow-2xl border border-slate-200 overflow-hidden relative z-10">
        <div className="bg-[#1E293B] text-white px-7 py-6 border-b border-slate-700">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-blue-600 flex items-center justify-center font-bold text-lg shadow-inner">
                S
              </div>
              <div>
                <h1 className="text-lg font-bold tracking-tight">SAKA ERP</h1>
                <p className="text-xs text-slate-300">The Pillar of Modern Enterprise</p>
              </div>
            </div>
            <span className="px-2.5 py-1 rounded-full text-[11px] font-semibold bg-emerald-500/20 text-emerald-300 border border-emerald-400/30">
              CORE Web
            </span>
          </div>
        </div>

        <form onSubmit={handleSubmit} className="p-7 space-y-5">
          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider text-slate-600 mb-1.5">
              Email Perusahaan
            </label>
            <input
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-lg border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-blue-600"
              required
            />
          </div>

          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider text-slate-600 mb-1.5">
              Kata Sandi
            </label>
            <input
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-lg border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-blue-600"
              required
            />
          </div>

          {error && (
            <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-red-700 text-xs font-medium">
              {error}
            </div>
          )}

          <button
            type="submit"
            disabled={loading}
            className="w-full py-2.5 px-4 bg-[#2563EB] hover:bg-blue-700 disabled:opacity-60 text-white font-semibold rounded-lg text-sm flex items-center justify-center gap-2 transition"
          >
            <Lock className="w-4 h-4" />
            {loading ? 'Memverifikasi PBKDF2-SHA512...' : 'Masuk ke Workspace ERP'}
            <ArrowRight className="w-4 h-4" />
          </button>

          <div className="pt-3 border-t border-slate-100">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 mb-2 flex items-center gap-1.5">
              <Sparkles className="w-3.5 h-3.5 text-amber-600" />
              Akun Demo Cepat (Sandbox Local)
            </p>
            <div className="grid grid-cols-3 gap-2">
              {DEMO_ACCOUNTS.map((acc) => (
                <button
                  key={acc.email}
                  type="button"
                  onClick={() => {
                    setEmail(acc.email);
                    setPassword(acc.pass);
                  }}
                  className="px-2 py-1.5 rounded-md border border-slate-200 hover:border-blue-400 hover:bg-blue-50 text-left transition"
                >
                  <div className="text-[11px] font-semibold text-slate-800">{acc.role}</div>
                  <div className="text-[10px] text-slate-500 truncate">{acc.email}</div>
                </button>
              ))}
            </div>
          </div>

          <div className="flex items-center gap-2 text-[11px] text-slate-500 bg-slate-50 p-2.5 rounded-lg border border-slate-200">
            <ShieldCheck className="w-4 h-4 text-emerald-600 shrink-0" />
            <span>Multi-Tenant Isolation + RBAC Server-Side + PBKDF2-SHA512 aktif.</span>
          </div>
        </form>
      </div>
    </div>
  );
};
