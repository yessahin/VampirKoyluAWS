import { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import { ROLE_INFO, type Role } from '@vk/shared';
import { client, useNet } from '../net';
import { Confirm, PHASE_LABEL } from '../ui';

const SS_KEY = 'vk-admin';

function Qr({ text, label }: { text: string; label: string }) {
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

export function AdminApp() {
  const { admin, status } = useNet();
  const [key, setKey] = useState(sessionStorage.getItem(SS_KEY) ?? '');
  const [pin, setPin] = useState('');

  useEffect(() => {
    const saved = sessionStorage.getItem(SS_KEY);
    if (status === 'open' && saved) client.send({ type: 'adminLogin', key: saved });
  }, [status]);

  if (!admin) {
    return (
      <div className="screen center">
        <div className="logo">🎪</div>
        <h2>Organizatör paneli</h2>
        <form
          className="stack"
          onSubmit={(e) => {
            e.preventDefault();
            sessionStorage.setItem(SS_KEY, key);
            client.send({ type: 'adminLogin', key });
          }}
        >
          <input type="password" autoFocus placeholder="Organizatör anahtarı" value={key} onChange={(e) => setKey(e.target.value)} />
          <button className="primary">Giriş</button>
        </form>
      </div>
    );
  }

  const origin = location.origin;
  const s = admin.stats;
  const send = (action: Parameters<typeof client.send>[0] & { type: 'admin' }) => client.send(action);
  return (
    <div className="screen wide">
      <header className="topbar">
        <b>🎪 Organizatör paneli</b>
        <span className="muted">{admin.connected} kişi bağlı</span>
      </header>

      <div className="qr-row">
        <Qr text={`${origin}/`} label="Oyuncular için" />
        <Qr text={`${origin}/mod?pin=${admin.modPin}`} label="Moderatörler için" />
      </div>

      <div className="card stack">
        <b>Moderatör PIN'i: {admin.modPin}</b>
        <form
          className="row"
          onSubmit={(e) => {
            e.preventDefault();
            send({ type: 'admin', action: { a: 'setModPin', pin } });
            setPin('');
          }}
        >
          <input placeholder="Yeni PIN" value={pin} onChange={(e) => setPin(e.target.value)} />
          <button disabled={pin.trim().length < 4}>Değiştir</button>
        </form>
      </div>

      <h3>Masalar ({admin.rooms.length})</h3>
      <table className="table">
        <thead>
          <tr>
            <th>Masa</th>
            <th>Durum</th>
            <th>Oyuncu</th>
            <th>Hayatta</th>
            <th>Oyun</th>
            <th></th>
          </tr>
        </thead>
        <tbody>
          {admin.rooms.map((r) => (
            <tr key={r.id}>
              <td>
                {r.name}
                <br />
                <small className="muted">{r.createdBy}</small>
              </td>
              <td>
                {PHASE_LABEL[r.phase]}
                {r.day > 0 && r.phase !== 'lobby' ? ` · ${r.day}. gün` : ''}
              </td>
              <td>
                {r.playerCount}
                {r.pendingCount ? ` (+${r.pendingCount})` : ''}
              </td>
              <td>{r.phase === 'lobby' ? '—' : r.aliveCount}</td>
              <td>{r.gameNo}</td>
              <td>
                <Confirm className="small-btn danger" text={`${r.name} silinsin mi?`} onYes={() => send({ type: 'admin', action: { a: 'deleteRoom', roomId: r.id } })}>
                  Sil
                </Confirm>
              </td>
            </tr>
          ))}
        </tbody>
      </table>

      <h3>İstatistikler ({s.games} oyun)</h3>
      <div className="stats">
        <WinBar label="🏡 Köylüler" n={s.wins.village} total={s.games} />
        <WinBar label="🩸 Vampirler" n={s.wins.vampires} total={s.games} />
        <WinBar label="🤡 Soytarı" n={s.wins.jester} total={s.games} />
      </div>
      <div className="qr-row">
        <div className="card">
          <b>En başarılı vampirler</b>
          <ol>
            {s.topVampires.map((v) => (
              <li key={v.name}>
                {v.name} — {v.wins} galibiyet
              </li>
            ))}
          </ol>
        </div>
        <div className="card">
          <b>En çok kazananlar</b>
          <ol>
            {s.topPlayers.map((v) => (
              <li key={v.name}>
                {v.name} — {v.wins}/{v.games}
              </li>
            ))}
          </ol>
        </div>
        <div className="card">
          <b>Rol başına kazanma</b>
          <ul>
            {(Object.keys(s.roleWins) as Role[]).map((r) => (
              <li key={r}>
                {ROLE_INFO[r].name}: {s.roleWins[r].wins}/{s.roleWins[r].games}
              </li>
            ))}
          </ul>
        </div>
      </div>

      <h3>Biten oyunlar</h3>
      <table className="table">
        <tbody>
          {admin.results.map((g) => (
            <tr key={`${g.roomId}-${g.gameNo}`}>
              <td>
                {g.roomName} #{g.gameNo}
              </td>
              <td>{{ village: 'Köylüler', vampires: 'Vampirler', jester: 'Soytarı' }[g.winner]}</td>
              <td>{g.days}. gün</td>
              <td className="small">
                Vampirler:{' '}
                {g.players
                  .filter((p) => p.role === 'vampire')
                  .map((p) => p.name)
                  .join(', ')}
              </td>
            </tr>
          ))}
        </tbody>
      </table>

      <div className="card stack">
        <b>Tehlikeli bölge</b>
        <Confirm
          className="danger"
          text="Tüm oyuncular, masalar ve istatistikler silinecek. Emin misin?"
          onYes={() => window.confirm('Son kez: etkinlik sıfırlansın mı?') && send({ type: 'admin', action: { a: 'resetEvent' } })}
        >
          Etkinliği sıfırla
        </Confirm>
      </div>
    </div>
  );
}

function WinBar({ label, n, total }: { label: string; n: number; total: number }) {
  const pct = total ? Math.round((n / total) * 100) : 0;
  return (
    <div className="winbar">
      <span>{label}</span>
      <div className="bar">
        <div style={{ width: `${pct}%` }} />
      </div>
      <span>
        {n} ({pct}%)
      </span>
    </div>
  );
}
