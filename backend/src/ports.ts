import type { GameResult, Room } from '@vk/shared';

export interface PlayerRec {
  id: string;
  token: string;
  name: string;
  isMod: boolean;
  roomId: string | null;
  avatar: string | null;
  createdAt: number;
}

export interface ConnRec {
  id: string;
  playerId: string | null;
  /** Oturduğu ya da moderatör olarak izlediği masa */
  roomId: string | null;
  isAdmin: boolean;
  at: number;
}

export interface AvatarClaim {
  avatar: string;
  pid: string;
  name: string;
}

export interface ConfigRec {
  modPin: string;
}

export interface Store {
  getPlayer(id: string): Promise<PlayerRec | null>;
  putPlayer(p: PlayerRec): Promise<void>;
  /** Oyuncunun son bağlantısının koptuğu an (oyuncu kaydından ayrı tutulur, üzerine yazma yarışı olmasın) */
  getLastSeen(pid: string): Promise<number | null>;
  setLastSeen(pid: string, at: number): Promise<void>;

  getRoom(id: string): Promise<Room | null>;
  listRooms(): Promise<Room[]>;
  /** room.version === expectedVersion ise yazar (yeni oda için expectedVersion = -1) */
  putRoomIfVersion(room: Room, expectedVersion: number): Promise<boolean>;
  deleteRoom(id: string): Promise<void>;

  getConn(id: string): Promise<ConnRec | null>;
  putConn(c: ConnRec): Promise<void>;
  deleteConn(id: string): Promise<void>;
  listConns(): Promise<ConnRec[]>;

  /** İsmi (küçük harfe çevrilmiş anahtar) pid'ye ayırır; başkasındaysa false. Etkinlikte isimler benzersiz. */
  claimName(key: string, pid: string): Promise<boolean>;

  /** Karakteri pid'ye ayırır; başkasındaysa false */
  claimAvatar(c: AvatarClaim): Promise<boolean>;
  /** Yalnızca pid'ye aitse bırakır */
  releaseAvatar(avatar: string, pid: string): Promise<void>;
  listAvatarClaims(): Promise<AvatarClaim[]>;

  getConfig(): Promise<ConfigRec | null>;
  putConfig(c: ConfigRec): Promise<void>;

  addResult(r: GameResult): Promise<void>;
  listResults(): Promise<GameResult[]>;
  clearAll(): Promise<void>;
}

export interface Push {
  /** false: bağlantı kopmuş */
  send(connId: string, msg: unknown): Promise<boolean>;
}

export interface Timers {
  /** roomId için `at` zamanında tick tetikle */
  schedule(roomId: string, at: number): Promise<void>;
}
