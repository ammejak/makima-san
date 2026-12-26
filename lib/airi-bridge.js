/* Makima 2.5D ↔ Project AIRI (moeru-ai/airi) WebSocket Bridge
 * Speaks AIRI's native @proj-airi/server-sdk protocol directly from the browser:
 *   - module:authenticate / module:authenticated (when token is set)
 *   - extension:module:announce / extension:module:announced / registry:modules:sync
 *   - transport:connection:heartbeat (ping 🩵 / pong 💛)
 *   - Receives output:gen-ai:chat:message, output:gen-ai:chat:complete,
 *     output:gen-ai:chat:tool-call, and spark:notify -> drives Makima 2.5D expressions,
 *     subtitles, and lip-sync.
 *   - Sends input:text when chatting from the Makima stage while AIRI is connected.
 */
(function () {
  'use strict';

  const LS_AIRI_CFG = 'makima_airi_cfg_v1';
  const DEFAULT_CFG = {
    url: 'ws://localhost:6121/ws',
    token: '',
    moduleName: 'makima-25d-stage',
    binding: '',
    lipSyncMode: 'cadence', // 'cadence' | 'tts' | 'off'
    autoConnect: false,
    autoReconnect: true
  };

  function loadCfg() {
    try {
      const raw = JSON.parse(localStorage.getItem(LS_AIRI_CFG) || '{}');
      return Object.assign({}, DEFAULT_CFG, raw);
    } catch {
      return Object.assign({}, DEFAULT_CFG);
    }
  }
  function saveCfg(c) {
    localStorage.setItem(LS_AIRI_CFG, JSON.stringify(c));
  }

  function createId(prefix) {
    return `${prefix ? prefix + '-' : ''}${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
  }

  function escapeHtml(s) {
    return String(s || '').replace(/[&<>"']/g, ch => ({
      '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
    }[ch]));
  }

  // ---------- Emotion & Control Tag Parsing ----------
  const EMOTION_MAP = {
    happy: 'smile',
    joy: 'smile',
    smile: 'smile',
    excited: 'smile',
    warm: 'smile',
    love: 'smile',
    amused: 'winkL',
    playful: 'winkL',
    wink: 'winkL',
    tease: 'winkL',
    surprised: 'surprise',
    surprise: 'surprise',
    shocked: 'surprise',
    angry: 'jito',
    annoyed: 'jito',
    disgust: 'jito',
    cold: 'jito',
    serious: 'jito',
    sad: 'usume',
    think: 'usume',
    thinking: 'usume',
    curious: 'usume',
    awkward: 'usume',
    calm: 'usume',
    neutral: 'neutral'
  };

  function parseAiriOutput(rawText) {
    let text = String(rawText || '');
    let explicitEmotion = null;

    // 1. Parse <|ACT {"emotion":{"name":"happy","intensity":1}}|>
    text = text.replace(/<\|ACT\s+(\{[\s\S]*?\})\s*\|>/g, (_, jsonStr) => {
      try {
        const obj = JSON.parse(jsonStr);
        const emoName = obj?.emotion?.name || obj?.emotion;
        if (typeof emoName === 'string') explicitEmotion = emoName.toLowerCase();
      } catch {}
      return '';
    });

    // 2. Parse <|EMOTE_HAPPY|> style tags
    text = text.replace(/<\|EMOTE_([A-Z0-9_-]+)\|>/gi, (_, name) => {
      explicitEmotion = String(name).toLowerCase();
      return '';
    });

    // 3. Strip <|DELAY:...|> and any other <|...|> control tokens
    text = text.replace(/<\|[A-Z_]+(?::[^|]*)?\|>/gi, '');

    const clean = text.replace(/\s+/g, ' ').trim();
    return { clean, explicitEmotion };
  }

  function pickPresetForReply(cleanText, explicitEmotion) {
    const lower = String(cleanText || '').toLowerCase();
    if (/\bbang\b/.test(lower)) {
      return { preset: 'smile', bang: true };
    }
    if (explicitEmotion && EMOTION_MAP[explicitEmotion]) {
      return { preset: EMOTION_MAP[explicitEmotion], bang: false };
    }
    if (/\b(wink|secret|between us|teas|good boy|woof|reward|hehe|playful|cheeky)\b/.test(lower)) {
      return { preset: 'winkL', bang: false };
    }
    if (/\b(oh\?|what\?!|wait|wow|whoa|really\?|unexpected|no way|seriously|surpris)\b|[?!]{2}/.test(lower)) {
      return { preset: 'surprise', bang: false };
    }
    if (/\b(quiet|silence|enough|stop|disappoint|boring|foolish|never|orders|annoy|pathetic)\b/.test(lower)) {
      return { preset: 'jito', bang: false };
    }
    if (/\b(watch|watching|scene|movie|interesting|curious|control|listen|hmm|look closely|dark)\b/.test(lower)) {
      return { preset: 'usume', bang: false };
    }
    if (/\b(glad|happy|smile|great|nice|wonderful|love|lovely|haha|fun|good|sweet|thank|enjoy|welcome|cute)\b/.test(lower)) {
      return { preset: 'smile', bang: false };
    }
    return { preset: 'neutral', bang: false };
  }

  function extractAssistantText(message) {
    if (!message) return '';
    if (typeof message === 'string') return message;
    if (typeof message.content === 'string') return message.content;
    if (Array.isArray(message.content)) {
      return message.content
        .map(part => (part && part.type === 'text' && typeof part.text === 'string' ? part.text : ''))
        .join('');
    }
    return '';
  }

  // ---------- Lip-Sync Driver (writes #pMouthOpen) ----------
  let lipRaf = 0;
  let lipEndAt = 0;
  let lipSeed = 0;

  function setMouth(val) {
    const el = document.getElementById('pMouthOpen');
    if (!el) return;
    el.value = Math.max(0, Math.min(1, val)).toFixed(2);
    el.dispatchEvent(new Event('input', { bubbles: true }));
  }

  function stopLipSync() {
    if (lipRaf) {
      cancelAnimationFrame(lipRaf);
      lipRaf = 0;
    }
    lipEndAt = 0;
    setMouth(0);
    document.body.classList.remove('gc-speaking');
    if (status === 'ready') {
      window.CSMStage?.setLiveStatus?.('AIRI', 'live');
    }
  }

  function startCadenceLipSync(text) {
    if (!text) return;
    // Estimate natural spoken duration (~14 chars/sec, clamped 1.2s..14s)
    const durationMs = Math.max(1200, Math.min(14000, text.length * 72));
    lipEndAt = performance.now() + durationMs;
    lipSeed = Math.random() * 100;
    document.body.classList.add('gc-speaking');
    window.CSMStage?.setLiveStatus?.('AIRI Speaking', 'speaking');
    window.CSMStage?.keepMakimaStill?.();

    if (lipRaf) return;
    const tick = (now) => {
      if (now >= lipEndAt) {
        stopLipSync();
        return;
      }
      const t = (now * 0.001) + lipSeed;
      // Layered syllabic envelope with brief natural pauses between phrases
      const phrase = 0.55 + 0.45 * Math.sin(t * 2.4);
      const syllable = Math.abs(Math.sin(t * 11.5) * 0.65 + Math.sin(t * 17.3) * 0.35);
      const fadeOut = Math.min(1, (lipEndAt - now) / 280);
      const mouth = Math.min(0.95, Math.max(0.04, syllable * phrase * 0.92 * fadeOut));
      setMouth(mouth);
      lipRaf = requestAnimationFrame(tick);
    };
    lipRaf = requestAnimationFrame(tick);
  }

  function speakWithBrowserTts(text) {
    if (!text) return;
    if (!('speechSynthesis' in window)) {
      startCadenceLipSync(text);
      return;
    }
    try {
      window.speechSynthesis.cancel();
      const u = new SpeechSynthesisUtterance(text);
      u.rate = 0.98;
      u.pitch = 1.02;
      u.onstart = () => startCadenceLipSync(text);
      u.onend = () => stopLipSync();
      u.onerror = () => stopLipSync();
      window.speechSynthesis.speak(u);
    } catch {
      startCadenceLipSync(text);
    }
  }

  // ---------- AIRI WebSocket State ----------
  let cfg = loadCfg();
  let ws = null;
  let status = 'disconnected'; // disconnected | connecting | authenticating | announcing | ready | error
  let instanceId = createId('makima');
  let heartbeatTimer = 0;
  let announceFallbackTimer = 0;
  let reconnectTimer = 0;
  let reconnectAttempts = 0;
  let manualClose = false;
  let lastHandledReplyKey = '';
  let lastHandledReplyAt = 0;
  const eventLog = [];

  function pushLog(dir, type, summary) {
    const time = new Date().toTimeString().slice(0, 8);
    eventLog.unshift({ time, dir, type, summary: String(summary || '').slice(0, 140) });
    if (eventLog.length > 24) eventLog.length = 24;
    renderLog();
  }

  function createEnvelope(type, data, extraMeta) {
    const extId = cfg.moduleName || DEFAULT_CFG.moduleName;
    return {
      type,
      data,
      metadata: Object.assign({
        source: {
          kind: 'plugin',
          id: instanceId,
          extension: { id: extId },
          plugin: { id: extId }
        },
        event: {
          id: createId('evt')
        }
      }, extraMeta || {})
    };
  }

  function wsSend(type, data) {
    if (!ws || ws.readyState !== WebSocket.OPEN) return false;
    const payload = createEnvelope(type, data);
    ws.send(JSON.stringify(payload));
    if (type !== 'transport:connection:heartbeat') {
      pushLog('out', type, data?.text || data?.name || '');
    }
    return true;
  }

  function setBridgeStatus(nextStatus, detail) {
    status = nextStatus;
    const btn = document.getElementById('airiBtn');
    const pill = document.getElementById('airiStatusPill');
    const connectBtn = document.getElementById('airiConnectBtn');

    if (btn) {
      btn.classList.toggle('airi-connected', nextStatus === 'ready');
      btn.classList.toggle('airi-connecting', nextStatus === 'connecting' || nextStatus === 'authenticating' || nextStatus === 'announcing');
      btn.classList.toggle('airi-error', nextStatus === 'error');
      btn.title = nextStatus === 'ready'
        ? `AIRI Brain Connected (${cfg.url})`
        : `AIRI Brain Bridge (${nextStatus})`;
    }
    if (pill) {
      const labelMap = {
        disconnected: 'Disconnected',
        connecting: 'Connecting…',
        authenticating: 'Authenticating…',
        announcing: 'Announcing module…',
        ready: 'Connected to AIRI',
        error: detail || 'Connection error'
      };
      pill.textContent = labelMap[nextStatus] || nextStatus;
      pill.dataset.state = nextStatus;
    }
    if (connectBtn) {
      const active = nextStatus !== 'disconnected' && nextStatus !== 'error';
      connectBtn.textContent = active ? 'Disconnect' : 'Connect to AIRI';
      connectBtn.classList.toggle('danger', active);
    }

    if (nextStatus === 'ready') {
      window.CSMStage?.setLiveStatus?.('AIRI', 'live');
    } else if (nextStatus === 'connecting' || nextStatus === 'authenticating' || nextStatus === 'announcing') {
      window.CSMStage?.setLiveStatus?.('AIRI…', 'connecting');
    } else if (nextStatus === 'disconnected') {
      window.CSMStage?.setLiveStatus?.('', '');
    }
  }

  function clearTimers() {
    if (heartbeatTimer) { clearInterval(heartbeatTimer); heartbeatTimer = 0; }
    if (announceFallbackTimer) { clearTimeout(announceFallbackTimer); announceFallbackTimer = 0; }
    if (reconnectTimer) { clearTimeout(reconnectTimer); reconnectTimer = 0; }
  }

  function markReady() {
    if (status === 'ready') return;
    if (announceFallbackTimer) { clearTimeout(announceFallbackTimer); announceFallbackTimer = 0; }
    reconnectAttempts = 0;
    setBridgeStatus('ready');
    window.CSMStage?.keepMakimaStill?.();
    pushLog('sys', 'ready', `Connected as ${cfg.moduleName}`);
    window.CSMStage?.say?.('AIRI link established. I’m listening through Special Division 4.', [], false);
  }

  function sendAnnounce() {
    setBridgeStatus('announcing');
    const modName = (cfg.moduleName || DEFAULT_CFG.moduleName).trim();
    wsSend('extension:module:announce', {
      name: modName,
      identity: {
        id: instanceId,
        extension: { id: modName }
      },
      possibleEvents: [
        'input:text',
        'output:gen-ai:chat:message',
        'output:gen-ai:chat:complete',
        'output:gen-ai:chat:tool-call',
        'spark:notify',
        'transport:connection:heartbeat'
      ],
      dependencies: []
    });

    // Fallback in case a custom/older AIRI server doesn't echo announced
    announceFallbackTimer = setTimeout(() => {
      if (ws && ws.readyState === WebSocket.OPEN && status === 'announcing') {
        markReady();
      }
    }, 2500);
  }

  function handleReplyText(rawText) {
    const { clean, explicitEmotion } = parseAiriOutput(rawText);
    if (!clean) return;

    // Deduplicate when AIRI emits both output:gen-ai:chat:message and output:gen-ai:chat:complete
    const now = Date.now();
    if (clean === lastHandledReplyKey && now - lastHandledReplyAt < 4000) return;
    lastHandledReplyKey = clean;
    lastHandledReplyAt = now;

    const { preset, bang } = pickPresetForReply(clean, explicitEmotion);
    if (bang) {
      window.CSMStage?.triggerBang?.();
    }
    window.CSMStage?.applyPreset?.(preset);
    window.CSMStage?.say?.(clean, [], false);

    if (cfg.lipSyncMode === 'tts') {
      speakWithBrowserTts(clean);
    } else if (cfg.lipSyncMode === 'cadence') {
      startCadenceLipSync(clean);
    }
  }

  function handleIncoming(msg) {
    if (!msg || typeof msg.type !== 'string') return;
    const type = msg.type;
    const data = msg.data || {};

    // Heartbeat ping -> reply pong
    if (type === 'transport:connection:heartbeat') {
      if (data.kind === 'ping') {
        wsSend('transport:connection:heartbeat', {
          kind: 'pong',
          message: '💛',
          at: Date.now()
        });
      }
      return;
    }

    if (type === 'module:authenticated') {
      pushLog('in', type, data.authenticated ? 'authenticated' : 'rejected');
      if (data.authenticated) {
        sendAnnounce();
      } else {
        setBridgeStatus('error', 'Authentication rejected');
        disconnect(true);
      }
      return;
    }

    if (type === 'extension:module:announced') {
      pushLog('in', type, data.name || '');
      if (data.name === cfg.moduleName && data.identity?.id === instanceId) {
        markReady();
      }
      return;
    }

    if (type === 'registry:modules:sync') {
      const mods = Array.isArray(data.modules) ? data.modules : [];
      pushLog('in', type, `${mods.length} modules online`);
      const hasSelf = mods.some(m => m.name === cfg.moduleName && m.identity?.id === instanceId);
      if (hasSelf) markReady();
      return;
    }

    if (type === 'output:gen-ai:chat:message' || type === 'output:gen-ai:chat:complete') {
      const text = extractAssistantText(data.message);
      pushLog('in', type, text);
      handleReplyText(text);
      return;
    }

    if (type === 'output:gen-ai:chat:tool-call') {
      const count = Array.isArray(data.toolCalls) ? data.toolCalls.length : 1;
      pushLog('in', type, `${count} tool call(s)`);
      window.CSMStage?.applyPreset?.('usume');
      window.CSMStage?.setLiveStatus?.('AIRI Thinking', 'live');
      return;
    }

    if (type === 'spark:notify') {
      const text = data.headline || data.content || data.text || '';
      pushLog('in', type, text);
      if (text) handleReplyText(text);
      return;
    }

    if (type === 'error' || type === 'error:permission') {
      const errMsg = data.message || data.error?.message || 'AIRI server error';
      pushLog('err', type, errMsg);
      setBridgeStatus('error', errMsg);
      return;
    }

    pushLog('in', type, '');
  }

  function scheduleReconnect() {
    if (manualClose || !cfg.autoReconnect) return;
    reconnectAttempts++;
    const delay = Math.min(15000, 1500 * Math.pow(1.8, Math.min(reconnectAttempts - 1, 4)));
    pushLog('sys', 'reconnect', `Retrying in ${(delay / 1000).toFixed(1)}s…`);
    reconnectTimer = setTimeout(() => {
      if (!manualClose) connect();
    }, delay);
  }

  function connect() {
    cfg = loadCfg();
    const url = (cfg.url || '').trim();
    if (!url) {
      setBridgeStatus('error', 'Missing WebSocket URL');
      return;
    }

    disconnect(true);
    manualClose = false;
    instanceId = createId('makima');
    setBridgeStatus('connecting');
    pushLog('sys', 'connect', url);

    try {
      ws = new WebSocket(url);
    } catch (err) {
      pushLog('err', 'connect', err.message);
      setBridgeStatus('error', err.message);
      return;
    }

    ws.onopen = () => {
      pushLog('sys', 'open', 'WebSocket opened');
      heartbeatTimer = setInterval(() => {
        if (ws && ws.readyState === WebSocket.OPEN) {
          wsSend('transport:connection:heartbeat', {
            kind: 'ping',
            message: '🩵',
            at: Date.now()
          });
        }
      }, 15000);

      if (cfg.token && cfg.token.trim()) {
        setBridgeStatus('authenticating');
        wsSend('module:authenticate', { token: cfg.token.trim() });
      } else {
        sendAnnounce();
      }
    };

    ws.onmessage = (ev) => {
      if (typeof ev.data !== 'string') return;
      try {
        handleIncoming(JSON.parse(ev.data));
      } catch (err) {
        pushLog('err', 'parse', err.message);
      }
    };

    ws.onerror = () => {
      pushLog('err', 'socket', 'Could not reach AIRI WebSocket server');
      if (status !== 'ready') {
        setBridgeStatus('error', 'Cannot reach AIRI server');
      }
    };

    ws.onclose = (ev) => {
      clearTimers();
      ws = null;
      stopLipSync();
      pushLog('sys', 'close', `Closed (${ev.code || 1000})`);
      if (manualClose) {
        setBridgeStatus('disconnected');
      } else {
        setBridgeStatus('error', 'Disconnected from AIRI');
        scheduleReconnect();
      }
    };
  }

  function disconnect(silent) {
    manualClose = true;
    clearTimers();
    stopLipSync();
    if (ws) {
      const sock = ws;
      ws = null;
      try { sock.close(1000, 'user-disconnect'); } catch {}
    }
    if (!silent) {
      setBridgeStatus('disconnected');
      pushLog('sys', 'disconnect', 'Disconnected');
    }
  }

  function sendText(text) {
    const clean = String(text || '').trim();
    if (!clean) return false;
    if (!ws || ws.readyState !== WebSocket.OPEN || status !== 'ready') {
      return false;
    }
    const payload = {
      text: clean,
      textRaw: clean,
      'stage-web': true
    };
    if (cfg.binding && cfg.binding.trim()) {
      payload.overrides = { binding: cfg.binding.trim() };
    }
    const ok = wsSend('input:text', payload);
    if (ok) {
      window.CSMStage?.setLiveStatus?.('AIRI Thinking…', 'live');
    }
    return ok;
  }

  // ---------- Modal UI ----------
  const modal = document.createElement('div');
  modal.id = 'airiModal';
  modal.innerHTML = `
    <div id="airiCard">
      <div class="airi-head">
        <div>
          <h3>AIRI Brain Bridge</h3>
          <p class="sub">Connect Makima 2.5D to <a href="https://github.com/moeru-ai/airi" target="_blank" rel="noopener">moeru-ai/airi</a> via WebSocket so AIRI drives her expressions, captions, and lip-sync.</p>
        </div>
        <span id="airiStatusPill" data-state="disconnected">Disconnected</span>
      </div>

      <label for="airiUrl">AIRI WebSocket URL</label>
      <input id="airiUrl" type="text" placeholder="ws://localhost:6121/ws" autocomplete="off">

      <div class="gc-grid-2">
        <div>
          <label for="airiToken">Auth Token (optional)</label>
          <input id="airiToken" type="password" placeholder="Leave blank if unset" autocomplete="off">
        </div>
        <div>
          <label for="airiModName">Module Name</label>
          <input id="airiModName" type="text" placeholder="makima-25d-stage" autocomplete="off">
        </div>
      </div>

      <div class="gc-grid-2">
        <div>
          <label for="airiLipMode">Lip-Sync Mode</label>
          <select id="airiLipMode">
            <option value="cadence">Cadence (pairs with AIRI TTS)</option>
            <option value="tts">Browser TTS + Lip-Sync</option>
            <option value="off">Off (use Mic Lip-Sync)</option>
          </select>
        </div>
        <div>
          <label for="airiBinding">Session Binding (optional)</label>
          <input id="airiBinding" type="text" placeholder="e.g. makima-room" autocomplete="off">
        </div>
      </div>

      <div class="airi-checks">
        <label class="airi-check"><input type="checkbox" id="airiAutoConnect"> Auto-connect on load</label>
        <label class="airi-check"><input type="checkbox" id="airiAutoReconnect"> Auto-reconnect</label>
      </div>

      <div class="airi-test-row">
        <input id="airiTestInput" type="text" placeholder="Send a test message to AIRI (input:text)…">
        <button id="airiTestSend" type="button" class="gc-btn-secondary">Send</button>
      </div>

      <div class="airi-log-wrap">
        <div class="airi-log-head">
          <span>Live AIRI Event Log</span>
          <button id="airiClearLog" type="button" class="airi-mini-link">Clear</button>
        </div>
        <div id="airiLog"><div class="airi-log-empty">Start AIRI (<code>pnpm dev</code> or <code>server-runtime</code> on port 6121) and click Connect.</div></div>
      </div>

      <div class="gc-modal-actions">
        <button id="airiCloseBtn" type="button" class="gc-btn-secondary">Close</button>
        <button id="airiSaveBtn" type="button" class="gc-btn-secondary">Save</button>
        <button id="airiConnectBtn" type="button" class="gc-btn-primary">Connect to AIRI</button>
      </div>
    </div>
  `;
  document.body.appendChild(modal);

  const urlInput = document.getElementById('airiUrl');
  const tokenInput = document.getElementById('airiToken');
  const modNameInput = document.getElementById('airiModName');
  const lipModeSel = document.getElementById('airiLipMode');
  const bindingInput = document.getElementById('airiBinding');
  const autoConnectCb = document.getElementById('airiAutoConnect');
  const autoReconnectCb = document.getElementById('airiAutoReconnect');
  const testInput = document.getElementById('airiTestInput');
  const logEl = document.getElementById('airiLog');

  function syncFormFromCfg() {
    cfg = loadCfg();
    urlInput.value = cfg.url;
    tokenInput.value = cfg.token || '';
    modNameInput.value = cfg.moduleName || DEFAULT_CFG.moduleName;
    lipModeSel.value = cfg.lipSyncMode || 'cadence';
    bindingInput.value = cfg.binding || '';
    autoConnectCb.checked = !!cfg.autoConnect;
    autoReconnectCb.checked = cfg.autoReconnect !== false;
  }

  function readFormIntoCfg() {
    cfg = {
      url: urlInput.value.trim() || DEFAULT_CFG.url,
      token: tokenInput.value.trim(),
      moduleName: modNameInput.value.trim() || DEFAULT_CFG.moduleName,
      binding: bindingInput.value.trim(),
      lipSyncMode: lipModeSel.value || 'cadence',
      autoConnect: !!autoConnectCb.checked,
      autoReconnect: !!autoReconnectCb.checked
    };
    saveCfg(cfg);
    return cfg;
  }

  function renderLog() {
    if (!logEl) return;
    if (!eventLog.length) {
      logEl.innerHTML = `<div class="airi-log-empty">Start AIRI (<code>pnpm dev</code> or <code>server-runtime</code> on port 6121) and click Connect.</div>`;
      return;
    }
    logEl.innerHTML = eventLog.map(item => `
      <div class="airi-log-row airi-log-${item.dir}">
        <span class="airi-log-time">${item.time}</span>
        <span class="airi-log-type">${escapeHtml(item.type)}</span>
        <span class="airi-log-msg">${escapeHtml(item.summary)}</span>
      </div>
    `).join('');
  }

  function openModal() {
    syncFormFromCfg();
    renderLog();
    modal.classList.add('open');
  }

  function closeModal() {
    modal.classList.remove('open');
  }

  // ---------- Wire Stage Controls ----------
  document.getElementById('airiBtn')?.addEventListener('click', openModal);
  document.getElementById('airiCloseBtn')?.addEventListener('click', closeModal);
  modal.addEventListener('click', (e) => { if (e.target === modal) closeModal(); });

  document.getElementById('airiSaveBtn')?.addEventListener('click', () => {
    readFormIntoCfg();
    pushLog('sys', 'saved', 'AIRI settings saved');
  });

  document.getElementById('airiConnectBtn')?.addEventListener('click', () => {
    if (status === 'disconnected' || status === 'error') {
      readFormIntoCfg();
      connect();
    } else {
      disconnect(false);
    }
  });

  document.getElementById('airiClearLog')?.addEventListener('click', () => {
    eventLog.length = 0;
    renderLog();
  });

  function handleTestSend() {
    const txt = testInput.value.trim();
    if (!txt) return;
    if (sendText(txt)) {
      testInput.value = '';
    } else {
      pushLog('err', 'send', 'Not connected to AIRI yet');
    }
  }
  document.getElementById('airiTestSend')?.addEventListener('click', handleTestSend);
  testInput?.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') { e.preventDefault(); handleTestSend(); }
  });

  // Intercept stage chat bar (#gcTextRow) when AIRI is connected
  const textRow = document.getElementById('gcTextRow');
  const textInput = document.getElementById('gcTextInput');
  textRow?.addEventListener('submit', (e) => {
    if (status !== 'ready') return;
    const txt = textInput?.value?.trim();
    if (!txt) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    if (sendText(txt)) {
      textInput.value = '';
    }
  }, true);

  window.addEventListener('beforeunload', () => disconnect(true));

  // Public API
  window.AiriBridge = {
    connect,
    disconnect: () => disconnect(false),
    sendText,
    openSettings: openModal,
    isConnected: () => status === 'ready',
    getStatus: () => status,
    getConfig: () => loadCfg()
  };

  syncFormFromCfg();
  setBridgeStatus('disconnected');
  if (cfg.autoConnect) {
    setTimeout(() => connect(), 600);
  }
})();
