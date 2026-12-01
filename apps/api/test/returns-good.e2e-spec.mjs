import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { boot, ok, uniq } from './helpers.mjs';

let t, godown, riceCat;
beforeAll(async () => {
  t = await boot();
  godown = ok(await t.owner.get('/locations')).find((l) => l.type === 'GODOWN');
  riceCat = ok(await t.owner.get('/categories?line=RICE'))[0];
});
afterAll(() => t.close());

const today = () => new Date().toLocaleDateString('en-CA');
const profit = async () => Number(ok(await t.owner.get(`/reports/profit?from=${today()}&to=${today()}&groupBy=none`)).rows[0]?.total.grossProfit ?? 0);

/** Rice at 288 a kg cost (14,400 a bag), listed at 15,000 a bag; 10 bags bought. */
async function rice() {
  const p = ok(await t.owner.post('/products', { categoryId: riceCat.id, name: uniq('Purana Super'), baseUnit: 'KG', units: [{ unitName: 'KG', factorToBase: 1 }, { unitName: 'BAG', factorToBase: 50 }] }));
  ok(await t.owner.put(`/product-prices/${p.id}`, { prices: [{ unitName: 'KG', rate: 300 }, { unitName: 'BAG', rate: 15000 }] }));
  const sup = ok(await t.owner.post('/suppliers', { name: uniq('Mill') }));
  ok(await t.owner.post('/purchases', { supplierId: sup.id, locationId: godown.id, items: [{ productId: p.id, unitName: 'BAG', qty: 10, unitPrice: 14400 }] }));
  return p;
}
const stock = async (p) => {
  const r = ok(await t.owner.get(`/stock?locationId=${godown.id}&search=${encodeURIComponent(p.name)}`)).find((x) => x.productId === p.id);
  return { ok: Number(r?.ok ?? 0), damaged: Number(r?.damaged ?? 0) };
};
const sale = (p, extra = {}) => t.owner.post('/sales', { saleType: 'COUNTER', locationId: godown.id, items: [{ productId: p.id, unitName: 'BAG', qty: 8, rate: 14600 }], ...extra });
/** A bill of 2 bags (a walk-in bill cannot come to less than nothing) with 1 bag taken back on it. */
const items2 = (p) => [{ productId: p.id, unitName: 'BAG', qty: 2, rate: 14600 }];
const ret = (p, reason, extra = {}) => ({ items: items2(p), returns: [{ productId: p.id, unitName: 'BAG', qty: 1, reason, ...extra }] });

describe('a return taken back in good condition', () => {
  it('goes back into saleable stock and not into damaged', async () => {
    const p = await rice();
    ok(await sale(p));
    expect(await stock(p)).toEqual({ ok: 100, damaged: 0 });
    ok(await sale(p, ret(p, 'GOOD'))); // 2 bags out, 1 bag back
    expect(await stock(p)).toEqual({ ok: 50, damaged: 0 });
  });

  it('a damaged return still goes to damaged stock, as before', async () => {
    const p = await rice();
    ok(await sale(p));
    ok(await sale(p, ret(p, 'DAMAGED')));
    expect(await stock(p)).toEqual({ ok: 0, damaged: 50 });
  });

  it('takes the cost back, so profit only loses the margin; a damaged return loses the whole credit', async () => {
    const p = await rice();
    const before = await profit();
    ok(await sale(p, ret(p, 'GOOD', { rate: 14600 })));
    // 2 bags sold: +400; 1 bag back: credit 14,600 off, its 14,400 cost back = -200
    expect(Math.round((await profit() - before) * 100) / 100).toBe(200);
    const mid = await profit();
    ok(await sale(p, ret(p, 'DAMAGED', { rate: 14600 })));
    // +400 for the bags sold, and the whole 14,600 credit lost
    expect(Math.round((await profit() - mid) * 100) / 100).toBe(400 - 14600);
  });

  it('cancelling the bill takes the good stock back out', async () => {
    const p = await rice();
    ok(await sale(p));
    const bill = ok(await sale(p, ret(p, 'GOOD')));
    expect((await stock(p)).ok).toBe(50);
    ok(await t.owner.post(`/sales/${bill.id}/cancel`, { reason: 'test' }));
    expect(await stock(p)).toEqual({ ok: 100, damaged: 0 });
  });
});

describe('what a return is credited at', () => {
  const preview = async (p, extra = {}, line = {}) => ok(await t.owner.post('/sales/preview', { saleType: 'COUNTER', locationId: godown.id, ...ret(p, 'GOOD', line), ...extra }));

  it('is what it was sold for, not today\'s list rate', async () => {
    const p = await rice();
    const c = ok(await t.owner.post('/customers', { name: uniq('Boota'), type: 'CASH' }));
    ok(await sale(p, { customerId: c.id })); // 8 bags at 14,600; the list rate is 15,000
    expect(Number((await preview(p, { customerId: c.id })).returns[0].rate)).toBe(14600);
    // walk-in: the last bill of it to anyone
    expect(Number((await preview(p)).returns[0].rate)).toBe(14600);
  });

  it('falls back to the list rate when it was never sold, and a typed rate still wins', async () => {
    const p = await rice();
    expect(Number((await preview(p, { items: [{ productId: p.id, unitName: 'BAG', qty: 2, rate: 16000 }] })).returns[0].rate)).toBe(15000);
    ok(await sale(p));
    expect(Number((await preview(p, {}, { rate: 14000 })).returns[0].rate)).toBe(14000);
  });
});
