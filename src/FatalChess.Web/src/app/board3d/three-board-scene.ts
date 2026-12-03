import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { squareName } from '../core/chess';
import { Color, Piece, PieceType } from '../core/models';
import { BoardScene, SceneHighlights } from './board-scene';
import { cameraPosition, pieceHeight, pieceProfile, squareToWorld } from './geometry';

const COLORS = {
  background: 0x17151c,
  light: 0xe8d6b0,
  dark: 0x9a6b45,
  frame: 0x3a2618,
  white: 0xf1ead8,
  black: 0x2a2730,
  selected: 0x5ea85a,
  lastMove: 0xcbb54a,
  check: 0xd8473a,
  target: 0x3fa34d,
};

const SQUARE_TOP = 0.05;
/** Peças um pouco menores que a casa, para não encostarem umas nas outras. */
const PIECE_SCALE = 0.86;
const MOVE_MS = 260;
const CLICK_TOLERANCE_PX = 6;

interface MovingPiece {
  mesh: THREE.Object3D;
  from: THREE.Vector3;
  to: THREE.Vector3;
  start: number;
}

/** Tabuleiro 3D em WebGL com Three.js. Só desenha: as regras ficam no servidor. */
export class ThreeBoardScene implements BoardScene {
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene = new THREE.Scene();
  private readonly camera = new THREE.PerspectiveCamera(38, 1, 0.1, 100);
  private readonly controls: OrbitControls;
  private readonly raycaster = new THREE.Raycaster();
  private readonly resizeObserver: ResizeObserver;

  private readonly squares = new Map<string, THREE.Mesh<THREE.BoxGeometry, THREE.MeshStandardMaterial>>();
  private readonly pieces = new Map<string, THREE.Object3D>();
  private readonly markers = new THREE.Group();
  private readonly geometries = new Map<PieceType, THREE.BufferGeometry[]>();
  private readonly materials: Record<Color, THREE.MeshStandardMaterial>;
  private readonly markerGeometry = new THREE.CylinderGeometry(0.16, 0.16, 0.02, 32);
  private readonly ringGeometry = new THREE.TorusGeometry(0.42, 0.04, 12, 48);
  private readonly markerMaterial = new THREE.MeshBasicMaterial({ color: COLORS.target, transparent: true, opacity: 0.75 });

  private moving: MovingPiece[] = [];
  private clickHandler: ((square: string) => void) | null = null;
  private pointerDown: { x: number; y: number } | null = null;
  private highlights: SceneHighlights = { selected: null, targets: new Set(), lastMove: null, check: null };

  constructor(private readonly canvas: HTMLCanvasElement) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.scene.background = new THREE.Color(COLORS.background);

    this.materials = {
      white: new THREE.MeshStandardMaterial({ color: COLORS.white, roughness: 0.35, metalness: 0.05 }),
      black: new THREE.MeshStandardMaterial({ color: COLORS.black, roughness: 0.3, metalness: 0.15 }),
    };

    this.addLights();
    this.addBoard();
    this.scene.add(this.markers);

    this.controls = new OrbitControls(this.camera, canvas);
    this.controls.enablePan = false;
    this.controls.enableDamping = true;
    this.controls.minDistance = 7;
    this.controls.maxDistance = 20;
    this.controls.maxPolarAngle = Math.PI / 2.15;
    this.controls.target.set(0, 0, 0);
    this.setOrientation('white');

    canvas.addEventListener('pointerdown', this.onPointerDown);
    canvas.addEventListener('pointerup', this.onPointerUp);

    this.resizeObserver = new ResizeObserver(() => this.resize());
    this.resizeObserver.observe(canvas.parentElement ?? canvas);
    this.resize();

    this.renderer.setAnimationLoop((time) => this.tick(time));
  }

  setPosition(pieces: readonly (Piece | null)[], move: { from: string; to: string } | null): void {
    const previous = new Map(this.pieces);
    this.pieces.clear();
    const now = performance.now();

    // A peça que se moveu reaproveita a malha da casa de origem e desliza até o destino.
    if (move) {
      const toIndex = squareIndexOf(move.to);
      const mover = previous.get(move.from);
      const target = pieces[toIndex];
      if (mover && target && mover.userData['key'] === pieceKey(target)) {
        previous.delete(move.from);
        const captured = previous.get(move.to);
        if (captured) {
          this.scene.remove(captured);
          previous.delete(move.to);
        }
        mover.userData['square'] = move.to;
        this.pieces.set(move.to, mover);
        const { x, z } = squareToWorld(move.to);
        this.moving.push({ mesh: mover, from: mover.position.clone(), to: new THREE.Vector3(x, SQUARE_TOP, z), start: now });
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

  setHighlights(highlights: SceneHighlights): void {
    this.highlights = highlights;
    for (const [name, mesh] of this.squares) {
      mesh.material.color.setHex(this.squareColor(name));
    }

    this.markers.clear();
    for (const square of highlights.targets) {
      const { x, z } = squareToWorld(square);
      const capture = this.pieces.has(square);
      const marker = capture
        ? new THREE.Mesh(this.ringGeometry, this.markerMaterial)
        : new THREE.Mesh(this.markerGeometry, this.markerMaterial);
      if (capture) marker.rotation.x = Math.PI / 2;
      marker.position.set(x, SQUARE_TOP + 0.02, z);
      marker.userData['square'] = square;
      this.markers.add(marker);
    }
  }

  setOrientation(orientation: Color): void {
    const { x, y, z } = cameraPosition(orientation);
    this.camera.position.set(x, y, z);
    this.camera.lookAt(0, 0, 0);
    this.controls.update();
  }

  onSquareClick(handler: (square: string) => void): void {
    this.clickHandler = handler;
  }

  dispose(): void {
    this.renderer.setAnimationLoop(null);
    this.resizeObserver.disconnect();
    this.canvas.removeEventListener('pointerdown', this.onPointerDown);
    this.canvas.removeEventListener('pointerup', this.onPointerUp);
    this.controls.dispose();
    for (const list of this.geometries.values()) list.forEach((g) => g.dispose());
    this.markerGeometry.dispose();
    this.ringGeometry.dispose();
    this.scene.traverse((object) => {
      if (object instanceof THREE.Mesh) {
        object.geometry.dispose();
        const material = object.material as THREE.Material | THREE.Material[];
        (Array.isArray(material) ? material : [material]).forEach((m) => m.dispose());
      }
    });
    this.renderer.dispose();
  }

  // ---------- montagem da cena ----------

  private addLights(): void {
    this.scene.add(new THREE.HemisphereLight(0xfff4e0, 0x202030, 1.1));
    const sun = new THREE.DirectionalLight(0xffffff, 2.2);
    sun.position.set(4, 10, 6);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    sun.shadow.camera.left = -6;
    sun.shadow.camera.right = 6;
    sun.shadow.camera.top = 6;
    sun.shadow.camera.bottom = -6;
    sun.shadow.bias = -0.0005;
    this.scene.add(sun);
  }

  private addBoard(): void {
    const frame = new THREE.Mesh(
      new THREE.BoxGeometry(9.2, 0.4, 9.2),
      [
        new THREE.MeshStandardMaterial({ color: COLORS.frame, roughness: 0.6 }),
        new THREE.MeshStandardMaterial({ color: COLORS.frame, roughness: 0.6 }),
        new THREE.MeshStandardMaterial({ map: this.coordinatesTexture(), roughness: 0.6 }),
        new THREE.MeshStandardMaterial({ color: COLORS.frame, roughness: 0.6 }),
        new THREE.MeshStandardMaterial({ color: COLORS.frame, roughness: 0.6 }),
        new THREE.MeshStandardMaterial({ color: COLORS.frame, roughness: 0.6 }),
      ],
    );
    frame.position.y = -0.2;
    frame.receiveShadow = true;
    this.scene.add(frame);

    const geometry = new THREE.BoxGeometry(1, 0.1, 1);
    for (let index = 0; index < 64; index++) {
      const name = squareName(index);
      const { x, z } = squareToWorld(name);
      const square = new THREE.Mesh(geometry, new THREE.MeshStandardMaterial({ roughness: 0.55 }));
      square.position.set(x, 0, z);
      square.receiveShadow = true;
      square.userData['square'] = name;
      square.material.color.setHex(this.squareColor(name));
      this.squares.set(name, square);
      this.scene.add(square);
    }
  }

  /** Letras a–h e números 1–8 na moldura. */
  private coordinatesTexture(): THREE.CanvasTexture {
    const size = 1024;
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = size;
    const ctx = canvas.getContext('2d')!;
    ctx.fillStyle = '#3a2618';
    ctx.fillRect(0, 0, size, size);
    ctx.fillStyle = '#d9c39a';
    ctx.font = 'bold 34px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const unit = size / 9.2;
    const border = 0.3 * unit;
    for (let i = 0; i < 8; i++) {
      const center = (0.6 + i + 0.5) * unit;
      const file = String.fromCharCode(97 + i);
      const rank = String(8 - i);
      ctx.fillText(file, center, size - border);
      ctx.fillText(file, center, border);
      ctx.fillText(rank, border, center);
      ctx.fillText(rank, size - border, center);
    }
    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.anisotropy = 8;
    return texture;
  }

  private createPiece(piece: Piece): THREE.Object3D {
    const group = new THREE.Group();
    for (const geometry of this.pieceGeometries(piece.type)) {
      const mesh = new THREE.Mesh(geometry, this.materials[piece.color]);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      group.add(mesh);
    }
    // Cavalos de perfil: cada jogador vê a silhueta do seu, como num tabuleiro de verdade.
    if (piece.type === 'knight') group.rotation.y = piece.color === 'white' ? 0 : Math.PI;
    group.scale.setScalar(PIECE_SCALE);
    group.userData['key'] = pieceKey(piece);
    return group;
  }

  private pieceGeometries(type: PieceType): THREE.BufferGeometry[] {
    const cached = this.geometries.get(type);
    if (cached) return cached;

    const points = pieceProfile(type).map(([r, y]) => new THREE.Vector2(r, y));
    const list: THREE.BufferGeometry[] = [new THREE.LatheGeometry(points, 40)];
    const top = pieceHeight(type);

    if (type === 'king') {
      const vertical = new THREE.BoxGeometry(0.06, 0.22, 0.06);
      vertical.translate(0, top + 0.1, 0);
      const horizontal = new THREE.BoxGeometry(0.18, 0.06, 0.06);
      horizontal.translate(0, top + 0.12, 0);
      list.push(vertical, horizontal);
    }
    if (type === 'queen') {
      const crown = new THREE.SphereGeometry(0.06, 16, 12);
      crown.translate(0, top + 0.03, 0);
      list.push(crown);
    }
    if (type === 'knight') list.push(knightHead());

    this.geometries.set(type, list);
    return list;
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

  // ---------- interação e animação ----------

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
    if (this.moving.length) {
      this.moving = this.moving.filter((move) => {
        const t = Math.min(1, (time - move.start) / MOVE_MS);
        const eased = t < 0.5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2;
        move.mesh.position.lerpVectors(move.from, move.to, eased);
        move.mesh.position.y = SQUARE_TOP + Math.sin(Math.PI * t) * 0.35;
        return t < 1;
      });
    }
    this.controls.update();
    this.renderer.render(this.scene, this.camera);
  }

  private resize(): void {
    const parent = this.canvas.parentElement ?? this.canvas;
    const width = parent.clientWidth || 1;
    const height = parent.clientHeight || width;
    this.renderer.setSize(width, height, false);
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
  }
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

/** Cabeça do cavalo: silhueta extrudada, de perfil para quem joga (focinho para −X). */
function knightHead(): THREE.BufferGeometry {
  const shape = new THREE.Shape();
  shape.moveTo(-0.17, 0);
  shape.lineTo(0.17, 0);
  shape.lineTo(0.14, 0.3);
  shape.lineTo(0.06, 0.48);
  shape.lineTo(0.02, 0.62);
  shape.lineTo(-0.04, 0.56);
  shape.lineTo(-0.1, 0.6);
  shape.lineTo(-0.22, 0.5);
  shape.lineTo(-0.34, 0.36);
  shape.lineTo(-0.3, 0.28);
  shape.lineTo(-0.16, 0.32);
  shape.lineTo(-0.2, 0.14);
  shape.closePath();
  const geometry = new THREE.ExtrudeGeometry(shape, {
    depth: 0.2,
    bevelEnabled: true,
    bevelThickness: 0.04,
    bevelSize: 0.03,
    bevelSegments: 3,
  });
  geometry.translate(0, 0.28, -0.1);
  return geometry;
}
