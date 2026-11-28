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
