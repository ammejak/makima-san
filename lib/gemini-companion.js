/* Makima Gemini Live Companion — Language lock + Persistent Memory + Backup Export/Import */
(function () {
  'use strict';

  const LS_CFG_KEY = 'makima_gc_cfg_v3';
  const LS_MEM_KEY = 'makima_gc_memory_v1';
  const MAX_STORED_TURNS = 200;
  const INJECT_RECENT_TURNS = 24;

  const MODELS = [
    { id: 'models/gemini-2.5-flash-native-audio-preview-12-2025', label: 'Gemini 2.5 Flash Native Audio (Recommended)' },
    { id: 'models/gemini-3.8-live', label: 'Gemini 3.8 Live' },
    { id: 'models/gemini-2.0-flash-live-001', label: 'Gemini 2.0 Flash Live (Fallback)' }
  ];
  const LANGUAGES = [
    { id: 'English', label: 'English (Locked)' },
    { id: 'Malay', label: 'Bahasa Melayu' },
    { id: 'Japanese', label: 'Japanese (日本語)' },
    { id: 'Chinese', label: 'Chinese (中文)' },
    { id: 'Auto', label: 'Auto-detect' }
  ];
  const DEFAULT_CFG = {
    apiKey: '',
    model: MODELS[0].id,
    language: 'English',
    voice: 'Aoede',
    persona: 'You are Makima, a calm, warm, playful anime companion. Keep replies short, natural, and conversational (1-2 sentences) so voice chat feels snappy.',
    pinnedNotes: ''
  };

  function loadCfg() {
    try {
      const prev = JSON.parse(
        localStorage.getItem(LS_CFG_KEY) ||
        localStorage.getItem('makima_gc_cfg_v2') ||
        localStorage.getItem('makima_gc_cfg_v1') || '{}'
      );
      return Object.assign({}, DEFAULT_CFG, prev, {
        model: MODELS.some(m => m.id === prev.model) ? prev.model : DEFAULT_CFG.model,
        language: LANGUAGES.some(l => l.id === prev.language) ? prev.language : DEFAULT_CFG.language
      });
    } catch {
      return Object.assign({}, DEFAULT_CFG);
    }
  }
  function saveCfg(c) { localStorage.setItem(LS_CFG_KEY, JSON.stringify(c)); }

  function loadMemory() {
    try {
      const arr = JSON.parse(localStorage.getItem(LS_MEM_KEY) || '[]');
      return Array.isArray(arr) ? arr : [];
    } catch { return []; }
  }
  function saveMemory(arr) {
    const trimmed = arr.slice(-MAX_STORED_TURNS);
    localStorage.setItem(LS_MEM_KEY, JSON.stringify(trimmed));
    updateMemoryCount();
  }
  function appendMemory(role, text) {
    const clean = String(text || '').trim();
    if (!clean) return;
    const mem = loadMemory();
    mem.push({ role, text: clean, ts: new Date().toISOString() });
    saveMemory(mem);
  }

  function buildSystemInstruction(c) {
    const parts = [];
    if (c.language && c.language !== 'Auto') {
      parts.push(
        `CRITICAL LANGUAGE RULE: You MUST speak and respond ONLY in ${c.language}. ` +
        `Never switch to Spanish or any other language due to background noise or accent, unless the user explicitly asks you to.`
      );
    }
    parts.push(c.persona || DEFAULT_CFG.persona);
    if (c.pinnedNotes && c.pinnedNotes.trim()) {
      parts.push(`Important facts to remember about the user:\n${c.pinnedNotes.trim()}`);
    }
    const mem = loadMemory();
    if (mem.length > 0) {
      const recent = mem.slice(-INJECT_RECENT_TURNS)
        .map(m => `${m.role === 'user' ? 'User' : 'Makima'}: ${m.text}`)
        .join('\n');
      parts.push(
        `Previous conversation memory (use naturally for continuity without repeating it verbatim):\n${recent}`
      );
    }
    return parts.join('\n\n');
  }

  let cfg = loadCfg();
  let ws = null;
  let setupReady = false;
  let audioCtx = null;
  let micStream = null;
  let micSource = null;
  let micProc = null;
  let silentGain = null;
  let analyser = null;
  let nextPlayTime = 0;
  let activeSources = [];
  let lipRaf = 0;
  let speaking = false;
  let muted = false;
  let currentOutText = '';
  let currentInText = '';

  // Top bar
  const topBar = document.createElement('div');
  topBar.id = 'gcTopBar';
  topBar.innerHTML = `
    <div id="gcBrand"><span id="gcDot"></span><span id="gcStatusText">Makima · Ready</span></div>
    <div class="gc-top-actions">
      <button id="gcModeBtn" class="gc-pill-btn" type="button" title="Toggle full-screen companion vs. studio editor">Full</button>
      <button id="gcSettingsBtn" class="gc-pill-btn" type="button" title="API Key, Language, Voice & Memory">⚙ Settings</button>
    </div>
  `;
  document.body.appendChild(topBar);

  // Bottom dock wrapper
  const dockWrap = document.createElement('div');
  dockWrap.id = 'gcDockWrap';
  dockWrap.innerHTML = `
    <div id="gcSubtitle"></div>
    <div id="gcExprBar">
      <button class="gc-expr" data-expr="neutral" type="button">Neutral</button>
      <button class="gc-expr" data-expr="smile" type="button">Smile</button>
      <button class="gc-expr" data-expr="surprise" type="button">Surprise</button>
      <button class="gc-expr" data-expr="winkL" type="button">Wink</button>
    </div>
    <form id="gcTextRow" autocomplete="off">
      <input id="gcTextInput" type="text" placeholder="Type a message to Makima…">
      <button id="gcSendBtn" type="submit">Send</button>
    </form>
    <div id="gcBar">
      <button id="gcMuteBtn" class="gc-icon-btn" type="button" title="Mute / Unmute mic">🎙</button>
      <button id="gcCallBtn" type="button">Talk</button>
      <button id="gcChatToggle" class="gc-icon-btn" type="button" title="Type a message">💬</button>
    </div>
  `;
  document.body.appendChild(dockWrap);

  // Settings & Memory modal
  const modal = document.createElement('div');
  modal.id = 'gcModal';
  modal.innerHTML = `
    <div id="gcCard">
      <h3>Makima · Gemini Live</h3>
      <p class="sub">API key from <a href="https://aistudio.google.com/apikey" target="_blank" rel="noopener">aistudio.google.com/apikey</a> (saved only on this device).</p>
      <label for="gcKey">Gemini API Key</label>
      <input id="gcKey" type="password" placeholder="AIza..." autocomplete="off">
      <div class="gc-grid-2">
        <div>
          <label for="gcLang">Language</label>
          <select id="gcLang">${LANGUAGES.map(l => `<option value="${l.id}">${l.label}</option>`).join('')}</select>
        </div>
        <div>
          <label for="gcVoice">Voice</label>
          <select id="gcVoice">
            <option value="Aoede">Aoede (Warm)</option>
            <option value="Kore">Kore (Soft)</option>
            <option value="Puck">Puck (Playful)</option>
            <option value="Charon">Charon (Deep)</option>
            <option value="Fenrir">Fenrir (Bold)</option>
          </select>
        </div>
      </div>
      <label for="gcModel">Live Model</label>
      <select id="gcModel">${MODELS.map(m => `<option value="${m.id}">${m.label}</option>`).join('')}</select>
      <label for="gcPersona">Personality Prompt</label>
      <textarea id="gcPersona"></textarea>
      <label for="gcNotes">Pinned Memory (facts Makima should always remember)</label>
      <textarea id="gcNotes" placeholder="e.g. My name is Amjad, I live in Malaysia, I love anime…"></textarea>
      <div class="gc-mem-box">
        <div class="gc-mem-head">
          <span>Conversation Memory</span>
          <span id="gcMemCount">0 messages</span>
        </div>
        <div class="gc-mem-btns">
          <button id="gcExportMem" type="button">Export Backup</button>
          <button id="gcImportMem" type="button">Import Backup</button>
          <button id="gcClearMem" type="button" class="danger">Clear</button>
        </div>
        <input id="gcImportFile" type="file" accept=".json,application/json" hidden>
      </div>
      <div class="gc-actions">
        <button id="gcClose" type="button">Cancel</button>
        <button id="gcSave" type="button">Save</button>
      </div>
    </div>
  `;
  document.body.appendChild(modal);

  const dotEl = document.getElementById('gcDot');
  const statusEl = document.getElementById('gcStatusText');
  const subEl = document.getElementById('gcSubtitle');
  const callBtn = document.getElementById('gcCallBtn');
  const muteBtn = document.getElementById('gcMuteBtn');
  const chatToggle = document.getElementById('gcChatToggle');
  const textRow = document.getElementById('gcTextRow');
  const textInput = document.getElementById('gcTextInput');
  const modeBtn = document.getElementById('gcModeBtn');
  const settingsBtn = document.getElementById('gcSettingsBtn');
  const keyInput = document.getElementById('gcKey');
  const langSel = document.getElementById('gcLang');
  const modelSel = document.getElementById('gcModel');
  const voiceSel = document.getElementById('gcVoice');
  const personaInput = document.getElementById('gcPersona');
  const notesInput = document.getElementById('gcNotes');
  const memCountEl = document.getElementById('gcMemCount');
  const importFileEl = document.getElementById('gcImportFile');

  function updateMemoryCount() {
    const n = loadMemory().length;
    if (memCountEl) memCountEl.textContent = `${n} message${n === 1 ? '' : 's'} saved`;
  }
  updateMemoryCount();

  if (!location.search.includes('edit=1')) {
    document.body.classList.add('gc-clean');
    modeBtn.textContent = 'Studio';
  }

  function setStatus(txt, state = '') {
    statusEl.textContent = 'Makima · ' + txt;
    dotEl.className = state;
    document.body.classList.toggle('gc-speaking', state === 'speaking');
  }

  function showSubtitle(txt, isError = false) {
    if (!txt) { subEl.className = ''; subEl.textContent = ''; return; }
    subEl.textContent = txt;
    subEl.className = isError ? 'show error' : 'show';
  }

  function setMouth(val) {
    const el = document.getElementById('pMouthOpen');
    if (!el) return;
    el.value = Math.max(0, Math.min(1, val)).toFixed(2);
    el.dispatchEvent(new Event('input', { bubbles: true }));
  }

  function ensureAutoMotion() {
    const talk = document.getElementById('tgTalk');
    if (talk && talk.classList.contains('on')) talk.click();
    ['tgIdle', 'tgBlink', 'tgPhys'].forEach(id => {
      const b = document.getElementById(id);
      if (b && !b.classList.contains('on')) b.click();
    });
  }

  function downsampleTo16kB64(float32, inRate) {
    const ratio = inRate / 16000;
    const outLen = Math.floor(float32.length / ratio);
    const int16 = new Int16Array(outLen);
    for (let i = 0; i < outLen; i++) {
      const pos = i * ratio;
      const idx = Math.floor(pos);
      const frac = pos - idx;
      const s0 = float32[idx] || 0;
      const s1 = float32[Math.min(idx + 1, float32.length - 1)] || 0;
      const s = Math.max(-1, Math.min(1, s0 + (s1 - s0) * frac));
      int16[i] = s < 0 ? s * 0x8000 : s * 0x7FFF;
    }
    const bytes = new Uint8Array(int16.buffer);
    let bin = '';
    const chunk = 0x8000;
    for (let i = 0; i < bytes.length; i += chunk) {
      bin += String.fromCharCode.apply(null, bytes.subarray(i, i + chunk));
    }
    return btoa(bin);
  }

  function stopQueuedAudio() {
    for (const s of activeSources) { try { s.stop(); } catch {} }
    activeSources = [];
    if (audioCtx) nextPlayTime = audioCtx.currentTime;
    speaking = false;
  }

  function playPcm24k(b64) {
    if (!audioCtx || !analyser) return;
    const bin = atob(b64);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    const int16 = new Int16Array(bytes.buffer);
    const float32 = new Float32Array(int16.length);
    for (let i = 0; i < int16.length; i++) float32[i] = int16[i] / 32768;

    const buf = audioCtx.createBuffer(1, float32.length, 24000);
    buf.getChannelData(0).set(float32);
    const src = audioCtx.createBufferSource();
    src.buffer = buf;
    src.connect(analyser);
    src.onended = () => { activeSources = activeSources.filter(x => x !== src); };

    const now = audioCtx.currentTime;
    if (nextPlayTime < now) nextPlayTime = now + 0.04;
    src.start(nextPlayTime);
    activeSources.push(src);
    nextPlayTime += buf.duration;
    speaking = true;
    setStatus('Speaking', 'speaking');
  }

  function startLipLoop() {
    const data = new Uint8Array(analyser.fftSize);
    const loop = () => {
      if (!analyser) return;
      analyser.getByteTimeDomainData(data);
      let sum = 0;
      for (let i = 0; i < data.length; i++) {
        const d = (data[i] - 128) / 128;
        sum += d * d;
      }
      const rms = Math.sqrt(sum / data.length);
      const mouth = Math.min(1, Math.max(0, (rms - 0.012) * 7.0));
      setMouth(mouth);
      if (speaking && audioCtx && audioCtx.currentTime > nextPlayTime + 0.18) {
        speaking = false;
        if (ws && ws.readyState === WebSocket.OPEN && setupReady) setStatus('Listening', 'live');
      }
      lipRaf = requestAnimationFrame(loop);
    };
    lipRaf = requestAnimationFrame(loop);
  }

  function attachMicPipeline() {
    if (!audioCtx || !micStream) return;
    micSource = audioCtx.createMediaStreamSource(micStream);
    micProc = audioCtx.createScriptProcessor(4096, 1, 1);
    silentGain = audioCtx.createGain();
    silentGain.gain.value = 0;

    micProc.onaudioprocess = (e) => {
      if (!ws || ws.readyState !== WebSocket.OPEN || !setupReady || muted) {
        callBtn.style.setProperty('--mic-ring', '0');
        return;
      }
      const input = e.inputBuffer.getChannelData(0);
      let sum = 0;
      for (let i = 0; i < input.length; i += 8) sum += input[i] * input[i];
      const rms = Math.sqrt(sum / (input.length / 8));
      callBtn.style.setProperty('--mic-ring', String(Math.min(1, rms * 10)));

      const b64 = downsampleTo16kB64(input, audioCtx.sampleRate);
      ws.send(JSON.stringify({
        realtimeInput: {
          audio: { data: b64, mimeType: 'audio/pcm;rate=16000' }
        }
      }));
    };
    micSource.connect(micProc);
    micProc.connect(silentGain);
    silentGain.connect(audioCtx.destination);
  }

  function flushTranscripts() {
    if (currentInText.trim()) {
      appendMemory('user', currentInText);
      currentInText = '';
    }
    if (currentOutText.trim()) {
      appendMemory('model', currentOutText);
      currentOutText = '';
    }
  }

  async function startCall() {
    cfg = loadCfg();
    if (!cfg.apiKey) {
      openSettings();
      showSubtitle('Add your Gemini API key in Settings first.', true);
      return;
    }
    try {
      ensureAutoMotion();
      showSubtitle('');
      setStatus('Connecting…');
      setupReady = false;
      currentOutText = '';
      currentInText = '';

      audioCtx = new (window.AudioContext || window.webkitAudioContext)();
      await audioCtx.resume();

      analyser = audioCtx.createAnalyser();
      analyser.fftSize = 256;
      analyser.connect(audioCtx.destination);
      nextPlayTime = audioCtx.currentTime;
      startLipLoop();

      micStream = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true, channelCount: 1 }
      });

      const url = 'wss://generativelanguage.googleapis.com/ws/google.ai.generativelanguage.v1beta.GenerativeService.BidiGenerateContent?key=' + encodeURIComponent(cfg.apiKey);
      ws = new WebSocket(url);

      ws.onopen = () => {
        setStatus('Configuring…');
        ws.send(JSON.stringify({
          setup: {
            model: cfg.model,
            generationConfig: {
              responseModalities: ['AUDIO'],
              speechConfig: {
                voiceConfig: { prebuiltVoiceConfig: { voiceName: cfg.voice } }
              }
            },
            inputAudioTranscription: {},
            outputAudioTranscription: {},
            systemInstruction: { parts: [{ text: buildSystemInstruction(cfg) }] }
          }
        }));
      };

      ws.onmessage = async (ev) => {
        try {
          const text = typeof ev.data === 'string' ? ev.data : await ev.data.text();
          const msg = JSON.parse(text);

          if (msg.setupComplete) {
            setupReady = true;
            attachMicPipeline();
            callBtn.textContent = 'End';
            callBtn.classList.add('live');
            setStatus('Listening', 'live');
            const memLen = loadMemory().length;
            showSubtitle(memLen > 0
              ? `Connected (${cfg.language}) · Loaded ${memLen} remembered messages.`
              : `Connected (${cfg.language}) · Speak or type to talk to Makima.`
            );
            setTimeout(() => { if (!speaking && !currentOutText) showSubtitle(''); }, 3200);
            return;
          }

          if (msg.serverContent?.interrupted) {
            stopQueuedAudio();
            flushTranscripts();
            setStatus('Listening', 'live');
            return;
          }

          const inTx = msg.serverContent?.inputTranscription?.text;
          if (inTx) {
            currentInText += inTx;
          }

          const outTx = msg.serverContent?.outputTranscription?.text;
          if (outTx) {
            // User finished speaking when model starts responding -> commit user turn first
            if (currentInText.trim()) {
              appendMemory('user', currentInText);
              currentInText = '';
            }
            currentOutText += outTx;
            showSubtitle(currentOutText.trim());
          }

          if (msg.serverContent?.turnComplete) {
            flushTranscripts();
          }

          const parts = msg.serverContent?.modelTurn?.parts || [];
          for (const p of parts) {
            if (p.inlineData && p.inlineData.data && String(p.inlineData.mimeType || '').startsWith('audio/')) {
              playPcm24k(p.inlineData.data);
            }
          }
        } catch (err) {
          console.warn('Gemini Live msg error:', err);
        }
      };

      ws.onerror = () => {
        setStatus('Connection error', 'error');
        showSubtitle('WebSocket error — check your API key or try another Live Model in ⚙ Settings.', true);
      };

      ws.onclose = (ev) => {
        flushTranscripts();
        const hadReason = ev && ev.code && ev.code !== 1000 && ev.code !== 1005;
        stopCall(false);
        if (hadReason) {
          setStatus('Disconnected', 'error');
          showSubtitle(`Disconnected (${ev.code}${ev.reason ? ': ' + ev.reason : ''}). Try switching Live Model in ⚙ Settings.`, true);
        }
      };
    } catch (err) {
      console.error(err);
      stopCall(false);
      setStatus('Mic error', 'error');
      showSubtitle('Could not access microphone: ' + (err.message || err), true);
    }
  }

  function stopCall(clearSub = true) {
    flushTranscripts();
    setupReady = false;
    if (lipRaf) { cancelAnimationFrame(lipRaf); lipRaf = 0; }
    stopQueuedAudio();
    setMouth(0);
    if (micProc) { try { micProc.disconnect(); } catch {} micProc = null; }
    if (silentGain) { try { silentGain.disconnect(); } catch {} silentGain = null; }
    if (micSource) { try { micSource.disconnect(); } catch {} micSource = null; }
    if (micStream) { micStream.getTracks().forEach(t => t.stop()); micStream = null; }
    if (ws) { try { ws.onclose = null; ws.close(); } catch {} ws = null; }
    if (audioCtx) { try { audioCtx.close(); } catch {} audioCtx = null; }
    analyser = null;
    callBtn.style.setProperty('--mic-ring', '0');
    callBtn.textContent = 'Talk';
    callBtn.classList.remove('live');
    setStatus('Ready');
    if (clearSub) showSubtitle('');
  }

  function openSettings() {
    cfg = loadCfg();
    keyInput.value = cfg.apiKey;
    langSel.value = cfg.language;
    modelSel.value = cfg.model;
    voiceSel.value = cfg.voice;
    personaInput.value = cfg.persona;
    notesInput.value = cfg.pinnedNotes || '';
    updateMemoryCount();
    modal.classList.add('open');
  }

  // Export & Import Memory Backup (excludes API key for safety)
  document.getElementById('gcExportMem').addEventListener('click', () => {
    const c = loadCfg();
    const payload = {
      version: 1,
      exportedAt: new Date().toISOString(),
      settings: {
        language: c.language,
        voice: c.voice,
        model: c.model,
        persona: c.persona,
        pinnedNotes: c.pinnedNotes || ''
      },
      memory: loadMemory()
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `makima-memory-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1500);
    showSubtitle(`Exported ${payload.memory.length} messages to backup JSON.`);
  });

  document.getElementById('gcImportMem').addEventListener('click', () => importFileEl.click());
  importFileEl.addEventListener('change', async () => {
    const file = importFileEl.files && importFileEl.files[0];
    if (!file) return;
    try {
      const data = JSON.parse(await file.text());
      if (Array.isArray(data.memory)) saveMemory(data.memory);
      if (data.settings && typeof data.settings === 'object') {
        const cur = loadCfg();
        cfg = Object.assign({}, cur, {
          language: data.settings.language || cur.language,
          voice: data.settings.voice || cur.voice,
          model: data.settings.model || cur.model,
          persona: data.settings.persona || cur.persona,
          pinnedNotes: data.settings.pinnedNotes ?? cur.pinnedNotes
        });
        saveCfg(cfg);
        langSel.value = cfg.language;
        voiceSel.value = cfg.voice;
        modelSel.value = cfg.model;
        personaInput.value = cfg.persona;
        notesInput.value = cfg.pinnedNotes || '';
      }
      updateMemoryCount();
      showSubtitle(`Restored ${loadMemory().length} remembered messages from backup.`);
    } catch (err) {
      showSubtitle('Invalid backup JSON file: ' + err.message, true);
    }
    importFileEl.value = '';
  });

  document.getElementById('gcClearMem').addEventListener('click', () => {
    if (!confirm('Clear all saved Makima conversation memory on this device?')) return;
    saveMemory([]);
    showSubtitle('Conversation memory cleared.');
  });

  callBtn.addEventListener('click', () => (ws ? stopCall(true) : startCall()));

  muteBtn.addEventListener('click', () => {
    muted = !muted;
    muteBtn.textContent = muted ? '🔇' : '🎙';
    muteBtn.classList.toggle('active', muted);
    if (ws && setupReady) setStatus(muted ? 'Muted' : 'Listening', muted ? '' : 'live');
  });

  chatToggle.addEventListener('click', () => {
    const open = textRow.classList.toggle('open');
    chatToggle.classList.toggle('active', open);
    if (open) textInput.focus();
  });

  textRow.addEventListener('submit', async (e) => {
    e.preventDefault();
    const txt = textInput.value.trim();
    if (!txt) return;
    if (!ws || !setupReady) {
      await startCall();
      for (let i = 0; i < 30 && !setupReady; i++) await new Promise(r => setTimeout(r, 150));
    }
    if (ws && ws.readyState === WebSocket.OPEN && setupReady) {
      currentOutText = '';
      appendMemory('user', txt);
      ws.send(JSON.stringify({ realtimeInput: { text: txt } }));
      textInput.value = '';
      setStatus('Thinking…', 'live');
    }
  });

  dockWrap.querySelectorAll('.gc-expr').forEach(btn => {
    btn.addEventListener('click', () => {
      const preset = btn.dataset.expr;
      const nativeBtn = document.querySelector(`button[data-preset="${preset}"]`);
      if (nativeBtn) nativeBtn.click();
      dockWrap.querySelectorAll('.gc-expr').forEach(b => b.classList.toggle('active', b === btn));
    });
  });

  modeBtn.addEventListener('click', () => {
    const clean = document.body.classList.toggle('gc-clean');
    modeBtn.textContent = clean ? 'Studio' : 'Full';
  });

  settingsBtn.addEventListener('click', openSettings);
  document.getElementById('gcClose').addEventListener('click', () => modal.classList.remove('open'));
  document.getElementById('gcSave').addEventListener('click', () => {
    cfg = {
      apiKey: keyInput.value.trim(),
      language: langSel.value || 'English',
      model: modelSel.value || DEFAULT_CFG.model,
      voice: voiceSel.value,
      persona: personaInput.value.trim() || DEFAULT_CFG.persona,
      pinnedNotes: notesInput.value.trim()
    };
    saveCfg(cfg);
    modal.classList.remove('open');
    setStatus(cfg.apiKey ? 'Saved' : 'Ready');
    showSubtitle(ws ? 'Settings saved — tap End & Talk to apply to the live session.' : '');
  });
})();
