// Original instrumental loops. The server synthesizes each track once,
// when its audio URL is first requested.
export const tracks = [
  {
    id: 1,
    title: "Night Lines",
    artist: "Orbit Audio · Lo-fi",
    cover: "street",
    tempo: 88,
    root: 50,
    steps: [0, 7, 10, 14, 15, 12, 10, 7],
  },
  {
    id: 2,
    title: "Radio Sunset",
    artist: "Orbit Audio · House",
    cover: "sunset",
    tempo: 116,
    root: 53,
    steps: [12, 10, 7, 0, 3, 7, 12, 15],
  },
  {
    id: 3,
    title: "Cabin Windows",
    artist: "Orbit Audio · Ambient",
    cover: "cabin",
    tempo: 72,
    root: 48,
    steps: [0, 3, 7, 14, 12, 10, 15, 19],
  },
  {
    id: 4,
    title: "Day Trip",
    artist: "Orbit Audio · Beats",
    cover: "surf",
    tempo: 100,
    root: 55,
    steps: [7, 12, 3, 10, 7, 15, 12, 10],
  },
  {
    id: 5,
    title: "Violet Signal",
    artist: "Orbit Audio · Electronic",
    cover: "art",
    tempo: 108,
    root: 47,
    steps: [19, 15, 14, 12, 7, 10, 12, 3],
  },
];
const rate = 22050;
const sample = (note: number, t: number) =>
  Math.sin(Math.PI * 2 * 440 * 2 ** ((note - 69) / 12) * t);
const cache = new Map<number, Buffer>();
export function audio(id: number) {
  const spec = tracks.find((t) => t.id === id);
  if (!spec) return;
  const existing = cache.get(id);
  if (existing) return existing;
  const beat = 60 / spec.tempo;
  const size = Math.ceil(rate * beat * 32);
  const wav = Buffer.alloc(44 + size * 2);
  wav.write("RIFF");
  wav.writeUInt32LE(wav.length - 8, 4);
  wav.write("WAVEfmt ", 8);
  wav.writeUInt32LE(16, 16);
  wav.writeUInt16LE(1, 20);
  wav.writeUInt16LE(1, 22);
  wav.writeUInt32LE(rate, 24);
  wav.writeUInt32LE(2 * rate, 28);
  wav.writeUInt16LE(2, 32);
  wav.writeUInt16LE(16, 34);
  wav.write("data", 36);
  wav.writeUInt32LE(size * 2, 40);
  const notes = [0, -4, 3, -2];
  let seed = 123 + id;
  for (let i = 0; i < size; i++) {
    const t = i / rate,
      b = t / beat,
      bar = Math.floor(b / 4),
      degree = notes[(bar + id) % 4];
    const base = spec.root + degree,
      third = degree === 0 ? 3 : 4;
    const phase = t % (beat * 4),
      half = t % (beat / 2),
      step = Math.floor(b * 2);
    const pad =
      (sample(base, phase) +
        sample(base + third, phase) +
        sample(base + 7, phase) +
        0.45 * sample(base + 14, phase)) *
      Math.sin((Math.PI * phase) / (beat * 4));
    const lead = spec.root + 12 + spec.steps[(step + bar * 2) % 8];
    const pluck =
      (sample(lead, half) + 0.22 * sample(lead + 12, half)) *
      Math.exp(-half * 10) *
      Math.min(1, half * 160) *
      Math.min(1, (beat / 2 - half) * 160);
    const bass =
      sample(base - 12, phase) *
      Math.min(1, phase * 18, (beat * 4 - phase) * 25);
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    const noise = seed / 2147483648 - 1;
    const u = t % beat,
      kick =
        Math.sin(2 * Math.PI * (49 * u + 2.6 * (1 - Math.exp(-u * 30)))) *
        Math.exp(-u * 13);
    const drum =
      (id === 3 ? 0 : 0.18) *
      (kick * (id === 2 || Math.floor(b) % 2 === 0 ? 1 : 0.2) +
        noise *
          (0.28 * Math.exp(-half * 55) +
            0.65 * Math.exp(-Math.abs((t % (beat * 2)) - beat) * 27)));
    const env = Math.min(1, t * 3, (size - i) / (rate * 0.9));
    wav.writeInt16LE(
      Math.round(
        Math.tanh(0.105 * pad + 0.26 * pluck + 0.22 * bass + drum) *
          env *
          31000,
      ),
      44 + 2 * i,
    );
  }
  cache.set(id, wav);
  return wav;
}
