import { describe, expect, it } from 'vitest';
import {
  LEVEL_DIRECTORY,
  OVERLORD_MOVES,
  OVERLORD_PASSIVE,
  OVERLORD_PHASE1_MOVES,
  OVERLORD_PHASE2_MOVES,
  OVERLORD_PROFILE,
  PART_BY_ID,
  STAGE7_BOSS_DROPS,
  STAGE7_ENCOUNTERS,
  STAGE7_LENGTH,
  STAGE7_WAVES,
  STAGE8_BOSS_DROPS,
  STAGE8_ENCOUNTERS,
  STAGE8_LENGTH,
  STAGE8_ROCKET_THREAT,
  STAGE8_WAVES,
  TESLA_KING_MOVES,
  TESLA_KING_PASSIVE,
  TESLA_KING_PROFILE,
} from '../src/core';

describe('1-7 / 1-8 数据与两阶段守门王', () => {
  it('第一卷 8 关全部可玩，名称照文档', () => {
    expect(LEVEL_DIRECTORY).toHaveLength(8);
    expect(LEVEL_DIRECTORY.every((l) => l.unlocked)).toBe(true);
    expect(LEVEL_DIRECTORY[6].name).toBe('高压疯魔 · 特斯拉机甲鸡');
    expect(LEVEL_DIRECTORY[7].name).toBe('第一界域代行者 · 苍穹铁羽暴君鸡');
  });

  it('1-7：50m、机械遭遇、3 次三选一与掉落有效', () => {
    expect(STAGE7_LENGTH).toBe(50);
    expect(STAGE7_WAVES).toBe(STAGE7_ENCOUNTERS);
    const boss = STAGE7_ENCOUNTERS[STAGE7_ENCOUNTERS.length - 1];
    expect(boss).toMatchObject({ kind: 'boss_mech_chicken', isBoss: true, name: '特斯拉机甲鸡' });
    const loots = STAGE7_ENCOUNTERS.filter((e) => e.triggersLoot);
    expect(loots).toHaveLength(3);
    expect(loots[2].isBoss).toBe(true);
    for (const enc of STAGE7_ENCOUNTERS) {
      for (const id of enc.dropPool ?? []) expect(PART_BY_ID[id]).toBeDefined();
    }
    for (const id of STAGE7_BOSS_DROPS) expect(PART_BY_ID[id]).toBeDefined();
  });

  it('1-8：54m、3 次三选一、空陆精英与 BOSS 有效', () => {
    expect(STAGE8_LENGTH).toBe(54);
    expect(STAGE8_WAVES).toBe(STAGE8_ENCOUNTERS);
    expect(STAGE8_ROCKET_THREAT).toMatchObject({ kind: 'charge', ticksUntilHit: 26 });
    const boss = STAGE8_ENCOUNTERS[STAGE8_ENCOUNTERS.length - 1];
    expect(boss).toMatchObject({
      kind: 'boss_overlord_chicken',
      isBoss: true,
      name: '苍穹铁羽暴君鸡',
    });
    const loots = STAGE8_ENCOUNTERS.filter((e) => e.triggersLoot);
    expect(loots).toHaveLength(3);
    expect(loots[2].isBoss).toBe(true);
    for (const enc of STAGE8_ENCOUNTERS) {
      for (const id of enc.dropPool ?? []) expect(PART_BY_ID[id]).toBeDefined();
    }
    for (const id of STAGE8_BOSS_DROPS) expect(PART_BY_ID[id]).toBeDefined();
  });

  it('特斯拉机甲鸡：锯斩/雷柱/静电环数值照文档', () => {
    expect(TESLA_KING_PROFILE.moves).toBe(TESLA_KING_MOVES);
    const saw = TESLA_KING_MOVES.find((m) => m.id === 'tesla.saw');
    const rail = TESLA_KING_MOVES.find((m) => m.id === 'tesla.rail');
    expect(saw).toBeDefined();
    expect(rail).toBeDefined();
    if (!saw || !rail) return;

    expect(saw.damageMul).toBe(1.1);
    expect(saw.hitTag).toBe('GROUND');
    expect(saw.travelDistance).toBe(3.5);
    expect(saw.ignoresDefRatio).toBe(0.5);
    expect(saw.cooldownTicks).toBe(84);

    expect(rail.damageMul).toBe(1.3);
    expect(rail.hitTag).toBe('BOTH');
    expect(rail.cooldownTicks).toBe(195);
    expect(rail.multiHit).toEqual({ count: 3, intervalTicks: 12 });

    expect(TESLA_KING_PASSIVE.autoAttack).toEqual({
      intervalTicks: 195,
      damageMul: 0.55,
      hitTag: 'BOTH',
    });
  });

  it('守门王：phase1 / phase2 招式拆分与半血变身数据', () => {
    expect(OVERLORD_PROFILE.moves).toBe(OVERLORD_MOVES);
    expect(OVERLORD_PHASE1_MOVES.every((m) => m.phase === 1)).toBe(true);
    expect(OVERLORD_PHASE2_MOVES.every((m) => m.phase === 2)).toBe(true);

    const cannon = OVERLORD_MOVES.find((m) => m.id === 'overlord.cannon');
    const orbital = OVERLORD_MOVES.find((m) => m.id === 'overlord.orbital');
    const saw = OVERLORD_MOVES.find((m) => m.id === 'overlord.saw');
    const rocket = OVERLORD_MOVES.find((m) => m.id === 'overlord.rocket');
    expect(cannon).toBeDefined();
    expect(orbital).toBeDefined();
    expect(saw).toBeDefined();
    expect(rocket).toBeDefined();
    if (!cannon || !orbital || !saw || !rocket) return;

    expect(cannon.damageMul).toBe(0.7);
    expect(cannon.hitTag).toBe('BOTH');
    expect(cannon.cooldownTicks).toBe(90);
    expect(cannon.multiHit).toEqual({ count: 3, intervalTicks: 9 });
    expect(orbital.telegraphTicks).toBe(26);
    expect(orbital.forcesLanding).toBe(true);
    expect(saw.damageMul).toBe(1.05);
    expect(saw.hitTag).toBe('GROUND');
    expect(saw.cooldownTicks).toBe(63);
    expect(rocket.damageMul).toBe(1.75);
    expect(rocket.hitTag).toBe('BOTH');
    expect(rocket.radius).toBe(3.8);
    expect(rocket.cooldownTicks).toBe(180);
    expect(rocket.secondaryHit).toEqual({ damageMul: 1.1, hitTag: 'GROUND', radius: 3.8 });

    expect(OVERLORD_PASSIVE.immuneSmallKnockback).toBe(true);
    expect(OVERLORD_PASSIVE.transform).toEqual({ hpRatio: 0.5, telegraphTicks: 36 });
  });
});
