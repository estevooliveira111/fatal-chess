import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { squareName } from '../core/chess';
import { Color, Piece, PieceType } from '../core/models';
import { BoardScene, SceneHighlights } from './board-scene';
import { cameraPosition, easeInOutCubic, verticalFov, pieceHeight, pieceProfile, squareToWorld } from './geometry';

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
const MOVE_MS = 280;
const CAMERA_MS = 1100;
const CLICK_TOLERANCE_PX = 6;

interface MovingPiece {
  mesh: THREE.Object3D;
  from: THREE.Vector3;
  to: THREE.Vector3;
  start: number;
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
  private readonly geometries = new Map<PieceType, THREE.BufferGeometry[]>();
  private readonly materials: Record<Color, THREE.MeshPhysicalMaterial>;
  private readonly dotGeometry = new THREE.CircleGeometry(0.17, 40);
  private readonly ringGeometry = new THREE.RingGeometry(0.38, 0.46, 56);
  private readonly markerMaterial = new THREE.MeshBasicMaterial({
    color: COLORS.target,
    transparent: true,
    opacity: 0.6,
    depthWrite: false,
  });

  private moving: MovingPiece[] = [];
  private flight: CameraFlight | null = null;
  private clickHandler: ((square: string) => void) | null = null;
  private pointerDown: { x: number; y: number } | null = null;
  private highlights: SceneHighlights = { selected: null, targets: new Set(), lastMove: null, check: null };

  constructor(private readonly canvas: HTMLCanvasElement) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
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

    this.materials = {
      // Buxo claro e ébano, os dois com verniz (clearcoat).
      white: new THREE.MeshPhysicalMaterial({
        color: COLORS.white,
        roughness: 0.32,
        clearcoat: 0.7,
        clearcoatRoughness: 0.18,
        sheen: 0.3,
        sheenColor: new THREE.Color(0xfff3d6),
      }),
      black: new THREE.MeshPhysicalMaterial({
        color: COLORS.black,
        roughness: 0.26,
        clearcoat: 1,
        clearcoatRoughness: 0.06,
      }),
    };

    this.addLights();
    this.addTable();
    this.addBoard();
    this.scene.add(this.markers);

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
    for (const list of this.geometries.values()) list.forEach((g) => g.dispose());
    [this.dotGeometry, this.ringGeometry].forEach((g) => g.dispose());
    [this.markerMaterial, this.materials.white, this.materials.black].forEach((m) => m.dispose());
    this.scene.traverse((object) => {
      if (object instanceof THREE.Mesh) {
        object.geometry.dispose();
        const material = object.material as THREE.Material | THREE.Material[];
        (Array.isArray(material) ? material : [material]).forEach((m) => m.dispose());
      }
    });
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
    key.shadow.mapSize.set(2048, 2048);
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

    // Casas: madeira de verdade (veios), com variações para não parecer repetida.
    const grains = [1, 2, 3, 4].map((seed) => this.woodTexture(seed, 0.82));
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
    const ctx = canvas.getContext('2d')!;
    const image = ctx.createImageData(size, size);
    const random = seededRandom(seed);
    const waves = Array.from({ length: 4 }, () => ({
      freq: 0.01 + random() * 0.03,
      phase: random() * Math.PI * 2,
      amp: 4 + random() * 10,
    }));
    const rings = 0.12 + random() * 0.08;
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
    ctx.putImageData(image, 0, 0);
    const texture = this.track(new THREE.CanvasTexture(canvas));
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.anisotropy = this.anisotropy;
    return texture;
  }

  /** Tampo da moldura: nogueira, filete dourado em volta das casas e coordenadas a–h / 1–8. */
  private coordinatesTexture(): THREE.CanvasTexture {
    const size = 2048;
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
      ctx.lineWidth = 1 + random() * 3;
      ctx.beginPath();
      ctx.moveTo(0, y);
      for (let x = 0; x <= size; x += 128) ctx.lineTo(x, y + Math.sin(x * 0.004 + i) * 6);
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
    const list: THREE.BufferGeometry[] = [new THREE.LatheGeometry(points, 64)];
    const top = pieceHeight(type);

    if (type === 'king') {
      const vertical = new THREE.BoxGeometry(0.065, 0.24, 0.065);
      vertical.translate(0, top + 0.11, 0);
      const horizontal = new THREE.BoxGeometry(0.2, 0.065, 0.065);
      horizontal.translate(0, top + 0.14, 0);
      list.push(vertical, horizontal);
    }
    if (type === 'queen') {
      // Coroa: oito pontas em volta e uma bola no topo.
      for (let i = 0; i < 8; i++) {
        const angle = (i / 8) * Math.PI * 2;
        const point = new THREE.SphereGeometry(0.035, 12, 8);
        point.translate(Math.cos(angle) * 0.2, 1.035, Math.sin(angle) * 0.2);
        list.push(point);
      }
      const crown = new THREE.SphereGeometry(0.06, 20, 14);
      crown.translate(0, top + 0.035, 0);
      list.push(crown);
    }
    if (type === 'rook') {
      // Ameias: seis dentes em volta do topo.
      for (let i = 0; i < 6; i++) {
        const angle = (i / 6) * Math.PI * 2;
        const merlon = new THREE.BoxGeometry(0.07, 0.08, 0.1);
        merlon.rotateY(-angle);
        merlon.translate(Math.cos(angle) * 0.225, 0.84, Math.sin(angle) * 0.225);
        list.push(merlon);
      }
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
    const animating = new Set<THREE.Object3D>();
    if (this.moving.length) {
      this.moving = this.moving.filter((move) => {
        const t = Math.min(1, (time - move.start) / MOVE_MS);
        const eased = easeInOutCubic(t);
        move.mesh.position.lerpVectors(move.from, move.to, eased);
        move.mesh.position.y = SQUARE_TOP + Math.sin(Math.PI * t) * 0.4;
        if (t < 1) animating.add(move.mesh);
        return t < 1;
      });
    }

    // A peça selecionada sobe um pouco; as outras voltam para a casa.
    for (const [square, mesh] of this.pieces) {
      if (animating.has(mesh)) continue;
      const goal = SQUARE_TOP + (square === this.highlights.selected ? SELECTED_LIFT : 0);
      const dy = goal - mesh.position.y;
      mesh.position.y = Math.abs(dy) < 0.001 ? goal : mesh.position.y + dy * 0.2;
    }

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
    this.renderer.render(this.scene, this.camera);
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
