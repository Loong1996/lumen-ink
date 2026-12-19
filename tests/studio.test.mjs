import assert from 'node:assert/strict';
import { test } from 'node:test';
import { DatabaseSync } from 'node:sqlite';
import { join } from 'node:path';
import { startSite } from './fixture.mjs';

async function studio(t) {
  const service = await startSite({ profile: true });
  t.after(() => service.close());
  const send = (url, data, cookie = '') =>
    fetch(service.origin + url, {
      method: 'POST',
      headers: { 'content-type': 'application/json', cookie, origin: service.origin },
      body: JSON.stringify(data),
    });
  const auth = await send('/api/studio', { action: 'login', password: service.password });
  const cookie = auth.headers.get('set-cookie').split(';')[0];
  const doAction = (action, payload = {}) => send('/api/studio', { action, ...payload }, cookie);
  const run = async (action, payload) => {
    const response = await doAction(action, payload);
    const json = await response.json();
    assert.equal(response.status, 200, action + ' ' + (json.error || ''));
    return json;
  };
  const read = (path) => fetch(service.origin + path).then((r) => r.text());
  const db = new DatabaseSync(join(service.cwd, 'data', 'lumen.db'));
  t.after(() => db.close());
  return { service, db, send, cookie, doAction, run, read };
}

test('updates keep the identity, creation time and visibility of existing records', async (t) => {
  const { run, doAction, read, db } = await studio(t);
  for (const [kind, table, field, input] of [
    ['note', 'notes', 'title', { title: '手记一', content: '暂无发布安排', weather: '晴', is_private: '1' }],
    [
      'project',
      'projects',
      'name',
      { name: '项目一', tagline: '第一条', sort_order: -3, demo_url: '/projects', tech_stack: 'TS,Astro' },
    ],
    [
      'curation',
      'curations',
      'title',
      { title: '拾遗一', kind: 'music', comment: '听后感', rating: 1, cover_url: '/share.png' },
    ],
    ['timeline', 'timeline', 'title', { title: '纪事一', date_label: '2026.12', description: '独立开发' }],
    ['friend', 'friends', 'name', { name: '邻里一', url: 'https://reader.test', avatar: '/share.png' }],
  ]) {
    const { entry } = await run('save_' + kind, input);
    const changed = input[field] + '已编辑';
    const { entry: updated } = await run('save_' + kind, { id: entry.id, [field]: changed });
    assert.deepEqual(updated, { ...entry, [field]: changed });
    assert.equal(db.prepare('SELECT count(*) AS n FROM ' + table + ' WHERE id=?').get(entry.id).n, 1);
    if (kind === 'note') {
      assert.doesNotMatch(await read('/notes'), /暂无发布安排/);
      await run('save_note', { id: entry.id, is_private: '0' });
      assert.match(await read('/notes'), /暂无发布安排/);
    }
    await run('delete_' + kind, { id: entry.id });
    for (const action of ['save_', 'delete_']) {
      assert.equal((await doAction(action + kind, { ...input, id: entry.id })).status, 404);
    }
    assert.equal((await doAction('save_' + kind, { ...input, id: 'invalid' })).status, 400);
  }
});

test('applications stay private until approved, can return to review, and cannot be approved after deletion', async (t) => {
  const { db, send, run, doAction, read } = await studio(t);
  const submission = { name: '茶馆测试', url: 'https://teahouse.test', description: '待审介绍' };
  assert.equal((await send('/api/friends', submission)).status, 200);
  const { id } = db.prepare('SELECT id FROM friends WHERE name=?').get(submission.name);
  const updated = await run('save_friend', { id, name: '茶馆修改', approved: 1 });
  assert.equal(updated.entry.approved, 0);
  const visible = async (expected) => {
    for (const path of ['/friends', '/api/search?q=' + encodeURIComponent('茶馆修改')]) {
      assert.equal((await read(path)).includes('茶馆修改'), expected, path);
    }
  };
  await visible(false);
  await run('approve_friend', { id });
  await visible(true);
  assert.equal((await doAction('approve_friend', { id })).status, 409);
  await run('unapprove_friend', { id });
  await visible(false);
  await run('delete_friend', { id });
  assert.equal((await doAction('approve_friend', { id })).status, 404);
  await run('save_settings', { settings: { enable_friend_apply: '0' } });
  assert.equal((await send('/api/friends', submission)).status, 403);
});

test('post revision conflicts and missing records cannot turn an update into a new post', async (t) => {
  const { run, doAction, read, db } = await studio(t);
  const original = {
    title: '文稿甲',
    content: '第一版',
    slug: 'first',
    draft: true,
    access_password: 'test-value',
  };
  const { post } = await run('save_post', original);
  assert.equal(post.has_password, 1);
  assert.ok(!('access_password' in post));
  const { post: latest } = await run('save_post', {
    id: post.id,
    revision: post.revision,
    title: '文稿乙',
    content: '第二版',
  });
  assert.equal(latest.slug, 'first');
  assert.equal(latest.draft, 1);
  assert.equal(latest.has_password, 1);
  assert.equal(latest.revision, post.revision + 1);
  for (const action of ['save_post', 'delete_post', 'toggle_post_draft']) {
    const conflict = await doAction(action, {
      ...original,
      id: post.id,
      revision: post.revision,
      draft: false,
    });
    assert.equal(conflict.status, 409);
  }
  assert.doesNotMatch(await read('/rss.xml'), /文稿甲|文稿乙/);
  assert.equal(db.prepare('SELECT content FROM posts WHERE id=?').get(post.id).content, '第二版');
  await run('delete_post', { id: latest.id, revision: latest.revision });
  assert.equal((await doAction('save_post', { ...original, id: post.id })).status, 404);
  assert.equal(db.prepare('SELECT count(*) AS n FROM posts WHERE slug=?').get('first').n, 0);
});

test('renaming a post keeps discussions and reactions together, even on conflicting slugs', async (t) => {
  const { run, doAction, db, send, cookie, read } = await studio(t);
  const input = { title: '地址变更测试', content: '原先的内容', slug: 'my-article' };
  const { post } = await run('save_post', input);
  const key = 'post:' + input.slug;
  assert.equal((await send('/api/comments', { target_key: key, content: '最早的留言' }, cookie)).status, 200);
  const top = db.prepare('SELECT id FROM comments WHERE target_key=?').get(key);
  assert.equal(
    (
      await send('/api/comments', {
        target_key: key,
        content: '第一层回复',
        accept: 'yes',
        author: '访客',
        parent_id: top.id,
      })
    ).status,
    200
  );
  const child = db.prepare('SELECT id FROM comments WHERE parent_id=?').get(top.id);
  assert.equal((await send('/api/like', { type: 'comment', id: child.id })).status, 400);
  await run('approve_comment', { id: child.id });
  await run('reply_comment', { parent_id: child.id, target_key: key, content: '作者的回信' });
  assert.match(await read('/posts/my-article'), /作者的回信/);
  assert.equal(
    (await send('/api/like', { type: 'post', id: post.id, target_key: key, reaction: 'like' })).status,
    200
  );
  assert.equal((await send('/api/like', { type: 'comment', id: child.id })).status, 200);
  assert.equal(
    (await doAction('save_post', { ...input, id: post.id, slug: 'timewheel-remainder' })).status,
    409
  );
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM comments WHERE target_key=?').get(key).n, 3);
  const renamed = await run('save_post', { ...input, id: post.id, slug: 'new-title' });
  assert.equal(renamed.post.likes, 1);
  assert.match(await read('/posts/new-title'), /第一层回复/);
  assert.equal(
    db.prepare("SELECT COUNT(*) AS n FROM reactions WHERE target_key='post:new-title'").get().n,
    1
  );
  await run('delete_post', { id: post.id });
  assert.equal(db.prepare("SELECT COUNT(*) AS n FROM comments WHERE target_key='post:new-title'").get().n, 0);
  assert.equal(
    db
      .prepare('SELECT COUNT(*) AS n FROM reactions WHERE target_key IN (?,?)')
      .get('post:new-title', 'comment:' + child.id).n,
    0
  );
});

test('settings validation is all-or-nothing and accepts a plain email address', async (t) => {
  const { run, doAction, read } = await studio(t);
  for (const invalid of [
    { owner_name: ' ' },
    { site_url: 'https://example.org/path' },
    { accent_color: 'oops' },
    { social_email: 'not-a-mail' },
  ]) {
    assert.equal(
      (await doAction('save_settings', { settings: { brand_title: '意外保存', ...invalid } })).status,
      400
    );
  }
  assert.doesNotMatch(await read('/'), /意外保存/);
  await run('save_settings', {
    settings: { social_email: 'studio@reader.test', site_url: 'https://reader.test/' },
  });
  assert.match(await read('/'), /mailto:studio@reader\.test/);
});

test('numeric post slugs, private notes and locked articles use the same visibility for interactions as for reading', async (t) => {
  const { run, send, db, cookie } = await studio(t);
  const { post } = await run('save_post', { title: '数字别名', slug: '20261219', content: '数字别名正文' });
  const like = { type: 'post', id: post.id, target_key: 'post:20261219' };
  assert.equal((await send('/api/like', like)).status, 200);
  assert.equal((await send('/api/like', { ...like, id: post.id + 1 })).status, 400);
  assert.equal(db.prepare('SELECT likes FROM posts WHERE id=?').get(post.id).likes, 1);
  await run('save_post', {
    id: post.id,
    title: post.title,
    content: post.content,
    access_password: 'local-test-pass',
  });
  assert.equal((await send('/api/like', like)).status, 400);
  assert.equal((await send('/api/like', like, cookie)).status, 200);
  const { entry } = await run('save_note', { content: '只给自己看', is_private: true });
  assert.equal((await send('/api/like', { type: 'note', id: entry.id })).status, 400);
  assert.equal((await send('/api/like', { type: 'note', id: entry.id }, cookie)).status, 200);
});
