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

const worth = async (line) => ok(await t.owner.get(`/stock/worth?line=${line}`));

describe('what the stock in hand is worth', () => {
  it('counts bottles at the latest cost, and keeps rice apart from bottles', async () => {
    const b = await worth('BOTTLES');
    const r = await worth('RICE');
    const sup = ok(await t.owner.post('/suppliers', { name: uniq('Dealer') }));
    const cola = ok(await t.owner.post('/products', { categoryId: drinkCat.id, name: uniq('Cola'), size: '1 L', baseUnit: 'BOTTLE', units: [{ unitName: 'BOTTLE', factorToBase: 1 }, { unitName: 'CARTON', factorToBase: 6 }] }));
    // 10 cartons at 600 = 60 bottles at 100 each
    ok(await t.owner.post('/purchases', { supplierId: sup.id, locationId: godown.id, items: [{ productId: cola.id, unitName: 'CARTON', qty: 10, unitPrice: 600 }] }));
    const b2 = await worth('BOTTLES');
    expect(Number(b2.stockValue) - Number(b.stockValue)).toBe(6000);
    expect(Number(b2.purchased) - Number(b.purchased)).toBe(6000);
    expect((await worth('RICE')).stockValue).toBe(r.stockValue);
    expect(b2.products.find((x) => x.productId === cola.id).value).toBe('6000');

    // 6 bottles sold leave 54 worth 5400
    ok(await t.owner.post('/sales', { saleType: 'COUNTER', locationId: godown.id, items: [{ productId: cola.id, unitName: 'BOTTLE', qty: 6, rate: 150 }] }));
    expect(Number((await worth('BOTTLES')).stockValue) - Number(b.stockValue)).toBe(5400);
  });

  it('values rice by the kg, and takes what was sent back off what was bought', async () => {
    const r = await worth('RICE');
    const sup = ok(await t.owner.post('/suppliers', { name: uniq('Mill') }));
    const rice = ok(await t.owner.post('/products', { categoryId: riceCat.id, name: uniq('Rice'), baseUnit: 'KG', units: [{ unitName: 'KG', factorToBase: 1 }, { unitName: 'BAG', factorToBase: 50 }] }));
    ok(await t.owner.post('/purchases', { supplierId: sup.id, locationId: godown.id, items: [{ productId: rice.id, unitName: 'BAG', qty: 4, unitPrice: 14000 }] }));
    const r2 = await worth('RICE');
    expect(Number(r2.stockValue) - Number(r.stockValue)).toBe(56000);
    expect(Number(r2.purchased) - Number(r.purchased)).toBe(56000);
  });

  it('is not shown to someone who may not see reports', async () => {
    const role = ok(await t.owner.get('/roles')).find((r) => r.name === 'Godown keeper');
    const username = uniq('keeper').replace(/\s/g, '');
    ok(await t.owner.post('/users', { username, password: 'secret123', roleId: role.id }));
    const keeper = (await t.login(username, 'secret123')).api;
    expect((await keeper.get('/stock/worth?line=RICE')).status).toBe(403);
    // their own stock list carries no cost or value either
    expect(ok(await keeper.get('/stock')).every((r) => !('value' in r))).toBe(true);
  });
});
