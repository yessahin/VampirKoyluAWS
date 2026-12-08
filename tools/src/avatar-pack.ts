/**
 * Avatar paketi hazırlayıcı.
 *
 *   avatars/                      ← fotoğrafları buraya koy (jpg, jpeg, png, webp)
 *     Futbolcular/Kaptan.jpg      ← alt klasör = seçim ekranında grup başlığı
 *     Oyuncular/Ayşe Yıldız.png   ← dosya adı = karakter adı
 *     Arabalar/1 Şimşek.webp      ← baştaki sayı sadece sırayı belirler, adda görünmez
 *
 *   npm run avatars
 *
 * Her fotoğraf yüze odaklı kare kırpılır, 256x256 webp'ye küçültülür ve
 * frontend/public/avatars/ altına yazılır; liste shared/src/avatarPack.ts'e üretilir.
 * Klasör boşsa çizili 100 karakter kullanılır.
 */
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { basename, extname, join, resolve } from 'node:path';
import sharp from 'sharp';

const ROOT = resolve(import.meta.dirname, '../..');
const SRC = join(ROOT, 'avatars');
const OUT = join(ROOT, 'frontend/public/avatars');
const MANIFEST = join(ROOT, 'shared/src/avatarPack.ts');
const EXT = new Set(['.jpg', '.jpeg', '.png', '.webp', '.avif']);
const DEFAULT_GROUP = 'Karakterler';

interface Entry {
  id: string;
  name: string;
  group: string;
  file: string;
  src: string;
}

const tr: Record<string, string> = { ç: 'c', ğ: 'g', ı: 'i', ö: 'o', ş: 's', ü: 'u', â: 'a', î: 'i', û: 'u' };
const slug = (s: string) =>
  s
    .toLocaleLowerCase('tr')
    .replace(/[çğıöşüâîû]/g, (c) => tr[c])
    .normalize('NFKD')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 40) || 'avatar';

const cleanName = (file: string) =>
  basename(file, extname(file))
    .replace(/^\d+[\s._-]*/, '') // "1 Şimşek McQueen" → sıra numarası adda görünmez
    .replace(/[_]+/g, ' ')
    .replace(/\s*\(\d+\)$/, '') // "foto (2)" gibi kopya ekleri
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 24);

function collect(): Entry[] {
  mkdirSync(SRC, { recursive: true });
  const out: Entry[] = [];
  const used = new Set<string>();
  const add = (path: string, group: string) => {
    if (!EXT.has(extname(path).toLowerCase())) return;
    const name = cleanName(path);
    if (!name) return;
    let id = `p-${slug(name)}`;
    for (let i = 2; used.has(id); i++) id = `p-${slug(name)}-${i}`;
    used.add(id);
    out.push({ id, name, group, file: `${id}.webp`, src: path });
  };
  const byName = (a: string, b: string) => a.localeCompare(b, 'tr', { numeric: true });
  for (const e of readdirSync(SRC).sort(byName)) {
    const p = join(SRC, e);
    if (statSync(p).isDirectory()) {
      for (const f of readdirSync(p).sort(byName)) add(join(p, f), e.trim());
    } else add(p, DEFAULT_GROUP);
  }
  return out;
}

interface Focus {
  /** Kare kutunun merkezi, görsel genişliği/yüksekliğine oranla (0–1) */
  x: number;
  y: number;
  /** Kutunun kenarı, görselin kısa kenarına oranla */
  boyut: number;
}

const pct = (a: number[], p: number) => a[Math.min(a.length - 1, Math.max(0, Math.round((a.length - 1) * p)))];

/**
 * Düz arka planlı çizimde karakteri bulur ve tamamını, uygulamadaki yuvarlak avatar
 * çerçevesine sığacak en büyük boyda ortalar: arka plan rengini kenarlardan okur,
 * karakter piksellerini çevreleyen en küçük daireyi hesaplar. Arka plan düz değilse
 * (gerçek fotoğraf) null döner.
 */
async function fitCharacter(buf: Buffer): Promise<{ focus: Focus; bg: number[] } | null> {
  const { data, info } = await sharp(buf)
    .resize(240, 240, { fit: 'inside' })
    .removeAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });
  const w = info.width;
  const h = info.height;
  const px = (x: number, y: number) => [data[(y * w + x) * 3], data[(y * w + x) * 3 + 1], data[(y * w + x) * 3 + 2]];
  const border: number[][] = [];
  for (let x = 0; x < w; x++) border.push(px(x, 0), px(x, h - 1));
  for (let y = 0; y < h; y++) border.push(px(0, y), px(w - 1, y));
  const bg = [0, 1, 2].map((c) => pct(border.map((p) => p[c]).sort((a, b) => a - b), 0.5));
  const dist = (p: number[]) => Math.hypot(p[0] - bg[0], p[1] - bg[1], p[2] - bg[2]);
  if (border.filter((p) => dist(p) < 45).length < border.length * 0.5) return null;

  // Karakter pikselleri (tek tük gürültü pikseli sayılmasın diye 3x3 komşuluğun çoğu dolu olmalı)
  const on = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) on[y * w + x] = dist(px(x, y)) > 45 ? 1 : 0;
  const pts: [number, number][] = [];
  for (let y = 1; y < h - 1; y++)
    for (let x = 1; x < w - 1; x++) {
      if (!on[y * w + x]) continue;
      let n = 0;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) n += on[(y + dy) * w + x + dx];
      if (n >= 6) pts.push([x + 0.5, y + 0.5]);
    }
  if (pts.length < w * h * 0.01) return null;

  // Çevreleyen en küçük daire (Bădoiu–Clarkson yaklaşımı), sadece dış hat noktalarıyla
  const xs = pts.map((p) => p[0]).sort((a, b) => a - b);
  const ys = pts.map((p) => p[1]).sort((a, b) => a - b);
  let cx = (pct(xs, 0) + pct(xs, 1)) / 2;
  let cy = (pct(ys, 0) + pct(ys, 1)) / 2;
  for (let i = 1; i <= 300; i++) {
    let far = pts[0];
    let fd = -1;
    for (const p of pts) {
      const d = (p[0] - cx) ** 2 + (p[1] - cy) ** 2;
      if (d > fd) {
        fd = d;
        far = p;
      }
    }
    cx += (far[0] - cx) / (i + 1);
    cy += (far[1] - cy) / (i + 1);
  }
  let r = 0;
  for (const p of pts) r = Math.max(r, Math.hypot(p[0] - cx, p[1] - cy));
  const side = r * 2 * 1.06; // kenarda biraz boşluk
  return { focus: { x: cx / w, y: cy / h, boyut: side / Math.min(w, h) }, bg };
}

/** avatars/kirpma.json: { "Karakter Adı": { "x": 0.5, "y": 0.3, "boyut": 0.5 } } — elle düzeltme */
function loadOverrides(): Record<string, Partial<Focus>> {
  const f = join(SRC, 'kirpma.json');
  if (!existsSync(f)) return {};
  try {
    return JSON.parse(readFileSync(f, 'utf8'));
  } catch (err) {
    console.warn(`⚠ kirpma.json okunamadı: ${(err as Error).message}`);
    return {};
  }
}

/** Fotoğrafın kenarlarını saydamlaştırır: bulanık zemine yapıştırınca sınır çizgisi görünmesin */
async function featherEdges(buf: Buffer, W: number, H: number) {
  const f = Math.round(Math.min(W, H) * 0.08);
  const mask = await sharp(
    Buffer.from(`<svg width="${W}" height="${H}"><rect width="${W}" height="${H}" fill="black"/><rect x="${f}" y="${f}" width="${W - 2 * f}" height="${H - 2 * f}" fill="white"/></svg>`),
  )
    .blur(f / 2)
    .extractChannel(0)
    .toBuffer();
  return sharp(await sharp(buf).removeAlpha().toBuffer()).joinChannel(mask).png().toBuffer();
}

async function render(src: string, override: Partial<Focus> | undefined) {
  const buf = await sharp(src).rotate().toBuffer(); // telefon fotoğraflarındaki EXIF yönü
  const { width: W = 0, height: H = 0 } = await sharp(buf).metadata();
  const head = await fitCharacter(buf);
  if (!head && !override) {
    return sharp(buf).resize(256, 256, { fit: 'cover', position: sharp.strategy.attention });
  }
  const focus: Focus = { x: 0.5, y: 0.5, boyut: 1, ...head?.focus, ...override };
  const side = Math.max(16, Math.round(focus.boyut * Math.min(W, H)));
  const left = Math.round(focus.x * W - side / 2);
  const top = Math.round(focus.y * H - side / 2);
  // Kutu görselden taşarsa: düz arka planı o renkle, manzaralı fotoğrafı kendisinin bulanık kopyasıyla doldur
  const pad = side;
  const canvas = head
    ? await sharp(buf)
        .extend({ top: pad, bottom: pad, left: pad, right: pad, background: { r: head.bg[0], g: head.bg[1], b: head.bg[2] } })
        .toBuffer()
    : await sharp(await sharp(buf).resize(W + 2 * pad, H + 2 * pad, { fit: 'fill' }).blur(25).toBuffer())
        .composite([{ input: await featherEdges(buf, W, H), left: pad, top: pad }])
        .toBuffer();
  return sharp(canvas)
    .extract({ left: left + pad, top: top + pad, width: side, height: side })
    .resize(256, 256);
}

async function main() {
  const entries = collect();
  rmSync(OUT, { recursive: true, force: true });
  const ok: Entry[] = [];
  const overrides = loadOverrides();
  if (entries.length) {
    mkdirSync(OUT, { recursive: true });
    for (const e of entries) {
      try {
        const img = await render(e.src, overrides[e.name]);
        await img
          .webp({ quality: 78 })
          .toFile(join(OUT, e.file));
        ok.push(e);
      } catch (err) {
        console.warn(`⚠ Atlandı: ${e.src} (${(err as Error).message})`);
      }
    }
  }
  const list = ok.map(({ id, name, group, file }) => ({ id, name, group, file }));
  writeFileSync(
    MANIFEST,
    `// Bu dosya \`npm run avatars\` ile otomatik üretilir — elle düzenleme.\n` +
      `export const AVATAR_PACK: { id: string; name: string; group: string; file: string }[] = ${JSON.stringify(list, null, 2)};\n`,
  );
  if (!ok.length) {
    console.log('avatars/ klasöründe fotoğraf yok → çizili 100 karakter kullanılacak.');
    return;
  }
  const groups = [...new Set(ok.map((e) => e.group))];
  console.log(`✓ ${ok.length} avatar hazır (${groups.map((g) => `${g}: ${ok.filter((e) => e.group === g).length}`).join(', ')})`);
  if (ok.length < 60) console.log(`⚠ ${ok.length} avatar az olabilir: 50 kişilik etkinlikte herkes farklı karakter alır, en az 60 önerilir.`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
