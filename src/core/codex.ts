/**
 * 《万象进化秘典》第一卷图鉴（A 负责，P-047 / 06 §6 / 15 §4.1）
 * ---------------------------------------------------------------
 * 22 种第一卷收录：单细胞 2、动物 11、机械 1、BOSS 8。
 * 06 §6.2 的 6 条成稿已照抄；其余 16 条来自
 * docs/design-workbench/15_局外收集品、图鉴全集与赛季蓝图资产库.md §4.3
 * （文档代理草稿，**待用户审阅**，已按原文合入）。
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
    relatedParts: ['tail.propeller', 'legs.octopus'],
  },
  {
    id: 'frog_mob',
    name: { zh: '跳跳小青蛙', en: 'Hopper Frog' },
    category: 'animal',
    quip: '一蹦三尺高的小弹球，舌头比脑子先到！',
    fact: '蛙类能用皮肤辅助呼吸，所以皮肤必须保持湿润；捕食时舌头会快速弹出，把昆虫粘回嘴里。',
    relatedParts: ['legs.frog'],
  },

  /* ---------------- 硬壳与水域（4） ---------------- */
  {
    id: 'snail',
    name: { zh: '滚壳蜗牛', en: 'Rolling Snail' },
    category: 'animal',
    quip: '背着一栋房子到处跑，还边走边拖地！',
    fact: '蜗牛的壳由自己分泌形成，遇险会整个缩进去；它靠腹足分泌黏液滑行，所以爬过的地方会留下亮痕。',
    relatedParts: ['body.turtle'],
  },
  {
    id: 'hedgehog',
    name: { zh: '菜园小刺猬', en: 'Garden Hedgehog' },
    category: 'animal',
    quip: '一受惊就变成一颗会扎人的毛栗子！',
    fact: '刺猬的刺是特化变硬的毛发；受惊时它会蜷成刺球，把柔软的腹部藏起来。',
    relatedParts: ['body.hedgehog'],
  },
  {
    id: 'puffer',
    name: { zh: '膨胀小河豚', en: 'Puffer Puff' },
    category: 'animal',
    quip: '吵不过就原地充气，物理拒绝沟通！',
    fact: '河豚遇险会把水或空气吸进弹性极好的胃里，把自己撑成一个球，让捕食者无从下口。',
    relatedParts: ['body.puffer'],
  },
  {
    id: 'crab',
    name: { zh: '横行钳蟹', en: 'Sideways Crab' },
    category: 'animal',
    quip: '走路从不走直线，天生的螃蟹步舞王！',
    fact: '螃蟹的步足关节主要在一个平面里活动，横向移动比直着走更省事，所以看起来总是横着走。',
    relatedParts: ['wings.crab'],
  },

  /* ---------------- 飞羽与毒沼（4） ---------------- */
  {
    id: 'dragonfly',
    name: { zh: '疾风蜻蜓', en: 'Gale Dragonfly' },
    category: 'animal',
    quip: '四片翅膀各转各的，空中四驱车！',
    fact: '蜻蜓的四片翅膀能各自独立控制角度，因此可以悬停、倒飞和急转。',
    relatedParts: ['wings.dragonfly'],
  },
  {
    id: 'bat',
    name: { zh: '夜袭蝙蝠', en: 'Night Bat' },
    category: 'animal',
    quip: '闭着眼睛开夜视，雷达老六本六！',
    fact: '蝙蝠靠回声定位：发出超声波，再听反射回来的回声来判断障碍物和猎物的位置。',
    relatedParts: ['wings.bat'],
  },
  {
    id: 'chameleon',
    name: { zh: '潜伏变色龙', en: 'Lurking Chameleon' },
    category: 'animal',
    quip: '两只眼睛各看各的，一边盯你一边算逃跑路线！',
    fact: '变色龙的两眼可以独立转动、分别对准不同方向；捕猎时舌头会极快地弹出粘住猎物。',
    relatedParts: ['beak.chameleon'],
  },
  {
    id: 'gecko',
    name: { zh: '断尾壁虎', en: 'Tail-Drop Gecko' },
    category: 'animal',
    quip: '打不过就丢尾巴，断舍离大师！',
    fact: '壁虎被抓住尾巴时会主动断尾逃生，断口处的肌肉会收缩止血，之后还能再长出新的尾巴。',
    relatedParts: ['tail.gecko'],
  },

  /* ---------------- 草原与废铁（3） ---------------- */
  {
    id: 'ostrich',
    name: { zh: '疾驰鸵鸟', en: 'Sprinting Ostrich' },
    category: 'animal',
    quip: '眼睛比脑子大，跑得比想法还快！',
    fact: '鸵鸟是不会飞的鸟，但双腿强壮、奔跑速度快；它的眼球体积比大脑还大。',
    relatedParts: ['legs.ostrich'],
  },
  {
    id: 'elephant',
    name: { zh: '重踏小象', en: 'Stomping Elephant' },
    category: 'animal',
    quip: '一根鼻子干完手、吸管和喇叭三份活！',
    fact: '大象的长鼻由鼻子和上唇愈合而成，能卷取物体、吸水喷水，也能发出低频声音与远处的同伴联络。',
    relatedParts: ['legs.elephant', 'beak.elephant'],
  },
  {
    id: 'springball',
    name: { zh: '暴走弹簧球', en: 'Rampage Springball' },
    category: 'mech',
    quip: '把弹簧焊在脚上，一蹦就是物理外挂！',
    fact: '跳跃机器人常模仿蝗虫、跳蚤的弹射结构：先把能量存进弹性材料，再一次性释放，换来远超肌肉的瞬时起跳。',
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
    quip: '咬住就不松口，还自带滚筒洗衣机模式！',
    fact: '鳄鱼的咬合力很强，但张开嘴的肌肉相对较弱；捕到大型猎物时会拖进水里翻滚撕扯，俗称「死亡翻滚」。',
    relatedParts: ['beak.croc'],
  },
  {
    id: 'boss_eagle_king',
    name: { zh: '疾风鹰王', en: 'Gale Eagle King' },
    category: 'boss',
    quip: '从天而降的快递，签收方式是爪子！',
    fact: '猛禽视力极佳，能在高空锁定地面小猎物；鹰的初级飞羽末端彼此分开，能像指缝一样让气流通过、减少失速。',
    relatedParts: ['legs.eagle'],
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
    quip: '一根指甲长在鼻子上，还拿来撞墙！',
    fact: '犀牛角由角蛋白构成，成分和人的指甲相同；犀牛皮厚却怕晒，常滚泥浆来降温、防晒并驱赶蚊虫。',
    relatedParts: ['crest.rhino'],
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
    quip: '把整只猛禽塞进鸡壳子，还自称第一界域守门人！',
    fact: '原型是猛禽与家鸡的混合。鸟类羽翼通常分层：外层硬羽挡风塑形、内层绒羽保温——机甲的「铁羽」就是照这个思路做的。',
    relatedParts: ['wings.jetpack', 'crest.radar'],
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
