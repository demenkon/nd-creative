/**
 * Музыка сайта.
 *
 * TRACK_URL — путь к своему треку (mp3/m4a в public/audio/). Пока трека нет (null),
 * играет бит, который генерируется прямо в браузере кодом: никаких файлов и авторских прав.
 *
 * Бит: тёмный олдскул хип-хоп, до минор, 94 BPM. У него 5 уровней энергии —
 * чем глубже посетитель скроллит (и чем дольше слушает), тем больше слоёв включается:
 *   0 — бочка, снейр с хлопком, хэты восьмыми, 808-бас
 *   1 — хэты шестнадцатыми, открытый хэт, стабы аккордов
 *   2 — свистящая G-funk мелодия
 *   3 — шейкер, лишние бочки, фильтр открывается полностью
 *   4 — дроби снейра, тарелки, бас удвоен октавой
 * Уровень меняется только на начале такта, перед повышением звучит «разгон».
 *
 * Всё создаётся только после клика: до этого ни байта аудио не грузится.
 */

const TRACK_URL: string | null = null; // например: `${import.meta.env.BASE_URL}audio/theme.mp3`

const VOLUME = 0.85;
const FADE_IN = 0.8;
const FADE_OUT = 0.45;
export const MAX_LEVEL = 4;

export interface Player {
  readonly playing: boolean;
  /** Текущий уровень энергии 0..4 */
  readonly level: number;
  play(): void;
  pause(): void;
  /** Сколько энергии хочет страница: 0..1 (обычно — насколько глубоко проскроллили) */
  setEnergy(x: number): void;
  /** Уровни громкости 0..1 по полосам — для эквалайзера */
  levels(bands: number): number[];
}

let instance: Promise<Player> | null = null;
let pulseFn: () => number = () => 0;

/** Один плеер на весь сайт */
export function getPlayer(): Promise<Player> {
  instance ??= createPlayer();
  return instance;
}

/** 0..1 — «удар» бочки прямо сейчас. Для фона, который дышит в такт. */
export function pulse(): number {
  return pulseFn();
}

async function createPlayer(): Promise<Player> {
  const ctx = new AudioContext();
  const master = ctx.createGain();
  master.gain.value = 0;
  const analyser = ctx.createAnalyser();
  analyser.fftSize = 128;
  analyser.smoothingTimeConstant = 0.7;
  master.connect(analyser).connect(ctx.destination);
  const freq = new Uint8Array(analyser.frequencyBinCount);

  let playing = false;
  let suspendTimer = 0;

  const engine: Engine = TRACK_URL ? trackEngine(ctx, master, TRACK_URL) : beatEngine(ctx, master);

  pulseFn = () => (playing ? engine.pulse() : 0);

  return {
    get playing() {
      return playing;
    },
    get level() {
      return engine.level;
    },
    play() {
      clearTimeout(suspendTimer);
      playing = true;
      ctx.resume();
      engine.start();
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
        engine.stop();
        ctx.suspend();
      }, FADE_OUT * 1000 + 50);
    },
    setEnergy(x) {
      engine.setEnergy(Math.min(1, Math.max(0, x)));
    },
    levels(bands) {
      analyser.getByteFrequencyData(freq);
      const usable = Math.floor(freq.length * 0.7);
      const size = Math.max(1, Math.floor(usable / bands));
      return Array.from({ length: bands }, (_, b) => {
        let sum = 0;
        for (let i = b * size; i < (b + 1) * size; i++) sum += freq[i];
        return Math.min(1, sum / size / 190);
      });
    },
  };
}

interface Engine {
  readonly level: number;
  start(): void;
  stop(): void;
  setEnergy(x: number): void;
  pulse(): number;
}

/* ---------- Свой трек ---------- */

function trackEngine(ctx: AudioContext, out: AudioNode, url: string): Engine {
  const audio = new Audio(url);
  audio.loop = true;
  audio.preload = 'auto';
  audio.crossOrigin = 'anonymous';
  const src = ctx.createMediaElementSource(audio);
  const an = ctx.createAnalyser();
  an.fftSize = 64;
  src.connect(an);
  src.connect(out);
  const data = new Uint8Array(an.frequencyBinCount);
  return {
    level: 0,
    start: () => void audio.play(),
    stop: () => audio.pause(),
    setEnergy: () => {},
    pulse() {
      an.getByteFrequencyData(data);
      return Math.max(0, (data[1] + data[2]) / 2 / 255 - 0.55) * 2.2;
    },
  };
}

/* ---------- Сгенерированный бит ---------- */

function beatEngine(ctx: AudioContext, out: AudioNode): Engine {
  const BPM = 94;
  const STEP = 60 / BPM / 4; // шестнадцатая
  const SWING = 0.1;

  /* Микшер: барабаны через лёгкий перегруз, всё — через фильтр, компрессор и лимитер */
  const tone = ctx.createBiquadFilter();
  tone.type = 'lowpass';
  tone.frequency.value = 5000;
  tone.Q.value = 0.5;
  const glue = ctx.createDynamicsCompressor();
  glue.threshold.value = -18;
  glue.ratio.value = 3.5;
  glue.attack.value = 0.008;
  glue.release.value = 0.15;
  const limiter = ctx.createDynamicsCompressor();
  limiter.threshold.value = -3;
  limiter.ratio.value = 20;
  limiter.attack.value = 0.002;
  limiter.release.value = 0.08;
  tone.connect(glue).connect(limiter).connect(out);

  const drums = ctx.createGain();
  const drive = ctx.createWaveShaper();
  drive.curve = saturation(2.2);
  drums.connect(drive).connect(tone);
  const music = ctx.createGain();
  music.connect(tone);

  const noise = makeNoise(ctx);

  /* Партии. 16 шагов в такте, 4 такта по кругу: Cm — Cm — Ab — G */
  const KICK = [
    [0, 7, 10],
    [0, 3, 10, 13],
    [0, 7, 10],
    [0, 3, 8, 10],
  ];
  const KICK_EXTRA = [[15], [6], [15], [6, 14]];
  const SNARE = [4, 12];
  const GHOST = [[7, 15], [9], [7, 15], [9, 11]];
  // 808: [шаг, нота, длина в шагах]
  const BASS: [number, number, number][][] = [
    [[0, 36, 6], [7, 36, 2], [10, 39, 4], [14, 36, 2]],
    [[0, 36, 3], [3, 36, 3], [10, 34, 4], [13, 34, 3]],
    [[0, 32, 6], [7, 32, 2], [10, 32, 4], [14, 34, 2]],
    [[0, 31, 6], [7, 31, 2], [10, 35, 3], [13, 31, 3]],
  ];
  const CHORDS = [
    [60, 63, 67],
    [60, 63, 67],
    [60, 63, 68],
    [59, 62, 67],
  ];
  const STABS = [0, 3, 6, 8, 11];
  const LEAD: [number, number, number][][] = [
    [[0, 84, 6], [6, 82, 2], [8, 79, 6], [14, 82, 2]],
    [[0, 84, 4], [4, 87, 4], [8, 84, 8]],
    [[0, 80, 6], [6, 79, 2], [8, 77, 6], [14, 79, 2]],
    [[0, 79, 8], [8, 83, 4], [12, 79, 4]],
  ];
  const CUTOFF = [4200, 6500, 9000, 14000, 18000];

  let level = 0;
  let scrollLevel = 0;
  let barsPlayed = 0;
  let step = 0;
  let nextTime = 0;
  let timer = 0;
  let running = false;
  let leadFreq = 0;
  const kicks: number[] = [];

  const human = () => 0.88 + Math.random() * 0.12;
  // Со временем энергия сама подрастает до 2-го уровня (каждые 8 тактов ≈ 20 с)
  const wanted = () => Math.max(scrollLevel, Math.min(2, Math.floor(barsPlayed / 8)));

  function schedule(s: number, t: number) {
    const bar = Math.floor(s / 16) % 4;
    const i = s % 16;

    if (i === 0) {
      barsPlayed++;
      const next = wanted();
      if (next > level) crash(t, 0.9);
      level = next;
      tone.frequency.setTargetAtTime(CUTOFF[level], t, 0.4);
      if (bar === 0 && level >= 4) crash(t, 0.7);
    }
    // Разгон в последние полтакта перед повышением
    if (i === 8 && wanted() > level) riser(t, STEP * 8);

    /* Барабаны */
    if (KICK[bar].includes(i)) kick(t, i === 0 ? 1 : 0.9 * human());
    if (level >= 3 && KICK_EXTRA[bar].includes(i)) kick(t, 0.75);
    if (SNARE.includes(i)) snare(t, 0.95 * human());
    if (level >= 1 && GHOST[bar].includes(i)) snare(t, 0.18 * human(), true);
    if (level >= 4 && bar === 3 && i >= 12) snare(t, 0.25 + (i - 12) * 0.15, true);
    if (level >= 4 && bar === 1 && i >= 14) snare(t, 0.35, true);

    if (level >= 1) {
      if (i === 14 && bar % 2 === 1) hat(t, 0.3, 0.22);
      else hat(t, (i % 4 === 0 ? 0.36 : i % 2 === 0 ? 0.26 : 0.14) * human(), 0.04);
    } else if (i % 2 === 0) {
      hat(t, (i % 4 === 0 ? 0.34 : 0.24) * human(), 0.045);
    }
    if (level >= 3) shaker(t, i % 4 === 2 ? 0.22 : 0.1);

    /* Бас и музыка */
    for (const [at, note, len] of BASS[bar]) if (at === i) bass(t, note, len * STEP, level >= 4);
    if (level >= 1 && STABS.includes(i)) stab(t, CHORDS[bar], i === 0 ? 1 : 0.75);
    if (level >= 2) for (const [at, note, len] of LEAD[bar]) if (at === i) lead(t, note, len * STEP);
  }

  function tick() {
    while (nextTime < ctx.currentTime + 0.12) {
      const swing = step % 2 === 1 ? STEP * SWING : 0;
      schedule(step, nextTime + swing);
      nextTime += STEP;
      step = (step + 1) % 64;
    }
    while (kicks.length > 8) kicks.shift();
  }

  /* ---------- Инструменты ---------- */

  function env(g: GainNode, t: number, peak: number, attack: number, decay: number) {
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(peak, t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + attack + decay);
  }

  function noiseHit(t: number, dest: AudioNode, type: BiquadFilterType, f: number, q: number, peak: number, decay: number) {
    const src = ctx.createBufferSource();
    src.buffer = noise;
    const flt = ctx.createBiquadFilter();
    flt.type = type;
    flt.frequency.value = f;
    flt.Q.value = q;
    const g = ctx.createGain();
    env(g, t, peak, 0.002, decay);
    src.connect(flt).connect(g).connect(dest);
    src.start(t, Math.random() * 1.5);
    src.stop(t + decay + 0.05);
  }

  function kick(t: number, vel: number) {
    kicks.push(t);
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.frequency.setValueAtTime(165, t);
    osc.frequency.exponentialRampToValueAtTime(48, t + 0.09);
    env(g, t, vel, 0.003, 0.42);
    osc.connect(g).connect(drums);
    osc.start(t);
    osc.stop(t + 0.5);
    noiseHit(t, drums, 'highpass', 2500, 0.7, vel * 0.35, 0.012); // щелчок атаки
  }

  function snare(t: number, vel: number, ghost = false) {
    noiseHit(t, drums, 'bandpass', 1800, 0.8, vel * 0.55, ghost ? 0.08 : 0.2);
    noiseHit(t, drums, 'highpass', 5500, 0.7, vel * 0.25, ghost ? 0.05 : 0.12);
    const body = ctx.createOscillator();
    body.type = 'triangle';
    body.frequency.setValueAtTime(210, t);
    body.frequency.exponentialRampToValueAtTime(165, t + 0.07);
    const bg = ctx.createGain();
    env(bg, t, vel * 0.35, 0.002, 0.09);
    body.connect(bg).connect(drums);
    body.start(t);
    body.stop(t + 0.12);
    if (!ghost) {
      // Хлопок поверх снейра: три коротких щелчка и хвост
      for (const d of [0, 0.011, 0.023]) noiseHit(t + d, drums, 'bandpass', 1250, 1.2, vel * 0.3, 0.02);
      noiseHit(t + 0.03, drums, 'bandpass', 1250, 1, vel * 0.22, 0.16);
    }
  }

  function hat(t: number, vel: number, decay: number) {
    noiseHit(t, drums, 'highpass', 8000, 0.8, vel * 0.42, decay);
  }

  function shaker(t: number, vel: number) {
    noiseHit(t, drums, 'bandpass', 6500, 1.5, vel * 0.35, 0.05);
  }

  function crash(t: number, vel: number) {
    noiseHit(t, music, 'highpass', 4500, 0.5, vel * 0.16, 1.6);
  }

  function riser(t: number, dur: number) {
    const src = ctx.createBufferSource();
    src.buffer = noise;
    src.loop = true;
    const flt = ctx.createBiquadFilter();
    flt.type = 'bandpass';
    flt.Q.value = 2;
    flt.frequency.setValueAtTime(400, t);
    flt.frequency.exponentialRampToValueAtTime(7000, t + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.18, t + dur);
    g.gain.linearRampToValueAtTime(0, t + dur + 0.02);
    src.connect(flt).connect(g).connect(music);
    src.start(t);
    src.stop(t + dur + 0.05);
  }

  // 808: синус + перегруз, чтобы бас был слышен даже из динамиков ноутбука
  const bassDrive = ctx.createWaveShaper();
  bassDrive.curve = saturation(4);
  const bassTone = ctx.createBiquadFilter();
  bassTone.type = 'lowpass';
  bassTone.frequency.value = 1100;
  bassDrive.connect(bassTone).connect(tone);

  function bass(t: number, note: number, dur: number, octave: boolean) {
    const layers = octave ? [[note, 0.6], [note + 12, 0.2]] : [[note, 0.6]];
    for (const [n, peak] of layers) {
      const osc = ctx.createOscillator();
      osc.frequency.setValueAtTime(midi(n + 0.6), t);
      osc.frequency.exponentialRampToValueAtTime(midi(n), t + 0.04);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(peak, t + 0.006);
      g.gain.setValueAtTime(peak, t + Math.max(0.02, dur - 0.06));
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur + 0.04);
      osc.connect(g).connect(bassDrive);
      osc.start(t);
      osc.stop(t + dur + 0.08);
    }
  }

  function stab(t: number, notes: number[], vel: number) {
    const flt = ctx.createBiquadFilter();
    flt.type = 'lowpass';
    flt.frequency.setValueAtTime(3200, t);
    flt.frequency.exponentialRampToValueAtTime(700, t + 0.16);
    flt.Q.value = 3;
    const g = ctx.createGain();
    env(g, t, 0.06 * vel, 0.004, 0.17);
    flt.connect(g).connect(music);
    for (const n of notes) {
      for (const detune of [-9, 9]) {
        const osc = ctx.createOscillator();
        osc.type = 'sawtooth';
        osc.frequency.value = midi(n);
        osc.detune.value = detune;
        osc.connect(flt);
        osc.start(t);
        osc.stop(t + 0.25);
      }
    }
  }

  // Свистящая мелодия: синус со скольжением между нотами и вибрато
  function lead(t: number, note: number, dur: number) {
    const f = midi(note);
    const osc = ctx.createOscillator();
    osc.frequency.setValueAtTime(leadFreq || f, t);
    osc.frequency.exponentialRampToValueAtTime(f, t + 0.07);
    leadFreq = f;
    const vib = ctx.createOscillator();
    vib.frequency.value = 5.5;
    const vibAmt = ctx.createGain();
    vibAmt.gain.setValueAtTime(0, t);
    vibAmt.gain.linearRampToValueAtTime(14, t + Math.min(0.25, dur));
    vib.connect(vibAmt).connect(osc.detune);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.055, t + 0.03);
    g.gain.setValueAtTime(0.055, t + dur * 0.8);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    osc.connect(g).connect(music);
    osc.start(t);
    vib.start(t);
    osc.stop(t + dur + 0.02);
    vib.stop(t + dur + 0.02);
  }

  return {
    get level() {
      return level;
    },
    start() {
      if (running) return;
      running = true;
      step = 0;
      barsPlayed = 0;
      level = scrollLevel;
      nextTime = ctx.currentTime + 0.06;
      timer = window.setInterval(tick, 25);
    },
    stop() {
      running = false;
      clearInterval(timer);
    },
    setEnergy(x) {
      scrollLevel = Math.min(MAX_LEVEL, Math.floor(x * (MAX_LEVEL + 0.999)));
    },
    pulse() {
      const now = ctx.currentTime;
      let last = -1;
      for (const k of kicks) if (k <= now) last = k;
      if (last < 0) return 0;
      return Math.max(0, 1 - (now - last) / 0.28);
    },
  };
}

function saturation(k: number) {
  const n = 1024;
  const curve = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const x = (i / (n - 1)) * 2 - 1;
    curve[i] = Math.tanh(k * x) / Math.tanh(k);
  }
  return curve;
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
