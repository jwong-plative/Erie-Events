const { loadAmd } = require('./loadAmd');
const { buildReclassLines } = loadAmd('lib/reclassLines.js');
const alloc = [{ locationId: '7', amount: 60 }, { locationId: null, amount: 40 }];

test('credit side emits location credit and unlocated debit', () => {
  expect(buildReclassLines({ accountId: '200', allocation: alloc, side: 'credit' })).toEqual([
    { accountId: '200', locationId: '7', credit: 60, debit: 0 },
    { accountId: '200', locationId: null, credit: 0, debit: 60 },
  ]);
});
test('debit side reverses signs', () => {
  const l = buildReclassLines({ accountId: '200', allocation: alloc, side: 'debit' });
  expect(l[0]).toEqual({ accountId: '200', locationId: '7', debit: 60, credit: 0 });
});
test('null location emits nothing', () => {
  expect(buildReclassLines({ accountId: '1', allocation: [{ locationId: null, amount: 5 }], side: 'credit' })).toEqual([]);
});
test('lines net to zero', () => {
  const l = buildReclassLines({ accountId: '1', allocation: [{ locationId: 'a', amount: 3.1 }, { locationId: 'b', amount: -2 }], side: 'credit' });
  const net = l.reduce((s, x) => s + x.debit - x.credit, 0);
  expect(Math.round(net * 100)).toBe(0);
});

test('offset line posts at offsetLocationId when given', () => {
  const l = buildReclassLines({ accountId: '200', allocation: alloc, side: 'credit', offsetLocationId: '99' });
  expect(l[1]).toEqual({ accountId: '200', locationId: '99', credit: 0, debit: 60 });
});
