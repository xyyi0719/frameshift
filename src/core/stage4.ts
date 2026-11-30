/**
 * 1-4「苍穹裁决者 · 疾风鹰王」关卡数据（A 负责）
 * ---------------------------------------------------------------
 * 对齐 07（44m · 立体空战转折）与 11 §3.4：
 *   疾风蜻蜓 → 夜袭蝙蝠群 + 幼鹰斥候 → BOSS 疾风鹰王。
 * 地图带高低差；BOSS 有制空盘旋/俯冲落地窗口（AIR 标签为主）。
 * 纯数据；3D 模型与关卡接线由 B 负责。
 */

import type { StageEncounter } from './stage1';

/** 1-4 横版推进关长度（米）。 */
export const STAGE4_LENGTH = 44;

/** 1-4 的高低差机关（B 用来搭地形；米）。 */
export const STAGE4_HEIGHT_PLATFORMS: readonly { x: number; height: number }[] = [
  { x: 8, height: 0 },
  { x: 16, height: 1.2 },
  { x: 24, height: 0.6 },
  { x: 33, height: 1.6 },
  { x: 40, height: 0 },
];

export const STAGE4_ENCOUNTERS: readonly StageEncounter[] = [
  {
    id: 'mob-dragonfly-1',
    kind: 'dragonfly_mob',
    isBoss: false,
    name: '疾风蜻蜓',
    bioTag: '昆虫 · 低空悬停',
    bioFact: '低空悬停的飞行小怪，周期降落到可命中高度；是玩家的第一堂对空课。',
    spawnX: 12.5,
    hp: 72,
    atk: 11,
    def: 2,
    spd: 90,
    aiStyle: 'flyer',
    triggersLoot: true,
    lootTitle: '驱散疾风蜻蜓！获得一件对空零件',
    dropPool: ['wings.dragonfly', 'wings.bat', 'legs.eagle', 'body.swift', 'crest.radar'],
  },
  {
    id: 'mob-bat-1',
    kind: 'bat_mob',
    isBoss: false,
    name: '夜袭蝙蝠群',
    bioTag: '翼手类 · 波浪俯冲',
    bioFact: '成群波浪式俯冲，逼玩家准备对空手段或高跳。',
    spawnX: 20,
    hp: 60,
    atk: 15,
    def: 4,
    spd: 88,
    aiStyle: 'flyer',
    triggersLoot: true,
    lootTitle: '驱散了夜袭蝙蝠群！获得一件对空零件',
    dropPool: ['wings.bat', 'wings.dragonfly', 'legs.eagle', 'body.swift', 'crest.radar'],
  },
  {
    id: 'mob-eagle-scout-1',
    kind: 'eagle_mob',
    isBoss: false,
    name: '幼鹰斥候',
    bioTag: '猛禽 · 高空侦察',
    bioFact: '在高处盘旋的幼鹰，会突然俯冲抓击；落地后有短暂硬直。',
    spawnX: 29,
    hp: 60,
    atk: 15,
    def: 4,
    spd: 82,
    aiStyle: 'flyer',
    triggersLoot: false,
  },
  {
    id: 'boss-eagle-king',
    kind: 'boss_eagle_king',
    isBoss: true,
    name: '疾风鹰王',
    bioTag: '1-4 关底 BOSS · 立体空战',
    bioFact:
      '苍穹裁决者！每 6s 升空盘旋 3.5s，只有对空攻击能命中；俯冲落地后陷爪 1.6s，是纯地面构筑的稳定输出窗口。',
    spawnX: 39,
    hp: 420,
    atk: 21,
    def: 7,
    spd: 95,
    aiStyle: 'boss_king',
    triggersLoot: true,
    lootTitle: '🏆 击败 BOSS 疾风鹰王！夺取对空零件',
    dropPool: [
      'legs.eagle',
      'wings.dragonfly',
      'wings.bat',
      'body.swift',
      'crest.radar',
      'wings.jetpack',
      'beak.chameleon',
      'tail.peacock',
    ],
  },
];

export const STAGE4_WAVES = STAGE4_ENCOUNTERS;

export const STAGE4_BOSS_DROPS: readonly string[] = [
  'legs.eagle',
  'wings.dragonfly',
  'wings.bat',
];
