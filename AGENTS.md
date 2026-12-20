# AGENTS.md — Acoustic Alert Radar

## 1. Project Overview
**Acoustic Alert Radar** is an offline-first, client-side Edge AI Progressive Web App (PWA) built for the **AI for Humanity** hackathon (**AI for Accessibility** track). It helps Deaf and Hard-of-Hearing (DHH) users detect critical environmental sounds (sirens, fire/smoke alarms, glass breaking, baby crying, door knocks, doorbells, car horns) in real time using local WebAssembly deep learning—with zero cloud audio transmission.

## 2. Core Architecture (Hybrid Edge AI + Deterministic Control)
The system strictly separates probabilistic AI perception from deterministic safety actuation:

1. **DSP & Audio Acquisition Layer (`js/audioEngine.js`, `js/pcmProcessor.js`)**
   - Captures microphone audio via Web Audio API (`AudioContext`, `MediaStreamAudioSourceNode`).
   - Drives a 60fps real-time FFT `AnalyserNode` (`fftSize = 1024`) for the visual spectrogram.
   - Buffers rolling PCM chunks (~0.975s / `16384` samples) using `AudioWorkletNode` (`pcmProcessor.js`) with an automatic fallback to `ScriptProcessorNode` if AudioWorklet is unavailable.
   - Always pass the actual `audioCtx.sampleRate` into MediaPipe's `classify(pcmData, sampleRate)` to avoid hardware sample-rate mismatch bugs across Windows/Android browsers.

2. **Real AI Perception Layer (`js/aiClassifier.js`)**
   - Uses `@mediapipe/tasks-audio` (pinned to `@0.10.14` via jsDelivr ESM CDN) running Google's **YAMNet** (`yamnet.tflite`, MobileNetV1 CNN trained on AudioSet with 521 classes) locally in WebAssembly.
   - WASM root: `https://cdn.jsdelivr.net/npm/@mediapipe/tasks-audio@0.10.14/wasm`
   - Model URL: `https://storage.googleapis.com/mediapipe-models/audio_classifier/yamnet/float32/1/yamnet.tflite`
   - Tracks and exposes real-time inference latency (ms) and top-5 raw YAMNet predictions for technical transparency.

3. **Deterministic Alert Control Layer (`js/fsm.js`)**
   - Implements a per-category **Sliding-Window Moving Average + Schmitt-Trigger Hysteresis FSM** to eliminate noise spikes and UI flickering.
   - **States:**
     - `IDLE`: Baseline monitoring.
     - `VERIFYING`: Smoothed confidence exceeds `upperThreshold` (e.g., `0.45`–`0.55` depending on priority); waits for consecutive frame confirmation (e.g., 2 frames) before triggering.
     - `ALERT_ACTIVE`: Confirmed detection. Triggers high-contrast visual alert banner, optional screen flash, `aria-live="assertive"` update, vibration pattern (`navigator.vibrate` if supported), and event log entry.
     - `COOLDOWN`: Triggered once smoothed confidence drops below `lowerThreshold` (e.g., `0.25`); holds for a short cooldown window (e.g., 2.5s) before returning to `IDLE` to prevent rapid re-trigger spam.
   - Expose user-adjustable sensitivity sliders (Threshold & Smoothing Window) in a collapsible "DSP / FSM Controls" drawer.

4. **Sound Mapping (`js/soundMap.js`)**
   - Maps official YAMNet AudioSet class names into 3 clear accessibility tiers:
     - **CRITICAL (`#ef4444` Red, SOS vibration `[300,100,300,100,300]`):** `Siren`, `Civil defense siren`, `Police car (siren)`, `Ambulance (siren)`, `Fire engine, fire truck (siren)`, `Fire alarm`, `Smoke detector, smoke alarm`, `Alarm`, `Glass`, `Shatter`, `Breaking`, `Screaming`.
     - **WARNING (`#f59e0b` Amber, Double-pulse `[200,100,200]`):** `Baby cry, infant cry`, `Crying, sobbing`, `Doorbell`, `Ding-dong`, `Knock`, `Tap`, `Vehicle horn, car horn, honking`, `Dog`, `Bark`.
     - **INFO (`#38bdf8` Sky, Single pulse `[120]`):** `Telephone bell ringing`, `Ringtone`, `Alarm clock`, `Beep, bleep`, `Boiling`, `Microwave oven`.

## 3. Tech Stack & Constraints
- **Zero Build Tools / Zero Bloat:** Pure Vanilla HTML5, CSS3, and ES6 Modules (`type="module"`). Must run directly via `python3 -m http.server` and deploy statically to Cloudflare Pages without `npm install` or bundlers.
- **Minimalist High-Contrast Dark-Mode UI:**
  - Background: `#09090b`, Surface: `#111114`, Border: `#27272a`, Primary Text: `#fafafa`, Muted Text: `#a1a1aa`.
  - Clean monospace readouts (`JetBrains Mono` / system `ui-monospace`) for telemetry, confidence scores, FFT frequency labels, and FSM state badges.
  - Accessible design: WCAG AAA contrast on alerts, large tap targets, `prefers-reduced-motion` support, and a toggle to disable full-screen strobe flash for photosensitive users.
- **Offline-First PWA (`manifest.json`, `sw.js`):**
  - Cache the entire app shell plus MediaPipe WASM and `yamnet.tflite` model on first load so the app works completely offline afterward.
  - Display an honest online/offline & model-cache status indicator.
- **Bilingual UI (`js/i18n.js`):**
  - Default language: **English (`en`)** for global hackathon judges.
  - Instant toggle to **Burmese (`my`)** to demonstrate localized humanitarian accessibility.
- **Judge Demo / Simulation Lab:**
  - Include a built-in **"Demo & Test Lab"** panel so judges can test the pipeline even without a microphone or live siren:
    1. **Audio Synthesizer Test:** Generates a realistic Web Audio siren sweep / alarm beep through speakers (or routed directly) to verify the real-time FFT Spectrogram.
    2. **FSM Pipeline Simulator:** Injects realistic noisy probability frames into the real `AlertFSM` engine so judges can watch `IDLE -> VERIFYING -> ALERT_ACTIVE -> COOLDOWN` transitions, hysteresis debouncing, and visual alerts live. Clearly badge simulated events as `[SIMULATED]`.

## 4. Responsible AI & Privacy Guardrails
- **Zero-Retention Privacy:** Raw audio buffers stay strictly in volatile RAM and are overwritten immediately. Never record, save to IndexedDB, or send audio over the network.
- Display a permanent privacy telemetry pill: `Local WASM • 0 B Sent to Cloud`.
- Include a dedicated **"Responsible AI & Limitations"** modal clearly documenting:
  - AudioSet training bias (Western siren patterns may score higher than regional alarms).
  - Acoustic limitations (heavy background noise, phone mic frequency roll-off, overlapping sounds).
  - Safety disclaimer: Assistive tool only, not a replacement for certified life-safety fire/medical alert hardware.

## 5. Folder Structure
```text
acoustic-alert-radar/
├── AGENTS.md
├── README.md
├── index.html
├── manifest.json
├── sw.js
├── css/
│   └── style.css
└── js/
    ├── app.js
    ├── audioEngine.js
    ├── pcmProcessor.js
    ├── aiClassifier.js
    ├── fsm.js
    ├── soundMap.js
    ├── spectrogram.js
    └── i18n.js