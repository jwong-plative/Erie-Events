const { loadAmd } = require('./loadAmd');
const { buildBillLines, buildPaymentLines } = loadAmd('lib/glHandlers.js');
const net = (ls, acct) => Math.round(ls.filter((l) => l.accountId === acct).reduce((s, l) => s + l.debit - l.credit, 0) * 100);
const at = (ls, acct, loc) => ls.filter((l) => l.accountId === acct && l.locationId === loc).reduce((s, l) => s + l.debit - l.credit, 0);
const mix2 = [{ locationId: 'H', amount: 300 }, { locationId: 'O', amount: 100 }];

test('two-location bill adds two reclass pairs', () => {
  const l = buildBillLines({ recordType: 'vendorbill', apAccountId: 'AP', total: 400, lineMix: mix2 });
  expect(l).toHaveLength(4);
  expect(at(l, 'AP', 'H')).toBe(-300);
  expect(at(l, 'AP', 'O')).toBe(-100);
  expect(net(l, 'AP')).toBe(0);
});
test('bill credit reverses sides', () => {
  const l = buildBillLines({ recordType: 'vendorcredit', apAccountId: 'AP', total: 400, lineMix: mix2 });
  expect(at(l, 'AP', 'H')).toBe(300);
});
test('no-location lines add nothing', () => {
  expect(buildBillLines({ recordType: 'vendorbill', apAccountId: 'AP', total: 50, lineMix: [{ locationId: null, amount: 50 }] })).toEqual([]);
});
test('rerun does not duplicate lines', () => {
  const d = { recordType: 'vendorbill', apAccountId: 'AP', total: 400, lineMix: mix2 };
  expect(buildBillLines(d)).toEqual(buildBillLines(d));
});
test('tax-inclusive total scales across locations', () => {
  const l = buildBillLines({ recordType: 'vendorbill', apAccountId: 'AP', total: 440, lineMix: mix2 });
  expect(at(l, 'AP', 'H')).toBe(-330);
});
test('full payment single bill reclasses AP and Bank', () => {
  const l = buildPaymentLines({ apAccountId: 'AP', bankAccountId: 'BK', applied: [{ amount: 400, mix: mix2 }] });
  expect(at(l, 'AP', 'H')).toBe(300);
  expect(at(l, 'BK', 'H')).toBe(-300);
  expect(net(l, 'AP')).toBe(0);
  expect(net(l, 'BK')).toBe(0);
});
test('partial payment splits by bill mix', () => {
  const l = buildPaymentLines({ apAccountId: 'AP', bankAccountId: 'BK', applied: [{ amount: 100, mix: mix2 }] });
  expect(at(l, 'AP', 'H')).toBe(75);
  expect(at(l, 'AP', 'O')).toBe(25);
});
test('multi-bill payment sums to total per account', () => {
  const l = buildPaymentLines({
    apAccountId: 'AP', bankAccountId: 'BK',
    applied: [{ amount: 100, mix: mix2 }, { amount: 50, mix: [{ locationId: 'O', amount: 9 }] }],
  });
  expect(at(l, 'AP', 'H') + at(l, 'AP', 'O')).toBe(150);
  expect(at(l, 'BK', 'H') + at(l, 'BK', 'O')).toBe(-150);
});
test('unlocated bill lines stay unlocated', () => {
  const l = buildPaymentLines({ apAccountId: 'AP', bankAccountId: 'BK', applied: [{ amount: 100, mix: [{ locationId: null, amount: 1 }] }] });
  expect(l).toEqual([]);
});

test('offsetLocationId flows to bill and payment offset lines', () => {
  const b = buildBillLines({ recordType: 'vendorbill', apAccountId: 'AP', total: 400, lineMix: mix2, offsetLocationId: '99' });
  expect(b.every((x) => x.locationId !== null)).toBe(true);
  const p = buildPaymentLines({ apAccountId: 'AP', bankAccountId: 'BK', applied: [{ amount: 100, mix: mix2 }], offsetLocationId: '99' });
  expect(p.every((x) => x.locationId !== null)).toBe(true);
  expect(net(p, 'AP')).toBe(0);
});

const mix3 = [{ locationId: '9', amount: 500 }, { locationId: '5', amount: 2300 }, { locationId: '12', amount: 1000 }];
test('bill reclasses only allowed locations', () => {
  const l = buildBillLines({ recordType: 'vendorbill', apAccountId: 'AP', total: 3800, lineMix: mix3, offsetLocationId: '99', allowedLocationIds: ['9', '5'] });
  expect(at(l, 'AP', '9')).toBe(-500);
  expect(at(l, 'AP', '5')).toBe(-2300);
  expect(at(l, 'AP', '12')).toBe(0);
  expect(net(l, 'AP')).toBe(0);
});
test('payment reclasses only allowed locations, AP and Bank', () => {
  const l = buildPaymentLines({ apAccountId: 'AP', bankAccountId: 'BK', applied: [{ amount: 3800, mix: mix3 }], offsetLocationId: '99', allowedLocationIds: ['9'] });
  expect(at(l, 'AP', '9')).toBe(500);
  expect(at(l, 'BK', '9')).toBe(-500);
  expect(at(l, 'AP', '5')).toBe(0);
  expect(at(l, 'AP', '12')).toBe(0);
});
test('empty allowlist reclasses nothing', () => {
  const l = buildBillLines({ recordType: 'vendorbill', apAccountId: 'AP', total: 3800, lineMix: mix3, allowedLocationIds: [] });
  expect(l).toEqual([]);
});
test('omitted allowlist reclasses every location', () => {
  const l = buildBillLines({ recordType: 'vendorbill', apAccountId: 'AP', total: 3800, lineMix: mix3 });
  expect(at(l, 'AP', '12')).toBe(-1000);
});
