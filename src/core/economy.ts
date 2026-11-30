/**
 * 原初源质经济（A 负责，P-061 / 09 §7）
 * ---------------------------------------------------------------
 * 账本以 docs/design-workbench/09_数值体系与经济平衡模型.md §7.1/§7.2 为准：
 *   - 首通按关卡定额；重复通关按档位区间（区间取值暂定按星级，见下）；
 *   - 三选一提纯 +15 仅在通关时落袋；
 *   - 章节星箱 8★/16★/24★ 各 1 次；
 *   - 三项零攻防局外便利。
 * 纯函数：不写存档，返回新对象或错误码。
 */

export const SOURCE_BANKED_UNIT = 15;
export const SOURCE_TOTAL_TARGET = 1300;

/** 09 §7.1：单机关卡首通定额。 */
export const STAGE_FIRST_CLEAR_SOURCE: Readonly<Record<string, number>> = {
  'stage-1': 60,
  'stage-2': 70,
  'stage-3': 80,
  'stage-4': 100,
  'stage-5': 110,
  'stage-6': 120,
  'stage-7': 140,
  'stage-8': 200,
};

/** 09 §7.1：重复通关区间。文档只给区间，未给具体取值。 */
export type RepeatTier = 'beginner' | 'advanced' | 'peak';

export const REPEAT_CLEAR_RANGES: Readonly<
  Record<RepeatTier, { min: number; mid: number; max: number }>
> = {
  beginner: { min: 12, mid: 15, max: 18 },
  advanced: { min: 22, mid: 25, max: 28 },
  peak: { min: 35, mid: 40, max: 45 },
};

/**
 * 重复通关取值（暂定，待用户确认）：1★=区间下限、2★=中值、3★=区间上限。
 * 单独导出便于以后替换为按关卡细表或防刷曲线。
 */
export function repeatClearSource(levelId: string, stars: number): number {
  const tier = repeatTierFor(levelId);
  if (!tier) return 0;
  const range = REPEAT_CLEAR_RANGES[tier];
  const n = Math.min(3, Math.max(1, Math.round(stars)));
  return n === 1 ? range.min : n === 2 ? range.mid : range.max;
}

export function repeatTierFor(levelId: string): RepeatTier | null {
  const n = stageNumber(levelId);
  if (n === null || n < 1 || n > 8) return null;
  if (n <= 3) return 'beginner';
  if (n <= 6) return 'advanced';
  return 'peak';
}

/** 09 §7.1：章节星箱（每档 1 次）。 */
export type StarChestThreshold = 8 | 16 | 24;
export const STAR_CHESTS: readonly { threshold: StarChestThreshold; source: number }[] = [
  { threshold: 8, source: 120 },
  { threshold: 16, source: 180 },
  { threshold: 24, source: 300 },
];

/** 09 §7.2：三项零攻防便利。 */
export const REROLL_PRICES = [150, 300] as const; // Lv.0→1 / Lv.1→2
export const STARTING_PICK_PRICE = 400;
export const SNAPSHOT_SLOT_PRICES: Readonly<Record<3 | 4 | 5, number>> = {
  3: 100,
  4: 150,
  5: 200,
};

/* 兼容 B 当前 UI 的旧展示常量；新代码请用 STAGE_FIRST_CLEAR_SOURCE / repeatClearSource。 */
/** @deprecated 旧 UI 展示用；真实首通按 STAGE_FIRST_CLEAR_SOURCE。 */
export const SOURCE_FIRST_CLEAR = STAGE_FIRST_CLEAR_SOURCE['stage-1'];
/** @deprecated 旧 UI 展示用；真实重刷按 repeatClearSource。 */
export const SOURCE_REPEAT_CLEAR = REPEAT_CLEAR_RANGES.beginner.min;
/** @deprecated 09 账本没有“首次三星额外 +10”这一项。 */
export const SOURCE_THREE_STAR_BONUS = 0;

/** 旧 UI 导入的价格常量（新代码用 REROLL_PRICES / SNAPSHOT_SLOT_PRICES 等）。 */
export const PRICE_REROLL = REROLL_PRICES[0];
export const PRICE_SNAPSHOT_SLOT = SNAPSHOT_SLOT_PRICES[3];
export const PRICE_STARTING_PICK = STARTING_PICK_PRICE;
export const CONVENIENCE_PRICES = {
  reroll: REROLL_PRICES,
  snapshotSlots: SNAPSHOT_SLOT_PRICES,
  startingPick: STARTING_PICK_PRICE,
} as const;

function stageNumber(levelId: string): number | null {
  const stage = /^stage-(\d+)$/.exec(levelId);
  if (stage) return Number(stage[1]);
  const chapter = /^(\d+)-(\d+)$/.exec(levelId);
  if (chapter) return Number(chapter[2]);
  return null;
}

function nextStageId(levelId: string): string | null {
  const n = stageNumber(levelId);
  if (n === null || !Number.isInteger(n) || n < 1 || n >= 8) return null;
  return `stage-${n + 1}`;
}

export interface ClearedLevelRecord {
  readonly stars?: number;
  readonly cleared?: boolean;
}

export interface CodexSave {
  readonly seen: readonly string[];
  readonly defeated: Readonly<Record<string, number>>;
}

export interface Conveniences {
  readonly rerollLevel: 0 | 1 | 2;
  readonly startingPick: boolean;
  readonly startingPickId?: string;
  readonly snapshotSlots: 3 | 4 | 5 | 6;
}

/** core 读写的最小经济存档切片；新字段可缺省，save.ts 负责归一化。 */
export interface EconomySave {
  readonly source?: number;
  readonly clearedLevels?: Readonly<Record<string, ClearedLevelRecord>>;
  readonly codex?: CodexSave;
  readonly codexMilestonesClaimed?: readonly string[];
  readonly starChestsClaimed?: readonly string[];
  readonly conveniences?: Conveniences;
  /** 首通永久解锁入随机池的零件 id。 */
  readonly unlockedParts?: readonly string[];
  /** 远征断点；null/缺省 = 没有进行中的远征。 */
  readonly expedition?: import('./expedition').ExpeditionState | null;
  /** 可参战快照仓库（容量 = conveniences.snapshotSlots）。 */
  readonly snapshots?: readonly import('./snapshot').CreatureSnapshot[];
  /** 超容量/赛季归档的只读快照（P-065）。 */
  readonly snapshotArchive?: readonly import('./snapshot').CreatureSnapshot[];
  /** 排位状态（万坤封神榜）。 */
  readonly rank?: import('./rank').RankState;
  /** 新手教学是否已完成（10 要求：完成后新远征静默跳过教学）。 */
  readonly tutorialCompleted?: boolean;
}

export function defaultCodex(): CodexSave {
  return { seen: [], defeated: {} };
}

export function defaultConveniences(): Conveniences {
  return { rerollLevel: 0, startingPick: false, snapshotSlots: 3 };
}

export function defaultEconomySave(): Required<
  Pick<
    EconomySave,
    | 'source'
    | 'clearedLevels'
    | 'codex'
    | 'codexMilestonesClaimed'
    | 'starChestsClaimed'
    | 'conveniences'
    | 'unlockedParts'
    | 'expedition'
  >
> {
  return {
    source: 0,
    clearedLevels: {},
    codex: defaultCodex(),
    codexMilestonesClaimed: [],
    starChestsClaimed: [],
    conveniences: defaultConveniences(),
    unlockedParts: [],
    expedition: null,
  };
}

export type EntryMode = 'expedition' | 'practice';

export interface StageRunResult {
  readonly cleared: boolean;
  /** 本次星级 0~3；cleared=false 时忽略。 */
  readonly stars: number;
  /** 本关三选一提纯暂存的源质（阵亡作废）。 */
  readonly bankedSource?: number;
  /** 显式指定是否首通；不传则根据 save 推导。 */
  readonly firstClear?: boolean;
}

export interface SettleBreakdown {
  readonly firstClear: number;
  readonly repeat: number;
  readonly banked: number;
}

export interface SettleOutcome {
  readonly sourceDelta: number;
  readonly unlocked: string[];
  readonly stars: number;
  readonly breakdown: SettleBreakdown;
  /** 结算后的第一卷总星数。 */
  readonly totalStars: number;
  /** 本次新跨过的星箱（不等同于已领取；需再调 claimStarChest）。 */
  readonly starChest: { threshold: StarChestThreshold; source: number } | null;
  /** 是否首通（快捷字段，B 的结算卡直接用）。 */
  readonly firstClear: boolean;
  /** 首通/重复的基础源质（不含提纯与星箱）。 */
  readonly base: number;
  /** 本次新跨过的所有星箱阈值（快捷字段）。 */
  readonly newStarChests: StarChestThreshold[];
}

function clampStars(value: unknown): 0 | 1 | 2 | 3 {
  const n = typeof value === 'number' && Number.isFinite(value) ? Math.round(value) : 0;
  return Math.min(3, Math.max(0, n)) as 0 | 1 | 2 | 3;
}

function finiteStar(value: unknown): number {
  return typeof value === 'number' && Number.isFinite(value) ? Math.min(3, Math.max(0, Math.round(value))) : 0;
}

/** 第一卷总星数（只统计 1-1~1-8）。 */
export function totalStars(save: EconomySave): number {
  let total = 0;
  for (let n = 1; n <= 8; n += 1) {
    total += finiteStar(save.clearedLevels?.[`stage-${n}`]?.stars);
  }
  return total;
}

function starChestAt(threshold: StarChestThreshold): { threshold: StarChestThreshold; source: number } | null {
  return STAR_CHESTS.find((c) => c.threshold === threshold) ?? null;
}

/**
 * 纯函数：结算一关。sourceDelta 只含首通/重复 + 提纯；星箱仅报告“新达成”，
 * 由 claimStarChest 单独领取，避免重复发放。
 */
export function settleStage(
  levelId: string,
  result: StageRunResult,
  save: EconomySave = {},
  entry: EntryMode = 'expedition',
): SettleOutcome {
  const previous = save.clearedLevels?.[levelId];
  const previouslyCleared =
    previous !== undefined &&
    previous.cleared !== false &&
    (previous.cleared === true || (previous.stars ?? 0) > 0);
  const previousTotalStars = totalStars(save);

  if (!result || !result.cleared) {
    return {
      sourceDelta: 0,
      unlocked: [],
      stars: 0,
      breakdown: { firstClear: 0, repeat: 0, banked: 0 },
      totalStars: previousTotalStars,
      starChest: null,
      firstClear: false,
      base: 0,
      newStarChests: [],
    };
  }

  const stars = clampStars(result.stars);
  // 练习入口（入口 B）暂定：只给重复通关源质 + 提纯，补星级/图鉴，不给首通、不解锁下一关。
  // 该口径为对 07 §2.1 的解读，待用户确认。
  const practice = entry === 'practice';
  const firstClear = practice ? false : result.firstClear ?? !previouslyCleared;
  // 练习只给重复通关源质；提纯暂存不在此入口落袋（暂定口径，跟“只给重复通关源质”一致）。
  const banked = practice ? 0 : Math.max(0, Math.round(result.bankedSource ?? 0));
  const firstClearSource = firstClear ? (STAGE_FIRST_CLEAR_SOURCE[levelId] ?? 0) : 0;
  const repeatSource = practice
    ? repeatClearSource(levelId, stars)
    : firstClear
      ? 0
      : repeatClearSource(levelId, stars);
  const sourceDelta = firstClearSource + repeatSource + banked;

  const nextRecords: Record<string, ClearedLevelRecord> = { ...(save.clearedLevels ?? {}) };
  nextRecords[levelId] = {
    cleared: true,
    stars: Math.max(finiteStar(previous?.stars), stars),
  };
  const nextTotalStars = totalStars({ ...save, clearedLevels: nextRecords });
  const claimed = new Set(save.starChestsClaimed ?? []);
  const newlyAchieved = STAR_CHESTS.filter(
    (chest) =>
      previousTotalStars < chest.threshold &&
      nextTotalStars >= chest.threshold &&
      !claimed.has(String(chest.threshold)),
  );
  const firstChest = newlyAchieved[0];

  return {
    sourceDelta,
    unlocked: firstClear ? [nextStageId(levelId)].filter((id): id is string => id !== null) : [],
    stars,
    breakdown: {
      firstClear: firstClearSource,
      repeat: repeatSource,
      banked,
    },
    totalStars: nextTotalStars,
    starChest: firstChest ? { threshold: firstChest.threshold, source: firstChest.source } : null,
    firstClear,
    base: firstClearSource + repeatSource,
    newStarChests: newlyAchieved.map((chest) => chest.threshold),
  };
}

export type StarChestError = 'not_achieved' | 'already_claimed' | 'invalid_threshold';

export interface StarChestClaim {
  readonly save: EconomySave;
  readonly source: number;
  readonly error: StarChestError | null;
}

/** 纯函数：领取星箱；不预扣/不重复发。 */
export function claimStarChest(save: EconomySave, threshold: number): StarChestClaim {
  const chest = STAR_CHESTS.find((c) => c.threshold === threshold);
  const source = Math.max(0, Math.round(save.source ?? 0));
  if (!chest) {
    return { save, source, error: 'invalid_threshold' };
  }
  const claimed = save.starChestsClaimed ?? [];
  if (claimed.includes(String(threshold))) {
    return { save, source, error: 'already_claimed' };
  }
  if (totalStars(save) < threshold) {
    return { save, source, error: 'not_achieved' };
  }
  return {
    save: {
      ...save,
      source: source + chest.source,
      starChestsClaimed: [...claimed, String(threshold)],
    },
    source: source + chest.source,
    error: null,
  };
}

export type ConvenienceItem = 'reroll' | 'startingPick' | 'snapshotSlot';
export type PurchaseError = 'insufficient_source' | 'max_level' | 'invalid_item';

export interface PurchaseOutcome {
  readonly save: EconomySave;
  readonly source: number;
  readonly error: PurchaseError | null;
}

/**
 * 纯函数：购买三项局外便利之一。
 * 余额不足/已满级/未知 item 时返回错误码，save 原样返回。
 */
export function purchaseConvenience(save: EconomySave, item: ConvenienceItem): PurchaseOutcome {
  const source = Math.max(0, Math.round(save.source ?? 0));
  const current: Conveniences = save.conveniences ?? defaultConveniences();

  let price = 0;
  let next: Conveniences;
  switch (item) {
    case 'reroll': {
      if (current.rerollLevel >= 2) {
        return { save, source, error: 'max_level' };
      }
      price = current.rerollLevel === 0 ? REROLL_PRICES[0] : REROLL_PRICES[1];
      next = { ...current, rerollLevel: (current.rerollLevel + 1) as 1 | 2 };
      break;
    }
    case 'startingPick': {
      if (current.startingPick) {
        return { save, source, error: 'max_level' };
      }
      price = STARTING_PICK_PRICE;
      next = { ...current, startingPick: true };
      break;
    }
    case 'snapshotSlot': {
      if (current.snapshotSlots >= 6) {
        return { save, source, error: 'max_level' };
      }
      price = SNAPSHOT_SLOT_PRICES[(current.snapshotSlots === 3 ? 3 : current.snapshotSlots === 4 ? 4 : 5)];
      next = { ...current, snapshotSlots: (current.snapshotSlots + 1) as 4 | 5 | 6 };
      break;
    }
    default:
      return { save, source, error: 'invalid_item' };
  }

  if (source < price) {
    return { save, source, error: 'insufficient_source' };
  }

  return {
    save: {
      ...save,
      source: source - price,
      conveniences: next,
    },
    source: source - price,
    error: null,
  };
}

/** 只读查询：三项便利当前等级与下一档价格（B 的商店 UI 用）。 */
export function convenienceOffers(save: EconomySave): readonly {
  item: ConvenienceItem;
  level: number;
  price: number | null;
}[] {
  const c = save.conveniences ?? defaultConveniences();
  return [
    {
      item: 'reroll',
      level: c.rerollLevel,
      price: c.rerollLevel >= 2 ? null : c.rerollLevel === 0 ? REROLL_PRICES[0] : REROLL_PRICES[1],
    },
    {
      item: 'startingPick',
      level: c.startingPick ? 1 : 0,
      price: c.startingPick ? null : STARTING_PICK_PRICE,
    },
    {
      item: 'snapshotSlot',
      level: c.snapshotSlots,
      price:
        c.snapshotSlots >= 6
          ? null
          : SNAPSHOT_SLOT_PRICES[(c.snapshotSlots === 3 ? 3 : c.snapshotSlots === 4 ? 4 : 5)],
    },
  ];
}
