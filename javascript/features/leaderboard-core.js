// ============================================
// leaderboard-core.js
// ============================================

import { FORMSPREE_URL } from '../core/config.js';
import { cloudConfigured, fetchCloudTop5, pushCloudScore, nameKey } from './leaderboard-cloud.js';

export const LEADERBOARD_CACHE_KEY = 'leaderboard_top5_cache';
export const LEADERBOARD_CACHE_TTL = 5 * 60 * 1000;
export const MAX_CLOUD_SCORES = 50;
const PENDING_KEY = 'pending_score_upload';

export const LeaderboardCache = {
    save(top5) {
        try {
            localStorage.setItem(LEADERBOARD_CACHE_KEY, JSON.stringify({
                data: Array.isArray(top5) ? top5 : [],
                savedAt: Date.now()
            }));
        } catch (e) {}
    },
    load(maxAgeMs = LEADERBOARD_CACHE_TTL) {
        try {
            const raw = localStorage.getItem(LEADERBOARD_CACHE_KEY);
            if (!raw) return null;
            const parsed = JSON.parse(raw);
            if (!parsed || !Array.isArray(parsed.data)) return null;
            if (maxAgeMs !== Infinity && Date.now() - parsed.savedAt > maxAgeMs) return null;
            return parsed.data;
        } catch (e) { return null; }
    },
    loadStale() {
        return this.load(Infinity);
    },
    invalidate() {
        try { localStorage.removeItem(LEADERBOARD_CACHE_KEY); } catch (e) {}
    },
    updateLocalScore(name, score, deviceId) {
        try {
            const current = this.loadStale() || [];
            const cleanName = String(name || '').trim().slice(0, 30) || 'Unknown';
            const cleanDevice = String(deviceId || '').slice(0, 64);
            const cleanScore = Math.max(0, Math.floor(Number(score) || 0));
            if (!cleanDevice) return current;

            const now = Date.now();
            const nk = nameKey(cleanName);
            const traits = { screen: '', dpr: '', devType: '' };
            try {
                if (typeof screen !== 'undefined') {
                    const w = Math.round(screen.width || 0);
                    const h = Math.round(screen.height || 0);
                    traits.screen = (w && h) ? `${Math.min(w, h)}x${Math.max(w, h)}` : '';
                }
                const rawDpr = (typeof window !== 'undefined' && window.devicePixelRatio) ? Number(window.devicePixelRatio) : 0;
                traits.dpr = rawDpr ? (Math.round(rawDpr * 100) / 100) : '';
            } catch (e) {}

            let found = false;
            const updated = current.map(e => {
                if (!e) return e;
                const ids = [e.device_id].concat(Array.isArray(e.deviceIds) ? e.deviceIds : []).filter(Boolean);
                const eNk = nameKey(e.name);
                const sameDevice = ids.indexOf(cleanDevice) !== -1;
                const sameName = !!nk && eNk === nk;

                if (sameDevice || sameName) {
                    found = true;
                    const prevScore = Number(e.score) || 0;
                    const newScore = Math.max(prevScore, cleanScore);
                    const newIds = Array.from(new Set(ids.concat(cleanDevice)));
                    return Object.assign({}, e, {
                        score: newScore,
                        name: (cleanScore >= prevScore) ? cleanName : e.name,
                        device_id: (cleanScore >= prevScore) ? cleanDevice : (e.device_id || cleanDevice),
                        deviceIds: newIds,
                        ts: now
                    });
                }
                return e;
            });

            if (!found) {
                updated.push({
                    id: cleanDevice,
                    name: cleanName,
                    score: cleanScore,
                    device_id: cleanDevice,
                    deviceIds: [cleanDevice],
                    ts: now,
                    screen: traits.screen,
                    dpr: traits.dpr,
                    devType: traits.devType
                });
            }

            updated.sort((a, b) => (Number(b.score) || 0) - (Number(a.score) || 0));
            const top5 = updated.slice(0, MAX_CLOUD_SCORES);
            this.save(top5);
            return top5;
        } catch (e) {
            return this.loadStale() || [];
        }
    }
};

export const PersonalRecord = {
    get() {
        return parseInt(localStorage.getItem('personal_best_score') || '0', 10);
    },
    update(newScore) {
        if (newScore > this.get()) {
            localStorage.setItem('personal_best_score', String(newScore));
            return true;
        }
        return false;
    },
    async syncToCloud(playerName, deviceId) {
        return Promise.resolve();
    }
};

// ── Pending score upload ──────────────────────────────
export function getPendingScoreUpload() {
    try {
        const raw = localStorage.getItem(PENDING_KEY);
        if (!raw) return null;
        const p = JSON.parse(raw);
        if (!p || !p.deviceId) return null;
        return p;
    } catch (e) { return null; }
}

function savePendingScoreUpload(pending) {
    try { localStorage.setItem(PENDING_KEY, JSON.stringify(pending)); } catch (e) {}
}

export function clearPendingScoreUpload() {
    try { localStorage.removeItem(PENDING_KEY); } catch (e) {}
}

export function queueScoreUpload(playerName, score, deviceId) {
    try {
        const cleanName = String(playerName || '').trim().slice(0, 30) || 'Unknown';
        const cleanDevice = String(deviceId || '').slice(0, 64);
        if (!cleanDevice) return false;

        const existing = getPendingScoreUpload();
        const personalBest = PersonalRecord.get();
        const highest = Math.max(
            Number(score) || 0,
            personalBest,
            existing ? (Number(existing.score) || 0) : 0
        );

        const pending = {
            name: cleanName,
            score: Math.max(0, Math.floor(highest)),
            deviceId: cleanDevice,
            ts: (existing && existing.ts) || Date.now(),
            updatedAt: Date.now(),
            attempts: (existing && existing.attempts) || 0
        };
        savePendingScoreUpload(pending);
        flushPendingScore().catch(() => {});
        return true;
    } catch (e) {
        return false;
    }
}

export async function flushPendingScore() {
    const pending = getPendingScoreUpload();
    if (!pending) return false;
    if (!cloudConfigured()) return false;
    if (typeof navigator !== 'undefined' && navigator.onLine === false) return false;

    try {
        const ok = await pushCloudScore(pending.name, pending.score, pending.deviceId);
        if (ok) {
            clearPendingScoreUpload();
            return true;
        }
    } catch (e) {}

    pending.attempts = (pending.attempts || 0) + 1;
    pending.lastAttempt = Date.now();
    savePendingScoreUpload(pending);
    return false;
}

export async function fetchTop5(forceCloud = false) {
    if (!forceCloud) {
        const cached = LeaderboardCache.load();
        if (cached !== null) {
            return { data: cached, fromCache: true, source: 'cache' };
        }
    }

    if (cloudConfigured()) {
        const cloudData = await fetchCloudTop5();
        if (cloudData !== null) {
            LeaderboardCache.save(cloudData);
            return { data: cloudData, fromCache: false, source: 'cloud' };
        }

        const stale = LeaderboardCache.loadStale();
        if (stale !== null) {
            return { data: stale, fromCache: true, source: 'stale-cache' };
        }

        return { data: [], fromCache: false, source: 'error' };
    }

    const stale = LeaderboardCache.loadStale();
    if (stale !== null) {
        return { data: stale, fromCache: true, source: 'stale-cache' };
    }

    return { data: [], fromCache: false, source: 'error' };
}

export async function sendScoreToServer(playerName, playerScore, deviceId) {
    let anySuccess = false;

    // 1) Formspree
    try {
        const formData = new FormData();
        formData.append('Type', 'Game_Score');
        formData.append('Player_Name', playerName);
        formData.append('Score', playerScore);
        formData.append('Device_ID', deviceId);
        formData.append('Timestamp', new Date().toLocaleString('ar-EG'));

        const queued = navigator.sendBeacon(FORMSPREE_URL, formData);
        if (queued) anySuccess = true;
    } catch (error) {
        console.error('❌ خطأ في إرسال Formspree:', error);
    }

    // 2) Cloud RTDB — نخزن الأعلى في pending ونحاول الإرسال
    try {
        const highest = Math.max(Number(playerScore) || 0, PersonalRecord.get());
        if (queueScoreUpload(playerName, highest, deviceId)) anySuccess = true;
    } catch (e) {
        console.warn('⚠️ فشل حفظ pending score:', e);
    }

    return anySuccess;
}

let _pendingRetrySetup = false;

export function setupPendingScoreAutoRetry() {
    if (_pendingRetrySetup || typeof window === 'undefined') return;
    _pendingRetrySetup = true;

    window.addEventListener('online', () => { flushPendingScore().catch(() => {}); });

    document.addEventListener('visibilitychange', () => {
        if (!document.hidden) flushPendingScore().catch(() => {});
    });

    setInterval(() => { flushPendingScore().catch(() => {}); }, 60000);
    setTimeout(() => { flushPendingScore().catch(() => {}); }, 3000);
}

if (typeof window !== 'undefined') {
    setupPendingScoreAutoRetry();
}