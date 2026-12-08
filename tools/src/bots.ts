/**
 * Uçtan uca yük/simülasyon testi: 1 organizatör + 5 moderatör + 45 oyuncu.
 * Kullanım:  WS_URL=ws://localhost:8787 ADMIN_KEY=admin npm run bots
 *            (AWS için WS_URL=wss://... ve ADMIN_KEY=<secrets manager değeri>)
 */
import type { ServerMsg } from '@vk/shared';
import { Bot, errors, finished, playerBrain, sleep } from './botlib';

const ADMIN_KEY = process.env.ADMIN_KEY ?? 'admin';
const TABLES = Number(process.env.TABLES ?? 5);
const PER_TABLE = Number(process.env.PER_TABLE ?? 9);

/** Moderatör davranışı: onaylar, başlatır, gece adımlarını hızlandırır */
function modBrain(b: Bot, roomId: string, expected: number) {
  const done = new Set<string>();
  b.handlers.push((m) => {
    if (m.type !== 'room' || m.room.id !== roomId) return;
    const r = m.room;
    const once = (k: string, fn: () => void, delay = 300) => {
      if (done.has(k)) return;
      done.add(k);
      setTimeout(fn, delay);
    };
    for (const p of m.mod?.pending ?? []) once('ap' + p.id, () => b.send({ type: 'mod', roomId, action: { t: 'approve', pid: p.id } }), 100);
    if (r.phase === 'lobby' && r.players.length === expected && m.mod?.startProblems.length === 0)
      once('start' + r.gameNo, () => b.send({ type: 'mod', roomId, action: { t: 'start' } }), 500);
    if (r.phase === 'roles' || r.phase === 'intro') once('intro' + r.phaseNo, () => b.send({ type: 'mod', roomId, action: { t: 'advance' } }), 1000);
    // Gece adımlarını 3 sn sonra ilerlet (gerçek oyunda süre dolar; test hızlansın)
    if (r.phase === 'night' && r.night!.stepIndex >= 0)
      once('n' + r.phaseNo, () => b.send({ type: 'mod', roomId, action: { t: 'advance' } }), 3000);
    if (r.phase === 'ended' && r.ended) {
      finished.set(roomId, { winner: r.ended.winner, days: r.day });
    }
  });
}

async function main() {
  const t0 = Date.now();
  const admin = new Bot('Organizatör');
  await admin.open();
  admin.send({ type: 'adminLogin', key: ADMIN_KEY });
  const st = (await admin.wait((m) => m.type === 'admin')) as Extract<ServerMsg, { type: 'admin' }>;
  const pin = st.state.modPin;
  console.log(`Organizatör girişi tamam, moderatör PIN: ${pin}`);

  const mods: Bot[] = [];
  const roomIds: string[] = [];
  for (let i = 0; i < TABLES; i++) {
    const m = new Bot(`Mod${i + 1}`);
    await m.register();
    m.send({ type: 'modLogin', pin });
    await m.wait((x) => x.type === 'welcome' && x.me.isMod);
    m.send({ type: 'createRoom', name: `Bot Masa ${i + 1}` });
    const rm = (await m.wait((x) => x.type === 'room')) as Extract<ServerMsg, { type: 'room' }>;
    roomIds.push(rm.room.id);
    modBrain(m, rm.room.id, PER_TABLE);
    mods.push(m);
  }
  console.log(`${TABLES} masa açıldı`);

  const players: Bot[] = [];
  await Promise.all(
    Array.from({ length: TABLES * PER_TABLE }, async (_, i) => {
      await sleep(i * 30);
      const p = new Bot(`Oyuncu${i + 1}`);
      await p.register();
      playerBrain(p);
      p.send({ type: 'joinRoom', roomId: roomIds[i % TABLES] });
      players.push(p);
    }),
  );
  console.log(`${players.length} oyuncu bağlandı ve masalara katılma isteği gönderdi`);

  // Kopma/yeniden bağlanma testi: bir oyuncunun bağlantısını kapat, aynı kimlikle geri gel
  let reconnectOk = false;
  setTimeout(async () => {
    const p = players[0];
    console.log(`
${p.name} bağlantısı koparılıyor (yeniden bağlanma testi)…`);
    p.ws.removeAllListeners('message');
    p.ws.close();
    await sleep(1000);
    const handlers = p.handlers;
    p.handlers = [];
    await p.open();
    p.handlers = handlers;
    p.send({ type: 'hello', playerId: p.id!, token: p.token! });
    await p.wait((m) => m.type === 'room' && !!m.my?.seated);
    reconnectOk = true;
    console.log(`${p.name} aynı kimlikle masasına geri döndü ✓`);
  }, 8000);

  const deadline = Date.now() + 15 * 60_000;
  while (finished.size < TABLES && Date.now() < deadline) {
    await sleep(2000);
    const phases = mods.map((m) => (m.room ? `${m.room.name.replace('Bot Masa ', 'M')}:${m.room.phase}${m.room.day ? '/' + m.room.day : ''}` : '-'));
    process.stdout.write(`\r[${Math.round((Date.now() - t0) / 1000)}s] ${phases.join('  ')}   `);
  }
  console.log('\n');
  for (const [id, f] of finished) console.log(`Masa ${roomIds.indexOf(id) + 1}: ${f.winner} kazandı (${f.days}. gün)`);
  admin.send({ type: 'admin', action: { a: 'refresh' } });
  const fin = (await admin.wait((m) => m.type === 'admin')) as Extract<ServerMsg, { type: 'admin' }>;
  console.log(`İstatistik: ${fin.state.stats.games} oyun, kazananlar ${JSON.stringify(fin.state.stats.wins)}`);
  const unexpected = errors.filter((e) => !/sıran değil|zaten|Geçersiz hedef|Şu an|başkası aldı|Ölüler oyuna katılamaz/.test(e));
  console.log(`Sunucu hata mesajı: ${errors.length} (beklenmeyen: ${unexpected.length})`);
  unexpected.slice(0, 10).forEach((e) => console.log('  ' + e));
  console.log(`Yeniden bağlanma: ${reconnectOk ? 'tamam' : 'BAŞARISIZ'}`);
  const ok = finished.size === TABLES && unexpected.length === 0 && reconnectOk;
  console.log(ok ? '✅ BAŞARILI' : '❌ BAŞARISIZ');
  process.exit(ok ? 0 : 1);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
