// ============================================
// leaderboard-ui.js - دوال عرض القوائم وتحديث الواجهة
// ============================================

import { fetchTop5, LeaderboardCache, PersonalRecord } from './leaderboard-core.js';
import { escapeHTML } from '../core/utils.js';

function isCurrentEntry(e, currentDeviceId) {
    if (!e || !currentDeviceId) return false;
    if (e.device_id === currentDeviceId) return true;
    return Array.isArray(e.deviceIds) && e.deviceIds.indexOf(currentDeviceId) !== -1;
}

export function renderLeaderboard(listEl, top5, currentDeviceId) {
    if (!listEl) return;
    if (!top5.length) {
        listEl.innerHTML = `<li class="leaderboard-item">
            <span class="leaderboard-rank">-</span>
            <span class="leaderboard-name">لا توجد نتائج بعد</span>
            <span class="leaderboard-score">-</span>
        </li>`;
        return;
    }
    const _medals = ['🥇', '🥈', '🥉'];
    listEl.innerHTML = top5.map((e, i) => {
        const medal = (_medals[i] !== undefined) ? _medals[i] : '';
        const topClass = i < 3 ? `top${i + 1}` : '';
        const cur = isCurrentEntry(e, currentDeviceId) ? 'current-player' : '';
        return `<li class="leaderboard-item ${topClass} ${cur}">
            <span class="leaderboard-rank">${medal} #${i + 1}</span>
            <span class="leaderboard-name">${escapeHTML(e.name)}</span>
            <span class="leaderboard-score">${escapeHTML(e.score)} ⭐</span>
        </li>`;
    }).join('');
}

export function renderLiveLeaderboard(listEl, top5, currentDeviceId, fromCache = false, statusEl = null, source = '') {
    if (!listEl) return;

    if (!top5.length) {
        listEl.innerHTML = `<li class="live-lb-empty">لا توجد نتائج بعد 🎮</li>`;
        if (statusEl) {
            statusEl.textContent = 'فارغ';
            statusEl.className = 'live-lb-status';
        }
        return;
    }

    const EMOJIS = ['🥇', '🥈', '🥉', '#4', '#5'];
    listEl.innerHTML = top5.map((e, i) => {
        const rankClass = i < 3 ? `lb-rank-${i + 1}` : '';
        const cur = isCurrentEntry(e, currentDeviceId) ? 'lb-current' : '';
        return `<li class="live-lb-item ${rankClass} ${cur}" style="animation-delay:${i * 60}ms">
            <span class="live-lb-rank">${EMOJIS[i]}</span>
            <span class="live-lb-name">${escapeHTML(e.name)}</span>
            <span class="live-lb-score">${escapeHTML(e.score)} ⭐</span>
        </li>`;
    }).join('');

    if (statusEl) {
        if (source === 'stale-cache') {
            statusEl.textContent = '📦 كاش قديم (أوفلاين)';
            statusEl.className = 'live-lb-status loaded';
        } else if (source === 'cloud') {
            statusEl.textContent = '☁️ سحابة';
            statusEl.className = 'live-lb-status loaded';
        } else {
            statusEl.textContent = fromCache ? '📦 من الكاش' : '☁️ مُحدَّثة';
            statusEl.className = 'live-lb-status loaded';
        }
    }
}

export function renderLeaderboardError(listEl, currentDeviceId, statusEl) {
    if (statusEl) {
        statusEl.innerHTML = '⚠️ تعذر التحديث <button type="button" class="lb-retry-btn" title="إعادة المحاولة" aria-label="إعادة المحاولة">🔄</button>';
        statusEl.className = 'live-lb-status error';

        const btn = statusEl.querySelector('.lb-retry-btn');
        if (btn) {
            btn.addEventListener('click', (e) => {
                e.stopPropagation();
                if (btn.disabled) return;
                btn.disabled = true;
                btn.textContent = '⏳';
                loadLiveLeaderboard(listEl, currentDeviceId, statusEl, { forceCloud: true }).catch(() => {});
            });
        }
    }

    if (listEl) {
        listEl.innerHTML = `<li class="live-lb-empty">
            تعذر تحميل لوحة الصدارة
            <button type="button" class="lb-retry-btn lb-retry-inline">إعادة المحاولة</button>
        </li>`;
        const inlineBtn = listEl.querySelector('.lb-retry-inline');
        if (inlineBtn) {
            inlineBtn.addEventListener('click', (e) => {
                e.stopPropagation();
                if (inlineBtn.disabled) return;
                inlineBtn.disabled = true;
                inlineBtn.textContent = '⏳ جاري...';
                loadLiveLeaderboard(listEl, currentDeviceId, statusEl, { forceCloud: true }).catch(() => {});
            });
        }
    }
}

export async function loadLiveLeaderboard(listEl, currentDeviceId, statusEl = null, options = {}) {
    const { forceCloud = false } = options;

    if (!forceCloud) {
        const cached = LeaderboardCache.load();
        if (cached !== null) {
            renderLiveLeaderboard(listEl, cached, currentDeviceId, true, statusEl, 'cache');
        } else if (statusEl) {
            statusEl.textContent = '⏳ جاري التحميل...';
            statusEl.className = 'live-lb-status';
        }
    } else if (statusEl) {
        statusEl.textContent = '⏳ جاري إعادة المحاولة...';
        statusEl.className = 'live-lb-status';
    }

    try {
        const result = await fetchTop5(forceCloud);
        const data = result && Array.isArray(result.data) ? result.data : [];
        const fromCache = !!(result && result.fromCache);
        const source = (result && result.source) || '';

        if (source === 'error') {
            renderLeaderboardError(listEl, currentDeviceId, statusEl);
            return;
        }

        renderLiveLeaderboard(listEl, data, currentDeviceId, fromCache, statusEl, source);
    } catch (e) {
        renderLeaderboardError(listEl, currentDeviceId, statusEl);
    }
}

export function refreshPersonalRecordUI(elementId = 'personalRecordValue') {
    const el = document.getElementById(elementId);
    if (el) el.textContent = PersonalRecord.get();
}