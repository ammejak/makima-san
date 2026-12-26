/* Makima Gemini Live Companion — Fixed Gemini Live WebSocket protocol + sleek UI (iOS & Desktop) */
(function () {
  'use strict';

  const LS_KEY = 'makima_gc_cfg_v2';
  const MODELS = [
    { id: 'models/gemini-2.5-flash-native-audio-preview-12-2025', label: 'Gemini 2.5 Flash Native Audio (Recommended)' },
    { id: 'models/gemini-3.8-live', label: 'Gemini 3.8 Live' },
    { id: 'models/gemini-2.0-flash-live-001', label: 'Gemini 2.0 Flash Live (Fallback)' }
  ];
  const DEFAULT_CFG = {
    apiKey: '',
    model: MODELS[0].id,
    voice: 'Aoede',
    persona: 'You are Makima, a calm, warm, playful anime companion. Keep replies short, natural, and conversational (1-2 sentences) so voice chat feels snappy.'
  };

  function loadCfg() {
    try {
      const prev = JSON.parse(localStorage.getItem(LS_KEY) || localStorage.getItem('makima_gc_cfg_v1') || '{}');
      return Object.assign({}, DEFAULT_CFG, prev, {
        model: MODELS.some(m => m.id === prev.model) ? prev.model : DEFAULT_CFG.model
      });
    } catch {
      return Object.assign({}, DEFAULT_CFG);
    }
  }
  function saveCfg(cfg) { localStorage.setItem(LS_KEY, JSON.stringify(cfg)); }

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
  let subtitleText = '';

  // Top bar
  const topBar = document.createElement('div');
  topBar.id = 'gcTopBar';
  topBar.innerHTML = `
    <div id="gcBrand"><span id="gcDot"></span><span id="gcStatusText">Makima · Ready</span></div>
    <div class="gc-top-actions">
      <button id="gcModeBtn" class="gc-pill-btn" type="button" title="Toggle full-screen companion vs. studio editor">Full</button>
      <button id="gcSettingsBtn" class="gc-pill-btn" type="button" title="Gemini API Key, Model & Voice">⚙ Settings</button>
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

  // Settings modal
  const modal = document.createElement('div');
  modal.id = 'gcModal';
  modal.innerHTML = `
    <div id="gcCard">
      <h3>Makima · Gemini Live</h3>
      <p class="sub">Paste your free Gemini API key from <a href="https://aistudio.google.com/apikey" target="_blank" rel="noopener">aistudio.google.com/apikey</a>. Saved only on this device.</p>
      <label for="gcKey">Gemini API Key</label>
      <input id="gcKey" type="password" placeholder="AIza..." autocomplete="off">
      <label for="gcModel">Live Model</label>
      <select id="gcModel">${MODELS.map(m => `<option value="${m.id}">${m.label}</option>`).join('')}</select>
      <label for="gcVoice">Voice</label>
      <select id="gcVoice">
        <option value="Aoede">Aoede (Warm)</option>
        <option value="Kore">Kore (Soft)</option>
        <option value="Puck">Puck (Playful)</option>
        <option value="Charon">Charon (Deep)</option>
        <option value="Fenrir">Fenrir (Bold)</option>
      </select>
      <label for="gcPersona">Personality Prompt</label>
      <textarea id="gcPersona"></textarea>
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
  const modelSel = document.getElementById('gcModel');
  const voiceSel = document.getElementById('gcVoice');
  const personaInput = document.getElementById('gcPersona');

  // Default to clean full-screen companion view unless ?edit=1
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

  // Linear-interpolation downsampler from mic sampleRate -> 16kHz Int16 PCM base64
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
    silentGain.gain.value = 0; // Prevents mic echo while keeping ScriptProcessor alive on iOS Safari

    micProc.onaudioprocess = (e) => {
      if (!ws || ws.readyState !== WebSocket.OPEN || !setupReady || muted) {
        callBtn.style.setProperty('--mic-ring', '0');
        return;
      }
      const input = e.inputBuffer.getChannelData(0);
      // Visual mic ring feedback
      let sum = 0;
      for (let i = 0; i < input.length; i += 8) sum += input[i] * input[i];
      const rms = Math.sqrt(sum / (input.length / 8));
      callBtn.style.setProperty('--mic-ring', String(Math.min(1, rms * 10)));

      const b64 = downsampleTo16kB64(input, audioCtx.sampleRate);
      // Official Gemini Live API v1beta realtimeInput.audio format!
      ws.send(JSON.stringify({
        realtimeInput: {
          audio: {
            data: b64,
            mimeType: 'audio/pcm;rate=16000'
          }
        }
      }));
    };
    micSource.connect(micProc);
    micProc.connect(silentGain);
    silentGain.connect(audioCtx.destination);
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
      subtitleText = '';

      // Create & resume AudioContext inside click gesture for iOS Safari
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
            outputAudioTranscription: {},
            systemInstruction: { parts: [{ text: cfg.persona }] }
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
            showSubtitle('Connected — speak or type to talk to Makima.');
            setTimeout(() => { if (!speaking && subtitleText === '') showSubtitle(''); }, 3200);
            return;
          }

          if (msg.serverContent?.interrupted) {
            stopQueuedAudio();
            subtitleText = '';
            setStatus('Listening', 'live');
            return;
          }

          const outTx = msg.serverContent?.outputTranscription?.text;
          if (outTx) {
            subtitleText += outTx;
            showSubtitle(subtitleText.trim());
          }
          if (msg.serverContent?.turnComplete) {
            subtitleText = '';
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
    modelSel.value = cfg.model;
    voiceSel.value = cfg.voice;
    personaInput.value = cfg.persona;
    modal.classList.add('open');
  }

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
      // Wait briefly for setupComplete if user typed before pressing Talk
      for (let i = 0; i < 30 && !setupReady; i++) await new Promise(r => setTimeout(r, 150));
    }
    if (ws && ws.readyState === WebSocket.OPEN && setupReady) {
      subtitleText = '';
      ws.send(JSON.stringify({ realtimeInput: { text: txt } }));
      textInput.value = '';
      setStatus('Thinking…', 'live');
    }
  });

  // Wire quick expression pills to Anime2.5DRig's native preset buttons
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
      model: modelSel.value || DEFAULT_CFG.model,
      voice: voiceSel.value,
      persona: personaInput.value.trim() || DEFAULT_CFG.persona
    };
    saveCfg(cfg);
    modal.classList.remove('open');
    setStatus(cfg.apiKey ? 'Key saved' : 'Ready');
    showSubtitle('');
  });
})();
