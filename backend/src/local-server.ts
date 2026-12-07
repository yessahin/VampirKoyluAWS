/**
 * Yerel geliştirme sunucusu: AWS olmadan aynı uygulama mantığını çalıştırır.
 * WebSocket: ws://<makine-ip>:8787  — organizatör anahtarı: ADMIN_KEY (varsayılan "admin")
 */
import { WebSocketServer, type WebSocket } from 'ws';
import { App, newId } from './app';
import { MemoryStore } from './memory';

const PORT = Number(process.env.PORT ?? 8787);
const ADMIN_KEY = process.env.ADMIN_KEY ?? 'admin';

const sockets = new Map<string, WebSocket>();
const timers = new Map<string, NodeJS.Timeout>();
const store = new MemoryStore();
if (process.env.MOD_PIN) store.config = { modPin: process.env.MOD_PIN };

const app = new App(
  store,
  {
    async send(connId, msg) {
      const ws = sockets.get(connId);
      if (!ws || ws.readyState !== ws.OPEN) return false;
      ws.send(JSON.stringify(msg));
      return true;
    },
  },
  {
    async schedule(roomId, at) {
      clearTimeout(timers.get(roomId));
      timers.set(
        roomId,
        setTimeout(() => app.onTimer(roomId).catch((e) => console.error('timer', e)), Math.max(0, at - Date.now())),
      );
    },
  },
  { adminKey: async () => ADMIN_KEY },
);

// Aynı bağlantının mesajlarını sırayla işle (Lambda'daki gibi yarış durumlarını motor kilidi çözer)
const queues = new Map<string, Promise<void>>();
const enqueue = (id: string, fn: () => Promise<void>) => {
  const p = (queues.get(id) ?? Promise.resolve()).then(fn).catch((e) => console.error(e));
  queues.set(id, p);
};

const wss = new WebSocketServer({ port: PORT });
wss.on('connection', (ws) => {
  const id = newId();
  sockets.set(id, ws);
  enqueue(id, () => app.onConnect(id));
  ws.on('message', (data) => enqueue(id, () => app.onMessage(id, data.toString())));
  ws.on('close', () => {
    sockets.delete(id);
    enqueue(id, () => app.onDisconnect(id));
  });
});

const pinInfo = store.config ? `moderatör PIN: ${store.config.modPin}` : 'moderatör PIN: organizatör panelinde';
console.log(`Vampir Köylü yerel sunucu ws://localhost:${PORT}  (organizatör anahtarı: ${ADMIN_KEY}, ${pinInfo})`);
