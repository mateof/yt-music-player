const SECONDS = 12;
const HEADROOM = 0.2;
const FOLLOW = 0.025;

class ScratchProcessor extends AudioWorkletProcessor {
  constructor() {
    super();
    this.size = Math.floor(SECONDS * sampleRate);
    this.tape = [new Float32Array(this.size), new Float32Array(this.size)];
    this.written = 0;
    this.recording = false;
    this.stopped = false;
    this.held = false;
    this.base = 0;
    this.target = 0;
    this.needle = 0;
    this.speed = 0;
    this.gain = 0;
    this.port.onmessage = ({ data }) => {
      if (data.stop) this.stopped = true;
      if (data.recording !== undefined) this.recording = data.recording;
      if (data.held !== undefined) {
        this.held = data.held;
        if (data.held) {
          this.base = this.target = this.needle = Math.max(0, this.written - HEADROOM * sampleRate);
          this.speed = 0;
        }
      }
      if (data.offset !== undefined) this.target = this.base + data.offset * sampleRate;
    };
  }

  process(inputs, outputs) {
    if (this.stopped) return false;
    const input = inputs[0];
    const output = outputs[0];
    const frames = output[0].length;

    if (this.recording && input.length > 0) {
      for (let i = 0; i < frames; i++) {
        const at = (this.written + i) % this.size;
        this.tape[0][at] = input[0][i];
        this.tape[1][at] = (input[1] || input[0])[i];
      }
      this.written += frames;
    }
    if (!this.held && this.gain < 0.0001) return true;

    const pull = 1 / (FOLLOW * sampleRate);
    const last = Math.max(0, this.written - 2);
    const first = Math.max(0, this.written - this.size + frames);
    const target = Math.min(last, Math.max(first, this.target));
    for (let i = 0; i < frames; i++) {
      this.speed += ((target - this.needle) * pull - this.speed) * 4 * pull;
      this.needle = Math.min(last, Math.max(first, this.needle + this.speed));
      const wanted = this.held ? Math.min(1, Math.abs(this.speed) * 8) : 0;
      this.gain += (wanted - this.gain) * 0.01;
      const whole = Math.floor(this.needle);
      const part = this.needle - whole;
      const a = whole % this.size;
      const b = (whole + 1) % this.size;
      for (let ch = 0; ch < output.length; ch++) {
        const tape = this.tape[Math.min(ch, 1)];
        output[ch][i] = (tape[a] + (tape[b] - tape[a]) * part) * this.gain;
      }
    }
    return true;
  }
}

registerProcessor('scratch', ScratchProcessor);
