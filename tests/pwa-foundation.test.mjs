import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import ts from 'typescript';
const read = path => readFileSync(new URL('../' + path, import.meta.url));
test('manifest identity and icon dimensions', () => {
  const m = JSON.parse(read('public/manifest.webmanifest'));
  assert.equal(m.id, '/'); assert.equal(m.scope, '/'); assert.equal(m.start_url, '/'); assert.equal(m.display, 'standalone');
  assert.equal(m.name, 'The Leasing Company'); assert.equal(m.short_name, 'TLC');
  for (const icon of [...m.icons, { src: '/pwa/icon-180.png', sizes: '180x180' }]) {
    const png = read('public' + icon.src);
    assert.equal(png.subarray(0, 8).toString('hex'), '89504e470d0a1a0a');
    assert.equal(png.readUInt32BE(16) + 'x' + png.readUInt32BE(20), icon.sizes);
  }
  assert.ok(m.icons.some(icon => icon.purpose === 'maskable'));
});
test('static PWA paths bypass SPA fallback', () => {
  const config = JSON.parse(read('vercel.json'));
  const fallback = new RegExp('^' + config.rewrites.at(-1).source + '$');
  for (const path of ['/manifest.webmanifest', '/sw.js', '/pwa/icon-192.png']) assert.equal(fallback.test(path), false);
  assert.equal(fallback.test('/settings'), true);
  assert.match(read('index.html').toString(), /rel="manifest" href="\/manifest\.webmanifest"/);
});
function worker() {
  const events = {};
  const sandbox = { URL, self: { location: { origin: 'https://tlc.example' }, addEventListener: (name, fn) => { events[name] = fn; } } };
  runInNewContext(read('public/sw.js').toString(), sandbox);
  return { events, sandbox };
}
const request = (path, destination = 'script', method = 'GET', headers = {}) => ({
  url: new URL(path, 'https://tlc.example').href, destination, method, headers: new Headers(headers)
});
test('service worker intercepts only public fingerprinted entry assets', () => {
  const { sandbox } = worker();
  const allowed = sandbox.isPublicAsset;
  assert.equal(allowed(request('/assets/index-Abcd1234.js')), true);
  assert.equal(allowed(request('/assets/index-Abcd1234.css', 'style')), true);
  for (const req of [
    request('/api/admin'), request('/api/properties'), request('/properties', 'document'),
    request('/settings', 'document'), request('/assets/aistudio/photo.png', 'image'),
    request('/assets/index-Abcd1234.js?token=x'), request('/assets/index-Abcd1234.js', 'script', 'POST'),
    request('/assets/index-Abcd1234.js', 'script', 'GET', { authorization: 'Bearer x' }),
    request('https://external.example/assets/index-Abcd1234.js'),
    request('/assets/index-Abcd1234.js', 'document')
  ]) assert.equal(allowed(req), false, req.url);
});
test('worker accepts only anonymous public immutable responses with matching MIME', () => {
  const { sandbox } = worker();
  const req = request('/assets/index-Abcd1234.js');
  const response = (headers, status = 200, redirected = false) => ({
    headers: new Headers(headers), status, redirected, type: 'basic'
  });
  const good = { 'content-type': 'application/javascript', 'cache-control': 'public, max-age=31536000, immutable' };
  assert.equal(sandbox.cacheable(req, response(good)), true);
  for (const res of [response({...good, 'cache-control': 'private, immutable'}), response({...good, 'cache-control': 'public, immutable, no-store'}), response({...good, 'content-type': 'text/html'}), response({...good, vary: 'Cookie'}), response({...good, vary: 'Authorization'}), response(good, 404), response(good, 200, true)]) {
    assert.equal(sandbox.cacheable(req, res), false);
  }
});
test('worker cache uses anonymous requests and falls back without caching private responses', async () => {
  const { sandbox } = worker();
  const req = request('/assets/index-Abcd1234.js');
  let writes = 0, calls = [];
  sandbox.Request = class { constructor(original, opts) { Object.assign(this, original, opts); } };
  const response = { status: 200, redirected: false, type: 'basic', headers: new Headers({'content-type':'application/javascript','cache-control':'private'}) };
  sandbox.caches = {open: async () => ({match: async () => undefined, put: async () => { writes++; }})};
  sandbox.fetch = async r => { calls.push(r); return response; };
  assert.equal(await sandbox.publicAsset(req), response);
  assert.equal(calls[0].credentials, 'omit');
  assert.equal(calls[1], req);
  assert.equal(writes, 0);
});

test('immutable response headers are restricted to fingerprinted entry JS/CSS', () => {
  const config = JSON.parse(read('vercel.json'));
  const rules = config.headers.filter(rule => rule.headers.some(h => h.key.toLowerCase() === 'cache-control' && /\bimmutable\b/.test(h.value)));
  assert.equal(rules.length, 1);
  assert.equal(rules[0].source, '/assets/index-:hash([A-Za-z0-9_-]{8,}).:ext(js|css)');
  assert.equal(rules[0].headers[0].value, 'public, max-age=31536000, immutable');
  assert.ok(config.headers.some(rule => rule.source.startsWith('/api/') && rule.headers.some(h => /no-store/.test(h.value))));
});
function installHarness(nav = {}) {
  const events = {}, displayEvents = {};
  const display = { matches: false, addEventListener: (name, fn) => { displayEvents[name] = fn; } };
  const exports = {};
  const sandbox = { exports, navigator: { userAgent: 'Chrome', platform: '', maxTouchPoints: 0, ...nav },
    window: { matchMedia: () => display, addEventListener: (name, fn) => { events[name] = fn; } } };
  const code = ts.transpileModule(read('src/pwa/install.ts').toString(), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
  runInNewContext(code, sandbox);
  return { api: exports, events, display, displayEvents };
}
test('install lifecycle captures and consumes native prompt, hides installed state', async () => {
  const { api, events } = installHarness();
  let prevented = false, prompts = 0;
  const states = [];
  const unsubscribe = api.subscribeInstall(state => states.push(state));
  events.beforeinstallprompt({ preventDefault: () => { prevented = true; }, prompt: async () => { prompts++; }, userChoice: Promise.resolve({ outcome: 'dismissed' }) });
  assert.equal(prevented, true);
  assert.equal(api.installState().prompt, true);
  assert.equal(await api.requestInstall(), 'dismissed');
  assert.equal(api.installState().prompt, false);
  assert.equal(await api.requestInstall(), undefined);
  assert.equal(prompts, 1);
  events.appinstalled();
  assert.equal(api.installState().installed, true);
  assert.equal(states.at(-1).installed, true);
  unsubscribe();
});
test('install lifecycle detects iPhone, iPadOS and standalone display', () => {
  assert.equal(installHarness({ userAgent: 'iPhone' }).api.installState().ios, true);
  assert.equal(installHarness({ platform: 'MacIntel', maxTouchPoints: 5 }).api.installState().ios, true);
  assert.equal(installHarness({ standalone: true }).api.installState().installed, true);
  const { api, display, displayEvents } = installHarness();
  let latest; api.subscribeInstall(s => { latest = s; });
  display.matches = true; displayEvents.change();
  assert.equal(latest.installed, true);
});
test('manual install guidance remains available without native prompt event', () => {
  const code = read('src/components/InstallAppButton.tsx').toString();
  assert.match(code, /if \(state\.installed && worker !== 'waiting'\) return null;/);
  assert.match(code, /disabled=\{state\.busy\}/);
  assert.match(code, /Add to Home Screen/);
  assert.match(code, /Add to Dock/);
});

test('authentication and confidential routes are never intercepted by the worker', () => {
  const { events } = worker();
  const paths = ['/api/auth/login', '/api/auth/refresh', '/api/auth/logout', '/api/auth/me', '/api/crm', '/api/admin/properties', '/api/staff/drafts', '/api/owner/contacts', '/properties', '/settings'];
  for (const path of paths) {
    for (const method of ['GET', 'POST']) {
      let intercepted = false;
      events.fetch({ request: request(path, 'document', method), respondWith: () => { intercepted = true; } });
      assert.equal(intercepted, false, method + ' ' + path);
    }
  }
});
test('connectivity status subscribes and unsubscribes without caching data or changing auth', () => {
  const listeners = new Map(), exports = {}, navigator = { onLine: true };
  const sandbox = { exports, navigator, window: { addEventListener: (type, fn) => listeners.set(type, fn), removeEventListener: (type, fn) => { if (listeners.get(type) === fn) listeners.delete(type); } } };
  const code = ts.transpileModule(read('src/pwa/connectivity.ts').toString(), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
  runInNewContext(code, sandbox);
  const observed = [];
  const unsub = exports.subscribeOnlineStatus(() => observed.push(exports.getOnlineStatus()));
  assert.equal(exports.getOnlineStatus(), true);
  navigator.onLine = false; listeners.get('offline')();
  navigator.onLine = true; listeners.get('online')();
  assert.deepEqual(observed, [false, true]);
  unsub(); assert.equal(listeners.size, 0);
  assert.match(read('src/components/OfflineNotice.tsx').toString(), /availability may be out of date/);
  assert.match(read('src/components/AppShell.tsx').toString(), /<OfflineNotice \/>/);
});
test('public static cache actually writes eligible responses, reuses hits, and bounds retention', async () => {
  const { sandbox } = worker();
  const req = request('/assets/index-Abcd1234.js');
  sandbox.Request = class { constructor(original, opts) { Object.assign(this, original, opts); } };
  const response = { status: 200, redirected: false, type: 'basic', headers: new Headers({'content-type':'application/javascript','cache-control':'public, max-age=31536000, immutable'}), clone() { return this; } };
  let hit, writes = 0, fetches = 0, deleted = [];
  const cache = { match: async () => hit, put: async (key, value) => { assert.equal(key.credentials, 'omit'); writes++; hit = value; }, keys: async () => Array.from({length: 13}, (_, i) => 'old-' + i), delete: async key => { deleted.push(key); } };
  sandbox.caches = { open: async () => cache };
  sandbox.fetch = async () => { fetches++; return response; };
  assert.equal(await sandbox.publicAsset(req), response);
  assert.equal(await sandbox.publicAsset(req), response);
  assert.equal(writes, 1); assert.equal(fetches, 1); assert.deepEqual(deleted, ['old-0']);
});


test('explicit cache modes, partial and conditional requests bypass the worker', () => {
  const { events } = worker();
  const base = request('/assets/index-Abcd1234.js');
  const variants = [
    ...['no-store', 'reload', 'no-cache', 'only-if-cached'].map(cache => ({ ...base, cache })),
    ...['range', 'if-range', 'if-none-match', 'if-modified-since', 'if-match', 'if-unmodified-since'].map(name => request('/assets/index-Abcd1234.js', 'script', 'GET', { [name]: 'fixture' })),
    request('/assets/index-Abcd1234.js', 'script', 'GET', { 'cache-control': 'max-age=0' }),
    request('/assets/index-Abcd1234.js', 'script', 'GET', { pragma: 'no-cache' })
  ];
  for (const req of variants) {
    let intercepted = false;
    events.fetch({ request: req, respondWith: () => { intercepted = true; } });
    assert.equal(intercepted, false);
  }
});

test('worker rejects partial and mismatched response representations', () => {
  const { sandbox } = worker();
  const req = request('/assets/index-Abcd1234.js');
  const good = { status: 200, redirected: false, type: 'basic', url: req.url, headers: new Headers({ 'content-type': 'application/javascript', 'cache-control': 'public, immutable' }) };
  assert.equal(sandbox.cacheable(req, good), true);
  assert.equal(sandbox.cacheable(req, { ...good, status: 206 }), false);
  assert.equal(sandbox.cacheable(req, { ...good, url: 'https://tlc.example/other.js' }), false);
  const headers = new Headers(good.headers); headers.set('content-range', 'bytes 0-10/100');
  assert.equal(sandbox.cacheable(req, { ...good, headers }), false);
});

test('invalid cached response is discarded and replaced only with eligible anonymous response', async () => {
  const { sandbox } = worker();
  const req = request('/assets/index-Abcd1234.js');
  sandbox.Request = class { constructor(original, opts) { Object.assign(this, original, opts); } };
  const bad = { status: 200, redirected: false, type: 'basic', headers: new Headers({'content-type':'application/javascript','cache-control':'private'}) };
  const good = { status: 200, redirected: false, type: 'basic', url: req.url, headers: new Headers({'content-type':'application/javascript','cache-control':'public, immutable'}), clone() { return this; } };
  let deletes = 0, writes = 0;
  sandbox.caches = { open: async () => ({ match: async () => bad, delete: async () => { deletes++; }, put: async () => { writes++; }, keys: async () => [] }) };
  sandbox.fetch = async r => { assert.equal(r.credentials, 'omit'); return good; };
  assert.equal(await sandbox.publicAsset(req), good);
  assert.equal(deletes, 1); assert.equal(writes, 1);
});

test('worker activation cleans only old TLC entry-cache versions', async () => {
  const { sandbox, events } = worker();
  let pending; const removed = [];
  sandbox.caches = { keys: async () => ['tlc-public-entry-v1', 'tlc-public-entry-v2', 'unrelated-cache'], delete: async k => { removed.push(k); } };
  events.activate({ waitUntil: value => { pending = value; } });
  await pending;
  assert.deepEqual(removed, ['tlc-public-entry-v1']);
});


test('install prompt is single-flight even when duplicate events arrive during user choice', async () => {
  const { api, events } = installHarness();
  let choose, prompts = 0;
  const event = { preventDefault() {}, prompt: async () => { prompts++; }, userChoice: new Promise(resolve => { choose = resolve; }) };
  events.beforeinstallprompt(event);
  events.beforeinstallprompt(event);
  const first = api.requestInstall();
  assert.equal(api.installState().busy, true);
  events.beforeinstallprompt({ ...event });
  assert.equal(api.installState().prompt, false);
  assert.equal(await api.requestInstall(), undefined);
  choose({ outcome: 'dismissed' });
  assert.equal(await first, 'dismissed');
  assert.equal(api.installState().busy, false);
  events.beforeinstallprompt(event);
  assert.equal(api.installState().prompt, false);
  assert.equal(prompts, 1);
});

test('failed native prompt clears busy and permits a fresh browser event', async () => {
  const { api, events } = installHarness();
  events.beforeinstallprompt({ preventDefault() {}, prompt: async () => { throw Error('fixture'); }, userChoice: Promise.resolve({outcome:'dismissed'}) });
  await assert.rejects(api.requestInstall(), /fixture/);
  assert.equal(api.installState().busy, false);
  events.beforeinstallprompt({ preventDefault() {}, prompt: async () => {}, userChoice: Promise.resolve({outcome:'accepted'}) });
  assert.equal(await api.requestInstall(), 'accepted');
  assert.equal(api.installState().installed, false); // accepted is not proof of installation
  events.appinstalled();
  assert.equal(api.installState().installed, true);
});

test('display-mode reconciliation discards stale prompt after standalone transition', async () => {
  const { api, events, display, displayEvents } = installHarness();
  events.beforeinstallprompt({ preventDefault() {}, prompt: async () => {}, userChoice: Promise.resolve({outcome:'accepted'}) });
  display.matches = true;
  displayEvents.change();
  assert.equal(api.installState().installed, true);
  assert.equal(api.installState().prompt, false);
  display.matches = false;
  events.pageshow();
  assert.equal(api.installState().installed, false);
  assert.equal(await api.requestInstall(), undefined);
});

function lifecycleHarness() {
  const exports = {};
  const code = ts.transpileModule(read('src/pwa/workerLifecycle.ts').toString(), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
  runInNewContext(code, { exports });
  const registration = new EventTarget();
  registration.installing = null; registration.waiting = null;
  const container = new EventTarget();
  container.controller = null;
  let calls = 0;
  container.register = async (url, opts) => { calls++; assert.equal(url, '/sw.js'); assert.equal(opts.scope, '/'); assert.equal(opts.updateViaCache, 'none'); return registration; };
  return { api: exports, registration, container, calls: () => calls };
}

test('service worker registration is single-flight and first install is not an update', async () => {
  const { api, registration, container, calls } = lifecycleHarness();
  registration.waiting = new EventTarget();
  const a = api.registerPwaWorker(container), b = api.registerPwaWorker(container);
  assert.equal(a, b);
  await a;
  assert.equal(calls(), 1);
  assert.equal(api.workerState(), 'ready');
});

test('waiting worker is advisory and controller changes clear notice without reload', async () => {
  const { api, registration, container } = lifecycleHarness();
  container.controller = new EventTarget();
  const states = [];
  const unsubscribe = api.subscribeWorker(state => states.push(state));
  await api.registerPwaWorker(container);
  const installing = new EventTarget();
  registration.installing = installing;
  registration.dispatchEvent(new Event('updatefound'));
  registration.waiting = installing;
  registration.installing = null;
  installing.dispatchEvent(new Event('statechange'));
  assert.equal(api.workerState(), 'waiting');
  registration.waiting = null;
  container.dispatchEvent(new Event('controllerchange'));
  assert.equal(api.workerState(), 'ready');
  assert.deepEqual(states, ['idle', 'registering', 'ready', 'waiting', 'ready']);
  unsubscribe();
  registration.waiting = installing;
  registration.dispatchEvent(new Event('updatefound'));
  assert.equal(states.at(-1), 'ready');
});

test('registration failure is nonfatal and can be retried explicitly', async () => {
  const { api, registration, container } = lifecycleHarness();
  container.register = async () => { throw Error('fixture'); };
  assert.equal(await api.registerPwaWorker(container), undefined);
  assert.equal(api.workerState(), 'unavailable');
  container.register = async () => registration;
  assert.equal(await api.registerPwaWorker(container), registration);
  assert.equal(api.workerState(), 'ready');
});


function connectionHarness(initialOnline = true) {
  const listeners = new Map(), exports = {}, navigator = { onLine: initialOnline };
  const requests = [], timers = new Map();
  let timerId = 0;
  const sandbox = {
    exports, navigator, AbortController,
    setTimeout: fn => { timers.set(++timerId, fn); return timerId; },
    clearTimeout: id => timers.delete(id),
    window: {
      addEventListener: (name, fn) => listeners.set(name, fn),
      removeEventListener: (name, fn) => { if (listeners.get(name) === fn) listeners.delete(name); }
    },
    fetch: (url, options) => new Promise((resolve, reject) => requests.push({url, options, resolve, reject}))
  };
  const code = ts.transpileModule(read('src/pwa/connectivity.ts').toString(), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
  runInNewContext(code, sandbox);
  const emit = (name, online) => { if (online !== undefined) navigator.onLine = online; listeners.get(name)?.(); };
  const response = (db = true) => new Response(JSON.stringify({ok:true, service:'the-leasing-company-api', integrations:{databaseConnected:db}}), {headers:{'content-type':'application/json'}});
  const flush = () => new Promise(resolve => setImmediate(resolve));
  return { api: exports, listeners, requests, timers, emit, response, flush };
}

test('normal online mount makes no probe; observed reconnection uses one anonymous no-store GET', async () => {
  const h = connectionHarness();
  const unsubscribe = h.api.subscribeConnection(() => {});
  assert.equal(h.api.getConnectionState(), 'idle');
  assert.equal(h.requests.length, 0);
  h.emit('offline', false);
  assert.equal(h.api.getConnectionState(), 'offline');
  h.emit('online', true);
  h.emit('online', true); h.emit('focus'); h.api.retryConnection();
  assert.equal(h.api.getConnectionState(), 'checking');
  assert.equal(h.requests.length, 1);
  const {url, options} = h.requests[0];
  assert.equal(url, '/api/health');
  assert.equal(options.method, 'GET');
  assert.equal(options.credentials, 'omit');
  assert.equal(options.cache, 'no-store');
  assert.equal(options.redirect, 'error');
  assert.equal(options.body, undefined);
  assert.equal(options.headers.Authorization, undefined);
  h.requests[0].resolve(h.response());
  await h.flush();
  assert.equal(h.api.getConnectionState(), 'reconnected');
  h.api.dismissReconnectNotice();
  assert.equal(h.api.getConnectionState(), 'idle');
  unsubscribe();
});

test('healthy transport alone is insufficient: database unavailable or HTML response remains unconfirmed', async () => {
  const h = connectionHarness(false);
  const unsubscribe = h.api.subscribeConnection(() => {});
  h.emit('online', true);
  h.requests[0].resolve(h.response(false));
  await h.flush();
  assert.equal(h.api.getConnectionState(), 'unavailable');
  h.api.retryConnection();
  h.requests[1].resolve(new Response('<html>login</html>', {headers:{'content-type':'text/html'}}));
  await h.flush();
  assert.equal(h.api.getConnectionState(), 'unavailable');
  h.api.retryConnection();
  h.requests[2].resolve(h.response());
  await h.flush();
  assert.equal(h.api.getConnectionState(), 'reconnected');
  unsubscribe();
});

test('offline transition invalidates old probe even when its late response claims healthy', async () => {
  const h = connectionHarness(false);
  const unsubscribe = h.api.subscribeConnection(() => {});
  h.emit('online', true);
  h.emit('offline', false);
  assert.equal(h.requests[0].options.signal.aborted, true);
  h.emit('online', true);
  h.requests[0].resolve(h.response());
  await h.flush();
  assert.equal(h.api.getConnectionState(), 'checking');
  h.requests[1].resolve(h.response());
  await h.flush();
  assert.equal(h.api.getConnectionState(), 'reconnected');
  unsubscribe();
});

test('timed-out probe aborts and late success cannot restore confirmed reachability', async () => {
  const h = connectionHarness(false);
  const unsubscribe = h.api.subscribeConnection(() => {});
  h.emit('online', true);
  [...h.timers.values()][0]();
  assert.equal(h.requests[0].options.signal.aborted, true);
  assert.equal(h.api.getConnectionState(), 'unavailable');
  h.requests[0].resolve(h.response());
  await h.flush();
  assert.equal(h.api.getConnectionState(), 'unavailable');
  unsubscribe();
});

test('last subscriber cancels pending probe and remount reconciles without duplicate listeners', async () => {
  const h = connectionHarness(false);
  const a = h.api.subscribeConnection(() => {});
  const b = h.api.subscribeConnection(() => {});
  assert.equal(h.listeners.size, 4);
  h.emit('online', true);
  a();
  assert.equal(h.requests[0].options.signal.aborted, false);
  b();
  assert.equal(h.requests[0].options.signal.aborted, true);
  assert.equal(h.listeners.size, 0);
  const c = h.api.subscribeConnection(() => {});
  assert.equal(h.requests.length, 2);
  h.requests[1].reject(new Error('fixture network failure'));
  await h.flush();
  assert.equal(h.api.getConnectionState(), 'unavailable');
  c();
});

test('resume reconciles missed browser network events; notice does not claim refreshed inventory', async () => {
  const h = connectionHarness();
  const unsubscribe = h.api.subscribeConnection(() => {});
  h.emit('pageshow', false);
  assert.equal(h.api.getConnectionState(), 'offline');
  h.emit('focus', true);
  h.requests[0].resolve(h.response());
  await h.flush();
  assert.equal(h.api.getConnectionState(), 'reconnected');
  assert.match(read('src/components/OfflineNotice.tsx').toString(), /Refresh the relevant screen/);
  assert.match(read('src/components/OfflineNotice.tsx').toString(), /No changes were automatically resubmitted/);
  unsubscribe();
});
