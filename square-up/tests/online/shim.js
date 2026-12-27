// Test stand-in for Supabase's auth and REST servers. The SQL, roles and policies are real.
const http = require('http'), fs = require('fs'), path = require('path'), { Pool } = require('pg');
const pool = new Pool({ host: '127.0.0.1', port: +process.env.PGPORT || 5544, user: 'postgres', max: 8 }), SITE = path.join(__dirname, '../../site');
const tok = u => ['{"alg":"HS256"}', JSON.stringify({ sub: u.id, exp: Date.now() / 1000 + 3600 | 0, role: 'authenticated' }), 'x'].map(s => Buffer.from(s).toString('base64url')).join('.');
const sess = u => ({ access_token: tok(u), refresh_token: 'r', token_type: 'bearer', expires_in: 3600, user: { id: u.id, email: u.email, aud: 'authenticated' } });
async function as(uid, sql, args) {
  const c = await pool.connect();
  try { await c.query('begin'); await c.query("select set_config('request.uid',$1,true)", [uid || '']); await c.query('set local role ' + (uid ? 'authenticated' : 'anon')); const r = await c.query(sql, args); await c.query('commit'); return r.rows; }
  catch (e) { await c.query('rollback'); throw e; } finally { c.release(); }
}
const T = { groups: "select g.id,g.data,g.invite,g.created_by,coalesce((select json_agg(json_build_object('user_id',u.user_id,'member_id',u.member_id)) from public.group_users u where u.group_id=g.id),'[]') as group_users from public.groups g", entries: 'select id,gid,data from public.entries' };
exports.as = as; exports.pool = pool;
exports.server = http.createServer(async (q, s) => {
  const u = new URL(q.url, 'http://x'), send = (c, b) => { s.writeHead(c, { 'content-type': 'application/json' }); s.end(b === undefined ? '' : JSON.stringify(b)); };
  let raw = ''; for await (const d of q) raw += d; const body = raw ? JSON.parse(raw) : {};
  let uid = null; try { uid = JSON.parse(Buffer.from(q.headers.authorization.split('.')[1], 'base64url')).sub; } catch {}
  try {
    if (u.pathname === '/auth/v1/signup') { const r = await pool.query('insert into auth.users(email,pw) values($1,$2) on conflict do nothing returning *', [body.email, body.password]); return r.rows[0] ? send(200, sess(r.rows[0])) : send(422, { code: 'user_already_exists', msg: 'User already registered' }); }
    if (u.pathname === '/auth/v1/token') { const r = await pool.query('select * from auth.users where email=$1 and pw=$2', [body.email, body.password]); return r.rows[0] ? send(200, sess(r.rows[0])) : send(400, { code: 'invalid_credentials', msg: 'Invalid login credentials' }); }
    if (u.pathname.startsWith('/auth/v1/')) return send(204);
    if (u.pathname.startsWith('/rest/v1/rpc/')) { const f = u.pathname.split('/').pop().replace(/\W/g, ''), k = Object.keys(body); const r = await as(uid, `select public.${f}(${k.map((n, i) => n.replace(/\W/g, '') + ' => $' + (i + 1)).join()}) as v`, k.map(n => body[n] && typeof body[n] === 'object' ? JSON.stringify(body[n]) : body[n])); return send(200, r[0].v || null); }
    if (u.pathname.startsWith('/rest/v1/')) {
      const t = u.pathname.split('/').pop().replace(/\W/g, '');
      if (q.method === 'GET') return send(200, await as(uid, `${T[t]} order by id limit ${+u.searchParams.get('limit') || 1000} offset ${+u.searchParams.get('offset') || 0}`));
      if (q.method === 'POST') { await as(uid, 'insert into public.entries(id,gid,data,updated_at) values($1,$2,$3,$4) on conflict(id) do update set gid=excluded.gid,data=excluded.data,updated_at=excluded.updated_at', [body.id, body.gid, JSON.stringify(body.data), body.updated_at]); return send(201); }
      if (q.method === 'DELETE') { const w = [...u.searchParams].filter(([, v]) => v.startsWith('eq.')); await as(uid, `delete from public.${t} where ` + w.map(([k], i) => `${k.replace(/\W/g, '')}::text=$${i + 1}`).join(' and '), w.map(([, v]) => v.slice(3))); return send(204); }
    }
    if (u.pathname === '/config.js') { s.writeHead(200, { 'content-type': 'text/javascript' }); return s.end(`window.CONFIG={supabaseUrl:location.origin,supabaseKey:'${u.searchParams.get('k') || 'sb_publishable_test'}',pollMs:700}`); }
    const f = path.join(SITE, u.pathname === '/' ? 'index.html' : u.pathname);
    if (!fs.existsSync(f)) return send(404);
    s.writeHead(200, { 'content-type': { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css' }[path.extname(f)] || 'text/plain', 'content-security-policy': fs.readFileSync(SITE + '/_headers', 'utf8').match(/Policy: (.*)/)[1] }); s.end(fs.readFileSync(f));
  } catch (e) { send(e.code === '42501' ? 403 : e.code === '23505' ? 409 : 400, { code: e.code, message: e.message }); }
});
