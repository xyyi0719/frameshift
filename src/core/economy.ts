/**
 * 原初源质结算（A 负责，P-061）
 * ---------------------------------------------------------------
 * 纯函数：不写存档，只返回本次应增加/解锁什么。
 * 规则（本轮用户指定）：
 *   - 首通 +20；重复刷 +5/局；
 *   - 三星额外 +10（仅在该关星数首次升到 3 星时发放，防重复刷取）；
 *   - 三选一暂存 +15 仅在通关时落袋，阵亡作废；
 *   - 首通解锁下一关。
 */

export const SOURCE_FIRST_CLEAR = 20;
export const SOURCE_REPEAT_CLEAR = 5;
export const SOURCE_THREE_STAR_BONUS = 10;
export const SOURCE_BANKED_UNIT = 15;

export const PRICE_REROLL = 10;
export const PRICE_SNAPSHOT_SLOT = 30;
export const PRICE_STARTING_PICK = 15;
export const SOURCE_TOTAL_TARGET = 1300;

export interface StageRunResult {
  /** 是否击败 BOSS 完成本关（阵亡=false）。 */
  readonly cleared: boolean;
  /** 本次星级 0~3；cleared=false 时忽略。 */
  readonly stars: number;
  /** 本关三选一提纯暂存的源质（阵亡作废）。 */
  readonly bankedSource?: number;
  /** 显式指定是否首通；不传则根据 save 推导。 */
  readonly firstClear?: boolean;
}

export interface ClearedLevelRecord {
  readonly stars?: number;
  readonly cleared?: boolean;
}

/** settleStage 需要的只读存档切片（不直接修改）。 */
export interface EconomySave {
  readonly clearedLevels?: Readonly<Record<string, ClearedLevelRecord>>;
  readonly source?: number;
}

export interface SettleOutcome {
  /** 本次应加到钱包的源质。 */
  readonly sourceDelta: number;
  /** 本次新解锁的关卡 id（首通解锁下一关）。 */
  readonly unlocked: string[];
  /** 本次星级（阵亡 = 0）。 */
  readonly stars: number;
}

function clampStars(value: unknown): 0 | 1 | 2 | 3 {
  const n = typeof value === 'number' && Number.isFinite(value) ? Math.round(value) : 0;
  return Math.min(3, Math.max(0, n)) as 0 | 1 | 2 | 3;
}

function nextStageId(levelId: string): string | null {
  const match = /^stage-(\d+)$/.exec(levelId);
  if (!match) return null;
  const n = Number(match[1]);
  if (!Number.isInteger(n) || n < 1 || n >= 8) return null;
  return `stage-${n + 1}`;
}

/**
 * 纯函数：结算一关，返回源质增量、解锁与新星级；不修改 save。
 * 阵亡（cleared=false）不发放任何源质，暂存袋也一并作废。
 */
export function settleStage(
  levelId: string,
  result: StageRunResult,
  save: EconomySave = {},
): SettleOutcome {
  if (!result || !result.cleared) {
    return { sourceDelta: 0, unlocked: [], stars: 0 };
  }

  const stars = clampStars(result.stars);
  const previous = save.clearedLevels?.[levelId];
  const previouslyCleared =
    previous !== undefined &&
    previous.cleared !== false &&
    (previous.cleared === true || (previous.stars ?? 0) > 0);
  const firstClear = result.firstClear ?? !previouslyCleared;
  const previousStars = clampStars(previous?.stars);

  const base = firstClear ? SOURCE_FIRST_CLEAR : SOURCE_REPEAT_CLEAR;
  const starBonus = stars >= 3 && previousStars < 3 ? SOURCE_THREE_STAR_BONUS : 0;
  const banked = Math.max(0, Math.round(result.bankedSource ?? 0));
  const sourceDelta = base + starBonus + banked;

  return {
    sourceDelta,
    unlocked: firstClear ? [nextStageId(levelId)].filter((id): id is string => id !== null) : [],
    stars,
  };
}

/** 三项局外便利的单次/单项价格（零攻防，P-045/P-061）。 */
export const CONVENIENCE_PRICES = {
  reroll: PRICE_REROLL,
  snapshotSlot: PRICE_SNAPSHOT_SLOT,
  startingPick: PRICE_STARTING_PICK,
} as const;
