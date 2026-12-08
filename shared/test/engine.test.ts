import { describe, expect, it } from 'vitest';
import {
  AVATAR_IDS,
  TIMING,
  apply,
  createRoom,
  myView,
  nightOrder,
  roomView,
  type Cmd,
  type Role,
  type Room,
  type Settings,
} from '../src';

// --------------------------------------------------------- test yardımcıları

class Game {
  room: Room;
  now = 1_000_000;
  constructor(n: number, settings: Partial<Settings> = {}) {
    this.room = createRoom('r1', 'Test', 'mod', this.now);
    for (let i = 0; i < n; i++) {
      this.do({ t: 'requestJoin', pid: `p${i}`, name: `Oyuncu${i}`, avatar: AVATAR_IDS[i] });
      this.do({ t: 'approve', by: 'mod', pid: `p${i}` });
    }
    if (Object.keys(settings).length) this.do({ t: 'settings', by: 'mod', settings });
  }
  do(cmd: Cmd) {
    const next = apply(this.room, cmd, { now: this.now, rand: () => 0 });
    if (next) this.room = next;
    return this;
  }
  /** Rolleri elle dağıt ve oyunu başlat */
  start(roles: Role[]) {
    this.do({ t: 'start', by: 'mod' });
    this.room.players.forEach((p, i) => (p.role = roles[i]));
    return this;
  }
  /** Bir sonraki zamanlayıcıya kadar ilerle */
  tick() {
    if (this.room.phaseEndsAt == null) throw new Error('zamanlayıcı yok: ' + this.room.phase);
    this.now = this.room.phaseEndsAt;
    return this.do({ t: 'tick' });
  }
  tickUntil(phase: Room['phase'], stepIndex?: number) {
    for (let i = 0; i < 50; i++) {
      if (this.room.phase === phase && (stepIndex === undefined || this.room.night?.stepIndex === stepIndex)) return this;
      this.tick();
    }
    throw new Error('ulaşılamadı: ' + phase);
  }
  /** Gece: vampir kurbanı, doktor, gözcü seçimleri; sabaha kadar ilerletir */
  night(picks: { vampire?: [string, string][]; doctor?: [string, string]; seer?: [string, string] }) {
    const r = this.room;
    if (r.phase !== 'night') this.tickUntil('night');
    for (let k = 0; k < this.room.night!.order.length; k++) {
      this.tickUntil('night', k);
      const kind = this.room.night!.order[k];
      if (kind === 'vampire') for (const [v, t] of picks.vampire ?? []) this.do({ t: 'nightPick', pid: v, target: t });
      if (kind === 'doctor' && picks.doctor) this.do({ t: 'nightPick', pid: picks.doctor[0], target: picks.doctor[1] });
      if (kind === 'seer' && picks.seer) this.do({ t: 'nightPick', pid: picks.seer[0], target: picks.seer[1] });
    }
    return this.tickUntil('morning');
  }
  voteAll(votes: Record<string, string>) {
    this.tickUntil('vote');
    for (const [p, t] of Object.entries(votes)) this.do({ t: 'vote', pid: p, target: t });
    return this;
  }
  seat(id: string) {
    return this.room.players.find((p) => p.id === id)!;
  }
}

const expectError = (g: Game, cmd: Cmd, msg: RegExp) =>
  expect(() => apply(g.room, cmd, { now: g.now, rand: () => 0 })).toThrow(msg);

// p0,p1 vampir; p2 doktor; p3 gözcü; p4..p7 köylü
const ROLES8: Role[] = ['vampire', 'vampire', 'doctor', 'seer', 'villager', 'villager', 'villager', 'villager'];

// --------------------------------------------------------- testler

describe('lobi', () => {
  it('karaktersiz katılım isteği reddedilir, onayda karakter koltuğa geçer', () => {
    const g = new Game(0);
    expectError(g, { t: 'requestJoin', pid: 'x', name: 'X', avatar: 'yok' } as Cmd, /karakterini seç/);
    g.do({ t: 'requestJoin', pid: 'x', name: 'X', avatar: AVATAR_IDS[42] }).do({ t: 'approve', by: 'm', pid: 'x' });
    expect(g.room.players[0].avatar).toBe(AVATAR_IDS[42]);
  });

  it('varsayılan rol dağılımı: 2 vampir, doktor, avcı, silahşör, soytarı yok', () => {
    const g = new Game(8);
    g.do({ t: 'start', by: 'mod' });
    const roles = g.room.players.map((p) => p.role).sort();
    expect(roles).toEqual(['doctor', 'gunslinger', 'seer', 'vampire', 'vampire', 'villager', 'villager', 'villager']);
  });

  it('dengesiz ayarlarla başlatılamaz', () => {
    const g = new Game(4, { vampireCount: 2 });
    expectError(g, { t: 'start', by: 'mod' }, /Vampir sayısı/);
  });

  it('oyun sürerken katılma isteği reddedilir, ayarlar kilitlidir', () => {
    const g = new Game(6);
    g.do({ t: 'start', by: 'mod' });
    expectError(g, { t: 'requestJoin', pid: 'x', name: 'X', avatar: AVATAR_IDS[50] }, /oyun sürüyor/);
    expectError(g, { t: 'settings', by: 'mod', settings: { jester: true } }, /değiştirilemez/);
  });
});

describe('gece', () => {
  it('sıra vampir → doktor → gözcü; doktor ve gözcü adımı daha kısa', () => {
    const g = new Game(8).start(ROLES8).tickUntil('night');
    const n = g.room.night!;
    expect(n.order).toEqual(['vampire', 'doctor', 'seer']);
    // uyu → 4 sn → vampir 10 sn → uyu → 4 sn → doktor 8 sn → uyu → 4 sn → gözcü 8 sn → uyu → 4 sn → sabah
    expect(n.stepStarts[0] - n.startedAt).toBe(4_000);
    expect(n.stepEnds[0] - n.stepStarts[0]).toBe(10_000);
    expect(n.stepStarts[1] - n.stepEnds[0]).toBe(4_000);
    expect(n.stepEnds[1] - n.stepStarts[1]).toBe(8_000);
    expect(n.stepEnds[2] - n.stepStarts[2]).toBe(8_000);
    expect(n.endsAt - n.stepEnds[2]).toBe(4_000);
    expect(myView(g.room, 'p2').nightSignal).toBe(2);
    expect(myView(g.room, 'p4').nightSignal).toBeNull();
  });

  it('vampir kurbanı ölür; doktor korursa kimse ölmez', () => {
    const g = new Game(8).start(ROLES8);
    g.night({ vampire: [['p0', 'p4'], ['p1', 'p4']], doctor: ['p2', 'p4'] });
    expect(g.room.morning!.killed).toBeNull();
    expect(g.seat('p4').alive).toBe(true);

    g.tickUntil('discussion').tickUntil('vote').tickUntil('voteResult').tickUntil('night');
    g.night({ vampire: [['p0', 'p5'], ['p1', 'p5']], doctor: ['p2', 'p6'] });
    expect(g.room.morning!.killed).toBe('p5');
    expect(g.seat('p5').alive).toBe(false);
  });

  it('sırası gelmeyen aksiyon yapamaz; doktor aynı kişiyi art arda koruyamaz', () => {
    const g = new Game(8).start(ROLES8).tickUntil('night', 0);
    expectError(g, { t: 'nightPick', pid: 'p2', target: 'p4' }, /sıran değil/);
    expectError(g, { t: 'nightPick', pid: 'p0', target: 'p1' }, /birbirini seçemez/);
    g.night({ doctor: ['p2', 'p4'] });
    g.tickUntil('night', 1);
    expectError(g, { t: 'nightPick', pid: 'p2', target: 'p4' }, /art arda/);
  });

  it('avcı sonucu sadece avcıya görünür, gece bir kez iz sürer', () => {
    const g = new Game(8).start(ROLES8).tickUntil('night', 2);
    g.do({ t: 'nightPick', pid: 'p3', target: 'p0' });
    expect(myView(g.room, 'p3').seerLog).toEqual([{ day: 1, target: 'p0', isVampire: true, role: 'vampire' }]);
    expect(myView(g.room, 'p4').seerLog).toEqual([]);
    expectError(g, { t: 'nightPick', pid: 'p3', target: 'p1' }, /zaten/);
  });

  it('avcı izini sürdüğü kişinin tam rolünü öğrenir', () => {
    const g = new Game(8).start(ROLES8).tickUntil('night', 2);
    g.do({ t: 'nightPick', pid: 'p3', target: 'p2' });
    expect(myView(g.room, 'p3').seerLog[0]).toMatchObject({ isVampire: false, role: 'doctor' });
  });

  it('vampirler birbirinin seçimini görür, başkaları görmez', () => {
    const g = new Game(8).start(ROLES8).tickUntil('night', 0);
    g.do({ t: 'nightPick', pid: 'p0', target: 'p4' });
    expect(myView(g.room, 'p1').vampirePicks).toEqual({ p0: 'p4' });
    expect(myView(g.room, 'p1').teammates).toEqual(['p0']);
    expect(myView(g.room, 'p2').vampirePicks).toBeNull();
  });

  it('rol açıklama açıkken ölen doktorun adımı atlanır', () => {
    const g = new Game(8, { revealOnDeath: true }).start(ROLES8);
    g.night({ vampire: [['p0', 'p2'], ['p1', 'p2']] });
    expect(g.seat('p2').alive).toBe(false);
    expect(nightOrder(g.room)).toEqual(['vampire', 'seer']);
    g.tickUntil('discussion').tickUntil('vote').tickUntil('voteResult').tickUntil('night');
    expect(g.room.night!.order).toEqual(['vampire', 'seer']);
    expect(myView(g.room, 'p3').nightSignal).toBe(2);
  });

  it('rol açıklama kapalıyken ölen doktorun adımı sahte olarak sürer', () => {
    const g = new Game(8, { revealOnDeath: false }).start(ROLES8);
    g.night({ vampire: [['p0', 'p2'], ['p1', 'p2']] });
    expect(g.seat('p2').alive).toBe(false);
    expect(nightOrder(g.room)).toEqual(['vampire', 'doctor', 'seer']);
    expect(roomView(g.room, 'p4').players.find((p) => p.id === 'p2')!.role).toBeNull();
  });

  it('moderatör erken geçirince kalan sinyal planı kayar', () => {
    const g = new Game(8).start(ROLES8).tickUntil('night', 0);
    const b = g.room.night!;
    const before = { starts: [...b.stepStarts], ends: [...b.stepEnds], endsAt: b.endsAt };
    g.now += 5_000;
    g.do({ t: 'advance', by: 'mod' });
    const n = g.room.night!;
    // vampir adımı hemen biter (uyu), kalan plan aynı aralıklarla öne kayar
    expect(n.stepIndex).toBe(0);
    expect(n.awake).toBe(false);
    expect(n.stepEnds[0]).toBe(g.now);
    expect(n.stepStarts[0]).toBe(before.starts[0]);
    expect(n.stepStarts[1] - n.stepEnds[0]).toBe(before.starts[1] - before.ends[0]);
    expect(n.endsAt - n.stepStarts[1]).toBe(before.endsAt - before.starts[1]);
  });

  it('adım bitince uyku arasında seçim yapılamaz', () => {
    const g = new Game(8).start(ROLES8).tickUntil('night', 0);
    g.tick();
    expect(g.room.night!.awake).toBe(false);
    expect(myView(g.room, 'p0').canActNight).toBe(false);
    expectError(g, { t: 'nightPick', pid: 'p0', target: 'p4' }, /gece aksiyonu yok/);
  });
});

describe('gündüz', () => {
  it('herkes Bitir derse tartışma biter', () => {
    const g = new Game(8).start(ROLES8).night({}).tickUntil('discussion');
    for (let i = 0; i < 7; i++) g.do({ t: 'discuss', pid: `p${i}`, choice: 'end' });
    expect(g.room.phase).toBe('discussion');
    expect(roomView(g.room, null).discussion!.endCount).toBe(7);
    g.do({ t: 'discuss', pid: 'p7', choice: 'end' });
    expect(g.room.phase).toBe('vote');
  });

  it('oy birliğiyle uzatılır, sayaçlar sıfırlanır, hak sınırlı', () => {
    const g = new Game(8, { maxExtends: 1 }).start(ROLES8).night({}).tickUntil('discussion');
    const endsAt = g.room.phaseEndsAt!;
    for (let i = 0; i < 8; i++) g.do({ t: 'discuss', pid: `p${i}`, choice: 'extend' });
    expect(g.room.phaseEndsAt).toBe(endsAt + 60_000);
    expect(g.room.discussion!.extend).toEqual([]);
    expectError(g, { t: 'discuss', pid: 'p0', choice: 'extend' }, /hakkı kalmadı/);
  });

  it('oy birliği olmadan süre uzamaz', () => {
    const g = new Game(8).start(ROLES8).night({}).tickUntil('discussion');
    const endsAt = g.room.phaseEndsAt!;
    for (let i = 0; i < 7; i++) g.do({ t: 'discuss', pid: `p${i}`, choice: 'extend' });
    expect(g.room.phaseEndsAt).toBe(endsAt);
    expect(roomView(g.room, null).discussion!.extendNeeded).toBe(8);
  });

  it('en çok oy alan asılır; kim kime oy verdi gösterilir', () => {
    const g = new Game(8).start(ROLES8).night({});
    g.voteAll({ p0: 'p4', p1: 'p4', p2: 'p0', p3: 'p0', p4: 'p0', p5: 'p0', p6: 'skip', p7: 'p4' });
    // Herkes oy verse de oylama süre bitene kadar açık kalır
    expect(g.room.phase).toBe('vote');
    g.tickUntil('voteResult');
    expect(g.room.voteResult!.lynched).toBe('p0');
    const v = roomView(g.room, null).voteResult!;
    expect(v.rows[0]).toEqual({ target: 'p0', count: 4, voters: ['p2', 'p3', 'p4', 'p5'] });
    expect(v.skips.count).toBe(1);
    expect(roomView(g.room, 'p7').players.find((p) => p.id === 'p0')!.role).toBe('vampire');
  });

  it('oylama sırasında kimin kime verdiği canlı görünür (detay açıksa)', () => {
    const g = new Game(8).start(ROLES8).night({}).tickUntil('vote');
    g.do({ t: 'vote', pid: 'p0', target: 'p4' }).do({ t: 'vote', pid: 'p2', target: 'skip' });
    const v = roomView(g.room, 'p5').vote!;
    expect(v.votes).toEqual({ p0: 'p4', p2: 'skip' });
    expect(v.tally).toEqual({ p4: 1 });
  });

  it('oy detayı kapalıysa oylama sırasında sadece sayılar görünür', () => {
    const g = new Game(8, { showVoteDetails: false }).start(ROLES8).night({}).tickUntil('vote');
    g.do({ t: 'vote', pid: 'p0', target: 'p4' }).do({ t: 'vote', pid: 'p1', target: 'p4' }).do({ t: 'vote', pid: 'p2', target: 'skip' });
    const v = roomView(g.room, 'p5').vote!;
    expect(v.tally).toEqual({ p4: 2 });
    expect(v.skipCount).toBe(1);
    expect(v.votes).toBeNull();
    expect(JSON.stringify(v)).not.toContain('"p0":');
  });

  it('oy detayları kapalıysa sadece sayılar', () => {
    const g = new Game(8, { showVoteDetails: false }).start(ROLES8).night({});
    g.voteAll({ p0: 'p4', p1: 'p4' }).tickUntil('voteResult');
    expect(roomView(g.room, null).voteResult!.rows[0].voters).toBeNull();
  });

  it('beraberlikte kimse asılmaz; tekrar oylama ayarında berabere kalanlar arasında oylanır', () => {
    const g = new Game(8).start(ROLES8).night({});
    g.voteAll({ p0: 'p4', p1: 'p4', p2: 'p0', p3: 'p0' }).tickUntil('voteResult');
    expect(g.room.voteResult!.lynched).toBeNull();
    expect(g.room.voteResult!.tie).toBe(true);

    const h = new Game(8, { tieRule: 'revote' }).start(ROLES8).night({});
    h.voteAll({ p0: 'p4', p1: 'p4', p2: 'p0', p3: 'p0' }).tickUntil('voteResult').tick();
    expect(h.room.phase).toBe('vote');
    expect(h.room.vote!.candidates).toEqual(['p4', 'p0']);
    expectError(h, { t: 'vote', pid: 'p2', target: 'p5' }, /berabere/);
  });

  it('ölüler oy veremez, kendine oy verilemez', () => {
    const g = new Game(8).start(ROLES8).night({ vampire: [['p0', 'p5']] }).tickUntil('vote');
    expectError(g, { t: 'vote', pid: 'p5', target: 'p0' }, /Ölüler/);
    expectError(g, { t: 'vote', pid: 'p4', target: 'p4' }, /Kendine/);
  });
});

describe('kazanma', () => {
  it('tüm vampirler asılınca köy kazanır', () => {
    const roles: Role[] = ['vampire', 'doctor', 'seer', 'villager', 'villager', 'villager'];
    const g = new Game(6, { vampireCount: 1 }).start(roles).night({});
    g.voteAll({ p1: 'p0', p2: 'p0', p3: 'p0', p4: 'p0', p5: 'p0', p0: 'p1' }).tickUntil('voteResult');
    g.tick();
    expect(g.room.phase).toBe('ended');
    expect(g.room.winner).toBe('village');
    expect(g.room.winners).toEqual(['p1', 'p2', 'p3', 'p4', 'p5']);
  });

  it('vampir sayısı diğerlerine eşitlenince vampirler kazanır', () => {
    const roles: Role[] = ['vampire', 'villager', 'villager', 'villager'];
    const g = new Game(4, { vampireCount: 1, doctor: false, seer: false }).start(roles);
    g.night({ vampire: [['p0', 'p1']] });
    g.voteAll({ p0: 'p2', p2: 'p0', p3: 'skip' }).tickUntil('voteResult');
    expect(g.room.voteResult!.lynched).toBeNull();
    g.tick().night({ vampire: [['p0', 'p2']] });
    g.tick();
    expect(g.room.phase).toBe('ended');
    expect(g.room.winner).toBe('vampires');
  });

  it('soytarı asılırsa tek başına kazanır', () => {
    const roles: Role[] = ['vampire', 'vampire', 'doctor', 'seer', 'jester', 'villager', 'villager', 'villager'];
    const g = new Game(8, { jester: true }).start(roles).night({});
    g.voteAll({ p0: 'p4', p1: 'p4', p2: 'p4', p3: 'p4', p5: 'p4' }).tickUntil('voteResult');
    expect(g.room.voteResult!.lynched).toBe('p4');
    g.tick();
    expect(g.room.winner).toBe('jester');
    expect(g.room.winners).toEqual(['p4']);
  });

  it('oyuncu çıkarılınca ölü sayılır ve kazanma kontrol edilir', () => {
    const roles: Role[] = ['vampire', 'doctor', 'seer', 'villager', 'villager', 'villager'];
    const g = new Game(6, { vampireCount: 1 }).start(roles).night({}).tickUntil('discussion');
    g.do({ t: 'kick', by: 'mod', pid: 'p0' });
    expect(g.seat('p0').removed).toBe(true);
    expect(g.room.phase).toBe('ended');
    expect(g.room.winner).toBe('village');
  });

  it('oylama sırasında çıkarılan oyuncuya verilen oylar silinir', () => {
    const g = new Game(8).start(ROLES8).night({}).tickUntil('vote');
    g.do({ t: 'vote', pid: 'p4', target: 'p6' });
    g.do({ t: 'kick', by: 'mod', pid: 'p6' });
    expect(g.room.vote!.votes).toEqual({});
  });
});

describe('gizlilik', () => {
  it('oyuncu sadece kendi rolünü görür; oyun bitince hepsi açılır', () => {
    const g = new Game(6, { vampireCount: 1 }).start(['vampire', 'doctor', 'seer', 'villager', 'villager', 'villager']);
    const v = roomView(g.room, 'p3');
    expect(v.players.filter((p) => p.role !== null).map((p) => p.id)).toEqual(['p3']);
    expect(roomView(g.room, null).players.every((p) => p.role === null)).toBe(true);
    g.do({ t: 'kick', by: 'mod', pid: 'p0' });
    expect(roomView(g.room, null).players.every((p) => p.role !== null)).toBe(true);
  });

  it('yeni oyun: lobiye dönülür, avatarlar korunur', () => {
    const g = new Game(6, { vampireCount: 1 }).start(['vampire', 'doctor', 'seer', 'villager', 'villager', 'villager']);
    g.do({ t: 'kick', by: 'mod', pid: 'p0' });
    g.do({ t: 'reset', by: 'mod' });
    expect(g.room.phase).toBe('lobby');
    expect(g.room.players.every((p) => p.alive && p.role === null && p.avatar)).toBe(true);
    g.do({ t: 'start', by: 'mod' });
    expect(g.room.gameNo).toBe(2);
  });

  it('erken tick yok sayılır', () => {
    const g = new Game(6).start(['vampire', 'doctor', 'seer', 'villager', 'villager', 'villager']);
    const before = g.room;
    g.now = g.room.phaseEndsAt! - TIMING.tickToleranceMs - 100;
    g.do({ t: 'tick' });
    expect(g.room).toBe(before);
  });
});

describe('yeni oyuna hazır olma (oy birliği)', () => {
  /** 4 kişilik, hızlıca vampirlerin kazandığı bir oyun */
  const finished = () => {
    const roles: Role[] = ['vampire', 'villager', 'villager', 'villager'];
    const g = new Game(4, { vampireCount: 1, doctor: false, seer: false }).start(roles);
    g.night({ vampire: [['p0', 'p1']] });
    g.voteAll({ p0: 'p2', p2: 'p0', p3: 'skip' }).tickUntil('voteResult');
    g.tick().night({ vampire: [['p0', 'p2']] });
    g.tick();
    expect(g.room.phase).toBe('ended');
    return g;
  };

  it('ilk oyunu sadece moderatör başlatır', () => {
    const g = new Game(4);
    expectError(g, { t: 'ready', pid: 'p0', ready: true }, /İlk oyunu moderatör/);
  });

  it('herkes hazır olunca yeni oyun kendiliğinden başlar', () => {
    const g = finished();
    for (const pid of ['p0', 'p1', 'p2']) g.do({ t: 'ready', pid, ready: true });
    expect(g.room.phase).toBe('ended');
    expect(g.room.ready).toEqual(['p0', 'p1', 'p2']);
    g.do({ t: 'ready', pid: 'p3', ready: true });
    expect(g.room.phase).toBe('roles');
    expect(g.room.gameNo).toBe(2);
    expect(g.room.ready).toEqual([]);
    expect(g.room.players.every((p) => p.alive && p.role)).toBe(true);
  });

  it('hazırlığı geri alan olursa başlamaz; moderatör yine de başlatabilir', () => {
    const g = finished();
    for (const pid of ['p0', 'p1', 'p2', 'p3']) g.do({ t: 'ready', pid, ready: pid !== 'p3' });
    g.do({ t: 'ready', pid: 'p1', ready: false });
    expect(g.room.phase).toBe('ended');
    expect(g.room.ready).toEqual(['p0', 'p2']);
    g.do({ t: 'start', by: 'mod' });
    expect(g.room.phase).toBe('roles');
  });

  it('hazır olmayan biri masadan ayrılınca kalanlar hazırsa başlar', () => {
    const g = new Game(5, { vampireCount: 1, doctor: false, seer: false });
    g.start(['vampire', 'villager', 'villager', 'villager', 'villager']);
    g.room.phase = 'ended';
    for (const pid of ['p0', 'p1', 'p2', 'p3']) g.do({ t: 'ready', pid, ready: true });
    expect(g.room.phase).toBe('ended');
    g.do({ t: 'leave', pid: 'p4' });
    expect(g.room.phase).toBe('roles');
  });
});

describe('vampirler gece kimseyi seçmezse', () => {
  const roles: Role[] = ['vampire', 'villager', 'villager', 'villager'];
  const settings = { vampireCount: 1, doctor: false, seer: false };

  it('sabah sadece vampire "seçim yapmadınız" bilgisi gider', () => {
    const g = new Game(4, settings).start(roles);
    g.night({});
    expect(g.room.morning).toEqual({ killed: null, vampiresIdle: true });
    expect(roomView(g.room, 'p1').morning).toEqual({ killed: null });
    expect(myView(g.room, 'p0').vampiresIdle).toBe(true);
    expect(myView(g.room, 'p1').vampiresIdle).toBe(false);
  });

  it('seçim yapıldıysa bilgi çıkmaz', () => {
    const g = new Game(4, settings).start(roles);
    g.night({ vampire: [['p0', 'p1']] });
    expect(myView(g.room, 'p0').vampiresIdle).toBe(false);
  });
});

describe('oyun başı', () => {
  it('önce 10 sn rol bakma, sonra kişi başı 6 sn tanışma, sonra gece', () => {
    const g = new Game(8).start(ROLES8);
    expect(g.room.phase).toBe('roles');
    expect(g.room.phaseEndsAt! - g.room.phaseStartedAt).toBe(TIMING.roleRevealSec * 1000);
    g.tick();
    expect(g.room.phase).toBe('intro');
    expect(g.room.phaseEndsAt! - g.room.phaseStartedAt).toBe(8 * TIMING.introPerPlayerSec * 1000);
    g.tick();
    expect(g.room.phase).toBe('night');
  });
});

describe('tek dokunuşla oy', () => {
  it('oy değiştirilebilir ve geri alınabilir, sayılar anında güncellenir', () => {
    const g = new Game(8).start(ROLES8).night({}).tickUntil('vote');
    g.do({ t: 'vote', pid: 'p0', target: 'p4' });
    expect(roomView(g.room, null).vote!.tally).toEqual({ p4: 1 });
    g.do({ t: 'vote', pid: 'p0', target: 'p5' });
    expect(roomView(g.room, null).vote!.tally).toEqual({ p5: 1 });
    g.do({ t: 'unvote', pid: 'p0' });
    expect(roomView(g.room, null).vote!.tally).toEqual({});
    expect(myView(g.room, 'p0').myVote).toBeNull();
  });
});

describe('oyun sürerken ayrılma', () => {
  it('ayrılan oyundan çıkar, oyun bitince koltuğu kalkar', () => {
    const roles: Role[] = ['vampire', 'doctor', 'seer', 'villager', 'villager', 'villager'];
    const g = new Game(6, { vampireCount: 1 }).start(roles).night({}).tickUntil('vote');
    g.do({ t: 'leave', pid: 'p5' });
    expect(g.room.players.find((p) => p.id === 'p5')!.alive).toBe(false);
    g.voteAll({ p1: 'p0', p2: 'p0', p3: 'p0', p4: 'p0' }).tickUntil('voteResult');
    g.tick();
    expect(g.room.phase).toBe('ended');
    expect(g.room.players.some((p) => p.id === 'p5')).toBe(false);
  });
});

describe('silahşör', () => {
  // p0,p1 vampir; p2 doktor; p3 avcı; p4 silahşör; p5..p7 köylü
  const ROLES: Role[] = ['vampire', 'vampire', 'doctor', 'seer', 'gunslinger', 'villager', 'villager', 'villager'];
  const day = () => {
    const g = new Game(8).start(ROLES);
    g.night({});
    return g.tickUntil('discussion');
  };

  it('gündüz birini vurur: hedef ölür, silahşörün rolü herkese açılır', () => {
    const g = day();
    g.do({ t: 'shoot', pid: 'p4', target: 'p0' });
    expect(g.seat('p0').alive).toBe(false);
    expect(g.seat('p4').revealed).toBe(true);
    const v = roomView(g.room, 'p5');
    expect(v.players.find((p) => p.id === 'p4')!.role).toBe('gunslinger');
    expect(v.players.find((p) => p.id === 'p0')!.role).toBe('vampire'); // ölenin rolü açıklanır ayarı açık
    expect(v.shots).toEqual([{ by: 'p4', target: 'p0', day: 1 }]);
  });

  it('oyun boyunca tek kurşun', () => {
    const g = day();
    g.do({ t: 'shoot', pid: 'p4', target: 'p5' });
    expect(myView(g.room, 'p4').gun).toEqual({ used: true, canShoot: false });
    expectError(g, { t: 'shoot', pid: 'p4', target: 'p6' }, /Tek kurşun/);
    g.tickUntil('night');
    g.night({});
    g.tickUntil('discussion');
    expectError(g, { t: 'shoot', pid: 'p4', target: 'p6' }, /Tek kurşun/);
  });

  it('sadece gündüz: gece ve oylama sonucunda vuramaz; sabah, tartışma ve oylamada vurabilir', () => {
    const g = new Game(8).start(ROLES);
    g.tickUntil('night');
    expectError(g, { t: 'shoot', pid: 'p4', target: 'p0' }, /gündüz/);
    expect(myView(g.room, 'p4').gun).toEqual({ used: false, canShoot: false });
    g.night({});
    expect(g.room.phase).toBe('morning');
    expect(myView(g.room, 'p4').gun!.canShoot).toBe(true);
    g.voteAll({ p5: 'p6' }).tick();
    expect(g.room.phase).toBe('voteResult');
    expectError(g, { t: 'shoot', pid: 'p4', target: 'p0' }, /gündüz/);
  });

  it('silahşör olmayan, ölü silahşör, kendini ya da ölüyü vuramaz', () => {
    const g = new Game(8).start(ROLES);
    g.night({ vampire: [['p0', 'p7'], ['p1', 'p7']] });
    expectError(g, { t: 'shoot', pid: 'p5', target: 'p0' }, /Silahın yok/);
    expectError(g, { t: 'shoot', pid: 'p4', target: 'p4' }, /Kendini/);
    expectError(g, { t: 'shoot', pid: 'p4', target: 'p7' }, /Geçersiz hedef/);
    g.do({ t: 'kick', by: 'm', pid: 'p4' });
    expectError(g, { t: 'shoot', pid: 'p4', target: 'p0' }, /Ölüler/);
  });

  it('oylamada vurulanın oyları ve ona verilen oylar silinir', () => {
    const g = day();
    g.voteAll({ p0: 'p5', p1: 'p5', p5: 'p0', p6: 'p0' });
    g.do({ t: 'shoot', pid: 'p4', target: 'p5' });
    expect(Object.keys(g.room.vote!.votes)).toEqual(['p6']);
  });

  it('son vampiri vurunca köy hemen kazanır; silahşör köylülerle kazanır', () => {
    const g = new Game(8).start(ROLES);
    g.night({});
    g.voteAll({ p2: 'p0', p3: 'p0', p4: 'p0', p5: 'p0' }).tickUntil('discussion');
    g.do({ t: 'shoot', pid: 'p4', target: 'p1' });
    expect(g.room.phase).toBe('ended');
    expect(g.room.winner).toBe('village');
    expect(g.room.winners).toContain('p4');
  });

  it('kapalıysa desteye girmez; yeni oyunda kurşun yenilenir', () => {
    const off = new Game(8, { gunslinger: false });
    off.do({ t: 'start', by: 'mod' });
    expect(off.room.players.some((p) => p.role === 'gunslinger')).toBe(false);
    const g = day();
    g.do({ t: 'shoot', pid: 'p4', target: 'p5' });
    g.do({ t: 'reset', by: 'mod' });
    expect(g.room.shots ?? []).toEqual([]);
  });
});
