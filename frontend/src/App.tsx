import { useEffect, useState } from 'react';
import { AvatarPicker } from './screens/AvatarPicker';
import { client, useNet } from './net';
import { AdminApp } from './screens/Admin';
import { Lobby, Register, SbgBadge, WaitingApproval } from './screens/Entry';
import { Game } from './screens/Game';
import { ModApp } from './screens/Mod';
import { ConnectionBar, ErrorToast } from './ui';

function PlayerApp() {
  const { me, needName, rooms, lobby, status } = useNet();
  const [picking, setPicking] = useState(false);

  // Moderatör başka masayı izliyorsa, oyuncu ekranına dönünce kendi masasına abone ol
  useEffect(() => {
    if (status === 'open' && me?.isMod && me.roomId) client.send({ type: 'watchRoom', roomId: me.roomId });
  }, [status, me?.isMod, me?.roomId]);

  if (!me) {
    if (needName) return <Register />;
    return <div className="screen center muted">Bağlanıyor…</div>;
  }
  if (!me.avatar) return <AvatarPicker />;
  if (!me.roomId) return picking ? <AvatarPicker onDone={() => setPicking(false)} /> : <Lobby onChangeAvatar={() => setPicking(true)} />;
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
