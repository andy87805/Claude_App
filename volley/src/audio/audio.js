// 播放音效：瀏覽器要等使用者第一次操作後才准出聲，所以延後建立 AudioContext
import { SOUNDS, gymImpulse, soundsFor } from './synth.js';

export function createAudio(volume = 0.8) {
  let ctx = null, master, wet, buffers, amb;
  let room = { crowd: true, indoor: true };
  const applyRoom = () => { if (!ctx) return; wet.gain.value = room.indoor ? 0.22 : 0.03; amb.gain.value = room.crowd ? 0.16 : 0; };
  let level = volume;

  function start() {
    if (ctx) { if (ctx.state === 'suspended') ctx.resume(); return; }
    const AC = window.AudioContext ?? window.webkitAudioContext;
    if (!AC) return;
    ctx = new AC();
    master = ctx.createGain();
    master.gain.value = level;
    const comp = ctx.createDynamicsCompressor();
    master.connect(comp).connect(ctx.destination);
    const conv = ctx.createConvolver();
    const ir = gymImpulse(ctx.sampleRate);
    const b = ctx.createBuffer(2, ir[0].length, ctx.sampleRate);
    ir.forEach((d, i) => b.copyToChannel(d, i));
    conv.buffer = b;
    wet = ctx.createGain();
    wet.gain.value = 0.22;
    wet.connect(conv).connect(master);
    buffers = {};
    for (const [name, make] of Object.entries(SOUNDS)) {
      const d = make(ctx.sampleRate);
      const buf = ctx.createBuffer(1, d.length, ctx.sampleRate);
      buf.copyToChannel(d, 0);
      buffers[name] = buf;
    }
    const loop = ctx.createBufferSource();
    loop.buffer = buffers.ambience;
    loop.loop = true;
    amb = ctx.createGain();
    loop.connect(amb).connect(master);
    loop.start();
    applyRoom();
  }

  /** x：場地長邊位置，用來左右擺位（相對鏡頭方向由呼叫端換算成 -1~1） */
  function play(name, { gain = 1, rate = 1, pan = 0, delay = 0 } = {}) {
    if (!ctx || ctx.state !== 'running' || level === 0) return;
    const s = ctx.createBufferSource();
    s.buffer = buffers[name];
    s.playbackRate.value = rate * (0.98 + Math.random() * 0.04);
    const g = ctx.createGain();
    g.gain.value = gain;
    const p = ctx.createStereoPanner();
    p.pan.value = Math.max(-0.8, Math.min(0.8, pan));
    s.connect(g).connect(p);
    p.connect(master);
    p.connect(wet);
    s.start(ctx.currentTime + delay);
  }

  for (const ev of ['pointerdown', 'keydown']) window.addEventListener(ev, start, { passive: true });
  return {
    play,
    event(e, pan = 0) { for (const s of soundsFor(e)) if (room.crowd || s.name !== 'cheer') play(s.name, { ...s, pan }); },
    /** @param r {crowd 有沒有觀眾, indoor 有沒有回音} */
    setRoom(r) { room = r; applyRoom(); },
    get volume() { return level; },
    set volume(v) { level = v; if (master) master.gain.value = v; },
    get running() { return ctx?.state === 'running'; },
  };
}
