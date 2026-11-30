/**
 * 亡灵兵 3D 模型：骷髅武士（枪兵 / 刀兵 / 斧兵）
 * ---------------------------------------------------------------
 * 纯程序化低多边形：头骨 + 发光眼窝 + 肋骨 + 铁盔 + 兵器，断兵器的亡灵士兵。
 * 动作：行走摆腿、出手抡臂、受击弹性、被挑飞时在空中翻滚（由外部设置 y）。
 */

import * as THREE from 'three';
import type { EnemyKind } from '../core/arena';
import { makeOutlineGeometry } from './geometry';
import { createBlobShadow, getGlowSpriteTexture, outlineMaterial, toonMaterial } from './materials';

function outlined(parent: THREE.Object3D, geo: THREE.BufferGeometry, mat: THREE.Material): THREE.Mesh {
  const mesh = new THREE.Mesh(geo, mat);
  const hull = new THREE.Mesh(makeOutlineGeometry(geo), outlineMaterial());
  hull.renderOrder = 1;
  mesh.add(hull);
  parent.add(mesh);
  return mesh;
}

const BONE = 0xe6dcc2;
const IRON = 0x505763;
const IRON_DARK = 0x2f343d;
const CLOTH: Record<EnemyKind, number> = {
  undead_soldier: 0x2f4f86,
  undead_blade: 0x7a2a2a,
  undead_axe: 0x4a3a6e,
};
const EYE = 0x62e6ff;

export class UndeadModel {
  readonly root = new THREE.Group();
  readonly body = new THREE.Group();
  readonly shadow: THREE.Mesh;
  readonly kind: EnemyKind;

  private readonly legL = new THREE.Group();
  private readonly legR = new THREE.Group();
  private readonly armR = new THREE.Group();
  private readonly armL = new THREE.Group();
  private readonly torso = new THREE.Group();
  private readonly weapon = new THREE.Group();
  private wisp: THREE.Sprite;

  private x = 0;
  private y = 0;
  private z = 0;
  private heading: number | null = null;
  private facing: 1 | -1 = -1;
  private yaw = Math.PI;
  private lunge = 0;
  private lungeCur = 0;
  private moving = false;
  private hitAt = -10;
  private airborne = false;
  private lean = 0;
  private spin = 0;
  private baseScale = 1;

  constructor(kind: EnemyKind) {
    this.kind = kind;
    this.root.add(this.body);
    const boneMat = toonMaterial({ color: BONE });
    const ironMat = toonMaterial({ color: IRON });
    const darkMat = toonMaterial({ color: IRON_DARK });
    const clothMat = toonMaterial({ color: CLOTH[kind] });
    const eyeMat = new THREE.MeshBasicMaterial({ color: EYE });
    const S = this.baseScale;

    // ---- 骨盆 + 脊柱 + 肋骨 ----
    const pelvis = outlined(this.torso, new THREE.BoxGeometry(0.34, 0.16, 0.26), boneMat);
    pelvis.position.y = 0.62;
    const spine = outlined(this.torso, new THREE.CylinderGeometry(0.06, 0.07, 0.5, 6), boneMat);
    spine.position.y = 0.95;
    for (let i = 0; i < 3; i += 1) {
      const rib = outlined(this.torso, new THREE.BoxGeometry(0.2, 0.06, 0.46 - i * 0.05), boneMat);
      rib.position.set(0, 0.9 + i * 0.13, 0);
    }
    const sternum = outlined(this.torso, new THREE.BoxGeometry(0.08, 0.36, 0.07), boneMat);
    sternum.position.set(0.11, 1.03, 0);
    // 破布甲裙
    const skirt = outlined(this.torso, new THREE.CylinderGeometry(0.26, 0.36, 0.3, 6, 1, true), clothMat);
    skirt.position.y = 0.52;
    const plate = outlined(this.torso, new THREE.BoxGeometry(0.12, 0.34, 0.36), ironMat);
    plate.position.set(0.14, 1.02, 0);
    this.body.add(this.torso);

    // ---- 头骨 ----
    const skull = new THREE.Group();
    skull.position.set(0, 1.42, 0);
    const cranium = outlined(skull, new THREE.SphereGeometry(0.2, 10, 8), boneMat);
    cranium.scale.set(1, 1.05, 0.95);
    const jaw = outlined(skull, new THREE.BoxGeometry(0.18, 0.1, 0.18), boneMat);
    jaw.position.set(0.03, -0.2, 0);
    for (const side of [-1, 1]) {
      const socket = new THREE.Mesh(new THREE.SphereGeometry(0.055, 6, 5), eyeMat);
      socket.position.set(0.16, 0.02, side * 0.085);
      skull.add(socket);
    }
    // 铁盔 + 红缨
    const helm = outlined(skull, new THREE.CylinderGeometry(0.2, 0.22, 0.16, 8), darkMat);
    helm.position.set(0, 0.16, 0);
    const crest = outlined(skull, new THREE.BoxGeometry(0.08, 0.14, 0.46), toonMaterial({ color: 0xb8352a }));
    crest.position.set(0, 0.28, 0);
    this.torso.add(skull);

    // ---- 腿 ----
    for (const [g, side] of [[this.legL, -1], [this.legR, 1]] as const) {
      const thigh = outlined(g, new THREE.BoxGeometry(0.1, 0.34, 0.1), boneMat);
      thigh.position.y = -0.17;
      const shin = outlined(g, new THREE.BoxGeometry(0.08, 0.3, 0.08), boneMat);
      shin.position.y = -0.48;
      const foot = outlined(g, new THREE.BoxGeometry(0.2, 0.07, 0.1), darkMat);
      foot.position.set(0.05, -0.65, 0);
      g.position.set(0, 0.6, side * 0.12);
      this.body.add(g);
    }

    // ---- 手臂 ----
    const shoulder = 1.2;
    for (const [g, side] of [[this.armL, -1], [this.armR, 1]] as const) {
      const upper = outlined(g, new THREE.BoxGeometry(0.09, 0.3, 0.09), boneMat);
      upper.position.y = -0.15;
      const fore = outlined(g, new THREE.BoxGeometry(0.08, 0.28, 0.08), boneMat);
      fore.position.set(0.05, -0.42, 0);
      const pad = outlined(g, new THREE.SphereGeometry(0.11, 7, 5), ironMat);
      pad.position.y = -0.02;
      g.position.set(0, shoulder, side * 0.3);
      this.body.add(g);
    }
    // 左手：破盾
    const shield = outlined(this.armL, new THREE.CylinderGeometry(0.22, 0.22, 0.05, 6), darkMat);
    shield.rotation.z = Math.PI / 2;
    shield.position.set(0.08, -0.5, -0.12);
    this.armL.rotation.x = -0.5;

    // ---- 兵器（右手） ----
    this.armR.add(this.weapon);
    this.weapon.position.set(0.08, -0.55, 0.1);
    if (kind === 'undead_soldier') {
      const shaft = outlined(this.weapon, new THREE.CylinderGeometry(0.03, 0.03, 1.7, 5), darkMat);
      shaft.rotation.x = Math.PI / 2;
      const tip = outlined(this.weapon, new THREE.ConeGeometry(0.07, 0.3, 5), ironMat);
      tip.rotation.x = -Math.PI / 2;
      tip.position.z = -0.95;
    } else if (kind === 'undead_blade') {
      const blade = outlined(this.weapon, new THREE.BoxGeometry(0.05, 0.9, 0.12), toonMaterial({ color: 0xaeb6c2 }));
      blade.position.set(0, -0.45, 0);
      const guard = outlined(this.weapon, new THREE.BoxGeometry(0.2, 0.06, 0.2), darkMat);
    } else {
      this.baseScale = 1.18;
      const haft = outlined(this.weapon, new THREE.CylinderGeometry(0.035, 0.035, 1.0, 5), darkMat);
      haft.position.y = -0.45;
      const headGeo = new THREE.CylinderGeometry(0.26, 0.26, 0.06, 10, 1, false, 0, Math.PI);
      const axeHead = outlined(this.weapon, headGeo, ironMat);
      axeHead.rotation.set(Math.PI / 2, 0, Math.PI / 2);
      axeHead.position.set(0, -0.9, 0);
    }
    this.body.scale.setScalar(this.baseScale);

    // ---- 灵魂火 ----
    this.wisp = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: getGlowSpriteTexture(),
        color: EYE,
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        opacity: 0.55,
      }),
    );
    this.wisp.position.set(0, 1.25, 0);
    this.wisp.scale.set(0.7, 0.9, 1);
    this.body.add(this.wisp);

    this.shadow = createBlobShadow(1.2 * this.baseScale);
    void S;
  }

  setWorld(x: number, y = 0, z = 0): void {
    this.x = x;
    this.y = Math.max(0, y);
    this.z = z;
  }

  setFacing(dir: 1 | -1): void {
    this.heading = null;
    this.facing = dir;
  }

  setHeading(dx: number, dz: number): void {
    this.heading = Math.atan2(-dz, dx);
    this.facing = Math.abs(dx) < 1e-6 ? this.facing : dx >= 0 ? 1 : -1;
  }

  setLunge(dx: number): void {
    this.lunge = dx;
  }

  setMoving(moving: boolean): void {
    this.moving = moving;
  }

  /** 空中翻滚（被挑飞）。 */
  setAirborne(air: boolean): void {
    this.airborne = air;
  }

  hit(now: number): void {
    this.hitAt = now;
  }

  getHeadWorld(out: THREE.Vector3): THREE.Vector3 {
    return out.set(this.x, this.y + 1.75 * this.baseScale, this.z);
  }

  update(dt: number, now: number): void {
    const age = now - this.hitAt;
    const punch = age >= 0 && age < 0.4 ? 1 + 0.18 * Math.exp(-12 * age) : 1;
    const shake = age >= 0 && age < 0.4 ? 0.09 * Math.exp(-9 * age) * Math.sin(54 * age) : 0;

    const targetYaw = this.heading ?? (this.facing === 1 ? 0 : Math.PI);
    let diff = targetYaw - this.yaw;
    while (diff > Math.PI) diff -= Math.PI * 2;
    while (diff < -Math.PI) diff += Math.PI * 2;
    this.yaw += diff * Math.min(1, dt * 10);
    this.lungeCur += (this.lunge - this.lungeCur) * Math.min(1, dt * 14);
    const fx = Math.cos(this.yaw);
    const fz = -Math.sin(this.yaw);

    // 行走：摆腿 + 轻微上下
    const walk = this.moving ? Math.sin(now * 11) : 0;
    this.legL.rotation.z = walk * 0.6;
    this.legR.rotation.z = -walk * 0.6;
    this.body.position.y = this.moving ? Math.abs(Math.sin(now * 11)) * 0.05 : Math.sin(now * 2.2) * 0.01;

    // 出手：抡臂（lunge > 0 时向前劈）
    const swing = this.lunge > 0 ? -2.2 : this.lunge < 0 ? 0.9 : -0.5 + Math.sin(now * 2) * 0.05;
    this.armR.rotation.z += (swing - this.armR.rotation.z) * Math.min(1, dt * (this.lunge > 0 ? 26 : 7));

    // 空中：整体后仰翻滚
    if (this.airborne) {
      this.spin += dt * 9;
      this.body.rotation.z = -0.6;
      this.torso.rotation.x = this.spin;
    } else {
      this.spin = 0;
      this.torso.rotation.x += (0 - this.torso.rotation.x) * Math.min(1, dt * 12);
    }

    this.body.scale.set(this.baseScale * punch, this.baseScale * punch, this.baseScale * punch);
    this.wisp.material.opacity = 0.4 + 0.2 * Math.sin(now * 7);
    this.wisp.scale.set(0.6 + 0.1 * Math.sin(now * 9), 0.8 + 0.15 * Math.sin(now * 9 + 1), 1);

    // 出手时身体前倾，收回时后仰蓄力
    const leanT = this.lunge > 0 ? 0.35 : this.lunge < 0 ? -0.25 : 0;
    this.lean += (leanT - this.lean) * Math.min(1, dt * 12);
    this.body.rotation.z = this.airborne ? -0.6 : -this.lean;
    this.root.position.set(this.x + this.lungeCur * fx + shake, this.y, this.z + this.lungeCur * fz + shake * 0.4);
    this.root.rotation.y = this.yaw;

    this.shadow.position.set(this.x + this.lungeCur * fx, 0.014, this.z + this.lungeCur * fz);
    const hFactor = Math.max(0.2, 1 - this.y / 3.5);
    (this.shadow.material as THREE.MeshBasicMaterial).opacity = 0.42 * hFactor;
    this.shadow.scale.set(hFactor, 1, hFactor);
  }

  dispose(): void {
    this.shadow.geometry.dispose();
    (this.shadow.material as THREE.Material).dispose();
    this.wisp.material.dispose();
    this.root.traverse((obj) => {
      if (obj instanceof THREE.Mesh) {
        obj.geometry.dispose();
        (obj.material as THREE.Material).dispose();
      }
    });
  }
}
