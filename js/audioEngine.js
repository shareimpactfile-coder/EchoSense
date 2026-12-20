/**
 * DSP & Audio Acquisition Layer
 * - Raw acoustic microphone capture (echoCancellation/noiseSuppression/AGC disabled, mono)
 * - Software Pre-Amp GainNode (1.0x - 4.0x, default 2.0x / +6 dB) before PCM & Analyser
 * - Full 0.975s rolling ring buffer with 50% overlapping 0.5s sliding hops
 * - Genuine Web Audio test synthesis & audio file playback routed into the real YAMNet pipeline
 */

export class AudioEngine {
  /**
   * @param {Object} [options]
   * @param {number} [options.micGain=2.0] Initial software pre-amp gain (1.0 - 4.0)
   * @param {Function} [options.onPcmChunk] Callback({ pcm: Float32Array, sampleRate: number, rms: number, source: 'mic'|'test' })
   * @param {Function} [options.onStateChange] Callback({ running: boolean, mode: 'worklet'|'script'|'idle', sampleRate: number })
   * @param {Function} [options.onSynthStateChange] Callback(activeTestType|null)
   * @param {Function} [options.onError] Callback(Error)
   */
  constructor(options = {}) {
    this.micGain = Math.min(4.0, Math.max(1.0, options.micGain ?? 2.0));
    this.deviceId = options.deviceId || '';
    this.onPcmChunk = options.onPcmChunk || null;
    this.onStateChange = options.onStateChange || null;
    this.onSynthStateChange = options.onSynthStateChange || null;
    this.onError = options.onError || null;

    this.audioCtx = null;
    this.analyser = null;
    this.micGainNode = null;
    this.mediaStream = null;
    this.sourceNode = null;
    this.workletNode = null;
    this.scriptNode = null;
    this.silentGain = null;

    this.isRunning = false;
    this.captureMode = 'idle'; // 'worklet' | 'script' | 'idle'
    this.sampleRate = 48000;

    // Test & Calibration pipeline (routed through real AnalyserNode + PCM collector -> YAMNet)
    this.synthCtx = null;
    this.synthAnalyser = null;
    this.synthSilentGain = null;
    this.synthWorkletNode = null;
    this.synthScriptNode = null;
    this.synthWorkletLoaded = false;
    this.synthStopTimer = null;
    this.activeSynthNodes = [];
    this.activeSynthType = null;

    // Reusable FFT buffers to avoid GC pressure at 60fps
    this._freqData = null;
    this._timeData = null;
  }

  /**
   * Adjust live microphone software pre-amp gain (1.0x to 4.0x) without restarting stream.
   * @param {number} value
   */
  setMicGain(value) {
    const clamped = Math.min(4.0, Math.max(1.0, Number(value) || 2.0));
    this.micGain = clamped;
    if (this.micGainNode && this.audioCtx) {
      this.micGainNode.gain.setTargetAtTime(clamped, this.audioCtx.currentTime, 0.02);
    }
  }

  /**
   * Set preferred microphone deviceId ('default' or empty uses system default).
   * @param {string} deviceId
   */
  setDeviceId(deviceId) {
    this.deviceId = deviceId || '';
  }

  /**
   * Enumerate available audio input devices.
   * @returns {Promise<Array<{deviceId: string, label: string}>>}
   */
  async listAudioInputs() {
    if (!navigator.mediaDevices?.enumerateDevices) return [];
    const devices = await navigator.mediaDevices.enumerateDevices();
    return devices
      .filter((d) => d.kind === 'audioinput')
      .map((d, idx) => ({
        deviceId: d.deviceId,
        label: d.label || `Microphone ${idx + 1}`,
      }));
  }

  /**
   * Ensure a test AudioContext + AnalyserNode + PCM tap exists so synthesized tones
   * and uploaded audio files flow through the real YAMNet classifier and spectrogram.
   */
  async _ensureTestPipeline() {
    if (!this.synthCtx) {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      this.synthCtx = new AudioCtx();

      this.synthAnalyser = this.synthCtx.createAnalyser();
      this.synthAnalyser.fftSize = 1024;
      this.synthAnalyser.smoothingTimeConstant = 0.72;
      this.synthAnalyser.minDecibels = -95;
      this.synthAnalyser.maxDecibels = -15;

      this.synthSilentGain = this.synthCtx.createGain();
      this.synthSilentGain.gain.value = 0;
      this.synthSilentGain.connect(this.synthCtx.destination);
    }

    if (this.synthCtx.state === 'suspended') {
      await this.synthCtx.resume();
    }

    if (!this.synthWorkletNode && !this.synthScriptNode) {
      if (this.synthCtx.audioWorklet && typeof AudioWorkletNode !== 'undefined') {
        try {
          if (!this.synthWorkletLoaded) {
            await this.synthCtx.audioWorklet.addModule('./js/pcmProcessor.js');
            this.synthWorkletLoaded = true;
          }
          this.synthWorkletNode = new AudioWorkletNode(this.synthCtx, 'pcm-collector-processor');
          this.synthWorkletNode.port.onmessage = (event) => {
            if (!this.activeSynthType || !this.onPcmChunk) return;
            const { pcm, sampleRate, rms } = event.data;
            this.onPcmChunk({ pcm, sampleRate, rms, source: 'test' });
          };
          this.synthWorkletNode.connect(this.synthSilentGain);
        } catch (err) {
          console.warn('[AudioEngine] Test AudioWorklet failed, using ScriptProcessorNode:', err);
          this.synthScriptNode = this._createScriptCollector(this.synthCtx, 'test');
          this.synthScriptNode.connect(this.synthSilentGain);
        }
      } else {
        this.synthScriptNode = this._createScriptCollector(this.synthCtx, 'test');
        this.synthScriptNode.connect(this.synthSilentGain);
      }
    }

    return {
      ctx: this.synthCtx,
      analyser: this.synthAnalyser,
      collector: this.synthWorkletNode || this.synthScriptNode,
    };
  }

  /**
   * Returns the currently active AnalyserNode + sampleRate for the spectrogram.
   */
  getActiveAnalyser() {
    if (this.activeSynthType && this.synthAnalyser && this.synthCtx) {
      return { analyser: this.synthAnalyser, sampleRate: this.synthCtx.sampleRate };
    }
    if (this.isRunning && this.analyser && this.audioCtx) {
      return { analyser: this.analyser, sampleRate: this.audioCtx.sampleRate };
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
   * Start raw acoustic microphone capture and DSP pipeline.
   */
  async start() {
    if (this.isRunning) return;

    if (!navigator.mediaDevices?.getUserMedia) {
      const err = new Error('Microphone capture (getUserMedia) requires HTTPS or localhost.');
      if (this.onError) this.onError(err);
      throw err;
    }

    try {
      // Request raw unprocessed mono audio (prevent WebRTC speech DSP from filtering out alarms/sirens)
      const rawConstraints = {
        echoCancellation: false,
        noiseSuppression: false,
        autoGainControl: false,
        channelCount: 1,
      };
      if (this.deviceId) {
        rawConstraints.deviceId = { exact: this.deviceId };
      }

      try {
        this.mediaStream = await navigator.mediaDevices.getUserMedia({ audio: rawConstraints });
      } catch {
        // Fallback if browser rejects strict constraints or exact deviceId
        const fallbackAudio = this.deviceId ? { deviceId: { ideal: this.deviceId } } : true;
        try {
          this.mediaStream = await navigator.mediaDevices.getUserMedia({ audio: fallbackAudio });
        } catch {
          this.mediaStream = await navigator.mediaDevices.getUserMedia({ audio: true });
        }
      }

      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      this.audioCtx = new AudioCtx();
      if (this.audioCtx.state === 'suspended') {
        await this.audioCtx.resume();
      }
      this.sampleRate = this.audioCtx.sampleRate;

      this.sourceNode = this.audioCtx.createMediaStreamSource(this.mediaStream);

      // Software pre-amp gain node between mic source and both AnalyserNode & PCM collector
      this.micGainNode = this.audioCtx.createGain();
      this.micGainNode.gain.setValueAtTime(this.micGain, this.audioCtx.currentTime);

      this.analyser = this.audioCtx.createAnalyser();
      this.analyser.fftSize = 1024;
      this.analyser.smoothingTimeConstant = 0.72;
      this.analyser.minDecibels = -95;
      this.analyser.maxDecibels = -15;

      // Silent sink keeps processing nodes active without speaker feedback
      this.silentGain = this.audioCtx.createGain();
      this.silentGain.gain.value = 0;
      this.silentGain.connect(this.audioCtx.destination);

      this.sourceNode.connect(this.micGainNode);
      this.micGainNode.connect(this.analyser);

      // Prefer AudioWorkletNode; fall back gracefully to ScriptProcessorNode
      if (this.audioCtx.audioWorklet && typeof AudioWorkletNode !== 'undefined') {
        try {
          await this.audioCtx.audioWorklet.addModule('./js/pcmProcessor.js');
          this.workletNode = new AudioWorkletNode(this.audioCtx, 'pcm-collector-processor');
          this.workletNode.port.onmessage = (event) => {
            if (!this.isRunning || !this.onPcmChunk) return;
            const { pcm, sampleRate, rms } = event.data;
            this.onPcmChunk({ pcm, sampleRate, rms, source: 'mic' });
          };
          this.micGainNode.connect(this.workletNode);
          this.workletNode.connect(this.silentGain);
          this.captureMode = 'worklet';
        } catch (workletErr) {
          console.warn('[AudioEngine] AudioWorklet failed, falling back to ScriptProcessorNode:', workletErr);
          this.scriptNode = this._createScriptCollector(this.audioCtx, 'mic');
          this.micGainNode.connect(this.scriptNode);
          this.scriptNode.connect(this.silentGain);
          this.captureMode = 'script';
        }
      } else {
        this.scriptNode = this._createScriptCollector(this.audioCtx, 'mic');
        this.micGainNode.connect(this.scriptNode);
        this.scriptNode.connect(this.silentGain);
        this.captureMode = 'script';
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

  _createScriptCollector(ctx, sourceTag) {
    const sr = ctx.sampleRate;
    const windowSize = Math.ceil(sr * 0.975);
    const hopSize = Math.floor(sr * 0.5);
    const ring = new Float32Array(windowSize);
    let writeIdx = 0;
    let totalWritten = 0;
    let sinceEmit = 0;

    const node = ctx.createScriptProcessor(4096, 1, 1);
    node.onaudioprocess = (e) => {
      const active = sourceTag === 'mic' ? this.isRunning : Boolean(this.activeSynthType);
      if (!active || !this.onPcmChunk) return;

      const input = e.inputBuffer.getChannelData(0);
      for (let i = 0; i < input.length; i++) {
        const s = input[i];
        ring[writeIdx] = s > 1 ? 1 : s < -1 ? -1 : s;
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
          source: sourceTag,
        });
      }
    };
    return node;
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
    if (this.micGainNode) {
      this.micGainNode.disconnect();
      this.micGainNode = null;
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
   * Stop any active Test & Calibration synthesized waveform or audio clip playback.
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
   * Generate a synthesized acoustic test signal routed simultaneously through speakers,
   * the live FFT AnalyserNode, and the real PCM collector -> YAMNet WASM -> AlertFSM pipeline.
   * @param {'siren'|'smoke'|'knock'} type
   */
  async playSynthTest(type) {
    this.stopSynth();
    const { ctx, analyser, collector } = await this._ensureTestPipeline();
    const now = ctx.currentTime;

    const speakerGain = ctx.createGain();
    speakerGain.gain.setValueAtTime(0.22, now);
    speakerGain.connect(ctx.destination);

    // Send full-scale signal to Analyser & YAMNet PCM tap for clean neural perception
    const analysisBus = ctx.createGain();
    analysisBus.gain.setValueAtTime(0.85, now);
    analysisBus.connect(analyser);
    analysisBus.connect(collector);
    analysisBus.connect(speakerGain);

    this.activeSynthNodes.push(speakerGain, analysisBus);

    let durationSec = 4.2;

    if (type === 'siren') {
      durationSec = 4.2;
      const osc = ctx.createOscillator();
      const lfo = ctx.createOscillator();
      const lfoGain = ctx.createGain();

      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(860, now);

      lfo.type = 'sine';
      lfo.frequency.setValueAtTime(1.1, now);
      lfoGain.gain.setValueAtTime(340, now);

      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(3200, now);

      const env = ctx.createGain();
      env.gain.setValueAtTime(0.001, now);
      env.gain.exponentialRampToValueAtTime(0.8, now + 0.1);
      env.gain.setValueAtTime(0.8, now + durationSec - 0.2);
      env.gain.exponentialRampToValueAtTime(0.001, now + durationSec);

      lfo.connect(lfoGain);
      lfoGain.connect(osc.frequency);
      osc.connect(filter);
      filter.connect(env);
      env.connect(analysisBus);

      osc.start(now);
      lfo.start(now);
      osc.stop(now + durationSec + 0.05);
      lfo.stop(now + durationSec + 0.05);

      this.activeSynthNodes.push(osc, lfo, lfoGain, filter, env);
    } else if (type === 'smoke') {
      // Temporal-3 residential smoke alarm (~3.1 kHz + 6.2 kHz chirp pulses)
      durationSec = 4.2;
      const pulseStarts = [0.05, 0.70, 1.35, 2.25, 2.90, 3.55];
      const pulseLen = 0.44;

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
        env.connect(analysisBus);

        osc1.start(t0);
        osc2.start(t0);
        osc1.stop(t0 + pulseLen + 0.02);
        osc2.stop(t0 + pulseLen + 0.02);

        this.activeSynthNodes.push(osc1, osc2, env);
      }
    } else if (type === 'knock') {
      // Repeated wood-door knock train (3.2s) spanning multiple overlapping 0.975s windows
      durationSec = 3.2;
      const knockTimes = [0.05, 0.36, 0.68, 1.15, 1.46, 1.78, 2.25, 2.56, 2.88];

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
        env.connect(analysisBus);
        osc.start(t0);
        osc.stop(t0 + 0.18);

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
        noiseGain.connect(analysisBus);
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
    }, durationSec * 1000 + 150);
  }

  /**
   * Play and analyze a user-uploaded audio clip through the real AnalyserNode + YAMNet WASM + AlertFSM pipeline.
   * @param {File} file
   */
  async playAudioFileTest(file) {
    if (!file) return;
    this.stopSynth();

    const { ctx, analyser, collector } = await this._ensureTestPipeline();
    const arrayBuffer = await file.arrayBuffer();
    const audioBuffer = await ctx.decodeAudioData(arrayBuffer);

    const src = ctx.createBufferSource();
    src.buffer = audioBuffer;

    const speakerGain = ctx.createGain();
    speakerGain.gain.setValueAtTime(0.75, ctx.currentTime);
    speakerGain.connect(ctx.destination);

    src.connect(analyser);
    src.connect(collector);
    src.connect(speakerGain);

    this.activeSynthNodes.push(src, speakerGain);
    this.activeSynthType = 'file';
    if (this.onSynthStateChange) {
      this.onSynthStateChange('file');
    }

    src.onended = () => {
      if (this.activeSynthType === 'file') {
        this.stopSynth();
      }
    };

    src.start();
    // Cap playback timer fallback to buffer duration + 200ms
    const durMs = Math.max(1500, Math.ceil(audioBuffer.duration * 1000) + 200);
    this.synthStopTimer = setTimeout(() => {
      this.stopSynth();
    }, durMs);
  }
}
