import { useEffect, useState } from 'react';
import { AVATARS, type AvatarInfo, type AvatarKind } from '@vk/shared';
import { client, useNet } from '../net';
import { Avatar } from '../ui';

const FAMILY_LABEL: Record<AvatarKind, string> = {
  girl: 'Kızlar',
  boy: 'Oğlanlar',
  elder: 'Bilgeler',
  pirate: 'Korsanlar',
  robot: 'Robotlar',
  alien: 'Uzaylılar',
  cat: 'Kediler',
  bear: 'Ayılar',
  monster: 'Canavarlar',
  royal: 'Saray',
};
/**
 * Seçim ekranındaki gruplar. Fotoğraf paketi tek liste: alt klasördekiler (aynı dizi) yan yana
 * dizilir, başlık gösterilmez. Çizili karakterlerde aile başlıkları.
 */
const GROUPS: { label: string; items: AvatarInfo[] }[] = (() => {
  if (AVATARS.some((a) => a.image)) return [{ label: '', items: AVATARS }];
  const map = new Map<string, AvatarInfo[]>();
  for (const a of AVATARS) {
    const label = a.group ?? FAMILY_LABEL[a.kind as AvatarKind] ?? 'Karakterler';
    map.set(label, [...(map.get(label) ?? []), a]);
  }
  return [...map.entries()].map(([label, items]) => ({ label, items }));
})();

/**
 * Gün boyu kullanılacak karakteri seçme ekranı.
 * Bir karakteri etkinlikte yalnızca bir kişi alabilir; alınanlar sahibinin adıyla gri görünür.
 */
export function AvatarPicker({ onDone }: { onDone?: () => void }) {
  const { me, avatars, error } = useNet();
  const [sel, setSel] = useState<string | null>(me?.avatar ?? null);
  const [sent, setSent] = useState(false);

  useEffect(() => {
    client.send({ type: 'listAvatars' });
  }, []);

  // Sunucu seçimi onayladıysa çık
  useEffect(() => {
    if (sent && me?.avatar && me.avatar === sel) onDone?.();
  }, [sent, me?.avatar, sel]);

  useEffect(() => {
    if (error) setSent(false);
  }, [error]);

  // Seçtiğim karakteri başkası kaptıysa seçimi bırak
  const takenBy = (id: string) => {
    const o = avatars[id];
    return o && o.pid !== me?.id ? o.name : null;
  };
  useEffect(() => {
    if (sel && takenBy(sel)) {
      setSel(null);
      setSent(false);
    }
  }, [avatars]);

  const chosen = AVATARS.find((a) => a.id === sel);
  const free = AVATARS.length - Object.keys(avatars).filter((id) => avatars[id].pid !== me?.id).length;

  return (
    <div className="screen picker-screen">
      <header className="topbar">
        <b>Karakterini seç</b>
        <span className="muted small">{free} karakter boşta</span>
      </header>
      <p className="muted small">
        Bu karakter bugün boyunca seninle: her masada seni bununla tanıyacaklar. Aynı karakteri iki kişi alamaz.
      </p>
      {GROUPS.map((g) => (
        <section key={g.label}>
          {GROUPS.length > 1 && <h3 className="family-title">{g.label}</h3>}
          <div className="avatar-grid">
            {g.items.map((a) => {
              const owner = takenBy(a.id);
              return (
                <button
                  key={a.id}
                  className={`avatar-pick ${sel === a.id ? 'selected' : ''}`}
                  disabled={!!owner}
                  onClick={() => {
                    setSel(a.id);
                    setSent(false);
                  }}
                >
                  <Avatar id={a.id} size={96} />
                  <small>{owner ? `🔒 ${owner}` : a.name}</small>
                </button>
              );
            })}
          </div>
        </section>
      ))}
      <div className="picker-footer">
        {chosen ? (
          <div className="row">
            <Avatar id={chosen.id} size={56} />
            <b className="grow-text">{chosen.name}</b>
            <button
              className="primary"
              disabled={sent}
              onClick={() => {
                setSent(true);
                if (me?.avatar === chosen.id) onDone?.();
                else client.send({ type: 'setAvatar', avatar: chosen.id });
              }}
            >
              {sent ? 'Kaydediliyor…' : 'Bu benim →'}
            </button>
          </div>
        ) : (
          <div className="muted center-text">Bir karakter seç</div>
        )}
        {onDone && me?.avatar && (
          <button className="link small" onClick={onDone}>
            Vazgeç
          </button>
        )}
      </div>
    </div>
  );
}
