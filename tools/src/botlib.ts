import WebSocket from 'ws';
import { AVATAR_IDS, type ClientMsg, type MyView, type RoomView, type ServerMsg } from '@vk/shared';

export const WS_URL = process.env.WS_URL ?? 'ws://localhost:8787';
export const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
export const pick = <T>(a: T[]) => a[Math.floor(Math.random() * a.length)];

export const errors: string[] = [];
export const finished = new Map<string, { winner: string; days: number }>();

export class Bot {
  ws!: WebSocket;
  id: string | null = null;
  token: string | null = null;
  room: RoomView | null = null;
  my: MyView | null = null;
  lobby: { id: string; name: string }[] = [];
  avatar: string | null = null;
  handlers: ((m: ServerMsg) => void)[] = [];
  constructor(public name: string) {}

  open() {
    return new Promise<void>((resolve, reject) => {
      this.ws = new WebSocket(WS_URL);
      this.ws.on('open', () => resolve());
      this.ws.on('error', reject);
      this.ws.on('message', (d) => {
        const m = JSON.parse(d.toString()) as ServerMsg;
        if (m.type === 'welcome') {
          this.id = m.me.id;
          this.token = m.token;
          this.avatar = m.me.avatar;
        }
        if (m.type === 'lobby') this.lobby = m.rooms;
        if (m.type === 'room') {
          this.room = m.room;
          this.my = m.my;
        }
        if (m.type === 'error') errors.push(`${this.name}: ${m.message}`);
        this.handlers.forEach((h) => h(m));
      });
    });
  }
  send(m: ClientMsg) {
    this.ws.send(JSON.stringify(m));
  }
  wait(pred: (m: ServerMsg) => boolean, ms = 15000) {
    return new Promise<ServerMsg>((resolve, reject) => {
      const t = setTimeout(() => reject(new Error(`${this.name}: zaman aşımı`)), ms);
      const h = (m: ServerMsg) => {
        if (pred(m)) {
          clearTimeout(t);
          this.handlers = this.handlers.filter((x) => x !== h);
          resolve(m);
        }
      };
      this.handlers.push(h);
    });
  }
  async register() {
    await this.open();
    this.send({ type: 'hello' });
    await this.wait((m) => m.type === 'needName');
    // İsimler etkinlikte benzersiz: alınmışsa sonuna sayı ekleyip yeniden dene
    for (let i = 0; ; i++) {
      const res = this.wait((m) => m.type === 'welcome' || m.type === 'error');
      this.send({ type: 'register', name: i ? `${this.name} ${Math.floor(10 + Math.random() * 90)}` : this.name });
      if ((await res).type === 'welcome') break;
      if (i >= 5) throw new Error(`${this.name}: kayıt olunamadı`);
    }
    await this.chooseAvatar();
  }
  /** Boştaki karakterlerden birini kapmaya çalışır (yarış olursa yeniden dener) */
  async chooseAvatar() {
    for (let attempt = 0; attempt < 10 && !this.avatar; attempt++) {
      const list = this.wait((m) => m.type === 'avatars');
      this.send({ type: 'listAvatars' });
      const { taken } = (await list) as Extract<ServerMsg, { type: 'avatars' }>;
      const free = AVATAR_IDS.filter((a) => !taken[a]);
      if (!free.length) throw new Error('Boş karakter kalmadı');
      const res = this.wait((m) => (m.type === 'welcome' && !!m.me.avatar) || m.type === 'error');
      this.send({ type: 'setAvatar', avatar: pick(free) });
      await res;
    }
    if (!this.avatar) throw new Error(`${this.name}: karakter seçilemedi`);
  }
}

/** Oyuncu davranışı: sırası gelince rastgele ama geçerli seçimler yapar */
export function playerBrain(b: Bot) {
  const done = new Set<string>();
  b.handlers.push((m) => {
    if (m.type !== 'room' || !m.my?.seated) return;
    const r = m.room;
    const my = m.my;
    const key = (s: string) => `${r.gameNo}-${r.phaseNo}-${s}`;
    const act = (k: string, a: Extract<ClientMsg, { type: 'action' }>['action'], delay = 200 + Math.random() * 800) => {
      if (done.has(key(k))) return;
      done.add(key(k));
      setTimeout(() => b.send({ type: 'action', roomId: r.id, action: a }), delay);
    };
    const alive = r.players.filter((p) => p.alive);
    if (r.phase === 'night' && my.canActNight && !my.myNightPick) {
      const kind = r.night!.order[r.night!.stepIndex];
      const cands = alive.filter(
        (p) =>
          p.id !== my.id && !my.teammates.includes(p.id) && !(kind === 'doctor' && p.id === my.doctorBlocked),
      );
      if (cands.length) act('night', { t: 'nightPick', target: pick(cands).id });
    }
    // Silahşör bot: tartışmada %40 ihtimalle rastgele birini vurur (oyun başına bir kez)
    if (r.phase === 'discussion' && my.gun?.canShoot && Math.random() < 0.4) {
      const others = alive.filter((p) => p.id !== my.id);
      if (others.length) act('shoot', { t: 'shoot', target: pick(others).id }, 150);
    }
    if (r.phase === 'discussion' && my.alive && !my.discussChoice) act('discuss', { t: 'discuss', choice: 'end' }, 300 + Math.random() * 2000);
    if (r.phase === 'vote' && my.alive && !my.myVote) {
      const pool = alive.filter((p) => p.id !== my.id && (!r.vote!.candidates || r.vote!.candidates.includes(p.id)));
      act('vote', { t: 'vote', target: Math.random() < 0.1 || !pool.length ? 'skip' : pick(pool).id });
    }
  });
}

