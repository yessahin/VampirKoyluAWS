/**
 * Avatar paketi hazırlayıcı.
 *
 *   avatars/                      ← fotoğrafları buraya koy (jpg, jpeg, png, webp)
 *     Futbolcular/Kaptan.jpg      ← alt klasör = seçim ekranında grup başlığı
 *     Oyuncular/Ayşe Yıldız.png   ← dosya adı = karakter adı
 *
 *   npm run avatars
 *
 * Her fotoğraf yüze odaklı kare kırpılır, 256x256 webp'ye küçültülür ve
 * frontend/public/avatars/ altına yazılır; liste shared/src/avatarPack.ts'e üretilir.
 * Klasör boşsa çizili 100 karakter kullanılır.
 */
import { mkdirSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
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
  for (const e of readdirSync(SRC).sort((a, b) => a.localeCompare(b, 'tr'))) {
    const p = join(SRC, e);
    if (statSync(p).isDirectory()) {
      for (const f of readdirSync(p).sort((a, b) => a.localeCompare(b, 'tr'))) add(join(p, f), e.trim());
    } else add(p, DEFAULT_GROUP);
  }
  return out;
}

async function main() {
  const entries = collect();
  rmSync(OUT, { recursive: true, force: true });
  const ok: Entry[] = [];
  if (entries.length) {
    mkdirSync(OUT, { recursive: true });
    for (const e of entries) {
      try {
        await sharp(e.src)
          .rotate() // telefon fotoğraflarındaki EXIF yönü
          .resize(256, 256, { fit: 'cover', position: sharp.strategy.attention })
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
