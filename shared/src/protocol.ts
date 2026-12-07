import type { ModCmd, PlayerCmd } from './engine';
import type { GameResult, Role, SoundId } from './types';
import type { ModView, MyView, RoomSummary, RoomView } from './views';

type Strip<T, K extends string> = T extends unknown ? Omit<T, K> : never;
export type PlayerAction = Strip<Exclude<PlayerCmd, { t: 'requestJoin' }>, 'pid'>;
export type ModCommand = Strip<ModCmd, 'by'>;

/** İstemci -> sunucu */
export type ClientMsg =
  | { type: 'hello'; playerId?: string; token?: string }
  | { type: 'register'; name: string }
  /** Gün boyu kullanılacak karakteri seç (masada değilken) */
  | { type: 'setAvatar'; avatar: string }
  | { type: 'listAvatars' }
  | { type: 'modLogin'; pin: string }
  | { type: 'adminLogin'; key: string }
  | { type: 'ping'; t: number }
  | { type: 'joinRoom'; roomId: string }
  | { type: 'action'; roomId: string; action: PlayerAction }
  | { type: 'createRoom'; name: string; sound?: SoundId }
  | { type: 'watchRoom'; roomId: string | null }
  | { type: 'mod'; roomId: string; action: ModCommand }
  | { type: 'tick'; roomId: string }
  | { type: 'admin'; action: AdminAction };

export type AdminAction =
  | { a: 'refresh' }
  | { a: 'setModPin'; pin: string }
  | { a: 'deleteRoom'; roomId: string }
  | { a: 'resetEvent' };

export interface Me {
  id: string;
  name: string;
  isMod: boolean;
  roomId: string | null;
  /** Gün boyu bu oyuncuya ait karakter */
  avatar: string | null;
}

export interface AdminState {
  modPin: string;
  rooms: RoomSummary[];
  results: GameResult[];
  stats: Stats;
  connected: number;
}

export interface Stats {
  games: number;
  wins: { village: number; vampires: number; jester: number };
  topVampires: { name: string; wins: number }[];
  topPlayers: { name: string; wins: number; games: number }[];
  roleWins: Record<Role, { games: number; wins: number }>;
}

/** Sunucu -> istemci */
export type ServerMsg =
  | { type: 'welcome'; me: Me; token: string; serverTime: number }
  | { type: 'needName'; serverTime: number }
  | { type: 'pong'; t: number; serverTime: number }
  | { type: 'lobby'; rooms: RoomSummary[] }
  | { type: 'room'; room: RoomView; my: MyView | null; mod: ModView | null; serverTime: number }
  | { type: 'leftRoom' }
  | { type: 'roomCreated'; roomId: string }
  | { type: 'admin'; state: AdminState }
  /** Alınmış karakterler: avatar id -> sahibinin adı */
  | { type: 'avatars'; taken: Record<string, { pid: string; name: string }> }
  | { type: 'error'; message: string };
