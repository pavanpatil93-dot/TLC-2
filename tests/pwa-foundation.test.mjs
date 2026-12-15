import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import ts from 'typescript';
import { createHash } from 'node:crypto';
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


// Server-only reference implementation: synthetic fixtures, no API or repository.
function syncHarness() {
  const exports = {};
  const code = ts.transpileModule(read('server/segment12/syncContract.ts').toString(), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
  runInNewContext(code, { exports, Buffer, TextDecoder, require: name => {
    assert.equal(name, 'node:crypto');
    return { createHash };
  } });
  return exports;
}
const sync = syncHarness();
const scopeA = { accountId: 'fixture-a', active: true, writable: true };
const scopeB = { accountId: 'fixture-b', active: true, writable: true };
const operation = (overrides = {}) => ({
  protocolVersion: 1, operationId: '12345678-1234-4234-8234-123456789abc',
  entityKind: 'property', action: 'update', entityId: 'fixture-property-1',
  expectedVersion: 3, payload: { note: 'synthetic', details: { count: 1, flags: [true, false] } }, ...overrides
});
const permit = () => true;
const raw = (overrides = {}) => JSON.stringify(operation(overrides));
const receipt = (scope = scopeA, overrides = {}) => {
  const prepared = sync.prepareOperation(raw());
  return { protocolVersion: 1, accountId: scope.accountId, operationId: prepared.operation.operationId,
    entityKind: prepared.operation.entityKind, entityId: prepared.operation.entityId, fingerprint: prepared.fingerprint,
    resultingVersion: 4, status: 'committed', ...overrides };
};

test('sync envelope rejects unknown protocol, invalid IDs, unsupported actions and caller identity fields', () => {
  for (const change of [{protocolVersion:2},{operationId:'not-uuid'},{entityId:''},{entityKind:'unknown'},
    {action:'create'},{accountId:'forged'},{role:'admin'},{expectedVersion:0},{expectedVersion:1.5},
    {expectedVersion:Number.MAX_SAFE_INTEGER},{payload:[]},{payload:{}}]) {
    assert.equal(sync.prepareOperation(raw(change)), null);
  }
});

test('sync payload rejects unsafe keys, excessive depth and size and nonportable numbers', () => {
  assert.equal(sync.prepareOperation(raw({payload:JSON.parse('{"__proto__":{"polluted":true}}')})), null);
  assert.equal(sync.prepareOperation(raw({payload:{constructor:{test:true}}})), null);
  assert.equal(sync.prepareOperation(raw({payload:{value:0.1}})), null);
  assert.equal(sync.prepareOperation(raw({payload:{value:'x'.repeat(17000)}})), null);
  let nested = {note:'fixture'};
  for (let i = 0; i < 14; i++) nested = {nested};
  assert.equal(sync.prepareOperation(raw({payload:nested})), null);
  assert.equal(sync.prepareOperation('{broken'), null);
});

test('canonical fingerprint is stable across key order and immutable across retry', () => {
  const original = operation();
  const a = sync.prepareOperation(JSON.stringify(original));
  const b = sync.prepareOperation(raw({payload:{details:{flags:[true,false],count:1},note:'synthetic'}}));
  assert.equal(a.fingerprint, b.fingerprint);
  original.payload.details.count = 99;
  assert.equal(a.operation.payload.details.count, 1);
  assert.equal(Object.isFrozen(a.operation.payload.details.flags), true);
  assert.throws(() => { a.operation.payload.details.count = 2; }, TypeError);
  assert.notEqual(sync.prepareOperation(JSON.stringify(original)).fingerprint, a.fingerprint);
});

test('operation identifiers are scoped to verified writable account', () => {
  const id = operation().operationId;
  assert.notEqual(sync.operationKey(scopeA,id), sync.operationKey(scopeB,id));
  assert.equal(sync.operationKey({...scopeA,active:false},id), null);
  assert.equal(sync.operationKey({...scopeA,writable:false},id), null);
  assert.equal(sync.operationKey(scopeA,'invalid'), null);
});

test('new operation requires authorization and exact current version', () => {
  assert.equal(sync.evaluateOperation(scopeA,raw(),permit,3,null).kind,'proceed');
  for (const version of [null,2,4,1.5]) {
    assert.equal(sync.evaluateOperation(scopeA,raw(),permit,version,null).kind,'version-conflict');
  }
  assert.equal(sync.evaluateOperation(scopeA,raw(),()=>false,3,null).kind,'denied');
  assert.equal(sync.evaluateOperation(scopeA,raw(),()=>{throw Error('policy unavailable')},3,null).kind,'denied');
});

test('identical retry replays committed receipt even after record version advances', () => {
  const result = sync.evaluateOperation(scopeA,raw(),permit,9,receipt());
  assert.equal(result.kind,'replay');
  assert.equal(result.receipt.resultingVersion,4);
  assert.equal(Object.isFrozen(result.receipt),true);
});

test('same scoped operation ID rejects changed payload, entity or expected version', () => {
  for (const change of [{payload:{note:'changed'}},{entityId:'other-record'},{entityKind:'requirement'},{expectedVersion:4}]) {
    assert.equal(sync.evaluateOperation(scopeA,raw(change),permit,4,receipt()).kind,'operation-conflict');
  }
});

test('cross-account receipt never replays and fresh same UUID has distinct scope', () => {
  assert.equal(sync.evaluateOperation(scopeB,raw(),permit,3,receipt()).kind,'receipt-invalid');
  const a = sync.evaluateOperation(scopeA,raw(),permit,3,null);
  const b = sync.evaluateOperation(scopeB,raw(),permit,3,null);
  assert.equal(a.kind,'proceed');
  assert.equal(b.kind,'proceed');
  assert.notEqual(a.key,b.key);
});

test('replay rechecks current authorization including revoked or read-only accounts', () => {
  for (const scope of [{...scopeA,active:false},{...scopeA,writable:false}]) {
    assert.equal(sync.evaluateOperation(scope,raw(),permit,4,receipt()).kind,'denied');
  }
  assert.equal(sync.evaluateOperation(scopeA,raw(),()=>false,4,receipt()).kind,'denied');
});

test('acknowledgement validates exact account, operation, entity, fingerprint and committed version', () => {
  const prepared = sync.prepareOperation(raw());
  assert.equal(sync.validateAcknowledgement(scopeA,prepared,receipt()),true);
  for (const change of [{accountId:scopeB.accountId},{operationId:'another'},{entityId:'another'},
    {entityKind:'requirement'},{fingerprint:'0'.repeat(64)},{resultingVersion:3},{resultingVersion:5},
    {status:'pending'},{protocolVersion:2},{extra:'unexpected'}]) {
    assert.equal(sync.validateAcknowledgement(scopeA,prepared,receipt(scopeA,change)),false);
  }
  for (const bad of [null,'success',{ok:true},{status:'success'}]) {
    assert.equal(sync.validateAcknowledgement(scopeA,prepared,bad),false);
  }
});

test('malformed stored acknowledgement fails closed rather than approving retry', () => {
  assert.equal(sync.evaluateOperation(scopeA,raw(),permit,3,receipt(scopeA,{status:'pending'})).kind,'receipt-invalid');
  assert.equal(sync.evaluateOperation(scopeA,raw(),permit,3,receipt(scopeA,{resultingVersion:5})).kind,'receipt-invalid');
  assert.equal(sync.evaluateOperation(scopeA,raw(),permit,3,{ok:true}).kind,'receipt-invalid');
});

test('preflight alone never claims a committed write or provides a receipt', () => {
  const result = sync.evaluateOperation(scopeA,raw(),permit,3,null);
  assert.equal(result.kind,'proceed');
  assert.equal(result.receipt,undefined);
  assert.equal(result.fingerprint.length,64);
});


// Transaction fixture, intentionally in-memory and serialized. Not a production
// repository; durable semantics across service instances are simulated by keeping
// the same backing fixture. All writes are staged until the commit boundary.
function syncRepositoryHarness() {
  const exports = {};
  const code = ts.transpileModule(read('server/segment12/syncRepository.ts').toString(), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 }
  }).outputText;
  runInNewContext(code, { exports, require: name => {
    assert.equal(name, './syncContract');
    return sync;
  } });
  return exports;
}
const transactionSync = syncRepositoryHarness();
function transactionFixture() {
  const key = JSON.stringify(['property','fixture-property-1']);
  let state = { records: new Map([[key,{version:3, payload:{note:'before'}}]]), receipts:new Map(), audit:[] };
  const scopes = new Map([[scopeA.accountId,{...scopeA}], [scopeB.accountId,{...scopeB}]]);
  const permissions = new Set([scopeA.accountId,scopeB.accountId]);
  let tail = Promise.resolve(), fault = '', receiptReads = 0;
  const repo = {
    transaction(work) {
      const run = tail.then(async () => {
        const draft = structuredClone(state);
        const tx = {
          async resolveScope(id) { return scopes.get(id) || null; },
          async authorizedVersion(scope, op) {
            return permissions.has(scope.accountId) ? draft.records.get(JSON.stringify([op.entityKind,op.entityId]))?.version ?? null : null;
          },
          async readReceipt(account, id) {
            receiptReads++;
            return draft.receipts.get(JSON.stringify([account,id])) || null;
          },
          async compareAndSet(scope,op) {
            const k = JSON.stringify([op.entityKind,op.entityId]);
            const prior = draft.records.get(k);
            if (!permissions.has(scope.accountId) || prior?.version !== op.expectedVersion) return null;
            draft.records.set(k,{version:prior.version+1,payload:structuredClone(op.payload)});
            if (fault === 'cas-conflict') return null;
            if (fault === 'bad-version') return prior.version+2;
            return prior.version+1;
          },
          async insertReceipt(value) {
            const k = JSON.stringify([value.accountId,value.operationId]);
            if (draft.receipts.has(k) || fault === 'receipt') throw Error('fixture receipt insertion failure');
            draft.receipts.set(k,structuredClone(value));
          },
          async appendAudit(value) {
            if (fault === 'audit') throw Error('fixture audit insertion failure');
            draft.audit.push(structuredClone(value));
          }
        };
        const result = await work(tx);
        if (fault === 'before-commit') throw Error('fixture rollback');
        state = draft;
        if (fault === 'after-commit') throw Error('fixture response interrupted');
        return result;
      });
      tail = run.then(()=>{},()=>{});
      return run;
    }
  };
  return {repo, scopes, permissions, snapshot:()=>structuredClone(state), reads:()=>receiptReads,
    setFault: value=>{fault=value;},
    version:()=>state.records.get(key)?.version,
    submit: (input=raw(),account=scopeA.accountId)=>transactionSync.submitSyncUpdate(repo,account,input)};
}
const nextOperationId = '12345678-1234-4234-8234-123456789abd';

test('transaction commits version, receipt and audit together', async () => {
  const f=transactionFixture();
  const r=await f.submit();
  assert.equal(r.kind,'committed');
  assert.equal(f.version(),4);
  const s=f.snapshot();
  assert.equal(s.receipts.size,1);
  assert.equal(s.audit.length,1);
  assert.equal(s.audit[0].previousVersion,3);
  assert.equal(s.audit[0].resultingVersion,4);
  assert.equal(s.audit[0].fingerprint,r.receipt.fingerprint);
});

test('concurrent identical submissions commit once and replay the same receipt', async () => {
  const f=transactionFixture();
  const results=await Promise.all(Array.from({length:8},()=>f.submit()));
  assert.equal(results.filter(r=>r.kind==='committed').length,1);
  assert.equal(results.filter(r=>r.kind==='replay').length,7);
  assert.ok(results.every(r=>r.receipt.fingerprint===results[0].receipt.fingerprint));
  assert.equal(f.version(),4);
  assert.equal(f.snapshot().audit.length,1);
  assert.equal(f.snapshot().receipts.size,1);
});

test('concurrent same-key altered content is rejected without another write', async () => {
  const f=transactionFixture();
  const [a,b]=await Promise.all([f.submit(),f.submit(raw({payload:{note:'different'}}))]);
  assert.equal(a.kind,'committed');
  assert.equal(b.kind,'operation-conflict');
  assert.equal(f.version(),4);
  assert.equal(f.snapshot().audit.length,1);
});

test('concurrent distinct operation IDs cannot overwrite the same stale record version', async () => {
  const f=transactionFixture();
  const [a,b]=await Promise.all([f.submit(),f.submit(raw({operationId:nextOperationId}))]);
  assert.equal(a.kind,'committed');
  assert.equal(b.kind,'version-conflict');
  assert.equal(f.snapshot().receipts.size,1);
  assert.equal(f.version(),4);
});

test('CAS failure after a staged mutation forces rollback', async () => {
  const f=transactionFixture();
  f.setFault('cas-conflict');
  const r=await f.submit();
  assert.equal(r.kind,'version-conflict');
  assert.equal(r.receipt,undefined);
  assert.equal(f.version(),3);
  assert.equal(f.snapshot().receipts.size,0);
  assert.equal(f.snapshot().audit.length,0);
});

test('unexpected CAS resulting version cannot produce receipt', async () => {
  const f=transactionFixture();
  f.setFault('bad-version');
  assert.equal((await f.submit()).kind,'unconfirmed');
  assert.equal(f.version(),3);
  assert.equal(f.snapshot().receipts.size,0);
});

for (const fault of ['receipt','audit','before-commit']) {
  test('atomic rollback on '+fault+' failure permits safe same-key retry', async () => {
    const f=transactionFixture();
    f.setFault(fault);
    const result=await f.submit();
    assert.equal(result.kind,'unconfirmed');
    assert.equal(result.receipt,undefined);
    assert.equal(f.version(),3);
    assert.equal(f.snapshot().receipts.size,0);
    assert.equal(f.snapshot().audit.length,0);
    f.setFault('');
    assert.equal((await f.submit()).kind,'committed');
    assert.equal(f.version(),4);
  });
}

test('interrupted response after commit is resolved by replay across service invocation', async () => {
  const f=transactionFixture();
  f.setFault('after-commit');
  const unknown=await f.submit();
  assert.equal(unknown.kind,'unconfirmed');
  assert.equal(unknown.receipt,undefined);
  assert.equal(f.version(),4);
  f.setFault('');
  const fresh=syncRepositoryHarness();
  const retry=await fresh.submitSyncUpdate(f.repo,scopeA.accountId,raw());
  assert.equal(retry.kind,'replay');
  assert.equal(retry.receipt.resultingVersion,4);
  assert.equal(f.snapshot().receipts.size,1);
  assert.equal(f.snapshot().audit.length,1);
});

test('revoked or out-of-scope account cannot read an existing receipt', async () => {
  const f=transactionFixture();
  await f.submit();
  const reads=f.reads();
  f.scopes.set(scopeA.accountId,{...scopeA,active:false});
  assert.equal((await f.submit()).kind,'denied');
  f.scopes.set(scopeA.accountId,{...scopeA});
  f.permissions.delete(scopeA.accountId);
  assert.equal((await f.submit()).kind,'denied');
  assert.equal(f.reads(),reads);
});

test('same UUID under another authorized account uses separate receipt and current CAS', async () => {
  const f=transactionFixture();
  await f.submit();
  assert.equal((await f.submit(raw(),scopeB.accountId)).kind,'version-conflict');
  const b=await f.submit(raw({expectedVersion:4}),scopeB.accountId);
  assert.equal(b.kind,'committed');
  assert.equal(b.receipt.accountId,scopeB.accountId);
  assert.equal(f.snapshot().receipts.size,2);
  assert.equal(f.version(),5);
});


const wireFixtures = JSON.parse(read('tests/fixtures/segment12-sync-wire-v1.json'));
test('portable wire golden vectors match canonical UTF-8 and independently computed SHA-256', () => {
  for (const vector of wireFixtures.vectors) {
    const prepared = sync.prepareOperation(vector.raw);
    assert.ok(prepared, vector.name);
    assert.equal(prepared.canonical,vector.canonical);
    assert.equal(prepared.fingerprint,vector.fingerprint);
    assert.equal(createHash('sha256').update(vector.canonical,'utf8').digest('hex'),vector.fingerprint);
    assert.equal(sync.classifySyncResponse(scopeA,prepared,{status:200,contentType:'application/json; charset=utf-8',body:vector.acknowledgement}),'acknowledged');
  }
});

test('strict wire rejects all malformed and ambiguous JSON fixture vectors', () => {
  for (const input of wireFixtures.invalidJson) assert.throws(()=>sync.parseStrictSyncJson(input),undefined,input);
});

test('duplicate envelope and nested payload members rejected before hashing or transaction', async () => {
  const duplicateEnvelope = raw().replace('"expectedVersion":3','"expectedVersion":3,"expectedVersion":4');
  const duplicateNested = raw().replace('"count":1',String.raw`"count":1,"\u0063ount":2`);
  for (const input of [duplicateEnvelope,duplicateNested]) {
    assert.equal(sync.prepareOperation(input),null);
    const f=transactionFixture();
    assert.equal((await f.submit(input)).kind,'invalid');
    assert.equal(f.reads(),0);
    assert.equal(f.version(),3);
  }
});

test('strict wire distinguishes separate object scopes, array order and Unicode normalization', () => {
  assert.doesNotThrow(()=>sync.parseStrictSyncJson('{"a":{"x":1},"b":{"x":2}}'));
  const a=sync.prepareOperation(raw({payload:{text:'é',order:[1,2]}}));
  const b=sync.prepareOperation(raw({payload:{text:'e\u0301',order:[1,2]}}));
  const c=sync.prepareOperation(raw({payload:{text:'é',order:[2,1]}}));
  assert.notEqual(a.fingerprint,b.fingerprint);
  assert.notEqual(a.fingerprint,c.fingerprint);
});

test('strict acknowledgement rejects duplicate fields, legacy success, coerced versions and wrong scope', () => {
  const prepared=sync.prepareOperation(raw());
  const valid=JSON.stringify(receipt());
  for(const body of [
    valid.replace('"resultingVersion":4','"resultingVersion":4,"resultingVersion":4'),
    valid.replace('"resultingVersion":4','"resultingVersion":"4"'),
    JSON.stringify({status:'success',action:'UPSERTED'}),
    JSON.stringify(receipt(scopeB)),
    JSON.stringify(receipt(scopeA,{protocolVersion:2})),
    JSON.stringify(receipt(scopeA,{fingerprint:'0'.repeat(64)}))
  ]) assert.equal(sync.classifySyncResponse(scopeA,prepared,{status:200,contentType:'application/json',body}),'review');
});

test('retry classification fixtures preserve operation identity and never acknowledge on HTTP status alone', () => {
  const prepared=sync.prepareOperation(raw());
  for(const vector of wireFixtures.retryCases) {
    assert.equal(sync.classifySyncResponse(scopeA,prepared,{status:vector.status,contentType:'application/json',body:JSON.stringify(receipt())}),vector.outcome);
  }
  assert.equal(sync.classifySyncResponse(scopeA,prepared,null),'retry-same-operation');
  assert.equal(sync.classifySyncResponse({...scopeA,active:false},prepared,null),'denied');
});

test('redirected and non-JSON success responses are never accepted even with matching receipt', () => {
  const prepared=sync.prepareOperation(raw());
  const body=JSON.stringify(receipt());
  for (const response of [
    {status:200,contentType:'application/json',body,redirected:true},
    {status:200,contentType:'text/html',body},
    {status:200,contentType:'application/jsonp',body},
    {status:200,contentType:'application/json',body:'{"ok":true}'},
    {status:200,contentType:'application/json',body:'x'.repeat(17000)}
  ]) assert.equal(sync.classifySyncResponse(scopeA,prepared,response),'review');
});

test('numeric lexemes cannot round or normalize into a valid operation version', () => {
  for(const numeric of ['3.0','3e0','3.0000000000000001','-0','9007199254740993']) {
    assert.equal(sync.prepareOperation(raw().replace('"expectedVersion":3','"expectedVersion":'+numeric)),null);
  }
});


test('byte boundary accepts shared UTF-8 operation vectors without changing digest', () => {
  for (const v of wireFixtures.vectors) {
    const prepared = sync.prepareWireOperation(Buffer.from(v.raw,'utf8'));
    assert.equal(prepared.fingerprint,v.fingerprint);
    assert.equal(prepared.canonical,v.canonical);
  }
});

test('malformed UTF-8, BOM and oversized byte envelopes fail closed', () => {
  for (const bytes of [[0xc0,0xaf],[0xed,0xa0,0x80],[0xf0,0x9f,0x92],[0xff],[0xef,0xbb,0xbf,0x7b,0x7d],Array(16385).fill(0x20)]) {
    const input=Buffer.from(bytes);
    assert.throws(()=>sync.decodeSyncUtf8(input));
    assert.equal(sync.prepareWireOperation(input),null);
  }
});

test('byte limit is measured before decoding, including multibyte Unicode', () => {
  assert.equal(sync.decodeSyncUtf8(Buffer.alloc(16384,32)).length,16384);
  const multibyte=Buffer.from('प'.repeat(5462),'utf8');
  assert.throws(()=>sync.decodeSyncUtf8(multibyte));
});

test('wire receipt must match exact UTF-8, account and committed version', () => {
  for (const v of wireFixtures.vectors) {
    const prepared=sync.prepareWireOperation(Buffer.from(v.raw));
    const response={status:200,contentType:'application/json',body:Buffer.from(v.acknowledgement)};
    assert.equal(sync.classifySyncWireResponse(scopeA,prepared,response),'acknowledged');
    assert.equal(sync.classifySyncWireResponse(scopeB,prepared,response),'review');
    assert.equal(sync.classifySyncWireResponse(scopeA,prepared,{...response,body:Buffer.concat([Buffer.from([0xef,0xbb,0xbf]),response.body])}),'review');
    assert.equal(sync.classifySyncWireResponse(scopeA,prepared,{...response,body:Buffer.from([0xff])}),'review');
  }
});

test('wire transport failure classification never treats malformed error body as acknowledgement', () => {
  const prepared=sync.prepareWireOperation(Buffer.from(raw()));
  for (const v of wireFixtures.retryCases) {
    assert.equal(sync.classifySyncWireResponse(scopeA,prepared,{status:v.status,contentType:'text/html',body:Buffer.from([0xff])}),v.outcome);
  }
  assert.equal(sync.classifySyncWireResponse(scopeA,prepared,null),'retry-same-operation');
  assert.equal(sync.classifySyncWireResponse({...scopeA,active:false},prepared,{status:200,contentType:'application/json',body:Buffer.from([0xff])}),'denied');
});
