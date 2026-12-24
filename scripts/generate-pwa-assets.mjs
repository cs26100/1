// scripts/generate-pwa-assets.mjs
// يبني أيقونات PWA + شاشات iOS splash من image/0.webp
// يتشغل مرة واحدة (أو كل ما image/0.webp يتغير)
import { existsSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const SRC = join(ROOT, 'image', '0.webp');
const ICONS_DIR = join(ROOT, 'icons');
const SPLASH_DIR = join(ROOT, 'splash');

if (!existsSync(SRC)) {
  console.error(`❌ مش لاقي ${SRC}`);
  process.exit(1);
}
mkdirSync(ICONS_DIR, { recursive: true });
mkdirSync(SPLASH_DIR, { recursive: true });

// ═══════════════════════════════════════════
// 1) الأيقونات
// ═══════════════════════════════════════════
const ICON_SIZES = [72, 96, 128, 144, 152, 167, 180, 192, 384, 512, 1024];
console.log('🎨 ببني الأيقونات...');
for (const size of ICON_SIZES) {
  await sharp(SRC)
    .resize(size, size, { fit: 'cover', position: 'center' })
    .png({ compressionLevel: 9 })
    .toFile(join(ICONS_DIR, `icon-${size}.png`));
  console.log(`  ✓ icon-${size}.png`);
}

// maskable — الصورة جوه 80% (الحد الآمن)، والباقي padding أسود
for (const size of [192, 512]) {
  const inner = Math.round(size * 0.8);
  const pad = Math.round((size - inner) / 2);
  await sharp(SRC)
    .resize(inner, inner, { fit: 'cover', position: 'center' })
    .extend({
      top: pad, bottom: size - inner - pad,
      left: pad, right: size - inner - pad,
      background: { r: 0, g: 0, b: 0, alpha: 1 }
    })
    .png({ compressionLevel: 9 })
    .toFile(join(ICONS_DIR, `icon-${size}-maskable.png`));
  console.log(`  ✓ icon-${size}-maskable.png`);
}

// ═══════════════════════════════════════════
// 2) iOS Splash screens
// ═══════════════════════════════════════════
// لكل جهاز: خلفية سوداء + اللوجو في المنتصف (30% من أصغر بُعد)
const SPLASH_SIZES = [
  [640, 1136,  'iPhone SE (1st)'],
  [750, 1334,  'iPhone SE2/SE3 + 6/7/8'],
  [1242, 2208, 'iPhone 6/7/8 Plus'],
  [1125, 2436, 'iPhone X/XS/11 Pro + 12/13 mini'],
  [828, 1792,  'iPhone XR / 11'],
  [1242, 2688, 'iPhone XS Max / 11 Pro Max'],
  [1284, 2778, 'iPhone 12/13 Pro Max + 14 Plus'],
  [1170, 2532, 'iPhone 12/13/14'],
  [1179, 2556, 'iPhone 14 Pro / 15 / 15 Pro'],
  [1290, 2796, 'iPhone 14 Pro Max / 15 Plus / 15 Pro Max'],
  [1536, 2048, 'iPad 9.7" / mini 5'],
  [1620, 2160, 'iPad 10.2"'],
  [1640, 2360, 'iPad Air 4/5'],
  [1668, 2388, 'iPad Pro 11"'],
  [2048, 2732, 'iPad Pro 12.9"']
];

console.log('🌅 ببني شاشات iOS splash...');
for (const [w, h, label] of SPLASH_SIZES) {
  const logoScale = Math.round(Math.min(w, h) * 0.30);
  const logoBuf = await sharp(SRC)
    .resize(logoScale, logoScale, { fit: 'contain', background: { r: 0, g: 0, b: 0, alpha: 0 } })
    .png().toBuffer();

  await sharp({
    create: { width: w, height: h, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 1 } }
  })
    .composite([{
      input: logoBuf,
      top: Math.round((h - logoScale) / 2),
      left: Math.round((w - logoScale) / 2)
    }])
    .png({ compressionLevel: 9 })
    .toFile(join(SPLASH_DIR, `splash-${w}x${h}.png`));
  console.log(`  ✓ splash-${w}x${h}.png (${label})`);
}

console.log('\n✅ خلصت — كل الأصول في icons/ و splash/');