'use client';

import { Fragment, useEffect, useState } from 'react';
import { StatTiles } from '@/components/StatTiles';
import { api } from '@/lib/api';
import { formatDate, money, productLabel, unitLabel } from '@dist/shared';

type Line = 'RICE' | 'BOTTLES';
interface Point { date: string; rate: string; supplier?: string }
interface Row {
  productId: string; name: string; size: string | null; line: Line; unitName: string; qty: string; spent: string; averageRate: string; purchases: number;
  first: Point; before: Point | null; latest: Point; changeSinceFirst: string | null; changeSinceBefore: string | null; history: Required<Point>[];
}
interface Summary { RICE: Totals; BOTTLES: Totals; products: Row[] }
interface Totals { spent: string; sentBack: string; net: string; purchases: number }

/** A rise in what we pay is bad news (red), a fall is good (green). */
function Change({ pct }: { pct: string | null }) {
  if (pct === null) return <span className="muted">—</span>;
  const n = Number(pct);
  if (n === 0) return <span className="muted">same</span>;
  return <b style={{ color: n > 0 ? 'var(--danger, #c0392b)' : 'var(--ok, #1e8e5a)' }}>{n > 0 ? '▲' : '▼'} {Math.abs(n)}%</b>;
}

const qtyText = (r: Row) => `${Number(r.qty).toLocaleString('en-PK', { maximumFractionDigits: 3 })} ${unitLabel(r.unitName).toLowerCase()}`;

/** How much was bought from suppliers, rice and bottles apart, and what each product cost first, before, and now. */
export function PurchaseSummary({ refresh }: { refresh: number }) {
  const [data, setData] = useState<Summary | null>(null);
  const [line, setLine] = useState<Line>('RICE');
  const [open, setOpen] = useState<string | null>(null);

  useEffect(() => {
    api<Summary>('/purchases/summary').then(setData).catch(() => setData(null));
  }, [refresh]);
  if (!data) return null;

  const rows = data.products.filter((r) => r.line === line);
  const total = Number(data.RICE.net) + Number(data.BOTTLES.net);
  const tile = (l: Line, label: string) => ({
    label,
    value: <><small>Rs</small>{money(data[l].net)}</>,
    sub: `${data[l].purchases} purchase${data[l].purchases === 1 ? '' : 's'}${Number(data[l].sentBack) ? ` · after Rs ${money(data[l].sentBack)} sent back` : ''}`,
    icon: 'purchases' as const,
  });

  return (
    <>
      <div className="section-head"><h2>What was bought</h2></div>
      <StatTiles items={[
        tile('RICE', 'Rice bought'),
        tile('BOTTLES', 'Bottles bought'),
        { label: 'Total bought', value: <><small>Rs</small>{money(total)}</>, sub: 'all time, less what was sent back', icon: 'wallet', tone: 'green' },
      ]} />
      <div className="seg" role="radiogroup" aria-label="Business line">
        {(['RICE', 'BOTTLES'] as const).map((l) => (
          <button key={l} type="button" role="radio" aria-checked={line === l} className={line === l ? 'on' : ''} onClick={() => { setLine(l); setOpen(null); }}>{l === 'RICE' ? 'Rice' : 'Bottles'}</button>
        ))}
      </div>
      <table className="sticky-head">
        <thead>
          <tr>
            <th>Product</th><th className="num">Bought</th><th className="num">Spent</th><th className="num">Average rate</th>
            <th className="num">First rate</th><th className="num">Before</th><th className="num">Now</th><th className="num">Change</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => {
            const many = r.history.length > 1;
            return (
              <Fragment key={r.productId}>
                <tr onClick={many ? () => setOpen(open === r.productId ? null : r.productId) : undefined} style={many ? { cursor: 'pointer' } : undefined}>
                  <td><b>{productLabel(r)}</b><br /><small className="muted">per {unitLabel(r.unitName).toLowerCase()}{many ? ' · tap for every rate' : ''}</small></td>
                  <td className="num">{qtyText(r)}</td>
                  <td className="num"><strong>{money(r.spent)}</strong></td>
                  <td className="num">{money(r.averageRate)}</td>
                  <td className="num">{money(r.first.rate)}<br /><small className="muted">{formatDate(r.first.date, 'short')}</small></td>
                  <td className="num">{r.before ? <>{money(r.before.rate)}<br /><small className="muted">{formatDate(r.before.date, 'short')}</small></> : <span className="muted">—</span>}</td>
                  <td className="num"><strong>{money(r.latest.rate)}</strong><br /><small className="muted">{formatDate(r.latest.date, 'short')}</small></td>
                  <td className="num"><Change pct={r.changeSinceBefore} />{many && r.history.length > 2 && <><br /><small className="muted">since first: <Change pct={r.changeSinceFirst} /></small></>}</td>
                </tr>
                {open === r.productId && (
                  <tr>
                    <td colSpan={8}>
                      <table className="mini">
                        <tbody>
                          {r.history.map((h, i) => (
                            <tr key={i}><td className="nowrap">{formatDate(h.date, 'short')}</td><td className="num">Rs {money(h.rate)} per {unitLabel(r.unitName).toLowerCase()}</td><td>{h.supplier}</td></tr>
                          ))}
                        </tbody>
                      </table>
                    </td>
                  </tr>
                )}
              </Fragment>
            );
          })}
          {!rows.length && <tr><td colSpan={8} className="muted">Nothing bought yet in {line === 'RICE' ? 'rice' : 'bottles'}.</td></tr>}
        </tbody>
      </table>
      <p className="muted" style={{ fontSize: 13 }}>Rates are per {line === 'RICE' ? 'bag' : 'carton'} as billed. A rate is listed again only when it changed from the one before.</p>
    </>
  );
}
