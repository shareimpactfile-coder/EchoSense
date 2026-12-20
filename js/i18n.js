/**
 * Bilingual UI Localization (English 'en' & Burmese 'my')
 * Supports instant language switching without reloading or losing DSP state.
 */

export const TRANSLATIONS = {
  en: {
    appTitle: 'EchoSense',
    appSubtitle: 'Offline Edge-AI Acoustic Alert Radar',
    privacyPill: 'Local WASM • 0 B Sent to Cloud',
    localZeroCloud: '0B Cloud',
    btnResponsibleAi: 'Safety Info',
    btnInstallApp: 'Install',
    installManualGuide:
      'To install manually: open your browser menu (⋮) and choose "Install App" or tap Share → "Add to Home Screen".',
    btnDismissNotice: 'Dismiss',
    langToggleLabel: 'မြန်မာ',
    langToggleAria: 'Switch language to Burmese',

    // Network & Model Status
    netOnline: 'Online',
    netOffline: 'Offline',
    modelUnloaded: 'AI Standby',
    modelLoadingWasm: 'Loading AI',
    modelLoadingTflite: 'Loading Model',
    modelInitializing: 'Starting AI',
    modelReadyOnline: 'Local AI Ready',
    modelReadyOffline: 'Offline AI Ready',
    modelError: 'Model Failed',
    btnRetryModel: 'Retry',

    // Mic Controls
    btnStartMic: 'Start Radar',
    btnStopMic: 'Stop Radar',
    micActive: 'Listening',
    micStandby: 'Mic Standby',
    micDenied: 'Microphone permission denied or unavailable. Use Judge Demo Lab below.',

    // Hero Alert Panel
    heroStandbyTitle: 'Ready to Listen',
    heroIdleTitle: 'Monitoring Environment — All Clear',
    heroIdleSub: 'Listening for sirens, alarms, glass, baby cry, knocks & horns locally.',
    heroStandbySub: 'Press "Start Radar" for live mic detection, or open the Judge Demo Lab below.',
    heroVerifyingTitle: 'Verifying Signal…',
    heroCooldownTitle: 'Cooldown Active',
    heroCooldownSub: 'Suppressing repeat triggers to prevent alert fatigue.',
    confidenceLabel: 'Confidence',
    rawScoreLabel: 'Raw',
    btnAcknowledge: "I'm Safe / Acknowledge",
    btnNightGuard: 'Night Guard',
    btnExitNightGuard: 'Exit Night Guard',
    nightGuardActiveLabel: 'NIGHT GUARD ACTIVE • LOCAL EDGE AI',
    nightPowerReminder: 'Tip: Keep your device plugged into power for reliable overnight monitoring.',
    nightSustainedStandby: 'Sustained Escalation Timer: Standby',
    wakeLockActive: 'Screen Wake Lock: Active (AudioContext kept awake)',
    wakeLockInactive: 'Screen Wake Lock: Standby',
    wakeLockUnsupported: 'Wake Lock unsupported on this browser — keep screen awake manually.',

    // Sustained-Duration Escalation
    escSustainedPrefix: 'Sustained',
    escStage1Badge: 'STAGE 1 • LOCAL_ALERT',
    escStage2Badge: 'STAGE 2 • SUSTAINED_VERIFYING',
    escStage3Badge: 'STAGE 3 • ESCALATED_DISPATCH',
    escStage2Title: 'Sustained Alarm Verifying',
    escStage2In: 'Stage 2 verification active',
    escDispatchIn: 'Trusted contact dispatch in',
    escDispatchedNote: 'Trusted contact dispatch triggered',
    drawerEscalationTitle: 'Trusted Contact & Home Alarm Escalation',
    drawerEscalationBadge: 'Stage 2 → 3',
    sustainedThresholdLabel: 'Escalation Delay Threshold (Stage 2 → 3)',
    dur30s: '30 seconds (Test mode)',
    dur60s: '1 minute (Recommended)',
    dur180s: '3 minutes',
    dur300s: '5 minutes',
    sustainedThresholdHint: 'Ignores passing sirens (<25s); escalates stationary indoor alarms if unacknowledged.',
    escalationDelayLabel: 'Escalation Delay',
    delay1m: '1 minute',
    delay3m: '3 minutes',
    delay5m: '5 minutes',
    escalationDelayHint: 'Time to tap "I\'m Safe / Acknowledge" before notifying trusted contacts.',
    escalationPrivacyNote:
      'Privacy: Only lightweight JSON/text alert metadata is sent at Stage 3. Raw audio never leaves this device (0 B sent).',
    webhookUrlLabel: 'Custom Webhook URL (Home Assistant / n8n / IFTTT)',
    tgTokenLabel: 'Telegram Bot Token (Optional)',
    tgChatIdLabel: 'Telegram Chat ID',
    btnTestDispatch: 'Test Escalation',
    btnClearEscalation: 'Clear Credentials',
    dispatchNoEndpoint: 'Add a Webhook URL or Telegram Bot Token + Chat ID first.',
    dispatchTestSuccess: 'Test escalation metadata sent (0 B audio transmitted).',
    dispatchLiveSuccess: 'Stage 3 escalation metadata dispatched to trusted contact.',
    dispatchSimDryRun: 'Stage 3 simulated dry run (external webhook suppressed).',
    dispatchErrorPrefix: 'Dispatch failed:',
    dispatchCleared: 'Saved webhook/Telegram credentials cleared.',
    btnSimPassingSiren: 'Simulate Passing Siren (12s)',
    btnSimSustained: 'Simulate Sustained Fire Alarm (Fast-Forward)',
    safeFlashLabel: 'Safe Flash',
    safeFlashHint: 'Gentle visual pulse (off by default for photosensitivity)',
    simulatedTag: '[SIMULATED]',

    // FSM States
    state_IDLE: 'IDLE',
    state_VERIFYING: 'VERIFYING',
    state_ALERT_ACTIVE: 'ALERT_ACTIVE',
    state_COOLDOWN: 'COOLDOWN',

    // Tiers
    tierCritical: 'CRITICAL',
    tierWarning: 'WARNING',
    tierInfo: 'INFO',
    tierCriticalShort: 'Fire Alarm, Sirens, Breaking Glass',
    tierWarningShort: 'Baby Cry, Door Knock, Car Horn',
    tierInfoShort: 'Doorbells, Ringtone, Timers',

    // Spectrogram Panel
    specTitle: 'Live Audio Spectrogram',
    specSubtitle: '0 Hz – 8 kHz Waterfall',
    rmsLabel: 'Level',
    legendLow: 'Silence',
    legendPeak: 'Peak',

    // Telemetry & Predictions
    telemetryTitle: 'Live Telemetry & Log',
    latencyLabel: 'Latency',
    sampleRateLabel: 'Sample Rate',
    fsmStateLabel: 'FSM State',
    dspModeLabel: 'DSP Pipeline',
    top3Title: 'Top-3 Live YAMNet Classes',
    top5Title: 'Top-5 Raw YAMNet Classes',
    top5Empty: 'Start Radar or run FSM Simulator to inspect raw neural probabilities.',
    historyTitle: 'Alert Event Log',
    historyEmpty: 'No alerts triggered yet.',
    btnClearHistory: 'Clear Log',

    // DSP & FSM Tuning Drawer
    drawerTuningTitle: 'DSP & FSM Tuning',
    drawerTuningBadge: 'Schmitt Hysteresis',
    sliderThresholdLabel: 'Detection Sensitivity (Upper Threshold)',
    sliderThresholdHint: 'Lower values trigger earlier; hysteresis lower bound tracks automatically.',
    sliderWindowLabel: 'Moving Average Window',
    sliderWindowUnit: 'frames',
    sliderWindowHint: 'Smooths noisy frames before Schmitt trigger evaluation (1–5 frames).',
    sliderCooldownLabel: 'Cooldown Hold Duration',
    sliderCooldownHint: 'Minimum quiet hold time after an alert clears before re-arming.',
    categoriesLabel: 'Monitored Alert Tiers',
    tierCriticalDesc: 'Sirens, fire/smoke alarms, breaking glass, screaming',
    tierWarningDesc: 'Baby crying, doorbells, knocks, car horns, dog barking',
    tierInfoDesc: 'Phone ringing, alarm clock, microwave, boiling kettle',

    // Judge Demo & Test Lab Drawer
    drawerDemoTitle: 'Judge Demo & Test Lab',
    drawerDemoBadge: 'No Mic Needed',
    demoSynthHeading: '1. Web Audio Synthesizer (Verifies 60fps FFT Spectrogram)',
    demoSynthDesc: 'Generates acoustic test waveforms through speakers and directly into the Analyzer.',
    btnSynthSiren: 'Test Siren Sweep',
    btnSynthSmoke: 'Test Smoke Alarm',
    btnSynthKnock: 'Test Door Knock',
    btnSynthStop: 'Stop Tone',
    demoFsmHeading: '2. FSM Pipeline Simulator (Verifies Hysteresis & Alerts)',
    demoFsmDesc: 'Injects realistic noisy probability sequences into the real AlertFSM engine.',
    btnSimSiren: 'Simulate Siren (Critical)',
    btnSimBaby: 'Simulate Baby Cry (Warning)',
    btnSimKnock: 'Simulate Doorbell (Warning)',
    btnSimSpike: 'Simulate Glitch Spike (Rejected)',
    btnSimStop: 'Stop Simulation',
    simActiveNote: 'Simulation running — events are tagged [SIMULATED].',

    // Responsible AI Modal
    raiTitle: 'Responsible AI, Privacy & Safety Limitations',
    raiClose: 'Close',
    raiPrivacyHeading: 'Zero-Retention Edge Privacy',
    raiPrivacyBody:
      'All audio capture, FFT analysis, and YAMNet neural network inference run 100% locally inside your browser using WebAssembly. Raw PCM audio stays strictly in volatile RAM, is overwritten every ~0.5 seconds, and is never recorded, persisted, or transmitted to any server.',
    raiBiasHeading: 'Dataset & Regional Training Bias',
    raiBiasBody:
      'YAMNet is trained on Google AudioSet (predominantly Western/North American audio clips). Regional emergency sirens, local fire bells, or non-standard residential alarms may produce lower confidence scores. Use the DSP Sensitivity slider to calibrate for your environment.',
    raiAcousticHeading: 'Acoustic & Hardware Limitations',
    raiAcousticBody:
      'Detection accuracy degrades in heavy background noise, wind, reverberant rooms, or when multiple loud sounds overlap simultaneously. Smartphone and laptop microphones also roll off ultra-low (<80 Hz) and high (>10 kHz) frequencies.',
    raiSafetyHeading: 'Life-Safety Disclaimer',
    raiSafetyBody:
      'EchoSense is an assistive accessibility aid—NOT a certified life-safety device. Never rely solely on this app in place of certified interconnected smoke detectors, strobe fire alarms, or medical alert hardware.',

    // Sound Labels
    sndSiren: 'Emergency Siren',
    sndCivilSiren: 'Civil Defense Siren',
    sndPoliceSiren: 'Police Car Siren',
    sndAmbulanceSiren: 'Ambulance Siren',
    sndFireTruck: 'Fire Engine Siren',
    sndFireAlarm: 'Fire Alarm',
    sndSmokeAlarm: 'Smoke Detector Alarm',
    sndAlarm: 'Loud Alarm',
    sndGlass: 'Glass Sound',
    sndShatter: 'Glass Shattering',
    sndBreaking: 'Breaking Object',
    sndScreaming: 'Screaming',
    sndBabyCry: 'Baby Crying',
    sndCrying: 'Crying / Sobbing',
    sndDoorbell: 'Doorbell',
    sndDingDong: 'Doorbell (Ding-Dong)',
    sndKnock: 'Door Knock',
    sndTap: 'Tapping / Knocking',
    sndCarHorn: 'Vehicle / Car Horn',
    sndDog: 'Dog Alert',
    sndBark: 'Dog Barking',
    sndPhone: 'Telephone Ringing',
    sndRingtone: 'Phone Ringtone',
    sndAlarmClock: 'Alarm Clock',
    sndBeep: 'Appliance Beep',
    sndBoiling: 'Kettle / Boiling',
    sndMicrowave: 'Microwave Beep',
  },

  my: {
    appTitle: 'EchoSense',
    appSubtitle: 'Offline Edge-AI Acoustic Alert Radar • အင်တာနက်မလို အသံသတိပေးစနစ်',
    privacyPill: 'Local WASM • 0 B Cloud သို့မပို့ပါ',
    localZeroCloud: '0B Cloud',
    btnResponsibleAi: 'လုံခြုံရေး',
    btnInstallApp: 'ထည့်သွင်း',
    installManualGuide:
      'ကိုယ်တိုင်ထည့်သွင်းရန် ဘရောက်ဆာမီနူး (⋮) မှ "Install App" သို့မဟုတ် Share → "Add to Home Screen" ကို နှိပ်ပါ။',
    btnDismissNotice: 'ပိတ်မည်',
    langToggleLabel: 'EN',
    langToggleAria: 'Switch language to English',

    // Network & Model Status
    netOnline: 'အွန်လိုင်း',
    netOffline: 'အော့ဖ်လိုင်း',
    modelUnloaded: 'AI အသင့်မဖြစ်သေး',
    modelLoadingWasm: 'AI တင်နေသည်',
    modelLoadingTflite: 'မော်ဒယ် ဒေါင်းလုဒ်',
    modelInitializing: 'AI စတင်နေသည်',
    modelReadyOnline: 'Local AI အသင့်',
    modelReadyOffline: 'Offline AI အသင့်',
    modelError: 'မော်ဒယ် မရပါ',
    btnRetryModel: 'ပြန်စမ်း',

    // Mic Controls
    btnStartMic: 'ရေဒါ စတင်မည်',
    btnStopMic: 'ရေဒါ ရပ်မည်',
    micActive: 'နားထောင်နေသည်',
    micStandby: 'မိုက် ရပ်ထားသည်',
    micDenied: 'မိုက်ခရိုဖုန်း ခွင့်ပြုချက်မရပါ။ အောက်ရှိ Judge Demo Lab ကို အသုံးပြုပါ။',

    // Hero Alert Panel
    heroStandbyTitle: 'နားထောင်ရန် အသင့်ဖြစ်ပြီ',
    heroIdleTitle: 'ပတ်ဝန်းကျင်ကို စောင့်ကြည့်နေသည် — အားလုံးကောင်း',
    heroIdleSub: 'ဥဩသံ၊ မီးအချက်ပေးသံ၊ မှန်ကွဲသံ၊ ကလေးငိုသံနှင့် တံခါးခေါက်သံများကို စက်ထဲတွင်သာ စစ်ဆေးနေသည်။',
    heroStandbySub: 'တိုက်ရိုက်စစ်ဆေးရန် "ရေဒါ စတင်မည်" ကိုနှိပ်ပါ (သို့) Demo Lab ကို စမ်းသပ်ပါ။',
    heroVerifyingTitle: 'အသံကို အတည်ပြုနေသည်…',
    heroCooldownTitle: 'ခေတ္တစောင့်ဆိုင်းချိန်',
    heroCooldownSub: 'သတိပေးချက် ထပ်ခါတလဲလဲ မပေါ်စေရန် ခေတ္တထိန်းထားသည်။',
    confidenceLabel: 'ယုံကြည်မှု',
    rawScoreLabel: 'တိုက်ရိုက်',
    btnAcknowledge: 'ကျွန်တော် ဘေးကင်းပါသည် • ပိတ်မည်',
    btnNightGuard: 'ညအိပ်စနစ်',
    btnExitNightGuard: 'ညအိပ်စနစ်မှ ထွက်မည်',
    nightGuardActiveLabel: 'ညအိပ်စောင့်ကြည့်စနစ် ဖွင့်ထားသည် • LOCAL EDGE AI',
    nightPowerReminder: 'အကြံပြုချက် - တစ်ညလုံး စောင့်ကြည့်ရန် ဖုန်းအားသွင်းကြိုး တပ်ထားပါ။',
    nightSustainedStandby: 'ဆက်တိုက်အသံ စောင့်ကြည့်ချိန် - အသင့်အနေအထား',
    wakeLockActive: 'Screen Wake Lock: ဖွင့်ထားသည် (AudioContext မရပ်ပါ)',
    wakeLockInactive: 'Screen Wake Lock: အသင့်အနေအထား',
    wakeLockUnsupported: 'ဤဘရောက်ဆာတွင် Wake Lock မပံ့ပိုးပါ — မျက်နှာပြင်ကို ကိုယ်တိုင်ဖွင့်ထားပါ။',

    // Sustained-Duration Escalation
    escSustainedPrefix: 'ကြာချိန်',
    escStage1Badge: 'အဆင့် ၁ • LOCAL_ALERT',
    escStage2Badge: 'အဆင့် ၂ • SUSTAINED_VERIFYING',
    escStage3Badge: 'အဆင့် ၃ • ESCALATED_DISPATCH',
    escStage2Title: 'ဆက်တိုက် အချက်ပေးသံ စစ်ဆေးနေသည်',
    escStage2In: 'အဆင့် ၂ စစ်ဆေးမှု စတင်နေသည်',
    escDispatchIn: 'ယုံကြည်ရသူထံ ပို့ဆောင်ရန်',
    escDispatchedNote: 'ယုံကြည်ရသူထံ အကြောင်းကြားပြီးပါပြီ',
    drawerEscalationTitle: 'ယုံကြည်ရသူနှင့် အိမ်သုံးအချက်ပေးစနစ် ချိတ်ဆက်မှု',
    drawerEscalationBadge: 'အဆင့် ၂ → ၃',
    sustainedThresholdLabel: 'ဆက်တိုက်အသံ စောင့်ဆိုင်းချိန် (အဆင့် ၂ → ၃)',
    dur30s: '၃၀ စက္ကန့် (စမ်းသပ်စနစ်)',
    dur60s: '၁ မိနစ် (အကြံပြု)',
    dur180s: '၃ မိနစ်',
    dur300s: '၅ မိနစ်',
    sustainedThresholdHint: 'ဖြတ်သွားသော ဥဩသံ (<25s) များကို ကျော်ဖြတ်ပြီး မပိတ်သေးသော အိမ်တွင်းအချက်ပေးသံကိုသာ တိုးမြှင့်မည်။',
    escalationDelayLabel: 'မပိတ်မီ စောင့်ဆိုင်းချိန်',
    delay1m: '၁ မိနစ်',
    delay3m: '၃ မိနစ်',
    delay5m: '၅ မိနစ်',
    escalationDelayHint: 'ယုံကြည်ရသူထံ မပို့မီ "ဘေးကင်းပါသည်" နှိပ်ရန် အချိန်။',
    escalationPrivacyNote:
      'ကိုယ်ရေးလုံခြုံမှု - အဆင့် ၃ တွင် စာသား/JSON အချက်အလက်သာ ပို့ပါသည်။ အသံဖိုင် လုံးဝမပို့ပါ (0 B)။',
    webhookUrlLabel: 'Webhook URL (Home Assistant / n8n / IFTTT)',
    tgTokenLabel: 'Telegram Bot Token (ရွေးချယ်နိုင်)',
    tgChatIdLabel: 'Telegram Chat ID',
    btnTestDispatch: 'Escalation စမ်းသပ်မည်',
    btnClearEscalation: 'သိမ်းဆည်းထားမှု ဖျက်မည်',
    dispatchNoEndpoint: 'Webhook URL သို့မဟုတ် Telegram Token + Chat ID အရင်ထည့်ပါ။',
    dispatchTestSuccess: 'စမ်းသပ်အကြောင်းကြားစာ ပို့ပြီးပါပြီ (အသံ 0 B)။',
    dispatchLiveSuccess: 'အဆင့် ၃ သတိပေးစာကို ယုံကြည်ရသူထံ ပို့ပြီးပါပြီ။',
    dispatchSimDryRun: 'အဆင့် ၃ စမ်းသပ်မှု (ပြင်ပ Webhook မပို့ပါ)။',
    dispatchErrorPrefix: 'ပို့ဆောင်မှု မအောင်မြင်ပါ -',
    dispatchCleared: 'သိမ်းဆည်းထားသော Webhook/Telegram အချက်အလက်များ ဖျက်ပြီးပါပြီ။',
    btnSimPassingSiren: 'ဖြတ်သွားသော ဥဩသံ စမ်းသပ် (၁၂ စက္ကန့်)',
    btnSimSustained: 'ဆက်တိုက် မီးဘေးအချက်ပေး စမ်းသပ် (Fast-Forward)',
    safeFlashLabel: 'ဘေးကင်း အချက်ပြမီး',
    safeFlashHint: 'မျက်စိအထိအခိုက်မရှိစေရန် ပုံမှန်အားဖြင့် ပိတ်ထားသည်',
    simulatedTag: '[စမ်းသပ်ချက်]',

    // FSM States
    state_IDLE: 'IDLE • စောင့်ကြည့်',
    state_VERIFYING: 'VERIFYING • စစ်ဆေး',
    state_ALERT_ACTIVE: 'ALERT_ACTIVE • သတိပေး',
    state_COOLDOWN: 'COOLDOWN • ခေတ္တနား',

    // Tiers
    tierCritical: 'အရေးပေါ်',
    tierWarning: 'သတိထားရန်',
    tierInfo: 'အသိပေး',
    tierCriticalShort: 'မီးဘေးအချက်ပေး၊ ဥဩသံ၊ မှန်ကွဲသံ',
    tierWarningShort: 'ကလေးငိုသံ၊ တံခါးခေါက်သံ၊ ကားဟွန်း',
    tierInfoShort: 'တံခါးခေါင်းလောင်း၊ ဖုန်းသံ၊ နှိုးစက်',

    // Spectrogram Panel
    specTitle: 'တိုက်ရိုက် အသံလှိုင်းပြဇယား',
    specSubtitle: '0 Hz – 8 kHz Waterfall',
    rmsLabel: 'အသံ',
    legendLow: 'တိတ်ဆိတ်',
    legendPeak: 'အမြင့်ဆုံး',

    // Telemetry & Predictions
    telemetryTitle: 'တိုက်ရိုက် စွမ်းဆောင်ရည်နှင့် မှတ်တမ်း',
    latencyLabel: 'ကြာချိန်',
    sampleRateLabel: 'Sample Rate',
    fsmStateLabel: 'FSM အခြေအနေ',
    dspModeLabel: 'DSP စနစ်',
    top3Title: 'YAMNet ထိပ်တန်း ခန့်မှန်းချက် ၃ ခု',
    top5Title: 'YAMNet ထိပ်တန်း ခန့်မှန်းချက် ၅ ခု',
    top5Empty: 'ခန့်မှန်းချက်များကြည့်ရန် ရေဒါစတင်ပါ (သို့) FSM Simulator ကို နှိပ်ပါ။',
    historyTitle: 'သတိပေး မှတ်တမ်း',
    historyEmpty: 'သတိပေးချက် မရှိသေးပါ။',
    btnClearHistory: 'မှတ်တမ်း ဖျက်မည်',

    // DSP & FSM Tuning Drawer
    drawerTuningTitle: 'DSP နှင့် FSM ချိန်ညှိချက်များ',
    drawerTuningBadge: 'Schmitt Hysteresis',
    sliderThresholdLabel: 'အာရုံခံနိုင်စွမ်း (Upper Threshold)',
    sliderThresholdHint: 'တန်ဖိုးနည်းလေ ပိုမြန်မြန် သတိပေးလေဖြစ်သည်။',
    sliderWindowLabel: 'ပျမ်းမျှယူမည့် ဖရိန်အရေအတွက်',
    sliderWindowUnit: 'ဖရိန်',
    sliderWindowHint: 'ဆူညံသံအမှားများကို လျှော့ချရန် (၁ မှ ၅ ဖရိန်)။',
    sliderCooldownLabel: 'ခေတ္တရပ်နားချိန် (Cooldown)',
    sliderCooldownHint: 'သတိပေးချက်ပြီးနောက် ပြန်လည်စောင့်ကြည့်မည့် အချိန်။',
    categoriesLabel: 'စောင့်ကြည့်မည့် အသံအမျိုးအစားများ',
    tierCriticalDesc: 'ဥဩသံ၊ မီးဘေး/မီးခိုးအချက်ပေးသံ၊ မှန်ကွဲသံ၊ အော်သံ',
    tierWarningDesc: 'ကလေးငိုသံ၊ တံခါးခေါင်းလောင်း၊ တံခါးခေါက်သံ၊ ကားဟွန်း၊ ခွေးဟောင်သံ',
    tierInfoDesc: 'ဖုန်းမြည်သံ၊ နှိုးစက်၊ မိုက်ခရိုဝေ့ဖ်၊ ရေနွေးဆူသံ',

    // Judge Demo & Test Lab Drawer
    drawerDemoTitle: 'အကဲဖြတ် စမ်းသပ်ခန်း (Judge Demo Lab)',
    drawerDemoBadge: 'မိုက်ခရိုဖုန်း မလိုပါ',
    demoSynthHeading: '၁။ Web Audio အသံထုတ်စက် (FFT Spectrogram စစ်ဆေးရန်)',
    demoSynthDesc: 'စပီကာနှင့် Analyzer သို့ စမ်းသပ်အသံလှိုင်းများ တိုက်ရိုက်ပို့ပေးသည်။',
    btnSynthSiren: 'ဥဩသံ စမ်းမည်',
    btnSynthSmoke: 'မီးခိုးအချက်ပေး စမ်းမည်',
    btnSynthKnock: 'တံခါးခေါက်သံ စမ်းမည်',
    btnSynthStop: 'အသံရပ်မည်',
    demoFsmHeading: '၂။ FSM စနစ် စမ်းသပ်စက် (Hysteresis စစ်ဆေးရန်)',
    demoFsmDesc: 'AlertFSM အင်ဂျင်အစစ်ထဲသို့ စမ်းသပ်အချက်အလက်များ ထည့်သွင်းပေးသည်။',
    btnSimSiren: 'ဥဩသံ စမ်းသပ် (အရေးပေါ်)',
    btnSimBaby: 'ကလေးငိုသံ စမ်းသပ် (သတိထား)',
    btnSimKnock: 'တံခါးခေါင်းလောင်း စမ်းသပ်',
    btnSimSpike: 'အသံအမှားတို စမ်းသပ် (ပယ်ချမည်)',
    btnSimStop: 'စမ်းသပ်မှု ရပ်မည်',
    simActiveNote: 'စမ်းသပ်မှု လုပ်ဆောင်နေသည် — [စမ်းသပ်ချက်] ဟု ဖော်ပြထားသည်။',

    // Responsible AI Modal
    raiTitle: 'Responsible AI၊ ကိုယ်ရေးလုံခြုံမှုနှင့် ကန့်သတ်ချက်များ',
    raiClose: 'ပိတ်မည်',
    raiPrivacyHeading: 'အချက်အလက် မသိမ်းဆည်းသော စက်တွင်းစနစ်',
    raiPrivacyBody:
      'အသံဖမ်းယူခြင်း၊ FFT ခွဲခြမ်းစိတ်ဖြာခြင်းနှင့် YAMNet AI တွက်ချက်မှုအားလုံးသည် သင့်ဘရောက်ဆာအတွင်း WebAssembly ဖြင့်သာ ၁၀၀% အလုပ်လုပ်ပါသည်။ အသံဒေတာကို RAM ထဲတွင်သာ ခေတ္တထားပြီး ၀.၅ စက္ကန့်တိုင်း အစားထိုးဖျက်ပစ်ကာ မည်သည့်ဆာဗာသို့မျှ မပို့ပါ။',
    raiBiasHeading: 'ဒေတာအစုအဝေးနှင့် ဒေသဆိုင်ရာ ဘက်လိုက်မှု',
    raiBiasBody:
      'YAMNet သည် အနောက်တိုင်းအသံများ အဓိကပါဝင်သော Google AudioSet ဖြင့် လေ့ကျင့်ထားသည်။ ဒေသတွင်း အရေးပေါ်ဥဩသံများ သို့မဟုတ် မီးအချက်ပေးသံများတွင် ယုံကြည်မှုနှုန်း နည်းနိုင်သဖြင့် DSP Sensitivity ဖြင့် ချိန်ညှိအသုံးပြုပါ။',
    raiAcousticHeading: 'အသံပိုင်းဆိုင်ရာနှင့် စက်ပစ္စည်း ကန့်သတ်ချက်များ',
    raiAcousticBody:
      'ပတ်ဝန်းကျင်ဆူညံသံ များပြားချိန်၊ လေတိုက်ချိန် သို့မဟုတ် အသံများ ထပ်နေချိန်တွင် တိကျမှု ကျဆင်းနိုင်သည်။ ဖုန်းမိုက်ခရိုဖုန်းများသည် အလွန်နိမ့်သော (80 Hz အောက်) နှင့် အလွန်မြင့်သော (10 kHz အထက်) အသံများကို ဖမ်းယူမှု အားနည်းတတ်သည်။',
    raiSafetyHeading: 'အသက်အန္တရာယ်ဆိုင်ရာ သတိပေးချက်',
    raiSafetyBody:
      'EchoSense သည် အထောက်အကူပြု ကိရိယာတစ်ခုသာဖြစ်ပြီး တရားဝင် အသိအမှတ်ပြု မီးဘေး/ဆေးဘက်ဆိုင်ရာ အချက်ပေးစက်များနေရာတွင် အစားထိုးအသုံးမပြုရပါ။',

    // Sound Labels
    sndSiren: 'အရေးပေါ် ဥဩသံ',
    sndCivilSiren: 'အရပ်ဘက် အရေးပေါ် ဥဩသံ',
    sndPoliceSiren: 'ရဲကား ဥဩသံ',
    sndAmbulanceSiren: 'လူနာတင်ယာဉ် ဥဩသံ',
    sndFireTruck: 'မီးသတ်ကား ဥဩသံ',
    sndFireAlarm: 'မီးဘေး အချက်ပေးသံ',
    sndSmokeAlarm: 'မီးခိုးအာရုံခံ အချက်ပေးသံ',
    sndAlarm: 'ကျယ်လောင်သော အချက်ပေးသံ',
    sndGlass: 'မှန်သံ',
    sndShatter: 'မှန်ကွဲသံ',
    sndBreaking: 'ပစ္စည်းကွဲအက်သံ',
    sndScreaming: 'အော်ဟစ်သံ',
    sndBabyCry: 'ကလေးငိုသံ',
    sndCrying: 'ငိုကြွေးသံ',
    sndDoorbell: 'တံခါး ခေါင်းလောင်းသံ',
    sndDingDong: 'တံခါး ခေါင်းလောင်း (ဒင်ဒေါင်)',
    sndKnock: 'တံခါးခေါက်သံ',
    sndTap: 'ခေါက်သံ',
    sndCarHorn: 'ကားဟွန်းသံ',
    sndDog: 'ခွေးအသံ',
    sndBark: 'ခွေးဟောင်သံ',
    sndPhone: 'ဖုန်းမြည်သံ',
    sndRingtone: 'ဖုန်း Ringtone သံ',
    sndAlarmClock: 'နှိုးစက်သံ',
    sndBeep: 'စက်ပစ္စည်း Beep သံ',
    sndBoiling: 'ရေနွေးဆူသံ',
    sndMicrowave: 'မိုက်ခရိုဝေ့ဖ် အချက်ပေးသံ',
  },
};

export function createTranslator(initialLang = 'en') {
  let currentLang = initialLang === 'my' ? 'my' : 'en';

  return {
    get lang() {
      return currentLang;
    },
    setLang(lang) {
      currentLang = lang === 'my' ? 'my' : 'en';
      if (typeof document !== 'undefined') {
        document.documentElement.lang = currentLang;
        document.documentElement.dataset.lang = currentLang;
      }
      return currentLang;
    },
    t(key) {
      return TRANSLATIONS[currentLang]?.[key] ?? TRANSLATIONS.en[key] ?? key;
    },
  };
}
