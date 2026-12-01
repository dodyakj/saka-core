import React, { useState } from 'react';
import { Button, Tooltip } from 'antd';
import { ArrowRightOutlined } from '@ant-design/icons';
import { apiFetch } from '../api';
import { canOpenModel, modelFromReference, openRecord } from '../openRecord';

/** Odoo many2one "internal link" button (→) placed next to a many2one input. */
export const Many2OneLink: React.FC<{ model: string; id?: string | null; label?: string }> = ({ model, id, label }) => {
  if (!id || !canOpenModel(model)) return null;
  return (
    <Tooltip title={label ? `Buka ${label}` : 'Buka record'}>
      <Button
        className="saka-m2o-link shrink-0"
        icon={<ArrowRightOutlined />}
        aria-label={label ? `Buka ${label}` : 'Buka record'}
        onClick={() => openRecord(model, id)}
      />
    </Tooltip>
  );
};

/** Wraps a many2one input (Select) with the internal link button. */
export const Many2OneField: React.FC<{ model: string; id?: string | null; label?: string; children: React.ReactNode }> = ({
  model,
  id,
  label,
  children
}) => (
  <div className="flex items-center gap-1.5 group/m2o">
    <div className="flex-1 min-w-0">{children}</div>
    <Many2OneLink model={model} id={id} label={label} />
  </div>
);

/** Read-only many2one value rendered as a clickable link. */
export const Many2OneValue: React.FC<{ model: string; id?: string | null; children: React.ReactNode; className?: string }> = ({
  model,
  id,
  children,
  className
}) =>
  id && canOpenModel(model) ? (
    <button
      type="button"
      onClick={(e) => {
        e.stopPropagation();
        openRecord(model, id);
      }}
      className={`text-[#00A1FF] hover:underline text-left ${className ?? ''}`}
    >
      {children}
    </button>
  ) : (
    <span className={className}>{children}</span>
  );

/**
 * Reference link (e.g. Source Document "SO/2026/12/0001"): resolves the record via
 * /api/orm/{model}/name_search and opens it.
 */
export const ReferenceLink: React.FC<{ token: string; reference?: string | null; onMessage?: (m: string, e?: boolean) => void }> = ({
  token,
  reference,
  onMessage
}) => {
  const [busy, setBusy] = useState(false);
  const model = modelFromReference(reference);
  if (!reference || !model) return null;
  const go = async () => {
    setBusy(true);
    try {
      const hits = await apiFetch<{ id: string; display_name: string }[]>(
        `/api/orm/${model}/name_search?name=${encodeURIComponent(reference)}&limit=5`,
        token
      );
      const hit = hits.find((h) => h.display_name === reference) ?? hits[0];
      if (hit) openRecord(model, hit.id);
      else onMessage?.(`${reference} tidak ditemukan.`, true);
    } catch (e) {
      onMessage?.(e instanceof Error ? e.message : 'Gagal membuka referensi.', true);
    } finally {
      setBusy(false);
    }
  };
  return (
    <Tooltip title={`Buka ${reference}`}>
      <Button className="saka-m2o-link shrink-0" icon={<ArrowRightOutlined />} loading={busy} onClick={() => void go()} aria-label={`Buka ${reference}`} />
    </Tooltip>
  );
};
