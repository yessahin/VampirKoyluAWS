import { describe, expect, it } from 'vitest';
import type { ServerMsg } from '@vk/shared';
import { App } from '../src/app';
import { MemoryStore } from '../src/memory';

describe('benzersiz isim', () => {
  it('aynı isim (büyük/küçük harf farkıyla da) ikinci kez alınamaz, sayı eklenince olur', async () => {
    const store = new MemoryStore();
    const inbox = new Map<string, ServerMsg[]>();
    const app = new App(
      store,
      {
        async send(connId, msg) {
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

    for (const c of ['c1', 'c2']) await app.onConnect(c);
    await send('c1', { type: 'register', name: 'Eren' });
    expect(last('c1', 'welcome')!.me.name).toBe('Eren');

    await send('c2', { type: 'register', name: '  eren ' });
    expect(last('c2', 'welcome')).toBeUndefined();
    expect(last('c2', 'error')!.message).toMatch(/alınmış.*eren52/);

    await send('c2', { type: 'register', name: 'eren52' });
    expect(last('c2', 'welcome')!.me.name).toBe('eren52');
  });
});
