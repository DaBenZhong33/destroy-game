import type { ApartmentPart } from '../world/apartment';

type Material = ApartmentPart['material'];
const tones: Record<Material, [number, number]> = {
  brick: [132, 1450], concrete: [96, 850], wood: [267, 2500],
  metal: [727, 3800], glass: [2290, 5800], fabric: [140, 650],
};

export function impulseAudio() {
  let context: AudioContext | undefined;
  let noise: AudioBuffer;
  const sources = new Set<AudioScheduledSourceNode>();
  let nextBreak = 0, nextImpact = 0;

  // 音频只在用户操作后启用；受限 WebView 中仍允许无声游玩。
  function unlock() {
    if (!window.AudioContext || context?.state === 'running') return;
    try {
      if (!context) {
        context = new AudioContext();
        noise = context.createBuffer(1, context.sampleRate, context.sampleRate);
        const channel = noise.getChannelData(0);
        for (let i = 0; i < channel.length; i++) channel[i] = 2 * Math.random() - 1;
      }
      void context.resume().catch(() => {});
    } catch {
      context = undefined;
    }
  }
  window.addEventListener('pointerdown', unlock, true);
  window.addEventListener('keydown', unlock, true);

  function play(material: Material, strength: number, impact: boolean) {
    const ctx = context;
    // 输入刚解锁设备时音频时钟可能尚未起走，照常排入首击以免丢声。
    if (!ctx || ctx.state === 'closed' || sources.size >= 28) return;
    const now = ctx.currentTime;
    if (now < (impact ? nextImpact : nextBreak)) return;
    if (impact) nextImpact = now + .055;
    else nextBreak = now + .042;
    const [pitch, cutoff] = tones[material];
    const glass = material === 'glass', ring = glass || material === 'metal';
    const level = strength * (material === 'fabric' ? .04 : .15);
    const pitchScale = .85 + Math.random() * .3;
    function voice(source: AudioScheduledSourceNode, output: AudioNode, at: number, duration: number, gain: number) {
      const env = source.context.createGain();
      env.gain.setValueAtTime(.0001, at);
      env.gain.linearRampToValueAtTime(gain, at + .004);
      env.gain.exponentialRampToValueAtTime(.0001, at + duration);
      output.connect(env).connect(source.context.destination);
      sources.add(source);
      source.onended = () => sources.delete(source);
      source.start(at);
      source.stop(at + duration);
    }

    const crack = ctx.createBufferSource(), filter = ctx.createBiquadFilter();
    crack.buffer = noise;
    crack.playbackRate.value = pitchScale;
    filter.type = 'bandpass';
    filter.frequency.value = cutoff * pitchScale;
    filter.Q.value = .65;
    crack.connect(filter);
    voice(crack, filter, now, impact ? .46 : .24, level * 2.4);

    // 重落的短促下滑低音与表面断裂分开，玻璃另带错开时间的高频尾音。
    for (let i = 0; i < (glass ? 4 : 2); i++) {
      const bass = !i && impact && !ring;
      const at = i ? now + i * (.026 + Math.random() * .045) : now;
      const hz = (bass ? 97 : pitch * (1 + i * .31)) * pitchScale;
      const tone = ctx.createOscillator();
      tone.frequency.setValueAtTime(hz, at);
      tone.frequency.exponentialRampToValueAtTime(hz * (ring ? .94 : .43), at + .13);
      voice(tone, tone, at, bass ? .73 : ring ? .39 : .18, level * (bass ? 1.5 : ring ? .22 : .56) / (i + 1));
    }
  }

  function reset() {
    for (const source of sources) source.stop();
    sources.clear();
    nextBreak = nextImpact = 0;
  }
  return {play, reset};
}
