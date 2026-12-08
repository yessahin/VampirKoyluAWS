import type { GameResult, Room } from '@vk/shared';
import type { AvatarClaim, ConfigRec, ConnRec, PlayerRec, Store } from './ports';

const clone = <T>(v: T): T => structuredClone(v);

/** Yerel geliştirme ve testler için bellek içi depo */
export class MemoryStore implements Store {
  players = new Map<string, PlayerRec>();
  rooms = new Map<string, Room>();
  conns = new Map<string, ConnRec>();
  config: ConfigRec | null = null;
  results: GameResult[] = [];
  avatars = new Map<string, AvatarClaim>();
  lastSeen = new Map<string, number>();
  names = new Map<string, string>();

  async getPlayer(id: string) {
    const p = this.players.get(id);
    return p ? clone(p) : null;
  }
  async putPlayer(p: PlayerRec) {
    this.players.set(p.id, clone(p));
  }
  async getLastSeen(pid: string) {
    return this.lastSeen.get(pid) ?? null;
  }
  async setLastSeen(pid: string, at: number) {
    this.lastSeen.set(pid, at);
  }
  async getRoom(id: string) {
    const r = this.rooms.get(id);
    return r ? clone(r) : null;
  }
  async listRooms() {
    return [...this.rooms.values()].map(clone);
  }
  async putRoomIfVersion(room: Room, expectedVersion: number) {
    const cur = this.rooms.get(room.id);
    if (expectedVersion === -1 ? cur : cur?.version !== expectedVersion) return false;
    this.rooms.set(room.id, clone(room));
    return true;
  }
  async deleteRoom(id: string) {
    this.rooms.delete(id);
  }
  async getConn(id: string) {
    const c = this.conns.get(id);
    return c ? clone(c) : null;
  }
  async putConn(c: ConnRec) {
    this.conns.set(c.id, clone(c));
  }
  async deleteConn(id: string) {
    this.conns.delete(id);
  }
  async listConns() {
    return [...this.conns.values()].map(clone);
  }
  async claimName(key: string, pid: string) {
    const cur = this.names.get(key);
    if (cur && cur !== pid) return false;
    this.names.set(key, pid);
    return true;
  }
  async claimAvatar(c: AvatarClaim) {
    const cur = this.avatars.get(c.avatar);
    if (cur && cur.pid !== c.pid) return false;
    this.avatars.set(c.avatar, clone(c));
    return true;
  }
  async releaseAvatar(avatar: string, pid: string) {
    if (this.avatars.get(avatar)?.pid === pid) this.avatars.delete(avatar);
  }
  async listAvatarClaims() {
    return [...this.avatars.values()].map(clone);
  }
  async getConfig() {
    return this.config ? clone(this.config) : null;
  }
  async putConfig(c: ConfigRec) {
    this.config = clone(c);
  }
  async addResult(r: GameResult) {
    this.results.push(clone(r));
  }
  async listResults() {
    return this.results.map(clone);
  }
  async clearAll() {
    this.players.clear();
    this.rooms.clear();
    this.results = [];
    this.avatars.clear();
    this.lastSeen.clear();
    this.names.clear();
    // bağlantılar kalır ama oyuncu/masa bağları sıfırlanır
    for (const c of this.conns.values()) {
      c.playerId = null;
      c.roomId = null;
    }
  }
}
