import { randomBytes } from 'node:crypto';
import {
  AVATAR_IDS,
  GameError,
  LIMITS,
  SOUNDS,
  apply,
  computeStats,
  createRoom,
  modView,
  myView,
  roomView,
  summarize,
  toResult,
  type AdminState,
  type ClientMsg,
  type Cmd,
  type Room,
  type ServerMsg,
} from '@vk/shared';
import type { ConnRec, PlayerRec, Push, Store, Timers } from './ports';

export const newId = (bytes = 9) => randomBytes(bytes).toString('base64url');

/** Bağlantısı kopuk ve masada olmayan oyuncunun karakteri bu süreden sonra başkasına açılır */
export const AVATAR_IDLE_MS = 3 * 60 * 60 * 1000;

export interface AppOptions {
  adminKey: () => Promise<string>;
  now?: () => number;
  rand?: () => number;
  log?: (...args: unknown[]) => void;
}

export class App {
  private now: () => number;
  private rand: () => number;
  private log: (...args: unknown[]) => void;

  constructor(
    private store: Store,
    private push: Push,
    private timers: Timers,
    private opts: AppOptions,
  ) {
    this.now = opts.now ?? Date.now;
    this.rand = opts.rand ?? Math.random;
    this.log = opts.log ?? console.log;
  }

  // ------------------------------------------------------------ giriş noktaları

  async onConnect(connId: string) {
    await this.store.putConn({ id: connId, playerId: null, roomId: null, isAdmin: false, at: this.now() });
  }

  async onDisconnect(connId: string) {
    await this.dropConn(connId);
  }

  async onTimer(roomId: string) {
    try {
      await this.mutateRoom(roomId, { t: 'tick' });
    } catch (e) {
      if (!(e instanceof GameError)) throw e;
    }
  }

  async onMessage(connId: string, raw: string) {
    let msg: ClientMsg;
    try {
      msg = JSON.parse(raw);
    } catch {
      return this.send(connId, { type: 'error', message: 'Geçersiz mesaj.' });
    }
    try {
      let conn = await this.store.getConn(connId);
      if (!conn) {
        conn = { id: connId, playerId: null, roomId: null, isAdmin: false, at: this.now() };
        await this.store.putConn(conn);
      }
      await this.handle(conn, msg);
    } catch (e) {
      if (e instanceof GameError) return this.send(connId, { type: 'error', message: e.message });
      this.log('HATA', msg?.type, e);
      return this.send(connId, { type: 'error', message: 'Sunucu hatası, tekrar dene.' });
    }
  }

  // ------------------------------------------------------------ mesajlar

  private async handle(conn: ConnRec, msg: ClientMsg) {
    switch (msg.type) {
      case 'ping':
        return this.send(conn.id, { type: 'pong', t: msg.t, serverTime: this.now() });

      case 'hello': {
        const p = msg.playerId ? await this.store.getPlayer(msg.playerId) : null;
        if (!p || p.token !== msg.token) {
          await this.send(conn.id, { type: 'needName', serverTime: this.now() });
          return this.sendLobby(conn.id);
        }
        conn.playerId = p.id;
        conn.roomId = p.roomId;
        await this.store.putConn(conn);
        await this.welcome(conn, p);
        return;
      }

      case 'register': {
        const name = cleanName(msg.name);
        const id = newId();
        // Etkinlikte iki kişi aynı ismi alamaz (büyük/küçük harf ve boşluk farkı sayılmaz)
        if (!(await this.store.claimName(name.toLocaleLowerCase('tr'), id)))
          throw new GameError(`"${name}" ismi alınmış. Sonuna bir sayı ekle (ör. ${name}52).`);
        const p: PlayerRec = { id, token: newId(18), name, isMod: false, roomId: null, avatar: null, createdAt: this.now() };
        await this.store.putPlayer(p);
        conn.playerId = p.id;
        conn.roomId = null;
        await this.store.putConn(conn);
        return this.welcome(conn, p);
      }

      case 'listAvatars':
        return this.send(conn.id, await this.avatarsMsg());

      case 'setAvatar': {
        const p = await this.mustPlayer(conn);
        if (!AVATAR_IDS.includes(msg.avatar)) throw new GameError('Geçersiz karakter.');
        if (p.avatar === msg.avatar) return this.welcome(conn, p, false);
        if (p.roomId) {
          const room = await this.store.getRoom(p.roomId);
          if (room && (room.players.some((s) => s.id === p.id) || room.pending.some((s) => s.id === p.id)))
            throw new GameError('Karakterini masadan ayrılınca değiştirebilirsin.');
        }
        const claim = { avatar: msg.avatar, pid: p.id, name: p.name };
        let claimed = await this.store.claimAvatar(claim);
        if (!claimed && (await this.freeIdleAvatars(msg.avatar))) claimed = await this.store.claimAvatar(claim);
        if (!claimed) {
          await this.send(conn.id, await this.avatarsMsg());
          throw new GameError('Bu karakteri az önce başkası aldı, başka birini seç.');
        }
        const old = p.avatar;
        p.avatar = msg.avatar;
        await this.store.putPlayer(p);
        if (old) await this.store.releaseAvatar(old, p.id);
        await this.welcome(conn, p, false);
        await this.broadcastAvatars();
        return;
      }

      case 'modLogin': {
        const p = await this.mustPlayer(conn);
        const cfg = await this.config();
        if (String(msg.pin).trim() !== cfg.modPin) throw new GameError('Moderatör PIN hatalı.');
        p.isMod = true;
        await this.store.putPlayer(p);
        return this.welcome(conn, p);
      }

      case 'adminLogin': {
        if (msg.key !== (await this.opts.adminKey())) throw new GameError('Organizatör anahtarı hatalı.');
        conn.isAdmin = true;
        await this.store.putConn(conn);
        return this.send(conn.id, { type: 'admin', state: await this.adminState() });
      }

      case 'joinRoom': {
        const p = await this.mustPlayer(conn);
        if (p.roomId && p.roomId !== msg.roomId) await this.leaveRoom(p);
        if (!p.avatar) throw new GameError('Önce karakterini seç.');
        await this.mutateRoom(msg.roomId, { t: 'requestJoin', pid: p.id, name: p.name, avatar: p.avatar });
        p.roomId = msg.roomId;
        await this.store.putPlayer(p);
        await this.setConnRoom(p.id, msg.roomId);
        return this.sendRoom(conn.id, msg.roomId);
      }

      case 'action': {
        const p = await this.mustPlayer(conn);
        if (p.roomId !== msg.roomId) throw new GameError('Bu masada değilsin.');
        if (msg.action.t === 'leave') return this.leaveRoom(p);
        await this.mutateRoom(msg.roomId, { ...msg.action, pid: p.id } as Cmd);
        return;
      }

      case 'tick':
        await this.mutateRoom(msg.roomId, { t: 'tick' });
        return;

      case 'createRoom': {
        const p = await this.mustMod(conn);
        const rooms = await this.store.listRooms();
        const used = new Set(rooms.map((r) => r.settings.sound));
        const sound = msg.sound ?? SOUNDS.find((s) => !used.has(s.id))?.id ?? SOUNDS[rooms.length % SOUNDS.length].id;
        const name = msg.name?.trim() || `Masa ${rooms.length + 1}`;
        const room = createRoom(newId(6), name, p.name, this.now(), sound);
        room.lastModAction = { by: p.name, what: 'masayı açtı', at: this.now() };
        await this.store.putRoomIfVersion(room, -1);
        conn.roomId = room.id;
        await this.store.putConn(conn);
        await this.send(conn.id, { type: 'roomCreated', roomId: room.id });
        await this.sendRoom(conn.id, room.id);
        await this.broadcastLobby();
        return;
      }

      case 'watchRoom': {
        await this.mustMod(conn);
        conn.roomId = msg.roomId;
        await this.store.putConn(conn);
        if (msg.roomId) return this.sendRoom(conn.id, msg.roomId);
        return;
      }

      case 'mod': {
        const p = await this.mustMod(conn);
        const room = await this.mutateRoom(msg.roomId, { ...msg.action, by: p.name } as Cmd);
        // Bağlantı yenilenip masa bilgisi kaybolduysa moderatörü masaya yeniden bağla ve güncel durumu gönder
        if (room && conn.roomId !== msg.roomId) {
          conn.roomId = msg.roomId;
          await this.store.putConn(conn);
          await this.sendRoom(conn.id, msg.roomId);
        }
        // Reddedilen / lobiden çıkarılan oyuncunun bağlantısını masadan ayır
        if ((msg.action.t === 'reject' || msg.action.t === 'kick') && room) {
          const pid = msg.action.pid;
          const still = room.players.some((s) => s.id === pid) || room.pending.some((s) => s.id === pid);
          if (!still) await this.detachPlayer(pid, room.id);
        }
        return;
      }

      case 'admin': {
        if (!conn.isAdmin) throw new GameError('Organizatör girişi gerekli.');
        const a = msg.action;
        if (a.a === 'setModPin') {
          const pin = String(a.pin).trim();
          if (pin.length < 4) throw new GameError('PIN en az 4 karakter olmalı.');
          await this.store.putConfig({ modPin: pin });
        } else if (a.a === 'deleteRoom') {
          const room = await this.store.getRoom(a.roomId);
          if (room) {
            await this.store.deleteRoom(room.id);
            for (const id of [...room.players.map((s) => s.id), ...room.pending.map((s) => s.id)])
              await this.detachPlayer(id, room.id);
            for (const c of await this.store.listConns())
              if (c.roomId === room.id) await this.store.putConn({ ...c, roomId: null });
            await this.broadcastLobby();
          }
        } else if (a.a === 'resetEvent') {
          const cfg = await this.config();
          await this.store.clearAll();
          await this.store.putConfig(cfg);
          await this.store.putConn(conn);
          await this.broadcastLobby();
        }
        return this.send(conn.id, { type: 'admin', state: await this.adminState() });
      }
    }
  }

  // ------------------------------------------------------------ oda değişimi

  /** Komutu iyimser kilitle uygular, sonra zamanlayıcı/istatistik/yayın işlerini yapar */
  async mutateRoom(roomId: string, cmd: Cmd): Promise<Room | null> {
    for (let attempt = 0; attempt < 10; attempt++) {
      const room = await this.store.getRoom(roomId);
      if (!room) throw new GameError('Masa bulunamadı.');
      const next = apply(room, cmd, { now: this.now(), rand: this.rand });
      if (!next) return room;
      next.version = room.version + 1;
      if (await this.store.putRoomIfVersion(next, room.version)) {
        await this.afterChange(room, next);
        return next;
      }
    }
    throw new GameError('Masa çok yoğun, tekrar dene.');
  }

  private async afterChange(prev: Room, next: Room) {
    if (next.phaseEndsAt != null && next.phaseEndsAt !== prev.phaseEndsAt) {
      await this.timers.schedule(next.id, next.phaseEndsAt);
    }
    if (next.phase === 'ended' && prev.phase !== 'ended') {
      const res = toResult(next);
      if (res) await this.store.addResult(res);
    }
    await this.broadcastRoom(next);
    if (JSON.stringify(summarize(prev)) !== JSON.stringify(summarize(next)) || next.phase === 'ended') {
      await this.broadcastLobby();
    }
  }

  private async leaveRoom(p: PlayerRec) {
    if (p.roomId) {
      try {
        await this.mutateRoom(p.roomId, { t: 'leave', pid: p.id });
      } catch (e) {
        if (!(e instanceof GameError) || e.message !== 'Masa bulunamadı.') throw e;
      }
    }
    await this.detachPlayer(p.id, p.roomId);
  }

  /** Oyuncunun masa bağını kopar, bağlantılarına haber ver */
  private async detachPlayer(pid: string, roomId: string | null) {
    const p = await this.store.getPlayer(pid);
    if (p && (roomId == null || p.roomId === roomId)) {
      p.roomId = null;
      await this.store.putPlayer(p);
    }
    for (const c of await this.store.listConns()) {
      if (c.playerId === pid && (roomId == null || c.roomId === roomId)) {
        await this.store.putConn({ ...c, roomId: null });
        await this.send(c.id, { type: 'leftRoom' });
      }
    }
    await this.sendLobbyToPlayer(pid);
  }

  private async setConnRoom(pid: string, roomId: string) {
    for (const c of await this.store.listConns())
      if (c.playerId === pid && c.roomId !== roomId) await this.store.putConn({ ...c, roomId });
  }

  // ------------------------------------------------------------ yayın

  private async send(connId: string, msg: ServerMsg) {
    const ok = await this.push.send(connId, msg);
    if (!ok) await this.dropConn(connId);
  }

  /** Bağlantıyı siler ve oyuncunun son görülme anını yazar */
  private async dropConn(connId: string) {
    const conn = await this.store.getConn(connId);
    await this.store.deleteConn(connId);
    if (conn?.playerId) await this.store.setLastSeen(conn.playerId, this.now());
  }

  /**
   * Sahibi AVATAR_IDLE_MS'den uzun süredir bağlı değilse ve bir masada oturmuyorsa karakteri bırakır.
   * `only` verilirse yalnızca o karaktere bakar. Bırakılan karakter varsa true.
   */
  private async freeIdleAvatars(only?: string): Promise<boolean> {
    const [claims, conns] = await Promise.all([this.store.listAvatarClaims(), this.store.listConns()]);
    const online = new Set(conns.map((c) => c.playerId).filter(Boolean));
    const suspects = claims.filter((c) => (!only || c.avatar === only) && !online.has(c.pid));
    const freed = await Promise.all(
      suspects.map(async (c) => {
        const [p, seen] = await Promise.all([this.store.getPlayer(c.pid), this.store.getLastSeen(c.pid)]);
        if (p) {
          if (this.now() - (seen ?? p.createdAt) < AVATAR_IDLE_MS) return false;
          if (p.roomId) {
            const room = await this.store.getRoom(p.roomId);
            if (room && (room.players.some((s) => s.id === p.id) || room.pending.some((s) => s.id === p.id))) return false;
          }
          if (p.avatar === c.avatar) {
            p.avatar = null;
            await this.store.putPlayer(p);
          }
        }
        await this.store.releaseAvatar(c.avatar, c.pid);
        this.log(`Karakter boşa çıktı: ${c.avatar} (${c.name}, ${Math.round(AVATAR_IDLE_MS / 3_600_000)} saattir yok)`);
        return true;
      }),
    );
    return freed.some(Boolean);
  }

  private roomMsg(room: Room, p: PlayerRec | null): ServerMsg {
    const inRoom = !!p && (room.players.some((s) => s.id === p.id) || room.pending.some((s) => s.id === p.id));
    return {
      type: 'room',
      room: roomView(room, inRoom ? p!.id : null),
      my: inRoom ? myView(room, p!.id) : null,
      mod: p?.isMod ? modView(room) : null,
      serverTime: this.now(),
    };
  }

  private async sendRoom(connId: string, roomId: string) {
    const [room, conn] = await Promise.all([this.store.getRoom(roomId), this.store.getConn(connId)]);
    if (!room) return this.send(connId, { type: 'leftRoom' });
    const p = conn?.playerId ? await this.store.getPlayer(conn.playerId) : null;
    await this.send(connId, this.roomMsg(room, p));
  }

  private async broadcastRoom(room: Room) {
    const conns = (await this.store.listConns()).filter((c) => c.roomId === room.id);
    const cache = new Map<string, PlayerRec | null>();
    await Promise.all(
      conns.map(async (c) => {
        let p: PlayerRec | null = null;
        if (c.playerId) {
          if (!cache.has(c.playerId)) cache.set(c.playerId, await this.store.getPlayer(c.playerId));
          p = cache.get(c.playerId)!;
        }
        await this.send(c.id, this.roomMsg(room, p));
      }),
    );
  }

  private async lobbyMsg(): Promise<ServerMsg> {
    const rooms = await this.store.listRooms();
    return { type: 'lobby', rooms: rooms.sort((a, b) => a.createdAt - b.createdAt).map(summarize) };
  }

  private async sendLobby(connId: string) {
    await this.send(connId, await this.lobbyMsg());
  }

  private async sendLobbyToPlayer(pid: string) {
    const msg = await this.lobbyMsg();
    for (const c of await this.store.listConns()) if (c.playerId === pid) await this.send(c.id, msg);
  }

  private async broadcastLobby() {
    const [msg, conns] = await Promise.all([this.lobbyMsg(), this.store.listConns()]);
    await Promise.all(conns.filter((c) => !c.isAdmin).map((c) => this.send(c.id, msg)));
    const admins = conns.filter((c) => c.isAdmin);
    if (admins.length) {
      const state = await this.adminState();
      await Promise.all(admins.map((c) => this.send(c.id, { type: 'admin', state })));
    }
  }

  private async welcome(conn: ConnRec, p: PlayerRec, full = true) {
    await this.send(conn.id, {
      type: 'welcome',
      me: { id: p.id, name: p.name, isMod: p.isMod, roomId: p.roomId, avatar: p.avatar ?? null },
      token: p.token,
      serverTime: this.now(),
    });
    if (!full) return;
    if (!p.avatar) await this.send(conn.id, await this.avatarsMsg());
    await this.sendLobby(conn.id);
    if (conn.roomId) await this.sendRoom(conn.id, conn.roomId);
  }

  private async avatarsMsg(): Promise<ServerMsg> {
    await this.freeIdleAvatars();
    const taken: Record<string, { pid: string; name: string }> = {};
    for (const c of await this.store.listAvatarClaims()) taken[c.avatar] = { pid: c.pid, name: c.name };
    return { type: 'avatars', taken };
  }

  /** Karakter seçmekte olan (masada olmayan) bağlantılara güncel listeyi gönder */
  private async broadcastAvatars() {
    const [msg, conns] = await Promise.all([this.avatarsMsg(), this.store.listConns()]);
    await Promise.all(conns.filter((c) => c.playerId && !c.roomId && !c.isAdmin).map((c) => this.send(c.id, msg)));
  }

  private async adminState(): Promise<AdminState> {
    const [cfg, rooms, results, conns] = await Promise.all([
      this.config(),
      this.store.listRooms(),
      this.store.listResults(),
      this.store.listConns(),
    ]);
    results.sort((a, b) => b.endedAt - a.endedAt);
    return {
      modPin: cfg.modPin,
      rooms: rooms.sort((a, b) => a.createdAt - b.createdAt).map(summarize),
      results,
      stats: computeStats(results),
      connected: conns.filter((c) => c.playerId).length,
    };
  }

  // ------------------------------------------------------------ yardımcılar

  private async config() {
    let cfg = await this.store.getConfig();
    if (!cfg) {
      cfg = { modPin: String(1000 + Math.floor(this.rand() * 9000)) };
      await this.store.putConfig(cfg);
    }
    return cfg;
  }

  private async mustPlayer(conn: ConnRec): Promise<PlayerRec> {
    const p = conn.playerId ? await this.store.getPlayer(conn.playerId) : null;
    if (!p) throw new GameError('Önce adını gir.');
    return p;
  }

  private async mustMod(conn: ConnRec): Promise<PlayerRec> {
    const p = await this.mustPlayer(conn);
    if (!p.isMod) throw new GameError('Bu işlem için moderatör yetkisi gerekli.');
    return p;
  }
}

function cleanName(raw: unknown): string {
  const name = String(raw ?? '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, LIMITS.playerNameMax);
  if (name.length < 2) throw new GameError('İsim en az 2 karakter olmalı.');
  return name;
}
