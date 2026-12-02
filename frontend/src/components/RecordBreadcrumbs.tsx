import React from 'react';
import { backToCrumb, useCrumbs } from '../openRecord';

/**
 * Form breadcrumbs: "Quotations / SO/2026/12/0002 / CV Garuda Solusi Digital".
 * Without a trail it shows "<list> / <record>" (the list crumb returns to this view's list).
 */
export const RecordBreadcrumbs: React.FC<{ rootLabel: string; onRoot: () => void; current: string }> = ({ rootLabel, onRoot, current }) => {
  const crumbs = useCrumbs();
  const link = 'saka-crumb-link';
  return (
    <nav aria-label="Breadcrumb" className="saka-breadcrumbs">
      {crumbs.length === 0 ? (
        <button type="button" className={link} onClick={onRoot}>
          {rootLabel}
        </button>
      ) : (
        <>
          <button type="button" className={link} onClick={() => backToCrumb(0, true)}>
            {crumbs[0].listLabel}
          </button>
          {crumbs.map((c, i) => (
            <React.Fragment key={`${c.model}:${c.id}`}>
              <span className="saka-crumb-sep">/</span>
              <button type="button" className={link} onClick={() => backToCrumb(i)}>
                {c.label}
              </button>
            </React.Fragment>
          ))}
        </>
      )}
      <span className="saka-crumb-sep">/</span>
      <span className="saka-crumb-current">{current}</span>
    </nav>
  );
};
