class PaneSound extends AudioWorkletProcessor {
  constructor(options) {
    super();
    const { bytes, seed } = options.processorOptions;
    this.m = new WebAssembly.Instance(new WebAssembly.Module(bytes), {}).exports;
    this.m.init(sampleRate, seed);
    this.look();
    this.port.onmessage = e => this.hear(e.data);
  }
  look() {
    const { buffer } = this.m.memory;
    if (this.buffer === buffer) return;
    this.buffer = buffer;
    this.left = new Float32Array(buffer, this.m.left(), 1024);
    this.right = new Float32Array(buffer, this.m.right(), 1024);
  }
  name(text) {
    const n = Math.min(text.length, 64);
    const to = new Uint8Array(this.m.memory.buffer, this.m.name(), 64);
    for (let i = 0; i < n; i++) to[i] = text.charCodeAt(i) & 127;
    return n;
  }
  hear(d) {
    const m = this.m;
    if (d instanceof Float32Array) {
      for (let i = 0; i + 3 < d.length; i += 4) {
        const [op, a, b, c] = [d[i], d[i + 1], d[i + 2], d[i + 3]];
        if (op === 0) m.cue(a, b, c);
        else if (op === 1) m.set(a, b);
        else if (op === 2) m.gate(a, b, c);
        else if (op === 3) m.scene(a);
      }
    } else if (d.say !== undefined) {
      m.say(this.name(d.say), d.x);
    } else if (d.voice !== undefined) {
      const at = m.upload(d.pcm.length);
      const room = Math.min(d.pcm.length, 48000 * 60);
      new Float32Array(m.memory.buffer, at, room).set(d.pcm.subarray(0, room));
      m.voice(this.name(d.voice), d.rate);
    }
  }
  process(_, outputs) {
    const [l, r] = outputs[0];
    if (!l) return true;
    for (let at = 0; at < l.length; at += 1024) {
      const n = this.m.render(Math.min(1024, l.length - at));
      this.look();
      l.set(this.left.subarray(0, n), at);
      if (r) r.set(this.right.subarray(0, n), at);
    }
    return true;
  }
}
registerProcessor('pane-sound', PaneSound);
