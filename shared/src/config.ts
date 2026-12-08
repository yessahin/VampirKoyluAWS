import { AVATAR_PACK } from './avatarPack';
import type { NightStepKind, Role, Settings, SoundId } from './types';

export const DEFAULT_SETTINGS: Settings = {
  vampireCount: 2,
  doctor: true,
  seer: true,
  jester: false,
  gunslinger: true,
  nightStepSec: 10,
  discussionSec: 180,
  voteSec: 20,
  revealOnDeath: true,
  tieRule: 'none',
  doctorSelfProtect: false,
  showVoteDetails: true,
  extendSec: 60,
  maxExtends: 3,
  sound: 'bell',
};

/** Faz süreleri (sn) — moderatör ayarı olmayanlar */
export const TIMING = {
  /** Oyun başında herkesin rolüne (basılı tutarak) bakma süresi */
  roleRevealSec: 10,
  introPerPlayerSec: 3.375,
  /** Gece başında "uyu" sesi ile ilk uyanış arası; her "uyu" sesinden sonraki uyanışa kadar da aynı */
  nightPrepSec: 4,
  nightGapSec: 4,
  morningSec: 7,
  voteResultSec: 7,
  /** İstemci saat farkı toleransı: tick bu kadar erken gelse de kabul edilir */
  tickToleranceMs: 400,
};

export const LIMITS = {
  minPlayers: 4,
  maxPlayers: 12,
  roomNameMax: 30,
  playerNameMax: 20,
};

export const ROLE_INFO: Record<Role, { name: string; team: 'village' | 'vampires' | 'jester'; desc: string }> = {
  vampire: {
    name: 'Vampir',
    team: 'vampires',
    desc: 'Geceleri diğer vampirlerle birlikte bir kurban seç. Gündüz köylü gibi davran. Vampir sayısı diğerlerine eşit olunca kazanırsınız.',
  },
  villager: {
    name: 'Köylü',
    team: 'village',
    desc: 'Gece uyursun. Gündüz tartış ve vampirleri asmak için oy ver.',
  },
  doctor: {
    name: 'Doktor',
    team: 'village',
    desc: 'Her gece bir kişiyi koru. Vampirler onu seçerse ölmez. Aynı kişiyi art arda iki gece koruyamazsın.',
  },
  seer: {
    name: 'Avcı',
    team: 'village',
    desc: 'Her gece birinin izini sür ve rolünü öğren. Bilgini dikkatli kullan.',
  },
  gunslinger: {
    name: 'Silahşör',
    team: 'village',
    desc: 'Köylülerin yanındasın. Oyun boyunca tek kurşunun var: gündüz (sabah, tartışma ya da oylamada) birini vurup hemen öldürebilirsin. Vurduğun an herkes senin silahşör olduğunu öğrenir. Gece uyursun.',
  },
  jester: {
    name: 'Soytarı',
    team: 'jester',
    desc: 'Tek amacın gündüz oylamasında asılmak. Asılırsan tek başına kazanırsın.',
  },
};

export const STEP_INFO: Record<NightStepKind, { name: string; verb: string }> = {
  vampire: { name: 'Vampirler', verb: 'Kurbanı seç' },
  doctor: { name: 'Doktor', verb: 'Korunacak kişiyi seç' },
  seer: { name: 'Avcı', verb: 'İzini süreceğin kişiyi seç' },
};

/** Doktor ve avcı tek kişi, karar vermesi kısa sürer: vampirlerden kısa adım */
export const SOLO_STEP_SEC = 8;
export function nightStepSecFor(kind: NightStepKind, s: Pick<Settings, 'nightStepSec'>): number {
  return kind === 'vampire' ? s.nightStepSec : Math.min(s.nightStepSec, SOLO_STEP_SEC);
}

export const SOUNDS: { id: SoundId; name: string }[] = [
  { id: 'bell', name: 'Çan' },
  { id: 'gong', name: 'Gong' },
  { id: 'owl', name: 'Baykuş' },
  { id: 'drum', name: 'Davul' },
  { id: 'chime', name: 'Zil' },
  { id: 'wolf', name: 'Kurt' },
  { id: 'horn', name: 'Boru' },
  { id: 'marimba', name: 'Marimba' },
];

export type AvatarKind = 'girl' | 'boy' | 'elder' | 'pirate' | 'robot' | 'alien' | 'cat' | 'bear' | 'monster' | 'royal';

/** 10 aile × 10 karakter = 100 özgün çizgi film tarzı karakter (çizimleri frontend/src/avatarArt.tsx) */
const AVATAR_FAMILIES: { kind: AvatarKind; names: string[] }[] = [
  { kind: 'girl', names: ['Pırıl', 'Lale', 'Zeze', 'Mina', 'Defne', 'Ceren', 'Nil', 'Ada', 'Duru', 'İpek'] },
  { kind: 'boy', names: ['Bıdık', 'Tosun', 'Çaça', 'Efe', 'Kuzey', 'Arda', 'Mert', 'Pamuk', 'Cemo', 'Fıstık'] },
  { kind: 'elder', names: ['Dede Rıza', 'Nine Saadet', 'Profesör', 'Bilge', 'Hoca', 'Usta', 'Dede Remzi', 'Nine Fadime', 'Doktor Zeki', 'Kaptan Nuri'] },
  { kind: 'pirate', names: ['Tekgöz', 'Kara Sakal', 'Kanca', 'Rüzgar', 'Fırtına', 'Mercan', 'Dalga', 'Pusula', 'Lodos', 'Mavi Korsan'] },
  { kind: 'robot', names: ['Bip', 'Vıtır', 'Çark', 'Civata', 'Pil', 'Robo', 'Zıt', 'Tık', 'Somun', 'Volt'] },
  { kind: 'alien', names: ['Zorp', 'Glip', 'Kuku', 'Mırk', 'Zib', 'Plop', 'Uzu', 'Nebula', 'Kozmo', 'Yıldız'] },
  { kind: 'cat', names: ['Minnoş', 'Tekir', 'Pati', 'Duman', 'Boncuk', 'Karamel', 'Zeytin', 'Paşa', 'Fındık', 'Mırnav'] },
  { kind: 'bear', names: ['Ayıcık', 'Bal', 'Pofuduk', 'Kakao', 'Tarçın', 'Kestane', 'Pelüş', 'Ponpon', 'Vanilya', 'Kurabiye'] },
  { kind: 'monster', names: ['Gulu', 'Böcük', 'Gargara', 'Zebercet', 'Morik', 'Cingöz', 'Hımbıl', 'Şapşik', 'Gogo', 'Tıkır'] },
  { kind: 'royal', names: ['Kral Tonton', 'Kraliçe Lila', 'Prens Can', 'Prenses Elmas', 'Şövalye Demir', 'Sultan Nur', 'Kont Fesleğen', 'Düşes Gül', 'Vezir Lokum', 'Büyücü Mavi'] },
];

export const AVATAR_BG = ['#fde68a', '#bfdbfe', '#bbf7d0', '#fbcfe8', '#ddd6fe', '#fed7aa', '#a5f3fc', '#fecaca', '#e9d5ff', '#d9f99d'];

export interface AvatarInfo {
  id: string;
  name: string;
  /** Çizim ailesi; fotoğraf paketinde 'photo' */
  kind: AvatarKind | 'photo';
  variant: number;
  color: string;
  /** Fotoğraf paketinde grup (alt klasör) adı */
  group?: string;
  /** Fotoğraf paketinde /avatars/ altındaki dosya */
  image?: string;
}

const DRAWN: AvatarInfo[] = AVATAR_FAMILIES.flatMap((f, fi) =>
  f.names.map((name, v) => ({
    id: `${f.kind}-${v}`,
    name,
    kind: f.kind,
    variant: v,
    color: AVATAR_BG[(v * 3 + fi) % AVATAR_BG.length],
  })),
);

/** avatars/ klasörüne fotoğraf konduysa (npm run avatars) onlar, yoksa çizili karakterler kullanılır */
export const AVATARS: AvatarInfo[] = AVATAR_PACK.length
  ? AVATAR_PACK.map((p, i) => ({ id: p.id, name: p.name, kind: 'photo', variant: i, color: '#3b3555', group: p.group, image: p.file }))
  : DRAWN;

export const AVATAR_IDS = AVATARS.map((a) => a.id);

export function suggestedVampires(playerCount: number): number {
  if (playerCount <= 6) return 1;
  if (playerCount <= 11) return 2;
  return 3;
}
