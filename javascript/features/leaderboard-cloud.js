// ============================================
// leaderboard-cloud.js - Cloud Leaderboard (Firebase RTDB REST)
// ============================================
import { LEADERBOARD_DB_URL } from '../core/config.js';
import { filterLeaderboard } from '../core/moderation.js';

const TIMEOUT_MS = 5000;
const MAX_SCORES = 5;
const FETCH_LIMIT = 30; // نجيب أكتر عشان بعد الفلترة يفضل عندنا 5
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

export async function fetchCloudTop5() {
    if (!isConfigured()) return null;
    try {
        const url = `${normalizeBaseUrl()}/${SCORE_KEY}.json?orderBy="score"&limitToLast=${FETCH_LIMIT}`;
        const data = await fetchJson(url);
        if (!data) return [];
        if (typeof data !== 'object') return [];
        const scores = Object.entries(data).map(([id, v]) => ({
            id: id,
            name: (v && v.name) || 'Unknown',
            score: Number(v && v.score) || 0,
            device_id: (v && v.deviceId) || '',
            ts: (v && v.ts) || 0
        }));
        scores.sort((a, b) => b.score - a.score);
        const filtered = filterLeaderboard(scores);
        return filtered.slice(0, MAX_SCORES);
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

    try {
        const url = `${normalizeBaseUrl()}/${SCORE_KEY}/${encodeURIComponent(cleanDevice)}.json`;
        await fetchJson(url, {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                name: cleanName,
                score: cleanScore,
                deviceId: cleanDevice,
                ts: Date.now()
            })
        });
        return true;
    } catch (e) {
        console.warn('⚠️ cloud push فشل:', e && e.message);
        return false;
    }
}