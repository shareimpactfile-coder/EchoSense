/**
 * Deterministic Alert Control Layer (Sliding-Window Moving Average + Schmitt-Trigger Hysteresis FSM)
 * Separates probabilistic AI inference from safety actuation to prevent flicker and false alarms.
 *
 * States per tier:
 *   IDLE -> VERIFYING -> ALERT_ACTIVE (3.5s hold grace / 4.0s silence clear) -> COOLDOWN (2.0s) -> IDLE
 */

import { TIERS, TIER_ORDER, lookupSound } from './soundMap.js';

export const FSM_STATES = Object.freeze({
  IDLE: 'IDLE',
  VERIFYING: 'VERIFYING',
  ALERT_ACTIVE: 'ALERT_ACTIVE',
  COOLDOWN: 'COOLDOWN',
});

export const ESCALATION_STAGES = Object.freeze({
  NONE: 'NONE',
  LOCAL_ALERT: 'LOCAL_ALERT',
  SUSTAINED_VERIFYING: 'SUSTAINED_VERIFYING',
  ESCALATED_DISPATCH: 'ESCALATED_DISPATCH',
});

const DEFAULT_ESCALATABLE_TIERS = new Set(['CRITICAL', 'WARNING']);

function clamp(val, min, max) {
  return Math.min(max, Math.max(min, val));
}

export class AlertFSM {
  /**
   * @param {Object} [options]
   * @param {number} [options.baseThreshold=0.32] Base upper Schmitt trigger threshold
   * @param {number} [options.windowSize=3] Moving-average sliding window length (1-5 frames)
   * @param {number} [options.cooldownMs=2000] Cooldown hold duration in milliseconds after silence/acknowledge
   * @param {number} [options.holdGraceMs=3500] Minimum acoustic hold-grace window keeping ALERT_ACTIVE locked across siren/chirp dips
   * @param {number} [options.silenceClearMs=4000] Continuous silence required to clear ALERT_ACTIVE automatically
   * @param {number} [options.localAlertHoldMs=2000] Initial Stage 1 local alert window before Stage 2 countdown
   * @param {number} [options.sustainedThresholdMs=180000] Sustained alarm duration before Stage 3 dispatch (120s/180s/300s or 10s test)
   * @param {number} [options.episodeGapResetMs=4000] Continuous IDLE silence before resetting sustained episode
   * @param {Object} [options.enabledTiers] Per-tier enable flags
   * @param {Function} [options.onTransition] Callback({ tierId, from, to, label, smoothedScore, rawScore, isSimulated, timestamp })
   * @param {Function} [options.onEscalation] Callback({ tierId, fromStage, toStage, label, i18nKey, icon, smoothedScore, sustainedDurationMs, isSimulated, timestamp })
   * @param {Function} [options.onUpdate] Callback(snapshot) fired on every processed frame or escalation update
   */
  constructor(options = {}) {
    this.baseThreshold = options.baseThreshold ?? TIERS.CRITICAL.upperThreshold;
    this.confirmFramesOverride = options.confirmFramesOverride ?? null;
    this.windowSize = clamp(Math.round(options.windowSize ?? 3), 1, 5);
    this.cooldownMs = clamp(options.cooldownMs ?? 2000, 500, 10000);
    this.holdGraceMs = clamp(options.holdGraceMs ?? 3500, 1000, 15000);
    this.silenceClearMs = Math.max(
      this.holdGraceMs,
      clamp(options.silenceClearMs ?? 4000, 1500, 30000)
    );
    this.localAlertHoldMs = clamp(options.localAlertHoldMs ?? 2000, 0, 10000);
    this.sustainedThresholdMs = clamp(
      options.sustainedThresholdMs ?? options.escalationDelayMs ?? 180000,
      2000,
      600000
    );
    this.episodeGapResetMs = clamp(options.episodeGapResetMs ?? 4000, 1000, 60000);
    this.enabledTiers = {
      CRITICAL: true,
      WARNING: true,
      INFO: true,
      ...(options.enabledTiers || {}),
    };

    this.onTransition = options.onTransition || null;
    this.onEscalation = options.onEscalation || null;
    this.onUpdate = options.onUpdate || null;

    this.channels = {};
    for (const tierId of TIER_ORDER) {
      this.channels[tierId] = this._createChannel(tierId);
    }
  }

  _createChannel(tierId) {
    return {
      tierId,
      state: FSM_STATES.IDLE,
      window: [],
      rawScore: 0,
      smoothedScore: 0,
      verifyCount: 0,
      activeLabel: null,
      activeIcon: 'radar',
      activeI18nKey: null,
      cooldownUntil: 0,
      cooldownReason: null, // 'silence' | 'ack'
      activatedAt: 0,
      silentSince: 0,
      lastUpdated: 0,
      isSimulated: false,
      rawDroppedToZero: false,
      pendingReplacement: null,
      // Sustained-duration escalation state
      escalationStage: ESCALATION_STAGES.NONE,
      episodeStartAt: 0,
      lastActiveAt: 0,
      idleSince: 0,
      sustainedDurationMs: 0,
      dispatchedThisIncident: false,
      episodeLabel: null,
      episodeIcon: 'radar',
      episodeI18nKey: null,
      episodeScore: 0,
      episodeSimulated: false,
    };
  }

  /**
   * Compute Schmitt trigger thresholds for a given tier.
   * Ensures lowerThreshold is strictly below upperThreshold for reliable hysteresis.
   */
  getThresholds(tierId) {
    const tier = TIERS[tierId];
    const delta = this.baseThreshold - TIERS.CRITICAL.upperThreshold;
    const upper = clamp(tier.upperThreshold + delta, 0.16, 0.9);
    const lower = clamp(tier.lowerThreshold + delta * 0.25, 0.08, upper - 0.1);
    return {
      upper: Number(upper.toFixed(3)),
      lower: Number(lower.toFixed(3)),
      confirmFrames: this.confirmFramesOverride ?? tier.confirmFrames,
    };
  }

  setConfig({
    baseThreshold,
    confirmFramesOverride,
    windowSize,
    cooldownMs,
    holdGraceMs,
    silenceClearMs,
    localAlertHoldMs,
    sustainedThresholdMs,
    escalationDelayMs,
    episodeGapResetMs,
    enabledTiers,
  } = {}) {
    if (typeof baseThreshold === 'number' && !Number.isNaN(baseThreshold)) {
      this.baseThreshold = clamp(baseThreshold, 0.16, 0.8);
    }
    if (confirmFramesOverride === null) {
      this.confirmFramesOverride = null;
    } else if (typeof confirmFramesOverride === 'number' && !Number.isNaN(confirmFramesOverride)) {
      this.confirmFramesOverride = clamp(Math.round(confirmFramesOverride), 1, 5);
    }
    if (typeof windowSize === 'number' && !Number.isNaN(windowSize)) {
      this.windowSize = clamp(Math.round(windowSize), 1, 5);
      for (const ch of Object.values(this.channels)) {
        if (ch.window.length > this.windowSize) {
          ch.window = ch.window.slice(-this.windowSize);
        }
      }
    }
    if (typeof cooldownMs === 'number' && !Number.isNaN(cooldownMs)) {
      this.cooldownMs = clamp(cooldownMs, 500, 10000);
    }
    if (typeof holdGraceMs === 'number' && !Number.isNaN(holdGraceMs)) {
      this.holdGraceMs = clamp(holdGraceMs, 1000, 15000);
    }
    if (typeof silenceClearMs === 'number' && !Number.isNaN(silenceClearMs)) {
      this.silenceClearMs = Math.max(this.holdGraceMs, clamp(silenceClearMs, 1500, 30000));
    }
    if (typeof localAlertHoldMs === 'number' && !Number.isNaN(localAlertHoldMs)) {
      this.localAlertHoldMs = clamp(localAlertHoldMs, 0, 10000);
    }
    const nextSustained = sustainedThresholdMs ?? escalationDelayMs;
    if (typeof nextSustained === 'number' && !Number.isNaN(nextSustained)) {
      this.sustainedThresholdMs = clamp(nextSustained, 2000, 600000);
    }
    if (typeof episodeGapResetMs === 'number' && !Number.isNaN(episodeGapResetMs)) {
      this.episodeGapResetMs = clamp(episodeGapResetMs, 1000, 60000);
    }
    if (enabledTiers && typeof enabledTiers === 'object') {
      for (const tierId of TIER_ORDER) {
        if (typeof enabledTiers[tierId] === 'boolean') {
          this.enabledTiers[tierId] = enabledTiers[tierId];
          if (!enabledTiers[tierId]) {
            this.channels[tierId] = this._createChannel(tierId);
          }
        }
      }
    }
  }

  /**
   * Process one frame of aggregated tier scores.
   * @param {Record<string, {score: number, label: string|null, icon: string, i18nKey: string|null}>} tierScores
   * @param {Object} [meta]
   * @param {boolean} [meta.isSimulated=false]
   * @param {number} [meta.now=Date.now()]
   */
  processFrame(tierScores, meta = {}) {
    const now = meta.now ?? Date.now();
    const isSimulated = Boolean(meta.isSimulated);
    const staleThreshold = 0.005; // < 0.5% displays as 0%
    const newlyActivatedTiers = [];
    const deferredActiveTransitions = [];

    for (const tierId of TIER_ORDER) {
      const ch = this.channels[tierId];

      if (!this.enabledTiers[tierId]) {
        if (ch.state !== FSM_STATES.IDLE) {
          const prev = ch.state;
          this.channels[tierId] = this._createChannel(tierId);
          this._emitTransition(tierId, prev, FSM_STATES.IDLE, this.channels[tierId], now);
        }
        continue;
      }

      const input = tierScores[tierId] || { score: 0, label: null, icon: 'radar', i18nKey: null };
      const score = clamp(Number(input.score) || 0, 0, 1);

      const { upper, lower, confirmFrames } = this.getThresholds(tierId);
      const prevState = ch.state;

      const incomingMapped = input.label ? lookupSound(input.label) : null;
      const incomingI18nKey = incomingMapped?.i18nKey || input.i18nKey || null;
      const incomingIcon = incomingMapped?.icon || input.icon || ch.activeIcon;
      const isDifferentSound = Boolean(
        input.label &&
          (incomingI18nKey && ch.activeI18nKey
            ? incomingI18nKey !== ch.activeI18nKey
            : input.label !== ch.activeLabel)
      );

      ch.rawScore = score;
      ch.window.push(score);
      if (ch.window.length > this.windowSize) {
        ch.window.shift();
      }
      ch.smoothedScore = ch.window.reduce((sum, v) => sum + v, 0) / ch.window.length;
      ch.lastUpdated = now;

      if (ch.state !== FSM_STATES.ALERT_ACTIVE) {
        ch.rawDroppedToZero = false;
        ch.pendingReplacement = null;
        if (input.label && score > 0.05) {
          ch.activeLabel = input.label;
          ch.activeIcon = incomingIcon;
          ch.activeI18nKey = incomingI18nKey || ch.activeI18nKey;
          ch.isSimulated = isSimulated;
        }
      } else {
        if (score < staleThreshold) {
          ch.rawDroppedToZero = true;
        }
        // Preserve stale activeLabel while verifying a replacement sound so the
        // old alert logs/resets cleanly on confirmation instead of mutating silently.
        if (input.label && score > 0.05 && (!ch.rawDroppedToZero || !isDifferentSound)) {
          ch.activeLabel = input.label;
          ch.activeIcon = incomingIcon;
          ch.activeI18nKey = incomingI18nKey || ch.activeI18nKey;
          ch.isSimulated = isSimulated;
          if (!isDifferentSound && score >= lower) {
            ch.rawDroppedToZero = false;
            ch.pendingReplacement = null;
          }
        }
      }

      let replacedInActive = false;

      switch (ch.state) {
        case FSM_STATES.IDLE: {
          if (ch.smoothedScore >= upper) {
            ch.verifyCount = 1;
            ch.isSimulated = isSimulated;
            ch.silentSince = 0;
            if (confirmFrames <= 1) {
              ch.state = FSM_STATES.ALERT_ACTIVE;
              ch.activatedAt = now;
              ch.rawDroppedToZero = false;
            } else {
              ch.state = FSM_STATES.VERIFYING;
            }
          }
          break;
        }

        case FSM_STATES.VERIFYING: {
          if (ch.smoothedScore >= upper) {
            ch.verifyCount += 1;
            ch.isSimulated = isSimulated;
            ch.silentSince = 0;
            if (ch.verifyCount >= confirmFrames) {
              ch.state = FSM_STATES.ALERT_ACTIVE;
              ch.activatedAt = now;
              ch.rawDroppedToZero = false;
            }
          } else if (ch.smoothedScore < lower) {
            ch.state = FSM_STATES.IDLE;
            ch.verifyCount = 0;
            ch.activeLabel = null;
            ch.isSimulated = false;
          } else {
            // Inside hysteresis deadband: require consecutive confirmation frames
            ch.verifyCount = 0;
          }
          break;
        }

        case FSM_STATES.ALERT_ACTIVE: {
          // If the earlier active sound dropped to 0% raw confidence and a different sound
          // on this same tier exceeds the upper threshold, confirm and replace it cleanly.
          if (ch.rawDroppedToZero && isDifferentSound && score >= upper) {
            const pendingKey = incomingI18nKey || input.label;
            const prevPendingKey = ch.pendingReplacement?.key;
            const nextCount = prevPendingKey === pendingKey ? ch.pendingReplacement.count + 1 : 1;
            ch.pendingReplacement = {
              key: pendingKey,
              label: input.label,
              icon: incomingIcon,
              i18nKey: incomingI18nKey,
              isSimulated,
              count: nextCount,
            };

            if (nextCount >= confirmFrames) {
              this._emitTransition(tierId, FSM_STATES.ALERT_ACTIVE, FSM_STATES.COOLDOWN, ch, now);
              this._resetEscalationEpisode(ch, now);

              ch.state = FSM_STATES.ALERT_ACTIVE;
              ch.activatedAt = now;
              ch.silentSince = 0;
              ch.verifyCount = confirmFrames;
              ch.window = [score];
              ch.smoothedScore = score;
              ch.rawDroppedToZero = false;
              ch.pendingReplacement = null;
              ch.activeLabel = input.label;
              ch.activeIcon = incomingIcon;
              ch.activeI18nKey = incomingI18nKey;
              ch.isSimulated = isSimulated;

              replacedInActive = true;
              newlyActivatedTiers.push(tierId);
              deferredActiveTransitions.push({
                tierId,
                from: FSM_STATES.VERIFYING,
                to: FSM_STATES.ALERT_ACTIVE,
                ch,
              });
              break;
            }
          } else {
            ch.pendingReplacement = null;
          }

          // Hold-grace window (3.5s) + 4.0s complete silence requirement:
          // Keep ALERT_ACTIVE locked across brief dips between siren wails or alarm chirps.
          const signalStillActive = ch.smoothedScore >= lower || ch.rawScore >= lower;
          if (signalStillActive) {
            ch.silentSince = 0;
          } else {
            if (ch.silentSince === 0) {
              ch.silentSince = now;
            }
            const silentElapsed = now - ch.silentSince;
            const clearAfterMs = Math.max(this.holdGraceMs, this.silenceClearMs);
            if (silentElapsed >= clearAfterMs) {
              ch.state = FSM_STATES.COOLDOWN;
              ch.cooldownUntil = now + this.cooldownMs;
              ch.cooldownReason = 'silence';
              ch.silentSince = 0;
              ch.rawDroppedToZero = false;
              ch.pendingReplacement = null;
            }
          }
          break;
        }

        case FSM_STATES.COOLDOWN: {
          // If cooldown followed natural silence (not manual "I'm Safe"), allow subsequent
          // emergency sounds to re-trigger immediately without waiting or reopening the app.
          if (ch.cooldownReason !== 'ack' && ch.smoothedScore >= upper) {
            ch.cooldownUntil = 0;
            ch.cooldownReason = null;
            ch.silentSince = 0;
            ch.isSimulated = isSimulated;
            if (confirmFrames <= 1) {
              ch.state = FSM_STATES.ALERT_ACTIVE;
              ch.activatedAt = now;
              ch.verifyCount = 1;
              ch.rawDroppedToZero = false;
            } else {
              ch.state = FSM_STATES.VERIFYING;
              ch.verifyCount = 1;
            }
            break;
          }

          if (now >= ch.cooldownUntil) {
            ch.state = FSM_STATES.IDLE;
            ch.verifyCount = 0;
            ch.activeLabel = null;
            ch.activeIcon = 'radar';
            ch.activeI18nKey = null;
            ch.cooldownUntil = 0;
            ch.cooldownReason = null;
            ch.silentSince = 0;
            ch.isSimulated = false;
            ch.rawDroppedToZero = false;
            ch.pendingReplacement = null;
          }
          break;
        }
      }

      if (!replacedInActive && ch.state !== prevState) {
        if (ch.state === FSM_STATES.ALERT_ACTIVE) {
          newlyActivatedTiers.push(tierId);
          deferredActiveTransitions.push({
            tierId,
            from: prevState,
            to: ch.state,
            ch,
          });
        } else {
          this._emitTransition(tierId, prevState, ch.state, ch, now);
          if (ch.state === FSM_STATES.COOLDOWN && prevState === FSM_STATES.ALERT_ACTIVE) {
            this._resetEscalationEpisode(ch, now);
          }
        }
      }
    }

    // Cross-tier replacement: when another tier has a live active alert, expire any
    // stale ALERT_ACTIVE channel whose raw confidence has already dropped to 0%.
    const hasLiveActiveTier = TIER_ORDER.some((id) => {
      const c = this.channels[id];
      if (c.state !== FSM_STATES.ALERT_ACTIVE) return false;
      return c.rawScore >= staleThreshold || newlyActivatedTiers.includes(id);
    });

    if (hasLiveActiveTier) {
      for (const tierId of TIER_ORDER) {
        const ch = this.channels[tierId];
        if (
          ch.state === FSM_STATES.ALERT_ACTIVE &&
          ch.rawScore < staleThreshold &&
          !newlyActivatedTiers.includes(tierId)
        ) {
          ch.state = FSM_STATES.COOLDOWN;
          ch.cooldownUntil = now + this.cooldownMs;
          ch.cooldownReason = 'silence';
          ch.silentSince = 0;
          ch.rawDroppedToZero = false;
          ch.pendingReplacement = null;
          this._emitTransition(tierId, FSM_STATES.ALERT_ACTIVE, FSM_STATES.COOLDOWN, ch, now);
          this._resetEscalationEpisode(ch, now);
        }
      }
    }

    for (const item of deferredActiveTransitions) {
      this._emitTransition(item.tierId, item.from, item.to, item.ch, now);
    }

    for (const tierId of TIER_ORDER) {
      this._updateEscalation(this.channels[tierId], now);
    }

    const snapshot = this.getSnapshot(now);
    if (this.onUpdate) {
      this.onUpdate(snapshot);
    }
    return snapshot;
  }

  /**
   * Evaluate sustained-duration escalation stages across active and pulsed episodes.
   * Stage 1: LOCAL_ALERT (~2s) -> Stage 2: SUSTAINED_VERIFYING -> Stage 3: ESCALATED_DISPATCH (once/incident).
   */
  _updateEscalation(ch, now) {
    const prevStage = ch.escalationStage;
    const canAutoEscalate = DEFAULT_ESCALATABLE_TIERS.has(ch.tierId);

    if (ch.state === FSM_STATES.ALERT_ACTIVE) {
      if (ch.episodeStartAt === 0) {
        ch.episodeStartAt = ch.activatedAt || now;
        ch.dispatchedThisIncident = false;
      }
      ch.lastActiveAt = now;
      ch.idleSince = 0;
      ch.sustainedDurationMs = Math.max(0, now - ch.episodeStartAt);
      ch.episodeLabel = ch.activeLabel || ch.episodeLabel;
      ch.episodeIcon = ch.activeIcon || ch.episodeIcon;
      ch.episodeI18nKey = ch.activeI18nKey || ch.episodeI18nKey;
      ch.episodeScore = Math.max(ch.episodeScore, ch.smoothedScore);
      ch.episodeSimulated = ch.isSimulated;

      if (ch.escalationStage === ESCALATION_STAGES.NONE) {
        ch.escalationStage = ESCALATION_STAGES.LOCAL_ALERT;
      }
    } else if (ch.escalationStage !== ESCALATION_STAGES.NONE) {
      if (ch.state === FSM_STATES.IDLE) {
        if (ch.idleSince === 0) ch.idleSince = now;
        if (now - ch.idleSince >= this.episodeGapResetMs) {
          this._resetEscalationEpisode(ch, now);
          return false;
        }
      } else if (ch.state === FSM_STATES.COOLDOWN) {
        // Cooldown is entered only after 4.0s complete silence or manual acknowledge().
        this._resetEscalationEpisode(ch, now);
        return false;
      }
      ch.sustainedDurationMs = Math.max(0, now - ch.episodeStartAt);
    }

    if (
      canAutoEscalate &&
      ch.escalationStage === ESCALATION_STAGES.LOCAL_ALERT &&
      ch.sustainedDurationMs >= this.localAlertHoldMs &&
      ch.sustainedDurationMs < this.sustainedThresholdMs
    ) {
      ch.escalationStage = ESCALATION_STAGES.SUSTAINED_VERIFYING;
    }

    if (
      canAutoEscalate &&
      !ch.dispatchedThisIncident &&
      (ch.escalationStage === ESCALATION_STAGES.LOCAL_ALERT ||
        ch.escalationStage === ESCALATION_STAGES.SUSTAINED_VERIFYING) &&
      ch.sustainedDurationMs >= this.sustainedThresholdMs
    ) {
      ch.escalationStage = ESCALATION_STAGES.ESCALATED_DISPATCH;
      ch.dispatchedThisIncident = true;
    }

    if (ch.escalationStage !== prevStage) {
      this._emitEscalation(ch, prevStage, ch.escalationStage, now);
      return true;
    }
    return false;
  }

  _resetEscalationEpisode(ch, now) {
    const prevStage = ch.escalationStage;
    ch.escalationStage = ESCALATION_STAGES.NONE;
    ch.episodeStartAt = 0;
    ch.lastActiveAt = 0;
    ch.idleSince = 0;
    ch.sustainedDurationMs = 0;
    ch.dispatchedThisIncident = false;
    ch.episodeLabel = null;
    ch.episodeIcon = 'radar';
    ch.episodeI18nKey = null;
    ch.episodeScore = 0;
    ch.episodeSimulated = false;
    if (prevStage !== ESCALATION_STAGES.NONE) {
      this._emitEscalation(ch, prevStage, ESCALATION_STAGES.NONE, now);
    }
  }

  /**
   * Advance silence hold-grace, cooldown, and sustained-duration timers between audio frames.
   */
  tick(now = Date.now()) {
    let changed = false;
    const clearAfterMs = Math.max(this.holdGraceMs, this.silenceClearMs);

    for (const tierId of TIER_ORDER) {
      const ch = this.channels[tierId];

      // Handle stopped/ended audio streams while ALERT_ACTIVE is still locked
      if (ch.state === FSM_STATES.ALERT_ACTIVE) {
        if (ch.silentSince === 0 && ch.lastUpdated > 0 && now - ch.lastUpdated >= 750) {
          ch.silentSince = ch.lastUpdated;
        }
        if (ch.silentSince > 0 && now - ch.silentSince >= clearAfterMs) {
          const prev = ch.state;
          ch.state = FSM_STATES.COOLDOWN;
          ch.cooldownUntil = now + this.cooldownMs;
          ch.cooldownReason = 'silence';
          ch.silentSince = 0;
          ch.rawDroppedToZero = false;
          ch.pendingReplacement = null;
          changed = true;
          this._emitTransition(tierId, prev, FSM_STATES.COOLDOWN, ch, now);
          this._resetEscalationEpisode(ch, now);
        }
      } else if (ch.state === FSM_STATES.COOLDOWN && now >= ch.cooldownUntil) {
        const prev = ch.state;
        ch.state = FSM_STATES.IDLE;
        ch.verifyCount = 0;
        ch.activeLabel = null;
        ch.activeIcon = 'radar';
        ch.activeI18nKey = null;
        ch.cooldownUntil = 0;
        ch.cooldownReason = null;
        ch.silentSince = 0;
        ch.isSimulated = false;
        ch.rawDroppedToZero = false;
        ch.pendingReplacement = null;
        changed = true;
        this._emitTransition(tierId, prev, FSM_STATES.IDLE, ch, now);
      }

      if (ch.escalationStage !== ESCALATION_STAGES.NONE || ch.state === FSM_STATES.ALERT_ACTIVE) {
        const prevDuration = ch.sustainedDurationMs;
        if (this._updateEscalation(ch, now)) {
          changed = true;
        } else if (ch.sustainedDurationMs !== prevDuration) {
          changed = true;
        }
      }
    }
    if (changed && this.onUpdate) {
      this.onUpdate(this.getSnapshot(now));
    }
  }

  /**
   * Immediately trigger Stage 3 (ESCALATED_DISPATCH) for the currently active alert.
   * Used by the one-click "Send Now (Tester)" button without waiting 2-3 minutes.
   */
  escalateNow(tierId = null, now = Date.now()) {
    const candidates = tierId ? [this.channels[tierId]].filter(Boolean) : TIER_ORDER.map((id) => this.channels[id]);
    const target = candidates.find(
      (ch) =>
        !ch.dispatchedThisIncident &&
        (ch.state === FSM_STATES.ALERT_ACTIVE ||
          ch.state === FSM_STATES.VERIFYING ||
          ch.escalationStage === ESCALATION_STAGES.LOCAL_ALERT ||
          ch.escalationStage === ESCALATION_STAGES.SUSTAINED_VERIFYING)
    );
    if (!target) return false;

    const prevStage = target.escalationStage;
    if (target.episodeStartAt === 0) {
      target.episodeStartAt = target.activatedAt || now;
    }
    target.sustainedDurationMs = Math.max(0, now - target.episodeStartAt);
    target.episodeLabel = target.episodeLabel || target.activeLabel || target.tierId;
    target.episodeIcon = target.episodeIcon || target.activeIcon || 'alert';
    target.episodeI18nKey = target.episodeI18nKey || target.activeI18nKey;
    target.episodeScore = Math.max(target.episodeScore, target.smoothedScore, target.rawScore);
    target.escalationStage = ESCALATION_STAGES.ESCALATED_DISPATCH;
    target.dispatchedThisIncident = true;

    this._emitEscalation(target, prevStage, ESCALATION_STAGES.ESCALATED_DISPATCH, now);
    if (this.onUpdate) {
      this.onUpdate(this.getSnapshot(now));
    }
    return true;
  }

  /**
   * Explicitly acknowledge and clear any active alert / escalation countdown ("I'm Safe").
   */
  acknowledge(tierId = null, now = Date.now()) {
    const targets = tierId ? [tierId] : TIER_ORDER;
    let changed = false;

    for (const id of targets) {
      const ch = this.channels[id];
      if (!ch) continue;
      if (ch.escalationStage !== ESCALATION_STAGES.NONE) {
        this._resetEscalationEpisode(ch, now);
        changed = true;
      }
      if (ch.state === FSM_STATES.ALERT_ACTIVE || ch.state === FSM_STATES.VERIFYING) {
        const prev = ch.state;
        ch.state = FSM_STATES.COOLDOWN;
        ch.cooldownUntil = now + this.cooldownMs;
        ch.cooldownReason = 'ack';
        ch.silentSince = 0;
        ch.verifyCount = 0;
        ch.window = [];
        ch.smoothedScore = 0;
        ch.rawScore = 0;
        ch.rawDroppedToZero = false;
        ch.pendingReplacement = null;
        changed = true;
        this._emitTransition(id, prev, FSM_STATES.COOLDOWN, ch, now);
      }
    }

    if (changed && this.onUpdate) {
      this.onUpdate(this.getSnapshot(now));
    }
  }

  /**
   * Alias for acknowledge() preserving backward compatibility.
   */
  dismiss(tierId = null, now = Date.now()) {
    this.acknowledge(tierId, now);
  }

  /**
   * Reset all channels to IDLE and clear sliding windows and escalation episodes.
   */
  reset() {
    for (const tierId of TIER_ORDER) {
      this.channels[tierId] = this._createChannel(tierId);
    }
    if (this.onUpdate) {
      this.onUpdate(this.getSnapshot());
    }
  }

  _emitTransition(tierId, from, to, channel, timestamp) {
    if (!this.onTransition) return;
    this.onTransition({
      tierId,
      from,
      to,
      label: channel.activeLabel,
      i18nKey: channel.activeI18nKey,
      icon: channel.activeIcon,
      smoothedScore: channel.smoothedScore,
      rawScore: channel.rawScore,
      isSimulated: channel.isSimulated,
      timestamp,
    });
  }

  _emitEscalation(channel, fromStage, toStage, timestamp) {
    if (!this.onEscalation) return;
    this.onEscalation({
      tierId: channel.tierId,
      fromStage,
      toStage,
      label: channel.episodeLabel || channel.activeLabel,
      i18nKey: channel.episodeI18nKey || channel.activeI18nKey,
      icon: channel.episodeIcon || channel.activeIcon,
      smoothedScore: channel.episodeScore || channel.smoothedScore,
      sustainedDurationMs: channel.sustainedDurationMs,
      isSimulated: channel.episodeSimulated || channel.isSimulated,
      timestamp,
    });
  }

  /**
   * Returns the highest-urgency channel and full per-tier state snapshot.
   * Priority order surfaces active Stage 2/3 escalations first, then
   * ALERT_ACTIVE > VERIFYING > COOLDOWN > IDLE, breaking ties by tier priority.
   */
  getSnapshot(now = Date.now()) {
    const stateRank = {
      [FSM_STATES.ALERT_ACTIVE]: 4,
      [FSM_STATES.VERIFYING]: 3,
      [FSM_STATES.COOLDOWN]: 2,
      [FSM_STATES.IDLE]: 1,
    };

    let primary = null;
    let bestScore = -1;

    const channels = {};
    for (const tierId of TIER_ORDER) {
      const ch = this.channels[tierId];
      const thresholds = this.getThresholds(tierId);
      const sustainedRemainingMs =
        ch.escalationStage === ESCALATION_STAGES.LOCAL_ALERT ||
        ch.escalationStage === ESCALATION_STAGES.SUSTAINED_VERIFYING
          ? Math.max(0, this.sustainedThresholdMs - ch.sustainedDurationMs)
          : 0;
      const clearAfterMs = Math.max(this.holdGraceMs, this.silenceClearMs);
      const silenceRemainingMs =
        ch.state === FSM_STATES.ALERT_ACTIVE && ch.silentSince > 0
          ? Math.max(0, clearAfterMs - (now - ch.silentSince))
          : 0;

      const copy = {
        ...ch,
        thresholds,
        cooldownRemainingMs:
          ch.state === FSM_STATES.COOLDOWN ? Math.max(0, ch.cooldownUntil - now) : 0,
        silenceRemainingMs,
        sustainedRemainingMs,
        dispatchRemainingMs: sustainedRemainingMs,
        sustainedThresholdMs: this.sustainedThresholdMs,
        localAlertHoldMs: this.localAlertHoldMs,
      };
      channels[tierId] = copy;

      const escalationBoost =
        ch.escalationStage === ESCALATION_STAGES.ESCALATED_DISPATCH
          ? 200
          : ch.escalationStage === ESCALATION_STAGES.SUSTAINED_VERIFYING
          ? 100
          : 0;
      const compositeRank = escalationBoost + stateRank[ch.state] * 10 + TIERS[tierId].priority;
      if (compositeRank > bestScore) {
        bestScore = compositeRank;
        primary = copy;
      }
    }

    return {
      primary,
      channels,
      windowSize: this.windowSize,
      baseThreshold: this.baseThreshold,
      cooldownMs: this.cooldownMs,
      holdGraceMs: this.holdGraceMs,
      silenceClearMs: this.silenceClearMs,
      sustainedThresholdMs: this.sustainedThresholdMs,
      localAlertHoldMs: this.localAlertHoldMs,
    };
  }
}
