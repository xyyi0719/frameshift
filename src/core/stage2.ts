/**
 * 1-2「不动要塞 · 铁背巨龟王」关卡数据（A 负责）
 * ---------------------------------------------------------------
 * 对齐 docs/design-workbench/11_长线章节BOSS与精英招式规则卡.md §3.2：
 *   小怪：卷球刺猬群（短距滚刺）→ 重壳陆龟（高防慢速肉盾）→ 鼓气河豚（生态风味）
 *   BOSS：铁背巨龟王（重壳顶撞 / 缩壳滚轮碾压 / 硬壳反震）
 * 纯数据；3D 模型与关卡接线由 B 负责。
 */

import type { StageEncounter } from './stage1';

/** 1-2 横版推进关长度（米）。 */
export const STAGE2_LENGTH = 40;

/** 1-2 的遭遇序列（先小怪组合，再关底 BOSS）。 */
export const STAGE2_ENCOUNTERS: readonly StageEncounter[] = [
  {
    id: 'mob-roller-hedgehog-1',
    kind: 'hedgehog_mob',
    isBoss: false,
    name: '卷球刺猬群',
    bioTag: '多细胞小动物 · 短距滚刺',
    bioFact: '遇到危险会蜷成刺球滚出去，是检验玩家跳跃与走位的第一个小考。',
    spawnX: 12.5,
    hp: 45,
    atk: 7,
    def: 3,
    spd: 64,
    aiStyle: 'roller',
    triggersLoot: true,
    lootTitle: '击退卷球刺猬群！获得一件进化零件',
    dropPool: ['body.hedgehog', 'body.turtle', 'body.puffer', 'legs.frog', 'wings.crab'],
  },
  {
    id: 'mob-heavy-turtle-1',
    kind: 'turtle_mob',
    isBoss: false,
    name: '重壳陆龟',
    bioTag: '多细胞小动物 · 高防慢速',
    bioFact: '背甲厚重、移动缓慢，硬碰硬不是好主意——绕背或破甲更有效。',
    spawnX: 19.5,
    hp: 90,
    atk: 8,
    def: 8,
    spd: 36,
    aiStyle: 'crawl',
    triggersLoot: true,
    lootTitle: '击穿了重壳防线！获得一件进化零件',
    dropPool: [
      'body.turtle',
      'body.puffer',
      'wings.crab',
      'beak.croc',
      'tail.scorpion',
      'legs.frog',
    ],
  },
  {
    id: 'mob-puffer-1',
    kind: 'puffer_mob',
    isBoss: false,
    name: '鼓气河豚',
    bioTag: '河豚 · 受击鼓胀',
    bioFact: '受击会把身体鼓成刺球，把冒进的近战玩家弹开。',
    spawnX: 26.5,
    hp: 45,
    atk: 7,
    def: 3,
    spd: 52,
    aiStyle: 'crawl',
    triggersLoot: false,
  },
  {
    id: 'boss-turtle-king',
    kind: 'boss_turtle_king',
    isBoss: true,
    name: '铁背巨龟王',
    bioTag: '1-2 关底 BOSS · 防御与反伤',
    bioFact:
      '不动要塞！常态 DEF=12，缩壳时反弹 25% 近战伤害；看准缩壳滚轮的前摇跳过去，等它翻肚皮的 1.5s 打满爆发。',
    spawnX: 34.5,
    hp: 280,
    atk: 14,
    def: 12,
    spd: 48,
    aiStyle: 'boss_king',
    triggersLoot: true,
    lootTitle: '🏆 击败 BOSS 铁背巨龟王！夺取硬壳反震零件',
    dropPool: [
      'body.turtle',
      'wings.crab',
      'beak.croc',
      'crest.rhino',
      'legs.frog',
      'body.puffer',
      'tail.scorpion',
      'wings.jetpack',
    ],
  },
];

/** 保留旧命名习惯：波次 = 遭遇序列。 */
export const STAGE2_WAVES = STAGE2_ENCOUNTERS;

/** 1-2 的 BOSS 掉落期望（供 UI/调试面板展示）。 */
export const STAGE2_BOSS_DROPS: readonly string[] = [
  'body.turtle',
  'wings.crab',
  'beak.croc',
  'crest.rhino',
];
