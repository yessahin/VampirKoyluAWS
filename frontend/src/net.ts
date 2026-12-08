import { useSyncExternalStore } from 'react';
import type { AdminState, ClientMsg, Me, ModView, MyView, RoomSummary, RoomView, ServerMsg } from '@vk/shared';

export interface RoomState {
  room: RoomView;
  my: MyView | null;
  mod: ModView | null;
}

export interface NetState {
  status: 'connecting' | 'open' | 'closed';
  me: Me | null;
  needName: boolean;
  lobby: RoomSummary[];
  rooms: Record<string, RoomState>;
  admin: AdminState | null;
  /** Etkinlikte alınmış karakterler (avatar id -> sahibi) */
  avatars: Record<string, { pid: string; name: string }>;
  /** Moderatörün az önce açtığı masa */
  createdRoom: string | null;
  error: { message: string; at: number } | null;
  /** sunucu saati - yerel saat (ms) */
  offset: number;
}

const LS_KEY = 'vk-player';

async function resolveWsUrl(): Promise<string> {
  const env = import.meta.env.VITE_WS_URL as string | undefined;
  if (env) return env;
  try {
    const r = await fetch('/config.json', { cache: 'no-store' });
    if (r.ok) {
      const c = await r.json();
      if (c.wsUrl) return c.wsUrl;
    }
  } catch {
    /* yerel geliştirme */
  }
  return `${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/ws`;
}

class Client {
  state: NetState = {
    status: 'connecting',
    me: null,
    needName: false,
    lobby: [],
    rooms: {},
    admin: null,
    avatars: {},
    createdRoom: null,
    error: null,
    offset: 0,
  };
  private ws: WebSocket | null = null;
  private listeners = new Set<() => void>();
  private retry = 0;
  /** Saat eşitleme ölçümleri (at: yerel ölçüm zamanı) */
  private samples: { rtt: number; offset: number; at: number }[] = [];
  private lastPhase = '';
  private onceAfterOpen: ClientMsg[] = [];
  /** Moderatörün izlediği masa: bağlantı koparsa yeniden bağlanınca sunucuya tekrar bildirilir */
  private watched: string | null = null;
  private rewatch = false;
  private lastTick = 0;

  constructor() {
    this.connect();
    setInterval(() => this.ping(), 20_000);
    setInterval(() => this.checkTick(), 500);
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState !== 'visible') return;
      if (this.state.status === 'closed') this.connect();
      // Telefon kilitten dönünce saati yeniden eşitle (uykuda yerel saat düzeltilmiş olabilir)
      else this.syncBurst();
    });
  }

  subscribe = (fn: () => void) => {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  };
  getState = () => this.state;
  private set(patch: Partial<NetState>) {
    this.state = { ...this.state, ...patch };
    this.listeners.forEach((l) => l());
  }

  serverNow = () => Date.now() + this.state.offset;

  private async connect() {
    this.set({ status: 'connecting' });
    const url = await resolveWsUrl();
    const ws = new WebSocket(url);
    this.ws = ws;
    ws.onopen = () => {
      this.retry = 0;
      this.rewatch = true;
      this.set({ status: 'open' });
      const saved = JSON.parse(localStorage.getItem(LS_KEY) ?? 'null');
      this.raw({ type: 'hello', playerId: saved?.id, token: saved?.token });
      this.syncBurst(6);
      const q = this.onceAfterOpen;
      this.onceAfterOpen = [];
      q.forEach((m) => this.raw(m));
    };
    ws.onmessage = (e) => this.onMessage(JSON.parse(e.data));
    ws.onclose = () => {
      if (this.ws !== ws) return;
      this.set({ status: 'closed' });
      const delay = Math.min(8000, 500 * 2 ** this.retry++);
      setTimeout(() => this.state.status === 'closed' && this.connect(), delay);
    };
  }

  private raw(msg: ClientMsg) {
    if (this.ws?.readyState === WebSocket.OPEN) this.ws.send(JSON.stringify(msg));
  }

  /** Moderatör masa listesine döndü: yeniden bağlanınca o masayı tekrar izleme */
  unwatch = () => {
    this.watched = null;
  };

  send = (msg: ClientMsg) => {
    if (msg.type === 'watchRoom') this.watched = msg.roomId;
    if (this.ws?.readyState === WebSocket.OPEN) this.raw(msg);
    else this.onceAfterOpen.push(msg);
  };

  /**
   * Arka arkaya birkaç ping: en kısa gidiş-dönüşlü ölçüm en doğru saat farkını verir.
   * Bağlanınca, kilitten dönünce ve her yeni aşamada (tanışma, gece...) yapılır; böylece aynı
   * masadaki telefonlar sıra değişimlerini aynı anda gösterir.
   */
  private syncBurst(n = 4) {
    for (let i = 0; i < n; i++) setTimeout(() => this.ping(), i * 150);
  }

  private ping() {
    this.raw({ type: 'ping', t: Date.now() });
  }

  /** Süre dolduğunda sunucuyu dürt (asıl zamanlayıcı sunucuda; bu yedek) */
  private checkTick() {
    const now = this.serverNow();
    for (const rs of Object.values(this.state.rooms)) {
      const end = rs.room.phaseEndsAt;
      if (end && now > end + 700 && Date.now() - this.lastTick > 2500) {
        this.lastTick = Date.now();
        this.raw({ type: 'tick', roomId: rs.room.id });
      }
    }
  }

  private onMessage(m: ServerMsg) {
    switch (m.type) {
      case 'pong': {
        const rtt = Date.now() - m.t;
        const at = Date.now();
        // Son 2 dakikanın en iyi ölçümü (eski ölçümler, yerel saat sonradan düzeltilmişse yanıltır)
        this.samples = [...this.samples, { rtt, offset: m.serverTime - (m.t + rtt / 2), at }].filter((s) => at - s.at < 120_000).slice(-24);
        const best = [...this.samples].sort((a, b) => a.rtt - b.rtt)[0];
        this.set({ offset: best.offset });
        break;
      }
      case 'welcome':
        localStorage.setItem(LS_KEY, JSON.stringify({ id: m.me.id, token: m.token }));
        this.set({ me: m.me, needName: false });
        // Yeni bağlantıda sunucu izlenen masayı bilmez: hello işlendikten sonra yeniden izle
        if (this.rewatch) {
          this.rewatch = false;
          if (this.watched && m.me.isMod) this.raw({ type: 'watchRoom', roomId: this.watched });
        }
        break;
      case 'needName':
        localStorage.removeItem(LS_KEY);
        this.set({ me: null, needName: true });
        break;
      case 'lobby':
        this.set({ lobby: m.rooms });
        break;
      case 'room': {
        const me = this.state.me;
        // Aşama değişti: zamanlamaya bağlı ekranlar (tanışma sırası, gece sesleri) için saati tazele
        const phaseKey = `${m.room.id}:${m.room.gameNo}:${m.room.phase}`;
        if (phaseKey !== this.lastPhase) {
          this.lastPhase = phaseKey;
          if (m.room.phase === 'roles' || m.room.phase === 'intro' || m.room.phase === 'night') this.syncBurst(3);
        }
        const mine = !!m.my && (m.my.seated || m.my.pending);
        this.set({
          rooms: { ...this.state.rooms, [m.room.id]: { room: m.room, my: m.my, mod: m.mod } },
          me: me && mine && me.roomId !== m.room.id ? { ...me, roomId: m.room.id } : me,
        });
        break;
      }
      case 'leftRoom': {
        const me = this.state.me;
        const rooms = { ...this.state.rooms };
        if (me?.roomId) delete rooms[me.roomId];
        this.set({ me: me ? { ...me, roomId: null } : me, rooms });
        break;
      }
      case 'roomCreated':
        this.set({ createdRoom: m.roomId });
        break;
      case 'avatars':
        this.set({ avatars: m.taken });
        break;
      case 'admin':
        this.set({ admin: m.state });
        break;
      case 'error':
        this.set({ error: { message: m.message, at: Date.now() } });
        break;
    }
  }

  logout() {
    localStorage.removeItem(LS_KEY);
    location.reload();
  }
}

export const client = new Client();

export function useNet(): NetState {
  return useSyncExternalStore(client.subscribe, client.getState);
}
