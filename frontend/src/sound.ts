import type { SoundId } from '@vk/shared';

/**
 * Masa sinyal sesleri — Web Audio ile sentezlenir (ses dosyası yok).
 * Tarayıcılar sesi ancak bir dokunuştan sonra açar: unlockAudio() bir düğme tıklamasında çağrılmalı.
 */
let ctx: AudioContext | null = null;

/**
 * iOS: ekran kilitlenip açılınca bağlam "running" görünse bile sessiz kalabiliyor (ikinci oyunda yaşandı).
 * Bu yüzden iPhone'da sayfa arka plana gidip dönünce bağlamı "bayat" say: "Ses kapalı" uyarısı çıkar ve
 * ilk dokunuşta yeni bir AudioContext kur (iOS sadece dokunuş içinde kurulan bağlamı açar).
 */
let stale = false;
let hiddenAt = 0;
const isIOS =
  typeof navigator !== 'undefined' &&
  (/iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.userAgent.includes('Macintosh') && navigator.maxTouchPoints > 1));

export function audioReady() {
  return !!ctx && ctx.state === 'running' && !stale;
}

function silentBlip(c: AudioContext) {
  const b = c.createBuffer(1, 1, 22050);
  const s = c.createBufferSource();
  s.buffer = b;
  s.connect(c.destination);
  s.start();
}

/** Eski bağlamı kapatıp yenisini kur — sadece dokunuş içinde çağrılmalı */
function rebuild() {
  const old = ctx;
  ctx = new AudioContext();
  stale = false;
  old?.close().catch(() => {});
  ctx.resume().catch(() => {});
  silentBlip(ctx);
  loadRooster();
}

/** Herhangi bir dokunuşta: bağlam askıda/bayatsa yeniden aç ya da yeniden kur */
function wakeAudio() {
  if (!ctx) return;
  if (stale || ctx.state === 'closed' || (ctx.state as string) === 'interrupted') return rebuild();
  if (ctx.state === 'running') return;
  ctx.resume().catch(() => {});
  silentBlip(ctx);
  loadRooster();
}
if (typeof document !== 'undefined') {
  for (const ev of ['touchend', 'click', 'pointerdown', 'keydown']) document.addEventListener(ev, wakeAudio, { capture: true, passive: true });
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) {
      hiddenAt = Date.now();
      return;
    }
    if (ctx && isIOS && hiddenAt && Date.now() - hiddenAt > 1500) stale = true;
    if (ctx && !stale && ctx.state !== 'running') ctx.resume().catch(() => {});
  });
}

/** Ses bağlamı askıdaysa açmayı dener, açılınca çalar */
export function playWhenReady(play: () => void) {
  if (!ctx) return;
  if (ctx.state === 'running') return play();
  ctx
    .resume()
    .then(() => ctx?.state === 'running' && play())
    .catch(() => {});
}

export async function unlockAudio() {
  // iOS: sessiz anahtarı açıkken de çalabilsin (Safari 17+)
  const nav = navigator as Navigator & { audioSession?: { type: string } };
  if (nav.audioSession) {
    try {
      nav.audioSession.type = 'playback';
    } catch {
      /* desteklenmiyor */
    }
  }
  if (!ctx || stale || ctx.state === 'closed' || (ctx.state as string) === 'interrupted') rebuild();
  const c = ctx!;
  if (c.state !== 'running') await c.resume().catch(() => {});
  silentBlip(c);
  loadRooster();
}

function tone(
  c: AudioContext,
  t: number,
  opts: { freq: number; to?: number; type?: OscillatorType; dur: number; gain?: number; attack?: number; dest?: AudioNode },
) {
  const o = c.createOscillator();
  const g = c.createGain();
  o.type = opts.type ?? 'sine';
  o.frequency.setValueAtTime(opts.freq, t);
  if (opts.to) o.frequency.exponentialRampToValueAtTime(opts.to, t + opts.dur);
  const peak = opts.gain ?? 0.3;
  const a = opts.attack ?? 0.005;
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(peak, t + a);
  g.gain.exponentialRampToValueAtTime(0.0001, t + opts.dur);
  o.connect(g).connect(opts.dest ?? c.destination);
  o.start(t);
  o.stop(t + opts.dur + 0.05);
}

function noise(c: AudioContext, t: number, dur: number, gain: number, freq: number) {
  const buf = c.createBuffer(1, Math.floor(c.sampleRate * dur), c.sampleRate);
  const d = buf.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  const s = c.createBufferSource();
  s.buffer = buf;
  const f = c.createBiquadFilter();
  f.type = 'lowpass';
  f.frequency.value = freq;
  const g = c.createGain();
  g.gain.setValueAtTime(gain, t);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  s.connect(f).connect(g).connect(c.destination);
  s.start(t);
}

/** Her sesin yaklaşık süresi (sn) — üçlü sabah sinyalinde aralık için */
const LENGTH: Record<SoundId, number> = {
  bell: 1.3,
  gong: 1.8,
  owl: 1.1,
  drum: 0.8,
  chime: 0.9,
  wolf: 1.5,
  horn: 1.0,
  marimba: 0.8,
};

const SYNTH: Record<SoundId, (c: AudioContext, t: number) => void> = {
  bell: (c, t) => {
    tone(c, t, { freq: 880, dur: 1.3, gain: 0.35 });
    tone(c, t, { freq: 880 * 2.76, dur: 0.6, gain: 0.12 });
    tone(c, t, { freq: 880 * 5.4, dur: 0.3, gain: 0.05 });
  },
  gong: (c, t) => {
    tone(c, t, { freq: 110, dur: 1.8, gain: 0.45, attack: 0.02 });
    tone(c, t, { freq: 167, dur: 1.4, gain: 0.2, attack: 0.02 });
    tone(c, t, { freq: 231, dur: 1.0, gain: 0.12, attack: 0.02 });
  },
  owl: (c, t) => {
    tone(c, t, { freq: 420, to: 360, dur: 0.4, gain: 0.4, attack: 0.06 });
    tone(c, t + 0.55, { freq: 400, to: 330, dur: 0.5, gain: 0.4, attack: 0.06 });
  },
  drum: (c, t) => {
    for (const dt of [0, 0.25]) {
      tone(c, t + dt, { freq: 140, to: 50, dur: 0.35, gain: 0.7 });
      noise(c, t + dt, 0.12, 0.25, 900);
    }
  },
  chime: (c, t) => {
    [1318, 1568, 2093].forEach((f, i) => tone(c, t + i * 0.13, { freq: f, type: 'triangle', dur: 0.5, gain: 0.22 }));
  },
  wolf: (c, t) => {
    const o = c.createOscillator();
    const g = c.createGain();
    const f = c.createBiquadFilter();
    const lfo = c.createOscillator();
    const lg = c.createGain();
    o.type = 'sawtooth';
    f.type = 'lowpass';
    f.frequency.value = 1400;
    o.frequency.setValueAtTime(320, t);
    o.frequency.exponentialRampToValueAtTime(620, t + 0.6);
    o.frequency.exponentialRampToValueAtTime(420, t + 1.4);
    lfo.frequency.value = 6;
    lg.gain.value = 12;
    lfo.connect(lg).connect(o.frequency);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.25, t + 0.15);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 1.5);
    o.connect(f).connect(g).connect(c.destination);
    o.start(t);
    lfo.start(t);
    o.stop(t + 1.55);
    lfo.stop(t + 1.55);
  },
  horn: (c, t) => {
    const f = c.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.value = 1200;
    f.connect(c.destination);
    tone(c, t, { freq: 220, type: 'sawtooth', dur: 0.4, gain: 0.25, attack: 0.04, dest: f });
    tone(c, t + 0.45, { freq: 330, type: 'sawtooth', dur: 0.5, gain: 0.25, attack: 0.04, dest: f });
  },
  marimba: (c, t) => {
    for (const [dt, fr] of [
      [0, 523],
      [0.18, 659],
      [0.36, 784],
    ] as const) {
      tone(c, t + dt, { freq: fr, dur: 0.4, gain: 0.35 });
      tone(c, t + dt, { freq: fr * 4, dur: 0.08, gain: 0.08 });
    }
  },
};

/** Sesi `delaySec` saniye sonra `times` kez çal */
export function playSound(id: SoundId, times = 1, delaySec = 0) {
  if (!ctx) return;
  const c = ctx;
  const gap = LENGTH[id] + 0.25;
  for (let i = 0; i < times; i++) SYNTH[id](c, c.currentTime + 0.02 + delaySec + i * gap);
}

/** Horozun tek hecesi: testere dalga + boğaz rezonansı (bant geçiren) + titreşim */
function crowSyllable(c: AudioContext, t: number, from: number, peak: number, to: number, dur: number, gain: number) {
  const o = c.createOscillator();
  const f = c.createBiquadFilter();
  const g = c.createGain();
  const lfo = c.createOscillator();
  const lg = c.createGain();
  o.type = 'sawtooth';
  o.frequency.setValueAtTime(from, t);
  o.frequency.exponentialRampToValueAtTime(peak, t + dur * 0.35);
  o.frequency.exponentialRampToValueAtTime(to, t + dur);
  f.type = 'bandpass';
  f.frequency.value = 1500;
  f.Q.value = 1.2;
  lfo.frequency.value = 28;
  lg.gain.value = peak * 0.025;
  lfo.connect(lg).connect(o.frequency);
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(gain, t + 0.03);
  g.gain.setValueAtTime(gain, t + dur * 0.8);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(f).connect(g).connect(c.destination);
  o.start(t);
  lfo.start(t);
  o.stop(t + dur + 0.05);
  lfo.stop(t + dur + 0.05);
}

/** Sabah sinyali: horoz ötüşü ("kuk-ku-ri-kuuu") */
/**
 * Sabah: gerçek horoz kaydı (public/sounds/rooster.mp3, Wikimedia Commons, kamu malı).
 * Dosya baytları bir kez indirilir; her AudioContext için ayrı çözülür (iOS bağlamı yeniden kurulabilir).
 */
let roosterBytes: Promise<ArrayBuffer | null> | null = null;
let roosterBuf: { c: AudioContext; buf: AudioBuffer } | null = null;
const ROOSTER_MAX_SEC = 6;

function loadRooster() {
  roosterBytes ??= fetch('/sounds/rooster.mp3')
    .then((r) => (r.ok ? r.arrayBuffer() : null))
    .catch(() => null);
  const c = ctx;
  if (!c || roosterBuf?.c === c) return;
  roosterBytes
    .then((b) => (b ? c.decodeAudioData(b.slice(0)) : null))
    .then((buf) => {
      if (buf && ctx === c) roosterBuf = { c, buf };
    })
    .catch(() => {});
}

export function playRooster() {
  if (!ctx) return;
  if (roosterBuf?.c === ctx) {
    const c = ctx;
    const src = c.createBufferSource();
    src.buffer = roosterBuf.buf;
    const g = c.createGain();
    const t = c.currentTime + 0.02;
    const end = t + Math.min(roosterBuf.buf.duration, ROOSTER_MAX_SEC);
    g.gain.setValueAtTime(1, t);
    g.gain.setValueAtTime(1, end - 0.4);
    g.gain.linearRampToValueAtTime(0.0001, end);
    src.connect(g).connect(c.destination);
    src.start(t);
    src.stop(end + 0.05);
    return;
  }
  loadRooster();
  synthRooster();
}

function synthRooster() {
  if (!ctx) return;
  const t = ctx.currentTime + 0.02;
  crowSyllable(ctx, t, 520, 640, 560, 0.16, 0.5);
  crowSyllable(ctx, t + 0.22, 600, 760, 680, 0.16, 0.55);
  crowSyllable(ctx, t + 0.44, 700, 980, 900, 0.22, 0.6);
  crowSyllable(ctx, t + 0.72, 880, 1060, 640, 0.95, 0.6);
}
