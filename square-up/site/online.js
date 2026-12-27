// Accounts, invite links and shared data through Supabase. Used only when config.js is
// filled in. Gives app.js the same store as store.js, plus invites and "which one is me".
(function (root) {
  'use strict';
  const $ = id => document.getElementById(id), KEY = 'square-up/join';
  const keep = { get() { try { return localStorage.getItem(KEY); } catch { return null; } }, set(v) { try { v ? localStorage.setItem(KEY, v) : localStorage.removeItem(KEY); } catch {} } };
  const script = src => new Promise((ok, no) => { const s = document.createElement('script'); s.src = src; s.onload = ok; s.onerror = no; document.head.append(s); });
  const secret = k => { if (k.startsWith('sb_secret_')) return true; try { return JSON.parse(atob(k.split('.')[1].replace(/-/g, '+').replace(/_/g, '/'))).role === 'service_role'; } catch { return false; } };
  const words = e => /invalid login/i.test(e.message) ? "That email and password don't match. Check them, or create an account."
    : /already registered/i.test(e.message) ? 'There is already an account with that email. Sign in instead.'
    : /not confirmed/i.test(e.message) ? 'Confirm your email first, using the link we sent you.'
    : e.status === 429 ? 'Too many tries. Wait a minute, then try again.'
    : e.code === 'weak_password' ? e.message : /email/i.test(e.message) && e.status === 400 ? 'That email address looks wrong.' : "That didn't work. Check your connection and try again.";

  function signIn(sb, cfg, invited, recovery) {
    let mode = recovery ? 'reset' : invited ? 'up' : 'in';
    const show = () => {
      $('auTitle').textContent = { in: 'Sign in', up: 'Create your account', reset: 'Choose a new password' }[mode];
      $('auText').textContent = mode === 'reset' ? '' : invited ? "A friend invited you to split costs. You'll join their group next." : 'Split costs with friends and see the fewest payments that settle everyone.';
      $('auGo').textContent = { in: 'Sign in', up: 'Create account', reset: 'Save password' }[mode];
      $('auSwap').textContent = mode === 'in' ? 'Create an account' : 'I already have an account';
      $('auSwap').hidden = mode === 'reset'; $('auMail').hidden = mode === 'reset'; $('auGoogle').hidden = !cfg.google || mode === 'reset'; $('auForgot').hidden = !cfg.email || mode !== 'in';
      $('auPass').autocomplete = mode === 'in' ? 'current-password' : 'new-password'; $('auErr').textContent = '';
    };
    $('auth').hidden = false; $('blank').hidden = true; show();
    return new Promise(done => {
      const finish = session => { $('auth').hidden = true; $('blank').hidden = false; $('auPass').value = ''; done(session); };
      $('auSwap').onclick = () => { mode = mode === 'in' ? 'up' : 'in'; show(); };
      const back = location.origin + location.pathname;
      $('auGoogle').onclick = async () => { const { error } = await sb.auth.signInWithOAuth({ provider: 'google', options: { redirectTo: back } }); if (error) $('auErr').textContent = words(error); };
      $('auForgot').onclick = async () => { const email = $('auEmail').value.trim(); if (!email) return $('auErr').textContent = 'Type your email first.'; const { error } = await sb.auth.resetPasswordForEmail(email, { redirectTo: back }); $('auErr').textContent = error ? words(error) : 'If that address has an account, a reset link is on its way.'; };
      $('auForm').onsubmit = async ev => {
        ev.preventDefault();
        const email = $('auEmail').value.trim(), password = $('auPass').value;
        if (mode !== 'reset' && !/^\S+@\S+\.\S+$/.test(email)) return $('auErr').textContent = 'Enter your email address.';
        if (mode === 'in' ? !password : password.length < 8) return $('auErr').textContent = mode === 'in' ? 'Enter your password.' : 'Use at least 8 characters for the password.';
        $('auGo').disabled = true; $('auErr').textContent = '';
        try {
          const { data, error } = mode === 'reset' ? await sb.auth.updateUser({ password }) : mode === 'up' ? await sb.auth.signUp({ email, password, options: { emailRedirectTo: back } }) : await sb.auth.signInWithPassword({ email, password });
          if (error) $('auErr').textContent = words(error);
          else if (mode === 'reset') finish(recovery);
          else if (data.session) finish(data.session);
          else { mode = 'in'; show(); $('auErr').textContent = 'Check your email for a link to confirm your account, then sign in.'; }
        } catch (e) { $('auErr').textContent = words(e); } finally { $('auGo').disabled = false; }
      };
    });
  }

  async function open(cfg) {
    if (secret(cfg.supabaseKey)) throw { say: 'config.js contains a secret key. Replace it with the publishable key, and rotate the secret key in Supabase now, because anyone who visited could have read it.' };
    if (!root.supabase) await script('vendor/supabase.js');
    const code = /^#join-([a-z0-9]{8,64})$/.exec(location.hash)?.[1]; if (code) keep.set(code);
    const sb = root.supabase.createClient(cfg.supabaseUrl, cfg.supabaseKey);
    let recovering = false;
    sb.auth.onAuthStateChange(ev => { if (ev === 'PASSWORD_RECOVERY') recovering = true; if (ev === 'SIGNED_OUT') location.reload(); });
    let { data: { session } } = await sb.auth.getSession();
    await new Promise(r => setTimeout(r)); // lets a password-recovery link announce itself
    if (!session || recovering) session = await signIn(sb, cfg, !!keep.get(), recovering && session);
    const me = session.user.id;
    const ok = async q => { const { data, error } = await q; if (error) throw { code: error.code === '42501' ? 'gone' : error.code, message: error.message }; return data; };

    let notice = '';
    if (keep.get()) {
      const gid = await ok(sb.rpc('join_group', { p_code: keep.get() }));
      keep.set(null);
      if (gid) location.replace('#g-' + gid); else { location.replace('#home'); notice = "That invite link doesn't work any more. Ask your friend for a new one."; }
    }

    const subs = {}, last = {}, turn = {};
    const all = async (table, cols) => { // the API returns at most 1000 rows at a time
      const out = [];
      for (;;) { const page = await ok(sb.from(table).select(cols).order('id').range(out.length, out.length + 999)); out.push(...page); if (page.length < 1000) return out; }
    };
    const read = {
      async groups() {
        return (await all('groups', 'id,data,invite,created_by,group_users(user_id,member_id)')).map(r => ({
          ...r.data, id: r.id, _own: r.created_by === me, _invite: r.invite, _me: r.group_users.find(u => u.user_id === me)?.member_id || '',
          _taken: r.group_users.filter(u => u.user_id !== me && u.member_id).map(u => u.member_id),
        }));
      },
      async entries() { return (await all('entries', 'id,gid,data')).map(r => ({ ...r.data, gid: r.gid, id: r.id })); },
    };
    async function load(c) {
      if (!subs[c]) return;
      const n = turn[c] = (turn[c] || 0) + 1, rows = await read[c](), text = JSON.stringify(rows);
      if (n !== turn[c] || text === last[c]) return; // a newer read is on its way, or nothing changed
      last[c] = text; subs[c].next(rows, true);
    }
    const refresh = () => Promise.all([load('groups'), load('entries')]).then(() => down(false), () => down(true));
    const down = off => store.onDown?.(off);
    let timer, live = false;
    const soon = () => { clearTimeout(timer); timer = setTimeout(refresh, 250); };
    const ch = sb.channel('square-up');
    for (const table of ['groups', 'group_users', 'entries']) ch.on('postgres_changes', { event: '*', schema: 'public', table }, soon);
    ch.subscribe(s => { live = s === 'SUBSCRIBED'; if (live) soon(); });
    setInterval(() => { if (!live && !document.hidden) refresh(); }, cfg.pollMs || 20000); // when live updates can't connect
    document.addEventListener('visibilitychange', () => { if (!document.hidden) refresh(); });
    addEventListener('online', refresh);

    const clean = d => Object.fromEntries(Object.entries(d).filter(([k]) => k[0] !== '_'));
    const then = async (work, ...what) => { await ok(work); await Promise.all(what.map(load)).catch(soon); };
    const store = {
      kind: 'online', canWrite: true, email: session.user.email || '', notice, onDown: null,
      watch(c, next, fail) { subs[c] = { next, fail }; const go = () => load(c).then(() => down(false), () => { down(true); setTimeout(go, 3000); }); go(); },
      set(c, id, d) {
        if (c === 'groups') return then(sb.rpc('save_group', { p_id: id, p_data: clean(d) }), 'groups');
        const { gid, ...data } = clean(d);
        return then(sb.from('entries').upsert({ id, gid, data, updated_at: new Date().toISOString() }), 'entries');
      },
      remove: (c, id) => then(sb.from(c).delete().eq('id', id), 'groups', 'entries'),
      leave: gid => then(sb.from('group_users').delete().eq('group_id', gid).eq('user_id', me), 'groups', 'entries'),
      claim: (gid, member) => then(sb.rpc('claim_member', { p_group: gid, p_member: member || null }), 'groups'),
      newInvite: gid => then(sb.rpc('new_invite', { p_group: gid }), 'groups'),
      link: g => location.origin + location.pathname + '#join-' + g._invite,
      signOut: () => sb.auth.signOut({ scope: 'local' }),
    };
    addEventListener('hashchange', () => { if (/^#join-/.test(location.hash)) location.reload(); }); // an invite opened in a tab already signed in
    return store;
  }
  root.Online = { open };
})(self);
