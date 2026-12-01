import React from 'react';
import { Button, Tooltip } from 'antd';
import {
  CheckCircleOutlined,
  CloudUploadOutlined,
  ExclamationCircleOutlined,
  HistoryOutlined,
  QuestionCircleOutlined,
  SyncOutlined,
  UndoOutlined
} from '@ant-design/icons';
import { DebugLevel } from '../types';

export type AutosaveStatus = 'idle' | 'dirty' | 'saving' | 'saved' | 'error';

export interface OdooFieldMetaProps {
  label: string;
  model: string;
  field: string;
  type: string;
  dbTable?: string;
  dbColumn?: string;
  relation?: string;
  required?: boolean;
  readonly?: boolean;
  help?: string;
  debugLevel: DebugLevel;
}

/**
 * Odoo-style field label with Developer Mode (?debug=1) technical inspector tooltip.
 */
export const OdooFieldLabel: React.FC<OdooFieldMetaProps> = ({
  label,
  model,
  field,
  type,
  dbTable,
  dbColumn,
  relation,
  required,
  readonly,
  help,
  debugLevel
}) => {
  if (debugLevel === 'off') {
    return (
      <span className="text-xs font-semibold text-[#5A6A85] dark:text-slate-300">
        {label}
        {required && <span className="text-rose-500 ml-0.5">*</span>}
      </span>
    );
  }

  const tooltipContent = (
    <div className="font-mono text-[11px] leading-relaxed space-y-1 p-0.5 min-w-[230px]">
      <div className="font-bold text-amber-300 border-b border-slate-600 pb-1 mb-1">
        {label}
      </div>
      <div>
        <span className="text-slate-400">Field: </span>
        <span className="text-cyan-300 font-semibold">{field}</span>
      </div>
      <div>
        <span className="text-slate-400">Object: </span>
        <span className="text-emerald-300">{model}</span>
      </div>
      {dbTable && (
        <div>
          <span className="text-slate-400">DB Table: </span>
          <span className="text-slate-200">{dbTable}</span>
        </div>
      )}
      {dbColumn && (
        <div>
          <span className="text-slate-400">DB Column: </span>
          <span className="text-slate-200">{dbColumn}</span>
        </div>
      )}
      <div>
        <span className="text-slate-400">Type: </span>
        <span className="text-violet-300">{type}</span>
      </div>
      {relation && (
        <div>
          <span className="text-slate-400">Relation: </span>
          <span className="text-pink-300">{relation}</span>
        </div>
      )}
      <div>
        <span className="text-slate-400">Modifiers: </span>
        <span className="text-slate-200">
          {required ? 'required=True' : 'required=False'}, {readonly ? 'readonly=True' : 'readonly=False'}
        </span>
      </div>
      {help && (
        <div className="text-[10px] text-slate-300 pt-1 border-t border-slate-700 font-sans">
          {help}
        </div>
      )}
    </div>
  );

  return (
    <Tooltip title={tooltipContent} placement="topLeft" color="#111C2D">
      <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#2A3547] dark:text-slate-200 cursor-help border-b border-dotted border-amber-500/80">
        <span>
          {label}
          {required && <span className="text-rose-500 ml-0.5">*</span>}
        </span>
        <QuestionCircleOutlined className="text-amber-500 text-[11px]" />
        <span className="px-1.5 py-0 rounded-full bg-amber-500/15 text-amber-700 dark:text-amber-300 border border-amber-500/30 font-mono text-[10px] leading-tight">
          {field}
        </span>
      </span>
    </Tooltip>
  );
};

interface OdooDebugValueProps {
  children: React.ReactNode;
  model: string;
  field: string;
  type: string;
  dbTable?: string;
  dbColumn?: string;
  relation?: string;
  debugLevel: DebugLevel;
}

export const OdooDebugWrap: React.FC<OdooDebugValueProps> = ({
  children,
  model,
  field,
  type,
  dbTable,
  dbColumn,
  relation,
  debugLevel
}) => {
  if (debugLevel === 'off') return <>{children}</>;

  return (
    <Tooltip
      color="#111C2D"
      placement="topLeft"
      title={
        <div className="font-mono text-[11px] leading-relaxed space-y-0.5">
          <div><span className="text-slate-400">Field: </span><span className="text-cyan-300 font-bold">{field}</span></div>
          <div><span className="text-slate-400">Object: </span><span className="text-emerald-300">{model}</span></div>
          {dbTable && <div><span className="text-slate-400">Table: </span><span>{dbTable}.{dbColumn ?? field}</span></div>}
          <div><span className="text-slate-400">Type: </span><span className="text-violet-300">{type}</span></div>
          {relation && <div><span className="text-slate-400">Relation: </span><span className="text-pink-300">{relation}</span></div>}
        </div>
      }
    >
      <div className="inline-flex items-center">{children}</div>
    </Tooltip>
  );
};

interface AutosaveControlsProps {
  status: AutosaveStatus;
  lastSavedAt?: string | null;
  isNewDraft?: boolean;
  readonly?: boolean;
  onSaveNow: () => void;
  onDiscard: () => void;
}

export const OdooAutosaveControls: React.FC<AutosaveControlsProps> = ({
  status,
  lastSavedAt,
  isNewDraft,
  readonly,
  onSaveNow,
  onDiscard
}) => {
  if (readonly) {
    return (
      <span className="inline-flex items-center gap-1 text-[11px] font-medium text-[#5A6A85] dark:text-slate-400 px-2.5 py-0.5 rounded-full bg-[#EFF4FA] dark:bg-slate-700/40">
        Locked (Read-only)
      </span>
    );
  }

  return (
    <div className="inline-flex items-center gap-1.5">
      {(status === 'dirty' || status === 'error' || isNewDraft) && (
        <>
          <Tooltip title="Save manually (Ctrl+S)">
            <Button
              size="small"
              type="text"
              icon={<CloudUploadOutlined className="text-[#00A1FF]" />}
              onClick={onSaveNow}
            >
              <span className="text-xs font-medium">Save</span>
            </Button>
          </Tooltip>
          <Tooltip title="Discard changes">
            <Button
              size="small"
              type="text"
              icon={<UndoOutlined className="text-[#5A6A85] dark:text-slate-400" />}
              onClick={onDiscard}
            />
          </Tooltip>
        </>
      )}

      {status === 'saving' && (
        <span className="inline-flex items-center gap-1 text-[11px] text-[#00A1FF] font-mono px-2 py-0.5 rounded-full bg-[#00A1FF]/10">
          <SyncOutlined spin /> Saving...
        </span>
      )}
      {status === 'dirty' && (
        <span className="inline-flex items-center gap-1 text-[11px] text-amber-600 dark:text-amber-300 font-mono px-2 py-0.5 rounded-full bg-amber-500/12">
          Autosaving...
        </span>
      )}
      {status === 'saved' && (
        <span className="inline-flex items-center gap-1 text-[11px] text-emerald-600 dark:text-emerald-400 font-mono px-2 py-0.5 rounded-full bg-emerald-500/10">
          <CheckCircleOutlined /> Saved{lastSavedAt ? ` (${lastSavedAt})` : ''}
        </span>
      )}
      {status === 'error' && (
        <span className="inline-flex items-center gap-1 text-[11px] text-rose-500 font-mono px-2 py-0.5 rounded-full bg-rose-500/10">
          <ExclamationCircleOutlined /> Save failed
        </span>
      )}
    </div>
  );
};

/**
 * Authentic Odoo horizontal pill statusbar positioned above document sheets.
 */
export const OdooStatusbar: React.FC<{
  stages: { key: string; label: string }[];
  current: string;
}> = ({ stages, current }) => (
  <div className="inline-flex items-center rounded-full border border-[#E0E6EB] dark:border-slate-700 bg-white dark:bg-[#1A2537] p-0.5 shadow-xs">
    {stages.map((st, idx) => {
      const isActive = st.key === current;
      return (
        <span
          key={st.key}
          className={`px-3 py-1 rounded-full text-[11px] font-semibold transition flex items-center gap-1.5 ${
            isActive
              ? 'bg-[#714B67] text-white shadow-xs'
              : 'text-[#5A6A85] dark:text-slate-400'
          }`}
        >
          {idx > 0 && !isActive && <span className="text-slate-400 text-[10px]">›</span>}
          {st.label}
        </span>
      );
    })}
  </div>
);

/**
 * Odoo top-right Smart Button box inside document form sheets.
 */
export const OdooSmartButton: React.FC<{
  icon: React.ReactNode;
  value: string | number;
  label: string;
  onClick?: () => void;
  tone?: 'primary' | 'success' | 'purple';
}> = ({ icon, value, label, onClick, tone = 'primary' }) => {
  const iconTone =
    tone === 'success'
      ? 'text-[#00CEB6]'
      : tone === 'purple'
      ? 'text-[#8965E5]'
      : 'text-[#00A1FF]';

  return (
    <button
      type="button"
      onClick={onClick}
      className={`px-3 py-1.5 rounded-xl border border-[#E0E6EB] dark:border-slate-700 bg-[#F8FAFD] dark:bg-slate-800/60 flex items-center gap-2.5 text-left transition ${
        onClick ? 'hover:border-[#00A1FF] hover:bg-[#00A1FF]/5 cursor-pointer' : 'cursor-default'
      }`}
    >
      <span className={`text-base ${iconTone}`}>{icon}</span>
      <span className="leading-tight">
        <span className="block font-bold text-xs font-mono text-[#111C2D] dark:text-slate-100">
          {value}
        </span>
        <span className="block text-[10px] text-[#5A6A85] dark:text-slate-400">{label}</span>
      </span>
    </button>
  );
};

/**
 * Friendly Odoo Chatter / Activity strip shown beneath Form Sheets.
 */
export const OdooChatterStrip: React.FC<{
  docNumber: string;
  subtitle: string;
}> = ({ docNumber, subtitle }) => (
  <div className="max-w-5xl mx-auto mt-3 px-4 py-3 rounded-xl border border-[#E0E6EB] dark:border-slate-700/70 bg-white/80 dark:bg-[#1A2537]/80 flex flex-wrap items-center justify-between gap-2 text-xs text-[#5A6A85] dark:text-slate-400">
    <div className="flex items-center gap-2">
      <HistoryOutlined className="text-[#00A1FF]" />
      <span>
        <strong className="text-[#111C2D] dark:text-slate-200">{docNumber}</strong> — {subtitle}
      </span>
    </div>
    <span className="font-mono text-[11px] text-[#8965E5]">SAKA Audit Chatter Active</span>
  </div>
);
