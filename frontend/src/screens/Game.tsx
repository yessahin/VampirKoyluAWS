import { useState } from 'react';
import {
  ROLE_INFO,
  STEP_INFO,
  TIMING,
  type MyView,
  type PlayerAction,
  type PublicSeat,
  type Role,
  type RoomView,
} from '@vk/shared';
import { client } from '../net';
import { playCue, unlockAudio } from '../sound';
import { NightSoundList } from '../NightGuide';
import {
  Avatar,
  Confirm,
  Countdown,
  HoldReveal,
  PHASE_LABEL,
  PlayerChip,
  seatName,
  useAudioReady,
  useNightSounds,
  useStep,
  useWakeLock,
} from '../ui';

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
        <span className="row topbar-right">
          <span className="muted">
            {room.name} · {PHASE_LABEL[room.phase]}
            {room.day > 0 && inGame ? ` · ${room.day}. gün` : ''}
          </span>
          {my.seated && (
            <Confirm
              className="small-btn danger"
              text={
                inGame
                  ? 'Oyun sürüyor. Ayrılırsan bu oyundan çıkarılırsın ve geri dönemezsin. Emin misin?'
                  : 'Masadan ayrılmak istiyor musun?'
              }
              onYes={() => act(room, { t: 'leave' })}
            >
              Ayrıl
            </Confirm>
          )}
        </span>
      </header>
      {inGame && my.alive && <SoundOffBanner room={room} />}
      {inGame && !my.alive && <div className="banner dead">💀 Öldün. Konuşma, gözlerini gece kapalı tut. Oyunu izleyebilirsin.</div>}
      {inGame && my.role && room.phase !== 'roles' && room.phase !== 'intro' && !night && <RoleCard my={my} room={room} />}
      {inGame && <ShotBanner room={room} />}
      {inGame && my.alive && DAY_PHASES.includes(room.phase) && <SecretAction room={room} my={my} />}
      <Phase room={room} my={my} />
    </div>
  );
}

const DAY_PHASES: RoomView['phase'][] = ['morning', 'discussion', 'vote'];

/** Bugün silahşör birini vurduysa herkese duyur */
function ShotBanner({ room }: { room: RoomView }) {
  if (!['morning', 'discussion', 'vote', 'voteResult'].includes(room.phase)) return null;
  const today = room.shots.filter((s) => s.day === room.day);
  if (!today.length) return null;
  return (
    <>
      {today.map((s) => {
        const by = room.players.find((p) => p.id === s.by);
        const t = room.players.find((p) => p.id === s.target);
        if (!by || !t) return null;
        return (
          <div key={s.by} className="banner shot">
            <div className="row shot-row">
              <Avatar id={by.avatar} size={40} />
              <span className="shot-gun">🔫</span>
              <Avatar id={t.avatar} size={40} dim />
            </div>
            <div>
              <b>{by.name}</b> silahşörmüş! <b>{t.name}</b> vuruldu
              {t.role ? ` (${ROLE_INFO[t.role].name})` : ''}.
            </div>
          </div>
        );
      })}
    </>
  );
}

/**
 * Gündüz hayatta olan herkeste aynı görünen "Gizli eylem" düğmesi: ekrana bakan biri kimin
 * silahşör olduğunu düğmeden anlayamasın. Sadece silahşör açınca hedef seçebilir.
 */
function SecretAction({ room, my }: { room: RoomView; my: MyView }) {
  const [openAt, setOpenAt] = useState<number | null>(null);
  const open = openAt === room.phaseNo;
  if (!open) {
    return (
      <button className="secret-btn" onClick={() => setOpenAt(room.phaseNo)}>
        🤫 Gizli eylem
      </button>
    );
  }
  const close = () => setOpenAt(null);
  if (!my.gun?.canShoot) {
    return (
      <div className="card center small">
        <p>{my.gun?.used ? 'Tek kurşununu kullandın.' : 'Gündüz kullanabileceğin gizli bir eylemin yok.'}</p>
        <button className="small-btn" onClick={close}>
          Kapat
        </button>
      </div>
    );
  }
  const targets = room.players.filter((p) => p.alive && p.id !== my.id);
  return (
    <div className="card stack gun-card">
      <div className="row-between">
        <b>🔫 Tek kurşunun var — kimi vuracaksın?</b>
        <button className="small-btn" onClick={close}>
          Kapat
        </button>
      </div>
      <small className="muted">Vurduğun kişi hemen ölür ve herkes senin silahşör olduğunu öğrenir. Bir kez kullanılır.</small>
      <div className="target-grid">
        {targets.map((p) => (
          <Confirm
            key={p.id}
            className="target"
            text={`${p.name} vurulsun mu? Rolün herkese açıklanacak ve kurşunun bitecek.`}
            onYes={() => {
              act(room, { t: 'shoot', target: p.id });
              close();
            }}
          >
            <Avatar id={p.avatar} size={52} />
            <span>{p.name}</span>
          </Confirm>
        ))}
      </div>
    </div>
  );
}

/** Oyun sırasında ses kapalıysa (sayfa yenilendi, hiç açılmadı...) uyar: gece sinyalleri çalmaz */
function SoundOffBanner({ room }: { room: RoomView }) {
  const [ready, refresh] = useAudioReady();
  if (ready) return null;
  return (
    <button
      className="banner sound-off"
      onClick={async () => {
        await unlockAudio();
        playCue('sleep');
        refresh();
      }}
    >
      🔇 Ses kapalı — gece sinyallerini duymak için <b>buraya dokun</b>
    </button>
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
              {e.day}. gece: {seatName(room, e.target)} → {seerRoleText(e)}
            </div>
          ))}
        </div>
      )}
    </HoldReveal>
  );
}

function Phase({ room, my }: { room: RoomView; my: MyView }) {
  // Bitiş ekranından "Masaya dön" ile masa lobisine geçilen oyun
  const [backFrom, setBackFrom] = useState<number | null>(null);
  if (room.phase === 'ended' && backFrom === room.gameNo) return <RoomLobby room={room} my={my} />;
  switch (room.phase) {
    case 'lobby':
      return <RoomLobby room={room} my={my} />;
    case 'roles':
      return <RolesReveal room={room} my={my} />;
    case 'intro':
      return <Intro room={room} />;
    case 'night':
      return <Night room={room} my={my} />;
    case 'morning':
      return <Morning room={room} my={my} />;
    case 'discussion':
      return <Discussion room={room} my={my} />;
    case 'vote':
      return <Vote room={room} my={my} />;
    case 'voteResult':
      return <VoteResult room={room} />;
    case 'ended':
      return <Ended room={room} my={my} onBack={() => {
            setBackFrom(room.gameNo);
            window.scrollTo(0, 0);
          }} />;
  }
}

// ------------------------------------------------------------ masa lobisi

function SoundTest() {
  return (
    <div className="card">
      <b>🔔 Gece sesleri</b>
      <p className="small muted">
        Gece kimin uyanacağını telefondan çalan ses söyler. Seslerini öğren; telefonun <b>sessiz modda olmasın</b>.
      </p>
      <NightSoundList />
    </div>
  );
}

function RoomLobby({ room, my }: { room: RoomView; my: MyView }) {
  const again = room.gameNo >= 1;
  const ready = new Set(room.ready);
  const iAmReady = ready.has(my.id);
  return (
    <>
      <h2>{room.name}</h2>
      {again ? (
        <div className="card stack ready-card">
          <b>Yeni oyun</b>
          <p className="small muted">
            Masadaki herkes hazır olunca oyun kendiliğinden başlar. Moderatör de istediği an başlatabilir.
          </p>
          <div className="ready-count">
            {ready.size}/{room.players.length} hazır
          </div>
          {iAmReady ? (
            <>
              <div className="ready-me">✓ Hazırsın — herkes hazır olunca oyun başlayacak</div>
              <button className="action-btn danger" onClick={() => act(room, { t: 'ready', ready: false })}>
                İptal et
              </button>
            </>
          ) : (
            <button className="action-btn primary" onClick={() => act(room, { t: 'ready', ready: true })}>
              Hazırım
            </button>
          )}
        </div>
      ) : (
        <p className="muted">Moderatör oyunu başlatana kadar bekle.</p>
      )}
      <SoundTest />
      <RulesSummary room={room} />
      <div className="card">
        <b>Masadakiler ({room.players.length})</b>
        <div className="chips">
          {room.players.map((p) => (
            <PlayerChip
              key={p.id}
              p={{ ...p, alive: true }}
              size={30}
              extra={again ? <small>{ready.has(p.id) ? '✓' : '…'}</small> : null}
            />
          ))}
        </div>
      </div>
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
        {s.seer && ' · Avcı'}
        {s.gunslinger && ' · Silahşör'}
        {s.jester && ' · Soytarı'} · Köylüler
      </div>
      <div className="muted">
        Tartışma {Math.round(s.discussionSec / 60)} dk · Oylama {s.voteSec} sn · Ölenin rolü {s.revealOnDeath ? 'açıklanır' : 'gizli'}
      </div>
    </div>
  );
}

// ------------------------------------------------------------ roller

/** Oyun başı: herkes rolüne basılı tutarak gizlice bakar, sonra tanışma turu başlar */
function RolesReveal({ room, my }: { room: RoomView; my: MyView }) {
  return (
    <div className="center grow roles-reveal">
      <p className="muted">Roller dağıtıldı — kimse kimsenin rolünü bilmiyor</p>
      <Countdown endsAt={room.phaseEndsAt} startedAt={room.phaseStartedAt} big />
      {my.role ? <RoleCard my={my} room={room} /> : <p className="muted">Bu oyunda rolün yok, izliyorsun.</p>}
      <p className="small muted">Ekranı kimseye gösterme. Süre bitince tanışma turu başlayacak.</p>
    </div>
  );
}

// ------------------------------------------------------------ tanışma

function Intro({ room }: { room: RoomView }) {
  const step = useStep(room.phaseStartedAt, TIMING.introPerPlayerSec * 1000);
  const idx = Math.min(room.players.length - 1, step);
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

/** Avcının öğrendiği: izi sürülenin rolü */
function seerRoleText(e: { isVampire: boolean; role: Role | null }) {
  if (e.isVampire) return '🩸 VAMPİR';
  return e.role ? ROLE_INFO[e.role].name : 'Vampir değil';
}

const CUE_ICON = { vampire: '🧛', doctor: '🩺', seer: '🏹' } as const;

function Night({ room, my }: { room: RoomView; my: MyView }) {
  const n = room.night!;
  if (my.canActNight) return <NightAction room={room} my={my} />;
  const cur = n.stepIndex >= 0 ? n.order[n.stepIndex] : null;
  const next = n.awake ? null : n.order[n.stepIndex + 1];
  return (
    <div className="center grow sleep">
      <div className="logo">{n.awake && cur ? CUE_ICON[cur] : '😴'}</div>
      <h1>{n.stepIndex < 0 ? 'Gece başladı' : n.awake && cur ? `${STEP_INFO[cur].name} uyanık` : 'Herkes uyuyor'}</h1>
      <p>Telefonu ters çevir, gözlerini kapat. Kendi sesini duyunca uyan.</p>
      <ol className="night-flow small">
        {n.order.map((k, i) => (
          <li key={k} className={i === n.stepIndex && n.awake ? 'now' : ''}>
            {CUE_ICON[k]} {STEP_INFO[k].name}
          </li>
        ))}
        <li>🐓 Sabah</li>
      </ol>
      <p className="muted small">{next ? `Sıradaki: ${STEP_INFO[next].name}` : !n.awake && n.stepIndex >= 0 ? 'Sıradaki: sabah' : ''}</p>
      {!my.alive && <p className="small muted">Sen sabaha kadar izliyorsun.</p>}
      <p className="warn small">🔒 Ekranı kilitleme — kilitlenirse ses çalmaz.</p>
    </div>
  );
}

function NightAction({ room, my }: { room: RoomView; my: MyView }) {
  const kind = room.night!.order[room.night!.stepIndex];
  const targets = room.players.filter((p) => p.alive && !(kind !== 'doctor' && p.id === my.id));
  const lastSeer = my.seerLog.find((e) => e.day === room.day);
  // Avcının seçimi geri alınamaz: dokunmak seçer, "İzini sür" gönderir
  const [seerDraft, setSeerDraft] = useState<string | null>(null);
  const confirmSeer = kind === 'seer' && !lastSeer;
  const pickedBy = (id: string) =>
    Object.entries(my.vampirePicks ?? {})
      .filter(([v, t]) => t === id && v !== my.id)
      .map(([v]) => seatName(room, v));
  return (
    <>
      <div className="row-between">
        <h2>{STEP_INFO[kind].verb}</h2>
        <Countdown endsAt={room.phaseEndsAt} startedAt={room.phaseStartedAt} />
      </div>
      {kind === 'vampire' && my.teammates.length > 0 && (
        <p className="small muted">Takımın: {my.teammates.map((id) => seatName(room, id)).join(', ')} — başını kaldırıp anlaşın.</p>
      )}
      {kind === 'seer' && lastSeer && (
        <div className={`card seer-result ${lastSeer.isVampire ? 'is-vampire' : ''}`}>
          <div>{seatName(room, lastSeer.target)}</div>
          <div className="role-name">{seerRoleText(lastSeer)}</div>
        </div>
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
              className={`target ${my.myNightPick === p.id ? 'selected' : ''} ${confirmSeer && seerDraft === p.id ? 'drafting' : ''}`}
              disabled={disabled}
              onClick={() =>
                confirmSeer
                  ? setSeerDraft(seerDraft === p.id ? null : p.id)
                  : act(room, { t: 'nightPick', target: p.id })
              }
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
      {confirmSeer && seerDraft && (
        <div className="vote-confirm">
          <button
            className="primary grow"
            onClick={() => {
              act(room, { t: 'nightPick', target: seerDraft });
              setSeerDraft(null);
            }}
          >
            İzini sür: {seatName(room, seerDraft)}
          </button>
          <button className="small-btn" onClick={() => setSeerDraft(null)}>
            Vazgeç
          </button>
        </div>
      )}
      {kind === 'vampire' && !my.myNightPick && (
        <p className="warn small center-text">Süre dolana kadar seçmezseniz bu gece kimse ölmez.</p>
      )}
      <p className="muted small center-text">Seçimini yap, telefonu ters çevir (ekranı kilitleme) ve gözlerini kapat.</p>
    </>
  );
}

// ------------------------------------------------------------ gündüz

function Morning({ room, my }: { room: RoomView; my: MyView }) {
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
      {my.vampiresIdle && (
        <p className="warn small center-text">🩸 Takımın dün gece kimseyi seçmedi (sadece vampirler görür).</p>
      )}
      <p className="muted small">Tartışma başlıyor</p>
      <Countdown endsAt={room.phaseEndsAt} startedAt={room.phaseStartedAt} big />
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
        <Countdown endsAt={room.phaseEndsAt} startedAt={room.phaseStartedAt} big />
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

/** Yaşayanlar üstte, ölüler en altta (kendi aralarında masadaki sırayla) */
function aliveFirst<T extends { alive: boolean }>(players: T[]): T[] {
  return [...players.filter((p) => p.alive), ...players.filter((p) => !p.alive)];
}

function AliveList({ room }: { room: RoomView }) {
  return (
    <div className="card">
      <div className="chips">
        {aliveFirst(room.players).map((p) => (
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
  const leaders = cands.filter((p) => max > 0 && (v.tally[p.id] ?? 0) === max);
  // Dokununca oy verilir; süre bitene kadar başkasına dokunarak değiştirilir, "Oyumu geri al" ile geri alınır
  const pick = (target: string) => {
    if (target !== my.myVote) act(room, { t: 'vote', target });
  };
  const nameOf = (id: string) => (id === 'skip' ? 'Pas' : (room.players.find((p) => p.id === id)?.name ?? '?'));
  // Oy detayları açıksa her adayın üstünde ona oy verenlerin resimleri canlı görünür
  const votersOf = (target: string) =>
    v.votes
      ? Object.entries(v.votes)
          .filter(([, t]) => t === target)
          .map(([vid]) => room.players.find((p) => p.id === vid))
          .filter((p): p is PublicSeat => !!p)
      : null;
  return (
    <>
      <div className="row-between">
        <h2>{v.round > 1 ? 'Tekrar oylama' : 'Kim asılsın?'}</h2>
        <Countdown endsAt={room.phaseEndsAt} startedAt={room.phaseStartedAt} />
      </div>
      <p className="muted small">
        {voted.size}/{alive.length} oy verildi ·{' '}
        {my.alive
          ? my.myVote
            ? `Oyun: ${nameOf(my.myVote)} — süre bitene kadar değiştirebilirsin.`
            : 'Oy vermek için birine dokun.'
          : 'Ölüler oy veremez.'}
      </p>
      <div className="vote-leader">
        {max === 0
          ? 'Henüz kimse oy almadı'
          : leaders.length > 1
            ? `Berabere: ${leaders.map((p) => p.name).join(', ')} (${max}'er oy)`
            : `Önde: ${leaders[0].name} (${max} oy)`}
      </div>
      <div className="vote-grid">
        {cands.map((p) => (
          <VoteCard
            key={p.id}
            p={p}
            selected={my.myVote === p.id}
            voted={voted.has(p.id)}
            votes={v.tally[p.id] ?? 0}
            max={max}
            leading={max > 0 && (v.tally[p.id] ?? 0) === max}
            disabled={!my.alive || p.id === my.id}
            voters={votersOf(p.id)}
            onClick={() => pick(p.id)}
          />
        ))}
      </div>
      {my.alive && (
        <button
          className={`skip ${my.myVote === 'skip' ? 'selected' : ''}`}
          onClick={() => pick('skip')}
        >
          Pas geç{v.skipCount > 0 ? ` (${v.skipCount})` : ''}
          <LiveVoters voters={votersOf('skip')} />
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
      {my.alive && my.myVote && (
        <div className="vote-confirm">
          <span className="grow">
            Oyun: <b>{nameOf(my.myVote)}</b>
          </span>
          <button className="small-btn danger" onClick={() => act(room, { t: 'unvote' })}>
            Oyumu geri al
          </button>
        </div>
      )}
    </>
  );
}

function VoteCard(props: {
  p: PublicSeat;
  selected: boolean;
  voted: boolean;
  votes: number;
  max: number;
  leading: boolean;
  disabled: boolean;
  voters: PublicSeat[] | null;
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
      <span className="vote-bar">
        <span
          style={{
            width: props.max ? `${(props.votes / props.max) * 100}%` : 0,
          }}
        />
      </span>
      <LiveVoters voters={props.voters} />
      {props.voted && <span className="voted-badge">✓ oy verdi</span>}
      {props.selected && <span className="my-vote-badge">Oyum</span>}
    </button>
  );
}

function LiveVoters({ voters }: { voters: PublicSeat[] | null }) {
  if (!voters || voters.length === 0) return null;
  return (
    <span className="live-voters">
      {voters.map((s) => (
        <span key={s.id} className="live-voter" title={s.name}>
          <Avatar id={s.avatar} size={22} />
        </span>
      ))}
    </span>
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
        <Countdown endsAt={room.phaseEndsAt} startedAt={room.phaseStartedAt} />
      </div>
    </>
  );
}

// ------------------------------------------------------------ bitiş

const WIN_TEXT = {
  village: '🏡 Köylüler kazandı!',
  vampires: '🩸 Vampirler kazandı!',
  jester: '🤡 Soytarı kazandı!',
};

/** Bitiş ekranında satırlar: vampirler, özel roller, köylüler */
const END_GROUPS: {
  label: string;
  roles: Role[] | null;
  showRole?: boolean;
}[] = [
  { label: 'Vampirler', roles: ['vampire'] },
  { label: 'Özel roller', roles: ['doctor', 'seer', 'gunslinger', 'jester'], showRole: true },
  { label: 'Köylüler', roles: ['villager'] },
  { label: 'Rolü bilinmeyen', roles: null },
];

function Ended({ room, my, onBack }: { room: RoomView; my: MyView; onBack: () => void }) {
  const e = room.ended;
  return (
    <>
      <div className="center">
        <h1>{e ? WIN_TEXT[e.winner] : 'Oyun bitti'}</h1>
        {e && <p className="pill">{e.winners.includes(my.id) ? 'Kazandın 🎉' : 'Kaybettin'}</p>}
      </div>
      <div className="stack">
        {END_GROUPS.map((g) => {
          const ps = room.players.filter((p) => (g.roles ? !!p.role && g.roles.includes(p.role) : !p.role));
          if (!ps.length) return null;
          return (
            <div key={g.label} className="end-group">
              {!g.showRole && <small className="muted">{g.label}</small>}
              <div className="end-row">
                {ps.map((p) => (
                  <div key={p.id} className="end-cell">
                    {g.showRole && <small className="muted">{p.role ? ROLE_INFO[p.role].name : ''}</small>}
                    <div
                      className={`end-seat ${e?.winners.includes(p.id) ? 'winner' : ''} ${p.alive ? '' : 'dead'}`}
                      title={p.alive ? undefined : p.removed ? 'Çıkarıldı' : 'Öldü'}
                    >
                      <Avatar id={p.avatar} size={52} />
                      <b>{p.name}</b>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          );
        })}
      </div>
      <button className="primary action-btn" onClick={onBack}>
        Masaya dön →
      </button>
    </>
  );
}
