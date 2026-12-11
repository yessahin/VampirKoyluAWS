import { useEffect, useState } from 'react';
import {
  LIMITS,
  STEP_INFO,
  suggestedVampires,
  type ModCommand,
  type Settings,
} from '@vk/shared';
import { client, useNet, type RoomState } from '../net';
import { Avatar, Confirm, Countdown, PHASE_LABEL, Qr } from '../ui';
import { tableUrl } from '../tableLink';
import { AvatarPicker } from './AvatarPicker';
import { Register } from './Entry';

export function ModApp() {
  const { me, needName, createdRoom } = useNet();
  const [watching, setWatching] = useState<string | null>(null);
  useEffect(() => {
    if (createdRoom) setWatching(createdRoom);
  }, [createdRoom]);
  const pinFromUrl = new URLSearchParams(location.search).get('pin');

  useEffect(() => {
    if (me && !me.isMod && pinFromUrl) client.send({ type: 'modLogin', pin: pinFromUrl });
  }, [me?.id, me?.isMod]);

  if (needName || !me) return <Register title="Moderatör girişi" />;
  if (!me.isMod) return <ModLogin />;
  if (watching)
    return (
      <ManageRoom
        roomId={watching}
        onBack={() => {
          client.unwatch();
          setWatching(null);
        }}
      />
    );
  return <ModHome onManage={(id) => {
    client.send({ type: 'watchRoom', roomId: id });
    setWatching(id);
  }} />;
}

function ModLogin() {
  const [pin, setPin] = useState('');
  return (
    <div className="screen center">
      <div className="logo">🛡️</div>
      <h2>Moderatör PIN'i</h2>
      <p className="muted">PIN'i organizatörden al.</p>
      <form
        className="stack"
        onSubmit={(e) => {
          e.preventDefault();
          client.send({ type: 'modLogin', pin });
        }}
      >
        <input inputMode="numeric" autoFocus value={pin} onChange={(e) => setPin(e.target.value)} placeholder="PIN" />
        <button className="primary">Giriş</button>
      </form>
      <a className="link" href="/">
        ← Oyuncu ekranına dön
      </a>
    </div>
  );
}

function ModHome({ onManage }: { onManage: (id: string) => void }) {
  const { me, lobby } = useNet();
  const [name, setName] = useState('');
  return (
    <div className="screen">
      <header className="topbar">
        <span>🛡️ {me?.name} (moderatör)</span>
        <a className="link" href="/">
          Oyuncu ekranı →
        </a>
      </header>
      <form
        className="card stack"
        onSubmit={(e) => {
          e.preventDefault();
          client.send({ type: 'createRoom', name });
          setName('');
        }}
      >
        <b>Masa aç</b>
        <input maxLength={LIMITS.roomNameMax} placeholder={`Masa ${lobby.length + 1}`} value={name} onChange={(e) => setName(e.target.value)} />
        <button className="primary">Masa aç</button>
      </form>
      <h3>Masalar</h3>
      <p className="muted small">Herhangi bir masayı yönetebilirsin.</p>
      <div className="stack">
        {lobby.map((r) => (
          <button key={r.id} className="card row-between" onClick={() => onManage(r.id)}>
            <span>
              <b>{r.name}</b>
              <br />
              <small className="muted">
                açan: {r.createdBy}
              </small>
            </span>
            <span className="col-end">
              <span className="pill">{PHASE_LABEL[r.phase]}</span>
              <small>
                {r.playerCount} kişi{r.pendingCount > 0 ? ` · ${r.pendingCount} bekliyor` : ''}
              </small>
            </span>
          </button>
        ))}
      </div>
      <InviteQr />
    </div>
  );
}

/** Oyuncuları davet: oyunun linki QR kod olarak, telefondan okutulsun */
function InviteQr({ collapsible = false, roomId, roomName }: { collapsible?: boolean; roomId?: string; roomName?: string }) {
  const [open, setOpen] = useState(!collapsible);
  const url = roomId ? tableUrl(roomId) : `${location.origin}/`;
  if (!open)
    return (
      <button className="card" onClick={() => setOpen(true)}>
        📱 Oyuncuları QR ile davet et
      </button>
    );
  return (
    <div className="card stack invite-qr">
      <div className="row-between">
        <b>📱 Oyuncuları davet et</b>
        {collapsible && (
          <button className="link small" onClick={() => setOpen(false)}>
            Gizle
          </button>
        )}
      </div>
      <p className="small muted">
        {roomId
          ? 'Bu QR doğrudan bu masaya götürür: oyuncu adını ve karakterini seçince katılım isteği sana gelir.'
          : 'Oyuncular telefon kamerasıyla okutup oyuna girer, sonra masasını seçer.'}
      </p>
      <Qr text={url} label={roomName ?? 'Vampir Köylü'} />
    </div>
  );
}

function ManageRoom({ roomId, onBack }: { roomId: string; onBack: () => void }) {
  const { rooms, me } = useNet();
  const [picking, setPicking] = useState(false);
  const rs: RoomState | undefined = rooms[roomId];
  if (!rs) {
    return (
      <div className="screen center">
        <p>Masa yükleniyor…</p>
        <button onClick={onBack}>← Geri</button>
      </div>
    );
  }
  const { room, mod, my } = rs;
  const send = (action: ModCommand) => client.send({ type: 'mod', roomId, action });
  const pre = room.phase === 'lobby' || room.phase === 'ended';
  const timed = ['roles', 'intro', 'morning', 'discussion', 'vote', 'voteResult'].includes(room.phase);
  const amSeated = !!my?.seated;
  const amPending = !!my?.pending;
  const join = () => client.send({ type: 'joinRoom', roomId });
  if (picking) {
    return (
      <AvatarPicker
        onDone={() => {
          setPicking(false);
          join();
        }}
      />
    );
  }

  return (
    <div className="screen">
      <header className="topbar">
        <button className="link" onClick={onBack}>
          ← Masalar
        </button>
        <span className="muted">🛡️ {me?.name}</span>
      </header>
      <div className="row-between">
        <h2>{room.name}</h2>
        <span className="pill">{PHASE_LABEL[room.phase]}</span>
      </div>
      {mod?.lastModAction && (
        <p className="muted small">
          Son işlem: {mod.lastModAction.by} — {mod.lastModAction.what}
        </p>
      )}

      {/* --------- oyun sırasında kontrol */}
      {!pre && (
        <div className="card stack">
          <div className="row-between">
            <span>
              {room.day > 0 && `${room.day}. gün · `}
              {PHASE_LABEL[room.phase]}
              {room.phase === 'night' &&
                room.night &&
                room.night.stepIndex >= 0 &&
                ` · ${STEP_INFO[room.night.order[room.night.stepIndex]].name} ${room.night.awake ? 'uyanık' : 'uyudu'}`}
            </span>
            <Countdown endsAt={room.phaseEndsAt} startedAt={room.phaseStartedAt} />
          </div>
          {room.discussion && (
            <small>
              Bitir: {room.discussion.endCount}/{room.discussion.aliveCount} · Uzat: {room.discussion.extendCount}/{room.discussion.extendNeeded} (
              {room.discussion.extendsUsed}/{room.settings.maxExtends})
            </small>
          )}
          {room.vote && (
            <small>
              Oy verenler: {room.vote.voted.length}/{mod?.aliveCount}
            </small>
          )}
          <div className="duo">
            <Confirm
              className="primary"
              text={room.phase === 'night' ? 'Gece adımını erken bitirmek istediğine emin misin?' : 'Sonraki aşamaya geçilsin mi?'}
              onYes={() => send({ t: 'advance' })}
            >
              ⏭ Sonraki aşama
            </Confirm>
            <button disabled={!timed} onClick={() => send({ t: 'extend', sec: 60 })}>
              ⏱ +1 dk
            </button>
          </div>
          <Confirm className="danger" text="Oyun iptal edilip masa lobiye dönsün mü?" onYes={() => send({ t: 'reset' })}>
            Oyunu iptal et
          </Confirm>
        </div>
      )}

      {room.phase === 'ended' && (
        <div className="card stack">
          <b>Oyun bitti</b>
          <button className="primary" onClick={() => send({ t: 'reset' })}>
            🔄 Yeni oyun (lobiye dön)
          </button>
        </div>
      )}

      {/* --------- katılım istekleri */}
      {mod && mod.pending.length > 0 && (
        <div className="card stack">
          <b>Onay bekleyenler</b>
          {mod.pending.map((p) => (
            <div key={p.id} className="row-between">
              <span className="row">
                <Avatar id={p.avatar} size={30} />
                {p.name}
              </span>
              <span className="row">
                <button className="primary" onClick={() => send({ t: 'approve', pid: p.id })}>
                  Onayla
                </button>
                <button onClick={() => send({ t: 'reject', pid: p.id })}>Reddet</button>
              </span>
            </div>
          ))}
        </div>
      )}

      {pre && <InviteQr collapsible roomId={room.id} roomName={room.name} />}
      {/* --------- oyuncular */}
      <div className="card stack">
        <div className="row-between">
          <b>Oyuncular ({room.players.length})</b>
          {pre && !amSeated && !amPending && <button onClick={() => (me?.avatar ? join() : setPicking(true))}>Ben de oynuyorum</button>}
          {amPending && <small className="muted">Kendi isteğini onayla ↑</small>}
        </div>
        {[...room.players.filter((p) => p.alive), ...room.players.filter((p) => !p.alive)].map((p) => (
          <div key={p.id} className="row-between">
            <span className="row">
              <Avatar id={p.avatar} size={30} dim={!p.alive} />
              <span>
                {p.name}
                {!p.alive && <small className="muted"> {p.removed ? '(çıkarıldı)' : '(öldü)'}</small>}
                {pre && room.gameNo >= 1 && room.ready.includes(p.id) && <small className="ok-text"> ✓ hazır</small>}
              </span>
            </span>
            {(pre || p.alive) && (
              <Confirm
                className="small-btn"
                text={pre ? `${p.name} masadan çıkarılsın mı?` : `${p.name} oyundan çıkarılsın mı? Ölü sayılır.`}
                onYes={() => send({ t: 'kick', pid: p.id })}
              >
                Çıkar
              </Confirm>
            )}
          </div>
        ))}
      </div>

      {/* --------- ayarlar ve başlat */}
      {pre && (
        <>
          <SettingsForm settings={room.settings} playerCount={room.players.length} onChange={(s) => send({ t: 'settings', settings: s })} />
          <div className="card stack">
            {mod?.startProblems.map((p) => (
              <small key={p} className="warn">
                ⚠ {p}
              </small>
            ))}
            {room.gameNo >= 1 && (
              <small className="muted">
                Yeni oyuna hazır: {room.ready.length}/{room.players.length} — herkes hazır olunca kendiliğinden başlar.
              </small>
            )}
            <button className="primary big-btn" disabled={!!mod?.startProblems.length} onClick={() => send({ t: 'start' })}>
              ▶ Oyunu başlat
            </button>
          </div>
        </>
      )}
      {amSeated && (
        <a className="link" href="/">
          Oyuncu ekranıma git →
        </a>
      )}
    </div>
  );
}

function SettingsForm({
  settings: s,
  playerCount,
  onChange,
}: {
  settings: Settings;
  playerCount: number;
  onChange: (s: Partial<Settings>) => void;
}) {
  const num = (k: keyof Settings, label: string, opts: { min: number; max: number; step: number; unit: string; div?: number }) => (
    <label className="setting">
      <span>{label}</span>
      <select value={Number(s[k])} onChange={(e) => onChange({ [k]: Number(e.target.value) })}>
        {range(opts.min, opts.max, opts.step).map((v) => (
          <option key={v} value={v}>
            {opts.div ? v / opts.div : v} {opts.unit}
          </option>
        ))}
      </select>
    </label>
  );
  const toggle = (k: keyof Settings, label: string) => (
    <label className="setting">
      <span>{label}</span>
      <input type="checkbox" checked={!!s[k]} onChange={(e) => onChange({ [k]: e.target.checked })} />
    </label>
  );
  return (
    <div className="card stack">
      <b>Masa ayarları</b>
      <small className="muted">Oyun başlayınca kilitlenir.</small>
      <label className="setting">
        <span>Vampir sayısı (öneri: {suggestedVampires(playerCount)})</span>
        <select value={s.vampireCount} onChange={(e) => onChange({ vampireCount: Number(e.target.value) })}>
          {[1, 2, 3, 4].map((v) => (
            <option key={v}>{v}</option>
          ))}
        </select>
      </label>
      {toggle('doctor', 'Doktor')}
      {toggle('seer', 'Avcı')}
      {toggle('gunslinger', 'Silahşör')}
      {toggle('jester', 'Soytarı')}
      <hr />
      {num('nightStepSec', 'Vampir adımı süresi (doktor/avcı 8 sn)', { min: 10, max: 60, step: 5, unit: 'sn' })}
      {num('discussionSec', 'Tartışma süresi', { min: 60, max: 600, step: 30, unit: 'dk', div: 60 })}
      {num('voteSec', 'Oylama süresi', { min: 10, max: 120, step: 5, unit: 'sn' })}
      <hr />
      {toggle('revealOnDeath', 'Ölenin rolü açıklansın')}
      {toggle('showVoteDetails', 'Kim kime oy verdi gösterilsin')}
      {toggle('doctorSelfProtect', 'Doktor kendini koruyabilsin')}
      <label className="setting">
        <span>Beraberlikte</span>
        <select value={s.tieRule} onChange={(e) => onChange({ tieRule: e.target.value as Settings['tieRule'] })}>
          <option value="none">kimse asılmasın</option>
          <option value="revote">tekrar oylama</option>
        </select>
      </label>
      <hr />
      {num('extendSec', 'Uzatma miktarı', { min: 30, max: 180, step: 30, unit: 'sn' })}
      {num('maxExtends', 'En fazla uzatma', { min: 0, max: 5, step: 1, unit: 'kez' })}
    </div>
  );
}

const range = (min: number, max: number, step: number) => {
  const out: number[] = [];
  for (let v = min; v <= max; v += step) out.push(v);
  return out;
};
