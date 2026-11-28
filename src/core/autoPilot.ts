/**
 * 自动行为引擎（A 负责）
 * ---------------------------------------------------------------
 * 纯函数：PilotState → PilotInput，无 DOM / three / 时间 / 随机。
 * 同一输入永远同一输出；字段缺失或运行期类型不对时按默认值处理，绝不抛异常。
 *
 * 决策优先级（同一 tick 最多一个主动作，movement 除外）：
 *   defend > jump > special > attack
 * 主动作受各自冷却约束；冷却未好时对应位为 false。
 */

export interface PilotEnemy {
  x: number;
  y: number;
  hp: number;
  airborne: boolean;
  alive: boolean;
  /** 起手预警：看到就防御。 */
  telegraph?: boolean;
}

export interface PilotState {
  x: number;
  y: number;
  vx: number;
  onGround: boolean;
  hp: number;
  maxHp: number;
  goalX: number;
  attackRange: number;
  defendRange: number;
  enemies: readonly PilotEnemy[];
  hazard: { x: number; kind: 'gap' | 'hurdle' } | null;
  /** 剩余冷却秒；<= 0 表示可用。 */
  cooldown: { attack: number; special: number; defend: number };
  tick: number;
}

export interface PilotInput {
  right: boolean;
  left: boolean;
  jump: boolean;
  attack: boolean;
  special: boolean;
  defend: boolean;
}

/* ==========================================================================
 * 可调阈值（B 可直接 import 调参）
 * ========================================================================== */

/** 正前方多远的沟/栏会触发跳跃。 */
export const HAZARD_JUMP_RANGE = 1.2;

/** 爆发技的额外射程倍率：attackRange × 1.5。 */
export const SPECIAL_RANGE_FACTOR = 1.5;

/** 自己 HP 低于该比例时，即使敌人还远也放爆发技。 */
export const SPECIAL_HP_RATIO = 0.5;

/** 自己 HP 低于该比例且敌人在 defendRange 内 → 防御。 */
export const DEFEND_HP_RATIO = 0.35;

/** 身后多远的存活敌人会让 pilot 短暂左移。 */
export const BEHIND_THREAT_RANGE = 2.0;

/** PilotState 里 attackRange 缺失时的默认值。 */
export const DEFAULT_ATTACK_RANGE = 1.2;

/** PilotState 里 defendRange 缺失时的默认值。 */
export const DEFAULT_DEFEND_RANGE = 1.5;

/** 到达 goalX 的判定容差。 */
export const GOAL_EPSILON = 0.01;

const EPS = 1e-6;

/* ==========================================================================
 * 安全读取（字段缺失 / 类型错误一律回落，不抛）
 * ========================================================================== */

function finiteNumber(value: unknown, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

function boolValue(value: unknown, fallback: boolean): boolean {
  return typeof value === 'boolean' ? value : fallback;
}

function readCooldown(value: unknown): { attack: number; special: number; defend: number } {
  if (typeof value !== 'object' || value === null) {
    return { attack: 0, special: 0, defend: 0 };
  }
  const c = value as Record<string, unknown>;
  return {
    attack: finiteNumber(c.attack, 0),
    special: finiteNumber(c.special, 0),
    defend: finiteNumber(c.defend, 0),
  };
}

function readHazard(value: unknown): { x: number; kind: 'gap' | 'hurdle' } | null {
  if (typeof value !== 'object' || value === null) return null;
  const h = value as Record<string, unknown>;
  if (h.kind !== 'gap' && h.kind !== 'hurdle') return null;
  const x = finiteNumber(h.x, Number.NaN);
  if (!Number.isFinite(x)) return null;
  return { x, kind: h.kind };
}

function readEnemy(value: unknown): PilotEnemy | null {
  if (typeof value !== 'object' || value === null) return null;
  const e = value as Record<string, unknown>;
  const hp = finiteNumber(e.hp, 1);
  const enemy: PilotEnemy = {
    x: finiteNumber(e.x, 0),
    y: finiteNumber(e.y, 0),
    hp,
    airborne: boolValue(e.airborne, false),
    alive: boolValue(e.alive, true),
  };
  if (typeof e.telegraph === 'boolean') enemy.telegraph = e.telegraph;
  return enemy;
}

function readEnemies(value: unknown): PilotEnemy[] {
  if (!Array.isArray(value)) return [];
  const out: PilotEnemy[] = [];
  for (const entry of value) {
    const enemy = readEnemy(entry);
    if (enemy && enemy.alive && enemy.hp > 0) out.push(enemy);
  }
  return out;
}

function emptyInput(): PilotInput {
  return { right: false, left: false, jump: false, attack: false, special: false, defend: false };
}

/* ==========================================================================
 * 主函数
 * ========================================================================== */

/**
 * 纯函数：根据一帧状态给出一帧输入。
 * 默认向右推进；进入攻击距离停住；危险/空中目标才跳；
 * 冷却未好时对应动作位为 false。
 */
export function autoPilot(state: PilotState): PilotInput {
  const input = emptyInput();

  // 防御性：state 本身缺失也返回“向右走”的默认行为。
  if (typeof state !== 'object' || state === null) {
    input.right = true;
    return input;
  }

  const s = state as Partial<PilotState>;

  const x = finiteNumber(s.x, 0);
  const hp = finiteNumber(s.hp, 1);
  const maxHp = Math.max(1, finiteNumber(s.maxHp, Math.max(1, hp)));
  const goalX = typeof s.goalX === 'number' && !Number.isNaN(s.goalX)
    ? s.goalX
    : Number.POSITIVE_INFINITY;
  const attackRange = Math.max(0, finiteNumber(s.attackRange, DEFAULT_ATTACK_RANGE));
  const defendRange = Math.max(0, finiteNumber(s.defendRange, DEFAULT_DEFEND_RANGE));
  const onGround = boolValue(s.onGround, true);
  const cooldown = readCooldown(s.cooldown);
  const enemies = readEnemies(s.enemies);
  const hazard = readHazard(s.hazard);

  const hpRatio = Math.min(1, Math.max(0, hp / maxHp));

  // 最近存活敌人（按水平距离；并列时取数组里靠前的，保证确定性）。
  let nearest: PilotEnemy | null = null;
  let nearestDist = Number.POSITIVE_INFINITY;
  for (const enemy of enemies) {
    const dist = Math.abs(enemy.x - x);
    if (dist < nearestDist) {
      nearest = enemy;
      nearestDist = dist;
    }
  }

  const attacking = nearest !== null && nearestDist <= attackRange + EPS;
  const telegraph = enemies.some((enemy) => enemy.telegraph === true);
  const hasEnemy = enemies.length > 0;

  // ---- 1/2. 危险与跳跃 ----
  const hazardAhead =
    hazard !== null &&
    onGround &&
    hazard.x - x >= -EPS &&
    hazard.x - x <= HAZARD_JUMP_RANGE + EPS;

  const airborneTarget =
    onGround && enemies.some((enemy) => enemy.airborne && Math.abs(enemy.x - x) <= attackRange + EPS);

  // ---- 4. 爆发技条件 ----
  const specialInRange = hasEnemy && nearestDist <= attackRange * SPECIAL_RANGE_FACTOR + EPS;
  // 规则原文是「或自己 HP < 50%」，不要求场上还有敌人。
  const specialLowHp = hpRatio < SPECIAL_HP_RATIO;

  // ---- 5. 防御条件 ----
  const defendLowHp = nearest !== null && nearestDist <= defendRange + EPS && hpRatio < DEFEND_HP_RATIO;
  const defendWanted = telegraph || defendLowHp;

  // ---- 3. 攻击条件（最近敌人在攻击距离内；身后也算，交给防御/左移优先）----
  const attackWanted = attacking;

  // ---- 冷却门禁 ----
  const canDefend = cooldown.defend <= 0 && defendWanted;
  const canJump = hazardAhead || airborneTarget;
  const canSpecial = cooldown.special <= 0 && (specialInRange || specialLowHp);
  const canAttack = cooldown.attack <= 0 && attackWanted;

  // ---- 主动作优先级：defend > jump > special > attack ----
  if (canDefend) {
    input.defend = true;
    return input;
  }
  if (canJump) {
    input.jump = true;
    // 跳沟/栏仍然向右推进；单纯跳起打空中目标则原地起跳。
    input.right = hazardAhead;
    return input;
  }
  if (canSpecial) {
    input.special = true;
    return input;
  }
  if (canAttack) {
    input.attack = true;
    return input;
  }

  // ---- 1. 移动 ----
  // 已经在攻击距离内：停住等冷却，不要莽进敌人身体。
  if (attacking) return input;

  // 身后有威胁：短暂左移处理。
  const behindThreat = enemies.some(
    (enemy) => enemy.x < x - EPS && x - enemy.x <= BEHIND_THREAT_RANGE + EPS,
  );
  if (behindThreat) {
    input.left = true;
    return input;
  }

  if (x < goalX - GOAL_EPSILON) {
    input.right = true;
  }
  return input;
}
