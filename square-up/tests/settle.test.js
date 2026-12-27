// Run with: node --test tests/settle.test.js
const test = require('node:test'), assert = require('node:assert/strict');
const S = require('../site/settle.js');
const rnd = n => Math.floor(Math.random() * n);
const apply = (net, plan) => {
  const n = { ...net };
  for (const t of plan) { assert.ok(t.amount > 0 && t.from !== t.to); n[t.from] += t.amount; n[t.to] -= t.amount; }
  return n;
};

test('a chain of debts collapses', () => {
  const e = [
    { kind: 'expense', paid: { b: 100 }, owed: { a: 100 } },
    { kind: 'expense', paid: { c: 100 }, owed: { b: 100 } },
  ];
  assert.equal(S.direct(e).length, 2);
  assert.deepEqual(S.simplify(S.balances(['a', 'b', 'c'], e)), [{ from: 'a', to: 'c', amount: 100 }]);
});

test('largest debtor pays largest creditor', () => {
  const net = { a: 6, b: 5, c: 4, d: -3, e: -3, f: -5, g: -4 };
  assert.deepEqual(S.simplify(net), [
    { from: 'f', to: 'a', amount: 5 }, { from: 'g', to: 'b', amount: 4 }, { from: 'd', to: 'c', amount: 3 },
    { from: 'e', to: 'a', amount: 1 }, { from: 'e', to: 'b', amount: 1 }, { from: 'e', to: 'c', amount: 1 },
  ]);
  assert.deepEqual(S.simplify({ a: 0, b: 0 }), []);
});

test('random groups: settles everyone in at most n-1 payments', () => {
  for (let k = 0; k < 400; k++) {
    const n = 2 + rnd(30), net = {}; let s = 0;
    for (let i = 0; i < n - 1; i++) { net['p' + i] = rnd(13) - 6; s += net['p' + i]; }
    net.last = -s;
    const plan = S.simplify(net), owing = Object.values(net).filter(Boolean).length;
    assert.ok(Object.values(apply(net, plan)).every(v => v === 0));
    assert.ok(plan.length <= Math.max(0, owing - 1));
  }
});

test('large groups still settle', () => {
  const net = {}; let s = 0;
  for (let i = 0; i < 39; i++) { net['p' + i] = rnd(1e6) - 5e5; s += net['p' + i]; }
  net.last = -s;
  const plan = S.simplify(net);
  assert.ok(plan.length < 40 && Object.values(apply(net, plan)).every(v => v === 0));
});

test('direct debts and simplified debts agree on every balance', () => {
  const ids = ['a', 'b', 'c', 'd', 'e'];
  for (let k = 0; k < 200; k++) {
    const entries = Array.from({ length: 8 }, () => {
      const amount = 1 + rnd(1e5);
      if (rnd(4) === 0) return { kind: 'payment', from: 'a', to: 'c', amount };
      const w = Object.fromEntries(ids.map(i => [i, rnd(3)])); w.a++;
      return { kind: 'expense', amount, paid: S.divide(amount, { [ids[rnd(5)]]: 2, b: 1 }), owed: S.divide(amount, w) };
    });
    const net = S.balances(ids, entries);
    assert.equal(S.total(net), 0);
    for (const plan of [S.direct(entries), S.simplify(net)])
      assert.ok(Object.values(apply(net, plan)).every(v => v === 0));
  }
});

test('splits always add up to the bill', () => {
  assert.deepEqual(Object.values(S.divide(10000, { a: 1, b: 1, c: 1 })).sort(), [3333, 3333, 3334]);
  for (let k = 0; k < 2000; k++) {
    const amount = rnd(1e9), w = {}; for (let i = 0; i <= rnd(9); i++) w['p' + i] = 0.5 + rnd(100) / 4;
    assert.equal(S.total(S.divide(amount, w)), amount);
  }
});

test('reads amounts the way people type them', () => {
  const ok = { '1,250.50': 125050, '12,50': 1250, '1.234,56': 123456, '1,234': 123400, '1,00,000': 10000000, '450+120': 57000, '.5': 50, '7': 700 };
  for (const [t, v] of Object.entries(ok)) assert.equal(S.parseMoney(t), v, t);
  for (const t of ['', 'abc', '-5', '1.234', '5+', '1.2.3']) assert.equal(S.parseMoney(t), null, t);
  assert.equal(S.parseMoney('1200', 0), 1200);
  assert.equal(S.parseMoney('12.5', 0), null);
});
