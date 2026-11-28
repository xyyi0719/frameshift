import { describe, expect, it } from 'vitest';
import {
  IDLE_TAKEOVER_TICKS,
  mergeControl,
  shouldAutoTakeover,
} from '../src/core';
import type { ManualInput, PilotInput } from '../src/core';

function aiInput(overrides: Partial<PilotInput> = {}): PilotInput {
  return {
    right: true,
    left: false,
    jump: false,
    attack: true,
    special: true,
    defend: true,
    ...overrides,
  };
}

function manual(overrides: Partial<ManualInput> = {}): ManualInput {
  return { left: false, right: false, jump: false, ...overrides };
}

describe('mergeControl（P-080 移动手动、攻击 AI）', () => {
  it('manual=null：完整保留 AI 输入，且返回新对象', () => {
    const ai = aiInput();
    const merged = mergeControl(ai, null);
    expect(merged).toEqual(ai);
    expect(merged).not.toBe(ai);
  });

  it('覆盖 left/right/jump，但 attack/special/defend 永远取 AI', () => {
    const ai = aiInput({ left: true, right: false, jump: true });
    const merged = mergeControl(ai, manual({ right: true, jump: false }));
    expect(merged).toEqual({
      right: true,
      left: false,
      jump: false,
      attack: true,
      special: true,
      defend: true,
    });
  });

  it('左右同时按：两个方向都视为不按', () => {
    const merged = mergeControl(aiInput(), manual({ left: true, right: true }));
    expect(merged.left).toBe(false);
    expect(merged.right).toBe(false);
  });

  it('left/right 四种组合覆盖 AI 原值', () => {
    const ai = aiInput({ left: true, right: true });
    const combos: [boolean, boolean, boolean, boolean][] = [
      [false, false, false, false],
      [true, false, true, false],
      [false, true, false, true],
      [true, true, false, false],
    ];
    for (const [left, right, expectLeft, expectRight] of combos) {
      const merged = mergeControl(ai, manual({ left, right }));
      expect(merged.left).toBe(expectLeft);
      expect(merged.right).toBe(expectRight);
      expect(merged.attack).toBe(ai.attack);
      expect(merged.special).toBe(ai.special);
      expect(merged.defend).toBe(ai.defend);
    }
  });

  it('jump 取手动；AI 的 jump 被覆盖', () => {
    expect(mergeControl(aiInput({ jump: true }), manual({ jump: false })).jump).toBe(false);
    expect(mergeControl(aiInput({ jump: false }), manual({ jump: true })).jump).toBe(true);
  });

  it('纯函数：不修改传入对象', () => {
    const ai = aiInput({ left: true });
    const man = manual({ right: true, jump: true });
    const aiSnapshot = JSON.stringify(ai);
    const manSnapshot = JSON.stringify(man);
    mergeControl(ai, man);
    expect(JSON.stringify(ai)).toBe(aiSnapshot);
    expect(JSON.stringify(man)).toBe(manSnapshot);
  });
});

describe('shouldAutoTakeover', () => {
  it('阈值 120 tick；边界 119/120/121', () => {
    expect(IDLE_TAKEOVER_TICKS).toBe(120);
    expect(shouldAutoTakeover(0)).toBe(false);
    expect(shouldAutoTakeover(119)).toBe(false);
    expect(shouldAutoTakeover(120)).toBe(true);
    expect(shouldAutoTakeover(121)).toBe(true);
  });

  it('负数 / 非数字不接管', () => {
    expect(shouldAutoTakeover(-5)).toBe(false);
    expect(shouldAutoTakeover(Number.NaN)).toBe(false);
    expect(shouldAutoTakeover(Number.POSITIVE_INFINITY)).toBe(false);
    expect(shouldAutoTakeover(undefined as unknown as number)).toBe(false);
  });
});
