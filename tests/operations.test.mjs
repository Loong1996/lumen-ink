import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';
import { startSite } from './fixture.mjs';

const cookie = (r) => r.headers.get('set-cookie').split(';')[0];
async function context(t, opts = {}) {
  const site = await startSite({ profile: true, ...opts });
  t.after(() => site.close());
  const { origin, password } = site;
  const get = (path, token = '', extra = {}) =>
    fetch(origin + path, { headers: { cookie: token, ...extra } });
  const text = async (...args) => (await get(...args)).text();
  const send = (path, body, token = '', headers = {}) =>
    fetch(origin + path, {
      method: 'POST',
      headers: { origin, 'content-type': 'application/json', cookie: token, ...headers },
      body: JSON.stringify(body),
    });
  let session = cookie(await send('/api/studio', { action: 'login', password }));
  const act = (action, data = {}) => send('/api/studio', { action, ...data }, session);
  const run = async (action, data) => {
    const r = await act(action, data);
    const result = await r.json();
    assert.equal(r.status, 200, action + ' ' + (result.error || ''));
    return result;
  };
  if (opts.profile === false)
    session = cookie(await act('complete_setup', { owner_name: 'Test', brand_title: '简页' }));
  const db = new DatabaseSync(join(site.cwd, 'data/lumen.db'));
  t.after(() => db.close());
  const preferences = async (analytics, ads) => {
    const page = await text('/privacy');
    const version = page.match(/data-policy="([a-f0-9]+)"/)?.[1];
    assert.ok(version);
    return cookie(await send('/api/preferences', { version, analytics, ads }));
  };
  const place = async (data) => (await run('save_placement', data)).entry;
  const save = (settings) => run('save_settings', { settings });
  return { site, session, password, db, text, get, act, run, place, save, send, preferences };
}
const ad = {
  kind: 'ad',
  name: '投放一',
  position: 'article_bottom',
  scope: 'all',
  format: 'direct',
  enabled: true,
  advertiser: '样例广告主',
  evidence: '内部资质样例档案',
  title: '文章之后的广告',
  url: 'https://shop.example/item',
};
const snippet = {
  kind: 'snippet',
  format: 'html',
  name: '示例片段',
  scope: 'all',
  position: 'footer',
  purpose: 'functional',
  enabled: true,
  code: '<p>安全提示文本</p>',
};

test('new installation keeps optional services off and validates contact, filing, retention and settings atomically', async (t) => {
  const { text, get, act, save, db } = await context(t, { profile: false });
  const value = (key) => db.prepare('select value from site_settings where key=?').get(key).value;
  for (const key of [
    'comments',
    'reactions',
    'visit_logging',
    'visitor_stats',
    'ai_assistant',
    'friend_apply',
    'sponsor',
  ])
    assert.equal(value('enable_' + key), '0');
  for (const bad of [
    { gongan_icon: 'https://images.example/foo.png' },
    { gongan_link: 'https://bad.example/page' },
    { privacy_contact: 'invalid' },
    { visit_retention_days: '9999' },
    { comment_identity: 'off' },
    { ai_public_mode: 'external' },
    { adsense_client: 'pub-000123' },
    { ads_txt: '<script>bad</script>' },
  ])
    assert.equal((await act('save_settings', { settings: { brand_title: '不应保存', ...bad } })).status, 400);
  assert.equal(value('brand_title'), '简页');
  assert.equal((await get('/ads.txt')).status, 404);
  await save({
    gongan_icon: '/uploads/icon.png',
    gongan_link: 'https://beian.mps.gov.cn/#/query/webSearch?code=100000',
    gongan_beian: '示例公网安备100000号',
    icp_beian: '示例ICP备0000号',
    privacy_contact: 'data@foo.test',
    privacy_operator: '测试编辑部',
  });
  const home = await text('/');
  assert.match(home, /filing-links[\s\S]+beian.miit.gov.cn[\s\S]+示例ICP备[\s\S]+code=100000[\s\S]+icon.png/);
  assert.doesNotMatch(home, /fonts\.google|privacy-choices|id="ask-ai-btn"/);
  const privacy = await text('/privacy');
  assert.match(privacy, /data@foo.test/);
  assert.match(privacy, /测试编辑部/);
});

test('the 12 template placement points follow page scope and cannot enter private, administrative or machine-readable pages', async (t) => {
  const { place, text, run, session } = await context(t);
  const common = ['body_start', 'page_top', 'page_bottom', 'footer', 'body_end'];
  await place({ ...snippet, position: 'head', code: '<meta name="keywords" content="verification-marker">' });
  for (const position of [
    ...common,
    'home_middle',
    'home_bottom',
    'post_list',
    'article_top',
    'article_bottom',
    'discussion',
  ]) {
    await place({ ...snippet, position, code: '<p>position-' + position + '</p>' });
  }
  for (const [path, specific] of [
    ['/', ['home_middle', 'home_bottom']],
    ['/posts', ['post_list']],
    ['/posts/timewheel-remainder', ['article_top', 'article_bottom', 'discussion']],
    ['/about', ['discussion']],
    ['/friends', ['discussion']],
    ['/timeline', []],
    ['/notes', []],
    ['/curations', []],
    ['/projects', []],
  ]) {
    const html = await text(path);
    assert.match(html, /<head>[\s\S]*verification-marker[\s\S]*<\/head>/, path);
    assert.deepEqual(
      Array.from(html.matchAll(/data-position="(\w+)"/g), (m) => m[1]),
      ['body_start', 'page_top', ...specific, 'page_bottom', 'footer', 'body_end'],
      path
    );
  }
  for (const extra of [
    { draft: true, slug: 'draft' },
    { access_password: 'only-readers', slug: 'locked' },
  ]) {
    await run('save_post', { title: 'Restricted', content: 'private', ...extra });
  }
  for (const path of [
    '/privacy',
    '/missing',
    '/studio',
    '/posts/draft',
    '/posts/locked',
    '/rss.xml',
    '/sitemap.xml',
    '/api/search?q=test',
  ])
    assert.doesNotMatch(await text(path), /verification-marker|position-body_end/, path);
  for (const path of ['/', '/posts/locked', '/posts/draft', '/notes'])
    assert.doesNotMatch(await text(path, session), /verification-marker|position-body_end/);
});

test('direct ads support precise path, schedule, priority, version conflicts, pause and durable private archives', async (t) => {
  const { act, place, text, get, run, session } = await context(t);
  for (const invalid of [
    { url: 'javascript:bad()' },
    { url: 'https://user@example.org' },
    { position: 'head' },
    { image: '//outside.test/a.png' },
    { starts: 10, ends: 5 },
    { scope: 'home' },
    { evidence: '' },
  ]) {
    assert.equal((await act('save_placement', { ...ad, ...invalid })).status, 400);
  }
  const target = '/posts/timewheel-remainder';
  await place({ ...ad, title: '另一个广告', priority: 40 });
  const saved = await place({ ...ad, path: target });
  await place({ ...ad, title: '尚未开始', starts: Date.now() + 60000 });
  await place({ ...ad, title: '已经结束', ends: Date.now() - 60000 });
  const page = await text(target + '?theme=dark');
  assert.match(page, /sponsored nofollow noopener noreferrer/);
  assert.match(page, /文章之后的广告[\s\S]*另一个广告/);
  assert.doesNotMatch(page, /尚未开始|已经结束|内部资质样例档案/);
  assert.doesNotMatch(await text('/posts/leaderboard'), /文章之后的广告/);
  const { entry } = await run('pause_placement', saved);
  assert.equal((await act('save_placement', saved)).status, 409);
  assert.doesNotMatch(await text(target), /文章之后的广告/);
  await run('delete_placement', entry);
  const archive = '/api/studio-export?type=ads';
  assert.equal((await get(archive)).status, 401);
  const events = (await text(archive, session))
    .trim()
    .split('\n')
    .map((line) => JSON.parse(line))
    .filter((x) => x.placement_id === saved.id);
  assert.deepEqual(
    events.map((e) => e.event),
    ['publish', 'pause', 'delete']
  );
  assert.equal(events[0].snapshot.evidence, ad.evidence);
});

test('script approval is separate from HTML filtering and consent, CSP and server shutdown apply to the same records', async (t) => {
  const { site, session, act, send, place, get, text, password, preferences, run } = await context(t);
  const safe = await place({
    ...snippet,
    code: '<b>text</b><script>forbidden()</script><img src="https://somewhere.test/x.png"><a href="/about" onclick="bad()">关于</a>',
  });
  assert.doesNotMatch(safe.code, /script|forbidden|somewhere|onclick/);
  const js = {
    ...snippet,
    format: 'js',
    purpose: 'analytics',
    code: 'window.sampleMarker=1',
    notice: '统计使用说明',
    hosts: 'https://count.test',
    scope: 'article',
  };
  assert.equal((await send('/api/studio', { action: 'save_placement', ...js })).status, 401);
  assert.equal((await act('save_placement', js)).status, 403);
  assert.equal((await act('save_placement', { ...js, password, hosts: 'https://*.test' })).status, 400);
  const saved = await place({ ...js, password });
  const article = '/posts/timewheel-remainder';
  const token = await preferences(true, false);
  assert.doesNotMatch(await text(article), /sampleMarker/);
  assert.match(await text(article, token), /sampleMarker/);
  for (const [path, auth] of [
    [article, session],
    ['/privacy', token],
    ['/about', token],
    ['/studio', session],
    [article, ''],
  ]) {
    assert.doesNotMatch((await get(path, auth)).headers.get('content-security-policy'), /count\.test/);
  }
  const r = await get(article, token);
  assert.match(r.headers.get('content-security-policy'), /script-src[^;]+https:\/\/count.test/);
  assert.match(r.headers.get('cache-control'), /no-store/);
  const changed = await place({ ...saved, code: 'window.updatedMarker=1', password });
  assert.doesNotMatch(await text(article, token), /updatedMarker/);
  const approved = await preferences(true, false);
  assert.match(await text(article, approved), /updatedMarker/);
  await site.restart({ pauseExtensions: true });
  assert.doesNotMatch(await text(article, approved), /updatedMarker|data-position="footer"/);
  assert.match(await text('/studio', session), /已暂停广告与代码/);
  await site.restart({ pauseExtensions: false });
  await run('pause_placement', changed);
  assert.doesNotMatch(await text(article, approved), /updatedMarker/);
});

test('ad credentials, seller records and per-response nonces remain isolated', async (t) => {
  const { act, place, text, get, save, preferences, session } = await context(t);
  const google = { ...ad, format: 'adsense', unit: '1234' };
  assert.equal((await act('save_placement', google)).status, 400);
  await save({ adsense_client: 'ca-pub-1234567890123456', ads_txt: 'ad.example, reader1, DIRECT' });
  const res = await get('/ads.txt');
  assert.match(res.headers.get('content-type'), /text\/plain/);
  assert.equal(
    (await res.text()).trim(),
    'google.com, pub-1234567890123456, DIRECT, f08c47fec0942fa0\nad.example, reader1, DIRECT'
  );
  await place(google);
  await place({ ...ad, format: 'baidu', unit: 'u12345' });
  assert.equal((await act('save_settings', { settings: { adsense_client: '' } })).status, 400);
  assert.match(await text('/'), /google-adsense-account/);
  const article = '/posts/timewheel-remainder';
  for (const token of [session, '', await preferences(false, false)])
    assert.doesNotMatch(await text(article, token), /adsbygoogle|data-baidu-unit/);
  const token = await preferences(false, true);
  const first = await get(article, token);
  const header = first.headers.get('content-security-policy');
  const nonce = header.match(/'nonce-([^']+)'/)[1];
  assert.match(header, /strict-dynamic/);
  assert.match(header, /frame-ancestors 'none'/);
  const html = await first.text();
  assert.match(html, /data-ad-slot="1234"/);
  assert.match(html, /data-baidu-unit="u12345"/);
  for (const tag of html.match(/<script\b[^>]*>/g)) assert.ok(tag.includes('nonce="' + nonce + '"'), tag);
  assert.ok(!(await get(article, token)).headers.get('content-security-policy').includes(nonce));
});

test('visitor comments require agreement, stay invisible across every branch, and can require an authenticated gateway', async (t) => {
  const gatewayToken = randomUUID();
  const { send, run, text, save, db } = await context(t, { gatewayToken });
  const payload = {
    target_key: 'guestbook',
    author: '读者',
    content: '申请审核的留言',
    email: 'reader@demo.test',
    ai_generated: 'yes',
  };
  await save({ comment_identity: 'verified' });
  assert.equal((await send('/api/comments', payload)).status, 400);
  payload.accept = 'yes';
  const subject = { 'x-lumen-comment-subject': 'site-reference-32' };
  assert.equal((await send('/api/comments', payload, '', subject)).status, 403);
  const result = await send('/api/comments', payload, '', {
    ...subject,
    'x-lumen-gateway-token': gatewayToken,
  });
  assert.equal((await result.json()).pending, true);
  const top = db.prepare('select * from comments where author=?').get(payload.author);
  assert.equal(top.verified_id, 'site-reference-32');
  const like = () => send('/api/like', { type: 'comment', id: top.id });
  assert.equal((await like()).status, 400);
  for (const path of ['/', '/about']) assert.doesNotMatch(await text(path), /申请审核的留言/);
  await run('approve_comment', { id: top.id });
  assert.equal((await like()).status, 200);
  await run('reply_comment', { target_key: 'guestbook', parent_id: top.id, content: '一条作者回复' });
  assert.match(await text('/'), /申请审核的留言/);
  const about = await text('/about');
  assert.match(about, /含 AI 生成内容[\s\S]+申请审核的留言[\s\S]+一条作者回复/);
  assert.ok(!about.includes(top.email) && !about.includes(top.verified_id));
  await run('withdraw_comment', { id: top.id });
  for (const path of ['/', '/about']) assert.doesNotMatch(await text(path), /申请审核的留言|一条作者回复/);
  await run('reject_comment', { id: top.id });
  await run('approve_comment', { id: top.id });
  assert.match(await text('/about'), /一条作者回复/);
});

test('analytics needs explicit consent, minimizes its data and can be erased independent of security events', async (t) => {
  const { save, preferences, db, get, send, run, session, text } = await context(t);
  await save({ enable_visit_logging: '1', enable_visitor_stats: '1' });
  const view = () => db.prepare('select count(*) as n from visit_logs').get().n;
  const security = () => db.prepare('select count(*) as n from security_events').get().n;
  const read = '/posts/timewheel-remainder';
  await get(read);
  await get(read, await preferences(false, false));
  assert.equal((await send('/api/stats', { path: read })).status, 204);
  assert.equal(view(), 0);
  const grant = await preferences(true, false);
  await get(read + '?code=private', grant, { referer: 'https://reader.example/secret-path?private=true' });
  const record = db.prepare('select * from visit_logs').get();
  assert.equal(record.ip, '127.0.0.*');
  assert.equal(record.referer, 'https://reader.example');
  assert.equal(record.path, read);
  assert.equal(record.user_agent, '');
  await send('/api/stats', { path: '/about?private=true' }, grant);
  assert.equal(db.prepare('select last_path from visitors').get().last_path, '/about');
  assert.equal(view(), 1);
  db.exec("update visit_logs set created_at='1999-01-01'; update visitors set last_seen=1;");
  await save({ visit_retention_days: '7' });
  assert.equal(view(), 0);
  await get('/', grant);
  assert.equal(view(), 0);
  await get('/', await preferences(true, false));
  assert.equal(view(), 1);
  await run('clear_visitors');
  assert.equal(view(), 0);
  assert.equal(db.prepare('select count(*) as n from visitors').get().n, 0);
  assert.ok(security() >= 4);
  assert.equal((await get('/api/studio-export?type=security')).status, 401);
  assert.match(await text('/api/studio-export?type=security', session), /clear_visitors/);
});

test('report forms stay private, require a consent check and retain the resolution', async (t) => {
  const { send, act, run, text, session } = await context(t);
  const request = { category: '个人信息请求', content: '请修改我的公开名称', email: 'request@privacy.test' };
  assert.equal((await send('/api/requests', request)).status, 400);
  const input = { ...request, accept: 'yes' };
  const { id } = await (await send('/api/requests', input)).json();
  assert.ok(id);
  assert.equal((await send('/api/requests', input)).status, 429);
  for (const path of ['/privacy', '/about', '/studio', '/api/search?q=修改'])
    assert.doesNotMatch(await text(path), /request@privacy.test/);
  assert.match(await text('/studio', session), /request@privacy.test/);
  await run('close_request', { id, resolution: '已核实身份并更正' });
  assert.equal((await act('close_request', { id, resolution: '覆盖' })).status, 409);
  assert.match(await text('/studio', session), /已核实身份并更正/);
});

test('the article marker splits sanitized blocks once, preserves headings and never treats code samples as placements', async (t) => {
  const { run, place, text } = await context(t);
  await place({ ...ad, position: 'article_inline' });
  const marker = '<!-- lumen-slot -->';
  const literal = ['~~~html', marker, '~~~', '', '> ' + marker].join('\n');
  const input = { title: '演示', slug: 'inline-demo', content: literal };
  const { post } = await run('save_post', input);
  const path = '/posts/inline-demo';
  assert.doesNotMatch(await text(path), /文章之后的广告/);
  const data = {
    ...post,
    ai_generated: true,
    content: [
      literal,
      '',
      '## 前文',
      '前文内容',
      '',
      '<script>sampleForbidden()</script>',
      '',
      marker,
      '',
      '## 后文',
      '后文内容',
      '',
      '<script>neverShown()</script>',
      '',
      marker,
    ].join('\n'),
  };
  await run('save_post', data);
  const html = await text(path);
  assert.equal(html.split('data-position="article_inline"').length, 2);
  assert.match(html, /id="sec-0"[\s\S]*前文内容[\s\S]*文章之后的广告[\s\S]*id="sec-1"[\s\S]*后文内容/);
  assert.doesNotMatch(html, /sampleForbidden|neverShown/);
  for (const url of ['/posts', path, '/rss.xml']) assert.match(await text(url), /含 AI 生成内容/);
});

test('public AI remains local until configured, requires current disclosure and never receives protected text', async (t) => {
  const { createServer } = await import('node:http');
  const { once } = await import('node:events');
  const calls = [];
  const server = createServer(async (req, res) => {
    let body = '';
    for await (const block of req) body += block;
    calls.push(JSON.parse(body));
    res.writeHead(200, { 'content-type': 'application/json' });
    res.end(JSON.stringify({ choices: [{ message: { content: '外部模拟生成' } }] }));
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => server.close());
  const { text, send, save, run, db } = await context(t, {
    ai: {
      baseUrl: 'http://127.0.0.1:' + server.address().port + '/v1',
      apiKey: randomUUID(),
      model: 'test-only',
    },
  });
  const ask = (consent) => send('/api/ai', { mode: 'ask_site', question: '如何计算时间', consent });
  assert.equal((await (await ask()).json()).provider, 'local-kb');
  db.exec('delete from rate_limits');
  await run('save_post', {
    title: '受保护示例',
    content: '不应送交外部的私密段落',
    slug: 'secret',
    access_password: 'pass',
  });
  await save({
    ai_public_mode: 'external',
    ai_public_provider: '本地模拟服务',
    ai_public_notice: '测试服务不存储请求',
    ai_registration: '演示编号',
  });
  assert.equal((await ask()).status, 403);
  const page = await text('/about');
  assert.match(page, /本地模拟服务/);
  const version = page.match(/id="ai-agree"[^>]+value="([^"]+)"/)[1];
  await save({ ai_public_notice: '更新后的说明' });
  assert.equal((await ask(version)).status, 403);
  assert.equal(calls.length, 0);
  const current = (await text('/about')).match(/id="ai-agree"[^>]+value="([^"]+)"/)[1];
  assert.equal((await (await ask(current)).json()).provider, 'llm');
  assert.equal(calls.length, 1);
  assert.ok(!JSON.stringify(calls).includes('不应送交外部的私密段落'));
});
