// ============================================
// leaderboard-cloud.js - Cloud Leaderboard (Firebase RTDB REST)
// ============================================
import { LEADERBOARD_DB_URL } from '../core/config.js';
import { normalizeArabic } from '../core/utils.js';
import { filterLeaderboard } from '../core/moderation.js';

const TIMEOUT_MS = 5000;
const MAX_SCORES = 5;
const FETCH_LIMIT = 50; // نجيب أكتر عشان بعد الدمج يفضل عندنا 5
const SCORE_KEY = 'leaderboard';
const MAX_SCORE_VALUE = 10000;
const MAX_NAME_LEN = 30;
const MAX_DEVICE_LEN = 64;

function isConfigured() {
    if (!LEADERBOARD_DB_URL) return false;
    return /^https?:\/\//.test(LEADERBOARD_DB_URL);
}

function normalizeBaseUrl() {
    return LEADERBOARD_DB_URL.replace(/\/+$/, '');
}

async function fetchJson(url, opts) {
    let controller = null;
    let timer = null;
    try {
        if (typeof AbortController !== 'undefined') {
            controller = new AbortController();
            timer = setTimeout(() => { try { controller.abort(); } catch (e) {} }, TIMEOUT_MS);
        }
    } catch (e) { controller = null; }
    try {
        const finalOpts = Object.assign({}, opts || {});
        if (controller) finalOpts.signal = controller.signal;
        const res = await fetch(url, finalOpts);
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        return await res.json();
    } finally {
        if (timer) clearTimeout(timer);
    }
}

export function cloudConfigured() {
    return isConfigured();
}

// ── بصمة الجهاز الثابتة للتجميع ─────────────────────
function getDeviceTraits() {
    try {
        const w = (typeof screen !== 'undefined' && screen.width) ? Math.round(screen.width) : 0;
        const h = (typeof screen !== 'undefined' && screen.height) ? Math.round(screen.height) : 0;
        const screenStr = (w && h) ? `${Math.min(w, h)}x${Math.max(w, h)}` : '';

        const rawDpr = (typeof window !== 'undefined' && window.devicePixelRatio) ? Number(window.devicePixelRatio) : 0;
        const dpr = rawDpr ? (Math.round(rawDpr * 100) / 100) : 0;

        const ua = (typeof navigator !== 'undefined' && navigator.userAgent) || '';
        let devType = 'Desktop';
        if (/(tablet|ipad|playbook|silk)|(android(?!.*mobi))/i.test(ua)) devType = 'Tablet';
        else if (/Mobile|Android|iP(hone|od)|IEMobile|BlackBerry|Kindle|Silk-Accelerated|(hpw|web)OS|Opera M(obi|ini)/.test(ua)) devType = 'Mobile';

        return { screen: screenStr, dpr: dpr, devType: devType };
    } catch (e) {
        return { screen: '', dpr: 0, devType: '' };
    }
}

function nameKey(name) {
    try { return normalizeArabic(String(name || '').trim()); }
    catch (e) { return String(name || '').trim().toLowerCase(); }
}

function signatureOf(e) {
    const screen = e && e.screen ? String(e.screen) : '';
    const dpr = (e && e.dpr !== undefined && e.dpr !== null && e.dpr !== '') ? String(e.dpr) : '';
    const devType = e && e.devType ? String(e.devType) : '';
    return `${screen}|${dpr}|${devType}`;
}

export async function fetchCloudTop5() {
    if (!isConfigured()) return null;
    try {
        const url = `${normalizeBaseUrl()}/${SCORE_KEY}.json?orderBy="score"&limitToLast=${FETCH_LIMIT}`;
        const data = await fetchJson(url);
        if (!data) return [];
        if (typeof data !== 'object') return [];

        const raw = Object.entries(data).map(([id, v]) => ({
            id: id,
            name: (v && v.name) || 'Unknown',
            score: Number(v && v.score) || 0,
            device_id: (v && v.deviceId) || '',
            ts: (v && v.ts) || 0,
            screen: (v && v.screen) ? String(v.screen) : '',
            dpr: (v && v.dpr !== undefined && v.dpr !== null) ? String(v.dpr) : '',
            devType: (v && v.devType) ? String(v.devType) : ''
        }));

        // 1) فلترة المحظورين/الألفاظ على السجلات الخام
        const filtered = filterLeaderboard(raw);

        // 2) تجميع: اسم مُطبَّع + (screen|dpr|devType)
        const groups = new Map();
        for (const e of filtered) {
            const key = `${nameKey(e.name)}::${signatureOf(e)}`;
            let g = groups.get(key);
            if (!g) {
                g = {
                    id: e.id,
                    name: e.name,
                    score: e.score,
                    device_id: e.device_id,
                    deviceIds: e.device_id ? [e.device_id] : [],
                    ts: e.ts,
                    screen: e.screen,
                    dpr: e.dpr,
                    devType: e.devType
                };
                groups.set(key, g);
            } else {
                if (e.device_id && g.deviceIds.indexOf(e.device_id) === -1) {
                    g.deviceIds.push(e.device_id);
                }
                if (e.score > g.score) {
                    g.score = e.score;
                    g.id = e.id;
                    g.name = e.name;
                    g.device_id = e.device_id;
                    g.ts = e.ts;
                } else if (e.ts > g.ts) {
                    g.ts = e.ts;
                }
            }
        }

        const merged = Array.from(groups.values()).sort((a, b) => b.score - a.score);
        return merged.slice(0, MAX_SCORES);
    } catch (e) {
        console.warn('⚠️ cloud fetch فشل:', e && e.message);
        return null;
    }
}

export async function pushCloudScore(name, score, deviceId) {
    if (!isConfigured()) return false;
    const cleanName = String(name || '').trim().slice(0, MAX_NAME_LEN);
    const cleanScore = Math.max(0, Math.min(MAX_SCORE_VALUE, Math.floor(Number(score) || 0)));
    const cleanDevice = String(deviceId || '').slice(0, MAX_DEVICE_LEN);

    if (!cleanName || cleanScore < 0) return false;

    const traits = getDeviceTraits();

    try {
        const url = `${normalizeBaseUrl()}/${SCORE_KEY}/${encodeURIComponent(cleanDevice)}.json`;
        await fetchJson(url, {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                name: cleanName,
                score: cleanScore,
                deviceId: cleanDevice,
                ts: Date.now(),
                screen: traits.screen,
                dpr: traits.dpr,
                devType: traits.devType
            })
        });
        return true;
    } catch (e) {
        console.warn('⚠️ cloud push فشل:', e && e.message);
        return false;
    }
}