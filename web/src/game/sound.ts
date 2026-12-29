// Sounds made in the browser: the river, the radio and the siren. Off until the player asks.
export class Sound {
  private ctx: AudioContext;
  private river: GainNode;
  private out: GainNode;

  constructor() {
    this.ctx = new AudioContext();
    this.out = this.ctx.createGain();
    this.out.gain.value = 0.6;
    this.out.connect(this.ctx.destination);
    const seconds = 4;
    const buffer = this.ctx.createBuffer(1, this.ctx.sampleRate * seconds, this.ctx.sampleRate);
    const data = buffer.getChannelData(0);
    let low = 0;
    for (let i = 0; i < data.length; i++) {
      low = low * 0.985 + (Math.random() * 2 - 1) * 0.015;
      data[i] = low * 9;
    }
    const noise = this.ctx.createBufferSource();
    noise.buffer = buffer;
    noise.loop = true;
    const filter = this.ctx.createBiquadFilter();
    filter.type = "lowpass";
    filter.frequency.value = 420;
    this.river = this.ctx.createGain();
    this.river.gain.value = 0;
    noise.connect(filter).connect(this.river).connect(this.out);
    noise.start();
  }

  roar(level: number) {
    this.river.gain.setTargetAtTime(0.05 + level * 0.5, this.ctx.currentTime, 0.6);
  }

  private tone(from: number, to: number, start: number, length: number, volume: number, type: OscillatorType) {
    const t = this.ctx.currentTime + start;
    const wave = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    wave.type = type;
    wave.frequency.setValueAtTime(from, t);
    wave.frequency.linearRampToValueAtTime(to, t + length);
    gain.gain.setValueAtTime(0, t);
    gain.gain.linearRampToValueAtTime(volume, t + 0.03);
    gain.gain.setValueAtTime(volume, t + length - 0.05);
    gain.gain.linearRampToValueAtTime(0, t + length);
    wave.connect(gain).connect(this.out);
    wave.start(t);
    wave.stop(t + length);
  }

  play(kind: string) {
    if (kind === "dial") [0, 0.16].forEach((at) => this.tone(620, 620, at, 0.1, 0.08, "square"));
    else if (kind === "siren") {
      for (let i = 0; i < 3; i++) {
        this.tone(330, 560, i * 1.6, 0.8, 0.1, "sawtooth");
        this.tone(560, 330, i * 1.6 + 0.8, 0.8, 0.1, "sawtooth");
      }
    } else if (kind === "alarm") [0, 0.35, 0.7].forEach((at) => this.tone(880, 760, at, 0.22, 0.12, "triangle"));
    else if (kind === "call" || kind === "runner" || kind === "bridge") this.tone(440, 660, 0, 0.18, 0.09, "sine");
    else if (kind === "false") this.tone(520, 390, 0, 0.4, 0.08, "sine");
  }

  mute(quiet: boolean) {
    this.out.gain.setTargetAtTime(quiet ? 0 : 0.6, this.ctx.currentTime, 0.1);
  }
  close() {
    void this.ctx.close();
  }
}
