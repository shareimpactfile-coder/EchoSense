/**
 * Sound Mapping & Accessibility Tier Definitions
 * Maps official YAMNet AudioSet class names into 3 deterministic safety tiers:
 * CRITICAL, WARNING, and INFO, with multi-class probability pooling for real-room reliability.
 */

export const TIER_ORDER = ['CRITICAL', 'WARNING', 'INFO'];

export const TIERS = {
  CRITICAL: {
    id: 'CRITICAL',
    priority: 3,
    color: '#ef4444',
    bgTint: 'rgba(239, 68, 68, 0.14)',
    borderTint: 'rgba(239, 68, 68, 0.65)',
    vibrationPattern: [300, 100, 300, 100, 300], // SOS-style urgent pulse
    upperThreshold: 0.32,
    lowerThreshold: 0.15,
    confirmFrames: 2,
    i18nKey: 'tierCritical',
  },
  WARNING: {
    id: 'WARNING',
    priority: 2,
    color: '#f59e0b',
    bgTint: 'rgba(245, 158, 11, 0.14)',
    borderTint: 'rgba(245, 158, 11, 0.6)',
    vibrationPattern: [200, 100, 200], // Double-pulse
    upperThreshold: 0.22,
    lowerThreshold: 0.10,
    confirmFrames: 2,
    i18nKey: 'tierWarning',
  },
  INFO: {
    id: 'INFO',
    priority: 1,
    color: '#38bdf8',
    bgTint: 'rgba(56, 189, 248, 0.12)',
    borderTint: 'rgba(56, 189, 248, 0.55)',
    vibrationPattern: [120], // Single pulse
    upperThreshold: 0.32,
    lowerThreshold: 0.15,
    confirmFrames: 2,
    i18nKey: 'tierInfo',
  },
};

/**
 * Clean inline SVG icon paths (24x24 viewBox) keyed by iconId.
 * Rendered with aria-hidden="true" when paired with visible labels.
 */
const ICON_PATHS = {
  siren:
    '<path d="M7 18v-5a5 5 0 0 1 10 0v5"/><path d="M5 18h14a1 1 0 0 1 1 1v2H4v-2a1 1 0 0 1 1-1Z"/><path d="M12 2v3"/><path d="M4.93 6.93 7.05 9.05"/><path d="M19.07 6.93 16.95 9.05"/>',
  fire:
    '<path d="M12 2c1 3 4 4.5 4 8a4 4 0 1 1-8 0c0-1.6.7-3 1.8-4.2C9.4 7.3 10.6 8 11.5 8 11.5 6 11.7 3.8 12 2Z"/><path d="M4 20h16"/><path d="M7 20a5 5 0 0 1 10 0"/>',
  glass:
    '<path d="M4 3h16l-2 18H6L4 3Z"/><path d="m9 3 3 6-4 5 5 7"/><path d="m15 9-3 3"/>',
  alert:
    '<path d="M10.29 3.86 1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0Z"/><path d="M12 9v4"/><path d="M12 17h.01"/>',
  baby:
    '<circle cx="12" cy="12" r="8"/><path d="M9 10h.01"/><path d="M15 10h.01"/><path d="M9.5 16a3.5 3.5 0 0 1 5 0"/><path d="M12 4c0-1 .8-2 2-2"/>',
  door:
    '<path d="M6 21V4a1 1 0 0 1 1-1h10a1 1 0 0 1 1 1v17"/><path d="M3 21h18"/><circle cx="14.5" cy="12" r="1"/>',
  horn:
    '<path d="M3 11v2a2 2 0 0 0 2 2h3l7 4V5L8 9H5a2 2 0 0 0-2 2Z"/><path d="M19 9a5 5 0 0 1 0 6"/><path d="M21.5 6.5a8.5 8.5 0 0 1 0 11"/>',
  dog:
    '<path d="M10 5 7 3 5 7v5l-2 3v4h4v-3h6v3h4v-5l2-3V6l-3-1-2 2h-4Z"/><circle cx="9.5" cy="10.5" r=".75"/><circle cx="14.5" cy="10.5" r=".75"/>',
  phone:
    '<path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72c.127.96.361 1.903.7 2.81a2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45c.907.339 1.85.573 2.81.7A2 2 0 0 1 22 16.92Z"/>',
  clock:
    '<circle cx="12" cy="13" r="8"/><path d="M12 9v4l2.5 1.5"/><path d="M5 3 2 6"/><path d="m22 6-3-3"/>',
  appliance:
    '<rect x="3" y="5" width="18" height="14" rx="2"/><rect x="6" y="8" width="9" height="8" rx="1"/><path d="M18 9h.01"/><path d="M18 13h.01"/>',
  radar:
    '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/><circle cx="12" cy="12" r="1.5"/><path d="M12 12 18.36 5.64"/>',
};

/**
 * Official YAMNet AudioSet label mappings.
 * Keys match YAMNet's exact categoryName strings.
 */
export const SOUND_MAP = {
  // CRITICAL
  'Siren': { tier: 'CRITICAL', icon: 'siren', i18nKey: 'sndSiren' },
  'Civil defense siren': { tier: 'CRITICAL', icon: 'siren', i18nKey: 'sndCivilSiren' },
  'Police car (siren)': { tier: 'CRITICAL', icon: 'siren', i18nKey: 'sndPoliceSiren' },
  'Ambulance (siren)': { tier: 'CRITICAL', icon: 'siren', i18nKey: 'sndAmbulanceSiren' },
  'Fire engine, fire truck (siren)': { tier: 'CRITICAL', icon: 'fire', i18nKey: 'sndFireTruck' },
  'Fire alarm': { tier: 'CRITICAL', icon: 'fire', i18nKey: 'sndFireAlarm' },
  'Smoke detector, smoke alarm': { tier: 'CRITICAL', icon: 'fire', i18nKey: 'sndSmokeAlarm' },
  'Alarm': { tier: 'CRITICAL', icon: 'alert', i18nKey: 'sndAlarm' },
  'Buzzer': { tier: 'CRITICAL', icon: 'alert', i18nKey: 'sndBuzzer' },
  'Glass': { tier: 'CRITICAL', icon: 'glass', i18nKey: 'sndGlass' },
  'Shatter': { tier: 'CRITICAL', icon: 'glass', i18nKey: 'sndShatter' },
  'Breaking': { tier: 'CRITICAL', icon: 'glass', i18nKey: 'sndBreaking' },
  'Explosion': { tier: 'CRITICAL', icon: 'alert', i18nKey: 'sndExplosion' },
  'Screaming': { tier: 'CRITICAL', icon: 'alert', i18nKey: 'sndScreaming' },

  // WARNING (Child Cry & Real Human Voice Distress/Test)
  'Baby cry, infant cry': { tier: 'WARNING', icon: 'baby', i18nKey: 'sndBabyCry' },
  'Crying, sobbing': { tier: 'WARNING', icon: 'baby', i18nKey: 'sndCrying' },
  'Whimper': { tier: 'WARNING', icon: 'baby', i18nKey: 'sndWhimper' },
  'Wail, moan': { tier: 'WARNING', icon: 'baby', i18nKey: 'sndWail' },
  'Child speech, kid speaking': { tier: 'WARNING', icon: 'baby', i18nKey: 'sndChildSpeech' },
  'Shout': { tier: 'WARNING', icon: 'alert', i18nKey: 'sndShout' },
  'Yell': { tier: 'WARNING', icon: 'alert', i18nKey: 'sndYell' },
  'Groan': { tier: 'WARNING', icon: 'alert', i18nKey: 'sndGroan' },
  'Gasp': { tier: 'WARNING', icon: 'alert', i18nKey: 'sndGasp' },
  'Cough': { tier: 'WARNING', icon: 'alert', i18nKey: 'sndCough' },
  'Knock': { tier: 'WARNING', icon: 'door', i18nKey: 'sndKnock' },
  'Tap': { tier: 'WARNING', icon: 'door', i18nKey: 'sndTap' },
  'Vehicle horn, car horn, honking': { tier: 'WARNING', icon: 'horn', i18nKey: 'sndCarHorn' },
  'Dog': { tier: 'WARNING', icon: 'dog', i18nKey: 'sndDog' },
  'Bark': { tier: 'WARNING', icon: 'dog', i18nKey: 'sndBark' },

  // INFO
  'Doorbell': { tier: 'INFO', icon: 'door', i18nKey: 'sndDoorbell' },
  'Ding-dong': { tier: 'INFO', icon: 'door', i18nKey: 'sndDingDong' },
  'Telephone bell ringing': { tier: 'INFO', icon: 'phone', i18nKey: 'sndPhone' },
  'Ringtone': { tier: 'INFO', icon: 'phone', i18nKey: 'sndRingtone' },
  'Clapping': { tier: 'INFO', icon: 'appliance', i18nKey: 'sndClapping' },
  'Applause': { tier: 'INFO', icon: 'appliance', i18nKey: 'sndApplause' },
  'Alarm clock': { tier: 'INFO', icon: 'clock', i18nKey: 'sndAlarmClock' },
  'Beep, bleep': { tier: 'INFO', icon: 'clock', i18nKey: 'sndBeep' },
  'Boiling': { tier: 'INFO', icon: 'appliance', i18nKey: 'sndBoiling' },
  'Microwave oven': { tier: 'INFO', icon: 'appliance', i18nKey: 'sndMicrowave' },
};

/**
 * Returns an inline SVG markup string for a given icon key.
 * @param {string} iconId
 * @param {number} [size=28]
 * @returns {string}
 */
export function getIconSvg(iconId = 'radar', size = 28) {
  const paths = ICON_PATHS[iconId] || ICON_PATHS.radar;
  return `<svg aria-hidden="true" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${paths}</svg>`;
}

/**
 * Ordered lowercase substring fallback rules so all YAMNet AudioSet variants
 * (e.g. "Emergency vehicle", "Fire engine, fire truck (siren)", "Infant cry") map reliably.
 */
const SUBSTRING_RULES = [
  // Specific INFO rule before generic "alarm"
  { match: 'alarm clock', tier: 'INFO', icon: 'clock', i18nKey: 'sndAlarmClock' },

  // CRITICAL
  { match: 'fire engine', tier: 'CRITICAL', icon: 'fire', i18nKey: 'sndFireTruck' },
  { match: 'fire truck', tier: 'CRITICAL', icon: 'fire', i18nKey: 'sndFireTruck' },
  { match: 'ambulance', tier: 'CRITICAL', icon: 'siren', i18nKey: 'sndAmbulanceSiren' },
  { match: 'police car', tier: 'CRITICAL', icon: 'siren', i18nKey: 'sndPoliceSiren' },
  { match: 'civil defense', tier: 'CRITICAL', icon: 'siren', i18nKey: 'sndCivilSiren' },
  { match: 'emergency vehicle', tier: 'CRITICAL', icon: 'siren', i18nKey: 'sndSiren' },
  { match: 'siren', tier: 'CRITICAL', icon: 'siren', i18nKey: 'sndSiren' },
  { match: 'smoke detector', tier: 'CRITICAL', icon: 'fire', i18nKey: 'sndSmokeAlarm' },
  { match: 'fire alarm', tier: 'CRITICAL', icon: 'fire', i18nKey: 'sndFireAlarm' },
  { match: 'buzzer', tier: 'CRITICAL', icon: 'alert', i18nKey: 'sndBuzzer' },
  { match: 'screaming', tier: 'CRITICAL', icon: 'alert', i18nKey: 'sndScreaming' },
  { match: 'explosion', tier: 'CRITICAL', icon: 'alert', i18nKey: 'sndExplosion' },
  { match: 'glass', tier: 'CRITICAL', icon: 'glass', i18nKey: 'sndGlass' },
  { match: 'shatter', tier: 'CRITICAL', icon: 'glass', i18nKey: 'sndShatter' },
  { match: 'breaking', tier: 'CRITICAL', icon: 'glass', i18nKey: 'sndBreaking' },
  { match: 'alarm', tier: 'CRITICAL', icon: 'alert', i18nKey: 'sndAlarm' },

  // WARNING
  { match: 'baby cry', tier: 'WARNING', icon: 'baby', i18nKey: 'sndBabyCry' },
  { match: 'infant cry', tier: 'WARNING', icon: 'baby', i18nKey: 'sndBabyCry' },
  { match: 'crying, sobbing', tier: 'WARNING', icon: 'baby', i18nKey: 'sndCrying' },
  { match: 'crying', tier: 'WARNING', icon: 'baby', i18nKey: 'sndCrying' },
  { match: 'whimper', tier: 'WARNING', icon: 'baby', i18nKey: 'sndWhimper' },
  { match: 'wail', tier: 'WARNING', icon: 'baby', i18nKey: 'sndWail' },
  { match: 'child speech', tier: 'WARNING', icon: 'baby', i18nKey: 'sndChildSpeech' },
  { match: 'shout', tier: 'WARNING', icon: 'alert', i18nKey: 'sndShout' },
  { match: 'yell', tier: 'WARNING', icon: 'alert', i18nKey: 'sndYell' },
  { match: 'groan', tier: 'WARNING', icon: 'alert', i18nKey: 'sndGroan' },
  { match: 'gasp', tier: 'WARNING', icon: 'alert', i18nKey: 'sndGasp' },
  { match: 'cough', tier: 'WARNING', icon: 'alert', i18nKey: 'sndCough' },
  { match: 'knock', tier: 'WARNING', icon: 'door', i18nKey: 'sndKnock' },
  { match: 'car horn', tier: 'WARNING', icon: 'horn', i18nKey: 'sndCarHorn' },
  { match: 'vehicle horn', tier: 'WARNING', icon: 'horn', i18nKey: 'sndCarHorn' },
  { match: 'honking', tier: 'WARNING', icon: 'horn', i18nKey: 'sndCarHorn' },
  { match: 'bark', tier: 'WARNING', icon: 'dog', i18nKey: 'sndBark' },
  { match: 'dog', tier: 'WARNING', icon: 'dog', i18nKey: 'sndDog' },

  // INFO
  { match: 'doorbell', tier: 'INFO', icon: 'door', i18nKey: 'sndDoorbell' },
  { match: 'ding-dong', tier: 'INFO', icon: 'door', i18nKey: 'sndDingDong' },
  { match: 'telephone', tier: 'INFO', icon: 'phone', i18nKey: 'sndPhone' },
  { match: 'ringtone', tier: 'INFO', icon: 'phone', i18nKey: 'sndRingtone' },
  { match: 'clapping', tier: 'INFO', icon: 'appliance', i18nKey: 'sndClapping' },
  { match: 'applause', tier: 'INFO', icon: 'appliance', i18nKey: 'sndApplause' },
  { match: 'beep', tier: 'INFO', icon: 'clock', i18nKey: 'sndBeep' },
  { match: 'boiling', tier: 'INFO', icon: 'appliance', i18nKey: 'sndBoiling' },
  { match: 'microwave', tier: 'INFO', icon: 'appliance', i18nKey: 'sndMicrowave' },
];

/**
 * Look up mapping metadata for a YAMNet label using exact match first,
 * then normalized lowercase substring matching.
 * @param {string} categoryName
 */
export function lookupSound(categoryName) {
  if (!categoryName || typeof categoryName !== 'string') return null;
  if (SOUND_MAP[categoryName]) return SOUND_MAP[categoryName];

  const lower = categoryName.toLowerCase();
  for (const rule of SUBSTRING_RULES) {
    if (lower.includes(rule.match)) {
      return { tier: rule.tier, icon: rule.icon, i18nKey: rule.i18nKey };
    }
  }
  return null;
}

const CRY_I18N_KEYS = new Set(['sndBabyCry', 'sndCrying', 'sndWhimper']);
const CRY_SENSITIVITY_MULTIPLIER = 1.6;

/**
 * Multi-class tier pooling: sums probabilities across all matching AudioSet classes
 * within the same tier (clamped to 1.0) so split predictions (e.g. Baby cry + Crying, sobbing)
 * reliably trigger detection, while keeping the highest-scoring individual class as label.
 * Applies a 1.6x domain sensitivity multiplier (clamped to 1.0) to pooled Baby cry /
 * Crying, sobbing / Whimper cues to compensate for phone-speaker frequency roll-off.
 * @param {Array<{categoryName: string, score: number}>} predictions
 */
export function aggregateTierScores(predictions) {
  const result = {
    CRITICAL: { score: 0, topScore: 0, label: null, icon: 'radar', i18nKey: null },
    WARNING: { score: 0, topScore: 0, label: null, icon: 'radar', i18nKey: null },
    INFO: { score: 0, topScore: 0, label: null, icon: 'radar', i18nKey: null },
  };

  if (!Array.isArray(predictions)) return result;

  let pooledCryScore = 0;

  for (const item of predictions) {
    const mapped = lookupSound(item.categoryName);
    if (!mapped) continue;

    const val = Math.max(0, Number(item.score) || 0);
    const tierBucket = result[mapped.tier];

    if (mapped.tier === 'WARNING' && CRY_I18N_KEYS.has(mapped.i18nKey)) {
      pooledCryScore += val;
      const weightedVal = Math.min(1.0, val * CRY_SENSITIVITY_MULTIPLIER);
      if (weightedVal > tierBucket.topScore) {
        tierBucket.topScore = weightedVal;
        tierBucket.label = item.categoryName;
        tierBucket.icon = mapped.icon;
        tierBucket.i18nKey = mapped.i18nKey;
      }
    } else {
      tierBucket.score = Math.min(1.0, tierBucket.score + val);
      if (val > tierBucket.topScore) {
        tierBucket.topScore = val;
        tierBucket.label = item.categoryName;
        tierBucket.icon = mapped.icon;
        tierBucket.i18nKey = mapped.i18nKey;
      }
    }
  }

  if (pooledCryScore > 0) {
    const boostedCryScore = Math.min(1.0, pooledCryScore * CRY_SENSITIVITY_MULTIPLIER);
    result.WARNING.score = Math.min(1.0, result.WARNING.score + boostedCryScore);
  }

  return result;
}

export const aggregateTiersScores = aggregateTierScores;
