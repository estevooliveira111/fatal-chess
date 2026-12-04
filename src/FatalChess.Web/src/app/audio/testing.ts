// AudioContext de mentira para os testes (jsdom não tem Web Audio). Só registra o que foi pedido.

export class FakeParam {
  value = 1;
  events: { kind: string; value: number; time: number }[] = [];
  setValueAtTime(value: number, time: number) {
    this.events.push({ kind: 'set', value, time });
    this.value = value;
    return this;
  }
  linearRampToValueAtTime(value: number, time: number) {
    this.events.push({ kind: 'linear', value, time });
    return this;
  }
  exponentialRampToValueAtTime(value: number, time: number) {
    this.events.push({ kind: 'exp', value, time });
    return this;
  }
  setTargetAtTime(value: number, time: number) {
    this.events.push({ kind: 'target', value, time });
    this.value = value;
    return this;
  }
}

export class FakeNode {
  connections: unknown[] = [];
  connect(target: unknown) {
    this.connections.push(target);
    return target;
  }
  disconnect() {
    this.connections = [];
  }
}

export class FakeSource extends FakeNode {
  startedAt: number | null = null;
  stoppedAt: number | null = null;
  stopCalls = 0;
  onended: (() => void) | null = null;
  start(time = 0) {
    this.startedAt = time;
  }
  stop(time?: number) {
    this.stopCalls++;
    this.stoppedAt = time ?? -1;
  }
}

export class FakeOscillator extends FakeSource {
  type = 'sine';
  frequency = new FakeParam();
}

export class FakeContext {
  currentTime = 10;
  sampleRate = 8000;
  state = 'running';
  destination = new FakeNode();
  gains: (FakeNode & { gain: FakeParam })[] = [];
  oscillators: FakeOscillator[] = [];
  buffers: (FakeSource & { buffer: unknown; loop: boolean })[] = [];
  filters: (FakeNode & { type: string; frequency: FakeParam })[] = [];
  resumed = 0;

  createGain() {
    const node = Object.assign(new FakeNode(), { gain: new FakeParam() });
    this.gains.push(node);
    return node;
  }
  createOscillator() {
    const osc = new FakeOscillator();
    this.oscillators.push(osc);
    return osc;
  }
  createBiquadFilter() {
    const node = Object.assign(new FakeNode(), { type: 'lowpass', frequency: new FakeParam(), Q: new FakeParam() });
    this.filters.push(node);
    return node;
  }
  createBuffer(_channels: number, length: number) {
    const data = new Float32Array(length);
    return { getChannelData: () => data, length };
  }
  createBufferSource() {
    const source = Object.assign(new FakeSource(), { buffer: null as unknown, loop: false });
    this.buffers.push(source);
    return source;
  }
  resume() {
    this.resumed++;
    return Promise.resolve();
  }

  /** Todas as fontes (osciladores e ruído) criadas. */
  get sources(): FakeSource[] {
    return [...this.oscillators, ...this.buffers];
  }
}

export function asContext(fake: FakeContext): AudioContext {
  return fake as unknown as AudioContext;
}
