import { describe, expect, it } from 'vitest';
import {
  LEVEL_DIRECTORY,
  PART_BY_ID,
  STAGE2_BOSS_DROPS,
  STAGE2_ENCOUNTERS,
  STAGE2_LENGTH,
  STAGE2_WAVES,
  TURTLE_KING_PASSIVE,
  TURTLE_KING_PROFILE,
} from '../src/core';

describe('1-2 铁背巨龟王关卡数据与 1-1~1-8 目录', () => {
  it('目录共 8 关，1-1 / 1-2 可玩，1-3~1-8 锁定且 BOSS 名照文档', () => {
    expect(LEVEL_DIRECTORY.map((l) => l.number)).toEqual([1, 2, 3, 4, 5, 6, 7, 8]);
    expect(LEVEL_DIRECTORY.map((l) => l.unlocked)).toEqual([
      true,
      true,
      false,
      false,
      false,
      false,
      false,
      false,
    ]);

    expect(LEVEL_DIRECTORY[0].name).toBe('弹跳暴君 · 巨蛙王');
    expect(LEVEL_DIRECTORY[1].name).toBe('不动要塞 · 铁背巨龟王');
    expect(LEVEL_DIRECTORY[2].name).toBe('断颌霸主 · 沼泽巨鳄王');
    expect(LEVEL_DIRECTORY[3].name).toBe('苍穹裁决者 · 疾风鹰王');
    expect(LEVEL_DIRECTORY[4].name).toBe('剧毒冥王 · 幽光巨蝎');
    expect(LEVEL_DIRECTORY[5].name).toBe('破城重坦 · 裂地犀牛王');
    expect(LEVEL_DIRECTORY[6].name).toBe('高压疯魔 · 特斯拉机甲鸡');
    expect(LEVEL_DIRECTORY[7].name).toBe('第一界域代行者 · 苍穹铁羽暴君鸡');
  });

  it('1-2 遭遇顺序、BOSS 与波次别名正确', () => {
    expect(STAGE2_ENCOUNTERS.length).toBeGreaterThanOrEqual(4);
    expect(STAGE2_WAVES).toBe(STAGE2_ENCOUNTERS);

    const boss = STAGE2_ENCOUNTERS[STAGE2_ENCOUNTERS.length - 1];
    expect(boss.kind).toBe('boss_turtle_king');
    expect(boss.isBoss).toBe(true);
    expect(boss.name).toBe('铁背巨龟王');
    expect(boss.def).toBe(12);
    expect(STAGE2_ENCOUNTERS.filter((e) => e.isBoss)).toHaveLength(1);

    const names = STAGE2_ENCOUNTERS.map((e) => e.name);
    expect(names).toContain('卷球刺猬群');
    expect(names).toContain('重壳陆龟');
    expect(names).toContain('鼓气河豚');

    let lastX = -1;
    for (const enc of STAGE2_ENCOUNTERS) {
      expect(enc.spawnX).toBeGreaterThan(lastX);
      expect(enc.spawnX).toBeLessThan(STAGE2_LENGTH);
      expect(enc.hp).toBeGreaterThan(0);
      expect(enc.atk).toBeGreaterThan(0);
      lastX = enc.spawnX;
    }
  });

  it('1-2 掉落表全部指向现有零件', () => {
    for (const enc of STAGE2_ENCOUNTERS) {
      for (const id of enc.dropPool ?? []) expect(PART_BY_ID[id]).toBeDefined();
    }
    for (const id of STAGE2_BOSS_DROPS) expect(PART_BY_ID[id]).toBeDefined();
  });

  it('铁背巨龟王接入 BOSS 档案（招式 + 生态被动）', () => {
    expect(TURTLE_KING_PROFILE.id).toBe('boss-turtle-king');
    expect(TURTLE_KING_PROFILE.moves.map((m) => m.id)).toEqual(['turtle.ram', 'turtle.roll']);
    expect(TURTLE_KING_PROFILE.passive).toBe(TURTLE_KING_PASSIVE);
    expect(TURTLE_KING_PASSIVE.def).toBe(12);
    expect(TURTLE_KING_PASSIVE.reflectMeleeRatio).toBe(0.25);
  });
});
