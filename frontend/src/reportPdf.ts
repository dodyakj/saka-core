/* PDF rendering of business documents (PrintDoc → real vector PDF via pdfmake, loaded on demand). */
import type { Content, TDocumentDefinitions } from 'pdfmake/interfaces';
import { PrintDoc, company } from './printReport';

const PRIMARY = '#714B67';
const MUTED = '#6b7280';

/** pdfmake reads PNG/JPEG only: re-encode any logo (e.g. WebP) as PNG. */
async function toPng(dataUrl: string | null): Promise<string | null> {
  if (!dataUrl) return null;
  if (/^data:image\/(png|jpeg);base64,/.test(dataUrl)) return dataUrl;
  try {
    const img = new Image();
    img.src = dataUrl;
    await img.decode();
    const c = document.createElement('canvas');
    c.width = img.naturalWidth;
    c.height = img.naturalHeight;
    c.getContext('2d')!.drawImage(img, 0, 0);
    return c.toDataURL('image/png');
  } catch {
    return null;
  }
}

const docContent = (d: PrintDoc, logo: string | null, last: boolean): Content[] => {
  const c = company();
  const out: Content[] = [
    {
      columns: [
        logo
          ? { image: logo, fit: [70, 42], width: 76 }
          : { width: 34, canvas: [{ type: 'rect', x: 0, y: 0, w: 30, h: 30, r: 7, color: '#00A1FF' }] },
        {
          width: '*',
          stack: [{ text: c.name, bold: true, fontSize: 13, color: '#111C2D' }, ...c.lines.map((l) => ({ text: l, fontSize: 8, color: MUTED }))]
        },
        {
          width: 'auto',
          alignment: 'right',
          stack: [
            { text: d.title, fontSize: 17, bold: true, color: PRIMARY },
            { text: d.number, bold: true, fontSize: 11, margin: [0, 2, 0, 0] },
            ...(d.status ? [{ text: d.status.replace(/_/g, ' ').toUpperCase(), fontSize: 7.5, bold: true, color: '#3730a3', margin: [0, 3, 0, 0] as [number, number, number, number] }] : [])
          ]
        }
      ],
      columnGap: 10
    },
    { canvas: [{ type: 'line', x1: 0, y1: 6, x2: 515, y2: 6, lineWidth: 2.2, lineColor: PRIMARY }], margin: [0, 0, 0, 12] },
    {
      columns: [
        {
          width: '55%',
          table: {
            widths: ['*'],
            body: [
              [
                d.partner
                  ? {
                      stack: [
                        { text: (d.partnerLabel ?? 'Partner').toUpperCase(), fontSize: 7.5, color: MUTED, characterSpacing: 0.4 },
                        { text: d.partner, bold: true, fontSize: 11, margin: [0, 2, 0, 0] },
                        ...(d.partnerLines ?? []).map((l) => ({ text: l, fontSize: 8.5, color: MUTED }))
                      ],
                      margin: [4, 4, 4, 4]
                    }
                  : { text: '', margin: [4, 4, 4, 4] }
              ]
            ]
          },
          layout: boxLayout
        },
        {
          width: '*',
          table: {
            widths: ['*'],
            body: [
              [
                {
                  table: { widths: ['45%', '*'], body: d.meta.map(([k, v]) => [{ text: k, color: MUTED }, { text: v, bold: true }]) },
                  layout: 'noBorders',
                  margin: [4, 3, 4, 3]
                }
              ]
            ]
          },
          layout: boxLayout
        }
      ],
      columnGap: 14,
      margin: [0, 0, 0, 14]
    }
  ];

  if (d.table) {
    const cols = d.table.columns;
    // the column with the longest text (usually the description) takes the free width
    const avg = (i: number) => d.table!.rows.reduce((n, r) => n + (r[i]?.length ?? 0), 0) / Math.max(1, d.table!.rows.length);
    const wide = cols.reduce((best, c, i) => (c.align !== 'right' && avg(i) > avg(best) ? i : best), 0);
    out.push({
      table: {
        headerRows: 1,
        widths: cols.map((_, i) => (i === wide ? '*' : 'auto')),
        body: [
          cols.map((col) => ({ text: col.title.toUpperCase(), bold: true, fontSize: 8, color: '#374151', fillColor: '#F4F7FB', alignment: col.align ?? 'left' })),
          ...d.table.rows.map((r, ri) =>
            r.map((v, i) => ({ text: v, alignment: cols[i]?.align ?? 'left', fillColor: ri % 2 ? '#fbfcfe' : undefined }))
          )
        ]
      },
      layout: {
        hLineWidth: (i: number) => (i === 1 ? 1.5 : 0.5),
        vLineWidth: () => 0,
        hLineColor: (i: number) => (i === 1 ? '#d1d5db' : '#eef0f3'),
        paddingTop: () => 5,
        paddingBottom: () => 5
      },
      margin: [0, 0, 0, 10]
    });
  }

  if (d.totals?.length) {
    out.push({
      columns: [
        { width: '*', text: '' },
        {
          width: 240,
          table: {
            widths: ['*', 'auto'],
            body: d.totals.map(([k, v, strong]) => [
              { text: k, bold: !!strong, fontSize: strong ? 11 : 9.5 },
              { text: v, bold: !!strong, fontSize: strong ? 11 : 9.5, alignment: 'right' }
            ])
          },
          layout: {
            hLineWidth: (i: number) => (d.totals![i]?.[2] ? 1.5 : 0),
            vLineWidth: () => 0,
            hLineColor: () => '#111C2D'
          }
        }
      ]
    });
  }
  if (d.notes) out.push({ text: d.notes, margin: [0, 14, 0, 0], color: '#4b5563', fontSize: 9 });
  if (d.signatures?.length) {
    out.push({
      columns: d.signatures.map((sname) => ({
        width: '*',
        alignment: 'center',
        stack: [
          { canvas: [{ type: 'line', x1: 30, y1: 0, x2: 130, y2: 0, lineWidth: 0.7, lineColor: '#9ca3af' }], margin: [0, 54, 0, 3] },
          { text: sname, color: MUTED, fontSize: 9 }
        ]
      })),
      margin: [0, 24, 0, 0]
    });
  }
  if (c.footer) out.push({ text: c.footer, fontSize: 8, color: MUTED, alignment: 'center', margin: [0, 22, 0, 0] });
  if (!last) out.push({ text: '', pageBreak: 'after' });
  return out;
};

const boxLayout = {
  hLineWidth: () => 0.7,
  vLineWidth: () => 0.7,
  hLineColor: () => '#e5e7eb',
  vLineColor: () => '#e5e7eb'
};

export async function buildPdf(docs: PrintDoc[], title: string): Promise<Blob> {
  const [{ default: pdfMake }, fonts] = await Promise.all([import('pdfmake/build/pdfmake'), import('pdfmake/build/vfs_fonts')]);
  // vfs_fonts exports differ between bundles
  const f = fonts as unknown as { default?: { pdfMake?: { vfs: unknown }; vfs?: unknown }; pdfMake?: { vfs: unknown }; vfs?: unknown };
  (pdfMake as unknown as { vfs: unknown }).vfs = f.default?.pdfMake?.vfs ?? f.default?.vfs ?? f.pdfMake?.vfs ?? f.vfs ?? f.default;
  const c = company();
  const logo = await toPng(c.logo);
  const def: TDocumentDefinitions = {
    pageSize: 'A4',
    pageMargins: [40, 40, 40, 46],
    info: { title, author: c.name, creator: 'SAKA ERP' },
    defaultStyle: { fontSize: 9.5, color: '#1f2937' },
    content: docs.flatMap((d, i) => docContent(d, logo, i === docs.length - 1)),
    footer: (page: number, pages: number) => ({
      columns: [
        { text: `${c.name} · SAKA ERP`, fontSize: 7.5, color: '#9ca3af' },
        { text: `Halaman ${page} / ${pages}`, fontSize: 7.5, color: '#9ca3af', alignment: 'right' }
      ],
      margin: [40, 14, 40, 0]
    })
  };
  // pdfmake 0.2 takes a callback (newer typings describe the 0.3 promise API)
  const pdf = pdfMake.createPdf(def) as unknown as { getBlob: (cb: (b: Blob) => void) => void };
  return new Promise((resolve) => pdf.getBlob(resolve));
}
