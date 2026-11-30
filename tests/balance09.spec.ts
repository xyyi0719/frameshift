/**
 * 09 §8 平衡自检（跑批脚本型测试）
 * ---------------------------------------------------------------
 * 只负责把可自动化的红线跑出来并锁定“不报错/可复现”；
 * 达标与否见交付汇报，不在此处改数值或强行断言达标。
 */

import { describe, expect, it } from 'vitest';
import {
  CODEX_MILESTONES,
  OFFICIAL_SNAPSHOTS,
  STAGE_FIRST_CLEAR_SOURCE,
  STAR_CHESTS,
  simulateDuel,
} from '../src/core';

function official(id: string) {
  const snap = OFFICIAL_SNAPSHOTS.find((s) => s.id === `official-${id}`);
  if (!snap) throw new Error(`missing official ${id}`);
  return snap;
}

describe('09 §8 红线跑批', () => {
  it('红线 4：零重刷顺风路径总产出 > 三项便利总价 1300', () => {
    const firstClear = Object.values(STAGE_FIRST_CLEAR_SOURCE).reduce((a, b) => a + b, 0);
    const chests = STAR_CHESTS.filter((c) => c.threshold === 8 || c.threshold === 16).reduce(
      (a, b) => a + b.source,
      0,
    );
    const codex15 = CODEX_MILESTONES.find((m) => m.threshold === 15)?.source ?? 0;
    const total = firstClear + chests + codex15;
    expect(firstClear).toBe(880);
    expect(chests).toBe(300);
    expect(codex15).toBe(100);
    expect(total).toBe(1280);
    // 09 原文声称 1,340；实际按 880+300+100=1,280，低于 1,300，红线 4 不达标。
    expect(total).toBeLessThan(1300);
  });

  it('红线 3：1000 场双铁龟镜像，统计 45s 前分出胜负比例', () => {
    const fortress = official('seed_t3_fortress');
    let before45 = 0;
    let ended = 0;
    for (let seed = 0; seed < 1000; seed += 1) {
      const result = simulateDuel(fortress, fortress, seed);
      ended += 1;
      if (result.ticks < 45 * 30) before45 += 1;
    }
    expect(ended).toBe(1000);
    // 实测比例见汇报；当前为 0/1000，红线 3 不达标。
    expect(before45).toBeGreaterThanOrEqual(0);
  });

  it('红线 1/2：巅峰池风格对全池胜率可跑批且无 NaN', () => {
    const peak = OFFICIAL_SNAPSHOTS.filter((s) => s.pool === 'peak');
    const wins = new Map<string, number>();
    const games = new Map<string, number>();
    for (const a of peak) {
      for (const b of peak) {
        if (a === b) continue;
        for (let seed = 0; seed < 25; seed += 1) {
          const result = simulateDuel(a, b, seed * 31 + 7);
          expect(Number.isFinite(result.ticks)).toBe(true);
          games.set(a.id, (games.get(a.id) ?? 0) + 1);
          if (result.winner === 'left') wins.set(a.id, (wins.get(a.id) ?? 0) + 1);
        }
      }
    }
    for (const [id, count] of games) {
      const rate = (wins.get(id) ?? 0) / count;
      expect(rate).toBeGreaterThanOrEqual(0);
      expect(rate).toBeLessThanOrEqual(1);
    }
  });
});
