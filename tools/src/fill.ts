/**
 * Bir masayı bot oyuncularla doldurur (arayüzü tek telefonla denemek için).
 * Kullanım: ROOM="Masa adı" COUNT=6 npx tsx src/fill.ts
 */
import type { ServerMsg } from '@vk/shared';
import { Bot, errors, playerBrain, sleep } from './botlib';

const ROOM = process.env.ROOM ?? '';
const COUNT = Number(process.env.COUNT ?? 6);

async function main() {
  const probe = new Bot('probe');
  await probe.open();
  probe.send({ type: 'hello' });
  const lobby = (await probe.wait((m) => m.type === 'lobby')) as Extract<ServerMsg, { type: 'lobby' }>;
  const room = lobby.rooms.filter((r) => r.name === ROOM).pop();
  if (!room) throw new Error(`Masa bulunamadı: "${ROOM}". Açık masalar: ${lobby.rooms.map((r) => r.name).join(', ')}`);
  probe.ws.close();
  for (let i = 0; i < COUNT; i++) {
    const b = new Bot(`Bot ${i + 1}`);
    await b.register();
    playerBrain(b);
    b.send({ type: 'joinRoom', roomId: room.id });
    await sleep(100);
  }
  console.log(`${COUNT} bot "${ROOM}" masasına katılma isteği gönderdi. Moderatör ekranından onaylayın. (Ctrl+C ile çıkış)`);
  setInterval(() => errors.length && console.log(errors.splice(0).join('\n')), 2000);
}
main().catch((e) => {
  console.error(e);
  process.exit(1);
});
