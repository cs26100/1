// scripts/generate-thumbs.mjs
// يبني thumbs/<path>.webp لكل ملف PDF / فيديو / PPTX في الريبو
// يتشغل من GitHub Actions على push
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readdirSync, statSync, unlinkSync, rmSync } from 'node:fs';
import { dirname, join, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const THUMBS = join(ROOT, 'thumbs');
const TMP = join(ROOT, '.thumb-tmp');

// ✅ مجلدات نتجاهلها
const SKIP = new Set([
    '.git', '.github', 'node_modules', 'android', 'ios', 'www',
    'thumbs', 'scripts', 'image'
]);

const VIDEO = new Set(['mp4', 'webm']);
const SLIDES = new Set(['pptx', 'ppt']);
const PDF = new Set(['pdf']);

const THUMB_W = 400;
const THUMB_QUALITY = 72;

function ext(path) { return path.split('.').pop().toLowerCase(); }

function* walk(dir) {
    for (const name of readdirSync(dir)) {
        if (SKIP.has(name) || name.startsWith('.')) continue;
        const p = join(dir, name);
        const st = statSync(p);
        if (st.isDirectory()) yield* walk(p);
        else yield p;
    }
}

function outPathFor(file) {
    const rel = relative(ROOT, file).split(sep).join('/');
    return join(THUMBS, rel + '.webp');
}

function ensureDir(p) {
    mkdirSync(dirname(p), { recursive: true });
}

function run(cmd, args) {
    execFileSync(cmd, args, { stdio: ['ignore', 'pipe', 'pipe'] });
}

function makeThumbPdf(src, outPng) {
    // pdftoppm -singlefile → out.png مباشرة
    run('pdftoppm', ['-png', '-f', '1', '-l', '1', '-singlefile', '-r', '72', src, outPng.replace(/\.png$/, '')]);
}

function makeThumbVideo(src, outPng) {
    run('ffmpeg', ['-y', '-i', src, '-vframes', '1', '-vf', `scale=${THUMB_W}:-2`, outPng]);
}

function makeThumbSlides(src, outPng) {
    // PPTX → PDF → png
    const tmpPdf = join(TMP, 'slide-' + Date.now() + '.pdf');
    run('libreoffice', ['--headless', '--convert-to', 'pdf', '--outdir', TMP, src]);
    // libreoffice يحفظ بنفس الاسم في TMP
    const base = src.split('/').pop().replace(/\.[^.]+$/, '');
    const produced = join(TMP, base + '.pdf');
    const pdfPath = existsSync(produced) ? produced : tmpPdf;
    if (!existsSync(pdfPath)) throw new Error('libreoffice failed: ' + src);
    makeThumbPdf(pdfPath, outPng);
    try { unlinkSync(pdfPath); } catch {}
}

async function toWebp(pngPath, outWebp) {
    ensureDir(outWebp);
    await sharp(pngPath)
        .resize(THUMB_W, null, { withoutEnlargement: true, fit: 'inside' })
        .webp({ quality: THUMB_QUALITY })
        .toFile(outWebp);
}

async function main() {
    if (!existsSync(THUMBS)) mkdirSync(THUMBS, { recursive: true });
    if (!existsSync(TMP)) mkdirSync(TMP, { recursive: true });

    let done = 0, skipped = 0, failed = 0;

    for (const file of walk(ROOT)) {
        const e = ext(file);
        const isPdf = PDF.has(e);
        const isVideo = VIDEO.has(e);
        const isSlides = SLIDES.has(e);
        if (!isPdf && !isVideo && !isSlides) continue;

        const out = outPathFor(file);
        // skip لو thumb موجود وأحدث من الأصل
        if (existsSync(out)) {
            const srcMtime = statSync(file).mtimeMs;
            const thumbMtime = statSync(out).mtimeMs;
            if (thumbMtime >= srcMtime) { skipped++; continue; }
        }

        const tmpPng = join(TMP, 'thumb-' + Date.now() + '-' + Math.random().toString(36).slice(2) + '.png');
        try {
            if (isPdf) makeThumbPdf(file, tmpPng);
            else if (isVideo) makeThumbVideo(file, tmpPng);
            else if (isSlides) makeThumbSlides(file, tmpPng);

            if (!existsSync(tmpPng)) throw new Error('no png produced');
            await toWebp(tmpPng, out);
            done++;
            console.log('✅', relative(ROOT, file));
        } catch (err) {
            failed++;
            console.error('❌', relative(ROOT, file), '—', err.message);
        } finally {
            try { unlinkSync(tmpPng); } catch {}
        }
    }

    try { rmSync(TMP, { recursive: true, force: true }); } catch {}

    console.log(`\n📊 Done: ${done} | Skipped: ${skipped} | Failed: ${failed}`);
    if (failed > 0 && done === 0) process.exit(1);
}

main().catch(err => { console.error(err); process.exit(1); });