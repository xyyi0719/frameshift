import { describe, expect, it } from 'vitest';
import {
  CONVENIENCE_PRICES,
  REPEAT_CLEAR_RANGES,
  SNAPSHOT_SLOT_PRICES,
  SOURCE_TOTAL_TARGET,
  STAGE_FIRST_CLEAR_SOURCE,
  STAR_CHESTS,
  claimStarChest,
  defaultConveniences,
  purchaseConvenience,
  repeatClearSource,
  repeatTierFor,
  settleStage,
  totalStars,
} from '../src/core';
import type { ClearedLevelRecord, EconomySave } from '../src/core';

function clearedSave(levels: Record<string, number>): EconomySave {
  const clearedLevels: Record<string, ClearedLevelRecord> = {};
  for (const [id, stars] of Object.entries(levels)) clearedLevels[id] = { stars, cleared: true };
  return { source: 0, clearedLevels };
}

describe('settleStage（09 §7 首通/重刷）', () => {
  it('8 关首通定额逐项照 09 §7.1，并解锁下一关', () => {
    const expected: Record<string, number> = {
      'stage-1': 60,
      'stage-2': 70,
      'stage-3': 80,
      'stage-4': 100,
      'stage-5': 110,
      'stage-6': 120,
      'stage-7': 140,
      'stage-8': 200,
    };
    for (const [id, amount] of Object.entries(expected)) {
      expect(STAGE_FIRST_CLEAR_SOURCE[id]).toBe(amount);
      const out = settleStage(id, { cleared: true, stars: 1 }, { clearedLevels: {} });
      expect(out.sourceDelta).toBe(amount);
      expect(out.breakdown.firstClear).toBe(amount);
      expect(out.breakdown.repeat).toBe(0);
      if (id !== 'stage-8') expect(out.unlocked).toEqual([`stage-${Number(id.split('-')[1]) + 1}`]);
      else expect(out.unlocked).toEqual([]);
    }
  });

  it('重复通关三档 × 三星：1★下限 / 2★中值 / 3★上限（暂定）', () => {
    const cases: [string, number, number, number][] = [
      ['stage-1', 12, 15, 18],
      ['stage-4', 22, 25, 28],
      ['stage-7', 35, 40, 45],
    ];
    expect(REPEAT_CLEAR_RANGES.beginner).toEqual({ min: 12, mid: 15, max: 18 });
    expect(REPEAT_CLEAR_RANGES.advanced).toEqual({ min: 22, mid: 25, max: 28 });
    expect(REPEAT_CLEAR_RANGES.peak).toEqual({ min: 35, mid: 40, max: 45 });

    for (const [id, one, two, three] of cases) {
      const save = clearedSave({ [id]: 1 });
      expect(settleStage(id, { cleared: true, stars: 1 }, save).sourceDelta).toBe(one);
      expect(settleStage(id, { cleared: true, stars: 2 }, save).sourceDelta).toBe(two);
      expect(settleStage(id, { cleared: true, stars: 3 }, save).sourceDelta).toBe(three);
      expect(settleStage(id, { cleared: true, stars: 3 }, save).unlocked).toEqual([]);
      expect(repeatClearSource(id, 3)).toBe(three);
    }
    expect(repeatTierFor('stage-3')).toBe('beginner');
    expect(repeatTierFor('stage-6')).toBe('advanced');
    expect(repeatTierFor('stage-8')).toBe('peak');
  });

  it('提纯 +15 通关落袋；阵亡则首通/重刷/提纯全 0', () => {
    const first = settleStage('stage-2', { cleared: true, stars: 2, bankedSource: 15 }, {});
    expect(first.sourceDelta).toBe(85);
    expect(first.breakdown).toEqual({ firstClear: 70, repeat: 0, banked: 15 });

    const dead = settleStage('stage-2', { cleared: false, stars: 0, bankedSource: 15 }, {});
    expect(dead).toMatchObject({
      sourceDelta: 0,
      stars: 0,
      breakdown: { firstClear: 0, repeat: 0, banked: 0 },
      starChest: null,
    });
  });

  it('星箱三档：结算只报告新达成，claimStarChest 才发放且不可重复', () => {
    const makeSave = (levels: Record<string, number>) => clearedSave(levels);

    const eight = settleStage('stage-4', { cleared: true, stars: 3 }, makeSave({
      'stage-1': 2,
      'stage-2': 2,
      'stage-3': 2,
    }));
    expect(eight.totalStars).toBe(9);
    expect(eight.starChest).toEqual({ threshold: 8, source: 120 });
    expect(eight.sourceDelta).toBe(100); // 星箱不混入本次 sourceDelta

    const sixteen = settleStage('stage-7', { cleared: true, stars: 3 }, makeSave({
      'stage-1': 2, 'stage-2': 2, 'stage-3': 2, 'stage-4': 2, 'stage-5': 2,
      'stage-6': 2, 'stage-7': 1, 'stage-8': 2,
    }));
    expect(sixteen.totalStars).toBe(17);
    expect(sixteen.starChest).toEqual({ threshold: 16, source: 180 });

    const twentyFour = settleStage('stage-8', { cleared: true, stars: 3 }, makeSave({
      'stage-1': 3, 'stage-2': 3, 'stage-3': 3, 'stage-4': 3, 'stage-5': 3,
      'stage-6': 3, 'stage-7': 3, 'stage-8': 2,
    }));
    expect(twentyFour.totalStars).toBe(24);
    expect(twentyFour.starChest).toEqual({ threshold: 24, source: 300 });

    const save = { ...makeSave({ 'stage-1': 3, 'stage-2': 3, 'stage-3': 2 }), source: 10 };
    expect(totalStars(save)).toBe(8);
    const claimed = claimStarChest(save, 8);
    expect(claimed.error).toBeNull();
    expect(claimed.source).toBe(130);
    expect(claimed.save.starChestsClaimed).toEqual(['8']);
    expect(claimStarChest(claimed.save, 8).error).toBe('already_claimed');
    expect(claimStarChest(save, 16).error).toBe('not_achieved');
    expect(STAR_CHESTS).toHaveLength(3);
    expect(SOURCE_TOTAL_TARGET).toBe(1300);
  });
});

describe('purchaseConvenience（09 §7.2）', () => {
  it('重随 150→300，满级返回 max_level', () => {
    const start: EconomySave = { source: 1000, conveniences: defaultConveniences() };
    const first = purchaseConvenience(start, 'reroll');
    expect(first.error).toBeNull();
    expect(first.source).toBe(850);
    expect(first.save.conveniences?.rerollLevel).toBe(1);

    const second = purchaseConvenience(first.save, 'reroll');
    expect(second.error).toBeNull();
    expect(second.source).toBe(550);
    expect(second.save.conveniences?.rerollLevel).toBe(2);

    expect(purchaseConvenience(second.save, 'reroll').error).toBe('max_level');
    expect(CONVENIENCE_PRICES.reroll).toEqual([150, 300]);
  });

  it('开局自选 400 一次买断；已拥有 max_level', () => {
    const start: EconomySave = { source: 500, conveniences: defaultConveniences() };
    const buy = purchaseConvenience(start, 'startingPick');
    expect(buy.error).toBeNull();
    expect(buy.source).toBe(100);
    expect(buy.save.conveniences?.startingPick).toBe(true);
    expect(purchaseConvenience(buy.save, 'startingPick').error).toBe('max_level');
  });

  it('快照槽 3→4 / 4→5 / 5→6 价格 100/150/200，到 6 满级', () => {
    expect(SNAPSHOT_SLOT_PRICES).toEqual({ 3: 100, 4: 150, 5: 200 });
    let save: EconomySave = { source: 1000, conveniences: defaultConveniences() };
    for (const price of [100, 150, 200]) {
      const before = save.source ?? 0;
      const out = purchaseConvenience(save, 'snapshotSlot');
      expect(out.error).toBeNull();
      expect(out.source).toBe(before - price);
      save = out.save;
    }
    expect(save.conveniences?.snapshotSlots).toBe(6);
    expect(purchaseConvenience(save, 'snapshotSlot').error).toBe('max_level');
  });

  it('余额不足：错误码且不扣钱/不改等级', () => {
    const save: EconomySave = { source: 10, conveniences: defaultConveniences() };
    const out = purchaseConvenience(save, 'reroll');
    expect(out.error).toBe('insufficient_source');
    expect(out.source).toBe(10);
    expect(out.save).toBe(save);
  });
});
