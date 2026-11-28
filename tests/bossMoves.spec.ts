import { describe, expect, it } from 'vitest';
import {
  EAGLE_KING_MOVES,
  EAGLE_KING_PASSIVE,
  FROG_KING_MOVES,
  FROG_KING_PASSIVE,
  OVERLORD_MOVES,
  OVERLORD_PASSIVE,
  FROG_KING_PROFILE,
  TURTLE_KING_MOVES,
  TURTLE_KING_PASSIVE,
  TURTLE_KING_PROFILE,
  stepBossMove,
} from '../src/core';
import type {
  BossMoveDef,
  BossMoveState,
  BossPhase,
  BossTickInput,
} from '../src/core';

function move(overrides: Partial<BossMoveDef> = {}): BossMoveDef {
  return {
    id: 'test.move',
    name: { zh: '测试招', en: 'Test Move' },
    telegraphTicks: 3,
    activeTicks: 2,
    recoveryTicks: 2,
    cooldownTicks: 5,
    damageMul: 1,
    hitTag: 'BOTH',
    tell: 'circle',
    phase: 'both',
    weight: 1,
    ...overrides,
  };
}

function input(overrides: Partial<BossTickInput> = {}): BossTickInput {
  return {
    hp: 100,
    maxHp: 100,
    phase: 1,
    playerX: 1,
    playerY: 0,
    onGround: true,
    distance: 1,
    rng: () => 0,
    atk: 10,
    ...overrides,
  };
}

const IDLE: BossMoveState = { moveId: null, phase: 'idle', ticks: 0, cooldown: {} };

function activate(
  def: BossMoveDef,
  overrides: Partial<BossTickInput> = {},
): ReturnType<typeof stepBossMove> {
  const first = stepBossMove(IDLE, input(overrides), [def]);
  return stepBossMove(first.state, input(overrides), [def]);
}

describe('bossMoves · 状态机', () => {
  it('idle 按 rng 权重选招，进入 telegraph；不产生 hit', () => {
    const a = move({ id: 'a', weight: 1 });
    const b = move({ id: 'b', weight: 3 });

    const first = stepBossMove(IDLE, input({ rng: () => 0 }), [a, b]);
    expect(first.state).toMatchObject({ moveId: 'a', phase: 'telegraph', ticks: 0 });
    expect(first.event).toEqual({ type: 'telegraph', moveId: 'a' });
    expect(first.hit).toBeNull();

    const last = stepBossMove(IDLE, input({ rng: () => 0.99 }), [a, b]);
    expect(last.state.moveId).toBe('b');
  });

  it('telegraph 走完 → active，且只在 active 第一 tick 产出一次 hit', () => {
    const m = move({
      telegraphTicks: 2,
      activeTicks: 2,
      recoveryTicks: 2,
      cooldownTicks: 5,
      damageMul: 1.35,
      hitTag: 'GROUND',
      radius: 3.2,
    });

    let out = stepBossMove(IDLE, input(), [m]);
    expect(out.state.phase).toBe('telegraph');
    expect(out.hit).toBeNull();

    out = stepBossMove(out.state, input(), [m]);
    expect(out.state.phase).toBe('telegraph');
    expect(out.state.ticks).toBe(1);
    expect(out.hit).toBeNull();

    out = stepBossMove(out.state, input(), [m]);
    expect(out.state.phase).toBe('active');
    expect(out.event).toEqual({ type: 'active', moveId: m.id });
    expect(out.hit).toEqual({ damage: 14, tag: 'GROUND', radius: 3.2 });

    out = stepBossMove(out.state, input(), [m]);
    expect(out.state.phase).toBe('active');
    expect(out.hit).toBeNull();

    out = stepBossMove(out.state, input(), [m]);
    expect(out.state.phase).toBe('recovery');
    expect(out.hit).toBeNull();

    out = stepBossMove(out.state, input(), [m]);
    expect(out.state.phase).toBe('recovery');
    expect(out.state.ticks).toBe(1);
  });

  it('recovery 走完回 idle，招式才进入 CD', () => {
    const m = move({
      telegraphTicks: 0,
      activeTicks: 1,
      recoveryTicks: 2,
      cooldownTicks: 5,
    });
    let out = stepBossMove(IDLE, input(), [m]);
    out = stepBossMove(out.state, input(), [m]); // active
    expect(out.state.phase).toBe('active');
    expect(out.state.cooldown[m.id] ?? 0).toBe(0);

    out = stepBossMove(out.state, input(), [m]); // recovery entry
    expect(out.state.phase).toBe('recovery');
    out = stepBossMove(out.state, input(), [m]); // recovery tick1
    out = stepBossMove(out.state, input(), [m]); // recovery done
    expect(out.state).toMatchObject({ moveId: null, phase: 'idle', ticks: 0 });
    expect(out.state.cooldown[m.id]).toBe(5);
    expect(out.event).toEqual({ type: 'idle', moveId: m.id });
  });

  it('CD 中不能选同一招；有别的可用招时选别的', () => {
    const a = move({ id: 'a', weight: 1 });
    const b = move({ id: 'b', weight: 1 });
    const state: BossMoveState = { moveId: null, phase: 'idle', ticks: 0, cooldown: { a: 2 } };

    let out = stepBossMove(state, input({ rng: () => 0 }), [a, b]);
    expect(out.event?.type).toBe('telegraph');
    expect(out.state.moveId).toBe('b');

    const onlyA = stepBossMove(
      { moveId: null, phase: 'idle', ticks: 0, cooldown: { a: 2 } },
      input(),
      [a],
    );
    expect(onlyA.state.phase).toBe('idle');
    expect(onlyA.event).toEqual({ type: 'idle' });
    expect(onlyA.state.cooldown.a).toBe(1);
  });

  it('phase 过滤：phase 1 不选 phase 2 招；phase 2 可选 2 与 both', () => {
    const p1 = move({ id: 'p1', phase: 1, weight: 1 });
    const p2 = move({ id: 'p2', phase: 2, weight: 1 });
    const both = move({ id: 'both', phase: 'both' });

    expect(stepBossMove(IDLE, input({ phase: 1, rng: () => 0 }), [p1, p2, both]).state.moveId).toBe('p1');
    expect(stepBossMove(IDLE, input({ phase: 2, rng: () => 0 }), [p1, p2, both]).state.moveId).toBe('p2');
    expect(stepBossMove(IDLE, input({ phase: 2, rng: () => 0.99 }), [p1, p2, both]).state.moveId).toBe('both');
  });

  it('命中高度标签与半径：GROUND/AIR/BOTH、距离越界 miss', () => {
    const ground = move({ id: 'g', telegraphTicks: 0, hitTag: 'GROUND', radius: 2 });
    expect(activate(ground, { onGround: true }).hit).not.toBeNull();
    expect(activate(ground, { onGround: false, playerY: 1.5 }).hit).toBeNull();
    expect(activate(ground, { onGround: true, distance: 2.1 }).hit).toBeNull();

    const air = move({ id: 'a', telegraphTicks: 0, hitTag: 'AIR' });
    expect(activate(air, { onGround: true }).hit).toBeNull();
    expect(activate(air, { onGround: false, playerY: 1.5 }).hit).not.toBeNull();

    const both = move({ id: 'b', telegraphTicks: 0, hitTag: 'BOTH' });
    expect(activate(both, { onGround: true }).hit).not.toBeNull();
    expect(activate(both, { onGround: false, playerY: 2 }).hit).not.toBeNull();
  });

  it('距离可用范围：minRange/maxRange 外不选招', () => {
    const near = move({ id: 'near', minRange: 0, maxRange: 3 });
    expect(stepBossMove(IDLE, input({ distance: 5 }), [near]).state.phase).toBe('idle');

    const far = move({ id: 'far', minRange: 2 });
    expect(stepBossMove(IDLE, input({ distance: 1 }), [far]).state.phase).toBe('idle');
    expect(stepBossMove(IDLE, input({ distance: 2.5 }), [far]).state.phase).toBe('telegraph');
  });

  it('同一 RNG 序列结果确定；rng 抛错也不崩', () => {
    const moves = [move({ id: 'a', weight: 1 }), move({ id: 'b', weight: 1 })];
    const run = (): BossPhase[] => {
      const seq = [0.1, 0.9];
      let i = 0;
      return seq.map((value) =>
        stepBossMove(IDLE, input({ rng: () => value }), moves).state.phase,
      );
    };
    expect(run()).toEqual(run());

    expect(() =>
      stepBossMove(
        IDLE,
        input({
          rng: () => {
            throw new Error('boom');
          },
        }),
        [move()],
      ),
    ).not.toThrow();
    expect(
      stepBossMove(
        IDLE,
        input({
          rng: () => {
            throw new Error('boom');
          },
        }),
        [move()],
      ).state.phase,
    ).toBe('telegraph');
  });

  it('缺失/非法 state、input、moveSet 不抛异常', () => {
    expect(() =>
      stepBossMove(null as unknown as BossMoveState, {} as BossTickInput, []),
    ).not.toThrow();
    const out = stepBossMove(
      null as unknown as BossMoveState,
      {} as BossTickInput,
      [] as BossMoveDef[],
    );
    expect(out.state.phase).toBe('idle');
    expect(out.event).toEqual({ type: 'idle' });

    const malformed = stepBossMove(
      IDLE,
      input(),
      [null, { id: 42 }, { id: 'ok' }] as unknown as BossMoveDef[],
    );
    expect(malformed.state.moveId).toBe('ok');
  });
});

describe('bossMoves · 鹰王制空盘旋', () => {
  it('airborneCycle：6s 升空 3.5s（180 / 105 tick），输出 airborne 与剩余 tick', () => {
    const at = (globalTick: number) =>
      stepBossMove(
        IDLE,
        input({ globalTick, distance: 5 }),
        EAGLE_KING_MOVES,
        EAGLE_KING_PASSIVE,
      );

    const first = at(0);
    expect(first.airborne).toBe(true);
    expect(first.airborneTicksLeft).toBe(105);

    const almostDone = at(104);
    expect(almostDone.airborne).toBe(true);
    expect(almostDone.airborneTicksLeft).toBe(1);

    const grounded = at(105);
    expect(grounded.airborne).toBe(false);
    expect(grounded.airborneTicksLeft).toBe(0);

    const nextCycle = at(180);
    expect(nextCycle.airborne).toBe(true);
    expect(nextCycle.airborneTicksLeft).toBe(105);
  });

  it('升空时排除近战招，允许非近战/俯冲；落地后俯冲不可用', () => {
    const melee = move({ id: 'melee', melee: true, weight: 1 });
    const ranged = move({ id: 'ranged', weight: 1 });
    const dive = move({ id: 'dive', airborneOnly: true, weight: 1 });
    const passive = {
      ...EAGLE_KING_PASSIVE,
      airborneCycle: { intervalTicks: 10, height: 2.3, durationTicks: 5 },
    };

    const airborne = stepBossMove(IDLE, input({ globalTick: 0 }), [melee, dive, ranged], passive);
    expect(airborne.airborne).toBe(true);
    expect(airborne.state.moveId).not.toBe('melee');

    const grounded = stepBossMove(IDLE, input({ globalTick: 6 }), [melee, dive, ranged], passive);
    expect(grounded.airborne).toBe(false);
    expect(grounded.state.moveId).not.toBe('dive');
    expect(grounded.state.moveId).toBe('melee');
  });
});

describe('bossMoves · 半血变身（1-8 守门王）', () => {
  it('血量 ≤50% 触发 transform：无敌前摇 36 tick，事件明确', () => {
    const before = stepBossMove(
      IDLE,
      input({ hp: 51, maxHp: 100, phase: 1, distance: 1 }),
      OVERLORD_MOVES,
      OVERLORD_PASSIVE,
    );
    expect(before.event?.type).not.toBe('transform');
    expect(before.invincible).toBe(false);

    const start = stepBossMove(
      IDLE,
      input({ hp: 50, maxHp: 100, phase: 1, distance: 1 }),
      OVERLORD_MOVES,
      OVERLORD_PASSIVE,
    );
    expect(start.event).toEqual({ type: 'transform', phase: 2 });
    expect(start.state.phase).toBe('transform');
    expect(start.invincible).toBe(true);
    expect(start.state.transformed).not.toBe(true);

    let out = start;
    let guard = 0;
    while (out.state.phase === 'transform' && guard < 100) {
      expect(out.invincible).toBe(true);
      out = stepBossMove(
        out.state,
        input({ hp: 49, maxHp: 100, phase: 1, distance: 1 }),
        OVERLORD_MOVES,
        OVERLORD_PASSIVE,
      );
      guard += 1;
    }
    expect(guard).toBe(36);
    expect(out.state.phase).toBe('idle');
    expect(out.state.transformed).toBe(true);
    expect(out.invincible).toBe(false);

    // 变身完成后按 phase 2 过滤招式；phase1 的三连炮（minRange2）不可选。
    const after = stepBossMove(
      out.state,
      input({ hp: 49, maxHp: 100, phase: 1, distance: 1, rng: () => 0 }),
      OVERLORD_MOVES,
      OVERLORD_PASSIVE,
    );
    expect(after.event?.type).toBe('telegraph');
    expect(after.state.moveId).toBe('overlord.saw');

    // 同一血量不会再次变身。
    const second = stepBossMove(
      out.state,
      input({ hp: 49, maxHp: 100, phase: 1, distance: 5 }),
      OVERLORD_MOVES,
      OVERLORD_PASSIVE,
    );
    expect(second.event?.type).not.toBe('transform');
    expect(second.state.transformed).toBe(true);
  });
});

describe('bossMoves · 数据表', () => {
  it('巨蛙王：泡泡弹与砸地数值照文档', () => {
    expect(FROG_KING_MOVES).toHaveLength(2);
    const bubble = FROG_KING_MOVES.find((m) => m.id === 'frog.bubble');
    const slam = FROG_KING_MOVES.find((m) => m.id === 'frog.slam');
    expect(bubble).toBeDefined();
    expect(slam).toBeDefined();
    if (!bubble || !slam) return;

    expect(bubble.damageMul).toBe(0.8);
    expect(bubble.hitTag).toBe('BOTH');
    expect(bubble.cooldownTicks).toBe(78);
    expect(bubble.projectileSpeed).toBe(5.4);
    expect(slam.damageMul).toBe(1.35);
    expect(slam.hitTag).toBe('GROUND');
    expect(slam.cooldownTicks).toBe(156);
    expect(slam.radius).toBe(3.2);
    expect(slam.telegraphTicks).toBeGreaterThanOrEqual(21);
    expect(slam.telegraphTicks).toBeLessThanOrEqual(30);
    expect(slam.recoveryTicks).toBe(33);

    expect(FROG_KING_PASSIVE.knockbackResist).toBe(0.3);
    expect(FROG_KING_PROFILE.moves).toBe(FROG_KING_MOVES);
  });

  it('铁背巨龟王：顶撞 / 滚轮 / 硬壳反震数值照文档', () => {
    expect(TURTLE_KING_MOVES).toHaveLength(2);
    const ram = TURTLE_KING_MOVES.find((m) => m.id === 'turtle.ram');
    const roll = TURTLE_KING_MOVES.find((m) => m.id === 'turtle.roll');
    expect(ram).toBeDefined();
    expect(roll).toBeDefined();
    if (!ram || !roll) return;

    expect(ram.damageMul).toBe(1.0);
    expect(ram.hitTag).toBe('GROUND');
    expect(ram.cooldownTicks).toBe(72);
    expect(ram.knockback).toBe(1.8);
    expect(ram.telegraphTicks).toBe(14);

    expect(roll.damageMul).toBe(1.45);
    expect(roll.hitTag).toBe('GROUND');
    expect(roll.cooldownTicks).toBe(180);
    expect(roll.recoveryTicks).toBe(45);
    expect(roll.selfDefZeroInRecovery).toBe(true);

    expect(TURTLE_KING_PASSIVE.def).toBe(12);
    expect(TURTLE_KING_PASSIVE.reflectMeleeRatio).toBe(0.25);
    expect(TURTLE_KING_PROFILE.passive).toBe(TURTLE_KING_PASSIVE);
  });

  it('鹰王俯冲落点预警为圆形；被动周期为 6s / 3.5s', () => {
    const dive = EAGLE_KING_MOVES.find((m) => m.id === 'eagle.dive');
    expect(dive?.tell).toBe('circle');
    expect(dive?.airborneOnly).toBe(true);
    expect(EAGLE_KING_PASSIVE.airborneCycle).toEqual({
      intervalTicks: 180,
      height: 2.3,
      durationTicks: 105,
    });
  });
});
