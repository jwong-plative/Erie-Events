const { loadAmd } = require('./loadAmd');
const { allocateByMix, combineMixes } = loadAmd('lib/locationAllocation.js');
const sum = (rows) => Math.round(rows.reduce((s, r) => s + r.amount, 0) * 100) / 100;

test('single location returns one row', () => {
  expect(allocateByMix(100, [{ locationId: '1', amount: 40 }])).toEqual([{ locationId: '1', amount: 100 }]);
});
test('null location row preserved', () => {
  const r = allocateByMix(100, [{ locationId: '1', amount: 50 }, { locationId: null, amount: 50 }]);
  expect(r).toEqual([{ locationId: '1', amount: 50 }, { locationId: null, amount: 50 }]);
});
test('rounding remainder goes to largest location', () => {
  const r = allocateByMix(100, [{ locationId: 'a', amount: 1 }, { locationId: 'b', amount: 1 }, { locationId: 'c', amount: 1 }]);
  expect(sum(r)).toBe(100);
  expect(r.find((x) => x.locationId === 'a').amount).toBe(33.34);
});
test('split sums exactly to total', () => {
  const r = allocateByMix(1234.57, [{ locationId: 'a', amount: 333.33 }, { locationId: 'b', amount: 777.77 }, { locationId: null, amount: 12.11 }]);
  expect(sum(r)).toBe(1234.57);
});
test('empty mix returns total unlocated', () => {
  expect(allocateByMix(50, [])).toEqual([{ locationId: null, amount: 50 }]);
});
test('combineMixes weights by applied amount', () => {
  const r = combineMixes([
    { weight: 100, mix: [{ locationId: 'a', amount: 1 }, { locationId: 'b', amount: 1 }] },
    { weight: 40, mix: [{ locationId: 'b', amount: 5 }] },
  ]);
  expect(r).toEqual([{ locationId: 'a', amount: 50 }, { locationId: 'b', amount: 90 }]);
  expect(sum(r)).toBe(140);
});
