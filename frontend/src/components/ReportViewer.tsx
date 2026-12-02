import React, { useEffect, useState } from 'react';
import { loadAppSettings } from '../appSettings';
import { apiFetch } from '../api';
import { printCompanyFrom, setPrintCompany } from '../printReport';
import { REPORTS, parseReportPath, resolveRefs, sessionToken } from '../reports';
import { buildPdf } from '../reportPdf';
import { CompanyDto } from '../types';

/** Full-page PDF report: /report/pdf/<report>/<rec ids>. Shown in the browser's own PDF viewer. */
export const ReportViewer: React.FC = () => {
  const [url, setUrl] = useState<string | null>(null);
  const [fileName, setFileName] = useState('report.pdf');
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let objectUrl: string | null = null;
    void (async () => {
      const route = parseReportPath(window.location.pathname);
      const def = route ? REPORTS[route.report] : undefined;
      if (!route || !def) return setError('Laporan tidak dikenal.');
      const token = sessionToken();
      if (!token) return setError('login');
      try {
        const co = await apiFetch<{ companies: CompanyDto[] }>('/api/identity/companies', token).catch(() => null);
        const user = JSON.parse(localStorage.getItem('saka_session') ?? 'null')?.user;
        const current = co?.companies.find((c) => c.id === user?.companyId) ?? co?.companies[0];
        setPrintCompany(current ? printCompanyFrom(current) : null);
        await loadAppSettings(token);
        const ids = await resolveRefs(token, def.model, route.refs);
        const docs = await def.load(token, ids);
        if (docs.length === 0) return setError('Dokumen tidak ditemukan atau Anda tidak punya akses.');
        const title = docs.length === 1 ? `${docs[0].title} - ${docs[0].number}` : `${docs[0].title} (${docs.length})`;
        document.title = title;
        setFileName(`${title.replace(/[\\/:*?"<>|]+/g, '_')}.pdf`);
        objectUrl = URL.createObjectURL(await buildPdf(docs, title));
        setUrl(objectUrl);
      } catch (e) {
        setError(e instanceof Error ? e.message : 'Gagal membuat PDF.');
      }
    })();
    return () => {
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, []);

  if (error)
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#525659] text-white text-sm">
        {error === 'login' ? (
          <span>
            Sesi tidak ditemukan. <a className="underline" href="/saka/login">Login</a> lalu buka lagi tautan ini.
          </span>
        ) : (
          error
        )}
      </div>
    );
  if (!url) return <div className="min-h-screen flex items-center justify-center bg-[#525659] text-white text-sm">Membuat PDF…</div>;
  return (
    <div className="fixed inset-0 flex flex-col bg-[#525659]">
      <iframe title={fileName} src={url} className="flex-1 w-full border-0" />
      <a
        href={url}
        download={fileName}
        className="absolute bottom-5 right-5 rounded-full bg-[#00A1FF] text-white text-[13px] font-semibold px-4 py-2 shadow-lg hover:bg-[#0090e6]"
      >
        ⬇ Download {fileName}
      </a>
    </div>
  );
};
