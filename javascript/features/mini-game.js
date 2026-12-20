// ============================================
// mini-game.js - اللعبة المصغرة داخل شاشة التحميل
// ============================================

import { PersonalRecord, sendScoreToServer, fetchTop5 } from './leaderboard-core.js';
import { renderLeaderboard, renderLiveLeaderboard, loadLiveLeaderboard, refreshPersonalRecordUI } from './leaderboard-ui.js';
import { getPlayerName, getDeviceId } from '../core/utils.js';

export function initializeMiniGame() {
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

    // ✅ 3 قلوب في البداية → اللعبة أقل قسوة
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

    const deviceId = getDeviceId();

    refreshPersonalRecordUI('personalRecordValue');
    if (heartsDisplay) heartsDisplay.textContent = hearts;
    if (scoreDisplay) scoreDisplay.textContent = score;

    // ===== دوال الحركة =====
    function moveRunner(direction) {
        if (!gameActive) return;
        runnerPosition += direction;
        runnerPosition = Math.max(-1, Math.min(1, runnerPosition));
        runner.style.left = lanes[runnerPosition + 1] + '%';
    }

    leftBtn?.addEventListener('click', () => moveRunner(1));
    rightBtn?.addEventListener('click', () => moveRunner(-1));

    // ✅ keydown listener مربوط بمرجع عشان نقدر نشيله لو احتجنا
    const onKeyDown = (e) => {
        if (e.key === 'ArrowLeft' || e.key === 'a') moveRunner(-1);
        if (e.key === 'ArrowRight' || e.key === 'd') moveRunner(1);
    };
    document.addEventListener('keydown', onKeyDown);

    // ===== دوال spawning =====
    function spawnWave() {
        if (!gameActive) return;
        waveCounter++;
        usedLanesInWave = [];
        const itemsInWave = 2;
        for (let i = 0; i < itemsInWave; i++) {
            setTimeout(() => {
                spawnItem();
            }, i * 100);
        }
    }

    function spawnItem() {
        const rand = Math.random();
        let emoji, type;

        if (rand < 0.15) {
            emoji = '💊';
            type = 'pill';
        } else if (rand < 0.60) {
            emoji = '🦠';
            type = 'bacteria';
        } else {
            emoji = '👾';
            type = 'virus';
        }

        let availableLanes = [0, 1, 2].filter(lane => !usedLanesInWave.includes(lane));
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

        gameContainer.appendChild(item);

        activeItems.push({
            element: item,
            y: -40,
            lane: laneIndex,
            type: type
        });
    }

    // ===== حلقة التحديث =====
    function updateGame() {
        if (!gameActive) return;

        for (let i = activeItems.length - 1; i >= 0; i--) {
            const itemData = activeItems[i];
            itemData.y += fallSpeed;
            itemData.element.style.top = itemData.y + 'px';

            const containerHeight = gameContainer.offsetHeight;

            if (itemData.y > containerHeight - 100 && itemData.y < containerHeight - 40) {
                const playerLane = runnerPosition + 1;
                if (itemData.lane === playerLane) {
                    if (itemData.type === 'pill') {
                        hearts++;
                    } else {
                        hearts -= (itemData.type === 'virus' ? 2 : 1);
                    }

                    heartsDisplay.textContent = hearts;
                    itemData.element.remove();
                    activeItems.splice(i, 1);

                    if (hearts < 0) {
                        endGame();
                        return;
                    }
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

        requestAnimationFrame(updateGame);
    }

    // ===== إنهاء اللعبة =====
    async function endGame() {
        gameActive = false;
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

        if (isNewRecord) {
            await PersonalRecord.syncToCloud(playerName, deviceId);
        }

        await sendScoreToServer(playerName, score, deviceId);

        const { data: top5 } = await fetchTop5(true);
        if (leaderboardList) {
            renderLeaderboard(leaderboardList, top5, deviceId);
        }

        if (liveLeaderboardList) {
            renderLiveLeaderboard(liveLeaderboardList, top5, deviceId, false, liveLeaderboardStatus);
        }

        if (typeof window.trackGameScore === 'function') {
            window.trackGameScore(score);
        }
    }

    // ===== إعادة التشغيل =====
    function restartGame() {
        activeItems.forEach(item => item.element.remove());
        activeItems = [];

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
        requestAnimationFrame(updateGame);
    }

    restartBtn?.addEventListener('click', restartGame);

    // ===== بدء دورة الحياة =====
    function startSpawning() {
        if (spawnerIntervalId) clearInterval(spawnerIntervalId);
        spawnerIntervalId = setInterval(() => {
            if (gameActive) {
                spawnWave();
                waveCounter++;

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
    requestAnimationFrame(updateGame);

    if (liveLeaderboardList) {
        loadLiveLeaderboard(liveLeaderboardList, deviceId, liveLeaderboardStatus);
    }

    setInterval(() => {
        if (!gameActive && liveLeaderboardList) {
            loadLiveLeaderboard(liveLeaderboardList, deviceId, liveLeaderboardStatus);
        }
    }, 30000);

    // ✅ إرجاع دالة cleanup (لو احتجت تستدعيها)
    return () => {
        if (spawnerIntervalId) clearInterval(spawnerIntervalId);
        document.removeEventListener('keydown', onKeyDown);
    };
}