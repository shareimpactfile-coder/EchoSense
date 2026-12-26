/**
 * Real AI Perception Layer (MediaPipe Tasks Audio + YAMNet TFLite in WebAssembly)
 * Runs Google's AudioSet-trained YAMNet CNN locally in the browser with 0 bytes
 * of audio ever leaving the device.
 */

export const MEDIAPIPE_VERSION = '0.10.14';
export const TASKS_AUDIO_ESM_URL = `https://cdn.jsdelivr.net/npm/@mediapipe/tasks-audio@${MEDIAPIPE_VERSION}/audio_bundle.mjs`;
export const WASM_ROOT_URL = `https://cdn.jsdelivr.net/npm/@mediapipe/tasks-audio@${MEDIAPIPE_VERSION}/wasm`;
export const YAMNET_MODEL_URL =
  'https://storage.googleapis.com/mediapipe-models/audio_classifier/yamnet/float32/1/yamnet.tflite';

export class AIClassifier {
  /**
   * @param {Object} [options]
   * @param {Function} [options.onStatus] Callback({ status, progress, message, error })
   */
  constructor(options = {}) {
    this.onStatus = options.onStatus || null;
    this.classifier = null;
    this.status = 'unloaded'; // 'unloaded' | 'loading' | 'ready' | 'error'
    this.lastLatencyMs = 0;
    this.liveTestBoost = false;
    this._loadPromise = null;
  }

  setLiveTestBoost(enabled) {
    this.liveTestBoost = Boolean(enabled);
  }

  _emitStatus(status, progress = 0, detail = '') {
    this.status = status;
    if (this.onStatus) {
      this.onStatus({ status, progress, detail });
    }
  }

  /**
   * Load MediaPipe Audio WASM runtime and YAMNet TFLite model.
   * Safe to call multiple times; deduplicates concurrent loads and supports retry after failure.
   */
  async init() {
    if (this.classifier && this.status === 'ready') {
      return this.classifier;
    }
    if (this._loadPromise) {
      return this._loadPromise;
    }

    this._loadPromise = (async () => {
      try {
        this._emitStatus('loading', 10, 'wasm');
        const { AudioClassifier, FilesetResolver } = await import(TASKS_AUDIO_ESM_URL);

        this._emitStatus('loading', 25, 'wasm');
        const audioFileset = await FilesetResolver.forAudioTasks(WASM_ROOT_URL);

        this._emitStatus('loading', 35, 'model');
        const modelBuffer = await this._fetchModelWithProgress(YAMNET_MODEL_URL, (pct) => {
          // Map model download (0..100) into overall progress (35..88)
          const overall = Math.round(35 + pct * 0.53);
          this._emitStatus('loading', overall, 'model');
        });

        this._emitStatus('loading', 92, 'init');
        this.classifier = await AudioClassifier.createFromOptions(audioFileset, {
          baseOptions: {
            modelAssetBuffer: modelBuffer,
          },
          maxResults: 15,
          scoreThreshold: 0.01,
        });

        this._emitStatus('ready', 100, 'ready');
        return this.classifier;
      } catch (err) {
        this.classifier = null;
        this._emitStatus('error', 0, err?.message || 'Model initialization failed');
        throw err;
      } finally {
        this._loadPromise = null;
      }
    })();

    return this._loadPromise;
  }

  async _fetchModelWithProgress(url, onProgress) {
    const response = await fetch(url, { mode: 'cors' });
    if (!response.ok) {
      throw new Error(`Failed to fetch YAMNet model (HTTP ${response.status})`);
    }

    const totalBytes = Number(response.headers.get('content-length')) || 4126810;
    if (!response.body || !response.body.getReader) {
      const buf = await response.arrayBuffer();
      onProgress(100);
      return new Uint8Array(buf);
    }

    const reader = response.body.getReader();
    const chunks = [];
    let received = 0;

    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      chunks.push(value);
      received += value.byteLength;
      if (totalBytes > 0) {
        onProgress(Math.min(100, Math.round((received / totalBytes) * 100)));
      }
    }

    const merged = new Uint8Array(received);
    let offset = 0;
    for (const chunk of chunks) {
      merged.set(chunk, offset);
      offset += chunk.byteLength;
    }
    onProgress(100);
    return merged;
  }

  /**
   * Apply bounded RMS/peak gain normalization or Live Test Boost AGC (-74 dB floor,
   * up to 24x gain with Math.tanh soft-limiting) on a copied Float32Array.
   * @param {Float32Array} pcmData
   * @returns {{ buffer: Float32Array, rawDb: number, boostedDb: number, agcGainDb: number, gain: number }}
   */
  _normalizeWindow(pcmData) {
    const len = pcmData.length;
    const copy = new Float32Array(len);
    let sumSq = 0;
    let peak = 0;

    for (let i = 0; i < len; i++) {
      const s = pcmData[i];
      copy[i] = s;
      sumSq += s * s;
      const abs = s < 0 ? -s : s;
      if (abs > peak) peak = abs;
    }

    const rawRms = Math.sqrt(sumSq / (len || 1));
    const rawDb = rawRms > 1e-6 ? Math.max(-90, 20 * Math.log10(rawRms)) : -90;
    let gain = 1.0;

    if (this.liveTestBoost) {
      // -74 dB noise floor (rms > 0.0002), up to 24x gain with Math.tanh soft-limiting
      if (rawRms > 0.0002 && peak > 0) {
        gain = Math.min(24.0, Math.max(1.0, 0.50 / peak));
        for (let i = 0; i < len; i++) {
          copy[i] = Math.tanh(copy[i] * gain);
        }
      }
    } else if (rawRms > 0.0015 && peak > 0 && peak < 0.35) {
      gain = Math.min(8.0, 0.40 / peak);
      for (let i = 0; i < len; i++) {
        const boosted = copy[i] * gain;
        copy[i] = boosted > 1 ? 1 : boosted < -1 ? -1 : boosted;
      }
    }

    let outSumSq = 0;
    for (let i = 0; i < len; i++) {
      outSumSq += copy[i] * copy[i];
    }
    const outRms = Math.sqrt(outSumSq / (len || 1));
    const boostedDb = outRms > 1e-6 ? Math.max(-90, 20 * Math.log10(outRms)) : -90;
    const agcGainDb = gain > 1 ? Math.round(20 * Math.log10(gain)) : 0;

    return { buffer: copy, rawDb, boostedDb, agcGainDb, gain };
  }

  /**
   * Anti-aliased downsampler to exact 16,000 Hz (15,600 samples for 0.975s)
   * so YAMNet receives spectral features matching AudioSet training sample rate.
   * @param {Float32Array} pcmData
   * @param {number} srcSampleRate
   * @returns {Float32Array}
   */
  _resampleTo16k(pcmData, srcSampleRate) {
    if (!srcSampleRate || srcSampleRate === 16000) {
      return pcmData;
    }

    const srcLen = pcmData.length;
    const targetLen = Math.max(1, Math.round((srcLen * 16000) / srcSampleRate));
    const out = new Float32Array(targetLen);

    // Gentle 3-tap low-pass pre-filter when downsampling from >= 24 kHz
    let filtered = pcmData;
    if (srcSampleRate > 24000 && srcLen >= 3) {
      filtered = new Float32Array(srcLen);
      filtered[0] = pcmData[0];
      filtered[srcLen - 1] = pcmData[srcLen - 1];
      for (let i = 1; i < srcLen - 1; i++) {
        filtered[i] = 0.25 * pcmData[i - 1] + 0.5 * pcmData[i] + 0.25 * pcmData[i + 1];
      }
    }

    const ratio = (srcLen - 1) / Math.max(1, targetLen - 1);
    for (let i = 0; i < targetLen; i++) {
      const pos = i * ratio;
      const idx = Math.floor(pos);
      const frac = pos - idx;
      const s0 = filtered[idx];
      const s1 = idx + 1 < srcLen ? filtered[idx + 1] : s0;
      out[i] = s0 + (s1 - s0) * frac;
    }

    return out;
  }

  /**
   * Run synchronous WASM inference on a rolling PCM chunk resampled to exact 16,000 Hz.
   * @param {Float32Array} pcmData
   * @param {number} sampleRate
   */
  classify(pcmData, sampleRate) {
    if (!this.classifier || this.status !== 'ready') {
      return { predictions: [], top5: [], latencyMs: 0, rawDb: -90, boostedDb: -90, agcGainDb: 0, gain: 1 };
    }

    const { buffer, rawDb, boostedDb, agcGainDb, gain } = this._normalizeWindow(pcmData);
    const resampled16k = this._resampleTo16k(buffer, sampleRate);

    const t0 = performance.now();
    const results = this.classifier.classify(resampled16k, 16000);
    const latencyMs = performance.now() - t0;
    this.lastLatencyMs = latencyMs;

    // Extract categories from the latest classification window
    let categories = [];
    if (Array.isArray(results) && results.length > 0) {
      const latestWindow = results[results.length - 1];
      const head = latestWindow?.classifications?.[0];
      if (head && Array.isArray(head.categories)) {
        categories = head.categories.map((c) => ({
          categoryName: c.categoryName || c.displayName || 'Unknown',
          score: Number(c.score) || 0,
        }));
      }
    }

    // Sort descending just in case
    categories.sort((a, b) => b.score - a.score);

    return {
      predictions: categories,
      top5: categories.slice(0, 5),
      latencyMs,
      rawDb,
      boostedDb,
      agcGainDb,
      gain,
    };
  }

  dispose() {
    if (this.classifier && typeof this.classifier.close === 'function') {
      try {
        this.classifier.close();
      } catch {
        // Ignore close errors
      }
    }
    this.classifier = null;
    this._emitStatus('unloaded', 0, '');
  }
}
