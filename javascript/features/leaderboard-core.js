// ============================================
// leaderboard-core.js
// ============================================

import { FORMSPREE_URL } from '../core/config.js';
import { getPlayerName, getDeviceId } from '../core/utils.js';
import { cloudConfigured, fetchCloudTop5, pushCloudScore } from './leaderboard-cloud.js';

export const LEADERBOARD_CACHE_KEY = 'leaderboard_top5_cache';
export const LEADERBOARD_CACHE_TTL = 5 * 60 * 1000;
export const MAX_CLOUD_SCORES = 5;

// Fallback manual leaderboard — يُستخدم لما لا يوجد cloud
const MANUAL_LEADERBOARD = [
    { name: "جورج رضا", score: 397 },
    { name: "محى", score: 49 },
    { name: "محى", score: 0 },
    { name: "داود", score: 0 },
    { name: "عبدالرحمن", score: 0 },
    { name: "كيرو", score: 0 }
];

export const LeaderboardCache = {
    save(top5) {
        try {
            localStorage.setItem(LEADERBOARD_CACHE_KEY, JSON.stringify({
                data: top5,
                savedAt: Date.now()
            }));
        } catch (e) {}
    },
    load() {
        try {
            const raw = localStorage.getItem(LEADERBOARD_CACHE_KEY);
            if (!raw) return null;
            const parsed = JSON.parse(raw);
            if (Date.now() - parsed.savedAt > LEADERBOARD_CACHE_TTL) return null;
            return (parsed.data === undefined || parsed.data === null) ? null : parsed.data;
        } catch (e) { return null; }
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

export async function fetchAllCloudScores() {
    const scoresCopy = JSON.parse(JSON.stringify(MANUAL_LEADERBOARD));
    return scoresCopy.sort((a, b) => b.score - a.score);
}

export async function fetchTop5(forceCloud = false) {
    // 1) Cache (if not forcing)
    if (!forceCloud) {
        const cached = LeaderboardCache.load();
        if (cached && cached.length > 0) {
            return { data: cached, fromCache: true, source: 'cache' };
        }
    }

    // 2) Cloud (if configured)
    if (cloudConfigured()) {
        const cloudData = await fetchCloudTop5();
        if (cloudData !== null) {
            // نجحت (حتى لو فاضي = لسه مفيش نتائج)
            LeaderboardCache.save(cloudData);
            return { data: cloudData, fromCache: false, source: 'cloud' };
        }
        // cloudData === null = فشل → يقع للمانوَال
    }

    // 3) Manual fallback
    const all = await fetchAllCloudScores();
    const top5 = all.slice(0, MAX_CLOUD_SCORES);
    if (top5.length) LeaderboardCache.save(top5);
    return { data: top5, fromCache: false, source: 'manual' };
}

export async function pruneCloudScores() {
    return Promise.resolve();
}

export async function sendScoreToServer(playerName, playerScore, deviceId) {
    let anySuccess = false;

    // 1) Formspree (audit trail — دايمًا)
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

    // 2) Cloud RTDB (لو مُفعّل)
    if (cloudConfigured()) {
        const ok = await pushCloudScore(playerName, playerScore, deviceId);
        if (ok) {
            anySuccess = true;
            LeaderboardCache.invalidate();   // نجبر fetchTop5 الجاي يجيب من السحابة
        }
    }

    return anySuccess;
}