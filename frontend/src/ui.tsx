import { useEffect, useRef, useState, type ReactNode } from 'react';
import QRCode from 'qrcode';
import { AVATARS, type AvatarKind, type Phase, type PublicSeat, type RoomView } from '@vk/shared';
import { client, useNet } from './net';
import { CharacterArt } from './avatarArt';
import { type Cue, audioReady, playCue, playRooster, playWhenReady } from './sound';

export const PHASE_LABEL: Record<Phase, string> = {
  lobby: 'Bekleme',
  roles: 'Roller',
  intro: 'Tanışma',
  night: 'Gece',
  morning: 'Sabah',
  discussion: 'Tartışma',
  vote: 'Oylama',
  voteResult: 'Oylama sonucu',
  ended: 'Oyun bitti',
};

export function Avatar({ id, size = 48, dim = false }: { id: string | null; size?: number; dim?: boolean }) {
  const a = AVATARS.find((x) => x.id === id);
  return (
    <span
      className="avatar"
      title={a?.name}
      style={{
        width: size,
        height: size,
        fontSize: size * 0.5,
        background: a ? undefined : '#3b3555',
        filter: dim ? 'grayscale(1) brightness(0.6)' : undefined,
      }}
    >
      {!a ? (
        '?'
      ) : a.image ? (
        <img src={`/avatars/${a.image}`} alt="" loading="lazy" draggable={false} />
      ) : (
        <CharacterArt kind={a.kind as AvatarKind} variant={a.variant} bg={a.color} />
      )}
    </span>
  );
}

export function PlayerChip({ p, size = 36, extra }: { p: PublicSeat; size?: number; extra?: ReactNode }) {
  return (
    <span className={`chip ${p.alive ? '' : 'dead'}`}>
      <Avatar id={p.avatar} size={size} dim={!p.alive} />
      <span className="chip-name">{p.name}</span>
      {extra}
    </span>
  );
}

/** Saniyede birkaç kez yenilenen sunucu saati */
/**
 * Sunucu zamanına göre `start`tan itibaren `stepMs`'lik dilimlerin kaçıncısındayız.
 * Yoklama yerine bir sonraki dilim sınırına tam zamanlanır: aynı masadaki telefonlar
 * değişimi aynı anda (saat eşitleme hassasiyetinde) gösterir.
 */
export function useStep(start: number, stepMs: number) {
  const calc = () => Math.floor((client.serverNow() - start) / stepMs);
  const [step, setStep] = useState(calc);
  useEffect(() => {
    let t: ReturnType<typeof setTimeout>;
    const tick = () => {
      const s = calc();
      setStep(s);
      const next = start + (s + 1) * stepMs - client.serverNow();
      t = setTimeout(tick, Math.max(15, next + 5));
    };
    tick();
    // Saat farkı tazelenince yeniden hesapla
    const unsub = client.subscribe(() => setStep(calc()));
    return () => {
      clearTimeout(t);
      unsub();
    };
  }, [start, stepMs]);
  return step;
}

export function useNow(intervalMs = 250) {
  const [now, setNow] = useState(client.serverNow());
  useEffect(() => {
    const t = setInterval(() => setNow(client.serverNow()), intervalMs);
    return () => clearInterval(t);
  }, [intervalMs]);
  return now;
}

/** Geri sayım. Sürenin son %25'inde kırmızı yanıp söner (startedAt verilirse). */
export function Countdown({ endsAt, startedAt, big = false }: { endsAt: number | null; startedAt?: number; big?: boolean }) {
  const now = useNow();
  if (!endsAt) return null;
  const left = Math.max(0, endsAt - now);
  const s = Math.ceil(left / 1000);
  const txt = s >= 60 ? `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}` : `${s} sn`;
  const total = startedAt ? endsAt - startedAt : 0;
  const low = total > 0 && left <= total * 0.25;
  return <span className={`countdown${big ? ' big' : ''}${low ? ' low' : ''}`}>{txt}</span>;
}

/** Basılı tutunca içerik görünür, bırakınca gizlenir */
export function HoldReveal({ label, children }: { label: string; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  const on = (e: React.PointerEvent) => {
    e.preventDefault();
    setOpen(true);
  };
  const off = () => setOpen(false);
  return (
    <div
      className={`hold ${open ? 'open' : ''}`}
      onPointerDown={on}
      onPointerUp={off}
      onPointerLeave={off}
      onPointerCancel={off}
      onContextMenu={(e) => e.preventDefault()}
    >
      {open ? <div className="hold-content">{children}</div> : <div className="hold-label">👆 {label}</div>}
    </div>
  );
}

export function ErrorToast() {
  const { error } = useNet();
  const [visible, setVisible] = useState<string | null>(null);
  useEffect(() => {
    if (!error) return;
    setVisible(error.message);
    const t = setTimeout(() => setVisible(null), 3500);
    return () => clearTimeout(t);
  }, [error]);
  return visible ? <div className="toast">{visible}</div> : null;
}

/** Ses gerçekten açık mı (sayfa yenilenince ya da iOS sesi kesince false olur) */
export function useAudioReady() {
  const [ready, setReady] = useState(audioReady());
  useEffect(() => {
    const t = setInterval(() => setReady(audioReady()), 1000);
    return () => clearInterval(t);
  }, []);
  return [ready, () => setReady(audioReady())] as const;
}

export function ConnectionBar() {
  const { status } = useNet();
  if (status === 'open') return null;
  return <div className="connbar">{status === 'connecting' ? 'Bağlanıyor…' : 'Bağlantı koptu, yeniden deneniyor…'}</div>;
}

const played = new Set<string>();

/**
 * Gece sinyallerini sunucunun planladığı zamanlarda çalar.
 * Herkesin telefonunda aynı anda aynı ses çalar: "uyu", sonra sırayla rollerin sesleri, sabah horoz.
 * Sabah sinyali: horoz ötüşü.
 */
export function useNightSounds(room: RoomView | null, enabled: boolean) {
  useEffect(() => {
    if (!enabled || !room?.night || room.phase !== 'night') return;
    const n = room.night;
    const base = `${room.id}-${room.gameNo}-${room.day}`;
    // Gece başında "uyu", sonra her rol için: rolün sesi (uyan) → adım bitince "uyu", en son horoz.
    // Uyu kaydı (~3.4 sn) adım arasındaki 4 sn'lik boşluğa sığar, sıradaki sesle üst üste binmez.
    const events: { key: string; at: number; cue: Cue | 'rooster' }[] = [{ key: `${base}-z`, at: n.startedAt, cue: 'sleep' }];
    n.order.forEach((kind, i) => {
      events.push({ key: `${base}-w${i}`, at: n.stepStarts[i], cue: kind });
      events.push({ key: `${base}-s${i}`, at: n.stepEnds[i], cue: 'sleep' });
    });
    events.push({ key: `${base}-m`, at: n.endsAt, cue: 'rooster' });
    const timers: ReturnType<typeof setTimeout>[] = [];
    for (const e of events) {
      if (played.has(e.key)) continue;
      const delay = e.at - client.serverNow();
      if (delay < -2500) {
        played.add(e.key);
        continue;
      }
      timers.push(
        setTimeout(() => {
          if (played.has(e.key)) return;
          played.add(e.key);
          playWhenReady(() => (e.cue === 'rooster' ? playRooster() : playCue(e.cue)));
        }, Math.max(0, delay)),
      );
    }
    return () => timers.forEach(clearTimeout);
  }, [enabled, room?.id, room?.phase, room?.gameNo, room?.day, room?.night?.stepStarts.join(','), room?.night?.stepEnds.join(','), room?.night?.endsAt]);
}

/** Ekranın kapanmasını engelle (destekleyen tarayıcılarda) */
export function useWakeLock(active: boolean) {
  const lock = useRef<{ release: () => Promise<void> } | null>(null);
  useEffect(() => {
    if (!active) return;
    const nav = navigator as Navigator & { wakeLock?: { request: (t: 'screen') => Promise<{ release: () => Promise<void> }> } };
    const req = () => {
      if (document.visibilityState === 'visible' && nav.wakeLock)
        nav.wakeLock
          .request('screen')
          .then((l) => (lock.current = l))
          .catch(() => {});
    };
    req();
    document.addEventListener('visibilitychange', req);
    return () => {
      document.removeEventListener('visibilitychange', req);
      lock.current?.release().catch(() => {});
    };
  }, [active]);
}

export function seatName(room: RoomView, id: string | null) {
  return room.players.find((p) => p.id === id)?.name ?? '?';
}

export function Confirm({ text, onYes, children, className }: { text: string; onYes: () => void; children: ReactNode; className?: string }) {
  return (
    <button className={className} onClick={() => window.confirm(text) && onYes()}>
      {children}
    </button>
  );
}

/** Metni QR kod olarak gösterir (davet linkleri) */
export function Qr({ text, label }: { text: string; label: string }) {
  const [src, setSrc] = useState('');
  useEffect(() => {
    QRCode.toDataURL(text, { width: 480, margin: 1 }).then(setSrc);
  }, [text]);
  return (
    <div className="qr">
      {src && <img src={src} alt={label} />}
      <b>{label}</b>
      <small className="muted">{text}</small>
    </div>
  );
}
