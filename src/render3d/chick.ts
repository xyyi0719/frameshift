/**
 * 坤哥风味战鸡 3D 骨骼模型（俯视割草专用 + 保留 6 槽位可换装骨骼接口）
 * ----------------------------------------------------------------------
 * - 造型：亮金黄小鸡头 + 标志性银白偏分中分头 + 白衬衫黑背带裤（金扣 + 领带 + 腰间迷你篮球挂件）
 *         + 宽大两段白金羽翼 + 低位三段飘逸战斗尾羽（P-090 / 判断 1A & 2）。
 * - 骨骼层级：
 *     root → rig → hips → legL/legR (hip → knee → foot)
 *                       → torso → head (eyes + brows + beak + silver middle-part hair)
 *                               → wingLShoulder → wingLOuter
 *                               → wingRShoulder → wingROuter
 *                               → tailBase → tailMid → tailTip
 * - 保留 6 槽位骨骼插槽（PartSockets）：将来装配任意动物/机械零件可直接挂到对应关节，
 *   自动继承两段挥翼、低位甩尾与拧腰沉胯动作。
 */

import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { Creature, PartDef, PartInstance, PlacedPart, SlotId } from '../core';
import { PART_BY_ID, layoutCreature } from '../core';
import { makeOutlineGeometry } from './geometry';
import { createBlobShadow, getGlowSpriteTexture, outlineMaterial, toonMaterial } from './materials';
import {
  PartBatches,
  REST_RIG_POSE,
  type AttackPose,
  type PartSockets,
  type RigPose,
  type TailPose,
  type WingPose,
} from './parts';

const DEG = Math.PI / 180;

export const SLOT_ANCHORS: Record<SlotId, readonly [number, number, number]> = {
  body: [0, 1.04, 0],
  beak: [0.56, 1.54, 0],
  legs: [0.02, 0.72, 0.22],
  wings: [0.02, 1.18, -0.44],
  tail: [-0.44, 0.70, 0],
  crest: [0.12, 1.98, 0],
};

const tmpWorld = new THREE.Vector3();

function xform(
  geo: THREE.BufferGeometry,
  pos: [number, number, number] = [0, 0, 0],
  rot: [number, number, number] = [0, 0, 0],
  scl: [number, number, number] = [1, 1, 1],
): THREE.BufferGeometry {
  const m = new THREE.Matrix4().compose(
    new THREE.Vector3(...pos),
    new THREE.Quaternion().setFromEuler(new THREE.Euler(rot[0], rot[1], rot[2])),
    new THREE.Vector3(...scl),
  );
  geo.applyMatrix4(m);
  return geo;
}

function mergeClean(parts: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const cleaned = parts.map((p) => {
    const g = p.index ? p.toNonIndexed() : p;
    for (const name of Object.keys(g.attributes)) {
      if (name !== 'position' && name !== 'normal') g.deleteAttribute(name);
    }
    g.computeVertexNormals();
    return g;
  });
  const merged = mergeGeometries(cleaned, false);
  for (const p of parts) p.dispose();
  for (const g of cleaned) if (!parts.includes(g)) g.dispose();
  if (!merged) throw new Error('ChickModel: mergeGeometries failed');
  return merged;
}

function outlined(
  parent: THREE.Object3D,
  geo: THREE.BufferGeometry,
  mat: THREE.Material,
): { mesh: THREE.Mesh; hull: THREE.Mesh } {
  const mesh = new THREE.Mesh(geo, mat);
  const hull = new THREE.Mesh(makeOutlineGeometry(geo), outlineMaterial());
  hull.renderOrder = 1;
  parent.add(mesh, hull);
  return { mesh, hull };
}

function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

function cloneWing(w: WingPose): WingPose {
  return { ...w };
}

function cloneTail(t: TailPose): TailPose {
  return { ...t };
}

function cloneRigPose(p: RigPose): RigPose {
  return {
    wingL: cloneWing(p.wingL),
    wingR: cloneWing(p.wingR),
    tail: cloneTail(p.tail),
    torsoYaw: p.torsoYaw,
    headYaw: p.headYaw,
    crouch: p.crouch,
    lean: p.lean,
    roll: p.roll,
    stance: p.stance,
    tuckLegs: p.tuckLegs,
  };
}

export interface ChickOptions {
  variant?: 'player' | 'enemy';
  headColor?: number;
  /** 是否开启拼装零件覆盖显示（默认关闭，展示坤哥战鸡主造型；开启后零件直接挂到骨骼插槽）。 */
  partOverlay?: boolean;
}

interface LegRig {
  hip: THREE.Group;
  knee: THREE.Group;
  foot: THREE.Group;
  visual: THREE.Group;
}

interface WingRig {
  shoulder: THREE.Group;
  outer: THREE.Group;
  visual: THREE.Group;
  sideSign: 1 | -1; // +1 = R (+Z), -1 = L (-Z)
}

export class ChickModel {
  readonly root = new THREE.Group();
  readonly rig = new THREE.Group();
  readonly shadow: THREE.Mesh;

  // ---- 分层骨骼 ----
  private readonly hips = new THREE.Group();
  private readonly torso = new THREE.Group();
  private readonly head = new THREE.Group();
  private readonly hair = new THREE.Group();
  private readonly legL: LegRig;
  private readonly legR: LegRig;
  private readonly wingL: WingRig;
  private readonly wingR: WingRig;
  private readonly tailBase = new THREE.Group();
  private readonly tailMid = new THREE.Group();
  private readonly tailTip = new THREE.Group();

  // ---- 主角可见性分组（便于未来切换拼装零件覆盖） ----
  private readonly heroTorsoGroup = new THREE.Group();
  private readonly heroTailGroup = new THREE.Group();
  private readonly heroBeakGroup = new THREE.Group();
  private readonly eyes: THREE.Mesh[] = [];
  private readonly eyeGlints: THREE.Mesh[] = [];

  // ---- 6 槽位可换装骨骼插槽（判断 1A） ----
  readonly slotSockets: PartSockets;
  private readonly batches = new PartBatches();
  private partOverlay: boolean;
  private readonly flashes = new Map<SlotId, { sprite: THREE.Sprite; at: number }>();
  private readonly counts: Record<SlotId, number> = {
    body: 0,
    beak: 0,
    legs: 0,
    wings: 0,
    tail: 0,
    crest: 0,
  };

  // ---- 运动与丝滑阻尼状态 ----
  private worldX = 0;
  private worldY = 0;
  private worldZ = 0;
  private facing: 1 | -1 = 1;
  private heading: number | null = null;
  private currentYaw = 0;
  private yawVel = 0;
  private lunge = 0;
  private lungeCur = 0;
  private lean = 0;
  private leanCur = 0;
  private moving = false;
  private moveSpeed = 0;
  private runPhase = 0;
  private downTarget = 0;
  private down = 0;
  private hitAt = -10;
  private now = 0;

  // ---- 分级滞后骨骼姿态（确保挥翼与甩尾自带鞭打惯性，W-011） ----
  private rigPoseTarget: RigPose = cloneRigPose(REST_RIG_POSE);
  private rigPoseCur: RigPose = cloneRigPose(REST_RIG_POSE);
  private hairBounce = 0;
  private hairBounceVel = 0;
  private lastHopY = 0;

  constructor(opts: ChickOptions = {}) {
    const enemy = opts.variant === 'enemy';
    this.partOverlay = opts.partOverlay ?? false;

    const chickGold = opts.headColor ?? (enemy ? 0xeb926e : 0xffd447);
    const beakOrange = 0xff9b26;
    const shirtWhite = 0xf5f8fd;
    const overallBlack = 0x222632;
    const strapBlack = 0x171a24;
    const buttonGold = 0xffcc33;
    const tieRed = 0xd9383a;
    const hairSilver = 0xeef3fb;
    const hairShadow = 0xd2dce8;
    const wingWhite = 0xfffcf2;
    const wingGold = 0xffd447;
    const blushPink = 0xff8b7b;
    const bballOrange = 0xf27a24;

    const goldMat = toonMaterial({ color: chickGold });
    const beakMat = toonMaterial({ color: beakOrange });
    const shirtMat = toonMaterial({ color: shirtWhite });
    const overallMat = toonMaterial({ color: overallBlack });
    const strapMat = toonMaterial({ color: strapBlack });
    const buttonMat = toonMaterial({ color: buttonGold });
    const tieMat = toonMaterial({ color: tieRed });
    const hairMat = toonMaterial({ color: hairSilver });
    const hairSubMat = toonMaterial({ color: hairShadow });
    const wingWhiteMat = toonMaterial({ color: wingWhite, side: THREE.DoubleSide });
    const wingGoldMat = toonMaterial({ color: wingGold, side: THREE.DoubleSide });
    const wingDarkMat = toonMaterial({ color: overallBlack, side: THREE.DoubleSide });
    const eyeMat = new THREE.MeshBasicMaterial({ color: enemy ? 0x5b1717 : 0x1d1613 });
    const glintMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
    const browMat = toonMaterial({ color: 0x7c5326 });
    const blushMat = new THREE.MeshBasicMaterial({ color: blushPink });
    const bballMat = toonMaterial({ color: bballOrange });

    this.root.name = enemy ? 'enemy-chick' : 'player-chick';
    this.root.add(this.rig);

    // ---- 1. 骨盆（基线高度 0.72m，脚掌贴地 y=0） ----
    this.hips.position.set(0, 0.72, 0);
    this.rig.add(this.hips);

    // ---- 2. 双腿（髋 → 膝 → 三趾鸡脚） ----
    this.legL = this.buildLeg(-1, overallMat, beakMat);
    this.legR = this.buildLeg(1, overallMat, beakMat);
    this.hips.add(this.legL.hip, this.legR.hip);

    // ---- 3. 躯干（白衬衫 + 黑背带裤 + 金扣 + 红领带 + 迷你篮球挂件） ----
    this.torso.position.set(0, 0.04, 0);
    this.hips.add(this.torso);
    this.torso.add(this.heroTorsoGroup);

    // 下身黑背带短裤主体（饱满圆润，俯视轮廓清晰）
    const pantsGeo = xform(new THREE.SphereGeometry(0.47, 12, 9), [0, 0.14, 0], [0, 0, 0], [1.04, 0.78, 1.06]);
    outlined(this.heroTorsoGroup, pantsGeo, overallMat);

    // 上身亮白衬衫胸廓（高对比度，暗夜战场一眼锁死）
    const shirtGeo = xform(new THREE.SphereGeometry(0.48, 12, 9), [0.03, 0.42, 0], [0, 0, 0], [1.0, 0.86, 1.06]);
    outlined(this.heroTorsoGroup, shirtGeo, shirtMat);

    // 白衬衫小尖领（左右领片）
    const collarL = xform(new THREE.BoxGeometry(0.18, 0.08, 0.16), [0.22, 0.72, -0.13], [0.22, 0.35, -0.25]);
    const collarR = xform(new THREE.BoxGeometry(0.18, 0.08, 0.16), [0.22, 0.72, 0.13], [-0.22, -0.35, -0.25]);
    outlined(this.heroTorsoGroup, mergeClean([collarL, collarR]), shirtMat);

    // 胸前背带裤前襟 + 背后裤片
    const bibFront = xform(new THREE.BoxGeometry(0.16, 0.34, 0.42), [0.39, 0.35, 0], [0, 0, -0.14]);
    const bibBack = xform(new THREE.BoxGeometry(0.16, 0.28, 0.42), [-0.36, 0.32, 0], [0, 0, 0.14]);
    outlined(this.heroTorsoGroup, mergeClean([bibFront, bibBack]), overallMat);

    // 经典双黑肩带（跨过白色衬衫双肩，从俯视 45° 极其醒目！）
    const straps: THREE.BufferGeometry[] = [];
    for (const s of [-1, 1] as const) {
      // 前肩带
      straps.push(xform(new THREE.BoxGeometry(0.12, 0.32, 0.11), [0.28, 0.62, s * 0.22], [0, 0, -0.38]));
      // 肩顶背带（俯视最清晰）
      straps.push(xform(new THREE.BoxGeometry(0.46, 0.09, 0.12), [0.02, 0.77, s * 0.23], [0, 0, 0.04]));
      // 后肩带
      straps.push(xform(new THREE.BoxGeometry(0.12, 0.34, 0.11), [-0.24, 0.58, s * 0.22], [0, 0, 0.4]));
    }
    outlined(this.heroTorsoGroup, mergeClean(straps), strapMat);

    // 两颗亮金背带纽扣
    const btnL = xform(new THREE.CylinderGeometry(0.055, 0.055, 0.04, 8), [0.47, 0.46, -0.15], [0, 0, Math.PI / 2]);
    const btnR = xform(new THREE.CylinderGeometry(0.055, 0.055, 0.04, 8), [0.47, 0.46, 0.15], [0, 0, Math.PI / 2]);
    outlined(this.heroTorsoGroup, mergeClean([btnL, btnR]), buttonMat);

    // 帅气小领带（暗红强调色，提亮胸口层次）
    const tieKnot = xform(new THREE.BoxGeometry(0.08, 0.08, 0.09), [0.42, 0.66, 0], [0, 0, -0.15]);
    const tieBlade = xform(new THREE.ConeGeometry(0.065, 0.22, 4), [0.46, 0.53, 0], [0, Math.PI / 4, Math.PI - 0.12]);
    outlined(this.heroTorsoGroup, mergeClean([tieKnot, tieBlade]), tieMat);

    // 腰间右侧迷你篮球挂件（细节彩蛋，不破坏剪影）
    const bball = outlined(this.heroTorsoGroup, new THREE.SphereGeometry(0.135, 10, 8), bballMat);
    bball.mesh.position.set(-0.08, 0.14, 0.49);
    bball.hull.position.copy(bball.mesh.position);
    const seamA = new THREE.Mesh(new THREE.TorusGeometry(0.136, 0.011, 4, 14), strapMat);
    seamA.position.copy(bball.mesh.position);
    const seamB = new THREE.Mesh(new THREE.TorusGeometry(0.136, 0.011, 4, 14), strapMat);
    seamB.position.copy(bball.mesh.position);
    seamB.rotation.y = Math.PI / 2;
    this.heroTorsoGroup.add(seamA, seamB);

    // ---- 4. 头部 + 标志性银白偏分中分头 ----
    this.head.position.set(0.1, 0.84, 0);
    this.torso.add(this.head);

    // 饱满亮黄小鸡圆头
    const headGeo = xform(new THREE.SphereGeometry(0.45, 14, 10), [0, 0.04, 0], [0, 0, 0], [1.05, 0.96, 1.03]);
    outlined(this.head, headGeo, goldMat);

    // 呆萌又带酷劲的大眼睛 + 白色高光
    const eyeA = xform(new THREE.SphereGeometry(0.088, 9, 7), [0.37, 0.04, -0.2]);
    const eyeB = xform(new THREE.SphereGeometry(0.088, 9, 7), [0.37, 0.04, 0.2]);
    const eyeMesh = new THREE.Mesh(mergeClean([eyeA, eyeB]), eyeMat);
    this.head.add(eyeMesh);
    this.eyes.push(eyeMesh);

    const gA = xform(new THREE.SphereGeometry(0.034, 6, 5), [0.435, 0.075, -0.18]);
    const gB = xform(new THREE.SphereGeometry(0.034, 6, 5), [0.435, 0.075, 0.18]);
    const glintMesh = new THREE.Mesh(mergeClean([gA, gB]), glintMat);
    this.head.add(glintMesh);
    this.eyeGlints.push(glintMesh);

    // 酷飒战鸡微挑眉
    const browL = xform(new THREE.BoxGeometry(0.05, 0.038, 0.15), [0.41, 0.155, -0.19], [0.22, 0.12, 0]);
    const browR = xform(new THREE.BoxGeometry(0.05, 0.038, 0.15), [0.41, 0.155, 0.19], [-0.22, -0.12, 0]);
    this.head.add(new THREE.Mesh(mergeClean([browL, browR]), browMat));

    // 腮红点缀
    const cheekL = xform(new THREE.SphereGeometry(0.065, 7, 5), [0.34, -0.07, -0.29], [0, 0, 0], [0.6, 0.65, 1]);
    const cheekR = xform(new THREE.SphereGeometry(0.065, 7, 5), [0.34, -0.07, 0.29], [0, 0, 0], [0.6, 0.65, 1]);
    this.head.add(new THREE.Mesh(mergeClean([cheekL, cheekR]), blushMat));

    // 立体橙金小鸡喙（上下喙层次）
    this.head.add(this.heroBeakGroup);
    const upperBeak = xform(new THREE.ConeGeometry(0.115, 0.28, 6), [0.54, -0.01, 0], [0, 0, -Math.PI / 2 - 0.08]);
    const lowerBeak = xform(new THREE.ConeGeometry(0.08, 0.2, 5), [0.49, -0.09, 0], [0, 0, -Math.PI / 2 + 0.14]);
    outlined(this.heroBeakGroup, mergeClean([upperBeak, lowerBeak]), beakMat);

    // 招牌银白偏分中分头（双弧中分刘海 + 蓬松发顶 + 侧鬓分层，俯视 45° 辨识度拉满！）
    this.hair.position.set(0, 0.22, 0);
    this.head.add(this.hair);
    this.buildKunHair(hairMat, hairSubMat);

    // ---- 5. 两段式宽大白金羽翼（左 -Z / 右 +Z） ----
    this.wingL = this.buildWing(-1, wingWhiteMat, wingGoldMat, wingDarkMat);
    this.wingR = this.buildWing(1, wingWhiteMat, wingGoldMat, wingDarkMat);
    this.torso.add(this.wingL.shoulder, this.wingR.shoulder);

    // ---- 6. 低位三段飘逸战斗尾羽（挂在臀部低位 y ≈ 0.70，沿 -X 水平延展，绝不跨背！） ----
    this.tailBase.position.set(-0.44, 0.0, 0);
    this.tailBase.rotation.order = 'YXZ';
    this.torso.add(this.tailBase);
    this.tailBase.add(this.heroTailGroup);
    this.buildTail(wingWhiteMat, wingGoldMat, wingDarkMat);

    // ---- 7. 保留 6 槽位骨骼插槽（未来拼装零件可直接挂在对应关节上） ----
    const mkSocket = (parent: THREE.Object3D, x: number, y: number, z: number, name: string): THREE.Group => {
      const g = new THREE.Group();
      g.name = `socket-${name}`;
      g.position.set(x, y, z);
      parent.add(g);
      return g;
    };
    this.slotSockets = {
      body: mkSocket(this.torso, 0, 0.34, 0, 'body'),
      beak: mkSocket(this.head, 0.44, -0.04, 0, 'beak'),
      crest: mkSocket(this.head, 0, 0.42, 0, 'crest'),
      wingL: mkSocket(this.wingL.shoulder, 0, 0, 0, 'wingL'),
      wingR: mkSocket(this.wingR.shoulder, 0, 0, 0, 'wingR'),
      tail: mkSocket(this.tailBase, 0, 0, 0, 'tail'),
      legL: mkSocket(this.legL.hip, 0, 0, 0, 'legL'),
      legR: mkSocket(this.legR.hip, 0, 0, 0, 'legR'),
    };
    this.batches.bindSockets(this.slotSockets);
    this.batches.setVisible(this.partOverlay);
    this.rig.add(this.batches.group);

    // 部位闪烁光效（兼容旧调用）
    for (const slot of Object.keys(SLOT_ANCHORS) as SlotId[]) {
      const mat = new THREE.SpriteMaterial({
        map: getGlowSpriteTexture(),
        color: 0x7bffdf,
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        opacity: 0,
      });
      const sprite = new THREE.Sprite(mat);
      const a = SLOT_ANCHORS[slot];
      sprite.position.set(a[0], a[1], a[2]);
      sprite.scale.set(0.85, 0.85, 0.85);
      sprite.visible = false;
      this.rig.add(sprite);
      this.flashes.set(slot, { sprite, at: -10 });
    }

    this.shadow = createBlobShadow(1.95);
    this.applyOverlayVisibility();
  }

  /** 构建招牌银白偏分中分头：清晰中分缝 + 左右大弧度刘海 + 蓬松银白发冠 + 侧鬓尾梢。 */
  private buildKunHair(hairMat: THREE.Material, hairSubMat: THREE.Material): void {
    const mainParts: THREE.BufferGeometry[] = [];
    const subParts: THREE.BufferGeometry[] = [];

    // 左右对称发冠主体（中间留出明显 V 型中分沟！）
    for (const s of [-1, 1] as const) {
      // 顶部蓬松分瓣（左右各一大瓣，从头顶中缝向两侧外鼓）
      mainParts.push(
        xform(
          new THREE.SphereGeometry(0.32, 11, 8),
          [0.02, 0.15, s * 0.21],
          [s * 0.25, s * -0.15, -0.08],
          [1.25, 0.72, 0.92],
        ),
      );
      // 标志性前额中分大弧刘海（从额中左右撇开，垂向太阳穴，正/俯视一眼识别！）
      mainParts.push(
        xform(
          new THREE.SphereGeometry(0.24, 10, 7),
          [0.27, 0.05, s * 0.26],
          [s * 0.45, s * -0.52, -0.35],
          [1.15, 0.62, 0.72],
        ),
      );
      // 刘海向外微翘的发梢尖（偶像感灵魂曲线）
      mainParts.push(
        xform(
          new THREE.ConeGeometry(0.11, 0.34, 6),
          [0.24, -0.07, s * 0.42],
          [s * 0.9, s * -0.35, -0.45],
        ),
      );
      // 侧鬓修颜长发束
      subParts.push(
        xform(
          new THREE.ConeGeometry(0.12, 0.4, 6),
          [-0.02, -0.1, s * 0.44],
          [s * 0.32, 0, Math.PI + 0.16],
        ),
      );
      // 后侧层次蓬松发束
      subParts.push(
        xform(
          new THREE.SphereGeometry(0.24, 9, 7),
          [-0.22, 0.04, s * 0.24],
          [s * 0.2, s * 0.25, 0.25],
          [1.05, 0.85, 0.82],
        ),
      );
    }

    // 后脑勺顺滑发尾
    mainParts.push(
      xform(
        new THREE.SphereGeometry(0.3, 10, 8),
        [-0.24, 0.08, 0],
        [0, 0, 0.2],
        [1.05, 0.85, 1.15],
      ),
    );
    subParts.push(
      xform(
        new THREE.ConeGeometry(0.18, 0.34, 7),
        [-0.4, -0.1, 0],
        [0, 0, Math.PI - 0.55],
        [1.0, 1.0, 1.35],
      ),
    );

    outlined(this.hair, mergeClean(mainParts), hairMat);
    outlined(this.hair, mergeClean(subParts), hairSubMat);
  }

  /** 构建带髋/膝/三趾脚的 articulated 鸡腿。 */
  private buildLeg(sideSign: 1 | -1, overallMat: THREE.Material, footMat: THREE.Material): LegRig {
    const hip = new THREE.Group();
    hip.position.set(0.02, 0, sideSign * 0.23);

    const visual = new THREE.Group();
    hip.add(visual);

    // 黑裤管大腿
    const thigh = xform(new THREE.CylinderGeometry(0.14, 0.115, 0.26, 7), [0, -0.12, 0]);
    outlined(visual, thigh, overallMat);

    // 膝关节
    const knee = new THREE.Group();
    knee.position.set(0, -0.24, 0);
    visual.add(knee);

    // 橙金鸡小腿
    const shin = xform(new THREE.CylinderGeometry(0.056, 0.046, 0.42, 6), [0, -0.21, 0]);
    outlined(knee, shin, footMat);

    // 三趾鸡脚（脚底贴地 y = -0.46 => 世界 y ≈ 0.02）
    const foot = new THREE.Group();
    foot.position.set(0, -0.43, 0);
    knee.add(foot);

    const pad = xform(new THREE.BoxGeometry(0.24, 0.06, 0.18), [0.07, -0.02, 0]);
    const tL = xform(new THREE.ConeGeometry(0.036, 0.17, 4), [0.22, -0.03, -0.08], [0, 0.32, -Math.PI / 2]);
    const tM = xform(new THREE.ConeGeometry(0.04, 0.2, 4), [0.25, -0.03, 0], [0, 0, -Math.PI / 2]);
    const tR = xform(new THREE.ConeGeometry(0.036, 0.17, 4), [0.22, -0.03, 0.08], [0, -0.32, -Math.PI / 2]);
    outlined(foot, mergeClean([pad, tL, tM, tR]), footMat);

    return { hip, knee, foot, visual };
  }

  /** 构建两段式宽大羽翼（shoulder 内翼 + outer 5 枚分层大飞羽，沿 ±Z 展开）。 */
  private buildWing(
    sideSign: 1 | -1,
    whiteMat: THREE.Material,
    goldMat: THREE.Material,
    darkMat: THREE.Material,
  ): WingRig {
    const shoulder = new THREE.Group();
    shoulder.position.set(0.04, 0.44, sideSign * 0.44);
    shoulder.rotation.order = 'YXZ';

    const visual = new THREE.Group();
    shoulder.add(visual);

    // 内翼根（宽厚饱满白羽 + 黑白偶像袖肩饰带）
    const innerWhite = mergeClean([
      xform(new THREE.BoxGeometry(0.46, 0.11, 0.52), [-0.04, 0.01, sideSign * 0.26], [0, sideSign * -0.12, 0]),
      xform(new THREE.BoxGeometry(0.36, 0.09, 0.44), [-0.14, -0.02, sideSign * 0.28], [0, sideSign * -0.24, 0]),
    ]);
    outlined(visual, innerWhite, whiteMat);

    // 翼肩黑金饰条（呼应背带裤造型）
    const trim = xform(new THREE.BoxGeometry(0.42, 0.125, 0.12), [-0.02, 0.015, sideSign * 0.1], [0, sideSign * -0.1, 0]);
    outlined(visual, trim, darkMat);

    // 外翼关节（负责挥翼甩出与收拢的次级动作！）
    const outer = new THREE.Group();
    outer.position.set(-0.04, 0, sideSign * 0.48);
    outer.rotation.order = 'YXZ';
    visual.add(outer);

    // 5 枚扇形排布的大飞羽：内侧白羽 + 外沿亮金羽尖（挥出去像光翼一样醒目！）
    const whiteFeathers: THREE.BufferGeometry[] = [];
    const goldTips: THREE.BufferGeometry[] = [];
    const specs: readonly { len: number; width: number; xOff: number; yaw: number; yOff: number }[] = [
      { len: 0.78, width: 0.21, xOff: 0.12, yaw: 0.12, yOff: 0.025 },
      { len: 0.84, width: 0.22, xOff: 0.02, yaw: -0.04, yOff: 0.015 },
      { len: 0.76, width: 0.2, xOff: -0.1, yaw: -0.22, yOff: 0.005 },
      { len: 0.64, width: 0.18, xOff: -0.22, yaw: -0.4, yOff: -0.01 },
      { len: 0.52, width: 0.16, xOff: -0.32, yaw: -0.58, yOff: -0.02 },
    ];
    for (const sp of specs) {
      const baseLen = sp.len * 0.62;
      const tipLen = sp.len * 0.46;
      const dirX = Math.sin(sp.yaw);
      const dirZ = sideSign * Math.cos(sp.yaw);
      const wF = xform(
        new THREE.BoxGeometry(sp.width, 0.068, baseLen),
        [sp.xOff + dirX * (baseLen * 0.5), sp.yOff, dirZ * (baseLen * 0.5)],
        [0, sideSign * sp.yaw, 0],
      );
      whiteFeathers.push(wF);

      // 尖端亮金羽片（先对齐到 ±Z 并压扁，再按 sp.yaw 偏转，与白羽无缝拼接）
      const tipGeo = new THREE.ConeGeometry(sp.width * 0.56, tipLen, 4);
      tipGeo.scale(1, 1, 0.36);
      tipGeo.rotateX(sideSign * (Math.PI / 2));
      const tipDist = baseLen + tipLen * 0.36;
      const gT = xform(
        tipGeo,
        [sp.xOff + dirX * tipDist, sp.yOff, dirZ * tipDist],
        [0, sideSign * sp.yaw, 0],
      );
      goldTips.push(gT);
    }

    outlined(outer, mergeClean(whiteFeathers), whiteMat);
    outlined(outer, mergeClean(goldTips), goldMat);

    return { shoulder, outer, visual, sideSign };
  }

  /** 构建低位三段飘逸战斗尾羽（沿 -X 水平向后延伸，贴地横扫绝不经过背部）。 */
  private buildTail(whiteMat: THREE.Material, goldMat: THREE.Material, darkMat: THREE.Material): void {
    // 1. 尾根（-X: 0 -> -0.44）
    const baseDark = xform(new THREE.BoxGeometry(0.32, 0.15, 0.32), [-0.14, 0.0, 0]);
    const baseWhite = mergeClean([
      xform(new THREE.BoxGeometry(0.38, 0.1, 0.38), [-0.26, 0.01, 0]),
      xform(new THREE.BoxGeometry(0.32, 0.08, 0.22), [-0.24, -0.01, -0.14], [0, -0.22, 0]),
      xform(new THREE.BoxGeometry(0.32, 0.08, 0.22), [-0.24, -0.01, 0.14], [0, 0.22, 0]),
    ]);
    outlined(this.heroTailGroup, baseDark, darkMat);
    outlined(this.heroTailGroup, baseWhite, whiteMat);

    // 2. 尾中段（挂在 -0.40，沿 -X 延展 0.52）
    this.tailMid.position.set(-0.4, 0, 0);
    this.tailMid.rotation.order = 'YXZ';
    this.heroTailGroup.add(this.tailMid);

    const midWhite = mergeClean([
      xform(new THREE.BoxGeometry(0.54, 0.075, 0.22), [-0.25, 0.01, -0.14], [0, -0.18, 0]),
      xform(new THREE.BoxGeometry(0.54, 0.075, 0.22), [-0.25, 0.01, 0.14], [0, 0.18, 0]),
    ]);
    const midGold = xform(new THREE.BoxGeometry(0.58, 0.085, 0.24), [-0.27, 0.025, 0]);
    outlined(this.tailMid, midWhite, whiteMat);
    outlined(this.tailMid, midGold, goldMat);

    // 3. 尾尖大羽扇（挂在 -0.46，沿 -X 延展 0.62，总尾长 ~1.48m）
    this.tailTip.position.set(-0.46, 0, 0);
    this.tailTip.rotation.order = 'YXZ';
    this.tailMid.add(this.tailTip);

    const tipWhite: THREE.BufferGeometry[] = [];
    const tipGold: THREE.BufferGeometry[] = [];
    const plumes: readonly { len: number; w: number; yaw: number; gold: boolean }[] = [
      { len: 0.64, w: 0.18, yaw: 0, gold: true },
      { len: 0.56, w: 0.16, yaw: 0.28, gold: false },
      { len: 0.56, w: 0.16, yaw: -0.28, gold: false },
      { len: 0.44, w: 0.14, yaw: 0.56, gold: true },
      { len: 0.44, w: 0.14, yaw: -0.56, gold: true },
    ];
    for (const pl of plumes) {
      const geo = xform(
        new THREE.ConeGeometry(pl.w * 0.62, pl.len, 4),
        [-Math.cos(pl.yaw) * pl.len * 0.48, 0.01, Math.sin(pl.yaw) * pl.len * 0.48],
        [0, pl.yaw, Math.PI / 2],
        [0.42, 1, 1],
      );
      if (pl.gold) tipGold.push(geo);
      else tipWhite.push(geo);
    }
    outlined(this.tailTip, mergeClean(tipWhite), whiteMat);
    outlined(this.tailTip, mergeClean(tipGold), goldMat);
  }

  private applyOverlayVisibility(): void {
    const ov = this.partOverlay;
    this.batches.setVisible(ov);
    // 开启零件覆盖时，只隐藏被零件替换的对应外观，保留鸡头+中分头作为主角锚点
    this.heroTorsoGroup.visible = !(ov && this.counts.body > 0);
    this.heroBeakGroup.visible = !(ov && this.counts.beak > 0);
    this.wingL.visual.visible = !(ov && this.counts.wings > 0);
    this.wingR.visual.visible = !(ov && this.counts.wings > 0);
    this.heroTailGroup.visible = !(ov && this.counts.tail > 0);
    this.legL.visual.visible = !(ov && this.counts.legs > 0);
    this.legR.visual.visible = !(ov && this.counts.legs > 0);
  }

  /** 切换是否显示拼装零件覆盖（默认 false 展示坤哥战鸡主造型，true 时零件挂在骨骼插槽上随动作挥动）。 */
  setPartOverlay(enabled: boolean): void {
    this.partOverlay = enabled;
    this.applyOverlayVisibility();
  }

  setWorld(x: number, y = 0, z = 0): void {
    this.worldX = x;
    this.worldY = Math.max(0, y);
    this.worldZ = z;
  }

  setFacing(dir: 1 | -1): void {
    this.facing = dir;
  }

  /** 设置全角度朝向：模型面朝 (dx, dz) 方向（俯视战场，X 向右、Z 向下）。 */
  setHeading(dx: number, dz: number): void {
    this.heading = Math.atan2(-dz, dx);
    this.facing = Math.abs(dx) < 1e-6 ? this.facing : dx >= 0 ? 1 : -1;
  }

  /** 调试用：直接指定朝向角（弧度）并立即对齐，便于放大检查各个角度。 */
  snapHeading(yaw: number): void {
    this.heading = yaw;
    this.currentYaw = yaw;
  }

  setLunge(dx: number): void {
    this.lunge = dx;
  }

  setMoving(moving: boolean, speed = 1): void {
    this.moving = moving;
    this.moveSpeed = moving ? clamp(speed, 0.25, 2.2) : 0;
  }

  setDown(down: boolean): void {
    this.downTarget = down ? 1 : 0;
  }

  /** 身体前倾 / 后仰（弧度，正值向前倾）。 */
  setLean(v: number): void {
    this.lean = v;
  }

  /** 设置分级骨骼目标姿态（由 ArenaScene 驱动，内部自动带滞后阻尼与次级鞭打）。 */
  setRigPose(pose: RigPose): void {
    this.rigPoseTarget = pose;
  }

  /** 兼容旧调用：透传给 PartBatches。 */
  setAttackPose(pose: AttackPose): void {
    this.batches.setPose(pose);
  }

  /** 调试定格：立刻将当前骨骼姿态吸附到目标姿态，避免放大截图时停在半路。 */
  snapRigPose(pose: RigPose): void {
    this.rigPoseTarget = pose;
    this.rigPoseCur = cloneRigPose(pose);
    this.leanCur = pose.lean;
    this.lungeCur = this.lunge;
  }

  hit(now: number): void {
    this.hitAt = now;
  }

  flashSlot(slot: SlotId): void {
    const f = this.flashes.get(slot);
    if (!f) return;
    f.at = this.now;
    f.sprite.visible = true;
  }

  setCreature(creature: Creature, byId: Readonly<Record<string, PartDef>> = PART_BY_ID): void {
    const placements = layoutCreature(creature);
    this.setLayout(placements, byId, creature.slots.body);
  }

  setLayout(
    placements: readonly PlacedPart[],
    byId: Readonly<Record<string, PartDef>> = PART_BY_ID,
    bodyInstances: readonly PartInstance[] = [],
  ): void {
    for (const slot of Object.keys(this.counts) as SlotId[]) this.counts[slot] = 0;
    for (const p of placements) {
      const def = byId[p.defId];
      if (def) this.counts[def.slot] += 1;
    }
    if (bodyInstances.length > 0) this.counts.body = bodyInstances.length;

    this.batches.sync(placements, byId, this.now, bodyInstances);
    this.applyOverlayVisibility();
  }

  update(dt: number, now: number, battle: boolean): void {
    this.now = now;
    const t = now;
    const airborne = this.worldY > 0.1;
    const breath = Math.sin((Math.PI * 2 * t) / 2.4);

    // ---- 1. 平滑朝向与角速度（用于驱动尾巴自然惯性甩动） ----
    const targetYaw = this.heading ?? (this.facing === 1 ? 0 : Math.PI);
    let diff = targetYaw - this.currentYaw;
    while (diff > Math.PI) diff -= Math.PI * 2;
    while (diff < -Math.PI) diff += Math.PI * 2;
    const prevYaw = this.currentYaw;
    this.currentYaw += diff * Math.min(1, dt * 13);
    const instYawVel = dt > 1e-4 ? (this.currentYaw - prevYaw) / dt : 0;
    this.yawVel += (clamp(instYawVel, -10, 10) - this.yawVel) * Math.min(1, dt * 12);

    this.lungeCur += (this.lunge - this.lungeCur) * Math.min(1, dt * 18);
    this.leanCur += (this.lean - this.leanCur) * Math.min(1, dt * 14);
    this.down += (this.downTarget - this.down) * Math.min(1, dt * 8);

    // ---- 2. 分级阻尼追踪目标骨骼姿态（内段快、外段稍慢 → 自然鞭打滞后！） ----
    const cur = this.rigPoseCur;
    const tgt = this.rigPoseTarget;
    const kShoulder = Math.min(1, dt * 30);
    const kOuter = Math.min(1, dt * 20);
    const kTailBase = Math.min(1, dt * 28);
    const kTailMid = Math.min(1, dt * 19);
    const kTailTip = Math.min(1, dt * 14);
    const kBody = Math.min(1, dt * 20);

    const dampWing = (c: WingPose, g: WingPose): void => {
      c.sweep += (g.sweep - c.sweep) * kShoulder;
      c.lift += (g.lift - c.lift) * kShoulder;
      c.twist += (g.twist - c.twist) * kShoulder;
      c.outerSweep += (g.outerSweep - c.outerSweep) * kOuter;
      c.outerLift += (g.outerLift - c.outerLift) * kOuter;
      c.scale += (g.scale - c.scale) * kShoulder;
    };
    dampWing(cur.wingL, tgt.wingL);
    dampWing(cur.wingR, tgt.wingR);

    cur.tail.baseYaw += (tgt.tail.baseYaw - cur.tail.baseYaw) * kTailBase;
    cur.tail.midYaw += (tgt.tail.midYaw - cur.tail.midYaw) * kTailMid;
    cur.tail.tipYaw += (tgt.tail.tipYaw - cur.tail.tipYaw) * kTailTip;
    cur.tail.lift += (tgt.tail.lift - cur.tail.lift) * kTailBase;
    cur.tail.midLift += (tgt.tail.midLift - cur.tail.midLift) * kTailMid;
    cur.tail.tipLift += (tgt.tail.tipLift - cur.tail.tipLift) * kTailTip;
    cur.tail.scale += (tgt.tail.scale - cur.tail.scale) * kTailBase;

    cur.torsoYaw += (tgt.torsoYaw - cur.torsoYaw) * kBody;
    cur.headYaw += (tgt.headYaw - cur.headYaw) * kBody;
    cur.crouch += (tgt.crouch - cur.crouch) * kBody;
    cur.lean += (tgt.lean - cur.lean) * kBody;
    cur.roll += (tgt.roll - cur.roll) * kBody;
    cur.stance += (tgt.stance - cur.stance) * kBody;
    cur.tuckLegs += (tgt.tuckLegs - cur.tuckLegs) * kBody;

    // ---- 3. 跑步步频累积（仅在地面移动时推进，停步平滑回正，绝不跳步） ----
    if (this.moving && !airborne) {
      this.runPhase += dt * 13.5 * Math.max(0.65, this.moveSpeed);
    } else {
      // 平滑收回到最接近的 0 点，停步脚不硬切
      const rem = ((this.runPhase % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2);
      const nearest = rem > Math.PI ? rem - Math.PI * 2 : rem;
      this.runPhase -= nearest * Math.min(1, dt * 10);
    }
    const stride = this.moving && !airborne ? Math.sin(this.runPhase) : 0;
    const bounce = this.moving && !airborne ? Math.abs(Math.sin(this.runPhase)) * 0.055 : 0;

    // ---- 4. 骨盆真下蹲 + 屈膝贴地（双脚绝不穿地） ----
    const crouchClamped = clamp(cur.crouch, 0, 0.28);
    this.hips.position.y = 0.72 - crouchClamped + bounce;

    const crouchBend = Math.acos(clamp(1 - crouchClamped / 0.56, 0.45, 1)) * 0.72;
    const tuck = cur.tuckLegs;
    const stanceSpread = cur.stance * 0.22;

    const applyLeg = (leg: LegRig, phaseSign: 1 | -1, sideSign: 1 | -1): void => {
      const s = stride * phaseSign;
      const swingHip = s * 0.68;
      const swingKnee = -Math.max(0, -s) * 0.65 - (this.moving && !airborne ? 0.14 : 0);
      const hipZ = swingHip + crouchBend + tuck * 1.15;
      const kneeZ = swingKnee - crouchBend * 1.85 - tuck * 1.45;
      leg.hip.rotation.set(-sideSign * stanceSpread, 0, hipZ);
      leg.knee.rotation.set(0, 0, kneeZ);
      // 地面时脚掌补偿角度保持贴地，空中自然垂脚
      leg.foot.rotation.set(0, 0, airborne ? -0.25 : -(hipZ + kneeZ) * 0.78);
    };
    applyLeg(this.legL, 1, -1);
    applyLeg(this.legR, -1, 1);

    // ---- 5. 躯干拧腰、呼吸与微微摆动 ----
    const runTwist = stride * 0.12;
    const runRoll = stride * 0.06;
    this.torso.rotation.set(
      cur.roll + runRoll,
      cur.torsoYaw + runTwist,
      -(cur.lean + this.leanCur) + 0.015 * breath,
    );
    const breathScale = 1 + 0.014 * breath;
    this.torso.scale.set(1 - 0.008 * breath, breathScale, 1 + 0.008 * breath);

    // ---- 6. 头部补偿盯紧目标 + 眨眼 + 银白中分头弹性晃动 ----
    this.head.position.y = 0.84 + 0.014 * Math.sin((Math.PI * 2 * t) / 2.4 + 0.5);
    this.head.rotation.set(
      -runRoll * 0.6,
      cur.headYaw - runTwist * 0.65,
      (cur.lean + this.leanCur) * 0.35, // 身体前倾时头微微抬起保持目视前方
    );

    // 中分头弹簧次级晃动（跑跳与落地时发梢轻弹，生动无比）
    const hopVel = dt > 1e-4 ? (this.worldY - this.lastHopY) / dt : 0;
    this.lastHopY = this.worldY;
    const hairTarget = clamp(-hopVel * 0.035 + bounce * 0.6, -0.18, 0.18);
    this.hairBounceVel += ((hairTarget - this.hairBounce) * 140 - this.hairBounceVel * 14) * dt;
    this.hairBounce += this.hairBounceVel * dt;
    this.hair.position.y = 0.22 + this.hairBounce * 0.12;
    this.hair.rotation.z = -this.hairBounce * 0.65 - (cur.lean + this.leanCur) * 0.18;

    // 眨眼
    const bp = t % 4.0;
    const blink = bp > 3.86 ? Math.sin(((bp - 3.86) / 0.14) * Math.PI) : 0;
    for (const eye of this.eyes) eye.scale.y = 1 - 0.92 * blink;
    for (const glint of this.eyeGlints) glint.scale.y = 1 - 0.92 * blink;

    // ---- 7. 双段羽翼驱动（语义角度自动镜像，零镜像 Bug！） ----
    const idleFlap = Math.sin(t * (this.moving ? 11 : 3.2)) * (this.moving ? 6 : 3);
    const applyWing = (w: WingRig, wp: WingPose, oppPhase: number): void => {
      const s = w.sideSign; // +1 = R (+Z), -1 = L (-Z)
      const dynLift = idleFlap * oppPhase;
      // sweep > 0 前挥：R(+Z)绕+Y，L(-Z)绕-Y
      // lift > 0 上抬：R(+Z)绕-X，L(-Z)绕+X
      // twist > 0 前缘上仰：两侧均绕+Z
      w.shoulder.rotation.set(
        -s * (wp.lift + dynLift) * DEG,
        s * wp.sweep * DEG,
        wp.twist * DEG,
      );
      w.outer.rotation.set(
        -s * (wp.outerLift + dynLift * 0.6) * DEG,
        s * wp.outerSweep * DEG,
        0,
      );
      w.shoulder.scale.setScalar(wp.scale);
    };
    applyWing(this.wingL, cur.wingL, 1);
    applyWing(this.wingR, cur.wingR, -1);

    // ---- 8. 低位三段战斗尾羽（贴地自然摆动 + 转身惯性拖尾） ----
    const idleWag = Math.sin(t * (this.moving ? 10 : 3.0)) * (this.moving ? 9 : 4.5);
    const turnDrag = clamp(this.yawVel * 5.5, -24, 24);
    this.tailBase.rotation.set(0, (cur.tail.baseYaw + idleWag * 0.6 + turnDrag * 0.4) * DEG, -cur.tail.lift * DEG);
    this.tailMid.rotation.set(0, (cur.tail.midYaw + idleWag * 0.8 + turnDrag * 0.65) * DEG, -cur.tail.midLift * DEG);
    this.tailTip.rotation.set(0, (cur.tail.tipYaw + idleWag * 1.1 + turnDrag * 0.9) * DEG, -cur.tail.tipLift * DEG);
    this.tailBase.scale.setScalar(cur.tail.scale);

    // ---- 9. 受击弹性缩放 + 抖动 ----
    const age = t - this.hitAt;
    const punch = age >= 0 && age < 0.45 ? 1 + 0.11 * Math.exp(-13 * age) : 1;
    this.rig.scale.set(punch, punch, punch);
    const shake = age >= 0 && age < 0.45 ? 0.075 * Math.exp(-9 * age) * Math.sin(54 * age) : 0;

    // ---- 10. 世界变换与阴影 ----
    const fx = Math.cos(this.currentYaw);
    const fz = -Math.sin(this.currentYaw);
    this.root.position.set(
      this.worldX + this.lungeCur * fx + shake,
      this.worldY,
      this.worldZ + this.lungeCur * fz + shake * 0.4,
    );
    this.root.rotation.y = this.currentYaw;
    const airTilt = airborne ? 0.1 : 0;
    this.root.rotation.z = -1.2 * this.down + airTilt;

    this.batches.update(t, battle, this.moving, airborne);

    for (const f of this.flashes.values()) {
      const a = t - f.at;
      if (a >= 0 && a < 0.5) {
        f.sprite.visible = true;
        const k = 1 - a / 0.5;
        (f.sprite.material as THREE.SpriteMaterial).opacity = 0.92 * k;
        f.sprite.scale.setScalar(0.75 + (1 - k) * 0.6);
      } else if (f.sprite.visible) {
        f.sprite.visible = false;
      }
    }

    this.shadow.position.set(this.worldX + this.lungeCur * fx, 0.012, this.worldZ + this.lungeCur * fz);
    const shadowMat = this.shadow.material as THREE.MeshBasicMaterial;
    const hFactor = Math.max(0.28, 1 - this.worldY / 3.2);
    shadowMat.opacity = 0.44 * hFactor;
    const s = hFactor * (1 + Math.abs(this.lungeCur) * 0.08 + crouchClamped * 0.3);
    this.shadow.scale.set(s, 1, s);
  }

  getSlotWorld(slot: SlotId, out: THREE.Vector3): THREE.Vector3 {
    const a = SLOT_ANCHORS[slot];
    return out.set(
      this.worldX + this.lungeCur + a[0] * this.facing,
      this.worldY + a[1],
      this.worldZ + a[2],
    );
  }

  getHeadWorld(out: THREE.Vector3): THREE.Vector3 {
    return out.set(
      this.worldX + this.lungeCur,
      this.worldY + 1.88,
      this.worldZ,
    );
  }

  get slotCounts(): Readonly<Record<SlotId, number>> {
    return this.counts;
  }

  dispose(): void {
    this.batches.dispose();
    this.shadow.geometry.dispose();
    (this.shadow.material as THREE.Material).dispose();
    this.root.traverse((obj) => {
      if (obj instanceof THREE.Mesh) {
        if (!obj.userData.sharedGeometry) obj.geometry.dispose();
      }
    });
  }
}

export { tmpWorld };
