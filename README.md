# EchoSense

**Offline Edge-AI Acoustic Alert Radar**

Built for the **AI for Humanity** hackathon (**AI for Accessibility** track). **EchoSense** helps Deaf and Hard-of-Hearing (DHH) users detect critical environmental sounds—emergency sirens, fire/smoke alarms, breaking glass, baby crying, doorbells, knocks, and car horns—locally inside the browser using WebAssembly deep learning with **0 B Audio Sent to Cloud**.

- **Live Application:** [https://echosense.pages.dev](https://echosense.pages.dev)
- **Repository:** [https://github.com/shareimpactfile-coder/EchoSense](https://github.com/shareimpactfile-coder/EchoSense)

---

## Problem

Deaf and Hard-of-Hearing (DHH) individuals face heightened safety risks when visual or tactile cues are absent—such as emergency sirens, residential smoke alarms, shattered glass, a crying infant, or someone knocking at the door. Cloud-connected smart-home listeners require costly hardware, constant internet connectivity, and stream private household audio to remote servers.

**EchoSense** turns any existing smartphone or laptop into a **zero-retention, offline-first assistive sentinel** with no subscriptions, no bundlers, and instant PWA installation.

---

## Hybrid Edge-AI Architecture

EchoSense separates **probabilistic neural perception** from **deterministic safety actuation** to reduce single-frame false alarms, UI flicker, and passing-siren spam:

```mermaid
flowchart LR
    DSP["Web Audio DSP (16 kHz Resampling + Bounded AGC + FFT)"] --> CNN["YAMNet CNN (Local WASM, 521 AudioSet Classes)"]
    CNN --> FSM["Hysteresis & Sustained-Duration FSM"]
    FSM -->|"Stage 1: LOCAL_ALERT (~2s)"| LOCAL["Local Alert (High-Contrast UI + Safe Flash + Vibration)"]
    FSM -->|"Stage 2: SUSTAINED_VERIFYING (30s–300s)"| COUNT["Live Countdown + I'm Safe / Acknowledge"]
    COUNT -->|"Unacknowledged"| ESC["Stage 3: ESCALATED_DISPATCH (Webhook / Telegram Metadata)"]
```

### Core Layers
1. **Web Audio DSP (`js/audioEngine.js`, `js/pcmProcessor.js`):** Captures raw microphone audio via `AudioWorkletNode` (with `ScriptProcessorNode` fallback) with voice-only noise filters disabled, applies bounded Automatic Gain Control (AGC) for low-amplitude room audio, resamples hardware rates (e.g., `48 kHz`) to `16 kHz` sliding windows (`0.975s`), and drives a 60fps `AnalyserNode` (`fftSize = 1024`) waterfall spectrogram (`0 Hz – 8 kHz`).
2. **Local Edge-AI Perception (`js/aiClassifier.js`):** Runs Google **YAMNet** (`yamnet.tflite`, MobileNetV1 CNN) locally in WebAssembly via `@mediapipe/tasks-audio@0.10.14`, pooling related AudioSet probabilities across safety tiers and exposing real-time inference latency (`ms`) and top-3 live predictions.
3. **Deterministic Hysteresis & Sustained-Duration FSM (`js/fsm.js`):**
   - Smooths raw predictions with a sliding-window moving average (`1–5` frames) and Schmitt-trigger hysteresis (`IDLE → VERIFYING → ALERT_ACTIVE → COOLDOWN`).
   - **3-Stage Sustained Escalation:** Stage 1 (`LOCAL_ALERT` at ~2s) alerts locally; Stage 2 (`SUSTAINED_VERIFYING`) tolerates brief 1–2s pulsed alarm chirp gaps while filtering out transient passing sirens (`<25s`); Stage 3 (`ESCALATED_DISPATCH`) fires once per unacknowledged incident to a locally stored Custom Webhook or Telegram Bot with minimal JSON/text metadata only.
4. **Night Guard Bedside Mode (`index.html`, `css/style.css`, `js/app.js`):** Acquires `navigator.wakeLock.request('screen')` (and re-acquires on `visibilitychange`) to keep `AudioContext` active overnight, rendering a low-glare `#000000` OLED clock that snaps to full-brightness alert styling on detection.
5. **Offline-First Bilingual PWA (`manifest.json`, `sw.js`, `js/i18n.js`):** Caches the app shell, MediaPipe WASM runtime, and `yamnet.tflite` model after first load, includes an inline header **Install** button, and supports instant **English (`en`)** and **Burmese (`my`)** switching.

---

## Responsible AI & Privacy Guardrails

- **0-Byte Cloud Audio Privacy:** Raw PCM buffers stay strictly in volatile RAM and are overwritten continuously. Audio is not recorded, persisted to IndexedDB, or transmitted over any network (`Local AI Ready • 0 B Cloud`).
- **Stage 3 Metadata-Only Escalation:** Optional Trusted Contact / Smart-Home webhooks transmit only lightweight text/JSON metadata (`alert_label`, `tier`, `sustained_seconds`, `timestamp`).
- **Built-in Safety Info Modal:** Documents AudioSet dataset bias across regional sirens, noisy-room / microphone frequency roll-off limitations, photosensitive-safe opt-in flash (`Safe Flash` off by default, `prefers-reduced-motion` support), and a clear assistive-prototype disclaimer (not a replacement for certified UL/EN fire or medical hardware).

---

## Run Locally & Test

Because ES6 modules, `AudioWorklet`, and Service Workers require HTTP/HTTPS (not `file://`), start a static HTTP server from the project root:

```bash
python -m http.server 8080
```

Then open **http://localhost:8080** in Chrome, Edge, or Firefox.

### Live Acoustic & Calibration Testing (Genuine `YAMNet` Inference)
1. **Live Speaker & Voice Test:** Click the one-click **Live Speaker & Voice Test** button in the Hero card to engage high-sensitivity AGC (`4.0x` pre-amp + bounded normalization) for testing real-world phone speaker playback (baby cries, fire sirens) or live human voice commands across a room.
2. **Test & Calibration Drawer:** Expand **Test & Calibration** at the bottom of the app to either:
   - Generate Web Audio calibration waveforms (Smoke Alarm, Siren Sweep, Door Knock) routed directly through the `YAMNet` WASM classifier and `AlertFSM`, **or**
   - Upload any local `.mp3` / `.wav` audio sample to verify end-to-end neural classification.

---

## Deploy to Cloudflare Pages

No build tools or `npm install` required:

1. Connect `https://github.com/shareimpactfile-coder/EchoSense` in **Cloudflare Dashboard → Workers & Pages → Create → Pages** with an empty build command and `/` output directory, **or**
2. Deploy directly via Wrangler CLI:
   ```bash
   npx wrangler pages deploy . --project-name echosense
   ```

---

## Credits, Attributions & Generative AI Disclosure

- **Pre-trained AI Model & Dataset:** Powered by Google **YAMNet** (MobileNetV1 architecture, Apache 2.0) trained on Google **AudioSet** (521 classes), executed locally via `@mediapipe/tasks-audio` WebAssembly runtime.
- **Generative AI Disclosure:** AI coding assistants (Google Antigravity / Gemini) were used during development to accelerate responsive HTML/CSS layout scaffolding, Web Audio API wiring, and English/Burmese UI localization strings.
- **Author's Original Contributions:** Problem ideation, hybrid Edge-AI + deterministic `AlertFSM` system architecture, sustained-duration escalation rules, Night Guard UX design, real-world room acoustic testing/calibration, and GitHub/Cloudflare Pages deployment were designed, directed, verified, and deployed by the author.
