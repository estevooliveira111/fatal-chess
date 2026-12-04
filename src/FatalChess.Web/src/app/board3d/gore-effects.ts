import * as THREE from 'three';
import { Burst, cutRadius, splitProfile } from '../combat/gore';
import { addParticles, MAX_PARTICLES, Particle, PARTICLE_LOOK, spawnBurst, stepParticles } from '../combat/particles';
import { PieceType } from '../core/models';
import { pieceProfile } from './geometry';

const MAX_SPLATS = 90;
const SPLAT_LIFE_MS = 7000;
const SPLAT_FADE_MS = 2000;
const MEAT = 0x7d0c10;
const CHAR = new THREE.Color(0x120b08);

interface Splat {
  mesh: THREE.Mesh<THREE.CircleGeometry, THREE.MeshBasicMaterial>;
  born: number;
}

/**
 * Efeitos da violência: partículas (sangue, faíscas, poeira, brasas, fumaça), manchas no
 * tabuleiro, desmembramento (a peça é dividida na altura do corte) e carbonização.
 */
export class GoreEffects {
  private particles: Particle[] = [];
  private readonly points: THREE.Points<THREE.BufferGeometry, THREE.PointsMaterial>;
  private readonly positions = new Float32Array(MAX_PARTICLES * 3);
  private readonly colors = new Float32Array(MAX_PARTICLES * 3);
  private readonly splats: Splat[] = [];
  private readonly splatGeometry = new THREE.CircleGeometry(1, 18);
  private readonly meat = new THREE.MeshStandardMaterial({ color: MEAT, roughness: 0.45, metalness: 0.05 });
  private readonly splitCache = new Map<string, { bottom: THREE.LatheGeometry; top: THREE.LatheGeometry; cap: THREE.CircleGeometry }>();
  private readonly dotTexture: THREE.CanvasTexture;
  private readonly tint = new THREE.Color();

  /** Fração das partículas (o controle de qualidade reduz em aparelho fraco). */
  particleScale = 1;

  constructor(
    private readonly scene: THREE.Scene,
    private readonly floorY: number,
  ) {
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(this.positions, 3).setUsage(THREE.DynamicDrawUsage));
    geometry.setAttribute('color', new THREE.BufferAttribute(this.colors, 3).setUsage(THREE.DynamicDrawUsage));
    geometry.setDrawRange(0, 0);
    this.dotTexture = dotTexture();
    const material = new THREE.PointsMaterial({
      size: 0.11,
      map: this.dotTexture,
      vertexColors: true,
      transparent: true,
      alphaTest: 0.2,
      depthWrite: false,
      sizeAttenuation: true,
    });
    this.points = new THREE.Points(geometry, material);
    this.points.frustumCulled = false;
    this.points.renderOrder = 2;
    scene.add(this.points);
  }

  emit(burst: Burst, origin: THREE.Vector3, away: THREE.Vector3): void {
    const fresh = spawnBurst(burst, origin, { x: away.x, z: away.z }, Math.random, this.particleScale);
    this.particles = addParticles(this.particles, fresh);
  }

  /** Quantas partículas estão no ar (para testes de desempenho e depuração). */
  get liveParticles(): number {
    return this.particles.length;
  }

  update(dt: number, time: number): void {
    if (this.particles.length) {
      const { alive, landed } = stepParticles(this.particles, Math.min(dt, 0.05), this.floorY);
      this.particles = alive;
      for (const drop of landed) this.addSplat(drop, time);
    }
    this.writeParticles();

    // Manchas somem devagar (o tabuleiro não fica coberto para sempre).
    for (let i = this.splats.length - 1; i >= 0; i--) {
      const splat = this.splats[i];
      const age = time - splat.born;
      if (age > SPLAT_LIFE_MS) {
        this.removeSplat(i);
      } else if (age > SPLAT_LIFE_MS - SPLAT_FADE_MS) {
        splat.mesh.material.opacity = 0.85 * ((SPLAT_LIFE_MS - age) / SPLAT_FADE_MS);
      }
    }
  }

  /**
   * Corta a peça na altura `cutY` (espaço da peça): esconde o torno inteiro, põe as duas metades
   * com tampas vermelhas e move tudo que está acima do corte para um grupo que pode voar.
   */
  sever(body: THREE.Group, type: PieceType, cutY: number): THREE.Group {
    const parts = this.split(type, cutY);
    const top = new THREE.Group();
    top.position.set(0, cutY, 0);

    const lathe = body.children.find((child) => child.userData['lathe']) as THREE.Mesh | undefined;

    // Primeiro, tudo que está acima do corte vai para o grupo que voa.
    for (const child of [...body.children]) {
      if (child === lathe || child.userData['gore']) continue;
      if (centerY(child) > cutY) {
        body.remove(child);
        child.position.y -= cutY;
        top.add(child);
      }
    }

    // Depois, as duas metades do torno e as tampas de "recheio" no toco e embaixo da parte que voa.
    if (lathe) {
      lathe.visible = false;
      const bottom = new THREE.Mesh(parts.bottom, lathe.material);
      bottom.castShadow = true;
      body.add(bottom);
      const upper = new THREE.Mesh(parts.top, lathe.material);
      upper.position.y = -cutY;
      upper.castShadow = true;
      top.add(upper);
    }
    const stump = new THREE.Mesh(parts.cap, this.meat);
    stump.rotation.x = -Math.PI / 2;
    stump.position.y = cutY + 0.001;
    body.add(stump);
    const underside = new THREE.Mesh(parts.cap, this.meat);
    underside.rotation.x = Math.PI / 2;
    underside.position.y = -0.001;
    top.add(underside);
    for (const object of [stump, top]) object.userData['gore'] = true;
    body.add(top);
    return top;
  }

  /** Troca os materiais da peça por cópias que podem ficar pretas (carbonização). */
  charrable(root: THREE.Object3D): THREE.MeshStandardMaterial[] {
    const copies: THREE.MeshStandardMaterial[] = [];
    root.traverse((object) => {
      if (!(object instanceof THREE.Mesh) || !(object.material instanceof THREE.MeshStandardMaterial)) return;
      const copy = object.material.clone();
      copy.userData['original'] = copy.color.clone();
      object.material = copy;
      copies.push(copy);
    });
    return copies;
  }

  /** Aplica a carbonização (0 = cor original, 1 = carvão, com brasa no meio do caminho). */
  char(materials: readonly THREE.MeshStandardMaterial[], amount: number): void {
    for (const material of materials) {
      material.color.copy(material.userData['original'] as THREE.Color).lerp(CHAR, amount);
      material.emissive.setHex(0xff4a0a);
      material.emissiveIntensity = Math.sin(Math.PI * Math.min(1, amount)) * 0.6;
    }
  }

  dispose(): void {
    this.scene.remove(this.points);
    this.points.geometry.dispose();
    this.points.material.dispose();
    this.dotTexture.dispose();
    while (this.splats.length) this.removeSplat(0);
    this.splatGeometry.dispose();
    this.meat.dispose();
    for (const { bottom, top, cap } of this.splitCache.values()) [bottom, top, cap].forEach((g) => g.dispose());
  }

  private split(type: PieceType, cutY: number) {
    const key = `${type}:${cutY.toFixed(4)}`;
    const cached = this.splitCache.get(key);
    if (cached) return cached;
    const { bottom, top } = splitProfile(pieceProfile(type), cutY);
    const lathe = (points: [number, number][]) => new THREE.LatheGeometry(points.map(([r, y]) => new THREE.Vector2(r, y)), 48);
    const entry = { bottom: lathe(bottom), top: lathe(top.length ? top : [[0, cutY], [0.01, cutY + 0.01]]), cap: new THREE.CircleGeometry(cutRadius(type, cutY), 32) };
    this.splitCache.set(key, entry);
    return entry;
  }

  private writeParticles(): void {
    const count = this.particles.length;
    for (let i = 0; i < count; i++) {
      const p = this.particles[i];
      this.positions[i * 3] = p.x;
      this.positions[i * 3 + 1] = p.y;
      this.positions[i * 3 + 2] = p.z;
      // Apaga no fim da vida (brasa esfria, faísca some).
      const fade = Math.min(1, (p.life / p.maxLife) * 2.5);
      this.tint.setHex(PARTICLE_LOOK[p.kind].color).multiplyScalar(fade);
      this.colors[i * 3] = this.tint.r;
      this.colors[i * 3 + 1] = this.tint.g;
      this.colors[i * 3 + 2] = this.tint.b;
    }
    const geometry = this.points.geometry;
    geometry.setDrawRange(0, count);
    geometry.attributes['position'].needsUpdate = true;
    geometry.attributes['color'].needsUpdate = true;
  }

  private addSplat(drop: Particle, time: number): void {
    if (this.splats.length >= MAX_SPLATS) this.removeSplat(0);
    const material = new THREE.MeshBasicMaterial({ color: 0x5e0508, transparent: true, opacity: 0.85, depthWrite: false });
    const mesh = new THREE.Mesh(this.splatGeometry, material);
    mesh.rotation.x = -Math.PI / 2;
    mesh.position.set(drop.x, this.floorY + 0.003, drop.z);
    const size = drop.size * (0.6 + Math.random() * 0.9);
    mesh.scale.set(size, size * (0.6 + Math.random() * 0.6), 1);
    mesh.rotation.z = Math.random() * Math.PI;
    mesh.renderOrder = 1;
    this.scene.add(mesh);
    this.splats.push({ mesh, born: time });
  }

  private removeSplat(index: number): void {
    const [splat] = this.splats.splice(index, 1);
    this.scene.remove(splat.mesh);
    splat.mesh.material.dispose();
  }
}

/** Altura do centro de uma parte do corpo (malhas de acessório têm a posição dentro da geometria). */
function centerY(object: THREE.Object3D): number {
  if (object instanceof THREE.Mesh) {
    const geometry = object.geometry as THREE.BufferGeometry;
    if (!geometry.boundingBox) geometry.computeBoundingBox();
    const box = geometry.boundingBox!;
    return object.position.y + (box.min.y + box.max.y) / 2;
  }
  return object.position.y;
}

/** Bolinha macia para as partículas (sem quadradinhos). */
function dotTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 32;
  const ctx = canvas.getContext('2d');
  if (!ctx) return new THREE.CanvasTexture(canvas);
  const gradient = ctx.createRadialGradient(16, 16, 0, 16, 16, 16);
  gradient.addColorStop(0, 'rgba(255,255,255,1)');
  gradient.addColorStop(0.6, 'rgba(255,255,255,0.9)');
  gradient.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, 32, 32);
  return new THREE.CanvasTexture(canvas);
}
