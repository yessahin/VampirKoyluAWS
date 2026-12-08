import { startProblems } from './engine';
import type { NightStepKind, Phase, Role, Room, Settings, Winner } from './types';

export interface PublicSeat {
  id: string;
  name: string;
  avatar: string | null;
  alive: boolean;
  removed: boolean;
  /** Sadece açıklandıysa, oyun bittiyse veya oyuncunun kendisiyse dolu */
  role: Role | null;
}

export interface VoteTallyRow {
  target: string;
  count: number;
  /** showVoteDetails kapalıysa null */
  voters: string[] | null;
}

export interface RoomView {
  id: string;
  name: string;
  phase: Phase;
  phaseNo: number;
  phaseStartedAt: number;
  phaseEndsAt: number | null;
  day: number;
  gameNo: number;
  settings: Settings;
  players: PublicSeat[];
  pendingCount: number;
  /** Yeni oyuna hazır olanlar (bitmiş oyundan sonra) */
  ready: string[];
  /** Bu masada oyunda olan roller (herkes bilir) */
  activeRoles: Role[];
  night: {
    order: NightStepKind[];
    stepIndex: number;
    /** stepIndex adımı uyanık mı (false: herkes uyuyor) */
    awake: boolean;
    startedAt: number;
    stepStarts: number[];
    stepEnds: number[];
    endsAt: number;
  } | null;
  morning: { killed: string | null } | null;
  discussion: {
    endCount: number;
    extendCount: number;
    aliveCount: number;
    extendsUsed: number;
    extendNeeded: number;
  } | null;
  vote: {
    round: number;
    candidates: string[] | null;
    voted: string[];
    /** Canlı oy sayıları: aday id -> oy sayısı (kimin verdiği gizli) */
    tally: Record<string, number>;
    skipCount: number;
    /** Oy detayları açıksa canlı olarak kim kime verdi (oy veren -> aday | 'skip'); kapalıysa null */
    votes: Record<string, string> | null;
  } | null;
  voteResult: {
    rows: VoteTallyRow[];
    skips: VoteTallyRow;
    lynched: string | null;
    tie: boolean;
    revote: boolean;
  } | null;
  ended: { winner: Winner; winners: string[] } | null;
  /** Silahşör atışları: kim, kimi, kaçıncı gün (herkese açık) */
  shots: { by: string; target: string; day: number }[];
}

export interface MyView {
  id: string;
  seated: boolean;
  pending: boolean;
  role: Role | null;
  alive: boolean;
  /** Vampirse diğer vampirler */
  teammates: string[];
  /** Bu gece kaçıncı sinyalde uyanacağı (1'den başlar), uyumuyorsa null */
  nightSignal: number | null;
  /** Şu an aksiyon yapma sırası bende mi */
  canActNight: boolean;
  myNightPick: string | null;
  /** Vampir adımında diğer vampirlerin seçimleri */
  vampirePicks: Record<string, string> | null;
  /** Doktor: bu gece seçilemeyecek kişi */
  doctorBlocked: string | null;
  seerLog: { day: number; target: string; isVampire: boolean; role: Role | null }[];
  discussChoice: 'end' | 'extend' | null;
  myVote: string | null;
  /** Vampirse: dün gece takım kimseyi seçmedi */
  vampiresIdle: boolean;
  /** Silahşörse: şu an vurabilir mi, kurşunu kullandı mı */
  gun: { canShoot: boolean; used: boolean } | null;
}

export interface ModView {
  pending: { id: string; name: string; avatar: string; at: number }[];
  startProblems: string[];
  lastModAction: Room['lastModAction'];
  /** Ölü/çıkarılmış olmayan oyuncu sayısı */
  aliveCount: number;
}

export interface RoomSummary {
  id: string;
  name: string;
  phase: Phase;
  playerCount: number;
  pendingCount: number;
  aliveCount: number;
  day: number;
  gameNo: number;
  createdBy: string;
  sound: Settings['sound'];
}

export function summarize(r: Room): RoomSummary {
  return {
    id: r.id,
    name: r.name,
    phase: r.phase,
    playerCount: r.players.length,
    pendingCount: r.pending.length,
    aliveCount: r.players.filter((p) => p.alive).length,
    day: r.day,
    gameNo: r.gameNo,
    createdBy: r.createdBy,
    sound: r.settings.sound,
  };
}

export function activeRoles(s: Settings): Role[] {
  const roles: Role[] = ['vampire'];
  if (s.doctor) roles.push('doctor');
  if (s.seer) roles.push('seer');
  if (s.gunslinger) roles.push('gunslinger');
  if (s.jester) roles.push('jester');
  roles.push('villager');
  return roles;
}

/** Herkese açık oda görünümü. viewerId verilirse o oyuncunun kendi rolü de görünür. */
export function roomView(r: Room, viewerId: string | null): RoomView {
  const ended = r.phase === 'ended';
  const aliveCount = r.players.filter((p) => p.alive).length;
  const detail = r.settings.showVoteDetails;
  let voteResult: RoomView['voteResult'] = null;
  if (r.voteResult) {
    const rows = new Map<string, string[]>();
    const skips: string[] = [];
    for (const [voter, target] of Object.entries(r.voteResult.votes)) {
      if (target === 'skip') skips.push(voter);
      else rows.set(target, [...(rows.get(target) ?? []), voter]);
    }
    voteResult = {
      rows: [...rows.entries()]
        .map(([target, voters]) => ({ target, count: voters.length, voters: detail ? voters : null }))
        .sort((a, b) => b.count - a.count),
      skips: { target: 'skip', count: skips.length, voters: detail ? skips : null },
      lynched: r.voteResult.lynched,
      tie: r.voteResult.tie,
      revote: r.voteResult.revote,
    };
  }
  return {
    id: r.id,
    name: r.name,
    phase: r.phase,
    phaseNo: r.phaseNo,
    phaseStartedAt: r.phaseStartedAt,
    phaseEndsAt: r.phaseEndsAt,
    day: r.day,
    gameNo: r.gameNo,
    settings: r.settings,
    players: r.players.map((p) => ({
      id: p.id,
      name: p.name,
      avatar: p.avatar,
      alive: p.alive,
      removed: p.removed,
      role: ended || p.revealed || p.id === viewerId ? p.role : null,
    })),
    pendingCount: r.pending.length,
    ready: (r.ready ?? []).filter((id) => r.players.some((p) => p.id === id)),
    activeRoles: activeRoles(r.settings),
    night: r.night
      ? {
          order: r.night.order,
          stepIndex: r.night.stepIndex,
          awake: r.night.awake,
          startedAt: r.night.startedAt,
          stepStarts: r.night.stepStarts,
          stepEnds: r.night.stepEnds,
          endsAt: r.night.endsAt,
        }
      : null,
    // vampiresIdle herkese gösterilmez: doktorun kurtardığı gecelerden ayırt edilmesin
    morning: r.morning ? { killed: r.morning.killed } : null,
    discussion: r.discussion
      ? {
          endCount: r.discussion.end.length,
          extendCount: r.discussion.extend.length,
          aliveCount,
          extendsUsed: r.discussion.extendsUsed,
          extendNeeded: aliveCount,
        }
      : null,
    vote: r.vote
      ? {
          round: r.vote.round,
          candidates: r.vote.candidates,
          voted: Object.keys(r.vote.votes),
          tally: Object.values(r.vote.votes).reduce<Record<string, number>>((acc, t) => {
            if (t !== 'skip') acc[t] = (acc[t] ?? 0) + 1;
            return acc;
          }, {}),
          skipCount: Object.values(r.vote.votes).filter((t) => t === 'skip').length,
          votes: detail ? { ...r.vote.votes } : null,
        }
      : null,
    voteResult,
    ended: ended && r.winner ? { winner: r.winner, winners: r.winners } : null,
    shots: (r.shots ?? []).map(({ by, target, day }) => ({ by, target, day })),
  };
}

/** Oyuncunun kendisine özel bilgiler — başkasının rolü asla burada yer almaz (vampir takım arkadaşları hariç) */
export function myView(r: Room, pid: string): MyView {
  const s = r.players.find((p) => p.id === pid);
  const role = s?.role ?? null;
  const alive = !!s?.alive;
  const isVampire = role === 'vampire';
  const n = r.night;
  let nightSignal: number | null = null;
  let canActNight = false;
  let myNightPick: string | null = null;
  let vampirePicks: Record<string, string> | null = null;
  if (n && alive && role && role !== 'villager' && role !== 'jester') {
    const idx = n.order.indexOf(role as NightStepKind);
    if (idx >= 0) {
      nightSignal = idx + 1;
      canActNight = r.phase === 'night' && n.stepIndex === idx && n.awake;
      if (role === 'vampire') myNightPick = n.vampirePicks[pid] ?? null;
      if (role === 'doctor') myNightPick = n.doctorTarget;
      if (role === 'seer') myNightPick = n.seerTarget;
      if (isVampire && canActNight) vampirePicks = { ...n.vampirePicks };
    }
  }
  return {
    id: pid,
    seated: !!s,
    pending: r.pending.some((p) => p.id === pid),
    role,
    alive,
    teammates: isVampire ? r.players.filter((p) => p.role === 'vampire' && p.id !== pid).map((p) => p.id) : [],
    nightSignal,
    canActNight,
    myNightPick,
    vampirePicks,
    doctorBlocked: role === 'doctor' ? r.lastProtected : null,
    seerLog: role === 'seer' ? r.seerLog.filter((e) => e.seerId === pid).map(({ day, target, isVampire: v, role: tr }) => ({ day, target, isVampire: v, role: tr ?? null })) : [],
    discussChoice: r.discussion?.end.includes(pid) ? 'end' : r.discussion?.extend.includes(pid) ? 'extend' : null,
    myVote: r.vote?.votes[pid] ?? null,
    vampiresIdle: isVampire && r.phase === 'morning' && !!r.morning?.vampiresIdle,
    gun:
      role === 'gunslinger'
        ? (() => {
            const used = (r.shots ?? []).some((x) => x.by === pid);
            const day = r.phase === 'morning' || r.phase === 'discussion' || r.phase === 'vote';
            return { used, canShoot: alive && !used && day };
          })()
        : null,
  };
}

export function modView(r: Room): ModView {
  return {
    pending: r.pending,
    startProblems: r.phase === 'lobby' || r.phase === 'ended' ? startProblems(r) : [],
    lastModAction: r.lastModAction,
    aliveCount: r.players.filter((p) => p.alive).length,
  };
}
