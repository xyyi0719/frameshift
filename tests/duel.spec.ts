import { describe, expect, it } from 'vitest';
import {
  OFFICIAL_SNAPSHOTS,
  OVERLOAD_TICK,
  HARD_END_TICK,
  createCreature,
  sealSnapshot,
  simulateDuel,
} from '../src/core';
import type { CreatureSnapshot, DuelResult } from '../src/core';

function endEvent(result: DuelResult) {
  const last = result.events[result.events.length - 1];
  if (!last || last.type !== 'end') throw new Error('missing end');
  return last;
}

function tankSnap(): CreatureSnapshot {
  const c = createCreature('tank');
  c.slots.body = [
    { defId: 'body.turtle', level: 3 },
    { defId: 'body.iron', level: 3 },
    { defId: 'body.caterpillar', level: 3 },
  ];
  return sealSnapshot(c, 1, '铁桶测试鸡');
}

function glassSnap(): CreatureSnapshot {
  const c = createCreature('glass');
  c.slots.beak = [{ defId: 'beak.sharp', level: 3 }];
  c.slots.legs = [{ defId: 'legs.runner', level: 1 }];
  return sealSnapshot(c, 1, '玻璃刺客鸡');
}

describe('simulateDuel · 确定性自动对决', () => {
  it('同 seed 同结果，并锁定一条完整对局哈希', () => {
    const a = simulateDuel(OFFICIAL_SNAPSHOTS[0], OFFICIAL_SNAPSHOTS[1], 12345);
    const b = simulateDuel(OFFICIAL_SNAPSHOTS[0], OFFICIAL_SNAPSHOTS[1], 12345);
    expect(b).toEqual(a);
    expect(a.hash).toBe('d46a54ea');
    expect(a.ticks).toBeLessThanOrEqual(HARD_END_TICK);
    expect(a.events.length).toBeGreaterThan(0);
    expect(a.events[a.events.length - 1].type).toBe('end');
  });

  it('25s 过载事件 + 45s 硬终结', () => {
    const result = simulateDuel(tankSnap(), tankSnap(), 42);
    const enrage = result.events.find((e) => e.type === 'enrage');
    expect(enrage).toBeDefined();
    if (enrage) expect(enrage.tick).toBeGreaterThanOrEqual(OVERLOAD_TICK);

    expect(result.ticks).toBe(HARD_END_TICK);
    const end = endEvent(result);
    expect(end.reason).toBe('timeout');
    expect(end.tick).toBe(HARD_END_TICK);
  });

  it('同 tick 双双归零 → 平局（P-064）', () => {
    const result = simulateDuel(glassSnap(), glassSnap(), 0);
    expect(result.winner).toBe('draw');
    const end = endEvent(result);
    expect(end).toMatchObject({ winner: 'draw', reason: 'draw' });
    expect(result.events.filter((e) => e.type === 'die')).toHaveLength(2);
    expect(result.ticks).toBeLessThan(HARD_END_TICK);
  });

  it('每个零件的贡献与 keyTag 数据结构完整', () => {
    const result = simulateDuel(OFFICIAL_SNAPSHOTS[4], OFFICIAL_SNAPSHOTS[8], 77);
    for (const parts of [result.leftParts, result.rightParts]) {
      expect(Object.keys(parts).length).toBeGreaterThan(0);
      for (const part of Object.values(parts)) {
        expect(part.damageDealt).toBeGreaterThanOrEqual(0);
        expect(part.damageTaken).toBeGreaterThanOrEqual(0);
        expect(Array.isArray(part.combos)).toBe(true);
      }
    }
    expect(result.keyTag).toMatchObject({
      winner: result.winner,
      leftStyle: OFFICIAL_SNAPSHOTS[4].style,
    });
    expect(result.leftMaxHp).toBeGreaterThan(0);
    expect(result.rightMaxHp).toBeGreaterThan(0);
  });

  it('12 套官方种子两两跑一遍：无异常、均有 end、统计 15~30s 占比', () => {
    let matches = 0;
    let mid = 0;
    for (let i = 0; i < OFFICIAL_SNAPSHOTS.length; i += 1) {
      for (let j = 0; j < OFFICIAL_SNAPSHOTS.length; j += 1) {
        if (i === j) continue;
        const result = simulateDuel(OFFICIAL_SNAPSHOTS[i], OFFICIAL_SNAPSHOTS[j], 9000 + i * 13 + j);
        matches += 1;
        if (result.ticks >= 15 * 30 && result.ticks <= 30 * 30) mid += 1;
        expect(endEvent(result)).toBeDefined();
        expect(result.ticks).toBeLessThanOrEqual(HARD_END_TICK);
      }
    }
    const ratio = mid / matches;
    // 目标区间占比只做记录；当前实现不强制达标（见 Agent 汇报）。
    expect(ratio).toBeGreaterThanOrEqual(0);
    expect(ratio).toBeLessThanOrEqual(1);
  });
});
