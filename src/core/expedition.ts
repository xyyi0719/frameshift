/**
 * 远征状态机与断点（A 负责，P-049 / P-050 / P-062 / P-063）
 * ---------------------------------------------------------------
 * 纯状态机：函数都不写存档、不读全局；返回新状态。
 * - 远征裸鸡起步，跨关继承；局外装配只提供开局自选一件基础件。
 * - 一命：阵亡即结束；P-062 整局仅 1 次“战中意外退出重开当前关”。
 * - 三选一用确定性种子防 SL；练习模式也用独立种子。
 */

import type { Creature, PartDef, SlotId } from './types';
import { SLOT_IDS } from './types';
import { PART_DEFS, PART_BY_ID } from '../data/parts';
import { MAX_BODY_FUSION } from './creature';
import { applyEdit, cloneCreature, createCreature } from './creature';
import type { EconomySave } from './economy';
import { STAGE1_ENCOUNTERS } from './stage1';
import { STAGE2_ENCOUNTERS } from './stage2';
import { STAGE3_ENCOUNTERS } from './stage3';
import { STAGE4_ENCOUNTERS } from './stage4';
import { STAGE5_ENCOUNTERS } from './stage5';
import { STAGE6_ENCOUNTERS } from './stage6';
import { STAGE7_ENCOUNTERS } from './stage7';
import { STAGE8_ENCOUNTERS } from './stage8';
import {
  STAGE1_BOSS_DROPS,
  STAGE2_BOSS_DROPS,
  STAGE3_BOSS_DROPS,
  STAGE4_BOSS_DROPS,
  STAGE5_BOSS_DROPS,
  STAGE6_BOSS_DROPS,
  STAGE7_BOSS_DROPS,
  STAGE8_BOSS_DROPS,
} from './stage-drops';

export interface ExpeditionState {
  v: 1;
  active: boolean;
  /** 远征当前所在的关（1~8）。 */
  stageNumber: number;
  /** true = 关卡进行中（上次是在关内退出的）。 */
  inStage: boolean;
  /** 远征局内小鸡，与局外装配严格隔离。 */
  creature: Creature;
  /** uint32，开局生成；三选一防 SL。 */
  runSeed: number;
  /** 每关开始时按 conveniences.rerollLevel 重置为 0/1/2。 */
  rerollsLeft: number;
  /** P-062：整局限 1 次关中退出重开。 */
  retriesUsed: 0 | 1;
  startingPickUsed: boolean;
  entry: 'expedition';
}

const ENCOUNTERS_BY_STAGE: Readonly<Record<number, readonly { id: string; dropPool?: readonly string[] }[]>> = {
  1: STAGE1_ENCOUNTERS,
  2: STAGE2_ENCOUNTERS,
  3: STAGE3_ENCOUNTERS,
  4: STAGE4_ENCOUNTERS,
  5: STAGE5_ENCOUNTERS,
  6: STAGE6_ENCOUNTERS,
  7: STAGE7_ENCOUNTERS,
  8: STAGE8_ENCOUNTERS,
};

const BOSS_DROPS_BY_STAGE: Readonly<Record<number, readonly string[]>> = {
  1: STAGE1_BOSS_DROPS,
  2: STAGE2_BOSS_DROPS,
  3: STAGE3_BOSS_DROPS,
  4: STAGE4_BOSS_DROPS,
  5: STAGE5_BOSS_DROPS,
  6: STAGE6_BOSS_DROPS,
  7: STAGE7_BOSS_DROPS,
  8: STAGE8_BOSS_DROPS,
};

function stageNumberFromId(levelId: string): number | null {
  const stage = /^stage-(\d+)$/.exec(levelId);
  if (stage) return Number(stage[1]);
  const chapter = /^(\d+)-(\d+)$/.exec(levelId);
  if (chapter) return Number(chapter[2]);
  return null;
}

/**
 * 某关首通永久解锁的零件池：该关全部敌人 dropPool ∪ BOSS_DROPS。
 * 不另造表，全部来自现有 stage 数据。
 */
export function unlockedPartsForStage(levelId: string): readonly string[] {
  const n = stageNumberFromId(levelId);
  if (n === null || n < 1 || n > 8) return [];
  const out: string[] = [];
  const push = (id: string): void => {
    if (!PART_BY_ID[id] || out.includes(id)) return;
    out.push(id);
  };
  for (const enc of ENCOUNTERS_BY_STAGE[n] ?? []) {
    for (const id of enc.dropPool ?? []) push(id);
  }
  for (const id of BOSS_DROPS_BY_STAGE[n] ?? []) push(id);
  return out;
}

/** 纯函数：把某关的永久解锁件并入存档，不重复。 */
export function applyUnlocks(save: EconomySave, levelId: string): EconomySave {
  const current = save.unlockedParts ?? [];
  const additions = unlockedPartsForStage(levelId).filter((id) => !current.includes(id));
  if (additions.length === 0) return { ...save, unlockedParts: [...current] };
  return { ...save, unlockedParts: [...current, ...additions] };
}

/**
 * 已解锁的基础零件（tier===1），作为“开局自选”的可选范围。
 * 暂定，待用户确认：远征第 1 关前还没有任何通关记录时，允许从全部 tier1 里选，
 * 否则“买了开局自选却无件可选”。
 */
export function basicPartsUnlocked(save: EconomySave): readonly PartDef[] {
  const tier1 = PART_DEFS.filter((def) => def.tier === 1);
  const unlocked = save.unlockedParts ?? [];
  if (unlocked.length === 0) return tier1;
  const set = new Set(unlocked);
  return tier1.filter((def) => set.has(def.id));
}

function normalizeSeed(seed: number): number {
  return typeof seed === 'number' && Number.isFinite(seed) ? seed >>> 0 : 0;
}

function cloneRun(run: ExpeditionState): ExpeditionState {
  return {
    ...run,
    creature: cloneCreature(run.creature),
  };
}

/** 裸鸡起步；满足条件时装上开局自选基础件。 */
export function startExpedition(save: EconomySave, runSeed: number): ExpeditionState {
  let creature = createCreature('expedition-chick');
  let startingPickUsed = false;
  const conveniences = save.conveniences;
  const pickId = conveniences?.startingPickId;
  if (conveniences?.startingPick && pickId) {
    const allowed = basicPartsUnlocked(save).some((def) => def.id === pickId);
    const def = PART_BY_ID[pickId];
    if (allowed && def) {
      const result = applyEdit(creature, {
        type: 'equipOrUpgrade',
        slot: def.slot,
        defId: def.id,
      });
      if (result.ok) {
        creature = result.creature;
        startingPickUsed = true;
      }
    }
  }

  return {
    v: 1,
    active: true,
    stageNumber: 1,
    inStage: false,
    creature,
    runSeed: normalizeSeed(runSeed),
    rerollsLeft: 0,
    retriesUsed: 0,
    startingPickUsed,
    entry: 'expedition',
  };
}

/** 进关：按局外重随等级重置本关重随次数；不改远征整体重试额度。 */
export function beginStage(run: ExpeditionState, save: EconomySave): ExpeditionState {
  const level = save.conveniences?.rerollLevel ?? 0;
  return {
    ...cloneRun(run),
    inStage: true,
    rerollsLeft: Math.min(2, Math.max(0, Math.round(level))),
  };
}

/** 通关本关：进下一关；第 8 关完成时首章通关，远征结束。 */
export function completeStage(run: ExpeditionState): ExpeditionState {
  if (!run.active) return cloneRun(run);
  const finalStage = run.stageNumber >= 8;
  return {
    ...cloneRun(run),
    inStage: false,
    stageNumber: finalStage ? 8 : run.stageNumber + 1,
    active: finalStage ? false : run.active,
  };
}

/** 一命：阵亡立即结束远征。 */
export function dieInStage(run: ExpeditionState): ExpeditionState {
  return { ...cloneRun(run), active: false, inStage: false };
}

/**
 * 战中意外退出：整局第 1 次可免费重开当前关；第 2 次视同放弃/阵亡。
 */
export function interruptDuringStage(run: ExpeditionState): {
  run: ExpeditionState;
  canRetry: boolean;
} {
  if (run.retriesUsed < 1) {
    return {
      run: { ...cloneRun(run), retriesUsed: 1, inStage: false },
      canRetry: true,
    };
  }
  return {
    run: { ...cloneRun(run), inStage: false, active: false },
    canRetry: false,
  };
}

/** 主动放弃远征。 */
export function abandonExpedition(run: ExpeditionState): ExpeditionState {
  return { ...cloneRun(run), active: false, inStage: false };
}

/** 可存盘的断点快照：关间状态（inStage=false），深拷贝 creature。 */
export function checkpoint(run: ExpeditionState): ExpeditionState {
  return { ...cloneRun(run), inStage: false };
}

function mixSeed(seed: number, ...values: number[]): number {
  let h = seed >>> 0;
  for (const value of values) {
    h = (h ^ (Math.round(value) >>> 0)) >>> 0;
    h = Math.imul(h ^ (h >>> 16), 0x7feb352d) >>> 0;
    h = Math.imul(h ^ (h >>> 15), 0x846ca68b) >>> 0;
    h = (h ^ (h >>> 16)) >>> 0;
  }
  return h >>> 0;
}

/** 确定性三选一种子：runSeed + 关 + 轮次 + 重随序号。 */
export function lootSeedFor(
  runSeed: number,
  stageNumber: number,
  round: number,
  rerollIndex = 0,
): number {
  return mixSeed(normalizeSeed(runSeed), stageNumber, round, rerollIndex);
}

let practiceCounter = 0;

/** 练习模式的随机种子（只用于本局，不存盘）。 */
export function practiceSeed(): number {
  practiceCounter = (practiceCounter + 1) >>> 0;
  const time = Date.now() >>> 0;
  return mixSeed(time, practiceCounter, 0x51c4b1);
}

/** 练习三选一种子。 */
export function practiceLootSeed(
  practiceRunSeed: number,
  round: number,
  rerollIndex = 0,
): number {
  return mixSeed(normalizeSeed(practiceRunSeed), 0, round, rerollIndex);
}
