/* Makima Gemini Live Companion — direct WebSocket voice + real-time lip-sync (iOS & Desktop) */
(function () {
  'use strict';

  const LS_KEY = 'makima_gc_cfg_v1';
  const DEFAULT_CFG = {
    apiKey: '',
    model: 'models/gemini-3.8-live',
    voice: 'Aoede',
    persona: 'You are Makima, a calm, warm, playful anime companion. Keep replies short, natural, and conversational (1-2 sentences) so voice chat feels snappy.'
  };

  function loadCfg() {
    try { return Object.assign({}, DEFAULT_CFG, JSON.parse(localStorage.getItem(LS_KEY) || '{}')); }
    catch { return Object.assign({}, DEFAULT_CFG); }
  }
  function saveCfg(cfg) { localStorage.setItem(LS_KEY, JSON.stringify(cfg)); }

  let cfg = loadCfg();
  let ws = null;
  let audioCtx = null;
  let micStream = null;
  let micSource = null;
  let micProc = null;
  let analyser = null;
  let nextPlayTime = 0;
  let lipRaf = 0;
  let speaking = false;

  // Build floating companion bar
  const bar = document.createElement('div');
  bar.id = 'gcBar';
  bar.innerHTML = `
    <button id="gcCallBtn" type="button">Talk</button>
    <span id="gcStatus">Ready</span>
    <button id="gcModeBtn" type="button" title="Toggle clean full-screen view">Full</button>
    <button id="gcSettingsBtn" type="button" title="Gemini API Key & Voice">⚙</button>
  `;
  document.body.appendChild(bar);

  // Build settings modal
  const modal = document.createElement('div');
  modal.id = 'gcModal';
  modal.innerHTML = `
    <div id="gcCard">
      <h3>Makima · Gemini Live</h3>
      <p class="sub">Enter your own Gemini API key from <b>aistudio.google.com/apikey</b>. Saved only in this browser's local storage.</p>
      <label for="gcKey">Gemini API Key</label>
      <input id="gcKey" type="password" placeholder="AIza..." autocomplete="off">
      <label for="gcVoice">Voice</label>
      <select id="gcVoice">
        <option value="Aoede">Aoede (warm)</option>
        <option value="Kore">Kore (soft)</option>
        <option value="Puck">Puck (playful)</option>
        <option value="Charon">Charon (deep)</option>
        <option value="Fenrir">Fenrir (bold)</option>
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

  const callBtn = document.getElementById('gcCallBtn');
  const statusEl = document.getElementById('gcStatus');
  const modeBtn = document.getElementById('gcModeBtn');
  const settingsBtn = document.getElementById('gcSettingsBtn');
  const keyInput = document.getElementById('gcKey');
  const voiceSel = document.getElementById('gcVoice');
  const personaInput = document.getElementById('gcPersona');

  // Auto-enable clean companion mode on iOS/mobile or ?companion=1
  if (location.search.includes('companion=1') || window.innerWidth <= 820) {
    document.body.classList.add('gc-clean');
    modeBtn.textContent = 'Edit';
  }

  function setStatus(txt) { statusEl.textContent = txt; }

  function setMouth(val) {
    const el = document.getElementById('pMouthOpen');
    if (!el) return;
    const clamped = Math.max(0, Math.min(1, val));
    el.value = clamped.toFixed(2);
    el.dispatchEvent(new Event('input', { bubbles: true }));
  }

  function ensureAutoMotion() {
    // Turn off random mouth so Makima only moves her mouth when Gemini speaks
    const talk = document.getElementById('tgTalk');
    if (talk && talk.classList.contains('on')) talk.click();
    ['tgIdle', 'tgBlink', 'tgPhys'].forEach(id => {
      const b = document.getElementById(id);
      if (b && !b.classList.contains('on')) b.click();
    });
  }

  // Convert Float32 PCM (mic sampleRate) -> Int16 PCM 16kHz base64
  function downsampleTo16kB64(float32, inRate) {
    const ratio = inRate / 16000;
    const outLen = Math.floor(float32.length / ratio);
    const int16 = new Int16Array(outLen);
    for (let i = 0; i < outLen; i++) {
      const s = Math.max(-1, Math.min(1, float32[Math.floor(i * ratio)]));
      int16[i] = s < 0 ? s * 0x8000 : s * 0x7FFF;
    }
    const bytes = new Uint8Array(int16.buffer);
    let bin = '';
    for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
    return btoa(bin);
  }

  // Play incoming 24kHz Int16 PCM from Gemini Live through Web Audio AnalyserNode
  function playPcm24k(b64) {
    if (!audioCtx) return;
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

    const now = audioCtx.currentTime;
    if (nextPlayTime < now) nextPlayTime = now + 0.04;
    src.start(nextPlayTime);
    nextPlayTime += buf.duration;
    speaking = true;
    setStatus('Speaking…');
  }

  function startLipLoop() {
    const data = new Uint8Array(analyser.fftSize);
    const loop = () => {
      analyser.getByteTimeDomainData(data);
      let sum = 0;
      for (let i = 0; i < data.length; i++) {
        const d = (data[i] - 128) / 128;
        sum += d * d;
      }
      const rms = Math.sqrt(sum / data.length);
      const mouth = Math.min(1, Math.max(0, (rms - 0.015) * 6.5));
      setMouth(mouth);
      if (speaking && audioCtx && audioCtx.currentTime > nextPlayTime + 0.15) {
        speaking = false;
        if (ws && ws.readyState === WebSocket.OPEN) setStatus('Listening…');
      }
      lipRaf = requestAnimationFrame(loop);
    };
    lipRaf = requestAnimationFrame(loop);
  }

  async function startCall() {
    cfg = loadCfg();
    if (!cfg.apiKey) {
      openSettings();
      setStatus('Add API key');
      return;
    }
    try {
      ensureAutoMotion();
      setStatus('Connecting…');
      // Must create/resume AudioContext inside user gesture for iOS Safari!
      audioCtx = new (window.AudioContext || window.webkitAudioContext)();
      await audioCtx.resume();

      analyser = audioCtx.createAnalyser();
      analyser.fftSize = 256;
      analyser.connect(audioCtx.destination);
      nextPlayTime = audioCtx.currentTime;
      startLipLoop();

      micStream = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true }
      });

      const url = 'wss://generativelanguage.googleapis.com/ws/google.ai.generativelanguage.v1beta.GenerativeService.BidiGenerateContent?key=' + encodeURIComponent(cfg.apiKey);
      ws = new WebSocket(url);

      ws.onopen = () => {
        ws.send(JSON.stringify({
          setup: {
            model: cfg.model,
            generationConfig: {
              responseModalities: ['AUDIO'],
              speechConfig: {
                voiceConfig: { prebuiltVoiceConfig: { voiceName: cfg.voice } }
              }
            },
            systemInstruction: { parts: [{ text: cfg.persona }] }
          }
        }));
        // Stream mic audio to Gemini Live
        micSource = audioCtx.createMediaStreamSource(micStream);
        micProc = audioCtx.createScriptProcessor(4096, 1, 1);
        micProc.onaudioprocess = (e) => {
          if (!ws || ws.readyState !== WebSocket.OPEN) return;
          const b64 = downsampleTo16kB64(e.inputBuffer.getChannelData(0), audioCtx.sampleRate);
          ws.send(JSON.stringify({
            realtimeInput: { mediaChunks: [{ mimeType: 'audio/pcm;rate=16000', data: b64 }] }
          }));
        };
        micSource.connect(micProc);
        micProc.connect(audioCtx.destination);

        callBtn.textContent = 'End';
        callBtn.classList.add('live');
        setStatus('Listening…');
      };

      ws.onmessage = async (ev) => {
        try {
          const text = typeof ev.data === 'string' ? ev.data : await ev.data.text();
          const msg = JSON.parse(text);
          const parts = msg?.serverContent?.modelTurn?.parts || [];
          for (const p of parts) {
            if (p.inlineData && p.inlineData.data && String(p.inlineData.mimeType || '').startsWith('audio/')) {
              playPcm24k(p.inlineData.data);
            }
          }
        } catch (err) {
          console.warn('Gemini Live msg error:', err);
        }
      };

      ws.onerror = () => setStatus('WS error');
      ws.onclose = () => stopCall();
    } catch (err) {
      console.error(err);
      setStatus('Mic/Net err');
      stopCall();
    }
  }

  function stopCall() {
    if (lipRaf) { cancelAnimationFrame(lipRaf); lipRaf = 0; }
    setMouth(0);
    speaking = false;
    if (micProc) { try { micProc.disconnect(); } catch {} micProc = null; }
    if (micSource) { try { micSource.disconnect(); } catch {} micSource = null; }
    if (micStream) { micStream.getTracks().forEach(t => t.stop()); micStream = null; }
    if (ws) { try { ws.close(); } catch {} ws = null; }
    if (audioCtx) { try { audioCtx.close(); } catch {} audioCtx = null; }
    analyser = null;
    callBtn.textContent = 'Talk';
    callBtn.classList.remove('live');
    setStatus('Ready');
  }

  function openSettings() {
    cfg = loadCfg();
    keyInput.value = cfg.apiKey;
    voiceSel.value = cfg.voice;
    personaInput.value = cfg.persona;
    modal.classList.add('open');
  }

  callBtn.addEventListener('click', () => (ws ? stopCall() : startCall()));
  modeBtn.addEventListener('click', () => {
    const clean = document.body.classList.toggle('gc-clean');
    modeBtn.textContent = clean ? 'Edit' : 'Full';
  });
  settingsBtn.addEventListener('click', openSettings);
  document.getElementById('gcClose').addEventListener('click', () => modal.classList.remove('open'));
  document.getElementById('gcSave').addEventListener('click', () => {
    cfg = {
      apiKey: keyInput.value.trim(),
      model: DEFAULT_CFG.model,
      voice: voiceSel.value,
      persona: personaInput.value.trim() || DEFAULT_CFG.persona
    };
    saveCfg(cfg);
    modal.classList.remove('open');
    setStatus(cfg.apiKey ? 'Key saved' : 'Ready');
  });
})();
