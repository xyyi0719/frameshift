/**
 * 局外收集 UI 适配层（B）。
 * A 的 schemaVersion 2 / CODEX / economy 已落地；这里只做 UI 形状适配。
 */

import {
  CODEX_ENTRIES,
  CODEX_MILESTONES as CORE_CODEX_MILESTONES,
  STAR_CHESTS as CORE_STAR_CHESTS,
  claimCodexMilestone as coreClaimCodex,
  claimStarChest as coreClaimStarChest,
  codexIdForEnemy as coreCodexIdForEnemy,
  codexMilestones as coreCodexMilestones,
  codexProgress as coreCodexProgress,
  loadSave,
  migrateSave,
  purchaseConvenience as corePurchase,
  recordDefeat as coreRecordDefeat,
  recordEncounter as coreRecordEncounter,
  settleStage as coreSettle,
  totalStars as coreTotalStars,
  writeSave,
  type CodexCategory,
  type CodexEntry as CoreCodexEntry,
  type ConvenienceItem,
  type EconomySave,
  type SaveData,
  type StarChestThreshold,
} from '../core';
import { PART_BY_ID, type PartDef } from '../core';

export type { CodexCategory, ConvenienceItem };
export type MetaSave = SaveData;

export interface CodexEntry extends CoreCodexEntry {
  /** UI 便捷字段：中文名。 */
  zhName: string;
  /** UI 复用 EnemyModel3D 的 kind。 */
  modelKind?: string;
}

const MODEL_KIND: Readonly<Record<string, string>> = {
  amoeba: 'amoeba',
  paramecium: 'paramecium',
  frog_mob: 'frog_mob',
  snail: 'turtle_mob',
  hedgehog: 'hedgehog_mob',
  puffer: 'puffer_mob',
  crab: 'crab_mob',
  dragonfly: 'dragonfly_mob',
  bat: 'bat_mob',
  chameleon: 'chameleon_mob',
  gecko: 'gecko_mob',
  ostrich: 'ostrich_mob',
  elephant: 'elephant_mob',
  springball: 'hedgehog_mob',
  boss_frog_king: 'boss_frog_king',
  boss_turtle_king: 'boss_turtle_king',
  boss_croc_king: 'boss_croc_king',
  boss_eagle_king: 'boss_eagle_king',
  boss_scorpion_king: 'boss_scorpion_king',
  boss_rhino_king: 'boss_rhino_king',
  boss_mech_chicken: 'boss_mech_chicken',
  boss_overlord_chicken: 'boss_overlord_chicken',
};

export const CODEX: readonly CodexEntry[] = CODEX_ENTRIES.map((entry) => ({
  ...entry,
  zhName: entry.name.zh,
  modelKind: MODEL_KIND[entry.id],
}));

export const CODEX_BY_ID: Readonly<Record<string, CodexEntry>> = CODEX.reduce(
  (acc, entry) => { acc[entry.id] = entry; return acc; },
  {} as Record<string, CodexEntry>,
);

export const CODEX_MILESTONES = CORE_CODEX_MILESTONES;
export const STAR_CHESTS = CORE_STAR_CHESTS;
export const CONV_PRICES = { reroll1: 150, reroll2: 300, startingPick: 400, slot4: 100, slot5: 150, slot6: 200 } as const;

export function loadMetaSave(): MetaSave {
  return loadSave(localStorage);
}

export function writeMetaSave(save: MetaSave): void {
  writeSave(localStorage, save);
}

export function normalizeMetaSave(save: EconomySave): MetaSave {
  return migrateSave(save);
}

export function codexIdForEnemy(enemyId: string): string | null {
  return coreCodexIdForEnemy(enemyId);
}

export function codexProgress(save: MetaSave): { seen: number; total: number } {
  return coreCodexProgress(save);
}

export function codexMilestones(save: MetaSave): {
  count: number;
  reward: number;
  state: 'claimed' | 'claimable' | 'locked';
}[] {
  const status = coreCodexMilestones(save);
  return CORE_CODEX_MILESTONES.map((m) => {
    const claimed = status.claimed.some((c) => c.threshold === m.threshold);
    const achieved = status.achieved.some((c) => c.threshold === m.threshold);
    return {
      count: m.threshold,
      reward: m.source,
      state: claimed ? 'claimed' : achieved ? 'claimable' : 'locked',
    };
  });
}

export function totalStars(save: MetaSave): number {
  return coreTotalStars(save);
}

export function recordEncounter(save: MetaSave, enemyId: string): { save: MetaSave; isNewSpecies: boolean } {
  const result = coreRecordEncounter(save, enemyId);
  return { save: normalizeMetaSave(result.save), isNewSpecies: result.isNewSpecies };
}

export function recordDefeat(save: MetaSave, enemyId: string): { save: MetaSave; isNewSpecies: boolean } {
  const result = coreRecordDefeat(save, enemyId);
  return { save: normalizeMetaSave(result.save), isNewSpecies: result.isNewSpecies };
}

export function claimCodexMilestone(save: MetaSave, count: number): { save: MetaSave; error?: string } {
  const result = coreClaimCodex(save, count);
  if (result.error) return { save, error: result.error === 'already_claimed' ? '已经领取' : '收录数量不足' };
  return { save: normalizeMetaSave(result.save) };
}

export function claimStarChest(save: MetaSave, stars: number): { save: MetaSave; error?: string } {
  const result = coreClaimStarChest(save, stars);
  if (result.error) {
    return { save, error: result.error === 'already_claimed' ? '已经领取' : result.error === 'not_achieved' ? '星数不足' : '未知星箱' };
  }
  return { save: normalizeMetaSave(result.save) };
}

export function purchaseConvenienceMeta(save: MetaSave, item: ConvenienceItem): { save: MetaSave; error?: string } {
  const result = corePurchase(save, item);
  if (result.error) {
    return { save, error: result.error === 'insufficient_source' ? '源质不足' : '已满级' };
  }
  return { save: normalizeMetaSave(result.save) };
}

export interface MetaSettle {
  outcome: ReturnType<typeof coreSettle>;
  save: MetaSave;
}

export function settleStageMeta(
  levelId: string,
  result: { stars: number; bankedSource?: number },
  save: MetaSave,
  entry: 'expedition' | 'practice' = 'expedition',
): MetaSettle {
  const outcome = coreSettle(
    levelId,
    { cleared: true, stars: result.stars, bankedSource: result.bankedSource },
    save,
    entry,
  );
  const existing = save.clearedLevels[levelId];
  const stars = Math.max(existing?.stars ?? 0, Math.min(3, Math.max(0, Math.round(result.stars))));
  const nextSave = normalizeMetaSave({
    ...save,
    source: save.source + outcome.sourceDelta,
    clearedLevels: {
      ...save.clearedLevels,
      [levelId]: { cleared: entry === 'practice' ? false : true, stars },
    },
  });
  return { outcome, save: nextSave };
}

export function startingPickParts(): PartDef[] {
  return Object.values(PART_BY_ID).filter((def) => def.tier === 1);
}

export type { PartDef, StarChestThreshold };
