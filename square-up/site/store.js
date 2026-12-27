// Two collections, "groups" and "entries". On claude.ai they live in the page's
// shared database; with config.js filled in, online.js takes over; opened as a plain
// file they live in this browser.
(function (root) {
  'use strict';
  const KEY = 'square-up/v1';

  function localStore() {
    let data = { groups: {}, entries: {} };
    try { data = { ...data, ...JSON.parse(localStorage.getItem(KEY) || '{}') }; } catch {}
    const subs = { groups: [], entries: [] };
    const tell = c => subs[c].forEach(f => f(Object.entries(data[c]).map(([id, d]) => ({ ...d, id })), true));
    const save = c => { try { localStorage.setItem(KEY, JSON.stringify(data)); } catch { throw { code: 'local' }; } finally { tell(c); } };
    return {
      kind: 'local', canWrite: true,
      watch(c, next) { subs[c].push(next); tell(c); },
      async set(c, id, d) { data[c][id] = d; save(c); },
      async remove(c, id) { delete data[c][id]; save(c); },
    };
  }

  async function open() {
    if (root.CONFIG?.supabaseUrl) return root.Online.open(root.CONFIG);
    if (!root.claude?.use) return localStore();
    const [db, user] = await Promise.all([root.claude.use('db'), root.claude.use('user').catch(() => null)]);
    if (!db) return null;
    let can = null;
    try { can = user && await user.can('data.write'); } catch {}
    const retry = async f => {
      try { return await f(); } catch (e) {
        if (e?.code !== 'unavailable') throw e;
        await new Promise(r => setTimeout(r, 400 + Math.random() * 600));
        return f();
      }
    };
    return {
      kind: 'shared', canWrite: can !== false,
      watch(c, next, fail) {
        db.collection(c).onSnapshot(s => next(s.docs.map(d => ({ ...d.data(), id: d.id })), !s.metadata.fromCache), fail);
      },
      set: (c, id, d) => retry(() => db.doc(c + '/' + id).set(d)),
      remove: (c, id) => retry(() => db.doc(c + '/' + id).delete()),
    };
  }

  root.Store = { open };
})(self);
