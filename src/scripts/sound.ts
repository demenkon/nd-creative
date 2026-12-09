/**
 * Музыка сайта.
 *
 * TRACK_URL — путь к своему треку (mp3/m4a в public/audio/). Пока трека нет (null),
 * играет временный бит олдскул хип-хопа, который генерируется прямо в браузере кодом:
 * никаких файлов и авторских прав. Когда будет трек — просто укажи путь.
 *
 * Всё создаётся только после клика: до этого ни байта аудио не грузится.
 */

const TRACK_URL: string | null = null; // например: `${import.meta.env.BASE_URL}audio/theme.mp3`

const VOLUME = 0.8;
const FADE_IN = 1.2;
const FADE_OUT = 0.5;

export interface Player {
  readonly playing: boolean;
  play(): void;
  pause(): void;
  /** Уровни громкости 0..1 по полосам — для эквалайзера в кнопке */
  levels(bands: number): number[];
}

export async function createPlayer(): Promise<Player> {
  const ctx = new AudioContext();
  const master = ctx.createGain();
  master.gain.value = 0;
  const analyser = ctx.createAnalyser();
  analyser.fftSize = 64;
  analyser.smoothingTimeConstant = 0.75;
  master.connect(analyser).connect(ctx.destination);
  const freq = new Uint8Array(analyser.frequencyBinCount);

  const source = TRACK_URL ? trackSource(ctx, master, TRACK_URL) : beatSource(ctx, master);
  let playing = false;
  let suspendTimer = 0;

  return {
    get playing() {
      return playing;
    },
    play() {
      clearTimeout(suspendTimer);
      playing = true;
      ctx.resume();
      source.start();
      const now = ctx.currentTime;
      master.gain.cancelScheduledValues(now);
      master.gain.setValueAtTime(master.gain.value, now);
      master.gain.linearRampToValueAtTime(VOLUME, now + FADE_IN);
    },
    pause() {
      playing = false;
      const now = ctx.currentTime;
      master.gain.cancelScheduledValues(now);
      master.gain.setValueAtTime(master.gain.value, now);
      master.gain.linearRampToValueAtTime(0, now + FADE_OUT);
      suspendTimer = window.setTimeout(() => {
        source.stop();
        ctx.suspend();
      }, FADE_OUT * 1000 + 50);
    },
    levels(bands) {
      analyser.getByteFrequencyData(freq);
      // Берём нижнюю половину спектра (там бас и барабаны) и делим на полосы
      const usable = Math.floor(freq.length * 0.6);
      const size = Math.max(1, Math.floor(usable / bands));
      return Array.from({ length: bands }, (_, b) => {
        let sum = 0;
        for (let i = b * size; i < (b + 1) * size; i++) sum += freq[i];
        return Math.min(1, sum / size / 200);
      });
    },
  };
}

interface Source {
  start(): void;
  stop(): void;
}

/* ---------- Свой трек ---------- */

function trackSource(ctx: AudioContext, out: AudioNode, url: string): Source {
  const audio = new Audio(url);
  audio.loop = true;
  audio.preload = 'auto';
  audio.crossOrigin = 'anonymous';
  ctx.createMediaElementSource(audio).connect(out);
  return {
    start: () => void audio.play(),
    stop: () => audio.pause(),
  };
}

/* ---------- Временный бит (boom bap, 92 BPM, Em7 → Cmaj7) ---------- */

function beatSource(ctx: AudioContext, out: AudioNode): Source {
  const BPM = 92;
  const STEP = 60 / BPM / 4; // шестнадцатая
  const SWING = 0.17; // «качает» нечётные шестнадцатые, как на MPC

  // Мастер-шина: лёгкий «винил» — срез верхов и компрессор
  const bus = ctx.createGain();
  bus.gain.value = 0.9;
  const tone = ctx.createBiquadFilter();
  tone.type = 'lowpass';
  tone.frequency.value = 9500;
  const comp = ctx.createDynamicsCompressor();
  comp.threshold.value = -16;
  comp.ratio.value = 4;
  comp.attack.value = 0.005;
  comp.release.value = 0.12;
  bus.connect(tone).connect(comp).connect(out);

  const noise = makeNoise(ctx);

  // Партии: 2 такта по 16 шагов
  const KICK = [[0, 7, 10], [0, 3, 10, 11]];
  const SNARE = [[4, 12], [4, 12]];
  const GHOST = [[15], [7, 15]];
  const OPEN_HAT = [[14], []];
  // Бас: [шаг, нота, длина в шагах]
  const BASS: [number, number, number][][] = [
    [[0, 40, 3], [7, 40, 2], [10, 43, 3], [13, 45, 2]],
    [[0, 36, 3], [3, 36, 2], [10, 38, 2], [11, 40, 4]],
  ];
  // Аккорды: Em7 и Cmaj7 (MIDI)
  const CHORDS = [
    [52, 55, 59, 62, 66],
    [48, 52, 55, 59, 64],
  ];

  let step = 0;
  let nextTime = 0;
  let timer = 0;
  let running = false;

  function schedule(s: number, t: number) {
    const bar = Math.floor(s / 16) % 2;
    const i = s % 16;
    const human = () => 0.85 + Math.random() * 0.15;

    if (KICK[bar].includes(i)) kick(t, i === 0 ? 1 : 0.85 * human());
    if (SNARE[bar].includes(i)) snare(t, 0.9 * human());
    if (GHOST[bar].includes(i)) snare(t, 0.22 * human());
    if (OPEN_HAT[bar].includes(i)) hat(t, 0.28, 0.28);
    else if (i % 2 === 0) hat(t, (i % 4 === 0 ? 0.32 : 0.22) * human(), 0.045);
    else if (Math.random() < 0.35) hat(t, 0.1, 0.03);

    for (const [at, note, len] of BASS[bar]) if (at === i) bass(t, note, len * STEP);
    if (i === 0) chord(t, CHORDS[bar], STEP * 14);
    if (i === 8 && bar === 1) chord(t, CHORDS[bar], STEP * 6, 0.5);
  }

  function tick() {
    while (nextTime < ctx.currentTime + 0.12) {
      const swing = step % 2 === 1 ? STEP * SWING : 0;
      schedule(step, nextTime + swing);
      nextTime += STEP;
      step = (step + 1) % 32;
    }
  }

  /* Инструменты */

  function kick(t: number, vel: number) {
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.frequency.setValueAtTime(130, t);
    osc.frequency.exponentialRampToValueAtTime(42, t + 0.11);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vel, t + 0.004);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.42);
    osc.connect(g).connect(bus);
    osc.start(t);
    osc.stop(t + 0.45);
  }

  function snare(t: number, vel: number) {
    const src = ctx.createBufferSource();
    src.buffer = noise;
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = 1900;
    bp.Q.value = 0.7;
    const g = ctx.createGain();
    g.gain.setValueAtTime(vel * 0.7, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.22);
    src.connect(bp).connect(g).connect(bus);
    src.start(t, Math.random());
    src.stop(t + 0.25);

    const body = ctx.createOscillator();
    body.type = 'triangle';
    body.frequency.setValueAtTime(200, t);
    body.frequency.exponentialRampToValueAtTime(150, t + 0.08);
    const bg = ctx.createGain();
    bg.gain.setValueAtTime(vel * 0.35, t);
    bg.gain.exponentialRampToValueAtTime(0.0001, t + 0.1);
    body.connect(bg).connect(bus);
    body.start(t);
    body.stop(t + 0.12);
  }

  function hat(t: number, vel: number, decay: number) {
    const src = ctx.createBufferSource();
    src.buffer = noise;
    const hp = ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.value = 7200;
    const g = ctx.createGain();
    g.gain.setValueAtTime(vel * 0.5, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + decay);
    src.connect(hp).connect(g).connect(bus);
    src.start(t, Math.random());
    src.stop(t + decay + 0.02);
  }

  function bass(t: number, note: number, dur: number) {
    const osc = ctx.createOscillator();
    osc.type = 'triangle';
    osc.frequency.value = midi(note);
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 600;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.55, t + 0.01);
    g.gain.setValueAtTime(0.55, t + dur * 0.7);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    osc.connect(lp).connect(g).connect(bus);
    osc.start(t);
    osc.stop(t + dur + 0.02);
  }

  function chord(t: number, notes: number[], dur: number, vel = 1) {
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(1400, t);
    lp.frequency.exponentialRampToValueAtTime(500, t + dur);
    lp.Q.value = 2;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.05 * vel, t + 0.02);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    lp.connect(g).connect(bus);
    for (const n of notes) {
      for (const detune of [-7, 7]) {
        const osc = ctx.createOscillator();
        osc.type = 'sawtooth';
        osc.frequency.value = midi(n);
        osc.detune.value = detune;
        osc.connect(lp);
        osc.start(t);
        osc.stop(t + dur + 0.05);
      }
    }
  }

  return {
    start() {
      if (running) return;
      running = true;
      step = 0;
      nextTime = ctx.currentTime + 0.05;
      timer = window.setInterval(tick, 25);
    },
    stop() {
      running = false;
      clearInterval(timer);
    },
  };
}

function makeNoise(ctx: AudioContext) {
  const buffer = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
  return buffer;
}

function midi(n: number) {
  return 440 * 2 ** ((n - 69) / 12);
}
