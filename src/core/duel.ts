/**
 * 万坤封神榜：确定性自动对决（A 负责，08 §4 / 12 §3 / 09 §3.1）
 * ---------------------------------------------------------------
 * 24m 擂台、30Hz 固定步长；双方 100% 由确定性 AI 驱动。
 * 25s 过载：伤害每秒 ×1.15 叠乘、电墙以 0.4m/s 收拢；
 * 45s 硬终结：剩余 HP 百分比高者胜，相同则总有效输出高者胜；
 * 同 tick 双双归零判平局（P-064）。
 */

import type { Side } from './types';
import type { CreatureSnapshot } from './snapshot';
import { detectStyle, type CombatStyle } from './snapshot';
import type { CreatureStats } from './types';
import { PART_DEFS } from '../data/parts';
import { deriveStats } from './stats';
import { SYNERGIES } from './synergies';
import { resolveAttack, type Rng } from './combat';

export const ARENA_WIDTH = 24;
export const TICK_RATE = 30;
export const OVERLOAD_TICK = 25 * TICK_RATE;
export const HARD_END_TICK = 45 * TICK_RATE;
export const ATTACK_COOLDOWN = 120;
export const SKILL_COOLDOWN = 240;
export const DEFEND_COOLDOWN = 96;
export const DEFEND_TICKS = 27;
export const REACT_COOLDOWN = 78;
export const JUMP_COOLDOWN = 90;
export const AIR_TICKS = 42;

export type DuelSide = 'left' | 'right';

export type DuelEvent =
  | { readonly tick: number; readonly type: 'move'; readonly side: DuelSide; readonly x: number; readonly y: number }
  | { readonly tick: number; readonly type: 'jump'; readonly side: DuelSide }
  | { readonly tick: number; readonly type: 'attack'; readonly side: DuelSide; readonly target: DuelSide; readonly special: boolean }
  | { readonly tick: number; readonly type: 'skill'; readonly side: DuelSide; readonly skill: string }
  | {
      readonly tick: number;
      readonly type: 'hit';
      readonly side: DuelSide;
      readonly target: DuelSide;
      readonly damage: number;
      readonly crit: boolean;
      readonly blocked: boolean;
      readonly miss?: 'air' | 'dodge';
    }
  | { readonly tick: number; readonly type: 'block'; readonly side: DuelSide }
  | { readonly tick: number; readonly type: 'heal'; readonly side: DuelSide; readonly amount: number }
  | { readonly tick: number; readonly type: 'die'; readonly side: DuelSide }
  | { readonly tick: number; readonly type: 'enrage' }
  | {
      readonly tick: number;
      readonly type: 'end';
      readonly winner: DuelSide | 'draw';
      readonly reason: 'hp' | 'timeout' | 'draw';
    };

export interface PartContribution {
  readonly defId: string;
  readonly damageDealt: number;
  readonly damageTaken: number;
  readonly combos: readonly string[];
}

export interface DuelKeyTag {
  readonly leftStyle: CombatStyle;
  readonly rightStyle: CombatStyle;
  readonly leftHpPct: number;
  readonly rightHpPct: number;
  readonly leftDamage: number;
  readonly rightDamage: number;
  readonly leftLacksAntiAir: boolean;
  readonly rightLacksAntiAir: boolean;
  readonly winner: DuelSide | 'draw';
  readonly reason: 'hp' | 'timeout' | 'draw';
}

export interface DuelResult {
  readonly v: 1;
  readonly winner: DuelSide | 'draw';
  readonly ticks: number;
  readonly events: readonly DuelEvent[];
  readonly leftParts: Readonly<Record<string, PartContribution>>;
  readonly rightParts: Readonly<Record<string, PartContribution>>;
  readonly leftHp: number;
  readonly rightHp: number;
  readonly leftMaxHp: number;
  readonly rightMaxHp: number;
  readonly keyTag: DuelKeyTag;
  readonly hash: string;
}

interface Fighter {
  readonly side: DuelSide;
  readonly snapshot: CreatureSnapshot;
  readonly stats: CreatureStats;
  readonly style: CombatStyle;
  readonly traits: ReadonlySet<string>;
  readonly combos: ReadonlySet<string>;
  x: number;
  y: number;
  hp: number;
  maxHp: number;
  shield: number;
  attackCd: number;
  skillCd: number;
  defendCd: number;
  defendTicks: number;
  reactCd: number;
  jumpCd: number;
  airTicks: number;
  reviveUsed: boolean;
  damageDealt: number;
  damageTaken: number;
  parts: Record<string, PartContribution>;
  atkWeight: Record<string, number>;
  hpWeight: Record<string, number>;
}

function finite(value: unknown, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function makeRng(seed: number): Rng {
  let state = seed >>> 0;
  return () => {
    state ^= state << 13;
    state >>>= 0;
    state ^= state >>> 17;
    state ^= state << 5;
    state >>>= 0;
    return state / 4294967296;
  };
}

function styleOf(snapshot: CreatureSnapshot): CombatStyle {
  const valid: readonly CombatStyle[] = [
    'sky_turret',
    'kite',
    'jump_rush',
    'melee_rush',
    'armor_counter',
  ];
  return valid.includes(snapshot.style as CombatStyle)
    ? (snapshot.style as CombatStyle)
    : detectStyle(snapshot.creature);
}

function makeFighter(snapshot: CreatureSnapshot, side: DuelSide): Fighter {
  const stats = deriveStats(snapshot.creature, PART_DEFS, SYNERGIES);
  const parts: Record<string, PartContribution> = {};
  const atkWeight: Record<string, number> = {};
  const hpWeight: Record<string, number> = {};
  let atkTotal = 0;
  let hpTotal = 0;
  for (const slot of ['body', 'beak', 'legs', 'wings', 'tail', 'crest'] as const) {
    for (const part of snapshot.creature.slots[slot] ?? []) {
      if (!parts[part.defId]) {
        const def = PART_DEFS.find((d) => d.id === part.defId);
        parts[part.defId] = {
          defId: part.defId,
          damageDealt: 0,
          damageTaken: 0,
          combos: [...stats.combos],
        };
        const atk = Math.max(0, def?.stats.atk ?? 0);
        const hp = Math.max(0, def?.stats.hp ?? 0);
        atkWeight[part.defId] = (atkWeight[part.defId] ?? 0) + atk * part.level;
        hpWeight[part.defId] = (hpWeight[part.defId] ?? 0) + hp * part.level;
        atkTotal += atk * part.level;
        hpTotal += hp * part.level;
      }
    }
  }
  // 没有攻击/生命零件的裸鸡：权重全部落到实际存在的第一件或一个占位。
  if (atkTotal <= 0) {
    for (const id of Object.keys(parts)) atkWeight[id] = 1;
    atkTotal = Math.max(1, Object.keys(parts).length);
  }
  if (hpTotal <= 0) {
    for (const id of Object.keys(parts)) hpWeight[id] = 1;
    hpTotal = Math.max(1, Object.keys(parts).length);
  }
  for (const id of Object.keys(parts)) {
    atkWeight[id] /= atkTotal;
    hpWeight[id] /= hpTotal;
  }

  const maxHp = Math.max(1, stats.hp);
  return {
    side,
    snapshot,
    stats,
    style: styleOf(snapshot),
    traits: new Set(stats.traits),
    combos: new Set(stats.combos),
    x: side === 'left' ? 3 : ARENA_WIDTH - 3,
    y: 0,
    hp: maxHp,
    maxHp,
    shield: 0,
    attackCd: 60,
    skillCd: 120,
    defendCd: 0,
    defendTicks: 0,
    reactCd: 0,
    jumpCd: 30,
    airTicks: 0,
    reviveUsed: false,
    damageDealt: 0,
    damageTaken: 0,
    parts,
    atkWeight,
    hpWeight,
  };
}

function preferredRange(fighter: Fighter): number {
  switch (fighter.style) {
    case 'sky_turret':
      return 8;
    case 'kite':
      return 8;
    case 'jump_rush':
      return 4;
    case 'melee_rush':
      return 1.8;
    case 'armor_counter':
      return 2;
  }
}

function attackRange(fighter: Fighter): number {
  if (fighter.traits.has('ranged') || fighter.style === 'sky_turret' || fighter.style === 'kite') {
    return 10;
  }
  return 2.6;
}

function canHitAir(fighter: Fighter): boolean {
  return fighter.stats.flags.canHitAir || fighter.y > 0.45;
}

function attackMultiplier(fighter: Fighter, special: boolean): number {
  if (!special) return 1;
  if (fighter.combos.has('combo_rocket_headbutt')) return 1.85;
  if (fighter.combos.has('combo_meat_grinder')) return 1.6;
  if (fighter.style === 'sky_turret' || fighter.style === 'kite') return 1.3;
  return 1.4;
}

function skillName(fighter: Fighter): string {
  if (fighter.combos.has('combo_rocket_headbutt')) return 'rocket_headbutt';
  if (fighter.combos.has('combo_meat_grinder')) return 'meat_grinder';
  if (fighter.style === 'sky_turret') return 'sky_barrage';
  if (fighter.style === 'jump_rush') return 'leap_slam';
  if (fighter.style === 'armor_counter') return 'shield_bash';
  return 'dash_strike';
}

function attackInput(fighter: Fighter, target: Fighter, special: boolean): Parameters<typeof resolveAttack>[0] {
  return {
    atk: fighter.stats.atk,
    multiplier: attackMultiplier(fighter, special),
    canHitAir: canHitAir(fighter),
    radarLock: fighter.traits.has('radar_lock') || fighter.combos.has('combo_radar_lock'),
    guaranteedLock: fighter.combos.has('combo_radar_lock'),
    armorPierce: fighter.traits.has('armor_pierce'),
    critBoost: fighter.traits.has('crit_boost'),
    attackerY: fighter.y,
    targetDef: target.stats.def,
    targetY: target.y,
    targetShielding: target.defendTicks > 0,
    targetDodge: fighter.traits.has('dodge') ? 0.14 : 0,
    targetShield: target.shield,
    targetHp: target.hp,
    targetMaxHp: target.maxHp,
    reflectRatio:
      target.traits.has('thorns') || target.combos.has('combo_thorn_turtle') ? 0.25 : 0,
    steady: target.traits.has('steady'),
    ironFortress: target.combos.has('combo_iron_fortress'),
    reviveAvailable: target.traits.has('revive_tail') && !target.reviveUsed,
    effects: {
      poison: fighter.traits.has('poison'),
      slow: fighter.traits.has('slow_on_hit'),
      knockback: fighter.traits.has('knockback') || fighter.traits.has('bounce_knockback'),
    },
  };
}

function distribute(parts: Record<string, PartContribution>, weights: Record<string, number>, damage: number, kind: 'dealt' | 'taken'): void {
  if (damage <= 0) return;
  for (const [id, part] of Object.entries(parts)) {
    const share = damage * (weights[id] ?? 0);
    if (kind === 'dealt') {
      parts[id] = { ...part, damageDealt: part.damageDealt + share };
    } else {
      parts[id] = { ...part, damageTaken: part.damageTaken + share };
    }
  }
}

function hashDuel(seed: number, winner: string, ticks: number, leftHp: number, rightHp: number, events: readonly DuelEvent[]): string {
  let h = 0x811c9dc5 ^ (seed >>> 0);
  const mix = (value: number): void => {
    h = Math.imul(h ^ (value >>> 0), 0x01000193) >>> 0;
  };
  for (const ch of winner) mix(ch.charCodeAt(0));
  mix(ticks);
  mix(leftHp);
  mix(rightHp);
  for (const event of events) {
    mix(event.tick);
    mix(event.type.length);
    if ('side' in event) mix(event.side === 'left' ? 1 : 2);
  }
  return h.toString(16).padStart(8, '0');
}

/** 确定性自动对决。 */
export function simulateDuel(left: CreatureSnapshot, right: CreatureSnapshot, seed: number): DuelResult {
  const rng = makeRng(seed);
  const fighters: Record<DuelSide, Fighter> = {
    left: makeFighter(left, 'left'),
    right: makeFighter(right, 'right'),
  };
  const events: DuelEvent[] = [];
  let enraged = false;
  let ended = false;
  let endTick = HARD_END_TICK;
  let winner: DuelSide | 'draw' = 'draw';

  const emit = (event: DuelEvent): void => {
    events.push(event);
  };

  function enrageMul(tick: number): number {
    if (tick < OVERLOAD_TICK) return 1;
    const seconds = (tick - OVERLOAD_TICK) / TICK_RATE;
    return Math.pow(1.15, seconds);
  }

  for (let tick = 0; tick < HARD_END_TICK && !ended; tick += 1) {
    if (!enraged && tick >= OVERLOAD_TICK) {
      enraged = true;
      emit({ tick, type: 'enrage' });
    }

    const l = fighters.left;
    const r = fighters.right;
    const distance = Math.abs(r.x - l.x);
    const wall = tick >= OVERLOAD_TICK ? ((tick - OVERLOAD_TICK) / TICK_RATE) * 0.4 : 0;
    const minX = wall;
    const maxX = ARENA_WIDTH - wall;

    // 冷却推进
    for (const f of [l, r]) {
      f.attackCd = Math.max(0, f.attackCd - 1);
      f.skillCd = Math.max(0, f.skillCd - 1);
      f.defendCd = Math.max(0, f.defendCd - 1);
      f.defendTicks = Math.max(0, f.defendTicks - 1);
      f.reactCd = Math.max(0, f.reactCd - 1);
      f.jumpCd = Math.max(0, f.jumpCd - 1);
      f.airTicks = Math.max(0, f.airTicks - 1);
      if (f.airTicks <= 0) f.y = 0;
    }

    const decide = (self: Fighter, foe: Fighter): {
      attack: boolean;
      special: boolean;
      jump: boolean;
      defend: boolean;
      move: -1 | 0 | 1;
    } => {
      const d = Math.abs(foe.x - self.x);
      const toward = foe.x > self.x ? 1 : -1;
      const lag = tick >= OVERLOAD_TICK;

      // P0 紧急拆招：重甲型看到近身威胁且反应冷却好 → 举盾。
      if (
        self.style === 'armor_counter' &&
        self.defendCd <= 0 &&
        self.reactCd <= 0 &&
        d <= 3.2
      ) {
        self.defendTicks = DEFEND_TICKS;
        self.defendCd = DEFEND_COOLDOWN;
        self.reactCd = REACT_COOLDOWN;
        return { attack: false, special: false, jump: false, defend: true, move: 0 };
      }

      // P1 制空/跳跃维持。
      if (
        (self.style === 'sky_turret' || self.style === 'jump_rush') &&
        self.jumpCd <= 0 &&
        self.airTicks <= 0 &&
        self.stats.flags.canJump
      ) {
        self.airTicks = AIR_TICKS;
        self.jumpCd = JUMP_COOLDOWN;
        self.y = 1.3;
        emit({ tick, type: 'jump', side: self.side });
      }
      if (foe.y > 0.65 && self.jumpCd <= 0 && self.airTicks <= 0 && self.stats.flags.canJump) {
        self.airTicks = AIR_TICKS;
        self.jumpCd = JUMP_COOLDOWN;
        self.y = 1.3;
        emit({ tick, type: 'jump', side: self.side });
      }

      const range = attackRange(self);
      // P2 爆发技优先于普攻。
      if (self.skillCd <= 0 && d <= Math.max(5.5, range)) {
        return { attack: true, special: true, jump: false, defend: false, move: 0 };
      }
      // P3 普攻。
      if (self.attackCd <= 0 && d <= range) {
        return { attack: true, special: false, jump: false, defend: false, move: 0 };
      }
      // P4 走位：保持理想距离；过载后强制向中心压。
      const preferred = lag ? 1.5 : preferredRange(self);
      let move: -1 | 0 | 1 = 0;
      if (d > preferred + 0.4) move = toward;
      else if (d < preferred - 0.4) move = (-toward) as -1 | 1;
      return { attack: false, special: false, jump: false, defend: false, move };
    };

    const leftAct = decide(l, r);
    const rightAct = decide(r, l);

    // 移动（每 tick 最多 0.1m 左右的量级；按速度缩放）。
    for (const [self, act] of [
      [l, leftAct] as const,
      [r, rightAct] as const,
    ]) {
      if (act.attack || act.defend) continue;
      if (act.move !== 0) {
        const speed = 2 + clamp(self.stats.spd, 0, 200) / 100;
        const step = (speed / TICK_RATE) * 3;
        self.x = clamp(self.x + act.move * step, minX, maxX);
      }
      emit({ tick, type: 'move', side: self.side, x: self.x, y: self.y });
    }

    // 同 tick 攻击：分别用当前 HP 计算，再结算（同归于尽可判平局）。
    const pending: { attacker: Fighter; defender: Fighter; special: boolean }[] = [];
    if (leftAct.attack) {
      if (leftAct.special) emit({ tick, type: 'skill', side: 'left', skill: skillName(l) });
      pending.push({ attacker: l, defender: r, special: leftAct.special });
    }
    if (rightAct.attack) {
      if (rightAct.special) emit({ tick, type: 'skill', side: 'right', skill: skillName(r) });
      pending.push({ attacker: r, defender: l, special: rightAct.special });
    }

    const results = pending.map((p) => ({
      ...p,
      outcome: resolveAttack(attackInput(p.attacker, p.defender, p.special), {
        rng,
        tick,
        enrageMul: enrageMul(tick),
      }),
    }));

    if (results.length > 0) {
      // 先把本次所有攻击的 HP/护盾变化同时算出来，再统一写入，保证同 tick 对称。
      const deltas = new Map<Fighter, { hp: number; shield: number; damage: number; revive: boolean; reflect: number }>();
      for (const { attacker, defender, special, outcome } of results) {
        emit({ tick, type: 'attack', side: attacker.side, target: defender.side, special });
        if (outcome.miss !== null) {
          emit({
            tick,
            type: 'hit',
            side: attacker.side,
            target: defender.side,
            damage: 0,
            crit: false,
            blocked: false,
            miss: outcome.miss,
          });
          continue;
        }
        const d = deltas.get(defender) ?? { hp: 0, shield: 0, damage: 0, revive: false, reflect: 0 };
        d.hp += outcome.hpDamage;
        d.shield += outcome.shieldAbsorbed;
        d.damage += outcome.hpDamage;
        d.revive = d.revive || outcome.revive;
        d.reflect += outcome.reflect;
        deltas.set(defender, d);

        emit({
          tick,
          type: 'hit',
          side: attacker.side,
          target: defender.side,
          damage: outcome.hpDamage,
          crit: outcome.crit,
          blocked: outcome.blocked,
        });
        if (outcome.blocked) emit({ tick, type: 'block', side: defender.side });
      }

      for (const [fighter, d] of deltas) {
        const source = fighter.side === 'left' ? l : r;
        source.shield = Math.max(0, source.shield - d.shield);
        source.hp = Math.max(0, source.hp - d.hp);
        source.damageTaken += d.hp;
        const other = source.side === 'left' ? r : l;
        other.damageDealt += d.hp;
        distribute(other.parts, other.atkWeight, d.hp, 'dealt');
        distribute(source.parts, source.hpWeight, d.hp, 'taken');
        if (d.revive) {
          source.reviveUsed = true;
          source.hp = Math.max(1, Math.round(source.maxHp * 0.3));
          emit({ tick, type: 'heal', side: source.side, amount: source.hp });
        }
        if (d.reflect > 0) {
          other.hp = Math.max(0, other.hp - d.reflect);
          other.damageTaken += d.reflect;
          source.damageDealt += d.reflect;
        }
      }

      for (const f of [l, r]) {
        if (f.hp <= 0 && !deltas.has(f)) emit({ tick, type: 'die', side: f.side });
      }
      for (const { attacker } of results) {
        attacker.attackCd = ATTACK_COOLDOWN;
        if (attacker.skillCd <= 0) attacker.skillCd = SKILL_COOLDOWN;
      }

      const leftDead = l.hp <= 0;
      const rightDead = r.hp <= 0;
      if (leftDead || rightDead) {
        ended = true;
        endTick = tick;
        if (leftDead && rightDead) {
          winner = 'draw';
          emit({ tick, type: 'die', side: 'left' });
          emit({ tick, type: 'die', side: 'right' });
          emit({ tick, type: 'end', winner: 'draw', reason: 'draw' });
        } else {
          const dead = leftDead ? l : r;
          winner = leftDead ? 'right' : 'left';
          emit({ tick, type: 'die', side: dead.side });
          emit({ tick, type: 'end', winner, reason: 'hp' });
        }
      }
    }

    // 极端保护：同 tick 双死（上一段只发一次 die，避免重复）。
    if (ended) break;
  }

  if (!ended) {
    ended = true;
    endTick = HARD_END_TICK;
    const l = fighters.left;
    const r = fighters.right;
    const lp = l.hp / l.maxHp;
    const rp = r.hp / r.maxHp;
    if (Math.abs(lp - rp) > 1e-9) winner = lp > rp ? 'left' : 'right';
    else if (Math.abs(l.damageDealt - r.damageDealt) > 1e-9) {
      winner = l.damageDealt > r.damageDealt ? 'left' : 'right';
    } else winner = 'draw';
    emit({
      tick: HARD_END_TICK,
      type: 'end',
      winner,
      reason: winner === 'draw' ? 'draw' : 'timeout',
    });
  }

  const l = fighters.left;
  const r = fighters.right;
  const keyTag: DuelKeyTag = {
    leftStyle: l.style,
    rightStyle: r.style,
    leftHpPct: l.hp / l.maxHp,
    rightHpPct: r.hp / r.maxHp,
    leftDamage: l.damageDealt,
    rightDamage: r.damageDealt,
    leftLacksAntiAir: !l.stats.flags.canHitAir,
    rightLacksAntiAir: !r.stats.flags.canHitAir,
    winner,
    reason: events[events.length - 1]?.type === 'end'
      ? (events[events.length - 1] as Extract<DuelEvent, { type: 'end' }>).reason
      : 'draw',
  };

  return {
    v: 1,
    winner,
    ticks: endTick,
    events,
    leftParts: l.parts,
    rightParts: r.parts,
    leftHp: l.hp,
    rightHp: r.hp,
    leftMaxHp: l.maxHp,
    rightMaxHp: r.maxHp,
    keyTag,
    hash: hashDuel(seed, winner, endTick, l.hp, r.hp, events),
  };
}
