/**
 * 1-3「断颌霸主 · 沼泽巨鳄王」关卡数据（A 负责）
 * ---------------------------------------------------------------
 * 对齐 07（42m · 爆发与击退教学）与 11 §3.3：
 *   小河豚/草履虫 → 横行钳蟹 + 潜伏鳄苗 → BOSS 沼泽巨鳄王。
 * 纯数据；3D 模型与关卡接线由 B 负责。
 */

import type { StageEncounter } from './stage1';

/** 1-3 横版推进关长度（米）。 */
export const STAGE3_LENGTH = 42;

export const STAGE3_ENCOUNTERS: readonly StageEncounter[] = [
  {
    id: 'mob-puffer-2',
    kind: 'puffer_mob',
    isBoss: false,
    name: '膨胀小河豚',
    bioTag: '河豚 · 受击鼓胀弹开',
    bioFact: '一受击就把自己鼓成刺球，把贴脸的近战弹开——别硬追。',
    spawnX: 12.5,
    hp: 65,
    atk: 9,
    def: 3,
    spd: 54,
    aiStyle: 'crawl',
    triggersLoot: true,
    lootTitle: '击退膨胀小河豚！获得一件进化零件',
    dropPool: ['body.puffer', 'body.turtle', 'beak.croc', 'legs.octopus', 'wings.crab'],
  },
  {
    id: 'mob-crab-1',
    kind: 'crab_mob',
    isBoss: false,
    name: '横行钳蟹',
    bioTag: '甲壳类 · 破甲剪钳',
    bioFact: '横向移动的甲壳小怪，钳子带 50% 破甲，正面硬扛不划算。',
    spawnX: 20,
    hp: 110,
    atk: 13,
    def: 5,
    spd: 60,
    aiStyle: 'crawl',
    triggersLoot: true,
    lootTitle: '击退河湾甲壳群落！获得一件进化零件',
    dropPool: ['wings.crab', 'body.turtle', 'body.puffer', 'legs.octopus', 'beak.croc'],
  },
  {
    id: 'mob-croc-juvenile-1',
    kind: 'croc_mob',
    isBoss: false,
    name: '潜伏鳄苗',
    bioTag: '爬行类 · 低伏突袭',
    bioFact: '贴地潜伏，突然短距扑咬；前摇短，但转身慢。',
    spawnX: 29,
    hp: 105,
    atk: 14,
    def: 4,
    spd: 64,
    aiStyle: 'hopper',
    triggersLoot: false,
  },
  {
    id: 'boss-croc-king',
    kind: 'boss_croc_king',
    isBoss: true,
    name: '沼泽巨鳄王',
    bioTag: '1-3 关底 BOSS · 爆发与控距',
    bioFact:
      '断颌霸主！甩尾扫飞近身目标，死亡翻滚会向前突进 4.5m 并减速；看准前摇跳过它头顶，趁 1.2s 硬直反打。',
    spawnX: 37.5,
    hp: 360,
    atk: 19,
    def: 6,
    spd: 60,
    aiStyle: 'boss_king',
    triggersLoot: true,
    lootTitle: '🏆 击败 BOSS 沼泽巨鳄王！夺取断颌零件',
    dropPool: [
      'beak.croc',
      'body.puffer',
      'wings.crab',
      'legs.octopus',
      'body.turtle',
      'tail.ankylo',
      'wings.jetpack',
      'crest.rhino',
    ],
  },
];

export const STAGE3_WAVES = STAGE3_ENCOUNTERS;

export const STAGE3_BOSS_DROPS: readonly string[] = [
  'beak.croc',
  'body.puffer',
  'wings.crab',
  'legs.octopus',
];
