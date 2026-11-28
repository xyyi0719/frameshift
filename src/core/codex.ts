/**
 * 《万象进化秘典》第一卷图鉴（A 负责，P-047 / 06 §6 / 15 §4.1）
 * ---------------------------------------------------------------
 * 22 种第一卷收录：单细胞 2、动物 11、机械 1、BOSS 8。
 * 06 §6.2 的 6 条成稿已照抄；其余 16 条 quip/fact 留空，等文档代理补。
 * 纯数据 + 纯函数；不写存档。
 */

import type { CodexSave, EconomySave } from './economy';
import { defaultCodex } from './economy';
import type { EnemyKind } from './stage1';
import { STAGE1_ENCOUNTERS } from './stage1';
import { STAGE2_ENCOUNTERS } from './stage2';
import { STAGE3_ENCOUNTERS } from './stage3';
import { STAGE4_ENCOUNTERS } from './stage4';
import { STAGE5_ENCOUNTERS } from './stage5';
import { STAGE6_ENCOUNTERS } from './stage6';
import { STAGE7_ENCOUNTERS } from './stage7';
import { STAGE8_ENCOUNTERS } from './stage8';

export type CodexCategory = 'cell' | 'animal' | 'mech' | 'boss';

export interface CodexEntry {
  readonly id: string;
  readonly name: { zh: string; en: string };
  readonly category: CodexCategory;
  /** 蛋壳 0 号吐槽；未成稿时为空字符串。 */
  readonly quip: string;
  /** 真实科普冷知识；未成稿时为空字符串。 */
  readonly fact: string;
  readonly relatedParts: readonly string[];
}

export const CODEX_ENTRIES: readonly CodexEntry[] = [
  /* ---------------- 微观与两栖（3） ---------------- */
  {
    id: 'amoeba',
    name: { zh: '绿藻变形虫', en: 'Green Amoeba' },
    category: 'cell',
    quip: '没有骨架、没有脸，全靠一身史莱姆肉体乱蠕的原始强者！',
    fact: '变形虫是单细胞真核生物，没有固定外形，通过细胞质流动伸出“伪足”爬行并包裹吞噬猎物。',
    relatedParts: ['body.caterpillar', 'legs.octopus'],
  },
  {
    id: 'paramecium',
    name: { zh: '纤毛草履虫', en: 'Ciliated Paramecium' },
    category: 'cell',
    quip: '长满上千根小桨的微观赛艇，撞墙还会倒车转弯！',
    fact: '草履虫全身覆盖数千根纤毛，靠同步摆动在水中高速旋转前进，遇到障碍会自动“避让反应”后退变向。',
    relatedParts: ['tail.whip', 'legs.octopus'],
  },
  {
    id: 'frog_mob',
    name: { zh: '跳跳小青蛙', en: 'Hopper Frog' },
    category: 'animal',
    quip: '',
    fact: '',
    relatedParts: ['legs.frog'],
  },

  /* ---------------- 硬壳与水域（4） ---------------- */
  {
    id: 'snail',
    name: { zh: '滚壳蜗牛', en: 'Rolling Snail' },
    category: 'animal',
    quip: '',
    fact: '',
    relatedParts: ['body.turtle', 'tail.ankylo'],
  },
  {
    id: 'hedgehog',
    name: { zh: '菜园小刺猬', en: 'Garden Hedgehog' },
    category: 'animal',
    quip: '',
    fact: '',
    relatedParts: ['body.hedgehog'],
  },
  {
    id: 'puffer',
    name: { zh: '膨胀小河豚', en: 'Puffer Puff' },
    category: 'animal',
    quip: '',
    fact: '',
    relatedParts: ['body.puffer'],
  },
  {
    id: 'crab',
    name: { zh: '横行钳蟹', en: 'Sideways Crab' },
    category: 'animal',
    quip: '',
    fact: '',
    relatedParts: ['wings.crab'],
  },

  /* ---------------- 飞羽与毒沼（4） ---------------- */
  {
    id: 'dragonfly',
    name: { zh: '疾风蜻蜓', en: 'Gale Dragonfly' },
    category: 'animal',
    quip: '',
    fact: '',
    relatedParts: ['wings.dragonfly'],
  },
  {
    id: 'bat',
    name: { zh: '夜袭蝙蝠', en: 'Night Bat' },
    category: 'animal',
    quip: '',
    fact: '',
    relatedParts: ['wings.bat'],
  },
  {
    id: 'chameleon',
    name: { zh: '潜伏变色龙', en: 'Lurking Chameleon' },
    category: 'animal',
    quip: '',
    fact: '',
    relatedParts: ['beak.chameleon'],
  },
  {
    id: 'gecko',
    name: { zh: '断尾壁虎', en: 'Tail-Drop Gecko' },
    category: 'animal',
    quip: '',
    fact: '',
    relatedParts: ['tail.gecko'],
  },

  /* ---------------- 草原与废铁（3） ---------------- */
  {
    id: 'ostrich',
    name: { zh: '疾驰鸵鸟', en: 'Sprinting Ostrich' },
    category: 'animal',
    quip: '',
    fact: '',
    relatedParts: ['legs.ostrich'],
  },
  {
    id: 'elephant',
    name: { zh: '重踏小象', en: 'Stomping Elephant' },
    category: 'animal',
    quip: '',
    fact: '',
    relatedParts: ['legs.elephant', 'beak.elephant'],
  },
  {
    id: 'springball',
    name: { zh: '暴走弹簧球', en: 'Rampage Springball' },
    category: 'mech',
    quip: '',
    fact: '',
    relatedParts: ['legs.spring'],
  },

  /* ---------------- 第一卷 8 大界域 BOSS ---------------- */
  {
    id: 'boss_frog_king',
    name: { zh: '巨型弹跳青蛙王', en: 'Giant Bouncing Frog King' },
    category: 'boss',
    quip: '小心！这家伙的后腿堪比两根工业级液压弹射器！',
    fact: '蛙类后腿肌肉可占体重 20% 以上，起跳前先像拉弓一样把能量储存在肌腱里，才能瞬间弹出体长数十倍的距离。',
    relatedParts: ['legs.frog', 'legs.spring'],
  },
  {
    id: 'boss_turtle_king',
    name: { zh: '铁背巨龟王', en: 'Ironback Turtle King' },
    category: 'boss',
    quip: '把肋骨焊成装甲板的防御狂魔，正面硬刚纯属给它挠痒！',
    fact: '龟壳并非背在身上的外衣，而是由脊椎和肋骨特化愈合而成的骨骼结构，因此乌龟永远无法“脱壳而出”。',
    relatedParts: ['body.turtle'],
  },
  {
    id: 'boss_croc_king',
    name: { zh: '沼泽巨鳄王', en: 'Swamp Croc King' },
    category: 'boss',
    quip: '',
    fact: '',
    relatedParts: ['beak.croc'],
  },
  {
    id: 'boss_eagle_king',
    name: { zh: '疾风鹰王', en: 'Gale Eagle King' },
    category: 'boss',
    quip: '',
    fact: '',
    relatedParts: ['legs.eagle', 'wings.dragonfly'],
  },
  {
    id: 'boss_scorpion_king',
    name: { zh: '幽光巨蝎', en: 'Ghostlight Scorpion' },
    category: 'boss',
    quip: '尾巴带毒还自带夜光特效，纯纯暗夜老六本六！',
    fact: '绝大多数蝎子的外骨骼含有特殊荧光物质，在紫外线照射下会发出诡异蓝绿色荧光；其尾刺可按威胁程度精准控制注毒量。',
    relatedParts: ['tail.scorpion'],
  },
  {
    id: 'boss_rhino_king',
    name: { zh: '裂地犀牛王', en: 'Rift Rhino King' },
    category: 'boss',
    quip: '',
    fact: '',
    relatedParts: ['crest.rhino', 'body.iron'],
  },
  {
    id: 'boss_mech_chicken',
    name: { zh: '特斯拉机甲鸡', en: 'Tesla Mech Chicken' },
    category: 'boss',
    quip: '血肉苦弱，高压电飞升！注意，这货连静电都能把你炸成爆炸头！',
    fact: '仿生学常从自然界汲取灵感：电鳗的叠层发电器官就像串联电池组，最高可释放超过 600 伏电压，启发了人工柔性脉冲电源研究。',
    relatedParts: ['tail.tesla', 'wings.jetpack'],
  },
  {
    id: 'boss_overlord_chicken',
    name: { zh: '苍穹铁羽暴君鸡', en: 'Sky-Iron Overlord Chicken' },
    category: 'boss',
    quip: '',
    fact: '',
    relatedParts: ['wings.jetpack', 'beak.cannon', 'crest.radar', 'crest.crown'],
  },
];

export const CODEX_TOTAL = CODEX_ENTRIES.length;
export const CODEX_BY_ID: Readonly<Record<string, CodexEntry>> = CODEX_ENTRIES.reduce(
  (acc, entry) => {
    acc[entry.id] = entry;
    return acc;
  },
  {} as Record<string, CodexEntry>,
);

/** 现有 EnemyKind → 图鉴 id；没有对应物种的返回 null。 */
export const ENEMY_KIND_TO_CODEX: Readonly<Record<EnemyKind, string | null>> = {
  amoeba: 'amoeba',
  paramecium: 'paramecium',
  hedgehog_mob: 'hedgehog',
  frog_mob: 'frog_mob',
  turtle_mob: null,
  puffer_mob: 'puffer',
  croc_mob: null,
  crab_mob: 'crab',
  dragonfly_mob: 'dragonfly',
  bat_mob: 'bat',
  eagle_mob: null,
  chameleon_mob: 'chameleon',
  gecko_mob: 'gecko',
  scorpion_mob: null,
  ostrich_mob: 'ostrich',
  elephant_mob: 'elephant',
  deer_mob: null,
  springball_mob: 'springball',
  shield_guard_mob: null,
  saw_roller_mob: null,
  guard_bio_mob: null,
  guard_mech_mob: null,
  elite_duo_mob: null,
  boss_frog_king: 'boss_frog_king',
  boss_turtle_king: 'boss_turtle_king',
  boss_croc_king: 'boss_croc_king',
  boss_eagle_king: 'boss_eagle_king',
  boss_scorpion_king: 'boss_scorpion_king',
  boss_rhino_king: 'boss_rhino_king',
  boss_mech_chicken: 'boss_mech_chicken',
  boss_overlord_chicken: 'boss_overlord_chicken',
};

const ENCOUNTER_TO_CODEX: Readonly<Record<string, string | null>> = (() => {
  const map: Record<string, string | null> = {};
  for (const list of [
    STAGE1_ENCOUNTERS,
    STAGE2_ENCOUNTERS,
    STAGE3_ENCOUNTERS,
    STAGE4_ENCOUNTERS,
    STAGE5_ENCOUNTERS,
    STAGE6_ENCOUNTERS,
    STAGE7_ENCOUNTERS,
    STAGE8_ENCOUNTERS,
  ]) {
    for (const enc of list) map[enc.id] = ENEMY_KIND_TO_CODEX[enc.kind] ?? null;
  }
  return map;
})();

/** 支持 codex id、EnemyKind、StageEncounter id；映射不上返回 null。 */
export function codexIdForEnemy(enemyDefId: string): string | null {
  if (typeof enemyDefId !== 'string' || enemyDefId.length === 0) return null;
  if (CODEX_BY_ID[enemyDefId]) return enemyDefId;
  if (Object.prototype.hasOwnProperty.call(ENEMY_KIND_TO_CODEX, enemyDefId)) {
    return ENEMY_KIND_TO_CODEX[enemyDefId as EnemyKind];
  }
  if (Object.prototype.hasOwnProperty.call(ENCOUNTER_TO_CODEX, enemyDefId)) {
    return ENCOUNTER_TO_CODEX[enemyDefId];
  }
  return null;
}

export interface CodexProgress {
  readonly seen: number;
  readonly total: number;
}

export function codexProgress(save: EconomySave): CodexProgress {
  const seen = new Set(save.codex?.seen ?? []);
  return { seen: seen.size, total: CODEX_TOTAL };
}

function cloneCodex(codex: CodexSave | undefined): { seen: string[]; defeated: Record<string, number> } {
  return {
    seen: [...new Set(codex?.seen ?? [])],
    defeated: { ...(codex?.defeated ?? {}) },
  };
}

export interface CodexRecordOutcome {
  readonly save: EconomySave;
  readonly isNewSpecies: boolean;
}

/** 首次进入敌人遭遇 → 记入 seen。 */
export function recordEncounter(save: EconomySave, enemyId: string): CodexRecordOutcome {
  const id = codexIdForEnemy(enemyId);
  if (!id) return { save, isNewSpecies: false };
  const codex = cloneCodex(save.codex);
  const isNewSpecies = !codex.seen.includes(id);
  if (isNewSpecies) codex.seen.push(id);
  return { save: { ...save, codex }, isNewSpecies };
}

/** 击败 → 保证 seen，并累加 defeated 次数。 */
export function recordDefeat(save: EconomySave, enemyId: string): CodexRecordOutcome {
  const id = codexIdForEnemy(enemyId);
  if (!id) return { save, isNewSpecies: false };
  const codex = cloneCodex(save.codex);
  const isNewSpecies = !codex.seen.includes(id);
  if (isNewSpecies) codex.seen.push(id);
  codex.defeated[id] = Math.max(0, Math.round(codex.defeated[id] ?? 0)) + 1;
  return { save: { ...save, codex }, isNewSpecies };
}

export const CODEX_MILESTONES = [
  { threshold: 5, source: 60 },
  { threshold: 15, source: 100 },
  { threshold: 30, source: 160 },
  { threshold: 50, source: 240 },
] as const;

export type CodexMilestoneDef = (typeof CODEX_MILESTONES)[number];

export interface CodexMilestoneStatus {
  readonly achieved: readonly CodexMilestoneDef[];
  readonly claimed: readonly CodexMilestoneDef[];
  readonly next: CodexMilestoneDef | null;
}

/** 已达成 / 已领取 / 下一档。 */
export function codexMilestones(save: EconomySave): CodexMilestoneStatus {
  const count = codexProgress(save).seen;
  const claimed = new Set(save.codexMilestonesClaimed ?? []);
  const achieved = CODEX_MILESTONES.filter((m) => count >= m.threshold);
  return {
    achieved,
    claimed: achieved.filter((m) => claimed.has(String(m.threshold))),
    next: CODEX_MILESTONES.find((m) => count < m.threshold) ?? null,
  };
}

export type CodexClaimError = 'not_achieved' | 'already_claimed';

export interface CodexClaimOutcome {
  readonly save: EconomySave;
  readonly source: number;
  readonly error: CodexClaimError | null;
}

/** 纯函数：领取已达成但未领取的图鉴里程碑。 */
export function claimCodexMilestone(save: EconomySave, threshold: number): CodexClaimOutcome {
  const source = Math.max(0, Math.round(save.source ?? 0));
  const milestone = CODEX_MILESTONES.find((m) => m.threshold === threshold);
  const claimed = save.codexMilestonesClaimed ?? [];
  if (!milestone) {
    return { save, source, error: 'not_achieved' };
  }
  if (claimed.includes(String(threshold))) {
    return { save, source, error: 'already_claimed' };
  }
  if (codexProgress(save).seen < threshold) {
    return { save, source, error: 'not_achieved' };
  }
  return {
    save: {
      ...save,
      source: source + milestone.source,
      codexMilestonesClaimed: [...claimed, String(threshold)],
    },
    source: source + milestone.source,
    error: null,
  };
}
