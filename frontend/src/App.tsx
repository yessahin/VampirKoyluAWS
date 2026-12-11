import { useEffect, useState } from 'react';
import { AvatarPicker } from './screens/AvatarPicker';
import { client, useNet } from './net';
import { AdminApp } from './screens/Admin';
import { Lobby, Register, SbgBadge, WaitingApproval } from './screens/Entry';
import { Game } from './screens/Game';
import { ModApp } from './screens/Mod';
import { clearTargetRoom, captureTableParam, targetRoom } from './tableLink';
import { ConnectionBar, ErrorToast } from './ui';

captureTableParam();

function PlayerApp() {
  const { me, needName, rooms, lobby, status } = useNet();
  const [picking, setPicking] = useState(false);
  const [target, setTarget] = useState(targetRoom);
  const [notice, setNotice] = useState<string | null>(null);

  // Masaya özel QR'dan gelindiyse: ad + karakter seçilince doğrudan o masaya katıl
  useEffect(() => {
    if (!target || status !== 'open' || !me?.avatar) return;
    const done = (msg: string | null = null) => {
      clearTargetRoom();
      setTarget(null);
      setNotice(msg);
    };
    if (me.roomId) return done(); // zaten bir masada
    if (lobby.length === 0) return; // masa listesi henüz gelmedi
    const r = lobby.find((x) => x.id === target);
    if (!r) return done('QR koddaki masa artık açık değil. Aşağıdan masanı seç.');
    if (r.phase !== 'lobby' && r.phase !== 'ended') return done(`${r.name} masasında oyun sürüyor. Bitince tekrar dene.`);
    client.send({ type: 'joinRoom', roomId: r.id });
    done();
  }, [target, status, me?.avatar, me?.roomId, lobby]);

  // Moderatör başka masayı izliyorsa, oyuncu ekranına dönünce kendi masasına abone ol
  useEffect(() => {
    if (status === 'open' && me?.isMod && me.roomId) client.send({ type: 'watchRoom', roomId: me.roomId });
  }, [status, me?.isMod, me?.roomId]);

  if (!me) {
    if (needName) return <Register tableName={lobby.find((r) => r.id === target)?.name} />;
    return <div className="screen center muted">Bağlanıyor…</div>;
  }
  if (!me.avatar) return <AvatarPicker />;
  if (!me.roomId) {
    if (picking) return <AvatarPicker onDone={() => setPicking(false)} />;
    if (target && lobby.some((r) => r.id === target)) return <div className="screen center muted">Masaya katılınıyor…</div>;
    return <Lobby notice={notice} onChangeAvatar={() => setPicking(true)} />;
  }
  const rs = rooms[me.roomId];
  if (!rs || !rs.my) {
    const name = lobby.find((r) => r.id === me.roomId)?.name ?? 'Masa';
    return <div className="screen center muted">{name} yükleniyor…</div>;
  }
  if (rs.my.pending) return <WaitingApproval roomName={rs.room.name} roomId={rs.room.id} />;
  return <Game room={rs.room} my={rs.my} />;
}

export function App() {
  const path = location.pathname.replace(/\/+$/, '');
  return (
    <div className="app">
      <ConnectionBar />
      {path === '/admin' ? <AdminApp /> : path === '/mod' ? <ModApp /> : <PlayerApp />}
      <footer className="app-footer">
        <SbgBadge />
      </footer>
      <ErrorToast />
    </div>
  );
}
