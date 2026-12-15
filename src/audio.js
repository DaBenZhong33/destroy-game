export function createAudio() {
  let ctx, master, noise, muted = false;
  let nextLanding = 0;
  const tones = {wood: 248, brick: 155, stone: 112, metal: 497, glass: 1270, cloth: 89};
  function unlock() {
    const Audio = globalThis.AudioContext || globalThis.webkitAudioContext;
    if (!Audio) return;
    if (!ctx) {
      ctx = new Audio();
      master = ctx.createGain();
      master.gain.value = muted ? 0 : .42;
      master.connect(ctx.destination);
      noise = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
      const samples = noise.getChannelData(0);
      for (let i = 0; i < samples.length; ++i) samples[i] = Math.random() * 2 - 1;
    }
    if (ctx.state === 'suspended') ctx.resume().catch(() => {});
  }
  function mute(value) {
    muted = value;
    if (ctx) master.gain.setTargetAtTime(value ? 0 : .42, ctx.currentTime, .008);
  }

  // A pitched oscillator gives the resonant body; swept noise supplies the contact sound.
  function play(from, to, duration, level, delay = 0, noisy = false) {
    if (!ctx || muted || ctx.state !== 'running') return;
    const start = ctx.currentTime + delay;
    const source = noisy ? ctx.createBufferSource() : ctx.createOscillator();
    const voice = noisy ? ctx.createBiquadFilter() : source;
    if (noisy) {
      source.buffer = noise;
      voice.type = 'bandpass';
      source.connect(voice);
    }
    voice.frequency.setValueAtTime(from, start);
    voice.frequency.exponentialRampToValueAtTime(to, start + duration);
    const env = ctx.createGain();
    env.gain.setValueAtTime(0, start);
    env.gain.linearRampToValueAtTime(level, start + .005);
    env.gain.exponentialRampToValueAtTime(.0001, start + duration);
    voice.connect(env).connect(master);
    source.start(start, noisy ? Math.random() * .5 : 0);
    source.stop(start + duration);
  }
  const brush = (a, b, duration, volume, delay) => play(a, b, duration, volume, delay, true);
  function hit(kind, tool) {
    const pitch = .94 + Math.random() * .12;
    if (tool === 0) brush(320, 1250, .2, .37);
    if (tool === 1) play(380, 80, .26, .22);
    if (tool === 2) play(135, 490, .17, .135);
    if (!kind) return;
    if (kind === 'glass') {
      brush(6900, 1420, .22, .58, .02);
      for (let i = 0; i < 6; ++i) {
        const f = 1170 + 2700 * Math.random();
        play(f, f * .99, .21, .082 - i * .01, .026 + i * .029);
      }
    } else if (kind === 'metal') {
      brush(4400, 1300, .1, .53, .02);
      for (const f of [389, 921, 1557]) play(f * pitch, f * pitch, .45, .105, .02);
    } else if (kind === 'cloth') {
      brush(2150, 410, .33, .52, .02);
    } else {
      const wood = kind === 'wood', brick = kind === 'brick';
      play((wood ? 246 : brick ? 157 : 114) * pitch, wood ? 92 : 49, .2, .32, .022);
      brush(wood ? 1600 : 3200, 230, .16, .68, .02);
      for (let i = 0; i < 4; ++i) {
        brush((brick ? 2150 : wood ? 1060 : 760) * pitch, 390, .108, .39 - i * .067, .057 + i * .041);
      }
    }
  }
  function impact(kind, tool, ratio, broken) {
    if (!kind || broken) return hit(kind, tool);
    hit('', tool);
    const damage = Math.min(1, Math.max(0, ratio));
    const pitch = (tones[kind] || 145) * (.97 + Math.random() * .06) * (1 - .18 * damage);
    const ringing = kind === 'metal' || kind === 'glass';
    const contact = tool === 0 ? .075 : .024;
    const level = .12 + .08 * damage;
    play(pitch, pitch * (ringing ? .97 : .62), ringing ? .195 : .104, level, contact);
    brush(ringing ? 3600 : 1480, 330, .079, level * 1.6, contact);
    if (damage >= .66) {
      brush(ringing ? 5100 : 2700, 580, .088, .31, contact + .039);
      play(pitch * 1.87, pitch * .89, .089, .094, contact + .067);
    }
  }
  function land(kind, speed) {
    const velocity = Math.abs(speed);
    if (!ctx || muted || ctx.state !== 'running' || velocity < 1.35 || ctx.currentTime < nextLanding) return;
    // One audible contact per cluster, regardless of the physics solver's callback count.
    nextLanding = ctx.currentTime + .085;
    const level = Math.min(.118, velocity * .016);
    const pitch = (tones[kind] || 145) * (.87 + Math.random() * .23);
    const ringing = kind === 'metal' || kind === 'glass';
    play(pitch, pitch * (ringing ? .95 : .56), ringing ? .19 : .105, level);
    brush(ringing ? 3800 : 1550, 415, .097, level * 1.8, .005);
  }
  function step(indoor) {
    const f = (indoor ? 155 : 115) + Math.random() * 21;
    play(f, 58, .11, .093);
    brush(indoor ? 910 : 1860, 260, .16, .195, .016);
    if (indoor) play(f * 1.5, 92, .16, .034, .06);
  }
  function select(index) {
    brush(2330, 350, .071, .254);
    play([276, 523, 373][index], 193, .086, .111, .025);
  }
  function reset() {
    [293.7, 440, 587.3].forEach((f, i) => play(f, f, .28, .084, i * .059));
  }
  return {unlock, mute, hit, impact, land, step, select, reset};
}
