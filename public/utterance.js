// Measure time in native-rate samples rather than on the UI thread. Keep half a
// second of pre-roll so the start of a word survives the speech confirmation.
export class Utterance {
  constructor(rate) {
    this.rate = rate;
    this.buffer = new Float32Array(30 * rate);
    this.reset();
  }
  reset() {
    this.pos = this.length = this.elapsed = this.silent = this.loud = 0;
    this.energy = this.frames = 0;
    this.speaking = false;
    this.finished = false;
    this.noise = 0.002;
  }
  push(input) {
    if (this.finished) return;
    const { rate, buffer } = this;
    const n = input.length;
    const first = Math.min(n,buffer.length-this.pos);
    buffer.set(input.subarray(0,first),this.pos);
    if (first < n) buffer.set(input.subarray(first),0);
    this.pos = (this.pos + n) % buffer.length;
    this.elapsed += n;
    this.length = Math.min(this.length+n, this.speaking ? buffer.length : Math.floor(rate/2));
    if (this.length >= buffer.length) {
      this.finished = true;
      return "audio";
    }

    for (const v of input) this.energy += v*v;
    this.frames += n;
    if (this.frames < rate * 0.02) return;
    const frames = this.frames;
    const rms = Math.sqrt(this.energy / frames);
    this.energy = this.frames = 0;
    if (!this.speaking) {
      if (rms >= Math.max(0.012, this.noise * 3)) this.loud += frames;
      else {
        this.noise += (rms - this.noise) * 0.05;
        this.loud = Math.max(0,this.loud - frames * 2);
      }
      if (this.loud >= rate * 0.12) {
        this.speaking = true;
        return "speech";
      }
      if (this.elapsed >= 30 * rate) {
        this.finished = true;
        return "timeout";
      }
      return;
    }
    if (rms >= Math.max(0.007, this.noise * 2)) {
      this.silent = 0;
    } else {
      this.silent += frames;
      if (this.silent >= 3 * rate) {
        this.finished = true;
        return "audio";
      }
    }
  }
  samples() {
    // Keep a short tail after speech, trimming the rest of the three quiet seconds.
    const {buffer, pos, length} = this;
    const count = length - Math.max(0, this.silent - Math.floor(this.rate * 0.25));
    const output = new Float32Array(count);
    const start = (pos - length + buffer.length) % buffer.length;
    const first = Math.min(count,buffer.length-start);
    output.set(buffer.subarray(start,start+first));
    if (first < count) output.set(buffer.subarray(0,count-first),first);
    return output;
  }
}
