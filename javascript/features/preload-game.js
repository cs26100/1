import { initPreload } from './preload.js';
import { initializeMiniGame } from './mini-game.js';
import { loadLiveLeaderboard, refreshPersonalRecordUI } from './leaderboard-ui.js';
import { PersonalRecord, flushPendingScore } from './leaderboard-core.js';
import { getPlayerName, getDeviceId } from '../core/utils.js';
import { fetchGlobalTree } from '../core/group-loader.js';
import { GROUP_DATA } from '../groups-data.js';

export function initPreloadSystem(options = {}) {
    const { gameOnly = false } = options;
    const preloadDone = localStorage.getItem('preload_done');
    const preloadScreen = document.getElementById('preload-screen');

    // ✅ محاولة إرسال أي سكور معلّق من قبل
    flushPendingScore().catch(() => {});

    if (gameOnly) {
        if (!preloadScreen) return;
        initPreload(null, { skipPrecache: true });
        initializeMiniGame();
        return;
    }

    if (!preloadDone && preloadScreen) {
        console.log('🔄 أول زيارة - تفعيل شاشة Preload مع اللعبة المصغرة');

        fetchGlobalTree().then(() => {
            console.log('⚡ تم تحميل شجرة الملفات مسبقاً في الخلفية');
        }).catch(() => {});

        try {
            var _groups = Object.keys(GROUP_DATA);
            var _firstGroup = _groups.length ? GROUP_DATA[_groups[0]] : null;
            if (_firstGroup && _firstGroup.maps && _firstGroup.maps[0] && _firstGroup.maps[0].image) {
                var firstImg = new Image();
                firstImg.src = _firstGroup.maps[0].image;
            }
        } catch (e) {}

        var woodImg = new Image();
        woodImg.src = 'image/wood.webp';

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