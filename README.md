# EchoSense

**Offline Edge-AI Acoustic Alert Radar**

Built for the **AI for Humanity** hackathon (**AI for Accessibility** track). **EchoSense** helps Deaf and Hard-of-Hearing (DHH) users detect critical environmental sounds—emergency sirens, fire/smoke alarms, breaking glass, baby crying, doorbells, knocks, and car horns—100% locally inside the browser using WebAssembly deep learning with **0 B Audio Sent to Cloud**.

- **Repository:** https://github.com/shareimpactfile-coder/EchoSense

---

## Problem

Deaf and Hard-of-Hearing (DHH) individuals face heightened safety risks when visual or tactile cues are absent—such as emergency sirens, residential smoke alarms, shattered glass, a crying infant, or someone knocking at the door. Cloud-connected smart-home listeners require costly hardware, constant internet connectivity, and stream private household audio to remote servers.

**EchoSense** turns any smartphone or laptop into a **zero-retention, offline-first assistive sentinel** with zero subscriptions, zero bundlers, and instant PWA installation.

---

## Hybrid Edge-AI Architecture

EchoSense strictly separates **probabilistic neural perception** from **deterministic safety actuation** to eliminate single-frame false alarms, UI flicker, and passing-siren spam:

```mermaid
flowchart LR
    DSP["Web Audio DSP (AudioWorklet / FFT 1024)"] --> CNN["YAMNet CNN (Local WASM, 521 AudioSet Classes)"]
    CNN --> FSM["Hysteresis & Sustained-Duration FSM"]
    FSM -->|"Stage 1: LOCAL_ALERT (~2s)"| LOCAL["Local Alert (Flash + Vibration + ARIA Live)"]
    FSM -->|"Stage 2: SUSTAINED_VERIFYING (30s–300s)"| COUNT["Live Countdown + I'm Safe / Acknowledge"]
    COUNT -->|"Unacknowledged"| ESC["Stage 3: ESCALATED_DISPATCH (Webhook / Telegram Metadata)"]
```

```text
Web Audio DSP (AudioContext + AnalyserNode + AudioWorklet PCM)
   └──> YAMNet CNN (@mediapipe/tasks-audio@0.10.14 WASM, 521 AudioSet classes)
           └──> Hysteresis & Sustained-Duration FSM (js/fsm.js)
                   ├──> Stage 1: LOCAL_ALERT (~2s) -> Full-brightness UI + Safe Flash + Vibration + ARIA Live
                   ├──> Stage 2: SUSTAINED_VERIFYING (30s / 60s / 180s / 300s) -> Pulsed-chirp tolerant countdown
                   └──> Stage 3: ESCALATED_DISPATCH (once/incident) -> Webhook / Telegram JSON metadata (0 B audio)
```

### Core Layers
1. **Web Audio DSP (`js/audioEngine.js`, `js/pcmProcessor.js`):** Captures mic audio via `AudioWorkletNode` (with automatic `ScriptProcessorNode` fallback), drives a 60fps `AnalyserNode` (`fftSize = 1024`) waterfall spectrogram (`0 Hz – 8 kHz`), and passes the true `audioCtx.sampleRate` into inference.
2. **Local Edge-AI Perception (`js/aiClassifier.js`):** Runs Google **YAMNet** (`yamnet.tflite`, MobileNetV1 CNN) locally in WebAssembly via `@mediapipe/tasks-audio@0.10.14` and exposes live inference latency (ms) and top-5 raw predictions.
3. **Deterministic Hysteresis & Sustained-Duration FSM (`js/fsm.js`):**
   - Smooths raw predictions with a sliding-window moving average (`1–5` frames) and Schmitt-trigger hysteresis (`IDLE → VERIFYING → ALERT_ACTIVE → COOLDOWN`).
   - **Night Guard & 3-Stage Escalation:** Stage 1 (`LOCAL_ALERT` at ~2s) alerts locally; Stage 2 (`SUSTAINED_VERIFYING`) tolerates brief 1–2s pulsed alarm chirp gaps while filtering out passing sirens (<25s); Stage 3 (`ESCALATED_DISPATCH`) fires once per unacknowledged incident to a locally stored Custom Webhook or Telegram Bot with minimal JSON/text metadata only.
4. **Night Guard Bedside Mode (`index.html`, `css/style.css`, `js/app.js`):** Acquires `navigator.wakeLock.request('screen')` (and re-acquires on `visibilitychange`) to keep `AudioContext` active overnight, rendering an ultra-dim `#000000` OLED clock that snaps immediately to full-brightness alert styling on detection.
5. **Offline-First Bilingual PWA (`manifest.json`, `sw.js`, `js/i18n.js`):** Caches the app shell, MediaPipe WASM runtime, and `yamnet.tflite` model after first load, includes an inline header **Install App** button, and supports instant **English (`en`)** and **Burmese (`my`)** switching.

---

## Responsible AI & Privacy Guardrails

- **0-Byte Cloud Audio Privacy:** Raw PCM buffers stay strictly in volatile RAM and are overwritten every ~0.5s. Audio is never recorded, persisted to IndexedDB, or transmitted over any network (`Local WASM • 0 B Sent to Cloud`).
- **Stage 3 Metadata-Only Escalation:** Trusted Contact / Smart-Home webhooks transmit only lightweight text/JSON metadata (`alert_label`, `tier`, `sustained_seconds`, `timestamp`).
- **Built-in Responsible AI Modal:** Documents AudioSet Western-siren dataset bias, noisy-room / microphone frequency roll-off limitations, photosensitive-safe opt-in flash (`Safe Flash` off by default, `prefers-reduced-motion` support), and a clear life-safety disclaimer (assistive aid, not a replacement for certified fire/medical hardware).

---

## Run Locally & Test

Because ES6 modules, `AudioWorklet`, and Service Workers require HTTP/HTTPS (not `file://`), start a static HTTP server from the project root:

```bash
# Python 3 (Windows / macOS / Linux)
python -m http.server 8080
```

Then open **http://localhost:8080** in Chrome, Edge, or Firefox.

### Judge Demo & Test Lab (No Microphone Required)
Expand **Judge Demo & Test Lab** inside the app:
1. **Web Audio Synthesizer:** Generates Siren Sweep, Smoke Alarm (3.1 kHz T3), and Door Knock waveforms directly into the `AnalyserNode` to test the 60fps `0 Hz – 8 kHz` FFT Spectrogram and RMS dB meter.
2. **FSM Pipeline Simulator:** Injects realistic noisy probability frames into `AlertFSM`—including single-frame glitch rejection, **Simulate Passing Siren (12s)** automatic stand-down, and **Simulate Sustained Fire Alarm (Fast-Forward)** Stage 1 → 2 → 3 escalation (`[SIMULATED]` badged).

---

## Deploy to Cloudflare Pages

Zero build tools or `npm install` required:

1. Connect `https://github.com/shareimpactfile-coder/EchoSense` in **Cloudflare Dashboard → Workers & Pages → Create → Pages** with an empty build command and `/` output directory, **or**
2. Deploy directly via Wrangler CLI:
   ```bash
   npx wrangler pages deploy . --project-name echosense
   ```
