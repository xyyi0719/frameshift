import { describe, expect, it } from 'vitest';
import { rateStars } from '../src/core';

describe('rateStars（按 07 §4 三星口径）', () => {
  it('通用：未通关 1；通关但 HP <50% 1；HP ≥50% 且未达 3★ 条件 2', () => {
    expect(rateStars('stage-1', { cleared: false, hpRatio: 1 })).toBe(1);
    expect(rateStars('stage-1', { cleared: true, hpRatio: 0.49 })).toBe(1);
    expect(rateStars('stage-1', { cleared: true, hpRatio: 0.5 })).toBe(2);
  });

  it('1-1：完成 5 步教学且 90s 内才 3★', () => {
    expect(rateStars('stage-1', { cleared: true, hpRatio: 0.8, tutorialSteps: 5, seconds: 90 })).toBe(3);
    expect(rateStars('1-1', { cleared: true, hpRatio: 0.8, tutorialSteps: 4, seconds: 80 })).toBe(2);
    expect(rateStars('stage-1', { cleared: true, hpRatio: 0.8, tutorialSteps: 5, seconds: 91 })).toBe(2);
  });

  it('1-2/1-6：限时 85s / 95s', () => {
    expect(rateStars('stage-2', { cleared: true, hpRatio: 0.6, seconds: 85 })).toBe(3);
    expect(rateStars('stage-2', { cleared: true, hpRatio: 0.6, seconds: 86 })).toBe(2);
    expect(rateStars('stage-6', { cleared: true, hpRatio: 0.6, seconds: 95 })).toBe(3);
    expect(rateStars('stage-6', { cleared: true, hpRatio: 0.6, seconds: 96 })).toBe(2);
  });

  it('1-3 / 1-4 / 1-5：躲避 2 次 / 对空命中 5 次 / 触发 1 组组合', () => {
    expect(rateStars('stage-3', { cleared: true, hpRatio: 0.7, dodgedHeavyBites: 2 })).toBe(3);
    expect(rateStars('stage-3', { cleared: true, hpRatio: 0.7, dodgedHeavyBites: 1 })).toBe(2);
    expect(rateStars('stage-4', { cleared: true, hpRatio: 0.7, airHits: 5 })).toBe(3);
    expect(rateStars('stage-4', { cleared: true, hpRatio: 0.7, airHits: 4 })).toBe(2);
    expect(rateStars('stage-5', { cleared: true, hpRatio: 0.7, comboCount: 1 })).toBe(3);
    expect(rateStars('stage-5', { cleared: true, hpRatio: 0.7, comboCount: 0 })).toBe(2);
  });

  it('1-7 / 1-8：机械件 2 件 / Lv3 或组合', () => {
    expect(rateStars('stage-7', { cleared: true, hpRatio: 0.7, mechPartCount: 2 })).toBe(3);
    expect(rateStars('stage-7', { cleared: true, hpRatio: 0.7, mechPartCount: 1 })).toBe(2);
    expect(rateStars('stage-8', { cleared: true, hpRatio: 0.7, maxPartLevel: 3 })).toBe(3);
    expect(rateStars('stage-8', { cleared: true, hpRatio: 0.7, comboCount: 1 })).toBe(3);
    expect(rateStars('stage-8', { cleared: true, hpRatio: 0.7 })).toBe(2);
  });

  it('兼容 1-3 形式 id；未知关卡回退 UI 60%/25% 口径', () => {
    expect(rateStars('1-3', { cleared: true, hpRatio: 0.7, dodgedHeavyBites: 2 })).toBe(3);
    expect(rateStars('stage-99', { cleared: true, hpRatio: 0.6 })).toBe(3);
    expect(rateStars('stage-99', { cleared: true, hpRatio: 0.5 })).toBe(2);
    expect(rateStars('stage-99', { cleared: true, hpRatio: 0.24 })).toBe(1);
    expect(rateStars('stage-99', { cleared: true, hpRatio: 0.61 })).toBe(3);
  });
});
