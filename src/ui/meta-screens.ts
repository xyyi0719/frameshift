/**
 * 《万象进化秘典》与源质商店（B 负责，P-081 批次）
 * A 的 CODEX / codexMilestones / STAR_CHEST_TIERS 未落地前使用 meta-store 占位。
 */

import * as THREE from 'three';
import { PART_BY_ID } from '../core';
import { EnemyModel3D } from '../render3d/enemies';
import { el } from './dom';
import {
  CODEX,
  CODEX_BY_ID,
  CODEX_MILESTONES,
  CONV_PRICES,
  STAR_CHESTS,
  codexMilestones,
  codexProgress,
  totalStars,
  type CodexCategory,
  type CodexEntry,
  type MetaSave,
} from './meta-store';

const CATEGORY_LABEL: Record<CodexCategory, string> = {
  cell: '单细胞',
  animal: '动物',
  mech: '仿生机械',
  boss: '界域 BOSS',
};

const CATEGORY_ORDER: CodexCategory[] = ['cell', 'animal', 'mech', 'boss'];

/** 一个共享的 3D 观察台；复用 EnemyModel3D，避免每个卡片各开 WebGL 上下文。 */
class CodexPreview {
  readonly canvas: HTMLCanvasElement;
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene = new THREE.Scene();
  private readonly camera: THREE.PerspectiveCamera;
  private readonly pivot = new THREE.Group();
  private model: EnemyModel3D | null = null;
  private raf = 0;
  private dragging = false;
  private lastX = 0;
  private rotation = 0.25;

  constructor() {
    this.canvas = document.createElement('canvas');
    this.canvas.className = 'codex-preview-canvas';
    this.renderer = new THREE.WebGLRenderer({ canvas: this.canvas, antialias: true, alpha: true });
    this.renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.camera = new THREE.PerspectiveCamera(34, 1, 0.1, 40);
    this.camera.position.set(2.4, 2.0, 4.8);
    this.camera.lookAt(0, 0.8, 0);
    this.scene.add(new THREE.HemisphereLight('#e8ffff', '#617d6a', 1.2));
    const key = new THREE.DirectionalLight('#fff7df', 1.6);
    key.position.set(3, 5, 4);
    this.scene.add(key);
    const rim = new THREE.DirectionalLight('#79ffe4', 1.1);
    rim.position.set(-3, 2, -3);
    this.scene.add(rim);
    this.scene.add(this.pivot);
    this.canvas.addEventListener('pointerdown', (ev) => {
      this.dragging = true;
      this.lastX = ev.clientX;
      this.canvas.setPointerCapture(ev.pointerId);
      this.canvas.classList.add('dragging');
    });
    this.canvas.addEventListener('pointermove', (ev) => {
      if (!this.dragging) return;
      this.rotation += (ev.clientX - this.lastX) * 0.012;
      this.lastX = ev.clientX;
    });
    const stop = (): void => { this.dragging = false; this.canvas.classList.remove('dragging'); };
    this.canvas.addEventListener('pointerup', stop);
    this.canvas.addEventListener('pointercancel', stop);
    this.resize();
    this.loop();
  }

  setModel(kind: string | null): void {
    if (this.model) {
      this.pivot.remove(this.model.root, this.model.shadow);
      this.model.dispose();
      this.model = null;
    }
    if (!kind) return;
    this.model = new EnemyModel3D(kind);
    this.model.setWorld(0, 0, 0);
    this.model.setFacing(-1);
    this.pivot.add(this.model.root, this.model.shadow);
  }

  resize(): void {
    const w = 280;
    const h = 260;
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  }

  private loop = (): void => {
    this.raf = requestAnimationFrame(this.loop);
    this.pivot.rotation.y = this.rotation + (this.dragging ? 0 : 0.002);
    if (this.model) this.model.update(1 / 60, performance.now() / 1000);
    this.renderer.render(this.scene, this.camera);
  };

  dispose(): void {
    cancelAnimationFrame(this.raf);
    this.model?.dispose();
    this.renderer.dispose();
  }
}

export interface CodexCallbacks {
  onBack: () => void;
  onClaimMilestone: (count: number) => string | null;
  onOpenStore: () => void;
}

export class CodexScreen {
  readonly el: HTMLElement;
  private save!: MetaSave;
  private readonly sourceEl: HTMLElement;
  private readonly progressEl: HTMLElement;
  private readonly milestoneEl: HTMLElement;
  private readonly gridEl: HTMLElement;
  private readonly previewWrap: HTMLElement;
  private readonly detailEl: HTMLElement;
  private readonly tabsEl: HTMLElement;
  private readonly preview = new CodexPreview();
  private selected: CodexEntry | null = null;
  private category: CodexCategory = 'cell';

  constructor(host: HTMLElement, private readonly cb: CodexCallbacks) {
    this.el = el('section', 'meta-screen codex-screen');
    this.el.hidden = true;
    const header = el('div', 'meta-head');
    const back = el('button', 'btn ghost', '← 返回');
    back.type = 'button';
    back.addEventListener('click', () => cb.onBack());
    const title = el('div', 'meta-title-box');
    title.append(el('div', 'eyebrow', 'CODEX · 进化档案'), el('h2', 'meta-title', '万象进化秘典'));
    this.sourceEl = el('div', 'meta-source', '源质 0');
    const store = el('button', 'btn ghost', '源质商店');
    store.type = 'button';
    store.addEventListener('click', () => cb.onOpenStore());
    header.append(back, title, this.sourceEl, store);

    const progressRow = el('div', 'codex-progress-row');
    this.progressEl = el('div', 'codex-progress', '已收录 0 / 22');
    this.milestoneEl = el('div', 'codex-milestones');
    progressRow.append(this.progressEl, this.milestoneEl);

    this.tabsEl = el('div', 'codex-tabs');
    for (const cat of CATEGORY_ORDER) {
      const btn = el('button', 'codex-tab', CATEGORY_LABEL[cat]);
      btn.type = 'button';
      btn.dataset.cat = cat;
      btn.addEventListener('click', () => {
        this.category = cat;
        this.renderTabs();
        this.renderGrid();
      });
      this.tabsEl.append(btn);
    }

    const body = el('div', 'codex-body');
    this.gridEl = el('div', 'codex-grid');
    this.previewWrap = el('aside', 'codex-preview-wrap');
    this.detailEl = el('div', 'codex-detail');
    const previewHead = el('div', 'codex-preview-head');
    previewHead.append(el('span', '', '3D 观察台'), el('span', 'codex-drag-hint', '拖动旋转'));
    this.previewWrap.append(previewHead, this.preview.canvas, this.detailEl);
    body.append(this.gridEl, this.previewWrap);
    this.el.append(header, progressRow, this.tabsEl, body);
    host.appendChild(this.el);
  }

  open(save: MetaSave): void {
    this.save = save;
    this.el.hidden = false;
    this.renderAll();
    this.preview.setModel(null);
    this.selected = null;
    this.renderDetail();
  }

  close(): void {
    this.el.hidden = true;
  }

  setSave(save: MetaSave): void {
    this.save = save;
    if (!this.el.hidden) this.renderAll();
  }

  private renderAll(): void {
    const progress = codexProgress(this.save);
    this.progressEl.textContent = `已收录 ${progress.seen} / ${progress.total}`;
    this.sourceEl.textContent = `源质 ${this.save.source}`;
    this.renderMilestones();
    this.renderTabs();
    this.renderGrid();
    this.renderDetail();
  }

  private renderMilestones(): void {
    this.milestoneEl.replaceChildren();
    for (const m of codexMilestones(this.save)) {
      const chip = el('button', `milestone-chip ${m.state}`);
      chip.type = 'button';
      chip.disabled = m.state !== 'claimable';
      chip.append(
        el('b', '', `${m.count} 种`),
        el('span', '', `+${m.reward}`),
        el('em', '', m.state === 'claimed' ? '已领取' : m.state === 'claimable' ? '可领取' : '未达成'),
      );
      chip.addEventListener('click', () => {
        const error = this.cb.onClaimMilestone(m.count);
        if (error) chip.title = error;
      });
      this.milestoneEl.append(chip);
    }
  }

  private renderTabs(): void {
    for (const btn of this.tabsEl.querySelectorAll<HTMLButtonElement>('.codex-tab')) {
      btn.classList.toggle('active', btn.dataset.cat === this.category);
    }
  }

  private renderGrid(): void {
    this.gridEl.replaceChildren();
    const entries = CODEX.filter((entry) => entry.category === this.category);
    for (const entry of entries) {
      const seen = this.save.codex.seen.includes(entry.id);
      const card = el('button', `codex-card${seen ? ' seen' : ' unseen'}${this.selected?.id === entry.id ? ' selected' : ''}`);
      card.type = 'button';
      card.addEventListener('click', () => {
        this.selected = seen ? entry : null;
        this.preview.setModel(seen ? entry.modelKind ?? null : null);
        this.renderGrid();
        this.renderDetail();
      });
      const art = el('div', 'codex-card-art', seen ? '◆' : '?');
      const name = el('div', 'codex-card-name', seen ? entry.zhName : '???');
      const cat = el('div', 'codex-card-cat', CATEGORY_LABEL[entry.category]);
      const foot = el('div', 'codex-card-foot');
      if (seen) {
        foot.textContent = `击败 ${this.save.codex.defeated[entry.id] ?? 0} 次`;
      } else {
        foot.textContent = '尚未收录';
      }
      card.append(art, name, cat, foot);
      this.gridEl.append(card);
    }
  }

  private renderDetail(): void {
    this.detailEl.replaceChildren();
    if (!this.selected) {
      this.detailEl.append(
        el('h3', 'codex-detail-name', '选择一个已收录物种'),
        el('p', 'codex-detail-fact', '未收录物种只显示剪影；收录后可以查看冷知识与可篡夺零件。'),
      );
      return;
    }
    const entry = this.selected;
    this.detailEl.append(
      el('h3', 'codex-detail-name', entry.zhName),
      el('div', 'codex-detail-cat', CATEGORY_LABEL[entry.category]),
    );
    if (entry.quip) this.detailEl.append(el('p', 'codex-quip', `蛋壳 0 号：${entry.quip}`));
    if (entry.fact) this.detailEl.append(el('p', 'codex-detail-fact', entry.fact));
    const parts = entry.relatedParts.map((id) => PART_BY_ID[id]?.name.zh ?? id).filter(Boolean);
    if (parts.length > 0) {
      const row = el('div', 'codex-related');
      row.append(el('span', 'codex-related-label', '可篡夺'));
      for (const name of parts) row.append(el('span', 'codex-related-chip', name));
      this.detailEl.append(row);
    }
    this.detailEl.append(el('div', 'codex-defeat', `已击败 ${this.save.codex.defeated[entry.id] ?? 0} 次`));
  }
}

export interface StoreCallbacks {
  onBack: () => void;
  onOpenCodex: () => void;
  onPurchase: (item: 'reroll' | 'startingPick' | 'snapshotSlot') => string | null;
}

export class StoreScreen {
  readonly el: HTMLElement;
  private save!: MetaSave;
  private readonly sourceEl: HTMLElement;
  private readonly shelfEl: HTMLElement;

  constructor(host: HTMLElement, private readonly cb: StoreCallbacks) {
    this.el = el('section', 'meta-screen store-screen');
    this.el.hidden = true;
    const header = el('div', 'meta-head');
    const back = el('button', 'btn ghost', '← 返回');
    back.type = 'button';
    back.addEventListener('click', () => cb.onBack());
    const title = el('div', 'meta-title-box');
    title.append(el('div', 'eyebrow', 'SOURCE SHOP · 局外便利'), el('h2', 'meta-title', '原初源质商店'));
    this.sourceEl = el('div', 'meta-source', '源质 0');
    const codex = el('button', 'btn ghost', '进化秘典');
    codex.type = 'button';
    codex.addEventListener('click', () => cb.onOpenCodex());
    header.append(back, title, this.sourceEl, codex);

    this.shelfEl = el('div', 'store-shelf');
    const cosmetic = el('div', 'store-cosmetic');
    cosmetic.append(
      el('h3', 'store-cosmetic-title', '外观 · 涂装 · 胜利动作'),
      el('p', 'store-cosmetic-desc', '涂装、蛋壳饰品、胜利动作本批不做；文档货架保留，费用与解锁条件等下一批接入。'),
      (() => {
        const grid = el('div', 'store-cosmetic-grid');
        for (const text of ['鸡身涂装\n敬请期待', '蛋壳 0 号饰品\n敬请期待', '胜利动作\n敬请期待']) {
          grid.append(el('div', 'store-coming', text));
        }
        return grid;
      })(),
    );
    this.el.append(header, this.shelfEl, cosmetic);
    host.appendChild(this.el);
  }

  open(save: MetaSave): void {
    this.save = save;
    this.el.hidden = false;
    this.render();
  }

  close(): void { this.el.hidden = true; }

  setSave(save: MetaSave): void {
    this.save = save;
    if (!this.el.hidden) this.render();
  }

  private render(): void {
    this.sourceEl.textContent = `源质 ${this.save.source}`;
    this.shelfEl.replaceChildren();
    const reroll = this.save.conveniences.rerollLevel;
    const rerollPrice = reroll === 0 ? CONV_PRICES.reroll1 : reroll === 1 ? CONV_PRICES.reroll2 : 0;
    const rerollCard = this.card(
      '三选一重随',
      reroll >= 2 ? 'Lv.2 · 已满' : reroll === 1 ? 'Lv.1' : '未购买',
      reroll >= 2 ? '每局可重随 2 次' : '每局可重随 1 次',
      reroll >= 2 ? null : rerollPrice,
      () => this.cb.onPurchase('reroll'),
      reroll >= 2,
    );
    const startCard = this.card(
      '开局自选 1 件基础零件',
      this.save.conveniences.startingPick ? '已买断' : '未购买',
      '从关卡目录进关前，选 1 件 Tier 1 基础零件带入；可跳过',
      this.save.conveniences.startingPick ? null : CONV_PRICES.startingPick,
      () => this.cb.onPurchase('startingPick'),
      this.save.conveniences.startingPick,
    );
    const slots = this.save.conveniences.snapshotSlots;
    const slotPrice = slots === 3 ? CONV_PRICES.slot4 : slots === 4 ? CONV_PRICES.slot5 : slots === 5 ? CONV_PRICES.slot6 : 0;
    const slotCard = this.card(
      '快照保存槽',
      `${slots} 槽`,
      slots >= 6 ? '已满 6 槽；用于万坤封神榜保存出战快照' : '增加 1 个出战快照槽；用于万坤封神榜保存出战快照',
      slots >= 6 ? null : slotPrice,
      () => this.cb.onPurchase('snapshotSlot'),
      slots >= 6,
    );
    this.shelfEl.append(rerollCard, startCard, slotCard);
  }

  private card(
    title: string,
    level: string,
    desc: string,
    price: number | null,
    buy: () => string | null,
    maxed: boolean,
  ): HTMLElement {
    const card = el('div', 'store-card');
    card.append(
      el('div', 'store-card-top'),
      el('h3', 'store-name', title),
      el('div', 'store-level', level),
      el('p', 'store-desc', desc),
    );
    const foot = el('div', 'store-foot');
    const priceEl = el('div', 'store-price', maxed ? '已满' : price !== null ? `${price} 源质` : '已购买');
    foot.append(priceEl);
    if (!maxed && price !== null) {
      const btn = el('button', 'btn primary store-buy', '购买');
      btn.type = 'button';
      btn.disabled = this.save.source < price;
      btn.addEventListener('click', () => {
        const error = buy();
        if (error) {
          btn.textContent = error;
          window.setTimeout(() => { btn.textContent = '购买'; }, 1400);
        }
      });
      foot.append(btn);
    }
    card.append(foot);
    return card;
  }
}
