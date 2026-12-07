import { useState } from 'react';
import {
  ROLE_INFO,
  SOUNDS,
  STEP_INFO,
  TIMING,
  type MyView,
  type PlayerAction,
  type PublicSeat,
  type RoomView,
} from '@vk/shared';
import { client } from '../net';
import { playSound, unlockAudio } from '../sound';
import { Avatar, Countdown, HoldReveal, PHASE_LABEL, PlayerChip, seatName, useNightSounds, useNow, useWakeLock } from '../ui';

const act = (room: RoomView, action: PlayerAction) => client.send({ type: 'action', roomId: room.id, action });

export function Game({ room, my }: { room: RoomView; my: MyView }) {
  const inGame = room.phase !== 'lobby' && room.phase !== 'ended';
  useWakeLock(true);
  useNightSounds(room, true);
  const me = room.players.find((p) => p.id === my.id);
  const night = room.phase === 'night';
  return (
    <div className={`screen ${night ? 'night' : ''}`}>
      <header className="topbar">
        <span className="row">
          <Avatar id={me?.avatar ?? null} size={28} />
          <b>{me?.name}</b>
        </span>
        <span className="muted">
          {room.name} · {PHASE_LABEL[room.phase]}
          {room.day > 0 && inGame ? ` · ${room.day}. gün` : ''}
        </span>
      </header>
      {inGame && !my.alive && <div className="banner dead">💀 Öldün. Konuşma, gözlerini gece kapalı tut. Oyunu izleyebilirsin.</div>}
      {inGame && my.role && room.phase !== 'intro' && !night && <RoleCard my={my} room={room} />}
      <Phase room={room} my={my} />
    </div>
  );
}

function RoleCard({ my, room }: { my: MyView; room: RoomView }) {
  if (!my.role) return null;
  const info = ROLE_INFO[my.role];
  return (
    <HoldReveal label="Rolümü görmek için basılı tut">
      <div className="role-name">{info.name}</div>
      <div className="small">{info.desc}</div>
      {my.role === 'vampire' && (
        <div className="teammates">
          <b>🩸 Takımın</b>
          {my.teammates.length === 0 ? (
            <div className="small">Bu masadaki tek vampir sensin.</div>
          ) : (
            <div className="chips center-chips">
              {my.teammates.map((id) => {
                const t = room.players.find((p) => p.id === id);
                return t ? <PlayerChip key={id} p={t} size={34} extra={!t.alive ? <small>(öldü)</small> : null} /> : null;
              })}
            </div>
          )}
        </div>
      )}
      {my.seerLog.length > 0 && (
        <div className="small">
          {my.seerLog.map((e) => (
            <div key={e.day}>
              {e.day}. gece: {seatName(room, e.target)} → {e.isVampire ? '🩸 VAMPİR' : 'vampir değil'}
            </div>
          ))}
        </div>
      )}
    </HoldReveal>
  );
}

function Phase({ room, my }: { room: RoomView; my: MyView }) {
  switch (room.phase) {
    case 'lobby':
      return <RoomLobby room={room} my={my} />;
    case 'intro':
      return <Intro room={room} />;
    case 'night':
      return <Night room={room} my={my} />;
    case 'morning':
      return <Morning room={room} />;
    case 'discussion':
      return <Discussion room={room} my={my} />;
    case 'vote':
      return <Vote room={room} my={my} />;
    case 'voteResult':
      return <VoteResult room={room} />;
    case 'ended':
      return <Ended room={room} my={my} />;
  }
}

// ------------------------------------------------------------ masa lobisi

function SoundTest({ room }: { room: RoomView }) {
  const [tested, setTested] = useState(false);
  const name = SOUNDS.find((s) => s.id === room.settings.sound)?.name;
  return (
    <div className="card">
      <b>🔔 Masanın sesi: {name}</b>
      <p className="small muted">
        Gece herkes gözü kapalıyken bu sesle uyandırılırsın. Telefonun <b>sessiz modda olmasın</b>, ses orta seviyede olsun.
      </p>
      <button
        className={tested ? '' : 'primary'}
        onClick={async () => {
          await unlockAudio();
          playSound(room.settings.sound, 1, 1);
          setTested(true);
        }}
      >
        {tested ? '✓ Tekrar dinle' : 'Sesi dinle'}
      </button>
    </div>
  );
}

function RoomLobby({ room, my }: { room: RoomView; my: MyView }) {
  return (
    <>
      <h2>{room.name}</h2>
      <p className="muted">Moderatör oyunu başlatana kadar bekle.</p>
      <SoundTest room={room} />
      <RulesSummary room={room} />
      <div className="card">
        <b>Masadakiler ({room.players.length})</b>
        <div className="chips">
          {room.players.map((p) => (
            <PlayerChip key={p.id} p={p} size={30} />
          ))}
        </div>
      </div>
      <button onClick={() => act(room, { t: 'leave' })}>Masadan ayrıl</button>
    </>
  );
}

function RulesSummary({ room }: { room: RoomView }) {
  const s = room.settings;
  return (
    <div className="card small">
      <b>Bu masadaki roller</b>
      <div>
        {s.vampireCount} Vampir
        {s.doctor && ' · Doktor'}
        {s.seer && ' · Gözcü'}
        {s.jester && ' · Soytarı'} · Köylüler
      </div>
      <div className="muted">
        Tartışma {Math.round(s.discussionSec / 60)} dk · Oylama {s.voteSec} sn · Ölenin rolü {s.revealOnDeath ? 'açıklanır' : 'gizli'}
      </div>
    </div>
  );
}

// ------------------------------------------------------------ tanışma

function Intro({ room }: { room: RoomView }) {
  const now = useNow(200);
  const idx = Math.min(room.players.length - 1, Math.floor((now - room.phaseStartedAt) / (TIMING.introPerPlayerSec * 1000)));
  const p = room.players[Math.max(0, idx)];
  return (
    <div className="center grow">
      <p className="muted">Tanışma turu — adı çıkan elini kaldırsın</p>
      <Avatar id={p.avatar} size={160} />
      <h1 className="huge">{p.name}</h1>
      <p className="muted">
        {idx + 1} / {room.players.length}
      </p>
      <p className="small muted">Sonra gece başlayacak. Rolünü gizli tut!</p>
    </div>
  );
}

// ------------------------------------------------------------ gece

function Night({ room, my }: { room: RoomView; my: MyView }) {
  const n = room.night!;
  const total = n.order.length;
  if (n.stepIndex < 0) {
    return (
      <div className="center grow">
        <div className="logo">🌙</div>
        <h1>Gece geliyor</h1>
        <div className="card night-card">
          <p>
            Bu gece <b>{total} sinyal</b> çalacak.
          </p>
          {my.alive && my.nightSignal ? (
            <p className="huge-text">
              Sen <b>{my.nightSignal}. sinyalde</b> uyan
            </p>
          ) : (
            <p className="huge-text">Sabaha kadar uyu</p>
          )}
          <p className="small">Sabah: masanın sesi 3 kez art arda çalar.</p>
        </div>
        <p>Telefonu ters çevir, gözlerini kapat, başını eğ.</p>
        <Countdown endsAt={room.phaseEndsAt} />
      </div>
    );
  }
  if (my.canActNight) return <NightAction room={room} my={my} />;
  return (
    <div className="center grow sleep">
      <div className="logo">😴</div>
      <p>Gözlerin kapalı kalsın.</p>
      <p className="muted small">
        Şu an {n.stepIndex + 1}. sinyal / {total}
        {my.alive && my.nightSignal ? ` · Sen ${my.nightSignal}. sinyalde uyanacaksın` : ''}
      </p>
    </div>
  );
}

function NightAction({ room, my }: { room: RoomView; my: MyView }) {
  const kind = room.night!.order[room.night!.stepIndex];
  const targets = room.players.filter((p) => p.alive && !(kind !== 'doctor' && p.id === my.id));
  const lastSeer = my.seerLog.find((e) => e.day === room.day);
  const pickedBy = (id: string) =>
    Object.entries(my.vampirePicks ?? {})
      .filter(([v, t]) => t === id && v !== my.id)
      .map(([v]) => seatName(room, v));
  return (
    <>
      <div className="row-between">
        <h2>{STEP_INFO[kind].verb}</h2>
        <Countdown endsAt={room.phaseEndsAt} />
      </div>
      {kind === 'vampire' && my.teammates.length > 0 && (
        <p className="small muted">Takımın: {my.teammates.map((id) => seatName(room, id)).join(', ')} — başını kaldırıp anlaşın.</p>
      )}
      {kind === 'seer' && lastSeer && (
        <HoldReveal label="Sonucu görmek için basılı tut">
          <div className="role-name">{seatName(room, lastSeer.target)}</div>
          <div>{lastSeer.isVampire ? '🩸 VAMPİR' : 'Vampir değil'}</div>
        </HoldReveal>
      )}
      <div className="target-grid">
        {targets.map((p) => {
          const teammate = kind === 'vampire' && my.teammates.includes(p.id);
          const blocked = kind === 'doctor' && my.doctorBlocked === p.id;
          const selfBlocked = kind === 'doctor' && p.id === my.id && !room.settings.doctorSelfProtect;
          const disabled = teammate || blocked || selfBlocked || (kind === 'seer' && !!lastSeer);
          const others = kind === 'vampire' ? pickedBy(p.id) : [];
          return (
            <button
              key={p.id}
              className={`target ${my.myNightPick === p.id ? 'selected' : ''}`}
              disabled={disabled}
              onClick={() => act(room, { t: 'nightPick', target: p.id })}
            >
              <Avatar id={p.avatar} size={52} dim={disabled} />
              <span>{p.name}</span>
              {teammate && <small>takım</small>}
              {blocked && <small>dün korundu</small>}
              {others.length > 0 && <small className="badge">{others.join(', ')}</small>}
            </button>
          );
        })}
      </div>
      <p className="muted small center-text">Seçimini yap, telefonu ters çevir ve gözlerini kapat.</p>
    </>
  );
}

// ------------------------------------------------------------ gündüz

function Morning({ room }: { room: RoomView }) {
  const killed = room.players.find((p) => p.id === room.morning?.killed);
  return (
    <div className="center grow">
      <div className="logo">☀️</div>
      <h1>Sabah oldu</h1>
      <p>Gözlerini aç.</p>
      {killed ? (
        <div className="card center">
          <Avatar id={killed.avatar} size={96} dim />
          <h2>{killed.name}</h2>
          <p>bu gece öldürüldü.</p>
          {killed.role && <p className="pill">Rolü: {ROLE_INFO[killed.role].name}</p>}
        </div>
      ) : (
        <div className="card center">
          <h2>Kimse ölmedi 🎉</h2>
        </div>
      )}
      <Countdown endsAt={room.phaseEndsAt} />
    </div>
  );
}

function Discussion({ room, my }: { room: RoomView; my: MyView }) {
  const d = room.discussion!;
  const canExtend = d.extendsUsed < room.settings.maxExtends;
  return (
    <>
      <div className="center">
        <h2>Tartışma</h2>
        <Countdown endsAt={room.phaseEndsAt} big />
        <p className="muted small">Kim vampir? Konuşun!</p>
      </div>
      {my.alive && (
        <div className="duo">
          <button
            className={`big-btn ${my.discussChoice === 'end' ? 'selected' : ''}`}
            onClick={() => act(room, { t: 'discuss', choice: my.discussChoice === 'end' ? null : 'end' })}
          >
            ⏭ Bitir
            <small>
              {d.endCount}/{d.aliveCount}
            </small>
          </button>
          <button
            className={`big-btn ${my.discussChoice === 'extend' ? 'selected' : ''}`}
            disabled={!canExtend}
            onClick={() => act(room, { t: 'discuss', choice: my.discussChoice === 'extend' ? null : 'extend' })}
          >
            ⏱ +{Math.round(room.settings.extendSec / 60) || 1} dk
            <small>
              {canExtend ? `${d.extendCount}/${d.extendNeeded}` : 'hak kalmadı'}
            </small>
          </button>
        </div>
      )}
      <p className="muted small center-text">
        Herkes "Bitir" derse oylamaya geçilir, herkes "Uzat" derse süre uzar ({d.extendsUsed}/{room.settings.maxExtends} uzatma
        kullanıldı).
      </p>
      <AliveList room={room} />
    </>
  );
}

function AliveList({ room }: { room: RoomView }) {
  return (
    <div className="card">
      <div className="chips">
        {room.players.map((p) => (
          <PlayerChip key={p.id} p={p} size={30} extra={p.role && !p.alive ? <small>({ROLE_INFO[p.role].name})</small> : null} />
        ))}
      </div>
    </div>
  );
}

function Vote({ room, my }: { room: RoomView; my: MyView }) {
  const v = room.vote!;
  const cands = room.players.filter((p) => p.alive && (!v.candidates || v.candidates.includes(p.id)));
  const voted = new Set(v.voted);
  const alive = room.players.filter((p) => p.alive);
  const max = Math.max(0, ...Object.values(v.tally));
  return (
    <>
      <div className="row-between">
        <h2>{v.round > 1 ? 'Tekrar oylama' : 'Kim asılsın?'}</h2>
        <Countdown endsAt={room.phaseEndsAt} />
      </div>
      <p className="muted small">
        {voted.size}/{alive.length} oy verildi · {my.alive ? 'Bitene kadar oyunu değiştirebilirsin.' : 'Ölüler oy veremez.'}
      </p>
      <div className="vote-grid">
        {cands.map((p) => (
          <VoteCard
            key={p.id}
            p={p}
            selected={my.myVote === p.id}
            voted={voted.has(p.id)}
            votes={v.tally[p.id] ?? 0}
            leading={max > 0 && (v.tally[p.id] ?? 0) === max}
            disabled={!my.alive || p.id === my.id}
            onClick={() => act(room, { t: 'vote', target: p.id })}
          />
        ))}
      </div>
      {my.alive && (
        <button className={`skip ${my.myVote === 'skip' ? 'selected' : ''}`} onClick={() => act(room, { t: 'vote', target: 'skip' })}>
          Pas geç{v.skipCount > 0 ? ` (${v.skipCount})` : ''}
        </button>
      )}
      {v.candidates && <p className="muted small">Sadece berabere kalanlar arasında oylama yapılıyor.</p>}
      <div className="chips small muted">
        Oy vermeyenler:{' '}
        {alive
          .filter((p) => !voted.has(p.id))
          .map((p) => p.name)
          .join(', ') || '—'}
      </div>
    </>
  );
}

function VoteCard(props: {
  p: PublicSeat;
  selected: boolean;
  voted: boolean;
  votes: number;
  leading: boolean;
  disabled: boolean;
  onClick: () => void;
}) {
  const { p } = props;
  return (
    <button
      className={`vote-card ${props.selected ? 'selected' : ''} ${props.leading ? 'leading' : ''}`}
      disabled={props.disabled}
      onClick={props.onClick}
    >
      <Avatar id={p.avatar} size={48} />
      <span className="vote-name">{p.name}</span>
      <span className={`vote-count ${props.votes ? 'has' : ''}`}>{props.votes} oy</span>
      {props.voted && <span className="voted-badge">✓ oy verdi</span>}
    </button>
  );
}

function VoteResult({ room }: { room: RoomView }) {
  const r = room.voteResult!;
  const seat = (id: string) => room.players.find((p) => p.id === id)!;
  const lynched = r.lynched ? seat(r.lynched) : null;
  return (
    <>
      <h2>Oylama sonucu</h2>
      <div className="stack">
        {r.rows.map((row) => {
          const p = seat(row.target);
          return (
            <div key={row.target} className={`result-row ${row.target === r.lynched ? 'lynched' : ''}`}>
              <div className="row">
                <Avatar id={p.avatar} size={42} />
                <b>{p.name}</b>
                <span className="pill">{row.count} oy</span>
              </div>
              {row.voters && (
                <div className="voters">
                  {row.voters.map((vid) => (
                    <span key={vid} title={seat(vid).name} className="voter">
                      <Avatar id={seat(vid).avatar} size={24} />
                      <small>{seat(vid).name}</small>
                    </span>
                  ))}
                </div>
              )}
            </div>
          );
        })}
        {r.skips.count > 0 && (
          <div className="result-row">
            <div className="row">
              <b>Pas geçenler</b> <span className="pill">{r.skips.count}</span>
            </div>
            {r.skips.voters && (
              <div className="voters">
                {r.skips.voters.map((vid) => (
                  <span key={vid} className="voter">
                    <Avatar id={seat(vid).avatar} size={24} />
                    <small>{seat(vid).name}</small>
                  </span>
                ))}
              </div>
            )}
          </div>
        )}
      </div>
      <div className="card center">
        {lynched ? (
          <>
            <h2>{lynched.name} asıldı</h2>
            {lynched.role && <p className="pill">Rolü: {ROLE_INFO[lynched.role].name}</p>}
          </>
        ) : r.revote ? (
          <h3>Beraberlik! Berabere kalanlar arasında tekrar oylanacak.</h3>
        ) : (
          <h3>{r.tie ? 'Beraberlik — kimse asılmadı.' : 'Kimse asılmadı.'}</h3>
        )}
        <Countdown endsAt={room.phaseEndsAt} />
      </div>
    </>
  );
}

// ------------------------------------------------------------ bitiş

const WIN_TEXT = { village: '🏡 Köylüler kazandı!', vampires: '🩸 Vampirler kazandı!', jester: '🤡 Soytarı kazandı!' };

function Ended({ room, my }: { room: RoomView; my: MyView }) {
  const e = room.ended;
  return (
    <>
      <div className="center">
        <h1>{e ? WIN_TEXT[e.winner] : 'Oyun bitti'}</h1>
        {e && <p className="pill">{e.winners.includes(my.id) ? 'Kazandın 🎉' : 'Kaybettin'}</p>}
      </div>
      <div className="stack">
        {room.players.map((p) => (
          <div key={p.id} className={`result-row ${e?.winners.includes(p.id) ? 'winner' : ''}`}>
            <div className="row">
              <Avatar id={p.avatar} size={36} dim={!p.alive} />
              <b>{p.name}</b>
              <span className="pill">{p.role ? ROLE_INFO[p.role].name : '?'}</span>
              {!p.alive && <small className="muted">{p.removed ? 'çıkarıldı' : 'öldü'}</small>}
            </div>
          </div>
        ))}
      </div>
      <p className="muted center-text">Moderatör yeni oyunu başlatınca masaya dönülecek.</p>
    </>
  );
}
