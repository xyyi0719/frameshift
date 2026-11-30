import { describe, expect, it } from 'vitest';
import {
  ARENA_HALF,
  ARENA_WAVES,
  AUTO_ATTACK_RANGE,
  COMBO_STEPS,
  ENEMY_DEFS,
  WAVES,
  arenaCreature,
  arenaHash,
  arenaSummary,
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
  if (!best) return { x: 0, z: 0, target: null };
  return { x: best.x - s.player.x, z: best.z - s.player.z, target: null };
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

  it('三段连招的最后一段是全周重击', () => {
    const last = COMBO_STEPS[COMBO_STEPS.length - 1];
    expect(last.arc).toBe(Math.PI);
    expect(last.mult).toBeGreaterThan(COMBO_STEPS[0].mult);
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
    for (let i = 0; i < 50; i += 1) stepArena(s, { x: 1, z: 0, target: null }, []);
    expect(arenaHash(s)).toBe(h);
  });
});

describe('arena · 规则', () => {
  it('玩家与小怪始终在战场内', () => {
    const { s } = run(3, () => ({ x: 100, z: -100, target: null }), 400);
    expect(s.player.x).toBeLessThanOrEqual(ARENA_HALF);
    expect(s.player.z).toBeGreaterThanOrEqual(-ARENA_HALF);
    for (const e of s.enemies) {
      expect(Math.abs(e.x)).toBeLessThanOrEqual(ARENA_HALF);
      expect(Math.abs(e.z)).toBeLessThanOrEqual(ARENA_HALF);
    }
  });

  it('没有输入、没有敌人时不攻击；敌人靠近后自动起手', () => {
    const s = createArena(5);
    for (let i = 0; i < 10; i += 1) stepArena(s, { x: 0, z: 0, target: null }, []);
    expect(s.player.combo).toBe(-1);
    // 手工放一只贴脸的怪
    const def = ENEMY_DEFS.undead_soldier;
    s.enemies.push({
      id: 999, kind: def.kind, name: def.name, x: 0.9, z: 0, hp: def.hp, maxHp: def.hp,
      atk: def.atk, speed: def.speed, radius: def.radius, fx: -1, fz: 0,
      state: 'chase', stateTicks: 0, kx: 0, kz: 0, y: 0, vy: 0, moving: false,
    });
    const events: ArenaEvent[] = [];
    stepArena(s, { x: 0, z: 0, target: null }, events);
    expect(s.player.combo).toBe(0);
    expect(s.player.phase).toBe('windup');
    let seenCombo = false;
    let seenHit = false;
    for (let i = 0; i < 20 && !(seenCombo && seenHit); i += 1) {
      stepArena(s, { x: 0, z: 0, target: null }, events);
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
      const { s } = run(seed, () => ({ x: 0, z: 0, target: null }), 30 * 120);
      const sum = arenaSummary(s);
      expect(sum.result).toBe('won');
      expect(sum.kills).toBe(19);
      expect(sum.remainingHp).toBeLessThan(sum.maxHp);
      expect(sum.remainingHp).toBeGreaterThan(10);
      expect(sum.remainingHp).toBeLessThan(70);
    }
  });

  it('迎击打法：主动靠近敌人，能在一局内打完，用时与站桩同一量级', () => {
    const idle = run(4, () => ({ x: 0, z: 0, target: null }), 30 * 120).s;
    const { s } = run(4, fightInput, 30 * 120);
    expect(arenaSummary(s).result).toBe('won');
    expect(s.tick).toBeLessThan(idle.tick + 120);
  });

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
    stepArena(s, { x: 0, z: 0, target: null }, events);
    const hurts = events.filter((e) => e.type === 'hurt');
    expect(hurts.length).toBe(1);
    expect(s.player.hp).toBe(s.player.maxHp - 6);
    expect(s.player.invuln).toBeGreaterThan(0);
  });

  it('点地移动：走到目标点就停，不需要持续输入', () => {
    const s = createArena(8);
    s.phaseTicks = 9999; // 不出怪
    for (let i = 0; i < 120; i += 1) stepArena(s, { x: 0, z: 0, target: { x: 4, z: -3 } }, []);
    expect(Math.hypot(s.player.x - 4, s.player.z + 3)).toBeLessThan(0.15);
    const px = s.player.x;
    const pz = s.player.z;
    for (let i = 0; i < 30; i += 1) stepArena(s, { x: 0, z: 0, target: { x: 4, z: -3 } }, []);
    expect(s.player.x).toBe(px);
    expect(s.player.z).toBe(pz);
    expect(s.player.moving).toBe(false);
  });

  it('没有点地目标时，方向输入直接决定移动', () => {
    const s = createArena(8);
    s.phaseTicks = 9999;
    for (let i = 0; i < 30; i += 1) stepArena(s, { x: -1, z: 0, target: null }, []);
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
      stepArena(s, { x: 0, z: 0, target: null }, evs);
      if (evs.some((e2) => e2.type === 'combo' && e2.step === 2)) seenSpin = true;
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

  it('自动索敌范围等于配置值', () => {
    expect(AUTO_ATTACK_RANGE).toBeGreaterThan(1);
    expect(AUTO_ATTACK_RANGE).toBeLessThan(COMBO_STEPS[0].range);
  });
});
