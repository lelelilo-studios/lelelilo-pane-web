export const CUE = {
  Step: 0, IcicleCreaks: 1, IcicleFalls: 2, IcicleBreaks: 3, WolfRises: 4, WolfLeaps: 5, WolfHeld: 6, WolfBursts: 7, WolfDazed: 8,
  Bite: 9, Knock: 10, Spark: 11, Lamp: 12, CrowLands: 13, CrowPecks: 14, CrowFlies: 15, Drop: 16, MoverStarts: 17, MoverStops: 18,
  BallRolls: 19, BallBreaks: 20, Bell: 21, CoachmanSeen: 22, CoachmanTouches: 23, Friend: 24, Held: 25, Freed: 26, Waits: 27,
  Relit: 28, Home: 29, Out: 30, Touch: 31, Breath: 32, Tap: 33, Star1: 34, Star2: 35, Star3: 36, Gift: 37, Page: 38, Letter: 39,
  Unlock: 40, No: 41, Dab: 42, RamPaws: 43, RamCharges: 44, RamBreaks: 45, Stumbles: 46, HoistStarts: 47, HoistStops: 48,
  StormRises: 49, StormBreaks: 50, Tugs: 51, Slips: 52, StormCracks: 53,
};
export const KNOB = {
  Finger: 0, FingerX: 1, Press: 2, Wet: 3, Breath: 4, Wind: 5, Clear: 6, Flame: 7, Danger: 8, Music: 9, Effects: 10, Voice: 11,
  Mute: 12, Pause: 13, Outside: 14, Snow: 15,
};
export const SCENE = { Silence: 0, Title: 1, House: 2, Lane: 3, Canal: 4, Roofs: 5, Station: 6, Fair: 7, Storm: 8, Home: 9, Out: 10 };
const PARTS = 6;
const here = name => {
  const url = new URL(name, import.meta.url), build = globalThis.__lelelilo_build;
  if (build) url.searchParams.set('v', build);
  return url.href;
};
let ctx = null, node = null, starting = null, wanted = true, hidden = false;
const now = { scene: 0, knobs: new Map(), gates: new Map(), voices: new Map(), decoded: new Set() };
let batch = [], flushing = false;
const live = () => !!node && ctx.state === 'running';
function flush() {
  flushing = false;
  if (!batch.length) return;
  const all = new Float32Array(batch);
  batch = [];
  try { node?.port.postMessage(all, [all.buffer]); } catch {}
}
function tell(op, a, b = 0, c = 0) {
  if (!live()) return;
  batch.push(op, a, b, c);
  if (!flushing) { flushing = true; queueMicrotask(flush); }
}
function remind() {
  tell(3, now.scene);
  for (const [id, v] of now.knobs) tell(1, id, v);
  for (const [i, [clear, x]] of now.gates) tell(2, i, clear, x);
  flush();
}
const number = (v, or) => (Number.isFinite(+v) ? +v : or);
const named = (id, names) => (typeof id === 'string' ? names[id] : id);
export function cue(id, x = 0.5, a = 0.5) {
  const n = number(named(id, CUE), -1);
  if (n >= 0) tell(0, n, number(x, 0.5), number(a, 0.5));
}
export function set(id, v) {
  const n = number(named(id, KNOB), -1), value = number(v, null);
  if (n < 0 || value === null || now.knobs.get(n) === value) return;
  now.knobs.set(n, value);
  tell(1, n, value);
}
export function gate(i, clear, x = 0.5) {
  const n = number(i, -1);
  if (n < 0 || n >= PARTS) return;
  const v = [number(clear, 0), number(x, 0.5)], was = now.gates.get(n);
  if (was && was[0] === v[0] && was[1] === v[1]) return;
  now.gates.set(n, v);
  tell(2, n, v[0], v[1]);
}
export function scene(id) {
  const n = number(named(id, SCENE), -1);
  if (n < 0) return;
  now.scene = n;
  now.gates.clear();
  now.knobs.delete(KNOB.Danger);
  now.knobs.delete(KNOB.Flame);
  now.knobs.delete(KNOB.Snow);
  tell(3, n);
}
export function say(id, x = 0.5) {
  if (!live()) return;
  flush();
  try { node.port.postMessage({ say: String(id), x: number(x, 0.5) }); } catch {}
}
export function voice(id, bytes) {
  now.voices.set(String(id), bytes);
  if (node) decode(String(id));
}
async function decode(id) {
  const bytes = now.voices.get(id);
  if (!bytes || now.decoded.has(id)) return;
  now.decoded.add(id);
  try {
    const sound = await ctx.decodeAudioData(bytes.slice(0));
    const pcm = sound.getChannelData(0).slice();
    node.port.postMessage({ voice: id, rate: sound.sampleRate, pcm }, [pcm.buffer]);
    now.voices.delete(id);
  } catch {}
}
export async function start() {
  wanted = true;
  try {
    if (!ctx) {
      const Context = globalThis.AudioContext || globalThis.webkitAudioContext;
      if (!Context) return false;
      try { ctx = new Context({ latencyHint: 'interactive', sampleRate: 48000 }); } catch { ctx = new Context({ latencyHint: 'interactive' }); }
      ctx.addEventListener('statechange', () => { if (live()) remind(); });
    }
    const going = ctx.resume();
    starting ??= build();
    await starting;
    await Promise.race([going, new Promise(r => setTimeout(r, 1500))]);
  } catch { starting = null; }
  return live();
}
async function build() {
  const [bytes] = await Promise.all([
    fetch(here('pkg/sound.wasm')).then(r => { if (!r.ok) throw new Error('no sound'); return r.arrayBuffer(); }),
    ctx.audioWorklet.addModule(here('sound-worklet.js')),
  ]);
  node = new AudioWorkletNode(ctx, 'pane-sound', {
    numberOfInputs: 0, numberOfOutputs: 1, outputChannelCount: [2],
    processorOptions: { bytes, seed: (Math.random() * 0xffffffff) >>> 0 },
  });
  node.onprocessorerror = () => { node = null; starting = null; now.decoded.clear(); };
  node.connect(ctx.destination);
  remind();
  for (const id of now.voices.keys()) decode(id);
}
export function suspend() { wanted = false; ctx?.suspend().catch(() => {}); }
export function resume() { wanted = true; wake(); }
function wake() {
  if (ctx && wanted && !hidden && ctx.state !== 'running' && ctx.state !== 'closed') ctx.resume().catch(() => {});
}
document.addEventListener('visibilitychange', () => {
  hidden = document.visibilityState === 'hidden';
  if (hidden) ctx?.suspend().catch(() => {}); else wake();
});
addEventListener('pagehide', () => ctx?.suspend().catch(() => {}));
addEventListener('pageshow', () => { hidden = false; wake(); });
for (const type of ['pointerup', 'touchend', 'click']) addEventListener(type, wake, { passive: true });
export const state = () => ({ context: ctx?.state ?? 'none', rate: ctx?.sampleRate ?? 0, node: !!node, scene: now.scene, ctx, out: node });
globalThis.__pane_sound = { start, cue, set, gate, scene, say, voice, suspend, resume, state, CUE, KNOB, SCENE };
