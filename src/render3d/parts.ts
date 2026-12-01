/**
 * 零件 3D 渲染与视觉进阶系统（P-022, P-025, P-026）
 * ---------------------------------------------------------------
 * - 躯干 `body`：1~3 种融合件共用单一轮廓，实时绘制 1 / 1/2 / 1/3 拼色纹样贴图；
 * - 其余部位：鲜明独立主色 + 清晰描边壳；
 * - 2 阶 / 3 阶：体量微涨 + 亮度/强调色进阶 + 专属 3D 环绕/升腾粒子光效；
 * - 专属动画：螺旋桨尾旋转、雷达锅扫描、腿部迈步、翅膀扇动、铁门举盾。
 */

import * as THREE from 'three';
import type { PartDef, PartInstance, PlacedPart } from '../core';
import { partGeometry } from './geometry';
import {
  createBodyFusionTexture,
  getGlowSpriteTexture,
  getGradientMap,
  levelTintHex,
  outlineMaterial,
  toonMaterial,
} from './materials';

const DEG = Math.PI / 180;

/** 单侧双段羽翼的语义姿态（角度，左右自动镜像，避免手写符号错误）。 */
export interface WingPose {
  /** 前挥(+)/后拉(-)（度） */
  sweep: number;
  /** 上抬(+)/下压(-)（度） */
  lift: number;
  /** 翼面前缘上仰(+)/下压(-)（度） */
  twist: number;
  /** 外翼羽扇前甩(+)/后折(-)（度，自带次级鞭打滞后） */
  outerSweep: number;
  /** 外翼羽扇上扬(+)/下垂(-)（度） */
  outerLift: number;
  /** 出手瞬间的羽翼扩张倍率（默认 1） */
  scale: number;
}

/** 低位三段战斗尾羽的语义姿态（角度，横扫贴地不跨背）。 */
export interface TailPose {
  /** 尾根水平摆角（度，正=右、负=左） */
  baseYaw: number;
  /** 中段相对摆角（度，滞后跟随产生鞭打波浪） */
  midYaw: number;
  /** 尾尖相对摆角（度） */
  tipYaw: number;
  /** 尾根上下抬角（度，正=抬高、负=压低贴地） */
  lift: number;
  /** 中段相对抬角（度） */
  midLift: number;
  /** 尾尖相对抬角（度） */
  tipLift: number;
  /** 扫尾瞬间的尾羽放大倍率（默认 1） */
  scale: number;
}

/** 角色全身分层骨骼姿态（俯视割草专用，严格无硬切）。 */
export interface RigPose {
  wingL: WingPose;
  wingR: WingPose;
  tail: TailPose;
  /** 躯干拧腰角（弧度，正=向左甩、负=向右拧） */
  torsoYaw: number;
  /** 头部补偿转角（弧度，保持盯紧目标） */
  headYaw: number;
  /** 骨盆真下蹲深度（米，双腿同步屈膝贴地） */
  crouch: number;
  /** 躯干前倾(+)/后仰(-)（弧度） */
  lean: number;
  /** 躯干侧倾（弧度，正=向右倾） */
  roll: number;
  /** 双腿开合度（0=常规站姿，1=压低马步/蓄力） */
  stance: number;
  /** 腿部空中收拢度（0=地面，1=后空翻抱团） */
  tuckLegs: number;
}

export const REST_WING: WingPose = {
  sweep: -20,
  lift: -10,
  twist: 8,
  outerSweep: -18,
  outerLift: -6,
  scale: 1,
};

export const REST_TAIL: TailPose = {
  baseYaw: 0,
  midYaw: 0,
  tipYaw: 0,
  lift: 6,
  midLift: 8,
  tipLift: 10,
  scale: 1,
};

export const REST_RIG_POSE: RigPose = {
  wingL: REST_WING,
  wingR: REST_WING,
  tail: REST_TAIL,
  torsoYaw: 0,
  headYaw: 0,
  crouch: 0,
  lean: 0,
  roll: 0,
  stance: 0,
  tuckLegs: 0,
};

/** 兼容旧版拼装零件的攻击姿态偏移（度）。 */
export interface AttackPose {
  wingL: readonly [number, number, number];
  wingR: readonly [number, number, number];
  tail: readonly [number, number, number];
  /** 出手瞬间翅膀放大（残影感），默认 1。 */
  wingLScale?: number;
  wingRScale?: number;
}

export const REST_POSE: AttackPose = {
  wingL: [0, 0, 0],
  wingR: [0, 0, 0],
  tail: [0, 0, 0],
};

export interface PartSockets {
  readonly body: THREE.Group;
  readonly beak: THREE.Group;
  readonly crest: THREE.Group;
  readonly wingL: THREE.Group;
  readonly wingR: THREE.Group;
  readonly tail: THREE.Group;
  readonly legL: THREE.Group;
  readonly legR: THREE.Group;
}

interface PartVisual {
  readonly placement: PlacedPart;
  readonly def: PartDef;
  readonly index: number;
  readonly holder: THREE.Group;
  readonly parent: THREE.Group;
  readonly socketed: boolean;
  readonly mesh: THREE.Mesh;
  readonly hull: THREE.Mesh;
  readonly ownedMaterial?: THREE.Material;
  readonly ownedTexture?: THREE.Texture;
  readonly particles: THREE.Sprite[];
}

function indexOfInstance(instanceKey: string): number {
  const m = /#(\d+)$/.exec(instanceKey);
  return m ? Number(m[1]) : 0;
}

function socketFor(sockets: PartSockets | null, placement: PlacedPart): THREE.Group | null {
  if (!sockets) return null;
  switch (placement.slot) {
    case 'body':
      return sockets.body;
    case 'beak':
      return sockets.beak;
    case 'crest':
      return sockets.crest;
    case 'wings':
      return placement.side === 'L' ? sockets.wingL : sockets.wingR;
    case 'tail':
      return sockets.tail;
    case 'legs':
      return placement.side === 'L' ? sockets.legL : sockets.legR;
  }
}

export class PartBatches {
  readonly group = new THREE.Group();
  private visuals: PartVisual[] = [];
  private readonly spawnAt = new Map<string, number>();
  private pose: AttackPose = REST_POSE;
  private sockets: PartSockets | null = null;
  private visible = true;

  /** 设置攻击姿态（由场景的攻击动画驱动）。 */
  setPose(pose: AttackPose): void {
    this.pose = pose;
  }

  /** 将拼装零件直接挂载到角色骨骼插槽，使其随骨骼挥动（判断 1A）。 */
  bindSockets(sockets: PartSockets | null): void {
    this.sockets = sockets;
  }

  setVisible(visible: boolean): void {
    this.visible = visible;
    this.group.visible = visible;
    for (const vis of this.visuals) vis.holder.visible = visible;
  }

  constructor() {
    this.group.name = 'part-visuals';
  }

  sync(
    placements: readonly PlacedPart[],
    byId: Readonly<Record<string, PartDef>>,
    now: number,
    bodyInstances: readonly PartInstance[] = [],
  ): void {
    this.clearVisuals();
    const alive = new Set<string>();

    for (const placement of placements) {
      const def = byId[placement.defId];
      if (!def) continue;
      alive.add(placement.instanceKey);
      if (!this.spawnAt.has(placement.instanceKey)) {
        this.spawnAt.set(placement.instanceKey, now);
      }

      const entry = partGeometry(def.art.geometry, placement.side);
      const holder = new THREE.Group();
      let mat: THREE.Material;
      let ownedMaterial: THREE.Material | undefined;
      let ownedTexture: THREE.Texture | undefined;

      if (placement.slot === 'body') {
        const defs = bodyInstances
          .map((inst) => byId[inst.defId])
          .filter((d): d is PartDef => Boolean(d));
        const levels = bodyInstances.map((inst) => inst.level);
        const tex = createBodyFusionTexture(defs.length > 0 ? defs : [def], levels.length > 0 ? levels : [placement.level]);
        const bodyMat = new THREE.MeshToonMaterial({
          color: 0xffffff,
          map: tex,
          gradientMap: getGradientMap(),
          side: THREE.FrontSide,
        });
        mat = bodyMat;
        ownedMaterial = bodyMat;
        ownedTexture = tex;
      } else {
        const tinted = levelTintHex(def.art.color, def.art.accentColor, placement.level);
        const doubleSide = placement.slot === 'wings' || placement.slot === 'tail';
        mat = toonMaterial({
          color: tinted,
          side: doubleSide ? THREE.DoubleSide : THREE.FrontSide,
        });
      }

      const mesh = new THREE.Mesh(entry.geo, mat);
      const hull = new THREE.Mesh(entry.outline, outlineMaterial());
      hull.renderOrder = 1;
      holder.add(mesh, hull);

      // 2 阶 / 3 阶视觉粒子特效（P-022, P-025, P-026）
      const particles: THREE.Sprite[] = [];
      const particleCount = placement.level >= 3 ? 6 : placement.level === 2 ? 3 : 0;
      if (particleCount > 0) {
        const pColor = placement.level >= 3 ? 0xffe875 : def.art.accentColor;
        for (let p = 0; p < particleCount; p += 1) {
          const smat = new THREE.SpriteMaterial({
            map: getGlowSpriteTexture(),
            color: p % 2 === 0 ? pColor : def.art.accentColor,
            transparent: true,
            depthWrite: false,
            blending: THREE.AdditiveBlending,
            opacity: placement.level >= 3 ? 0.9 : 0.65,
          });
          const sprite = new THREE.Sprite(smat);
          const sz = placement.level >= 3 ? 0.24 : 0.16;
          sprite.scale.set(sz, sz, sz);
          holder.add(sprite);
          particles.push(sprite);
        }
      }

      const socket = socketFor(this.sockets, placement);
      const parent = socket ?? this.group;
      holder.visible = this.visible;
      parent.add(holder);
      this.visuals.push({
        placement,
        def,
        index: indexOfInstance(placement.instanceKey),
        holder,
        parent,
        socketed: socket !== null,
        mesh,
        hull,
        ownedMaterial,
        ownedTexture,
        particles,
      });
    }

    for (const key of [...this.spawnAt.keys()]) {
      if (!alive.has(key)) this.spawnAt.delete(key);
    }
    this.update(now, false, false, false);
  }

  update(t: number, battle: boolean, moving: boolean, airborne = false): void {
    if (!this.visible) return;
    for (const vis of this.visuals) {
      const { placement, def, index, holder, particles, socketed } = vis;
      const born = this.spawnAt.get(placement.instanceKey) ?? -10;
      const age = Math.max(0, t - born);
      const spawnU = Math.min(1, age / 0.18);
      const spawnEase = 1 - Math.pow(1 - spawnU, 3);

      const pop = spawnU < 1 ? 0.55 + 0.45 * spawnEase : 1;
      const pulse = placement.level >= 3 ? 1 + 0.03 * Math.sin(t * 6) : 1;
      const away = 1 - spawnEase;
      const sy = spawnU < 1 ? 0.35 * away : 0;

      if (socketed) {
        // 已挂载到角色骨骼插槽：位移与挥动由骨骼统一驱动，只保留零件专属自转
        holder.position.set(0, sy, 0);
        holder.rotation.set(0, 0, spawnU < 1 ? -0.45 * (1 - spawnEase) : 0);
        if (def.id === 'tail.propeller') holder.rotation.x = (t * (battle || moving ? 22 : 10)) % (Math.PI * 2);
        else if (def.id === 'crest.radar') holder.rotation.y = (t * 3.2) % (Math.PI * 2);
        holder.scale.setScalar(placement.scale * pop * pulse);
      } else {
        const [rx, ry, rz] = placement.rotation;
        holder.rotation.set(rx * DEG, ry * DEG, rz * DEG);

        let lx = 0;
        let ly = 0;
        let lz = 0;

        if (def.slot === 'legs') {
          const phase = 0.5 * index;
          const amp = airborne ? 8 : moving ? (battle ? 26 : 22) : 4;
          lz = amp * DEG * Math.sin(Math.PI * 2 * (t / 0.55 - phase));
        } else if (def.slot === 'wings') {
          const isArm = def.tags.includes('arm') || def.tags.includes('shield');
          if (isArm) {
            lz = (moving || battle ? 14 : 5) * DEG * Math.sin(t * 5.5 + index * Math.PI);
          } else {
            const tw = airborne ? 0.18 : battle ? 0.28 : 0.52;
            const amp = airborne ? 34 : battle ? 24 : moving ? 16 : 9;
            const flap = -(8 + amp * Math.sin((Math.PI * 2 * t) / tw)) * DEG;
            lx = placement.side === 'L' ? -flap : flap;
          }
        } else if (def.slot === 'tail') {
          if (def.id === 'tail.propeller') {
            lx = (t * (battle || moving ? 22 : 10)) % (Math.PI * 2);
          } else {
            ly = 7 * DEG * Math.sin((Math.PI * 2 * t) / 2.2 + index * 0.3);
          }
        } else if (def.slot === 'crest') {
          if (def.id === 'crest.radar') {
            ly = (t * 3.2) % (Math.PI * 2);
          } else if (def.id === 'crest.rabbit') {
            lz = 6 * DEG * Math.sin((Math.PI * 2 * t) / 1.4);
          } else {
            lz = 2 * DEG * Math.sin((Math.PI * 2 * t) / 2.2);
          }
        } else if (def.slot === 'beak') {
          lz = (battle ? 4 : 1.5) * DEG * Math.sin((Math.PI * 2 * t) / 2.8);
        }

        if (spawnU < 1) {
          lz += -0.65 * (1 - spawnEase);
        }

        holder.rotation.x += lx;
        holder.rotation.y += ly;
        holder.rotation.z += lz;

        const off = def.slot === 'wings'
          ? (placement.side === 'L' ? this.pose.wingL : this.pose.wingR)
          : def.slot === 'tail' ? this.pose.tail : null;
        if (off) {
          holder.rotation.x += off[0] * DEG;
          holder.rotation.y += off[1] * DEG;
          holder.rotation.z += off[2] * DEG;
        }

        const punchScale = def.slot === 'wings' ? (placement.side === 'L' ? this.pose.wingLScale ?? 1 : this.pose.wingRScale ?? 1) : 1;
        holder.scale.setScalar(placement.scale * pop * pulse * punchScale);
        holder.position.set(
          placement.position[0],
          placement.position[1] + sy,
          placement.position[2],
        );
      }

      // 更新 2 阶 / 3 阶环绕与升腾粒子
      if (particles.length > 0) {
        const radius = placement.slot === 'body' ? 0.85 : 0.36;
        for (let i = 0; i < particles.length; i += 1) {
          const sp = particles[i];
          const ang = t * (placement.level >= 3 ? 3.2 : 2.1) + (i / particles.length) * Math.PI * 2;
          const rise = placement.level >= 3 ? ((t * 0.7 + i * 0.25) % 1) * 0.55 - 0.15 : Math.sin(ang * 2) * 0.12;
          sp.position.set(Math.cos(ang) * radius, rise, Math.sin(ang) * radius);
          const smat = sp.material as THREE.SpriteMaterial;
          smat.opacity = placement.level >= 3 ? 0.45 + 0.5 * Math.abs(Math.sin(t * 5 + i)) : 0.4 + 0.3 * Math.sin(t * 3 + i);
        }
      }
    }
  }

  private clearVisuals(): void {
    for (const vis of this.visuals) {
      vis.parent.remove(vis.holder);
      vis.ownedMaterial?.dispose();
      vis.ownedTexture?.dispose();
      for (const sp of vis.particles) {
        (sp.material as THREE.Material).dispose();
      }
    }
    this.visuals = [];
  }

  dispose(): void {
    this.clearVisuals();
    this.spawnAt.clear();
  }
}
