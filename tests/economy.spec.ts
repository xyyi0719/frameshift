import { describe, expect, it } from 'vitest';
import {
  CONVENIENCE_PRICES,
  PRICE_REROLL,
  PRICE_SNAPSHOT_SLOT,
  PRICE_STARTING_PICK,
  SOURCE_FIRST_CLEAR,
  SOURCE_REPEAT_CLEAR,
  SOURCE_THREE_STAR_BONUS,
  SOURCE_TOTAL_TARGET,
  settleStage,
} from '../src/core';

describe('settleStage（P-061 原初源质）', () => {
  it('首通 +20 并解锁下一关', () => {
    const out = settleStage('stage-1', { cleared: true, stars: 1 }, { clearedLevels: {} });
    expect(out).toEqual({ sourceDelta: 20, unlocked: ['stage-2'], stars: 1 });
    expect(SOURCE_FIRST_CLEAR).toBe(20);
  });

  it('重复刷 +5，不再解锁', () => {
    const out = settleStage(
      'stage-2',
      { cleared: true, stars: 2 },
      { clearedLevels: { 'stage-2': { stars: 2, cleared: true } } },
    );
    expect(out.sourceDelta).toBe(5);
    expect(out.unlocked).toEqual([]);
    expect(SOURCE_REPEAT_CLEAR).toBe(5);
  });

  it('首次三星额外 +10；重复三星不再重复给星奖', () => {
    const first = settleStage('stage-3', { cleared: true, stars: 3 }, { clearedLevels: {} });
    expect(first.sourceDelta).toBe(30);
    expect(SOURCE_THREE_STAR_BONUS).toBe(10);

    const repeat = settleStage(
      'stage-3',
      { cleared: true, stars: 3 },
      { clearedLevels: { 'stage-3': { stars: 3, cleared: true } } },
    );
    expect(repeat.sourceDelta).toBe(5);
  });

  it('二星首通后重刷升三星：+5 基础 +10 星奖', () => {
    const out = settleStage(
      'stage-4',
      { cleared: true, stars: 3 },
      { clearedLevels: { 'stage-4': { stars: 2, cleared: true } } },
    );
    expect(out.sourceDelta).toBe(15);
    expect(out.stars).toBe(3);
  });

  it('阵亡：0 源质、0 星，暂存 +15 作废', () => {
    const out = settleStage(
      'stage-5',
      { cleared: false, stars: 0, bankedSource: 15 },
      { clearedLevels: {} },
    );
    expect(out).toEqual({ sourceDelta: 0, unlocked: [], stars: 0 });
  });

  it('通关时暂存源质落袋；三星与暂存可叠加', () => {
    const out = settleStage(
      'stage-6',
      { cleared: true, stars: 3, bankedSource: 30 },
      { clearedLevels: {} },
    );
    expect(out.sourceDelta).toBe(60); // 20 + 10 + 30
  });

  it('8 关之后不返回下一关；非法 id 安全返回空解锁', () => {
    expect(
      settleStage('stage-8', { cleared: true, stars: 1 }, { clearedLevels: {} }).unlocked,
    ).toEqual([]);
    expect(
      settleStage('nope', { cleared: true, stars: 1 }, { clearedLevels: {} }).unlocked,
    ).toEqual([]);
  });

  it('局外便利价格与总量目标常量正确', () => {
    expect(CONVENIENCE_PRICES).toEqual({ reroll: 10, snapshotSlot: 30, startingPick: 15 });
    expect([PRICE_REROLL, PRICE_SNAPSHOT_SLOT, PRICE_STARTING_PICK]).toEqual([10, 30, 15]);
    expect(SOURCE_TOTAL_TARGET).toBe(1300);
  });
});
