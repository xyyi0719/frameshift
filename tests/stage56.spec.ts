import { describe, expect, it } from 'vitest';
import {
  LEVEL_DIRECTORY,
  PART_BY_ID,
  RHINO_KING_MOVES,
  RHINO_KING_PASSIVE,
  RHINO_KING_PROFILE,
  SCORPION_KING_MOVES,
  SCORPION_KING_PASSIVE,
  SCORPION_KING_PROFILE,
  STAGE5_BOSS_DROPS,
  STAGE5_ENCOUNTERS,
  STAGE5_HAZARDS,
  STAGE5_LENGTH,
  STAGE5_WAVES,
  STAGE6_BOSS_DROPS,
  STAGE6_CHARGE_LANE,
  STAGE6_CHARGE_THREAT,
  STAGE6_ENCOUNTERS,
  STAGE6_LENGTH,
  STAGE6_WAVES,
} from '../src/core';

describe('1-5 / 1-6 关卡数据', () => {
  it('目录 1-5 / 1-6 已解锁，1-7 / 1-8 仍锁', () => {
    expect(LEVEL_DIRECTORY[4]).toMatchObject({
      number: 5,
      name: '剧毒冥王 · 幽光巨蝎',
      unlocked: true,
    });
    expect(LEVEL_DIRECTORY[5]).toMatchObject({
      number: 6,
      name: '破城重坦 · 裂地犀牛王',
      unlocked: true,
    });
    expect(LEVEL_DIRECTORY.slice(6).every((l) => !l.unlocked)).toBe(true);
  });

  it('1-5：46m、毒潭数据完整、恰好 3 次三选一', () => {
    expect(STAGE5_LENGTH).toBe(46);
    expect(STAGE5_WAVES).toBe(STAGE5_ENCOUNTERS);
    expect(STAGE5_HAZARDS.length).toBeGreaterThanOrEqual(3);
    for (const zone of STAGE5_HAZARDS) {
      expect(zone.x).toBeGreaterThan(0);
      expect(zone.radius).toBeGreaterThan(0);
      expect(zone.dps).toBeGreaterThan(0);
      expect(zone.durationTicks).toBeGreaterThan(0);
    }

    const boss = STAGE5_ENCOUNTERS[STAGE5_ENCOUNTERS.length - 1];
    expect(boss).toMatchObject({ kind: 'boss_scorpion_king', isBoss: true, name: '幽光巨蝎' });
    const loots = STAGE5_ENCOUNTERS.filter((e) => e.triggersLoot);
    expect(loots).toHaveLength(3);
    expect(loots[2].isBoss).toBe(true);

    for (const enc of STAGE5_ENCOUNTERS) {
      for (const id of enc.dropPool ?? []) expect(PART_BY_ID[id]).toBeDefined();
    }
    for (const id of STAGE5_BOSS_DROPS) expect(PART_BY_ID[id]).toBeDefined();
  });

  it('1-6：48m、冲锋参数与恰好 3 次三选一', () => {
    expect(STAGE6_LENGTH).toBe(48);
    expect(STAGE6_WAVES).toBe(STAGE6_ENCOUNTERS);
    expect(STAGE6_CHARGE_LANE.travelDistance).toBe(12);
    expect(STAGE6_CHARGE_LANE.speed).toBe(11.5);
    expect(STAGE6_CHARGE_THREAT).toMatchObject({ kind: 'charge', ticksUntilHit: 29 });

    const boss = STAGE6_ENCOUNTERS[STAGE6_ENCOUNTERS.length - 1];
    expect(boss).toMatchObject({ kind: 'boss_rhino_king', isBoss: true, name: '裂地犀牛王' });
    const loots = STAGE6_ENCOUNTERS.filter((e) => e.triggersLoot);
    expect(loots).toHaveLength(3);
    expect(loots[2].isBoss).toBe(true);

    for (const enc of STAGE6_ENCOUNTERS) {
      for (const id of enc.dropPool ?? []) expect(PART_BY_ID[id]).toBeDefined();
    }
    for (const id of STAGE6_BOSS_DROPS) expect(PART_BY_ID[id]).toBeDefined();
  });

  it('幽光巨蝎：双钳/尾砸/毒被动数值照文档', () => {
    expect(SCORPION_KING_PROFILE.moves).toBe(SCORPION_KING_MOVES);
    const pincer = SCORPION_KING_MOVES.find((m) => m.id === 'scorpion.pincer');
    const tail = SCORPION_KING_MOVES.find((m) => m.id === 'scorpion.tail');
    expect(pincer).toBeDefined();
    expect(tail).toBeDefined();
    if (!pincer || !tail) return;

    expect(pincer.damageMul).toBe(0.9);
    expect(pincer.hitTag).toBe('GROUND');
    expect(pincer.cooldownTicks).toBe(66);
    expect(tail.damageMul).toBe(1.35);
    expect(tail.hitTag).toBe('BOTH');
    expect(tail.cooldownTicks).toBe(180);
    expect(tail.createsHazard).toMatchObject({ radius: 2.5, ticks: 120 });
    expect(SCORPION_KING_PASSIVE.poisonOnHit).toMatchObject({
      dpsRatio: 0.025,
      ticks: 120,
      maxStacks: 2,
    });
  });

  it('裂地犀牛王：践踏/冲锋/泰山之躯数值照文档', () => {
    expect(RHINO_KING_PROFILE.moves).toBe(RHINO_KING_MOVES);
    const stomp = RHINO_KING_MOVES.find((m) => m.id === 'rhino.stomp');
    const charge = RHINO_KING_MOVES.find((m) => m.id === 'rhino.charge');
    expect(stomp).toBeDefined();
    expect(charge).toBeDefined();
    if (!stomp || !charge) return;

    expect(stomp.damageMul).toBe(1.05);
    expect(stomp.hitTag).toBe('GROUND');
    expect(stomp.radius).toBe(2.8);
    expect(stomp.cooldownTicks).toBe(78);
    expect(charge.damageMul).toBe(1.6);
    expect(charge.hitTag).toBe('GROUND');
    expect(charge.cooldownTicks).toBe(186);
    expect(charge.travelDistance).toBe(12);
    expect(charge.chargeSpeed).toBe(11.5);
    expect(charge.knockback).toBe(3.5);
    expect(charge.ignoresDefRatio).toBe(0.5);
    expect(charge.blockStunTicks).toBe(54);
    expect(RHINO_KING_PASSIVE.immuneKnockback).toBe(true);
    expect(RHINO_KING_PASSIVE.immuneSlow).toBe(true);
  });
});
