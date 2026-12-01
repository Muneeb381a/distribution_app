import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { boot, ok, uniq } from './helpers.mjs';

let t, godown, riceCat, drinkCat;
beforeAll(async () => {
  t = await boot();
  godown = ok(await t.owner.get('/locations')).find((l) => l.type === 'GODOWN');
  riceCat = ok(await t.owner.get('/categories?line=RICE'))[0];
  drinkCat = ok(await t.owner.get('/categories?line=BOTTLES'))[0];
});
afterAll(() => t.close());

const summary = async () => ok(await t.owner.get('/purchases/summary'));
const row = (s, id) => s.products.find((p) => p.productId === id);

describe('what was bought, and at what rate', () => {
  it('keeps rice and bottles apart and shows the first, previous and latest rate', async () => {
    const before = await summary();
    const sup = ok(await t.owner.post('/suppliers', { name: uniq('Mill') }));
    const rice = ok(await t.owner.post('/products', { categoryId: riceCat.id, name: uniq('Rice'), baseUnit: 'KG', units: [{ unitName: 'KG', factorToBase: 1 }, { unitName: 'BAG', factorToBase: 50 }] }));
    const buy = async (date, qty, unitPrice, unitName = 'BAG') => ok(await t.owner.post('/purchases', { supplierId: sup.id, locationId: godown.id, date, items: [{ productId: rice.id, unitName, qty, unitPrice }] }));
    await buy('2026-01-01', 10, 10000);
    await buy('2026-01-05', 10, 10000); // same rate again: not a new rate
    await buy('2026-02-01', 10, 11000);
    await buy('2026-03-01', 500, 14, 'KG'); // billed per kg: 14 a kg is 700 a bag, compared as a bag rate
    const after = await summary();
    const r = row(after, rice.id);
    expect(r.unitName).toBe('KG'); // the latest purchase was billed in kg
    // 10 + 10 + 10 bags = 1500 kg and 500 kg = 2000 kg; spent 100000 + 100000 + 110000 + 7000
    expect(Number(r.spent)).toBe(317000);
    expect(Number(r.qty)).toBe(2000);
    expect(r.history.map((h) => Number(h.rate))).toEqual([200, 220, 14]);
    expect(Number(r.first.rate)).toBe(200);
    expect(Number(r.before.rate)).toBe(220);
    expect(Number(r.latest.rate)).toBe(14);
    expect(Number(r.changeSinceBefore)).toBe(-93.6);
    expect(Number(after.RICE.net) - Number(before.RICE.net)).toBe(317000);
    expect(after.BOTTLES.net).toBe(before.BOTTLES.net);
  });

  it('counts bottles on their own and takes cancelled purchases out', async () => {
    const before = await summary();
    const sup = ok(await t.owner.post('/suppliers', { name: uniq('Dealer') }));
    const cola = ok(await t.owner.post('/products', { categoryId: drinkCat.id, name: uniq('Cola'), size: '1 L', baseUnit: 'BOTTLE', units: [{ unitName: 'BOTTLE', factorToBase: 1 }, { unitName: 'CARTON', factorToBase: 6 }] }));
    const a = ok(await t.owner.post('/purchases', { supplierId: sup.id, locationId: godown.id, items: [{ productId: cola.id, unitName: 'CARTON', qty: 10, unitPrice: 600 }] }));
    ok(await t.owner.post('/purchases', { supplierId: sup.id, locationId: godown.id, items: [{ productId: cola.id, unitName: 'CARTON', qty: 5, unitPrice: 660 }] }));
    let s = await summary();
    const c = row(s, cola.id);
    expect(c.line).toBe('BOTTLES');
    expect(Number(c.before.rate)).toBe(600);
    expect(Number(c.latest.rate)).toBe(660);
    expect(Number(c.changeSinceBefore)).toBe(10);
    expect(Number(s.BOTTLES.net) - Number(before.BOTTLES.net)).toBe(9300);
    expect(s.RICE.net).toBe(before.RICE.net);

    ok(await t.owner.post(`/purchases/${a.id}/cancel`, {}));
    s = await summary();
    expect(Number(s.BOTTLES.net) - Number(before.BOTTLES.net)).toBe(3300);
    expect(row(s, cola.id).history).toHaveLength(1);
  });
});
