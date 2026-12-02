import React, { useMemo, useState } from 'react';
import { Button, Tag, Alert, Space, Table, Card, Switch, Drawer, Modal, Input, InputNumber, Select, DatePicker, Checkbox } from 'antd';
import { DownloadOutlined, FilePdfOutlined, PlusOutlined, UploadOutlined, BankOutlined, DeleteOutlined, CheckOutlined } from '@ant-design/icons';
import dayjs from 'dayjs';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  Tooltip,
  AreaChart,
  Area
} from 'recharts';
import { apiFetch, formatIDR } from '../api';
import {
  AccountingDashboardDto,
  BalanceSheetDto,
  ChartOfAccount,
  DebugLevel,
  InvoiceDto,
  JournalEntryDto
} from '../types';

export type AccountingSubTab =
  | 'dashboard'
  | 'balance-sheet'
  | 'journals'
  | 'invoices'
  | 'coa'
  | 'lock-dates'
  | 'journal-items'
  | `report/${string}`
  | `inv/${string}`;

interface Props {
  token: string;
  subTab: AccountingSubTab;
  onChangeSubTab: (t: AccountingSubTab) => void;
  dashboard: AccountingDashboardDto | null;
  balanceSheet: BalanceSheetDto | null;
  accounts: ChartOfAccount[];
  journals: JournalEntryDto[];
  invoices: InvoiceDto[];
  debugLevel: DebugLevel;
  onNavigateSales: () => void;
  onNavigatePurchase: () => void;
  onOpenInvoicing?: () => void;
  onRefresh?: () => Promise<void> | void;
  onMessage: (msg: string, isError?: boolean) => void;
}

export const AccountingView: React.FC<Props> = ({
  token,
  subTab,
  onChangeSubTab,
  dashboard,
  balanceSheet,
  accounts,
  journals,
  invoices,
  debugLevel,
  onNavigateSales,
  onNavigatePurchase,
  onOpenInvoicing,
  onRefresh,
  onMessage
}) => {
  // --- General Ledger drill-down (klik akun di COA / Balance Sheet / Journal) ---
  const [ledgerAccountId, setLedgerAccountId] = useState<string | null>(null);
  const ledgerAccount = accounts.find((a) => a.id === ledgerAccountId) ?? null;
  const ledgerRows = useMemo(() => {
    if (!ledgerAccountId) return [];
    const rows = journals
      .flatMap((j) =>
        j.lines
          .filter((l) => l.accountId === ledgerAccountId)
          .map((l) => ({ key: l.id, journal: j, line: l }))
      )
      .sort((a, b) => a.journal.postingDate.localeCompare(b.journal.postingDate));
    let running = 0;
    return rows.map((r) => {
      running += r.line.debit - r.line.credit;
      return { ...r, balance: running };
    });
  }, [ledgerAccountId, journals]);
  const openLedgerByCode = (codePrefix: string) => {
    const acc = accounts.find((a) => a.code.startsWith(codePrefix));
    if (acc) setLedgerAccountId(acc.id);
    else onMessage(`Akun ${codePrefix} tidak ditemukan di Chart of Accounts.`, true);
  };

  // --- New Journal Entry form ---
  type DraftLine = { key: number; accountId?: string; debit: number; credit: number; description: string };
  const emptyLines = (): DraftLine[] => [
    { key: 1, debit: 0, credit: 0, description: '' },
    { key: 2, debit: 0, credit: 0, description: '' }
  ];
  const [journalFormOpen, setJournalFormOpen] = useState(false);
  const [jDate, setJDate] = useState(dayjs());
  const [jRef, setJRef] = useState('');
  const [jDesc, setJDesc] = useState('');
  const [jPost, setJPost] = useState(false);
  const [jLines, setJLines] = useState<DraftLine[]>(emptyLines);
  const [saving, setSaving] = useState(false);
  const jTotalDebit = jLines.reduce((a, l) => a + (l.debit || 0), 0);
  const jTotalCredit = jLines.reduce((a, l) => a + (l.credit || 0), 0);
  const jBalanced = jTotalDebit > 0 && Math.abs(jTotalDebit - jTotalCredit) < 0.0001;
  const updateLine = (key: number, patch: Partial<DraftLine>) =>
    setJLines((ls) => ls.map((l) => (l.key === key ? { ...l, ...patch } : l)));

  const openNewJournal = () => {
    setJDate(dayjs());
    setJRef('');
    setJDesc('');
    setJPost(false);
    setJLines(emptyLines());
    setJournalFormOpen(true);
  };

  const saveJournal = async () => {
    if (!jBalanced) {
      onMessage('Total Debit dan Credit harus sama dan lebih dari 0.', true);
      return;
    }
    if (jLines.some((l) => !l.accountId && (l.debit > 0 || l.credit > 0))) {
      onMessage('Setiap baris yang berisi nominal wajib memilih akun.', true);
      return;
    }
    setSaving(true);
    try {
      await apiFetch('/api/accounting/journals', token, {
        method: 'POST',
        body: JSON.stringify({
          postingDate: jDate.format('YYYY-MM-DD'),
          referenceDoc: jRef || null,
          description: jDesc || null,
          postImmediately: jPost,
          lines: jLines
            .filter((l) => l.accountId && (l.debit > 0 || l.credit > 0))
            .map((l) => ({ accountId: l.accountId, debit: l.debit || 0, credit: l.credit || 0, description: l.description || null }))
        })
      });
      onMessage(jPost ? 'Journal Entry dibuat & diposting.' : 'Journal Entry disimpan sebagai Draft.');
      setJournalFormOpen(false);
      onChangeSubTab('journals');
      await onRefresh?.();
    } catch (err) {
      onMessage(err instanceof Error ? err.message : 'Gagal menyimpan jurnal.', true);
    } finally {
      setSaving(false);
    }
  };

  const postJournal = async (id: string) => {
    try {
      await apiFetch(`/api/accounting/journals/${id}/post`, token, { method: 'POST' });
      onMessage('Journal Entry diposting.');
      await onRefresh?.();
    } catch (err) {
      onMessage(err instanceof Error ? err.message : 'Gagal memposting jurnal.', true);
    }
  };

  const [includeDrafts, setIncludeDrafts] = useState(false);
  const [liveBs, setLiveBs] = useState<BalanceSheetDto | null>(null);
  const effectiveBs = liveBs ?? balanceSheet;

  const handleToggleDrafts = async (checked: boolean) => {
    setIncludeDrafts(checked);
    try {
      const res = await fetch(`/api/accounting/reports/balance-sheet?includeDrafts=${checked}`, {
        headers: { Authorization: `Bearer ${token}` }
      });
      if (res.ok) setLiveBs((await res.json()) as BalanceSheetDto);
    } catch {
      // keep existing
    }
  };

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
    <div className="space-y-4">
      {/* Control Panel Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-slate-700/30">
        <div className="flex items-center gap-2.5 flex-wrap">
          {subTab === 'balance-sheet' ? (
            <>
              <Button size="small" type="primary" icon={<FilePdfOutlined />} onClick={() => window.print()}>
                PDF
              </Button>
              <Button size="small" icon={<DownloadOutlined />} onClick={handleSafeCsvExport}>
                XLSX / CSV
              </Button>
              <span className="text-base font-bold ml-1">Balance Sheet</span>
            </>
          ) : (
            <>
              <Button
                size="small"
                type="primary"
                icon={<PlusOutlined />}
                onClick={subTab === 'invoices' ? (onOpenInvoicing ?? onNavigateSales) : openNewJournal}
              >
                New
              </Button>
              <span className="text-base font-bold ml-1">
                {subTab === 'dashboard'
                  ? 'Accounting Dashboard'
                  : subTab === 'journals'
                  ? 'Journal Entries'
                  : subTab === 'invoices'
                  ? 'Invoices & Bills'
                  : 'Chart of Accounts'}
              </span>
            </>
          )}
          {debugLevel !== 'off' && (
            <Tag color="geekblue" className="font-mono text-[10px]">
              model: accounting.journal_entries ({subTab})
            </Tag>
          )}
        </div>

        <Space wrap size="small">
          <Button
            size="small"
            type={subTab === 'dashboard' ? 'primary' : 'default'}
            onClick={() => onChangeSubTab('dashboard')}
          >
            Dashboard
          </Button>
          <Button
            size="small"
            type={subTab === 'balance-sheet' ? 'primary' : 'default'}
            onClick={() => onChangeSubTab('balance-sheet')}
          >
            Balance Sheet
          </Button>
          <Button
            size="small"
            type={subTab === 'journals' ? 'primary' : 'default'}
            onClick={() => onChangeSubTab('journals')}
          >
            Journals ({journals.length})
          </Button>
          <Button
            size="small"
            type={subTab === 'invoices' ? 'primary' : 'default'}
            onClick={() => onChangeSubTab('invoices')}
          >
            Invoices ({invoices.length})
          </Button>
          <Button
            size="small"
            type={subTab === 'coa' ? 'primary' : 'default'}
            onClick={() => onChangeSubTab('coa')}
          >
            COA
          </Button>
          <Button size="small" icon={<DownloadOutlined />} onClick={handleSafeCsvExport}>
            CSV Aman
          </Button>
        </Space>
      </div>

      {/* === ACCOUNTING DASHBOARD === */}
      {subTab === 'dashboard' && dashboard && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {/* Sales Journal Card */}
          <Card
            size="small"
            className="border-l-4 border-l-[#714B67] shadow-xs"
            title={<span className="text-teal-500 font-bold text-sm">Sales</span>}
            extra={<Tag color="purple">Customer Invoices</Tag>}
          >
            <div className="flex items-start justify-between mb-3">
              <Space>
                <Button size="small" type="primary" onClick={onNavigateSales}>
                  New
                </Button>
                <Button size="small" onClick={() => onChangeSubTab('invoices')}>
                  Invoices
                </Button>
              </Space>
              <div className="text-right text-xs space-y-1 font-mono tabular-nums">
                <div>
                  <span className="text-teal-500 mr-2">{dashboard.salesJournal.toValidate} To Validate</span>
                </div>
                <div>
                  <span className="text-teal-500 mr-2">{dashboard.salesJournal.unpaidCount} Unpaid</span>
                  <strong>Rp {formatIDR(dashboard.salesJournal.unpaidAmount)}</strong>
                </div>
                <div>
                  <span className="text-amber-500 mr-2">{dashboard.salesJournal.lateCount} Late</span>
                </div>
              </div>
            </div>
            <div className="h-36 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={dashboard.salesJournal.series}>
                  <XAxis dataKey="label" tick={{ fontSize: 10 }} />
                  <Tooltip formatter={(val) => `Rp ${formatIDR(Number(val ?? 0))}`} />
                  <Bar dataKey="value" fill="#14b8a6" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </Card>

          {/* Purchases Journal Card */}
          <Card
            size="small"
            className="border-l-4 border-l-indigo-500 shadow-xs"
            title={<span className="text-teal-500 font-bold text-sm">Purchases</span>}
            extra={<Tag color="blue">Vendor Bills</Tag>}
          >
            <div className="flex items-start justify-between mb-3">
              <Space>
                <Button size="small" type="primary" icon={<UploadOutlined />} onClick={onNavigatePurchase}>
                  Upload / PO
                </Button>
                <Button size="small" onClick={() => onChangeSubTab('invoices')}>
                  Bills
                </Button>
              </Space>
              <div className="text-right text-xs space-y-1 font-mono tabular-nums">
                <div>
                  <span className="text-teal-500 mr-2">{dashboard.purchaseJournal.toValidate} To Validate</span>
                </div>
                <div>
                  <span className="text-teal-500 mr-2">{dashboard.purchaseJournal.toPayCount} Bills</span>
                  <strong>Rp {formatIDR(dashboard.purchaseJournal.toPayAmount)}</strong>
                </div>
              </div>
            </div>
            <div className="h-36 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={dashboard.purchaseJournal.series}>
                  <XAxis dataKey="label" tick={{ fontSize: 10 }} />
                  <Tooltip formatter={(val) => `Rp ${formatIDR(Number(val ?? 0))}`} />
                  <Bar dataKey="value" fill="#6366f1" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </Card>

          {/* Bank Card */}
          <Card
            size="small"
            className="border-l-4 border-l-emerald-500 shadow-xs"
            title={
              <span className="text-teal-500 font-bold text-sm flex items-center gap-1.5">
                <BankOutlined /> Bank &amp; Cash
              </span>
            }
          >
            <div className="flex items-start justify-between mb-3">
              <Space>
                <Button size="small" type="primary" onClick={() => onChangeSubTab('journals')}>
                  Transactions
                </Button>
                <Button size="small" onClick={() => onChangeSubTab('balance-sheet')}>
                  {dashboard.bankJournal.toReconcile} to reconcile
                </Button>
              </Space>
              <div className="text-right text-xs space-y-1 font-mono tabular-nums">
                <div>
                  <span className="text-teal-500 mr-2">Balance</span>
                  <strong>Rp {formatIDR(dashboard.bankJournal.balance)}</strong>
                </div>
                <div>
                  <span className="text-slate-400 mr-2">Last Statement</span>
                  <span>Rp {formatIDR(dashboard.bankJournal.lastStatement)}</span>
                </div>
              </div>
            </div>
            <div className="h-32 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={dashboard.bankJournal.series}>
                  <XAxis dataKey="label" tick={{ fontSize: 10 }} />
                  <Tooltip formatter={(val) => `Rp ${formatIDR(Number(val ?? 0))}`} />
                  <Area type="monotone" dataKey="value" stroke="#714B67" fill="#714B67" fillOpacity={0.25} />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          </Card>

          {/* Miscellaneous / Inventory Valuation Card */}
          <Card
            size="small"
            className="border-l-4 border-l-amber-500 shadow-xs"
            title={<span className="text-teal-500 font-bold text-sm">Miscellaneous &amp; Inventory Ledger</span>}
          >
            <div className="flex items-start justify-between mb-4">
              <Space>
                <Button size="small" type="primary" onClick={() => onChangeSubTab('journals')}>
                  New Journal
                </Button>
                <Button size="small" onClick={() => onChangeSubTab('balance-sheet')}>
                  Balance Sheet
                </Button>
              </Space>
              <div className="text-right text-xs font-mono tabular-nums space-y-1">
                <div>
                  <span className="text-slate-400 mr-2">Inventory Asset</span>
                  <strong>Rp {formatIDR(dashboard.miscJournal.inventoryValue)}</strong>
                </div>
                <div>
                  <span className="text-emerald-500 mr-2">Posted Journals</span>
                  <strong>{dashboard.miscJournal.postedEntries}</strong>
                </div>
                <div>
                  <span className="text-amber-500 mr-2">Draft Journals</span>
                  <strong>{dashboard.miscJournal.draftEntries}</strong>
                </div>
              </div>
            </div>
          </Card>
        </div>
      )}

      {/* === BALANCE SHEET === */}
      {subTab === 'balance-sheet' && effectiveBs && (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <Space wrap>
              <Tag color="blue">As of {effectiveBs.asOfDate}</Tag>
              <Tag color="green">{includeDrafts ? 'Posted + Drafts' : 'Posted Entries'}</Tag>
              <Tag>In Rp (IDR)</Tag>
            </Space>
            <Space className="text-xs">
              <span>Include Draft Entries:</span>
              <Switch size="small" checked={includeDrafts} onChange={handleToggleDrafts} />
            </Space>
          </div>

          {effectiveBs.draftJournalsCount > 0 && !includeDrafts && (
            <Alert
              type="info"
              showIcon
              message={`There are ${effectiveBs.draftJournalsCount} unposted Journal Entries prior or included in this period.`}
            />
          )}

          <Card size="small" className="max-w-4xl mx-auto">
            <div className="space-y-1 text-xs font-mono tabular-nums">
              <div className="grid grid-cols-12 py-2 px-3 border-b border-slate-700/40 font-bold text-slate-400">
                <div className="col-span-8">Account / Category</div>
                <div className="col-span-4 text-right">Balance ({effectiveBs.asOfDate})</div>
              </div>

              <div className="grid grid-cols-12 py-2 px-3 bg-slate-500/10 font-bold">
                <div className="col-span-8">ASSETS</div>
                <div className="col-span-4 text-right"></div>
              </div>
              <div className="grid grid-cols-12 py-1.5 px-6 font-semibold">
                <div className="col-span-8">Current Assets</div>
                <div className="col-span-4 text-right"></div>
              </div>
              <div className="grid grid-cols-12 py-1.5 px-10 cursor-pointer rounded hover:bg-[#00A1FF]/10 hover:text-[#00A1FF]" onClick={() => openLedgerByCode('1101')}>
                <div className="col-span-8">▸ Bank and Cash Accounts (1101)</div>
                <div className="col-span-4 text-right">Rp {formatIDR(effectiveBs.assets.bankAndCash)}</div>
              </div>
              <div className="grid grid-cols-12 py-1.5 px-10 cursor-pointer rounded hover:bg-[#00A1FF]/10 hover:text-[#00A1FF]" onClick={() => openLedgerByCode('1103')}>
                <div className="col-span-8">▸ Receivables (1103)</div>
                <div className="col-span-4 text-right">Rp {formatIDR(effectiveBs.assets.receivables)}</div>
              </div>
              <div className="grid grid-cols-12 py-1.5 px-10 cursor-pointer rounded hover:bg-[#00A1FF]/10 hover:text-[#00A1FF]" onClick={() => openLedgerByCode('1104')}>
                <div className="col-span-8">▸ Inventory Valuation (1104)</div>
                <div className="col-span-4 text-right">Rp {formatIDR(effectiveBs.assets.inventory)}</div>
              </div>
              <div className="grid grid-cols-12 py-2 px-6 border-t border-slate-700/30 font-bold">
                <div className="col-span-8">Total Current Assets</div>
                <div className="col-span-4 text-right">Rp {formatIDR(effectiveBs.assets.totalCurrentAssets)}</div>
              </div>
              <div className="grid grid-cols-12 py-2 px-3 border-t border-b border-slate-700/40 font-bold text-sm">
                <div className="col-span-8">Total ASSETS</div>
                <div className="col-span-4 text-right text-emerald-500">
                  Rp {formatIDR(effectiveBs.assets.totalAssets)}
                </div>
              </div>

              <div className="grid grid-cols-12 py-2 px-3 bg-slate-500/10 font-bold mt-3">
                <div className="col-span-8">LIABILITIES</div>
                <div className="col-span-4 text-right"></div>
              </div>
              <div className="grid grid-cols-12 py-1.5 px-10 cursor-pointer rounded hover:bg-[#00A1FF]/10 hover:text-[#00A1FF]" onClick={() => openLedgerByCode('2101')}>
                <div className="col-span-8">▸ Accounts Payable / Accrued (2101)</div>
                <div className="col-span-4 text-right">Rp {formatIDR(effectiveBs.liabilities.payables)}</div>
              </div>
              <div className="grid grid-cols-12 py-1.5 px-10 cursor-pointer rounded hover:bg-[#00A1FF]/10 hover:text-[#00A1FF]" onClick={() => openLedgerByCode('2103')}>
                <div className="col-span-8">▸ Tax Payable (PPN 2103)</div>
                <div className="col-span-4 text-right">Rp {formatIDR(effectiveBs.liabilities.taxesPayable)}</div>
              </div>
              <div className="grid grid-cols-12 py-2 px-3 border-t border-slate-700/30 font-bold">
                <div className="col-span-8">Total LIABILITIES</div>
                <div className="col-span-4 text-right">Rp {formatIDR(effectiveBs.liabilities.totalLiabilities)}</div>
              </div>

              <div className="grid grid-cols-12 py-2 px-3 bg-slate-500/10 font-bold mt-3">
                <div className="col-span-8">EQUITY</div>
                <div className="col-span-4 text-right"></div>
              </div>
              <div className="grid grid-cols-12 py-1.5 px-10 cursor-pointer rounded hover:bg-[#00A1FF]/10 hover:text-[#00A1FF]" onClick={() => openLedgerByCode('3101')}>
                <div className="col-span-8">▸ Capital / Modal Disetor (3101)</div>
                <div className="col-span-4 text-right">Rp {formatIDR(effectiveBs.equity.equityCapital)}</div>
              </div>
              <div className="grid grid-cols-12 py-1.5 px-10">
                <div className="col-span-8">▸ Current Year Earnings (Revenue - COGS/Exp)</div>
                <div className="col-span-4 text-right">Rp {formatIDR(effectiveBs.equity.currentYearEarnings)}</div>
              </div>
              <div className="grid grid-cols-12 py-2 px-3 border-t border-b border-slate-700/40 font-bold text-sm">
                <div className="col-span-8">Total LIABILITIES + EQUITY</div>
                <div className="col-span-4 text-right text-blue-500">
                  Rp {formatIDR(effectiveBs.totalLiabilitiesAndEquity)}
                </div>
              </div>
            </div>
          </Card>
        </div>
      )}

      {/* === JOURNAL ENTRIES === */}
      {subTab === 'journals' && (
        <div className="space-y-3">
          {journals.map((j) => (
            <Card
              key={j.id}
              size="small"
              title={
                <Space>
                  <span className="font-mono font-bold">{j.journalNumber}</span>
                  <span className="text-xs text-slate-400">
                    {j.postingDate} • Ref: {j.referenceDoc || '-'}
                  </span>
                  {debugLevel !== 'off' && <Tag className="font-mono text-[10px]">{j.id.slice(0, 8)}...</Tag>}
                </Space>
              }
              extra={
                <Space>
                  <span className="font-mono tabular-nums text-xs">
                    Debit: <strong>Rp {formatIDR(j.totalDebit)}</strong> | Credit:{' '}
                    <strong>Rp {formatIDR(j.totalCredit)}</strong>
                  </span>
                  <Tag color={j.status === 'POSTED' ? 'green' : 'default'}>{j.status}</Tag>
                  {j.status !== 'POSTED' && (
                    <Button size="small" type="primary" icon={<CheckOutlined />} onClick={() => void postJournal(j.id)}>
                      Post
                    </Button>
                  )}
                </Space>
              }
            >
              {j.description && <p className="text-xs text-slate-400 mb-2">{j.description}</p>}
              <div className="space-y-1 text-xs">
                {j.lines.map((line) => {
                  const acc = accounts.find((a) => a.id === line.accountId);
                  return (
                    <div key={line.id} className="grid grid-cols-12 py-1 border-t border-slate-700/20">
                      <div
                        className="col-span-6 cursor-pointer hover:underline"
                        onClick={() => setLedgerAccountId(line.accountId)}
                        title="Buka General Ledger akun ini"
                      >
                        <span className="font-mono text-blue-500 mr-2">{acc?.code}</span>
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
            </Card>
          ))}
        </div>
      )}

      {/* === INVOICES === */}
      {subTab === 'invoices' && (
        <Table
          size="small"
          rowKey="id"
          dataSource={invoices}
          onRow={() => ({ onClick: () => onOpenInvoicing?.(), className: 'cursor-pointer' })}
          columns={[
            { title: 'Invoice No', dataIndex: 'invoiceNumber', render: (v) => <span className="font-mono font-bold text-blue-500">{v}</span> },
            { title: 'Type', dataIndex: 'invoiceType', render: (v) => <Tag color={v === 'OUT_INVOICE' ? 'green' : 'purple'}>{v}</Tag> },
            { title: 'Partner', dataIndex: 'partnerName' },
            { title: 'Invoice Date', dataIndex: 'invoiceDate', render: (v) => <span className="font-mono">{v}</span> },
            { title: 'Due Date', dataIndex: 'dueDate', render: (v) => <span className="font-mono">{v}</span> },
            { title: 'Grand Total', dataIndex: 'grandTotal', align: 'right', render: (v) => <span className="font-mono tabular-nums font-bold">Rp {formatIDR(v)}</span> },
            { title: 'Status', dataIndex: 'status', render: (v) => <Tag color={v === 'POSTED' ? 'green' : 'default'}>{v}</Tag> }
          ]}
        />
      )}

      {/* === CHART OF ACCOUNTS === */}
      {subTab === 'coa' && (
        <Table
          size="small"
          rowKey="id"
          dataSource={accounts}
          onRow={(rec) => ({ onClick: () => setLedgerAccountId(rec.id), className: 'cursor-pointer' })}
          columns={[
            { title: 'Code', dataIndex: 'code', render: (v) => <span className="font-mono font-bold">{v}</span> },
            { title: 'Account Name', dataIndex: 'name' },
            { title: 'Type', dataIndex: 'accountType', render: (v) => <Tag>{v}</Tag> },
            { title: 'Reconcilable', dataIndex: 'isReconcilable', render: (v) => (v ? 'Yes' : 'No') }
          ]}
        />
      )}

      {/* === GENERAL LEDGER DRAWER === */}
      <Drawer
        title={ledgerAccount ? `General Ledger · ${ledgerAccount.code} ${ledgerAccount.name}` : 'General Ledger'}
        placement="right"
        width={760}
        open={!!ledgerAccountId}
        onClose={() => setLedgerAccountId(null)}
      >
        {ledgerAccount && (
          <Space className="mb-3" wrap>
            <Tag>{ledgerAccount.accountType}</Tag>
            <Tag color={ledgerAccount.isReconcilable ? 'green' : 'default'}>
              {ledgerAccount.isReconcilable ? 'Reconcilable' : 'Not reconcilable'}
            </Tag>
            <Tag color="blue">
              Saldo akhir: Rp {formatIDR(ledgerRows.length ? ledgerRows[ledgerRows.length - 1].balance : 0)}
            </Tag>
          </Space>
        )}
        <Table
          size="small"
          rowKey="key"
          pagination={false}
          dataSource={ledgerRows}
          locale={{ emptyText: 'Belum ada mutasi untuk akun ini.' }}
          columns={[
            { title: 'Tanggal', render: (_, r) => <span className="font-mono">{r.journal.postingDate}</span> },
            { title: 'Jurnal', render: (_, r) => <span className="font-mono text-blue-500">{r.journal.journalNumber}</span> },
            { title: 'Keterangan', render: (_, r) => r.line.description || r.journal.description || '-' },
            { title: 'Status', render: (_, r) => <Tag color={r.journal.status === 'POSTED' ? 'green' : 'default'}>{r.journal.status}</Tag> },
            { title: 'Debit', align: 'right', render: (_, r) => <span className="font-mono tabular-nums">{r.line.debit ? formatIDR(r.line.debit) : '-'}</span> },
            { title: 'Credit', align: 'right', render: (_, r) => <span className="font-mono tabular-nums">{r.line.credit ? formatIDR(r.line.credit) : '-'}</span> },
            { title: 'Saldo', align: 'right', render: (_, r) => <span className="font-mono tabular-nums font-bold">{formatIDR(r.balance)}</span> }
          ]}
        />
      </Drawer>

      {/* === NEW JOURNAL ENTRY FORM === */}
      <Modal
        title="New Journal Entry"
        open={journalFormOpen}
        width={900}
        onCancel={() => setJournalFormOpen(false)}
        onOk={() => void saveJournal()}
        okText={jPost ? 'Save & Post' : 'Save Draft'}
        okButtonProps={{ disabled: !jBalanced, loading: saving }}
      >
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3 mb-4">
          <div>
            <div className="text-xs text-slate-500 mb-1">Accounting Date</div>
            <DatePicker className="w-full" value={jDate} onChange={(d) => d && setJDate(d)} allowClear={false} />
          </div>
          <div>
            <div className="text-xs text-slate-500 mb-1">Reference</div>
            <Input value={jRef} onChange={(e) => setJRef(e.target.value)} placeholder="mis. ADJ/2026/12/001" />
          </div>
          <div>
            <div className="text-xs text-slate-500 mb-1">Label</div>
            <Input value={jDesc} onChange={(e) => setJDesc(e.target.value)} placeholder="Keterangan jurnal" />
          </div>
        </div>
        <Table
          size="small"
          rowKey="key"
          pagination={false}
          dataSource={jLines}
          columns={[
            {
              title: 'Account',
              width: 280,
              render: (_, l) => (
                <Select
                  showSearch
                  className="w-full"
                  placeholder="Pilih akun"
                  value={l.accountId}
                  optionFilterProp="label"
                  options={accounts.map((a) => ({ value: a.id, label: `${a.code} ${a.name}` }))}
                  onChange={(v) => updateLine(l.key, { accountId: v })}
                />
              )
            },
            { title: 'Label', render: (_, l) => <Input value={l.description} onChange={(e) => updateLine(l.key, { description: e.target.value })} /> },
            {
              title: 'Debit',
              width: 150,
              render: (_, l) => (
                <InputNumber className="w-full" min={0} value={l.debit} onChange={(v) => updateLine(l.key, { debit: Number(v) || 0, credit: Number(v) ? 0 : l.credit })} />
              )
            },
            {
              title: 'Credit',
              width: 150,
              render: (_, l) => (
                <InputNumber className="w-full" min={0} value={l.credit} onChange={(v) => updateLine(l.key, { credit: Number(v) || 0, debit: Number(v) ? 0 : l.debit })} />
              )
            },
            {
              title: '',
              width: 44,
              render: (_, l) => (
                <Button size="small" type="text" danger icon={<DeleteOutlined />} disabled={jLines.length <= 2} onClick={() => setJLines((ls) => ls.filter((x) => x.key !== l.key))} />
              )
            }
          ]}
          summary={() => (
            <Table.Summary.Row>
              <Table.Summary.Cell index={0} colSpan={2}>
                <Button size="small" type="link" icon={<PlusOutlined />} onClick={() => setJLines((ls) => [...ls, { key: Date.now(), debit: 0, credit: 0, description: '' }])}>
                  Add a line
                </Button>
              </Table.Summary.Cell>
              <Table.Summary.Cell index={2}><span className="font-mono font-bold">{formatIDR(jTotalDebit)}</span></Table.Summary.Cell>
              <Table.Summary.Cell index={3}><span className="font-mono font-bold">{formatIDR(jTotalCredit)}</span></Table.Summary.Cell>
              <Table.Summary.Cell index={4} />
            </Table.Summary.Row>
          )}
        />
        <div className="flex items-center justify-between mt-3">
          <Checkbox checked={jPost} onChange={(e) => setJPost(e.target.checked)}>Post langsung</Checkbox>
          {!jBalanced && <span className="text-xs text-red-500">Debit dan Credit belum seimbang</span>}
        </div>
      </Modal>
    </div>
  );
};
