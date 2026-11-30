/**
 * 1-5「剧毒冥王 · 幽光巨蝎」关卡数据（A 负责）
 * ---------------------------------------------------------------
 * 对齐 07（46m · 异常状态与反制）与 11 §3.5：
 *   潜伏变色龙 → 断尾壁虎 + 毒针小蝎 → BOSS 幽光巨蝎。
 * 本关是毒潭/持续伤害教学；STAGE5_HAZARDS 供 autoPilot.hazards 使用。
 */

import type { PilotHazard } from './autoPilot';
import type { StageEncounter } from './stage1';

/** 关卡专属持续伤害区域（比 autoPilot 的 PilotHazard 多一个持续 tick）。 */
export interface StageHazard extends PilotHazard {
  /** 区域存在时长（30Hz tick；B 用来计时消失）。 */
  durationTicks: number;
}

export const STAGE5_LENGTH = 46;

/** 毒潭：位置 / 半径 / 每秒伤害 / 持续 tick。 */
export const STAGE5_HAZARDS: readonly StageHazard[] = [
  { x: 16, radius: 2.4, dps: 4, durationTicks: 150 },
  { x: 24, radius: 3.0, dps: 5, durationTicks: 180 },
  { x: 33, radius: 2.2, dps: 6, durationTicks: 120 },
];

export const STAGE5_ENCOUNTERS: readonly StageEncounter[] = [
  {
    id: 'mob-chameleon-1',
    kind: 'chameleon_mob',
    isBoss: false,
    name: '潜伏变色龙',
    bioTag: '爬行类 · 远程对空弹舌',
    bioFact: '会变色潜伏，远距离弹舌可打空中目标；逼玩家带对空或快速贴脸。',
    spawnX: 12.5,
    hp: 88,
    atk: 13,
    def: 4,
    spd: 68,
    aiStyle: 'crawl',
    triggersLoot: true,
    lootTitle: '识破潜伏变色龙！获得一件进化零件',
    dropPool: ['beak.chameleon', 'crest.angler', 'tail.gecko', 'wings.bat', 'body.puffer'],
  },
  {
    id: 'mob-gecko-1',
    kind: 'gecko_mob',
    isBoss: false,
    name: '断尾壁虎',
    bioTag: '爬行类 · 残血断尾脱身',
    bioFact: '残血会断尾脱身一次，是检验爆发窗口的小精英。',
    spawnX: 21,
    hp: 73,
    atk: 17,
    def: 6,
    spd: 76,
    aiStyle: 'hopper',
    triggersLoot: true,
    lootTitle: '截住断尾壁虎！获得一件进化零件',
    dropPool: ['tail.gecko', 'tail.scorpion', 'beak.chameleon', 'crest.angler', 'legs.octopus'],
  },
  {
    id: 'mob-scorpion-1',
    kind: 'scorpion_mob',
    isBoss: false,
    name: '毒针小蝎',
    bioTag: '节肢类 · 毒针',
    bioFact: '尾针带毒，命中会叠中毒层数；别在毒潭里和它缠斗。',
    spawnX: 30,
    hp: 72,
    atk: 17,
    def: 6,
    spd: 62,
    aiStyle: 'crawl',
    triggersLoot: false,
  },
  {
    id: 'boss-scorpion-king',
    kind: 'boss_scorpion_king',
    isBoss: true,
    name: '幽光巨蝎',
    bioTag: '1-5 关底 BOSS · 异常状态与走位',
    bioFact:
      '剧毒冥王！所有命中附带 4s 中毒，尾砸会留下 4s 毒潭；看蓝绿荧光前摇离开落点，趁拔尾 1.0s 硬直爆发。',
    spawnX: 39.5,
    hp: 500,
    atk: 23,
    def: 9,
    spd: 66,
    aiStyle: 'boss_king',
    triggersLoot: true,
    lootTitle: '🏆 击败 BOSS 幽光巨蝎！夺取毒系零件',
    dropPool: [
      'tail.scorpion',
      'beak.chameleon',
      'crest.angler',
      'tail.gecko',
      'legs.octopus',
      'body.puffer',
      'wings.jetpack',
    ],
  },
];

export const STAGE5_WAVES = STAGE5_ENCOUNTERS;

export const STAGE5_BOSS_DROPS: readonly string[] = [
  'tail.scorpion',
  'beak.chameleon',
  'crest.angler',
];
