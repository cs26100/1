// ============================================
// leaderboard-core.js
// ============================================

import { FORMSPREE_URL } from '../core/config.js';
import { cloudConfigured, fetchCloudTop5, pushCloudScore } from './leaderboard-cloud.js';

export const LEADERBOARD_CACHE_KEY = 'leaderboard_top5_cache';
export const LEADERBOARD_CACHE_TTL = 5 * 60 * 1000;
export const MAX_CLOUD_SCORES = 5;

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

export async function fetchTop5(forceCloud = false) {
    // 1) كاش حديث (لو مش بنجبر السحابة)
    if (!forceCloud) {
        const cached = LeaderboardCache.load();
        if (cached !== null) {
            return { data: cached, fromCache: true, source: 'cache' };
        }
    }

    // 2) السحابة
    if (cloudConfigured()) {
        const cloudData = await fetchCloudTop5();
        if (cloudData !== null) {
            LeaderboardCache.save(cloudData);
            return { data: cloudData, fromCache: false, source: 'cloud' };
        }

        // فشل السحابة → نرجع لأي كاش قديم متاح
        const stale = LeaderboardCache.loadStale();
        if (stale !== null) {
            return { data: stale, fromCache: true, source: 'stale-cache' };
        }

        return { data: [], fromCache: false, source: 'error' };
    }

    // 3) لو السحابة مش مظبوطة → كاش قديم أو خطأ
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
        else console.warn('⚠️ sendBeacon رجع false — النتيجة لم تُرسل لـ Formspree');
    } catch (error) {
        console.error('❌ خطأ في إرسال Formspree:', error);
    }

    // 2) Cloud RTDB
    if (cloudConfigured()) {
        const ok = await pushCloudScore(playerName, playerScore, deviceId);
        if (ok) {
            anySuccess = true;
            LeaderboardCache.invalidate();
        }
    }

    return anySuccess;
}