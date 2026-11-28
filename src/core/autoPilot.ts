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

export type PilotThreatKind = 'ground_wave' | 'projectile' | 'charge';

/** 持续伤害区域（毒潭 / 腐蚀地）。 */
export interface PilotHazard {
  x: number;
  radius: number;
  /** 每秒伤害（供 UI 展示；撤离判定只看位置）。 */
  dps: number;
}

/** BOSS 前摇/弹道给 pilot 的预警。 */
export interface PilotThreat {
  kind: PilotThreatKind;
  /** 距离命中还剩多少 tick（30Hz）；<=0 表示这一 tick 就命中。 */
  ticksUntilHit: number;
  radius?: number;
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
  /** 读 BOSS 前摇：可选，旧调用方不传也能工作。 */
  threat?: PilotThreat;
  /** 是否具备跳跃能力；可选，默认 true。无跳跃能力时对近身威胁举盾。 */
  canJump?: boolean;
  /** 持续伤害区域；可选，站在里面会优先撤离。 */
  hazards?: readonly PilotHazard[];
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

/** 威胁预警 ≤ 该 tick 数且在地面 → 起跳（0.2s @30Hz）。 */
export const THREAT_JUMP_TICKS = 6;

/** 无跳跃能力时，威胁 ≤ 该 tick 数 → 举盾（0.4s @30Hz）。 */
export const THREAT_SHIELD_TICKS = 12;

/** 冲锋敌人进入该距离内时，除跳越外还要侧向让位。 */
export const CHARGE_EVADE_RANGE = 3.0;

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

function readThreat(value: unknown): PilotThreat | null {
  if (typeof value !== 'object' || value === null) return null;
  const t = value as Record<string, unknown>;
  if (t.kind !== 'ground_wave' && t.kind !== 'projectile' && t.kind !== 'charge') return null;
  const ticksUntilHit = finiteNumber(t.ticksUntilHit, Number.NaN);
  if (!Number.isFinite(ticksUntilHit)) return null;
  const threat: PilotThreat = { kind: t.kind, ticksUntilHit };
  const radius = finiteNumber(t.radius, Number.NaN);
  if (Number.isFinite(radius)) threat.radius = radius;
  return threat;
}

function readHazards(value: unknown): PilotHazard[] {
  if (!Array.isArray(value)) return [];
  const out: PilotHazard[] = [];
  for (const entry of value) {
    if (typeof entry !== 'object' || entry === null) continue;
    const h = entry as Record<string, unknown>;
    const x = finiteNumber(h.x, Number.NaN);
    const radius = finiteNumber(h.radius, Number.NaN);
    if (!Number.isFinite(x) || !Number.isFinite(radius) || radius <= 0) continue;
    out.push({ x, radius, dps: Math.max(0, finiteNumber(h.dps, 0)) });
  }
  return out;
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
  const threat = readThreat(s.threat);
  const canJumpAbility = boolValue(s.canJump, true);
  const hazards = readHazards(s.hazards);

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
  const threatTicks = threat ? threat.ticksUntilHit : Number.POSITIVE_INFINITY;
  const threatJump =
    threat !== null &&
    threatTicks >= 0 &&
    threatTicks <= THREAT_JUMP_TICKS + EPS &&
    onGround &&
    canJumpAbility;
  const threatShield =
    threat !== null &&
    threatTicks >= 0 &&
    threatTicks <= THREAT_SHIELD_TICKS + EPS &&
    !canJumpAbility;

  // 冲锋：正前方 ≤3.0 的敌人会触发侧向让位；能跳则优先跳过。
  const chargerAhead = enemies.find(
    (enemy) => enemy.x > x + EPS && enemy.x - x <= CHARGE_EVADE_RANGE + EPS,
  );
  const chargeSideStep =
    threat !== null &&
    threat.kind === 'charge' &&
    threatTicks >= 0 &&
    (chargerAhead !== undefined || enemies.length === 0);

  // 毒潭/腐蚀地：找“最近出口”的方向（左右哪边更近就迈哪边）。
  let poisonEscape: 'left' | 'right' | null = null;
  let poisonExitDistance = Number.POSITIVE_INFINITY;
  for (const zone of hazards) {
    if (Math.abs(x - zone.x) > zone.radius + EPS) continue;
    const leftExit = x - (zone.x - zone.radius);
    const rightExit = zone.x + zone.radius - x;
    if (leftExit < poisonExitDistance) {
      poisonExitDistance = leftExit;
      poisonEscape = 'left';
    }
    if (rightExit < poisonExitDistance) {
      poisonExitDistance = rightExit;
      poisonEscape = 'right';
    }
  }

  const canJump = canJumpAbility && (hazardAhead || airborneTarget);
  const canSpecial = cooldown.special <= 0 && (specialInRange || specialLowHp);
  const canAttack = cooldown.attack <= 0 && attackWanted;

  // ---- 主动作优先级：defend > 读前摇反应 > jump > special > attack ----
  if (canDefend) {
    input.defend = true;
    return input;
  }
  if (threatJump) {
    // 贴身威胁：起跳躲地面波/冲撞。
    input.jump = true;
    return input;
  }
  if (threatShield && cooldown.defend <= 0) {
    // 没有跳跃能力：提前举盾。
    input.defend = true;
    return input;
  }
  if (chargeSideStep) {
    // 侧后方让位：用场地余量判断左右；正前方的冲锋会占掉它那一侧的空间。
    let leftRoom = Math.max(0, x);
    let rightRoom = Number.isFinite(goalX) ? Math.max(0, goalX - x) : Number.POSITIVE_INFINITY;
    if (chargerAhead) {
      rightRoom = Math.min(rightRoom, Math.max(0, chargerAhead.x - x));
    }
    if (rightRoom > leftRoom + EPS) {
      input.right = true;
    } else {
      input.left = true;
    }
    return input;
  }
  if (canJump) {
    input.jump = true;
    // 跳沟/栏仍然向右推进；单纯跳起打空中目标则原地起跳。
    input.right = hazardAhead;
    return input;
  }
  // ---- 持续伤害区撤离：优先级高于普通推进（低于 defend/jump/threat）----
  if (poisonEscape === 'left') {
    input.left = true;
    return input;
  }
  if (poisonEscape === 'right') {
    input.right = true;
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
