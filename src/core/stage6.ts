/**
 * 1-6「破城重坦 · 裂地犀牛王」关卡数据（A 负责）
 * ---------------------------------------------------------------
 * 对齐 07（48m · 重装冲击与机动）与 11 §3.6：
 *   疾驰鸵鸟 → 重踏小象 + 冲锋野鹿 → BOSS 裂地犀牛王。
 * BOSS 冲锋用 autoPilot.threat.kind='charge' 表达。
 */

import type { PilotThreat } from './autoPilot';
import type { StageEncounter } from './stage1';

export const STAGE6_LENGTH = 48;

/** 犀牛王冲锋前摇 / 突进参数（B 用它构造 autoPilot threat + 位移表现）。 */
export const STAGE6_CHARGE_LANE = {
  travelDistance: 12,
  speed: 11.5,
  telegraphTicks: 29,
  knockback: 3.5,
  ignoresDefRatio: 0.5,
} as const;

/** 冲锋威胁的默认快照（ticksUntilHit 由 B 按实际前摇剩余更新）。 */
export const STAGE6_CHARGE_THREAT: PilotThreat = {
  kind: 'charge',
  ticksUntilHit: STAGE6_CHARGE_LANE.telegraphTicks,
};

export const STAGE6_ENCOUNTERS: readonly StageEncounter[] = [
  {
    id: 'mob-ostrich-1',
    kind: 'ostrich_mob',
    isBoss: false,
    name: '疾驰鸵鸟',
    bioTag: '大型鸟类 · 极速突袭',
    bioFact: '极速切入的冲锋小怪，考验玩家是否准备好了跳跃/侧移。',
    spawnX: 12.5,
    hp: 105,
    atk: 16,
    def: 4,
    spd: 96,
    aiStyle: 'hopper',
    triggersLoot: true,
    lootTitle: '拦下疾驰鸵鸟！获得一件机动零件',
    dropPool: ['legs.ostrich', 'legs.eagle', 'wings.dragonfly', 'body.swift', 'crest.rhino'],
  },
  {
    id: 'mob-elephant-1',
    kind: 'elephant_mob',
    isBoss: false,
    name: '重踏小象',
    bioTag: '大型哺乳类 · 抗击退高血',
    bioFact: '抗击退的高血前排，靠震地践踏逼玩家离开贴脸位置。',
    spawnX: 21.5,
    hp: 95,
    atk: 19,
    def: 11,
    spd: 42,
    aiStyle: 'crawl',
    triggersLoot: true,
    lootTitle: '顶住重踏小象！获得一件重装零件',
    dropPool: ['legs.elephant', 'beak.elephant', 'body.turtle', 'crest.rhino', 'wings.shield'],
  },
  {
    id: 'mob-deer-1',
    kind: 'deer_mob',
    isBoss: false,
    name: '冲锋野鹿',
    bioTag: '哺乳类 · 直线冲撞',
    bioFact: '低头直线冲锋，前摇明显；侧移或跳过即可反打。',
    spawnX: 30,
    hp: 95,
    atk: 19,
    def: 11,
    spd: 88,
    aiStyle: 'hopper',
    triggersLoot: false,
  },
  {
    id: 'boss-rhino-king',
    kind: 'boss_rhino_king',
    isBoss: true,
    name: '裂地犀牛王',
    bioTag: '1-6 关底 BOSS · 动量冲击与举盾',
    bioFact:
      '破城重坦！全图冲锋前摇 0.95s，正面举盾可撞停并赚 1.8s 晕眩；否则跳过头顶躲过 12m 冲锋。',
    spawnX: 40,
    hp: 620,
    atk: 27,
    def: 13,
    spd: 58,
    aiStyle: 'boss_king',
    triggersLoot: true,
    lootTitle: '🏆 击败 BOSS 裂地犀牛王！夺取破城零件',
    dropPool: [
      'crest.rhino',
      'legs.ostrich',
      'legs.elephant',
      'beak.elephant',
      'wings.shield',
      'body.iron',
      'tail.ankylo',
      'wings.jetpack',
    ],
  },
];

export const STAGE6_WAVES = STAGE6_ENCOUNTERS;

export const STAGE6_BOSS_DROPS: readonly string[] = [
  'crest.rhino',
  'legs.ostrich',
  'legs.elephant',
  'beak.elephant',
];
