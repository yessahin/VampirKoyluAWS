import { useState } from 'react';
import { TIMING, SOLO_STEP_SEC } from '@vk/shared';
import { type Cue, playCue, previewRooster, unlockAudio } from './sound';

/** Gecenin sesleri: sırasıyla ne çalar, ne yapılır. Her satırda dinleme düğmesi (sesi de açar). */
const ROWS: { cue: Cue | 'rooster'; icon: string; name: string; what: string }[] = [
  { cue: 'sleep', icon: '😴', name: 'Uyu sesi', what: 'Herkes telefonu ters çevirir, gözlerini kapatır.' },
  { cue: 'vampire', icon: '🧛', name: 'Vampir sesi', what: 'Vampirler uyanır, birlikte kurbanı seçer.' },
  { cue: 'doctor', icon: '🩺', name: 'Doktor sesi', what: 'Doktor uyanır, korunacak kişiyi seçer.' },
  { cue: 'seer', icon: '🔮', name: 'Gözcü sesi', what: 'Gözcü uyanır, birinin vampir olup olmadığına bakar.' },
  { cue: 'rooster', icon: '🐓', name: 'Horoz', what: 'Sabah oldu: herkes uyanır.' },
];

export function NightSoundList() {
  const [playing, setPlaying] = useState<string | null>(null);
  const play = async (cue: Cue | 'rooster') => {
    await unlockAudio();
    setPlaying(cue);
    if (cue === 'rooster') await previewRooster();
    else playCue(cue);
    setTimeout(() => setPlaying((p) => (p === cue ? null : p)), 1500);
  };
  return (
    <div className="night-sounds">
      {ROWS.map((r) => (
        <div key={r.cue} className="night-sound-row">
          <span className="night-sound-icon">{r.icon}</span>
          <span className="grow">
            <b>{r.name}</b>
            <br />
            <small className="muted">{r.what}</small>
          </span>
          <button className="small-btn primary" onClick={() => play(r.cue)}>
            {playing === r.cue ? '🔊' : '▶ Dinle'}
          </button>
        </div>
      ))}
    </div>
  );
}

/** Gecenin akışı, süreleriyle */
export function NightFlow() {
  const gap = TIMING.nightGapSec;
  return (
    <ol className="night-flow small">
      <li>😴 Uyu sesi — herkes uyur</li>
      <li>{gap} sn sonra 🧛 vampir sesi — vampirler 10 sn içinde seçer</li>
      <li>😴 Uyu sesi, {gap} sn sonra 🩺 doktor sesi — doktor {SOLO_STEP_SEC} sn içinde seçer</li>
      <li>😴 Uyu sesi, {gap} sn sonra 🔮 gözcü sesi — gözcü {SOLO_STEP_SEC} sn içinde seçer</li>
      <li>😴 Uyu sesi, {gap} sn sonra 🐓 horoz — sabah, herkes uyanır</li>
    </ol>
  );
}

const SEEN_KEY = 'vk-night-help-seen';

/** İlk kez masalar ekranına gelene gecenin nasıl işlediğini anlatan pencere */
export function NightHelp() {
  const [open, setOpen] = useState(() => !localStorage.getItem(SEEN_KEY));
  const close = () => {
    localStorage.setItem(SEEN_KEY, '1');
    setOpen(false);
  };
  return (
    <>
      <button className="link small" onClick={() => setOpen(true)}>
        🌙 Gece nasıl işler?
      </button>
      {open && (
        <div className="modal-backdrop" onClick={close}>
          <div className="modal card" onClick={(e) => e.stopPropagation()}>
            <h2>🌙 Gece nasıl işler?</h2>
            <p className="small">
              Gece herkes gözü kapalıdır. Kimin uyanacağını <b>telefondan çalan ses</b> söyler: her rolün kendi sesi var.
              Sesini duyunca gözünü aç, telefondan seçimini yap, <b>uyu sesini</b> duyunca tekrar gözünü kapat.
            </p>
            <NightFlow />
            <p className="small muted">
              Doktor ya da gözcü ölse de (rolü açıklanmadıysa) sesi çalmaya devam eder, böylece kimse öldüğünü anlamaz.
            </p>
            <NightSoundList />
            <p className="warn small">
              🔇 Telefonun sessiz modda olmasın, ses açık olsun. 🔒 Gece ekranı kilitleme, sadece ters çevir.
            </p>
            <button className="primary" onClick={close}>
              Anladım
            </button>
          </div>
        </div>
      )}
    </>
  );
}
