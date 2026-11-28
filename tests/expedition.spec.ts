import { describe, expect, it } from 'vitest';
import {
  PRACTICE_PRESETS,
  PART_BY_ID,
  abandonExpedition,
  applyUnlocks,
  basicPartsUnlocked,
  beginStage,
  checkpoint,
  completeStage,
  defaultConveniences,
  dieInStage,
  interruptDuringStage,
  lootSeedFor,
  practiceBuildFor,
  practiceLootSeed,
  practiceSeed,
  settleStage,
  startExpedition,
  unlockedPartsForStage,
} from '../src/core';
import type { EconomySave, ExpeditionState } from '../src/core';

function runAt(stageNumber: number): ExpeditionState {
  return { ...startExpedition({}, 123), stageNumber, inStage: true };
}

describe('expedition 状态机', () => {
  it('startExpedition：裸鸡、stage1、未进行中、种子归一', () => {
    const run = startExpedition({}, 0x1_0000_0001);
    expect(run).toMatchObject({
      v: 1,
      active: true,
      stageNumber: 1,
      inStage: false,
      runSeed: 1,
      rerollsLeft: 0,
      retriesUsed: 0,
      startingPickUsed: false,
      entry: 'expedition',
    });
    expect(Object.values(run.creature.slots).every((list) => list.length === 0)).toBe(true);
  });

  it('开局自选：合法基础件装上并标记；非法 id 不装', () => {
    const save: EconomySave = {
      conveniences: { ...defaultConveniences(), startingPick: true, startingPickId: 'legs.frog' },
    };
    const withPick = startExpedition(save, 1);
    expect(withPick.startingPickUsed).toBe(true);
    expect(withPick.creature.slots.legs.map((p) => p.defId)).toEqual(['legs.frog']);

    const bad = startExpedition(
      { conveniences: { ...defaultConveniences(), startingPick: true, startingPickId: 'nope' } },
      1,
    );
    expect(bad.startingPickUsed).toBe(false);
    expect(bad.creature.slots.legs).toEqual([]);
  });

  it('beginStage：按便利等级重置重随次数并进入关内', () => {
    for (const level of [0, 1, 2] as const) {
      const out = beginStage(startExpedition({}, 7), {
        conveniences: { ...defaultConveniences(), rerollLevel: level },
      });
      expect(out.inStage).toBe(true);
      expect(out.rerollsLeft).toBe(level);
      expect(out.retriesUsed).toBe(0);
    }
  });

  it('completeStage：1→2；第 8 关完成首章结束', () => {
    const next = completeStage(runAt(1));
    expect(next.stageNumber).toBe(2);
    expect(next.inStage).toBe(false);
    expect(next.active).toBe(true);

    const final = completeStage(runAt(8));
    expect(final.active).toBe(false);
    expect(final.inStage).toBe(false);
    expect(final.stageNumber).toBe(8);
  });

  it('dieInStage / abandonExpedition：结束远征', () => {
    const dead = dieInStage(runAt(3));
    expect(dead.active).toBe(false);
    expect(dead.inStage).toBe(false);
    expect(dead.stageNumber).toBe(3);

    const abandoned = abandonExpedition(runAt(4));
    expect(abandoned.active).toBe(false);
    expect(abandoned.inStage).toBe(false);
  });

  it('interrupt：第 1 次可重开当前关；第 2 次结束远征', () => {
    const first = interruptDuringStage(runAt(2));
    expect(first.canRetry).toBe(true);
    expect(first.run.retriesUsed).toBe(1);
    expect(first.run.inStage).toBe(false);
    expect(first.run.active).toBe(true);
    expect(first.run.stageNumber).toBe(2);

    const second = interruptDuringStage({ ...first.run, inStage: true, active: true });
    expect(second.canRetry).toBe(false);
    expect(second.run.active).toBe(false);
    expect(second.run.inStage).toBe(false);
  });

  it('checkpoint：转成关间快照且深拷贝局内小鸡', () => {
    const run = runAt(4);
    run.creature.slots.legs.push({ defId: 'legs.frog', level: 2 });
    const snap = checkpoint(run);
    expect(snap.inStage).toBe(false);
    snap.creature.slots.legs.push({ defId: 'legs.runner', level: 1 });
    expect(run.creature.slots.legs).toHaveLength(1);
    expect(snap.creature.slots.legs).toHaveLength(2);
  });

  it('lootSeedFor：同参同值，关/轮/重随不同值', () => {
    const a = lootSeedFor(123, 2, 1, 0);
    expect(lootSeedFor(123, 2, 1, 0)).toBe(a);
    expect(lootSeedFor(123, 3, 1, 0)).not.toBe(a);
    expect(lootSeedFor(123, 2, 2, 0)).not.toBe(a);
    expect(lootSeedFor(123, 2, 1, 1)).not.toBe(a);
    expect(practiceLootSeed(9, 1, 0)).toBe(practiceLootSeed(9, 1, 0));
    expect(practiceLootSeed(9, 1, 0)).not.toBe(practiceLootSeed(9, 2, 0));
  });

  it('practiceSeed / practiceLootSeed 返回 uint32', () => {
    const a = practiceSeed();
    const b = practiceSeed();
    expect(a).toBeGreaterThanOrEqual(0);
    expect(a).toBeLessThanOrEqual(0xffffffff);
    expect(Number.isInteger(a)).toBe(true);
    expect(a).not.toBe(b);
    expect(practiceLootSeed(a, 1)).toBeLessThanOrEqual(0xffffffff);
  });
});

describe('永久解锁零件', () => {
  it('unlockedPartsForStage：现有 dropPool ∪ BOSS_DROPS，全部合法且去重', () => {
    const ids = unlockedPartsForStage('stage-1');
    expect(ids).toContain('legs.frog');
    expect(ids).toContain('body.hedgehog');
    expect(ids).toContain('tail.peacock');
    expect(new Set(ids).size).toBe(ids.length);
    for (const id of ids) expect(PART_BY_ID[id]).toBeDefined();
    expect(unlockedPartsForStage('stage-99')).toEqual([]);
  });

  it('applyUnlocks：并入且不重复、不修改原存档', () => {
    const before: EconomySave = { source: 10, unlockedParts: ['legs.frog'] };
    const after = applyUnlocks(before, 'stage-1');
    expect(after.unlockedParts).toContain('legs.frog');
    expect(after.unlockedParts).toContain('body.hedgehog');
    expect(new Set(after.unlockedParts ?? []).size).toBe(after.unlockedParts?.length);
    expect(before.unlockedParts).toEqual(['legs.frog']);

    const again = applyUnlocks(after, 'stage-1');
    expect(again.unlockedParts).toEqual(after.unlockedParts);
  });

  it('basicPartsUnlocked：无通关记录时回退全部 tier1；有记录时只给已解锁 tier1', () => {
    const all = basicPartsUnlocked({});
    expect(all.length).toBeGreaterThan(0);
    expect(all.every((def) => def.tier === 1)).toBe(true);

    const one = basicPartsUnlocked({ unlockedParts: ['legs.frog'] });
    expect(one.map((def) => def.id)).toEqual(['legs.frog']);
  });
});

describe('练习体验装（12 套官方种子）', () => {
  it('12 套、三池各 4 套；零件存在、槽位匹配、阶数 1~3、躯干 ≤3', () => {
    expect(PRACTICE_PRESETS).toHaveLength(12);
    expect(PRACTICE_PRESETS.filter((p) => p.pool === 'beginner')).toHaveLength(4);
    expect(PRACTICE_PRESETS.filter((p) => p.pool === 'advanced')).toHaveLength(4);
    expect(PRACTICE_PRESETS.filter((p) => p.pool === 'peak')).toHaveLength(4);
    expect(new Set(PRACTICE_PRESETS.map((p) => p.id)).size).toBe(12);

    for (const preset of PRACTICE_PRESETS) {
      expect(preset.entries.every((entry) => entry.level >= 1 && entry.level <= 3)).toBe(true);
      expect(preset.entries.filter((entry) => entry.slot === 'body').length).toBeLessThanOrEqual(3);
      for (const entry of preset.entries) {
        const def = PART_BY_ID[entry.defId];
        expect(def).toBeDefined();
        if (!def) continue;
        expect(def.slot).toBe(entry.slot);
      }
    }
  });

  it('practiceBuildFor：按关档取池、variant 轮换、装配与数据一致', () => {
    for (const stage of [1, 2, 3]) expect(practiceBuildFor(stage, 0).id.startsWith('practice-seed_t1_')).toBe(true);
    for (const stage of [4, 5, 6]) expect(practiceBuildFor(stage, 0).id.startsWith('practice-seed_t2_')).toBe(true);
    for (const stage of [7, 8]) expect(practiceBuildFor(stage, 0).id.startsWith('practice-seed_t3_')).toBe(true);

    const a = practiceBuildFor(2, 0);
    const b = practiceBuildFor(2, 1);
    expect(a.id).not.toBe(b.id);
    expect(practiceBuildFor(2, 4).id).toBe(a.id); // 池内 4 套循环

    const creature = practiceBuildFor(1, 0);
    const preset = PRACTICE_PRESETS.find((p) => `practice-${p.id}` === creature.id);
    expect(preset).toBeDefined();
    if (!preset) return;
    for (const entry of preset.entries) {
      expect(creature.slots[entry.slot].some((part) => part.defId === entry.defId && part.level === entry.level)).toBe(true);
    }
  });
});

describe('按入口结算差异', () => {
  it('练习：只给重复通关源质、不解锁；远征首通给 09 首通额', () => {
    const practice = settleStage('stage-3', { cleared: true, stars: 3, bankedSource: 15 }, {}, 'practice');
    expect(practice.sourceDelta).toBe(18);
    expect(practice.breakdown).toEqual({ firstClear: 0, repeat: 18, banked: 0 });
    expect(practice.unlocked).toEqual([]);
    expect(practice.firstClear).toBe(false);

    const expedition = settleStage('stage-3', { cleared: true, stars: 3 }, {}, 'expedition');
    expect(expedition.sourceDelta).toBe(80);
    expect(expedition.unlocked).toEqual(['stage-4']);
    expect(expedition.firstClear).toBe(true);
  });

  it('练习阵亡 0 结算', () => {
    const dead = settleStage('stage-3', { cleared: false, stars: 3 }, {}, 'practice');
    expect(dead.sourceDelta).toBe(0);
  });
});
