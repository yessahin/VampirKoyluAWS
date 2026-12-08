import type { Stats } from './protocol';
import type { GameResult, Role, Room } from './types';

export function toResult(r: Room): GameResult | null {
  if (r.phase !== 'ended' || !r.winner) return null;
  return {
    roomId: r.id,
    roomName: r.name,
    gameNo: r.gameNo,
    endedAt: r.phaseStartedAt,
    winner: r.winner,
    days: r.day,
    players: r.players.map((p) => ({
      id: p.id,
      name: p.name,
      avatar: p.avatar,
      role: p.role ?? 'villager',
      alive: p.alive,
      won: r.winners.includes(p.id),
    })),
  };
}

export function computeStats(results: GameResult[]): Stats {
  const wins = { village: 0, vampires: 0, jester: 0 };
  const vamp = new Map<string, number>();
  const players = new Map<string, { name: string; wins: number; games: number }>();
  const roles: Role[] = ['vampire', 'villager', 'doctor', 'seer', 'gunslinger', 'jester'];
  const roleWins = Object.fromEntries(roles.map((r) => [r, { games: 0, wins: 0 }])) as Stats['roleWins'];
  for (const g of results) {
    wins[g.winner] += 1;
    for (const p of g.players) {
      const pl = players.get(p.id) ?? { name: p.name, wins: 0, games: 0 };
      pl.games += 1;
      if (p.won) pl.wins += 1;
      players.set(p.id, pl);
      roleWins[p.role].games += 1;
      if (p.won) roleWins[p.role].wins += 1;
      if (p.role === 'vampire' && p.won) vamp.set(p.name, (vamp.get(p.name) ?? 0) + 1);
    }
  }
  return {
    games: results.length,
    wins,
    topVampires: [...vamp.entries()].map(([name, w]) => ({ name, wins: w })).sort((a, b) => b.wins - a.wins).slice(0, 5),
    topPlayers: [...players.values()].sort((a, b) => b.wins - a.wins || a.games - b.games).slice(0, 5),
    roleWins,
  };
}
