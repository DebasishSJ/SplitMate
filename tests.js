/* Run with:  node tests.js  — verifies the money / split / balance / simplification logic. */
const assert = require('assert');
const { Money, Calc, Csv, MAX_AMOUNT } = require('./logic.js');

let passed = 0;
function test(name, fn) {
  try { fn(); passed++; console.log('  ok  ' + name); }
  catch (e) { console.error('FAIL  ' + name + '\n      ' + e.message); process.exitCode = 1; }
}

const mk = (names) => ({
  members: names.map((n) => ({ id: n, name: n })),
  expenses: [],
  settlements: []
});
let counter = 0;
function addExpense(g, paidBy, amount, method, input) {
  const r = Calc.buildSplits(method, amount, input);
  assert.ok(r.ok, r.error);
  g.expenses.push({ id: 'e' + counter++, title: 't', amount, paidBy, date: '2026-01-01', category: 'Food', method, splits: r.splits, percents: r.percents });
  return r;
}
const sumObj = (o) => Object.values(o).reduce((a, b) => a + b, 0);

console.log('Money');
test('parse accepts valid amounts', () => {
  assert.strictEqual(Money.parse('900'), 90000);
  assert.strictEqual(Money.parse('1,25,000.50'), 12500050);
  assert.strictEqual(Money.parse('₹10.5'), 1050);
  assert.strictEqual(Money.parse('0.07'), 7);
  assert.strictEqual(Money.parse('.5'), 50);
});
test('parse rejects invalid amounts', () => {
  ['', 'abc', '-5', '1.234', '1e5', '1.2.3', '12abc'].forEach((s) => assert.strictEqual(Money.parse(s), null, s));
});
test('no floating point drift (0.1 + 0.2 style)', () => {
  assert.strictEqual(Money.parse('0.1') + Money.parse('0.2'), Money.parse('0.3'));
  assert.strictEqual(Money.parse('19.99') * 3, 5997);
});
test('Indian number formatting', () => {
  assert.strictEqual(Money.format(12500000), '₹1,25,000.00');
  assert.strictEqual(Money.format(90000), '₹900.00');
  assert.strictEqual(Money.format(99), '₹0.99');
  assert.strictEqual(Money.format(1234567800), '₹1,23,45,678.00');
  assert.strictEqual(Money.format(-30000), '-₹300.00');
  assert.strictEqual(Money.format(50, { sign: true }), '+₹0.50');
});
test('percent parsing', () => {
  assert.strictEqual(Money.parsePercent('33.33'), 3333);
  assert.strictEqual(Money.parsePercent('100'), 10000);
  assert.strictEqual(Money.parsePercent('100.01'), null);
  assert.strictEqual(Money.bpToInput(3333), '33.33');
  assert.strictEqual(Money.bpToInput(5000), '50');
  assert.strictEqual(Money.bpToInput(2550), '25.5');
});

console.log('Splitting');
test('equal split of 900 among 3', () => {
  assert.deepStrictEqual(Calc.splitEqual(90000, ['a', 'b', 'c']), { a: 30000, b: 30000, c: 30000 });
});
test('equal split keeps every paisa (100.00 / 3)', () => {
  const s = Calc.splitEqual(10000, ['a', 'b', 'c']);
  assert.deepStrictEqual(s, { a: 3334, b: 3333, c: 3333 });
  assert.strictEqual(sumObj(s), 10000);
});
test('percentage split sums exactly (largest remainder)', () => {
  const s = Calc.splitByBasisPoints(10000, { a: 3333, b: 3333, c: 3334 });
  assert.strictEqual(sumObj(s), 10000);
  const t = Calc.splitByBasisPoints(1, { a: 5000, b: 5000 });
  assert.strictEqual(sumObj(t), 1);
});
test('exact split validation', () => {
  assert.ok(Calc.buildSplits('exact', 90000, { participants: ['a', 'b'], exact: { a: 50000, b: 40000 } }).ok);
  const bad = Calc.buildSplits('exact', 90000, { participants: ['a', 'b'], exact: { a: 50000, b: 30000 } });
  assert.ok(!bad.ok && /short/.test(bad.error));
  const over = Calc.buildSplits('exact', 90000, { participants: ['a', 'b'], exact: { a: 50000, b: 50000 } });
  assert.ok(!over.ok && /more than/.test(over.error));
});
test('percentage validation', () => {
  assert.ok(Calc.buildSplits('percent', 90000, { participants: ['a', 'b'], percents: { a: 6000, b: 4000 } }).ok);
  const bad = Calc.buildSplits('percent', 90000, { participants: ['a', 'b'], percents: { a: 6000, b: 3000 } });
  assert.ok(!bad.ok && /90%/.test(bad.error));
});
test('randomised splits always sum to the total', () => {
  for (let k = 0; k < 2000; k++) {
    const total = 1 + Math.floor(Math.random() * 5000000);
    const n = 1 + Math.floor(Math.random() * 8);
    const ids = Array.from({ length: n }, (_, i) => 'm' + i);
    assert.strictEqual(sumObj(Calc.splitEqual(total, ids)), total);
    // random percentages that add to 10000
    let left = 10000; const bps = {};
    ids.forEach((id, i) => { const v = i === n - 1 ? left : Math.floor(Math.random() * (left + 1)); bps[id] = v; left -= v; });
    assert.strictEqual(sumObj(Calc.splitByBasisPoints(total, bps)), total);
  }
});

console.log('Balances');
test('spec example: SJ pays 900, shared equally', () => {
  const g = mk(['SJ', 'Rahul', 'Aman']);
  addExpense(g, 'SJ', 90000, 'equal', { participants: ['SJ', 'Rahul', 'Aman'] });
  const s = Calc.memberStats(g);
  assert.strictEqual(s.SJ.share, 30000);
  assert.strictEqual(s.SJ.net, 60000);
  assert.strictEqual(s.Rahul.net, -30000);
  assert.strictEqual(s.Aman.net, -30000);
  const direct = Calc.pairDebts(g);
  assert.deepStrictEqual(direct.map((d) => [d.from, d.to, d.amount]).sort(), [['Aman', 'SJ', 30000], ['Rahul', 'SJ', 30000]]);
});
test('multiple payers and methods; nets always sum to zero', () => {
  const g = mk(['A', 'B', 'C', 'D']);
  addExpense(g, 'A', 123457, 'equal', { participants: ['A', 'B', 'C', 'D'] });
  addExpense(g, 'B', 50000, 'exact', { participants: ['A', 'B', 'C'], exact: { A: 10000, B: 15000, C: 25000 } });
  addExpense(g, 'C', 77777, 'percent', { participants: ['B', 'C', 'D'], percents: { B: 3333, C: 3333, D: 3334 } });
  const s = Calc.memberStats(g);
  assert.strictEqual(Object.values(s).reduce((a, x) => a + x.net, 0), 0);
});
test('partial and full settlements update balances', () => {
  const g = mk(['SJ', 'Rahul', 'Aman']);
  addExpense(g, 'SJ', 90000, 'equal', { participants: ['SJ', 'Rahul', 'Aman'] });
  g.settlements.push({ id: 's1', from: 'Rahul', to: 'SJ', amount: 10000, date: '2026-01-02' });
  let s = Calc.memberStats(g);
  assert.strictEqual(s.Rahul.net, -20000);
  assert.strictEqual(s.SJ.net, 50000);
  g.settlements.push({ id: 's2', from: 'Rahul', to: 'SJ', amount: 20000, date: '2026-01-03' });
  g.settlements.push({ id: 's3', from: 'Aman', to: 'SJ', amount: 30000, date: '2026-01-03' });
  s = Calc.memberStats(g);
  assert.ok(Object.values(s).every((x) => x.net === 0));
  assert.deepStrictEqual(Calc.settlementPlan(g), []);
});
test('groups are independent', () => {
  const g1 = mk(['A', 'B']), g2 = mk(['A', 'B']);
  addExpense(g1, 'A', 1000, 'equal', { participants: ['A', 'B'] });
  assert.strictEqual(Calc.memberStats(g2).A.net, 0);
});

console.log('Debt simplification');
test('spec example: 500 + 300 owed to SJ, SJ owes Rahul 100', () => {
  const g = mk(['SJ', 'Rahul', 'Aman']);
  addExpense(g, 'SJ', 50000, 'exact', { participants: ['Rahul'], exact: { Rahul: 50000 } });
  addExpense(g, 'SJ', 30000, 'exact', { participants: ['Aman'], exact: { Aman: 30000 } });
  addExpense(g, 'Rahul', 10000, 'exact', { participants: ['SJ'], exact: { SJ: 10000 } });
  const plan = Calc.settlementPlan(g);
  assert.deepStrictEqual(plan.map((t) => [t.from, t.to, t.amount]), [['Rahul', 'SJ', 40000], ['Aman', 'SJ', 30000]]);
});
test('chain A->B->C collapses to one payment', () => {
  const plan = Calc.simplifyDebts({ A: -100, B: 0, C: 100 });
  assert.deepStrictEqual(plan, [{ from: 'A', to: 'C', amount: 100 }]);
});
test('independent pairs are not merged (2 payments, not 3)', () => {
  const plan = Calc.simplifyDebts({ A: -100, B: 100, C: -200, D: 200 });
  assert.strictEqual(plan.length, 2);
});
test('plan preserves net balances and uses <= n-1 payments (random)', () => {
  for (let k = 0; k < 500; k++) {
    const n = 2 + Math.floor(Math.random() * 8);
    const nets = {}; let total = 0;
    for (let i = 0; i < n - 1; i++) { const v = Math.floor(Math.random() * 200001) - 100000; nets['p' + i] = v; total += v; }
    nets['p' + (n - 1)] = -total;
    const plan = Calc.simplifyDebts(nets);
    const after = Object.assign({}, nets);
    plan.forEach((t) => { assert.ok(t.amount > 0); after[t.from] += t.amount; after[t.to] -= t.amount; });
    Object.values(after).forEach((v) => assert.strictEqual(v, 0));
    const nonZero = Object.values(nets).filter((v) => v !== 0).length;
    assert.ok(plan.length <= Math.max(nonZero - 1, 0));
  }
});
test('plan is optimal vs brute force on small cases', () => {
  // brute force: max number of zero-sum subsets in a partition => transactions = nonzero - parts
  function bestParts(vals) {
    const n = vals.length; let best = 1;
    function rec(rem, parts) {
      if (!rem.length) { best = Math.max(best, parts); return; }
      const first = rem[0], rest = rem.slice(1);
      for (let mask = 0; mask < (1 << rest.length); mask++) {
        const pick = [first]; const left = [];
        rest.forEach((v, i) => ((mask >> i) & 1 ? pick : left).push(v));
        if (pick.reduce((a, b) => a + b, 0) === 0) rec(left, parts + 1);
      }
    }
    rec(vals, 0);
    return best;
  }
  for (let k = 0; k < 150; k++) {
    const n = 3 + Math.floor(Math.random() * 5);
    const nets = {}; let total = 0;
    for (let i = 0; i < n - 1; i++) { const v = (Math.floor(Math.random() * 7) - 3) * 100; nets['p' + i] = v; total += v; }
    nets['p' + (n - 1)] = -total;
    const vals = Object.values(nets).filter((v) => v !== 0);
    if (!vals.length) continue;
    assert.strictEqual(Calc.simplifyDebts(nets).length, vals.length - bestParts(vals));
  }
});

console.log('Settlement validation');
test('max settlement limits', () => {
  const g = mk(['SJ', 'Rahul', 'Aman']);
  addExpense(g, 'SJ', 90000, 'equal', { participants: ['SJ', 'Rahul', 'Aman'] });
  assert.strictEqual(Calc.maxSettlement(g, 'Rahul', 'SJ'), 30000);
  assert.strictEqual(Calc.maxSettlement(g, 'SJ', 'Rahul'), 0);
  assert.strictEqual(Calc.maxSettlement(g, 'Rahul', 'Aman'), 0);
  assert.strictEqual(Calc.maxSettlement(g, 'Rahul', 'Rahul'), 0);
});
test('plan payments between indirectly-linked members are allowed', () => {
  const g = mk(['A', 'B', 'C']);
  addExpense(g, 'B', 10000, 'exact', { participants: ['A'], exact: { A: 10000 } }); // A owes B
  addExpense(g, 'C', 10000, 'exact', { participants: ['B'], exact: { B: 10000 } }); // B owes C
  assert.strictEqual(Calc.maxSettlement(g, 'A', 'C'), 10000);
  assert.deepStrictEqual(Calc.settlementPlan(g), [{ from: 'A', to: 'C', amount: 10000 }]);
});
test('memberHasActivity', () => {
  const g = mk(['A', 'B', 'C']);
  addExpense(g, 'A', 1000, 'equal', { participants: ['A', 'B'] });
  assert.ok(Calc.memberHasActivity(g, 'A') && Calc.memberHasActivity(g, 'B'));
  assert.ok(!Calc.memberHasActivity(g, 'C'));
});

console.log('CSV');
test('CSV export structure and escaping', () => {
  const g = mk(['SJ', 'Rahul']);
  g.members[0].name = 'SJ';
  const r = Calc.buildSplits('equal', 90000, { participants: ['SJ', 'Rahul'] });
  g.expenses.push({ id: 'e', title: 'Dinner, "fancy"', amount: 90000, paidBy: 'SJ', date: '2026-01-01', category: 'Food', method: 'equal', splits: r.splits, description: '=HYPERLINK("x")' });
  g.settlements.push({ id: 's', from: 'Rahul', to: 'SJ', amount: 15000, date: '2026-01-02', note: '' });
  const csv = Csv.build(g).trim().split('\r\n');
  assert.strictEqual(csv.length, 3);
  assert.ok(csv[0].startsWith('Type,Date,Title'));
  assert.ok(csv[1].includes('"Dinner, ""fancy"""'));
  assert.ok(csv[1].includes("\"'=HYPERLINK(\"\"x\"\")\""));
  assert.ok(csv[1].includes('900.00') && csv[1].endsWith('450.00,450.00'));
  assert.ok(csv[2].startsWith('Settlement,2026-01-02,Settlement,,Rahul,SJ,150.00'));
});

test('max amount constant is within safe integer maths', () => {
  assert.ok(MAX_AMOUNT * 10000 < Number.MAX_SAFE_INTEGER);
});

console.log('\n' + passed + ' tests passed' + (process.exitCode ? ' (with failures)' : ''));
