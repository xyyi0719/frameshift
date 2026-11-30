/**
 * 排位对手抽取（A 负责，P-065 无后端降级本地官方种子池）
 * ---------------------------------------------------------------
 * 当前阶段不做联网匹配：从 12 套官方种子里按同池、确定性轮换抽取。
 * 真实联网实现只需实现 OpponentProvider。
 */

import type { Creature, PartInstance, SlotId } from './types';
import { createCreature } from './creature';
import { PRACTICE_PRESETS, type PracticePreset } from '../data/presets';
import { sealSnapshot } from './snapshot';
import type { CreatureSnapshot, SnapshotPool } from './snapshot';
import type { EconomySave } from './economy';

export interface OpponentProvider {
  next(pool: SnapshotPool, seed: number, lastOpponentId?: string): CreatureSnapshot | null;
}

const POOL_STAGE: Readonly<Record<'beginner' | 'advanced' | 'peak', number>> = {
  beginner: 1,
  advanced: 4,
  peak: 7,
};

function creatureFromPreset(preset: PracticePreset): Creature {
  const creature = createCreature(`official-${preset.id}`, 3);
  const slots = creature.slots as Record<SlotId, PartInstance[]>;
  for (const entry of preset.entries) {
    slots[entry.slot].push({ defId: entry.defId, level: entry.level });
  }
  return creature;
}

/** 12 套官方种子按池转成 official 快照；结果稳定。 */
export const OFFICIAL_SNAPSHOTS: readonly CreatureSnapshot[] = PRACTICE_PRESETS.map((preset) => {
  const stage = POOL_STAGE[preset.pool];
  const base = sealSnapshot(creatureFromPreset(preset), stage, preset.name);
  return {
    ...base,
    id: `official-${preset.id}`,
    owner: 'official',
    style: base.style,
  };
});

export function officialSnapshotsForPool(pool: SnapshotPool): readonly CreatureSnapshot[] {
  return OFFICIAL_SNAPSHOTS.filter((snap) => snap.pool === pool);
}

/** 本地官方种子池实现。 */
export const officialOpponentProvider: OpponentProvider = {
  next(pool, seed, lastOpponentId) {
    const candidates = officialSnapshotsForPool(pool);
    if (candidates.length === 0) return null;
    let index = (Math.abs(Math.round(seed)) >>> 0) % candidates.length;
    if (candidates.length > 1 && candidates[index].id === lastOpponentId) {
      index = (index + 1) % candidates.length;
    }
    return candidates[index];
  },
};

/**
 * 纯函数：按玩家当前快照池抽一个官方对手。
 * 玩家没有快照时退化为初级池（避免新号无对手可选）。
 */
export function pickOpponent(
  save: EconomySave,
  seed: number,
  lastOpponentId?: string,
): CreatureSnapshot {
  const playerSnap = save.snapshots?.[0];
  const pool: SnapshotPool = playerSnap?.pool ?? 'novice';
  return (
    officialOpponentProvider.next(pool, seed, lastOpponentId) ??
    OFFICIAL_SNAPSHOTS[0]
  );
}
