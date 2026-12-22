/**
 * Acoustic Alert Radar — Main Application Controller
 * Coordinates DSP capture, local YAMNet WASM inference, deterministic FSM alerts,
 * 60fps FFT spectrogram rendering, bilingual UI, and Judge Demo simulation.
 */

import { TIERS, lookupSound, getIconSvg, aggregateTierScores } from './soundMap.js';
import { AlertFSM, FSM_STATES, ESCALATION_STAGES } from './fsm.js';
import { AudioEngine } from './audioEngine.js';
import { AIClassifier } from './aiClassifier.js';
import { SpectrogramRenderer } from './spectrogram.js';
import { createTranslator } from './i18n.js';

const i18n = createTranslator('en');
const ESCALATION_STORAGE_KEY = 'aar_escalation_config_v1';
const MIC_GAIN_STORAGE_KEY = 'aar_mic_gain_v1';
const MIC_DEVICE_STORAGE_KEY = 'aar_mic_device_v1';
let deferredPrompt = null;

// DOM Elements
const dom = {
  safeFlashOverlay: document.getElementById('safe-flash-overlay'),
  alertLiveRegion: document.getElementById('alert-live-region'),
  statusPill: document.getElementById('status-pill'),
  statusPillText: document.getElementById('status-pill-text'),
  btnRetryModel: document.getElementById('btn-retry-model'),
  btnNightGuard: document.getElementById('btn-night-guard'),
  btnLangToggle: document.getElementById('btn-lang-toggle'),
  installAppBtn: document.getElementById('installAppBtn'),
  btnRaiOpen: document.getElementById('btn-rai-open'),
  installStatusBanner: document.getElementById('installStatusBanner'),
  installStatusText: document.getElementById('installStatusText'),
  installBannerCloseBtn: document.getElementById('installBannerCloseBtn'),

  heroPanel: document.getElementById('hero-panel'),
  fsmStateBadge: document.getElementById('fsm-state-badge'),
  fsmStepItems: Array.from(document.querySelectorAll('.fsm-dots li')),
  tierCards: {
    CRITICAL: document.getElementById('tier-card-CRITICAL'),
    WARNING: document.getElementById('tier-card-WARNING'),
    INFO: document.getElementById('tier-card-INFO'),
  },
  micStatusBadge: document.getElementById('mic-status-badge'),
  btnMicToggle: document.getElementById('btn-mic-toggle'),
  btnMicLabel: document.getElementById('btn-mic-label'),
  btnSpeakerVoiceTest: document.getElementById('btn-speaker-voice-test'),
  liveProofPill: document.getElementById('live-proof-pill'),
  heroIcon: document.getElementById('hero-icon'),
  heroTierBadge: document.getElementById('hero-tier-badge'),
  heroSoundName: document.getElementById('hero-sound-name'),
  heroSubtext: document.getElementById('hero-subtext'),
  heroConfidenceBar: document.getElementById('hero-confidence-bar'),
  heroConfidenceVal: document.getElementById('hero-confidence-val'),
  heroRawVal: document.getElementById('hero-raw-val'),
  heroEscalationBar: document.getElementById('hero-escalation-bar'),
  escalationStageBadge: document.getElementById('escalation-stage-badge'),
  escalationSustainedText: document.getElementById('escalation-sustained-text'),
  escalationCountdownText: document.getElementById('escalation-countdown-text'),
  btnTesterEscalateNow: document.getElementById('btn-tester-escalate-now'),
  micErrorBanner: document.getElementById('mic-error-banner'),
  toggleSafeFlash: document.getElementById('toggle-safe-flash'),
  btnAcknowledge: document.getElementById('btn-acknowledge'),

  rmsMeterFill: document.getElementById('rms-meter-fill'),
  rmsDbValue: document.getElementById('rms-db-value'),
  spectrogramCanvas: document.getElementById('spectrogram-canvas'),

  metricLatency: document.getElementById('metric-latency'),
  metricSamplerate: document.getElementById('metric-samplerate'),
  metricDsp: document.getElementById('metric-dsp'),
  top5List: document.getElementById('top5-list'),
  historyList: document.getElementById('history-list'),
  btnClearHistory: document.getElementById('btn-clear-history'),

  micDeviceSelect: document.getElementById('mic-device-select'),
  sliderMicGain: document.getElementById('slider-mic-gain'),
  valMicGain: document.getElementById('val-mic-gain'),
  sliderThreshold: document.getElementById('slider-threshold'),
  valThreshold: document.getElementById('val-threshold'),
  sliderWindow: document.getElementById('slider-window'),
  valWindow: document.getElementById('val-window'),
  sliderCooldown: document.getElementById('slider-cooldown'),
  valCooldown: document.getElementById('val-cooldown'),
  toggleCritical: document.getElementById('toggle-tier-critical'),
  toggleWarning: document.getElementById('toggle-tier-warning'),
  toggleInfo: document.getElementById('toggle-tier-info'),

  escalationDelay: document.getElementById('escalation-delay'),
  inputWebhookUrl: document.getElementById('input-webhook-url'),
  inputTgToken: document.getElementById('input-tg-token'),
  inputTgChatId: document.getElementById('input-tg-chatid'),
  btnTestDispatch: document.getElementById('btn-test-dispatch'),
  btnClearEscalation: document.getElementById('btn-clear-escalation'),
  dispatchStatusMsg: document.getElementById('dispatch-status-msg'),

  btnSynthSiren: document.getElementById('btn-synth-siren'),
  btnSynthSmoke: document.getElementById('btn-synth-smoke'),
  btnSynthKnock: document.getElementById('btn-synth-knock'),
  btnSynthStop: document.getElementById('btn-synth-stop'),
  inputTestAudioFile: document.getElementById('input-test-audio-file'),
  btnTestAudioFile: document.getElementById('btn-test-audio-file'),
  testPipelineStatus: document.getElementById('test-pipeline-status'),

  nightGuardPanel: document.getElementById('night-guard-panel'),
  nightPulseDot: document.getElementById('night-pulse-dot'),
  nightGuardStatus: document.getElementById('night-guard-status'),
  nightClockTime: document.getElementById('night-clock-time'),
  nightClockDate: document.getElementById('night-clock-date'),
  nightWakeLockNote: document.getElementById('night-wakelock-note'),
  nightSustainedStatus: document.getElementById('night-sustained-status'),
  btnNightMic: document.getElementById('btn-night-mic'),
  btnNightExit: document.getElementById('btn-night-exit'),

  raiModal: document.getElementById('rai-modal'),
  btnRaiClose: document.getElementById('btn-rai-close'),
};

// Application State
const appState = {
  modelStatus: 'unloaded',
  modelProgress: 0,
  modelDetail: '',
  micRunning: false,
  liveTestBoost: false,
  userEscalationDelaySec: 180,
  lastDispatchHeroNote: '',
  captureMode: 'idle',
  rafId: null,
  history: [],
  lastSnapshot: null,
  lastTop5: [],
  nightGuard: false,
  wakeLock: null,
  wakeLockSupported: 'wakeLock' in navigator,
  nightClockTimer: null,
};

function loadMicGain() {
  try {
    const raw = localStorage.getItem(MIC_GAIN_STORAGE_KEY);
    const parsed = Number(raw);
    if (!Number.isNaN(parsed) && parsed >= 1.0 && parsed <= 4.0) {
      return parsed;
    }
  } catch {
    // Ignore storage errors
  }
  return 2.0;
}

function saveMicGain(value) {
  try {
    localStorage.setItem(MIC_GAIN_STORAGE_KEY, String(value));
  } catch {
    // Ignore storage errors
  }
}

function loadMicDeviceId() {
  try {
    return localStorage.getItem(MIC_DEVICE_STORAGE_KEY) || '';
  } catch {
    return '';
  }
}

function saveMicDeviceId(deviceId) {
  try {
    localStorage.setItem(MIC_DEVICE_STORAGE_KEY, deviceId || '');
  } catch {
    // Ignore storage errors
  }
}

// Instantiate Core Modules
const spectrogram = new SpectrogramRenderer(dom.spectrogramCanvas, { maxFreqHz: 8000 });

const fsm = new AlertFSM({
  baseThreshold: 0.32,
  windowSize: 3,
  cooldownMs: 2000,
  holdGraceMs: 3500,
  silenceClearMs: 4000,
  localAlertHoldMs: 2000,
  sustainedThresholdMs: 180000,
  episodeGapResetMs: 4000,
  onTransition: handleFsmTransition,
  onEscalation: handleFsmEscalation,
  onUpdate: renderFsmSnapshot,
});

const aiClassifier = new AIClassifier({
  onStatus: ({ status, progress, detail }) => {
    appState.modelStatus = status;
    appState.modelProgress = progress;
    appState.modelDetail = detail;
    renderNetworkAndModelStatus();
  },
});

const audioEngine = new AudioEngine({
  micGain: loadMicGain(),
  deviceId: loadMicDeviceId(),
  onPcmChunk: handlePcmChunk,
  onStateChange: ({ running, mode, sampleRate }) => {
    appState.micRunning = running;
    appState.captureMode = mode;
    updateMicUi(running, mode, sampleRate);
    syncAnimationLoop();
  },
  onSynthStateChange: (activeType) => {
    dom.btnSynthStop.hidden = !activeType;
    if (!activeType) {
      dom.testPipelineStatus.hidden = true;
    }
    syncAnimationLoop();
  },
  onError: (err) => {
    dom.micErrorBanner.textContent = `${i18n.t('micDenied')} (${err?.message || 'Error'})`;
    dom.micErrorBanner.hidden = false;
  },
});

/* ==========================================================================
   AI Inference & Audio Frame Handling
   ========================================================================== */
function handlePcmChunk({ pcm, sampleRate }) {
  if (aiClassifier.status !== 'ready') return;

  const { predictions, top5, latencyMs, rawDb, boostedDb, agcGainDb } =
    aiClassifier.classify(pcm, sampleRate);
  dom.metricLatency.textContent = `${latencyMs.toFixed(1)} ms`;
  appState.lastTop5 = top5;
  renderTop5(top5);

  if (appState.liveTestBoost) {
    dom.liveProofPill.textContent = `${i18n.t('liveProofPrefix')} • ${rawDb.toFixed(0)} dB → ${boostedDb.toFixed(0)} dB (+${agcGainDb} dB AGC)`;
  }

  const tierScores = aggregateTierScores(predictions);
  fsm.processFrame(tierScores, { isSimulated: false });
}

/* ==========================================================================
   60fps Spectrogram & RMS Visualization Loop
   ========================================================================== */
function syncAnimationLoop() {
  const shouldAnimate = Boolean(audioEngine.getActiveAnalyser());
  if (shouldAnimate && !appState.rafId) {
    const loop = () => {
      const frame = audioEngine.readAnalysisFrame();
      if (!frame) {
        appState.rafId = null;
        dom.rmsMeterFill.style.width = '0%';
        dom.rmsDbValue.textContent = '-90 dB';
        return;
      }

      spectrogram.pushFrame(frame.freqData, frame.sampleRate, frame.fftSize);

      // Map -75 dBFS..0 dBFS to 0%..100%
      const pct = Math.max(0, Math.min(100, ((frame.db + 75) / 75) * 100));
      dom.rmsMeterFill.style.width = `${pct.toFixed(0)}%`;
      dom.rmsDbValue.textContent = `${frame.db.toFixed(0)} dB`;

      appState.rafId = requestAnimationFrame(loop);
    };
    appState.rafId = requestAnimationFrame(loop);
  } else if (!shouldAnimate && appState.rafId) {
    cancelAnimationFrame(appState.rafId);
    appState.rafId = null;
    dom.rmsMeterFill.style.width = '0%';
    dom.rmsDbValue.textContent = '-90 dB';
  }
}

/* ==========================================================================
   FSM Transitions, Haptics, Live Region & Safe Flash
   ========================================================================== */
function handleFsmTransition(event) {
  const { tierId, to, label, i18nKey, smoothedScore, isSimulated, timestamp } = event;
  const tier = TIERS[tierId];

  if (to === FSM_STATES.ALERT_ACTIVE) {
    appState.lastDispatchHeroNote = '';
    const displaySound = i18nKey ? i18n.t(i18nKey) : label || i18n.t(tier.i18nKey);
    const tierName = i18n.t(tier.i18nKey);

    // Safe Vibration API actuation
    if (typeof navigator.vibrate === 'function') {
      try {
        navigator.vibrate(tier.vibrationPattern);
      } catch {
        // Ignore if browser blocks vibration before gesture
      }
    }

    // Assertive screen-reader announcement (confirmed alerts only)
    const simPrefix = isSimulated ? `${i18n.t('simulatedTag')} ` : '';
    dom.alertLiveRegion.textContent = `${simPrefix}${tierName}: ${displaySound} (${Math.round(smoothedScore * 100)}%)`;

    // Safe Flash overlay (off by default; only pulses if user opted in)
    updateSafeFlash(tierId, true);

    // Append to Event Log
    appState.history.unshift({
      id: `${timestamp}-${tierId}`,
      tierId,
      label: label || tierId,
      i18nKey,
      score: smoothedScore,
      isSimulated,
      timestamp,
    });
    if (appState.history.length > 25) {
      appState.history.length = 25;
    }
    renderHistory();
  } else if (event.from === FSM_STATES.ALERT_ACTIVE) {
    updateSafeFlash(tierId, false);
  }
}

async function handleFsmEscalation(event) {
  const { tierId, toStage, label, i18nKey, smoothedScore, sustainedDurationMs, isSimulated } = event;
  const tier = TIERS[tierId];
  const displaySound = i18nKey ? i18n.t(i18nKey) : label || i18n.t(tier.i18nKey);

  if (toStage === ESCALATION_STAGES.SUSTAINED_VERIFYING) {
    if (typeof navigator.vibrate === 'function') {
      try {
        navigator.vibrate([400, 100, 400, 100, 400]);
      } catch {
        // Ignore
      }
    }
    const simPrefix = isSimulated ? `${i18n.t('simulatedTag')} ` : '';
    dom.alertLiveRegion.textContent = `${simPrefix}${i18n.t('escStage2Title')}: ${displaySound}`;
  } else if (toStage === ESCALATION_STAGES.ESCALATED_DISPATCH) {
    if (isSimulated) {
      setDispatchStatus(`${i18n.t('simulatedTag')} ${i18n.t('dispatchSimDryRun')}`, 'ok');
      return;
    }
    await dispatchEscalationAlert({
      tierId,
      soundLabel: label || displaySound,
      confidence: smoothedScore,
      sustainedDurationMs,
      isTest: false,
    });
  }
}

function updateSafeFlash(tierId, active) {
  if (!active || !dom.toggleSafeFlash.checked || (tierId !== 'CRITICAL' && tierId !== 'WARNING')) {
    dom.safeFlashOverlay.classList.remove('is-pulsing');
    dom.safeFlashOverlay.removeAttribute('data-tier');
    return;
  }
  dom.safeFlashOverlay.setAttribute('data-tier', tierId);
  dom.safeFlashOverlay.classList.add('is-pulsing');
}

function renderFsmSnapshot(snapshot) {
  appState.lastSnapshot = snapshot;
  const primary = snapshot.primary;
  const state = primary.state;
  const tierId = state === FSM_STATES.IDLE ? 'IDLE' : primary.tierId;

  dom.heroPanel.setAttribute('data-state', state);
  dom.heroPanel.setAttribute('data-tier', tierId);

  dom.fsmStateBadge.setAttribute('data-state', state);
  dom.fsmStateBadge.textContent = i18n.t(`state_${state}`);

  for (const li of dom.fsmStepItems) {
    li.classList.toggle('is-current', li.dataset.step === state);
  }

  // Confidence bar & numbers
  const smoothedPct = Math.round((primary.smoothedScore || 0) * 100);
  const rawPct = Math.round((primary.rawScore || 0) * 100);
  dom.heroConfidenceBar.value = smoothedPct;
  dom.heroConfidenceVal.textContent = `${smoothedPct}%`;
  dom.heroRawVal.textContent = `${rawPct}%`;

  // Acknowledge button visibility
  const isEscalating =
    primary.escalationStage === ESCALATION_STAGES.SUSTAINED_VERIFYING ||
    primary.escalationStage === ESCALATION_STAGES.ESCALATED_DISPATCH;
  dom.btnAcknowledge.hidden =
    state !== FSM_STATES.ALERT_ACTIVE && state !== FSM_STATES.VERIFYING && !isEscalating;

  // Toggle Night Guard visibility: snap immediately to full-brightness alert UI when detecting/escalating
  const hasActiveAlert =
    state === FSM_STATES.VERIFYING || state === FSM_STATES.ALERT_ACTIVE || isEscalating;
  document.body.classList.toggle('has-active-alert', hasActiveAlert);
  if (appState.nightGuard) {
    dom.nightGuardPanel.hidden = hasActiveAlert;
  }

  renderEscalationBar(primary);
  renderNightSustainedStatus(primary);

  // Highlight matching Sound Tier card dynamically when verifying or active
  for (const [id, card] of Object.entries(dom.tierCards)) {
    if (!card) continue;
    const ch = snapshot.channels?.[id];
    const isHit = Boolean(
      ch &&
        (ch.state === FSM_STATES.VERIFYING ||
          ch.state === FSM_STATES.ALERT_ACTIVE ||
          ch.escalationStage === ESCALATION_STAGES.SUSTAINED_VERIFYING ||
          ch.escalationStage === ESCALATION_STAGES.ESCALATED_DISPATCH)
    );
    card.setAttribute('data-detected', String(isHit));
  }

  if (state === FSM_STATES.IDLE) {
    dom.heroTierBadge.hidden = true;
    dom.heroIcon.innerHTML = getIconSvg('radar', 30);
    dom.heroSoundName.textContent = appState.micRunning
      ? i18n.t('heroIdleTitle')
      : i18n.t('heroStandbyTitle');
    dom.heroSubtext.textContent = appState.micRunning
      ? i18n.t('heroIdleSub')
      : i18n.t('heroStandbySub');
    updateSafeFlash(null, false);
  } else if (state === FSM_STATES.VERIFYING) {
    const tier = TIERS[primary.tierId];
    const sndName = primary.activeI18nKey ? i18n.t(primary.activeI18nKey) : primary.activeLabel || i18n.t(tier.i18nKey);
    dom.heroTierBadge.hidden = false;
    dom.heroTierBadge.setAttribute('data-tier', primary.tierId);
    dom.heroTierBadge.textContent = i18n.t(tier.i18nKey);
    dom.heroIcon.innerHTML = getIconSvg(primary.activeIcon || 'alert', 36);
    dom.heroSoundName.textContent = `${i18n.t('heroVerifyingTitle')} (${sndName})`;
    dom.heroSubtext.textContent = `${primary.verifyCount}/${primary.thresholds.confirmFrames} • Threshold ${(primary.thresholds.upper * 100).toFixed(0)}%`;
  } else if (state === FSM_STATES.ALERT_ACTIVE) {
    const tier = TIERS[primary.tierId];
    const sndName = primary.activeI18nKey ? i18n.t(primary.activeI18nKey) : primary.activeLabel || i18n.t(tier.i18nKey);
    dom.heroTierBadge.hidden = false;
    dom.heroTierBadge.setAttribute('data-tier', primary.tierId);
    dom.heroTierBadge.textContent = i18n.t(tier.i18nKey);
    dom.heroIcon.innerHTML = getIconSvg(primary.activeIcon || 'alert', 36);
    dom.heroSoundName.textContent = sndName;
    dom.heroSubtext.textContent = primary.activeLabel || tier.id;
    updateSafeFlash(primary.tierId, true);
  } else if (state === FSM_STATES.COOLDOWN) {
    const tier = TIERS[primary.tierId];
    const remSec = (primary.cooldownRemainingMs / 1000).toFixed(1);
    dom.heroTierBadge.hidden = false;
    dom.heroTierBadge.setAttribute('data-tier', primary.tierId);
    dom.heroTierBadge.textContent = i18n.t(tier.i18nKey);
    dom.heroIcon.innerHTML = getIconSvg(primary.activeIcon || 'radar', 36);
    dom.heroSoundName.textContent = `${i18n.t('heroCooldownTitle')} (${remSec}s)`;
    dom.heroSubtext.textContent = i18n.t('heroCooldownSub');
    updateSafeFlash(null, false);
  }
}

function renderEscalationBar(primary) {
  const stage = primary.escalationStage || ESCALATION_STAGES.NONE;
  if (stage === ESCALATION_STAGES.NONE) {
    dom.heroEscalationBar.hidden = true;
    dom.heroEscalationBar.removeAttribute('data-stage');
    dom.btnTesterEscalateNow.hidden = true;
    return;
  }

  dom.heroEscalationBar.hidden = false;
  dom.heroEscalationBar.setAttribute('data-stage', stage);
  const sustainedSec = Math.round((primary.sustainedDurationMs || 0) / 1000);
  const thresholdSec = Math.round((primary.sustainedThresholdMs || 180000) / 1000);
  const modeSuffix = appState.liveTestBoost ? ` • ${i18n.t('escTestWindowTag')}` : '';
  dom.escalationSustainedText.textContent = `${i18n.t('escSustainedPrefix')}: ${sustainedSec}s / ${thresholdSec}s${modeSuffix}`;

  const canSkipToDispatch =
    stage === ESCALATION_STAGES.LOCAL_ALERT ||
    stage === ESCALATION_STAGES.SUSTAINED_VERIFYING;
  dom.btnTesterEscalateNow.hidden = !canSkipToDispatch;

  if (stage === ESCALATION_STAGES.LOCAL_ALERT) {
    dom.escalationStageBadge.textContent = i18n.t('escStage1Badge');
    const remSec = Math.ceil((primary.sustainedRemainingMs || 0) / 1000);
    dom.escalationCountdownText.textContent = `${i18n.t('escStage2In')} (${remSec}s)`;
  } else if (stage === ESCALATION_STAGES.SUSTAINED_VERIFYING) {
    dom.escalationStageBadge.textContent = i18n.t('escStage2Badge');
    const remSec = Math.ceil((primary.sustainedRemainingMs || 0) / 1000);
    dom.escalationCountdownText.textContent = `${i18n.t('escDispatchIn')} ${remSec}s`;
  } else if (stage === ESCALATION_STAGES.ESCALATED_DISPATCH) {
    dom.escalationStageBadge.textContent = i18n.t('escStage3Badge');
    dom.escalationCountdownText.textContent =
      appState.lastDispatchHeroNote ||
      (primary.episodeSimulated ? i18n.t('dispatchSimDryRun') : i18n.t('escDispatchedNote'));
  }
}

function renderNightSustainedStatus(primary) {
  const thresholdSec = Math.round((primary.sustainedThresholdMs || 180000) / 1000);
  const stage = primary.escalationStage || ESCALATION_STAGES.NONE;
  if (stage === ESCALATION_STAGES.NONE) {
    dom.nightSustainedStatus.textContent = `${i18n.t('nightSustainedStandby')} (${thresholdSec}s)`;
    return;
  }
  const sustainedSec = Math.round((primary.sustainedDurationMs || 0) / 1000);
  dom.nightSustainedStatus.textContent = `${i18n.t('escSustainedPrefix')}: ${sustainedSec}s / ${thresholdSec}s`;
}

/* ==========================================================================
   Telemetry, Top-5 & History Rendering
   ========================================================================== */
function renderTop5(list) {
  if (!list || list.length === 0) {
    dom.top5List.innerHTML = `<p class="empty-note">${escapeHtml(i18n.t('top5Empty'))}</p>`;
    return;
  }

  dom.top5List.innerHTML = list
    .slice(0, 3)
    .map((item) => {
      const mapped = lookupSound(item.categoryName);
      const pct = Math.min(100, Math.max(0, Math.round(item.score * 100)));
      const tierAttr = mapped ? `data-tier="${mapped.tier}"` : '';
      const nameCls = mapped ? 'pred-name is-mapped' : 'pred-name';
      const labelText = mapped ? `${i18n.t(mapped.i18nKey)} (${item.categoryName})` : item.categoryName;

      return `
        <div class="pred-row">
          <span class="${nameCls}" title="${escapeHtml(item.categoryName)}">${escapeHtml(labelText)}</span>
          <div class="pred-bar-bg" aria-hidden="true">
            <div class="pred-bar-fill" ${tierAttr} style="width:${pct}%"></div>
          </div>
          <span class="pred-score mono">${pct}%</span>
        </div>
      `;
    })
    .join('');
}

function renderHistory() {
  if (appState.history.length === 0) {
    dom.historyList.innerHTML = `<li class="empty-note">${escapeHtml(i18n.t('historyEmpty'))}</li>`;
    return;
  }

  dom.historyList.innerHTML = appState.history
    .map((entry) => {
      const tier = TIERS[entry.tierId];
      const tierName = i18n.t(tier.i18nKey);
      const soundName = entry.i18nKey ? i18n.t(entry.i18nKey) : entry.label;
      const timeStr = new Date(entry.timestamp).toLocaleTimeString([], {
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
      });
      const simTag = entry.isSimulated ? `<span class="sim-badge mono">${escapeHtml(i18n.t('simulatedTag'))}</span>` : '';

      return `
        <li class="history-item">
          <span class="history-left">
            <span class="tier-pill mono" data-tier="${entry.tierId}">${escapeHtml(tierName)}</span>
            <span class="history-label">${escapeHtml(soundName)} (${Math.round(entry.score * 100)}%)</span>
            ${simTag}
          </span>
          <time class="history-time mono">${timeStr}</time>
        </li>
      `;
    })
    .join('');
}

/* ==========================================================================
   Status, Mic & Localization UI Helpers
   ========================================================================== */
function renderNetworkAndModelStatus() {
  const online = navigator.onLine;
  const { modelStatus, modelProgress, modelDetail } = appState;

  dom.btnRetryModel.hidden = modelStatus !== 'error';

  if (modelStatus === 'loading') {
    dom.statusPill.setAttribute('data-status', 'loading');
    if (modelDetail === 'model') {
      dom.statusPillText.textContent = `${i18n.t('modelLoadingTflite')} ${modelProgress}% • ${i18n.t('localZeroCloud')}`;
    } else if (modelDetail === 'init') {
      dom.statusPillText.textContent = `${i18n.t('modelInitializing')} • ${i18n.t('localZeroCloud')}`;
    } else {
      dom.statusPillText.textContent = `${i18n.t('modelLoadingWasm')} • ${i18n.t('localZeroCloud')}`;
    }
    return;
  }

  if (modelStatus === 'ready') {
    dom.statusPill.setAttribute('data-status', online ? 'ready' : 'offline');
    dom.statusPillText.textContent = online
      ? `${i18n.t('modelReadyOnline')} • ${i18n.t('localZeroCloud')}`
      : `${i18n.t('modelReadyOffline')} • ${i18n.t('localZeroCloud')}`;
    return;
  }

  if (modelStatus === 'error') {
    dom.statusPill.setAttribute('data-status', 'error');
    dom.statusPillText.textContent = `${i18n.t('modelError')} (${online ? i18n.t('netOnline') : i18n.t('netOffline')})`;
    return;
  }

  dom.statusPill.setAttribute('data-status', online ? 'loading' : 'offline');
  dom.statusPillText.textContent = `${i18n.t('modelUnloaded')} • ${i18n.t('localZeroCloud')}`;
}

function updateMicUi(running, mode, sampleRate) {
  dom.heroPanel.setAttribute('data-monitoring', String(running));
  dom.btnMicToggle.classList.toggle('is-active', running);
  dom.btnMicLabel.textContent = running ? i18n.t('btnStopMic') : i18n.t('btnStartMic');
  dom.micStatusBadge.setAttribute('data-active', String(running));
  dom.micStatusBadge.textContent = running ? i18n.t('micActive') : i18n.t('micStandby');

  if (running) {
    dom.micErrorBanner.hidden = true;
    dom.metricSamplerate.textContent = `${sampleRate} Hz`;
    dom.metricDsp.textContent = mode === 'worklet' ? 'AudioWorklet' : 'ScriptProc';
  } else {
    dom.metricSamplerate.textContent = '-- Hz';
    dom.metricDsp.textContent = 'Standby';
  }

  dom.btnNightMic.textContent = running ? i18n.t('btnStopMic') : i18n.t('btnStartMic');
  dom.nightPulseDot.classList.toggle('is-listening', running);
}

function applyTranslations() {
  for (const el of document.querySelectorAll('[data-i18n]')) {
    const key = el.getAttribute('data-i18n');
    el.textContent = i18n.t(key);
  }
  dom.btnLangToggle.setAttribute('aria-label', i18n.t('langToggleAria'));
  dom.valWindow.textContent = `${dom.sliderWindow.value} ${i18n.t('sliderWindowUnit')}`;
  updateMicUi(appState.micRunning, appState.captureMode, audioEngine.sampleRate);
  updateNightWakeLockLabel();
  renderNetworkAndModelStatus();
  renderTop5(appState.lastTop5);
  renderHistory();
  if (appState.lastSnapshot) {
    renderFsmSnapshot(appState.lastSnapshot);
  }
}

function escapeHtml(str) {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/* ==========================================================================
   Genuine YAMNet Audio Testing (Synthesized Signals & Uploaded Clips)
   ========================================================================== */
async function runGenuineSynthTest(type) {
  dom.testPipelineStatus.hidden = false;
  if (aiClassifier.status !== 'ready') {
    dom.testPipelineStatus.textContent = i18n.t('testLoadingModel');
    await aiClassifier.init();
  }
  fsm.reset();
  dom.testPipelineStatus.textContent = i18n.t('testRunningSynth');
  await audioEngine.playSynthTest(type);
}

async function runGenuineFileTest() {
  const file = dom.inputTestAudioFile.files?.[0];
  if (!file) {
    dom.testPipelineStatus.hidden = false;
    dom.testPipelineStatus.textContent = i18n.t('testNoFileSelected');
    return;
  }

  dom.testPipelineStatus.hidden = false;
  try {
    if (aiClassifier.status !== 'ready') {
      dom.testPipelineStatus.textContent = i18n.t('testLoadingModel');
      await aiClassifier.init();
    }
    fsm.reset();
    dom.testPipelineStatus.textContent = `${i18n.t('testRunningFile')}: ${file.name}`;
    await audioEngine.playAudioFileTest(file);
  } catch (err) {
    dom.testPipelineStatus.textContent = `${i18n.t('testFileError')} (${err?.message || 'Error'})`;
  }
}

/* ==========================================================================
   Night Guard Bedside Mode & Screen Wake Lock
   ========================================================================== */
function updateNightClock() {
  const now = new Date();
  dom.nightClockTime.textContent = now.toLocaleTimeString([], {
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });
  dom.nightClockDate.textContent = now.toLocaleDateString([], {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
  });
}

function updateNightWakeLockLabel() {
  if (!appState.wakeLockSupported) {
    dom.nightWakeLockNote.textContent = i18n.t('wakeLockUnsupported');
  } else if (appState.wakeLock) {
    dom.nightWakeLockNote.textContent = i18n.t('wakeLockActive');
  } else {
    dom.nightWakeLockNote.textContent = i18n.t('wakeLockInactive');
  }
}

async function requestWakeLock() {
  if (!appState.wakeLockSupported) {
    updateNightWakeLockLabel();
    return;
  }
  try {
    appState.wakeLock = await navigator.wakeLock.request('screen');
    appState.wakeLock.addEventListener('release', () => {
      appState.wakeLock = null;
      updateNightWakeLockLabel();
    });
  } catch {
    appState.wakeLock = null;
  }
  updateNightWakeLockLabel();
}

async function releaseWakeLock() {
  if (appState.wakeLock) {
    try {
      await appState.wakeLock.release();
    } catch {
      // Ignore
    }
    appState.wakeLock = null;
  }
  updateNightWakeLockLabel();
}

async function setNightGuard(enabled) {
  appState.nightGuard = Boolean(enabled);
  document.body.classList.toggle('is-night-guard', appState.nightGuard);
  dom.btnNightGuard.setAttribute('aria-pressed', String(appState.nightGuard));

  if (appState.nightGuard) {
    updateNightClock();
    if (!appState.nightClockTimer) {
      appState.nightClockTimer = setInterval(updateNightClock, 1000);
    }
    await requestWakeLock();
    const hasAlert = document.body.classList.contains('has-active-alert');
    dom.nightGuardPanel.hidden = hasAlert;
  } else {
    if (appState.nightClockTimer) {
      clearInterval(appState.nightClockTimer);
      appState.nightClockTimer = null;
    }
    dom.nightGuardPanel.hidden = true;
    await releaseWakeLock();
  }
}

document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible' && appState.nightGuard && !appState.wakeLock) {
    requestWakeLock();
  }
});

/* ==========================================================================
   Privacy-Preserving Escalation Config & Webhook / Telegram Dispatch
   ========================================================================== */
const ALLOWED_ESCALATION_SEC = new Set([120, 180, 300]);

function loadEscalationConfig() {
  let delaySec = 180;
  try {
    const raw = localStorage.getItem(ESCALATION_STORAGE_KEY);
    if (raw) {
      const cfg = JSON.parse(raw);
      const savedSec = Number(cfg.escalationDelaySec);
      const legacySec = Math.round(Number(cfg.sustainedThresholdMs) / 1000);
      if (ALLOWED_ESCALATION_SEC.has(savedSec)) {
        delaySec = savedSec;
      } else if (ALLOWED_ESCALATION_SEC.has(legacySec)) {
        delaySec = legacySec;
      }
      if (typeof cfg.webhookUrl === 'string') dom.inputWebhookUrl.value = cfg.webhookUrl;
      if (typeof cfg.tgToken === 'string') dom.inputTgToken.value = cfg.tgToken;
      if (typeof cfg.tgChatId === 'string') dom.inputTgChatId.value = cfg.tgChatId;
    }
  } catch {
    // Ignore malformed localStorage
  }

  appState.userEscalationDelaySec = delaySec;
  dom.escalationDelay.value = String(delaySec);
  if (!appState.liveTestBoost) {
    fsm.setConfig({
      sustainedThresholdMs: delaySec * 1000,
    });
  }
}

function saveEscalationConfig() {
  const parsedSec = Number(dom.escalationDelay.value);
  const delaySec = ALLOWED_ESCALATION_SEC.has(parsedSec) ? parsedSec : 180;
  appState.userEscalationDelaySec = delaySec;
  dom.escalationDelay.value = String(delaySec);

  const cfg = {
    escalationDelaySec: delaySec,
    sustainedThresholdMs: delaySec * 1000,
    escalationDelayMs: delaySec * 1000,
    webhookUrl: dom.inputWebhookUrl.value.trim(),
    tgToken: dom.inputTgToken.value.trim(),
    tgChatId: dom.inputTgChatId.value.trim(),
  };

  try {
    localStorage.setItem(ESCALATION_STORAGE_KEY, JSON.stringify(cfg));
  } catch {
    // Ignore storage quota errors
  }

  if (!appState.liveTestBoost) {
    fsm.setConfig({
      sustainedThresholdMs: delaySec * 1000,
    });
  }
  if (appState.lastSnapshot) {
    renderFsmSnapshot(appState.lastSnapshot);
  }
}

function setDispatchStatus(message, tone = 'ok') {
  dom.dispatchStatusMsg.hidden = !message;
  dom.dispatchStatusMsg.textContent = message;
  dom.dispatchStatusMsg.setAttribute('data-tone', tone);
}

async function dispatchEscalationAlert({ tierId, soundLabel, confidence, sustainedDurationMs, isTest }) {
  const webhookUrl = dom.inputWebhookUrl.value.trim();
  const tgToken = dom.inputTgToken.value.trim();
  const tgChatId = dom.inputTgChatId.value.trim();

  const hasWebhook = webhookUrl.length > 0;
  const hasTelegram = tgToken.length > 0 && tgChatId.length > 0;

  if (!hasWebhook && !hasTelegram) {
    setDispatchStatus(i18n.t('dispatchNoEndpoint'), 'error');
    if (!isTest) {
      appState.lastDispatchHeroNote = i18n.t('dispatchMissingSetupHero');
      if (appState.lastSnapshot?.primary) {
        renderEscalationBar(appState.lastSnapshot.primary);
      }
    }
    return;
  }

  const timestampIso = new Date().toISOString();
  const sustainedSec = Math.round((sustainedDurationMs || 0) / 1000);
  const pct = Math.round((confidence || 0) * 100);
  const prefix = isTest ? '[TEST] ' : '';

  const payload = {
    alert_label: soundLabel,
    tier: tierId,
    sustained_seconds: sustainedSec,
    timestamp: timestampIso,
    is_test: Boolean(isTest),
    confidence_pct: pct,
    privacy: '0_bytes_audio_transmitted',
  };

  const textSummary =
    `${prefix}EchoSense — Stage 3 Escalation\n` +
    `alert_label: ${soundLabel}\n` +
    `tier: ${tierId} (${pct}%)\n` +
    `sustained_seconds: ${sustainedSec}s\n` +
    `timestamp: ${timestampIso}`;

  const errors = [];

  if (hasWebhook) {
    try {
      const parsed = new URL(webhookUrl);
      if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
        throw new Error('Webhook URL must use https:// or http://');
      }
      const res = await fetch(webhookUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      if (!res.ok) {
        errors.push(`Webhook HTTP ${res.status}`);
      }
    } catch (err) {
      errors.push(`Webhook: ${err?.message || 'Network/CORS error'}`);
    }
  }

  if (hasTelegram) {
    try {
      const tgUrl = `https://api.telegram.org/bot${encodeURIComponent(tgToken)}/sendMessage`;
      const res = await fetch(tgUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          chat_id: tgChatId,
          text: textSummary,
        }),
      });
      if (!res.ok) {
        errors.push(`Telegram HTTP ${res.status}`);
      }
    } catch (err) {
      errors.push(`Telegram: ${err?.message || 'Network error'}`);
    }
  }

  if (errors.length > 0) {
    const errMsg = `${i18n.t('dispatchErrorPrefix')} ${errors.join(' | ')}`;
    setDispatchStatus(errMsg, 'error');
    if (!isTest) {
      appState.lastDispatchHeroNote = errMsg;
    }
  } else {
    const okMsg = isTest ? i18n.t('dispatchTestSuccess') : i18n.t('dispatchLiveSuccess');
    setDispatchStatus(okMsg, 'ok');
    if (!isTest) {
      appState.lastDispatchHeroNote = i18n.t('escDispatchedNote');
    }
  }

  if (!isTest && appState.lastSnapshot?.primary) {
    renderEscalationBar(appState.lastSnapshot.primary);
  }
}

/* ==========================================================================
   Event Wiring
   ========================================================================== */
dom.btnMicToggle.addEventListener('click', toggleMicrophone);
dom.btnNightMic.addEventListener('click', toggleMicrophone);

async function refreshMicDevices() {
  if (!dom.micDeviceSelect) return;
  const savedId = audioEngine.deviceId || loadMicDeviceId();
  const inputs = await audioEngine.listAudioInputs();

  dom.micDeviceSelect.innerHTML = '';
  const defaultOpt = document.createElement('option');
  defaultOpt.value = '';
  defaultOpt.textContent = i18n.t('micDeviceDefault');
  dom.micDeviceSelect.appendChild(defaultOpt);

  let foundSaved = false;
  for (const dev of inputs) {
    if (!dev.deviceId || dev.deviceId === 'default') continue;
    const opt = document.createElement('option');
    opt.value = dev.deviceId;
    opt.textContent = dev.label;
    if (dev.deviceId === savedId) foundSaved = true;
    dom.micDeviceSelect.appendChild(opt);
  }

  dom.micDeviceSelect.value = foundSaved ? savedId : '';
}

function setLiveTestBoost(enabled) {
  appState.liveTestBoost = Boolean(enabled);
  aiClassifier.setLiveTestBoost(appState.liveTestBoost);
  dom.btnSpeakerVoiceTest.setAttribute('aria-pressed', String(appState.liveTestBoost));

  if (appState.liveTestBoost) {
    const configuredSec = Number(dom.escalationDelay.value);
    if (ALLOWED_ESCALATION_SEC.has(configuredSec)) {
      appState.userEscalationDelaySec = configuredSec;
    }
    fsm.setConfig({
      baseThreshold: 0.28,
      confirmFramesOverride: 1,
      windowSize: 1,
      sustainedThresholdMs: 10000,
      localAlertHoldMs: 1500,
    });
    dom.liveProofPill.hidden = false;
    dom.liveProofPill.textContent = `${i18n.t('liveProofPrefix')} • -- dB → -- dB (+0 dB AGC)`;
  } else {
    const restoreSec = ALLOWED_ESCALATION_SEC.has(appState.userEscalationDelaySec)
      ? appState.userEscalationDelaySec
      : 180;
    fsm.setConfig({
      baseThreshold: Number(dom.sliderThreshold.value),
      confirmFramesOverride: null,
      windowSize: Number(dom.sliderWindow.value),
      sustainedThresholdMs: restoreSec * 1000,
      localAlertHoldMs: 2000,
    });
    dom.liveProofPill.hidden = true;
  }

  renderFsmSnapshot(fsm.getSnapshot());
}

async function toggleMicrophone() {
  if (appState.micRunning) {
    await audioEngine.stop();
    setLiveTestBoost(false);
    fsm.reset();
    return false;
  }

  audioEngine.stopSynth();
  dom.micErrorBanner.hidden = true;

  try {
    if (aiClassifier.status !== 'ready') {
      await aiClassifier.init();
    }
    await audioEngine.start();
    await refreshMicDevices();
    return true;
  } catch (err) {
    if (aiClassifier.status === 'error') {
      dom.micErrorBanner.textContent = `${i18n.t('modelError')}: ${err?.message || ''}`;
      dom.micErrorBanner.hidden = false;
    }
    return false;
  }
}

dom.btnSpeakerVoiceTest.addEventListener('click', async () => {
  if (!appState.micRunning) {
    const started = await toggleMicrophone();
    if (started) {
      setLiveTestBoost(true);
    }
    return;
  }
  setLiveTestBoost(!appState.liveTestBoost);
});

dom.micDeviceSelect.addEventListener('change', async () => {
  const nextId = dom.micDeviceSelect.value;
  audioEngine.setDeviceId(nextId);
  saveMicDeviceId(nextId);

  if (appState.micRunning) {
    await audioEngine.stop();
    fsm.reset();
    try {
      await audioEngine.start();
    } catch {
      // Handled by audioEngine onError
    }
  }
});

if (navigator.mediaDevices?.addEventListener) {
  navigator.mediaDevices.addEventListener('devicechange', () => {
    refreshMicDevices().catch(() => {});
  });
}

dom.btnNightGuard.addEventListener('click', () => setNightGuard(!appState.nightGuard));
dom.btnNightExit.addEventListener('click', () => setNightGuard(false));

dom.btnRetryModel.addEventListener('click', () => {
  aiClassifier.init().catch(() => {});
});

dom.btnLangToggle.addEventListener('click', () => {
  i18n.setLang(i18n.lang === 'en' ? 'my' : 'en');
  applyTranslations();
});

dom.btnAcknowledge.addEventListener('click', () => {
  appState.lastDispatchHeroNote = '';
  fsm.acknowledge();
  updateSafeFlash(null, false);
});

dom.btnTesterEscalateNow.addEventListener('click', () => {
  fsm.escalateNow();
});

dom.toggleSafeFlash.addEventListener('change', () => {
  if (!dom.toggleSafeFlash.checked) {
    updateSafeFlash(null, false);
  } else if (appState.lastSnapshot?.primary?.state === FSM_STATES.ALERT_ACTIVE) {
    updateSafeFlash(appState.lastSnapshot.primary.tierId, true);
  }
});

dom.btnClearHistory.addEventListener('click', () => {
  appState.history = [];
  renderHistory();
});

// DSP & FSM Tuning Sliders
dom.sliderMicGain.addEventListener('input', () => {
  const val = Number(dom.sliderMicGain.value);
  dom.valMicGain.textContent = `${val.toFixed(1)}x`;
  audioEngine.setMicGain(val);
  saveMicGain(val);
});

dom.sliderThreshold.addEventListener('input', () => {
  const val = Number(dom.sliderThreshold.value);
  dom.valThreshold.textContent = val.toFixed(2);
  fsm.setConfig({ baseThreshold: val });
});

dom.sliderWindow.addEventListener('input', () => {
  const val = Number(dom.sliderWindow.value);
  dom.valWindow.textContent = `${val} ${i18n.t('sliderWindowUnit')}`;
  fsm.setConfig({ windowSize: val });
});

dom.sliderCooldown.addEventListener('input', () => {
  const val = Number(dom.sliderCooldown.value);
  dom.valCooldown.textContent = `${val.toFixed(1)}s`;
  fsm.setConfig({ cooldownMs: Math.round(val * 1000) });
});

function syncTierToggles() {
  fsm.setConfig({
    enabledTiers: {
      CRITICAL: dom.toggleCritical.checked,
      WARNING: dom.toggleWarning.checked,
      INFO: dom.toggleInfo.checked,
    },
  });
}

dom.toggleCritical.addEventListener('change', syncTierToggles);
dom.toggleWarning.addEventListener('change', syncTierToggles);
dom.toggleInfo.addEventListener('change', syncTierToggles);

// Test & Calibration: Genuine YAMNet WASM Inference on Synthesized Signals & Audio Files
dom.btnSynthSiren.addEventListener('click', () => runGenuineSynthTest('siren'));
dom.btnSynthSmoke.addEventListener('click', () => runGenuineSynthTest('smoke'));
dom.btnSynthKnock.addEventListener('click', () => runGenuineSynthTest('knock'));
dom.btnSynthStop.addEventListener('click', () => audioEngine.stopSynth());
dom.btnTestAudioFile.addEventListener('click', () => runGenuineFileTest());

// Escalation Configuration & Test Dispatch
dom.escalationDelay.addEventListener('change', saveEscalationConfig);
dom.inputWebhookUrl.addEventListener('change', saveEscalationConfig);
dom.inputTgToken.addEventListener('change', saveEscalationConfig);
dom.inputTgChatId.addEventListener('change', saveEscalationConfig);

dom.btnTestDispatch.addEventListener('click', async () => {
  saveEscalationConfig();
  const delaySec = Number(dom.escalationDelay.value) || 180;
  await dispatchEscalationAlert({
    tierId: 'CRITICAL',
    soundLabel: 'Smoke detector, smoke alarm (Test)',
    confidence: 0.92,
    sustainedDurationMs: delaySec * 1000,
    isTest: true,
  });
});

dom.btnClearEscalation.addEventListener('click', () => {
  dom.inputWebhookUrl.value = '';
  dom.inputTgToken.value = '';
  dom.inputTgChatId.value = '';
  saveEscalationConfig();
  setDispatchStatus(i18n.t('dispatchCleared'), 'ok');
});

// Responsible AI Native Modal + closedby="any" fallback (Modern Web Guidance)
dom.btnRaiOpen.addEventListener('click', () => {
  if (!dom.raiModal.open) {
    dom.raiModal.showModal();
  }
});

if (!('closedBy' in HTMLDialogElement.prototype)) {
  const isOutside = (e, dialog) => {
    const r = dialog.getBoundingClientRect();
    return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom;
  };
  let pressedOutside = false;
  dom.raiModal.addEventListener('pointerdown', (e) => {
    pressedOutside = isOutside(e, dom.raiModal);
  });
  dom.raiModal.addEventListener('pointerup', (e) => {
    if (pressedOutside && isOutside(e, dom.raiModal)) {
      dom.raiModal.close();
    }
  });
}

// Network status listeners
window.addEventListener('online', renderNetworkAndModelStatus);
window.addEventListener('offline', renderNetworkAndModelStatus);

// PWA Install & Cross-Browser Fallback Logic
function isStandaloneInstalled() {
  return (
    window.matchMedia('(display-mode: standalone)').matches ||
    window.navigator.standalone === true
  );
}

function syncInstallButtonVisibility() {
  dom.installAppBtn.hidden = isStandaloneInstalled();
}

window.addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault();
  deferredPrompt = e;
  syncInstallButtonVisibility();
});

dom.installAppBtn.addEventListener('click', async () => {
  if (deferredPrompt) {
    try {
      await deferredPrompt.prompt();
      const { outcome } = await deferredPrompt.userChoice;
      deferredPrompt = null;
      if (outcome === 'accepted') {
        dom.installAppBtn.hidden = true;
        dom.installStatusBanner.hidden = true;
      }
    } catch {
      deferredPrompt = null;
      dom.installStatusBanner.hidden = false;
    }
    return;
  }

  dom.installStatusText.textContent = i18n.t('installManualGuide');
  dom.installStatusBanner.hidden = false;
});

dom.installBannerCloseBtn.addEventListener('click', () => {
  dom.installStatusBanner.hidden = true;
});

window.addEventListener('appinstalled', () => {
  deferredPrompt = null;
  dom.installAppBtn.hidden = true;
  dom.installStatusBanner.hidden = true;
});

const standaloneMedia = window.matchMedia('(display-mode: standalone)');
if (typeof standaloneMedia.addEventListener === 'function') {
  standaloneMedia.addEventListener('change', syncInstallButtonVisibility);
}

// Periodic cooldown timer ticker
setInterval(() => fsm.tick(), 250);

// Initial render + Mic Gain + Devices + Escalation Config + Model Preload + Service Worker
i18n.setLang('en');
const initialMicGain = loadMicGain();
dom.sliderMicGain.value = initialMicGain.toFixed(1);
dom.valMicGain.textContent = `${initialMicGain.toFixed(1)}x`;
refreshMicDevices().catch(() => {});
syncInstallButtonVisibility();
loadEscalationConfig();
updateNightWakeLockLabel();
renderFsmSnapshot(fsm.getSnapshot());
renderNetworkAndModelStatus();
aiClassifier.init().catch(() => {});

if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('./sw.js').catch((err) => {
      console.warn('[PWA] Service Worker registration skipped:', err);
    });
  });
}
