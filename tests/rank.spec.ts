import { describe, expect, it } from 'vitest';
import {
  DAILY_REWARD_SOURCE,
  DIVISIONS,
  SEASON_EPOCH_MS,
  SEASON_LENGTH_MS,
  applyMatch,
  claimDailyReward,
  dailyStatus,
  defaultRankState,
  divisionFor,
  recordDailyMatch,
  seasonNumber,
} from '../src/core';
import type { RankState } from '../src/core';

function rank(overrides: Partial<RankState> = {}): RankState {
  return { ...defaultRankState(), ...overrides };
}

describe('rank · 段位与积分', () => {
  it('7 段位锚点与 divisionFor', () => {
    expect(DIVISIONS).toHaveLength(7);
    expect(divisionFor(0).id).toBe('hatchling');
    expect(divisionFor(299).id).toBe('hatchling');
    expect(divisionFor(300).id).toBe('shallows');
    expect(divisionFor(999).id).toBe('ironfeather');
    expect(divisionFor(1000).id).toBe('chimera');
    expect(divisionFor(2500).id).toBe('apex');
    expect(divisionFor(9999).id).toBe('apex');
  });

  it('胜利 +25；破壳练习生战败不扣分；平局不扣分', () => {
    const win = applyMatch({ rank: rank({ score: 100 }) }, 'win');
    expect(win).toMatchObject({ score: 125, delta: 25, streak: 1 });
    expect(win.division.id).toBe('hatchling');

    const lose = applyMatch({ rank: rank({ score: 100 }) }, 'lose');
    expect(lose.score).toBe(100);
    expect(lose.delta).toBe(0);
    expect(lose.streak).toBe(0);

    const draw = applyMatch({ rank: rank({ score: 420, streak: 2 }) }, 'draw');
    expect(draw.score).toBe(420);
    expect(draw.delta).toBe(0);
    expect(draw.streak).toBe(2);
  });

  it('3 连胜起额外 +5；失败清零连胜', () => {
    let r = rank({ score: 400 });
    for (let i = 0; i < 3; i += 1) {
      const out = applyMatch({ rank: r }, 'win');
      r = rank({ ...r, score: out.score, streak: out.streak, demotionShield: 0 });
      if (i === 2) {
        expect(out.streak).toBe(3);
        expect(out.delta).toBe(30);
      }
    }
    const lose = applyMatch({ rank: r }, 'lose');
    expect(lose.streak).toBe(0);
    expect(lose.delta).toBe(-10);
  });

  it('升段后 2 场降段保护；用完后正常扣分', () => {
    const promoted = applyMatch({ rank: rank({ score: 299 }) }, 'win');
    expect(promoted.division.id).toBe('shallows');
    expect(promoted.score).toBe(324);

    const loss1 = applyMatch(
      { rank: rank({ score: promoted.score, demotionShield: 2 }) },
      'lose',
    );
    expect(loss1.delta).toBe(0);
    expect(loss1.demotionShieldUsed).toBe(true);

    const loss2 = applyMatch(
      { rank: rank({ score: loss1.score, demotionShield: 1 }) },
      'lose',
    );
    expect(loss2.delta).toBe(0);

    const loss3 = applyMatch(
      { rank: rank({ score: loss2.score, demotionShield: 0 }) },
      'lose',
    );
    expect(loss3.delta).toBe(-10);
  });

  it('每日 3 场低保：跨日重置、可领一次', () => {
    expect(dailyStatus({ rank: rank() }, '2026-11-30')).toMatchObject({
      matches: 0,
      remaining: 3,
      canClaim: false,
      reward: DAILY_REWARD_SOURCE,
    });

    let r = rank();
    for (let i = 0; i < 3; i += 1) r = recordDailyMatch({ rank: r }, '2026-11-30');
    expect(dailyStatus({ rank: r }, '2026-11-30')).toMatchObject({
      matches: 3,
      remaining: 0,
      canClaim: true,
      claimed: false,
    });

    const claim = claimDailyReward({ source: 10, rank: r }, '2026-11-30');
    expect(claim.error).toBeNull();
    expect(claim.source).toBe(70);
    expect(claim.save.rank?.daily.claimed).toBe(true);
    expect(claimDailyReward(claim.save, '2026-11-30').error).toBe('already_claimed');

    const nextDay = dailyStatus({ rank: r }, '2026-12-01');
    expect(nextDay.matches).toBe(0);
    expect(nextDay.claimed).toBe(false);
    expect(dailyStatus({ rank: rank({ daily: { day: '2026-11-30', matches: 2, claimed: false } }) }, '2026-11-30').canClaim).toBe(false);
  });

  it('赛季编号：固定纪元每 28 天 +1', () => {
    expect(seasonNumber(SEASON_EPOCH_MS)).toBe(1);
    expect(seasonNumber(SEASON_EPOCH_MS + SEASON_LENGTH_MS - 1)).toBe(1);
    expect(seasonNumber(SEASON_EPOCH_MS + SEASON_LENGTH_MS)).toBe(2);
    expect(seasonNumber(new Date(SEASON_EPOCH_MS + SEASON_LENGTH_MS * 3))).toBe(4);
  });
});
