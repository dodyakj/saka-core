import React from 'react';
import { Button, Tooltip } from 'antd';
import {
  CheckCircleOutlined,
  CloudUploadOutlined,
  ExclamationCircleOutlined,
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
 * When debug mode is active, displays a `?` debug badge, the technical field name,
 * and a rich dark popover showing Object, DB Table/Column, Type, Relation, and Modifiers.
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
      <span className="text-xs font-semibold text-slate-400">
        {label}
        {required && <span className="text-rose-400 ml-0.5">*</span>}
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
    <Tooltip title={tooltipContent} placement="topLeft" color="#111827">
      <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-300 cursor-help border-b border-dotted border-amber-400/70">
        <span>
          {label}
          {required && <span className="text-rose-400 ml-0.5">*</span>}
        </span>
        <QuestionCircleOutlined className="text-amber-400 text-[11px]" />
        <span className="px-1 py-0 rounded bg-amber-500/15 text-amber-300 border border-amber-500/30 font-mono text-[10px] leading-tight">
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

/**
 * Wraps any field input or table header with an Odoo Developer Mode field inspector tooltip.
 */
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
      color="#111827"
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
      <div className="w-full">{children}</div>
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

/**
 * Odoo 16-19 style Cloud Save / Discard controls & live autosave status indicator in Form header.
 */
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
      <span className="inline-flex items-center gap-1 text-[11px] text-slate-400 px-2 py-0.5 rounded bg-slate-700/30">
        Read-only (Posted / Locked)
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
              icon={<CloudUploadOutlined className="text-indigo-400" />}
              onClick={onSaveNow}
            >
              <span className="text-xs">Save</span>
            </Button>
          </Tooltip>
          <Tooltip title="Discard changes">
            <Button
              size="small"
              type="text"
              icon={<UndoOutlined className="text-slate-400" />}
              onClick={onDiscard}
            />
          </Tooltip>
        </>
      )}

      {status === 'saving' && (
        <span className="inline-flex items-center gap-1 text-[11px] text-cyan-400 font-mono">
          <SyncOutlined spin /> Saving...
        </span>
      )}
      {status === 'dirty' && (
        <span className="inline-flex items-center gap-1 text-[11px] text-amber-400 font-mono">
          Autosaving...
        </span>
      )}
      {status === 'saved' && (
        <span className="inline-flex items-center gap-1 text-[11px] text-emerald-400 font-mono">
          <CheckCircleOutlined /> Saved{lastSavedAt ? ` (${lastSavedAt})` : ''}
        </span>
      )}
      {status === 'error' && (
        <span className="inline-flex items-center gap-1 text-[11px] text-rose-400 font-mono">
          <ExclamationCircleOutlined /> Save failed
        </span>
      )}
    </div>
  );
};
