/* Makima VTuber Suite — Local/Custom LLM + Cloned TTS, Multi-Character & Group Chat, Twitch/Stream Chat, External MCP Tools & Pet Mode */
(function () {
  'use strict';

  const LS_VT_KEY = 'makima_vt_suite_v1';

  const DEFAULT_CHARACTERS = [
    {
      id: 'makima',
      name: 'Makima',
      color: '#ffcf92',
      voiceId: '',
      persona: 'You are Makima from Chainsaw Man, leader of Public Safety Special Division 4. Calm, warm, subtly controlling, 1-2 short natural sentences.'
    },
    {
      id: 'power',
      name: 'Power',
      color: '#ff6b81',
      voiceId: '',
      persona: 'You are Power from Chainsaw Man, the boastful chaotic Blood Fiend! Loud, proud, hilarious, calls humans fools, loves Meowy, 1-2 short punchy sentences.'
    },
    {
      id: 'denji',
      name: 'Denji',
      color: '#ffa94d',
      voiceId: '',
      persona: 'You are Denji from Chainsaw Man. Blunt, energetic, obsessed with good food and living a normal life, loyal to friends, 1-2 casual short sentences.'
    },
    {
      id: 'kishibe',
      name: 'Kishibe',
      color: '#94a3b8',
      voiceId: '',
      persona: 'You are Captain Kishibe from Public Safety. Dry, cynical, veteran devil hunter who drinks from a flask and gives blunt advice in 1-2 short sentences.'
    }
  ];

  const DEFAULT_VT = {
    engine: 'gemini', // 'gemini' | 'custom'
    llmPreset: 'ollama',
    llmUrl: 'http://localhost:11434/v1/chat/completions',
    llmModel: 'llama3.2',
    llmKey: '',
    useBridgeProxy: true,
    bridgeUrl: 'http://127.0.0.1:8787',
    ttsProvider: 'browser', // 'browser' | 'elevenlabs' | 'openai_compat'
    ttsUrl: 'http://127.0.0.1:9880/v1/audio/speech',
    ttsKey: '',
    ttsVoiceId: '',
    ttsModel: 'tts-1',
    activeCharId: 'makima',
    groupEnabled: false,
    groupIds: ['makima', 'power'],
    characters: DEFAULT_CHARACTERS,
    twitchChannel: '',
    streamAutoReplySec: 20,
    streamBridgeSse: false
  };

  function loadVt() {
    try {
      const saved = JSON.parse(localStorage.getItem(LS_VT_KEY) || '{}');
      const merged = Object.assign({}, DEFAULT_VT, saved);
      if (!Array.isArray(merged.characters) || !merged.characters.length) {
        merged.characters = DEFAULT_CHARACTERS.slice();
      }
      return merged;
    } catch {
      return Object.assign({}, DEFAULT_VT, { characters: DEFAULT_CHARACTERS.slice() });
    }
  }
  function saveVt(v) { localStorage.setItem(LS_VT_KEY, JSON.stringify(v)); }

  let vt = loadVt();
  let customHistory = [];
  let bridgeTools = [];
  let bridgeOnline = false;
  let twitchWs = null;
  let streamSse = null;
  let lastStreamReplyAt = 0;
  let pendingStreamMsgs = [];
  let speechRec = null;
  let localListening = false;
  let ttsAudioCtx = null;
  let ttsAnalyser = null;
  let ttsLipRaf = 0;
  let activeAudioEl = null;

  const escapeHtml = (s) => window.MakimaLive?.escapeHtml
    ? window.MakimaLive.escapeHtml(s)
    : String(s || '').replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));

  const setMouth = (val) => window.MakimaLive?.setMouth?.(val);
  const toast = (msg) => window.MakimaLive?.showToast?.(msg);

  function syncCallButtonMode() {
    const btn = document.getElementById('gcCallBtn');
    if (!btn || window.MakimaLive?.isConnected?.()) return;
    if (vt.engine === 'custom') {
      btn.textContent = localListening ? 'Stop Local 🎙' : 'Talk · Local 🎙';
      btn.classList.toggle('live', localListening);
    } else {
      btn.textContent = 'Talk · Live 🎙';
      btn.classList.remove('live');
    }
  }

  // ---------- 1. Local Bridge & External MCP Tools ----------
  async function refreshBridge() {
    const base = (vt.bridgeUrl || 'http://127.0.0.1:8787').replace(/\/$/, '');
    try {
      const r = await fetch(`${base}/health`, { cache: 'no-store' });
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      const d = await r.json();
      bridgeOnline = !!d.ok;
      bridgeTools = Array.isArray(d.tools) ? d.tools : [];
    } catch {
      bridgeOnline = false;
      bridgeTools = [];
    }
    renderMcpPanel();
    return bridgeOnline;
  }

  async function callExternalTool(name, args = {}) {
    const base = (vt.bridgeUrl || 'http://127.0.0.1:8787').replace(/\/$/, '');
    try {
      const r = await fetch(`${base}/tools/call`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name, args })
      });
      const data = await r.json();
      toast(`MCP Tool → ${name}`);
      return data;
    } catch (err) {
      return { ok: false, error: `Local Bridge offline (${err.message}). Start local-bridge/bridge.js on port 8787.` };
    }
  }

  async function fetchMaybeProxied(targetUrl, opts = {}) {
    if (vt.useBridgeProxy && bridgeOnline) {
      const base = (vt.bridgeUrl || 'http://127.0.0.1:8787').replace(/\/$/, '');
      return fetch(`${base}/proxy`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          targetUrl,
          method: opts.method || 'POST',
          headers: opts.headers || {},
          body: opts.body
        })
      });
    }
    return fetch(targetUrl, opts);
  }

  // ---------- 2. Custom / Cloned TTS with Real-Time 2.5D Lip-Sync ----------
  function stopTtsPlayback() {
    if (ttsLipRaf) { cancelAnimationFrame(ttsLipRaf); ttsLipRaf = 0; }
    if (activeAudioEl) {
      try { activeAudioEl.pause(); activeAudioEl.src = ''; } catch {}
      activeAudioEl = null;
    }
    try { window.speechSynthesis?.cancel(); } catch {}
    setMouth(0);
  }

  async function playAudioBlobWithLipSync(blob) {
    stopTtsPlayback();
    const url = URL.createObjectURL(blob);
    const audio = new Audio(url);
    audio.crossOrigin = 'anonymous';
    activeAudioEl = audio;

    if (!ttsAudioCtx) ttsAudioCtx = new (window.AudioContext || window.webkitAudioContext)();
    await ttsAudioCtx.resume();
    if (!ttsAnalyser) {
      ttsAnalyser = ttsAudioCtx.createAnalyser();
      ttsAnalyser.fftSize = 256;
      ttsAnalyser.connect(ttsAudioCtx.destination);
    }

    const src = ttsAudioCtx.createMediaElementSource(audio);
    src.connect(ttsAnalyser);

    const data = new Uint8Array(ttsAnalyser.fftSize);
    const tick = () => {
      if (!activeAudioEl || activeAudioEl.paused || activeAudioEl.ended) {
        setMouth(0);
        return;
      }
      ttsAnalyser.getByteTimeDomainData(data);
      let sum = 0;
      for (let i = 0; i < data.length; i++) {
        const d = (data[i] - 128) / 128;
        sum += d * d;
      }
      const rms = Math.sqrt(sum / data.length);
      setMouth(Math.min(1, Math.max(0, (rms - 0.015) * 7.5)));
      ttsLipRaf = requestAnimationFrame(tick);
    };

    return new Promise((resolve) => {
      audio.onplay = () => { ttsLipRaf = requestAnimationFrame(tick); };
      audio.onended = () => {
        setMouth(0);
        URL.revokeObjectURL(url);
        activeAudioEl = null;
        resolve();
      };
      audio.onerror = () => {
        setMouth(0);
        URL.revokeObjectURL(url);
        activeAudioEl = null;
        resolve();
      };
      audio.play().catch(() => resolve());
    });
  }

  async function speakText(text, charObj) {
    const clean = String(text || '').trim();
    if (!clean) return;
    const provider = vt.ttsProvider || 'browser';
    const voiceId = (charObj?.voiceId || vt.ttsVoiceId || '').trim();

    if (provider === 'windows_local' && bridgeOnline) {
      try {
        const base = (vt.bridgeUrl || 'http://127.0.0.1:8787').replace(/\/$/, '');
        const r = await fetch(`${base}/tts/windows`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ text: clean, voice: voiceId || '' })
        });
        if (r.ok) {
          const blob = await r.blob();
          return playAudioBlobWithLipSync(blob);
        }
      } catch (err) {
        console.warn('Windows Local TTS fallback:', err);
      }
    }

    if (provider === 'elevenlabs' && vt.ttsKey && voiceId) {
      try {
        const r = await fetchMaybeProxied(`https://api.elevenlabs.io/v1/text-to-speech/${encodeURIComponent(voiceId)}`, {
          method: 'POST',
          headers: {
            'xi-api-key': vt.ttsKey,
            'Content-Type': 'application/json',
            'Accept': 'audio/mpeg'
          },
          body: JSON.stringify({
            text: clean,
            model_id: vt.ttsModel || 'eleven_multilingual_v2',
            voice_settings: { stability: 0.45, similarity_boost: 0.8 }
          })
        });
        if (r.ok) {
          const blob = await r.blob();
          return playAudioBlobWithLipSync(blob);
        }
      } catch (err) {
        console.warn('ElevenLabs TTS fallback:', err);
      }
    }

    if (provider === 'openai_compat' && vt.ttsUrl) {
      try {
        const headers = { 'Content-Type': 'application/json' };
        if (vt.ttsKey) headers.Authorization = `Bearer ${vt.ttsKey}`;
        const r = await fetchMaybeProxied(vt.ttsUrl, {
          method: 'POST',
          headers,
          body: JSON.stringify({
            model: vt.ttsModel || 'tts-1',
            voice: voiceId || 'alloy',
            input: clean,
            response_format: 'mp3'
          })
        });
        if (r.ok) {
          const blob = await r.blob();
          return playAudioBlobWithLipSync(blob);
        }
      } catch (err) {
        console.warn('Custom TTS fallback:', err);
      }
    }

    // Fallback: Browser SpeechSynthesis with rhythmic lip-sync
    return new Promise((resolve) => {
      if (!window.speechSynthesis) return resolve();
      stopTtsPlayback();
      const utt = new SpeechSynthesisUtterance(clean);
      utt.rate = 1.0;
      let anim = 0;
      utt.onstart = () => {
        anim = setInterval(() => setMouth(0.15 + Math.random() * 0.65), 90);
      };
      utt.onend = utt.onerror = () => {
        clearInterval(anim);
        setMouth(0);
        resolve();
      };
      window.speechSynthesis.speak(utt);
    });
  }

  // ---------- 3. Custom / Local LLM + Multi-Character & Group Chat ----------
  function getActiveChar() {
    return vt.characters.find(c => c.id === vt.activeCharId) || vt.characters[0];
  }

  async function callCustomLlm(systemPrompt, messages) {
    const headers = { 'Content-Type': 'application/json' };
    if (vt.llmKey) headers.Authorization = `Bearer ${vt.llmKey}`;
    const body = {
      model: vt.llmModel || 'llama3.2',
      messages: [{ role: 'system', content: systemPrompt }, ...messages],
      temperature: 0.75,
      max_tokens: 220
    };
    const r = await fetchMaybeProxied(vt.llmUrl, {
      method: 'POST',
      headers,
      body: JSON.stringify(body)
    });
    if (!r.ok) {
      const errTxt = await r.text().catch(() => '');
      throw new Error(`LLM HTTP ${r.status}${errTxt ? ': ' + errTxt.slice(0, 120) : ''}`);
    }
    const d = await r.json();
    return (d.choices?.[0]?.message?.content || '').trim();
  }

  function applyCharHeader(charObj, stateLabel = '') {
    const name = (charObj?.name || 'MAKIMA').toUpperCase();
    window.CSMStage?.setLiveStatus?.(stateLabel ? `${name} · ${stateLabel}` : name, stateLabel ? 'speaking' : 'live');
  }

  async function sendToCustomOrGroup(userText, speakerPrefix = 'User') {
    const clean = String(userText || '').trim();
    if (!clean) return false;

    const targets = vt.groupEnabled
      ? vt.characters.filter(c => (vt.groupIds || []).includes(c.id))
      : [getActiveChar()];
    const activeList = targets.length ? targets : [getActiveChar()];

    customHistory.push({ role: 'user', content: `${speakerPrefix}: ${clean}` });
    customHistory = customHistory.slice(-24);

    for (const ch of activeList) {
      try {
        applyCharHeader(ch, 'Thinking');
        const toolHint = bridgeOnline
          ? `\nIf you need live web info or PC info, you can mention it concisely. Available external tools: ${bridgeTools.map(t => t.name).join(', ')}.`
          : '';
        const groupNote = activeList.length > 1
          ? `\nYou are in a live group chat with: ${activeList.map(x => x.name).join(', ')}. Reply ONLY as ${ch.name} in 1-2 short natural sentences reacting to the user and any previous character's line.`
          : '';
        const reply = await callCustomLlm(ch.persona + groupNote + toolHint, customHistory.slice(-14));
        if (!reply) continue;

        customHistory.push({ role: 'assistant', content: `${ch.name}: ${reply}` });
        applyCharHeader(ch, 'Speaking');
        window.CSMStage?.say?.(activeList.length > 1 ? `${ch.name}: ${reply}` : reply, []);
        await speakText(reply, ch);
      } catch (err) {
        window.CSMStage?.say?.(`Custom LLM error (${ch.name}): ${err.message}`, [], true);
        break;
      }
    }
    window.CSMStage?.setLiveStatus?.(vt.engine === 'custom' ? 'Local Ready' : '', 'live');
    return true;
  }

  // Hands-free browser SpeechRecognition for Local/Custom LLM mode
  function toggleLocalMic() {
    const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SR) {
      window.CSMStage?.say?.('Browser Speech Recognition is available in Chrome / Edge.', [], true);
      return;
    }
    if (localListening && speechRec) {
      localListening = false;
      try { speechRec.stop(); } catch {}
      speechRec = null;
      toast('Local mic stopped');
      window.CSMStage?.setLiveStatus?.('Ready', '');
      syncCallButtonMode();
      return;
    }
    speechRec = new SR();
    speechRec.continuous = true;
    speechRec.interimResults = false;
    speechRec.lang = 'en-US';
    speechRec.onstart = () => {
      localListening = true;
      toast('Local ASR listening…');
      window.CSMStage?.setLiveStatus?.('Local Mic', 'live');
      syncCallButtonMode();
    };
    speechRec.onresult = (ev) => {
      const res = ev.results[ev.results.length - 1];
      if (!res?.isFinal) return;
      const transcript = res[0]?.transcript?.trim();
      if (transcript) {
        stopTtsPlayback();
        sendToCustomOrGroup(transcript, 'User');
      }
    };
    speechRec.onerror = () => { localListening = false; };
    speechRec.onend = () => {
      if (localListening) {
        try { speechRec.start(); } catch { localListening = false; }
      }
    };
    speechRec.start();
  }

  // ---------- 4. Live Stream Chat Integration (Twitch IRC + Bridge SSE) ----------
  const streamOverlay = document.createElement('div');
  streamOverlay.id = 'vtStreamOverlay';
  streamOverlay.innerHTML = `
    <div class="vt-stream-head">
      <span id="vtStreamTitle">● Stream Chat</span>
      <button type="button" id="vtStreamHide" title="Hide overlay">✕</button>
    </div>
    <div id="vtStreamFeed"></div>
  `;
  document.body.appendChild(streamOverlay);

  document.getElementById('vtStreamHide')?.addEventListener('click', () => {
    streamOverlay.classList.remove('active');
  });

  function pushStreamLine(platform, user, text) {
    const feed = document.getElementById('vtStreamFeed');
    if (!feed) return;
    streamOverlay.classList.add('active');
    const row = document.createElement('div');
    row.className = 'vt-stream-msg';
    row.innerHTML = `<span class="vt-stream-plat">${escapeHtml(platform)}</span><b>${escapeHtml(user)}:</b> ${escapeHtml(text)}`;
    feed.appendChild(row);
    while (feed.children.length > 20) feed.removeChild(feed.firstChild);
    feed.scrollTop = feed.scrollHeight;

    pendingStreamMsgs.push({ platform, user, text });
    if (pendingStreamMsgs.length > 8) pendingStreamMsgs.shift();
    maybeRespondToStreamChat();
  }

  function maybeRespondToStreamChat() {
    const cooldownMs = (Number(vt.streamAutoReplySec) || 0) * 1000;
    if (cooldownMs <= 0) return;
    if (Date.now() - lastStreamReplyAt < cooldownMs) return;
    if (!pendingStreamMsgs.length) return;

    const batch = pendingStreamMsgs.splice(0, 3);
    lastStreamReplyAt = Date.now();
    const summary = batch.map(m => `${m.user}: ${m.text}`).join(' | ');
    const cue = `[Live Stream Chat (${batch[0].platform})] Viewers just wrote: ${summary}. Read out or react to one of them naturally in 1-2 short lively sentences!`;

    if (window.MakimaLive?.isConnected?.() && vt.engine === 'gemini') {
      window.MakimaLive.sendCue(cue);
      toast(`Replying to ${batch[0].user} on ${batch[0].platform}`);
    } else if (vt.engine === 'custom') {
      sendToCustomOrGroup(cue, 'Stream Chat');
    }
  }

  function disconnectTwitch() {
    if (twitchWs) { try { twitchWs.close(); } catch {} twitchWs = null; }
    updateStreamStatus();
  }

  function connectTwitch(channelRaw) {
    disconnectTwitch();
    const ch = String(channelRaw || '').trim().toLowerCase().replace(/^#/, '');
    if (!ch) return;
    const ws = new WebSocket('wss://irc-ws.chat.twitch.tv:443');
    twitchWs = ws;
    ws.onopen = () => {
      const anon = 'justinfan' + Math.floor(10000 + Math.random() * 89999);
      ws.send('CAP REQ :twitch.tv/tags');
      ws.send('PASS SCHMOOPIIE');
      ws.send(`NICK ${anon}`);
      ws.send(`JOIN #${ch}`);
      toast(`Connected to Twitch #${ch}`);
      document.getElementById('vtStreamTitle').textContent = `● Twitch #${ch}`;
      streamOverlay.classList.add('active');
      updateStreamStatus();
    };
    ws.onmessage = (ev) => {
      const lines = String(ev.data || '').split('\r\n');
      for (const line of lines) {
        if (line.startsWith('PING')) {
          ws.send(line.replace('PING', 'PONG'));
          continue;
        }
        const m = line.match(/display-name=([^;]*).*PRIVMSG #[^\s]+ :(.*)$/) || line.match(/^:([^!]+)![^\s]+ PRIVMSG #[^\s]+ :(.*)$/);
        if (m) {
          const user = m[1] || 'Viewer';
          const text = (m[2] || '').trim();
          if (text) pushStreamLine('Twitch', user, text);
        }
      }
    };
    ws.onclose = () => {
      if (twitchWs === ws) twitchWs = null;
      updateStreamStatus();
    };
  }

  function toggleBridgeSse(enable) {
    if (streamSse) { try { streamSse.close(); } catch {} streamSse = null; }
    if (!enable) { updateStreamStatus(); return; }
    const base = (vt.bridgeUrl || 'http://127.0.0.1:8787').replace(/\/$/, '');
    try {
      streamSse = new EventSource(`${base}/stream/events`);
      streamSse.onmessage = (ev) => {
        try {
          const d = JSON.parse(ev.data);
          if (d.type === 'chat' && d.text) pushStreamLine(d.platform || 'Stream', d.user || 'Viewer', d.text);
        } catch {}
      };
      streamSse.onerror = () => updateStreamStatus();
    } catch {}
    updateStreamStatus();
  }

  function updateStreamStatus() {
    const el = document.getElementById('vtStreamStatus');
    if (!el) return;
    const parts = [];
    if (twitchWs && twitchWs.readyState === WebSocket.OPEN) parts.push(`Twitch connected`);
    if (streamSse && streamSse.readyState === EventSource.OPEN) parts.push(`Bridge SSE live`);
    el.textContent = parts.length ? parts.join(' · ') : 'Disconnected';
  }

  // ---------- 5. VTuber Suite Modal UI ----------
  const modal = document.createElement('div');
  modal.id = 'vtModal';
  modal.innerHTML = `
    <div id="vtCard" role="dialog" aria-modal="true" aria-label="VTuber Suite">
      <div class="csm-modal-head" style="margin-bottom:8px">
        <div>
          <div class="csm-modal-eyebrow">Open-LLM-VTuber Suite</div>
          <h3>Local LLM · Cloned Voice · Group · Stream · MCP</h3>
        </div>
        <button class="csm-modal-close" id="vtClose" type="button" aria-label="Close">✕</button>
      </div>

      <div class="gc-mem-tabs" id="vtTabs">
        <button type="button" class="gc-mem-tab active" data-vt-tab="engine">Local LLM &amp; Voice</button>
        <button type="button" class="gc-mem-tab" data-vt-tab="group">Characters &amp; Group</button>
        <button type="button" class="gc-mem-tab" data-vt-tab="stream">Stream Chat</button>
        <button type="button" class="gc-mem-tab" data-vt-tab="mcp">MCP &amp; Pet Mode</button>
      </div>

      <!-- Tab 1: Engine / Local LLM / Cloned TTS -->
      <div class="vt-pane active" data-vt-pane="engine">
        <div class="gc-grid-2">
          <div>
            <label for="vtEngine">Active Brain Engine</label>
            <select id="vtEngine">
              <option value="gemini">Gemini Live (Cloud Voice)</option>
              <option value="custom">Custom / Offline LLM + Cloned TTS</option>
            </select>
          </div>
          <div>
            <label for="vtLlmPreset">LLM Provider Preset</label>
            <select id="vtLlmPreset">
              <option value="ollama">Ollama (Local)</option>
              <option value="lmstudio">LM Studio (Local)</option>
              <option value="openrouter">OpenRouter / Cloud</option>
              <option value="custom">Custom OpenAI-Compatible</option>
            </select>
          </div>
        </div>
        <label for="vtLlmUrl">LLM Chat Completions URL</label>
        <input id="vtLlmUrl" type="text" placeholder="http://localhost:11434/v1/chat/completions">
        <div class="gc-grid-2">
          <div>
            <label for="vtLlmModel">Model Name</label>
            <input id="vtLlmModel" type="text" placeholder="llama3.2">
          </div>
          <div>
            <label for="vtLlmKey">LLM API Key (optional for local)</label>
            <input id="vtLlmKey" type="password" placeholder="sk-... (blank for Ollama)">
          </div>
        </div>
        <div class="gc-grid-2">
          <div>
            <label for="vtTtsProvider">Voice / Cloned TTS</label>
            <select id="vtTtsProvider">
              <option value="windows_local">Windows Offline Voice (100% Local WAV)</option>
              <option value="browser">Browser Speech (Free/Offline)</option>
              <option value="elevenlabs">ElevenLabs (Cloned Voice)</option>
              <option value="openai_compat">GPT-SoVITS / CosyVoice / Fish / Kokoro</option>
            </select>
          </div>
          <div>
            <label for="vtTtsVoiceId">Voice ID / Name</label>
            <input id="vtTtsVoiceId" type="text" placeholder="ElevenLabs Voice ID or voice name">
          </div>
        </div>
        <div class="gc-grid-2">
          <div>
            <label for="vtTtsUrl">Custom TTS Endpoint URL</label>
            <input id="vtTtsUrl" type="text" placeholder="http://127.0.0.1:9880/v1/audio/speech">
          </div>
          <div>
            <label for="vtTtsKey">TTS API Key (if required)</label>
            <input id="vtTtsKey" type="password" placeholder="ElevenLabs / Fish / OpenAI key">
          </div>
        </div>
        <div class="gc-mem-btns" style="margin-top:12px">
          <button type="button" id="vtLocalMicBtn">🎙 Toggle Local Voice Mic</button>
          <button type="button" id="vtTestTtsBtn">🔊 Test Voice</button>
          <button type="button" id="vtDetectLocalBtn">🔎 Detect Local AI</button>
        </div>
        <div id="vtLocalDetectBox" style="margin-top:8px;font-size:11.5px;color:var(--csm-muted);line-height:1.45"></div>
      </div>

      <!-- Tab 2: Multi-Character & Group Chat -->
      <div class="vt-pane" data-vt-pane="group">
        <div class="gc-mem-box" style="margin-top:0">
          <div class="gc-mem-head">
            <span>AI Group Chat Mode</span>
            <label style="margin:0;display:flex;align-items:center;gap:6px;cursor:pointer">
              <input id="vtGroupToggle" type="checkbox" style="width:auto"> Enable Multi-AI Turns
            </label>
          </div>
          <div id="vtCharList" class="vt-char-list"></div>
        </div>
        <div class="gc-mem-box">
          <div class="gc-mem-head"><span>Add Custom Character</span></div>
          <div class="gc-grid-2">
            <input id="vtNewCharName" type="text" placeholder="Name (e.g., Reze)">
            <input id="vtNewCharVoice" type="text" placeholder="TTS Voice ID (optional)">
          </div>
          <textarea id="vtNewCharPersona" placeholder="Personality prompt…" style="margin-top:8px;min-height:54px"></textarea>
          <div class="gc-mem-btns" style="margin-top:8px">
            <button type="button" id="vtAddCharBtn">+ Add Character</button>
          </div>
        </div>
      </div>

      <!-- Tab 3: Live Stream Chat -->
      <div class="vt-pane" data-vt-pane="stream">
        <div class="gc-mem-box" style="margin-top:0">
          <div class="gc-mem-head">
            <span>Twitch Live Chat (Zero API Key)</span>
            <span id="vtStreamStatus" style="color:var(--csm-muted)">Disconnected</span>
          </div>
          <div class="gc-mem-add" style="margin:0 0 10px">
            <input id="vtTwitchChan" type="text" placeholder="Twitch channel name (e.g., xqc or your channel)">
            <button type="button" id="vtTwitchConnect">Connect</button>
          </div>
          <div class="gc-grid-2">
            <div>
              <label for="vtStreamCooldown" style="margin-top:0">Auto-Reply Cooldown</label>
              <select id="vtStreamCooldown">
                <option value="10">Every 10s (Lively)</option>
                <option value="20">Every 20s (Balanced)</option>
                <option value="45">Every 45s (Calm)</option>
                <option value="0">Display Only (No Auto-Reply)</option>
              </select>
            </div>
            <div>
              <label for="vtBridgeSse" style="margin-top:0">YouTube / Bilibili Bridge SSE</label>
              <select id="vtBridgeSse">
                <option value="off">Off</option>
                <option value="on">Listen on Bridge :8787</option>
              </select>
            </div>
          </div>
        </div>
        <div class="gc-mem-box">
          <div class="gc-mem-head"><span>Test Viewer Message</span></div>
          <div class="gc-mem-add" style="margin:0">
            <input id="vtTestViewerMsg" type="text" placeholder="Simulate a viewer chat message…">
            <button type="button" id="vtSendTestViewer">Send</button>
          </div>
        </div>
      </div>

      <!-- Tab 4: External MCP Tools & Transparent Desktop Pet -->
      <div class="vt-pane" data-vt-pane="mcp">
        <div class="gc-mem-box" style="margin-top:0">
          <div class="gc-mem-head">
            <span>External MCP &amp; PC Tools Bridge</span>
            <span id="vtBridgeStatus" style="color:var(--csm-muted)">Checking…</span>
          </div>
          <div class="gc-mem-add" style="margin:0 0 10px">
            <input id="vtBridgeUrl" type="text" placeholder="http://127.0.0.1:8787">
            <button type="button" id="vtRefreshBridge">Refresh</button>
          </div>
          <div id="vtMcpToolList" class="vt-tool-list"></div>
          <p style="margin:8px 0 0;font-size:11.5px;color:var(--csm-muted);line-height:1.45">
            Run <code>node local-bridge/bridge.js</code> (or launch via <code>MakimaCompanion.exe</code>) to unlock live Web Search, Clipboard, PC Info, CORS proxy for Ollama/TTS, and any external MCP server in <code>local-bridge/mcp_servers.json</code>.
          </p>
        </div>
        <div class="gc-mem-box">
          <div class="gc-mem-head">
            <span>Transparent Desktop Pet Mode</span>
          </div>
          <p style="margin:0 0 10px;font-size:12px;color:var(--csm-muted);line-height:1.45">
            Toggle transparent stage mode here, or launch <code>desktop-pet/</code> (Electron) from <b>MakimaCompanion.exe</b> for a borderless, always-on-top, click-through (<code>Ctrl+Shift+T</code>) Makima over your games and desktop!
          </p>
          <div class="gc-mem-btns">
            <button type="button" id="vtTogglePetMode">🐱 Toggle Transparent Pet View</button>
            <button type="button" id="vtTestMcpBtn">🔎 Test Web Search Tool</button>
          </div>
        </div>
      </div>

      <div class="gc-actions">
        <button type="button" id="vtSave">Save Suite Settings</button>
      </div>
    </div>
  `;
  document.body.appendChild(modal);

  function renderCharList() {
    const el = document.getElementById('vtCharList');
    if (!el) return;
    el.innerHTML = vt.characters.map(c => {
      const isActive = c.id === vt.activeCharId;
      const inGroup = (vt.groupIds || []).includes(c.id);
      return `
        <div class="gc-mem-item ${isActive ? 'gc-sess-active' : ''}">
          <div style="flex:1">
            <div class="gc-mem-item-meta" style="color:${escapeHtml(c.color || '#ffcf92')}">${escapeHtml(c.name)} ${isActive ? '· ACTIVE' : ''}</div>
            <div style="font-size:12px;color:var(--csm-muted)">${escapeHtml(c.persona.slice(0, 92))}${c.persona.length > 92 ? '…' : ''}</div>
          </div>
          <div style="display:flex;align-items:center;gap:6px">
            <label style="margin:0;font-size:11px;display:flex;align-items:center;gap:3px;cursor:pointer">
              <input type="checkbox" data-group-char="${escapeHtml(c.id)}" ${inGroup ? 'checked' : ''} style="width:auto"> Grp
            </label>
            <button type="button" class="gc-auto-chip ${isActive ? 'on' : ''}" data-use-char="${escapeHtml(c.id)}" style="padding:4px 9px;font-size:11px">Use</button>
          </div>
        </div>
      `;
    }).join('');

    el.querySelectorAll('[data-use-char]').forEach(b => b.addEventListener('click', () => {
      vt.activeCharId = b.dataset.useChar;
      saveVt(vt);
      const ch = getActiveChar();
      window.CSMStage?.setLiveStatus?.(ch.name, '');
      toast(`Active character → ${ch.name}`);
      renderCharList();
    }));

    el.querySelectorAll('[data-group-char]').forEach(cb => cb.addEventListener('change', () => {
      const id = cb.dataset.groupChar;
      const set = new Set(vt.groupIds || []);
      if (cb.checked) set.add(id); else set.delete(id);
      vt.groupIds = [...set];
      saveVt(vt);
    }));
  }

  function renderMcpPanel() {
    const st = document.getElementById('vtBridgeStatus');
    const list = document.getElementById('vtMcpToolList');
    if (st) {
      st.textContent = bridgeOnline ? `● Connected (${bridgeTools.length} tools)` : '● Offline';
      st.style.color = bridgeOnline ? '#6ee7b7' : '#fca5a5';
    }
    if (list) {
      if (!bridgeOnline) {
        list.innerHTML = `<div style="font-size:12px;color:var(--csm-muted)">Start <code>local-bridge/bridge.js</code> to load external MCP &amp; PC tools.</div>`;
      } else {
        list.innerHTML = bridgeTools.map(t => `
          <div class="vt-tool-pill"><b>${escapeHtml(t.name)}</b> <span>${escapeHtml(t.source || 'mcp')}</span></div>
        `).join('');
      }
    }
  }

  function syncModalFromState() {
    vt = loadVt();
    const setVal = (id, val) => { const el = document.getElementById(id); if (el) el.value = val ?? ''; };
    setVal('vtEngine', vt.engine);
    setVal('vtLlmPreset', vt.llmPreset);
    setVal('vtLlmUrl', vt.llmUrl);
    setVal('vtLlmModel', vt.llmModel);
    setVal('vtLlmKey', vt.llmKey);
    setVal('vtTtsProvider', vt.ttsProvider);
    setVal('vtTtsVoiceId', vt.ttsVoiceId);
    setVal('vtTtsUrl', vt.ttsUrl);
    setVal('vtTtsKey', vt.ttsKey);
    setVal('vtTwitchChan', vt.twitchChannel);
    setVal('vtStreamCooldown', String(vt.streamAutoReplySec));
    setVal('vtBridgeSse', vt.streamBridgeSse ? 'on' : 'off');
    setVal('vtBridgeUrl', vt.bridgeUrl);
    const gt = document.getElementById('vtGroupToggle');
    if (gt) gt.checked = !!vt.groupEnabled;
    renderCharList();
    updateStreamStatus();
    refreshBridge();
  }

  function openVtModal() {
    syncModalFromState();
    modal.classList.add('open');
  }

  document.getElementById('vtSuiteBtn')?.addEventListener('click', openVtModal);
  document.getElementById('vtClose')?.addEventListener('click', () => modal.classList.remove('open'));
  modal.addEventListener('click', (e) => { if (e.target === modal) modal.classList.remove('open'); });

  modal.querySelectorAll('[data-vt-tab]').forEach(btn => {
    btn.addEventListener('click', () => {
      const tab = btn.dataset.vtTab;
      modal.querySelectorAll('[data-vt-tab]').forEach(b => b.classList.toggle('active', b === btn));
      modal.querySelectorAll('[data-vt-pane]').forEach(p => p.classList.toggle('active', p.dataset.vtPane === tab));
    });
  });

  document.getElementById('vtLlmPreset')?.addEventListener('change', (e) => {
    const p = e.target.value;
    const urlEl = document.getElementById('vtLlmUrl');
    const modEl = document.getElementById('vtLlmModel');
    if (p === 'ollama') { urlEl.value = 'http://localhost:11434/v1/chat/completions'; modEl.value = 'llama3.2'; }
    else if (p === 'lmstudio') { urlEl.value = 'http://localhost:1234/v1/chat/completions'; modEl.value = 'local-model'; }
    else if (p === 'openrouter') { urlEl.value = 'https://openrouter.ai/api/v1/chat/completions'; modEl.value = 'google/gemini-2.5-flash'; }
  });

  document.getElementById('vtGroupToggle')?.addEventListener('change', (e) => {
    vt.groupEnabled = !!e.target.checked;
    saveVt(vt);
    toast(vt.groupEnabled ? 'AI Group Chat ON' : 'AI Group Chat OFF');
  });

  document.getElementById('vtAddCharBtn')?.addEventListener('click', () => {
    const name = (document.getElementById('vtNewCharName')?.value || '').trim();
    const persona = (document.getElementById('vtNewCharPersona')?.value || '').trim();
    const voiceId = (document.getElementById('vtNewCharVoice')?.value || '').trim();
    if (!name || !persona) return toast('Enter a character name & persona first');
    const id = 'char_' + Date.now().toString(36);
    vt.characters.push({ id, name, persona, voiceId, color: '#f472b6' });
    vt.activeCharId = id;
    saveVt(vt);
    document.getElementById('vtNewCharName').value = '';
    document.getElementById('vtNewCharPersona').value = '';
    document.getElementById('vtNewCharVoice').value = '';
    renderCharList();
    toast(`Added character: ${name}`);
  });

  document.getElementById('vtTwitchConnect')?.addEventListener('click', () => {
    const ch = (document.getElementById('vtTwitchChan')?.value || '').trim();
    vt.twitchChannel = ch;
    saveVt(vt);
    if (twitchWs) disconnectTwitch();
    else if (ch) connectTwitch(ch);
  });

  document.getElementById('vtSendTestViewer')?.addEventListener('click', () => {
    const inp = document.getElementById('vtTestViewerMsg');
    const txt = (inp?.value || '').trim();
    if (!txt) return;
    lastStreamReplyAt = 0; // force immediate test reaction
    pushStreamLine('Viewer', 'ChatUser', txt);
    inp.value = '';
  });

  document.getElementById('vtLocalMicBtn')?.addEventListener('click', toggleLocalMic);
  document.getElementById('vtTestTtsBtn')?.addEventListener('click', () => {
    speakText('Hello. This is a test of my local voice with real-time lip sync.', getActiveChar());
  });
  document.getElementById('vtDetectLocalBtn')?.addEventListener('click', async () => {
    const box = document.getElementById('vtLocalDetectBox');
    if (box) box.textContent = 'Scanning local Ollama (:11434), LM Studio (:1234), and Windows TTS…';
    const base = (vt.bridgeUrl || 'http://127.0.0.1:8787').replace(/\/$/, '');
    try {
      const r = await fetch(`${base}/local/status`, { cache: 'no-store' });
      const d = await r.json();
      const parts = [];
      parts.push(d.ollama?.running ? `Ollama ON (${(d.ollama.models || []).slice(0, 4).join(', ') || 'no models pulled yet'})` : 'Ollama not running');
      parts.push(d.lmstudio?.running ? 'LM Studio ON' : 'LM Studio not running');
      parts.push(d.windowsTts ? 'Windows Offline TTS READY' : 'Windows TTS unavailable');
      if (box) box.textContent = parts.join(' · ');
      if (d.ollama?.running && d.ollama.models?.length) {
        const modEl = document.getElementById('vtLlmModel');
        if (modEl) modEl.value = d.ollama.models[0];
        toast(`Detected Ollama model: ${d.ollama.models[0]}`);
      }
    } catch {
      if (box) box.textContent = 'Start Local Bridge (:8787) in MakimaCompanion.exe to auto-detect local Ollama/LM Studio/TTS.';
    }
  });
  document.getElementById('vtRefreshBridge')?.addEventListener('click', () => {
    vt.bridgeUrl = (document.getElementById('vtBridgeUrl')?.value || 'http://127.0.0.1:8787').trim();
    saveVt(vt);
    refreshBridge();
  });
  document.getElementById('vtTestMcpBtn')?.addEventListener('click', async () => {
    const res = await callExternalTool('get_system_info', {});
    window.CSMStage?.say?.(res.ok ? `Bridge OK · ${res.platform} · ${res.freeMemGB}GB free RAM` : res.error, [], !res.ok);
  });
  document.getElementById('vtTogglePetMode')?.addEventListener('click', () => {
    const on = document.body.classList.toggle('csm-pet');
    toast(on ? 'Transparent Pet Mode ON' : 'Transparent Pet Mode OFF');
    modal.classList.remove('open');
  });

  document.getElementById('vtSave')?.addEventListener('click', () => {
    vt.engine = document.getElementById('vtEngine')?.value || 'gemini';
    vt.llmPreset = document.getElementById('vtLlmPreset')?.value || 'ollama';
    vt.llmUrl = (document.getElementById('vtLlmUrl')?.value || '').trim();
    vt.llmModel = (document.getElementById('vtLlmModel')?.value || '').trim();
    vt.llmKey = (document.getElementById('vtLlmKey')?.value || '').trim();
    vt.ttsProvider = document.getElementById('vtTtsProvider')?.value || 'browser';
    vt.ttsVoiceId = (document.getElementById('vtTtsVoiceId')?.value || '').trim();
    vt.ttsUrl = (document.getElementById('vtTtsUrl')?.value || '').trim();
    vt.ttsKey = (document.getElementById('vtTtsKey')?.value || '').trim();
    vt.twitchChannel = (document.getElementById('vtTwitchChan')?.value || '').trim();
    vt.streamAutoReplySec = Number(document.getElementById('vtStreamCooldown')?.value || 20);
    vt.streamBridgeSse = (document.getElementById('vtBridgeSse')?.value === 'on');
    vt.bridgeUrl = (document.getElementById('vtBridgeUrl')?.value || 'http://127.0.0.1:8787').trim();
    saveVt(vt);
    toggleBridgeSse(vt.streamBridgeSse);
    syncCallButtonMode();
    modal.classList.remove('open');
    toast(`VTuber Suite saved (${vt.engine === 'custom' ? 'Local/Custom LLM' : 'Gemini Live'})`);
  });

  // Intercept main Talk button when Local/Custom LLM engine is active (zero Gemini API key needed!)
  document.getElementById('gcCallBtn')?.addEventListener('click', (e) => {
    vt = loadVt();
    if (vt.engine !== 'custom') return;
    e.preventDefault();
    e.stopImmediatePropagation();
    toggleLocalMic();
  }, true);

  // Intercept text chat submit when Custom / Offline LLM or Group Chat is active
  document.getElementById('gcTextRow')?.addEventListener('submit', (e) => {
    vt = loadVt();
    if (vt.engine !== 'custom' && !vt.groupEnabled) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    const inp = document.getElementById('gcTextInput');
    const txt = (inp?.value || '').trim();
    if (!txt) return;
    inp.value = '';
    sendToCustomOrGroup(txt, 'User');
  }, true);

  // Initial bridge probe & Talk button label sync
  syncCallButtonMode();
  setTimeout(refreshBridge, 800);

  // Public API for Gemini Live & Launcher
  window.MakimaVTuber = {
    open: openVtModal,
    refreshBridge,
    callExternalTool,
    getBridgeTools: () => bridgeTools.slice(),
    isBridgeOnline: () => bridgeOnline,
    getActiveCharacter: getActiveChar,
    sendToCustomOrGroup,
    toggleLocalMic
  };
})();
