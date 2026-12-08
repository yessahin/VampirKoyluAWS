import { AVATAR_IDS, DEFAULT_SETTINGS, LIMITS, SOUNDS, TIMING, nightStepSecFor } from './config';
import type { NightStepKind, Role, Room, Seat, Settings, Winner } from './types';

/** Oyuncu komutları (pid = komutu gönderen oyuncu) */
export type PlayerCmd =
  | { t: 'requestJoin'; pid: string; name: string; avatar: string }
  | { t: 'leave'; pid: string }
  | { t: 'nightPick'; pid: string; target: string }
  | { t: 'discuss'; pid: string; choice: 'end' | 'extend' | null }
  | { t: 'vote'; pid: string; target: string }
  | { t: 'unvote'; pid: string }
  /** Silahşör gündüz birini vurur (oyun başına bir kez) */
  | { t: 'shoot'; pid: string; target: string }
  /** Bitmiş oyundan sonra yeni oyuna hazırım (oy birliğiyle başlar) */
  | { t: 'ready'; pid: string; ready: boolean };

/** Moderatör komutları (by = moderatörün adı) */
export type ModCmd =
  | { t: 'approve'; by: string; pid: string }
  | { t: 'reject'; by: string; pid: string }
  | { t: 'kick'; by: string; pid: string }
  | { t: 'settings'; by: string; settings: Partial<Settings> }
  | { t: 'start'; by: string }
  | { t: 'advance'; by: string }
  | { t: 'extend'; by: string; sec: number }
  | { t: 'reset'; by: string };

export type Cmd = PlayerCmd | ModCmd | { t: 'tick' };

export interface Ctx {
  now: number;
  rand: () => number;
}

export class GameError extends Error {}

const fail = (msg: string): never => {
  throw new GameError(msg);
};

// ---------------------------------------------------------------- yardımcılar

export function createRoom(id: string, name: string, createdBy: string, now: number, sound?: Settings['sound']): Room {
  return {
    id,
    name: name.trim().slice(0, LIMITS.roomNameMax) || 'Masa',
    createdAt: now,
    createdBy,
    settings: { ...DEFAULT_SETTINGS, sound: sound ?? DEFAULT_SETTINGS.sound },
    players: [],
    pending: [],
    phase: 'lobby',
    phaseNo: 0,
    phaseStartedAt: now,
    phaseEndsAt: null,
    day: 0,
    gameNo: 0,
    night: null,
    lastProtected: null,
    seerLog: [],
    morning: null,
    discussion: null,
    vote: null,
    voteResult: null,
    winner: null,
    winners: [],
    lastModAction: null,
    version: 0,
  };
}

export const seatOf = (r: Room, id: string): Seat | undefined => r.players.find((p) => p.id === id);
export const alivePlayers = (r: Room): Seat[] => r.players.filter((p) => p.alive);
const inGame = (r: Room) => r.phase !== 'lobby' && r.phase !== 'ended';

function mustAlive(r: Room, id: string): Seat {
  const s = seatOf(r, id);
  if (!s) fail('Bu masada oyuncu değilsin.');
  if (!s!.alive) fail('Ölüler oyuna katılamaz.');
  return s!;
}

function setPhase(r: Room, phase: Room['phase'], durationSec: number | null, now: number) {
  r.phase = phase;
  r.phaseNo += 1;
  r.phaseStartedAt = now;
  r.phaseEndsAt = durationSec == null ? null : now + durationSec * 1000;
}

function shuffle<T>(arr: T[], rand: () => number): T[] {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

const clamp = (v: unknown, min: number, max: number, def: number): number => {
  const n = typeof v === 'number' && Number.isFinite(v) ? Math.round(v) : def;
  return Math.min(max, Math.max(min, n));
};

export function sanitizeSettings(base: Settings, patch: Partial<Settings>): Settings {
  const m = { ...base, ...patch };
  return {
    vampireCount: clamp(m.vampireCount, 1, 4, base.vampireCount),
    doctor: !!m.doctor,
    seer: !!m.seer,
    jester: !!m.jester,
    gunslinger: !!m.gunslinger,
    nightStepSec: clamp(m.nightStepSec, 10, 90, base.nightStepSec),
    discussionSec: clamp(m.discussionSec, 30, 900, base.discussionSec),
    voteSec: clamp(m.voteSec, 10, 180, base.voteSec),
    revealOnDeath: !!m.revealOnDeath,
    tieRule: m.tieRule === 'revote' ? 'revote' : 'none',
    doctorSelfProtect: !!m.doctorSelfProtect,
    showVoteDetails: !!m.showVoteDetails,
    extendSec: clamp(m.extendSec, 15, 300, base.extendSec),
    maxExtends: clamp(m.maxExtends, 0, 10, base.maxExtends),
    sound: SOUNDS.some((s) => s.id === m.sound) ? m.sound : base.sound,
  };
}

/** Oyunu başlatmaya engel durumları döner (boş = başlatılabilir) */
export function startProblems(r: Room): string[] {
  const n = r.players.length;
  const s = r.settings;
  const out: string[] = [];
  if (n < LIMITS.minPlayers) out.push(`En az ${LIMITS.minPlayers} oyuncu gerekli (şu an ${n}).`);
  const noAvatar = r.players.filter((p) => !p.avatar).length;
  if (noAvatar > 0) out.push(`${noAvatar} kişi avatar seçmedi.`);
  const specials = s.vampireCount + (s.doctor ? 1 : 0) + (s.seer ? 1 : 0) + (s.jester ? 1 : 0) + (s.gunslinger ? 1 : 0);
  if (specials > n) out.push(`Seçilen roller (${specials}) oyuncu sayısından fazla.`);
  if (s.vampireCount >= n - s.vampireCount) out.push('Vampir sayısı diğerlerinden az olmalı.');
  if (r.pending.length > 0) out.push(`${r.pending.length} kişi onay bekliyor.`);
  return out;
}

export function buildDeck(n: number, s: Settings): Role[] {
  const deck: Role[] = [];
  for (let i = 0; i < s.vampireCount; i++) deck.push('vampire');
  if (s.doctor) deck.push('doctor');
  if (s.seer) deck.push('seer');
  if (s.jester) deck.push('jester');
  if (s.gunslinger) deck.push('gunslinger');
  while (deck.length < n) deck.push('villager');
  return deck;
}

export function checkWinner(r: Room): Winner | null {
  const alive = alivePlayers(r);
  const v = alive.filter((p) => p.role === 'vampire').length;
  const o = alive.length - v;
  if (v === 0) return 'village';
  if (v >= o) return 'vampires';
  return null;
}

/** Bu gece hangi adımlar olacak. Ölen rolün adımı yalnızca rolü açıklandıysa atlanır. */
export function nightOrder(r: Room): NightStepKind[] {
  const kinds: NightStepKind[] = ['vampire'];
  if (r.settings.doctor) kinds.push('doctor');
  if (r.settings.seer) kinds.push('seer');
  return kinds.filter((k) => r.players.some((p) => p.role === k && (p.alive || !p.revealed)));
}

function resetGameFields(r: Room) {
  r.day = 0;
  r.night = null;
  r.lastProtected = null;
  r.seerLog = [];
  r.shots = [];
  r.morning = null;
  r.discussion = null;
  r.vote = null;
  r.voteResult = null;
  r.winner = null;
  r.winners = [];
  for (const p of r.players) {
    p.alive = true;
    p.removed = false;
    p.role = null;
    p.revealed = false;
  }
}

// ---------------------------------------------------------------- faz geçişleri

function startGame(r: Room, ctx: Ctx) {
  resetGameFields(r);
  r.ready = [];
  r.gameNo += 1;
  const deck = shuffle(buildDeck(r.players.length, r.settings), ctx.rand);
  r.players.forEach((p, i) => (p.role = deck[i]));
  setPhase(r, 'roles', TIMING.roleRevealSec, ctx.now);
}

function startNight(r: Room, ctx: Ctx) {
  r.day += 1;
  r.morning = null;
  r.discussion = null;
  r.vote = null;
  r.voteResult = null;
  const order = nightOrder(r);
  // Uyu → (4 sn) → vampirler uyanır (10 sn) → uyu → (4 sn) → doktor (8 sn) → uyu → (4 sn) → avcı (8 sn) → uyu → (4 sn) → sabah
  const stepStarts: number[] = [];
  const stepEnds: number[] = [];
  let t = ctx.now + TIMING.nightPrepSec * 1000;
  for (const kind of order) {
    stepStarts.push(t);
    t += nightStepSecFor(kind, r.settings) * 1000;
    stepEnds.push(t);
    t += TIMING.nightGapSec * 1000;
  }
  r.night = {
    order,
    stepIndex: -1,
    awake: false,
    startedAt: ctx.now,
    stepStarts,
    stepEnds,
    endsAt: t,
    vampirePicks: {},
    doctorTarget: null,
    seerTarget: null,
  };
  setPhase(r, 'night', null, ctx.now);
  r.phaseEndsAt = stepStarts[0] ?? t;
}

/** Gecenin bir sonraki anı: hazırlık → adım uyanır → adım uyur → sonraki adım ... → sabah */
function nextNightStep(r: Room, ctx: Ctx, forced: boolean) {
  const n = r.night!;
  const k = n.stepIndex;
  const awakeNext = !n.awake;
  // Sıradaki planlı an: uyuyorsak sonraki uyanış (ya da sabah), uyanıksak bu adımın bitişi
  const plannedAt = n.awake ? n.stepEnds[k] : k + 1 < n.order.length ? n.stepStarts[k + 1] : n.endsAt;
  if (forced) {
    // Moderatör erken geçirdi: kalan planı şimdiye kaydır
    const delta = ctx.now - plannedAt;
    for (let j = 0; j < n.order.length; j++) {
      if (n.stepStarts[j] >= plannedAt) n.stepStarts[j] += delta;
      if (n.stepEnds[j] >= plannedAt) n.stepEnds[j] += delta;
    }
    n.endsAt += delta;
  }
  if (!n.awake && k + 1 >= n.order.length) return resolveNight(r, ctx);
  if (awakeNext) n.stepIndex = k + 1;
  n.awake = awakeNext;
  r.phaseNo += 1;
  r.phaseStartedAt = ctx.now;
  const i = n.stepIndex;
  r.phaseEndsAt = n.awake ? n.stepEnds[i] : i + 1 < n.order.length ? n.stepStarts[i + 1] : n.endsAt;
}

function resolveNight(r: Room, ctx: Ctx) {
  const n = r.night!;
  const tally = new Map<string, number>();
  for (const [vid, target] of Object.entries(n.vampirePicks)) {
    const v = seatOf(r, vid);
    const t = seatOf(r, target);
    if (!v?.alive || !t?.alive) continue;
    tally.set(target, (tally.get(target) ?? 0) + 1);
  }
  let victim: string | null = null;
  if (tally.size > 0) {
    const max = Math.max(...tally.values());
    const top = [...tally.entries()].filter(([, c]) => c === max).map(([id]) => id);
    victim = top.length === 1 ? top[0] : top[Math.floor(ctx.rand() * top.length)];
  }
  let killed: string | null = null;
  if (victim && victim !== n.doctorTarget) {
    const s = seatOf(r, victim)!;
    s.alive = false;
    s.revealed = r.settings.revealOnDeath;
    killed = victim;
  }
  r.lastProtected = n.doctorTarget;
  r.morning = { killed, vampiresIdle: tally.size === 0 };
  setPhase(r, 'morning', TIMING.morningSec, ctx.now);
}

function startDiscussion(r: Room, ctx: Ctx) {
  r.discussion = { end: [], extend: [], extendsUsed: 0 };
  setPhase(r, 'discussion', r.settings.discussionSec, ctx.now);
}

function startVote(r: Room, ctx: Ctx, candidates: string[] | null, round: number) {
  r.discussion = null;
  r.vote = { round, candidates, votes: {} };
  setPhase(r, 'vote', r.settings.voteSec, ctx.now);
}

function resolveVote(r: Room, ctx: Ctx) {
  const v = r.vote!;
  const tally = new Map<string, number>();
  for (const [voter, target] of Object.entries(v.votes)) {
    if (!seatOf(r, voter)?.alive || target === 'skip') continue;
    tally.set(target, (tally.get(target) ?? 0) + 1);
  }
  let lynched: string | null = null;
  let tie = false;
  let revote = false;
  let revoteCandidates: string[] | null = null;
  if (tally.size > 0) {
    const max = Math.max(...tally.values());
    const top = [...tally.entries()].filter(([, c]) => c === max).map(([id]) => id);
    if (top.length === 1) lynched = top[0];
    else {
      tie = true;
      if (r.settings.tieRule === 'revote' && v.round === 1) {
        revote = true;
        revoteCandidates = top;
      }
    }
  }
  if (lynched) {
    const s = seatOf(r, lynched)!;
    s.alive = false;
    s.revealed = r.settings.revealOnDeath;
    if (s.role === 'jester') r.winner = 'jester';
  }
  r.voteResult = { votes: { ...v.votes }, lynched, tie, revote, revoteCandidates };
  r.vote = null;
  setPhase(r, 'voteResult', TIMING.voteResultSec, ctx.now);
}

function endGame(r: Room, w: Winner, ctx: Ctx) {
  r.winner = w;
  r.winners = r.players
    .filter((p) => {
      if (w === 'jester') return p.role === 'jester';
      if (w === 'vampires') return p.role === 'vampire';
      return p.role !== 'vampire' && p.role !== 'jester';
    })
    .map((p) => p.id);
  r.night = null;
  r.vote = null;
  r.discussion = null;
  // Oyun ortasında ayrılanlar sonraki oyunda masada sayılmaz
  r.players = r.players.filter((p) => !p.left);
  setPhase(r, 'ended', null, ctx.now);
}

/** Bitmiş oyundan sonra masadaki herkes hazırsa (ve başlamaya engel yoksa) yeni oyunu başlat */
function startIfAllReady(r: Room, ctx: Ctx) {
  if (inGame(r) || r.gameNo < 1 || !r.players.length) return;
  const ready = new Set(r.ready ?? []);
  if (!r.players.every((p) => ready.has(p.id))) return;
  if (startProblems(r).length) return;
  startGame(r, ctx);
}

/** Süre dolduğunda (veya moderatör "ilerlet" dediğinde) bir sonraki aşamaya geç */
function timeout(r: Room, ctx: Ctx, forced: boolean) {
  switch (r.phase) {
    case 'roles':
      return setPhase(r, 'intro', r.players.length * TIMING.introPerPlayerSec, ctx.now);
    case 'intro':
      return startNight(r, ctx);
    case 'night':
      return nextNightStep(r, ctx, forced);
    case 'morning': {
      const w = checkWinner(r);
      return w ? endGame(r, w, ctx) : startDiscussion(r, ctx);
    }
    case 'discussion':
      return startVote(r, ctx, null, 1);
    case 'vote':
      return resolveVote(r, ctx);
    case 'voteResult': {
      const res = r.voteResult!;
      if (r.winner === 'jester') return endGame(r, 'jester', ctx);
      const w = checkWinner(r);
      if (w) return endGame(r, w, ctx);
      if (res.revote && res.revoteCandidates) {
        const alive = res.revoteCandidates.filter((id) => seatOf(r, id)?.alive);
        if (alive.length > 1) return startVote(r, ctx, alive, 2);
      }
      return startNight(r, ctx);
    }
    default:
      fail('Bu aşamada ilerletilecek bir şey yok.');
  }
}

function evaluateDiscussion(r: Room) {
  const d = r.discussion!;
  const aliveIds = new Set(alivePlayers(r).map((p) => p.id));
  d.end = d.end.filter((id) => aliveIds.has(id));
  d.extend = d.extend.filter((id) => aliveIds.has(id));
  const n = aliveIds.size;
  if (n > 0 && d.end.length === n) return 'end' as const;
  // Uzatma için hayatta olan herkesin onayı gerekir (oy birliği)
  if (n > 0 && d.extend.length >= n && d.extendsUsed < r.settings.maxExtends) {
    r.phaseEndsAt = (r.phaseEndsAt ?? Date.now()) + r.settings.extendSec * 1000;
    d.extendsUsed += 1;
    d.end = [];
    d.extend = [];
  }
  return null;
}

function removeFromGame(r: Room, s: Seat, ctx: Ctx) {
  s.alive = false;
  s.removed = true;
  s.revealed = r.settings.revealOnDeath;
  afterDeath(r, s, ctx);
}

/** Oyun ortasında (oylama dışında) ölen/çıkan oyuncunun izlerini temizler, kazananı ve aşamayı yeniden değerlendirir */
function afterDeath(r: Room, s: Seat, ctx: Ctx) {
  if (r.night) {
    delete r.night.vampirePicks[s.id];
    for (const [k, v] of Object.entries(r.night.vampirePicks)) if (v === s.id) delete r.night.vampirePicks[k];
  }
  const w = checkWinner(r);
  if (w) return endGame(r, w, ctx);
  if (r.phase === 'discussion') {
    if (evaluateDiscussion(r) === 'end') startVote(r, ctx, null, 1);
  } else if (r.phase === 'vote') {
    const v = r.vote!;
    delete v.votes[s.id];
    for (const [k, t] of Object.entries(v.votes)) if (t === s.id) delete v.votes[k];
    if (v.candidates) v.candidates = v.candidates.filter((id) => id !== s.id);
  }
}

// ---------------------------------------------------------------- ana giriş

/**
 * Komutu uygular. Yeni oda durumunu döner, değişiklik yoksa null.
 * Kural ihlalinde GameError fırlatır. Girdi değiştirilmez.
 */
export function apply(room: Room, cmd: Cmd, ctx: Ctx): Room | null {
  const r: Room = structuredClone(room);
  const mod = (what: string) => {
    if ('by' in cmd) r.lastModAction = { by: cmd.by, what, at: ctx.now };
  };

  switch (cmd.t) {
    case 'tick': {
      if (r.phaseEndsAt == null || ctx.now < r.phaseEndsAt - TIMING.tickToleranceMs) return null;
      timeout(r, ctx, false);
      return r;
    }

    case 'requestJoin': {
      if (inGame(r)) fail('Bu masada oyun sürüyor, bitince katılabilirsin.');
      if (seatOf(r, cmd.pid)) return null;
      if (r.players.length >= LIMITS.maxPlayers) fail('Masa dolu.');
      r.pending = r.pending.filter((p) => p.id !== cmd.pid);
      if (!AVATAR_IDS.includes(cmd.avatar)) fail('Önce karakterini seç.');
      r.pending.push({ id: cmd.pid, name: cmd.name, avatar: cmd.avatar, at: ctx.now });
      return r;
    }

    case 'leave': {
      if (r.pending.some((p) => p.id === cmd.pid)) {
        r.pending = r.pending.filter((p) => p.id !== cmd.pid);
        return r;
      }
      if (!seatOf(r, cmd.pid)) return null;
      if (inGame(r)) {
        // Oyun sürerken ayrılan oyundan çıkar (moderatörün çıkarması gibi); koltuğu sonuç için kalır
        const s = seatOf(r, cmd.pid)!;
        s.left = true;
        if (s.alive) removeFromGame(r, s, ctx);
        else if (!inGame(r)) r.players = r.players.filter((p) => !p.left);
        return r;
      }
      r.players = r.players.filter((p) => p.id !== cmd.pid);
      r.ready = (r.ready ?? []).filter((id) => id !== cmd.pid);
      startIfAllReady(r, ctx);
      return r;
    }

    case 'approve': {
      const p = r.pending.find((x) => x.id === cmd.pid);
      if (!p) fail('Bekleyen böyle bir istek yok.');
      if (inGame(r)) fail('Oyun sürerken oyuncu eklenemez.');
      if (r.players.length >= LIMITS.maxPlayers) fail('Masa dolu.');
      r.pending = r.pending.filter((x) => x.id !== cmd.pid);
      r.players.push({ id: p!.id, name: p!.name, avatar: p!.avatar, alive: true, removed: false, role: null, revealed: false });
      mod(`${p!.name} onaylandı`);
      return r;
    }

    case 'reject': {
      const p = r.pending.find((x) => x.id === cmd.pid);
      if (!p) return null;
      r.pending = r.pending.filter((x) => x.id !== cmd.pid);
      mod(`${p.name} reddedildi`);
      return r;
    }

    case 'kick': {
      const s = seatOf(r, cmd.pid);
      if (!s) {
        const p = r.pending.find((x) => x.id === cmd.pid);
        if (!p) fail('Oyuncu bulunamadı.');
        r.pending = r.pending.filter((x) => x.id !== cmd.pid);
        mod(`${p!.name} reddedildi`);
        return r;
      }
      if (!inGame(r)) {
        r.players = r.players.filter((p) => p.id !== cmd.pid);
        r.ready = (r.ready ?? []).filter((id) => id !== cmd.pid);
        startIfAllReady(r, ctx);
        mod(`${s.name} masadan çıkarıldı`);
        return r;
      }
      if (!s.alive) fail('Bu oyuncu zaten oyunda değil.');
      mod(`${s.name} oyundan çıkarıldı`);
      removeFromGame(r, s, ctx);
      return r;
    }

    case 'settings': {
      if (inGame(r)) fail('Ayarlar oyun başladıktan sonra değiştirilemez.');
      r.settings = sanitizeSettings(r.settings, cmd.settings);
      mod('ayarlar değişti');
      return r;
    }

    case 'start': {
      if (inGame(r)) fail('Oyun zaten sürüyor.');
      const problems = startProblems(r);
      if (problems.length) fail(problems.join(' '));
      startGame(r, ctx);
      mod('oyunu başlattı');
      return r;
    }

    case 'advance': {
      if (!inGame(r)) fail('Oyun sürmüyor.');
      timeout(r, ctx, true);
      mod('sonraki aşamaya geçirdi');
      return r;
    }

    case 'extend': {
      if (!['roles', 'intro', 'morning', 'discussion', 'vote', 'voteResult'].includes(r.phase) || r.phaseEndsAt == null)
        fail('Bu aşamada süre eklenemez.');
      const sec = clamp(cmd.sec, 10, 600, 60);
      r.phaseEndsAt = Math.max(r.phaseEndsAt!, ctx.now) + sec * 1000;
      mod(`+${sec} sn ekledi`);
      return r;
    }

    case 'reset': {
      resetGameFields(r);
      setPhase(r, 'lobby', null, ctx.now);
      mod('masayı lobiye döndürdü');
      return r;
    }

    case 'ready': {
      if (inGame(r)) fail('Oyun zaten sürüyor.');
      if (r.gameNo < 1) fail('İlk oyunu moderatör başlatır.');
      if (!seatOf(r, cmd.pid)) fail('Bu masada oturmuyorsun.');
      const ready = (r.ready ?? []).filter((id) => id !== cmd.pid);
      if (cmd.ready) ready.push(cmd.pid);
      r.ready = ready;
      startIfAllReady(r, ctx);
      return r;
    }

    case 'nightPick': {
      if (r.phase !== 'night' || !r.night || r.night.stepIndex < 0 || !r.night.awake) fail('Şu an gece aksiyonu yok.');
      const n = r.night!;
      const kind = n.order[n.stepIndex];
      const me = mustAlive(r, cmd.pid);
      if (me.role !== kind) fail('Şu an senin sıran değil.');
      const t = seatOf(r, cmd.target);
      if (!t || !t.alive) fail('Geçersiz hedef.');
      if (kind === 'vampire') {
        if (t!.role === 'vampire') fail('Vampirler birbirini seçemez.');
        n.vampirePicks[me.id] = t!.id;
      } else if (kind === 'doctor') {
        if (t!.id === me.id && !r.settings.doctorSelfProtect) fail('Kendini koruyamazsın.');
        if (t!.id === r.lastProtected) fail('Aynı kişiyi art arda iki gece koruyamazsın.');
        n.doctorTarget = t!.id;
      } else {
        if (n.seerTarget) fail('Bu gece zaten birinin izini sürdün.');
        if (t!.id === me.id) fail('Kendi izini süremezsin.');
        n.seerTarget = t!.id;
        r.seerLog.push({ seerId: me.id, day: r.day, target: t!.id, isVampire: t!.role === 'vampire', role: t!.role ?? undefined });
      }
      return r;
    }

    case 'discuss': {
      if (r.phase !== 'discussion' || !r.discussion) fail('Şu an tartışma yok.');
      mustAlive(r, cmd.pid);
      const d = r.discussion!;
      if (cmd.choice === 'extend' && d.extendsUsed >= r.settings.maxExtends) fail('Uzatma hakkı kalmadı.');
      d.end = d.end.filter((id) => id !== cmd.pid);
      d.extend = d.extend.filter((id) => id !== cmd.pid);
      if (cmd.choice === 'end') d.end.push(cmd.pid);
      if (cmd.choice === 'extend') d.extend.push(cmd.pid);
      if (evaluateDiscussion(r) === 'end') startVote(r, ctx, null, 1);
      return r;
    }

    case 'vote': {
      if (r.phase !== 'vote' || !r.vote) fail('Şu an oylama yok.');
      mustAlive(r, cmd.pid);
      const v = r.vote!;
      if (cmd.target !== 'skip') {
        const t = seatOf(r, cmd.target);
        if (!t || !t.alive) fail('Geçersiz hedef.');
        if (t!.id === cmd.pid) fail('Kendine oy veremezsin.');
        if (v.candidates && !v.candidates.includes(t!.id)) fail('Bu turda sadece berabere kalanlara oy verilebilir.');
      }
      // Oylama süre sonuna kadar açık kalır: herkes oy verse de fikir değiştirilebilir
      v.votes[cmd.pid] = cmd.target;
      return r;
    }

    case 'shoot': {
      if (r.phase !== 'morning' && r.phase !== 'discussion' && r.phase !== 'vote') fail('Silah sadece gündüz kullanılabilir.');
      const me = mustAlive(r, cmd.pid);
      if (me.role !== 'gunslinger') fail('Silahın yok.');
      if ((r.shots ?? []).some((x) => x.by === me.id)) fail('Tek kurşunun vardı, kullandın.');
      const t = seatOf(r, cmd.target);
      if (!t || !t.alive) fail('Geçersiz hedef.');
      if (t!.id === me.id) fail('Kendini vuramazsın.');
      r.shots = [...(r.shots ?? []), { by: me.id, target: t!.id, day: r.day, at: ctx.now }];
      me.revealed = true;
      t!.alive = false;
      t!.revealed = r.settings.revealOnDeath;
      afterDeath(r, t!, ctx);
      return r;
    }

    case 'unvote': {
      if (r.phase !== 'vote' || !r.vote) fail('Şu an oylama yok.');
      mustAlive(r, cmd.pid);
      if (r.vote!.votes[cmd.pid] === undefined) return null;
      delete r.vote!.votes[cmd.pid];
      return r;
    }
  }
}
