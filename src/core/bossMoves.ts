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
}

export type BossPhase = 'idle' | 'telegraph' | 'active' | 'recovery';

export interface BossMoveState {
  moveId: string | null;
  phase: BossPhase;
  /** 当前相位已过的 tick。 */
  ticks: number;
  cooldown: Record<string, number>;
}

export interface BossTickInput {
  hp: number;
  maxHp: number;
  phase: 1 | 2;
  playerX: number;
  playerY: number;
  onGround: boolean;
  distance: number;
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
  event: { type: 'telegraph' | 'active' | 'recovery' | 'idle'; moveId?: string } | null;
  hit: { damage: number; tag: MoveHitTag; radius?: number } | null;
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
  },
];

export const TURTLE_KING_PROFILE: BossProfile = {
  id: 'boss-turtle-king',
  name: { zh: '不动要塞 · 铁背巨龟王', en: 'Immovable Fortress · Ironback Turtle King' },
  passive: TURTLE_KING_PASSIVE,
  moves: TURTLE_KING_MOVES,
};

export const BOSS_PROFILES: readonly BossProfile[] = [FROG_KING_PROFILE, TURTLE_KING_PROFILE];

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
  return value === 'idle' || value === 'telegraph' || value === 'active' || value === 'recovery';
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

  // 数据损坏 / 招式被移出集合：安全回到 idle。
  if (rawPhase !== 'idle' && !current) {
    return {
      state: idleState(),
      event: { type: 'idle' },
      hit: null,
    };
  }

  // ---- idle：选招 ----
  if (rawPhase === 'idle' || !current) {
    const candidates: WeightedPick[] = [];
    moves.forEach((move, index) => {
      if (!phaseAllowed(move, bossPhase)) return;
      if ((cooldown[move.id] ?? 0) > 0) return;
      if (!inRange(move, distance)) return;
      if (!(move.weight > 0)) return;
      candidates.push({ move, index });
    });

    const picked = pickWeighted(candidates, rngValue);
    if (!picked) {
      return {
        state: { ...idleState(), ticks: ticks + 1 },
        event: { type: 'idle' },
        hit: null,
      };
    }

    return {
      state: {
        moveId: picked.id,
        phase: 'telegraph',
        ticks: 0,
        cooldown,
      },
      event: { type: 'telegraph', moveId: picked.id },
      hit: null,
    };
  }

  const move = current;

  // ---- telegraph：走完进入 active ----
  if (rawPhase === 'telegraph') {
    const nextTicks = ticks + 1;
    if (nextTicks >= Math.max(0, move.telegraphTicks)) {
      return {
        state: {
          moveId: move.id,
          phase: 'active',
          ticks: 0,
          cooldown,
        },
        event: { type: 'active', moveId: move.id },
        // 只在进入 active 的第一 tick 产出一次 hit。
        hit: hitOf(move, inp as BossTickInput, atk, onGround, playerY, distance),
      };
    }
    return {
      state: { moveId: move.id, phase: 'telegraph', ticks: nextTicks, cooldown },
      event: null,
      hit: null,
    };
  }

  // ---- active：走完进入 recovery（后续 active tick 不再命中）----
  if (rawPhase === 'active') {
    const nextTicks = ticks + 1;
    if (nextTicks >= Math.max(1, move.activeTicks)) {
      return {
        state: {
          moveId: move.id,
          phase: 'recovery',
          ticks: 0,
          cooldown,
        },
        event: { type: 'recovery', moveId: move.id },
        hit: null,
      };
    }
    return {
      state: { moveId: move.id, phase: 'active', ticks: nextTicks, cooldown },
      event: null,
      hit: null,
    };
  }

  // ---- recovery：走完回到 idle，招式进入 CD ----
  const nextTicks = ticks + 1;
  if (nextTicks >= Math.max(0, move.recoveryTicks)) {
    const nextCooldown: Record<string, number> = {
      ...cooldown,
      [move.id]: Math.max(0, move.cooldownTicks),
    };
    return {
      state: {
        moveId: null,
        phase: 'idle',
        ticks: 0,
        cooldown: nextCooldown,
      },
      event: { type: 'idle', moveId: move.id },
      hit: null,
    };
  }
  return {
    state: { moveId: move.id, phase: 'recovery', ticks: nextTicks, cooldown },
    event: null,
    hit: null,
  };
}
