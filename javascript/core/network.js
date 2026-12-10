// ============================================
// network.js - كشف حالة الاتصال الفعلي
// ============================================
// navigator.onLine في WebView (Capacitor) وساعات في المتصفح بيرجع true
// حتى لو مفيش نت فعلي. عشان كده بنعمل فحص فعلي (fetch) بشكل دوري
// بالإضافة لـ events online/offline.

const CHECK_URL = 'https://cdn.jsdelivr.net/gh/cs26100/1@main/package.json';
const CHECK_TIMEOUT_MS = 3000;
const CACHE_TTL_MS = 4000;
const PERIODIC_INTERVAL_MS = 20000;

let _online = navigator.onLine !== false;
let _lastCheck = 0;
let _checking = false;
const _listeners = new Set();

function notify() {
    _listeners.forEach(fn => {
        try { fn(_online); } catch (e) {}
    });
}

function updateState(online, source) {
    const changed = _online !== online;
    _online = online;
    _lastCheck = Date.now();
    if (changed) {
        console.log(`🌐 Network: ${online ? 'ONLINE' : 'OFFLINE'}${source ? ' (' + source + ')' : ''}`);
        notify();
    }
}

function readNavigatorFast() {
    try {
        const conn = navigator.connection || navigator.mozConnection || navigator.webkitConnection;
        if (conn && conn.type === 'none') return false;
    } catch (e) {}
    if (navigator.onLine === false) return false;
    if (navigator.onLine === true) return true;
    return _online;
}

// ✅ الواجهة يقرأ منها في أي وقت (فوري من غير انتظار)
export function isOnlineNow() {
    return _online;
}

// ✅ فحص فعلي: بترجع الحالة الحقيقية
export async function verifyOnline({ force = false } = {}) {
    if (_checking) return _online;
    if (!force && Date.now() - _lastCheck < CACHE_TTL_MS) return _online;

    // fast negative checks
    const fast = readNavigatorFast();
    if (fast === false) {
        updateState(false, 'fast');
        return false;
    }

    _checking = true;
    try {
        const ctrl = new AbortController();
        const timer = setTimeout(() => ctrl.abort(), CHECK_TIMEOUT_MS);
        await fetch(CHECK_URL, {
            method: 'HEAD',
            cache: 'no-store',
            signal: ctrl.signal
        });
        clearTimeout(timer);
        // أي رد (200, 404...) يعني إحنا أونلاين
        updateState(true, 'active');
        return true;
    } catch (e) {
        updateState(false, 'active-error');
        return false;
    } finally {
        _checking = false;
    }
}

export function onNetworkChange(fn) {
    _listeners.add(fn);
    return () => _listeners.delete(fn);
}

let _setupDone = false;
let _intervalId = null;

export function setupNetworkMonitor() {
    if (_setupDone) return;
    _setupDone = true;

    window.addEventListener('online', () => {
        console.log('🌐 online event');
        verifyOnline({ force: true }).catch(() => {});
    });

    window.addEventListener('offline', () => {
        console.log('🌐 offline event');
        updateState(false, 'event');
    });

    document.addEventListener('visibilitychange', () => {
        if (!document.hidden && Date.now() - _lastCheck > 2000) {
            verifyOnline({ force: true }).catch(() => {});
        }
    });

    _intervalId = setInterval(() => {
        if (document.hidden) return;
        verifyOnline({ force: true }).catch(() => {});
    }, PERIODIC_INTERVAL_MS);

    // فحص فوري عند التحميل
    verifyOnline({ force: true }).catch(() => {});
}