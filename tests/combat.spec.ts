import { describe, expect, it } from 'vitest';
import { resolveAttack } from '../src/core';
import type { AttackContext, AttackInput } from '../src/core';

const ctx = (value = 0.99): AttackContext => ({ rng: () => value, tick: 0, enrageMul: 1 });

function input(overrides: Partial<AttackInput> = {}): AttackInput {
  return {
    atk: 100,
    multiplier: 1,
    targetDef: 0,
    targetY: 0,
    targetHp: 100,
    targetMaxHp: 100,
    ...overrides,
  };
}

describe('resolveAttack · 8 步伤害管线', () => {
  it('① 高度与对空：地面近战打不到空中目标', () => {
    const out = resolveAttack(input({ targetY: 1.2 }), ctx());
    expect(out.miss).toBe('air');
    expect(out.final).toBe(0);
    expect(out.effects.poison).toBe(false);

    const airHit = resolveAttack(input({ targetY: 1.2, canHitAir: true }), ctx());
    expect(airHit.miss).toBeNull();
  });

  it('② 闪避：上限 35%；radar_lock / guaranteed_lock 无视闪避', () => {
    expect(resolveAttack(input({ targetDodge: 0.35 }), ctx(0)).miss).toBe('dodge');
    // 0.36 被硬上限压到 35%，0.36 的 roll 不应闪避。
    expect(resolveAttack(input({ targetDodge: 0.36 }), ctx(0.36)).miss).toBeNull();
    expect(resolveAttack(input({ targetDodge: 0.99, radarLock: true }), ctx(0)).miss).toBeNull();
    expect(
      resolveAttack(input({ targetDodge: 0.99, guaranteedLock: true }), ctx(0)).miss,
    ).toBeNull();
  });

  it('③④⑤ 倍率与边际护甲：DEF 10/20/40 → 33.3%/50%/66.7% 减伤', () => {
    // rng 0.99 不暴击。
    expect(resolveAttack(input({ targetDef: 10 }), ctx()).final).toBe(67);
    expect(resolveAttack(input({ targetDef: 20 }), ctx()).final).toBe(50);
    expect(resolveAttack(input({ targetDef: 40 }), ctx()).final).toBe(33);

    const pierce = resolveAttack(input({ targetDef: 40, armorPierce: true }), ctx());
    expect(pierce.effDef).toBe(20);
    expect(pierce.final).toBe(50);
  });

  it('③ 招式倍率先乘再进护甲', () => {
    const out = resolveAttack(input({ multiplier: 1.35, targetDef: 20 }), ctx());
    expect(out.raw).toBeCloseTo(135, 6);
    expect(out.final).toBe(68); // 135 * 100/200 = 67.5 → 68
  });

  it('⑥ 暴击 10% / crit_boost 25% / guaranteed 40%，暴伤 1.5×', () => {
    expect(resolveAttack(input(), ctx(0)).crit).toBe(true);
    expect(resolveAttack(input(), ctx(0)).final).toBe(150);
    expect(resolveAttack(input(), ctx(0.12)).crit).toBe(false);
    expect(resolveAttack(input({ critBoost: true }), ctx(0.12)).crit).toBe(true);
    expect(resolveAttack(input({ guaranteedLock: true }), ctx(0.3)).crit).toBe(true);
    expect(resolveAttack(input({ guaranteedLock: true }), ctx(0.45)).crit).toBe(false);
  });

  it('⑥ 举盾 ×0.35', () => {
    expect(resolveAttack(input({ targetShielding: true }), ctx()).final).toBe(35);
  });

  it('⑦ 保底 1 点与先扣护盾', () => {
    const min = resolveAttack(input({ atk: 1 }), ctx());
    expect(min.final).toBe(1);

    const shielded = resolveAttack(input({ atk: 100, targetShield: 40 }), ctx());
    expect(shielded.final).toBe(100);
    expect(shielded.shieldAbsorbed).toBe(40);
    expect(shielded.hpDamage).toBe(60);
  });

  it('⑧ 后效被抗性削减；反伤不再递归；断尾留命回 30%', () => {
    const effects = resolveAttack(
      input({ effects: { poison: true, slow: true, knockback: true } }),
      ctx(),
    );
    expect(effects.effects).toEqual({ poison: true, slow: true, knockback: true });

    const steady = resolveAttack(
      input({ steady: true, effects: { poison: true, slow: true, knockback: true } }),
      ctx(),
    );
    expect(steady.effects).toEqual({ poison: true, slow: false, knockback: false });

    const reflect = resolveAttack(input({ reflectRatio: 0.25 }), ctx());
    expect(reflect.reflect).toBe(25);

    const revive = resolveAttack(
      input({ targetHp: 10, targetMaxHp: 100, reviveAvailable: true }),
      ctx(),
    );
    expect(revive.revive).toBe(true);
    expect(revive.hpAfter).toBe(30);
  });

  it('真伤跳过护甲；enrageMul 在护甲前乘入', () => {
    const trueDmg = resolveAttack(input({ trueDamage: true, targetDef: 40 }), ctx());
    expect(trueDmg.effDef).toBe(0);
    expect(trueDmg.final).toBe(100);

    const enraged = resolveAttack(input({ targetDef: 10 }), {
      rng: () => 0.99,
      tick: 800,
      enrageMul: 1.15,
    });
    expect(enraged.final).toBe(77); // 115*100/150=76.7
  });
});
