/**
 * Музыка сайта: тёмный энергичный хип-хоп бит, который собирается кодом прямо в браузере.
 * Никаких файлов и чужих сэмплов — значит, никаких авторских прав.
 *
 * До минор, 90 BPM, 8 тактов по кругу: Cm — Cm — Ab — G | Cm — Cm — Fm — G.
 * Всегда на полной энергии с первой секунды:
 *   — тяжёлая бочка (тело + щелчок + саб), снейр с хлопком и реверберацией;
 *   — хэты шестнадцатыми со свингом, дроби тридцать вторыми, открытый хэт;
 *   — 808-бас со скольжением между нотами;
 *   — тёмные стабы электропиано (FM), высокий «колокольный» рифф, низкий пэд;
 *   — лёгкий треск винила;
 *   — сбивка в конце каждых 4 тактов, раз в 8 тактов — «провал» на полтакта и удар тарелки.
 *
 * Аудио создаётся только после клика: до этого ничего не грузится и не играет.
 */

const VOLUME = 0.85;
const FADE_IN = 0.5;
const FADE_OUT = 0.4;

export interface Player {
  readonly playing: boolean;
  play(): void;
  pause(): void;
  /** Уровни громкости 0..1 по полосам — для волны в плеере */
  levels(bands: number): number[];
}

let instance: Promise<Player> | null = null;
let pulseFn: () => number = () => 0;

/** Один плеер на весь сайт */
export function getPlayer(): Promise<Player> {
  instance ??= createPlayer();
  return instance;
}

/** 0..1 — «удар» бочки прямо сейчас. Фон и свет на 3D-буквах бьют в такт. */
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
  const beat = beatEngine(ctx, master);
  pulseFn = () => (playing ? beat.pulse() : 0);

  return {
    get playing() {
      return playing;
    },
    play() {
      clearTimeout(suspendTimer);
      playing = true;
      ctx.resume();
      beat.start();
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
        beat.stop();
        ctx.suspend();
      }, FADE_OUT * 1000 + 50);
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

function beatEngine(ctx: AudioContext, out: AudioNode) {
  const BPM = 90;
  const STEP = 60 / BPM / 4; // шестнадцатая
  const SWING = 0.12;
  const BARS = 8;

  /* ---------- Микшер ---------- */
  // Всё → компрессор («склейка») → лимитер → выход
  const glue = ctx.createDynamicsCompressor();
  glue.threshold.value = -16;
  glue.ratio.value = 4;
  glue.attack.value = 0.005;
  glue.release.value = 0.12;
  const limiter = ctx.createDynamicsCompressor();
  limiter.threshold.value = -2.5;
  limiter.ratio.value = 20;
  limiter.attack.value = 0.001;
  limiter.release.value = 0.06;
  glue.connect(limiter).connect(out);

  // Барабаны — через перегруз, чтобы били плотно
  const drums = ctx.createGain();
  const drumDrive = ctx.createWaveShaper();
  drumDrive.curve = saturation(2.6);
  drums.connect(drumDrive).connect(glue);

  // Музыка — чуть глуше, чтобы не спорила с барабанами
  const music = ctx.createGain();
  const musicTone = ctx.createBiquadFilter();
  musicTone.type = 'lowpass';
  musicTone.frequency.value = 6500;
  music.connect(musicTone).connect(glue);

  // Реверберация (сгенерированное «помещение») для снейра и клавиш
  const verb = ctx.createConvolver();
  verb.buffer = impulse(ctx, 1.8);
  const verbIn = ctx.createGain();
  const verbOut = ctx.createGain();
  verbOut.gain.value = 0.35;
  verbIn.connect(verb).connect(verbOut).connect(glue);

  const noise = makeNoise(ctx);

  /* ---------- Партии: 16 шагов в такте ---------- */
  const KICK = [
    [0, 3, 7, 10],
    [0, 6, 10, 11],
    [0, 3, 7, 10],
    [0, 6, 9, 14],
  ];
  const GHOST = [[7, 15], [9, 14], [7, 15], [11]];
  const ROOT = [36, 36, 32, 31, 36, 36, 29, 31]; // C C Ab G | C C F G
  // 808: [шаг, сдвиг от корня, длина в шагах]
  const BASS: [number, number, number][][] = [
    [[0, 0, 3], [3, 0, 3], [7, 0, 2], [10, 12, 2], [12, 0, 4]],
    [[0, 0, 5], [6, 3, 3], [10, 0, 1], [11, 7, 5]],
    [[0, 0, 3], [3, 0, 3], [7, 0, 2], [10, 12, 2], [12, 0, 4]],
    [[0, 0, 5], [6, 0, 3], [9, -2, 3], [14, -1, 2]],
  ];
  const CHORD: number[][] = [
    [48, 51, 55, 58], // Cm7
    [48, 51, 55, 58],
    [44, 48, 51, 55], // Abmaj7
    [43, 47, 50, 53], // G7
    [48, 51, 55, 58],
    [48, 51, 55, 60],
    [41, 44, 48, 51], // Fm7
    [43, 47, 50, 55],
  ];
  const STABS = [0, 3, 6, 10, 13]; // клавиши — короткие удары на синкопах
  // Высокий рифф на 2 такта: только C, Eb, G — тёмно звучит над всеми аккордами круга
  const RIFF: [number, number][] = [
    [0, 72], [3, 75], [6, 79], [8, 75], [11, 79], [14, 75],
    [16, 72], [19, 75], [22, 79], [24, 84], [27, 79], [30, 75],
  ];

  let step = 0;
  let nextTime = 0;
  let timer = 0;
  let running = false;
  let bassFreq = 0;
  const kicks: number[] = [];

  const human = () => 0.88 + Math.random() * 0.12;

  function schedule(s: number, t: number) {
    const bar = Math.floor(s / 16) % BARS;
    const pat = bar % 4;
    const i = s % 16;
    const dropBar = bar === BARS - 1; // каждый 8-й такт — провал во второй половине
    const dropped = dropBar && i >= 8;

    if (i === 0 && bar === 0) crash(t, 1);

    /* Барабаны */
    if (!dropped && KICK[pat].includes(i)) kick(t, i === 0 ? 1 : 0.92 * human());
    if (i === 4 || i === 12) snare(t, human());
    if (!dropped && GHOST[pat].includes(i)) snare(t, 0.2 * human(), true);
    if (pat === 3 && !dropBar && i >= 13) snare(t, 0.3 + (i - 13) * 0.18, true); // сбивка
    if (dropBar && i >= 12) snare(t, 0.35 + (i - 12) * 0.16, true);

    // Хэты: шестнадцатые; на каждом втором такте — дроби тридцать вторыми
    const hv = (i % 4 === 0 ? 0.42 : i % 2 === 0 ? 0.3 : 0.18) * human();
    if (i === 14 && pat % 2 === 0) hat(t, 0.32, 0.24); // открытый
    else if (pat % 2 === 1 && (i === 6 || i === 7 || i === 14 || i === 15)) {
      hat(t, hv, 0.035);
      hat(t + STEP / 2, hv * 0.7, 0.03);
    } else hat(t, hv, 0.04);
    if (i % 4 === 2) shaker(t, 0.14);

    /* 808 */
    if (!dropped) for (const [at, off, len] of BASS[pat]) if (at === i) bass(t, ROOT[bar] + off, len * STEP);

    /* Клавиши, рифф, пэд, винил */
    if (STABS.includes(i)) keys(t, CHORD[bar], i === 0 ? 1 : 0.7);
    for (const [at, note] of RIFF) if (at === (bar % 2) * 16 + i) bell(t, note);
    if (i === 0) pad(t, CHORD[bar], STEP * 16);
    if (Math.random() < 0.35) crackle(t);
  }

  function tick() {
    while (nextTime < ctx.currentTime + 0.12) {
      const swing = step % 2 === 1 ? STEP * SWING : 0;
      schedule(step, nextTime + swing);
      nextTime += STEP;
      step = (step + 1) % (16 * BARS);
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

  function tone(t: number, dest: AudioNode, type: OscillatorType, f0: number, f1: number, sweep: number, peak: number, decay: number) {
    const osc = ctx.createOscillator();
    osc.type = type;
    osc.frequency.setValueAtTime(f0, t);
    osc.frequency.exponentialRampToValueAtTime(f1, t + sweep);
    const g = ctx.createGain();
    env(g, t, peak, 0.002, decay);
    osc.connect(g).connect(dest);
    osc.start(t);
    osc.stop(t + decay + 0.05);
  }

  function kick(t: number, vel: number) {
    kicks.push(t);
    tone(t, drums, 'sine', 180, 50, 0.08, vel * 0.95, 0.38); // тело
    tone(t, drums, 'sine', 60, 42, 0.2, vel * 0.5, 0.5); // саб
    tone(t, drums, 'square', 900, 200, 0.012, vel * 0.08, 0.012); // щелчок
    noiseHit(t, drums, 'highpass', 3000, 0.7, vel * 0.3, 0.01);
  }

  function snare(t: number, vel: number, ghost = false) {
    noiseHit(t, drums, 'bandpass', 1900, 0.7, vel * 0.6, ghost ? 0.07 : 0.22);
    noiseHit(t, drums, 'highpass', 6000, 0.7, vel * 0.25, ghost ? 0.04 : 0.13);
    tone(t, drums, 'triangle', 230, 170, 0.06, vel * 0.4, ghost ? 0.05 : 0.1);
    if (!ghost) {
      // Хлопок поверх снейра: три щелчка и хвост; часть звука — в реверберацию
      for (const d of [0, 0.01, 0.021]) noiseHit(t + d, drums, 'bandpass', 1300, 1.3, vel * 0.32, 0.018);
      noiseHit(t + 0.028, drums, 'bandpass', 1300, 1, vel * 0.24, 0.17);
      noiseHit(t, verbIn, 'bandpass', 2000, 0.6, vel * 0.5, 0.2);
    }
  }

  function hat(t: number, vel: number, decay: number) {
    noiseHit(t, drums, 'highpass', 8500, 0.8, vel * 0.4, decay);
  }

  function shaker(t: number, vel: number) {
    noiseHit(t, drums, 'bandpass', 7000, 1.4, vel * 0.3, 0.045);
  }

  function crash(t: number, vel: number) {
    noiseHit(t, music, 'highpass', 4500, 0.5, vel * 0.14, 1.8);
    noiseHit(t, verbIn, 'highpass', 5000, 0.5, vel * 0.12, 1.2);
  }

  // Треск винила: редкие тихие щелчки
  function crackle(t: number) {
    noiseHit(t + Math.random() * STEP, music, 'highpass', 2500 + Math.random() * 4000, 2, 0.02 + Math.random() * 0.04, 0.004);
  }

  // 808: синус с перегрузом, скользит от предыдущей ноты к новой
  const bassDrive = ctx.createWaveShaper();
  bassDrive.curve = saturation(3.5);
  const bassLp = ctx.createBiquadFilter();
  bassLp.type = 'lowpass';
  bassLp.frequency.value = 900;
  bassDrive.connect(bassLp).connect(glue);

  function bass(t: number, note: number, dur: number) {
    const f = midi(note);
    const osc = ctx.createOscillator();
    osc.frequency.setValueAtTime(bassFreq && Math.abs(bassFreq - f) > 1 ? bassFreq : f * 1.03, t);
    osc.frequency.exponentialRampToValueAtTime(f, t + 0.06);
    bassFreq = f;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.7, t + 0.005);
    g.gain.setValueAtTime(0.7, t + Math.max(0.02, dur - 0.05));
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur + 0.05);
    osc.connect(g).connect(bassDrive);
    osc.start(t);
    osc.stop(t + dur + 0.08);
  }

  // FM-голос: несущая + модулятор, глубина модуляции быстро гаснет
  function fm(t: number, f: number, ratio: number, index: number, fall: number, dest: GainNode, len: number) {
    const car = ctx.createOscillator();
    car.frequency.value = f;
    const mod = ctx.createOscillator();
    mod.frequency.value = f * ratio;
    const depth = ctx.createGain();
    depth.gain.setValueAtTime(f * index, t);
    depth.gain.exponentialRampToValueAtTime(f * 0.05, t + fall);
    mod.connect(depth).connect(car.frequency);
    car.connect(dest);
    car.start(t);
    mod.start(t);
    car.stop(t + len);
    mod.stop(t + len);
  }

  // Электропиано: короткий стаккато-аккорд
  function keys(t: number, notes: number[], vel: number) {
    const g = ctx.createGain();
    env(g, t, 0.05 * vel, 0.003, 0.32);
    g.connect(music);
    g.connect(verbIn);
    for (const n of notes) fm(t, midi(n + 12), 2, 1.6, 0.25, g, 0.4);
  }

  // Колокольчик: нецелое соотношение частот — холодный, тёмный звук
  function bell(t: number, note: number) {
    const g = ctx.createGain();
    env(g, t, 0.028, 0.004, 0.7);
    g.connect(music);
    g.connect(verbIn);
    fm(t, midi(note), 3.5, 2, 0.6, g, 0.8);
  }

  // Пэд: низкие расстроенные пилы под фильтром — «темнота» под всем битом
  function pad(t: number, notes: number[], dur: number) {
    const flt = ctx.createBiquadFilter();
    flt.type = 'lowpass';
    flt.frequency.value = 700;
    flt.Q.value = 0.7;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(0.022, t + 0.3);
    g.gain.setValueAtTime(0.022, t + dur - 0.2);
    g.gain.linearRampToValueAtTime(0.0001, t + dur + 0.1);
    flt.connect(g).connect(music);
    for (const n of notes.slice(0, 3)) {
      for (const d of [-12, 12]) {
        const osc = ctx.createOscillator();
        osc.type = 'sawtooth';
        osc.frequency.value = midi(n);
        osc.detune.value = d;
        osc.connect(flt);
        osc.start(t);
        osc.stop(t + dur + 0.15);
      }
    }
  }

  return {
    start() {
      if (running) return;
      running = true;
      step = 0;
      bassFreq = 0;
      nextTime = ctx.currentTime + 0.06;
      timer = window.setInterval(tick, 25);
    },
    stop() {
      running = false;
      clearInterval(timer);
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

// «Помещение» для реверберации: затухающий стерео-шум
function impulse(ctx: AudioContext, seconds: number) {
  const len = Math.floor(ctx.sampleRate * seconds);
  const buffer = ctx.createBuffer(2, len, ctx.sampleRate);
  for (let c = 0; c < 2; c++) {
    const d = buffer.getChannelData(c);
    for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len) ** 3;
  }
  return buffer;
}

function midi(n: number) {
  return 440 * 2 ** ((n - 69) / 12);
}
