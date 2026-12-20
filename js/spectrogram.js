/**
 * Real-Time 60fps High-DPI FFT Waterfall Spectrogram Renderer
 * Renders 0 Hz – 8 kHz frequency bins using a dark-mode perceptual colormap:
 *   Obsidian (#09090b) -> Deep Teal (#0d9488) -> Amber (#f59e0b) -> Red/Hot (#ef4444)
 */

const COLOR_STOPS = [
  { t: 0.00, r: 9,   g: 9,   b: 11  }, // #09090b Obsidian
  { t: 0.18, r: 15,  g: 42,  b: 52  }, // Dark slate-teal
  { t: 0.38, r: 20,  g: 184, b: 166 }, // #14b8a6 Teal
  { t: 0.65, r: 245, g: 158, b: 11  }, // #f59e0b Amber
  { t: 0.88, r: 239, g: 68,  b: 68  }, // #ef4444 Red
  { t: 1.00, r: 254, g: 240, b: 138 }, // #fef08a Peak highlight
];

function buildColormapLUT() {
  const lut = new Uint8ClampedArray(256 * 3);
  for (let i = 0; i < 256; i++) {
    const t = i / 255;
    let s0 = COLOR_STOPS[0];
    let s1 = COLOR_STOPS[COLOR_STOPS.length - 1];
    for (let j = 0; j < COLOR_STOPS.length - 1; j++) {
      if (t >= COLOR_STOPS[j].t && t <= COLOR_STOPS[j + 1].t) {
        s0 = COLOR_STOPS[j];
        s1 = COLOR_STOPS[j + 1];
        break;
      }
    }
    const span = s1.t - s0.t || 1;
    const f = (t - s0.t) / span;
    const idx = i * 3;
    lut[idx] = Math.round(s0.r + (s1.r - s0.r) * f);
    lut[idx + 1] = Math.round(s0.g + (s1.g - s0.g) * f);
    lut[idx + 2] = Math.round(s0.b + (s1.b - s0.b) * f);
  }
  return lut;
}

export class SpectrogramRenderer {
  /**
   * @param {HTMLCanvasElement} canvas
   * @param {Object} [options]
   * @param {number} [options.maxFreqHz=8000]
   */
  constructor(canvas, options = {}) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d', { alpha: false });
    this.maxFreqHz = options.maxFreqHz || 8000;
    this.lut = buildColormapLUT();
    this.dpr = 1;
    this.colImageData = null;

    this._resizeObserver = null;
    this._bindResize();
    this.resize();
    this.clear();
  }

  _bindResize() {
    if (typeof ResizeObserver !== 'undefined') {
      this._resizeObserver = new ResizeObserver(() => this.resize());
      this._resizeObserver.observe(this.canvas);
    } else {
      window.addEventListener('resize', () => this.resize());
    }
  }

  resize() {
    const rect = this.canvas.getBoundingClientRect();
    if (rect.width === 0 || rect.height === 0) return;

    this.dpr = Math.min(window.devicePixelRatio || 1, 2);
    const targetW = Math.max(1, Math.floor(rect.width * this.dpr));
    const targetH = Math.max(1, Math.floor(rect.height * this.dpr));

    if (this.canvas.width !== targetW || this.canvas.height !== targetH) {
      // Preserve existing waterfall image across resize when possible
      const prevCanvas = document.createElement('canvas');
      prevCanvas.width = this.canvas.width;
      prevCanvas.height = this.canvas.height;
      if (prevCanvas.width > 0 && prevCanvas.height > 0) {
        prevCanvas.getContext('2d').drawImage(this.canvas, 0, 0);
      }

      this.canvas.width = targetW;
      this.canvas.height = targetH;

      this.ctx.fillStyle = '#09090b';
      this.ctx.fillRect(0, 0, targetW, targetH);

      if (prevCanvas.width > 1 && prevCanvas.height > 1) {
        this.ctx.drawImage(prevCanvas, 0, 0, targetW, targetH);
      }

      this.colImageData = null;
    }
  }

  clear() {
    const { width, height } = this.canvas;
    this.ctx.fillStyle = '#09090b';
    this.ctx.fillRect(0, 0, width, height);

    // Draw subtle frequency guide lines (2k, 4k, 6k Hz)
    this.ctx.strokeStyle = 'rgba(255, 255, 255, 0.05)';
    this.ctx.lineWidth = Math.max(1, Math.floor(this.dpr));
    for (const freq of [2000, 4000, 6000]) {
      const y = Math.round(height * (1 - freq / this.maxFreqHz));
      this.ctx.beginPath();
      this.ctx.moveTo(0, y);
      this.ctx.lineTo(width, y);
      this.ctx.stroke();
    }
  }

  /**
   * Append one FFT spectrum column on the right edge and scroll waterfall left.
   * @param {Uint8Array} freqData
   * @param {number} sampleRate
   * @param {number} fftSize
   */
  pushFrame(freqData, sampleRate, fftSize) {
    const { width, height } = this.canvas;
    if (width < 4 || height < 4 || !freqData) return;

    const stepPx = Math.max(2, Math.round(2 * this.dpr));

    // Shift existing waterfall left by stepPx in raw pixel space
    this.ctx.drawImage(
      this.canvas,
      stepPx,
      0,
      width - stepPx,
      height,
      0,
      0,
      width - stepPx,
      height
    );

    if (!this.colImageData || this.colImageData.height !== height || this.colImageData.width !== stepPx) {
      this.colImageData = this.ctx.createImageData(stepPx, height);
    }

    const data = this.colImageData.data;
    const nyquist = sampleRate / 2;
    const maxVisibleFreq = Math.min(this.maxFreqHz, nyquist);
    const binHz = sampleRate / fftSize;

    for (let y = 0; y < height; y++) {
      // Bottom = 0 Hz, Top = maxVisibleFreq
      const normY = 1 - y / (height - 1);
      const freq = normY * maxVisibleFreq;
      const exactBin = freq / binHz;
      const b0 = Math.min(freqData.length - 1, Math.floor(exactBin));
      const b1 = Math.min(freqData.length - 1, b0 + 1);
      const frac = exactBin - b0;
      const val = Math.round(freqData[b0] * (1 - frac) + freqData[b1] * frac);

      const lutIdx = val * 3;
      const r = this.lut[lutIdx];
      const g = this.lut[lutIdx + 1];
      const b = this.lut[lutIdx + 2];

      for (let x = 0; x < stepPx; x++) {
        const pxIdx = (y * stepPx + x) * 4;
        data[pxIdx] = r;
        data[pxIdx + 1] = g;
        data[pxIdx + 2] = b;
        data[pxIdx + 3] = 255;
      }
    }

    this.ctx.putImageData(this.colImageData, width - stepPx, 0);
  }

  destroy() {
    if (this._resizeObserver) {
      this._resizeObserver.disconnect();
      this._resizeObserver = null;
    }
  }
}
