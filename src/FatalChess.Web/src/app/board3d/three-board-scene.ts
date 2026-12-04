import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { squareName } from '../core/chess';
import { Color, Piece, PieceType } from '../core/models';
import { BoardScene, SceneHighlights } from './board-scene';
import { character, CharacterPart, FaceRig, PartMaterial, WeaponRig } from './characters';
import { blendPose, Expression, expressionFor, FacePose, idleGaze, MouthShape, POSES } from './expressions';
import { attackFrame, AttackFrame, DuelPlan, victimFrame } from '../combat/duel';
import { cutHeight, deathFrame, DeathStyle } from '../combat/gore';
import { initialQuality, QUALITY, QualityGovernor, QualityLevel } from '../combat/quality';
import { GoreEffects } from './gore-effects';
import { atlasLayout, frameTextureSize } from './texture-atlas';
import { AnimationSpeed, idleMotion, squareDistance, walkDuration, walkMotion, WalkFrame } from '../combat/motion';
import { cameraPosition, easeInOutCubic, verticalFov, pieceProfile, squareToWorld } from './geometry';

const COLORS = {
  background: 0x0e0d11,
  light: 0xf2dfba,
  dark: 0x8f5d3c,
  frame: 0x3b2416,
  white: 0xf4ead4,
  black: 0x1b181d,
  selected: 0x7cc46a,
  lastMove: 0xe2cc62,
  check: 0xe8513f,
  target: 0x2f9e44,
};

const SQUARE_TOP = 0.05;
/** Largura total da moldura (8 casas + borda de 0,8 de cada lado). */
const FRAME_SIZE = 9.6;
const FRAME_BORDER = (FRAME_SIZE - 8) / 2;
/** Peças um pouco menores que a casa, para não encostarem umas nas outras. */
const PIECE_SCALE = 0.86;
/** Quanto a peça selecionada sobe, para mostrar que está "na mão". */
const SELECTED_LIFT = 0.14;
const DYING_MS = 950;
const CAMERA_MS = 1100;
const CLICK_TOLERANCE_PX = 6;

interface MovingPiece {
  mesh: THREE.Object3D;
  type: PieceType;
  from: THREE.Vector3;
  to: THREE.Vector3;
  start: number;
  duration: number;
  /** Casas andadas (o passo e a altura do salto dependem disso). */
  distance: number;
}

type MaterialKey = 'body' | 'inside' | PartMaterial;

interface PiecePart {
  geometry: THREE.BufferGeometry;
  material: MaterialKey;
}

/** Geometrias de um tipo de peça (compartilhadas por todas as peças daquele tipo). */
interface PieceKit {
  parts: PiecePart[];
  face: FaceRig;
  eye: THREE.BufferGeometry[];
  pupil: THREE.BufferGeometry[];
  brow: THREE.BufferGeometry[];
  /** Pálpebra de cada olho (null no cavalo, que tem os olhos de lado). */
  lid: (THREE.BufferGeometry | null)[];
  mouth: Record<MouthShape, PiecePart[]> | null;
  weapon: WeaponRig;
  weaponParts: PiecePart[];
}

/** Partes móveis do rosto de uma peça e o estado da animação dela. */
interface PieceRig {
  type: PieceType;
  body: THREE.Group;
  face: FaceRig;
  eyes: THREE.Mesh[];
  pupils: THREE.Mesh[];
  brows: THREE.Mesh[];
  lids: (THREE.Mesh | null)[];
  mouths: Partial<Record<MouthShape, THREE.Object3D>>;
  weapon: THREE.Group;
  swingAxis: 'x' | 'z';
  pose: FacePose;
  expression: Expression;
  /** Expressão forçada durante um duelo (null = segue as regras de sempre). */
  override: Expression | null;
  seed: number;
  blinkPeriod: number;
  yawOffset: number;
}

interface DyingPiece {
  mesh: THREE.Object3D;
  start: number;
  duration: number;
  /** Para onde a peça capturada é empurrada (para longe do atacante). */
  push: THREE.Vector3;
  home: THREE.Vector3;
  style: DeathStyle;
  /** Parte de cima arrancada (decapitação/corte ao meio) e a altura do corte. */
  severed: THREE.Group | null;
  cutY: number;
  /** Cópias dos materiais que ficam pretas (queimado). */
  charred: THREE.MeshStandardMaterial[] | null;
}

/** Captura sendo encenada: o atacante vai até o alvo, golpeia e ocupa a casa. */
interface ActiveDuel {
  plan: DuelPlan;
  attacker: THREE.Object3D;
  victim: THREE.Object3D | null;
  /** O alvo continua aqui mesmo depois de começar a morrer (os jatos saem dele). */
  body: THREE.Object3D | null;
  /** Próximo jato de partículas a soltar. */
  nextBurst: number;
  /** Próximo golpe (a câmera treme nos golpes pesados). */
  nextImpact: number;
  start: number;
  origin: THREE.Vector3;
  strikeSpot: THREE.Vector3;
  target: THREE.Vector3;
  victimHome: THREE.Vector3;
  projectile: THREE.Mesh | null;
}

/** O que o duelo decidiu para o atacante neste quadro. */
interface DuelPose {
  frame: AttackFrame;
  walk: WalkFrame | null;
  facing: number;
}

interface CameraFlight {
  from: THREE.Vector3;
  to: THREE.Vector3;
  start: number;
}

/** Tabuleiro 3D em WebGL com Three.js. Só desenha: as regras ficam no servidor. */
export class ThreeBoardScene implements BoardScene {
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene = new THREE.Scene();
  private readonly camera = new THREE.PerspectiveCamera(36, 1, 0.1, 200);
  private readonly controls: OrbitControls;
  private readonly raycaster = new THREE.Raycaster();
  private readonly resizeObserver: ResizeObserver;
  private readonly environment: THREE.WebGLRenderTarget;
  private readonly textures: THREE.Texture[] = [];
  private readonly anisotropy: number;

  private readonly squares = new Map<string, THREE.Mesh<THREE.BoxGeometry, THREE.MeshStandardMaterial>>();
  private readonly pieces = new Map<string, THREE.Object3D>();
  private readonly markers = new THREE.Group();
  private readonly kits = new Map<PieceType, PieceKit>();
  private readonly materials: Record<Color, Record<MaterialKey, THREE.Material>>;
  private readonly dotGeometry = new THREE.CircleGeometry(0.17, 40);
  private readonly ringGeometry = new THREE.RingGeometry(0.38, 0.46, 56);
  private readonly markerMaterial = new THREE.MeshBasicMaterial({
    color: COLORS.target,
    transparent: true,
    opacity: 0.6,
    depthWrite: false,
  });

  private moving: MovingPiece[] = [];
  private dying: DyingPiece[] = [];
  private duels: ActiveDuel[] = [];
  private readonly gore: GoreEffects;
  private speed: AnimationSpeed = 'full';
  /** Qualidade adaptativa: desce um degrau se o aparelho não aguenta 60 fps. */
  private readonly governor: QualityGovernor;
  private keyLight!: THREE.DirectionalLight;
  private pendingFinisher: { plan: DuelPlan; at: number } | null = null;
  /** Tremor da câmera (decai sozinho). */
  private shake = 0;
  private readonly shakeOffset = new THREE.Vector3();
  private lastTime = 0;
  private readonly projectileGeometry = new THREE.SphereGeometry(0.09, 20, 14);
  private readonly projectileMaterial = new THREE.MeshBasicMaterial({ color: 0xff8a2a });
  private celebrating: { square: string; until: number } | null = null;
  private flight: CameraFlight | null = null;
  private clickHandler: ((square: string) => void) | null = null;
  private pointerDown: { x: number; y: number } | null = null;
  private highlights: SceneHighlights = { selected: null, targets: new Set(), lastMove: null, check: null };

  constructor(private readonly canvas: HTMLCanvasElement) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    this.governor = new QualityGovernor(
      initialQuality({
        pixelRatio: window.devicePixelRatio,
        cores: navigator.hardwareConcurrency,
        mobile: window.matchMedia?.('(pointer: coarse)').matches ?? false,
      }),
    );
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, QUALITY[this.governor.level].pixelRatio));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.05;
    this.anisotropy = Math.min(8, this.renderer.capabilities.getMaxAnisotropy());

    this.scene.background = new THREE.Color(COLORS.background);
    // Reflexos suaves de um "estúdio" nas peças envernizadas.
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    const room = new RoomEnvironment();
    this.environment = pmrem.fromScene(room, 0.04);
    room.dispose();
    pmrem.dispose();
    this.scene.environment = this.environment.texture;
    this.scene.environmentIntensity = 0.45;

    // Buxo claro e ébano, os dois com verniz (clearcoat). Detalhes: ouro (brancas) e rubi (pretas).
    const eye = new THREE.MeshPhysicalMaterial({ color: 0xffffff, roughness: 0.15, clearcoat: 1 });
    const mouth = new THREE.MeshStandardMaterial({ color: 0x8e2234, roughness: 0.4 });
    const cheek = new THREE.MeshStandardMaterial({ color: 0xf08a9a, roughness: 0.6, transparent: true, opacity: 0.8 });
    const inside = new THREE.MeshStandardMaterial({ color: 0x3a0d14, roughness: 0.8, side: THREE.DoubleSide });
    const steel = new THREE.MeshPhysicalMaterial({ color: 0xcfd3da, metalness: 1, roughness: 0.22, clearcoat: 0.4 });
    const wood = new THREE.MeshStandardMaterial({ color: 0x5b3a22, roughness: 0.65 });
    // Pupilas que brilham: âmbar nas brancas, vermelho-sangue nas pretas.
    const glowingPupil = (color: number) =>
      new THREE.MeshStandardMaterial({ color: 0x120404, emissive: color, emissiveIntensity: 1.6, roughness: 0.2 });
    this.materials = {
      white: {
        body: new THREE.MeshPhysicalMaterial({
          color: COLORS.white,
          roughness: 0.32,
          clearcoat: 0.7,
          clearcoatRoughness: 0.18,
          sheen: 0.3,
          sheenColor: new THREE.Color(0xfff3d6),
        }),
        accent: new THREE.MeshPhysicalMaterial({ color: 0xd9a93f, metalness: 1, roughness: 0.28, clearcoat: 0.5 }),
        hair: new THREE.MeshStandardMaterial({ color: 0x7a4a26, roughness: 0.7 }),
        eye,
        pupil: glowingPupil(0xff7a00),
        mouth,
        cheek,
        inside,
        steel,
        wood,
        glow: new THREE.MeshStandardMaterial({ color: 0x9ff3ff, emissive: 0x38d9ff, emissiveIntensity: 2.2 }),
      },
      black: {
        body: new THREE.MeshPhysicalMaterial({
          color: COLORS.black,
          roughness: 0.26,
          clearcoat: 1,
          clearcoatRoughness: 0.06,
        }),
        accent: new THREE.MeshPhysicalMaterial({ color: 0xb3263a, metalness: 0.6, roughness: 0.25, clearcoat: 1 }),
        hair: new THREE.MeshStandardMaterial({ color: 0xc9c9d2, roughness: 0.6 }),
        eye,
        pupil: glowingPupil(0xff1a1a),
        mouth: new THREE.MeshStandardMaterial({ color: 0xd8475a, roughness: 0.4 }),
        cheek,
        inside,
        steel,
        wood,
        glow: new THREE.MeshStandardMaterial({ color: 0xd9a0ff, emissive: 0xa020ff, emissiveIntensity: 2.2 }),
      },
    };

    this.addLights();
    this.addTable();
    this.addBoard();
    this.scene.add(this.markers);
    this.gore = new GoreEffects(this.scene, SQUARE_TOP);
    this.gore.particleScale = QUALITY[this.governor.level].particles;

    this.controls = new OrbitControls(this.camera, canvas);
    this.controls.enablePan = false;
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.08;
    this.controls.rotateSpeed = 0.7;
    this.controls.minDistance = 7;
    this.controls.maxDistance = 22;
    this.controls.minPolarAngle = 0.12;
    this.controls.maxPolarAngle = Math.PI / 2.25;
    this.controls.target.set(0, 0, 0);
    // Se a pessoa começar a girar, a animação da câmera para na hora.
    this.controls.addEventListener('start', this.cancelFlight);

    // Entrada: a câmera começa de lado e mais alta e desliza até a posição de jogo.
    this.camera.position.set(9, 13, 11);
    this.camera.lookAt(0, 0, 0);
    this.setOrientation('white');

    canvas.addEventListener('pointerdown', this.onPointerDown);
    canvas.addEventListener('pointerup', this.onPointerUp);

    this.resizeObserver = new ResizeObserver(() => this.resize());
    this.resizeObserver.observe(canvas.parentElement ?? canvas);
    this.resize();

    this.renderer.setAnimationLoop((time) => this.tick(time));
  }

  setPosition(pieces: readonly (Piece | null)[], move: { from: string; to: string } | null, duel: DuelPlan | null = null): void {
    // O tabuleiro nunca fica para trás: o que ainda estava sendo encenado termina na hora.
    this.skipAnimations();
    this.setMood(null);
    const previous = new Map(this.pieces);
    this.pieces.clear();
    const now = performance.now();

    // Captura com duelo: o atacante vai até o alvo, golpeia e ocupa a casa.
    const dueling = !!move && !!duel && this.startDuel(previous, pieces, move, duel, now);

    // Lance comum: a peça que se moveu reaproveita a malha da casa de origem e anda até o destino.
    if (move && !dueling) {
      const toIndex = squareIndexOf(move.to);
      const mover = previous.get(move.from);
      const target = pieces[toIndex];
      if (mover && target && mover.userData['key'] === pieceKey(target)) {
        previous.delete(move.from);
        const captured = previous.get(move.to);
        if (captured) {
          // A peça capturada leva um susto, tomba e é empurrada para fora.
          previous.delete(move.to);
          const push = captured.position.clone().sub(mover.position).setY(0).normalize();
          this.beginDeath(captured, now, DYING_MS, push, 'knockout');
        }
        // Walk: cada personagem anda do seu jeito até a casa de destino.
        const type = (mover.userData['rig'] as PieceRig).type;
        const distance = squareDistance(move.from, move.to);
        const duration = walkDuration(type, distance, this.speed);
        // Quem jogou comemora um pouco depois de chegar.
        this.celebrating = { square: move.to, until: now + duration + 1400 };
        mover.userData['square'] = move.to;
        this.pieces.set(move.to, mover);
        const { x, z } = squareToWorld(move.to);
        this.moving.push({ mesh: mover, type, from: mover.position.clone(), to: new THREE.Vector3(x, SQUARE_TOP, z), start: now, duration, distance });
      }
    }

    for (let index = 0; index < 64; index++) {
      const piece = pieces[index];
      const name = squareName(index);
      if (!piece || this.pieces.has(name)) continue;

      const existing = previous.get(name);
      if (existing && existing.userData['key'] === pieceKey(piece)) {
        previous.delete(name);
        this.pieces.set(name, existing);
        continue;
      }

      const mesh = this.createPiece(piece);
      const { x, z } = squareToWorld(name);
      mesh.position.set(x, SQUARE_TOP, z);
      mesh.userData['square'] = name;
      this.scene.add(mesh);
      this.pieces.set(name, mesh);
    }

    for (const leftover of previous.values()) this.scene.remove(leftover);
  }

  skipAnimations(): void {
    const pending = this.pendingFinisher;
    this.pendingFinisher = null;
    if (pending) {
      // Pular o mate: vai direto para o fim (rei executado, vencedores orgulhosos).
      const king = this.pieces.get(pending.plan.victimSquare);
      const mater = this.pieces.get(pending.plan.from);
      if (king && mater) {
        this.pieces.delete(pending.plan.victimSquare);
        this.scene.remove(king);
        this.setMood(colorOf(mater), 'proud', 'sad');
      }
    }
    for (const move of this.moving) move.mesh.position.copy(move.to);
    this.moving = [];
    for (const dead of this.dying) this.removeDead(dead);
    this.dying = [];
    for (const duel of this.duels) this.endDuel(duel);
    this.duels = [];
  }

  /** Começa o duelo de uma captura. Falso se a cena não bate com o lance (aí só anda). */
  private startDuel(
    previous: Map<string, THREE.Object3D>,
    pieces: readonly (Piece | null)[],
    move: { from: string; to: string },
    plan: DuelPlan,
    now: number,
  ): boolean {
    const attacker = previous.get(move.from);
    const target = pieces[squareIndexOf(move.to)];
    const victim = previous.get(plan.victimSquare) ?? null;
    if (!attacker || !target || attacker.userData['key'] !== pieceKey(target)) return false;

    previous.delete(move.from);
    if (victim) previous.delete(plan.victimSquare);
    attacker.userData['square'] = move.to;
    this.pieces.set(move.to, attacker);
    this.launchDuel(plan, attacker, victim, now);
    return true;
  }

  /** Põe o duelo para rodar: calcula onde o atacante para e marca as expressões. */
  private launchDuel(plan: DuelPlan, attacker: THREE.Object3D, victim: THREE.Object3D | null, now: number): void {
    const origin = attacker.position.clone().setY(SQUARE_TOP);
    const victimHome = victim ? victim.position.clone().setY(SQUARE_TOP) : vectorAt(plan.victimSquare);
    const toVictim = victimHome.clone().sub(origin);
    const length = toVictim.length();
    // Para a `strikeDistance` casas antes do alvo, na linha entre os dois.
    const strikeSpot = length > 0 ? origin.clone().addScaledVector(toVictim, Math.max(0, length - plan.strikeDistance) / length) : origin.clone();
    (attacker.userData['rig'] as PieceRig).override = 'fierce';
    if (victim) (victim.userData['rig'] as PieceRig).override = 'panic';

    this.duels.push({ plan, attacker, victim, body: victim, nextBurst: 0, nextImpact: 0, start: now, origin, strikeSpot, target: vectorAt(plan.to), victimHome, projectile: null });
    if (!plan.finisher) this.celebrating = { square: plan.to, until: now + plan.totalMs + 1400 };
  }

  setAnimationSpeed(speed: AnimationSpeed): void {
    this.speed = speed;
  }

  playFinisher(plan: DuelPlan, delayMs: number): void {
    this.pendingFinisher = { plan, at: performance.now() + delayMs };
  }

  /** Começa a execução do rei (quando o lance do mate terminou de ser encenado). */
  private startFinisher(plan: DuelPlan, now: number): void {
    const attacker = this.pieces.get(plan.from);
    const king = this.pieces.get(plan.victimSquare);
    if (!attacker || !king) return;
    this.pieces.delete(plan.victimSquare);
    this.setMood(colorOf(attacker), 'happy', 'scared');
    this.launchDuel(plan, attacker, king, now);
  }

  /** Vencedores e perdedores reagem juntos (null = cada um volta às regras de sempre). */
  private setMood(winner: Color | null, winners: Expression | null = null, losers: Expression | null = null): void {
    for (const mesh of this.pieces.values()) {
      (mesh.userData['rig'] as PieceRig).override = winner === null ? null : colorOf(mesh) === winner ? winners : losers;
    }
  }

  private endDuel(duel: ActiveDuel): void {
    duel.attacker.position.copy(duel.target);
    (duel.attacker.userData['rig'] as PieceRig).override = null;
    if (duel.plan.finisher) this.setMood(colorOf(duel.attacker), 'proud', 'sad');
    if (duel.victim) this.scene.remove(duel.victim);
    if (duel.projectile) this.scene.remove(duel.projectile);
    duel.victim = null;
    duel.projectile = null;
  }

  /** Anima os duelos e devolve a pose de cada atacante (o laço das peças aplica). */
  private updateDuels(time: number): Map<THREE.Object3D, DuelPose> {
    const poses = new Map<THREE.Object3D, DuelPose>();
    this.duels = this.duels.filter((duel) => {
      const { plan, attacker } = duel;
      const elapsed = time - duel.start;
      const frame = attackFrame(plan, elapsed);
      if (frame.phase === 'done') {
        this.endDuel(duel);
        return false;
      }

      const victimAt = duel.victim?.position ?? duel.victimHome;
      let walk: WalkFrame | null = null;
      let facing = Math.atan2(victimAt.x - attacker.position.x, victimAt.z - attacker.position.z);
      if (frame.phase === 'approach') {
        walk = walkMotion(plan.attacker, frame.walk, duel.origin.distanceTo(duel.strikeSpot));
        attacker.position.lerpVectors(duel.origin, duel.strikeSpot, walk.progress);
        attacker.position.y = SQUARE_TOP + walk.lift;
        facing = Math.atan2(duel.strikeSpot.x - duel.origin.x, duel.strikeSpot.z - duel.origin.z);
      } else if (frame.phase === 'advance') {
        walk = walkMotion(plan.attacker, frame.walk, duel.strikeSpot.distanceTo(duel.target));
        attacker.position.lerpVectors(duel.strikeSpot, duel.target, walk.progress);
        attacker.position.y = SQUARE_TOP + walk.lift;
        if (duel.strikeSpot.distanceTo(duel.target) > 0.01) {
          facing = Math.atan2(duel.target.x - duel.strikeSpot.x, duel.target.z - duel.strikeSpot.z);
        }
      } else {
        // Estocada/investida: o corpo avança na direção do alvo.
        const direction = duel.victimHome.clone().sub(duel.strikeSpot).setY(0);
        if (direction.lengthSq() > 0) direction.normalize();
        attacker.position.copy(duel.strikeSpot).addScaledVector(direction, frame.lunge);
        attacker.position.y = SQUARE_TOP + frame.lift;
      }
      poses.set(attacker, { frame, walk, facing });

      this.updateProjectile(duel, frame);
      this.updateVictim(duel, time, elapsed);
      this.emitBursts(duel, elapsed);
      while (duel.nextImpact < plan.impacts.length && plan.impacts[duel.nextImpact] <= elapsed) {
        duel.nextImpact++;
        const heavy = plan.style === 'smash' || plan.style === 'cleave' || plan.style === 'charge';
        this.shake = Math.max(this.shake, plan.finisher ? 0.16 : heavy ? 0.06 : 0.025);
      }
      return true;
    });
    return poses;
  }

  /** Solta os jatos de partículas (sangue, faíscas…) que já chegaram na hora. */
  private emitBursts(duel: ActiveDuel, elapsed: number): void {
    const { bursts } = duel.plan;
    while (duel.nextBurst < bursts.length && bursts[duel.nextBurst].at <= elapsed) {
      const burst = bursts[duel.nextBurst++];
      const body = duel.body;
      const at = (body?.position ?? duel.victimHome).clone();
      const away = duel.victimHome.clone().sub(duel.strikeSpot).setY(0);
      if (away.lengthSq() === 0) away.set(0, 0, 1);
      away.normalize();
      if (burst.origin === 'ground') at.y = SQUARE_TOP + 0.03;
      else if (burst.origin === 'cut') {
        const dead = this.dying.find((d) => d.mesh === body);
        at.y = SQUARE_TOP + (dead?.cutY ?? 0.5) * PIECE_SCALE * (body?.scale.y ?? 1);
      } else at.y = SQUARE_TOP + 0.45 * PIECE_SCALE;
      this.gore.emit(burst, at, away);
    }
  }

  /** Começa a morte do alvo: prepara o corte (desmembramento) ou a carbonização. */
  private beginDeath(mesh: THREE.Object3D, time: number, duration: number, push: THREE.Vector3, style: DeathStyle): void {
    const rig = mesh.userData['rig'] as PieceRig;
    rig.override = null;
    const cutY = cutHeight(rig.type, style);
    const severed = cutY !== null ? this.gore.sever(rig.body, rig.type, cutY) : null;
    const charred = style === 'burned' ? this.gore.charrable(mesh) : null;
    this.dying.push({ mesh, start: time, duration, push, home: mesh.position.clone().setY(SQUARE_TOP), style, severed, cutY: cutY ?? 0, charred });
  }

  private removeDead(dead: DyingPiece): void {
    this.scene.remove(dead.mesh);
    dead.charred?.forEach((material) => material.dispose());
  }

  /** Bola de fogo do feiticeiro: sai do alto do cajado e cai no alvo num arco. */
  private updateProjectile(duel: ActiveDuel, frame: AttackFrame): void {
    if (frame.projectile === null) {
      if (duel.projectile) this.scene.remove(duel.projectile);
      duel.projectile = null;
      return;
    }
    if (!duel.projectile) {
      duel.projectile = new THREE.Mesh(this.projectileGeometry, this.projectileMaterial);
      this.scene.add(duel.projectile);
    }
    const from = duel.attacker.position.clone().setY(SQUARE_TOP + 0.95);
    const to = duel.victimHome.clone().setY(SQUARE_TOP + 0.45);
    duel.projectile.position.lerpVectors(from, to, frame.projectile);
    duel.projectile.position.y += Math.sin(Math.PI * frame.projectile) * 0.35;
    duel.projectile.scale.setScalar(0.7 + 0.5 * frame.projectile);
  }

  /** O alvo encara o atacante, recua a cada golpe e, no último, morre. */
  private updateVictim(duel: ActiveDuel, time: number, elapsed: number): void {
    const victim = duel.victim;
    if (!victim) return;
    const state = victimFrame(duel.plan, elapsed);
    const rig = victim.userData['rig'] as PieceRig;
    const away = duel.victimHome.clone().sub(duel.strikeSpot).setY(0);
    if (away.lengthSq() > 0) away.normalize();

    if (state.phase === 'dying' || state.phase === 'gone') {
      // Daqui em diante a morte segue sozinha (e continua mesmo se o duelo for encerrado).
      duel.victim = null;
      rig.override = null;
      this.beginDeath(victim, time, duel.plan.deathMs, away, duel.plan.death);
      return;
    }

    const yaw = Math.atan2(duel.attacker.position.x - victim.position.x, duel.attacker.position.z - victim.position.z) + rig.yawOffset;
    victim.rotation.y += shortestAngle(victim.rotation.y, yaw) * 0.25;
    rig.pose = { ...blendPose(rig.pose, POSES.panic, 0.2), mouth: 'open', hopMs: POSES.panic.hopMs };
    this.applyPose(rig, time, { x: 0, y: 0.2 }, false);
    victim.position.copy(duel.victimHome).addScaledVector(away, state.flinch);
    rig.body.rotation.x -= state.flinch * 2.2;
  }

  setHighlights(highlights: SceneHighlights): void {
    this.highlights = highlights;
    for (const [name, mesh] of this.squares) {
      mesh.material.color.setHex(this.squareColor(name));
    }

    this.markers.clear();
    for (const square of highlights.targets) {
      const { x, z } = squareToWorld(square);
      const capture = this.pieces.has(square);
      const marker = new THREE.Mesh(capture ? this.ringGeometry : this.dotGeometry, this.markerMaterial);
      marker.rotation.x = -Math.PI / 2;
      marker.position.set(x, SQUARE_TOP + 0.004, z);
      marker.renderOrder = 1;
      marker.userData['square'] = square;
      this.markers.add(marker);
    }
  }

  setOrientation(orientation: Color): void {
    const { x, y, z } = cameraPosition(orientation);
    // Virar o tabuleiro passa por cima dele (visão de cima no meio do caminho).
    this.flight = { from: this.camera.position.clone(), to: new THREE.Vector3(x, y, z), start: performance.now() };
  }

  onSquareClick(handler: (square: string) => void): void {
    this.clickHandler = handler;
  }

  dispose(): void {
    this.renderer.setAnimationLoop(null);
    this.resizeObserver.disconnect();
    this.canvas.removeEventListener('pointerdown', this.onPointerDown);
    this.canvas.removeEventListener('pointerup', this.onPointerUp);
    this.controls.removeEventListener('start', this.cancelFlight);
    this.controls.dispose();
    for (const kit of this.kits.values()) kitGeometries(kit).forEach((g) => g.dispose());
    [this.dotGeometry, this.ringGeometry, this.projectileGeometry].forEach((g) => g.dispose());
    [this.markerMaterial, this.projectileMaterial].forEach((m) => m.dispose());
    for (const set of Object.values(this.materials)) Object.values(set).forEach((m) => m.dispose());
    this.scene.traverse((object) => {
      if (object instanceof THREE.Mesh) {
        object.geometry.dispose();
        const material = object.material as THREE.Material | THREE.Material[];
        (Array.isArray(material) ? material : [material]).forEach((m) => m.dispose());
      }
    });
    this.gore.dispose();
    this.textures.forEach((t) => t.dispose());
    this.environment.dispose();
    this.renderer.dispose();
  }

  // ---------- montagem da cena ----------

  private addLights(): void {
    this.scene.add(new THREE.HemisphereLight(0xfff1dd, 0x1a1720, 0.35));

    // Luz principal quente, de cima e de lado, com sombras macias.
    const key = new THREE.DirectionalLight(0xfff0dc, 2.6);
    key.position.set(5, 12, 7);
    key.castShadow = true;
    key.shadow.mapSize.setScalar(QUALITY[this.governor.level].shadowMapSize);
    this.keyLight = key;
    const range = 7.5;
    key.shadow.camera.left = -range;
    key.shadow.camera.right = range;
    key.shadow.camera.top = range;
    key.shadow.camera.bottom = -range;
    key.shadow.camera.near = 2;
    key.shadow.camera.far = 35;
    key.shadow.bias = -0.0004;
    key.shadow.normalBias = 0.02;
    this.scene.add(key);

    // Contraluz fria: contorna as peças pretas e separa o tabuleiro do fundo.
    const rim = new THREE.DirectionalLight(0xa9c1ff, 1.1);
    rim.position.set(-7, 6, -9);
    this.scene.add(rim);

    const fill = new THREE.DirectionalLight(0xffe2c4, 0.35);
    fill.position.set(-8, 4, 6);
    this.scene.add(fill);
  }

  /** Mesa escura sob o tabuleiro, que se apaga em direção às bordas (sem "chão infinito"). */
  private addTable(): void {
    const size = 512;
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = size;
    const ctx = canvas.getContext('2d')!;
    const gradient = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
    gradient.addColorStop(0, '#3a2f29');
    gradient.addColorStop(0.35, '#241e1b');
    gradient.addColorStop(1, '#0e0d11');
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, size, size);
    const texture = this.track(new THREE.CanvasTexture(canvas));
    texture.colorSpace = THREE.SRGBColorSpace;

    const table = new THREE.Mesh(
      new THREE.CircleGeometry(40, 64),
      new THREE.MeshStandardMaterial({ map: texture, roughness: 0.95 }),
    );
    table.rotation.x = -Math.PI / 2;
    table.position.y = -0.42;
    table.receiveShadow = true;
    this.scene.add(table);
  }

  private addBoard(): void {
    // Moldura de nogueira com cantos arredondados e borda chanfrada.
    const half = FRAME_SIZE / 2;
    const radius = 0.22;
    const shape = new THREE.Shape();
    shape.moveTo(-half + radius, -half);
    shape.lineTo(half - radius, -half);
    shape.quadraticCurveTo(half, -half, half, -half + radius);
    shape.lineTo(half, half - radius);
    shape.quadraticCurveTo(half, half, half - radius, half);
    shape.lineTo(-half + radius, half);
    shape.quadraticCurveTo(-half, half, -half, half - radius);
    shape.lineTo(-half, -half + radius);
    shape.quadraticCurveTo(-half, -half, -half + radius, -half);

    const depth = 0.3;
    const bevel = 0.05;
    const frameGeometry = new THREE.ExtrudeGeometry(shape, {
      depth,
      bevelEnabled: true,
      bevelThickness: bevel,
      bevelSize: bevel,
      bevelSegments: 4,
      curveSegments: 8,
    });
    frameGeometry.rotateX(-Math.PI / 2);
    frameGeometry.translate(0, -(depth + bevel), 0);

    // As tampas usam a posição (x, y) do contorno como UV: ajusta para 0..1 na textura.
    const top = this.coordinatesTexture();
    top.repeat.set(1 / FRAME_SIZE, 1 / FRAME_SIZE);
    top.offset.set(0.5, 0.5);
    const sideGrain = this.woodTexture(7, 0.55);
    sideGrain.wrapS = sideGrain.wrapT = THREE.RepeatWrapping;
    sideGrain.repeat.set(0.25, 4);

    const frame = new THREE.Mesh(frameGeometry, [
      new THREE.MeshStandardMaterial({ map: top, roughness: 0.42 }),
      new THREE.MeshStandardMaterial({ map: sideGrain, color: COLORS.frame, roughness: 0.45 }),
    ]);
    frame.receiveShadow = true;
    frame.castShadow = true;
    this.scene.add(frame);

    // Casas: madeira de verdade (veios), com variações para não parecer repetida. As quatro
    // variações ficam num atlas só (uma imagem enviada à placa de vídeo).
    const grains = this.woodAtlas([1, 2, 3, 4], 0.9);
    const geometry = new THREE.BoxGeometry(1, 0.1, 1);
    for (let index = 0; index < 64; index++) {
      const name = squareName(index);
      const { x, z } = squareToWorld(name);
      const material = new THREE.MeshStandardMaterial({ map: grains[(index * 5 + (index >> 3)) % grains.length], roughness: 0.38 });
      const square = new THREE.Mesh(geometry, material);
      square.position.set(x, 0, z);
      // Casas escuras com veio cruzado, como num tabuleiro marchetado.
      if ((index + (index >> 3)) % 2 === 0) square.rotation.y = Math.PI / 2;
      square.receiveShadow = true;
      square.userData['square'] = name;
      material.color.setHex(this.squareColor(name));
      this.squares.set(name, square);
      this.scene.add(square);
    }
  }

  /** Textura de veios de madeira em tons claros; a cor final vem do material (multiplica). */
  private woodTexture(seed: number, floor: number): THREE.CanvasTexture {
    const size = 256;
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = size;
    drawWood(canvas.getContext('2d')!, 0, 0, size, seed, floor);
    const texture = this.track(new THREE.CanvasTexture(canvas));
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.anisotropy = this.anisotropy;
    return texture;
  }

  /**
   * Várias madeiras num atlas: uma imagem só; cada textura devolvida é um "recorte" (offset e
   * repeat) que compartilha a mesma imagem na placa de vídeo.
   */
  private woodAtlas(seeds: number[], floor: number): THREE.Texture[] {
    const cell = 256;
    const { cols, rows, cells } = atlasLayout(seeds.length);
    const canvas = document.createElement('canvas');
    canvas.width = cols * cell;
    canvas.height = rows * cell;
    const ctx = canvas.getContext('2d')!;
    seeds.forEach((seed, i) => drawWood(ctx, (i % cols) * cell, Math.floor(i / cols) * cell, cell, seed, floor));
    const atlas = this.track(new THREE.CanvasTexture(canvas));
    atlas.colorSpace = THREE.SRGBColorSpace;
    atlas.anisotropy = this.anisotropy;
    return cells.map((c) => {
      const view = this.track(atlas.clone());
      view.offset.set(c.offsetX, c.offsetY);
      view.repeat.set(c.repeatX, c.repeatY);
      return view;
    });
  }

  /** Tampo da moldura: nogueira, filete dourado em volta das casas e coordenadas a–h / 1–8. */
  private coordinatesTexture(): THREE.CanvasTexture {
    // 2048 no degrau alto; 1024 em celular/aparelho modesto (4× menos memória de vídeo).
    const size = frameTextureSize(this.governor.level);
    const px = size / 2048;
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = size;
    const ctx = canvas.getContext('2d')!;
    const unit = size / FRAME_SIZE;

    ctx.fillStyle = '#3b2416';
    ctx.fillRect(0, 0, size, size);
    // Veios da moldura.
    const random = seededRandom(42);
    for (let i = 0; i < 900; i++) {
      const y = random() * size;
      ctx.strokeStyle = `rgba(${random() < 0.5 ? '15,8,4' : '90,58,36'},${0.08 + random() * 0.14})`;
      ctx.lineWidth = (1 + random() * 3) * px;
      ctx.beginPath();
      ctx.moveTo(0, y);
      for (let x = 0; x <= size; x += 128 * px) ctx.lineTo(x, y + Math.sin(x * 0.004 / px + i) * 6 * px);
      ctx.stroke();
    }

    // Filete dourado em volta da área de jogo.
    const inner = FRAME_BORDER * unit;
    ctx.strokeStyle = '#c9a35b';
    ctx.lineWidth = 0.035 * unit;
    const gap = 0.09 * unit;
    ctx.strokeRect(inner - gap, inner - gap, 8 * unit + 2 * gap, 8 * unit + 2 * gap);

    ctx.fillStyle = '#d9b874';
    ctx.font = `600 ${Math.round(0.34 * unit)}px Georgia, 'Times New Roman', serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const edge = (FRAME_BORDER / 2) * unit;
    for (let i = 0; i < 8; i++) {
      const center = inner + (i + 0.5) * unit;
      const file = String.fromCharCode(97 + i);
      const rank = String(8 - i);
      ctx.fillText(file, center, size - edge);
      ctx.fillText(rank, edge, center);
      // Do lado das pretas, as letras ficam viradas para elas.
      drawRotated(ctx, file, center, edge, Math.PI);
      drawRotated(ctx, rank, size - edge, center, Math.PI);
    }

    const texture = this.track(new THREE.CanvasTexture(canvas));
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.anisotropy = this.anisotropy;
    return texture;
  }

  private createPiece(piece: Piece): THREE.Object3D {
    const kit = this.kit(piece.type);
    const materials = this.materials[piece.color];
    const mesh = (geometry: THREE.BufferGeometry, key: MaterialKey) => {
      const m = new THREE.Mesh(geometry, materials[key]);
      m.castShadow = key === 'body' || key === 'accent' || key === 'hair';
      m.receiveShadow = key === 'body';
      return m;
    };

    // Grupo de fora: posição e para onde olha. Grupo de dentro (corpo): pula, treme e inclina.
    const group = new THREE.Group();
    const body = new THREE.Group();
    body.scale.setScalar(PIECE_SCALE);
    group.add(body);
    kit.parts.forEach((part, i) => {
      const m = mesh(part.geometry, part.material);
      // O torno (corpo principal) é dividido no desmembramento.
      if (i === 0) m.userData['lathe'] = true;
      body.add(m);
    });

    const eyes = kit.face.eyes.map((eye, i) => {
      const m = mesh(kit.eye[i], 'eye');
      m.position.set(...eye.position);
      body.add(m);
      return m;
    });
    const pupils = kit.face.eyes.map((_, i) => {
      const m = mesh(kit.pupil[i], 'pupil');
      body.add(m);
      return m;
    });
    const brows = kit.face.brows.map((_, i) => {
      const m = mesh(kit.brow[i], 'hair');
      body.add(m);
      return m;
    });
    // Pálpebras da cor do corpo: deixam o olhar apertado e malvado.
    const lids = kit.face.eyes.map((eye, i) => {
      const geometry = kit.lid[i];
      if (!geometry) return null;
      const m = mesh(geometry, 'body');
      m.castShadow = false;
      m.position.set(...eye.position);
      m.rotation.order = 'ZYX';
      body.add(m);
      return m;
    });

    // Arma na mão, girando em volta do punho.
    const weapon = new THREE.Group();
    weapon.position.set(...kit.weapon.hand);
    for (const part of kit.weaponParts) weapon.add(mesh(part.geometry, part.material));
    body.add(weapon);

    const mouths: Partial<Record<MouthShape, THREE.Object3D>> = {};
    if (kit.mouth && kit.face.mouth) {
      for (const [shape, parts] of Object.entries(kit.mouth) as [MouthShape, PiecePart[]][]) {
        const holder = new THREE.Group();
        holder.position.set(...kit.face.mouth.position);
        for (const part of parts) holder.add(mesh(part.geometry, part.material));
        holder.visible = shape === 'evil';
        body.add(holder);
        mouths[shape] = holder;
      }
    }

    const rig: PieceRig = {
      type: piece.type,
      body,
      face: kit.face,
      eyes,
      pupils,
      brows,
      lids,
      mouths,
      weapon,
      swingAxis: kit.weapon.swingAxis,
      pose: { ...POSES.neutral },
      expression: 'neutral',
      override: null,
      seed: Math.random() * 1000,
      blinkPeriod: 2800 + Math.random() * 3200,
      // Cavalos de perfil, olhando para lados opostos (brancas para a esquerda, pretas para a direita).
      yawOffset: piece.type === 'knight' && piece.color === 'black' ? Math.PI : 0,
    };
    group.userData['key'] = pieceKey(piece);
    group.userData['rig'] = rig;
    this.applyPose(rig, 0, { x: 0, y: 0 }, false);
    return group;
  }

  private kit(type: PieceType): PieceKit {
    const cached = this.kits.get(type);
    if (cached) return cached;

    const points = pieceProfile(type).map(([r, y]) => new THREE.Vector2(r, y));
    const parts: PiecePart[] = [{ geometry: new THREE.LatheGeometry(points, 64), material: 'body' }];

    if (type === 'rook') {
      // Ameias: seis dentes em volta do topo.
      for (let i = 0; i < 6; i++) {
        const angle = (i / 6) * Math.PI * 2;
        const merlon = new THREE.BoxGeometry(0.07, 0.08, 0.1);
        merlon.rotateY(-angle);
        merlon.translate(Math.cos(angle) * 0.225, 0.84, Math.sin(angle) * 0.225);
        parts.push({ geometry: merlon, material: 'body' });
      }
    }
    if (type === 'knight') parts.push({ geometry: knightHead(), material: 'body' });

    const { accessories, face, weapon } = character(type);
    for (const part of accessories) parts.push({ geometry: partGeometry(part), material: part.material });

    const kit: PieceKit = {
      parts,
      face,
      eye: face.eyes.map((eye) => new THREE.SphereGeometry(eye.size, 24, 16).scale(1, 1.1, 0.75)),
      pupil: face.eyes.map((eye) => new THREE.SphereGeometry(eye.size * 0.55, 16, 12)),
      brow: face.brows.map((brow) => new THREE.BoxGeometry(brow.width, 0.026, 0.026)),
      lid: face.eyes.map((eye) =>
        eye.normal[2] === 1
          ? new THREE.SphereGeometry(eye.size * 1.12, 24, 10, 0, Math.PI * 2, 0, Math.PI / 2).scale(1, 1.1, 0.82)
          : null,
      ),
      mouth: face.mouth ? mouthGeometries(face.mouth.width) : null,
      weapon,
      weaponParts: weapon.parts.map((part) => ({ geometry: partGeometry(part), material: part.material })),
    };
    this.kits.set(type, kit);
    return kit;
  }

  /** Aplica a pose do rosto e do corpo (olhos, pupilas, sobrancelhas, boca, pulo, tremedeira). */
  private applyPose(rig: PieceRig, time: number, gaze: { x: number; y: number }, moving: boolean): void {
    const { pose, face } = rig;
    const closed = (time + rig.seed * 10) % rig.blinkPeriod < 110;
    const blink = closed ? 0.1 : 1;

    face.eyes.forEach((eye, i) => {
      rig.eyes[i].scale.set(pose.eyeScale, pose.eyeScale * blink, pose.eyeScale);
      const depth = eye.size * 0.5 * pose.eyeScale;
      const [nx, ny, nz] = eye.normal;
      rig.pupils[i].position.set(
        eye.position[0] + nx * depth + gaze.x * eye.size * 0.38 * Math.sign(nz || 1),
        eye.position[1] + ny * depth + gaze.y * eye.size * 0.32 - eye.size * 0.04,
        eye.position[2] + nz * depth,
      );
      const pupil = pose.pupilScale * Math.sqrt(pose.eyeScale);
      rig.pupils[i].scale.set(pupil, pupil * blink, pupil);
    });

    face.eyes.forEach((eye, i) => {
      const lid = rig.lids[i];
      if (!lid) return;
      const side = Math.sign(eye.position[0]) || 1;
      // Fecha girando para frente; no piscar, cobre o olho todo.
      const amount = closed ? 1 : Math.min(0.62, Math.max(0, pose.lid));
      lid.rotation.x = -(1 - 2 * amount) * (Math.PI / 2);
      lid.rotation.z = side * pose.lidTilt;
      lid.scale.setScalar(pose.eyeScale);
    });

    const swing = Math.sin(time / 260 + rig.seed) * pose.weaponSwing;
    if (rig.swingAxis === 'x') {
      rig.weapon.rotation.set(pose.weaponRaise * 1.05 + swing, 0, -0.18);
    } else {
      rig.weapon.rotation.set(0, 0, -pose.weaponRaise * 0.35 + swing);
    }

    face.brows.forEach((brow, i) => {
      const m = rig.brows[i];
      m.position.set(brow.position[0], brow.position[1] + pose.browLift, brow.position[2]);
      m.rotation.z = -brow.side * (face.browTilt + pose.browTilt);
    });

    for (const [shape, holder] of Object.entries(rig.mouths) as [MouthShape, THREE.Object3D][]) {
      holder.visible = shape === pose.mouth;
      if (holder.visible) holder.scale.setScalar(pose.mouthScale);
    }

    // Idle: cada personagem respira e balança do seu jeito (parado na casa).
    const idle = idleMotion(rig.type, time, rig.seed);
    rig.body.scale.set(PIECE_SCALE, PIECE_SCALE * idle.stretch, PIECE_SCALE);
    rig.body.position.y = moving ? 0 : idle.lift + Math.abs(Math.sin((time / pose.hopMs) * Math.PI)) * pose.hop;
    rig.body.position.x = Math.sin(time / 23) * pose.shake * 0.6;
    rig.body.rotation.z = idle.sway + Math.sin(time / 31) * pose.shake * 1.6;
    rig.body.rotation.x = pose.lean + idle.lean;
  }

  private squareColor(name: string): number {
    const { selected, lastMove, check } = this.highlights ?? { selected: null, lastMove: null, check: null };
    if (name === check) return COLORS.check;
    if (name === selected) return COLORS.selected;
    if (lastMove && (lastMove.from === name || lastMove.to === name)) return COLORS.lastMove;
    const file = name.charCodeAt(0) - 97;
    const rank = Number(name[1]) - 1;
    return (file + rank) % 2 === 1 ? COLORS.light : COLORS.dark;
  }

  private track<T extends THREE.Texture>(texture: T): T {
    this.textures.push(texture);
    return texture;
  }

  // ---------- interação e animação ----------

  private readonly cancelFlight = (): void => {
    this.flight = null;
  };

  private readonly onPointerDown = (event: PointerEvent): void => {
    this.pointerDown = { x: event.clientX, y: event.clientY };
  };

  /** Só conta como clique se o ponteiro quase não andou (arrastar gira a câmera). */
  private readonly onPointerUp = (event: PointerEvent): void => {
    const start = this.pointerDown;
    this.pointerDown = null;
    if (!start || Math.hypot(event.clientX - start.x, event.clientY - start.y) > CLICK_TOLERANCE_PX) return;

    const rect = this.canvas.getBoundingClientRect();
    const pointer = new THREE.Vector2(
      ((event.clientX - rect.left) / rect.width) * 2 - 1,
      -((event.clientY - rect.top) / rect.height) * 2 + 1,
    );
    this.raycaster.setFromCamera(pointer, this.camera);
    const candidates = [...this.pieces.values(), ...this.markers.children, ...this.squares.values()];
    for (const hit of this.raycaster.intersectObjects(candidates, true)) {
      const square = findSquare(hit.object);
      if (square) {
        this.clickHandler?.(square);
        return;
      }
    }
  };

  private tick(time: number): void {
    const animating = new Map<THREE.Object3D, WalkFrame>();
    const heading = new Map<THREE.Object3D, number>();
    if (this.moving.length) {
      this.moving = this.moving.filter((move) => {
        const t = move.duration > 0 ? Math.min(1, (time - move.start) / move.duration) : 1;
        const frame = walkMotion(move.type, t, move.distance);
        move.mesh.position.lerpVectors(move.from, move.to, frame.progress);
        move.mesh.position.y = SQUARE_TOP + frame.lift;
        if (t < 1) {
          animating.set(move.mesh, frame);
          heading.set(move.mesh, Math.atan2(move.to.x - move.from.x, move.to.z - move.from.z));
        }
        return t < 1;
      });
    }

    const finisher = this.pendingFinisher;
    if (finisher && time >= finisher.at && !this.duels.length && !this.moving.length) {
      this.pendingFinisher = null;
      this.startFinisher(finisher.plan, time);
    }
    const duelPoses = this.updateDuels(time);

    if (this.celebrating && time > this.celebrating.until) this.celebrating = null;
    const threatened = new Set([...this.highlights.targets].filter((square) => this.pieces.has(square)));
    const context = {
      selected: this.highlights.selected,
      threatened,
      check: this.highlights.check,
      celebrating: this.celebrating?.square ?? null,
    };
    const selectedMesh = context.selected ? this.pieces.get(context.selected) : undefined;

    for (const [square, mesh] of this.pieces) {
      const rig = mesh.userData['rig'] as PieceRig;

      // Os personagens viram o rosto para quem está olhando o tabuleiro (andando, para onde vão).
      const duelPose = duelPoses.get(mesh);
      const walkingTo = duelPose?.facing ?? heading.get(mesh);
      const yaw =
        (walkingTo ?? Math.atan2(this.camera.position.x - mesh.position.x, this.camera.position.z - mesh.position.z)) +
        rig.yawOffset;
      mesh.rotation.y += shortestAngle(mesh.rotation.y, yaw) * (walkingTo === undefined ? 0.12 : duelPose ? 0.35 : 0.3);

      // Expressão: muda aos poucos (a boca troca na hora).
      const expression = rig.override ?? expressionFor(square, context);
      rig.expression = expression;
      const target = POSES[expression];
      rig.pose = { ...blendPose(rig.pose, target, 0.16), mouth: target.mouth, hopMs: target.hopMs };

      // Olhar: quem está ameaçado encara o atacante; o resto passeia com os olhos.
      let gaze = idleGaze(time, rig.seed);
      if (selectedMesh && selectedMesh !== mesh && (expression === 'scared' || expression === 'panic')) {
        gaze = lookAt(mesh, selectedMesh.position);
      } else if (expression !== 'neutral') {
        gaze = { x: 0, y: 0.1 };
      }
      this.applyPose(rig, time, gaze, animating.has(mesh) || !!duelPose);

      if (duelPose) {
        const { frame, walk } = duelPose;
        rig.body.scale.y = PIECE_SCALE * (walk?.stretch ?? frame.stretch);
        rig.body.rotation.x += walk?.lean ?? frame.lean;
        rig.body.rotation.z += walk?.sway ?? frame.sway;
        if (!walk) setWeapon(rig, frame.weapon);
        continue;
      }

      const walk = animating.get(mesh);
      if (walk) {
        rig.body.scale.y = PIECE_SCALE * walk.stretch;
        rig.body.rotation.x += walk.lean;
        rig.body.rotation.z += walk.sway;
        continue;
      }

      // A peça selecionada sobe um pouco; as outras voltam para a casa.
      const goal = SQUARE_TOP + (square === this.highlights.selected ? SELECTED_LIFT : 0);
      const dy = goal - mesh.position.y;
      mesh.position.y = Math.abs(dy) < 0.001 ? goal : mesh.position.y + dy * 0.25;
    }

    // Peças capturadas: morte violenta (empalado, esmagado, arremessado, queimado, cortado…).
    if (this.dying.length) {
      this.dying = this.dying.filter((dead) => {
        const t = dead.duration > 0 ? Math.min(1, (time - dead.start) / dead.duration) : 1;
        this.updateDeath(dead, time, t);
        if (t >= 1) this.removeDead(dead);
        return t < 1;
      });
    }
    const frameMs = this.lastTime ? time - this.lastTime : 0;
    this.gore.update(frameMs / 1000, time);
    this.lastTime = time;
    const change = this.governor.frame(frameMs);
    if (change) this.applyQuality(change);

    // Marcadores de destino "respiram" de leve.
    if (this.markers.children.length) {
      this.markerMaterial.opacity = 0.5 + Math.sin(time / 260) * 0.12;
    }

    if (this.flight) {
      const t = Math.min(1, (time - this.flight.start) / CAMERA_MS);
      this.camera.position.lerpVectors(this.flight.from, this.flight.to, easeInOutCubic(t));
      this.camera.lookAt(0, 0, 0);
      if (t >= 1) this.flight = null;
    }

    this.controls.update();
    // Tremor nos golpes: desloca a câmera só durante o desenho deste quadro.
    if (this.shake > 0.002) {
      this.shakeOffset.set((Math.random() - 0.5) * this.shake, (Math.random() - 0.5) * this.shake, (Math.random() - 0.5) * this.shake);
      this.camera.position.add(this.shakeOffset);
      this.renderer.render(this.scene, this.camera);
      this.camera.position.sub(this.shakeOffset);
      this.shake *= 0.88;
    } else {
      this.shake = 0;
      this.renderer.render(this.scene, this.camera);
    }
  }

  private updateDeath(dead: DyingPiece, time: number, t: number): void {
    const rig = dead.mesh.userData['rig'] as PieceRig;
    const frame = deathFrame(dead.style, t);
    const scared = t < 0.3;
    rig.pose = { ...blendPose(rig.pose, scared ? POSES.panic : POSES.sad, 0.25), mouth: scared ? 'open' : 'frown' };
    this.applyPose(rig, time, { x: 0, y: 0.4 }, false);
    if (dead.severed) {
      // O rosto foi junto com a cabeça: corrige o que a pose posiciona no espaço do corpo.
      for (const part of [...rig.pupils, ...rig.brows]) if (part.parent === dead.severed) part.position.y -= dead.cutY;
      dead.severed.position.set(0, dead.cutY + (frame.severed?.rise ?? 0) / PIECE_SCALE, -(frame.severed?.drift ?? 0) / PIECE_SCALE);
      dead.severed.rotation.x = -(frame.severed?.spin ?? 0);
    }

    dead.mesh.position.copy(dead.home).addScaledVector(dead.push, frame.knock);
    dead.mesh.position.y = SQUARE_TOP + frame.lift;
    rig.body.rotation.x = -frame.fall;
    rig.body.position.set(0, 0, 0);
    const spread = 1 + (1 - frame.squash) * 0.6;
    rig.body.scale.set(PIECE_SCALE * spread, PIECE_SCALE * frame.squash, PIECE_SCALE * spread);
    dead.mesh.scale.setScalar(Math.max(0.0001, frame.scale));
    if (dead.charred) this.gore.char(dead.charred, frame.char);
  }

  /** Troca o degrau de qualidade: densidade de pixels, sombras e quantidade de partículas. */
  private applyQuality(level: QualityLevel): void {
    const quality = QUALITY[level];
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, quality.pixelRatio));
    this.resize();
    const shadowsChanged = this.renderer.shadowMap.enabled !== quality.shadows;
    this.renderer.shadowMap.enabled = quality.shadows;
    this.keyLight.castShadow = quality.shadows;
    if (this.keyLight.shadow.mapSize.x !== quality.shadowMapSize) {
      this.keyLight.shadow.mapSize.setScalar(quality.shadowMapSize);
      this.keyLight.shadow.map?.dispose();
      this.keyLight.shadow.map = null;
    }
    // Ligar/desligar sombras muda os shaders: os materiais precisam recompilar.
    if (shadowsChanged) {
      this.scene.traverse((object) => {
        if (!(object instanceof THREE.Mesh)) return;
        const material = object.material as THREE.Material | THREE.Material[];
        (Array.isArray(material) ? material : [material]).forEach((m) => (m.needsUpdate = true));
      });
    }
    this.gore.particleScale = quality.particles;
  }

  private resize(): void {
    const parent = this.canvas.parentElement ?? this.canvas;
    const width = parent.clientWidth || 1;
    const height = parent.clientHeight || width;
    this.renderer.setSize(width, height, false);
    this.camera.aspect = width / height;
    // Tela em pé (celular): abre o ângulo para o tabuleiro caber na largura.
    this.camera.fov = verticalFov(this.camera.aspect);
    this.camera.updateProjectionMatrix();
  }
}

/** Arma na posição pedida pelo duelo (mesma convenção das expressões). */
function setWeapon(rig: PieceRig, value: number): void {
  if (rig.swingAxis === 'x') rig.weapon.rotation.set(value * 1.05, 0, -0.18);
  else rig.weapon.rotation.set(0, 0, -value * 0.35);
}

function colorOf(mesh: THREE.Object3D): Color {
  return String(mesh.userData['key']).startsWith('white') ? 'white' : 'black';
}

function vectorAt(square: string): THREE.Vector3 {
  const { x, z } = squareToWorld(square);
  return new THREE.Vector3(x, SQUARE_TOP, z);
}

function pieceKey(piece: Piece): string {
  return `${piece.color}-${piece.type}`;
}

function squareIndexOf(name: string): number {
  return (Number(name[1]) - 1) * 8 + (name.charCodeAt(0) - 97);
}

function findSquare(object: THREE.Object3D | null): string | null {
  while (object) {
    const square = object.userData['square'];
    if (typeof square === 'string') return square;
    object = object.parent;
  }
  return null;
}

/** Gerador pseudoaleatório com semente: a madeira sai igual em todo carregamento. */
/** Desenha veios de madeira (tons claros) num quadrado do canvas, a partir de (x0, y0). */
function drawWood(ctx: CanvasRenderingContext2D, x0: number, y0: number, size: number, seed: number, floor: number): void {
  const image = ctx.createImageData(size, size);
  const random = seededRandom(seed);
  const waves = Array.from({ length: 4 }, () => ({
    freq: 0.01 + random() * 0.03,
    phase: random() * Math.PI * 2,
    amp: 1.5 + random() * 4,
  }));
  const rings = 0.08 + random() * 0.05;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      let offset = 0;
      for (const w of waves) offset += Math.sin(x * w.freq + w.phase + y * 0.004) * w.amp;
      const grain = 0.5 + 0.5 * Math.sin((y + offset) * rings);
      const fine = random() * 0.06;
      const value = floor + (1 - floor) * (1 - grain ** 3 * 0.85) - fine;
      const i = (y * size + x) * 4;
      image.data[i] = image.data[i + 1] = image.data[i + 2] = Math.round(Math.min(1, value) * 255);
      image.data[i + 3] = 255;
    }
  }
  ctx.putImageData(image, x0, y0);
}

function seededRandom(seed: number): () => number {
  let state = seed * 2654435761 || 1;
  return () => {
    state ^= state << 13;
    state ^= state >>> 17;
    state ^= state << 5;
    return ((state >>> 0) % 100000) / 100000;
  };
}

function drawRotated(ctx: CanvasRenderingContext2D, text: string, x: number, y: number, angle: number): void {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(angle);
  ctx.fillText(text, 0, 0);
  ctx.restore();
}

/** Cabeça do cavalo: silhueta com curvas, extrudada e chanfrada (focinho para −X). */
function knightHead(): THREE.BufferGeometry {
  const shape = new THREE.Shape();
  shape.moveTo(0.2, 0);
  // Nuca e crina.
  shape.bezierCurveTo(0.26, 0.2, 0.2, 0.46, 0.07, 0.6);
  // Orelha.
  shape.lineTo(0.06, 0.72);
  shape.lineTo(0.0, 0.64);
  // Testa e chanfro até o focinho.
  shape.quadraticCurveTo(-0.12, 0.6, -0.21, 0.48);
  shape.quadraticCurveTo(-0.31, 0.37, -0.34, 0.29);
  // Focinho e queixo.
  shape.quadraticCurveTo(-0.34, 0.22, -0.26, 0.22);
  shape.quadraticCurveTo(-0.16, 0.24, -0.1, 0.3);
  // Peito descendo até a base.
  shape.quadraticCurveTo(-0.2, 0.14, -0.2, 0);
  shape.closePath();

  const geometry = new THREE.ExtrudeGeometry(shape, {
    depth: 0.18,
    bevelEnabled: true,
    bevelThickness: 0.05,
    bevelSize: 0.04,
    bevelSegments: 5,
    curveSegments: 18,
  });
  geometry.translate(0, 0.26, -0.09);
  geometry.computeVertexNormals();
  return geometry;
}

/** Diferença de ângulo pelo caminho mais curto (para virar sem dar a volta inteira). */
function shortestAngle(from: number, to: number): number {
  const diff = (to - from) % (Math.PI * 2);
  if (diff > Math.PI) return diff - Math.PI * 2;
  if (diff < -Math.PI) return diff + Math.PI * 2;
  return diff;
}

/** Direção (no espaço da peça) para onde ela deve olhar para ver um ponto do mundo. */
function lookAt(mesh: THREE.Object3D, point: THREE.Vector3): { x: number; y: number } {
  const dx = point.x - mesh.position.x;
  const dz = point.z - mesh.position.z;
  const yaw = mesh.rotation.y;
  const localX = dx * Math.cos(yaw) - dz * Math.sin(yaw);
  const length = Math.hypot(dx, dz) || 1;
  return { x: Math.max(-1, Math.min(1, (localX / length) * 1.4)), y: -0.3 };
}

/** Bocas de cada expressão, centradas no ponto da boca e viradas para +Z. */
function mouthGeometries(width: number): Record<MouthShape, PiecePart[]> {
  const tube = width * 0.24;
  const smile = new THREE.TorusGeometry(width, tube, 10, 28, Math.PI);
  smile.rotateZ(Math.PI);
  smile.translate(0, width * 0.55, 0);

  const frown = new THREE.TorusGeometry(width * 0.9, tube, 10, 28, Math.PI);
  frown.translate(0, -width * 0.5, 0);

  // Sorriso aberto: meia-lua escura com dentinhos em cima.
  const grin = new THREE.CircleGeometry(width * 1.15, 28, Math.PI, Math.PI);
  grin.translate(0, width * 0.35, 0.008);
  const teeth = new THREE.BoxGeometry(width * 1.5, width * 0.32, 0.008);
  teeth.translate(0, width * 0.2, 0.012);

  // Boca de susto: um "O".
  const open = new THREE.SphereGeometry(width * 0.62, 18, 12);
  open.scale(0.85, 1.15, 0.35);
  const lips = new THREE.TorusGeometry(width * 0.6, tube * 0.7, 8, 24);
  lips.scale(0.9, 1.2, 1);

  const flat = new THREE.BoxGeometry(width * 1.6, tube * 1.2, 0.012);

  // Sorriso de vilão: boca larga e fina com dentes pontudos e dois caninos.
  const evil = new THREE.CircleGeometry(width * 1.35, 28, Math.PI, Math.PI);
  evil.scale(1, 0.55, 1);
  evil.translate(0, width * 0.3, 0.008);
  const fangs: THREE.BufferGeometry[] = [];
  for (const [x, length] of [[-0.9, 0.55], [-0.45, 0.3], [0, 0.3], [0.45, 0.3], [0.9, 0.55]]) {
    const tooth = new THREE.ConeGeometry(width * 0.14, width * length, 4);
    tooth.rotateZ(Math.PI);
    tooth.translate(x * width, width * (0.3 - length / 2), 0.014);
    fangs.push(tooth);
  }

  return {
    smile: [{ geometry: smile, material: 'mouth' }],
    grin: [
      { geometry: grin, material: 'inside' },
      { geometry: teeth, material: 'eye' },
    ],
    open: [
      { geometry: open, material: 'inside' },
      { geometry: lips, material: 'mouth' },
    ],
    frown: [{ geometry: frown, material: 'mouth' }],
    evil: [{ geometry: evil, material: 'inside' }, ...fangs.map((geometry) => ({ geometry, material: 'eye' as const }))],
    flat: [{ geometry: flat, material: 'mouth' }],
  };
}

function kitGeometries(kit: PieceKit): THREE.BufferGeometry[] {
  const mouths = kit.mouth ? Object.values(kit.mouth).flat().map((p) => p.geometry) : [];
  const lids = kit.lid.filter((g): g is THREE.BufferGeometry => g !== null);
  return [...kit.parts.map((p) => p.geometry), ...kit.eye, ...kit.pupil, ...kit.brow, ...lids, ...mouths, ...kit.weaponParts.map((p) => p.geometry)];
}

function partGeometry(part: CharacterPart): THREE.BufferGeometry {
  const { shape } = part;
  let geometry: THREE.BufferGeometry;
  switch (shape.kind) {
    case 'sphere':
      geometry = new THREE.SphereGeometry(shape.radius, 20, 14);
      if (shape.scale) geometry.scale(...shape.scale);
      break;
    case 'box':
      geometry = new THREE.BoxGeometry(...shape.size);
      break;
    case 'torus':
      geometry = new THREE.TorusGeometry(shape.radius, shape.tube, 10, 32, shape.arc ?? Math.PI * 2);
      break;
    case 'cylinder':
      geometry = new THREE.CylinderGeometry(shape.radiusTop ?? shape.radius, shape.radius, shape.height, shape.segments ?? 12);
      break;
    case 'cone':
      geometry = new THREE.ConeGeometry(shape.radius, shape.height, shape.segments ?? 12);
      break;
  }
  if (part.rotation) {
    const [x, y, z] = part.rotation;
    geometry.applyMatrix4(new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(x, y, z)));
  }
  geometry.translate(...part.position);
  return geometry;
}
