/**
 * AudioWorkletProcessor for low-latency, zero-retention rolling PCM capture.
 * Dynamically sizes the ring buffer to exactly 0.975s at the AudioContext sample rate
 * (e.g. 46,800 samples at 48 kHz) and emits 50% overlapping 0.5s sliding hops for YAMNet.
 */

class PcmCollectorProcessor extends AudioWorkletProcessor {
  constructor() {
    super();
    this.windowSize = Math.ceil(sampleRate * 0.975);
    this.hopSize = Math.floor(sampleRate * 0.5);
    this.ringBuffer = new Float32Array(this.windowSize);
    this.writeIndex = 0;
    this.totalWritten = 0;
    this.samplesSinceEmit = 0;
  }

  process(inputs) {
    const input = inputs[0];
    if (!input || input.length === 0) {
      return true;
    }

    const channel = input[0];
    if (!channel || channel.length === 0) {
      return true;
    }

    const len = channel.length;
    for (let i = 0; i < len; i++) {
      // Soft-clamp boosted pre-amp samples to [-1.0, 1.0] for TFLite safety
      const s = channel[i];
      this.ringBuffer[this.writeIndex] = s > 1 ? 1 : s < -1 ? -1 : s;
      this.writeIndex = (this.writeIndex + 1) % this.windowSize;
    }

    this.totalWritten = Math.min(this.windowSize, this.totalWritten + len);
    this.samplesSinceEmit += len;

    if (this.totalWritten >= this.windowSize && this.samplesSinceEmit >= this.hopSize) {
      this.samplesSinceEmit = 0;

      // Linearize rolling ring buffer in chronological order
      const pcmChunk = new Float32Array(this.windowSize);
      const firstPartLen = this.windowSize - this.writeIndex;
      pcmChunk.set(this.ringBuffer.subarray(this.writeIndex), 0);
      if (this.writeIndex > 0) {
        pcmChunk.set(this.ringBuffer.subarray(0, this.writeIndex), firstPartLen);
      }

      // Compute RMS in-thread for fast telemetry
      let sumSq = 0;
      for (let i = 0; i < pcmChunk.length; i++) {
        sumSq += pcmChunk[i] * pcmChunk[i];
      }
      const rms = Math.sqrt(sumSq / pcmChunk.length);

      // Transfer underlying ArrayBuffer to main thread (zero-copy, overwritten next cycle)
      this.port.postMessage(
        {
          pcm: pcmChunk,
          sampleRate,
          rms,
        },
        [pcmChunk.buffer]
      );
    }

    return true;
  }
}

registerProcessor('pcm-collector-processor', PcmCollectorProcessor);
