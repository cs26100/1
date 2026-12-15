// ============================================
// preload-game.js - نقطة الدخول لنظام التحميل واللعبة
// ============================================

import { initPreload } from './preload.js';
import { initializeMiniGame } from './mini-game.js';
import { loadLiveLeaderboard, refreshPersonalRecordUI } from './leaderboard-ui.js';
import { PersonalRecord } from './leaderboard-core.js';
import { getPlayerName, getDeviceId } from '../core/utils.js';
import { fetchGlobalTree } from '../core/group-loader.js';
import { GROUP_DATA } from '../groups-data.js';   // ⬅️ جديد

export function initPreloadSystem() {
    const preloadDone = localStorage.getItem('preload_done');
    const preloadScreen = document.getElementById('preload-screen');

    if (!preloadDone && preloadScreen) {
        console.log('🔄 أول زيارة - تفعيل شاشة Preload مع اللعبة المصغرة');

        // ✅ 1. تحميل شجرة الملفات في الخلفية
        fetchGlobalTree().then(() => {
            console.log('⚡ تم تحميل شجرة الملفات مسبقاً في الخلفية');
        }).catch(() => {});

        // ✅ 2. preload كل صور الخرائط من GROUP_DATA (بدل 01.webp الثابت)
        const groups = ['A', 'B', 'C', 'D', 'E', 'F'];
        groups.forEach(g => {
            const group = GROUP_DATA[g];
            if (!group || !Array.isArray(group.maps)) return;
            group.maps.forEach(m => {
                if (m.image) {
                    const img = new Image();
                    img.src = m.image;
                }
            });
        });

        // ✅ 3. تحميل صورة الخشب الأساسية
        const woodImg = new Image();
        woodImg.src = 'image/wood.webp';

        // 4. بدء اللعبة
        initializeMiniGame();
        initPreload();
    } else {
        console.log('✅ زيارة سابقة - تخطي Preload');
        if (preloadScreen) preloadScreen.classList.add('hidden');

        const deviceId = getDeviceId();
        const liveList = document.getElementById('liveLeaderboardList');
        const liveStatus = document.getElementById('liveLeaderboardStatus');
        if (liveList) loadLiveLeaderboard(liveList, deviceId, liveStatus);
        
        refreshPersonalRecordUI('personalRecordValue');
        const playerName = getPlayerName();
        PersonalRecord.syncToCloud(playerName, deviceId).catch(console.warn);
    }
}