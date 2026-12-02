/* ------------------------------------------------------------------ *
 * SAKA Print Engine (QWeb-like) — renders A4 HTML into a hidden iframe
 * and opens the browser print dialog (Print / Save as PDF).
 * ------------------------------------------------------------------ */

export interface PrintColumn {
  title: string;
  align?: 'left' | 'right' | 'center';
}

export interface PrintDoc {
  /** e.g. "Quotation", "Sales Order", "Invoice" */
  title: string;
  number: string;
  status?: string;
  partnerLabel?: string;
  partner?: string;
  partnerLines?: string[];
  meta: [string, string][];
  table?: { columns: PrintColumn[]; rows: string[][] };
  totals?: [string, string, boolean?][];
  notes?: string;
  signatures?: string[];
}

const esc = (v: unknown) =>
  String(v ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');

export const fmtIDR = (n: number) => `Rp ${Math.round(n || 0).toLocaleString('id-ID')}`;
export const fmtDate = (d?: string | null) =>
  d ? new Date(d).toLocaleDateString('id-ID', { day: '2-digit', month: 'short', year: 'numeric' }) : '-';

/** Company shown in report headers; set by the app from the company profile. */
export interface PrintCompany {
  name: string;
  logo?: string | null;
  lines: string[];
  footer?: string | null;
}
let printCompany: PrintCompany | null = null;
export const setPrintCompany = (c: PrintCompany | null) => {
  printCompany = c;
};

/** Report header lines from a company profile. */
export const printCompanyFrom = (c: {
  name: string; logo?: string | null; street?: string | null; street2?: string | null; city?: string | null; state?: string | null;
  zip?: string | null; country?: string | null; phone?: string | null; email?: string | null; website?: string | null; taxId?: string | null;
  reportFooter?: string | null;
}): PrintCompany => ({
  name: c.name,
  logo: c.logo,
  footer: c.reportFooter,
  lines: [
    c.street,
    c.street2,
    [c.city, c.state, c.zip].filter(Boolean).join(', '),
    c.country,
    [c.phone, c.email, c.website].filter(Boolean).join(' · '),
    c.taxId ? `NPWP ${c.taxId}` : ''
  ].filter((l): l is string => !!l && l.trim().length > 0)
});

/** Company + user shown on reports (also used by the PDF renderer). */
export const company = () => {
  let user = '';
  let fallback = { name: 'SAKA ERP', branch: '' };
  try {
    const s = JSON.parse(localStorage.getItem('saka_session') ?? 'null');
    user = s?.user?.fullName ?? '';
    fallback = { name: s?.user?.companyName ?? 'SAKA ERP', branch: s?.user?.branchName ?? '' };
  } catch {
    /* ignore */
  }
  return {
    name: printCompany?.name ?? fallback.name,
    lines: printCompany ? printCompany.lines : [fallback.branch].filter(Boolean),
    logo: printCompany?.logo && /^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(printCompany.logo) ? printCompany.logo : null,
    footer: printCompany?.footer ?? null,
    user
  };
};

const STYLE = `
@page { size: A4; margin: 14mm 14mm 16mm; }
* { box-sizing: border-box; }
body { font-family: 'Plus Jakarta Sans', 'Segoe UI', Arial, sans-serif; color: #1f2937; font-size: 11.5px; margin: 0; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
.doc { page-break-after: always; }
.doc:last-child { page-break-after: auto; }
.hdr { display: flex; justify-content: space-between; align-items: flex-start; border-bottom: 3px solid #714B67; padding-bottom: 10px; margin-bottom: 16px; }
.brand { display: flex; gap: 10px; align-items: center; }
.logo { width: 38px; height: 38px; border-radius: 10px; background: linear-gradient(135deg,#00A1FF,#8965E5); color: #fff; font-weight: 800; font-size: 18px; display: flex; align-items: center; justify-content: center; }
.co { font-size: 15px; font-weight: 700; color: #111C2D; }
.sub { color: #6b7280; font-size: 10.5px; }
.title { text-align: right; }
.title h1 { margin: 0; font-size: 20px; color: #714B67; letter-spacing: .3px; }
.title .num { font-size: 13px; font-weight: 700; margin-top: 2px; }
.badge { display: inline-block; margin-top: 4px; padding: 1px 8px; border-radius: 99px; border: 1px solid #c7d2fe; background: #eef2ff; color: #3730a3; font-size: 9.5px; font-weight: 700; text-transform: uppercase; }
.grid { display: grid; grid-template-columns: 1.2fr 1fr; gap: 18px; margin-bottom: 16px; }
.box { border: 1px solid #e5e7eb; border-radius: 8px; padding: 10px 12px; }
.lbl { color: #6b7280; font-size: 9.5px; text-transform: uppercase; letter-spacing: .5px; margin-bottom: 3px; }
.pname { font-size: 13px; font-weight: 700; color: #111C2D; }
.meta { width: 100%; border-collapse: collapse; }
.meta td { padding: 2px 0; vertical-align: top; }
.meta td:first-child { color: #6b7280; width: 45%; }
.meta td:last-child { font-weight: 600; }
table.lines { width: 100%; border-collapse: collapse; margin-bottom: 12px; }
table.lines th { background: #F4F7FB; color: #374151; font-size: 10px; text-transform: uppercase; letter-spacing: .4px; text-align: left; padding: 7px 8px; border-bottom: 2px solid #d1d5db; }
table.lines td { padding: 6px 8px; border-bottom: 1px solid #eef0f3; }
table.lines tr:nth-child(even) td { background: #fbfcfe; }
table.lines tr.grp td { background: #EEF2F7; font-weight: 700; }
.r { text-align: right; font-variant-numeric: tabular-nums; }
.c { text-align: center; }
.totals { margin-left: auto; width: 46%; border-collapse: collapse; }
.totals td { padding: 4px 8px; }
.totals td:last-child { text-align: right; font-variant-numeric: tabular-nums; }
.totals tr.strong td { border-top: 2px solid #111C2D; font-weight: 800; font-size: 13px; }
.notes { margin-top: 14px; padding: 8px 12px; border-left: 3px solid #00A1FF; background: #f8fafc; color: #4b5563; }
.sign { display: flex; justify-content: space-around; margin-top: 46px; text-align: center; }
.sign div { width: 30%; }
.sign .line { border-top: 1px solid #9ca3af; margin-top: 48px; padding-top: 4px; color: #6b7280; }
.foot { position: fixed; bottom: 0; left: 0; right: 0; font-size: 9px; color: #9ca3af; display: flex; justify-content: space-between; }

/* ---- screen: report preview (A4 sheets on grey) ---- */
@media screen {
  body { background: #525659; padding: 64px 0 40px; }
  .doc { background: #fff; width: 210mm; min-height: 297mm; margin: 0 auto 24px; padding: 14mm; box-shadow: 0 8px 30px rgba(0,0,0,.35); border-radius: 2px; }
  .foot { display: none; }
  .toolbar { position: fixed; top: 0; left: 0; right: 0; height: 48px; z-index: 10; display: flex; align-items: center; gap: 10px; padding: 0 18px;
             background: #323639; color: #f1f3f4; font-size: 13px; box-shadow: 0 2px 6px rgba(0,0,0,.3); }
  .toolbar .t { font-weight: 600; flex: 1; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .toolbar .muted { color: #9aa0a6; font-weight: 400; margin-left: 8px; }
  .toolbar button { border: 0; border-radius: 6px; padding: 7px 14px; font: inherit; cursor: pointer; }
  .toolbar .primary { background: #00A1FF; color: #fff; font-weight: 600; }
  .toolbar .primary:hover { background: #0090e6; }
  .toolbar .ghost { background: transparent; color: #f1f3f4; border: 1px solid #5f6368; }
  .toolbar .ghost:hover { background: #3c4043; }
}
@media print { .toolbar { display: none !important; } }
.logo-img { max-height: 56px; max-width: 160px; object-fit: contain; }
.footer { margin-top: 28px; padding-top: 8px; border-top: 1px solid #e5e7eb; font-size: 10px; color: #6b7280; text-align: center; }
`;

const header = (title: string, number: string, status?: string) => {
  const c = company();
  return `<div class="hdr">
    <div class="brand">${c.logo ? `<img class="logo-img" src="${c.logo}" alt="">` : `<div class="logo">${esc(c.name.charAt(0))}</div>`}
      <div><div class="co">${esc(c.name)}</div>${c.lines.map((l) => `<div class="sub">${esc(l)}</div>`).join('')}</div></div>
    <div class="title"><h1>${esc(title)}</h1><div class="num">${esc(number)}</div>${status ? `<div class="badge">${esc(status.replace(/_/g, ' '))}</div>` : ''}</div>
  </div>`;
};

const renderDoc = (d: PrintDoc) => `
<section class="doc">
  ${header(d.title, d.number, d.status)}
  <div class="grid">
    <div class="box">${d.partner ? `<div class="lbl">${esc(d.partnerLabel ?? 'Partner')}</div><div class="pname">${esc(d.partner)}</div>${(d.partnerLines ?? []).map((l) => `<div class="sub">${esc(l)}</div>`).join('')}` : ''}</div>
    <div class="box"><table class="meta">${d.meta.map(([k, v]) => `<tr><td>${esc(k)}</td><td>${esc(v)}</td></tr>`).join('')}</table></div>
  </div>
  ${
    d.table
      ? `<table class="lines"><thead><tr>${d.table.columns.map((c) => `<th class="${c.align === 'right' ? 'r' : c.align === 'center' ? 'c' : ''}">${esc(c.title)}</th>`).join('')}</tr></thead>
         <tbody>${d.table.rows.map((r) => `<tr>${r.map((v, i) => `<td class="${d.table!.columns[i]?.align === 'right' ? 'r' : d.table!.columns[i]?.align === 'center' ? 'c' : ''}">${esc(v)}</td>`).join('')}</tr>`).join('')}</tbody></table>`
      : ''
  }
  ${d.totals?.length ? `<table class="totals">${d.totals.map(([k, v, strong]) => `<tr class="${strong ? 'strong' : ''}"><td>${esc(k)}</td><td>${esc(v)}</td></tr>`).join('')}</table>` : ''}
  ${d.notes ? `<div class="notes">${esc(d.notes)}</div>` : ''}
  ${d.signatures?.length ? `<div class="sign">${d.signatures.map((s) => `<div><div class="line">${esc(s)}</div></div>`).join('')}</div>` : ''}
  ${company().footer ? `<div class="footer">${esc(company().footer!)}</div>` : ''}
</section>`;

function buildHtml(title: string, body: string, pages: number) {
  const c = company();
  return `<!doctype html><html lang="id"><head><meta charset="utf-8"><title>${esc(title)}</title><style>${STYLE}</style></head>
<body>
<div class="toolbar">
  <span class="t">${esc(title)}<span class="muted">${pages} halaman · ${esc(c.name)}</span></span>
  <button class="ghost" onclick="window.close()">Tutup</button>
  <button class="primary" onclick="window.print()">🖨 Print / Save PDF</button>
</div>
${body}
<div class="foot"><span>${esc(c.name)} · SAKA ERP</span><span>Dicetak ${esc(new Date().toLocaleString('id-ID'))}${c.user ? ` oleh ${esc(c.user)}` : ''}</span></div>
</body></html>`;
}

/** Fallback when pop-ups are blocked: print through a hidden iframe. */
function printViaIframe(html: string) {
  const frame = document.createElement('iframe');
  frame.setAttribute('aria-hidden', 'true');
  frame.style.cssText = 'position:fixed;right:0;bottom:0;width:0;height:0;border:0;visibility:hidden';
  document.body.appendChild(frame);
  const doc = frame.contentDocument!;
  doc.open();
  doc.write(html);
  doc.close();
  setTimeout(() => {
    frame.contentWindow?.focus();
    frame.contentWindow?.print();
    setTimeout(() => frame.remove(), 1500);
  }, 250);
}

/** Opens the report preview in a new tab , with Print / Save PDF in its toolbar. */
function openPrint(title: string, body: string, pages = 1) {
  const html = buildHtml(title, body, pages);
  const w = window.open('', '_blank');
  if (!w) {
    printViaIframe(html);
    return;
  }
  w.document.open();
  w.document.write(html);
  w.document.close();
  w.focus();
}

/** Print one or more business documents (each on its own A4 page). */
export function printDocuments(docs: PrintDoc[]) {
  if (!docs.length) return;
  const title = docs.length === 1 ? `${docs[0].title} ${docs[0].number}` : `${docs[0].title} (${docs.length})`;
  openPrint(title, docs.map(renderDoc).join(''), docs.length);
}

export interface ListReportGroup {
  label: string;
  rows: string[][];
  subtotal?: string[];
}

/** Print a tabular list report (any list view, current filter/grouping). */
export function printListReport(opts: {
  title: string;
  filters?: string[];
  columns: PrintColumn[];
  rows?: string[][];
  groups?: ListReportGroup[];
  totals?: string[];
}) {
  const { title, columns } = opts;
  const cls = (i: number) => (columns[i]?.align === 'right' ? 'r' : columns[i]?.align === 'center' ? 'c' : '');
  const tr = (r: string[], extra = '') => `<tr class="${extra}">${r.map((v, i) => `<td class="${cls(i)}">${esc(v)}</td>`).join('')}</tr>`;
  const count = opts.groups ? opts.groups.reduce((a, g) => a + g.rows.length, 0) : opts.rows?.length ?? 0;
  const body = `<section class="doc">
    ${header(title, `${count} record`)}
    ${opts.filters?.length ? `<div class="notes" style="margin:0 0 12px">Filter: ${opts.filters.map(esc).join(' · ')}</div>` : ''}
    <table class="lines"><thead><tr>${columns.map((c, i) => `<th class="${cls(i)}">${esc(c.title)}</th>`).join('')}</tr></thead><tbody>
    ${
      opts.groups
        ? opts.groups.map((g) => tr(g.subtotal ? [`${g.label} (${g.rows.length})`, ...g.subtotal.slice(1)] : [`${g.label} (${g.rows.length})`, ...columns.slice(1).map(() => '')], 'grp') + g.rows.map((r) => tr(r)).join('')).join('')
        : (opts.rows ?? []).map((r) => tr(r)).join('')
    }
    ${opts.totals ? tr(opts.totals, 'grp') : ''}
    </tbody></table></section>`;
  openPrint(title, body);
}
