import { describe, expect, it } from 'vitest';
import {
  IDLE_INPUT,
  ARENA_HALF,
  ARENA_TICK_RATE,
  ARENA_WAVES,
  AUTO_ATTACK_RANGE,
  MELEE_RANGE,
  COMBO_STEPS,
  ENEMY_DEFS,
  WAVES,
  arenaCreature,
  arenaHash,
  arenaSummary,
  type EnemyAiState,
  type EnemyState,
  armorMitigation,
  createArena,
  stepArena,
  type ArenaEvent,
  type ArenaInput,
} from '../src/core/arena';
import { countParts } from '../src/core/creature';

/** 「迎击 AI」：朝最近的敌人走，保持输出。 */
function fightInput(s: ReturnType<typeof createArena>): ArenaInput {
  let best: { x: number; z: number } | null = null;
  let bestD = Infinity;
  for (const e of s.enemies) {
    if (e.state === 'dead' || e.state === 'spawn') continue;
    const d = Math.hypot(e.x - s.player.x, e.z - s.player.z);
    if (d < bestD) {
      bestD = d;
      best = e;
    }
  }
  if (!best) return { x: 0, z: 0, target: null, pulse: null };
  return { x: best.x - s.player.x, z: best.z - s.player.z, target: null, pulse: null };
}

const P = (x: number, z: number, extra: Partial<ArenaInput> = {}): ArenaInput => ({ x: 0, z: 0, target: null, pulse: { x, z }, ...extra });

/** 在玩家身边放一只不会动的怪（用来制造「交战中」）。 */
function dummy(s: ReturnType<typeof createArena>, dist = 1.0, id = 555): void {
  const def = ENEMY_DEFS.undead_soldier;
  s.enemies.push({
    id, kind: def.kind, name: def.name, x: s.player.x, z: s.player.z + dist,
    hp: 999, maxHp: 999, atk: 3, speed: 0, radius: def.radius, fx: 0, fz: -1,
    state: 'chase', stateTicks: 0, kx: 0, kz: 0, y: 0, vy: 0, moving: false,
  });
}

function run(seed: number, input: (s: ReturnType<typeof createArena>) => ArenaInput, maxTicks: number) {
  const s = createArena(seed);
  const events: ArenaEvent[] = [];
  while (s.phase !== 'won' && s.phase !== 'lost' && s.tick < maxTicks) stepArena(s, input(s), events);
  return { s, events };
}

describe('arena · 基础', () => {
  it('预设配装每部位各 1 件，且能被模型层布局', () => {
    const c = arenaCreature();
    expect(countParts(c)).toBe(6);
    expect(c.slots.beak[0]?.defId).toBe('beak.woodpecker');
    expect(Object.keys(ENEMY_DEFS).length).toBe(3);
  });

  it('护甲减伤单调递减且有下界', () => {
    expect(armorMitigation(0)).toBe(1);
    expect(armorMitigation(5)).toBeLessThan(1);
    expect(armorMitigation(20)).toBeGreaterThan(armorMitigation(40));
    expect(armorMitigation(40)).toBeGreaterThan(0.3);
  });

  it('四段连招：翅膀两段起手、尾巴两段收尾，最后一段全周重击', () => {
    expect(COMBO_STEPS.map((c) => c.weapon)).toEqual(['wingL', 'wingR', 'tail', 'tailSpin']);
    const last = COMBO_STEPS[COMBO_STEPS.length - 1];
    expect(last.arc).toBe(Math.PI);
    expect(last.mult).toBeGreaterThan(COMBO_STEPS[0].mult);
    expect(last.launch).toBeGreaterThan(0);
    expect(COMBO_STEPS.slice(0, 3).every((c) => c.launch === 0)).toBe(true);
  });

  it('羽毛弹：站定时、敌人在中距离 → 自动发射三根，飞行后命中扣血', () => {
    const s = createArena(6);
    s.phaseTicks = 9999;
    const def = ENEMY_DEFS.undead_axe;
    s.enemies.push({
      id: 801, kind: def.kind, name: def.name, x: s.player.x + 6, z: s.player.z, hp: 999, maxHp: 999,
      atk: 0, speed: 0, radius: def.radius, fx: -1, fz: 0, state: 'chase', stateTicks: 0, kx: 0, kz: 0, y: 0, vy: 0, moving: false,
    });
    const ev: ArenaEvent[] = [];
    for (let i = 0; i < 60; i += 1) stepArena(s, IDLE_INPUT, ev);
    expect(ev.filter((e) => e.type === 'feather').length).toBeGreaterThanOrEqual(3);
    const hits = ev.filter((e) => e.type === 'featherHit');
    expect(hits.length).toBeGreaterThanOrEqual(1);
    const e = s.enemies.find((k) => k.id === 801)!;
    expect(e.hp).toBeLessThan(999);
    expect(s.feathers.length).toBe(0); // 打完就清
    expect(s.player.combo).toBe(-1); // 远程不占用近战连招
  });

  it('目标在范围内时，整套连招期间小鸡原地不动（不往前飘）', () => {
    const s = createArena(1);
    s.phaseTicks = 9999;
    dummy(s, 1.2, 809);
    const ev: ArenaEvent[] = [];
    let maxD = 0;
    for (let i = 0; i < 90; i += 1) {
      const e = s.enemies.find((k) => k.id === 809)!;
      e.x = 1.2; e.z = 0; e.kx = 0; e.kz = 0; e.state = 'hurt'; e.stateTicks = 9999;
      stepArena(s, IDLE_INPUT, ev);
      maxD = Math.max(maxD, Math.hypot(s.player.x, s.player.z));
    }
    expect(ev.filter((e) => e.type === 'combo').length).toBeGreaterThanOrEqual(4);
    expect(maxD).toBeLessThan(0.05);
  });

  it('连招打到一半目标退开，小鸡会追上去补距离（而不是原地空挥）', () => {
    const s = createArena(1);
    s.phaseTicks = 9999;
    dummy(s, 1.2, 810);
    const e = s.enemies.find((k) => k.id === 810)!;
    const pin = (x: number): void => { e.x = x; e.z = 0; e.kx = 0; e.kz = 0; e.state = 'hurt'; e.stateTicks = 9999; };
    const ev: ArenaEvent[] = [];
    pin(1.2);
    stepArena(s, IDLE_INPUT, ev);
    expect(s.player.combo).toBe(0); // 已起手
    for (let i = 0; i < 40; i += 1) { pin(2.3); stepArena(s, IDLE_INPUT, ev); }
    expect(s.player.x).toBeGreaterThan(0.3);
    expect(s.player.x).toBeLessThan(1.4);
  });

  it('近战与羽毛弹之间没有死区：MELEE_RANGE 等于自动索敌范围', () => {
    expect(MELEE_RANGE).toBe(AUTO_ATTACK_RANGE);
  });

  it('敌人在近战够不着的中距离（1.35~2m）也不会傻站：改射羽毛', () => {
    const s = createArena(1);
    s.phaseTicks = 9999;
    dummy(s, 1.8, 811);
    const ev: ArenaEvent[] = [];
    for (let i = 0; i < 40; i += 1) {
      const e = s.enemies.find((k) => k.id === 811)!;
      e.x = 1.8; e.kx = 0; e.kz = 0; e.state = 'hurt'; e.stateTicks = 9999;
      stepArena(s, IDLE_INPUT, ev);
    }
    expect(ev.some((x) => x.type === 'feather')).toBe(true);
  });

  it('羽毛弹不会在贴身时发射（改用近战连招）', () => {
    const s = createArena(6);
    s.phaseTicks = 9999;
    dummy(s, 1.0, 802);
    const ev: ArenaEvent[] = [];
    for (let i = 0; i < 20; i += 1) stepArena(s, IDLE_INPUT, ev);
    expect(ev.some((e) => e.type === 'feather')).toBe(false);
    expect(s.player.combo).toBeGreaterThanOrEqual(0);
  });

  it('点击移动会打断羽毛发射的起手', () => {
    const s = createArena(6);
    s.phaseTicks = 9999;
    const def = ENEMY_DEFS.undead_axe;
    s.enemies.push({
      id: 803, kind: def.kind, name: def.name, x: s.player.x + 6, z: s.player.z, hp: 999, maxHp: 999,
      atk: 0, speed: 0, radius: def.radius, fx: -1, fz: 0, state: 'chase', stateTicks: 0, kx: 0, kz: 0, y: 0, vy: 0, moving: false,
    });
    stepArena(s, IDLE_INPUT, []);
    expect(s.player.ranged).toBeGreaterThan(0);
    stepArena(s, P(0, 1), []);
    expect(s.player.ranged).toBe(0);
  });

  it('三波数量在 5~8 之间', () => {
    const counts = WAVES.map((w) => w.entries.reduce((n, e) => n + e.count, 0));
    expect(counts).toEqual([5, 6, 8]);
    expect(WAVES.length).toBe(ARENA_WAVES);
  });
});

describe('arena · 确定性', () => {
  it('同 seed 同输入 → 同哈希', () => {
    const a = run(42, fightInput, 900);
    const b = run(42, fightInput, 900);
    expect(arenaHash(a.s)).toBe(arenaHash(b.s));
    expect(a.events.length).toBe(b.events.length);
  });

  it('不同 seed → 不同过程', () => {
    const a = run(1, fightInput, 300);
    const b = run(2, fightInput, 300);
    expect(arenaHash(a.s)).not.toBe(arenaHash(b.s));
  });

  it('结束后再 step 不改变状态', () => {
    const { s } = run(7, fightInput, 9000);
    expect(s.phase === 'won' || s.phase === 'lost').toBe(true);
    const h = arenaHash(s);
    for (let i = 0; i < 50; i += 1) stepArena(s, { x: 1, z: 0, target: null, pulse: null }, []);
    expect(arenaHash(s)).toBe(h);
  });
});

describe('arena · 规则', () => {
  it('玩家与小怪始终在战场内', () => {
    const { s } = run(3, () => ({ x: 100, z: -100, target: null, pulse: null }), 400);
    expect(s.player.x).toBeLessThanOrEqual(ARENA_HALF);
    expect(s.player.z).toBeGreaterThanOrEqual(-ARENA_HALF);
    for (const e of s.enemies) {
      expect(Math.abs(e.x)).toBeLessThanOrEqual(ARENA_HALF);
      expect(Math.abs(e.z)).toBeLessThanOrEqual(ARENA_HALF);
    }
  });

  it('没有输入、没有敌人时不攻击；敌人靠近后自动起手', () => {
    const s = createArena(5);
    for (let i = 0; i < 10; i += 1) stepArena(s, { x: 0, z: 0, target: null, pulse: null }, []);
    expect(s.player.combo).toBe(-1);
    // 手工放一只贴脸的怪
    const def = ENEMY_DEFS.undead_soldier;
    s.enemies.push({
      id: 999, kind: def.kind, name: def.name, x: 0.9, z: 0, hp: def.hp, maxHp: def.hp,
      atk: def.atk, speed: def.speed, radius: def.radius, fx: -1, fz: 0,
      state: 'chase', stateTicks: 0, kx: 0, kz: 0, y: 0, vy: 0, moving: false,
    });
    const events: ArenaEvent[] = [];
    stepArena(s, { x: 0, z: 0, target: null, pulse: null }, events);
    expect(s.player.combo).toBe(0);
    expect(s.player.phase).toBe('windup');
    let seenCombo = false;
    let seenHit = false;
    for (let i = 0; i < 20 && !(seenCombo && seenHit); i += 1) {
      stepArena(s, { x: 0, z: 0, target: null, pulse: null }, events);
      seenCombo ||= events.some((e) => e.type === 'combo');
      seenHit ||= events.some((e) => e.type === 'hit');
    }
    expect(seenCombo).toBe(true);
    expect(seenHit).toBe(true);
    expect(s.enemies.some((e) => e.id === 999 && e.hp < def.hp)).toBe(true);
  });

  it('第一波会按波次事件开始，并且小怪总数正确', () => {
    const s = createArena(11);
    const events: ArenaEvent[] = [];
    for (let i = 0; i < 400; i += 1) stepArena(s, fightInput(s), events);
    const waveEvents = events.filter((e) => e.type === 'wave');
    expect(waveEvents.length).toBeGreaterThanOrEqual(1);
    expect(waveEvents[0]).toMatchObject({ type: 'wave', wave: 1, total: 5 });
    // 出场是分批的：已出场数不超过已排队总数，但第一波（400 tick 内早已出齐）必须到齐
    const queued = waveEvents.reduce((n, e) => (e.type === 'wave' ? n + e.total : n), 0);
    const spawns = events.filter((e) => e.type === 'spawn').length;
    expect(spawns).toBeGreaterThanOrEqual(5);
    expect(spawns).toBeLessThanOrEqual(queued);
  });

  it('一局必然分出胜负（迎击 AI，上限 4 分钟）', () => {
    const { s, events } = run(9, fightInput, 30 * 240);
    const sum = arenaSummary(s);
    expect(['won', 'lost']).toContain(sum.result);
    expect(events.filter((e) => e.type === 'end').length).toBe(1);
  });

  it('站着不动：会被打掉一半以上血，但凭自动连招仍能险胜（基准难度）', () => {
    for (let seed = 1; seed <= 5; seed += 1) {
      const { s } = run(seed, () => ({ x: 0, z: 0, target: null, pulse: null }), 30 * 120);
      const sum = arenaSummary(s);
      expect(sum.result).toBe('won');
      expect(sum.kills).toBe(19);
      expect(sum.remainingHp).toBeLessThan(sum.maxHp);
      expect(sum.remainingHp).toBeGreaterThan(10);
      expect(sum.remainingHp).toBeLessThan(70);
    }
  });

/** 「走位打法」：敌人贴到 2.2m 内就退开，拉开后再回身打。 */
function kiteInput(s: ReturnType<typeof createArena>): ArenaInput {
  let best: EnemyState | null = null;
  let bestD = Infinity;
  for (const e of s.enemies) {
    if (e.state === 'dead' || e.state === 'spawn') continue;
    const d = Math.hypot(e.x - s.player.x, e.z - s.player.z);
    if (d < bestD) {
      bestD = d;
      best = e;
    }
  }
  if (!best) return IDLE_INPUT;
  const toward = { x: best.x - s.player.x, z: best.z - s.player.z };
  const away = { x: -toward.x, z: -toward.z };
  const v = bestD < 2.2 ? away : toward;
  return { x: v.x, z: v.z, target: null, pulse: null };
}

  it('玩家受伤后有一段无敌帧，不会同帧被多次扣血', () => {
    const s = createArena(2);
    const def = ENEMY_DEFS.undead_soldier;
    for (let i = 0; i < 4; i += 1) {
      const a = (i / 4) * Math.PI * 2;
      s.enemies.push({
        id: 1000 + i, kind: def.kind, name: def.name,
        x: Math.cos(a) * 0.9, z: Math.sin(a) * 0.9, hp: def.hp, maxHp: def.hp,
        atk: def.atk, speed: 0, radius: def.radius, fx: 0, fz: 1,
        state: 'windup', stateTicks: 1, kx: 0, kz: 0, y: 0, vy: 0, moving: false,
      });
    }
    // 玩家会自动反击：把玩家攻击力清零不足以阻止，改成直接看首帧事件
    const events: ArenaEvent[] = [];
    stepArena(s, { x: 0, z: 0, target: null, pulse: null }, events);
    const hurts = events.filter((e) => e.type === 'hurt');
    expect(hurts.length).toBe(1);
    expect(s.player.hp).toBe(s.player.maxHp - 6);
    expect(s.player.invuln).toBeGreaterThan(0);
  });

  it('点地移动：走到目标点就停，不需要持续输入', () => {
    const s = createArena(8);
    s.phaseTicks = 9999; // 不出怪
    for (let i = 0; i < 120; i += 1) stepArena(s, { x: 0, z: 0, target: { x: 4, z: -3 }, pulse: null }, []);
    expect(Math.hypot(s.player.x - 4, s.player.z + 3)).toBeLessThan(0.15);
    const px = s.player.x;
    const pz = s.player.z;
    for (let i = 0; i < 30; i += 1) stepArena(s, { x: 0, z: 0, target: { x: 4, z: -3 }, pulse: null }, []);
    expect(s.player.x).toBe(px);
    expect(s.player.z).toBe(pz);
    expect(s.player.moving).toBe(false);
  });

  it('没有点地目标时，方向输入直接决定移动', () => {
    const s = createArena(8);
    s.phaseTicks = 9999;
    for (let i = 0; i < 30; i += 1) stepArena(s, { x: -1, z: 0, target: null, pulse: null }, []);
    expect(s.player.x).toBeLessThan(-4);
  });

  it('旋风斩把敌人挑飞：先离地、空中硬直、再落地', () => {
    const s = createArena(2);
    s.phaseTicks = 9999;
    const def = ENEMY_DEFS.undead_axe;
    const push = (): void => {
      s.enemies.push({
        id: 77, kind: def.kind, name: def.name, x: s.player.x + 0.9, z: s.player.z,
        hp: 999, maxHp: 999, atk: 0, speed: 0, radius: def.radius, fx: -1, fz: 0,
        state: 'hurt', stateTicks: 9999, kx: 0, kz: 0, y: 0, vy: 0, moving: false,
      });
    };
    push();
    // 打满两段，第三段必然是旋风斩
    let launched = false;
    let maxY = 0;
    let landed = false;
    let seenSpin = false;
    for (let i = 0; i < 400; i += 1) {
      const evs: ArenaEvent[] = [];
      const e = s.enemies.find((k) => k.id === 77);
      // 始终贴着玩家，保证被命中；被击退后拉回
      if (e && e.y === 0) {
        e.x = s.player.x + 0.9;
        e.z = s.player.z;
        e.state = 'hurt';
        e.stateTicks = 9999;
      }
      stepArena(s, { x: 0, z: 0, target: null, pulse: null }, evs);
      if (evs.some((e2) => e2.type === 'combo' && e2.weapon === 'tailSpin')) seenSpin = true;
      if (e) {
        maxY = Math.max(maxY, e.y);
        if (e.y > 0.2) launched = true;
        if (launched && e.y === 0) landed = true;
      }
      if (landed) break;
    }
    expect(seenSpin).toBe(true);
    expect(launched).toBe(true);
    expect(maxY).toBeGreaterThan(0.5);
    expect(landed).toBe(true);
  });

  it('移动指令优先：点击一下立刻打断连招并开始移动', () => {
    const s = createArena(3);
    s.phaseTicks = 9999;
    dummy(s);
    stepArena(s, IDLE_INPUT, []); // 起手
    expect(s.player.combo).toBe(0);
    const x0 = s.player.x;
    stepArena(s, { x: 0, z: 0, target: { x: -8, z: 0 }, pulse: { x: -1, z: 0 } }, []);
    expect(s.player.combo).toBe(-1); // 当帧就取消，且不会立刻重新起手
    expect(s.player.x).toBeLessThan(x0); // 当帧就朝点击方向走
    for (let i = 0; i < 6; i += 1) stepArena(s, { x: 0, z: 0, target: { x: -8, z: 0 }, pulse: null }, []);
    expect(s.player.combo).toBe(-1); // 接下来几帧都在走，不起手
  });

  it('主动移动时连招不会把人粘住：移速保留 ≥ 50%', () => {
    const s = createArena(3);
    s.phaseTicks = 9999;
    s.player.x = 0;
    dummy(s);
    stepArena(s, IDLE_INPUT, []); // 起手
    const inp: ArenaInput = { x: -1, z: 0, target: null, pulse: null };
    let moved = 0;
    let ticks = 0;
    for (let i = 0; i < 12; i += 1) {
      const before = s.player.x;
      stepArena(s, inp, []);
      moved += Math.abs(s.player.x - before);
      ticks += 1;
    }
    // 满速是 speed/30 每 tick；连招期间要求至少一半
    expect(moved / ticks).toBeGreaterThan((s.player.speed / ARENA_TICK_RATE) * 0.5);
  });

  it('交战中往身后点 → 后空翻：位移约 2.8m，期间无敌', () => {
    const s = createArena(4);
    s.phaseTicks = 9999;
    dummy(s);
    stepArena(s, IDLE_INPUT, []);
    // 面朝 +z（怪在 +z），往 -z 点
    const z0 = s.player.z;
    const ev: ArenaEvent[] = [];
    stepArena(s, P(0, -1), ev);
    expect(ev.some((e) => e.type === 'dodge' && e.kind === 'backflip')).toBe(true);
    expect(s.player.dodge?.kind).toBe('backflip');
    // 整个闪避期间让怪一直贴着出手
    const e = s.enemies.find((k) => k.id === 555)!;
    const hp0 = s.player.hp;
    let struck = false;
    let guard = 0;
    while (s.player.dodge && guard < 40) {
      guard += 1;
      if (e.state !== 'strike') { e.state = 'windup'; e.stateTicks = 1; }
      e.x = s.player.x; e.z = s.player.z + 0.5;
      const before = ev.length;
      stepArena(s, IDLE_INPUT, ev);
      if (ev.slice(before).some((x) => x.type === 'hurt')) struck = true;
    }
    expect(ev.some((x) => x.type === 'dodge' && x.kind === 'backflip')).toBe(true);
    expect(struck).toBe(false); // 闪避无敌：怪出手了也打不到
    expect(s.player.hp).toBe(hp0);
    expect(z0 - s.player.z).toBeGreaterThan(2.6);
    expect(z0 - s.player.z).toBeLessThan(3.0);
    expect(s.player.dodge).toBe(null);
  });

  it('同方向连点两下 → 冲刺约 4.6m；冷却内不能再来', () => {
    const s = createArena(4);
    s.phaseTicks = 9999;
    const ev: ArenaEvent[] = [];
    stepArena(s, P(1, 0), ev);
    stepArena(s, P(1, 0), ev);
    expect(s.player.dodge?.kind).toBe('dash');
    for (let i = 0; i < 12; i += 1) stepArena(s, IDLE_INPUT, ev);
    const x = s.player.x;
    expect(Math.abs(x - 4.6)).toBeLessThan(0.35);
    // 冷却内双击无效
    stepArena(s, P(1, 0), ev);
    stepArena(s, P(1, 0), ev);
    expect(s.player.dodge).toBe(null);
  });

  it('不交战时往身后点只是普通移动，不会后空翻', () => {
    const s = createArena(4);
    s.phaseTicks = 9999;
    const ev: ArenaEvent[] = [];
    stepArena(s, P(-1, 0), ev); // 面朝 +x，往 -x 点
    expect(s.player.dodge).toBe(null);
    expect(ev.some((e) => e.type === 'dodge')).toBe(false);
  });

  it('移动端冲刺按钮（input.dash）：沿当前方向直接冲刺，与双击共用冷却', () => {
    const s = createArena(4);
    s.phaseTicks = 9999;
    const ev: ArenaEvent[] = [];
    stepArena(s, { x: 0, z: 1, target: null, pulse: null, dash: true }, ev);
    expect(s.player.dodge?.kind).toBe('dash');
    expect(ev.some((e) => e.type === 'dodge' && e.kind === 'dash')).toBe(true);
    for (let i = 0; i < 12; i += 1) stepArena(s, IDLE_INPUT, ev);
    expect(Math.abs(s.player.z - 4.6)).toBeLessThan(0.35);
    // 冷却内再按冲刺按钮不生效
    stepArena(s, { x: 0, z: 1, target: null, pulse: null, dash: true }, ev);
    expect(s.player.dodge).toBe(null);
  });

  it('自动索敌范围等于配置值', () => {
    expect(AUTO_ATTACK_RANGE).toBeGreaterThan(1);
    expect(AUTO_ATTACK_RANGE).toBeLessThan(COMBO_STEPS[0].range);
  });
});
