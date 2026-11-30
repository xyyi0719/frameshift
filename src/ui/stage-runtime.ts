/**
 * 关卡运行时数据适配（B 负责）。
 * ---------------------------------------------------------------
 * 全部来自 A 的 core 数据：STAGE1_* / STAGE2_* / BOSS_PROFILES / LEVEL_DIRECTORY。
 * UI 不写死遭遇位置、波次或掉落数值。
 */

import {
  BOSS_PROFILE_BY_ID,
  FROG_KING_MOVES,
  LEVEL_DIRECTORY,
  STAGE1_ENCOUNTERS,
  STAGE1_HURDLE_X,
  STAGE1_LENGTH,
  STAGE2_ENCOUNTERS,
  STAGE2_LENGTH,
  STAGE3_ENCOUNTERS,
  STAGE3_LENGTH,
  STAGE4_ENCOUNTERS,
  STAGE4_LENGTH,
  STAGE4_HEIGHT_PLATFORMS,
  STAGE5_ENCOUNTERS,
  STAGE5_LENGTH,
  STAGE5_HAZARDS,
  STAGE6_ENCOUNTERS,
  STAGE6_LENGTH,
  STAGE6_CHARGE_LANE,
  STAGE7_ENCOUNTERS,
  STAGE7_LENGTH,
  STAGE8_ENCOUNTERS,
  STAGE8_LENGTH,
  TESLA_KING_MOVES,
  TESLA_KING_PROFILE,
  OVERLORD_PHASE1_MOVES,
  OVERLORD_PHASE2_MOVES,
  OVERLORD_PASSIVE,
  SCORPION_KING_MOVES,
  SCORPION_KING_PROFILE,
  RHINO_KING_MOVES,
  RHINO_KING_PROFILE,
  CROC_KING_MOVES,
  CROC_KING_PROFILE,
  EAGLE_KING_MOVES,
  EAGLE_KING_PROFILE,
  TURTLE_KING_MOVES,
  TURTLE_KING_PROFILE,
  type BossMoveDef,
  type BossPassiveDef,
  type LevelDirectoryItem,
} from '../core';

export type StageTheme = 'pond' | 'quarry' | 'swamp' | 'sky' | 'grass' | 'scrapyard' | 'realm';

export interface RuntimeEncounter {
  readonly id: string;
  readonly kind: string;
  readonly isBoss: boolean;
  readonly name: string;
  readonly bioTag: string;
  readonly bioFact: string;
  readonly spawnX: number;
  readonly hp: number;
  readonly atk: number;
  readonly def: number;
  readonly spd: number;
  readonly aiStyle: string;
  readonly triggersLoot?: boolean;
  readonly lootTitle?: string;
  readonly dropPool?: readonly string[];
}

export interface StageRuntime {
  readonly number: number;
  readonly id: string;
  readonly name: string;
  readonly length: number;
  readonly hurdleX: number;
  readonly theme: StageTheme;
  readonly encounters: readonly RuntimeEncounter[];
  readonly bossMoves: readonly BossMoveDef[];
  readonly bossPassive?: BossPassiveDef;
  readonly bossName: string;
  readonly placeholder: boolean;
  readonly platforms?: readonly { x: number; height: number; width?: number }[];
  readonly hazards?: readonly { x: number; radius: number; dps: number; durationTicks: number }[];
  readonly chargeLane?: { travelDistance: number; speed: number; telegraphTicks: number };
}

export function stage1Runtime(): StageRuntime {
  return {
    number: 1,
    id: 'stage-1',
    name: LEVEL_DIRECTORY.find((item) => item.number === 1)?.name ?? '微光池畔',
    length: STAGE1_LENGTH,
    hurdleX: STAGE1_HURDLE_X,
    theme: 'pond',
    encounters: STAGE1_ENCOUNTERS,
    bossMoves: FROG_KING_MOVES,
    bossPassive: BOSS_PROFILE_BY_ID['boss-frog-king']?.passive,
    bossName: BOSS_PROFILE_BY_ID['boss-frog-king']?.name.zh ?? '巨蛙王',
    placeholder: false,
  };
}

export function stage2Runtime(): StageRuntime {
  return {
    number: 2,
    id: 'stage-2',
    name: LEVEL_DIRECTORY.find((item) => item.number === 2)?.name ?? '硬壳小丘',
    length: STAGE2_LENGTH,
    hurdleX: -1,
    theme: 'quarry',
    encounters: STAGE2_ENCOUNTERS,
    bossMoves: TURTLE_KING_MOVES,
    bossPassive: TURTLE_KING_PROFILE.passive,
    bossName: TURTLE_KING_PROFILE.name.zh,
    placeholder: false,
  };
}

export function stage3Runtime(): StageRuntime {
  return {
    number: 3,
    id: 'stage-3',
    name: LEVEL_DIRECTORY.find((item) => item.number === 3)?.name ?? '沼泽巨鳄王',
    length: STAGE3_LENGTH,
    hurdleX: -1,
    theme: 'swamp',
    encounters: STAGE3_ENCOUNTERS,
    bossMoves: CROC_KING_MOVES,
    bossPassive: CROC_KING_PROFILE.passive,
    bossName: CROC_KING_PROFILE.name.zh,
    placeholder: false,
  };
}

export function stage4Runtime(): StageRuntime {
  return {
    number: 4,
    id: 'stage-4',
    name: LEVEL_DIRECTORY.find((item) => item.number === 4)?.name ?? '疾风鹰王',
    length: STAGE4_LENGTH,
    hurdleX: -1,
    theme: 'sky',
    encounters: STAGE4_ENCOUNTERS,
    bossMoves: EAGLE_KING_MOVES,
    bossPassive: EAGLE_KING_PROFILE.passive,
    bossName: EAGLE_KING_PROFILE.name.zh,
    placeholder: false,
    platforms: STAGE4_HEIGHT_PLATFORMS.map((p) => ({ ...p, width: 5.5 })),
  };
}

export function stage5Runtime(): StageRuntime {
  return {
    number: 5,
    id: 'stage-5',
    name: LEVEL_DIRECTORY.find((item) => item.number === 5)?.name ?? '幽光巨蝎',
    length: STAGE5_LENGTH,
    hurdleX: -1,
    theme: 'swamp',
    encounters: STAGE5_ENCOUNTERS,
    bossMoves: SCORPION_KING_MOVES,
    bossPassive: SCORPION_KING_PROFILE.passive,
    bossName: SCORPION_KING_PROFILE.name.zh,
    placeholder: false,
    hazards: STAGE5_HAZARDS,
  };
}

export function stage6Runtime(): StageRuntime {
  return {
    number: 6,
    id: 'stage-6',
    name: LEVEL_DIRECTORY.find((item) => item.number === 6)?.name ?? '裂地犀牛王',
    length: STAGE6_LENGTH,
    hurdleX: -1,
    theme: 'grass',
    encounters: STAGE6_ENCOUNTERS,
    bossMoves: RHINO_KING_MOVES,
    bossPassive: RHINO_KING_PROFILE.passive,
    bossName: RHINO_KING_PROFILE.name.zh,
    placeholder: false,
    chargeLane: {
      travelDistance: STAGE6_CHARGE_LANE.travelDistance,
      speed: STAGE6_CHARGE_LANE.speed,
      telegraphTicks: STAGE6_CHARGE_LANE.telegraphTicks,
    },
  };
}

export function stage7Runtime(): StageRuntime {
  return {
    number: 7,
    id: 'stage-7',
    name: LEVEL_DIRECTORY.find((item) => item.number === 7)?.name ?? '特斯拉机甲鸡',
    length: STAGE7_LENGTH,
    hurdleX: -1,
    theme: 'scrapyard',
    encounters: STAGE7_ENCOUNTERS,
    bossMoves: TESLA_KING_MOVES,
    bossPassive: TESLA_KING_PROFILE.passive,
    bossName: TESLA_KING_PROFILE.name.zh,
    placeholder: true,
  };
}

export function stage8Runtime(): StageRuntime {
  return {
    number: 8,
    id: 'stage-8',
    name: LEVEL_DIRECTORY.find((item) => item.number === 8)?.name ?? '苍穹铁羽暴君鸡',
    length: STAGE8_LENGTH,
    hurdleX: -1,
    theme: 'realm',
    encounters: STAGE8_ENCOUNTERS,
    bossMoves: [...OVERLORD_PHASE1_MOVES, ...OVERLORD_PHASE2_MOVES],
    bossPassive: OVERLORD_PASSIVE,
    bossName: '苍穹铁羽暴君鸡',
    placeholder: true,
  };
}

export function runtimeForStage(number: number): StageRuntime {
  if (number === 2) return stage2Runtime();
  if (number === 3) return stage3Runtime();
  if (number === 4) return stage4Runtime();
  if (number === 5) return stage5Runtime();
  if (number === 6) return stage6Runtime();
  if (number === 7) return stage7Runtime();
  if (number === 8) return stage8Runtime();
  return stage1Runtime();
}

/** 1-2 解锁；其余沿用 A 的目录锁定态（1-3 ~ 1-8）。 */
export function runtimeDirectory(): LevelDirectoryItem[] {
  return LEVEL_DIRECTORY.map((item) => {
    if (item.number < 2) return item;
    return {
      ...item,
      unlocked: true,
      badge: `可玩 · 1-${item.number}`,
      enemiesPreview: item.enemiesPreview,
    };
  });
}
