// ====================================
// sw.js - Service Worker
// ====================================
if (typeof Promise !== 'undefined' && !Promise.prototype.finally) {
    Promise.prototype.finally = function (cb) {
        var P = this.constructor;
        return this.then(
            function (v) { return P.resolve(cb()).then(function () { return v; }); },
            function (e) { return P.resolve(cb()).then(function () { throw e; }); }
        );
    };
}

const CACHE_FAMILY = 'semester-1';
const CACHE_NAME = CACHE_FAMILY + '-cache-v167';
const CONTENT_CACHE = CACHE_FAMILY + '-content';

const RAW_HOST = 'raw.githubusercontent.com';
const CDN_HOST = 'cdnjs.cloudflare.com';
const API_HOST = 'api.github.com';
const WARM_HOSTS = [RAW_HOST, CDN_HOST, API_HOST];

const NETWORK_TIMEOUT_MS = 600;
const MAX_CONTENT_ENTRIES = 150;
const MAX_CONTENT_BYTES = 80 * 1024 * 1024;
const TRIM_EVERY = 10;
const CLEAR_PRECACHE_CAP_MS = 8000;

const urlsToCache = [
   './',
   './index.html',
   './style.css',
   './tracker.js',
   './script.js',
   './javascript/core/config.js',
   './javascript/core/compat.js',
   './javascript/core/utils.js',
   './javascript/core/navigation.js',
   './javascript/core/group-loader.js',
   './javascript/core/state.js',
   './javascript/core/svg-generator.js',
   './javascript/core/update-checker.js',
   './javascript/core/network.js',
   './javascript/groups-data.js',
   './javascript/ui/pdf-viewer.js',
   './javascript/ui/wood-interface.js',
   './javascript/ui/search-and-eye.js',
   './javascript/ui/ui-controls.js',
   './javascript/features/leaderboard-core.js',
   './javascript/features/mini-game.js',
   './javascript/features/leaderboard-ui.js',
   './javascript/features/preload-game.js',
   './javascript/features/preload.js',
   './javascript/features/svg-processor.js',
   './javascript/features/sync-local.js',
   './image/wood.webp',
   './manifest.json',
   './icons/icon-72.png',
   './icons/icon-96.png',
   './icons/icon-128.png',
   './icons/icon-144.png',
   './icons/icon-152.png',
   './icons/icon-167.png',
   './icons/icon-180.png',
   './icons/icon-192.png',
   './icons/icon-384.png',
   './icons/icon-512.png',
   './icons/icon-192-maskable.png',
   './icons/icon-512-maskable.png',
];

const OFFLINE_HTML = `<!DOCTYPE html>
<html dir="rtl" lang="ar"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width, initial-scale=1.0"><title>وضع Offline</title><style>body{font-family:Arial,sans-serif;display:flex;align-items:center;justify-content:center;height:100vh;margin:0;background:linear-gradient(135deg,#667eea 0%,#764ba2 100%);color:white;text-align:center}.container{max-width:500px;padding:40px}h1{font-size:48px;margin:0}p{font-size:18px;margin:20px 0}button{background:white;color:#667eea;border:none;padding:15px 30px;font-size:16px;border-radius:8px;cursor:pointer;margin-top:20px}button:hover{background:#f0f0f0}</style></head><body><div class="container"><h1>🔌 وضع Offline</h1><p>لا يوجد اتصال بالإنترنت</p><p>تأكد من اتصالك بالشبكة ثم حاول مرة أخرى</p><button onclick="location.reload()">🔄 إعادة المحاولة</button></div></body></html>`;

const isOurCache = (key) => key.indexOf(CACHE_FAMILY + '-') === 0;

function keepAlive(event, promise) {
    try { event.waitUntil(promise); } catch (e) {}
    return promise;
}

async function broadcast(message) {
    try {
        const windows = await self.clients.matchAll({ includeUncontrolled: true, type: 'window' });
        windows.forEach(client => client.postMessage(message));
    } catch (e) {}
}

function canCacheShell(response) {
    return !!response && (response.type === 'basic' || response.type === 'cors') && response.ok;
}

function shouldCacheShell(url) {
    try {
        const pathname = new URL(url).pathname;
        if (pathname.indexOf('sw.js') !== -1) return false;
        if (pathname.indexOf('/javascript/') !== -1) return true;
        if (pathname.indexOf('/image/') !== -1) return true;
        return /\.(html|css|js|webp|png|jpg|jpeg|svg|pdf|json)$/.test(pathname);
    } catch (e) {
        return false;
    }
}

function offlineResponse(request) {
    if (request.destination === 'document') {
        return new Response(OFFLINE_HTML, {
            status: 503,
            headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-cache' }
        });
    }
    return new Response('Offline', { status: 503 });
}

let putsSinceTrim = 0;

async function trimContentCache() {
    const cache = await caches.open(CONTENT_CACHE);
    const keys = await cache.keys();
    if (keys.length === 0) return;

    const sizes = await Promise.all(keys.map(async request => {
        const response = await cache.match(request);
        return Number(response && response.headers.get('content-length')) || 0;
    }));

    let count = keys.length;
    let bytes = sizes.reduce((sum, size) => sum + size, 0);
    for (let i = 0; i < keys.length && (count > MAX_CONTENT_ENTRIES || bytes > MAX_CONTENT_BYTES); i++) {
        await cache.delete(keys[i]);
        count--;
        bytes -= sizes[i];
    }
}

async function saveContent(request, response) {
    try {
        const cache = await caches.open(CONTENT_CACHE);
        await cache.put(request, response);
        if (++putsSinceTrim >= TRIM_EVERY) {
            putsSinceTrim = 0;
            await trimContentCache();
        }
    } catch (e) {}
}

let precacheRun = null;

function precacheAll() {
    if (precacheRun) return precacheRun;

    precacheRun = (async () => {
        const cache = await caches.open(CACHE_NAME);
        const total = urlsToCache.length;
        const failed = [];
        let done = 0;

        // ✅ concurrency=4 بدل ما كل الملفات تبدأ مع بعض
        const CONCURRENCY = 4;
        let _idx = 0;
        async function _worker() {
            while (true) {
                const i = _idx++;
                if (i >= urlsToCache.length) return;
                const url = urlsToCache[i];
                const fileName = url.split('/').pop() || 'index.html';
                try {
                    const existing = await cache.match(url);
                    if (existing) {
                        done++;
                        broadcast({ type: 'PRECACHE_PROGRESS', done, total, file: fileName, cached: true });
                        continue;
                    }
                    const request = new Request(url, { cache: 'reload' });
                    const response = await fetch(request);
                    if (response.ok) await cache.put(request, response);
                    else failed.push(url);
                } catch (err) {
                    failed.push(url);
                    console.warn(`⚠️ فشل تخزين: ${url}`);
                }
                done++;
                broadcast({ type: 'PRECACHE_PROGRESS', done, total, file: fileName });
            }
        }
        await Promise.all(Array.from({ length: CONCURRENCY }, _worker));

        await broadcast({ type: 'PRECACHE_DONE', total, failed });
    })().then(
        function (v) { precacheRun = null; return v; },
        function (e) { precacheRun = null; throw e; }
    );

    return precacheRun;
}

async function warmUrls(urls) {
    if (!Array.isArray(urls)) return;
    await Promise.all(urls.map(async raw => {
        try {
            const url = new URL(raw);
            if (url.protocol !== 'https:' || WARM_HOSTS.indexOf(url.hostname) === -1) return;
            const response = await fetch(new Request(url.href, { mode: 'cors', credentials: 'omit', cache: 'no-store' }));
            if (response.ok) await saveContent(url.href, response);
        } catch (e) {
            console.warn('⚠️ تعذر تسخين:', raw);
        }
    }));
}

self.addEventListener('install', event => {
    console.log('🔧 Service Worker: تثبيت الإصدار', CACHE_NAME);
    event.waitUntil(
        precacheAll().then(() => {
            console.log('✅ Service Worker: تم التثبيت بنجاح');
            return self.skipWaiting();
        })
    );
});

self.addEventListener('activate', event => {
    console.log('🚀 Service Worker: تفعيل الإصدار', CACHE_NAME);
    event.waitUntil((async () => {
        const keys = await caches.keys();
        await Promise.all(keys
            .filter(key => isOurCache(key) && key !== CACHE_NAME && key !== CONTENT_CACHE)
            .map(key => {
                console.log(`🗑️ حذف كاش قديم: ${key}`);
                return caches.delete(key);
            }));
        await trimContentCache();
        console.log('✅ Service Worker: تم التفعيل');
        await self.clients.claim();
    })());
});

async function staleWhileRevalidate(event) {
    const request = event.request;

    if (request.cache === 'reload') {
        return fetch(request).catch(async () => (await caches.match(request)) || offlineResponse(request));
    }

    const shellCache = await caches.open(CACHE_NAME);
    const cached = await shellCache.match(request);

    const update = fetch(request).then(response => {
        if (shouldCacheShell(request.url) && canCacheShell(response)) {
            const copy = response.clone();
            keepAlive(event, caches.open(CACHE_NAME).then(cache => cache.put(request, copy)).catch(() => {}));
        }
        return response;
    });

    if (cached) {
        keepAlive(event, update.catch(() => {}));
        return cached;
    }
    return update.catch(() => offlineResponse(request));
}

async function shellCacheFirst(event) {
    const request = event.request;
    const shellCache = await caches.open(CACHE_NAME);
    const cached = await shellCache.match(request, { ignoreSearch: true });
    if (cached) return cached;

    try {
        const response = await fetch(request);
        if (shouldCacheShell(request.url) && canCacheShell(response)) {
            const copy = response.clone();
            keepAlive(event, caches.open(CACHE_NAME).then(cache => cache.put(request, copy)).catch(() => {}));
        }
        return response;
    } catch (err) {
        return offlineResponse(request);
    }
}

async function cacheFirst(event) {
    const request = event.request;
    const cached = await caches.match(request);
    if (cached) return cached;

    try {
        const upgraded = request.mode === 'no-cors'
            ? new Request(request.url, { mode: 'cors', credentials: 'omit' })
            : request;

        const response = await fetch(upgraded);
        if (response.ok && response.type === 'cors') {
            keepAlive(event, saveContent(request, response.clone()));
        }
        return response;
    } catch (err) {
        if (request.mode === 'no-cors') {
            try { return await fetch(request); } catch (e) {}
        }
        return offlineResponse(request);
    }
}

async function networkFirst(event) {
    const request = event.request;
    const attempt = fetch(request).then(response => ({ response }), () => ({ response: null }));
    const timeout = new Promise(resolve => setTimeout(() => resolve({ timedOut: true }), NETWORK_TIMEOUT_MS));
    const first = await Promise.race([attempt, timeout]);

    if (first.response && first.response.ok) {
        keepAlive(event, saveContent(request, first.response.clone()));
        return first.response;
    }

    const cached = await caches.match(request);
    if (cached) {
        if (first.timedOut) {
            keepAlive(event, attempt.then(({ response }) => (response && response.ok) ? saveContent(request, response.clone()) : null));
        }
        return cached;
    }

    const settled = first.timedOut ? await attempt : first;
    if (settled.response) {
        if (settled.response.ok) keepAlive(event, saveContent(request, settled.response.clone()));
        return settled.response;
    }
    return offlineResponse(request);
}

self.addEventListener('fetch', event => {
    const request = event.request;

    if (request.method !== 'GET') return;
    if (request.headers.has('range')) return;
    if (request.cache === 'only-if-cached' && request.mode !== 'same-origin') return;

    const url = new URL(request.url);
    if (url.pathname.slice(-6) === '/sw.js') return;

    if (url.hostname === API_HOST && /\/(commits|releases)\//.test(url.pathname)) return;

    if (request.mode === 'navigate' || url.pathname.slice(-5) === '.html' || url.pathname === '/') {
        const networkUpdate = fetch(request, { cache: 'no-store' })
            .then(response => {
                if (canCacheShell(response)) {
                    const copy = response.clone();
                    caches.open(CACHE_NAME)
                        .then(cache => cache.put(request, copy))
                        .catch(() => {});
                }
                return response;
            })
            .catch(() => null);

        keepAlive(event, networkUpdate);

        event.respondWith((async () => {
            const cached = await caches.match(request, { ignoreSearch: true })
                || await caches.match('./index.html');
            if (cached) return cached;
            const response = await networkUpdate;
            return response || offlineResponse(request);
        })());
        return;
    }

    if (url.origin === self.location.origin) {
        event.respondWith(shellCacheFirst(event));
    } else if (url.hostname === API_HOST) {
        event.respondWith(networkFirst(event));
    } else if (url.hostname === RAW_HOST || url.hostname === CDN_HOST) {
        event.respondWith(cacheFirst(event));
    }
});

self.addEventListener('message', event => {
    const data = event.data || {};

    if (data.action === 'skipWaiting') {
        console.log('⏭️ تخطي الانتظار');
        self.skipWaiting();
    }

    if (data.action === 'precache') {
        event.waitUntil(Promise.all([precacheAll(), warmUrls(data.warm)]));
    }

    if (data.action === 'getVersion') {
        const m = CACHE_NAME.match(/-v(\d+)$/);
        const version = m ? parseInt(m[1], 10) : null;
        if (event.ports[0]) event.ports[0].postMessage({ version });
    }

    if (data.action === 'clearCache') {
        console.log('🗑️ طلب مسح الكاش');
        event.waitUntil((async () => {
            try {
                if (precacheRun) await precacheRun.catch(() => {});
                const keys = await caches.keys();
                await Promise.all(keys.filter(isOurCache).map(key => caches.delete(key)));
                console.log('✅ تم مسح الكاش — بدء precache');
                await Promise.race([
                    precacheAll().catch(() => {}),
                    new Promise(r => setTimeout(r, CLEAR_PRECACHE_CAP_MS))
                ]);
            } catch (e) {
                console.warn('⚠️ خطأ في clearCache:', e);
            } finally {
                await broadcast({ type: 'CACHE_CLEARED' });
                console.log('📢 تم إبلاغ العملاء بـ CACHE_CLEARED');
            }
        })());
    }
});

console.log(`%c✅ Service Worker v3.6 محمّل - الكاش: ${CACHE_NAME}`, 'color: #00ff00; font-weight: bold;');