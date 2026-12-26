// ============================================
// mini-game.js - اللعبة المصغرة داخل شاشة التحميل
// ============================================

import { PersonalRecord, sendScoreToServer, fetchTop5 } from './leaderboard-core.js';
import {
    renderLeaderboard,
    renderLiveLeaderboard,
    renderLeaderboardError,
    loadLiveLeaderboard,
    refreshPersonalRecordUI
} from './leaderboard-ui.js';
import { getPlayerName, getDeviceId } from '../core/utils.js';

let _activeGameCleanup = null;

export function initializeMiniGame() {
    if (typeof _activeGameCleanup === 'function') {
        try { _activeGameCleanup(); } catch (e) {}
        _activeGameCleanup = null;
    }

    const gameContainer = document.getElementById('gameContainer');
    const runner = document.getElementById('runner');
    const heartsDisplay = document.getElementById('heartsDisplay');
    const scoreDisplay = document.getElementById('scoreDisplay');
    const gameOverlay = document.getElementById('gameOverlay');
    const finalScoreEl = document.getElementById('finalScore');
    const restartBtn = document.getElementById('restartBtn');
    const leftBtn = document.getElementById('leftBtn');
    const rightBtn = document.getElementById('rightBtn');
    const leaderboardList = document.getElementById('leaderboardList');
    const liveLeaderboardList = document.getElementById('liveLeaderboardList');
    const liveLeaderboardStatus = document.getElementById('liveLeaderboardStatus');

    if (!gameContainer || !runner) return;

    const lanes = [20, 50, 80];
    const START_HEARTS = 3;

    let runnerPosition = 0;
    let hearts = START_HEARTS;
    let score = 0;
    let gameActive = true;
    let fallSpeed = 1.5;
    let activeItems = [];
    let waveCounter = 0;
    let usedLanesInWave = [];
    let spawnInterval = 1800;
    let spawnerIntervalId = null;
    let rafId = null;
    let leaderboardIntervalId = null;

    const deviceId = getDeviceId();

    refreshPersonalRecordUI('personalRecordValue');
    if (heartsDisplay) heartsDisplay.textContent = hearts;
    if (scoreDisplay) scoreDisplay.textContent = score;

    function moveRunner(direction) {
        if (!gameActive) return;
        runnerPosition += direction;
        runnerPosition = Math.max(-1, Math.min(1, runnerPosition));
        runner.style.left = lanes[runnerPosition + 1] + '%';
    }

    const onLeftClick = () => moveRunner(1);
    const onRightClick = () => moveRunner(-1);

    if (leftBtn) leftBtn.addEventListener('click', onLeftClick);
    if (rightBtn) rightBtn.addEventListener('click', onRightClick);

    const onKeyDown = (e) => {
        if (e.key === 'ArrowLeft' || e.key === 'a') moveRunner(-1);
        if (e.key === 'ArrowRight' || e.key === 'd') moveRunner(1);
    };
    document.addEventListener('keydown', onKeyDown);

    function spawnWave() {
        if (!gameActive) return;
        waveCounter++;
        usedLanesInWave = [];
        const itemsInWave = 2;
        for (let i = 0; i < itemsInWave; i++) {
            setTimeout(() => { spawnItem(); }, i * 100);
        }
    }

    function spawnItem() {
        if (!gameActive) return;

        const rand = Math.random();
        let emoji, type;
        if (rand < 0.15) { emoji = '💊'; type = 'pill'; }
        else if (rand < 0.60) { emoji = '🦠'; type = 'bacteria'; }
        else { emoji = '👾'; type = 'virus'; }

        let availableLanes = [0, 1, 2].filter(lane => usedLanesInWave.indexOf(lane) === -1);
        if (availableLanes.length === 0) {
            availableLanes = [0, 1, 2];
            usedLanesInWave = [];
        }

        const laneIndex = availableLanes[Math.floor(Math.random() * availableLanes.length)];
        usedLanesInWave.push(laneIndex);

        const item = document.createElement('div');
        item.className = 'falling-item';
        item.textContent = emoji;
        item.dataset.type = type;
        item.dataset.lane = laneIndex;
        item.style.left = lanes[laneIndex] + '%';
        item.style.top = '0px';
        item.style.transform = 'translate3d(0,-40px,0)';

        gameContainer.appendChild(item);

        activeItems.push({
            element: item,
            y: -40,
            lane: laneIndex,
            type: type
        });
    }

    function updateGame() {
        if (!gameActive) return;
        const containerHeight = gameContainer.offsetHeight;

        for (let i = activeItems.length - 1; i >= 0; i--) {
            const itemData = activeItems[i];
            itemData.y += fallSpeed;
            itemData.element.style.transform = `translate3d(0,${itemData.y}px,0)`;

            if (itemData.y > containerHeight - 100 && itemData.y < containerHeight - 40) {
                const playerLane = runnerPosition + 1;
                if (itemData.lane === playerLane) {
                    if (itemData.type === 'pill') hearts++;
                    else hearts -= (itemData.type === 'virus' ? 2 : 1);

                    heartsDisplay.textContent = hearts;
                    itemData.element.remove();
                    activeItems.splice(i, 1);

                    if (hearts < 0) { endGame(); return; }
                    continue;
                }
            }

            if (itemData.y > containerHeight) {
                score++;
                scoreDisplay.textContent = score;
                itemData.element.remove();
                activeItems.splice(i, 1);
            }
        }

        rafId = requestAnimationFrame(updateGame);
    }

    async function endGame() {
        gameActive = false;
        if (rafId) { cancelAnimationFrame(rafId); rafId = null; }

        const playerName = getPlayerName();
        if (spawnerIntervalId) {
            clearInterval(spawnerIntervalId);
            spawnerIntervalId = null;
        }

        if (finalScoreEl) finalScoreEl.textContent = `النقاط النهائية: ${score}`;
        if (gameOverlay) gameOverlay.style.display = 'flex';

        const isNewRecord = PersonalRecord.update(score);
        refreshPersonalRecordUI('personalRecordValue');

        const recordMessage = document.getElementById('recordMessage');
        if (recordMessage) {
            if (isNewRecord) {
                recordMessage.innerHTML = '🎉 <strong style="color:#FFD700;font-size:20px">رقم قياسي جديد!</strong> 🎉';
                recordMessage.style.cssText = 'margin-top:15px;animation:pulse 1s infinite';
            } else {
                recordMessage.innerHTML = `<span style="color:#888">رقمك القياسي: <strong style="color:#fff">${PersonalRecord.get()} ⭐</strong></span>`;
                recordMessage.style.marginTop = '10px';
            }
        }

        try {
            if (isNewRecord) {
                await PersonalRecord.syncToCloud(playerName, deviceId);
            }
            await sendScoreToServer(playerName, score, deviceId);
        } catch (e) {
            console.warn('⚠️ فشل إرسال النتيجة:', e);
        }

        let top5 = [];
        let source = 'error';
        try {
            const res = await fetchTop5(true);
            top5 = (res && Array.isArray(res.data)) ? res.data : [];
            source = (res && res.source) || '';
        } catch (e) {
            console.warn('⚠️ فشل جلب لوحة الصدارة:', e);
        }

        if (leaderboardList) {
            renderLeaderboard(leaderboardList, top5, deviceId);
        }

        if (liveLeaderboardList) {
            if (source === 'error') {
                renderLeaderboardError(liveLeaderboardList, deviceId, liveLeaderboardStatus);
            } else {
                renderLiveLeaderboard(liveLeaderboardList, top5, deviceId, false, liveLeaderboardStatus, source);
            }
        }

        if (typeof window.trackGameScore === 'function') {
            window.trackGameScore(score);
        }
    }

    function restartGame() {
        if (rafId) { cancelAnimationFrame(rafId); rafId = null; }

        activeItems.forEach(item => item.element.remove());
        activeItems = [];
        usedLanesInWave = [];

        hearts = START_HEARTS;
        score = 0;
        runnerPosition = 0;
        fallSpeed = 1.5;
        waveCounter = 0;
        spawnInterval = 1800;
        gameActive = true;

        heartsDisplay.textContent = hearts;
        scoreDisplay.textContent = score;
        runner.style.left = lanes[1] + '%';
        if (gameOverlay) gameOverlay.style.display = 'none';

        if (spawnerIntervalId) clearInterval(spawnerIntervalId);
        startSpawning();
        rafId = requestAnimationFrame(updateGame);
    }

    const onRestartClick = () => restartGame();
    if (restartBtn) restartBtn.addEventListener('click', onRestartClick);

    function startSpawning() {
        if (spawnerIntervalId) clearInterval(spawnerIntervalId);
        spawnerIntervalId = setInterval(() => {
            if (gameActive) {
                spawnWave();

                if (waveCounter % 3 === 0) {
                    fallSpeed += 0.15;
                    if (spawnInterval > 800) {
                        spawnInterval -= 100;
                        clearInterval(spawnerIntervalId);
                        startSpawning();
                    }
                }
            }
        }, spawnInterval);
    }

    startSpawning();
    rafId = requestAnimationFrame(updateGame);

    if (liveLeaderboardList) {
        loadLiveLeaderboard(liveLeaderboardList, deviceId, liveLeaderboardStatus);
    }

    leaderboardIntervalId = setInterval(() => {
        if (!gameActive && liveLeaderboardList) {
            loadLiveLeaderboard(liveLeaderboardList, deviceId, liveLeaderboardStatus);
        }
    }, 30000);

    const cleanup = () => {
        gameActive = false;

        if (rafId) { cancelAnimationFrame(rafId); rafId = null; }
        if (spawnerIntervalId) { clearInterval(spawnerIntervalId); spawnerIntervalId = null; }
        if (leaderboardIntervalId) { clearInterval(leaderboardIntervalId); leaderboardIntervalId = null; }

        document.removeEventListener('keydown', onKeyDown);
        if (leftBtn) leftBtn.removeEventListener('click', onLeftClick);
        if (rightBtn) rightBtn.removeEventListener('click', onRightClick);
        if (restartBtn) restartBtn.removeEventListener('click', onRestartClick);

        activeItems.forEach(item => item.element.remove());
        activeItems = [];
        usedLanesInWave = [];

        if (_activeGameCleanup === cleanup) _activeGameCleanup = null;
        if (window.__stopMiniGame === cleanup) window.__stopMiniGame = null;
    };

    _activeGameCleanup = cleanup;
    window.__stopMiniGame = cleanup;

    return cleanup;
}