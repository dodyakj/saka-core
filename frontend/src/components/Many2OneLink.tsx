import React, { useEffect, useState } from 'react';
import { Input, Modal, Spin, Tooltip } from 'antd';
import { ArrowRightOutlined } from '@ant-design/icons';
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

type Opt = { value: unknown; label: React.ReactNode };
type SelectLike = React.ReactElement<{
  disabled?: boolean;
  value?: unknown;
  options?: Opt[];
  className?: string;
  onChange?: (v: unknown, o?: unknown) => void;
  popupRender?: (menu: React.ReactElement) => React.ReactNode;
  classNames?: Record<string, unknown>;
  variant?: string;
  open?: boolean;
  onOpenChange?: (o: boolean) => void;
}>;

/** Internal-link arrow (→) shown next to an editable many2one. */
export const Many2OneArrow: React.FC<{ onOpen: () => void; title?: string }> = ({ onOpen, title }) => (
  <Tooltip title={title ?? 'Buka record'} mouseEnterDelay={0.4}>
    <button type="button" className="saka-m2o-arrow" aria-label={title ?? 'Buka record'} onClick={onOpen}>
      <ArrowRightOutlined />
    </button>
  </Tooltip>
);

/** "Search More..." dialog: searchable list of all records of a many2one. */
export const SearchMoreModal: React.FC<{
  open: boolean;
  title: string;
  fetch: (q: string) => Promise<{ value: unknown; label: React.ReactNode; text: string }[]>;
  onPick: (value: unknown) => void;
  onClose: () => void;
}> = ({ open, title, fetch, onPick, onClose }) => {
  const [q, setQ] = useState('');
  const [rows, setRows] = useState<{ value: unknown; label: React.ReactNode; text: string }[]>([]);
  const [loading, setLoading] = useState(false);
  useEffect(() => {
    if (!open) return;
    let alive = true;
    setLoading(true);
    const t = window.setTimeout(() => {
      fetch(q)
        .then((r) => alive && setRows(r))
        .finally(() => alive && setLoading(false));
    }, 200);
    return () => {
      alive = false;
      window.clearTimeout(t);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, q]);
  return (
    <Modal open={open} onCancel={onClose} footer={null} title={`Search: ${title}`} width={640} destroyOnHidden>
      <Input.Search allowClear autoFocus placeholder="Cari..." value={q} onChange={(e) => setQ(e.target.value)} className="mb-3" />
      <Spin spinning={loading}>
        <div className="saka-searchmore">
          {rows.length === 0 && !loading && <div className="py-6 text-center text-[#5A6A85]">Tidak ada data.</div>}
          {rows.map((r) => (
            <button
              key={String(r.value)}
              type="button"
              onClick={() => {
                onPick(r.value);
                onClose();
              }}
            >
              {r.label}
            </button>
          ))}
        </div>
      </Spin>
    </Modal>
  );
};

/** Dropdown footer link, like the "Search More..." entry of a many2one. */
export const searchMoreFooter = (menu: React.ReactElement, onMore: () => void) => (
  <>
    {menu}
    <button
      type="button"
      className="saka-m2o-more"
      onMouseDown={(e) => e.preventDefault()}
      onClick={onMore}
    >
      Search More...
    </button>
  </>
);

/** Classes that give a select the many2one look (underlined input + compact dropdown). */
export const M2O_SELECT_PROPS = {
  variant: 'underlined' as const,
  classNames: { popup: { root: 'saka-m2o-dropdown' } }
};

/**
 * many2one field, laid out like a classic ERP form:
 * - editable: underlined select + → arrow (internal link) + "Search More..." in the dropdown
 * - read-only: the record name is a link
 */
export const Many2OneField: React.FC<{ model: string; id?: string | null; label?: string; children: React.ReactNode }> = ({
  model,
  id,
  label,
  children
}) => {
  const [open, setOpen] = useState(false);
  const [more, setMore] = useState(false);
  if (!React.isValidElement(children)) return <>{children}</>;
  const el = children as SelectLike;
  const openable = !!id && canOpenModel(model);
  const go = () => id && openRecord(model, id);
  const title = label ? `Buka ${label}` : 'Buka record';
  const options = el.props.options ?? [];

  if (el.props.disabled) {
    const text = options.find((o) => o.value === el.props.value)?.label;
    return (
      <div className="saka-m2o-readonly">
        {text === undefined ? <span className="text-[#5A6A85]">—</span> : openable ? <RecordLink onOpen={go} title={title}>{text}</RecordLink> : text}
      </div>
    );
  }

  const select = React.cloneElement(el, {
    ...M2O_SELECT_PROPS,
    className: `${el.props.className ?? ''} flex-1 min-w-0`,
    open,
    onOpenChange: setOpen,
    popupRender: (menu: React.ReactElement) =>
      searchMoreFooter(menu, () => {
        setOpen(false);
        setMore(true);
      })
  });
  const textOf = (l: React.ReactNode) => (typeof l === 'string' || typeof l === 'number' ? String(l) : '');
  return (
    <div className="saka-m2o">
      {select}
      {openable && <Many2OneArrow onOpen={go} title={title} />}
      <SearchMoreModal
        open={more}
        title={label ?? model}
        onClose={() => setMore(false)}
        fetch={async (q) =>
          options
            .map((o) => ({ ...o, text: textOf(o.label) }))
            .filter((o) => !q || o.text.toLowerCase().includes(q.toLowerCase()))
        }
        onPick={(v) => el.props.onChange?.(v, options.find((o) => o.value === v))}
      />
    </div>
  );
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
