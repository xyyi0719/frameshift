/**
 * 统一伤害结算 8 步管线（A 负责，P-071 / 09 §3.1）
 * ---------------------------------------------------------------
 * 纯函数；随机只来自调用方传入的 Rng。顺序严格为：
 *  1 高度/对空 → 2 闪避 → 3 招式倍率 → 4 有效护甲/破甲
 *  → 5 边际递减护甲 → 6 暴击/举盾 → 7 保底与护盾 → 8 后效/反伤/断尾。
 */

export type Rng = () => number;

export interface AttackInput {
  /** 攻击方最终 ATK。 */
  readonly atk: number;
  /** 招式倍率（普攻 1、重咬 1.35、火箭头槌 1.85 …）。 */
  readonly multiplier?: number;
  readonly canHitAir?: boolean;
  readonly radarLock?: boolean;
  readonly guaranteedLock?: boolean;
  readonly armorPierce?: boolean;
  readonly critBoost?: boolean;
  /** 真伤：跳过 4~5 步护甲。 */
  readonly trueDamage?: boolean;
  readonly attackerY?: number;
  readonly targetDef: number;
  readonly targetY?: number;
  readonly targetShielding?: boolean;
  /** 目标闪避贡献（0~1，多件叠加上限 35%）。 */
  readonly targetDodge?: number;
  readonly targetShield?: number;
  readonly targetHp?: number;
  readonly targetMaxHp?: number;
  /** 反伤比例（0~1）；反伤不再递归。 */
  readonly reflectRatio?: number;
  /** 抗性：steady / iron_fortress 削减击退与减速。 */
  readonly steady?: boolean;
  readonly ironFortress?: boolean;
  /** 壁虎断尾是否仍可用（每场 1 次）。 */
  readonly reviveAvailable?: boolean;
  /** 命中后效开关；缺省按招式实际命中即允许。 */
  readonly effects?: {
    readonly poison?: boolean;
    readonly slow?: boolean;
    readonly knockback?: boolean;
  };
}

export interface AttackContext {
  readonly rng: Rng;
  readonly tick: number;
  /** 25s 后过载乘区；1 = 未过载。 */
  readonly enrageMul: number;
}

export interface AttackOutcome {
  readonly miss: 'air' | 'dodge' | null;
  readonly raw: number;
  readonly effDef: number;
  readonly mitigated: number;
  readonly crit: boolean;
  /** 护盾吸收前的最终伤害（保底 1）。 */
  readonly final: number;
  readonly shieldAbsorbed: number;
  /** 实际扣 HP 的伤害（先扣护盾）。 */
  readonly hpDamage: number;
  readonly blocked: boolean;
  readonly reflect: number;
  readonly revive: boolean;
  readonly hpAfter: number;
  readonly effects: {
    readonly poison: boolean;
    readonly slow: boolean;
    readonly knockback: boolean;
  };
}

function clamp01(value: number): number {
  return Math.min(1, Math.max(0, Number.isFinite(value) ? value : 0));
}

function finite(value: unknown, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

function roll(rng: Rng): number {
  try {
    const value = rng();
    return Number.isFinite(value) ? clamp01(value) : 0.5;
  } catch {
    return 0.5;
  }
}

function missOutcome(why: 'air' | 'dodge', targetHp: number): AttackOutcome {
  return {
    miss: why,
    raw: 0,
    effDef: 0,
    mitigated: 0,
    crit: false,
    final: 0,
    shieldAbsorbed: 0,
    hpDamage: 0,
    blocked: false,
    reflect: 0,
    revive: false,
    hpAfter: targetHp,
    effects: { poison: false, slow: false, knockback: false },
  };
}

/** 执行一次攻击；输入非法/缺失按 0/默认值收敛，绝不抛异常。 */
export function resolveAttack(input: AttackInput, ctx: AttackContext): AttackOutcome {
  const atk = Math.max(0, finite(input.atk, 0));
  const multiplier = Math.max(0, finite(input.multiplier, 1));
  const targetDef = Math.max(0, finite(input.targetDef, 0));
  const targetHp = Math.max(0, finite(input.targetHp, 0));
  const targetMaxHp = Math.max(1, finite(input.targetMaxHp, targetHp || 1));
  const attackerY = finite(input.attackerY, 0);
  const targetY = finite(input.targetY, 0);
  const enrageMul = Math.max(1, finite(ctx.enrageMul, 1));

  // 1. 高度与对空：目标空中，攻击不带对空且攻击者在地面 → 空中躲避。
  if (targetY > 0.65 && input.canHitAir !== true && attackerY <= 0.45) {
    return missOutcome('air', targetHp);
  }

  // 2. 闪避：雷达/必中锁克制；多件叠加上限 35%。
  if (input.radarLock !== true && input.guaranteedLock !== true) {
    const dodge = Math.min(0.35, clamp01(finite(input.targetDodge, 0)));
    if (roll(ctx.rng) < dodge) return missOutcome('dodge', targetHp);
  }

  // 3. 基础倍率（含组合/过载乘区，先乘再进护甲）。
  const raw = atk * multiplier * enrageMul;

  // 4. 有效护甲与破甲。
  const effDef = input.trueDamage === true ? 0 : input.armorPierce === true ? targetDef * 0.5 : targetDef;

  // 5. 边际递减：DEF 10 / 20 / 40 → 33.3% / 50% / 66.7% 减伤。
  const mitigated = (raw * 100) / (100 + effDef * 5);

  // 6. 暴击与举盾。
  const critChance =
    input.guaranteedLock === true ? 0.4 : input.critBoost === true ? 0.25 : 0.1;
  const crit = roll(ctx.rng) < critChance;
  const blocked = input.targetShielding === true;
  let afterCrit = mitigated * (crit ? 1.5 : 1) * (blocked ? 0.35 : 1);

  // 7. 保底 1 点，先扣护盾。
  const final = Math.max(1, Math.round(afterCrit));
  const shield = Math.max(0, finite(input.targetShield, 0));
  const shieldAbsorbed = Math.min(shield, final);
  const hpDamage = Math.max(0, final - shieldAbsorbed);

  // 8. 后效、反伤、断尾。
  const resisted = input.steady === true || input.ironFortress === true;
  const effects = {
    poison: hpDamage > 0 && input.effects?.poison === true,
    slow: hpDamage > 0 && input.effects?.slow === true && !resisted,
    knockback: hpDamage > 0 && input.effects?.knockback === true && !resisted,
  };
  const reflect =
    input.reflectRatio !== undefined && input.reflectRatio > 0
      ? Math.max(0, Math.round(hpDamage * clamp01(input.reflectRatio)))
      : 0;

  const revive = input.reviveAvailable === true && hpDamage >= targetHp && targetHp > 0;
  const hpAfter = revive
    ? Math.max(1, Math.round(targetMaxHp * 0.3))
    : Math.max(0, targetHp - hpDamage);

  void afterCrit;
  return {
    miss: null,
    raw,
    effDef,
    mitigated,
    crit,
    final,
    shieldAbsorbed,
    hpDamage: revive ? Math.max(0, targetHp - Math.max(1, hpAfter)) : hpDamage,
    blocked,
    reflect,
    revive,
    hpAfter,
    effects,
  };
}

/* ==========================================================================
 * PvE 关卡单次命中（API 给界面层复用，避免 UI 自己拼 AttackInput）
 * ========================================================================== */

export type PveSide = 'player' | 'enemy';

/** 攻击方（玩家或敌人）本招式的有效参数。 */
export interface PveAttacker {
  /** 最终 ATK（通常取 CreatureStats.atk）。 */
  readonly stats: { readonly atk: number };
  /** 招式倍率；缺省 1。 */
  readonly multiplier?: number;
  /** 是否可命中空中目标（长舌/炮口/电尾等）。 */
  readonly canHitAir?: boolean;
  readonly radarLock?: boolean;
  readonly guaranteedLock?: boolean;
  readonly armorPierce?: boolean;
  readonly critBoost?: boolean;
  /** 真伤：跳过护甲。 */
  readonly trueDamage?: boolean;
  /** 命中后效开关。 */
  readonly effects?: {
    readonly poison?: boolean;
    readonly slow?: boolean;
    readonly knockback?: boolean;
  };
}

/** 受击方当前状态。 */
export interface PveTarget {
  readonly stats: { readonly def: number; readonly hp: number };
  readonly maxHp: number;
  /** 离地高度（m）。 */
  readonly y?: number;
  /** 本 tick 是否处于 S 类举盾态。 */
  readonly shielding?: boolean;
  /** 闪避贡献 0~1（多件叠加内部封顶 35%）。 */
  readonly dodge?: number;
  readonly shield?: number;
  readonly reflectRatio?: number;
  readonly steady?: boolean;
  readonly ironFortress?: boolean;
  readonly reviveAvailable?: boolean;
}

export interface PveHitContext {
  readonly attacker: PveAttacker;
  readonly target: PveTarget;
  /** 当前 tick（25s = 750 起过载；也可直接传 enrageMul）。 */
  readonly tick?: number;
  readonly enrageMul?: number;
}

/**
 * 关卡用单次命中：把 PvE 的“攻击方 stats + 招式标签 + 受击方状态”
 * 收敛成一个纯函数，内部复用同一条 8 步伤害管线。
 * 返回结构与 resolveAttack 完全一致，UI 只消费 AttackOutcome。
 */
export function pveHit(
  attacker: PveSide,
  ctx: PveHitContext,
  rng: Rng,
): AttackOutcome {
  void attacker;
  const tick = Math.max(0, Math.floor(finite(ctx.tick, 0)));
  const enrageMul =
    ctx.enrageMul !== undefined
      ? Math.max(1, finite(ctx.enrageMul, 1))
      : tick >= 750
        ? Math.pow(1.15, (tick - 750) / 30)
        : 1;

  return resolveAttack(
    {
      atk: Math.max(0, finite(ctx.attacker.stats.atk, 0)),
      multiplier: ctx.attacker.multiplier,
      canHitAir: ctx.attacker.canHitAir,
      radarLock: ctx.attacker.radarLock,
      guaranteedLock: ctx.attacker.guaranteedLock,
      armorPierce: ctx.attacker.armorPierce,
      critBoost: ctx.attacker.critBoost,
      trueDamage: ctx.attacker.trueDamage,
      effects: ctx.attacker.effects,
      targetDef: Math.max(0, finite(ctx.target.stats.def, 0)),
      targetY: ctx.target.y,
      targetShielding: ctx.target.shielding,
      targetDodge: ctx.target.dodge,
      targetShield: ctx.target.shield,
      targetHp: ctx.target.stats.hp,
      targetMaxHp: ctx.target.maxHp,
      reflectRatio: ctx.target.reflectRatio,
      steady: ctx.target.steady,
      ironFortress: ctx.target.ironFortress,
      reviveAvailable: ctx.target.reviveAvailable,
    },
    { rng, tick, enrageMul },
  );
}
