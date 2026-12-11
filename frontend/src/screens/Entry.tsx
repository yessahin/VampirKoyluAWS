import { useState } from 'react';
import { AVATARS } from '@vk/shared';
import { Avatar, PHASE_LABEL } from '../ui';
import { client, useNet } from '../net';
import { NightHelp } from '../NightGuide';

export function Register({ title = 'Vampir Köylü', tableName }: { title?: string; tableName?: string }) {
  const [name, setName] = useState('');
  return (
    <div className="screen center">
      <div className="logo">🌙</div>
      <h1>{title}</h1>
      {tableName && <div className="pill">🪑 {tableName}</div>}
      <p className="muted">Masada herkesin seni tanıyacağı adını yaz.</p>
      <form
        className="stack"
        onSubmit={(e) => {
          e.preventDefault();
          if (name.trim().length >= 2) client.send({ type: 'register', name });
        }}
      >
        <input autoFocus maxLength={20} placeholder="Adın" value={name} onChange={(e) => setName(e.target.value)} />
        <button className="primary" disabled={name.trim().length < 2}>
          Devam
        </button>
      </form>
    </div>
  );
}

/** Etkinliği düzenleyen topluluğun logosu */
export function SbgBadge() {
  return (
    <div className="sbg-badge">
      <img src="/sbg-logo.svg" alt="AWS SBG" width={36} height={36} />
      <span>AWS SBG</span>
    </div>
  );
}

/** Açık masalar listesi */
export function Lobby({ onChangeAvatar, notice }: { onChangeAvatar?: () => void; notice?: string | null }) {
  const { me, lobby } = useNet();
  const open = lobby.filter((r) => r.phase === 'lobby' || r.phase === 'ended');
  const busy = lobby.filter((r) => !(r.phase === 'lobby' || r.phase === 'ended'));
  return (
    <div className="screen">
      <header className="topbar">
        <span className="row">
          <Avatar id={me?.avatar ?? null} size={34} />
          <span>
            <b>{me?.name}</b>
            <br />
            <small className="muted">{AVATARS.find((a) => a.id === me?.avatar)?.name}</small>
          </span>
          {onChangeAvatar && (
            <button className="link small" onClick={onChangeAvatar}>
              Değiştir
            </button>
          )}
        </span>
        {me?.isMod && (
          <a className="link" href="/mod">
            Moderatör paneli →
          </a>
        )}
      </header>
      <div className="row-between">
        <h2>Açık masalar</h2>
        <NightHelp />
      </div>
      {notice && <div className="card">{notice}</div>}
      <p className="muted">Oturduğun masayı seç. Masanın moderatörü seni onaylayacak.</p>
      {open.length === 0 && <div className="card muted">Henüz açık masa yok. Moderatörlerin masa açmasını bekle.</div>}
      <div className="stack">
        {open.map((r) => (
          <button key={r.id} className="card row-between" onClick={() => client.send({ type: 'joinRoom', roomId: r.id })}>
            <span>
              <b>{r.name}</b>
              <br />
              <small className="muted">Moderatör: {r.createdBy}</small>
            </span>
            <span className="pill">{r.playerCount} kişi</span>
          </button>
        ))}
      </div>
      {busy.length > 0 && (
        <>
          <h3 className="muted">Oyun sürenler</h3>
          {busy.map((r) => (
            <div key={r.id} className="card row-between muted">
              <span>{r.name}</span>
              <span className="pill">{PHASE_LABEL[r.phase]}</span>
            </div>
          ))}
        </>
      )}
    </div>
  );
}

export function WaitingApproval({ roomName, roomId }: { roomName: string; roomId: string }) {
  return (
    <div className="screen center">
      <div className="logo pulse">⏳</div>
      <h2>{roomName}</h2>
      <p>Moderatör onayı bekleniyor…</p>
      <p className="muted">Moderatöre adını söyle, seni masaya eklesin.</p>
      <button onClick={() => client.send({ type: 'action', roomId, action: { t: 'leave' } })}>Vazgeç</button>
    </div>
  );
}
