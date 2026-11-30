/**
 * 万坤封神榜排位（A 负责，08 §3/§4/§6 + 09 §6.1）
 * ---------------------------------------------------------------
 * 7 段位、段位基础胜/负分、3 连胜加分、关档池衰减、升级降段保护、
 * 4 周赛季、每日 3 场低保。纯函数，不写存档。
 */

import type { EconomySave } from './economy';
import type { SnapshotPool } from './snapshot';

export interface DivisionDef {
  readonly order: number;
  readonly id: string;
  readonly name: { zh: string; en: string };
  readonly min: number;
  readonly max: number | null;
  /** 基础胜分。 */
  readonly win: number;
  /** 基础负分（0 表示战败不扣）。 */
  readonly loss: number;
  /** 3 连胜额外加分；0 = 无连胜加成。 */
  readonly streakBonus: number;
  /** 本段位各关档池的胜分倍率（09 §6.1）。 */
  readonly poolWinMultiplier: Readonly<Record<SnapshotPool, number>>;
}

/** 09 §6.1 的 7 段位表。 */
export const DIVISIONS: readonly DivisionDef[] = [
  {
    order: 1,
    id: 'hatchling',
    name: { zh: '破壳练习生', en: 'Hatchling' },
    min: 0,
    max: 299,
    win: 30,
    loss: 0,
    streakBonus: 10,
    poolWinMultiplier: { novice: 1, advanced: 1, peak: 1 },
  },
  {
    order: 2,
    id: 'shallows',
    name: { zh: '浅滩小鸡仔', en: 'Shallows Chick' },
    min: 300,
    max: 599,
    win: 26,
    loss: 10,
    streakBonus: 8,
    poolWinMultiplier: { novice: 1, advanced: 1, peak: 1 },
  },
  {
    order: 3,
    id: 'ironfeather',
    name: { zh: '铁羽练习王', en: 'Ironfeather' },
    min: 600,
    max: 999,
    win: 25,
    loss: 14,
    streakBonus: 8,
    poolWinMultiplier: { novice: 0.5, advanced: 1, peak: 1 },
  },
  {
    order: 4,
    id: 'chimera',
    name: { zh: '奇美拉猛禽', en: 'Chimera Raptor' },
    min: 1000,
    max: 1499,
    win: 24,
    loss: 18,
    streakBonus: 8,
    poolWinMultiplier: { novice: 0, advanced: 1, peak: 1 },
  },
  {
    order: 5,
    id: 'mecha',
    name: { zh: '暴走机甲坤', en: 'Rampage Mecha' },
    min: 1500,
    max: 1999,
    win: 22,
    loss: 20,
    streakBonus: 6,
    poolWinMultiplier: { novice: 0, advanced: 0.5, peak: 1 },
  },
  {
    order: 6,
    id: 'overlord',
    name: { zh: '界域霸主坤', en: 'Domain Overlord' },
    min: 2000,
    max: 2499,
    win: 20,
    loss: 22,
    streakBonus: 5,
    poolWinMultiplier: { novice: 0, advanced: 0, peak: 1 },
  },
  {
    order: 7,
    id: 'apex',
    name: { zh: '万坤封神 · 巅峰榜', en: 'Apex Leaderboard' },
    min: 2500,
    max: null,
    win: 20,
    loss: 22,
    streakBonus: 0,
    poolWinMultiplier: { novice: 0, advanced: 0, peak: 1 },
  },
];

export function divisionFor(score: number): DivisionDef {
  const s = Math.max(0, Math.round(Number.isFinite(score) ? score : 0));
  for (let i = DIVISIONS.length - 1; i >= 0; i -= 1) {
    if (s >= DIVISIONS[i].min) return DIVISIONS[i];
  }
  return DIVISIONS[0];
}

export interface DailyRankState {
  day: string;
  matches: number;
  claimed: boolean;
}

export interface RankState {
  score: number;
  wins: number;
  losses: number;
  streak: number;
  demotionShield: number;
  daily: DailyRankState;
  reachedDivisions?: readonly number[];
}

export function defaultRankState(): RankState {
  return {
    score: 0,
    wins: 0,
    losses: 0,
    streak: 0,
    demotionShield: 0,
    daily: { day: '', matches: 0, claimed: false },
    reachedDivisions: [1],
  };
}

/** 每赛季首次到达的大段位奖励（09 §7.1；本批仅数据，不在 applyMatch 发源质）。 */
export const DIVISION_FIRST_REACH_SOURCE: Readonly<Record<number, number>> = {
  2: 80,
  3: 120,
  4: 180,
  5: 240,
  6: 320,
  7: 450,
};

/** 09 §6.1 没有给“分差 → 具体加减分”的映射：这里用 ±150 分差线性映射到 ±12~±28，待确认。 */
export const APEX_ELO_RANGE = 150;
export const APEX_MIN_DELTA = 12;
export const APEX_MAX_DELTA = 28;

function apexStrength(myScore: number, opponentScore: number): number {
  const diff = Math.max(-APEX_ELO_RANGE, Math.min(APEX_ELO_RANGE, opponentScore - myScore));
  return (diff / APEX_ELO_RANGE + 1) / 2; // 0 = 对手更弱，1 = 对手更强
}

/** 巅峰榜胜利：对手越强 + 分越高（+12~+28）。 */
export function apexWinDelta(myScore: number, opponentScore: number): number {
  const s = apexStrength(myScore, opponentScore);
  return Math.round(APEX_MIN_DELTA + s * (APEX_MAX_DELTA - APEX_MIN_DELTA));
}

/** 巅峰榜战败：对手越弱扣得越多（12~28，返回正数，由调用方取负）。 */
export function apexLossMagnitude(myScore: number, opponentScore: number): number {
  const s = apexStrength(myScore, opponentScore);
  return Math.round(APEX_MAX_DELTA - s * (APEX_MAX_DELTA - APEX_MIN_DELTA));
}

/** 兼容别名：巅峰榜胜利增量。 */
export function apexDelta(myScore: number, opponentScore: number): number {
  return apexWinDelta(myScore, opponentScore);
}

export type MatchOutcome = 'win' | 'lose' | 'draw';

export interface RankSave {
  readonly rank?: Partial<RankState>;
}

export interface RankMatchOptions {
  /** 本场使用的关档池；缺省 peak（B 应传实际池）。 */
  readonly pool?: SnapshotPool;
  /** 巅峰榜 Elo 差用的对手 score。 */
  readonly opponentScore?: number;
  readonly dateKey?: string;
}

export interface MatchResult {
  readonly score: number;
  readonly delta: number;
  readonly division: DivisionDef;
  readonly streak: number;
  readonly demotionShieldUsed: boolean;
}

function normalizeRank(rank: Partial<RankState> | undefined): RankState {
  const base = defaultRankState();
  if (!rank) return base;
  return {
    score: Math.max(0, Math.round(Number.isFinite(rank.score) ? (rank.score as number) : 0)),
    wins: Math.max(0, Math.round(rank.wins ?? 0)),
    losses: Math.max(0, Math.round(rank.losses ?? 0)),
    streak: Math.max(0, Math.round(rank.streak ?? 0)),
    demotionShield: Math.max(0, Math.round(rank.demotionShield ?? 0)),
    daily:
      typeof rank.daily === 'object' && rank.daily !== null
        ? {
            day: typeof rank.daily.day === 'string' ? rank.daily.day : '',
            matches: Math.max(0, Math.round(rank.daily.matches ?? 0)),
            claimed: rank.daily.claimed === true,
          }
        : { day: '', matches: 0, claimed: false },
    reachedDivisions: Array.isArray(rank.reachedDivisions) ? [...rank.reachedDivisions] : [1],
  };
}

/**
 * 纯函数：应用一场排位结果（09 §6.1）。
 * - 按当前段位取基础胜/负分、3 连胜加分；
 * - 按关档池乘胜分倍率（初级池在铁羽减半、奇美拉起为 0 等）；
 * - 巅峰榜按 Elo 分差线性 +12~+28 / -12~-28（映射待确认）；
 * - 破壳练习生战败不扣分；升段后 2 场降段保护。
 */
export function applyMatch(
  save: RankSave,
  outcome: MatchOutcome,
  opts: RankMatchOptions = {},
): MatchResult {
  const prev = normalizeRank(save.rank);
  const prevDivision = divisionFor(prev.score);
  const pool = opts.pool ?? 'peak';
  let score = prev.score;
  let delta = 0;
  let streak = prev.streak;
  let demotionShield = prev.demotionShield;
  let demotionShieldUsed = false;

  if (outcome === 'win') {
    streak = prev.streak + 1;
    if (prevDivision.order === 7) {
      if (pool === 'peak') delta = apexWinDelta(prev.score, opts.opponentScore ?? prev.score);
    } else {
      const base = prevDivision.win * (prevDivision.poolWinMultiplier[pool] ?? 0);
      const bonus = streak >= 3 ? prevDivision.streakBonus : 0;
      delta = Math.round(base) + bonus;
    }
    score += delta;
  } else if (outcome === 'lose') {
    streak = 0;
    if (prevDivision.order > 1 && prev.score > 0) {
      if (demotionShield > 0) {
        demotionShield -= 1;
        demotionShieldUsed = true;
      } else {
        delta =
          prevDivision.order === 7 && pool === 'peak'
            ? -apexLossMagnitude(prev.score, opts.opponentScore ?? prev.score)
            : -prevDivision.loss;
        score = Math.max(0, score + delta);
      }
    }
  }

  score = Math.max(0, Math.round(score));
  const nextDivision = divisionFor(score);
  if (nextDivision.order > prevDivision.order) {
    demotionShield = 2;
  }

  return {
    score,
    delta,
    division: nextDivision,
    streak,
    demotionShieldUsed,
  };
}

/** 4 周一个赛季；起点固定纪元（2026-01-01 UTC）。 */
export const SEASON_EPOCH_MS = Date.UTC(2026, 0, 1);
export const SEASON_LENGTH_MS = 28 * 24 * 60 * 60 * 1000;

export function seasonNumber(now: number | Date): number {
  const ms = now instanceof Date ? now.getTime() : Number(now);
  if (!Number.isFinite(ms)) return 1;
  return Math.max(1, Math.floor((ms - SEASON_EPOCH_MS) / SEASON_LENGTH_MS) + 1);
}

export const DAILY_MATCHES_REQUIRED = 3;
export const DAILY_REWARD_SOURCE = 60;

export interface DailyStatus {
  readonly day: string;
  readonly matches: number;
  readonly remaining: number;
  readonly canClaim: boolean;
  readonly claimed: boolean;
  readonly reward: number;
}

/** 每日 3 场参与低保；跨日自动重置计数。 */
export function dailyStatus(save: RankSave, todayKey: string): DailyStatus {
  const rank = normalizeRank(save.rank);
  const sameDay = rank.daily.day === todayKey;
  const matches = sameDay ? rank.daily.matches : 0;
  const claimed = sameDay ? rank.daily.claimed : false;
  return {
    day: todayKey,
    matches,
    remaining: Math.max(0, DAILY_MATCHES_REQUIRED - matches),
    canClaim: matches >= DAILY_MATCHES_REQUIRED && !claimed,
    claimed,
    reward: DAILY_REWARD_SOURCE,
  };
}

export type DailyClaimError = 'not_eligible' | 'already_claimed';

export interface DailyClaimOutcome {
  readonly save: EconomySave;
  readonly source: number;
  readonly error: DailyClaimError | null;
}

export function claimDailyReward(save: EconomySave, todayKey: string): DailyClaimOutcome {
  const source = Math.max(0, Math.round(save.source ?? 0));
  const status = dailyStatus({ rank: save.rank }, todayKey);
  if (status.claimed) return { save, source, error: 'already_claimed' };
  if (!status.canClaim) return { save, source, error: 'not_eligible' };
  const rank = normalizeRank(save.rank);
  return {
    save: {
      ...save,
      source: source + DAILY_REWARD_SOURCE,
      rank: {
        ...rank,
        daily: { day: todayKey, matches: rank.daily.matches, claimed: true },
      },
    },
    source: source + DAILY_REWARD_SOURCE,
    error: null,
  };
}

export function recordDailyMatch(save: RankSave, todayKey: string): RankState {
  const rank = normalizeRank(save.rank);
  const sameDay = rank.daily.day === todayKey;
  return {
    ...rank,
    daily: {
      day: todayKey,
      matches: (sameDay ? rank.daily.matches : 0) + 1,
      claimed: sameDay ? rank.daily.claimed : false,
    },
  };
}
