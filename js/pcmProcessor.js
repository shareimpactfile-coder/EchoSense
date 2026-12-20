/**
 * AudioWorkletProcessor for low-latency, zero-retention rolling PCM capture.
 * Buffers ~0.975s (at least 16384 samples) in volatile RAM and posts a snapshot
 * every ~0.5s hop so YAMNet receives complete audio windows without saving anything.
 */

class PcmCollectorProcessor extends AudioWorkletProcessor {
  constructor() {
    super();
    // Ensure at least 16384 samples AND >= 0.975s at the hardware sample rate
    this.windowSize = Math.max(16384, Math.ceil(sampleRate * 0.975));
    this.hopSize = Math.max(8192, Math.floor(sampleRate * 0.48));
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
      this.ringBuffer[this.writeIndex] = channel[i];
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
