import { describe, expect, it } from 'vitest';
import {
  BEHIND_THREAT_RANGE,
  HAZARD_JUMP_RANGE,
  autoPilot,
} from '../src/core';
import type { PilotEnemy, PilotInput, PilotState } from '../src/core';

function enemy(overrides: Partial<PilotEnemy> = {}): PilotEnemy {
  return {
    x: 0,
    y: 0,
    hp: 10,
    airborne: false,
    alive: true,
    ...overrides,
  };
}

function state(overrides: Partial<PilotState> = {}): PilotState {
  return {
    x: 0,
    y: 0,
    vx: 0,
    onGround: true,
    hp: 100,
    maxHp: 100,
    goalX: 10,
    attackRange: 1.2,
    defendRange: 1.5,
    enemies: [],
    hazard: null,
    cooldown: { attack: 0, special: 0, defend: 0 },
    tick: 0,
    ...overrides,
  };
}

function actions(input: PilotInput): number {
  return [input.jump, input.attack, input.special, input.defend].filter(Boolean).length;
}

describe('autoPilot', () => {
  it('默认向右推进；到达 goalX 后停下', () => {
    const moving = autoPilot(state());
    expect(moving).toMatchObject({ right: true, left: false, jump: false, attack: false, special: false, defend: false });

    const arrived = autoPilot(state({ x: 10, goalX: 10 }));
    expect(arrived.right).toBe(false);
    expect(actions(arrived)).toBe(0);
  });

  it('最近敌人在攻击距离内：停住并攻击（special 冷却中）', () => {
    const input = autoPilot(
      state({
        enemies: [enemy({ x: 0.8 })],
        cooldown: { attack: 0, special: 5, defend: 0 },
      }),
    );
    expect(input.attack).toBe(true);
    expect(input.right).toBe(false);
    expect(input.left).toBe(false);
    expect(actions(input)).toBe(1);
  });

  it('攻击冷却未好：停在攻击距离内，但不发 attack', () => {
    const input = autoPilot(
      state({ enemies: [enemy({ x: 0.8 })], cooldown: { attack: 0.5, special: 5, defend: 0 } }),
    );
    expect(input.attack).toBe(false);
    expect(input.right).toBe(false);
    expect(input.left).toBe(false);
    expect(actions(input)).toBe(0);
  });

  it('正前方有沟/栏且在地面：跳，且继续向右', () => {
    const input = autoPilot(state({ hazard: { x: 0.8, kind: 'gap' } }));
    expect(input.jump).toBe(true);
    expect(input.right).toBe(true);
    expect(actions(input)).toBe(1);

    const tooFar = autoPilot(state({ hazard: { x: HAZARD_JUMP_RANGE + 0.1, kind: 'hurdle' } }));
    expect(tooFar.jump).toBe(false);
    expect(tooFar.right).toBe(true);

    const airborne = autoPilot(state({ onGround: false, hazard: { x: 0.8, kind: 'gap' } }));
    expect(airborne.jump).toBe(false);
  });

  it('空中敌人在攻击距离内：原地跳起来打（不在地面则不跳）', () => {
    const input = autoPilot(state({ enemies: [enemy({ x: 0.7, airborne: true })] }));
    expect(input.jump).toBe(true);
    expect(input.attack).toBe(false);
    expect(input.right).toBe(false);

    const grounded = autoPilot(
      state({ onGround: false, enemies: [enemy({ x: 0.7, airborne: true })] }),
    );
    expect(grounded.jump).toBe(false);
  });

  it('低血且敌人在 defendRange 内：优先防御', () => {
    const input = autoPilot(
      state({ hp: 30, maxHp: 100, enemies: [enemy({ x: 1.4 })] }),
    );
    expect(input.defend).toBe(true);
    expect(input.attack).toBe(false);
    expect(input.right).toBe(false);
    expect(actions(input)).toBe(1);
  });

  it('防御冷却未好：不发 defend；继续按其他规则行动', () => {
    const input = autoPilot(
      state({
        hp: 30,
        maxHp: 100,
        enemies: [enemy({ x: 1.4 })],
        cooldown: { attack: 0, special: 1, defend: 1 },
      }),
    );
    expect(input.defend).toBe(false);
    expect(input.special).toBe(false);
    expect(input.right).toBe(true);
  });

  it('telegraph 起手预警：即使满血也优先防御', () => {
    const input = autoPilot(
      state({ hp: 100, enemies: [enemy({ x: 3, telegraph: true })] }),
    );
    expect(input.defend).toBe(true);
    expect(input.right).toBe(false);
  });

  it('爆发技：敌人在 attackRange×1.5 内，或自己 HP < 50%', () => {
    const inRange = autoPilot(state({ enemies: [enemy({ x: 1.6 })] }));
    expect(inRange.special).toBe(true);
    expect(inRange.attack).toBe(false);
    expect(inRange.right).toBe(false);

    const lowHp = autoPilot(state({ hp: 40, maxHp: 100, enemies: [enemy({ x: 5 })] }));
    expect(lowHp.special).toBe(true);

    const onCooldown = autoPilot(
      state({
        enemies: [enemy({ x: 1.6 })],
        cooldown: { attack: 0, special: 2, defend: 0 },
      }),
    );
    expect(onCooldown.special).toBe(false);
    expect(onCooldown.right).toBe(true);
  });

  it('优先级：defend > jump > special > attack', () => {
    // 低血 + 预警 + 空中敌人 + 沟：defend 最高。
    const defendWins = autoPilot(
      state({
        hp: 20,
        maxHp: 100,
        onGround: true,
        enemies: [enemy({ x: 0.7, airborne: true, telegraph: true })],
        hazard: { x: 0.8, kind: 'gap' },
      }),
    );
    expect(defendWins.defend).toBe(true);
    expect(actions(defendWins)).toBe(1);

    // 沟 + 空中敌人 + 低血：jump 高于 special/attack。
    const jumpWins = autoPilot(
      state({
        hp: 100,
        maxHp: 100,
        enemies: [enemy({ x: 0.8, airborne: true })],
        hazard: { x: 0.8, kind: 'hurdle' },
      }),
    );
    expect(jumpWins.jump).toBe(true);
    expect(jumpWins.special).toBe(false);
    expect(actions(jumpWins)).toBe(1);

    // 低血 + 敌人在攻击距离内：special 高于 attack。
    const specialWins = autoPilot(
      state({ hp: 40, maxHp: 100, enemies: [enemy({ x: 0.8 })] }),
    );
    expect(specialWins.special).toBe(true);
    expect(specialWins.attack).toBe(false);
    expect(actions(specialWins)).toBe(1);
  });

  it('身后有威胁：向后短暂左移；无敌人时继续右移', () => {
    const input = autoPilot(
      state({ x: 0, goalX: 10, enemies: [enemy({ x: -1.9 })] }),
    );
    expect(input.left).toBe(true);
    expect(input.right).toBe(false);
    expect(input.attack).toBe(false);

    const noEnemy = autoPilot(state({ enemies: [] }));
    expect(noEnemy.left).toBe(false);
    expect(noEnemy.right).toBe(true);
    expect(actions(noEnemy)).toBe(0);

    const tooFarBehind = autoPilot(
      state({ enemies: [enemy({ x: -BEHIND_THREAT_RANGE - 0.5 })] }),
    );
    expect(tooFarBehind.left).toBe(false);
    expect(tooFarBehind.right).toBe(true);
  });

  it('边界与缺失字段：负数坐标 / 空 enemies / null state 都不抛异常', () => {
    const negative = autoPilot(
      state({
        x: -5,
        goalX: 10,
        enemies: [enemy({ x: -4.5 })],
        cooldown: { attack: 0, special: 5, defend: 0 },
      }),
    );
    expect(negative.attack).toBe(true);
    expect(actions(negative)).toBeLessThanOrEqual(1);

    const empty = autoPilot(state({ enemies: [] }));
    expect(empty.right).toBe(true);
    expect(actions(empty)).toBe(0);

    expect(() => autoPilot(null as unknown as PilotState)).not.toThrow();
    expect(autoPilot(null as unknown as PilotState).right).toBe(true);

    const missing = autoPilot({} as PilotState);
    expect(typeof missing.right).toBe('boolean');
    expect(actions(missing)).toBe(0);

    const malformed = autoPilot({
      ...state(),
      enemies: [null, { x: 0.8 }] as unknown as PilotEnemy[],
      cooldown: { attack: -1, special: -2, defend: -3 },
      hazard: { x: 0.5, kind: 'nope' } as unknown as PilotState['hazard'],
    });
    expect(actions(malformed)).toBeLessThanOrEqual(1);
  });

  it('低血但空敌人列表：仍按规则触发 special（无目标时只是原地爆发）', () => {
    const input = autoPilot(state({ hp: 40, maxHp: 100, enemies: [] }));
    expect(input.special).toBe(true);
    expect(input.right).toBe(false);
    expect(actions(input)).toBe(1);
  });

  it('死敌人 / hp 0 不参与目标选择', () => {
    const input = autoPilot(
      state({
        x: 0,
        enemies: [
          enemy({ x: 0.5, alive: false }),
          enemy({ x: 0.6, hp: 0 }),
          enemy({ x: 5 }),
        ],
      }),
    );
    expect(input.attack).toBe(false);
    expect(input.right).toBe(true);
  });

  it('冷却 <= 0 视为可用；判定使用严格阈值', () => {
    const ready = autoPilot(
      state({
        hp: 34,
        maxHp: 100,
        enemies: [enemy({ x: 1.4 })],
        cooldown: { attack: -1, special: -1, defend: 0 },
      }),
    );
    expect(ready.defend).toBe(true);

    const exactly35 = autoPilot(
      state({
        hp: 35,
        maxHp: 100,
        enemies: [enemy({ x: 1.4 })],
        cooldown: { attack: 0, special: 0, defend: 0 },
      }),
    );
    // 35% 不满足“低于 35%”；但 1.4 在 special 的 1.8 内。
    expect(exactly35.defend).toBe(false);
    expect(exactly35.special).toBe(true);
  });
});

describe('autoPilot · 读 BOSS 前摇（threat）', () => {
  it('threat ≤ 6 tick 且在地面：起跳', () => {
    const input = autoPilot(
      state({ threat: { kind: 'ground_wave', ticksUntilHit: 5 } }),
    );
    expect(input.jump).toBe(true);
    expect(input.defend).toBe(false);
    expect(input.right).toBe(false);
    expect(actions(input)).toBe(1);
  });

  it('没有跳跃能力且 threat ≤ 12 tick：举盾', () => {
    const input = autoPilot(
      state({
        canJump: false,
        threat: { kind: 'charge', ticksUntilHit: 10, radius: 2 },
      }),
    );
    expect(input.defend).toBe(true);
    expect(input.jump).toBe(false);
    expect(actions(input)).toBe(1);
  });

  it('威胁还远（> 12 tick）：不反应，继续推进', () => {
    const input = autoPilot(
      state({ threat: { kind: 'projectile', ticksUntilHit: 30 } }),
    );
    expect(input.jump).toBe(false);
    expect(input.defend).toBe(false);
    expect(input.right).toBe(true);
    expect(actions(input)).toBe(0);
  });

  it('举盾冷却中：不动作；跳跃不受冷却影响', () => {
    const shieldOnCd = autoPilot(
      state({
        canJump: false,
        threat: { kind: 'ground_wave', ticksUntilHit: 5 },
        cooldown: { attack: 0, special: 0, defend: 1 },
      }),
    );
    expect(shieldOnCd.defend).toBe(false);
    expect(actions(shieldOnCd)).toBe(0);

    const jumpReady = autoPilot(
      state({
        threat: { kind: 'ground_wave', ticksUntilHit: 5 },
        cooldown: { attack: 1, special: 1, defend: 1 },
      }),
    );
    expect(jumpReady.jump).toBe(true);
  });

  it('不在跳跃状态（onGround=false）时不能靠 threat 起跳', () => {
    const input = autoPilot(
      state({
        onGround: false,
        threat: { kind: 'ground_wave', ticksUntilHit: 5 },
      }),
    );
    expect(input.jump).toBe(false);
    expect(input.defend).toBe(false);
  });

  it('阈值边界：跳跃 ≤6，举盾 ≤12；再远不反应', () => {
    const jumpAt6 = autoPilot(
      state({ threat: { kind: 'ground_wave', ticksUntilHit: 6 } }),
    );
    expect(jumpAt6.jump).toBe(true);

    const noJumpAt7 = autoPilot(
      state({ threat: { kind: 'ground_wave', ticksUntilHit: 7 } }),
    );
    expect(noJumpAt7.jump).toBe(false);
    expect(noJumpAt7.defend).toBe(false);

    const shieldAt12 = autoPilot(
      state({ canJump: false, threat: { kind: 'ground_wave', ticksUntilHit: 12 } }),
    );
    expect(shieldAt12.defend).toBe(true);

    const nothingAt13 = autoPilot(
      state({ canJump: false, threat: { kind: 'ground_wave', ticksUntilHit: 13 } }),
    );
    expect(nothingAt13.defend).toBe(false);
  });

  it('threat 反应排在 defend 之后：telegraph 防御优先于跳', () => {
    const input = autoPilot(
      state({
        enemies: [enemy({ x: 5, telegraph: true })],
        threat: { kind: 'ground_wave', ticksUntilHit: 5 },
      }),
    );
    expect(input.defend).toBe(true);
    expect(input.jump).toBe(false);
    expect(actions(input)).toBe(1);
  });

  it('威胁字段缺失 / 非法，不改变原有行为', () => {
    const input = autoPilot(
      state({
        threat: { kind: 'nope', ticksUntilHit: 1 } as unknown as PilotState['threat'],
      }),
    );
    expect(input.jump).toBe(false);
    expect(input.defend).toBe(false);
    expect(input.right).toBe(true);
  });
});

describe('autoPilot · 持续伤害区与冲锋规避', () => {
  it('毒潭内：朝最近出口移动（左右方向正确）', () => {
    const toRight = autoPilot(
      state({
        x: 5.8,
        goalX: 20,
        hazards: [{ x: 5, radius: 2, dps: 4 }],
      }),
    );
    expect(toRight.right).toBe(true);
    expect(toRight.left).toBe(false);
    expect(actions(toRight)).toBe(0);

    const toLeft = autoPilot(
      state({
        x: 4.2,
        goalX: 20,
        hazards: [{ x: 5, radius: 2, dps: 4 }],
      }),
    );
    expect(toLeft.left).toBe(true);
    expect(toLeft.right).toBe(false);
  });

  it('毒潭外：不受影响，正常向右推进', () => {
    const input = autoPilot(
      state({
        x: 10,
        goalX: 20,
        hazards: [{ x: 5, radius: 2, dps: 4 }],
      }),
    );
    expect(input.right).toBe(true);
    expect(input.left).toBe(false);
  });

  it('冲锋从正前方来（距离 ≤3、且来不及跳）：向空间大的一侧退', () => {
    const input = autoPilot(
      state({
        x: 5,
        goalX: 10,
        enemies: [enemy({ x: 7 })],
        threat: { kind: 'charge', ticksUntilHit: 10 },
      }),
    );
    expect(input.left).toBe(true);
    expect(input.right).toBe(false);
    expect(input.jump).toBe(false);
    expect(actions(input)).toBe(0);
  });

  it('冲锋可跳越：ticksUntilHit ≤6 且有跳跃能力 → 起跳', () => {
    const input = autoPilot(
      state({
        x: 5,
        goalX: 10,
        enemies: [enemy({ x: 7 })],
        threat: { kind: 'charge', ticksUntilHit: 5 },
      }),
    );
    expect(input.jump).toBe(true);
    expect(input.left).toBe(false);
    expect(input.right).toBe(false);
    expect(actions(input)).toBe(1);
  });

  it('同时有 threat 和毒潭：先按 threat 反应，不撤离', () => {
    const input = autoPilot(
      state({
        x: 5.8,
        goalX: 20,
        hazards: [{ x: 5, radius: 2, dps: 4 }],
        threat: { kind: 'ground_wave', ticksUntilHit: 5 },
      }),
    );
    expect(input.jump).toBe(true);
    expect(input.left).toBe(false);
    expect(input.right).toBe(false);
  });

  it('无跳跃能力且冲锋预警较远：侧移而不是举盾', () => {
    const input = autoPilot(
      state({
        x: 5,
        goalX: 10,
        canJump: false,
        enemies: [enemy({ x: 7 })],
        threat: { kind: 'charge', ticksUntilHit: 20 },
      }),
    );
    expect(input.defend).toBe(false);
    expect(input.left || input.right).toBe(true);
    expect(actions(input)).toBe(0);
  });
});
