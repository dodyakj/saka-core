import React, { useEffect, useState } from 'react';
import { ShieldCheck, Lock, ArrowRight, Database, BookOpen } from 'lucide-react';
import { apiFetch } from '../api';
import { LoginResponse } from '../types';
import { SAKA_VERSION } from './DocsPortalView';

interface Props {
  onLogin: (session: LoginResponse) => void;
  onOpenDocs?: () => void;
  onOpenDbManager?: () => void;
}


export const LoginView: React.FC<Props> = ({ onLogin, onOpenDocs, onOpenDbManager }) => {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [activeDb, setActiveDb] = useState<string>('saka_demo');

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

  return (
    <div className="min-h-screen grid grid-cols-12 bg-white text-[#111C2D]">
      {/* Left MaterialM Promo Showcase Panel */}
      <div className="hidden lg:flex lg:col-span-5 bg-[#111C2D] relative overflow-hidden flex-col justify-center items-center px-10 py-12 text-white">
        {/* MaterialM Decorative Geometric Rings */}
        <div
          className="absolute rounded-full pointer-events-none"
          style={{
            width: 640,
            height: 640,
            border: '110px solid #0B2947',
            top: '-28%',
            left: '-22%'
          }}
        />
        <div
          className="absolute rounded-full pointer-events-none opacity-25"
          style={{
            width: 420,
            height: 420,
            border: '80px solid #00A1FF',
            bottom: '-18%',
            right: '-18%'
          }}
        />

        <div className="saka-login-panel relative z-10 max-w-md space-y-6">
          <div className="flex items-center gap-2.5">
            <span className="px-3 py-1 rounded-full bg-[#00A1FF]/20 text-[#5EC4FF] border border-[#00A1FF]/40 font-mono text-xs font-bold">
              {SAKA_VERSION}
            </span>
            <span className="px-3 py-1 rounded-full bg-[#FFB900]/20 text-[#FFD154] border border-[#FFB900]/35 font-mono text-xs font-bold">
              CORE + PRIME EDITION
            </span>
          </div>

          <h1 className="text-[38px] font-bold leading-tight tracking-tight text-white m-0">
            Welcome to SAKA ERP
          </h1>

          <p className="text-slate-300 text-base leading-relaxed font-normal m-0">
            Enterprise ERP modern berbasis Dual-Repository (<code className="text-[#5EC4FF]">saka-core</code> &amp;{' '}
            <code className="text-[#5EC4FF]">saka-prime</code>) dengan alur kerja ERP modern, Inline Autosave Forms,
            Developer Field Inspector (<code className="text-[#5EC4FF]">?debug=1</code>), &amp; AI Financial Copilot.
          </p>

          <div className="grid grid-cols-2 gap-3 pt-2 text-xs">
            <div className="p-3.5 rounded-xl bg-white/5 border border-white/10">
              <div className="font-bold text-white mb-0.5">Active Database</div>
              <div className="font-mono text-[#5EC4FF]">{activeDb}</div>
            </div>
            <div className="p-3.5 rounded-xl bg-white/5 border border-white/10">
              <div className="font-bold text-white mb-0.5">Security Standard</div>
              <div className="text-emerald-300 font-medium">PBKDF2 · Tenant Guard</div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3 pt-2">
            {onOpenDocs && (
              <button
                type="button"
                onClick={onOpenDocs}
                className="h-10 px-5 rounded-full bg-[#00A1FF] hover:bg-[#008EE6] text-white font-semibold text-sm flex items-center gap-2 transition shadow-md"
              >
                <BookOpen className="w-4 h-4" />
                Baca Dokumentasi ({SAKA_VERSION})
              </button>
            )}
            <button
              type="button"
              onClick={onOpenDbManager}
              className="h-10 px-5 rounded-full bg-white/10 hover:bg-white/20 text-white font-semibold text-sm flex items-center gap-2 transition border border-white/15"
            >
              <Database className="w-4 h-4" />
              Database Manager
            </button>
          </div>
        </div>
      </div>

      {/* Right MaterialM Clean Light Sign In Canvas */}
      <div className="saka-login-panel col-span-12 lg:col-span-7 flex flex-col justify-center items-center px-6 sm:px-12 py-10 bg-white">
        <div className="w-full max-w-[440px] space-y-6">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-3">
              <div className="w-11 h-11 rounded-2xl bg-gradient-to-br from-[#00A1FF] to-[#8965E5] flex items-center justify-center font-bold text-xl text-white shadow-md">
                S
              </div>
              <div>
                <div className="flex items-center gap-2">
                  <span className="text-xl font-bold text-[#111C2D]">Sign In</span>
                  <span className="px-2 py-0.5 rounded-full bg-[#8965E5]/12 text-[#714B67] font-mono text-[10px] font-bold">
                    {SAKA_VERSION}
                  </span>
                </div>
                <p className="text-xs text-[#5A6A85] m-0">Masuk ke SAKA Enterprise Workspace Anda</p>
              </div>
            </div>

            <span className="lg:hidden px-2.5 py-1 rounded-full text-[11px] font-mono font-semibold bg-[#00A1FF]/12 text-[#00A1FF]">
              DB: {activeDb}
            </span>
          </div>

          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label className="block text-sm font-semibold text-[#111C2D] mb-1.5">
                Email / Username
              </label>
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="w-full h-11 px-4 rounded-full bg-white border border-[#E0E6EB] text-sm text-[#111C2D] placeholder-[#94A3B8] focus:outline-none focus:border-[#00A1FF] focus:ring-2 focus:ring-[#00A1FF]/20 transition"
                required
              />
            </div>

            <div>
              <label className="block text-sm font-semibold text-[#111C2D] mb-1.5">
                Kata Sandi
              </label>
              <input
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="w-full h-11 px-4 rounded-full bg-white border border-[#E0E6EB] text-sm text-[#111C2D] placeholder-[#94A3B8] focus:outline-none focus:border-[#00A1FF] focus:ring-2 focus:ring-[#00A1FF]/20 transition"
                required
              />
            </div>

            {error && (
              <div className="p-3.5 rounded-xl bg-[#FF6692]/12 border border-[#FF6692]/30 text-[#C82357] text-xs font-medium">
                {error}
              </div>
            )}

            <button
              type="submit"
              disabled={loading}
              className="w-full h-11 px-5 rounded-full bg-[#00A1FF] hover:bg-[#008EE6] disabled:opacity-60 text-white font-semibold text-sm flex items-center justify-center gap-2 transition shadow-sm"
            >
              <Lock className="w-4 h-4" />
              {loading ? 'Memverifikasi PBKDF2-SHA512...' : 'Sign In ke Workspace ERP'}
              <ArrowRight className="w-4 h-4" />
            </button>
          </form>


          <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[#E0E6EB] text-xs text-[#5A6A85]">
            <span className="flex items-center gap-1.5 text-[11px]">
              <ShieldCheck className="w-3.5 h-3.5 text-[#00CEB6]" />
              RSA-SHA256 &amp; Tenant Isolation
            </span>
            <div className="flex items-center gap-4">
              {onOpenDocs && (
                <button
                  type="button"
                  onClick={onOpenDocs}
                  className="text-[#8965E5] hover:text-[#6B46D9] font-semibold flex items-center gap-1"
                >
                  <BookOpen className="w-3.5 h-3.5" />
                  Docs ({SAKA_VERSION})
                </button>
              )}
              <button
                type="button"
                onClick={onOpenDbManager}
                className="text-[#00A1FF] hover:text-[#008EE6] font-semibold flex items-center gap-1"
              >
                <Database className="w-3.5 h-3.5" />
                Manage Databases
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
