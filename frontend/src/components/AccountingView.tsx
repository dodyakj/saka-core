import React, { useState } from 'react';
import { BookOpen, Download, FileText } from 'lucide-react';
import { formatIDR } from '../api';
import { ChartOfAccount, InvoiceDto, JournalEntryDto } from '../types';

interface Props {
  token: string;
  accounts: ChartOfAccount[];
  journals: JournalEntryDto[];
  invoices: InvoiceDto[];
  onMessage: (msg: string, isError?: boolean) => void;
}

export const AccountingView: React.FC<Props> = ({ token, accounts, journals, invoices, onMessage }) => {
  const [tab, setTab] = useState<'journals' | 'invoices' | 'coa'>('journals');

  const handleSafeCsvExport = async () => {
    try {
      const res = await fetch('/api/accounting/export/journals.csv', {
        headers: { Authorization: `Bearer ${token}` }
      });
      if (!res.ok) throw new Error('Ekspor CSV gagal');
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'saka-journals-safe.csv';
      a.click();
      URL.revokeObjectURL(url);
      onMessage('Ekspor CSV selesai dengan sanitasi anti-formula injection (SpreadsheetExportSanitizer).');
    } catch (err) {
      onMessage(err instanceof Error ? err.message : 'Ekspor gagal.', true);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="text-xs text-slate-500">Home &gt; Keuangan &gt; Invoicing &amp; Basic Accounting</div>
          <h2 className="text-xl font-bold text-slate-900">Akuntansi Dasar &amp; Buku Besar (SAKA Core)</h2>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            onClick={() => setTab('journals')}
            className={`px-3.5 py-2 rounded-lg text-xs font-semibold border ${
              tab === 'journals' ? 'bg-blue-600 text-white border-blue-600' : 'bg-white text-slate-700 border-slate-300'
            }`}
          >
            Jurnal Umum ({journals.length})
          </button>
          <button
            onClick={() => setTab('invoices')}
            className={`px-3.5 py-2 rounded-lg text-xs font-semibold border flex items-center gap-1.5 ${
              tab === 'invoices' ? 'bg-blue-600 text-white border-blue-600' : 'bg-white text-slate-700 border-slate-300'
            }`}
          >
            <FileText className="w-3.5 h-3.5" /> Faktur ({invoices.length})
          </button>
          <button
            onClick={() => setTab('coa')}
            className={`px-3.5 py-2 rounded-lg text-xs font-semibold border flex items-center gap-1.5 ${
              tab === 'coa' ? 'bg-blue-600 text-white border-blue-600' : 'bg-white text-slate-700 border-slate-300'
            }`}
          >
            <BookOpen className="w-3.5 h-3.5" /> Chart of Accounts
          </button>
          <button
            onClick={handleSafeCsvExport}
            className="px-3.5 py-2 rounded-lg bg-slate-800 hover:bg-slate-900 text-white text-xs font-semibold flex items-center gap-1.5"
          >
            <Download className="w-3.5 h-3.5" /> Ekspor CSV Aman
          </button>
        </div>
      </div>

      {tab === 'journals' && (
        <div className="space-y-3">
          {journals.map((j) => (
            <div key={j.id} className="bg-white rounded-xl border border-slate-200 p-4 shadow-xs">
              <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-100">
                <div>
                  <span className="font-mono font-bold text-sm text-slate-900 mr-2">{j.journalNumber}</span>
                  <span className="text-xs text-slate-500">
                    {j.postingDate} • Ref: <span className="font-mono">{j.referenceDoc || '-'}</span>
                  </span>
                  {j.description && <p className="text-xs text-slate-600 mt-0.5">{j.description}</p>}
                </div>
                <div className="flex items-center gap-3">
                  <span className="font-mono tabular-nums text-xs text-slate-700">
                    Debit: <strong>Rp {formatIDR(j.totalDebit)}</strong> | Credit:{' '}
                    <strong>Rp {formatIDR(j.totalCredit)}</strong>
                  </span>
                  <span className="px-2.5 py-0.5 rounded-full text-[10px] font-semibold bg-emerald-100 text-emerald-800">
                    {j.status}
                  </span>
                </div>
              </div>
              <div className="mt-2 space-y-1 text-xs">
                {j.lines.map((line) => {
                  const acc = accounts.find((a) => a.id === line.accountId);
                  return (
                    <div key={line.id} className="grid grid-cols-12 py-1 text-slate-700">
                      <div className="col-span-6">
                        <span className="font-mono text-blue-700 mr-2">{acc?.code}</span>
                        <span>{acc?.name}</span>
                        {line.description && <span className="text-slate-400 ml-2">— {line.description}</span>}
                      </div>
                      <div className="col-span-3 text-right font-mono tabular-nums">
                        {line.debit > 0 ? `Rp ${formatIDR(line.debit)}` : '-'}
                      </div>
                      <div className="col-span-3 text-right font-mono tabular-nums">
                        {line.credit > 0 ? `Rp ${formatIDR(line.credit)}` : '-'}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          ))}
        </div>
      )}

      {tab === 'invoices' && (
        <div className="bg-white rounded-xl border border-slate-200 overflow-hidden shadow-xs">
          <table className="w-full text-xs">
            <thead className="bg-slate-50 text-slate-600 uppercase font-semibold border-b border-slate-200">
              <tr>
                <th className="px-4 py-3 text-left">Nomor Faktur</th>
                <th className="px-4 py-3 text-left">Tipe</th>
                <th className="px-4 py-3 text-left">Partner</th>
                <th className="px-4 py-3 text-left">Jatuh Tempo</th>
                <th className="px-4 py-3 text-right">Grand Total</th>
                <th className="px-4 py-3 text-center">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {invoices.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-4 py-6 text-center text-slate-500">
                    Posting Surat Jalan (Sales) atau Penerimaan Barang (Purchase) untuk menerbitkan faktur otomatis.
                  </td>
                </tr>
              ) : (
                invoices.map((inv) => (
                  <tr key={inv.id} className="hover:bg-slate-50">
                    <td className="px-4 py-3 font-mono font-bold text-blue-700">{inv.invoiceNumber}</td>
                    <td className="px-4 py-3">{inv.invoiceType}</td>
                    <td className="px-4 py-3 font-medium">{inv.partnerName}</td>
                    <td className="px-4 py-3 font-mono">{inv.dueDate}</td>
                    <td className="px-4 py-3 text-right font-mono tabular-nums font-bold">
                      Rp {formatIDR(inv.grandTotal)}
                    </td>
                    <td className="px-4 py-3 text-center">
                      <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-emerald-100 text-emerald-800">
                        {inv.status}
                      </span>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      )}

      {tab === 'coa' && (
        <div className="bg-white rounded-xl border border-slate-200 overflow-hidden shadow-xs">
          <table className="w-full text-xs">
            <thead className="bg-slate-50 text-slate-600 uppercase font-semibold border-b border-slate-200">
              <tr>
                <th className="px-4 py-3 text-left">Kode Akun</th>
                <th className="px-4 py-3 text-left">Nama Akun</th>
                <th className="px-4 py-3 text-left">Tipe</th>
                <th className="px-4 py-3 text-center">Rekonsiliasi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {accounts.map((a) => (
                <tr key={a.id} className="hover:bg-slate-50">
                  <td className="px-4 py-2.5 font-mono font-bold text-slate-900">{a.code}</td>
                  <td className="px-4 py-2.5">{a.name}</td>
                  <td className="px-4 py-2.5">
                    <span className="px-2 py-0.5 rounded bg-slate-100 font-mono text-[10px]">{a.accountType}</span>
                  </td>
                  <td className="px-4 py-2.5 text-center">{a.isReconcilable ? 'Ya' : 'Tidak'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
};
