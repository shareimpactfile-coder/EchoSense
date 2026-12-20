/**
 * Deterministic Alert Control Layer (Sliding-Window Moving Average + Schmitt-Trigger Hysteresis FSM)
 * Separates probabilistic AI inference from safety actuation to prevent flicker and false alarms.
 *
 * States per tier:
 *   IDLE -> VERIFYING -> ALERT_ACTIVE -> COOLDOWN -> IDLE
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

function clamp(val, min, max) {
  return Math.min(max, Math.max(min, val));
}

export class AlertFSM {
  /**
   * @param {Object} [options]
   * @param {number} [options.baseThreshold=0.45] Base upper Schmitt trigger threshold for CRITICAL
   * @param {number} [options.windowSize=3] Moving-average sliding window length (1-5 frames)
   * @param {number} [options.cooldownMs=2500] Cooldown hold duration in milliseconds
   * @param {number} [options.localAlertHoldMs=2000] Initial Stage 1 local alert window before Stage 2 countdown
   * @param {number} [options.sustainedThresholdMs=60000] Sustained alarm duration before Stage 3 dispatch (30s/60s/180s/300s)
   * @param {number} [options.episodeGapResetMs=3500] Continuous IDLE silence before resetting sustained episode
   * @param {Object} [options.enabledTiers] Per-tier enable flags
   * @param {Function} [options.onTransition] Callback({ tierId, from, to, label, smoothedScore, rawScore, isSimulated, timestamp })
   * @param {Function} [options.onEscalation] Callback({ tierId, fromStage, toStage, label, i18nKey, icon, smoothedScore, sustainedDurationMs, isSimulated, timestamp })
   * @param {Function} [options.onUpdate] Callback(snapshot) fired on every processed frame or escalation update
   */
  constructor(options = {}) {
    this.baseThreshold = options.baseThreshold ?? TIERS.CRITICAL.upperThreshold;
    this.confirmFramesOverride = options.confirmFramesOverride ?? null;
    this.windowSize = clamp(Math.round(options.windowSize ?? 3), 1, 5);
    this.cooldownMs = clamp(options.cooldownMs ?? 2500, 500, 10000);
    this.localAlertHoldMs = clamp(options.localAlertHoldMs ?? 2000, 0, 10000);
    this.sustainedThresholdMs = clamp(
      options.sustainedThresholdMs ?? options.escalationDelayMs ?? 60000,
      2000,
      600000
    );
    this.episodeGapResetMs = clamp(options.episodeGapResetMs ?? 3500, 1000, 60000);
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
      activatedAt: 0,
      lastUpdated: 0,
      isSimulated: false,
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

      ch.rawScore = score;
      ch.window.push(score);
      if (ch.window.length > this.windowSize) {
        ch.window.shift();
      }
      ch.smoothedScore = ch.window.reduce((sum, v) => sum + v, 0) / ch.window.length;
      ch.lastUpdated = now;

      if (input.label && score > 0.05) {
        const mapped = lookupSound(input.label);
        ch.activeLabel = input.label;
        ch.activeIcon = mapped?.icon || input.icon || ch.activeIcon;
        ch.activeI18nKey = mapped?.i18nKey || input.i18nKey || ch.activeI18nKey;
        ch.isSimulated = isSimulated;
      }

      const { upper, lower, confirmFrames } = this.getThresholds(tierId);
      const prevState = ch.state;

      switch (ch.state) {
        case FSM_STATES.IDLE: {
          if (ch.smoothedScore >= upper) {
            ch.verifyCount = 1;
            ch.isSimulated = isSimulated;
            if (confirmFrames <= 1) {
              ch.state = FSM_STATES.ALERT_ACTIVE;
              ch.activatedAt = now;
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
            if (ch.verifyCount >= confirmFrames) {
              ch.state = FSM_STATES.ALERT_ACTIVE;
              ch.activatedAt = now;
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
          if (ch.smoothedScore < lower) {
            ch.state = FSM_STATES.COOLDOWN;
            ch.cooldownUntil = now + this.cooldownMs;
          }
          break;
        }

        case FSM_STATES.COOLDOWN: {
          if (now >= ch.cooldownUntil) {
            ch.state = FSM_STATES.IDLE;
            ch.verifyCount = 0;
            ch.activeLabel = null;
            ch.activeIcon = 'radar';
            ch.activeI18nKey = null;
            ch.cooldownUntil = 0;
            ch.isSimulated = false;
          }
          break;
        }
      }

      if (ch.state !== prevState) {
        this._emitTransition(tierId, prevState, ch.state, ch, now);
      }

      this._updateEscalation(ch, now);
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
        // Tolerate brief 1-2s chirp gaps; reset once continuous IDLE exceeds episodeGapResetMs
        if (now - ch.idleSince >= this.episodeGapResetMs) {
          this._resetEscalationEpisode(ch, now);
          return false;
        }
      } else {
        ch.idleSince = 0;
      }
      ch.sustainedDurationMs = Math.max(0, now - ch.episodeStartAt);
    }

    if (
      ch.escalationStage === ESCALATION_STAGES.LOCAL_ALERT &&
      ch.sustainedDurationMs >= this.localAlertHoldMs &&
      ch.sustainedDurationMs < this.sustainedThresholdMs
    ) {
      ch.escalationStage = ESCALATION_STAGES.SUSTAINED_VERIFYING;
    }

    if (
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
   * Advance cooldown and sustained-duration escalation timers between audio frames.
   */
  tick(now = Date.now()) {
    let changed = false;
    for (const tierId of TIER_ORDER) {
      const ch = this.channels[tierId];
      if (ch.state === FSM_STATES.COOLDOWN && now >= ch.cooldownUntil) {
        const prev = ch.state;
        ch.state = FSM_STATES.IDLE;
        ch.verifyCount = 0;
        ch.activeLabel = null;
        ch.activeIcon = 'radar';
        ch.activeI18nKey = null;
        ch.cooldownUntil = 0;
        ch.isSimulated = false;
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
   * Manually acknowledge/dismiss an active alert or escalation countdown ("I'm Safe").
   */
  dismiss(tierId = null, now = Date.now()) {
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
        ch.verifyCount = 0;
        ch.window = [];
        ch.smoothedScore = 0;
        ch.rawScore = 0;
        changed = true;
        this._emitTransition(id, prev, FSM_STATES.COOLDOWN, ch, now);
      }
    }

    if (changed && this.onUpdate) {
      this.onUpdate(this.getSnapshot(now));
    }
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

      const copy = {
        ...ch,
        thresholds,
        cooldownRemainingMs:
          ch.state === FSM_STATES.COOLDOWN ? Math.max(0, ch.cooldownUntil - now) : 0,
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
      sustainedThresholdMs: this.sustainedThresholdMs,
      localAlertHoldMs: this.localAlertHoldMs,
    };
  }
}
