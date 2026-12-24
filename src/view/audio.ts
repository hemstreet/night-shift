// Everything you hear is made here, from oscillators and noise. No files.

const EFFECTS_LEVEL = 0.5;
const MUSIC_LEVEL = 0.34;

let context: AudioContext | null = null;
let effects: GainNode;
let musicFilter: BiquadFilterNode;
let musicDip: GainNode;
let noise: AudioBuffer;
let volume = 0.8;
const lastPlayed: Record<string, number> = {};

function wire(audio: AudioContext): void {
  const squeeze = audio.createDynamicsCompressor();
  const under = audio.createGain();
  effects = audio.createGain();
  effects.gain.value = EFFECTS_LEVEL * volume;
  effects.connect(squeeze);
  squeeze.connect(audio.destination);
  musicFilter = audio.createBiquadFilter();
  musicFilter.type = 'lowpass';
  musicFilter.frequency.value = 5000;
  musicDip = audio.createGain();
  under.gain.value = MUSIC_LEVEL;
  musicFilter.connect(musicDip);
  musicDip.connect(under);
  under.connect(effects);
  noise = audio.createBuffer(1, audio.sampleRate * 0.5, audio.sampleRate);
  const samples = noise.getChannelData(0);
  for (let i = 0; i < samples.length; i++) samples[i] = Math.random() * 2 - 1;
}

/** Browsers allow sound only after a touch, so every touch calls this. */
export function unlock(): void {
  try {
    if (!context) {
      context = new AudioContext();
      wire(context);
    }
    if (context.state !== 'running') context.resume().catch(() => {});
  } catch {
    // The game plays fine silent.
  }
}

export function suspend(): void {
  context?.suspend().catch(() => {});
  beat = -1;
}

/** 0 is silent, 1 is as loud as it gets. */
export function setVolume(share: number): void {
  volume = share;
  if (context) effects.gain.value = EFFECTS_LEVEL * share;
}

/** The music steps back for a moment, so the big sounds land. */
function duck(to: number, seconds: number): void {
  if (!context) return;
  const now = context.currentTime;
  musicDip.gain.cancelScheduledValues(now);
  musicDip.gain.setValueAtTime(1, now);
  musicDip.gain.linearRampToValueAtTime(to, now + 0.02);
  musicDip.gain.linearRampToValueAtTime(1, now + 0.02 + seconds);
}

/** False if there is no sound yet, or the same sound has only just started. */
function ready(name: string, gap: number): boolean {
  if (!context || context.state !== 'running') return false;
  if (context.currentTime - (lastPlayed[name] ?? -9) < gap) return false;
  lastPlayed[name] = context.currentTime;
  return true;
}

type Note = {
  wave: OscillatorType;
  from: number;
  to?: number;
  lasts: number;
  loud: number;
  after?: number;
};

function note(
  { wave, from, to = from, lasts, loud, after = 0 }: Note,
  output: AudioNode = effects,
) {
  const audio = context!;
  const start = audio.currentTime + after;
  const voice = audio.createOscillator();
  const level = audio.createGain();
  voice.type = wave;
  voice.frequency.setValueAtTime(from, start);
  voice.frequency.exponentialRampToValueAtTime(to, start + lasts);
  level.gain.setValueAtTime(loud, start);
  level.gain.exponentialRampToValueAtTime(0.001, start + lasts);
  voice.connect(level);
  level.connect(output);
  voice.start(start);
  voice.stop(start + lasts);
}

function hiss(from: number, lasts: number, loud: number, after = 0, output: AudioNode = effects) {
  const audio = context!;
  const start = audio.currentTime + after;
  const source = audio.createBufferSource();
  const filter = audio.createBiquadFilter();
  const level = audio.createGain();
  source.buffer = noise;
  filter.type = 'lowpass';
  filter.frequency.setValueAtTime(from, start);
  filter.frequency.exponentialRampToValueAtTime(80, start + lasts);
  level.gain.setValueAtTime(loud, start);
  level.gain.exponentialRampToValueAtTime(0.001, start + lasts);
  source.connect(filter);
  filter.connect(level);
  level.connect(output);
  source.start(start);
  source.stop(start + lasts);
}

const tune = (wave: OscillatorType, pitches: number[], gap: number, lasts: number, loud: number) =>
  pitches.forEach((from, i) => note({ wave, from, lasts, loud, after: i * gap }));

export const sounds = {
  shoot(who: number): void {
    if (!ready(`shoot${who}`, 0.05)) return;
    if (who === 0) note({ wave: 'square', from: 440, to: 300, lasts: 0.05, loud: 0.05 });
    if (who === 1) note({ wave: 'triangle', from: 520, to: 220, lasts: 0.13, loud: 0.2 });
    if (who === 2) note({ wave: 'sine', from: 180, to: 330, lasts: 0.18, loud: 0.2 });
  },
  crumble(): void {
    if (ready('crumble', 0.05))
      note({ wave: 'triangle', from: 420, to: 160, lasts: 0.09, loud: 0.3 });
  },
  blast(): void {
    if (!ready('blast', 0.1)) return;
    hiss(1100, 0.3, 0.55);
    note({ wave: 'sine', from: 120, to: 40, lasts: 0.25, loud: 0.5 });
  },
  blocked(): void {
    if (ready('blocked', 0.16))
      note({ wave: 'square', from: 1250, to: 900, lasts: 0.05, loud: 0.06 });
  },
  hat(): void {
    if (!ready('hat', 0.2)) return;
    note({ wave: 'triangle', from: 1150, to: 760, lasts: 0.3, loud: 0.26 });
    note({ wave: 'sine', from: 2480, to: 2100, lasts: 0.22, loud: 0.12 });
    note({ wave: 'square', from: 150, to: 70, lasts: 0.1, loud: 0.15 });
  },
  fell(): void {
    if (!ready('fell', 0.3)) return;
    duck(0.2, 0.9);
    tune('triangle', [392, 330, 262], 0.12, 0.24, 0.2);
    note({ wave: 'sine', from: 90, to: 35, lasts: 0.4, loud: 0.5 });
  },
  gotOut(): void {
    if (ready('out', 0.12)) note({ wave: 'sawtooth', from: 160, to: 70, lasts: 0.2, loud: 0.36 });
  },
  rattle(): void {
    if (!ready('rattle', 0.5)) return;
    for (let i = 0; i < 7; i++) hiss(1500, 0.07, 0.22, i * 0.11);
    tune('square', [880, 880, 880], 0.25, 0.08, 0.06);
  },
  open(): void {
    if (!ready('open', 0.25)) return;
    hiss(1700, 0.35, 0.35);
    note({ wave: 'sawtooth', from: 70, to: 180, lasts: 0.3, loud: 0.16 });
  },
  /** The start of a shift, and every GO after it. */
  go(): void {
    if (!ready('go', 0.15)) return;
    hiss(3200, 0.05, 0.5);
    note({ wave: 'square', from: 150, to: 70, lasts: 0.07, loud: 0.4 });
    tune('triangle', [784, 1175], 0.07, 0.2, 0.26);
  },
  /** While a checkpoint is dragged: a tick for every half metre the walk gets longer or shorter. */
  dragTick(metres: number): void {
    if (!ready('drag', 0.05)) return;
    const from = 700 + (metres % 4) * 60;
    note({ wave: 'triangle', from, to: from * 1.08, lasts: 0.03, loud: 0.06 });
  },
  orderGiven(): void {
    if (ready('done', 0.05)) tune('triangle', [520, 780], 0.05, 0.1, 0.2);
  },
  /** Orders taken away, by hand or by Undo, or a fifth checkpoint refused. */
  orderGone(): void {
    if (ready('gone', 0.05))
      note({ wave: 'triangle', from: 520, to: 200, lasts: 0.16, loud: 0.16 });
  },
  flag(isUp: boolean): void {
    if (ready('flag', 0.05)) tune('square', isUp ? [660, 990] : [660, 440], 0.06, 0.07, 0.09);
  },
  press(): void {
    if (ready('press', 0.05)) note({ wave: 'triangle', from: 520, to: 660, lasts: 0.1, loud: 0.2 });
  },
  stampAim(): void {
    if (ready('aim', 0.3)) note({ wave: 'sawtooth', from: 220, to: 210, lasts: 0.14, loud: 0.12 });
  },
  stamp(): void {
    if (!ready('stamp', 0.2)) return;
    hiss(700, 0.2, 0.6);
    note({ wave: 'sine', from: 110, to: 35, lasts: 0.3, loud: 0.7 });
  },
  lost(): void {
    if (!ready('end', 0.5)) return;
    duck(0, 1.2);
    tune('triangle', [392, 370, 349, 262], 0.14, 0.32, 0.24);
  },
  covered(): void {
    if (!ready('end', 0.5)) return;
    duck(0.1, 1.4);
    tune('triangle', [523, 659, 784, 1047, 784, 1047, 1319], 0.11, 0.35, 0.24);
  },
};

// The night shift's radio: a machine loop in D minor. Trouble adds machinery.

const BEAT = 0.25;
const BASS = [73.4, 73.4, 58.3, 65.4, 73.4, 87.3, 58.3, 55];
const MELODY = [12, -1, 15, 14, -1, 12, 7, -1, 10, -1, 12, 10, 7, -1, 3, -1];
let beat = -1;
let nextAt = 0;
let openness = 5000;

const semitones = (count: number) => 2 ** (count / 12);

function playBeat(number: number, heat: number, after: number): void {
  const step = number % 8;
  const root = BASS[(number >> 3) % 8];
  const late = after + (step % 2 ? BEAT * 0.14 : 0); // the off-beats drag a little, like the staff
  const add = (one: Note) => note({ ...one, after: one.after ?? late }, musicFilter);
  if (step % 2 === 0 || heat > 0.6) {
    add({ wave: 'triangle', from: root, lasts: 0.23, loud: step % 4 ? 0.17 : 0.27 });
  }
  if (step === 0 || (step === 4 && heat > 0.2)) {
    add({ wave: 'sine', from: 118, to: 42, lasts: 0.16, loud: 0.42 });
  }
  if (step === 6 && heat < 0.35) add({ wave: 'square', from: 1870, lasts: 0.03, loud: 0.02 });
  if (heat > 0.3 && step % 4 === 2) hiss(2600, 0.1, 0.2, after, musicFilter);
  if (heat > 0.45) hiss(6500, 0.035, step % 2 ? 0.1 : 0.05, late, musicFilter);
  const pitch = MELODY[number % 16];
  if (pitch >= 0 && heat > 0.05) {
    add({ wave: 'triangle', from: 293.6 * semitones(pitch), lasts: 0.3, loud: 0.07 });
  }
}

/** Call every frame. heat, 0 to 1: how bad it is out there. isFar: heard through a wall, while planning. */
export function music(heat: number, isFar: boolean): void {
  if (!context || context.state !== 'running') return;
  const now = context.currentTime;
  const open = isFar ? 420 : 5000;
  if (open !== openness) {
    openness = open;
    musicFilter.frequency.setTargetAtTime(open, now, 0.08);
  }
  if (beat < 0 || nextAt < now - 0.5) {
    beat = 0;
    nextAt = now + 0.06;
  }
  while (nextAt < now + 0.2) {
    playBeat(beat++, heat, nextAt - now);
    nextAt += BEAT;
  }
}
