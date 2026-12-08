/**
 * Gece sesleri — Web Audio ile sentezlenir; sabah horozu gerçek kayıt.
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
  loadSamples();
}

/** Herhangi bir dokunuşta: bağlam askıda/bayatsa yeniden aç ya da yeniden kur */
function wakeAudio() {
  if (!ctx) return;
  if (stale || ctx.state === 'closed' || (ctx.state as string) === 'interrupted') return rebuild();
  if (ctx.state === 'running') return;
  ctx.resume().catch(() => {});
  silentBlip(ctx);
  loadSamples();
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
  loadSamples();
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

/** Org sesi: birkaç harmonikli testere + alçak geçiren (vampir için) */
function organ(c: AudioContext, t: number, freq: number, dur: number, gain: number) {
  const f = c.createBiquadFilter();
  f.type = 'lowpass';
  f.frequency.value = 1800;
  const g = c.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(gain, t + 0.03);
  g.gain.setValueAtTime(gain, t + dur * 0.7);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  f.connect(g).connect(c.destination);
  for (const [mul, type] of [
    [1, 'sawtooth'],
    [0.5, 'square'],
    [2, 'sine'],
  ] as const) {
    const o = c.createOscillator();
    o.type = type;
    o.frequency.value = freq * mul;
    o.connect(f);
    o.start(t);
    o.stop(t + dur + 0.05);
  }
}

/** Gece sesleri: her rolün kendi sesi (her telefonda aynı anda çalar; rol bilgisi zaten herkese açık) */
export type Cue = 'sleep' | 'vampire' | 'doctor' | 'seer';

const CUES: Record<Cue, (c: AudioContext, t: number) => void> = {
  // Herkes uyusun: yumuşak, inen ninni (sol-mi-do)
  sleep: (c, t) => {
    [784, 659, 523].forEach((f, i) => tone(c, t + i * 0.4, { freq: f, dur: 0.9, gain: 0.3, attack: 0.08 }));
  },
  // Vampirler: ürkütücü org (re minör), alçak gong ile
  vampire: (c, t) => {
    organ(c, t, 440, 0.14, 0.18);
    organ(c, t + 0.16, 392, 0.14, 0.18);
    organ(c, t + 0.32, 440, 1.1, 0.2);
    organ(c, t + 0.32, 293.7, 1.1, 0.12);
    organ(c, t + 0.32, 349.2, 1.1, 0.1);
    tone(c, t + 0.32, { freq: 73, dur: 1.6, gain: 0.45, attack: 0.02 });
  },
  // Doktor: hastane monitörü "bip bip bip"
  doctor: (c, t) => {
    for (let i = 0; i < 3; i++) beep(c, t + i * 0.45);
  },
  // Avcı (dosya yoksa): yükselen arpej
  seer: (c, t) => {
    [1047, 1319, 1568, 1976, 2349, 2637].forEach((f, i) => {
      tone(c, t + i * 0.09, { freq: f, type: 'triangle', dur: 1.2, gain: 0.16 });
      tone(c, t + i * 0.09, { freq: f * 1.005, dur: 1.2, gain: 0.06 });
    });
  },
};

/** Hastane monitörü "bip"i: telefon hoparlöründe net duyulur */
function beep(c: AudioContext, t: number) {
  tone(c, t, { freq: 1050, type: 'sine', dur: 0.16, gain: 0.25, attack: 0.005 });
}

export function playCue(cue: Cue, delaySec = 0) {
  if (!ctx) return;
  if (playSample(cue, delaySec)) {
    // Kalp atışı bas ağırlıklı, telefon hoparlöründe az duyuluyor: her vuruşa monitör bip'i ekle
    if (cue === 'doctor') {
      const t = ctx.currentTime + 0.02 + delaySec;
      for (const b of sampleBuf.get('doctor')?.beats ?? []) beep(ctx, t + b);
    }
    return;
  }
  loadSample(cue);
  CUES[cue](ctx, ctx.currentTime + 0.02 + delaySec);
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

type Sample = Cue | 'rooster';
const SAMPLES: Sample[] = ['sleep', 'vampire', 'doctor', 'seer', 'rooster'];
const sampleBytes = new Map<Sample, Promise<ArrayBuffer | null>>();
const sampleBuf = new Map<Sample, { c: AudioContext; buf: AudioBuffer; gain: number; beats: number[] }>();
/** Kayıtlar en fazla bu kadar çalar (sonu yumuşakça kısılır) */
const SAMPLE_MAX_SEC = 6;

function loadSample(name: Sample): Promise<void> {
  if (!sampleBytes.has(name))
    sampleBytes.set(
      name,
      fetch(`/sounds/${name}.mp3`)
        .then((r) => (r.ok && (r.headers.get('content-type') ?? '').startsWith('audio') ? r.arrayBuffer() : null))
        .catch(() => null),
    );
  const c = ctx;
  if (!c || sampleBuf.get(name)?.c === c) return Promise.resolve();
  return sampleBytes
    .get(name)!
    .then((b) => (b ? c.decodeAudioData(b.slice(0)) : null))
    .then((buf) => {
      if (buf && ctx === c) sampleBuf.set(name, { c, buf, gain: normalGain(buf), beats: name === 'doctor' ? findBeats(buf) : [] });
    })
    .catch(() => {});
}

/** Tüm kayıtların eşitleneceği algılanan yükseklik (dBFS, sessiz kısımlar hariç ortalama) */
const TARGET_DB = -14;

/**
 * Kayıtlar farklı yükseklikte: tepe noktasına göre eşitlemek kısa/sert sesleri kısık bırakıyordu.
 * Çalınan kısmın (ilk SAMPLE_MAX_SEC) 50 ms'lik pencerelerinin -50 dB üstündekilerinin RMS'i ölçülür ve
 * hepsi TARGET_DB'ye getirilir (en fazla +18 dB). Tepeler sınırlayıcıda (limiter) yakalanır.
 */
function normalGain(buf: AudioBuffer) {
  const len = Math.min(buf.length, Math.floor(buf.sampleRate * SAMPLE_MAX_SEC));
  const win = Math.max(1, Math.floor(buf.sampleRate * 0.05));
  let sum = 0;
  let n = 0;
  for (let i = 0; i < len; i += win) {
    let s = 0;
    const end = Math.min(i + win, len);
    for (let ch = 0; ch < buf.numberOfChannels; ch++) {
      const d = buf.getChannelData(ch);
      for (let j = i; j < end; j++) s += d[j] * d[j];
    }
    const ms = s / ((end - i) * buf.numberOfChannels);
    if (ms > 1e-5) {
      sum += ms;
      n++;
    }
  }
  if (!n) return 1;
  const db = 10 * Math.log10(sum / n);
  return Math.min(8, 10 ** ((TARGET_DB - db) / 20));
}

/** Kayıtların ortak çıkışı: yükseltilen seslerin tepeleri bozulmadan kırpılsın */
const limiters = new WeakMap<AudioContext, AudioNode>();
function limiter(c: AudioContext): AudioNode {
  let l = limiters.get(c);
  if (!l) {
    const comp = c.createDynamicsCompressor();
    comp.threshold.value = -3;
    comp.knee.value = 0;
    comp.ratio.value = 20;
    comp.attack.value = 0.002;
    comp.release.value = 0.15;
    comp.connect(c.destination);
    limiters.set(c, comp);
    l = comp;
  }
  return l;
}

/**
 * Kayıttaki vuruşların başlangıç zamanları (sn): kalp atışının her "güm"ü.
 * 10 ms'lik pencerelerde ses, tepenin %50'sini geçtiği ve son vuruştan 0.6 sn geçtiği anlar ("güm-güm"ün ikinci vuruşu sayılmaz).
 */
function findBeats(buf: AudioBuffer): number[] {
  const d = buf.getChannelData(0);
  const win = Math.floor(buf.sampleRate / 100);
  const env: number[] = [];
  for (let i = 0; i < d.length; i += win) {
    let m = 0;
    for (let j = i; j < Math.min(i + win, d.length); j++) m = Math.max(m, Math.abs(d[j]));
    env.push(m);
  }
  const peak = Math.max(...env);
  const beats: number[] = [];
  let lastAt = -1;
  let below = true;
  env.forEach((v, k) => {
    const at = k / 100;
    if (v >= peak * 0.5 && below && (lastAt < 0 || at - lastAt >= 0.6)) {
      beats.push(at);
      lastAt = at;
      below = false;
    } else if (v < peak * 0.25) below = true;
  });
  return beats.filter((b) => b < SAMPLE_MAX_SEC);
}

/**
 * Ses dosyaları: public/sounds/{sleep,vampire,doctor,seer,rooster}.mp3.
 * Dosya yoksa ya da çözülemezse sentez ses çalar. Her AudioContext için ayrı çözülür (iOS bağlamı yeniden kurulabilir).
 */
function loadSamples() {
  return Promise.all(SAMPLES.map(loadSample)).then(() => {});
}

/** Kayıt hazırsa çalar ve true döner */
function playSample(name: Sample, delaySec = 0): boolean {
  const s = sampleBuf.get(name);
  if (!ctx || s?.c !== ctx) return false;
  const c = ctx;
  const src = c.createBufferSource();
  src.buffer = s.buf;
  const g = c.createGain();
  const t = c.currentTime + 0.02 + delaySec;
  const end = t + Math.min(s.buf.duration, SAMPLE_MAX_SEC);
  g.gain.setValueAtTime(s.gain, t);
  g.gain.setValueAtTime(s.gain, Math.max(t, end - 0.4));
  g.gain.linearRampToValueAtTime(0.0001, end);
  src.connect(g).connect(limiter(c));
  src.start(t);
  src.stop(end + 0.05);
  return true;
}

/** Dinleme düğmeleri için: kayıt yüklenince çal */
export async function previewSound(name: Sample) {
  await loadSample(name);
  if (name === 'rooster') playRooster();
  else playCue(name);
}

export function playRooster() {
  if (!ctx) return;
  if (playSample('rooster')) return;
  loadSample('rooster');
  synthRooster();
}

/** Horoz kaydı yoksa: sentez "kuk-ku-ri-kuuu" */
function synthRooster() {
  if (!ctx) return;
  const t = ctx.currentTime + 0.02;
  crowSyllable(ctx, t, 520, 640, 560, 0.16, 0.5);
  crowSyllable(ctx, t + 0.22, 600, 760, 680, 0.16, 0.55);
  crowSyllable(ctx, t + 0.44, 700, 980, 900, 0.22, 0.6);
  crowSyllable(ctx, t + 0.72, 880, 1060, 640, 0.95, 0.6);
}
