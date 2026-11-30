/**
 * 万坤封神榜排位（A 负责，08 §3/§4/§6，P-053~P-056）
 * ---------------------------------------------------------------
 * 7 段位、积分加减、3 连胜奖励、升级降段保护、4 周赛季、每日 3 场低保。
 * 纯函数：不写存档。文档未给的积分数值使用显式默认并标待确认。
 */

import type { EconomySave } from './economy';

export interface DivisionDef {
  readonly order: number;
  readonly id: string;
  readonly name: { zh: string; en: string };
  readonly min: number;
  /** null = 无上限。 */
  readonly max: number | null;
}

/** 08 §3 的 7 段位锚点。 */
export const DIVISIONS: readonly DivisionDef[] = [
  { order: 1, id: 'hatchling', name: { zh: '破壳练习生', en: 'Hatchling' }, min: 0, max: 299 },
  { order: 2, id: 'shallows', name: { zh: '浅滩小鸡仔', en: 'Shallows Chick' }, min: 300, max: 599 },
  { order: 3, id: 'ironfeather', name: { zh: '铁羽练习王', en: 'Ironfeather' }, min: 600, max: 999 },
  { order: 4, id: 'chimera', name: { zh: '奇美拉猛禽', en: 'Chimera Raptor' }, min: 1000, max: 1499 },
  { order: 5, id: 'mecha', name: { zh: '暴走机甲坤', en: 'Rampage Mecha' }, min: 1500, max: 1999 },
  { order: 6, id: 'overlord', name: { zh: '界域霸主坤', en: 'Domain Overlord' }, min: 2000, max: 2499 },
  { order: 7, id: 'apex', name: { zh: '万坤封神 · 巅峰榜', en: 'Apex Leaderboard' }, min: 2500, max: null },
];

export function divisionFor(score: number): DivisionDef {
  const s = Math.max(0, Math.round(Number.isFinite(score) ? score : 0));
  for (let i = DIVISIONS.length - 1; i >= 0; i -= 1) {
    const division = DIVISIONS[i];
    if (s >= division.min) return division;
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
  /** 剩余降段保护场次（升级后 2 场；1 次保护）。 */
  demotionShield: number;
  daily: DailyRankState;
  /** 已达成的段位首达奖励（order 列表）。 */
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

/** 文档明确：浅滩 +25 / -10；其它段位同样默认 +25 / -10（待确认）。 */
export const RANK_WIN_POINTS = 25;
export const RANK_LOSS_POINTS = -10;
/** 3 连胜起额外 +5（文档未给数值，暂定）。 */
export const STREAK_BONUS = 5;
export const STREAK_BONUS_FROM = 3;
export const PROMOTION_SHIELD_GAMES = 2;

export type MatchOutcome = 'win' | 'lose' | 'draw';

export interface RankSave {
  readonly rank?: Partial<RankState>;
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
    reachedDivisions: Array.isArray(rank.reachedDivisions)
      ? [...rank.reachedDivisions]
      : [1],
  };
}

/**
 * 纯函数：应用一场排位结果。
 * 破壳练习生战败不扣分；其余段位默认 +25 / -10；3 连胜起 +5。
 * 升段后 2 场失败不掉分（1 次降段保护，用 demotionShieldUsed 标记）。
 */
export function applyMatch(
  save: RankSave,
  outcome: MatchOutcome,
  _opts: { readonly dateKey?: string } = {},
): MatchResult {
  const prev = normalizeRank(save.rank);
  const prevDivision = divisionFor(prev.score);
  let score = prev.score;
  let delta = 0;
  let streak = prev.streak;
  let demotionShield = prev.demotionShield;
  let demotionShieldUsed = false;

  if (outcome === 'win') {
    streak = prev.streak + 1;
    delta = RANK_WIN_POINTS + (streak >= STREAK_BONUS_FROM ? STREAK_BONUS : 0);
    score += delta;
  } else if (outcome === 'lose') {
    streak = 0;
    if (prevDivision.order > 1 && prev.score > 0) {
      if (demotionShield > 0) {
        demotionShield -= 1;
        demotionShieldUsed = true;
      } else {
        delta = RANK_LOSS_POINTS;
        score = Math.max(0, score + delta);
      }
    }
  }
  // draw：不扣分、连胜不变。

  score = Math.max(0, Math.round(score));
  const nextDivision = divisionFor(score);
  if (nextDivision.order > prevDivision.order) {
    demotionShield = PROMOTION_SHIELD_GAMES;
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

/** 纯函数：领取每日 3 场低保（需外部把 rank 一起保存）。 */
export function claimDailyReward(save: EconomySave, todayKey: string): DailyClaimOutcome {
  const source = Math.max(0, Math.round(save.source ?? 0));
  const status = dailyStatus(
    { rank: save.rank },
    todayKey,
  );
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

/** 记录一场对决到每日计数（胜负都算参与），供 B 在 applyMatch 后调用。 */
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
