/**
 * 关卡三选一 / 基因汲取转化（A 负责，P-058）
 * ---------------------------------------------------------------
 * 每关固定 3 次三选一：热身波 #1、精英波 #2、BOSS #3（第 3 次专属）。
 * buildLootOptions 返回：
 *   - 最多 3 个可用零件卡（无法使用的件不硬塞）；
 *   - 常驻 3 个基因汲取转化选项（生命/护盾/暂存源质）。
 * 纯函数 + 种子 RNG；不写状态、不碰 DOM。
 */

import type { Creature, LocalizedText, PartDef } from './types';
import { MAX_BODY_FUSION, MAX_PART_LEVEL, applyEdit } from './creature';
import { PART_BY_ID } from '../data/parts';
import { deriveStats } from './stats';
import { SYNERGIES } from './synergies';

/** 每关固定三选一次数（P-058）。 */
export const LOOT_ROUNDS_PER_STAGE = 3;
/** 每次三选一最多展示的零件卡数量。 */
export const LOOT_PARTS_PER_ROUND = 3;

/** 生命汲取：回复最大生命值比例。 */
export const SIPHON_HEAL_RATIO = 0.3;
/** 临时进化护盾：本关最大生命值比例（不跨关、最多 1 层）。 */
export const SIPHON_SHIELD_RATIO = 0.25;
/** 提纯：暂存原初源质，通关才落袋。 */
export const SIPHON_BANK_SOURCE = 15;

export type LootKind = 'part' | 'siphon' | 'shield' | 'bank';
export type LootTone = 'upgrade' | 'fusion' | 'combo' | 'boss' | 'new';

export interface LootEffect {
  readonly healRatio?: number;
  readonly shieldRatio?: number;
  readonly source?: number;
}

/** 三选一的单个选项；part 有 def，转化选项有 effect/label。 */
export interface LootOption {
  readonly kind: LootKind;
  /** kind === 'part' 时存在。 */
  readonly def?: PartDef;
  readonly badge: string;
  readonly badgeTone: LootTone;
  readonly comboHint?: string;
  /** 转化选项的标题（零件卡直接用 def.name）。 */
  readonly label?: LocalizedText;
  readonly effect?: LootEffect;
}

export interface LootContext {
  /** 确定性种子；同 seed 同结果。 */
  readonly seed?: number;
  /** 第几次三选一：1/2 = 小怪波，3 = BOSS。 */
  readonly round?: 1 | 2 | 3;
  /** 兼容旧调用：true 等价于 round=3。 */
  readonly isBoss?: boolean;
  /** BOSS 专属三选一必含的招牌零件 id。 */
  readonly signatureDrop?: string;
}

function mulberry32(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function shuffle<T>(items: T[], rand: () => number): T[] {
  for (let i = items.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rand() * (i + 1));
    [items[i], items[j]] = [items[j], items[i]];
  }
  return items;
}

/** 当前装配下，这件零件还能不能通过 equipOrUpgrade 生效。 */
export function isPartUsable(creature: Creature, def: PartDef): boolean {
  const list = creature.slots[def.slot] ?? [];
  const existing = list.find((part) => part.defId === def.id);
  if (existing) return existing.level < MAX_PART_LEVEL;

  if (def.slot === 'body') {
    return list.length < MAX_BODY_FUSION;
  }
  // 非躯干槽：装不同件会替换主轮廓，总是可用。
  return true;
}

function badgeFor(creature: Creature, def: PartDef, isBoss: boolean, round: number): {
  badge: string;
  badgeTone: LootTone;
} {
  const list = creature.slots[def.slot] ?? [];
  const existing = list.find((part) => part.defId === def.id);

  if (existing && existing.level < MAX_PART_LEVEL) {
    const next = existing.level + 1;
    return {
      badge: next >= MAX_PART_LEVEL ? '⚡ 满阶觉醒 Lv.3' : `⬆ 叠强升阶 Lv.${next}`,
      badgeTone: 'upgrade',
    };
  }
  if (def.slot === 'body' && list.length > 0 && list.length < MAX_BODY_FUSION) {
    return { badge: `🎨 躯干拼色（1/${list.length + 1}）`, badgeTone: 'fusion' };
  }
  if (isBoss || round >= 3) {
    return { badge: '👑 BOSS 招牌零件', badgeTone: 'boss' };
  }
  return { badge: def.theme === 'mech' ? '⚙ 机械零件' : '🐾 动物零件', badgeTone: 'new' };
}

function comboHintFor(creature: Creature, def: PartDef): string | undefined {
  const before = new Set(deriveStats(creature, Object.values(PART_BY_ID), SYNERGIES).combos);
  const preview = applyEdit(creature, {
    type: 'equipOrUpgrade',
    slot: def.slot,
    defId: def.id,
  });
  if (!preview.ok) return undefined;
  const note = preview.notes.find((n) => n.tone === 'buff' && !before.has(n.ruleId));
  return note?.text.zh;
}

function conversionOptions(): LootOption[] {
  return [
    {
      kind: 'siphon',
      badge: '生命汲取',
      badgeTone: 'new',
      label: { zh: '生命汲取', en: 'Life Siphon' },
      effect: { healRatio: SIPHON_HEAL_RATIO },
    },
    {
      kind: 'shield',
      badge: '临时进化护盾',
      badgeTone: 'new',
      label: { zh: '临时进化护盾', en: 'Evo Shield' },
      effect: { shieldRatio: SIPHON_SHIELD_RATIO },
    },
    {
      kind: 'bank',
      badge: `提纯 +${SIPHON_BANK_SOURCE}`,
      badgeTone: 'new',
      label: { zh: `提纯原初源质 +${SIPHON_BANK_SOURCE}`, en: `Refine Source +${SIPHON_BANK_SOURCE}` },
      effect: { source: SIPHON_BANK_SOURCE },
    },
  ];
}

/**
 * 纯函数：生成一次三选一的可选项。
 * - 最多 3 个可用零件（已满阶/躯干满拼色/无效 id 会被过滤）；
 * - 永远追加 3 个基因汲取转化选项；
 * - 第 3 次 / isBoss 时优先放入 signatureDrop（若可用）。
 */
export function buildLootOptions(
  creature: Creature,
  drops: readonly string[],
  context: LootContext = {},
): LootOption[] {
  const seed = typeof context.seed === 'number' && Number.isFinite(context.seed) ? context.seed >>> 0 : 0;
  const rand = mulberry32(seed);
  const isBoss = context.isBoss === true || context.round === 3;

  const uniqueIds: string[] = [];
  for (const id of Array.isArray(drops) ? drops : []) {
    if (typeof id !== 'string' || uniqueIds.includes(id)) continue;
    const def = PART_BY_ID[id];
    if (!def) continue;
    if (!isPartUsable(creature, def)) continue;
    uniqueIds.push(id);
  }

  let picked = shuffle([...uniqueIds], rand);
  const signature = context.signatureDrop;
  if (signature && picked.includes(signature)) {
    picked = [signature, ...picked.filter((id) => id !== signature)];
  }
  picked = picked.slice(0, LOOT_PARTS_PER_ROUND);

  const partOptions: LootOption[] = picked.map((id) => {
    const def = PART_BY_ID[id];
    const { badge, badgeTone } = badgeFor(creature, def, isBoss, context.round ?? (isBoss ? 3 : 1));
    const comboHint = comboHintFor(creature, def);
    return {
      kind: 'part',
      def,
      badge,
      badgeTone,
      ...(comboHint ? { comboHint } : {}),
    };
  });

  return [...partOptions, ...conversionOptions()];
}

/** 该次三选一是否 BOSS 专属（第 3 次）。 */
export function isBossLootRound(round: number): boolean {
  return Math.round(round) >= LOOT_ROUNDS_PER_STAGE;
}
