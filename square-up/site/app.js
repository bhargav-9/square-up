{
const $ = id => document.getElementById(id), { esc } = Ring, S = Settle;
const CATS = ['Food', 'Drinks', 'Stay', 'Travel', 'Tickets', 'Shopping', 'Other'];
const CURS = ['INR', 'USD', 'EUR', 'GBP', 'AED', 'AUD', 'BDT', 'CAD', 'CHF', 'CNY', 'IDR', 'JPY', 'KRW', 'LKR', 'MXN', 'MYR', 'NPR', 'NZD', 'PHP', 'PKR', 'BRL', 'SAR', 'SEK', 'SGD', 'THB', 'TRY', 'VND', 'ZAR'];
const MODES = { equal: 'Equally', exact: 'Amounts', percent: 'Percent', shares: 'Shares' };
let store = null, groups = [], entries = [], got = {}, mode = 'S', editing = null, split = 'equal', draft = null, toastT, undo = null, then = null;
const prefs = { get(k) { try { return localStorage.getItem('square-up/' + k); } catch { return null; } }, set(k, v) { try { localStorage.setItem('square-up/' + k, v); } catch {} } };

/* ---------- small helpers ---------- */
const newId = () => Array.from(crypto.getRandomValues(new Uint8Array(10)), b => (b % 36).toString(36)).join('');
const today = () => { const d = new Date(); return new Date(d - d.getTimezoneOffset() * 6e4).toISOString().slice(0, 10); };
const plural = (n, w) => n + ' ' + w + (n === 1 ? '' : 's');
const money = (v, cur) => {
  const d = S.digits(cur), whole = v % 10 ** d === 0;
  try { return new Intl.NumberFormat(cur === 'INR' ? 'en-IN' : undefined, { style: 'currency', currency: cur, currencyDisplay: 'narrowSymbol', minimumFractionDigits: whole ? 0 : d, maximumFractionDigits: d }).format(v / 10 ** d); }
  catch { return cur + ' ' + (v / 10 ** d).toFixed(whole ? 0 : d); }
};
const plain = (v, cur) => { const d = S.digits(cur); return (v / 10 ** d).toFixed(v % 10 ** d === 0 ? 0 : d); };
const dayName = s => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d).toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short', year: y === new Date().getFullYear() ? undefined : 'numeric' }); };
const names = t => [...new Set(t.split(/[\n,;]+/).map(s => s.trim().slice(0, 30)).filter(Boolean))];
const guessCur = () => {
  let z = ''; try { z = Intl.DateTimeFormat().resolvedOptions().timeZone; } catch {}
  if (/Kolkata|Calcutta/.test(z)) return 'INR'; if (/London/.test(z)) return 'GBP'; if (/^Europe\/(Paris|Berlin|Madrid|Rome|Amsterdam|Dublin|Vienna|Brussels|Lisbon|Athens|Helsinki)/.test(z)) return 'EUR';
  if (/Dubai/.test(z)) return 'AED'; if (/Singapore/.test(z)) return 'SGD'; if (/Tokyo/.test(z)) return 'JPY'; if (/^Australia/.test(z)) return 'AUD'; if (/Toronto|Vancouver/.test(z)) return 'CAD';
  return 'USD';
};
function toast(text, back) {
  clearTimeout(toastT); undo = back || null;
  $('toast').firstElementChild.textContent = text; $('toast').lastElementChild.hidden = !back; $('toast').hidden = false;
  toastT = setTimeout(() => $('toast').hidden = true, back ? 9000 : 4000);
}
const why = e => ({ gone: 'You no longer have access to this group.', 23505: 'Someone else has already picked that name.', quota_exceeded: 'Storage for this page is full. Delete an old group, then try again.', invalid_argument: "This couldn't be saved. You may only have permission to view this page.", revoked: 'The connection to the shared data ended. Reload the page and try again.', local: "This browser isn't letting the page save. Private browsing can cause this." }[e?.code] || "That didn't save. Check your connection and try again.");
async function busy(btn, err, work) {
  btn.disabled = true; $(err).textContent = '';
  try { await work(); return true; } catch (e) { $(err).textContent = why(e); return false; } finally { btn.disabled = false; }
}
async function copy(text, done) { try { await navigator.clipboard.writeText(text); toast(done); } catch { toast("Copying isn't allowed here."); } }

/* ---------- reading stored data: other people write it, so check it ---------- */
const amt = v => Number.isSafeInteger(v) && v >= 0;
const map = (o, ok) => o && typeof o === 'object' && Object.entries(o).every(([k, v]) => ok(v) && k);
const goodGroup = g => typeof g.name === 'string' && g.members && typeof g.members === 'object';
const goodEntry = e => typeof e.gid === 'string' && amt(e.amount) && e.amount > 0 && /^\d{4}-\d\d-\d\d$/.test(e.date) &&
  (e.kind === 'payment' ? typeof e.from === 'string' && typeof e.to === 'string' && e.from !== e.to
    : e.kind === 'expense' && typeof e.title === 'string' && map(e.paid, amt) && map(e.owed, amt) && S.total(e.paid) === e.amount && S.total(e.owed) === e.amount);
const membersOf = g => Object.entries(g.members).map(([id, m]) => ({ id, name: String(m?.name ?? '?'), at: Number(m?.at) || 0 })).sort((a, b) => a.at - b.at);
const entriesOf = g => entries.filter(e => e.gid === g.id).sort((a, b) => a.date < b.date ? 1 : a.date > b.date ? -1 : String(b.at).localeCompare(String(a.at)));
const online = () => store?.kind === 'online';
const meIn = g => online() ? g._me : prefs.get('me/' + g.id);
function view(g) {
  const list = entriesOf(g), people = membersOf(g), known = new Set(people.map(p => p.id));
  // Someone removed on one phone while another added their expense: keep them in the sums.
  for (const id of Object.keys(S.balances([], list))) if (!known.has(id)) people.push({ id, name: 'Former member', at: 0 });
  const net = S.balances(people.map(p => p.id), list), name = Object.fromEntries(people.map(p => [p.id, p.name]));
  people.forEach(p => p.net = net[p.id]);
  const exp = list.filter(e => e.kind === 'expense');
  return { g, list, exp, people, net, name, plan: S.simplify(net), direct: S.direct(exp), spent: exp.reduce((s, e) => s + e.amount, 0), m: v => money(v, g.currency), me: known.has(meIn(g)) ? meIn(g) : '' };
}
const current = () => { const id = /^#g-([a-z0-9]+)$/.exec(location.hash)?.[1]; return id && groups.find(g => g.id === id); };

/* ---------- drawing ---------- */
const DEMO = (() => {
  const ids = [...'ABCDE'], ex = (p, a, who) => ({ kind: 'expense', amount: a, paid: { [p]: a }, owed: S.divide(a, Object.fromEntries([...who].map(i => [i, 1]))) });
  const list = [ex('A', 500, 'ABCDE'), ex('B', 300, 'BCD'), ex('C', 240, 'ACE'), ex('D', 200, 'ADEB'), ex('E', 60, 'CE')], net = S.balances(ids, list);
  return { people: ids.map(id => ({ id, name: id, net: net[id] })), a: S.direct(list), b: S.simplify(net) };
})();
function drawDemo() {
  $('demoAc').textContent = plural(DEMO.a.length, 'debt') + ' as they arose';
  $('demoBc').textContent = plural(DEMO.b.length, 'payment') + ' after simplifying';
  Ring.draw($('demoA'), DEMO.people, DEMO.a, String, { small: true, label: $('demoAc').textContent });
  Ring.draw($('demoB'), DEMO.people, DEMO.b, String, { small: true, label: $('demoBc').textContent });
}
function drawRing(v) {
  const edges = mode === 'S' || !v.plan.length ? v.plan : v.direct;
  Ring.draw($('ring'), v.people, edges, v.m, { me: v.me, label: edges.map(t => `${v.name[t.from]} pays ${v.name[t.to]} ${v.m(t.amount)}`).join(', ') || 'Nobody owes anything' });
}
const standing = (v, id) => !id ? '' : v.net[id] < 0 ? 'You owe ' + v.m(-v.net[id]) : v.net[id] > 0 ? 'You get back ' + v.m(v.net[id]) : "You're even";

// Which colour a balance gets: green to receive, red to pay, none when even.
const tone = n => n > 0 ? 'get' : n < 0 ? 'owe' : '';

// No red or green here: those mean pay and receive.
const TINT = ['#241a3a', '#2f5fa8', '#7446b0', '#8a5200', '#56607a', '#a32462'];
const face = (name, i) => `<span class="av" style="background:${TINT[i % TINT.length]}" title="${esc(name)}" aria-hidden="true">${esc(([...name.trim()][0] || '?').toUpperCase())}</span>`;
function render() {
  const ready = store && got.groups && got.entries, g = ready && current();
  $('blank').hidden = !!ready; $('home').hidden = !ready || !!g; $('group').hidden = !g;
  document.body.classList.toggle('ro', !!store && !store.canWrite);
  if (!ready) return;
  if (g) return renderGroup(view(g));
  document.title = 'Square up';
  const list = [...groups].sort((a, b) => String(b.at).localeCompare(String(a.at)));
  $('demo').hidden = !!list.length;
  $('homeTitle').textContent = list.length ? 'Your groups' : 'Split the outing, settle in the fewest payments';
  $('groups').innerHTML = list.map(g => {
    const v = view(g), n = v.people.length, st = standing(v, v.me) || (v.plan.length ? plural(v.plan.length, 'payment') + ' to settle' : v.exp.length ? 'All settled' : 'No expenses yet');
    return `<article class="gc"><h2><a href="#g-${esc(g.id)}">${esc(g.name)}</a></h2>
      <div class="faces">${v.people.slice(0, n > 6 ? 5 : 6).map((p, i) => face(p.name, i)).join('')}<span>${n > 6 ? '+' + (n - 5) + ' more' : plural(n, 'person').replace('persons', 'people')}</span></div>
      <p class="sum"><span><b>${esc(v.m(v.spent))}</b> <small>spent</small></span><span class="st ${tone(v.net[v.me])}">${esc(st)}</span></p>
      <div class="acts edit"><button class="main plus" data-exp="${esc(g.id)}" aria-label="Add expense to ${esc(g.name)}">Add expense</button><button class="line plus" data-per="${esc(g.id)}" aria-label="Add person to ${esc(g.name)}">Add person</button></div></article>`;
  }).join('');
  if (!list.length) drawDemo();
}

function renderGroup(v) {
  const { g, m, name } = v;
  document.title = g.name;
  $('title').textContent = g.name;
  $('status').textContent = !v.exp.length ? 'Add the first thing someone paid for.' : v.plan.length ? `${m(v.spent)} spent. ${plural(v.plan.length, 'payment')} ${v.plan.length === 1 ? 'settles' : 'settle'} everyone.` : `${m(v.spent)} spent, and everyone is settled up.`;
  const opts = (first, sel) => `<option value="">${first}</option>` + v.people.map(p => `<option value="${esc(p.id)}"${p.id === sel ? ' selected' : ''}>${esc(p.name)}</option>`).join('');
  if (document.activeElement !== $('me')) { $('me').innerHTML = opts('Choose your name', v.me); for (const o of $('me').options) if (g._taken?.includes(o.value)) o.disabled = true; }
  if (document.activeElement !== $('who')) $('who').innerHTML = opts('Everyone', $('who').value);
  $('mine').textContent = standing(v, v.me); $('mine').className = 'st ' + tone(v.net[v.me]);
  $('addPay').hidden = v.people.length < 2; $('invite').hidden = !online();
  $('plan').innerHTML = v.plan.length ? `<ul class="tix">${v.plan.map((t, i) => `<li class="${!v.me ? '' : t.from === v.me ? 'owe' : t.to === v.me ? 'get' : ''}"><span class="nm">${v.me && t.from === v.me ? '<b>You</b> pay' : `<b>${esc(name[t.from])}</b> pays`} <b>${v.me && t.to === v.me ? 'you' : esc(name[t.to])}</b></span><strong>${esc(m(t.amount))}</strong><button class="edit" data-pay="${i}" aria-label="Mark ${esc(name[t.from])} to ${esc(name[t.to])} as paid">Mark paid</button></li>`).join('')}</ul><button class="link" id="copyPlan">Copy as a message</button>` : '';
  $('modeS').textContent = plural(v.plan.length, 'payment') + ', simplified';
  $('modeD').textContent = plural(v.direct.length, 'debt') + ', as they arose';
  $('modeS').parentElement.hidden = !v.plan.length;
  drawRing(v);
  renderList(v);
  const used = {}, paid = {}, cats = {};
  for (const e of v.exp) { for (const i in e.paid) paid[i] = (paid[i] || 0) + e.paid[i]; for (const i in e.owed) used[i] = (used[i] || 0) + e.owed[i]; const c = CATS.includes(e.cat) ? e.cat : 'Other'; cats[c] = (cats[c] || 0) + e.amount; }
  const top = Math.max(1, ...Object.values(paid), ...Object.values(used)), bar = (l, val, c) => `<div class="t"><span>${l}</span><i class="${c}" style="width:${(val || 0) / top * 100}%"></i><span>${esc(m(val || 0))}</span></div>`;
  $('people').innerHTML = v.people.map(p => `<div class="bar"><p><b>${esc(p.name)}</b></p>${bar('Paid', paid[p.id], '')}${bar('Used', used[p.id], 'u')}</div>`).join('');
  const cl = Object.entries(cats).sort((a, b) => b[1] - a[1]);
  $('cats').innerHTML = cl.map(([c, val]) => `<div class="bar"><p><b>${c}</b><span>${esc(m(val))}</span></p><i style="width:${val / cl[0][1] * 100}%"></i></div>`).join('') || '<p class="empty">Totals by type appear here.</p>';
}

function renderList(v) {
  const q = $('find').value.trim().toLowerCase(), who = $('who').value, { m, name } = v;
  const hits = v.list.filter(e => {
    const ids = e.kind === 'payment' ? [e.from, e.to] : [...Object.keys(e.paid), ...Object.keys(e.owed)];
    const text = (e.kind === 'payment' ? 'payment paid ' : e.title + ' ' + e.cat + ' ') + ids.map(i => name[i]).join(' ');
    return (!who || ids.includes(who)) && text.toLowerCase().includes(q);
  });
  let day = '';
  $('copyRows').hidden = !v.list.length;
  $('list').innerHTML = hits.map(e => {
    const head = e.date !== day ? `<p class="day">${esc(dayName(day = e.date))}</p>` : '', off = store.canWrite ? '' : ' disabled';
    if (e.kind === 'payment') return head + `<button class="x pay" data-e="${esc(e.id)}"${off}><b>${esc(name[e.from])} paid ${esc(name[e.to])} back</b><span class="a">${esc(m(e.amount))}</span></button>`;
    const by = Object.keys(e.paid).map(i => name[i]), n = Object.keys(e.owed).length, id = who || v.me, d = id ? (e.paid[id] || 0) - (e.owed[id] || 0) : 0;
    const side = !id ? '' : d > 0 ? 'lent ' + m(d) : d < 0 ? 'owes ' + m(-d) : '';
    return head + `<button class="x" data-e="${esc(e.id)}"${off}><b>${esc(e.title)}</b><span class="a">${esc(m(e.amount))}</span><small>${esc(by.join(' and '))} paid, ${n === v.people.length ? 'split by everyone' : n === 1 ? 'for ' + esc(name[Object.keys(e.owed)[0]]) : 'split ' + n + ' ways'}</small><small class="${tone(d)}">${side ? esc((who ? name[id] : 'You') + ' ' + (who ? side : side.replace('owes', 'owe'))) : ''}</small></button>`;
  }).join('') || `<p class="empty">${v.list.length ? 'Nothing matches that search.' : 'No expenses yet. The first one you add shows up here.'}</p>`;
}

/* ---------- expense form ---------- */
const tick = id => document.querySelector(`#splits input[type=checkbox][data-id="${CSS.escape(id)}"]`);
function openExpense(e, d) {
  const g = current(); if (!g || !store.canWrite) return;
  const v = view(g), cur = g.currency; editing = e || null;
  const last = prefs.get('payer/' + g.id);
  d = d || (e ? {
    title: e.title, amount: plain(e.amount, cur), date: e.date, cat: e.cat, payer: Object.keys(e.paid).length > 1 ? '*' : Object.keys(e.paid)[0],
    paid: Object.fromEntries(Object.entries(e.paid).map(([i, x]) => [i, plain(x, cur)])),
    mode: MODES[e.split?.mode] ? e.split.mode : 'exact', on: Object.keys(e.owed),
    val: e.split?.mode && e.split.mode !== 'exact' && e.split.of ? e.split.of : Object.fromEntries(Object.entries(e.owed).map(([i, x]) => [i, plain(x, cur)])),
  } : { title: '', amount: '', date: today(), cat: 'Food', payer: v.me || (v.net[last] !== undefined ? last : v.people[0]?.id), paid: {}, mode: 'equal', on: v.people.map(p => p.id), val: {} });
  $('expTitle').textContent = e ? 'Edit expense' : 'Add expense'; $('eDel').hidden = !e; $('eErr').textContent = '';
  document.querySelectorAll('.cur').forEach(x => x.textContent = 'in ' + cur);
  $('eTitle').value = d.title; $('eAmount').value = d.amount; $('eDate').value = d.date;
  $('eCat').innerHTML = CATS.map(c => `<option${c === d.cat ? ' selected' : ''}>${c}</option>`).join('');
  $('ePayer').innerHTML = v.people.map(p => `<option value="${esc(p.id)}">${esc(p.name)}</option>`).join('') + '<option value="*">Several people</option>';
  $('ePayer').value = d.payer;
  $('payers').innerHTML = v.people.map((p, i) => `<div class="p pp"><label for="pay-${i}">${esc(p.name)}</label><input id="pay-${i}" data-id="${esc(p.id)}" inputmode="decimal" placeholder="0" value="${esc(d.paid[p.id] ?? '')}"></div>`).join('');
  split = d.mode;
  $('modes').innerHTML = Object.entries(MODES).map(([k, t]) => `<button type="button" data-mode="${k}">${t}</button>`).join('');
  $('splits').innerHTML = v.people.map((p, i) => `<div class="p"><input type="checkbox" id="on-${i}" data-id="${esc(p.id)}"${d.on.includes(p.id) ? ' checked' : ''}><label for="on-${i}">${esc(p.name)}</label><output></output><input id="val-${i}" class="val" inputmode="decimal" aria-label="${esc(p.name)}'s part" value="${esc(d.val[p.id] ?? '')}"></div>`).join('');
  sync(); if (!$('expDlg').open) $('expDlg').showModal();
  if (!e) $('eTitle').focus();
}
// Reads the form into an entry, or says what is missing.
function readExpense() {
  const g = current(), cur = g.currency, d = S.digits(cur), m = v => money(v, cur);
  const out = { hint: '', err: '', owed: {}, paid: {}, of: {} }, amount = S.parseMoney($('eAmount').value, d);
  const on = [...document.querySelectorAll('#splits .p')].map(r => ({ id: r.querySelector('[type=checkbox]').dataset.id, on: r.querySelector('[type=checkbox]').checked, val: r.querySelector('.val').value.trim() })).filter(r => r.on);
  out.amount = amount;
  if (!amount) { out.err = $('eAmount').value.trim() ? "That amount isn't clear. Use numbers, like 450 or 300+150." : 'Enter the amount.'; return out; }
  if ($('ePayer').value !== '*') out.paid = { [$('ePayer').value]: amount };
  else {
    for (const i of document.querySelectorAll('#payers input')) { const x = i.value.trim() ? S.parseMoney(i.value, d) : 0; if (x === null) { out.err = 'Check the amounts each person paid.'; return out; } if (x) out.paid[i.dataset.id] = x; }
    const left = amount - S.total(out.paid);
    if (left) { out.err = left > 0 ? `${m(left)} of the payment isn't covered yet.` : `The payers add up to ${m(-left)} too much.`; return out; }
  }
  if (!on.length) { out.err = 'Tick at least one person to split it between.'; return out; }
  if (split === 'equal') { on.forEach(r => out.of[r.id] = 1); out.owed = S.divide(amount, out.of); out.hint = on.length === 1 ? `All ${m(amount)} for one person` : `About ${m(Math.round(amount / on.length))} each`; }
  else if (split === 'exact') {
    for (const r of on) { const x = r.val ? S.parseMoney(r.val, d) : 0; if (x === null) { out.err = 'Check the amount for each person.'; return out; } if (x) out.owed[r.id] = x; }
    const left = amount - S.total(out.owed);
    if (left) { out.err = left > 0 ? `${m(left)} left to assign.` : `That's ${m(-left)} over the total.`; return out; }
    out.hint = 'Adds up to the full amount';
  } else {
    for (const r of on) { const x = r.val === '' ? 0 : Number(r.val.replace(',', '.')); if (!(x >= 0 && x <= 1e5)) { out.err = 'Use plain numbers for each person.'; return out; } if (Math.round(x * 1000)) out.of[r.id] = Math.round(x * 1000) / 1000; }
    const sum = Math.round(S.total(out.of) * 1000) / 1000;
    out.owed = S.divide(amount, out.of);
    if (split === 'percent' && sum !== 100) out.err = sum < 100 ? `${+(100 - sum).toFixed(3)}% left to assign.` : `That's ${+(sum - 100).toFixed(3)}% over 100%.`;
    else if (!sum) out.err = 'Give at least one person a share.';
    else out.hint = split === 'percent' ? 'Adds up to 100%' : `${sum} shares, ${m(Math.round(amount / sum))} per share`;
  }
  return out;
}
function sync() {
  $('payers').hidden = $('ePayer').value !== '*';
  document.querySelectorAll('#modes button').forEach(b => b.setAttribute('aria-pressed', b.dataset.mode === split));
  const r = readExpense(), cur = current().currency, boxes = [...document.querySelectorAll('#splits [type=checkbox]')];
  document.querySelectorAll('#splits .p').forEach(p => {
    const c = p.querySelector('[type=checkbox]'), val = p.querySelector('.val');
    p.classList.toggle('no', split === 'equal'); val.hidden = split === 'equal'; val.disabled = !c.checked;
    val.placeholder = split === 'percent' ? '%' : '0';
    p.querySelector('output').textContent = c.checked && split !== 'exact' && r.owed[c.dataset.id] ? money(r.owed[c.dataset.id], cur) : '';
  });
  $('allNone').textContent = boxes.every(b => b.checked) ? 'Clear all' : 'Select all';
  $('eHint').textContent = r.amount ? r.err || r.hint : '';
  return r;
}
$('expForm').addEventListener('input', e => {
  if (e.target.id === 'ePayer' && e.target.value === '*' && ![...document.querySelectorAll('#payers input')].some(i => i.value)) $('payers').hidden = false;
  $('eErr').textContent = ''; sync();
});
$('modes').onclick = e => {
  const k = e.target.dataset.mode; if (!k || k === split) return;
  // Carry the current split over so switching starts from something sensible.
  const r = readExpense(), cur = current().currency, on = [...document.querySelectorAll('#splits [type=checkbox]:checked')].map(c => c.dataset.id);
  const pc = k === 'percent' ? S.divide(10000, Object.fromEntries(on.map(i => [i, r.owed[i] || (S.total(r.owed) ? 0 : 1)]))) : {};
  document.querySelectorAll('#splits .val').forEach((v, i) => { const id = document.querySelectorAll('#splits [type=checkbox]')[i].dataset.id; v.value = !on.includes(id) ? '' : k === 'exact' ? (r.owed[id] ? plain(r.owed[id], cur) : '') : k === 'percent' ? String((pc[id] || 0) / 100) : k === 'shares' ? '1' : ''; });
  split = k; $('eErr').textContent = ''; sync();
};
$('allNone').onclick = () => { const b = [...document.querySelectorAll('#splits [type=checkbox]')], all = b.every(x => x.checked); b.forEach(x => x.checked = !all); sync(); };
$('expForm').onsubmit = async ev => {
  ev.preventDefault();
  const g = current(), r = sync(), title = $('eTitle').value.trim(), date = $('eDate').value;
  const err = !title ? 'Say what it was for.' : r.err || (!date ? 'Pick a date.' : '');
  if (err) { $('eErr').textContent = err; $('eHint').textContent = ''; if (!title) $('eTitle').focus(); return; }
  const e = { gid: g.id, kind: 'expense', title, amount: r.amount, paid: r.paid, owed: r.owed, split: { mode: split, of: r.of }, cat: $('eCat').value, date, at: editing?.at || new Date().toISOString() };
  const id = editing?.id || newId(), fresh = !editing;
  if (await busy($('eSave'), 'eErr', () => store.set('entries', id, e))) { if ($('ePayer').value !== '*') prefs.set('payer/' + g.id, $('ePayer').value); $('expDlg').close(); toast(fresh ? 'Expense added' : 'Expense updated'); }
};

/* ---------- payments ---------- */
function openPayment(d, e) {
  const g = current(); if (!g || !store.canWrite) return;
  const v = view(g), o = v.people.map(p => `<option value="${esc(p.id)}">${esc(p.name)}</option>`).join(''); editing = e || null;
  $('pFrom').innerHTML = $('pTo').innerHTML = o; $('pFrom').value = d.from; $('pTo').value = d.to; $('pAmount').value = d.amount; $('pDate').value = d.date;
  $('payTitle').textContent = e ? 'Edit payment' : 'Record payment'; $('pDel').hidden = !e; $('pErr').textContent = '';
  document.querySelectorAll('.cur').forEach(x => x.textContent = 'in ' + g.currency);
  if (!$('payDlg').open) $('payDlg').showModal();
}
$('payForm').onsubmit = async ev => {
  ev.preventDefault();
  const g = current(), amount = S.parseMoney($('pAmount').value, S.digits(g.currency)), from = $('pFrom').value, to = $('pTo').value, date = $('pDate').value;
  const err = !from || !to ? 'Choose both people.' : from === to ? 'Choose two different people.' : !amount ? 'Enter the amount, like 450.' : !date ? 'Pick a date.' : '';
  if (err) { $('pErr').textContent = err; return; }
  const id = editing?.id || newId();
  if (await busy($('pSave'), 'pErr', () => store.set('entries', id, { gid: g.id, kind: 'payment', from, to, amount, date, at: editing?.at || new Date().toISOString() }))) { $('payDlg').close(); toast('Payment saved'); }
};
const removeEntry = (btn, err, dlg) => async () => {
  const { id, ...body } = editing;
  if (await busy(btn, err, () => store.remove('entries', id))) { dlg.close(); toast('Deleted', () => store.set('entries', id, body)); }
};
$('eDel').onclick = removeEntry($('eDel'), 'eErr', $('expDlg'));
$('pDel').onclick = removeEntry($('pDel'), 'pErr', $('payDlg'));

/* ---------- people and settings ---------- */
let sure = false;
const curOpts = sel => [...new Set([sel, ...CURS])].map(c => `<option${c === sel ? ' selected' : ''}>${esc(c)}</option>`).join('');
const memRow = (id, name, used) => `<div class="m" data-id="${esc(id)}"><input id="mem-${esc(id)}" maxlength="30" value="${esc(name)}" aria-label="Name">${used ? '<span>In expenses</span>' : '<button type="button" class="link" data-rm>Remove</button>'}</div>`;
const addRows = () => { for (const n of names($('sAdd').value)) $('members').insertAdjacentHTML('beforeend', memRow(newId(), n)); $('sAdd').value = ''; };
$('sAddBtn').onclick = () => { $('sErr').textContent = $('sAdd').value.trim() ? '' : 'Type a name first.'; addRows(); $('sAdd').focus(); };
$('openPeople').onclick = () => {
  const g = current(), used = new Set(entriesOf(g).flatMap(e => e.kind === 'payment' ? [e.from, e.to] : [...Object.keys(e.paid), ...Object.keys(e.owed)]));
  $('sName').value = g.name; $('sCur').innerHTML = curOpts(g.currency); $('sCur').disabled = entriesOf(g).length > 0; $('sAdd').value = ''; $('sErr').textContent = ''; sure = false; $('sDel').textContent = g._own === false ? 'Leave group' : 'Delete group';
  $('members').innerHTML = membersOf(g).map(p => memRow(p.id, p.name, used.has(p.id))).join('');
  $('shareHint').textContent = "People here are just names, so nobody needs an account to be included." + (store.kind === 'shared' ? ' To let friends open this page and add expenses, use Share and invite them.' : online() ? ' Use Invite friends to let them join and add expenses themselves.' : '');
  $('setDlg').showModal();
};
$('members').onclick = e => { if (e.target.dataset.rm !== undefined) e.target.closest('.m').remove(); };
$('setForm').onsubmit = async ev => {
  ev.preventDefault(); addRows();
  const g = current(), members = {}, all = []; let t = Date.now();
  for (const r of document.querySelectorAll('#members .m')) { const name = r.firstElementChild.value.trim(); if (!name) { $('sErr').textContent = "A name can't be empty."; return; } members[r.dataset.id] = { at: t++, ...g.members[r.dataset.id], name }; all.push(name.toLowerCase()); }
  const err = !$('sName').value.trim() ? 'Give the group a name.' : new Set(all).size < all.length ? 'Two people have the same name. Add an initial to tell them apart.' : all.length < 2 ? 'A group needs at least two people.' : '';
  if (err) { $('sErr').textContent = err; return; }
  const { id, ...rest } = g;
  if (await busy($('sSave'), 'sErr', () => store.set('groups', id, { ...rest, name: $('sName').value.trim(), currency: $('sCur').value, members }))) { $('setDlg').close(); toast('Changes saved'); }
};
$('sDel').onclick = async () => {
  const g = current();
  if (g._own === false) {
    if (!sure) { sure = true; $('sErr').textContent = "You'll need an invite link to come back. Your name and expenses stay in the group."; $('sDel').textContent = 'Yes, leave'; return; }
    if (await busy($('sDel'), 'sErr', () => store.leave(g.id))) { $('setDlg').close(); location.hash = 'home'; toast('You left the group'); }
    return;
  }
  if (!sure) { sure = true; $('sErr').textContent = `This deletes ${g.name} and its ${plural(entriesOf(g).length, 'entry').replace('entrys', 'entries')} for everyone. It can't be undone.`; $('sDel').textContent = 'Yes, delete it'; return; }
  const ids = online() ? [] : entriesOf(g).map(e => e.id); // online, the database removes them with the group
  if (await busy($('sDel'), 'sErr', async () => { for (const id of ids) await store.remove('entries', id); await store.remove('groups', g.id); })) { $('setDlg').close(); location.hash = 'home'; toast('Group deleted'); }
};

/* ---------- new group ---------- */
$('gCur').innerHTML = curOpts(guessCur());
const makeGroup = async (name, currency, people, build) => {
  const id = newId(), t = Date.now(), ids = people.map(newId), members = Object.fromEntries(people.map((n, i) => [ids[i], { name: n, at: t + i }]));
  await store.set('groups', id, { name, currency, members, at: new Date().toISOString() });
  for (const e of build ? build(ids) : []) await store.set('entries', newId(), { gid: id, ...e });
  location.hash = 'g-' + id; render(); scrollTo(0, 0);
};
let crew = [];
const clash = list => new Set(list.map(n => n.toLowerCase())).size < list.length;
const TWICE = 'That name is already in the group. Add an initial to tell them apart.';
function drawCrew() { $('gList').innerHTML = crew.map((n, i) => `<li>${face(n, i)}${esc(n)}<button type="button" data-x="${i}" aria-label="Remove ${esc(n)}">×</button></li>`).join('') || '<li class="none">Add yourself and at least one friend.</li>'; }
function addCrew() {
  const more = names($('gPerson').value);
  if (clash([...crew, ...more])) { $('gErr').textContent = TWICE; return false; }
  crew.push(...more); $('gPerson').value = ''; $('gErr').textContent = ''; drawCrew(); return true;
}
function openNew() { $('gErr').textContent = ''; drawCrew(); if (!$('newDlg').open) $('newDlg').showModal(); $('gName').focus(); }
$('openNew').onclick = openNew;
$('gAdd').onclick = () => { if (!$('gPerson').value.trim()) $('gErr').textContent = 'Type a name first.'; else addCrew(); $('gPerson').focus(); };
$('gList').onclick = e => { if (e.target.dataset.x) { crew.splice(e.target.dataset.x, 1); drawCrew(); $('gPerson').focus(); } };
$('newGroup').onsubmit = async ev => {
  ev.preventDefault();
  if (!addCrew()) return;
  const name = $('gName').value.trim(), err = !name ? 'Give the outing a name.' : crew.length < 2 ? 'Add at least two people.' : crew.length > 60 ? 'Groups can have up to 60 people.' : '';
  if (err) { $('gErr').textContent = err; $(name ? 'gPerson' : 'gName').focus(); return; }
  if (await busy($('gSave'), 'gErr', () => makeGroup(name, $('gCur').value, crew))) { $('newDlg').close(); $('gName').value = ''; crew = []; toast('Group created'); }
};

/* ---------- add person, from a card or inside a group ---------- */
let into = null;
function drawPeople() {
  const g = groups.find(x => x.id === into); if (!g) return $('perDlg').close();
  const p = membersOf(g); $('perTitle').textContent = 'Add person to ' + g.name; $('perCount').textContent = `In this group (${p.length})`;
  $('perList').innerHTML = p.map((m, i) => `<li>${face(m.name, i)}${esc(m.name)}</li>`).join('');
}
function openPerson(id) { into = id; $('perName').value = ''; $('perErr').textContent = ''; drawPeople(); $('perDlg').showModal(); $('perName').focus(); }
$('addPerson').onclick = () => openPerson(current().id);
$('perForm').onsubmit = async ev => {
  ev.preventDefault();
  const g = groups.find(x => x.id === into), more = names($('perName').value); if (!g) return;
  const have = membersOf(g).map(p => p.name), err = !more.length ? 'Type a name first.' : clash([...have, ...more]) ? TWICE : have.length + more.length > 60 ? 'Groups can have up to 60 people.' : '';
  if (err) { $('perErr').textContent = err; return; }
  const { id, ...rest } = g, t = Date.now(), added = Object.fromEntries(more.map((name, i) => [newId(), { name, at: t + i }]));
  if (await busy($('perSave'), 'perErr', () => store.set('groups', id, { ...rest, members: { ...g.members, ...added } }))) { $('perName').value = ''; drawPeople(); toast(more.join(', ') + ' added'); }
  $('perName').focus();
};
$('groups').onclick = e => {
  const d = e.target.dataset;
  if (d.per) openPerson(d.per);
  if (d.exp) { then = openExpense; location.hash = 'g-' + d.exp; }
};
for (const [box, go] of [['gPerson', () => $('gAdd').click()], ['sAdd', () => $('sAddBtn').click()]]) $(box).onkeydown = e => { if (e.key === 'Enter' && !e.isComposing && e.target.value.trim()) { e.preventDefault(); go(); } };
$('sample').onclick = () => busy($('sample'), 'hErr', () => {
  const cur = $('gCur').value, k = 10 ** S.digits(cur) * ({ INR: 50, JPY: 100, KRW: 1000, IDR: 10000, VND: 20000, PHP: 40, THB: 30, PKR: 200, BDT: 80, LKR: 250, NPR: 100 }[cur] || 1);
  const ago = n => { const d = new Date(); d.setDate(d.getDate() - n); return new Date(d - d.getTimezoneOffset() * 6e4).toISOString().slice(0, 10); };
  return makeGroup('Sample: lake weekend', cur, ['Asha', 'Ben', 'Chloe', 'Dev', 'Ines'], p => [
    ['Cabin, two nights', 300, 0, [0, 1, 2, 3, 4], 'Stay', 3], ['Fuel', 90, 1, [0, 1, 2, 3], 'Travel', 3], ['Groceries', 134, 2, [0, 1, 2, 3, 4], 'Food', 2],
    ['Kayak hire', 120, 3, [1, 3, 4], 'Tickets', 2], ['Dinner by the dock', 265, 4, [0, 1, 2, 3, 4], 'Food', 1], ['Drinks', 56, 1, [1, 2, 4, 0], 'Drinks', 1],
  ].map(([title, a, by, who, cat, d], i) => { const amount = Math.round(a * k), of = Object.fromEntries(who.map(w => [p[w], 1])); return { kind: 'expense', title, amount, paid: { [p[by]]: amount }, owed: S.divide(amount, of), split: { mode: 'equal', of }, cat, date: ago(d), at: new Date(Date.now() + i).toISOString() }; }));
});

/* ---------- accounts: invites, and which name is you ---------- */
const later = new Set();
$('invite').onclick = () => { $('invLink').value = store.link(current()); $('invErr').textContent = ''; $('invDlg').showModal(); $('invCopy').focus(); };
$('invLink').onfocus = () => $('invLink').select();
$('invCopy').onclick = async () => { try { await navigator.clipboard.writeText($('invLink').value); $('invDlg').close(); toast('Link copied. Paste it in your group chat.'); } catch { $('invLink').focus(); $('invErr').textContent = 'Copy the selected link yourself.'; } };
$('invNew').onclick = async () => { if (await busy($('invNew'), 'invErr', () => store.newInvite(current().id))) { $('invLink').value = store.link(current()); toast('New link ready'); } };
$('acct').lastElementChild.onclick = () => store.signOut();
function askWho() {
  const g = online() && got.groups && got.entries && current();
  if (!g || later.has(g.id) || document.querySelector('dialog[open]') || view(g).me) return;
  later.add(g.id); $('whoErr').textContent = ''; $('whoName').value = '';
  $('whoList').innerHTML = membersOf(g).map((p, i) => g._taken.includes(p.id) ? '' : `<button type="button" data-id="${esc(p.id)}">${face(p.name, i)}${esc(p.name)}</button>`).join('');
  $('whoDlg').showModal();
}
$('whoList').onclick = async e => { const b = e.target.closest('[data-id]'); if (b && await busy(b, 'whoErr', () => store.claim(current().id, b.dataset.id))) $('whoDlg').close(); };
$('whoForm').onsubmit = async ev => {
  ev.preventDefault();
  const { id, ...rest } = current(), name = $('whoName').value.trim();
  if (!name || clash([...membersOf(rest).map(p => p.name), name])) { $('whoErr').textContent = name ? 'That name is already in the group. Pick it above, or add an initial.' : 'Type your name first.'; return; }
  const mine = newId();
  if (await busy($('whoSave'), 'whoErr', async () => { await store.set('groups', id, { ...rest, members: { ...rest.members, [mine]: { name, at: Date.now() } } }); await store.claim(id, mine); })) $('whoDlg').close();
};

/* ---------- page events ---------- */
$('addExp').onclick = () => openExpense();
$('addPay').onclick = () => { const v = view(current()), t = v.plan.find(t => t.from === v.me) || v.plan[0]; openPayment({ from: t?.from || v.me || v.people[0].id, to: t?.to || v.people.find(p => p.id !== (v.me || v.people[0].id)).id, amount: t ? plain(t.amount, v.g.currency) : '', date: today() }); };
$('plan').onclick = e => {
  const v = view(current());
  if (e.target.dataset.pay) { const t = v.plan[e.target.dataset.pay]; if (t) openPayment({ ...t, amount: plain(t.amount, v.g.currency), date: today() }); }
  if (e.target.id === 'copyPlan') copy(`${v.g.name}: ${v.m(v.spent)} spent\n` + v.plan.map(t => `${v.name[t.from]} pays ${v.name[t.to]} ${v.m(t.amount)}`).join('\n'), 'Copied. Paste it in your group chat.');
};
$('list').onclick = ev => { const e = entries.find(x => x.id === ev.target.closest('[data-e]')?.dataset.e); if (e) e.kind === 'payment' ? openPayment({ ...e, amount: plain(e.amount, current().currency) }, e) : openExpense(e); };
$('copyRows').onclick = () => {
  const v = view(current()), safe = s => String(s).replace(/[\t\n]/g, ' ').replace(/^[=+@-]/, "'$&"), n = (x, neg) => x ? (neg ? '-' : '') + plain(Math.abs(x), v.g.currency) : '0';
  copy([['Date', 'What', 'Type', 'Amount ' + v.g.currency, ...v.people.map(p => safe(p.name))].join('\t'), ...[...v.list].reverse().map(e => { const b = S.balances(v.people.map(p => p.id), [e]); return [e.date, e.kind === 'payment' ? safe(v.name[e.from] + ' paid ' + v.name[e.to]) : safe(e.title), e.kind === 'payment' ? 'Payment' : e.cat, plain(e.amount, v.g.currency), ...v.people.map(p => n(b[p.id], b[p.id] < 0))].join('\t'); })].join('\n'), 'Copied. Paste it into a spreadsheet.');
};
$('me').onchange = async () => {
  const g = current(), id = $('me').value; $('me').blur();
  if (online()) { later.add(g.id); try { await store.claim(g.id, id); } catch (e) { toast(why(e)); } } else prefs.set('me/' + g.id, id);
  render();
};
$('find').oninput = $('who').onchange = () => renderList(view(current()));
for (const k of ['S', 'D']) $('mode' + k).onclick = () => {
  mode = k; for (const j of ['S', 'D']) $('mode' + j).setAttribute('aria-pressed', j === k);
  $('ring').classList.remove('anim'); drawRing(view(current())); void $('ring').getBoundingClientRect(); $('ring').classList.add('anim');
};
$('toast').lastElementChild.onclick = async () => { const f = undo; $('toast').hidden = true; try { await f?.(); toast('Restored'); } catch (e) { toast(why(e)); } };
document.querySelectorAll('[data-close]').forEach(b => b.onclick = () => b.closest('dialog').close());
addEventListener('hashchange', () => { document.querySelectorAll('dialog[open]').forEach(d => d.close()); $('find').value = ''; $('who').value = ''; render(); scrollTo(0, 0); const f = then; then = null; f?.(); askWho(); });
let lastW = 0;
const ro = new ResizeObserver(() => { const w = document.body.clientWidth; if (w === lastW) return; lastW = w; $('ring').classList.remove('anim'); const g = store && got.groups && current(); if (g) drawRing(view(g)); else if (!$('home').hidden && !groups.length) drawDemo(); });
ro.observe(document.body);

/* ---------- keep half-typed forms when the page updates itself ---------- */
const snap = () => {
  const d = { ng: { name: $('gName').value, person: $('gPerson').value, cur: $('gCur').value, crew, open: $('newDlg').open }, hash: location.hash };
  if ($('perDlg').open) d.per = { into, name: $('perName').value };
  if ($('expDlg').open) d.exp = { id: editing?.id, d: { title: $('eTitle').value, amount: $('eAmount').value, date: $('eDate').value, cat: $('eCat').value, payer: $('ePayer').value, paid: Object.fromEntries([...document.querySelectorAll('#payers input')].map(i => [i.dataset.id, i.value])), mode: split, on: [...document.querySelectorAll('#splits [type=checkbox]:checked')].map(c => c.dataset.id), val: Object.fromEntries([...document.querySelectorAll('#splits .p')].map(p => [p.firstElementChild.dataset.id, p.querySelector('.val').value])) } };
  if ($('payDlg').open) d.pay = { id: editing?.id, d: { from: $('pFrom').value, to: $('pTo').value, amount: $('pAmount').value, date: $('pDate').value } };
  if ($('setDlg').open) d.set = { name: $('sName').value, add: [...document.querySelectorAll('#members .m')].filter(r => !current()?.members[r.dataset.id]).map(r => r.firstElementChild.value).concat($('sAdd').value).filter(Boolean).join(', ') };
  return d;
};
function restore() {
  const d = draft; if (!d || !got.groups || !got.entries) return; draft = null;
  if (d.ng?.open && store.canWrite) return openNew();
  if (d.per && store.canWrite && groups.some(g => g.id === d.per.into)) { openPerson(d.per.into); $('perName').value = d.per.name; return; }
  if (!current()) return;
  if (d.exp) { const e = entries.find(x => x.id === d.exp.id); if (e || !d.exp.id) openExpense(e, d.exp.d); }
  else if (d.pay) { const e = entries.find(x => x.id === d.pay.id); if (e || !d.pay.id) openPayment(d.pay.d, e); }
  else if (d.set) { $('openPeople').click(); $('sName').value = d.set.name; $('sAdd').value = d.set.add; }
}

/* ---------- start ---------- */
const say = t => { $('notice').textContent = t; $('notice').hidden = !t; };
async function start(saved) {
  if (saved?.home) saved.ng = { name: saved.home[0], person: '', crew: names(saved.home[1]), cur: saved.home[2] };
  if (saved?.ng) { const n = saved.ng; $('gName').value = n.name; $('gPerson').value = n.person; crew = n.crew; if (n.cur) $('gCur').value = n.cur; draft = saved; if (saved.hash && !location.hash) location.hash = saved.hash; }
  const slow = setTimeout(() => $('blankText').textContent = 'This is taking longer than usual. Still trying.', 10000);
  let bad = '';
  store = await Store.open().catch(e => { bad = e?.say || (window.CONFIG?.supabaseUrl ? "Can't reach the server. Check your connection and reload the page." : ''); return null; });
  if (bad) { clearTimeout(slow); $('blankTitle').textContent = "The app couldn't start"; $('blankText').textContent = bad; return; }
  if (!store) { clearTimeout(slow); $('blankTitle').textContent = "The shared groups aren't available"; $('blankText').textContent = 'Sign in to Claude, then reload this page. If you are signed in, ask the person who shared it to check your access.'; return; }
  const base = store.kind === 'local' ? 'Groups are saved in this browser only.' : store.canWrite ? '' : 'You can view these groups. To add expenses, ask the owner to give you edit access.';
  say(base);
  if (online()) {
    $('blankText').textContent = ''; $('acct').hidden = false; $('acct').firstElementChild.textContent = 'Signed in as ' + store.email + '.'; if (store.notice) toast(store.notice);
    store.onDown = off => say(off ? "Can't reach the server. Showing what was last loaded and trying again." : base);
  }
  const live = {};
  const stale = setTimeout(() => { if (!online() && got.groups && got.entries) say("Can't reach the shared data yet, so this may be out of date."); }, 10000);
  const on = (c, put) => store.watch(c, (rows, fresh) => {
    put(rows); if (fresh || rows.length) got[c] = 1; if (fresh) live[c] = 1;
    if (got.groups && got.entries) clearTimeout(slow);
    if (live.groups && live.entries) { clearTimeout(stale); say(base); }
    render(); restore(); askWho(); if ($('perDlg').open) drawPeople();
  }, e => { clearTimeout(slow); clearTimeout(stale); say('The connection to the shared data ended. Reload the page to keep going.'); if (!got[c]) $('blankTitle').textContent = "The groups couldn't be loaded"; });
  on('groups', r => groups = r.filter(goodGroup)); on('entries', r => entries = r.filter(goodEntry));
}
const hot = self.claude?.hot;
hot?.snapshot(snap);
if (hot?.ready) hot.ready(start); else start(hot?.data);
}
