/**
 * DSP & Audio Acquisition Layer
 * Captures live microphone audio via Web Audio API, drives a 60fps AnalyserNode
 * for FFT spectrogram visualization, and buffers rolling PCM windows (~0.975s+)
 * using AudioWorkletNode (with automatic ScriptProcessorNode fallback).
 *
 * Also includes a Web Audio synthesizer for the Judge Demo & Test Lab.
 */

export class AudioEngine {
  /**
   * @param {Object} [options]
   * @param {Function} [options.onPcmChunk] Callback({ pcm: Float32Array, sampleRate: number, rms: number })
   * @param {Function} [options.onStateChange] Callback({ running: boolean, mode: 'worklet'|'script'|'idle', sampleRate: number })
   * @param {Function} [options.onError] Callback(Error)
   */
  constructor(options = {}) {
    this.onPcmChunk = options.onPcmChunk || null;
    this.onStateChange = options.onStateChange || null;
    this.onError = options.onError || null;

    this.audioCtx = null;
    this.analyser = null;
    this.mediaStream = null;
    this.sourceNode = null;
    this.workletNode = null;
    this.scriptNode = null;
    this.silentGain = null;

    this.isRunning = false;
    this.captureMode = 'idle'; // 'worklet' | 'script' | 'idle'
    this.sampleRate = 48000;

    // Demo synthesizer state
    this.synthCtx = null;
    this.synthAnalyser = null;
    this.synthStopTimer = null;
    this.activeSynthNodes = [];
    this.activeSynthType = null;
    this.onSynthStateChange = options.onSynthStateChange || null;

    // Reusable FFT buffers to avoid GC pressure at 60fps
    this._freqData = null;
    this._timeData = null;
  }

  /**
   * Ensure an AudioContext + AnalyserNode exists for visualization (used by synth when mic is off).
   */
  _ensureSynthContext() {
    if (this.isRunning && this.audioCtx && this.analyser) {
      return { ctx: this.audioCtx, analyser: this.analyser };
    }
    if (!this.synthCtx) {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      this.synthCtx = new AudioCtx();
      this.synthAnalyser = this.synthCtx.createAnalyser();
      this.synthAnalyser.fftSize = 1024;
      this.synthAnalyser.smoothingTimeConstant = 0.72;
      this.synthAnalyser.minDecibels = -95;
      this.synthAnalyser.maxDecibels = -15;
    }
    if (this.synthCtx.state === 'suspended') {
      this.synthCtx.resume().catch(() => {});
    }
    return { ctx: this.synthCtx, analyser: this.synthAnalyser };
  }

  /**
   * Returns the currently active AnalyserNode + sampleRate for the spectrogram.
   */
  getActiveAnalyser() {
    if (this.isRunning && this.analyser && this.audioCtx) {
      return { analyser: this.analyser, sampleRate: this.audioCtx.sampleRate };
    }
    if (this.activeSynthType && this.synthAnalyser && this.synthCtx) {
      return { analyser: this.synthAnalyser, sampleRate: this.synthCtx.sampleRate };
    }
    return null;
  }

  /**
   * Reads latest FFT byte magnitudes and RMS level (dBFS) without allocating arrays.
   */
  readAnalysisFrame() {
    const active = this.getActiveAnalyser();
    if (!active) return null;

    const { analyser, sampleRate } = active;
    const binCount = analyser.frequencyBinCount;

    if (!this._freqData || this._freqData.length !== binCount) {
      this._freqData = new Uint8Array(binCount);
    }
    if (!this._timeData || this._timeData.length !== analyser.fftSize) {
      this._timeData = new Float32Array(analyser.fftSize);
    }

    analyser.getByteFrequencyData(this._freqData);
    analyser.getFloatTimeDomainData(this._timeData);

    let sumSq = 0;
    for (let i = 0; i < this._timeData.length; i++) {
      const s = this._timeData[i];
      sumSq += s * s;
    }
    const rms = Math.sqrt(sumSq / this._timeData.length);
    const db = rms > 1e-6 ? Math.max(-90, 20 * Math.log10(rms)) : -90;

    return {
      freqData: this._freqData,
      sampleRate,
      fftSize: analyser.fftSize,
      rms,
      db,
    };
  }

  /**
   * Start microphone capture and DSP pipeline.
   */
  async start() {
    if (this.isRunning) return;

    if (!navigator.mediaDevices?.getUserMedia) {
      const err = new Error('Microphone capture (getUserMedia) requires HTTPS or localhost.');
      if (this.onError) this.onError(err);
      throw err;
    }

    try {
      // Request raw environmental audio (disable speech-only noise suppression)
      try {
        this.mediaStream = await navigator.mediaDevices.getUserMedia({
          audio: {
            echoCancellation: false,
            noiseSuppression: false,
            autoGainControl: false,
          },
        });
      } catch {
        // Fallback if browser rejects specific constraints
        this.mediaStream = await navigator.mediaDevices.getUserMedia({ audio: true });
      }

      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      this.audioCtx = new AudioCtx();
      if (this.audioCtx.state === 'suspended') {
        await this.audioCtx.resume();
      }
      this.sampleRate = this.audioCtx.sampleRate;

      this.sourceNode = this.audioCtx.createMediaStreamSource(this.mediaStream);

      this.analyser = this.audioCtx.createAnalyser();
      this.analyser.fftSize = 1024;
      this.analyser.smoothingTimeConstant = 0.72;
      this.analyser.minDecibels = -95;
      this.analyser.maxDecibels = -15;

      // Silent sink keeps processing nodes active without speaker feedback
      this.silentGain = this.audioCtx.createGain();
      this.silentGain.gain.value = 0;
      this.silentGain.connect(this.audioCtx.destination);

      this.sourceNode.connect(this.analyser);

      // Prefer AudioWorkletNode; fall back gracefully to ScriptProcessorNode
      if (this.audioCtx.audioWorklet && typeof AudioWorkletNode !== 'undefined') {
        try {
          await this.audioCtx.audioWorklet.addModule('./js/pcmProcessor.js');
          this.workletNode = new AudioWorkletNode(this.audioCtx, 'pcm-collector-processor');
          this.workletNode.port.onmessage = (event) => {
            if (!this.isRunning || !this.onPcmChunk) return;
            const { pcm, sampleRate, rms } = event.data;
            this.onPcmChunk({ pcm, sampleRate, rms });
          };
          this.sourceNode.connect(this.workletNode);
          this.workletNode.connect(this.silentGain);
          this.captureMode = 'worklet';
        } catch (workletErr) {
          console.warn('[AudioEngine] AudioWorklet failed, falling back to ScriptProcessorNode:', workletErr);
          this._setupScriptProcessorFallback();
        }
      } else {
        this._setupScriptProcessorFallback();
      }

      this.isRunning = true;
      if (this.onStateChange) {
        this.onStateChange({
          running: true,
          mode: this.captureMode,
          sampleRate: this.sampleRate,
        });
      }
    } catch (err) {
      await this.stop();
      if (this.onError) this.onError(err);
      throw err;
    }
  }

  _setupScriptProcessorFallback() {
    const sr = this.audioCtx.sampleRate;
    const windowSize = Math.max(16384, Math.ceil(sr * 0.975));
    const hopSize = Math.max(8192, Math.floor(sr * 0.48));
    const ring = new Float32Array(windowSize);
    let writeIdx = 0;
    let totalWritten = 0;
    let sinceEmit = 0;

    // 4096 buffer size for reliable fallback across mobile/desktop
    this.scriptNode = this.audioCtx.createScriptProcessor(4096, 1, 1);
    this.scriptNode.onaudioprocess = (e) => {
      if (!this.isRunning || !this.onPcmChunk) return;
      const input = e.inputBuffer.getChannelData(0);
      for (let i = 0; i < input.length; i++) {
        ring[writeIdx] = input[i];
        writeIdx = (writeIdx + 1) % windowSize;
      }
      totalWritten = Math.min(windowSize, totalWritten + input.length);
      sinceEmit += input.length;

      if (totalWritten >= windowSize && sinceEmit >= hopSize) {
        sinceEmit = 0;
        const pcmChunk = new Float32Array(windowSize);
        const tailLen = windowSize - writeIdx;
        pcmChunk.set(ring.subarray(writeIdx), 0);
        if (writeIdx > 0) {
          pcmChunk.set(ring.subarray(0, writeIdx), tailLen);
        }
        let sumSq = 0;
        for (let i = 0; i < pcmChunk.length; i++) {
          sumSq += pcmChunk[i] * pcmChunk[i];
        }
        this.onPcmChunk({
          pcm: pcmChunk,
          sampleRate: sr,
          rms: Math.sqrt(sumSq / pcmChunk.length),
        });
      }
    };

    this.sourceNode.connect(this.scriptNode);
    this.scriptNode.connect(this.silentGain);
    this.captureMode = 'script';
  }

  /**
   * Stop microphone capture and release hardware stream & volatile buffers.
   */
  async stop() {
    this.isRunning = false;
    this.captureMode = 'idle';

    if (this.workletNode) {
      this.workletNode.port.onmessage = null;
      this.workletNode.disconnect();
      this.workletNode = null;
    }
    if (this.scriptNode) {
      this.scriptNode.onaudioprocess = null;
      this.scriptNode.disconnect();
      this.scriptNode = null;
    }
    if (this.sourceNode) {
      this.sourceNode.disconnect();
      this.sourceNode = null;
    }
    if (this.silentGain) {
      this.silentGain.disconnect();
      this.silentGain = null;
    }
    if (this.analyser) {
      this.analyser.disconnect();
      this.analyser = null;
    }
    if (this.mediaStream) {
      for (const track of this.mediaStream.getTracks()) {
        track.stop();
      }
      this.mediaStream = null;
    }
    if (this.audioCtx) {
      try {
        await this.audioCtx.close();
      } catch {
        // Ignore close errors if already closed
      }
      this.audioCtx = null;
    }

    if (this.onStateChange) {
      this.onStateChange({
        running: false,
        mode: 'idle',
        sampleRate: 0,
      });
    }
  }

  /**
   * Stop any currently playing Demo Lab synthesized test tone.
   */
  stopSynth() {
    if (this.synthStopTimer) {
      clearTimeout(this.synthStopTimer);
      this.synthStopTimer = null;
    }
    for (const node of this.activeSynthNodes) {
      try {
        if (typeof node.stop === 'function') node.stop();
      } catch {
        // Already stopped
      }
      try {
        node.disconnect();
      } catch {
        // Ignore
      }
    }
    this.activeSynthNodes = [];
    const wasActive = this.activeSynthType !== null;
    this.activeSynthType = null;
    if (wasActive && this.onSynthStateChange) {
      this.onSynthStateChange(null);
    }
  }

  /**
   * Generate a realistic synthesized acoustic test signal through speakers AND
   * routed directly into the AnalyserNode so judges can verify the FFT Spectrogram.
   * @param {'siren'|'smoke'|'knock'} type
   */
  playSynthTest(type) {
    this.stopSynth();
    const { ctx, analyser } = this._ensureSynthContext();
    const now = ctx.currentTime;

    const masterGain = ctx.createGain();
    masterGain.gain.setValueAtTime(0.22, now);
    masterGain.connect(analyser);
    masterGain.connect(ctx.destination);
    this.activeSynthNodes.push(masterGain);

    let durationSec = 3.5;

    if (type === 'siren') {
      durationSec = 4.0;
      const osc = ctx.createOscillator();
      const lfo = ctx.createOscillator();
      const lfoGain = ctx.createGain();

      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(920, now);

      lfo.type = 'sine';
      lfo.frequency.setValueAtTime(1.15, now); // Sweep ~1.15 cycles/sec
      lfoGain.gain.setValueAtTime(360, now);   // 560 Hz <-> 1280 Hz

      // Low-pass slightly so sawtooth harmonics aren't harsh on speakers
      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(3200, now);

      // Envelope fade-in and fade-out
      const env = ctx.createGain();
      env.gain.setValueAtTime(0.001, now);
      env.gain.exponentialRampToValueAtTime(0.85, now + 0.12);
      env.gain.setValueAtTime(0.85, now + durationSec - 0.25);
      env.gain.exponentialRampToValueAtTime(0.001, now + durationSec);

      lfo.connect(lfoGain);
      lfoGain.connect(osc.frequency);
      osc.connect(filter);
      filter.connect(env);
      env.connect(masterGain);

      osc.start(now);
      lfo.start(now);
      osc.stop(now + durationSec + 0.05);
      lfo.stop(now + durationSec + 0.05);

      this.activeSynthNodes.push(osc, lfo, lfoGain, filter, env);
    } else if (type === 'smoke') {
      // Temporal-3 (T3) residential smoke alarm (~3.1 kHz + harmonic)
      durationSec = 3.8;
      const pulseStarts = [0.05, 0.70, 1.35, 2.25, 2.90];
      const pulseLen = 0.42;

      for (const offset of pulseStarts) {
        const t0 = now + offset;
        const osc1 = ctx.createOscillator();
        const osc2 = ctx.createOscillator();
        const env = ctx.createGain();

        osc1.type = 'square';
        osc1.frequency.setValueAtTime(3100, t0);
        osc2.type = 'sine';
        osc2.frequency.setValueAtTime(6200, t0);

        env.gain.setValueAtTime(0.0001, t0);
        env.gain.linearRampToValueAtTime(0.55, t0 + 0.015);
        env.gain.setValueAtTime(0.55, t0 + pulseLen - 0.02);
        env.gain.exponentialRampToValueAtTime(0.0001, t0 + pulseLen);

        osc1.connect(env);
        osc2.connect(env);
        env.connect(masterGain);

        osc1.start(t0);
        osc2.start(t0);
        osc1.stop(t0 + pulseLen + 0.02);
        osc2.stop(t0 + pulseLen + 0.02);

        this.activeSynthNodes.push(osc1, osc2, env);
      }
    } else if (type === 'knock') {
      // 4 crisp door-knock impulses
      durationSec = 1.6;
      const knockTimes = [0.05, 0.34, 0.63, 0.92];

      for (const offset of knockTimes) {
        const t0 = now + offset;
        const osc = ctx.createOscillator();
        const env = ctx.createGain();

        osc.type = 'triangle';
        osc.frequency.setValueAtTime(210, t0);
        osc.frequency.exponentialRampToValueAtTime(72, t0 + 0.11);

        env.gain.setValueAtTime(0.001, t0);
        env.gain.linearRampToValueAtTime(1.0, t0 + 0.006);
        env.gain.exponentialRampToValueAtTime(0.001, t0 + 0.16);

        osc.connect(env);
        env.connect(masterGain);
        osc.start(t0);
        osc.stop(t0 + 0.18);

        // Short broadband wood transient
        const noiseLen = Math.floor(ctx.sampleRate * 0.045);
        const noiseBuf = ctx.createBuffer(1, noiseLen, ctx.sampleRate);
        const data = noiseBuf.getChannelData(0);
        for (let i = 0; i < noiseLen; i++) {
          data[i] = (Math.random() * 2 - 1) * Math.exp(-i / (noiseLen * 0.28));
        }
        const noiseSrc = ctx.createBufferSource();
        noiseSrc.buffer = noiseBuf;
        const bp = ctx.createBiquadFilter();
        bp.type = 'bandpass';
        bp.frequency.setValueAtTime(650, t0);
        bp.Q.setValueAtTime(1.4, t0);
        const noiseGain = ctx.createGain();
        noiseGain.gain.setValueAtTime(0.9, t0);

        noiseSrc.connect(bp);
        bp.connect(noiseGain);
        noiseGain.connect(masterGain);
        noiseSrc.start(t0);

        this.activeSynthNodes.push(osc, env, noiseSrc, bp, noiseGain);
      }
    }

    this.activeSynthType = type;
    if (this.onSynthStateChange) {
      this.onSynthStateChange(type);
    }

    this.synthStopTimer = setTimeout(() => {
      this.stopSynth();
    }, durationSec * 1000 + 120);
  }
}
