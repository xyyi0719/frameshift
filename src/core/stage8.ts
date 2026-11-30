/**
 * 1-8「第一界域代行者 · 苍穹铁羽暴君鸡」关卡数据（A 负责）
 * ---------------------------------------------------------------
 * 对齐 07（54m · 第一章守门终战）与 11 §3.8：
 *   生物+机械禁卫小队 → 空陆精英双人组 → 两阶段守门王。
 * 半血变身由 bossMoves 的 passive.transform 驱动（无敌 1.2s）。
 */

import type { PilotThreat } from './autoPilot';
import type { StageEncounter } from './stage1';

export const STAGE8_LENGTH = 54;

/** 二阶段火箭头槌的锁定威胁（B 用于渲染瞄准线）。 */
export const STAGE8_ROCKET_THREAT: PilotThreat = {
  kind: 'charge',
  ticksUntilHit: 26,
  radius: 3.8,
};

export const STAGE8_ENCOUNTERS: readonly StageEncounter[] = [
  {
    id: 'mob-guard-bio-1',
    kind: 'guard_bio_mob',
    isBoss: false,
    name: '禁卫生物兵',
    bioTag: '混装禁卫 · 生物侧',
    bioFact: '生物与机械混编的第一道防线，负责消耗玩家的爆发窗口。',
    spawnX: 12.5,
    hp: 150,
    atk: 21,
    def: 9,
    spd: 72,
    aiStyle: 'crawl',
    triggersLoot: true,
    lootTitle: '突破生物禁卫！获得一件进化零件',
    dropPool: ['body.iron', 'legs.spring', 'wings.jetpack', 'beak.cannon', 'crest.crown'],
  },
  {
    id: 'mob-guard-mech-1',
    kind: 'guard_mech_mob',
    isBoss: false,
    name: '禁卫机械兵',
    bioTag: '混装禁卫 · 机械侧',
    bioFact: '带盾与炮的机械禁卫，周期远程压制；需要机动或对空反制。',
    spawnX: 21,
    hp: 150,
    atk: 21,
    def: 9,
    spd: 58,
    aiStyle: 'crawl',
    triggersLoot: true,
    lootTitle: '拆解机械禁卫！获得一件机械零件',
    dropPool: ['wings.shield', 'beak.cannon', 'crest.radar', 'tail.tesla', 'wings.jetpack'],
  },
  {
    id: 'mob-elite-duo-1',
    kind: 'elite_duo_mob',
    isBoss: false,
    name: '空陆精英双人组',
    bioTag: '精英 · 空地配合',
    bioFact: '空中与地面协同的精英双人组，逼玩家同时处理对空与贴脸。',
    spawnX: 32,
    hp: 280,
    atk: 25,
    def: 12,
    spd: 80,
    aiStyle: 'flyer',
    triggersLoot: false,
  },
  {
    id: 'boss-overlord-chicken',
    kind: 'boss_overlord_chicken',
    isBoss: true,
    name: '苍穹铁羽暴君鸡',
    bioTag: '1-8 第一卷守门王 · 两阶段',
    bioFact:
      '第一界域代行者！一阶段制空炮台，半血触发 1.2s 无敌变身；二阶段火箭头槌 + 3.8m 震波。等它落地僵直再爆发。',
    spawnX: 46,
    hp: 920,
    atk: 34,
    def: 16,
    spd: 84,
    aiStyle: 'boss_king',
    triggersLoot: true,
    lootTitle: '🏆 击败第一卷守门王！夺取界域核心',
    dropPool: [
      'wings.jetpack',
      'beak.cannon',
      'crest.radar',
      'crest.crown',
      'body.iron',
      'legs.spring',
      'wings.shield',
      'tail.tesla',
    ],
  },
];

export const STAGE8_WAVES = STAGE8_ENCOUNTERS;

export const STAGE8_BOSS_DROPS: readonly string[] = [
  'wings.jetpack',
  'beak.cannon',
  'crest.radar',
  'crest.crown',
];
