import { describe, expect, it } from 'vitest';
import { AVATAR_IDS, type Room, type ServerMsg } from '@vk/shared';
import { AVATAR_IDLE_MS, App } from '../src/app';
import { MemoryStore } from '../src/memory';

const HOUR = 60 * 60 * 1000;

function setup() {
  const store = new MemoryStore();
  const inbox = new Map<string, ServerMsg[]>();
  let now = 1_000_000;
  const app = new App(
    store,
    {
      async send(connId, msg) {
        if (!store.conns.has(connId)) return false;
        inbox.set(connId, [...(inbox.get(connId) ?? []), msg as ServerMsg]);
        return true;
      },
    },
    { async schedule() {} },
    { adminKey: async () => 'admin', now: () => now, log: () => {} },
  );
  const last = <T extends ServerMsg['type']>(connId: string, type: T) =>
    (inbox.get(connId) ?? []).filter((m) => m.type === type).pop() as Extract<ServerMsg, { type: T }> | undefined;
  const send = (connId: string, msg: object) => app.onMessage(connId, JSON.stringify(msg));

  /** Bağlanıp kayıt olan ve karakter seçen oyuncu */
  async function player(connId: string, name: string, avatar?: string) {
    await app.onConnect(connId);
    await send(connId, { type: 'register', name });
    const w = last(connId, 'welcome')!;
    if (avatar) await send(connId, { type: 'setAvatar', avatar });
    return { id: w.me.id, token: w.token };
  }
  return { store, app, send, last, player, advance: (ms: number) => (now += ms) };
}

const BAT = AVATAR_IDS[0];

describe('karakter sahipliğinin düşmesi', () => {
  it('sahibi 3 saattir bağlı değilse karakter başkasına geçer, sahibi dönünce yeniden seçer', async () => {
    const t = setup();
    const ali = await t.player('c1', 'Ali', BAT);
    expect(t.last('c1', 'welcome')!.me.avatar).toBe(BAT);
    await t.app.onDisconnect('c1');

    await t.player('c2', 'Ayşe');
    t.advance(AVATAR_IDLE_MS - HOUR);
    await t.send('c2', { type: 'setAvatar', avatar: BAT });
    expect(t.last('c2', 'error')?.message).toMatch(/başkası aldı/);

    t.advance(HOUR + 1);
    await t.send('c2', { type: 'setAvatar', avatar: BAT });
    expect(t.last('c2', 'welcome')!.me.avatar).toBe(BAT);

    // Ali dönünce karaktersiz karşılanır ve karakter Ayşe'de görünür
    await t.app.onConnect('c3');
    await t.send('c3', { type: 'hello', playerId: ali.id, token: ali.token });
    expect(t.last('c3', 'welcome')!.me.avatar).toBeNull();
    expect(t.last('c3', 'avatars')!.taken[BAT].name).toBe('Ayşe');
  });

  it('bağlantısı açık olan oyuncunun karakteri düşmez', async () => {
    const t = setup();
    await t.player('c1', 'Ali', BAT);
    await t.player('c2', 'Ayşe');
    t.advance(AVATAR_IDLE_MS * 2);
    await t.send('c2', { type: 'setAvatar', avatar: BAT });
    expect(t.last('c2', 'error')?.message).toMatch(/başkası aldı/);
  });

  it('masada oturan oyuncunun karakteri bağlantısı kopsa da düşmez', async () => {
    const t = setup();
    const ali = await t.player('c1', 'Ali', BAT);
    const p = (await t.store.getPlayer(ali.id))!;
    p.roomId = 'r1';
    await t.store.putPlayer(p);
    t.store.rooms.set('r1', { id: 'r1', players: [{ id: ali.id }], pending: [] } as unknown as Room);
    await t.app.onDisconnect('c1');

    await t.player('c2', 'Ayşe');
    t.advance(AVATAR_IDLE_MS * 2);
    await t.send('c2', { type: 'setAvatar', avatar: BAT });
    expect(t.last('c2', 'error')?.message).toMatch(/başkası aldı/);
  });

  it('karakter listesi açılınca süresi dolan karakterler boşta görünür', async () => {
    const t = setup();
    await t.player('c1', 'Ali', BAT);
    await t.app.onDisconnect('c1');
    await t.player('c2', 'Ayşe');
    t.advance(AVATAR_IDLE_MS + 1);
    await t.send('c2', { type: 'listAvatars' });
    expect(t.last('c2', 'avatars')!.taken[BAT]).toBeUndefined();
  });
});
