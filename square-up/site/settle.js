// Money and settlement maths. No DOM, no storage: runs in the browser and in Node.
// Every amount is a whole number of minor units (paise, cents), so nothing drifts.
(function (root) {
  'use strict';

  const EXACT_LIMIT = 16; // people with a non-zero balance; above this we use the greedy plan

  function digits(currency) {
    try { return new Intl.NumberFormat('en', { style: 'currency', currency }).resolvedOptions().maximumFractionDigits; }
    catch { return 2; }
  }

  // "1,250.50", "12,50", "450+120" -> minor units. null when it is not a clear amount.
  function parseMoney(text, d = 2) {
    let sum = 0;
    for (let part of String(text).split('+')) {
      part = part.replace(/[\s'\u00a0\u202f]/g, '');
      if (!/^[\d.,]+$/.test(part) || !/\d/.test(part)) return null;
      const dot = part.lastIndexOf('.'), comma = part.lastIndexOf(',');
      if (comma > dot && (dot >= 0 || (d > 0 && /^\d+,\d{1,2}$/.test(part)))) part = part.replace(/\./g, '').replace(',', '.');
      else part = part.replace(/,/g, '');
      const m = /^(\d*)(?:\.(\d*))?$/.exec(part);
      if (!m || (m[2] || '').length > d) return null;
      sum += Number(m[1] || 0) * 10 ** d + Number((m[2] || '').padEnd(d, '0') || 0);
    }
    return Number.isSafeInteger(sum) && sum <= 1e13 ? sum : null;
  }

  // Divide total by weights so the parts always add back up to total exactly.
  // Leftover units go to the largest remainders; ties start from a rotating
  // position so the same person does not always pay the extra unit.
  function divide(total, weights) {
    const ids = Object.keys(weights).filter(id => weights[id] > 0);
    if (!ids.length) return {};
    const w = ids.map(id => BigInt(Math.round(weights[id] * 1000)));
    const all = w.reduce((a, b) => a + b, 0n);
    if (all === 0n) return {};
    const T = BigInt(total), n = ids.length, turn = total % n;
    const parts = w.map((x, i) => ({ i, q: Number(T * x / all), r: T * x % all }));
    let left = total - parts.reduce((s, p) => s + p.q, 0);
    const order = [...parts].sort((a, b) =>
      a.r === b.r ? (a.i - turn + n) % n - (b.i - turn + n) % n : a.r < b.r ? 1 : -1);
    for (const p of order) { if (left-- <= 0) break; p.q++; }
    return Object.fromEntries(parts.map(p => [ids[p.i], p.q]));
  }

  const total = o => Object.values(o).reduce((a, b) => a + b, 0);

  // What each person is owed (+) or owes (-).
  function balances(ids, entries) {
    const net = Object.fromEntries(ids.map(id => [id, 0]));
    const add = (id, v) => { net[id] = (net[id] || 0) + v; };
    for (const e of entries) {
      if (e.kind === 'payment') { add(e.from, e.amount); add(e.to, -e.amount); }
      else {
        for (const id in e.paid) add(id, e.paid[id]);
        for (const id in e.owed) add(id, -e.owed[id]);
      }
    }
    return net;
  }

  // Largest debtor pays largest creditor until everyone is at zero.
  function greedy(list) {
    const p = list.map(([id, v]) => ({ id, v })), out = [];
    for (;;) {
      let lo = null, hi = null;
      for (const x of p) {
        if (x.v < 0 && (!lo || x.v < lo.v)) lo = x;
        if (x.v > 0 && (!hi || x.v > hi.v)) hi = x;
      }
      if (!lo || !hi) return out;
      const amount = Math.min(-lo.v, hi.v);
      out.push({ from: lo.id, to: hi.id, amount });
      lo.v += amount; hi.v -= amount;
    }
  }

  // Fewest payments that settle everyone. A set of k people whose balances sum to
  // zero needs at most k-1 payments, so the minimum is n minus the largest number
  // of zero-sum sets the group can be cut into. Found exactly with a subset DP.
  function simplify(net) {
    const list = Object.entries(net).filter(([, v]) => v !== 0), n = list.length;
    if (n < 2) return [];
    if (n > EXACT_LIMIT) return greedy(list);
    const size = 1 << n, sum = new Float64Array(size), best = new Uint8Array(size), pick = new Uint8Array(size);
    for (let m = 1; m < size; m++) {
      const low = 31 - Math.clz32(m & -m);
      sum[m] = sum[m & (m - 1)] + list[low][1];
      let b = -1;
      for (let i = 0; i < n; i++) if (m >> i & 1 && best[m ^ 1 << i] > b) { b = best[m ^ 1 << i]; pick[m] = i; }
      best[m] = b + (sum[m] === 0 ? 1 : 0);
    }
    const out = [];
    let set = [];
    for (let m = size - 1; m; m ^= 1 << pick[m]) {
      if (sum[m] === 0 && set.length) { out.push(...greedy(set)); set = []; }
      set.push(list[pick[m]]);
    }
    out.push(...greedy(set));
    return out.sort((a, b) => b.amount - a.amount);
  }

  // Debts as they arose, person to person, only netting each pair against itself.
  function direct(entries) {
    const pair = new Map();
    const owe = (from, to, v) => {
      const flip = from > to, k = JSON.stringify(flip ? [to, from] : [from, to]);
      pair.set(k, (pair.get(k) || 0) + (flip ? -v : v));
    };
    for (const e of entries) {
      if (e.kind === 'payment') owe(e.from, e.to, -e.amount);
      else for (const t of greedy(Object.entries(balances([], [e])))) owe(t.from, t.to, t.amount);
    }
    const out = [];
    for (const [k, v] of pair) {
      const [a, b] = JSON.parse(k);
      if (v) out.push(v > 0 ? { from: a, to: b, amount: v } : { from: b, to: a, amount: -v });
    }
    return out.sort((a, b) => b.amount - a.amount);
  }

  const api = { digits, parseMoney, divide, total, balances, simplify, direct, greedy, EXACT_LIMIT };
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.Settle = api;
})(typeof self === 'undefined' ? globalThis : self);
