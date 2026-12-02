import React, { useEffect, useState } from 'react';
import { Eye, EyeOff } from 'lucide-react';
import { apiFetch } from '../api';
import { LoginResponse } from '../types';
import { Branding, getBranding, loadBranding, onBranding, safeImage } from '../branding';

interface Props {
  onLogin: (session: LoginResponse) => void;
  onOpenDocs?: () => void;
  onOpenDbManager?: () => void;
}

interface DbList {
  activeDatabase: string;
  databases: { name: string; isActive: boolean }[];
}

const Logo: React.FC<{ brand: Branding }> = ({ brand }) => {
  const logo = safeImage(brand.logo);
  return (
    <div className="flex flex-col items-center gap-2 mb-7">
      {logo ? (
        <img src={logo} alt="" className="max-h-16 max-w-[200px] object-contain" />
      ) : (
        <div className="w-14 h-14 rounded-2xl bg-gradient-to-br from-[#00A1FF] to-[#8965E5] text-white text-2xl font-bold flex items-center justify-center shadow-lg shadow-[#00A1FF]/20">
          {brand.title.charAt(0).toUpperCase()}
        </div>
      )}
      <div className="text-xl font-semibold tracking-tight text-[#111C2D]">{brand.title}</div>
    </div>
  );
};

const field = 'w-full h-10 px-3 rounded-md border border-[#D8DEE6] bg-white text-[15px] outline-none focus:border-[#017E84] focus:ring-2 focus:ring-[#017E84]/15 transition';
const label = 'block text-[13px] font-medium text-[#374151] mb-1';

/** Password input with show/hide toggle. */
const PasswordInput: React.FC<{ value: string; onChange: (v: string) => void; autoComplete: string; id: string; required?: boolean }> = ({
  value,
  onChange,
  autoComplete,
  id,
  required = true
}) => {
  const [show, setShow] = useState(false);
  return (
    <div className="relative">
      <input id={id} type={show ? 'text' : 'password'} required={required} autoComplete={autoComplete} value={value} onChange={(e) => onChange(e.target.value)} className={`${field} pr-10`} />
      <button
        type="button"
        onClick={() => setShow((s) => !s)}
        className="absolute right-2 top-1/2 -translate-y-1/2 p-1 text-[#6B7280] hover:text-[#111C2D]"
        aria-label={show ? 'Sembunyikan password' : 'Tampilkan password'}
      >
        {show ? <EyeOff size={16} /> : <Eye size={16} />}
      </button>
    </div>
  );
};

/** First run / no database: create one (like a database selector's "Create Database"). */
const CreateDatabase: React.FC<{ onCreated: () => void; canCancel: boolean; onCancel: () => void }> = ({ onCreated, canCancel, onCancel }) => {
  const [form, setForm] = useState({ masterPassword: '', databaseName: '', companyName: '', adminEmail: 'admin', adminPassword: '', loadDemoData: false });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const set = (k: keyof typeof form, v: string | boolean) => setForm((f) => ({ ...f, [k]: v }));

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await apiFetch('/api/databases', null, {
        method: 'POST',
        body: JSON.stringify({ ...form, companyName: form.companyName.trim() || form.databaseName })
      });
      await apiFetch(`/api/databases/${encodeURIComponent(form.databaseName)}/select`, null, { method: 'POST' });
      onCreated();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal membuat database.');
    } finally {
      setBusy(false);
    }
  };

  const row = (text: string, control: React.ReactNode, id: string) => (
    <div className="grid grid-cols-1 sm:grid-cols-[150px_1fr] sm:items-center gap-1 sm:gap-3">
      <label htmlFor={id} className="text-[14px] text-[#374151]">{text}</label>
      {control}
    </div>
  );

  return (
    <form onSubmit={submit} className="w-full max-w-[520px] bg-white rounded-xl border border-[#E5EAEF] shadow-xl shadow-black/5">
      <div className="px-6 py-4 border-b border-[#E5EAEF]">
        <h1 className="text-xl font-semibold text-[#111C2D] m-0">Create Database</h1>
        <p className="text-[13px] text-[#6B7280] m-0 mt-0.5">Belum ada database. Buat database pertama untuk mulai memakai SAKA ERP.</p>
      </div>
      <div className="px-6 py-5 space-y-3">
        {row('Master Password', <PasswordInput id="mp" autoComplete="off" value={form.masterPassword} onChange={(v) => set('masterPassword', v)} />, 'mp')}
        {row(
          'Database Name',
          <input id="dbn" required pattern="[A-Za-z0-9_\-]{2,40}" title="2–40 karakter: huruf, angka, _ atau -" value={form.databaseName} onChange={(e) => set('databaseName', e.target.value)} className={field} />,
          'dbn'
        )}
        {row('Company Name', <input id="cn" value={form.companyName} placeholder="mis. PT Maju Jaya" onChange={(e) => set('companyName', e.target.value)} className={field} />, 'cn')}
        {row('Email', <input id="em" required autoComplete="username" value={form.adminEmail} onChange={(e) => set('adminEmail', e.target.value)} className={field} />, 'em')}
        {row('Password', <PasswordInput id="pw" autoComplete="new-password" value={form.adminPassword} onChange={(v) => set('adminPassword', v)} />, 'pw')}
        {row(
          'Demo Data',
          <input id="demo" type="checkbox" checked={form.loadDemoData} onChange={(e) => set('loadDemoData', e.target.checked)} className="w-4 h-4 accent-[#017E84] justify-self-start" />,
          'demo'
        )}
        {error && <div className="text-[13px] text-rose-600 bg-rose-50 border border-rose-200 rounded-md px-3 py-2">{error}</div>}
      </div>
      <div className="px-6 py-4 border-t border-[#E5EAEF] flex justify-end gap-2">
        {canCancel && (
          <button type="button" onClick={onCancel} className="h-9 px-4 rounded-md border border-[#D8DEE6] text-[14px] hover:bg-[#F3F4F6]">
            Batal
          </button>
        )}
        <button type="submit" disabled={busy} className="h-9 px-5 rounded-md bg-[#017E84] text-white text-[14px] font-medium hover:bg-[#016a6f] disabled:opacity-60">
          {busy ? 'Membuat…' : 'Continue'}
        </button>
      </div>
    </form>
  );
};

export const LoginView: React.FC<Props> = ({ onLogin, onOpenDbManager }) => {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [dbs, setDbs] = useState<DbList | null>(null);
  const [creating, setCreating] = useState(false);
  const [brand, setBrand] = useState<Branding>(getBranding());
  useEffect(() => {
    const off = onBranding(setBrand);
    void loadBranding();
    return () => {
      off();
    };
  }, []);
  const bg = safeImage(brand.loginBackground);

  const loadDbs = () =>
    apiFetch<DbList>('/api/databases', null)
      .then((res) => {
        setDbs(res);
        setCreating(res.databases.length === 0);
      })
      .catch(() => setDbs({ activeDatabase: '', databases: [] }));

  useEffect(() => {
    void loadDbs();
  }, []);

  const switchDb = async (name: string) => {
    try {
      await apiFetch(`/api/databases/${encodeURIComponent(name)}/select`, null, { method: 'POST' });
      await loadDbs();
      void loadBranding();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal memilih database.');
    }
  };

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
      setError(err instanceof Error ? err.message : 'Login gagal. Periksa email dan password.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div
      className="min-h-screen bg-[#F3F5F8] bg-cover bg-center flex flex-col items-center justify-center px-4 py-10"
      style={bg ? { backgroundImage: `url("${bg}")` } : undefined}
    >
      {creating && dbs ? (
        <>
          <Logo brand={brand} />
          <CreateDatabase
            canCancel={dbs.databases.length > 0}
            onCancel={() => setCreating(false)}
            onCreated={() => {
              setCreating(false);
              void loadDbs();
              void loadBranding();
            }}
          />
        </>
      ) : (
        <div className="w-full max-w-[360px] bg-white rounded-xl border border-[#E5EAEF] shadow-xl shadow-black/5 px-7 py-8">
          <Logo brand={brand} />
          <form onSubmit={handleSubmit} className="space-y-4">
            {dbs && dbs.databases.length > 1 && (
              <div>
                <label htmlFor="db" className={label}>Database</label>
                <select id="db" value={dbs.activeDatabase} onChange={(e) => void switchDb(e.target.value)} className={field}>
                  {dbs.databases.map((d) => (
                    <option key={d.name} value={d.name}>{d.name}</option>
                  ))}
                </select>
              </div>
            )}
            <div>
              <label htmlFor="email" className={label}>Email</label>
              <input id="email" type="text" required autoFocus autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)} className={field} />
            </div>
            <div>
              <label htmlFor="password" className={label}>Password</label>
              <PasswordInput id="password" autoComplete="current-password" value={password} onChange={setPassword} />
            </div>
            {error && <div className="text-[13px] text-rose-600 bg-rose-50 border border-rose-200 rounded-md px-3 py-2">{error}</div>}
            <button type="submit" disabled={loading} className="w-full h-10 rounded-md bg-[#017E84] text-white text-[15px] font-medium hover:bg-[#016a6f] disabled:opacity-60 transition">
              {loading ? 'Masuk…' : 'Log in'}
            </button>
          </form>
        </div>
      )}
      {!creating && (
        <div className={`mt-5 text-[12px] flex gap-4 ${bg ? 'text-white/90 bg-black/30 rounded-full px-4 py-1 backdrop-blur-sm' : 'text-[#6B7280]'}`}>
          {onOpenDbManager && (
            <button type="button" onClick={onOpenDbManager} className="hover:text-[#017E84] hover:underline">
              Manage Databases
            </button>
          )}
          <span>Powered by SAKA ERP</span>
        </div>
      )}
    </div>
  );
};
