import { WEEK_SPACING } from '../groups-data.js';
import { getMapForWeek } from './config.js';

const DEFAULT_SLOT_CLASS = 'o';

function isPlaceholder(href) {
  if (!href) return true;
  let h = String(href).trim();
  if (h === '#') return true;
  try { h = decodeURIComponent(h); } catch (e) {}
  h = h.split('#')[0].split('?')[0].replace(/^(\.?\/)+/, '').trim();
  return /(^|\/)x\.pdf$/i.test(h);
}

function getAttrs(item) {
  if (item == null) return { cls: DEFAULT_SLOT_CLASS, href: '' };

  if (typeof item === 'string') {
    // ✅ "o" و "x" = مساحات فارغة (placeholders)
    if (item === 'o' || item === 'O') {
      return { cls: 'o', href: '' };
    }
    if (item === 'x' || item === 'X') {
      return { cls: 'x', href: '' };
    }
    return { cls: item || DEFAULT_SLOT_CLASS, href: '' };
  }

  const cls = item.cls || DEFAULT_SLOT_CLASS;
  const href = isPlaceholder(item.href) ? '' : (item.href || '');
  return { cls, href };
}

function rect(x, y, w, h, cls, href) {
  const attr = href ? ` data-href="${href}"` : '';
  return `<rect x="${x}" y="${y}" width="${w}" height="${h}" class="${cls}"${attr}/>`;
}

function renderSlot(c, item) {
  if (Array.isArray(item)) {
    const n = item.length;
    if (n === 0) return rect(c.x, c.y, c.w, c.h, DEFAULT_SLOT_CLASS, '');
    return item.map((part, i) => {
      const { cls, href } = getAttrs(part);
      const h = c.h / n;
      const y = c.y + i * h;
      return rect(c.x, y, c.w, h, cls, href);
    }).join('');
  }
  const { cls, href } = getAttrs(item);
  return rect(c.x, c.y, c.w, c.h, cls, href);
}

export function generateGroupSVG(groupLetter, group) {
  if (!group || !Array.isArray(group.maps) || group.maps.length === 0) {
    console.warn(`⚠️ المجموعة ${groupLetter} مفيهاش maps`);
    return '';
  }

  const weekNums = Object.keys(group)
    .filter(k => /^\d+$/.test(k))
    .map(Number)
    .sort((a, b) => b - a);

  if (weekNums.length === 0) return '';

  const maxWeek = Math.max.apply(null, weekNums);
  const outerX = (maxWeek + 1) * WEEK_SPACING;
  let out = `<g transform="translate(${outerX},0)">`;

  for (const N of weekNums) {
    const map = getMapForWeek(group, N);
    if (!map) {
      console.warn(`⚠️ مفيش map للأسبوع ${N} في المجموعة ${groupLetter}`);
      continue;
    }

    out += `<g transform="translate(${-N * WEEK_SPACING},0)">`;
    out += `<image data-src="${map.image}" width="1024" height="2454"/>`;
    out += `<text x="512" y="2300" class="m">${N}</text>`;

    const week = group[N] || {};
    const template = map.template || {};

    for (const [dayName, dayTpl] of Object.entries(template)) {
      const dataSlots = week[dayName] || [];
      if (dataSlots.length === 0) continue;

      const coords = (dayTpl.wideSlots && dataSlots.length === dayTpl.wideSlots.length)
        ? dayTpl.wideSlots
        : dayTpl.slots;

      out += `<g transform="${dayTpl.transform}">`;
      dataSlots.forEach((cell, i) => {
        const c = coords[i];
        if (!c) return;
        out += renderSlot(c, cell);
      });
      out += `</g>`;
    }
    out += `</g>`;
  }
  out += `</g>`;
  return out;
}