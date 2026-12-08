export type Role = 'vampire' | 'villager' | 'doctor' | 'seer' | 'jester' | 'gunslinger';
export type NightStepKind = 'vampire' | 'doctor' | 'seer';
export type Phase =
  | 'lobby'
  | 'roles'
  | 'intro'
  | 'night'
  | 'morning'
  | 'discussion'
  | 'vote'
  | 'voteResult'
  | 'ended';
export type Winner = 'village' | 'vampires' | 'jester';
export type SoundId = 'bell' | 'gong' | 'owl' | 'drum' | 'chime' | 'wolf' | 'horn' | 'marimba';

export interface Settings {
  vampireCount: number;
  doctor: boolean;
  seer: boolean;
  jester: boolean;
  /** Silahşör: gündüz bir kez birini vurabilir, vurunca rolü açıklanır */
  gunslinger: boolean;
  nightStepSec: number;
  discussionSec: number;
  voteSec: number;
  /** Gece ölenlerin ve gündüz asılanların rolü herkese açıklansın mı */
  revealOnDeath: boolean;
  /** Oylama berabere biterse: kimse asılmaz ya da berabere kalanlar arasında tekrar oylama */
  tieRule: 'none' | 'revote';
  doctorSelfProtect: boolean;
  /** Oylama sonucunda kimin kime oy verdiği gösterilsin mi */
  showVoteDetails: boolean;
  extendSec: number;
  maxExtends: number;
  sound: SoundId;
}

export interface Seat {
  id: string;
  name: string;
  avatar: string | null;
  alive: boolean;
  /** Moderatör tarafından oyundan çıkarıldı (telefon kapandı vb.) */
  removed: boolean;
  /** Oyun sürerken masadan kendisi ayrıldı: oyun bitince koltuğu kalkar */
  left?: boolean;
  role: Role | null;
  /** Rolü herkese açıklandı mı */
  revealed: boolean;
}

export interface PendingJoin {
  id: string;
  name: string;
  avatar: string;
  at: number;
}

export interface NightState {
  /** Bu gecenin adımları (sırayla). Herkesçe bilinen bilgi. */
  order: NightStepKind[];
  /** -1 = hazırlık ("gözlerini kapat"), 0..order.length-1 = adımlar */
  stepIndex: number;
  /** stepIndex adımı sürüyor mu (false = adım bitti, herkes uyuyor, sıradaki uyanışı bekliyor) */
  awake: boolean;
  /** Gecenin başı: "herkes uyusun" sesi */
  startedAt: number;
  /** Her adımın uyanma zamanı (ms): o rolün sesi çalar */
  stepStarts: number[];
  /** Her adımın bitişi (ms): "uyu" sesi çalar */
  stepEnds: number[];
  /** Gecenin bitişi = sabah (horoz) */
  endsAt: number;
  vampirePicks: Record<string, string>;
  doctorTarget: string | null;
  seerTarget: string | null;
}

export interface SeerEntry {
  seerId: string;
  day: number;
  target: string;
  isVampire: boolean;
  /** İzi sürülenin rolü (avcı tam rolü öğrenir) */
  role?: Role;
}

/** Silahşörün atışı (herkese açık) */
export interface ShotEntry {
  by: string;
  target: string;
  day: number;
  at: number;
}

export interface DiscussionState {
  end: string[];
  extend: string[];
  extendsUsed: number;
}

export interface VoteState {
  round: number;
  /** null = hayatta olan herkes aday */
  candidates: string[] | null;
  /** oyuncu id -> hedef id veya 'skip' */
  votes: Record<string, string>;
}

export interface VoteResultState {
  votes: Record<string, string>;
  lynched: string | null;
  tie: boolean;
  /** Beraberlik sonrası tekrar oylamaya gidilecek */
  revote: boolean;
  revoteCandidates: string[] | null;
}

export interface ModAction {
  by: string;
  what: string;
  at: number;
}

export interface Room {
  id: string;
  name: string;
  createdAt: number;
  createdBy: string;
  settings: Settings;
  players: Seat[];
  pending: PendingJoin[];
  phase: Phase;
  /** Her faz/adım geçişinde artar */
  phaseNo: number;
  phaseStartedAt: number;
  phaseEndsAt: number | null;
  day: number;
  gameNo: number;
  night: NightState | null;
  lastProtected: string | null;
  seerLog: SeerEntry[];
  /** Bu oyunda silahşör atışları (eski kayıtlarda yok) */
  shots?: ShotEntry[];
  /** vampiresIdle: vampirler gece kimseyi seçmedi (sadece vampirlere gösterilir) */
  morning: { killed: string | null; vampiresIdle?: boolean } | null;
  discussion: DiscussionState | null;
  vote: VoteState | null;
  voteResult: VoteResultState | null;
  winner: Winner | null;
  winners: string[];
  /** Bitmiş bir oyundan sonra yeni oyuna hazır olduğunu söyleyenler; hepsi hazırsa oyun kendiliğinden başlar */
  ready?: string[];
  lastModAction: ModAction | null;
  version: number;
}

export interface GameResult {
  roomId: string;
  roomName: string;
  gameNo: number;
  endedAt: number;
  winner: Winner;
  days: number;
  players: { id: string; name: string; avatar: string | null; role: Role; alive: boolean; won: boolean }[];
}
