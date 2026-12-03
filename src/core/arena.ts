/**
 * 俯视战场核心模拟（纯逻辑，无 DOM / three 依赖，30Hz 确定性）
 * ---------------------------------------------------------------
 * 对标《亡灵杀手：夏侯惇》的手感（P-083~P-085）：
 *   - 玩家只控移动方向（八方向），没有跳跃；
 *   - 攻击与连招全自动：身边有敌人就自动出招，三段连招循环；
 *   - 小怪成群涌入（每波 5~8 只），追击 + 近身攻击；
 *   - 同一 seed + 同一输入序列 → 同一结果（可回放 / 可单测）。
 */

import { applyEdit, createCreature } from './creature';
import type { Creature, SlotId } from './types';

/** 玩家基准（`09` §2.1 裸鸡口径）。切片阶段零件只决定招式与外观，不放大数值。 */
export const PLAYER_BASE = {
  hp: 100,
  atk: 10,
  def: 0,
  /** 地面移动速度（米/秒）。 */
  speed: 5.0,
} as const;

export const ARENA_TICK_RATE = 30;
/** 战场半宽（米）。战场是 (2×半宽)² 的正方形。 */
export const ARENA_HALF = 13;
/** 一局的总波数。 */
export const ARENA_WAVES = 3;

/* ------------------------------ 玩家 ------------------------------ */

export type AttackWeapon = 'wingL' | 'wingR' | 'tail' | 'tailSpin';

export interface ComboStep {
  /** 招式名（HUD 用）。 */
  name: string;
  /** 用哪个部位打（表现层据此播放动作）。 */
  weapon: AttackWeapon;
  /** 伤害倍率（× 玩家 ATK）。 */
  mult: number;
  /** 命中距离（从玩家中心到敌人边缘）。 */
  range: number;
  /** 命中半角（弧度）；Math.PI 表示全周。 */
  arc: number;
  windup: number;
  active: number;
  recover: number;
  /** 击退冲量（米/秒）。 */
  knock: number;
  /** 命中后敌方硬直（tick）。 */
  stun: number;
  /** 出招时朝目标突进的距离（米）。 */
  lunge: number;
  /** 命中后把敌人挑飞的初速度（米/秒）；0 表示不挑飞。 */
  launch: number;
}

/**
 * 四段贴身连招（翅膀近战起手，尾巴收尾）：
 * 左翼扇 → 右翼扇 → 尾横扫 → 回旋尾扫（全周、挑飞）
 */
export const COMBO_STEPS: readonly ComboStep[] = [
  { name: '左翼扇', weapon: 'wingL', mult: 1.0, range: 1.45, arc: 1.05, windup: 4, active: 3, recover: 4, knock: 1.5, stun: 3, lunge: 0.45, launch: 0 },
  { name: '右翼扇', weapon: 'wingR', mult: 1.1, range: 1.45, arc: 1.05, windup: 3, active: 3, recover: 5, knock: 1.8, stun: 3, lunge: 0.4, launch: 0 },
  { name: '尾横扫', weapon: 'tail', mult: 1.5, range: 1.9, arc: 1.75, windup: 6, active: 4, recover: 7, knock: 4.2, stun: 6, lunge: 0.35, launch: 0 },
  { name: '回旋尾扫', weapon: 'tailSpin', mult: 2.0, range: 2.2, arc: Math.PI, windup: 7, active: 5, recover: 12, knock: 4.6, stun: 8, lunge: 0.6, launch: 5.5 },
];

/* ------------------------------ 羽毛弹（翅膀远程） ------------------------------ */

export interface FeatherSpec {
  /** 一次射出几根。 */
  count: number;
  /** 扇形总角（弧度）。 */
  spread: number;
  /** 飞行速度（米/秒）。 */
  speed: number;
  /** 伤害倍率（× 玩家 ATK）。 */
  mult: number;
  /** 射程（米）。 */
  range: number;
  /** 两次发射的最小间隔（tick）。 */
  interval: number;
  /** 起手前摇（tick）。 */
  windup: number;
  /** 收招（tick）。 */
  recover: number;
}

export const FEATHER: FeatherSpec = { count: 3, spread: 0.32, speed: 14, mult: 0.8, range: 9, interval: 26, windup: 5, recover: 7 };
/** 近战够不着（超过自动索敌范围 AUTO_ATTACK_RANGE）就射羽毛；两者之间不留死区。 */
export const MELEE_RANGE = 1.35;
/** 羽毛的命中半径（米，加到敌人半径上）。 */
export const FEATHER_HIT_RADIUS = 0.22;

export interface Feather {
  id: number;
  x: number;
  z: number;
  dx: number;
  dz: number;
  /** 剩余射程（米）。 */
  left: number;
  dmg: number;
}

/** 连招间隔超过这个 tick 数就回到第一段。 */
export const COMBO_RESET_TICKS = 26;
/** 自动索敌起手距离（敌人边缘到玩家中心）。 */
export const AUTO_ATTACK_RANGE = 1.35;
/** 玩家受击后的无敌帧（tick）。 */
export const PLAYER_HURT_INVULN = 12;
export const PLAYER_RADIUS = 0.45;

/* ------------------------------ 闪避 ------------------------------ */

export type DodgeKind = 'dash' | 'backflip';

export interface DodgeSpec {
  kind: DodgeKind;
  /** 总位移（米）。 */
  dist: number;
  /** 总时长（tick）。 */
  ticks: number;
}

/** 后空翻：交战中往后点，向后翻出一段距离。 */
export const DODGE_BACKFLIP: DodgeSpec = { kind: 'backflip', dist: 2.8, ticks: 14 };
/** 双击冲刺：短时间内同方向连点两次。 */
export const DODGE_DASH: DodgeSpec = { kind: 'dash', dist: 4.6, ticks: 11 };
/** 闪避结束后的冷却（tick）。 */
export const DODGE_COOLDOWN = 16;
/** 两次点击间隔不超过这个 tick 数算「双击」。 */
export const DOUBLE_TAP_TICKS = 11;
/** 两次点击方向夹角小于这个值算「同方向」。 */
export const DOUBLE_TAP_ANGLE = 1.0;
/** 点击方向与面朝方向夹角大于这个值算「向后」。 */
export const BACKWARD_ANGLE = 1.95;
/** 敌人进入这个距离就算「交战中」。 */
export const COMBAT_RANGE = 3.0;
/** 主动移动时，连招期间的移动速度保留比例（不主动移动时只有 15%）。 */
export const MOVE_PRIORITY_SCALE = 0.6;
/** 点击移动后，自动攻击暂停这么多 tick（保证「点了就一定走」）。 */
export const MOVE_INTENT_TICKS = 10;

export interface PlayerState {
  x: number;
  z: number;
  dx: number;
  dz: number;
  hp: number;
  maxHp: number;
  atk: number;
  def: number;
  speed: number;
  /** 面朝方向（单位向量）。 */
  fx: number;
  fz: number;
  moving: boolean;
  /** 当前连招段（0~2）；-1 表示没在攻击。 */
  combo: number;
  phase: 'windup' | 'active' | 'recover' | 'none';
  phaseTicks: number;
  /** 目标敌人 id（出招期间锁定）。 */
  targetId: number;
  /** 正在发射羽毛：> 0 为前摇倒计时，发射后进入收招（rangedRecover）。 */
  ranged: number;
  rangedRecover: number;
  rangedCd: number;
  rangedTargetId: number;
  /** 上一次起手是第几段。 */
  lastStep: number;
  lastAttackTick: number;
  invuln: number;
  /** 正在进行的闪避。 */
  dodge: { kind: DodgeKind; ticks: number; total: number; dx: number; dz: number } | null;
  dodgeCd: number;
  /** 移动意图倒计时：> 0 时不起手新招。 */
  attackHold: number;
  lastPulseTick: number;
  lastPulseX: number;
  lastPulseZ: number;
}

/* ------------------------------ 敌人 ------------------------------ */

export type EnemyKind = 'undead_soldier' | 'undead_blade' | 'undead_axe';

export interface EnemyDef {
  kind: EnemyKind;
  name: string;
  hp: number;
  atk: number;
  speed: number;
  radius: number;
}

/** 三种亡灵兵（玩家 ATK=10 基准）。 */
export const ENEMY_DEFS: Readonly<Record<EnemyKind, EnemyDef>> = {
  undead_soldier: { kind: 'undead_soldier', name: '亡灵枪兵', hp: 20, atk: 6, speed: 2.9, radius: 0.45 },
  undead_blade: { kind: 'undead_blade', name: '亡灵刀兵', hp: 30, atk: 8, speed: 3.2, radius: 0.45 },
  undead_axe: { kind: 'undead_axe', name: '亡灵斧兵', hp: 48, atk: 12, speed: 2.3, radius: 0.55 },
};

export type EnemyAiState = 'spawn' | 'chase' | 'windup' | 'strike' | 'recover' | 'hurt' | 'dead';

export interface EnemyState {
  id: number;
  kind: EnemyKind;
  name: string;
  x: number;
  z: number;
  hp: number;
  maxHp: number;
  atk: number;
  speed: number;
  radius: number;
  /** 面朝方向。 */
  fx: number;
  fz: number;
  state: EnemyAiState;
  stateTicks: number;
  /** 击退速度（会衰减）。 */
  kx: number;
  kz: number;
  /** 离地高度与竖直速度（被挑飞）。 */
  y: number;
  vy: number;
  moving: boolean;
}

/** 出场硬直（从地面冒出来的时间）。 */
export const SPAWN_TICKS = 20;
/** 近身攻击前摇（给玩家看清要被打）。 */
export const ENEMY_WINDUP_TICKS = 10;
export const ENEMY_STRIKE_TICKS = 3;
export const ENEMY_RECOVER_TICKS = 12;
export const ENEMY_REACH = 0.95;
/** 小怪出场点距玩家的距离范围。 */
export const SPAWN_MIN_DIST = 7;
export const SPAWN_MAX_DIST = 9;
/** 两波之间的间歇。 */
export const INTERMISSION_TICKS = 75;
/** 开局等待。 */
export const START_DELAY_TICKS = 45;
/** 敌人死亡后停留（播放消散）的 tick。 */
export const DEATH_TICKS = 12;
/** 重力（米/秒²）。 */
export const GRAVITY = 18;

export interface WaveSpec {
  entries: readonly { kind: EnemyKind; count: number }[];
}

/** 三波：5 → 6 → 8 只（P-085 每屏 5~8 只）。 */
export const WAVES: readonly WaveSpec[] = [
  { entries: [{ kind: 'undead_soldier', count: 3 }, { kind: 'undead_blade', count: 2 }] },
  { entries: [{ kind: 'undead_soldier', count: 2 }, { kind: 'undead_blade', count: 2 }, { kind: 'undead_axe', count: 2 }] },
  { entries: [{ kind: 'undead_soldier', count: 2 }, { kind: 'undead_blade', count: 3 }, { kind: 'undead_axe', count: 3 }] },
];
/** 同一波内每只出场的间隔（tick）。 */
export const SPAWN_STAGGER_TICKS = 5;

/* ------------------------------ 配装 ------------------------------ */

/** 固定预设配装：雨燕身 + 鸵鸟腿 + 螳螂镰刀臂 + 啄木鸟钻喙 + 蝎子毒尾 + 犀牛独角。 */
export const ARENA_LOADOUT: Readonly<Record<SlotId, readonly string[]>> = {
  body: ['body.swift'],
  legs: ['legs.ostrich'],
  wings: ['wings.mantis'],
  beak: ['beak.woodpecker'],
  tail: ['tail.scorpion'],
  crest: ['crest.rhino'],
};

export function arenaCreature(): Creature {
  let c = createCreature('arena-chick');
  for (const slot of Object.keys(ARENA_LOADOUT) as SlotId[]) {
    for (const defId of ARENA_LOADOUT[slot]) {
      const r = applyEdit(c, { type: 'equipOrUpgrade', slot, defId });
      if (r.ok) c = r.creature;
    }
  }
  return c;
}

/* ------------------------------ 状态 ------------------------------ */

export type ArenaPhase = 'start' | 'fight' | 'intermission' | 'won' | 'lost';

export interface ArenaInput {
  /** 移动方向（长度会被限制到 1）；给了 target 时忽略。 */
  x: number;
  z: number;
  /** 点地移动：走到这个点为止（按住拖动时持续更新）。 */
  target: { x: number; z: number } | null;
  /**
   * 「新的一次点击 / 按键」：只在按下的那个 tick 给一次（单位方向）。
   * 用来做「移动指令优先打断连招」「后空翻」「双击冲刺」。
   */
  pulse: { x: number; z: number } | null;
  /** 移动端触控专用：固定冲刺按钮触发（可选，沿当前移动/面朝方向直接冲刺，与双击冲刺共用冷却）。 */
  dash?: boolean;
}

export const IDLE_INPUT: ArenaInput = { x: 0, z: 0, target: null, pulse: null };

export interface PendingSpawn {
  kind: EnemyKind;
  at: number;
  x: number;
  z: number;
}

export interface ArenaState {
  tick: number;
  seed: number;
  phase: ArenaPhase;
  /** 当前波次（1 起）；0 表示还没开始。 */
  wave: number;
  player: PlayerState;
  enemies: EnemyState[];
  feathers: Feather[];
  pending: PendingSpawn[];
  phaseTicks: number;
  kills: number;
  nextId: number;
  rngState: number;
}

export type ArenaEvent =
  | { type: 'combo'; step: number; weapon: AttackWeapon; x: number; z: number; fx: number; fz: number }
  | { type: 'hit'; x: number; z: number; y: number; damage: number; heavy: boolean; killed: boolean; targetId: number }
  | { type: 'kill'; x: number; z: number; kind: EnemyKind; targetId: number }
  | { type: 'hurt'; x: number; z: number; damage: number }
  | { type: 'spawn'; x: number; z: number; kind: EnemyKind }
  | { type: 'wave'; wave: number; total: number }
  | { type: 'dodge'; kind: DodgeKind; x: number; z: number; dx: number; dz: number }
  | { type: 'feather'; x: number; z: number; dx: number; dz: number }
  | { type: 'featherHit'; x: number; z: number; damage: number; targetId: number; killed: boolean }
  | { type: 'end'; result: 'won' | 'lost' };

/* ------------------------------ 工具 ------------------------------ */

function rngNext(s: number): number {
  let t = (s + 0x6d2b79f5) >>> 0;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) >>> 0;
}

function random(s: ArenaState): number {
  s.rngState = rngNext(s.rngState);
  return s.rngState / 4294967296;
}

export function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

function len(x: number, z: number): number {
  return Math.hypot(x, z);
}

function norm(x: number, z: number): { x: number; z: number } {
  const l = len(x, z);
  return l < 1e-6 ? { x: 0, z: 0 } : { x: x / l, z: z / l };
}

const DODGE_DIST: Readonly<Record<DodgeKind, number>> = { dash: DODGE_DASH.dist, backflip: DODGE_BACKFLIP.dist };

export function armorMitigation(def: number): number {
  return 100 / (100 + Math.max(0, def) * 5);
}

/** 还能被攻击 / 索敌的敌人。 */
function targetable(e: EnemyState): boolean {
  return e.state !== 'dead' && e.state !== 'spawn';
}

function nearestEnemy(s: ArenaState, maxDist: number): EnemyState | null {
  const p = s.player;
  let best: EnemyState | null = null;
  let bestD = maxDist;
  for (const e of s.enemies) {
    if (!targetable(e)) continue;
    const d = len(e.x - p.x, e.z - p.z) - e.radius;
    if (d < bestD) {
      bestD = d;
      best = e;
    }
  }
  return best;
}

/* ------------------------------ 创建 ------------------------------ */

export function createArena(seed = 1): ArenaState {
  return {
    tick: 0,
    seed,
    phase: 'start',
    wave: 0,
    player: {
      x: 0,
      z: 0,
      dx: 0,
      dz: 0,
      hp: PLAYER_BASE.hp,
      maxHp: PLAYER_BASE.hp,
      atk: PLAYER_BASE.atk,
      def: PLAYER_BASE.def,
      speed: PLAYER_BASE.speed,
      fx: 1,
      fz: 0,
      moving: false,
      combo: -1,
      phase: 'none',
      phaseTicks: 0,
      targetId: -1,
      ranged: 0,
      rangedRecover: 0,
      rangedCd: 0,
      rangedTargetId: -1,
      lastStep: COMBO_STEPS.length - 1,
      lastAttackTick: -999,
      invuln: 0,
      dodge: null,
      dodgeCd: 0,
      attackHold: 0,
      lastPulseTick: -999,
      lastPulseX: 0,
      lastPulseZ: 0,
    },
    enemies: [],
    feathers: [],
    pending: [],
    phaseTicks: START_DELAY_TICKS,
    kills: 0,
    nextId: 1,
    rngState: seed >>> 0,
  };
}

function spawnPoint(s: ArenaState): { x: number; z: number } {
  const p = s.player;
  const lim = ARENA_HALF - 1;
  for (let i = 0; i < 8; i += 1) {
    const a = random(s) * Math.PI * 2;
    const d = SPAWN_MIN_DIST + random(s) * (SPAWN_MAX_DIST - SPAWN_MIN_DIST);
    const x = clamp(p.x + Math.cos(a) * d, -lim, lim);
    const z = clamp(p.z + Math.sin(a) * d, -lim, lim);
    if (len(x - p.x, z - p.z) >= SPAWN_MIN_DIST - 1.5) return { x, z };
  }
  return { x: -lim, z: -lim };
}

function queueWave(s: ArenaState, events: ArenaEvent[]): void {
  const spec = WAVES[(s.wave - 1) % WAVES.length];
  let i = 0;
  let total = 0;
  for (const entry of spec.entries) {
    for (let n = 0; n < entry.count; n += 1) {
      const pt = spawnPoint(s);
      s.pending.push({ kind: entry.kind, at: s.tick + i * SPAWN_STAGGER_TICKS, x: pt.x, z: pt.z });
      i += 1;
      total += 1;
    }
  }
  s.phase = 'fight';
  events.push({ type: 'wave', wave: s.wave, total });
}

/* ------------------------------ 主循环 ------------------------------ */

/**
 * 推进一个 tick。就地修改 state，并把表现层关心的事件推入 events。
 * phase 为 'won' / 'lost' 时不再推进。
 */
export function stepArena(s: ArenaState, input: ArenaInput, events: ArenaEvent[] = []): ArenaEvent[] {
  if (s.phase === 'won' || s.phase === 'lost') return events;
  s.tick += 1;
  updatePlayer(s, input, events);
  updateFeathers(s, events);
  updatePending(s, events);
  updateEnemies(s, events);
  resolveFlow(s, events);
  return events;
}

function updatePlayer(s: ArenaState, input: ArenaInput, events: ArenaEvent[]): void {
  const p = s.player;
  // 点地移动优先
  if (input.target) {
    const t = input.target;
    const d = len(t.x - p.x, t.z - p.z);
    if (d > 0.1) {
      input = { x: (t.x - p.x) / d, z: (t.z - p.z) / d, target: t, pulse: input.pulse, dash: input.dash };
    } else {
      input = input.dash ? { ...IDLE_INPUT, dash: true } : IDLE_INPUT;
    }
  }
  const inLen = Math.min(1, len(input.x, input.z));
  const dir = norm(input.x, input.z);
  let moveScale = 1;
  let vx = dir.x * inLen;
  let vz = dir.z * inLen;

  if (p.invuln > 0) p.invuln -= 1;
  if (p.dodgeCd > 0) p.dodgeCd -= 1;
  if (p.attackHold > 0) p.attackHold -= 1;

  // ---- 闪避进行中：按缓出曲线位移，无敌，忽略其他输入 ----
  if (p.dodge) {
    const d = p.dodge;
    const n = d.total;
    const elapsed = d.total - d.ticks; // 0..n-1
    // 离散线性缓出：v_i = 2·D·rate·(n - i - 0.5) / n²，n 步位移之和恰好等于 D
    const v = (2 * DODGE_DIST[d.kind] * ARENA_TICK_RATE * (n - elapsed - 0.5)) / (n * n);
    p.dx = d.dx * v;
    p.dz = d.dz * v;
    p.x += p.dx / ARENA_TICK_RATE;
    p.z += p.dz / ARENA_TICK_RATE;
    p.fx = d.dx;
    p.fz = d.dz;
    p.moving = true;
    d.ticks -= 1;
    if (d.ticks <= 0) {
      p.dodge = null;
      p.dodgeCd = DODGE_COOLDOWN;
    }
    const limD = ARENA_HALF - PLAYER_RADIUS;
    p.x = clamp(p.x, -limD, limD);
    p.z = clamp(p.z, -limD, limD);
    return;
  }

  // ---- 移动端触控独立冲刺按钮（与双击冲刺共用冷却与位移曲线） ----
  if (input.dash && p.dodgeCd <= 0) {
    const d = inLen > 0.05 ? dir : norm(p.fx, p.fz);
    const dx = d.x === 0 && d.z === 0 ? 1 : d.x;
    const dz = d.x === 0 && d.z === 0 ? 0 : d.z;
    p.dodge = { kind: 'dash', ticks: DODGE_DASH.ticks, total: DODGE_DASH.ticks, dx, dz };
    p.combo = -1;
    p.phase = 'none';
    p.ranged = 0;
    p.rangedRecover = 0;
    p.attackHold = MOVE_INTENT_TICKS;
    events.push({ type: 'dodge', kind: 'dash', x: p.x, z: p.z, dx, dz });
  } else if (input.pulse) {
    // ---- 新的一次点击 / 按键 ----
    const now = s.tick;
    const dx = input.pulse.x;
    const dz = input.pulse.z;
    const canDodge = p.dodgeCd <= 0;
    const inCombat = p.combo >= 0 || nearestEnemy(s, COMBAT_RANGE) !== null;
    const backAngle = Math.acos(clamp(dx * p.fx + dz * p.fz, -1, 1));
    const doubleTap = now - p.lastPulseTick <= DOUBLE_TAP_TICKS
      && Math.acos(clamp(dx * p.lastPulseX + dz * p.lastPulseZ, -1, 1)) <= DOUBLE_TAP_ANGLE;

    if (canDodge && doubleTap) {
      // 双击同方向：冲刺（意图最明确，优先级最高）
      p.dodge = { kind: 'dash', ticks: DODGE_DASH.ticks, total: DODGE_DASH.ticks, dx, dz };
      p.combo = -1;
      p.phase = 'none';
      p.ranged = 0;
      p.rangedRecover = 0;
      events.push({ type: 'dodge', kind: 'dash', x: p.x, z: p.z, dx, dz });
    } else if (canDodge && inCombat && backAngle > BACKWARD_ANGLE) {
      // 后空翻：交战中往身后点
      p.dodge = { kind: 'backflip', ticks: DODGE_BACKFLIP.ticks, total: DODGE_BACKFLIP.ticks, dx, dz };
      p.combo = -1;
      p.phase = 'none';
      p.ranged = 0;
      p.rangedRecover = 0;
      events.push({ type: 'dodge', kind: 'backflip', x: p.x, z: p.z, dx, dz });
    } else {
      // 普通点击：立刻打断连招 / 发射，移动优先
      p.combo = -1;
      p.phase = 'none';
      p.ranged = 0;
      p.rangedRecover = 0;
    }
    p.lastPulseTick = now;
    p.lastPulseX = dx;
    p.lastPulseZ = dz;
    // 移动意图：短暂不起新招，保证点击后一定先走
    p.attackHold = MOVE_INTENT_TICKS;
  }

  if (p.rangedCd > 0) p.rangedCd -= 1;

  // ---- 羽毛弹：手里没活、没在赶路、敌人在中距离 → 抬翅发射 ----
  if (p.combo < 0 && p.ranged === 0 && p.rangedRecover > 0) {
    p.rangedRecover -= 1;
    moveScale = 0.4;
  }
  if (p.combo < 0 && p.ranged > 0) {
    moveScale = 0.2;
    p.ranged -= 1;
    const target = s.enemies.find((e) => e.id === p.rangedTargetId);
    if (target && targetable(target)) {
      const d = norm(target.x - p.x, target.z - p.z);
      p.fx = d.x;
      p.fz = d.z;
    }
    if (p.ranged <= 0) {
      fireFeathers(s, events);
      p.rangedRecover = FEATHER.recover;
      p.rangedCd = FEATHER.interval;
    }
  }

  // ---- 连招 ----
  if (p.combo >= 0) {
    // 玩家正在主动移动 → 保留大部分移速，不显得被连招「粘住」
    if (inLen > 0.2 && p.phase !== 'recover') moveScale = MOVE_PRIORITY_SCALE;
    const step = COMBO_STEPS[p.combo];
    const target = s.enemies.find((e) => e.id === p.targetId);
    const alive = target && target.state !== 'dead' ? target : null;
    if (!(inLen > 0.2)) moveScale = p.phase === 'recover' ? 0.6 : 0.15;

    if (p.phase === 'windup') {
      // 起手时朝目标转身，距离不够就小幅追击
      if (alive && targetable(alive)) {
        const d = norm(alive.x - p.x, alive.z - p.z);
        p.fx = d.x;
        p.fz = d.z;
        const dist = len(alive.x - p.x, alive.z - p.z) - alive.radius;
        // 只有够不着时才小幅追击，够得着就原地打（不往前飘）
        if (dist > step.range) {
          vx += d.x * 0.35;
          vz += d.z * 0.35;
        }
      }
      if (p.phaseTicks <= 0) {
        // 突进：只补「够不着」的那一段距离，上限是该招的 lunge；在范围内不位移
        if (alive && targetable(alive)) {
          const d = norm(alive.x - p.x, alive.z - p.z);
          const gap = len(alive.x - p.x, alive.z - p.z) - alive.radius - step.range * 0.75;
          const push = Math.min(step.lunge, Math.max(0, gap));
          p.x += d.x * push;
          p.z += d.z * push;
        }
        p.phase = 'active';
        p.phaseTicks = step.active;
        events.push({ type: 'combo', step: p.combo, weapon: step.weapon, x: p.x, z: p.z, fx: p.fx, fz: p.fz });
        applyHits(s, step, events);
      }
    } else if (p.phase === 'active') {
      if (p.phaseTicks <= 0) {
        p.phase = 'recover';
        p.phaseTicks = step.recover;
      }
    } else if (p.phase === 'recover' && p.phaseTicks <= 0) {
      p.combo = -1;
      p.phase = 'none';
    }
    p.phaseTicks -= 1;
  }

  // 没在攻击 → 自动索敌（刚点过地不起新招；正在赶路时只有贴脸才起手，移动优先）
  if (p.combo < 0 && p.ranged <= 0 && p.rangedRecover <= 0 && p.attackHold <= 0) {
    const target = nearestEnemy(s, inLen > 0.2 ? AUTO_ATTACK_RANGE * 0.62 : AUTO_ATTACK_RANGE);
    // 远程：站定时，最近的敌人在 MELEE_RANGE ~ FEATHER.range 之间 → 发射羽毛
    if (!target && inLen <= 0.2 && p.rangedCd <= 0) {
      const far = nearestEnemy(s, FEATHER.range);
      if (far && len(far.x - p.x, far.z - p.z) - far.radius > MELEE_RANGE) {
        const d = norm(far.x - p.x, far.z - p.z);
        p.fx = d.x;
        p.fz = d.z;
        p.ranged = FEATHER.windup;
        p.rangedTargetId = far.id;
        p.rangedCd = FEATHER.interval + FEATHER.windup;
      }
    }
    if (target) {
      const next = s.tick - p.lastAttackTick > COMBO_RESET_TICKS ? 0 : (p.lastStep + 1) % COMBO_STEPS.length;
      const d = norm(target.x - p.x, target.z - p.z);
      p.fx = d.x;
      p.fz = d.z;
      p.combo = next;
      p.lastStep = next;
      p.phase = 'windup';
      p.phaseTicks = COMBO_STEPS[next].windup;
      p.targetId = target.id;
      p.lastAttackTick = s.tick;
    }
  }
  if (p.combo < 0 && p.ranged <= 0) {
    if (inLen > 0.01) {
      p.fx = dir.x;
      p.fz = dir.z;
    } else {
      const t = nearestEnemy(s, 99);
      if (t) {
        const d = norm(t.x - p.x, t.z - p.z);
        p.fx = d.x;
        p.fz = d.z;
      }
    }
  }

  const speed = p.speed * moveScale;
  p.dx = vx * speed;
  p.dz = vz * speed;
  const lim = ARENA_HALF - PLAYER_RADIUS;
  p.x = clamp(p.x + p.dx * (1 / ARENA_TICK_RATE), -lim, lim);
  p.z = clamp(p.z + p.dz * (1 / ARENA_TICK_RATE), -lim, lim);
  p.moving = inLen > 0.01 || p.combo >= 0;
}

function applyHits(s: ArenaState, step: ComboStep, events: ArenaEvent[]): void {
  const p = s.player;
  for (const e of s.enemies) {
    if (!targetable(e)) continue;
    const ex = e.x - p.x;
    const ez = e.z - p.z;
    const dist = len(ex, ez) - e.radius;
    if (dist > step.range) continue;
    if (step.arc < Math.PI) {
      const ang = Math.acos(clamp((ex * p.fx + ez * p.fz) / Math.max(1e-6, len(ex, ez)), -1, 1));
      if (ang > step.arc) continue;
    }
    const d = norm(ex, ez);
    const damage = Math.round(p.atk * step.mult);
    e.hp -= damage;
    e.kx = d.x * step.knock;
    e.kz = d.z * step.knock;
    if (step.launch > 0) {
      e.y = Math.max(e.y, 0.01);
      e.vy = step.launch;
    }
    const killed = e.hp <= 0;
    if (killed) {
      e.state = 'dead';
      e.stateTicks = 0;
      e.hp = 0;
      s.kills += 1;
      events.push({ type: 'kill', x: e.x, z: e.z, kind: e.kind, targetId: e.id });
    } else {
      e.state = 'hurt';
      e.stateTicks = step.stun;
    }
    const heavy = step === COMBO_STEPS[COMBO_STEPS.length - 1];
    events.push({ type: 'hit', x: e.x, z: e.z, y: e.y, damage, heavy, killed, targetId: e.id });
  }
}

function fireFeathers(s: ArenaState, events: ArenaEvent[]): void {
  const p = s.player;
  const base = Math.atan2(-p.fz, p.fx);
  for (let i = 0; i < FEATHER.count; i += 1) {
    const k = FEATHER.count === 1 ? 0 : i / (FEATHER.count - 1) - 0.5;
    const a = base + k * FEATHER.spread;
    const dx = Math.cos(a);
    const dz = -Math.sin(a);
    s.feathers.push({
      id: s.nextId,
      x: p.x + dx * 0.6,
      z: p.z + dz * 0.6,
      dx,
      dz,
      left: FEATHER.range,
      dmg: Math.max(1, Math.round(p.atk * FEATHER.mult)),
    });
    s.nextId += 1;
    events.push({ type: 'feather', x: p.x, z: p.z, dx, dz });
  }
}

function updateFeathers(s: ArenaState, events: ArenaEvent[]): void {
  const step = FEATHER.speed / ARENA_TICK_RATE;
  const alive: Feather[] = [];
  for (const f of s.feathers) {
    if (f.left <= 0) continue;
    f.x += f.dx * step;
    f.z += f.dz * step;
    f.left -= step;
    let hit = false;
    for (const e of s.enemies) {
      if (!targetable(e)) continue;
      if (len(e.x - f.x, e.z - f.z) <= e.radius + FEATHER_HIT_RADIUS) {
        e.hp -= f.dmg;
        e.kx = f.dx * 1.2;
        e.kz = f.dz * 1.2;
        const killed = e.hp <= 0;
        if (killed) {
          e.state = 'dead';
          e.stateTicks = 0;
          e.hp = 0;
          s.kills += 1;
          events.push({ type: 'kill', x: e.x, z: e.z, kind: e.kind, targetId: e.id });
        } else if (e.state !== 'hurt') {
          e.state = 'hurt';
          e.stateTicks = 4;
        }
        events.push({ type: 'featherHit', x: f.x, z: f.z, damage: f.dmg, targetId: e.id, killed });
        hit = true;
        break;
      }
    }
    if (!hit && Math.abs(f.x) <= ARENA_HALF && Math.abs(f.z) <= ARENA_HALF) alive.push(f);
  }
  s.feathers = alive;
}

function updatePending(s: ArenaState, events: ArenaEvent[]): void {
  if (s.pending.length === 0) return;
  const rest: PendingSpawn[] = [];
  for (const sp of s.pending) {
    if (sp.at > s.tick) {
      rest.push(sp);
      continue;
    }
    const def = ENEMY_DEFS[sp.kind];
    const p = s.player;
    const d = norm(p.x - sp.x, p.z - sp.z);
    s.enemies.push({
      id: s.nextId,
      kind: def.kind,
      name: def.name,
      x: sp.x,
      z: sp.z,
      hp: def.hp,
      maxHp: def.hp,
      atk: def.atk,
      speed: def.speed,
      radius: def.radius,
      fx: d.x,
      fz: d.z,
      state: 'spawn',
      stateTicks: SPAWN_TICKS,
      kx: 0,
      kz: 0,
      y: 0,
      vy: 0,
      moving: false,
    });
    s.nextId += 1;
    events.push({ type: 'spawn', x: sp.x, z: sp.z, kind: def.kind });
  }
  s.pending = rest;
}

function updateEnemies(s: ArenaState, events: ArenaEvent[]): void {
  const p = s.player;
  const dt = 1 / ARENA_TICK_RATE;
  const list = s.enemies;

  for (const e of list) {
    if (e.state === 'dead') {
      e.stateTicks += 1;
      continue;
    }
    // 击退位移 + 衰减
    e.x += e.kx * dt;
    e.z += e.kz * dt;
    e.kx *= 0.82;
    e.kz *= 0.82;
    e.moving = false;

    // 挑飞：在空中时一直处于硬直，落地后若硬直已结束才恢复
    if (e.y > 0 || e.vy !== 0) {
      e.vy -= GRAVITY * dt;
      e.y += e.vy * dt;
      if (e.y <= 0) {
        e.y = 0;
        e.vy = 0;
        if (e.state === 'hurt' && e.stateTicks <= 0) e.state = 'chase';
      }
      continue;
    }

    if (e.state === 'spawn') {
      e.stateTicks -= 1;
      if (e.stateTicks <= 0) {
        e.state = 'chase';
        e.stateTicks = 0;
      }
      continue;
    }
    if (e.state === 'hurt') {
      e.stateTicks -= 1;
      if (e.stateTicks <= 0) e.state = 'chase';
      continue;
    }

    const ex = p.x - e.x;
    const ez = p.z - e.z;
    const d = norm(ex, ez);
    const dist = len(ex, ez) - PLAYER_RADIUS - e.radius;

    if (e.state === 'chase') {
      e.fx = d.x;
      e.fz = d.z;
      if (dist <= 0.25) {
        e.state = 'windup';
        e.stateTicks = ENEMY_WINDUP_TICKS;
      } else {
        e.x += d.x * e.speed * dt;
        e.z += d.z * e.speed * dt;
        e.moving = true;
      }
    } else if (e.state === 'windup') {
      e.stateTicks -= 1;
      if (e.stateTicks <= 0) {
        e.state = 'strike';
        e.stateTicks = ENEMY_STRIKE_TICKS;
        // 出手瞬间结算：还在范围内才打得到
        const reach = ENEMY_REACH + e.radius;
        if (len(p.x - e.x, p.z - e.z) <= reach && p.invuln <= 0 && !p.dodge) {
          const damage = Math.max(1, Math.round(e.atk * armorMitigation(p.def)));
          p.hp = Math.max(0, p.hp - damage);
          p.invuln = PLAYER_HURT_INVULN;
          events.push({ type: 'hurt', x: p.x, z: p.z, damage });
        }
      }
    } else if (e.state === 'strike') {
      e.stateTicks -= 1;
      if (e.stateTicks <= 0) {
        e.state = 'recover';
        e.stateTicks = ENEMY_RECOVER_TICKS;
      }
    } else if (e.state === 'recover') {
      e.stateTicks -= 1;
      if (e.stateTicks <= 0) e.state = 'chase';
    }
  }

  // 分离：避免叠在一起
  const n = list.length;
  for (let i = 0; i < n; i += 1) {
    const a = list[i];
    if (!targetable(a)) continue;
    for (let j = i + 1; j < n; j += 1) {
      const b = list[j];
      if (!targetable(b)) continue;
      const dx = b.x - a.x;
      const dz = b.z - a.z;
      const min = a.radius + b.radius;
      const l = len(dx, dz);
      if (l < min && l > 1e-5) {
        const push = (min - l) * 0.5;
        const ux = dx / l;
        const uz = dz / l;
        a.x -= ux * push;
        a.z -= uz * push;
        b.x += ux * push;
        b.z += uz * push;
      } else if (l <= 1e-5) {
        b.x += 0.01;
      }
    }
  }
  // 不推进玩家身体
  for (const e of list) {
    if (!targetable(e)) continue;
    const dx = e.x - p.x;
    const dz = e.z - p.z;
    const min = e.radius + PLAYER_RADIUS;
    const l = len(dx, dz);
    if (l < min && l > 1e-5) {
      const ux = dx / l;
      const uz = dz / l;
      const push = min - l;
      e.x += ux * push;
      e.z += uz * push;
    }
  }
  for (const e of list) {
    const lim = ARENA_HALF - e.radius;
    e.x = clamp(e.x, -lim, lim);
    e.z = clamp(e.z, -lim, lim);
  }
  // 清掉播完消散的尸体
  if (list.some((e) => e.state === 'dead' && e.stateTicks > DEATH_TICKS)) {
    s.enemies = list.filter((e) => !(e.state === 'dead' && e.stateTicks > DEATH_TICKS));
  }
}

function resolveFlow(s: ArenaState, events: ArenaEvent[]): void {
  const p = s.player;
  if (p.hp <= 0) {
    s.phase = 'lost';
    events.push({ type: 'end', result: 'lost' });
    return;
  }
  if (s.phase === 'start' || s.phase === 'intermission') {
    s.phaseTicks -= 1;
    if (s.phaseTicks <= 0) {
      s.wave += 1;
      queueWave(s, events);
    }
    return;
  }
  if (s.phase === 'fight' && s.pending.length === 0 && !s.enemies.some((e) => e.state !== 'dead')) {
    if (s.wave >= ARENA_WAVES) {
      s.phase = 'won';
      events.push({ type: 'end', result: 'won' });
    } else {
      s.phase = 'intermission';
      s.phaseTicks = INTERMISSION_TICKS;
    }
  }
}

/* ------------------------------ 查询 ------------------------------ */

export interface ArenaSummary {
  result: 'won' | 'lost' | 'ongoing';
  ticks: number;
  kills: number;
  remainingHp: number;
  maxHp: number;
}

export function arenaSummary(s: ArenaState): ArenaSummary {
  const result = s.phase === 'won' ? 'won' : s.phase === 'lost' ? 'lost' : 'ongoing';
  return { result, ticks: s.tick, kills: s.kills, remainingHp: s.player.hp, maxHp: s.player.maxHp };
}

/** 轻量校验和：用于确定性测试与回放比对。 */
export function arenaHash(s: ArenaState): string {
  const p = s.player;
  let h = 2166136261 >>> 0;
  const mix = (v: number): void => {
    h = Math.imul(h ^ (Math.round(v * 1000) | 0), 16777619) >>> 0;
  };
  mix(s.tick);
  mix(p.x);
  mix(p.z);
  mix(p.hp);
  mix(p.combo);
  mix(p.dodge ? 1 : 0);
  mix(p.ranged);
  mix(s.feathers.length);
  for (const e of s.enemies) {
    mix(e.id);
    mix(e.x);
    mix(e.z);
    mix(e.hp);
    mix(e.state.length);
  }
  return h.toString(16).padStart(8, '0');
}
