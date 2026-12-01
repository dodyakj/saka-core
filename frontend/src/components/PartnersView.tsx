import React, { useState } from 'react';
import { Plus, Users } from 'lucide-react';
import { apiFetch, formatIDR } from '../api';
import { Partner } from '../types';

interface Props {
  token: string;
  partners: Partner[];
  onRefresh: () => Promise<void>;
  onMessage: (msg: string, isError?: boolean) => void;
}

export const PartnersView: React.FC<Props> = ({ token, partners, onRefresh, onMessage }) => {
  const [creating, setCreating] = useState(false);
  const [code, setCode] = useState('');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [isCustomer, setIsCustomer] = useState(true);
  const [isSupplier, setIsSupplier] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiFetch('/api/partners', token, {
        method: 'POST',
        body: JSON.stringify({
          code,
          name,
          email,
          phone: '',
          isCustomer,
          isSupplier,
          creditLimit: 100_000_000,
          paymentTermsDays: 30
        })
      });
      setCode('');
      setName('');
      setEmail('');
      setCreating(false);
      await onRefresh();
      onMessage('Partner CRM baru berhasil ditambahkan.');
    } catch (err) {
      onMessage(err instanceof Error ? err.message : 'Gagal menyimpan partner.', true);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="text-xs text-slate-500">Home &gt; CRM &amp; Partners</div>
          <h2 className="text-xl font-bold text-slate-900 dark:text-slate-100">Pelanggan &amp; Supplier (SAKA Core)</h2>
        </div>
        <button
          onClick={() => setCreating((v) => !v)}
          className="px-4 py-2 rounded-lg bg-[#2563EB] hover:bg-blue-700 text-white text-xs font-semibold flex items-center gap-1.5"
        >
          <Plus className="w-4 h-4" />
          {creating ? 'Batal' : 'Tambah Partner'}
        </button>
      </div>

      {creating && (
        <form onSubmit={handleSubmit} className="bg-white dark:bg-[#262933] rounded-xl border border-slate-200 dark:border-slate-700/80 p-5 max-w-xl space-y-3">
          <div className="grid grid-cols-2 gap-3">
            <input
              required
              placeholder="Kode (CUST-002)"
              value={code}
              onChange={(e) => setCode(e.target.value)}
              className="px-3 py-2 border border-slate-300 dark:border-slate-700 rounded-lg text-xs font-mono"
            />
            <input
              required
              placeholder="Nama Perusahaan"
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="px-3 py-2 border border-slate-300 dark:border-slate-700 rounded-lg text-xs dark:bg-[#1b1d24] dark:text-slate-100"
            />
          </div>
          <input
            type="email"
            placeholder="Email kontak"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            className="w-full px-3 py-2 border border-slate-300 dark:border-slate-700 rounded-lg text-xs dark:bg-[#1b1d24] dark:text-slate-100"
          />
          <div className="flex gap-4 text-xs">
            <label className="flex items-center gap-1.5">
              <input type="checkbox" checked={isCustomer} onChange={(e) => setIsCustomer(e.target.checked)} />
              Pelanggan (Customer)
            </label>
            <label className="flex items-center gap-1.5">
              <input type="checkbox" checked={isSupplier} onChange={(e) => setIsSupplier(e.target.checked)} />
              Pemasok (Supplier)
            </label>
          </div>
          <button type="submit" className="px-4 py-2 rounded-lg bg-emerald-600 text-white text-xs font-semibold">
            Simpan Partner
          </button>
        </form>
      )}

      <div className="bg-white dark:bg-[#262933] rounded-xl border border-slate-200 dark:border-slate-700/80 overflow-hidden shadow-xs">
        <table className="w-full text-xs">
          <thead className="bg-slate-50 dark:bg-[#1f222b] text-slate-600 dark:text-slate-400 uppercase font-semibold border-b border-slate-200 dark:border-slate-700/80">
            <tr>
              <th className="px-4 py-3 text-left">Kode</th>
              <th className="px-4 py-3 text-left">Nama Partner</th>
              <th className="px-4 py-3 text-left">Peran</th>
              <th className="px-4 py-3 text-left">Email</th>
              <th className="px-4 py-3 text-right">Limit Kredit</th>
              <th className="px-4 py-3 text-right">Termin</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 dark:divide-slate-700/50">
            {partners.map((p) => (
              <tr key={p.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/60">
                <td className="px-4 py-3 font-mono font-bold text-blue-700">{p.code}</td>
                <td className="px-4 py-3 font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-2">
                  <Users className="w-3.5 h-3.5 text-slate-400" />
                  {p.name}
                </td>
                <td className="px-4 py-3 space-x-1">
                  {p.isCustomer && (
                    <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-blue-100 text-blue-800">
                      Customer
                    </span>
                  )}
                  {p.isSupplier && (
                    <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-amber-100 text-amber-800">
                      Supplier
                    </span>
                  )}
                </td>
                <td className="px-4 py-3 text-slate-600 dark:text-slate-400">{p.email || '-'}</td>
                <td className="px-4 py-3 text-right font-mono tabular-nums">Rp {formatIDR(p.creditLimit)}</td>
                <td className="px-4 py-3 text-right font-mono">{p.paymentTermsDays} Hari</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
};
