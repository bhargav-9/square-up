const { as, pool } = require('./shim.js'), assert = require('assert');
(async () => {
  const mk = async e => (await pool.query('insert into auth.users(email) values($1) returning id', [e])).rows[0].id;
  const [a, b, x] = [await mk('ra'), await mk('rb'), await mk('rx')], D = JSON.stringify({ name: 'G', members: { m1: {}, m2: {} } });
  const no = async (l, p) => { let r; try { r = await p; } catch (e) { return console.log('blocked ', l, '(' + e.code + ')'); } assert.ok(r.length === 0, 'NOT BLOCKED: ' + l); console.log('blocked ', l, '(no rows)'); };
  await as(a, 'select public.save_group($1,$2)', ['rulesgrp', D]); await as(a, "insert into public.entries(id,gid,data) values('ruleent1','rulesgrp','{}')");
  const code = (await as(a, "select invite from public.groups where id='rulesgrp'"))[0].invite;
  await as(b, 'select public.join_group($1)', [code]); await as(b, "select public.claim_member('rulesgrp','m1')"); assert.equal((await as(b, "select * from public.entries where gid='rulesgrp'")).length, 1);
  await as(x, "select public.save_group('othergrp',$1)", [D]);
  for (const [who, id] of [['outsider', x], ['signed-out visitor', null]]) {
    for (const t of ['groups', 'group_users', 'entries']) await no(who + ' reads ' + t, as(id, `select * from public.${t} where ${t === 'groups' ? 'id' : t === 'entries' ? 'gid' : 'group_id'}='rulesgrp'`));
    await no(who + ' adds an expense', as(id, "insert into public.entries(id,gid,data) values('evil0001','rulesgrp','{}') returning id"));
    await no(who + ' edits an expense', as(id, "update public.entries set data='{\"x\":1}' where id='ruleent1' returning id"));
    await no(who + ' takes over an expense id', as(id, "insert into public.entries(id,gid,data) values('ruleent1','othergrp','{}') on conflict(id) do update set gid=excluded.gid returning id"));
    await no(who + ' deletes an expense', as(id, "delete from public.entries where id='ruleent1' returning id"));
    await no(who + ' overwrites the group', as(id, "select public.save_group('rulesgrp','{}')"));
    await no(who + ' adds self without a code', as(id, "insert into public.group_users(group_id,user_id) values('rulesgrp',$1) returning 1", [id || a]));
    await no(who + ' replaces the invite', as(id, "select public.new_invite('rulesgrp')"));
  }
  assert.equal((await as(x, "select public.join_group('wrongcode') as g"))[0].g, null); console.log('blocked  wrong invite code');
  await no('member deletes a group they did not create', as(b, "delete from public.groups where id='rulesgrp' returning id"));
  await no('member removes someone else', as(b, 'delete from public.group_users where user_id=$1 returning 1', [a]));
  await no('two accounts claim one name', as(a, "select public.claim_member('rulesgrp','m1')"));
  await no('member changes the invite directly', as(b, "update public.groups set invite='aaaaaaaaaa' returning 1"));
  await as(a, "select public.new_invite('rulesgrp')"); assert.equal((await as(x, 'select public.join_group($1) as g', [code]))[0].g, null); console.log('blocked  old invite after a new one is made');
  await as(a, "delete from public.groups where id='rulesgrp'"); assert.equal((await pool.query("select 1 from public.entries where gid='rulesgrp'")).rowCount, 0); console.log('ok       creator deletes group and its expenses');
  await pool.end();
})().catch(e => { console.error('FAIL', e.message); process.exit(1); });
