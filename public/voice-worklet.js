import { Utterance } from "./utterance.js";

class VoiceProcessor extends AudioWorkletProcessor {
  constructor() {
    super();
    this.turn = new Utterance(sampleRate);
    this.port.onmessage = ({data}) => {
      if (data !== "listen") return;
      this.turn.reset();
      this.last = "";
      this.listening = true;
    };
  }
  process(inputs) {
    // Never copy mic input to the speaker output.
    if (!this.listening) return true;
    const frame = inputs[0]?.[0];
    if (!frame) return true;
    const type = this.turn.push(frame);
    if (type === "audio" || type === "timeout") {
      this.listening = false;
      const samples = type === "audio" ? this.turn.samples() : null;
      this.port.postMessage({type,samples}, samples ? [samples.buffer] : []);
    } else {
      const {speaking,silent,length,elapsed} = this.turn;
      const seconds = Math.ceil(30 - (speaking ? length : elapsed)/sampleRate);
      const quiet = Math.floor(silent/sampleRate);
      const key = (speaking ? 1000 : 0) + seconds*10 + quiet;
      if (this.last !== key) {
        this.port.postMessage({type:"tick",speaking,seconds,quiet});
        this.last = key;
      }
    }
    return true;
  }
}
registerProcessor("breeze-voice",VoiceProcessor);
