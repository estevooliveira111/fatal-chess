import * as THREE from 'three';
import { cutHeight } from '../combat/gore';
import { GoreEffects } from './gore-effects';

/** Corpo de mentira: torno + olho (alto) + pé (baixo), como a cena monta. */
function fakeBody(): { body: THREE.Group; lathe: THREE.Mesh; eye: THREE.Mesh; foot: THREE.Mesh } {
  const material = new THREE.MeshStandardMaterial({ color: 0xffffff });
  const body = new THREE.Group();
  const lathe = new THREE.Mesh(new THREE.LatheGeometry([new THREE.Vector2(0.3, 0), new THREE.Vector2(0, 0.7)]), material);
  lathe.userData['lathe'] = true;
  const eye = new THREE.Mesh(new THREE.SphereGeometry(0.03), material);
  eye.position.set(0.05, 0.6, 0.1);
  const foot = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.05, 0.1).translate(0, 0.05, 0), material);
  body.add(lathe, eye, foot);
  return { body, lathe, eye, foot };
}

describe('GoreEffects', () => {
  let scene: THREE.Scene;
  let gore: GoreEffects;

  beforeEach(() => {
    scene = new THREE.Scene();
    gore = new GoreEffects(scene, 0.05);
  });

  afterEach(() => gore.dispose());

  it('decapitação: a cabeça (e o rosto) vai para um grupo separado, o pé fica no toco', () => {
    const { body, lathe, eye, foot } = fakeBody();
    const cut = cutHeight('pawn', 'beheaded')!;
    const head = gore.sever(body, 'pawn', cut);

    expect(lathe.visible).toBe(false);
    expect(eye.parent).toBe(head);
    expect(eye.position.y).toBeCloseTo(0.6 - cut, 6);
    expect(foot.parent).toBe(body);
    expect(head.parent).toBe(body);
    expect(head.position.y).toBe(cut);
    // Duas metades do torno + tampas vermelhas no toco e embaixo da cabeça.
    const meat = (root: THREE.Object3D) => root.children.filter((c) => c instanceof THREE.Mesh && (c.material as THREE.MeshStandardMaterial).color.getHex() === 0x7d0c10);
    expect(meat(body).length).toBe(1);
    expect(meat(head).length).toBe(1);
  });

  it('carbonização escurece cópias dos materiais (as outras peças continuam com a cor original)', () => {
    const { body } = fakeBody();
    const shared = (body.children[0] as THREE.Mesh).material as THREE.MeshStandardMaterial;
    const copies = gore.charrable(body);
    gore.char(copies, 1);

    expect(copies.length).toBe(3);
    expect(copies[0].color.getHex()).toBe(0x120b08);
    expect(shared.color.getHex()).toBe(0xffffff);
  });

  it('sangue espirra, cai e deixa manchas no tabuleiro que somem com o tempo', () => {
    gore.emit({ at: 0, kind: 'blood', count: 30, speed: 3, spread: 0.4, origin: 'body' }, new THREE.Vector3(0, 0.4, 0), new THREE.Vector3(1, 0, 0));
    expect(gore.liveParticles).toBe(30);

    let time = 0;
    for (let i = 0; i < 180; i++) gore.update(1 / 60, (time += 1000 / 60));
    const splats = () => scene.children.filter((c) => c instanceof THREE.Mesh).length;
    expect(gore.liveParticles).toBe(0);
    expect(splats()).toBeGreaterThan(10);

    gore.update(0, time + 8000);
    expect(splats()).toBe(0);
  });

  it('qualidade reduzida solta menos partículas', () => {
    gore.particleScale = 0.5;
    gore.emit({ at: 0, kind: 'spark', count: 20, speed: 3, spread: 0.4, origin: 'body' }, new THREE.Vector3(), new THREE.Vector3(1, 0, 0));
    expect(gore.liveParticles).toBe(10);
  });
});
