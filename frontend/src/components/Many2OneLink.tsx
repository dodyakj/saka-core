import React, { useState } from 'react';
import { Spin } from 'antd';
import { apiFetch } from '../api';
import { canOpenModel, modelFromReference, openRecord } from '../openRecord';

/**
 * Clickable record name (internal link). Used inside many2one selects (labelRender) and for read-only values.
 * Stops the mouse-down so clicking the name opens the record instead of the select dropdown.
 */
export const RecordLink: React.FC<{ onOpen: () => void; title?: string; children: React.ReactNode; className?: string }> = ({
  onOpen,
  title,
  children,
  className
}) => (
  <span
    role="link"
    tabIndex={0}
    title={title ?? 'Buka record'}
    className={`saka-m2o-value ${className ?? ''}`}
    onMouseDown={(e) => {
      e.stopPropagation();
      e.preventDefault();
    }}
    onClick={(e) => {
      e.stopPropagation();
      onOpen();
    }}
    onKeyDown={(e) => {
      if (e.key === 'Enter') {
        e.stopPropagation();
        onOpen();
      }
    }}
  >
    {children}
  </span>
);

type SelectLike = React.ReactElement<{
  disabled?: boolean;
  value?: unknown;
  options?: { value: unknown; label: React.ReactNode }[];
  labelRender?: (p: { label: React.ReactNode; value: unknown }) => React.ReactNode;
}>;

/**
 * many2one field: the selected record's name is the link — click it to open the record.
 * Editable: the name inside the select is clickable (click elsewhere/type to change).
 * Read-only: rendered as plain link text.
 */
export const Many2OneField: React.FC<{ model: string; id?: string | null; label?: string; children: React.ReactNode }> = ({
  model,
  id,
  label,
  children
}) => {
  if (!id || !canOpenModel(model) || !React.isValidElement(children)) return <>{children}</>;
  const el = children as SelectLike;
  const open = () => openRecord(model, id);
  const title = label ? `Buka ${label}` : 'Buka record';
  if (el.props.disabled) {
    const text = el.props.options?.find((o) => o.value === el.props.value)?.label ?? label ?? 'Buka';
    return (
      <div className="saka-m2o-readonly">
        <RecordLink onOpen={open} title={title}>
          {text}
        </RecordLink>
      </div>
    );
  }
  return React.cloneElement(el, {
    labelRender: (p) => (
      <RecordLink onOpen={open} title={title}>
        {p.label}
      </RecordLink>
    )
  });
};

/** Read-only many2one value rendered as a clickable link. */
export const Many2OneValue: React.FC<{ model: string; id?: string | null; children: React.ReactNode; className?: string }> = ({
  model,
  id,
  children,
  className
}) =>
  id && canOpenModel(model) ? (
    <RecordLink onOpen={() => openRecord(model, id)} className={className}>
      {children}
    </RecordLink>
  ) : (
    <span className={className}>{children}</span>
  );

/**
 * Reference field (e.g. Source Document "SO/2026/12/0001"): read-only → the text itself is the link;
 * editable → the input plus the reference shown as a link below it. Resolves via name_search.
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
    <RecordLink onOpen={() => void go()} title={`Buka ${reference}`}>
      {reference} {busy && <Spin size="small" />}
    </RecordLink>
  );
};
