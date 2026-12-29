/* Makima-san · Miyoria Features Module
 *   1. OBS Broadcast Overlay Mode (typewriter subtitles, emotion dot, live badge, left-edge voice bars)
 *   2. Per-User Profiles & Affinity (local + GitHub Gist synced with Discord bot)
 *   3. Reminders Engine (local + GitHub Gist synced with Discord bot, live due-time notifications)
 *   4. Autonomous Mind Loop (respects talkativeness ceiling & emergency stop)
 *   5. Unified Enable/Disable feature toggles (synced with Settings modal & Discord bot)
 */
(function () {
  'use strict';

  const LS_SETTINGS_KEY = 'makima_miyoria_settings_v1';
  const LS_PROFILES_KEY = 'makima_miyoria_profiles_v1';
  const LS_REMINDERS_KEY = 'makima_miyoria_reminders_v1';

  const DEFAULT_SETTINGS = {
    // AI Brains & Voice
    enableGeminiLive: true,
    enableAiriStandalone: true,
    enableBerasTts: true,
    enableAiriBridge: true,
    // Vision, Stage & Interactions
    enableWebcam: true,
    enableScreenShare: true,
    enableStageReactions: true,
    enableTouchInteract: true,
    // VTuber, Desktop, Discord & Sync
    enableVtuberSuite: true,
    enableDiscordPanel: true,
    enableDiscordVoiceCall: true,
    enableGistSync: true,
    enableSmartMemoryRag: true,
    enableObsOverlay: true,
    // Autonomy & Social
    enableMindLoop: false,
    mindLoopMinutes: 5,
    enableProfiles: true,
    enableReminders: true,
    enableSlashCommands: true,
    enableVcEchoGuard: true,
    // v1.2.3 QoL & Precision Features
    enableCommandPalette: true,
    enableFocusTimer: true,
    enableTranscriptDrawer: true,
    enableAmbientAudio: true,
    enableQuickPrompts: true,
    enablePushToTalk: false,
    enableAutoTodSync: true,
    enableStageSnapshot: true,
    enableHealthDiagnostics: true,
    enableTokenSaver: false,
    enablePersonaPresets: true,
    // v1.2.9 Companion Bond & Mini-Games
    enableDiscordGames: true,
    enableBondHub: true,
    enableAffinityTone: true,
    talkativenessMode: 'quiet', // 'off' | 'mention-only' | 'quiet' | 'normal' | 'lively'
    emergencyStop: false
  };

  const TALK_PROBABILITY = {
    off: 0,
    'mention-only': 0,
    quiet: 0.28,
    normal: 0.58,
    lively: 0.88
  };

  const EMOTION_COLORS = {
    neutral: { color: '#f2b866', label: 'CALM' },
    smile: { color: '#fbbf24', label: 'SMILE' },
    usume: { color: '#e05a6d', label: 'ALLURING' },
    surprise: { color: '#38bdf8', label: 'SURPRISED' },
    jito: { color: '#c084fc', label: 'STARE' },
    winkL: { color: '#fb923c', label: 'WINK' },
    winkR: { color: '#fb923c', label: 'WINK' }
  };

  const AUTONOMOUS_LINES = [
    'Just checking in… everything is quiet in Division 4.',
    'You have been quiet for a while. Are you focusing on something interesting?',
    'Don’t forget to drink some water and stretch your shoulders.',
    'Whenever you need me, just speak up. I’m listening.',
    'The office light feels nice right now… shall we chat for a minute?'
  ];

  function loadSettings() {
    try {
      const raw = JSON.parse(localStorage.getItem(LS_SETTINGS_KEY) || '{}');
      return Object.assign({}, DEFAULT_SETTINGS, raw);
    } catch {
      return Object.assign({}, DEFAULT_SETTINGS);
    }
  }

  function saveSettings(next) {
    const merged = Object.assign({}, loadSettings(), next);
    merged.mindLoopMinutes = Math.max(1, Math.min(120, Number(merged.mindLoopMinutes) || 5));
    try { localStorage.setItem(LS_SETTINGS_KEY, JSON.stringify(merged)); } catch {}
    applySettingsSideEffects(merged);
    return merged;
  }

  function loadProfiles() {
    try {
      const raw = JSON.parse(localStorage.getItem(LS_PROFILES_KEY) || '{}');
      return raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {};
    } catch {
      return {};
    }
  }

  function saveProfiles(profiles) {
    try { localStorage.setItem(LS_PROFILES_KEY, JSON.stringify(profiles || {})); } catch {}
  }

  function loadReminders() {
    try {
      const raw = JSON.parse(localStorage.getItem(LS_REMINDERS_KEY) || '[]');
      return Array.isArray(raw) ? raw : [];
    } catch {
      return [];
    }
  }

  function saveReminders(list) {
    try { localStorage.setItem(LS_REMINDERS_KEY, JSON.stringify((list || []).slice(-100))); } catch {}
  }

  function escHtml(s) {
    return String(s || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  // ---------- 1. OBS Broadcast Overlay & Gaming PiP Mode ----------
  let overlayActive = false;
  let overlayPip = 'bl';
  let overlayFramed = true;
  let currentEmotion = 'neutral';
  let typewriterTimer = 0;
  let voiceBarRaf = 0;
  const VOICE_BAR_COUNT = 14;
  const barHeights = new Float32Array(VOICE_BAR_COUNT);

  const overlayEl = document.createElement('div');
  overlayEl.id = 'obsOverlayLayer';
  overlayEl.setAttribute('aria-live', 'polite');
  overlayEl.innerHTML = `
    <div class="obs-voice-bars" id="obsVoiceBars" aria-hidden="true">
      ${Array.from({ length: VOICE_BAR_COUNT }, () => '<span class="obs-vbar"></span>').join('')}
    </div>
    <div class="obs-top-badge">
      <span class="obs-emotion-dot" id="obsEmotionDot"></span>
      <span class="obs-badge-name">MAKIMA-SAN</span>
      <span class="obs-badge-sep">·</span>
      <span class="obs-badge-state" id="obsBadgeState">LIVE</span>
      <span class="obs-badge-emotion" id="obsBadgeEmotion">CALM</span>
    </div>
    <div id="obsPreviewControls" role="toolbar" aria-label="OBS PiP Layout Controls">
      <button type="button" data-obs-pip="bl" title="Bottom-Left Gaming PiP">↙ BL</button>
      <button type="button" data-obs-pip="br" title="Bottom-Right Gaming PiP">↘ BR</button>
      <button type="button" data-obs-pip="full" title="Full-Screen Overlay">⛶ Full</button>
      <button type="button" id="obsFrameToggle" title="Toggle Framed / Cutout Transparent Background">Frame</button>
      <button type="button" id="obsCopyPipUrl" title="Copy current OBS Browser Source URL">Copy URL</button>
      <button type="button" id="obsOverlayExit" title="Exit OBS Broadcast Overlay (Esc)">✕ Exit</button>
    </div>
    <div class="obs-subtitle-wrap">
      <div class="obs-subtitle-card" id="obsSubtitleCard">
        <span id="obsSubtitleText"></span><span class="obs-caret" aria-hidden="true"></span>
      </div>
    </div>
  `;
  document.body.appendChild(overlayEl);

  const obsSubtitleText = overlayEl.querySelector('#obsSubtitleText');
  const obsSubtitleCard = overlayEl.querySelector('#obsSubtitleCard');
  const obsEmotionDot = overlayEl.querySelector('#obsEmotionDot');
  const obsBadgeState = overlayEl.querySelector('#obsBadgeState');
  const obsBadgeEmotion = overlayEl.querySelector('#obsBadgeEmotion');
  const obsVoiceBarEls = Array.from(overlayEl.querySelectorAll('.obs-vbar'));

  function setOverlayLayout(pipMode = overlayPip, framed = overlayFramed) {
    const mode = ['bl', 'br', 'full'].includes(pipMode) ? pipMode : 'bl';
    overlayPip = mode;
    overlayFramed = framed !== false;
    document.body.classList.remove('obs-pip-bl', 'obs-pip-br', 'obs-pip-full', 'obs-pip-framed', 'obs-pip-cutout');
    document.body.classList.add('obs-pip-' + mode);
    document.body.classList.add(overlayFramed ? 'obs-pip-framed' : 'obs-pip-cutout');
    overlayEl.querySelectorAll('[data-obs-pip]').forEach(btn => {
      btn.classList.toggle('active', btn.dataset.obsPip === mode);
    });
    const frameBtn = overlayEl.querySelector('#obsFrameToggle');
    if (frameBtn) {
      frameBtn.classList.toggle('active', overlayFramed);
      frameBtn.textContent = overlayFramed ? 'Framed' : 'Cutout';
    }
    try { window.dispatchEvent(new Event('resize')); } catch {}
  }

  function getCurrentOverlayUrl() {
    const u = new URL(location.href);
    u.searchParams.set('companion', '1');
    u.searchParams.set('overlay', '1');
    u.searchParams.set('pip', overlayPip);
    u.searchParams.set('frame', overlayFramed ? '1' : '0');
    return u.toString();
  }

  function setOverlayEmotion(presetName) {
    const key = EMOTION_COLORS[presetName] ? presetName : 'neutral';
    currentEmotion = key;
    const meta = EMOTION_COLORS[key];
    if (obsEmotionDot) {
      obsEmotionDot.style.background = meta.color;
      obsEmotionDot.style.boxShadow = `0 0 12px ${meta.color}`;
    }
    if (obsBadgeEmotion) obsBadgeEmotion.textContent = meta.label;
  }

  function showTypewriterSubtitle(text) {
    const clean = String(text || '').trim();
    clearInterval(typewriterTimer);
    if (!clean) {
      if (obsSubtitleCard) obsSubtitleCard.classList.remove('has-text');
      if (obsSubtitleText) obsSubtitleText.textContent = '';
      return;
    }
    if (obsSubtitleCard) obsSubtitleCard.classList.add('has-text');
    let i = 0;
    if (obsSubtitleText) obsSubtitleText.textContent = '';
    const stepMs = Math.max(14, Math.min(34, Math.round(900 / Math.max(12, clean.length))));
    typewriterTimer = setInterval(() => {
      i += 1;
      if (obsSubtitleText) obsSubtitleText.textContent = clean.slice(0, i);
      if (i >= clean.length) clearInterval(typewriterTimer);
    }, stepMs);
  }

  function tickVoiceBars() {
    if (!overlayActive) {
      voiceBarRaf = 0;
      document.body.classList.remove('obs-speaking');
      return;
    }
    const mouthEl = document.getElementById('pMouthOpen');
    const mouthVal = mouthEl ? Math.max(0, Math.min(1, parseFloat(mouthEl.value) || 0)) : 0;
    document.body.classList.toggle('obs-speaking', mouthVal > 0.05);
    const t = performance.now() * 0.006;
    for (let i = 0; i < VOICE_BAR_COUNT; i++) {
      const centerWeight = 1 - Math.abs((i - (VOICE_BAR_COUNT - 1) / 2) / ((VOICE_BAR_COUNT - 1) / 2));
      const wave = 0.55 + 0.45 * Math.sin(t * (1.2 + i * 0.17) + i * 0.9);
      const target = mouthVal > 0.03
        ? Math.min(1, 0.12 + mouthVal * (0.45 + 0.65 * centerWeight) * wave)
        : 0.08 + 0.04 * Math.sin(t * 0.5 + i * 0.6);
      barHeights[i] += (target - barHeights[i]) * 0.32;
      const el = obsVoiceBarEls[i];
      if (el) {
        const px = Math.round(6 + barHeights[i] * 34);
        el.style.width = px + 'px';
        el.style.opacity = String(0.32 + barHeights[i] * 0.68);
      }
    }
    voiceBarRaf = requestAnimationFrame(tickVoiceBars);
  }

  function setOverlayActive(active) {
    const cfg = loadSettings();
    if (active && !cfg.enableObsOverlay) {
      window.CSMStage?.say?.('OBS Broadcast Overlay is disabled in Settings. Tick it on to use it.');
      return false;
    }
    overlayActive = !!active;
    document.body.classList.toggle('obs-overlay-mode', overlayActive);
    if (overlayActive) {
      setOverlayLayout(overlayPip, overlayFramed);
      setOverlayEmotion(currentEmotion);
      const currentLine = document.getElementById('csmLine')?.textContent || '';
      if (currentLine) showTypewriterSubtitle(currentLine);
      if (!voiceBarRaf) voiceBarRaf = requestAnimationFrame(tickVoiceBars);
    } else {
      document.body.classList.remove('obs-pip-bl', 'obs-pip-br', 'obs-pip-full', 'obs-pip-framed', 'obs-pip-cutout', 'obs-speaking');
      if (voiceBarRaf) {
        cancelAnimationFrame(voiceBarRaf);
        voiceBarRaf = 0;
      }
      try { window.dispatchEvent(new Event('resize')); } catch {}
    }
    return overlayActive;
  }

  overlayEl.querySelectorAll('[data-obs-pip]').forEach(btn => {
    btn.addEventListener('click', () => setOverlayLayout(btn.dataset.obsPip, overlayFramed));
  });
  overlayEl.querySelector('#obsFrameToggle')?.addEventListener('click', () => setOverlayLayout(overlayPip, !overlayFramed));
  overlayEl.querySelector('#obsCopyPipUrl')?.addEventListener('click', (e) => {
    const btn = e.currentTarget;
    navigator.clipboard?.writeText(getCurrentOverlayUrl()).then(() => {
      const orig = btn.textContent;
      btn.textContent = 'Copied!';
      setTimeout(() => { btn.textContent = orig; }, 1200);
    }).catch(() => {});
  });
  overlayEl.querySelector('#obsOverlayExit')?.addEventListener('click', () => setOverlayActive(false));

  // Wrap CSMStage.say, setLiveStatus, and applyPreset so OBS overlay stays in sync automatically
  function hookStageBridge() {
    const st = window.CSMStage;
    if (!st || st._miyoriaHooked) return;
    st._miyoriaHooked = true;

    const origSay = st.say;
    st.say = function (text, ...rest) {
      if (overlayActive) showTypewriterSubtitle(text);
      return origSay ? origSay.call(this, text, ...rest) : undefined;
    };

    const origStatus = st.setLiveStatus;
    st.setLiveStatus = function (label, dotState) {
      if (obsBadgeState) {
        obsBadgeState.textContent = label ? String(label).toUpperCase() : 'LIVE';
      }
      return origStatus ? origStatus.call(this, label, dotState) : undefined;
    };

    const origPreset = st.applyPreset;
    st.applyPreset = function (name, ...rest) {
      setOverlayEmotion(name);
      return origPreset ? origPreset.call(this, name, ...rest) : undefined;
    };
  }

  // ---------- 2. Autonomous Mind Loop ----------
  let mindLoopTimer = 0;
  let lastAutonomousTs = 0;

  function restartMindLoop() {
    clearInterval(mindLoopTimer);
    mindLoopTimer = 0;
    const cfg = loadSettings();
    if (!cfg.enableMindLoop || cfg.emergencyStop) return;
    const intervalMs = Math.max(60000, (Number(cfg.mindLoopMinutes) || 5) * 60000);
    mindLoopTimer = setInterval(runMindLoopTick, intervalMs);
  }

  function runMindLoopTick() {
    const cfg = loadSettings();
    if (!cfg.enableMindLoop || cfg.emergencyStop) return;
    const prob = TALK_PROBABILITY[cfg.talkativenessMode] || 0;
    if (prob <= 0) return;
    if (Date.now() - lastAutonomousTs < 45000) return;
    if (Math.random() > prob) return;

    lastAutonomousTs = Date.now();
    const line = AUTONOMOUS_LINES[Math.floor(Math.random() * AUTONOMOUS_LINES.length)];
    window.CSMStage?.applyPreset?.('smile');
    window.CSMStage?.say?.(line);
  }

  // ---------- 3. Reminders Engine ----------
  let reminderTimer = 0;

  function parseDelayMs(input) {
    const s = String(input || '').trim().toLowerCase();
    const m = s.match(/^(\d+(?:\.\d+)?)\s*(s|sec|secs|second|seconds|m|min|mins|minute|minutes|h|hr|hrs|hour|hours|d|day|days)$/);
    if (m) {
      const n = parseFloat(m[1]);
      const u = m[2][0];
      if (u === 's') return Math.round(n * 1000);
      if (u === 'm') return Math.round(n * 60000);
      if (u === 'h') return Math.round(n * 3600000);
      if (u === 'd') return Math.round(n * 86400000);
    }
    const parsedDate = Date.parse(input);
    if (!Number.isNaN(parsedDate) && parsedDate > Date.now()) {
      return parsedDate - Date.now();
    }
    return 0;
  }

  function addReminder(text, delayOrIso, userName = 'Web User', userId = 'web') {
    const clean = String(text || '').trim();
    if (!clean) return null;
    const ms = typeof delayOrIso === 'number' ? delayOrIso : parseDelayMs(delayOrIso);
    const dueAt = new Date(Date.now() + (ms > 0 ? ms : 600000)).toISOString();
    const item = {
      id: 'rem_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 6),
      userId,
      userName,
      text: clean.slice(0, 240),
      dueAt,
      createdAt: new Date().toISOString(),
      done: false
    };
    const list = loadReminders();
    list.push(item);
    saveReminders(list);
    window.dispatchEvent(new CustomEvent('makima:sync-request'));
    return item;
  }

  function checkDueReminders() {
    const cfg = loadSettings();
    if (!cfg.enableReminders || cfg.emergencyStop) return;
    const list = loadReminders();
    const now = Date.now();
    let changed = false;
    for (const r of list) {
      if (!r.done && Date.parse(r.dueAt) <= now) {
        r.done = true;
        r.firedAt = new Date().toISOString();
        changed = true;
        window.CSMStage?.applyPreset?.('winkL');
        window.CSMStage?.say?.(`Reminder: ${r.text}`);
        if (typeof Notification !== 'undefined' && Notification.permission === 'granted') {
          try { new Notification('Makima-san Reminder', { body: r.text }); } catch {}
        }
      }
    }
    if (changed) {
      saveReminders(list);
      renderHubContent();
      window.dispatchEvent(new CustomEvent('makima:sync-request'));
    }
  }

  function restartReminderLoop() {
    clearInterval(reminderTimer);
    reminderTimer = 0;
    const cfg = loadSettings();
    if (!cfg.enableReminders || cfg.emergencyStop) return;
    reminderTimer = setInterval(checkDueReminders, 15000);
    checkDueReminders();
  }

  // ---------- 4. Profiles & Reminders Hub Modal ----------
  const hubModal = document.createElement('div');
  hubModal.id = 'miyoriaHubModal';
  hubModal.innerHTML = `
    <div class="gc-card miyoria-hub-card" role="dialog" aria-modal="true" aria-label="Profiles, Reminders & Autonomy">
      <div class="gc-mem-head" style="margin-bottom:10px">
        <h3 style="margin:0">📌 Profiles, Reminders &amp; Autonomy</h3>
        <button id="mhClose" type="button" class="gc-mini-x" aria-label="Close">✕</button>
      </div>
      <div class="mh-tabs">
        <button type="button" class="mh-tab active" data-tab="reminders">Reminders</button>
        <button type="button" class="mh-tab" data-tab="profiles">User Profiles &amp; Affinity</button>
      </div>
      <div id="mhBody"></div>
    </div>
  `;
  document.body.appendChild(hubModal);

  let activeHubTab = 'reminders';

  function renderHubContent() {
    const body = hubModal.querySelector('#mhBody');
    if (!body) return;
    const cfg = loadSettings();

    if (activeHubTab === 'reminders') {
      const list = loadReminders();
      const pending = list.filter(r => !r.done).sort((a, b) => Date.parse(a.dueAt) - Date.parse(b.dueAt));
      const done = list.filter(r => r.done).slice(-6).reverse();
      body.innerHTML = `
        ${!cfg.enableReminders ? '<p class="mh-disabled-note">Reminders are currently disabled in Settings.</p>' : ''}
        <form id="mhAddRemForm" class="mh-rem-form">
          <input id="mhRemText" type="text" placeholder="Remind me to…" maxlength="200" required>
          <input id="mhRemIn" type="text" placeholder="in 15m / 2h / 1d" value="15m" style="max-width:120px" required>
          <button type="submit">Add</button>
        </form>
        <div class="mh-list">
          ${pending.length ? pending.map(r => `
            <div class="mh-item">
              <div>
                <div class="mh-item-title">${escHtml(r.text)}</div>
                <div class="mh-item-sub">Due ${new Date(r.dueAt).toLocaleString()} · ${escHtml(r.userName || 'You')}</div>
              </div>
              <button type="button" class="mh-del" data-del-rem="${escHtml(r.id)}" title="Delete">✕</button>
            </div>
          `).join('') : '<p class="mh-empty">No upcoming reminders. Add one above or use <code>/remind</code> on Discord.</p>'}
          ${done.length ? `<div class="mh-sec-label">Recently Completed</div>` + done.map(r => `
            <div class="mh-item done">
              <div>
                <div class="mh-item-title">${escHtml(r.text)}</div>
                <div class="mh-item-sub">Done · ${escHtml(r.userName || 'You')}</div>
              </div>
              <button type="button" class="mh-del" data-del-rem="${escHtml(r.id)}" title="Remove">✕</button>
            </div>
          `).join('') : ''}
        </div>
      `;
      body.querySelector('#mhAddRemForm')?.addEventListener('submit', (e) => {
        e.preventDefault();
        const t = body.querySelector('#mhRemText')?.value?.trim();
        const d = body.querySelector('#mhRemIn')?.value?.trim() || '15m';
        if (!t) return;
        addReminder(t, d);
        renderHubContent();
      });
      body.querySelectorAll('[data-del-rem]').forEach(btn => {
        btn.addEventListener('click', () => {
          const id = btn.getAttribute('data-del-rem');
          saveReminders(loadReminders().filter(x => x.id !== id));
          window.dispatchEvent(new CustomEvent('makima:sync-request'));
          renderHubContent();
        });
      });
    } else {
      const profiles = loadProfiles();
      const entries = Object.entries(profiles);
      body.innerHTML = `
        ${!cfg.enableProfiles ? '<p class="mh-disabled-note">Per-User Profiles &amp; Affinity are currently disabled in Settings.</p>' : ''}
        <div class="mh-list">
          ${entries.length ? entries.map(([uid, p]) => {
            const aff = Math.max(0, Math.min(100, Number(p.affinity) || 50));
            return `
              <div class="mh-profile-card">
                <div class="mh-profile-top">
                  <strong>${escHtml(p.nickname || p.name || uid)}</strong>
                  <span class="mh-aff-badge">Affinity ${aff}/100</span>
                </div>
                <div class="mh-aff-bar"><span style="width:${aff}%"></span></div>
                <div class="mh-item-sub">Messages: ${Number(p.msgCount) || 0} · DM opt-out: ${p.optOutDM ? 'Yes' : 'No'} · Proactive opt-out: ${p.optOutProactive ? 'Yes' : 'No'}</div>
                ${Array.isArray(p.facts) && p.facts.length ? `<div class="mh-facts">${p.facts.map(f => `<span>${escHtml(f)}</span>`).join('')}</div>` : ''}
              </div>
            `;
          }).join('') : '<p class="mh-empty">No user profiles synced yet. Chat with Makima-san on Discord (with Gist sync enabled) or use <code>/me</code> to build profiles.</p>'}
        </div>
      `;
    }
  }

  function openHub(tab = 'reminders') {
    activeHubTab = tab;
    hubModal.querySelectorAll('.mh-tab').forEach(b => b.classList.toggle('active', b.dataset.tab === activeHubTab));
    renderHubContent();
    hubModal.classList.add('open');
  }

  hubModal.querySelector('#mhClose')?.addEventListener('click', () => hubModal.classList.remove('open'));
  hubModal.addEventListener('click', (e) => { if (e.target === hubModal) hubModal.classList.remove('open'); });
  hubModal.querySelectorAll('.mh-tab').forEach(btn => {
    btn.addEventListener('click', () => {
      activeHubTab = btn.dataset.tab || 'reminders';
      hubModal.querySelectorAll('.mh-tab').forEach(b => b.classList.toggle('active', b === btn));
      renderHubContent();
    });
  });

  // ---------- 5. Sync & Lifecycle ----------
  function setVisible(id, visible) {
    const el = document.getElementById(id);
    if (el) el.style.display = visible ? '' : 'none';
  }

  function applySettingsSideEffects(cfg) {
    if (!cfg.enableObsOverlay && overlayActive) setOverlayActive(false);
    if (!cfg.enableAiriBridge && window.AiriBridge?.isConnected?.()) {
      try { window.AiriBridge.disconnect?.(); } catch {}
    }
    restartMindLoop();
    restartReminderLoop();

    // AI Brains & Voice
    setVisible('gcCallBtn', cfg.enableGeminiLive);
    setVisible('gcChatToggle', cfg.enableGeminiLive || cfg.enableAiriStandalone);
    setVisible('airiBtn', cfg.enableAiriStandalone);
    setVisible('airiVoiceBtn', cfg.enableAiriStandalone);
    setVisible('asOpenWsBridge', cfg.enableAiriBridge);

    // Vision, Stage & Interactions
    setVisible('gcCamBtn', cfg.enableWebcam);
    setVisible('gcScreenBtn', cfg.enableScreenShare);
    setVisible('csmMotionsBtn', cfg.enableStageReactions);
    setVisible('csmExprBtn', cfg.enableStageReactions);
    setVisible('csmMomentsBtn', cfg.enableStageReactions);
    setVisible('csmOutfitsBtn', cfg.enableStageReactions);
    document.body.classList.toggle('makima-touch-disabled', !cfg.enableTouchInteract);

    // VTuber, Discord & Broadcast
    setVisible('vtSuiteBtn', cfg.enableVtuberSuite);
    setVisible('gcDiscordBtn', cfg.enableDiscordPanel);
    setVisible('obsOverlayBtn', cfg.enableObsOverlay);
    setVisible('miyoriaHubBtn', cfg.enableProfiles || cfg.enableReminders);
    try {
      window.dispatchEvent(new CustomEvent('makima:qol-settings', { detail: cfg }));
    } catch {}
  }

  function mergeRemoteState(data) {
    if (!data || typeof data !== 'object') return;
    if (data.profiles && typeof data.profiles === 'object' && !Array.isArray(data.profiles)) {
      const local = loadProfiles();
      const merged = Object.assign({}, local);
      for (const [uid, rp] of Object.entries(data.profiles)) {
        if (!rp || typeof rp !== 'object') continue;
        const lp = merged[uid] || {};
        merged[uid] = Object.assign({}, lp, rp, {
          affinity: Math.max(0, Math.min(100, Number(rp.affinity ?? lp.affinity) || 50)),
          gamesPlayed: Math.max(Number(lp.gamesPlayed) || 0, Number(rp.gamesPlayed) || 0),
          gamesWon: Math.max(Number(lp.gamesWon) || 0, Number(rp.gamesWon) || 0),
          giftsGiven: Math.max(Number(lp.giftsGiven) || 0, Number(rp.giftsGiven) || 0),
          streak: Math.max(Number(lp.streak) || 0, Number(rp.streak) || 0),
          facts: Array.from(new Set([...(lp.facts || []), ...(rp.facts || [])])).slice(-20)
        });
      }
      saveProfiles(merged);
    }
    if (Array.isArray(data.reminders)) {
      const byId = new Map();
      for (const r of loadReminders()) if (r && r.id) byId.set(r.id, r);
      for (const r of data.reminders) {
        if (!r || !r.id) continue;
        const prev = byId.get(r.id);
        byId.set(r.id, prev && prev.done ? prev : r);
      }
      saveReminders(Array.from(byId.values()).slice(-100));
    }
    if (data.miyoriaSettings && typeof data.miyoriaSettings === 'object') {
      // Only pull emergencyStop / talkativeness updates if remote timestamp is newer
      const local = loadSettings();
      if (data.miyoriaSettings.updatedAt && (!local.updatedAt || data.miyoriaSettings.updatedAt > local.updatedAt)) {
        saveSettings(data.miyoriaSettings);
      }
    }
  }

  function upsertProfile(uid, patch) {
    if (!uid || !patch || typeof patch !== 'object') return null;
    const profiles = loadProfiles();
    const prev = profiles[uid] || {};
    profiles[uid] = Object.assign({}, prev, patch, {
      lastSeen: new Date().toISOString()
    });
    saveProfiles(profiles);
    return profiles[uid];
  }

  function exportSyncState() {
    return {
      profiles: loadProfiles(),
      reminders: loadReminders(),
      miyoriaSettings: loadSettings()
    };
  }

  // Wire More menu buttons & URL ?overlay=1
  document.getElementById('obsOverlayBtn')?.addEventListener('click', () => {
    setOverlayActive(!overlayActive);
  });
  document.getElementById('miyoriaHubBtn')?.addEventListener('click', () => {
    openHub('reminders');
  });

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && overlayActive) setOverlayActive(false);
  });

  hookStageBridge();
  const initialCfg = loadSettings();
  applySettingsSideEffects(initialCfg);

  const params = new URLSearchParams(location.search);
  const pipParam = (params.get('pip') || 'bl').toLowerCase();
  const frameParam = params.get('frame');
  overlayPip = ['bl', 'br', 'full'].includes(pipParam) ? pipParam : 'bl';
  overlayFramed = frameParam !== '0';
  if (params.get('overlay') === '1' && initialCfg.enableObsOverlay) {
    setOverlayActive(true);
  }

  window.MiyoriaFeatures = {
    DEFAULT_SETTINGS,
    getSettings: loadSettings,
    saveSettings: (next) => saveSettings(Object.assign({}, next, { updatedAt: new Date().toISOString() })),
    toggleOverlay: (force) => setOverlayActive(typeof force === 'boolean' ? force : !overlayActive),
    setOverlayLayout,
    isOverlayActive: () => overlayActive,
    openHub,
    addReminder,
    getReminders: loadReminders,
    getProfiles: loadProfiles,
    upsertProfile,
    mergeRemoteState,
    exportSyncState
  };
})();
