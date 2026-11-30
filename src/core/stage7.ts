/**
 * 1-7「高压疯魔 · 特斯拉机甲鸡」关卡数据（A 负责）
 * ---------------------------------------------------------------
 * 对齐 07（50m · 机械飞升大转折）与 11 §3.7：
 *   暴走弹簧球 → 电锯滚轮机 + 铁盾守卫 → BOSS 特斯拉机甲鸡。
 * 纯数据；3D 模型/机械特效由 B 负责。
 */

import type { StageEncounter } from './stage1';

export const STAGE7_LENGTH = 50;

export const STAGE7_ENCOUNTERS: readonly StageEncounter[] = [
  {
    id: 'mob-springball-1',
    kind: 'springball_mob',
    isBoss: false,
    name: '暴走弹簧球',
    bioTag: '机械 · 高频连跳砸地',
    bioFact: '弹簧结构让它可以高频连跳，落地冲击波逼玩家保持移动。',
    spawnX: 12.5,
    hp: 125,
    atk: 18,
    def: 6,
    spd: 82,
    aiStyle: 'hopper',
    triggersLoot: true,
    lootTitle: '拆掉暴走弹簧球！获得一件机械零件',
    dropPool: ['legs.spring', 'body.iron', 'wings.jetpack', 'crest.radar', 'tail.propeller'],
  },
  {
    id: 'mob-shield-guard-1',
    kind: 'shield_guard_mob',
    isBoss: false,
    name: '铁盾守卫',
    bioTag: '机械 · 周期举盾减伤',
    bioFact: '周期举盾减伤，需要破甲或绕背；正面硬灌输出会非常低效。',
    spawnX: 21,
    hp: 115,
    atk: 22,
    def: 14,
    spd: 46,
    aiStyle: 'crawl',
    triggersLoot: true,
    lootTitle: '击穿铁盾守卫！获得一件机械零件',
    dropPool: ['wings.shield', 'body.iron', 'crest.rhino', 'wings.crab', 'beak.chainsaw'],
  },
  {
    id: 'mob-saw-roller-1',
    kind: 'saw_roller_mob',
    isBoss: false,
    name: '电锯滚轮机',
    bioTag: '机械 · 滚动锯片',
    bioFact: '沿地面滚动的锯片，前摇亮起时跳起越过，别用脸接。',
    spawnX: 30,
    hp: 115,
    atk: 22,
    def: 14,
    spd: 90,
    aiStyle: 'roller',
    triggersLoot: false,
  },
  {
    id: 'boss-mech-chicken',
    kind: 'boss_mech_chicken',
    isBoss: true,
    name: '特斯拉机甲鸡',
    bioTag: '1-7 关底 BOSS · 机械飞升转折',
    bioFact:
      '高压疯魔！每 6.5s 自动放电弧，雷柱会在地面连续出现 3 个错位光圈；看预警圈走位，趁过热 1.4s 反打。',
    spawnX: 41,
    hp: 740,
    atk: 30,
    def: 14,
    spd: 78,
    aiStyle: 'boss_king',
    triggersLoot: true,
    lootTitle: '🏆 击败 BOSS 特斯拉机甲鸡！夺取机械核心',
    dropPool: [
      'tail.tesla',
      'legs.spring',
      'body.iron',
      'wings.shield',
      'beak.chainsaw',
      'tail.propeller',
      'wings.jetpack',
      'crest.radar',
    ],
  },
];

export const STAGE7_WAVES = STAGE7_ENCOUNTERS;

export const STAGE7_BOSS_DROPS: readonly string[] = [
  'tail.tesla',
  'legs.spring',
  'body.iron',
  'wings.shield',
];
