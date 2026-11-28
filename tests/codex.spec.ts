import { describe, expect, it } from 'vitest';
import {
  CODEX_BY_ID,
  CODEX_ENTRIES,
  CODEX_MILESTONES,
  CODEX_TOTAL,
  ENEMY_KIND_TO_CODEX,
  claimCodexMilestone,
  codexIdForEnemy,
  codexMilestones,
  codexProgress,
  recordDefeat,
  recordEncounter,
} from '../src/core';
import type { EconomySave } from '../src/core';

function saveWithSeen(ids: string[]): EconomySave {
  return { source: 0, codex: { seen: ids, defeated: {} } };
}

describe('codex（万象进化秘典）', () => {
  it('22 种：cell 2 / animal 11 / mech 1 / boss 8；6 条成稿非空，其余留空', () => {
    expect(CODEX_TOTAL).toBe(22);
    expect(CODEX_ENTRIES).toHaveLength(22);
    const count = (category: string) => CODEX_ENTRIES.filter((e) => e.category === category).length;
    expect(count('cell')).toBe(2);
    expect(count('animal')).toBe(11);
    expect(count('mech')).toBe(1);
    expect(count('boss')).toBe(8);
    expect(new Set(CODEX_ENTRIES.map((e) => e.id)).size).toBe(22);

    const finalized = [
      'amoeba',
      'paramecium',
      'boss_frog_king',
      'boss_turtle_king',
      'boss_scorpion_king',
      'boss_mech_chicken',
    ];
    for (const id of finalized) {
      expect(CODEX_BY_ID[id].quip.length).toBeGreaterThan(0);
      expect(CODEX_BY_ID[id].fact.length).toBeGreaterThan(0);
    }
    for (const entry of CODEX_ENTRIES) {
      if (finalized.includes(entry.id)) continue;
      expect(entry.quip).toBe('');
      expect(entry.fact).toBe('');
    }
  });

  it('敌人 kind / 遭遇 id / codex id 都能映射；不存在的返回 null', () => {
    expect(Object.keys(ENEMY_KIND_TO_CODEX)).toHaveLength(31);
    expect(codexIdForEnemy('amoeba')).toBe('amoeba');
    expect(codexIdForEnemy('mob-amoeba-1')).toBe('amoeba');
    expect(codexIdForEnemy('boss-overlord-chicken')).toBe('boss_overlord_chicken');
    expect(codexIdForEnemy('boss_frog_king')).toBe('boss_frog_king');
    expect(codexIdForEnemy('turtle_mob')).toBeNull();
    expect(codexIdForEnemy('deer_mob')).toBeNull();
    expect(codexIdForEnemy('nope')).toBeNull();
    expect(codexIdForEnemy('')).toBeNull();
  });

  it('recordEncounter 首次记 seen，重复不再 new，输入不变', () => {
    const save: EconomySave = { source: 3 };
    const first = recordEncounter(save, 'amoeba');
    expect(first.isNewSpecies).toBe(true);
    expect(first.save.codex?.seen).toEqual(['amoeba']);
    expect(save.codex).toBeUndefined();

    const again = recordEncounter(first.save, 'mob-amoeba-1');
    expect(again.isNewSpecies).toBe(false);
    expect(again.save.codex?.seen).toEqual(['amoeba']);

    const unknown = recordEncounter(save, 'nope');
    expect(unknown.isNewSpecies).toBe(false);
    expect(unknown.save).toBe(save);
  });

  it('recordDefeat 累加次数并保证 seen；首次击败 isNewSpecies', () => {
    const first = recordDefeat({ source: 0 }, 'paramecium');
    expect(first.isNewSpecies).toBe(true);
    expect(first.save.codex?.defeated.paramecium).toBe(1);

    const second = recordDefeat(first.save, 'paramecium');
    expect(second.isNewSpecies).toBe(false);
    expect(second.save.codex?.defeated.paramecium).toBe(2);
    expect(second.save.codex?.seen).toEqual(['paramecium']);
  });

  it('里程碑：已达成 / 已领取 / 下一档；每档 60/100/160/240', () => {
    expect(CODEX_MILESTONES.map((m) => m.threshold)).toEqual([5, 15, 30, 50]);
    expect(CODEX_MILESTONES.map((m) => m.source)).toEqual([60, 100, 160, 240]);

    const save = saveWithSeen(['amoeba', 'paramecium', 'frog_mob', 'snail', 'hedgehog']);
    expect(codexProgress(save)).toEqual({ seen: 5, total: 22 });
    const status = codexMilestones(save);
    expect(status.achieved.map((m) => m.threshold)).toEqual([5]);
    expect(status.claimed).toEqual([]);
    expect(status.next).toMatchObject({ threshold: 15, source: 100 });

    const claimed = claimCodexMilestone(save, 5);
    expect(claimed.error).toBeNull();
    expect(claimed.source).toBe(60);
    expect(claimed.save.codexMilestonesClaimed).toEqual(['5']);
    expect(claimCodexMilestone(claimed.save, 5).error).toBe('already_claimed');
    expect(claimCodexMilestone(save, 15).error).toBe('not_achieved');
  });

  it('15 档同理；已领取显示在 claimed 中', () => {
    const ids = CODEX_ENTRIES.slice(0, 15).map((e) => e.id);
    const save = { ...saveWithSeen(ids), codexMilestonesClaimed: ['5'] };
    const status = codexMilestones(save);
    expect(status.achieved.map((m) => m.threshold)).toEqual([5, 15]);
    expect(status.claimed.map((m) => m.threshold)).toEqual([5]);
    expect(status.next).toMatchObject({ threshold: 30, source: 160 });
    const claim = claimCodexMilestone(save, 15);
    expect(claim.error).toBeNull();
    expect(claim.source).toBe(100);
    expect(claim.save.codexMilestonesClaimed).toEqual(['5', '15']);
  });
});
