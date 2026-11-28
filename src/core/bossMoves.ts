/**
 * BOSS 招式数据 + 纯函数状态机（A 负责）
 * ---------------------------------------------------------------
 * 对齐 docs/design-workbench/11_长线章节BOSS与精英招式规则卡.md：
 *   - 4 段周期：idle → telegraph（前摇）→ active（生效）→ recovery（后摇）→ idle；
 *   - active 只在第一 tick 产出一个 hit，其余 tick 只推进状态；
 *   - 招式结束后才进入 CD；phase === 2 时 phase:'both' / phase:2 可用。
 *
 * 纯函数、无 DOM/three/时间/随机源；随机选择只通过调用方传入的种子 RNG。
 * tick 全部是 30Hz 的整数。
 */

export type MoveHitTag = 'GROUND' | 'AIR' | 'BOTH';
export type MoveTell = 'circle' | 'line' | 'self' | 'none';

export interface BossMoveDef {
  id: string;
  name: { zh: string; en: string };
  /** 前摇（30Hz tick）。 */
  telegraphTicks: number;
  activeTicks: number;
  recoveryTicks: number;
  cooldownTicks: number;
  /** × ATK；实际伤害由调用方在 input.atk 里给基准攻击。 */
  damageMul: number;
  hitTag: MoveHitTag;
  /** 给渲染层的预警形状。 */
  tell: MoveTell;
  /** circle 用的命中半径（米）。 */
  radius?: number;
  /** 二阶段才解锁的招式用 2；普通/两阶段都能用的用 'both'。 */
  phase: 1 | 2 | 'both';
  /** 随机权重（正数；用调用方 RNG，不用 Math.random）。 */
  weight: number;

  /* ---- 可选战斗/表现参数（文档里有但基础状态机不强制）---- */
  /** 距离可用范围（米）；不填 = 不限制。 */
  minRange?: number;
  maxRange?: number;
  /** 弹道速度（m/s）。 */
  projectileSpeed?: number;
  /** 击退距离（米）。 */
  knockback?: number;
  /** 该招式后摇期间自身 DEF 临时归 0（铁背巨龟王翻肚皮）。 */
  selfDefZeroInRecovery?: boolean;
  /** 位移距离（米），用于冲锋/翻滚/俯冲。 */
  travelDistance?: number;
  /** 命中后的减速比例（0~1）。 */
  slowRatio?: number;
  /** 减速持续 tick。 */
  slowTicks?: number;
  /** 招式结束时强制落回地面（对空 BOSS 的防软锁窗口）。 */
  forcesLanding?: boolean;
  /** 近战招：BOSS 升空期间不可用。 */
  melee?: boolean;
  /** 仅升空时可用（如鹰王俯冲）。 */
  airborneOnly?: boolean;
  /** 冲锋速度（m/s）。 */
  chargeSpeed?: number;
  /** 无视目标 DEF 的比例（0~1）。 */
  ignoresDefRatio?: number;
  /** 被完美盾反后的自身晕眩 tick。 */
  blockStunTicks?: number;
  /** 命中附加毒（P-058 前文档的 1-5 机制）。 */
  poison?: { dpsRatio: number; ticks: number; maxStacks?: number };
  /** 落地生成持续伤害区域。 */
  createsHazard?: { radius: number; ticks: number; dpsRatio: number };
  /** 多段/多落点（雷柱、三连炮）：count 次，每次间隔 intervalTicks。 */
  multiHit?: { count: number; intervalTicks: number };
  /** 第二段命中（如火箭头槌后的地面震波）。 */
  secondaryHit?: { damageMul: number; hitTag: MoveHitTag; radius?: number };
}

export type BossPhase = 'idle' | 'telegraph' | 'active' | 'recovery' | 'transform';

export interface BossMoveState {
  moveId: string | null;
  phase: BossPhase;
  /** 当前相位已过的 tick。 */
  ticks: number;
  cooldown: Record<string, number>;
  /** 已走完半血变身，之后按 phase 2 过滤招式。 */
  transformed?: boolean;
}

export interface BossTickInput {
  hp: number;
  maxHp: number;
  phase: 1 | 2;
  playerX: number;
  playerY: number;
  onGround: boolean;
  distance: number;
  /** 全局战斗 tick（30Hz）；有 airborneCycle 的 BOSS 用它驱动升空周期。 */
  globalTick?: number;
  /** 种子 RNG，返回 [0,1)。同一序列必须给同一 RNG。 */
  rng: () => number;
  /**
   * 可选：BOSS 基准 ATK，用于 damageMul × ATK。
   * 11 号文档只写了倍率，没在输入里列 atk；不传则伤害为 0。
   */
  atk?: number;
}

export interface BossTickOutput {
  state: BossMoveState;
  event: {
    type: 'telegraph' | 'active' | 'recovery' | 'idle' | 'transform';
    moveId?: string;
    /** 变身事件完成后的阶段（目前为 2）。 */
    phase?: 1 | 2;
  } | null;
  hit: { damage: number; tag: MoveHitTag; radius?: number } | null;
  /** 半血变身期间无敌；伤害结算应直接忽略。 */
  invincible: boolean;
  /** 当前是否处于升空盘旋（由 passive.airborneCycle + globalTick 驱动）。 */
  airborne: boolean;
  /** 本次升空还剩多少 tick；未升空为 0。 */
  airborneTicksLeft: number;
}

/** 生态被动（BOSS 档案的一部分，不参与状态机）。 */
export interface BossPassiveDef {
  id: string;
  name: { zh: string; en: string };
  desc: { zh: string; en: string };
  /** 常驻 DEF 基准（铁背巨龟王 = 12）。 */
  def?: number;
  /** 受击击退距离减少比例（巨蛙王 0.30）。 */
  knockbackResist?: number;
  /** 缩壳期间反弹近战伤害比例（铁背巨龟王 0.25）。 */
  reflectMeleeRatio?: number;
  /** 半血/残血狂暴：低于 hpRatio 时攻速/攻击提升。 */
  enrage?: { hpRatio: number; spdMul: number; atkMul: number };
  /** 制空循环：每隔 intervalTicks 升空 height 米，持续 durationTicks。 */
  airborneCycle?: { intervalTicks: number; height: number; durationTicks: number };
  /** 命中附加毒（每秒 MaxHP 比例，最长 4s，最多 2 层）。 */
  poisonOnHit?: { dpsRatio: number; ticks: number; maxStacks: number };
  /** 完全免疫击退。 */
  immuneKnockback?: boolean;
  /** 完全免疫减速。 */
  immuneSlow?: boolean;
  /** 只免疫小击退（第一卷守门王被动机能）。 */
  immuneSmallKnockback?: boolean;
  /** 机械 BOSS 的周期自动攻击（特斯拉静电环等）。 */
  autoAttack?: { intervalTicks: number; damageMul: number; hitTag: MoveHitTag };
  /** 半血变身：前摇 tick 内无敌，结束后进入 phase 2。 */
  transform?: { hpRatio: number; telegraphTicks: number };
}

export interface BossProfile {
  id: string;
  name: { zh: string; en: string };
  passive: BossPassiveDef;
  moves: readonly BossMoveDef[];
}

const TICK_RATE = 30;

/** 秒 → 30Hz 整数 tick（四舍五入）。 */
export function secondsToTicks(seconds: number): number {
  if (!Number.isFinite(seconds) || seconds <= 0) return 0;
  return Math.max(0, Math.round(seconds * TICK_RATE));
}

/* ==========================================================================
 * 1-1 弹跳暴君 · 巨蛙王
 * ========================================================================== */

export const FROG_KING_PASSIVE: BossPassiveDef = {
  id: 'frog.spring_hindlegs',
  name: { zh: '高弹后肢', en: 'Spring Hind Legs' },
  desc: {
    zh: '移动以小跳为主，受击击退距离减少 30%。',
    en: 'Hops to move; knockback taken is reduced by 30%.',
  },
  knockbackResist: 0.3,
};

export const FROG_KING_MOVES: readonly BossMoveDef[] = [
  {
    id: 'frog.bubble',
    name: { zh: '黏液泡泡弹', en: 'Slime Bubble' },
    // 文档未给常态招前摇，取 0.4s 的吐泡动作；CD / 倍率 / 标签照文档。
    telegraphTicks: secondsToTicks(0.4),
    activeTicks: 1,
    recoveryTicks: secondsToTicks(0.4),
    cooldownTicks: secondsToTicks(2.6),
    damageMul: 0.8,
    hitTag: 'BOTH',
    tell: 'line',
    phase: 'both',
    weight: 3,
    minRange: 2.0,
    maxRange: 8.0,
    projectileSpeed: 5.4,
  },
  {
    id: 'frog.slam',
    name: { zh: '蓄力高跳砸地', en: 'Charged Ground Slam' },
    telegraphTicks: secondsToTicks(0.85),
    activeTicks: 1,
    recoveryTicks: secondsToTicks(1.1),
    cooldownTicks: secondsToTicks(5.2),
    damageMul: 1.35,
    hitTag: 'GROUND',
    tell: 'circle',
    radius: 3.2,
    phase: 'both',
    weight: 2,
    minRange: 0,
    maxRange: 12,
    melee: true,
  },
];

export const FROG_KING_PROFILE: BossProfile = {
  id: 'boss-frog-king',
  name: { zh: '弹跳暴君 · 巨蛙王', en: 'Bouncing Tyrant · Frog King' },
  passive: FROG_KING_PASSIVE,
  moves: FROG_KING_MOVES,
};

/* ==========================================================================
 * 1-2 不动要塞 · 铁背巨龟王
 * ========================================================================== */

export const TURTLE_KING_PASSIVE: BossPassiveDef = {
  id: 'turtle.hard_shell',
  name: { zh: '硬壳反震', en: 'Hard Shell Counter' },
  desc: {
    zh: '正面常态 DEF=12；缩壳期间反弹 25% 近战伤害。',
    en: 'DEF 12 at rest; reflects 25% melee damage while shelled.',
  },
  def: 12,
  reflectMeleeRatio: 0.25,
};

export const TURTLE_KING_MOVES: readonly BossMoveDef[] = [
  {
    id: 'turtle.ram',
    name: { zh: '重壳顶撞', en: 'Shell Ram' },
    telegraphTicks: secondsToTicks(0.45),
    activeTicks: 1,
    // 文档未给顶撞后摇，取标准 0.8s。
    recoveryTicks: secondsToTicks(0.8),
    cooldownTicks: secondsToTicks(2.4),
    damageMul: 1.0,
    hitTag: 'GROUND',
    tell: 'line',
    phase: 'both',
    weight: 3,
    minRange: 0,
    maxRange: 3.5,
    knockback: 1.8,
    melee: true,
  },
  {
    id: 'turtle.roll',
    name: { zh: '缩壳滚轮碾压', en: 'Shell Roll' },
    telegraphTicks: secondsToTicks(0.9),
    activeTicks: secondsToTicks(0.5),
    recoveryTicks: secondsToTicks(1.5),
    cooldownTicks: secondsToTicks(6.0),
    damageMul: 1.45,
    hitTag: 'GROUND',
    tell: 'line',
    phase: 'both',
    weight: 2,
    minRange: 0,
    maxRange: 12,
    selfDefZeroInRecovery: true,
    melee: true,
  },
];

export const TURTLE_KING_PROFILE: BossProfile = {
  id: 'boss-turtle-king',
  name: { zh: '不动要塞 · 铁背巨龟王', en: 'Immovable Fortress · Ironback Turtle King' },
  passive: TURTLE_KING_PASSIVE,
  moves: TURTLE_KING_MOVES,
};

/* ==========================================================================
 * 1-3 断颌霸主 · 沼泽巨鳄王
 * ========================================================================== */

export const CROC_KING_PASSIVE: BossPassiveDef = {
  id: 'croc.blood_low_roar',
  name: { zh: '嗜血低吼', en: 'Bloodlust Roar' },
  desc: {
    zh: '血量低于 40% 时，移速与攻击速度提升 15%。',
    en: 'Below 40% HP, movement and attack speed rise by 15%.',
  },
  enrage: { hpRatio: 0.4, spdMul: 1.15, atkMul: 1.15 },
};

export const CROC_KING_MOVES: readonly BossMoveDef[] = [
  {
    id: 'croc.tail',
    name: { zh: '沼泽甩尾', en: 'Swamp Tail Sweep' },
    // 文档只给“贴身转身横扫”，未给前摇；取 0.35s 的转身动作。
    telegraphTicks: secondsToTicks(0.35),
    activeTicks: 1,
    // 文档未给后摇；取 0.7s。
    recoveryTicks: secondsToTicks(0.7),
    cooldownTicks: secondsToTicks(2.5),
    damageMul: 1.0,
    hitTag: 'GROUND',
    tell: 'circle',
    radius: 2.2,
    phase: 'both',
    weight: 3,
    minRange: 0,
    maxRange: 2.2,
    knockback: 2.2,
    melee: true,
  },
  {
    id: 'croc.deathroll',
    name: { zh: '死亡翻滚突袭', en: 'Death Roll' },
    telegraphTicks: secondsToTicks(0.8),
    // 文档未给生效帧长；取 0.4s 的突进咬合。
    activeTicks: secondsToTicks(0.4),
    recoveryTicks: secondsToTicks(1.2),
    cooldownTicks: secondsToTicks(5.5),
    damageMul: 1.65,
    hitTag: 'GROUND',
    tell: 'line',
    phase: 'both',
    weight: 2,
    minRange: 0,
    maxRange: 5.0,
    travelDistance: 4.5,
    slowRatio: 0.3,
    slowTicks: secondsToTicks(2.0),
    melee: true,
  },
];

export const CROC_KING_PROFILE: BossProfile = {
  id: 'boss-croc-king',
  name: { zh: '断颌霸主 · 沼泽巨鳄王', en: 'Jawbreaker · Swamp Croc King' },
  passive: CROC_KING_PASSIVE,
  moves: CROC_KING_MOVES,
};

/* ==========================================================================
 * 1-4 苍穹裁决者 · 疾风鹰王
 * ========================================================================== */

export const EAGLE_KING_PASSIVE: BossPassiveDef = {
  id: 'eagle.sky_patrol',
  name: { zh: '制空盘旋', en: 'Sky Patrol' },
  desc: {
    zh: '每 6.0s 升空至 y=2.3m 盘旋 3.5s；仅对空攻击或空中跳砍可命中。',
    en: 'Every 6s climbs to y=2.3 and circles for 3.5s; only anti-air hits land.',
  },
  airborneCycle: {
    intervalTicks: secondsToTicks(6.0),
    height: 2.3,
    durationTicks: secondsToTicks(3.5),
  },
};

export const EAGLE_KING_MOVES: readonly BossMoveDef[] = [
  {
    id: 'eagle.feather',
    name: { zh: '高空羽刃', en: 'Sky Feathers' },
    // 文档未给常态招前摇；取 0.3s 的展翼动作。
    telegraphTicks: secondsToTicks(0.3),
    activeTicks: 1,
    // 文档未给后摇；取 0.4s。
    recoveryTicks: secondsToTicks(0.4),
    cooldownTicks: secondsToTicks(2.2),
    damageMul: 0.65,
    hitTag: 'BOTH',
    tell: 'line',
    phase: 'both',
    weight: 3,
    minRange: 2.0,
    maxRange: 12.0,
  },
  {
    id: 'eagle.dive',
    name: { zh: '苍穹俯冲抓击', en: 'Skyfall Dive' },
    telegraphTicks: secondsToTicks(0.8),
    // 文档未给俯冲生效帧长；取 0.4s。
    activeTicks: secondsToTicks(0.4),
    recoveryTicks: secondsToTicks(1.6),
    cooldownTicks: secondsToTicks(5.8),
    damageMul: 1.4,
    hitTag: 'BOTH',
    tell: 'circle',
    phase: 'both',
    weight: 2,
    minRange: 0,
    maxRange: 14,
    forcesLanding: true,
    airborneOnly: true,
  },
];

export const EAGLE_KING_PROFILE: BossProfile = {
  id: 'boss-eagle-king',
  name: { zh: '苍穹裁决者 · 疾风鹰王', en: 'Sky Arbiter · Gale Eagle King' },
  passive: EAGLE_KING_PASSIVE,
  moves: EAGLE_KING_MOVES,
};

/* ==========================================================================
 * 1-5 剧毒冥王 · 幽光巨蝎
 * ========================================================================== */

export const SCORPION_KING_PASSIVE: BossPassiveDef = {
  id: 'scorpion.venom_glow',
  name: { zh: '幽冥荧光毒', en: 'Ghostlight Venom' },
  desc: {
    zh: '所有命中附加 4 秒中毒（每秒 2.5% MaxHP 真伤，最多 2 层）。',
    en: 'All hits poison for 4s (2.5% MaxHP/s, max 2 stacks).',
  },
  poisonOnHit: { dpsRatio: 0.025, ticks: secondsToTicks(4.0), maxStacks: 2 },
};

export const SCORPION_KING_MOVES: readonly BossMoveDef[] = [
  {
    id: 'scorpion.pincer',
    name: { zh: '双钳夹毒刺', en: 'Venom Pincer' },
    // 文档未给前摇/后摇；取 0.35s / 0.7s 默认。
    telegraphTicks: secondsToTicks(0.35),
    activeTicks: 1,
    recoveryTicks: secondsToTicks(0.7),
    cooldownTicks: secondsToTicks(2.2),
    damageMul: 0.9,
    hitTag: 'GROUND',
    tell: 'circle',
    radius: 1.8,
    phase: 'both',
    weight: 3,
    minRange: 0,
    maxRange: 2.0,
    melee: true,
  },
  {
    id: 'scorpion.tail',
    name: { zh: '荧光致盲 + 弧尾重砸', en: 'Glowblind Tail Slam' },
    telegraphTicks: secondsToTicks(0.85),
    // 文档未给生效帧长；取 0.4s。
    activeTicks: secondsToTicks(0.4),
    recoveryTicks: secondsToTicks(1.0),
    cooldownTicks: secondsToTicks(6.0),
    damageMul: 1.35,
    hitTag: 'BOTH',
    tell: 'circle',
    radius: 2.5,
    phase: 'both',
    weight: 2,
    minRange: 0,
    maxRange: 4.0,
    createsHazard: { radius: 2.5, ticks: secondsToTicks(4.0), dpsRatio: 0.025 },
  },
];

export const SCORPION_KING_PROFILE: BossProfile = {
  id: 'boss-scorpion-king',
  name: { zh: '剧毒冥王 · 幽光巨蝎', en: 'Venom Lord · Ghostlight Scorpion' },
  passive: SCORPION_KING_PASSIVE,
  moves: SCORPION_KING_MOVES,
};

/* ==========================================================================
 * 1-6 破城重坦 · 裂地犀牛王
 * ========================================================================== */

export const RHINO_KING_PASSIVE: BossPassiveDef = {
  id: 'rhino.mountain_body',
  name: { zh: '泰山之躯', en: 'Mountain Body' },
  desc: {
    zh: '完全免疫击退与减速。',
    en: 'Immune to knockback and slows.',
  },
  immuneKnockback: true,
  immuneSlow: true,
};

export const RHINO_KING_MOVES: readonly BossMoveDef[] = [
  {
    id: 'rhino.stomp',
    name: { zh: '震地践踏', en: 'Earthshaker Stomp' },
    // 文档未给前摇/后摇；取 0.35s / 0.8s 默认。
    telegraphTicks: secondsToTicks(0.35),
    activeTicks: 1,
    recoveryTicks: secondsToTicks(0.8),
    cooldownTicks: secondsToTicks(2.6),
    damageMul: 1.05,
    hitTag: 'GROUND',
    tell: 'circle',
    radius: 2.8,
    phase: 'both',
    weight: 3,
    minRange: 0,
    maxRange: 2.8,
    melee: true,
  },
  {
    id: 'rhino.charge',
    name: { zh: '裂地全图冲锋', en: 'Rift Charge' },
    telegraphTicks: secondsToTicks(0.95),
    // 文档未给生效帧长；取 0.4s。
    activeTicks: secondsToTicks(0.4),
    recoveryTicks: secondsToTicks(1.3),
    cooldownTicks: secondsToTicks(6.2),
    damageMul: 1.6,
    hitTag: 'GROUND',
    tell: 'line',
    phase: 'both',
    weight: 2,
    minRange: 0,
    maxRange: 14,
    travelDistance: 12,
    chargeSpeed: 11.5,
    knockback: 3.5,
    ignoresDefRatio: 0.5,
    blockStunTicks: secondsToTicks(1.8),
    melee: true,
  },
];

export const RHINO_KING_PROFILE: BossProfile = {
  id: 'boss-rhino-king',
  name: { zh: '破城重坦 · 裂地犀牛王', en: 'Siegebreaker · Rift Rhino King' },
  passive: RHINO_KING_PASSIVE,
  moves: RHINO_KING_MOVES,
};

/* ==========================================================================
 * 1-7 高压疯魔 · 特斯拉机甲鸡
 * ========================================================================== */

export const TESLA_KING_PASSIVE: BossPassiveDef = {
  id: 'tesla.overload_static',
  name: { zh: '过载静电环', en: 'Overload Static Ring' },
  desc: {
    zh: '每 6.5s 自动劈出一道追踪小电弧（0.55× ATK，BOTH，可被举盾减伤）。',
    en: 'Every 6.5s fires a tracking arc (0.55× ATK, BOTH, shield reduces it).',
  },
  autoAttack: { intervalTicks: secondsToTicks(6.5), damageMul: 0.55, hitTag: 'BOTH' },
};

export const TESLA_KING_MOVES: readonly BossMoveDef[] = [
  {
    id: 'tesla.saw',
    name: { zh: '喷气电锯滑斩', en: 'Jet Saw Slide' },
    // 文档未给前摇/后摇；取 0.35s / 0.7s 默认。
    telegraphTicks: secondsToTicks(0.35),
    activeTicks: 1,
    recoveryTicks: secondsToTicks(0.7),
    cooldownTicks: secondsToTicks(2.8),
    damageMul: 1.1,
    hitTag: 'GROUND',
    tell: 'line',
    phase: 'both',
    weight: 3,
    minRange: 0,
    maxRange: 3.5,
    travelDistance: 3.5,
    ignoresDefRatio: 0.5,
    melee: true,
  },
  {
    id: 'tesla.rail',
    name: { zh: '高压雷柱轰炸', en: 'High-Voltage Rail Barrage' },
    telegraphTicks: secondsToTicks(0.9),
    // 文档未给生效帧长；取 0.4s。
    activeTicks: secondsToTicks(0.4),
    recoveryTicks: secondsToTicks(1.4),
    cooldownTicks: secondsToTicks(6.5),
    damageMul: 1.3,
    hitTag: 'BOTH',
    tell: 'circle',
    radius: 2.5,
    phase: 'both',
    weight: 2,
    minRange: 0,
    maxRange: 12,
    multiHit: { count: 3, intervalTicks: secondsToTicks(0.4) },
  },
];

export const TESLA_KING_PROFILE: BossProfile = {
  id: 'boss-tesla-king',
  name: { zh: '高压疯魔 · 特斯拉机甲鸡', en: 'Overload Madman · Tesla Mech Chicken' },
  passive: TESLA_KING_PASSIVE,
  moves: TESLA_KING_MOVES,
};

/* ==========================================================================
 * 1-8 第一界域代行者 · 苍穹铁羽暴君鸡（两阶段守门王）
 * ========================================================================== */

export const OVERLORD_PASSIVE: BossPassiveDef = {
  id: 'overlord.mech_feather_mix',
  name: { zh: '机械羽翼混装', en: 'Mech-Feather Hybrid' },
  desc: {
    zh: '免受单一小击退打断；半血触发 1.2s 过载变身（无敌前摇）后进入二阶段。',
    en: 'Ignores small knockback; at 50% HP enters a 1.2s invincible overload transform.',
  },
  immuneSmallKnockback: true,
  transform: { hpRatio: 0.5, telegraphTicks: secondsToTicks(1.2) },
};

export const OVERLORD_PHASE1_MOVES: readonly BossMoveDef[] = [
  {
    id: 'overlord.cannon',
    name: { zh: '迷你钢炮三连射', en: 'Mini Cannon Triple Shot' },
    // 文档未给前摇/后摇；取 0.4s / 0.5s 默认。
    telegraphTicks: secondsToTicks(0.4),
    activeTicks: 1,
    recoveryTicks: secondsToTicks(0.5),
    cooldownTicks: secondsToTicks(3.0),
    damageMul: 0.7,
    hitTag: 'BOTH',
    tell: 'line',
    phase: 1,
    weight: 3,
    minRange: 2,
    maxRange: 12,
    multiHit: { count: 3, intervalTicks: secondsToTicks(0.3) },
  },
  {
    id: 'overlord.orbital',
    name: { zh: '轨道轰炸 + 降落散热', en: 'Orbital Bombardment' },
    telegraphTicks: secondsToTicks(0.85),
    // 文档未给伤害倍率；取 1.5× 的默认高爆弹。
    activeTicks: 1,
    recoveryTicks: secondsToTicks(1.5),
    // 文档未给 CD；取 6.0s。
    cooldownTicks: secondsToTicks(6.0),
    damageMul: 1.5,
    hitTag: 'BOTH',
    tell: 'circle',
    radius: 3.0,
    phase: 1,
    weight: 2,
    minRange: 0,
    maxRange: 16,
    forcesLanding: true,
  },
];

export const OVERLORD_PHASE2_MOVES: readonly BossMoveDef[] = [
  {
    id: 'overlord.saw',
    name: { zh: '喷气锯斩连击', en: 'Jet Saw Combo' },
    // 文档未给前摇/后摇；取 0.35s / 0.5s 默认。
    telegraphTicks: secondsToTicks(0.35),
    activeTicks: 1,
    recoveryTicks: secondsToTicks(0.5),
    cooldownTicks: secondsToTicks(2.1),
    damageMul: 1.05,
    hitTag: 'GROUND',
    tell: 'line',
    phase: 2,
    weight: 3,
    minRange: 0,
    maxRange: 3.2,
    melee: true,
  },
  {
    id: 'overlord.rocket',
    name: { zh: '苍穹火箭头槌', en: 'Sky Rocket Headbutt' },
    telegraphTicks: secondsToTicks(0.85),
    // 文档未给生效帧长；取 0.4s。
    activeTicks: secondsToTicks(0.4),
    recoveryTicks: secondsToTicks(1.5),
    cooldownTicks: secondsToTicks(6.0),
    damageMul: 1.75,
    hitTag: 'BOTH',
    tell: 'circle',
    radius: 3.8,
    phase: 2,
    weight: 2,
    minRange: 0,
    maxRange: 16,
    secondaryHit: { damageMul: 1.1, hitTag: 'GROUND', radius: 3.8 },
    forcesLanding: true,
  },
];

export const OVERLORD_MOVES: readonly BossMoveDef[] = [
  ...OVERLORD_PHASE1_MOVES,
  ...OVERLORD_PHASE2_MOVES,
];

export const OVERLORD_PROFILE: BossProfile = {
  id: 'boss-overlord-chicken',
  name: {
    zh: '第一界域代行者 · 苍穹铁羽暴君鸡',
    en: 'First Domain Envoy · Sky-Iron Overlord Chicken',
  },
  passive: OVERLORD_PASSIVE,
  moves: OVERLORD_MOVES,
};

export const BOSS_PROFILES: readonly BossProfile[] = [
  FROG_KING_PROFILE,
  TURTLE_KING_PROFILE,
  CROC_KING_PROFILE,
  EAGLE_KING_PROFILE,
  SCORPION_KING_PROFILE,
  RHINO_KING_PROFILE,
  TESLA_KING_PROFILE,
  OVERLORD_PROFILE,
];

export const BOSS_PROFILE_BY_ID: Readonly<Record<string, BossProfile>> = BOSS_PROFILES.reduce(
  (acc, profile) => {
    acc[profile.id] = profile;
    return acc;
  },
  {} as Record<string, BossProfile>,
);

/* ==========================================================================
 * 安全读取
 * ========================================================================== */

function finite(value: unknown, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

function nonNegativeInt(value: unknown, fallback = 0): number {
  return Math.max(0, Math.round(finite(value, fallback)));
}

function bool(value: unknown, fallback: boolean): boolean {
  return typeof value === 'boolean' ? value : fallback;
}

function isPhase(value: unknown): value is BossPhase {
  return (
    value === 'idle' ||
    value === 'telegraph' ||
    value === 'active' ||
    value === 'recovery' ||
    value === 'transform'
  );
}

function normalizeMove(value: unknown): BossMoveDef | null {
  if (typeof value !== 'object' || value === null) return null;
  const m = value as Record<string, unknown>;
  if (typeof m.id !== 'string' || m.id.length === 0) return null;

  const nameObj =
    typeof m.name === 'object' && m.name !== null ? (m.name as Record<string, unknown>) : {};
  const hitTag: MoveHitTag =
    m.hitTag === 'GROUND' || m.hitTag === 'AIR' || m.hitTag === 'BOTH' ? m.hitTag : 'BOTH';
  const tell: MoveTell =
    m.tell === 'circle' || m.tell === 'line' || m.tell === 'self' || m.tell === 'none'
      ? m.tell
      : 'none';
  const phase: 1 | 2 | 'both' = m.phase === 1 || m.phase === 2 ? m.phase : 'both';

  const move: BossMoveDef = {
    id: m.id,
    name: {
      zh: typeof nameObj.zh === 'string' ? nameObj.zh : m.id,
      en: typeof nameObj.en === 'string' ? nameObj.en : m.id,
    },
    telegraphTicks: nonNegativeInt(m.telegraphTicks),
    activeTicks: Math.max(1, nonNegativeInt(m.activeTicks, 1)),
    recoveryTicks: nonNegativeInt(m.recoveryTicks),
    cooldownTicks: nonNegativeInt(m.cooldownTicks),
    damageMul: Math.max(0, finite(m.damageMul, 0)),
    hitTag,
    tell,
    phase,
    weight: Math.max(0, finite(m.weight, 1)),
  };

  const radius = finite(m.radius, Number.NaN);
  if (Number.isFinite(radius) && radius >= 0) move.radius = radius;
  const minRange = finite(m.minRange, Number.NaN);
  if (Number.isFinite(minRange)) move.minRange = minRange;
  const maxRange = finite(m.maxRange, Number.NaN);
  if (Number.isFinite(maxRange)) move.maxRange = maxRange;
  const projectileSpeed = finite(m.projectileSpeed, Number.NaN);
  if (Number.isFinite(projectileSpeed)) move.projectileSpeed = projectileSpeed;
  const knockback = finite(m.knockback, Number.NaN);
  if (Number.isFinite(knockback)) move.knockback = knockback;
  if (m.selfDefZeroInRecovery === true) move.selfDefZeroInRecovery = true;
  const travelDistance = finite(m.travelDistance, Number.NaN);
  if (Number.isFinite(travelDistance)) move.travelDistance = travelDistance;
  const slowRatio = finite(m.slowRatio, Number.NaN);
  if (Number.isFinite(slowRatio)) move.slowRatio = slowRatio;
  const slowTicks = finite(m.slowTicks, Number.NaN);
  if (Number.isFinite(slowTicks)) move.slowTicks = slowTicks;
  if (m.forcesLanding === true) move.forcesLanding = true;
  if (m.melee === true) move.melee = true;
  if (typeof m.multiHit === 'object' && m.multiHit !== null) {
    const multi = m.multiHit as Record<string, unknown>;
    const count = finite(multi.count, Number.NaN);
    const intervalTicks = finite(multi.intervalTicks, Number.NaN);
    if (Number.isFinite(count) && Number.isFinite(intervalTicks) && count >= 1) {
      move.multiHit = {
        count: Math.max(1, Math.round(count)),
        intervalTicks: Math.max(0, Math.round(intervalTicks)),
      };
    }
  }
  if (typeof m.secondaryHit === 'object' && m.secondaryHit !== null) {
    const second = m.secondaryHit as Record<string, unknown>;
    const damageMul = finite(second.damageMul, Number.NaN);
    const hitTag =
      second.hitTag === 'GROUND' || second.hitTag === 'AIR' || second.hitTag === 'BOTH'
        ? second.hitTag
        : null;
    const radius = finite(second.radius, Number.NaN);
    if (Number.isFinite(damageMul) && hitTag) {
      move.secondaryHit = {
        damageMul,
        hitTag,
        ...(Number.isFinite(radius) ? { radius: Math.max(0, radius) } : {}),
      };
    }
  }
  if (m.airborneOnly === true) move.airborneOnly = true;
  const chargeSpeed = finite(m.chargeSpeed, Number.NaN);
  if (Number.isFinite(chargeSpeed)) move.chargeSpeed = chargeSpeed;
  const ignoresDefRatio = finite(m.ignoresDefRatio, Number.NaN);
  if (Number.isFinite(ignoresDefRatio)) move.ignoresDefRatio = ignoresDefRatio;
  const blockStunTicks = finite(m.blockStunTicks, Number.NaN);
  if (Number.isFinite(blockStunTicks)) move.blockStunTicks = blockStunTicks;
  if (typeof m.poison === 'object' && m.poison !== null) {
    const poison = m.poison as Record<string, unknown>;
    const dpsRatio = finite(poison.dpsRatio, Number.NaN);
    const ticks = finite(poison.ticks, Number.NaN);
    if (Number.isFinite(dpsRatio) && Number.isFinite(ticks)) {
      move.poison = {
        dpsRatio,
        ticks: Math.max(0, Math.round(ticks)),
        ...(Number.isFinite(finite(poison.maxStacks, Number.NaN))
          ? { maxStacks: Math.max(1, Math.round(finite(poison.maxStacks, 1))) }
          : {}),
      };
    }
  }
  if (typeof m.createsHazard === 'object' && m.createsHazard !== null) {
    const zone = m.createsHazard as Record<string, unknown>;
    const radius = finite(zone.radius, Number.NaN);
    const ticks = finite(zone.ticks, Number.NaN);
    const dpsRatio = finite(zone.dpsRatio, Number.NaN);
    if (Number.isFinite(radius) && Number.isFinite(ticks) && Number.isFinite(dpsRatio)) {
      move.createsHazard = {
        radius: Math.max(0, radius),
        ticks: Math.max(0, Math.round(ticks)),
        dpsRatio,
      };
    }
  }

  return move;
}

function readMoves(value: unknown): BossMoveDef[] {
  if (!Array.isArray(value)) return [];
  const out: BossMoveDef[] = [];
  for (const entry of value) {
    const move = normalizeMove(entry);
    if (move) out.push(move);
  }
  return out;
}

function readCooldowns(value: unknown): Record<string, number> {
  if (typeof value !== 'object' || value === null) return {};
  const out: Record<string, number> = {};
  for (const [key, raw] of Object.entries(value as Record<string, unknown>)) {
    out[key] = Math.max(0, Math.floor(finite(raw, 0)));
  }
  return out;
}

function stepCooldowns(value: unknown): Record<string, number> {
  const cd = readCooldowns(value);
  for (const key of Object.keys(cd)) {
    cd[key] = Math.max(0, cd[key] - 1);
  }
  return cd;
}

function validRng(value: unknown): () => number {
  if (typeof value !== 'function') return () => 0.5;
  return value as () => number;
}

/** 只允许 phase 1 招式或 both；phase 2 时 2/both。 */
function phaseAllowed(move: BossMoveDef, bossPhase: 1 | 2): boolean {
  return move.phase === 'both' || move.phase === bossPhase;
}

function inRange(move: BossMoveDef, distance: number): boolean {
  if (move.minRange !== undefined && distance < move.minRange) return false;
  if (move.maxRange !== undefined && distance > move.maxRange) return false;
  return true;
}

interface WeightedPick {
  move: BossMoveDef;
  index: number;
}

function pickWeighted(
  candidates: readonly WeightedPick[],
  rngValue: number,
): BossMoveDef | null {
  if (candidates.length === 0) return null;
  let total = 0;
  for (const c of candidates) total += c.move.weight;
  if (!(total > 0)) return null;

  const roll = Math.min(Math.max(rngValue, 0), 0.999999999) * total;
  let acc = 0;
  for (const c of candidates) {
    acc += c.move.weight;
    if (roll < acc) return c.move;
  }
  return candidates[candidates.length - 1].move;
}

function hitOf(
  move: BossMoveDef,
  input: BossTickInput,
  atk: number,
  onGround: boolean,
  playerY: number,
  distance: number,
): BossTickOutput['hit'] {
  const targetIsAir = !onGround || playerY > 0.65;
  if (move.hitTag === 'GROUND' && targetIsAir) return null;
  if (move.hitTag === 'AIR' && !targetIsAir) return null;
  if (move.radius !== undefined && distance > move.radius) return null;

  const damage = Math.max(0, Math.round(move.damageMul * atk));
  const hit: { damage: number; tag: MoveHitTag; radius?: number } = {
    damage,
    tag: move.hitTag,
  };
  if (move.radius !== undefined) hit.radius = move.radius;
  return hit;
}

/* ==========================================================================
 * 状态机
 * ========================================================================== */

/**
 * 纯函数：推进一步 BOSS 招式状态机。
 * 同输入（含 RNG 序列）必同输出；任何字段缺失都按默认值处理，绝不出异常。
 */
export function stepBossMove(
  state: BossMoveState,
  input: BossTickInput,
  moveSet: readonly BossMoveDef[],
  passive?: BossPassiveDef,
): BossTickOutput {
  const s = (typeof state === 'object' && state !== null ? state : {}) as Partial<BossMoveState>;
  const inp = (typeof input === 'object' && input !== null ? input : {}) as Partial<BossTickInput>;

  const moves = readMoves(moveSet);
  const cooldown = stepCooldowns(s.cooldown);

  const rawPhase = isPhase(s.phase) ? s.phase : 'idle';
  const ticks = nonNegativeInt(s.ticks);
  const rawMoveId = typeof s.moveId === 'string' ? s.moveId : null;
  const current = rawMoveId ? moves.find((move) => move.id === rawMoveId) ?? null : null;

  const bossPhase: 1 | 2 = inp.phase === 2 ? 2 : 1;
  const distance = Math.max(0, finite(inp.distance, 0));
  const atk = Math.max(0, finite(inp.atk, 0));
  const onGround = bool(inp.onGround, true);
  const playerY = finite(inp.playerY, onGround ? 0 : 1.5);
  const rngValue = (() => {
    try {
      const raw = validRng(inp.rng)();
      return Number.isFinite(raw) ? raw : 0.5;
    } catch {
      return 0.5;
    }
  })();

  const idleState = (): BossMoveState => ({
    moveId: null,
    phase: 'idle',
    ticks: 0,
    cooldown,
  });

  // 制空循环：passive.airborneCycle + globalTick 驱动（每 6s 升空 3.5s）。
  const cycle = passive?.airborneCycle;
  const globalTick = Math.max(0, Math.round(finite(inp.globalTick, 0)));
  let airborne = false;
  let airborneTicksLeft = 0;
  if (cycle && cycle.intervalTicks > 0 && cycle.durationTicks > 0) {
    const at = globalTick % Math.max(1, Math.round(cycle.intervalTicks));
    const duration = Math.max(0, Math.round(cycle.durationTicks));
    if (at < duration) {
      airborne = true;
      airborneTicksLeft = duration - at;
    }
  }

  let transformed = s.transformed === true;
  const out = (
    nextState: BossMoveState,
    event: BossTickOutput['event'],
    hit: BossTickOutput['hit'],
  ): BossTickOutput => ({
    state: { ...nextState, ...(transformed ? { transformed: true } : {}) },
    event,
    hit,
    airborne,
    airborneTicksLeft,
    invincible: nextState.phase === 'transform',
  });

  // ---- 半血变身：无敌前摇 → phase 2；事件只发一次 ----
  const transformCfg = passive?.transform;
  const maxHp = Math.max(1, finite(inp.maxHp, 1));
  const hpRatioNow = Math.min(1, Math.max(0, finite(inp.hp, maxHp) / maxHp));
  const shouldStartTransform =
    transformCfg !== undefined &&
    !transformed &&
    rawPhase !== 'transform' &&
    bossPhase === 1 &&
    hpRatioNow <= transformCfg.hpRatio;

  if (rawPhase === 'transform' || shouldStartTransform) {
    const duration = Math.max(0, Math.round(transformCfg?.telegraphTicks ?? 0));
    if (rawPhase === 'transform') {
      const nextTicks = ticks + 1;
      if (nextTicks >= duration) {
        transformed = true;
        return out(idleState(), { type: 'idle' }, null);
      }
      return out(
        { moveId: null, phase: 'transform', ticks: nextTicks, cooldown },
        null,
        null,
      );
    }
    return out(
      { moveId: null, phase: 'transform', ticks: 0, cooldown },
      { type: 'transform', phase: 2 },
      null,
    );
  }

  const effectivePhase: 1 | 2 = transformed ? 2 : bossPhase;

  // 数据损坏 / 招式被移出集合：安全回到 idle。
  if (rawPhase !== 'idle' && !current) {
    return out(idleState(), { type: 'idle' }, null);
  }

  // ---- idle：选招 ----
  if (rawPhase === 'idle' || !current) {
    const candidates: WeightedPick[] = [];
    moves.forEach((move, index) => {
      if (!phaseAllowed(move, effectivePhase)) return;
      if ((cooldown[move.id] ?? 0) > 0) return;
      if (!inRange(move, distance)) return;
      if (!(move.weight > 0)) return;
      // 升空：只允许非近战招与 airborneOnly 俯冲；地面：不允许 airborneOnly。
      if (airborne) {
        if (move.melee === true) return;
      } else if (move.airborneOnly === true) {
        return;
      }
      candidates.push({ move, index });
    });

    const picked = pickWeighted(candidates, rngValue);
    if (!picked) {
      return out({ ...idleState(), ticks: ticks + 1 }, { type: 'idle' }, null);
    }

    return out(
      {
        moveId: picked.id,
        phase: 'telegraph',
        ticks: 0,
        cooldown,
      },
      { type: 'telegraph', moveId: picked.id },
      null,
    );
  }

  const move = current;

  // ---- telegraph：走完进入 active ----
  if (rawPhase === 'telegraph') {
    const nextTicks = ticks + 1;
    if (nextTicks >= Math.max(0, move.telegraphTicks)) {
      return out(
        {
          moveId: move.id,
          phase: 'active',
          ticks: 0,
          cooldown,
        },
        { type: 'active', moveId: move.id },
        // 只在进入 active 的第一 tick 产出一次 hit。
        hitOf(move, inp as BossTickInput, atk, onGround, playerY, distance),
      );
    }
    return out(
      { moveId: move.id, phase: 'telegraph', ticks: nextTicks, cooldown },
      null,
      null,
    );
  }

  // ---- active：走完进入 recovery（后续 active tick 不再命中）----
  if (rawPhase === 'active') {
    const nextTicks = ticks + 1;
    if (nextTicks >= Math.max(1, move.activeTicks)) {
      return out(
        {
          moveId: move.id,
          phase: 'recovery',
          ticks: 0,
          cooldown,
        },
        { type: 'recovery', moveId: move.id },
        null,
      );
    }
    return out(
      { moveId: move.id, phase: 'active', ticks: nextTicks, cooldown },
      null,
      null,
    );
  }

  // ---- recovery：走完回到 idle，招式进入 CD ----
  const nextTicks = ticks + 1;
  if (nextTicks >= Math.max(0, move.recoveryTicks)) {
    const nextCooldown: Record<string, number> = {
      ...cooldown,
      [move.id]: Math.max(0, move.cooldownTicks),
    };
    return out(
      {
        moveId: null,
        phase: 'idle',
        ticks: 0,
        cooldown: nextCooldown,
      },
      { type: 'idle', moveId: move.id },
      null,
    );
  }
  return out(
    { moveId: move.id, phase: 'recovery', ticks: nextTicks, cooldown },
    null,
    null,
  );
}
