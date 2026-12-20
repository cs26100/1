// ============================================
// leaderboard-core.js
// ============================================

import { FORMSPREE_URL } from '../core/config.js';
import { getPlayerName, getDeviceId } from '../core/utils.js';

// ─── ثوابت ─────────────────────
export const LEADERBOARD_CACHE_KEY = 'leaderboard_top5_cache';
export const LEADERBOARD_CACHE_TTL = 5 * 60 * 1000; // 5 دقائق
export const MAX_CLOUD_SCORES = 5;

// ════════════════════════════
// 🏆 قائمة المتصدرين (تُعدَّل يدوياً)
// ════════════════════════════
// ملاحظة: القائمة دي يدوية (مش بتتجاب من السحابة). النتايج الجديدة بتتبعت
// لـ Formspree كـ beacon للمراجعة، وأدمن الموقع بيحدّث القائمة دي يدوياً.
const MANUAL_LEADERBOARD = [
    { name: "جورج رضا", score: 397 },
    { name: "محى", score: 0 },
    { name: "داود", score: 999 },
    { name: "عبدالرحمن", score: 0 },
    { name: "كيرو", score: 0 }
];

// ─── كائن إدارة الكاش المحلي ─────────────
export const LeaderboardCache = {
    save(top5) {
        try {
            localStorage.setItem(LEADERBOARD_CACHE_KEY, JSON.stringify({
                data: top5,
                savedAt: Date.now()
            }));
            console.log('💾 Top5 محفوظة في الكاش');
        } catch (e) {
            console.warn('⚠️ فشل حفظ الكاش:', e);
        }
    },
    load() {
        try {
            const raw = localStorage.getItem(LEADERBOARD_CACHE_KEY);
            if (!raw) return null;
            const { data, savedAt } = JSON.parse(raw);
            if (Date.now() - savedAt > LEADERBOARD_CACHE_TTL) {
                console.log('⏰ كاش منتهي الصلاحية');
                return null;
            }
            console.log('✅ كاش Top5 صالح');
            return data ?? null;
        } catch {
            return null;
        }
    },
    invalidate() {
        localStorage.removeItem(LEADERBOARD_CACHE_KEY);
        console.log('🗑️ تم إبطال كاش Top5');
    }
};

// ─── إدارة الرقم القياسي الشخصي ───────────
export const PersonalRecord = {
    get() {
        return parseInt(localStorage.getItem('personal_best_score') || '0', 10);
    },
    update(newScore) {
        if (newScore > this.get()) {
            localStorage.setItem('personal_best_score', String(newScore));
            console.log(`🏆 رقم قياسي جديد: ${newScore}`);
            return true;
        }
        return false;
    },
    async syncToCloud(playerName, deviceId) {
        return Promise.resolve();
    }
};

// ─── دوال جلب النتائج ────────────────
export async function fetchAllCloudScores() {
    // ⚠️ القائمة يدوية (مفيش جلب فعلي من السحابة)
    const scoresCopy = JSON.parse(JSON.stringify(MANUAL_LEADERBOARD));
    return scoresCopy.sort((a, b) => b.score - a.score);
}

export async function fetchTop5(forceCloud = false) {
    if (!forceCloud) {
        const cached = LeaderboardCache.load();
        if (cached && cached.length > 0) {
            return { data: cached, fromCache: true };
        }
    }
    
    const all = await fetchAllCloudScores();
    const top5 = all.slice(0, MAX_CLOUD_SCORES);
    
    if (top5.length) {
        LeaderboardCache.save(top5);
    }
    return { data: top5, fromCache: false };
}

export async function pruneCloudScores() {
    return Promise.resolve();
}

// ─── إرسال النتيجة الجديدة ──────────────
export async function sendScoreToServer(playerName, playerScore, deviceId) {
    try {
        const formData = new FormData();
        formData.append('Type', 'Game_Score');
        formData.append('Player_Name', playerName);
        formData.append('Score', playerScore);
        formData.append('Device_ID', deviceId);
        formData.append('Timestamp', new Date().toLocaleString('ar-EG'));
        
        // ✅ فحص نتيجة sendBeacon (بترجع false لو فشلت — مثلاً الحجم كبير)
        const queued = navigator.sendBeacon(FORMSPREE_URL, formData);
        if (!queued) {
            console.warn('⚠️ sendBeacon رجع false — النتيجة لم تُرسل');
            return false;
        }
        console.log('✅ تم إرسال النتيجة لـ Formspree (للمراجعة اليدوية)');
        return true;
    } catch (error) {
        console.error('❌ خطأ في الإرسال:', error);
        return false;
    }
}