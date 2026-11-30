/**
 * 拼装小鸡 · 四页面多屏架构主编排（P-035 ~ P-038）
 * ---------------------------------------------------------------
 * 路线 A 完整画面流（配流畅幕布转场 + 3D 镜头切换）：
 *   1. 'title'    ：全屏 3D 游戏主页面
 *   2. 'assembly' ：专属装配车间（左侧 36 件动物+机械零件库、躯干 3 拼色、3 阶粒子、微调、撤销、3 方案保存）
 *   3. 'select'   ：关卡目录页（1 ~ 6 关目录卡片）
 *   4. 'level'    ：全屏 2.5D 横版 3D 推图关卡（聚焦式实体键帽教学 + 单细胞/小动物小怪 + 关底 BOSS + 右上角终点小地图 + 三选一）
 */

import './../styles.css';
import {
  PART_BY_ID,
  PART_DEFS,
  SLOT_IDS,
  STAGE1_CATALOG,
  SYNERGIES,
  applyEdit,
  cloneCreature,
  countParts,
  createCreature,
  buildLootOptions,
  startExpedition,
  beginStage,
  completeStage,
  dieInStage,
  interruptDuringStage,
  abandonExpedition,
  checkpoint,
  lootSeedFor,
  practiceSeed,
  practiceLootSeed,
  unlockedPartsForStage,
  applyUnlocks,
  basicPartsUnlocked,
  practiceBuildFor,
  deriveStats,
  synergyNotes,
  type Creature,
  type CreatureStats,
  type PartDef,
  type SlotId,
  type SlotTweak,
  type SynergyNote,
  type LootOption,
  type SettleOutcome,
} from '../core';
import { CodexScreen, StoreScreen } from './meta-screens';
import {
  claimCodexMilestone,
  claimStarChest,
  codexIdForEnemy,
  loadMetaSave,
  purchaseConvenienceMeta,
  recordDefeat,
  recordEncounter,
  settleStageMeta,
  totalStars,
  writeMetaSave,
  CODEX_BY_ID,
  type CodexEntry,
  type ConvenienceItem,
  type MetaSave,
} from './meta-store';
import { ChickModel } from '../render3d/chick';
import { SceneView } from '../render3d/scene';
import { el } from './dom';
import { PartDrag } from './drag';
import { PerfPanel } from './perf';
import { RewardModal } from './reward-modal';
import { SlotRings } from './rings';
import { LevelSelectScreen, ScreenTransition, TitleScreen } from './screens';
import { Sidebar } from './sidebar';
import { StageBattleArena } from './stage-battle';
import { runtimeForStage, type RuntimeEncounter } from './stage-runtime';
import { StatsBar } from './stats-bar';
import { t } from './strings';
import { TweakPanel } from './tweak-panel';

type AppScreen = 'title' | 'assembly' | 'select' | 'level';

const PRESET_STORAGE_KEY = 'build-a-chick.presets.v1';

interface SavedPreset {
  name: string;
  creature: Creature;
  savedAt: number;
}

function loadPresets(): Record<string, SavedPreset> {
  try {
    const raw = localStorage.getItem(PRESET_STORAGE_KEY);
    if (!raw) return {};
    return JSON.parse(raw) as Record<string, SavedPreset>;
  } catch {
    return {};
  }
}

function savePresets(data: Record<string, SavedPreset>): void {
  try {
    localStorage.setItem(PRESET_STORAGE_KEY, JSON.stringify(data));
  } catch {
    // ignore storage quota errors
  }
}

function buildCreatureFromLoadout(id: string, loadout: Partial<Record<SlotId, string[]>>): Creature {
  let c = createCreature(id);
  for (const slot of SLOT_IDS) {
    for (const defId of loadout[slot] ?? []) {
      const r = applyEdit(c, { type: 'equipOrUpgrade', slot, defId });
      if (r.ok) c = r.creature;
    }
  }
  return c;
}

export class App {
  private readonly root: HTMLElement;
  private readonly scene: SceneView;
  private readonly player: ChickModel;

  private readonly transition: ScreenTransition;
  private readonly titleScreen: TitleScreen;
  private readonly levelSelectScreen: LevelSelectScreen;

  // 装配车间专属 UI 层
  private readonly topbar: HTMLElement;
  private readonly sidebarHost: HTMLElement;
  private readonly sidebar: Sidebar;
  private readonly rings: SlotRings;
  private readonly statsBar: StatsBar;
  private readonly perf: PerfPanel;
  private readonly tweakPanel: TweakPanel;
  private readonly rewardModal: RewardModal;
  private readonly battle: StageBattleArena;
  private readonly drag: PartDrag;
  private readonly toast: HTMLElement;
  private readonly undoBtn: HTMLButtonElement;
  private readonly catalogBtn: HTMLButtonElement;
  private readonly catalogDrawer: HTMLElement;
  private readonly presetBar: HTMLElement;
  private readonly notesEl: HTMLElement;
  private readonly countEl: HTMLElement;
  private readonly stageInfo: HTMLElement;
  private readonly stageFooter: HTMLElement;

  private screen: AppScreen = 'title';
  private creature: Creature = createCreature('local-chick');
  private history: Creature[] = [];
  private ownedIds = new Set<string>();
  private sandboxMode = false;
  private stage1Cleared = false;
  private currentStageNumber = 1;
  private readonly clearedStages = new Set<number>();
  private meta: MetaSave = loadMetaSave();
  private source = 0;
  private clearedLevels: Record<string, { stars?: number; cleared?: boolean }> = {};
  private rerollRemaining = 0;
  private entryMode: 'expedition' | 'practice' = 'practice';
  private practiceCreature: Creature | null = null;
  private practiceRunSeed = 0;
  private practiceVariant = 0;
  private activeCreature: Creature = this.creature;
  private lootRerollIndex = 0;
  private forceTutorial = false;
  private lootIndices: Record<string, number> = (() => { try { return JSON.parse(localStorage.getItem('build-a-chick.loot-index.v1') || '{}') as Record<string, number>; } catch { return {}; } })();
  private readonly codexScreen: CodexScreen;
  private readonly storeScreen: StoreScreen;
  private metaOverlay: 'codex' | 'store' | null = null;
  private sourceChip!: HTMLElement;
  private expContinueBtn!: HTMLButtonElement;
  private expAbandonBtn!: HTMLButtonElement;
  private lootSeed = 0x51c4b1;
  private stats: CreatureStats;
  private lastFrame = performance.now();
  private raf = 0;
  private pendingToast: number | null = null;
  private presets: Record<string, SavedPreset> = loadPresets();

  constructor(root: HTMLElement) {
    this.root = root;
    root.classList.add('build-a-chick', 'screen-title');
    root.replaceChildren();

    // ---------- 1. 全屏底层 3D 画布（四页面共享，切换时平滑运镜） ----------
    const stageRoot = el('div', 'app-stage-root');
    const sceneHost = el('div', 'scene-host');
    stageRoot.append(sceneHost);
    root.append(stageRoot);

    this.scene = new SceneView(sceneHost);
    this.player = new ChickModel({ variant: 'player' });
    this.scene.attach(this.player.root);
    this.scene.attach(this.player.shadow);

    // ---------- 2. 装配车间 UI（仅在 screen === 'assembly' 时显示） ----------
    this.topbar = el('header', 'topbar assembly-only');
    const brand = el('div', 'brand');
    const backHome = el('button', 'btn ghost home-back-btn', '← 主页');
    backHome.type = 'button';
    backHome.addEventListener('click', () => this.goScreen('title'));
    const brandText = el('div', 'brand-text');
    brandText.append(
      el('h1', 'brand-title', '装配车间'),
      el('div', 'brand-sub', 'ASSEMBLY WORKSHOP'),
    );
    brand.append(backHome, brandText);

    const statsHost = el('div', 'stats-host');
    const actions = el('div', 'top-actions');

    this.undoBtn = el('button', 'btn ghost', t('button.undo'));
    this.undoBtn.type = 'button';
    this.undoBtn.disabled = true;
    this.undoBtn.addEventListener('click', () => this.undo());

    this.catalogBtn = el('button', 'btn ghost', '进化秘典');
    this.catalogBtn.type = 'button';
    this.catalogBtn.addEventListener('click', () => this.openCodex());

    const toSelectBtn = el('button', 'btn primary fight-btn', '选择关卡 →');
    toSelectBtn.type = 'button';
    toSelectBtn.addEventListener('click', () => this.goScreen('select'));

    this.sourceChip = el('span', 'source-chip', '源质 0');
    this.expContinueBtn = el('button', 'btn primary exp-top-btn', '继续远征');
    this.expContinueBtn.type = 'button';
    this.expContinueBtn.addEventListener('click', () => this.continueExpedition());
    this.expAbandonBtn = el('button', 'btn ghost exp-top-btn', '放弃远征');
    this.expAbandonBtn.type = 'button';
    this.expAbandonBtn.addEventListener('click', () => this.abandonExpedition());
    const storeBtn = el('button', 'btn ghost', '源质商店');
    storeBtn.type = 'button';
    storeBtn.addEventListener('click', () => this.openStore());
    actions.append(this.sourceChip, this.expContinueBtn, this.expAbandonBtn, this.undoBtn, this.catalogBtn, storeBtn, toSelectBtn);
    this.topbar.append(brand, statsHost, actions);
    root.append(this.topbar);

    const assemblyShell = el('div', 'assembly-shell assembly-only');
    this.sidebarHost = el('div', 'sidebar-host');
    const assemblyOverlay = el('div', 'assembly-overlay');
    assemblyShell.append(this.sidebarHost, assemblyOverlay);
    root.append(assemblyShell);

    this.sidebar = new Sidebar(this.sidebarHost, {
      onPartPointerDown: (def, event) => this.drag.start(def, event),
      onAdd: (def) => this.equipPart(def),
      onRemove: (def) => this.downgradePart(def),
      onClear: (slot) => this.clearSlot(slot),
      onClearAll: () => this.clearAll(),
      onTweakSlot: (slot) => this.openTweak(slot),
      onToggleSandbox: (sandbox) => {
        this.sandboxMode = sandbox;
        this.refresh();
        this.showToast(
          sandbox ? '已开启全件试装（36 件全开，可自由体验 3 拼色与 3 阶粒子）' : '已切回肉鸽背包模式',
          'info',
        );
      },
    });

    this.rings = new SlotRings(assemblyOverlay, (slot) => this.openTweak(slot));
    this.drag = new PartDrag(root, this.rings, {
      onTap: (def) => this.equipPart(def),
      onDrop: (def, slot) => {
        if (slot === def.slot) this.equipPart(def);
      },
      onWrongSlot: (_def, slot) => {
        const name = slot ? t(`slot.${slot}.full` as 'slot.body.full') : '—';
        this.showToast(t('drag.wrong', { slot: name }), 'bad');
      },
    });

    this.statsBar = new StatsBar(statsHost);

    this.tweakPanel = new TweakPanel(assemblyOverlay, {
      onChange: (slot, tweak) => this.applyTweak(slot, tweak),
      onReset: (slot) => this.resetTweak(slot),
      onClose: () => this.rings.setSelected(null),
    });

    // 装配台左上角方案保存栏
    this.stageInfo = el('div', 'stage-info');
    const stageLine = el('div', 'stage-line');
    stageLine.append(el('span', 'live-dot'), el('span', '', '点击槽位环可微调 3D 造型 · 躯干支持 3 拼色融合'));
    this.presetBar = el('div', 'preset-bar');
    this.renderPresets();
    this.stageInfo.append(stageLine, this.presetBar);
    assemblyOverlay.append(this.stageInfo);

    // 装配台可折叠生物图鉴（默认收起，点顶栏按钮展开，画面更干净）
    this.catalogDrawer = this.buildCatalogDrawer();
    this.catalogDrawer.hidden = true;
    assemblyOverlay.append(this.catalogDrawer);

    // 装配台底部彩蛋组合提示
    this.stageFooter = el('div', 'stage-footer');
    const noteWrap = el('div', 'notes-wrap');
    noteWrap.append(el('span', 'notes-label', t('note.synergy')));
    this.notesEl = el('div', 'notes-list');
    noteWrap.append(this.notesEl);
    this.countEl = el('div', 'part-total', '0 PARTS');
    this.stageFooter.append(noteWrap, this.countEl);
    assemblyOverlay.append(this.stageFooter);

    // ---------- 3. 页面 1：主页面 ----------
    this.titleScreen = new TitleScreen(root, {
      onStartAssembly: () => this.goScreen('assembly'),
      onGoLevelSelect: () => this.goScreen('select'),
      onResetRun: () => this.resetRoguelikeRun(),
      onOpenCodex: () => this.openCodex(),
      onOpenStore: () => this.openStore(),
    });

    // ---------- 4. 页面 3：关卡目录页（1 ~ 6 关） ----------
    this.levelSelectScreen = new LevelSelectScreen(root, {
      onBackToAssembly: () => this.goScreen('assembly'),
      onBackToTitle: () => this.goScreen('title'),
      onEnterLevel: (item) => {
        if (item.unlocked) this.startPractice(item.number);
      },
      onOpenCodex: () => this.openCodex(),
      onOpenStore: () => this.openStore(),
      onClaimStarChest: (stars) => this.claimStarChest(stars),
      onStartExpedition: () => this.startNewExpedition(),
      onContinueExpedition: () => this.continueExpedition(),
      onPracticeLevel: (item) => {
        if (item.unlocked) this.startPractice(item.number);
      },
      onAbandonExpedition: () => this.abandonExpedition(),
      onReplayTutorial: () => this.replayTutorial(),
    });

    // ---------- 5. 页面 4：全屏 2.5D/3D 推图关卡 ----------
    this.battle = new StageBattleArena(root, this.scene, this.player, {
      onRequestLoot: (encounter, round, onPicked) => this.openLootModal(encounter, round, onPicked),
      onStageClear: (elapsed, stars, bankedSource) => this.settleClear(stars, bankedSource),
      onStageFail: () => this.handleStageFail(),
      onCodexEncounter: (enemyId) => this.recordCodexEncounter(enemyId),
      onCodexDefeat: (enemyId) => this.recordCodexDefeat(enemyId),
      onTutorialComplete: () => this.markTutorialComplete(),
      onGoAssembly: () => this.leaveStage('assembly'),
      onGoLevelSelect: () => this.leaveStage('select'),
      onRetry: () => this.retryCurrentStage(),
      onExpeditionContinue: () => this.continueExpeditionStage(),
      onNewExpedition: () => this.startNewExpedition(),
    });

    // 战后随机三选一弹窗 + F3 性能面板 + 转场层 + Toast
    this.rewardModal = new RewardModal(root);
    this.codexScreen = new CodexScreen(root, {
      onBack: () => this.closeMetaOverlay(),
      onClaimMilestone: (count) => this.claimMilestone(count),
      onOpenStore: () => this.openStore(),
    });
    this.storeScreen = new StoreScreen(root, {
      onBack: () => this.closeMetaOverlay(),
      onOpenCodex: () => this.openCodex(),
      onPurchase: (item) => this.purchase(item),
    });
    this.perf = new PerfPanel(root, {
      onAddLegs: () => this.loadDemoCombo('thorn_turtle'),
      onAddWings: () => this.loadDemoCombo('rocket_headbutt'),
      onClear: () => this.clearAll(),
    });
    this.transition = new ScreenTransition(root);
    this.toast = el('div', 'toast');
    root.append(this.toast);

    window.addEventListener('keydown', this.onGlobalKey);

    this.meta = loadMetaSave();
    this.source = this.meta.source;
    this.clearedLevels = { ...this.meta.clearedLevels };
    for (const key of Object.keys(this.clearedLevels)) {
      if (this.clearedLevels[key]?.cleared) this.clearedStages.add(Number(key.split('-')[1]));
    }
    this.stats = deriveStats(this.creature, PART_DEFS, SYNERGIES);
    this.refresh();
    this.refreshSourceUI();
    this.applyScreenImmediate('title');
    this.checkExpeditionInterruption();
    this.player.update(0.016, performance.now() / 1000, false);
    this.loop(performance.now());
  }

  /* ==========================================================================
   * 四页面切换 + 转场运镜（路线 A）
   * ========================================================================== */

  private goScreen(next: AppScreen): void {
    const banners: Partial<Record<AppScreen, { title: string; subtitle: string; holdMs: number }>> = {
      assembly: { title: '装配车间', subtitle: '给小鸡装上动物与机械零件', holdMs: 180 },
      select: { title: '关卡目录', subtitle: '选择要挑战的演化地图', holdMs: 180 },
    };
    this.transition.run(() => this.applyScreenImmediate(next), banners[next]);
  }

  private startNewExpedition(): void {
    if (this.sandboxMode) { this.showToast('全件试装状态不能进关，请先回肉鸽背包', 'bad'); return; }
    this.lootIndices = {};
    localStorage.removeItem('build-a-chick.loot-index.v1');
    const runSeed = (Date.now() ^ Math.imul(this.meta.source + 1, 0x9e3779b1)) >>> 0;
    const begin = (): void => {
      this.meta = { ...this.meta, expedition: startExpedition(this.meta, runSeed) };
      writeMetaSave(this.meta);
      this.entryMode = 'expedition';
      this.enterStage(1, true, false);
    };
    if (this.meta.conveniences.startingPick) {
      this.meta = { ...this.meta, conveniences: { ...this.meta.conveniences, startingPickId: undefined } };
      this.openStartingPick(begin, (def) => {
        this.meta = {
          ...this.meta,
          conveniences: { ...this.meta.conveniences, startingPickId: def.id },
        };
        writeMetaSave(this.meta);
      });
    } else {
      begin();
    }
  }

  private continueExpedition(): void {
    if (this.sandboxMode) { this.showToast('全件试装状态不能进关，请先回肉鸽背包', 'bad'); return; }
    const run = this.meta.expedition;
    if (!run?.active) {
      this.showToast('没有可继续的远征断点', 'info');
      return;
    }
    this.entryMode = 'expedition';
    this.enterStage(run.stageNumber, true, false);
  }

  private replayTutorial(): void {
    this.forceTutorial = true;
    this.entryMode = 'practice';
    this.practiceVariant = 0;
    this.practiceCreature = practiceBuildFor(1, 0);
    this.practiceRunSeed = practiceSeed();
    this.enterStage(1, true, false);
  }

  private markTutorialComplete(): void {
    if (this.meta.tutorialCompleted) return;
    this.meta = { ...this.meta, tutorialCompleted: true };
    writeMetaSave(this.meta);
  }

  private startPractice(stageNumber: number): void {
    if (this.sandboxMode) {
      this.showToast('全件试装状态不能进关，请先回肉鸽背包', 'bad');
      return;
    }
    this.entryMode = 'practice';
    this.practiceVariant = 0;
    this.practiceCreature = practiceBuildFor(stageNumber, this.practiceVariant);
    this.practiceRunSeed = practiceSeed();
    this.enterStage(stageNumber, true, false);
  }

  private abandonExpedition(): void {
    if (!this.meta.expedition?.active) return;
    if (!window.confirm('确定放弃当前远征？局内拼装会清空，已落袋的源质/图鉴/首通解锁保留。')) return;
    if (!window.confirm('再次确认：放弃后本局断点不可恢复。')) return;
    this.meta = { ...this.meta, expedition: abandonExpedition(this.meta.expedition) };
    writeMetaSave(this.meta);
    this.refresh();
    this.renderSelectScreen();
    this.showToast('已放弃远征', 'info');
  }

  private retryCurrentStage(): void {
    if (this.entryMode === 'practice') {
      this.practiceVariant = (this.practiceVariant + 1) % 4;
      this.practiceCreature = practiceBuildFor(this.currentStageNumber, this.practiceVariant);
      this.practiceRunSeed = practiceSeed();
    }
    this.enterStage(this.currentStageNumber, false, false);
  }

  private enterStage(stageNumber: number, withBanner = true, offerStartingPick = true): void {
    if (offerStartingPick && this.meta.conveniences.startingPick) {
      this.openStartingPick(() => this.enterStageNow(stageNumber, withBanner));
      return;
    }
    this.enterStageNow(stageNumber, withBanner);
  }

  private enterStageNow(stageNumber: number, withBanner: boolean): void {
    this.lootSeed = 0x51c4b1;
    this.currentStageNumber = stageNumber;
    this.lootRerollIndex = 0;
    const stage = runtimeForStage(stageNumber);
    let runCreature: Creature;
    if (this.entryMode === 'expedition' && this.meta.expedition?.active) {
      const begun = beginStage(this.meta.expedition, this.meta);
      this.meta = { ...this.meta, expedition: begun };
      writeMetaSave(this.meta);
      runCreature = begun.creature;
      this.rerollRemaining = begun.rerollsLeft;
    } else if (this.entryMode === 'practice' && this.practiceCreature) {
      runCreature = this.practiceCreature;
      this.rerollRemaining = this.meta.conveniences.rerollLevel;
    } else {
      runCreature = this.creature;
      this.rerollRemaining = 0;
    }
    this.activeCreature = runCreature;
    this.stats = deriveStats(runCreature, PART_DEFS, SYNERGIES);
    let mechPartCount = 0;
    let maxPartLevel = 1;
    for (const slot of SLOT_IDS) {
      for (const part of runCreature.slots[slot]) {
        const def = PART_BY_ID[part.defId];
        if (def?.theme === 'mech') mechPartCount += 1;
        maxPartLevel = Math.max(maxPartLevel, part.level);
      }
    }
    const banner = withBanner
      ? {
          title: `STAGE 0${stageNumber} · ${stage.name}`,
          subtitle:
            this.entryMode === 'practice'
              ? '练习模式 · 不计首通、不损失局外资产'
              : this.entryMode === 'expedition'
                ? `远征 · 第 ${stageNumber} 关 · 一命推进`
                : '从单细胞开始进化',
          holdMs: 650,
        }
      : undefined;
    this.transition.run(() => {
      this.applyScreenImmediate('level');
      const showTutorial = stageNumber === 1 && (this.forceTutorial || !this.meta.tutorialCompleted);
      this.battle.start(stage, this.stats, showTutorial, { mechPartCount, maxPartLevel });
      this.battle.setSourceValue(this.source);
      this.battle.setEntryMode(this.entryMode);
      this.forceTutorial = false;
    }, banner);
  }

  private checkExpeditionInterruption(): void {
    const run = this.meta.expedition;
    if (!run?.active || !run.inStage) return;
    const result = interruptDuringStage(run);
    this.meta = { ...this.meta, expedition: result.run };
    writeMetaSave(this.meta);
    if (!result.canRetry) {
      const backdrop = el('div', 'starting-pick-backdrop');
      const card = el('div', 'starting-pick-card interruption-card');
      card.append(
        el('div', 'eyebrow', 'EXPEDITION ENDED · 中断恢复'),
        el('h3', '', `远征在第 ${run.stageNumber} 关中断超过 1 次，已结束`),
        el('p', 'interruption-desc', '本局只有 1 次免费重开当前关的机会，第二次中断视同放弃；已落袋的源质、图鉴与首通解锁保留。'),
      );
      const again = el('button', 'btn primary', '开新远征');
      again.type = 'button';
      again.addEventListener('click', () => {
        backdrop.remove();
        this.startNewExpedition();
      });
      const close = el('button', 'btn ghost', '回到主页面');
      close.type = 'button';
      close.addEventListener('click', () => backdrop.remove());
      const actions = el('div', 'interruption-actions');
      actions.append(again, close);
      card.append(actions);
      backdrop.append(card);
      this.root.append(backdrop);
      this.renderSelectScreen();
      return;
    }
    const backdrop = el('div', 'starting-pick-backdrop');
    const card = el('div', 'starting-pick-card interruption-card');
    card.append(
      el('div', 'eyebrow', 'EXPEDITION CHECKPOINT · 中断恢复'),
      el('h3', '', `上次在第 ${result.run.stageNumber} 关中途退出`),
      el('p', 'interruption-desc', '本局还有 1 次免费重开当前关的机会；再中断一次将视同放弃远征。'),
    );
    const retry = el('button', 'btn primary', '重开本关');
    retry.type = 'button';
    retry.addEventListener('click', () => {
      backdrop.remove();
      this.entryMode = 'expedition';
      this.enterStage(result.run.stageNumber, true, false);
    });
    const end = el('button', 'btn ghost', '结束远征');
    end.type = 'button';
    end.addEventListener('click', () => {
      this.meta = { ...this.meta, expedition: dieInStage(result.run) };
      writeMetaSave(this.meta);
      backdrop.remove();
      this.refresh();
      this.renderSelectScreen();
      this.showToast('远征已结束', 'info');
    });
    const actions = el('div', 'interruption-actions');
    actions.append(retry, end);
    card.append(actions);
    backdrop.append(card);
    this.root.append(backdrop);
  }

  private openStartingPick(onDone: () => void, onPicked?: (def: PartDef) => void): void {
    const backdrop = el('div', 'starting-pick-backdrop');
    const card = el('div', 'starting-pick-card');
    const head = el('div', 'starting-pick-head');
    head.append(el('div', 'eyebrow', 'STARTING PICK · 开局自选'), el('h3', '', '选 1 件 Tier 1 基础零件带入本关'));
    const grid = el('div', 'starting-pick-grid');
    const close = (): void => { backdrop.remove(); };
    const pick = (def: PartDef): void => {
      this.meta = {
        ...this.meta,
        conveniences: { ...this.meta.conveniences, startingPickId: def.id },
      };
      onPicked?.(def);
      writeMetaSave(this.meta);
      close();
      onDone();
    };
    const parts = basicPartsUnlocked(this.meta).slice(0, 18);
    for (const def of parts) {
      const btn = el('button', 'starting-pick-item');
      btn.type = 'button';
      btn.append(
        el('b', '', def.name.zh),
        el('span', '', `${def.slot} · Tier ${def.tier}`),
      );
      btn.addEventListener('click', () => pick(def));
      grid.append(btn);
    }
    const skip = el('button', 'btn ghost', '跳过本关自选');
    skip.type = 'button';
    skip.addEventListener('click', () => { close(); onDone(); });
    card.append(head, grid, skip);
    backdrop.append(card);
    this.root.append(backdrop);
  }

  private applyScreenImmediate(next: AppScreen): void {
    if (this.screen === 'level' && next !== 'level') {
      this.battle.stop();
      this.rewardModal.close();
    }
    this.screen = next;
    this.root.classList.remove('screen-title', 'screen-assembly', 'screen-select', 'screen-level');
    this.root.classList.add(`screen-${next}`);

    this.titleScreen.setVisible(next === 'title');
    this.levelSelectScreen.setVisible(next === 'select');
    this.rings.setVisible(next === 'assembly');
    if (next !== 'assembly') {
      this.tweakPanel.close();
      this.rings.setSelected(null);
    }

    this.scene.setMode(next, next === 'level');
    if (next !== 'level') {
      this.player.setWorld(0, 0, 0);
      this.player.setFacing(1);
      this.player.setDown(false);
    }

    if (next === 'select') this.renderSelectScreen();
    this.titleScreen.setSummary(this.ownedIds.size, this.stage1Cleared);
    this.refresh();
  }

  private openLootModal(
    encounter: RuntimeEncounter,
    round: 1 | 2 | 3,
    onPicked: (option: LootOption, nextStats: CreatureStats) => void,
  ): void {
    const pool = encounter.dropPool ?? [];
    const key = `${this.currentStageNumber}:${round}`;
    let rerollIndex = this.lootIndices[key] ?? 0;
    const target =
      this.entryMode === 'expedition' && this.meta.expedition?.active
        ? this.meta.expedition.creature
        : this.entryMode === 'practice' && this.practiceCreature
          ? this.practiceCreature
          : this.creature;
    const seedFor = (index: number): number =>
      this.entryMode === 'expedition' && this.meta.expedition
        ? lootSeedFor(this.meta.expedition.runSeed, this.currentStageNumber, round, index)
        : this.entryMode === 'practice'
          ? practiceLootSeed(this.practiceRunSeed, round, index)
          : (this.lootSeed ^ Math.round(encounter.spawnX * 1000) ^ (round * 2654435761)) >>> 0;
    const makeOptions = (): LootOption[] => buildLootOptions(target, pool, {
      seed: seedFor(rerollIndex),
      round,
      isBoss: round === 3,
    });
    let remaining = this.rerollRemaining;
    const options = makeOptions();
    const reroll = remaining > 0 ? {
      remaining,
      handler: () => {
        if (remaining <= 0) return null;
        remaining -= 1;
        this.rerollRemaining = remaining;
        rerollIndex += 1;
        this.lootIndices[key] = rerollIndex;
        localStorage.setItem('build-a-chick.loot-index.v1', JSON.stringify(this.lootIndices));
        return { options: makeOptions(), remaining };
      },
    } : undefined;
    this.rewardModal.open(encounter.name, round, 3, options, (option) => {
      if (option.kind === 'part' && option.def) {
        const def = option.def;
        const res = applyEdit(target, {
          type: 'equipOrUpgrade',
          slot: def.slot,
          defId: def.id,
        });
        if (res.ok) {
          if (this.entryMode === 'expedition' && this.meta.expedition?.active) {
            this.meta = { ...this.meta, expedition: { ...this.meta.expedition, creature: res.creature } };
            writeMetaSave(this.meta);
          } else if (this.entryMode === 'practice') {
            this.practiceCreature = res.creature;
          } else {
            this.creature = res.creature;
          }
          this.activeCreature = res.creature;
          this.stats = res.stats;
          this.player.setCreature(res.creature);
          this.player.flashSlot(def.slot);
          this.showToast(`获得并装备：${def.name.zh}！`, 'ok');
        } else {
          this.showToast(`「${def.name.zh}」已收入零件背包！`, 'info');
        }
      } else if (option.kind === 'siphon') {
        this.showToast('生命汲取：立即回复生命', 'ok');
      } else if (option.kind === 'shield') {
        this.showToast('临时进化护盾：本关减伤', 'ok');
      } else if (option.kind === 'bank') {
        this.showToast(`暂存 +${option.effect?.source ?? 15} 原初源质（通关落袋）`, 'ok');
      }
      this.refresh();
      onPicked(option, this.stats);
    }, reroll);
  }

  private settleClear(
    stars: number,
    bankedSource: number,
  ): SettleOutcome & {
    firstClear: boolean;
    baseSource: number;
    starBonus: number;
    newStarChests: number[];
    unlockedParts: string[];
  } {
    const stage = runtimeForStage(this.currentStageNumber);
    const isPractice = this.entryMode === 'practice';
    const previousUnlocked = new Set(this.meta.unlockedParts);
    const result = settleStageMeta(
      stage.id,
      { stars, bankedSource: isPractice ? 0 : bankedSource },
      this.meta,
      isPractice ? 'practice' : 'expedition',
    );
    this.meta = result.save;
    this.source = this.meta.source;
    this.clearedLevels = { ...this.meta.clearedLevels };
    if (!isPractice) this.clearedStages.add(this.currentStageNumber);
    this.stage1Cleared = this.clearedStages.has(1);
    let unlockedParts: string[] = [];
    if (!isPractice && result.outcome.firstClear) {
      this.meta = { ...this.meta, ...applyUnlocks(this.meta, stage.id) };
      unlockedParts = this.meta.unlockedParts.filter((id) => !previousUnlocked.has(id));
    }
    if (!isPractice && this.meta.expedition?.active) {
      this.meta = { ...this.meta, expedition: completeStage(this.meta.expedition) };
    }
    writeMetaSave(this.meta);
    this.battle.setSourceValue(this.source);
    this.titleScreen.setSummary(this.ownedIds.size, this.stage1Cleared);
    this.refreshSourceUI();
    return {
      ...result.outcome,
      firstClear: result.outcome.breakdown.firstClear > 0,
      baseSource: result.outcome.breakdown.firstClear,
      starBonus: 0,
      newStarChests: result.outcome.starChest ? [result.outcome.starChest.threshold] : [],
      unlockedParts,
    };
  }

  private handleStageFail(): void {
    if (this.entryMode === 'expedition' && this.meta.expedition?.active) {
      this.meta = { ...this.meta, expedition: { ...dieInStage(this.meta.expedition), creature: createCreature('expedition-chick') } };
      writeMetaSave(this.meta);
      this.refresh();
    } else {
      this.saveEconomy();
    }
  }

  private leaveStage(next: 'assembly' | 'select'): void {
    if (this.entryMode === 'expedition' && this.meta.expedition?.active && this.meta.expedition.inStage) {
      const result = interruptDuringStage(this.meta.expedition);
      this.meta = { ...this.meta, expedition: result.run };
      writeMetaSave(this.meta);
      this.showToast(result.canRetry ? '已退出本关，消耗本局 1 次意外退出重开机会' : '远征已结束', 'info');
    }
    this.goScreen(next);
  }

  private continueExpeditionStage(): void {
    const run = this.meta.expedition;
    if (!run?.active) {
      this.showToast('第一卷已通关，暂无下一关', 'info');
      return;
    }
    this.entryMode = 'expedition';
    this.enterStage(run.stageNumber, true, false);
  }

  private saveEconomy(): void {
    this.meta = {
      ...this.meta,
      source: this.source,
      clearedLevels: this.clearedLevels,
    };
    writeMetaSave(this.meta);
    this.refreshSourceUI();
  }

  private openCodex(): void {
    this.metaOverlay = 'codex';
    this.codexScreen.open(this.meta);
    this.storeScreen.close();
  }

  private openStore(): void {
    this.metaOverlay = 'store';
    this.storeScreen.open(this.meta);
    this.codexScreen.close();
  }

  private closeMetaOverlay(): void {
    this.metaOverlay = null;
    this.codexScreen.close();
    this.storeScreen.close();
    this.refreshSourceUI();
  }

  private claimMilestone(count: number): string | null {
    const result = claimCodexMilestone(this.meta, count);
    if (result.error) return result.error;
    this.meta = result.save;
    this.source = this.meta.source;
    writeMetaSave(this.meta);
    this.metaSourceUpdated();
    return null;
  }

  private claimStarChest(stars: number): string | null {
    const result = claimStarChest(this.meta, stars);
    if (result.error) return result.error;
    this.meta = result.save;
    this.source = this.meta.source;
    writeMetaSave(this.meta);
    this.metaSourceUpdated();
    this.renderSelectScreen();
    return null;
  }

  private purchase(item: ConvenienceItem): string | null {
    const result = purchaseConvenienceMeta(this.meta, item);
    if (result.error) return result.error;
    this.meta = result.save;
    this.source = this.meta.source;
    writeMetaSave(this.meta);
    this.metaSourceUpdated();
    return null;
  }

  private metaSourceUpdated(): void {
    this.refreshSourceUI();
    this.codexScreen.setSave(this.meta);
    this.storeScreen.setSave(this.meta);
    this.renderSelectScreen();
  }

  private recordCodexEncounter(enemyId: string): CodexEntry | null {
    const result = recordEncounter(this.meta, enemyId);
    this.meta = result.save;
    writeMetaSave(this.meta);
    this.codexScreen.setSave(this.meta);
    return result.isNewSpecies ? CODEX_BY_ID[codexIdForEnemy(enemyId) ?? ''] ?? null : null;
  }

  private recordCodexDefeat(enemyId: string): void {
    const result = recordDefeat(this.meta, enemyId);
    this.meta = result.save;
    writeMetaSave(this.meta);
    this.codexScreen.setSave(this.meta);
  }


  private refreshSourceUI(): void {
    if (this.sourceChip) this.sourceChip.textContent = `源质 ${this.source}`;
    this.titleScreen?.setSource(this.source);
    this.codexScreen?.setSave(this.meta);
    this.storeScreen?.setSave(this.meta);
  }

  private selectBrief(): string {
    return `出战小鸡：HP ${this.stats.hp} · ATK ${this.stats.atk} · DEF ${this.stats.def} · 已装 ${countParts(this.creature)} 项 · 源质 ${this.source}`;
  }

  private unlockedPracticeStages(): number[] {
    const out = [1];
    for (let n = 2; n <= 8; n += 1) {
      if (this.meta.clearedLevels[`stage-${n - 1}`]?.cleared === true) out.push(n);
    }
    return out;
  }

  private renderSelectScreen(): void {
    if (!this.levelSelectScreen) return;
    this.levelSelectScreen.render(
      this.selectBrief(),
      this.stage1Cleared,
      totalStars(this.meta),
      this.meta.starChestsClaimed,
      this.meta.expedition
        ? { active: this.meta.expedition.active, stageNumber: this.meta.expedition.stageNumber, inStage: this.meta.expedition.inStage }
        : null,
      this.unlockedPracticeStages(),
    );
  }

  /* ==========================================================================
   * 快捷键 / 图鉴 / 装配 / 撤销 / 方案保存
   * ========================================================================== */

  private onGlobalKey = (ev: KeyboardEvent): void => {
    if (ev.code === 'F3') {
      ev.preventDefault();
      this.perf.setOpen(!this.perf.isOpen);
      return;
    }
    if (this.screen === 'assembly' && (ev.ctrlKey || ev.metaKey) && ev.key.toLowerCase() === 'z') {
      ev.preventDefault();
      this.undo();
    }
  };

  private buildCatalogDrawer(): HTMLElement {
    const box = el('aside', 'catalog-drawer');
    const head = el('div', 'catalog-head');
    head.append(el('span', 'catalog-title', '第 1 关生物演化与掉落图鉴'));
    const close = el('button', 'catalog-close', '收起');
    close.type = 'button';
    close.addEventListener('click', () => this.toggleCatalog());
    head.append(close);

    const list = el('div', 'catalog-list');
    for (const entry of STAGE1_CATALOG) {
      const row = el('div', 'catalog-item');
      const top = el('div', 'catalog-item-top');
      const dot = el('span', 'catalog-dot');
      dot.style.background = entry.iconColor;
      top.append(dot, el('b', 'catalog-name', entry.name));
      const blurb = el('p', 'catalog-blurb', entry.blurb);
      const drops = el('div', 'catalog-drops');
      for (const id of entry.sampleDrops) {
        const def = PART_BY_ID[id];
        if (def) drops.append(el('span', 'catalog-drop-chip', def.name.zh));
      }
      row.append(top, blurb, drops);
      list.append(row);
    }
    box.append(head, list);
    return box;
  }

  private toggleCatalog(): void {
    const nextHidden = !this.catalogDrawer.hidden;
    this.catalogDrawer.hidden = nextHidden;
    this.catalogBtn.classList.toggle('active', !nextHidden);
  }

  private pushHistory(): void {
    this.history.push(cloneCreature(this.creature));
    if (this.history.length > 25) this.history.shift();
    this.undoBtn.disabled = this.history.length === 0;
  }

  private undo(): void {
    if (this.screen !== 'assembly' || this.history.length === 0) return;
    const prev = this.history.pop();
    if (!prev) return;
    this.creature = prev;
    this.undoBtn.disabled = this.history.length === 0;
    this.refresh();
    this.showToast(t('toast.undo'), 'info');
  }

  private equipPart(def: PartDef): void {
    if (this.screen !== 'assembly') return;
    if (this.meta.expedition?.active && !this.sandboxMode) {
      this.showToast('远征中不能改装，清完本卷或放弃后可自由装配', 'bad');
      return;
    }
    const res = applyEdit(this.creature, { type: 'equipOrUpgrade', slot: def.slot, defId: def.id });
    if (!res.ok) {
      if (res.code === 'max_level') this.showToast(t('toast.maxLevel', { name: def.name.zh }), 'info');
      else if (res.code === 'fusion_full') this.showToast(t('toast.fusionFull'), 'bad');
      else this.showToast(t('toast.error'), 'bad');
      return;
    }
    this.pushHistory();
    this.creature = res.creature;
    this.ownedIds.add(def.id);
    this.refresh();
    this.rings.flash(def.slot);
    this.player.flashSlot(def.slot);

    const curInst = this.creature.slots[def.slot].find((p) => p.defId === def.id);
    if (res.action === 'upgraded' && curInst) {
      this.showToast(t('toast.upgraded', { name: def.name.zh, lv: curInst.level }), 'ok');
    } else if (res.action === 'fused') {
      this.showToast(t('toast.fused', { name: def.name.zh, n: this.creature.slots.body.length }), 'ok');
    } else if (res.action === 'replaced') {
      this.showToast(t('toast.replaced', { name: def.name.zh }), 'ok');
    } else {
      this.showToast(t('toast.installed', { name: def.name.zh }), 'ok');
    }
  }

  private downgradePart(def: PartDef): void {
    if (this.meta.expedition?.active && !this.sandboxMode) return;
    if (this.screen !== 'assembly') return;
    const res = applyEdit(this.creature, { type: 'downgradePart', slot: def.slot, defId: def.id });
    if (!res.ok) return;
    this.pushHistory();
    this.creature = res.creature;
    this.refresh();
    const curInst = this.creature.slots[def.slot].find((p) => p.defId === def.id);
    if (res.action === 'downgraded' && curInst) {
      this.showToast(t('toast.downgraded', { name: def.name.zh, lv: curInst.level }), 'info');
    } else {
      this.showToast(t('toast.removed', { name: def.name.zh }), 'info');
    }
  }

  private clearSlot(slot: SlotId): void {
    if (this.meta.expedition?.active && !this.sandboxMode) return;
    if (this.screen !== 'assembly' || this.creature.slots[slot].length === 0) return;
    const res = applyEdit(this.creature, { type: 'clearSlot', slot });
    if (!res.ok) return;
    this.pushHistory();
    this.creature = res.creature;
    if (this.tweakPanel.slot === slot) this.tweakPanel.close();
    this.refresh();
    this.showToast(t('toast.cleared', { slot: t(`slot.${slot}.full` as 'slot.body.full') }), 'info');
  }

  private clearAll(): void {
    if (this.meta.expedition?.active && !this.sandboxMode) return;
    if (this.screen !== 'assembly') return;
    this.pushHistory();
    this.creature = createCreature(this.creature.id);
    this.tweakPanel.close();
    this.rings.setSelected(null);
    this.refresh();
    this.showToast(t('toast.clearAll'), 'info');
  }

  private openTweak(slot: SlotId): void {
    if (this.screen !== 'assembly') return;
    if (this.creature.slots[slot].length === 0) {
      this.showToast(`「${t(`slot.${slot}` as 'slot.body')}」还没装零件，装上后即可微调造型`, 'info');
      return;
    }
    this.rings.setSelected(slot);
    this.tweakPanel.open(slot, this.creature.tweaks?.[slot]);
  }

  private applyTweak(slot: SlotId, tweak: SlotTweak): void {
    const res = applyEdit(this.creature, { type: 'setTweak', slot, tweak });
    if (!res.ok) return;
    this.creature = res.creature;
    this.player.setCreature(this.creature);
  }

  private resetTweak(slot: SlotId): void {
    const res = applyEdit(this.creature, { type: 'resetTweak', slot });
    if (!res.ok) return;
    this.pushHistory();
    this.creature = res.creature;
    this.refresh();
    this.showToast(`已恢复「${t(`slot.${slot}` as 'slot.body')}」默认造型`, 'info');
  }

  private renderPresets(): void {
    this.presetBar.replaceChildren();
    this.presetBar.append(el('span', 'preset-label', '方案保存'));
    for (const key of ['1', '2', '3']) {
      const saved = this.presets[key];
      const wrap = el('div', 'preset-slot');
      const loadBtn = el('button', `preset-btn ${saved ? 'filled' : ''}`, saved ? `读取 #${key}` : `空槽 #${key}`);
      loadBtn.type = 'button';
      loadBtn.addEventListener('click', () => {
        if (!saved) {
          this.savePreset(key);
          return;
        }
        this.pushHistory();
        this.creature = cloneCreature(saved.creature);
        for (const s of SLOT_IDS) {
          for (const inst of this.creature.slots[s]) this.ownedIds.add(inst.defId);
        }
        this.refresh();
        this.showToast(`已切换至方案 #${key}`, 'ok');
      });
      const saveBtn = el('button', 'preset-save', '存');
      saveBtn.type = 'button';
      saveBtn.addEventListener('click', () => this.savePreset(key));
      wrap.append(loadBtn, saveBtn);
      this.presetBar.append(wrap);
    }
  }

  private savePreset(key: string): void {
    this.presets[key] = {
      name: `方案 #${key}`,
      creature: cloneCreature(this.creature),
      savedAt: Date.now(),
    };
    savePresets(this.presets);
    this.renderPresets();
    this.showToast(`已保存当前小鸡造型到方案 #${key}`, 'ok');
  }

  private loadDemoCombo(kind: 'thorn_turtle' | 'rocket_headbutt'): void {
    this.pushHistory();
    this.sandboxMode = true;
    const loadout: Partial<Record<SlotId, string[]>> =
      kind === 'thorn_turtle'
        ? {
            body: ['body.turtle', 'body.hedgehog', 'body.puffer'],
            legs: ['legs.elephant', 'legs.elephant'],
            wings: ['wings.shield', 'wings.shield', 'wings.shield'],
            beak: ['beak.croc', 'beak.croc'],
            tail: ['tail.scorpion', 'tail.scorpion'],
            crest: ['crest.crown', 'crest.crown', 'crest.crown'],
          }
        : {
            body: ['body.swift', 'body.iron'],
            legs: ['legs.spring', 'legs.spring', 'legs.spring'],
            wings: ['wings.jetpack', 'wings.jetpack', 'wings.jetpack'],
            beak: ['beak.cannon', 'beak.cannon'],
            tail: ['tail.tesla', 'tail.tesla'],
            crest: ['crest.rhino', 'crest.rhino', 'crest.rhino'],
          };
    this.creature = buildCreatureFromLoadout(this.creature.id, loadout);
    for (const s of SLOT_IDS) {
      for (const inst of this.creature.slots[s]) this.ownedIds.add(inst.defId);
    }
    this.refresh();
    this.showToast('已加载演示预设！', 'ok');
  }

  private resetRoguelikeRun(): void {
    this.creature = createCreature(this.creature.id);
    this.history = [];
    this.ownedIds.clear();
    this.sandboxMode = false;
    this.stage1Cleared = false;
    this.source = 0;
    this.clearedLevels = {};
    this.clearedStages.clear();
    localStorage.removeItem('build-a-chick.economy.v1');
    this.meta = loadMetaSave();
    this.rerollRemaining = 0;
    this.undoBtn.disabled = true;
    this.refresh();
    this.refreshSourceUI();
    this.titleScreen.setSummary(0, false);
    this.showToast('已重置肉鸽存档，光鸡重新出发！', 'info');
  }

  private shownCreature(): Creature {
    const exp = this.meta.expedition;
    if (this.screen === 'title') return this.creature;
    if (exp?.active && !this.sandboxMode) return exp.creature;
    return this.creature;
  }

  private refresh(): void {
    const shown = this.shownCreature();
    this.ownedIds = new Set(this.meta.unlockedParts);
    this.player.setCreature(shown);
    this.sidebar.setState(shown, this.ownedIds, this.sandboxMode);
    this.sidebar.setDisabled(Boolean(this.meta.expedition?.active) && !this.sandboxMode);
    this.rings.setCreature(shown);
    this.stats = deriveStats(shown, PART_DEFS, SYNERGIES);
    this.statsBar.setStats(this.stats);
    const bodyCount = shown.slots.body.length;
    this.countEl.textContent = `已装 ${countParts(shown)} 项 · 躯干拼色 ${bodyCount}/3`;
    this.renderNotes(synergyNotes(shown, PART_DEFS, SYNERGIES));
    this.refreshSourceUI();
  }

  private renderNotes(notes: readonly SynergyNote[]): void {
    this.notesEl.replaceChildren();
    if (notes.length === 0) {
      this.notesEl.append(
        el('span', 'note-empty', '暂未触发彩蛋（试试乌龟壳+刺猬身、喷气翼+犀牛角、蜻蜓翼+炮口！）'),
      );
      return;
    }
    for (const note of notes.slice(0, 4)) {
      this.notesEl.append(el('span', `note-chip ${note.tone}`, note.text.zh));
    }
    if (notes.length > 4) this.notesEl.append(el('span', 'note-more', `+${notes.length - 4}`));
  }

  private showToast(text: string, tone: 'ok' | 'bad' | 'info' = 'info'): void {
    window.clearTimeout(this.pendingToast ?? undefined);
    this.toast.textContent = text;
    this.toast.className = `toast show ${tone}`;
    this.pendingToast = window.setTimeout(() => {
      this.toast.className = 'toast';
    }, 2200);
  }

  private loop = (now: number): void => {
    this.raf = requestAnimationFrame(this.loop);
    const dt = Math.min(0.05, Math.max(0.001, (now - this.lastFrame) / 1000));
    this.lastFrame = now;
    const seconds = now / 1000;

    if (this.screen === 'level') {
      this.battle.update(dt, now);
    }
    this.player.update(dt, seconds, this.screen === 'level');
    this.scene.render(now);
    this.statsBar.update(dt);
    if (this.screen === 'assembly') {
      this.rings.position(this.player, this.scene);
    }
    this.perf.update(this.scene.stats, countParts(this.creature), now);
  };

  dispose(): void {
    window.removeEventListener('keydown', this.onGlobalKey);
    cancelAnimationFrame(this.raf);
    this.battle.dispose();
    this.player.dispose();
    this.scene.dispose();
    this.root.replaceChildren();
  }
}
