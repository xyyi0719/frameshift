/**
 * 关卡三选一（P-031 / P-033 / P-058）
 * ---------------------------------------------------------------
 * 每关 3 次：两波小怪 + BOSS 专属。选项既可能是零件，也可能是
 * 基因汲取转化（回血 / 本关护盾 / 暂存源质），视觉必须一眼可区分。
 */

import {
  SIPHON_BANK_SOURCE,
  SIPHON_HEAL_RATIO,
  SIPHON_SHIELD_RATIO,
  PART_LV3_EFFECTS,
  type LootOption,
  type PartDef,
} from '../core';
import { el } from './dom';
import { t } from './strings';

function cleanText(text: string): string {
  return text.replace(/[\u{1F000}-\u{1FAFF}\u2600-\u27BF\u2B00-\u2BFF\u2190-\u21FF\uFE0F]/gu, '').replace(/\s+/g, ' ').trim();
}

function hexStr(n: number): string {
  return `#${n.toString(16).padStart(6, '0')}`;
}

function statsBrief(def: PartDef): string {
  const out: string[] = [];
  if (def.stats.hp) out.push(`HP +${def.stats.hp}`);
  if (def.stats.atk) out.push(`ATK +${def.stats.atk}`);
  if (def.stats.def) out.push(`DEF +${def.stats.def}`);
  if (def.stats.spd) out.push(`SPD ${def.stats.spd > 0 ? '+' : ''}${def.stats.spd}`);
  return out.join(' · ') || '特性强化';
}

const CONVERSION: Record<'siphon' | 'shield' | 'bank', {
  icon: string;
  title: string;
  effect: string;
  detail: string;
}> = {
  siphon: {
    icon: 'HP',
    title: '生命汲取',
    effect: `+HP ${Math.round(SIPHON_HEAL_RATIO * 100)}%`,
    detail: '立即回复最大生命值的 30%',
  },
  shield: {
    icon: '盾',
    title: '临时进化护盾',
    effect: `本关护盾 ${Math.round(SIPHON_SHIELD_RATIO * 100)}%`,
    detail: '本关内吸收相当于 25% 最大生命的伤害',
  },
  bank: {
    icon: '源',
    title: '提纯原初源质',
    effect: `+${SIPHON_BANK_SOURCE} 原初源质`,
    detail: '通关才落袋；阵亡作废',
  },
};

export class RewardModal {
  readonly el: HTMLElement;
  private readonly box: HTMLElement;
  private readonly eyebrowEl: HTMLElement;
  private readonly titleEl: HTMLElement;
  private readonly subEl: HTMLElement;
  private readonly progressEl: HTMLElement;
  private readonly gridEl: HTMLElement;
  private onPick: ((option: LootOption) => void) | null = null;
  private readonly rerollBtn: HTMLButtonElement;
  private rerollHandler: (() => { options: readonly LootOption[]; remaining: number } | null) | null = null;

  constructor(host: HTMLElement) {
    this.el = el('div', 'reward-backdrop');
    this.el.hidden = true;

    this.box = el('div', 'reward-modal');
    this.eyebrowEl = el('div', 'eyebrow', 'STAGE LOOT · 战利品');
    const head = el('div', 'reward-head');
    this.titleEl = el('h2', 'reward-title', '击败了对手！挑一件战利品');
    this.progressEl = el('span', 'reward-progress', '战利品 1/3');
    head.append(this.titleEl, this.progressEl);
    this.subEl = el('p', 'reward-sub', '选 1 项；零件会立刻装备，汲取选项立即生效。');
    this.gridEl = el('div', 'reward-grid');

    this.rerollBtn = el('button', 'reward-reroll-btn', '重随');
    this.rerollBtn.type = 'button';
    this.rerollBtn.hidden = true;
    this.rerollBtn.addEventListener('click', () => {
      const next = this.rerollHandler?.();
      if (!next) return;
      this.rerollBtn.textContent = `重随 · 剩余 ${next.remaining}`;
      this.rerollBtn.disabled = next.remaining <= 0;
      this.renderOptions(next.options);
    });
    this.box.append(this.eyebrowEl, head, this.subEl, this.gridEl, this.rerollBtn);
    this.el.append(this.box);
    host.appendChild(this.el);
  }

  open(
    enemyName: string,
    round: 1 | 2 | 3,
    total: number,
    options: readonly LootOption[],
    onPick: (option: LootOption) => void,
    reroll?: { remaining: number; handler: () => { options: readonly LootOption[]; remaining: number } | null },
  ): void {
    this.onPick = onPick;
    this.rerollHandler = reroll?.handler ?? null;
    this.rerollBtn.hidden = !reroll;
    if (reroll) {
      this.rerollBtn.textContent = `重随 · 剩余 ${reroll.remaining}`;
      this.rerollBtn.disabled = reroll.remaining <= 0;
    }
    const boss = round >= total;
    this.box.classList.toggle('boss-loot', boss);
    this.el.classList.toggle('boss-loot', boss);
    this.eyebrowEl.textContent = boss ? 'BOSS LOOT · BOSS 专属' : 'STAGE LOOT · 战利品';
    this.titleEl.textContent = boss
      ? `击败「${enemyName}」！BOSS 专属三选一`
      : `清理「${enemyName}」！选择 1 项战利品`;
    this.progressEl.textContent = `战利品 ${round}/${total}`;
    this.subEl.textContent = boss
      ? '第 3 次战利品：金边掉落，挑 1 件零件或汲取转化后立即继续推进。'
      : '短战利品结算：选 1 项后立刻回到自动推进。';

    this.renderOptions(options);
    this.el.hidden = false;
  }

  private renderOptions(options: readonly LootOption[]): void {
    this.gridEl.replaceChildren();
    for (const opt of options) {
      if (opt.kind === 'part' && opt.def) {
        this.gridEl.append(this.partCard(opt, opt.def));
      } else if (opt.kind === 'siphon' || opt.kind === 'shield' || opt.kind === 'bank') {
        this.gridEl.append(this.conversionCard(opt));
      }
    }
  }

  private partCard(opt: LootOption, def: PartDef): HTMLElement {
    const card = el('button', `reward-card tone-${opt.badgeTone}`);
    card.type = 'button';

    const top = el('div', 'reward-card-top');
    const swatch = el('span', 'reward-swatch');
    swatch.style.background = `linear-gradient(135deg, ${hexStr(def.art.color)}, ${hexStr(def.art.accentColor)})`;
    const slotPill = el('span', 'reward-slot', t(`slot.${def.slot}` as 'slot.body'));
    const badge = el('span', `reward-badge ${opt.badgeTone}`, cleanText(opt.badge));
    top.append(swatch, slotPill, badge);

    const name = el('h3', 'reward-name', def.name.zh);
    const source = el('div', 'reward-source', `来源：${def.source} · ${def.theme === 'mech' ? '机械件' : '动物部位'}`);
    const role = el('p', 'reward-role', def.role);
    const stats = el('div', 'reward-stats', statsBrief(def));

    card.append(top, name, source, role, stats);
    const lv3 = PART_LV3_EFFECTS[def.id];
    if (lv3 && (opt.badge.includes('Lv.3') || opt.badge.includes('满阶'))) {
      card.append(el('div', 'reward-lv3', `Lv.3 质变：${lv3}`));
    }
    if (opt.comboHint) card.append(el('div', 'reward-combo-hint', opt.comboHint));
    card.addEventListener('click', () => this.pick(opt));
    return card;
  }

  private conversionCard(opt: LootOption): HTMLElement {
    const kind = opt.kind as 'siphon' | 'shield' | 'bank';
    const info = CONVERSION[kind];
    const card = el('button', `reward-card conversion kind-${kind}`);
    card.type = 'button';

    const top = el('div', 'reward-card-top');
    const icon = el('span', 'conversion-icon', info.icon);
    const badge = el('span', 'conversion-tag', '基因转化');
    top.append(icon, badge);

    const name = el('h3', 'reward-name', opt.label?.zh ?? info.title);
    const effect = el('div', 'conversion-effect', info.effect);
    const detail = el('p', 'reward-role', info.detail);
    const footnote = el('div', 'reward-source', '非零件 · 立即作用于本关');
    card.append(top, name, effect, detail, footnote);
    card.addEventListener('click', () => this.pick(opt));
    return card;
  }

  private pick(opt: LootOption): void {
    const cb = this.onPick;
    this.close();
    cb?.(opt);
  }

  close(): void {
    this.el.hidden = true;
    this.el.classList.remove('boss-loot');
    this.onPick = null;
    this.rerollHandler = null;
  }
}
