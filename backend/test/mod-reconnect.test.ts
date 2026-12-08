import { describe, expect, it } from 'vitest';
import type { ServerMsg } from '@vk/shared';
import { App } from '../src/app';
import { MemoryStore } from '../src/memory';

describe('moderatör bağlantısı yenilenince', () => {
  it('masaya komut gönderince masaya yeniden bağlanır ve güncel durumu alır', async () => {
    const store = new MemoryStore();
    store.config = { modPin: '1234' };
    const inbox = new Map<string, ServerMsg[]>();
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
      { adminKey: async () => 'admin', now: () => 1_000_000, log: () => {} },
    );
    const send = (c: string, m: object) => app.onMessage(c, JSON.stringify(m));
    const last = <T extends ServerMsg['type']>(c: string, t: T) =>
      (inbox.get(c) ?? []).filter((m) => m.type === t).pop() as Extract<ServerMsg, { type: T }> | undefined;

    await app.onConnect('m1');
    await send('m1', { type: 'register', name: 'Mod' });
    const w = last('m1', 'welcome')!;
    await send('m1', { type: 'modLogin', pin: '1234' });
    await send('m1', { type: 'createRoom', name: 'Masa' });
    const roomId = last('m1', 'roomCreated')!.roomId;

    // Bağlantı kopar, yeni bağlantı sadece hello gönderir (masayı izlediğini bildirmez)
    await app.onDisconnect('m1');
    await app.onConnect('m2');
    await send('m2', { type: 'hello', playerId: w.me.id, token: w.token });
    expect(store.conns.get('m2')!.roomId).toBeNull();

    await send('m2', { type: 'mod', roomId, action: { t: 'settings', settings: { voteSec: 30 } } });
    expect(store.conns.get('m2')!.roomId).toBe(roomId);
    expect(last('m2', 'room')!.room.settings.voteSec).toBe(30);
  });
});
