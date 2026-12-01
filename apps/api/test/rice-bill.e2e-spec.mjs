import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { boot, ok, uniq } from './helpers.mjs';

let t, godown, riceCat;
beforeAll(async () => {
  t = await boot();
  godown = ok(await t.owner.get('/locations')).find((l) => l.type === 'GODOWN');
  riceCat = ok(await t.owner.get('/categories?line=RICE'))[0];
});
afterAll(() => t.close());

describe('a rice bill in kg', () => {
  it('25 kg at 750 a kg comes to 18,750, in the preview and when saved', async () => {
    const p = ok(await t.owner.post('/products', { categoryId: riceCat.id, name: uniq('Purana Super'), baseUnit: 'KG', units: [{ unitName: 'KG', factorToBase: 1 }, { unitName: 'MAUND', factorToBase: 40 }, { unitName: 'BAG', factorToBase: 50 }] }));
    ok(await t.owner.put(`/product-prices/${p.id}`, { prices: [{ unitName: 'KG', rate: 750 }, { unitName: 'MAUND', rate: 30000 }, { unitName: 'BAG', rate: 37500 }] }));
    const sup = ok(await t.owner.post('/suppliers', { name: uniq('Mill') }));
    ok(await t.owner.post('/purchases', { supplierId: sup.id, locationId: godown.id, items: [{ productId: p.id, unitName: 'BAG', qty: 10, unitPrice: 30000 }] }));
    const body = { saleType: 'COUNTER', locationId: godown.id, items: [{ productId: p.id, unitName: 'KG', qty: 25 }] };
    const pre = ok(await t.owner.post('/sales/preview', body));
    expect(Number(pre.items[0].rate)).toBe(750);
    expect(Number(pre.items[0].amount)).toBe(18750);
    expect(Number(pre.net)).toBe(18750);
    const bill = ok(await t.owner.post('/sales', body));
    expect(Number(bill.net)).toBe(18750);
  });
});
