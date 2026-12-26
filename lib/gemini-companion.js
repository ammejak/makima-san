/* Makima Gemini Live Companion — English Default + Screen Share Watch-Along + Auto Expressions + Smart Memory */
(function () {
  'use strict';

  const LS_CFG_KEY = 'makima_gc_cfg_v5';
  const LS_MEM_KEY = 'makima_gc_memory_v1';
  const LS_FACTS_KEY = 'makima_gc_facts_v1';
  const MAX_STORED_TURNS = 300;
  const INJECT_RECENT_TURNS = 20;
  const MAX_FACTS = 25;

  const MODELS = [
    { id: 'models/gemini-2.5-flash-native-audio-preview-12-2025', label: 'Gemini 2.5 Flash Native Audio (Recommended)' },
    { id: 'models/gemini-3.8-live', label: 'Gemini 3.8 Live' },
    { id: 'models/gemini-2.0-flash-live-001', label: 'Gemini 2.0 Flash Live (Fallback)' }
  ];
  const LANGUAGES = [
    { id: 'English', label: 'English (Default)' },
    { id: 'Auto', label: 'Auto-detect (Any language)' },
    { id: 'Malay', label: 'Bahasa Melayu' },
    { id: 'Japanese', label: 'Japanese (日本語)' },
    { id: 'Chinese', label: 'Chinese (中文)' }
  ];
  const DEFAULT_CFG = {
    apiKey: '',
    model: MODELS[0].id,
    language: 'English',
    voice: 'Aoede',
    persona: 'You are Makima from Chainsaw Man, leader of Public Safety Special Division 4 in Tokyo. Speak with calm, warm, slightly enigmatic composure. Keep replies short, natural, and conversational (1-2 sentences) so voice chat and movie watch-alongs feel snappy.',
    pinnedNotes: '',
    gistId: '',
    gistToken: ''
  };

  function loadCfg() {
    try {
      const v5 = localStorage.getItem(LS_CFG_KEY);
      const prev = JSON.parse(
        v5 ||
        localStorage.getItem('makima_gc_cfg_v4') ||
        localStorage.getItem('makima_gc_cfg_v3') ||
        localStorage.getItem('makima_gc_cfg_v2') ||
        localStorage.getItem('makima_gc_cfg_v1') || '{}'
      );
      return Object.assign({}, DEFAULT_CFG, prev, {
        model: MODELS.some(m => m.id === prev.model) ? prev.model : DEFAULT_CFG.model,
        language: v5 && LANGUAGES.some(l => l.id === prev.language) ? prev.language : 'English'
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
    updateMemoryStats();
  }

  function loadFacts() {
    try {
      const arr = JSON.parse(localStorage.getItem(LS_FACTS_KEY) || '[]');
      return Array.isArray(arr) ? arr : [];
    } catch { return []; }
  }
  function saveFacts(arr) {
    const clean = [];
    const seen = new Set();
    for (const item of arr) {
      const txt = String(typeof item === 'string' ? item : item?.text || '').trim();
      const key = txt.toLowerCase();
      if (txt && !seen.has(key)) {
        seen.add(key);
        clean.push({ text: txt, ts: item?.ts || new Date().toISOString() });
      }
    }
    localStorage.setItem(LS_FACTS_KEY, JSON.stringify(clean.slice(-MAX_FACTS)));
    updateMemoryStats();
  }

  const FACT_PATTERNS = [
    /\b(?:my name is|call me|i'?m called)\s+([a-z0-9][a-z0-9\s'-]{1,30})/i,
    /\b(?:i live in|i'?m from|i am from)\s+([a-z][a-z\s,'-]{1,36})/i,
    /\b(?:i work as|my job is|i study)\s+([^.!?\n]{2,50})/i,
    /\b(?:my favorite|i really like|i love)\s+([^.!?\n]{2,50})/i,
    /\b(?:remember that|don'?t forget(?: that)?)\s+([^.!?\n]{3,80})/i
  ];
  function extractDurableFact(text) {
    const clean = String(text || '').trim();
    if (clean.length < 6 || clean.length > 220) return null;
    for (const re of FACT_PATTERNS) {
      if (re.test(clean)) return clean.replace(/\s+/g, ' ').slice(0, 120);
    }
    return null;
  }

  function appendMemory(role, text) {
    const clean = String(text || '').trim();
    if (!clean) return;
    const mem = loadMemory();
    const last = mem[mem.length - 1];
    if (last && last.role === role && last.text === clean) return;
    mem.push({ role, text: clean, ts: new Date().toISOString() });
    saveMemory(mem);
    if (role === 'user') {
      const fact = extractDurableFact(clean);
      if (fact) {
        const facts = loadFacts();
        facts.push({ text: fact, ts: new Date().toISOString() });
        saveFacts(facts);
      }
    }
    scheduleGistPush();
  }

  // ---------- Private GitHub Gist Shared Memory Sync ----------
  const GIST_FILENAME = 'makima-memory.json';
  let gistPushTimer = 0;
  let gistSyncBusy = false;

  function mergeMemoryLists(localArr, remoteArr) {
    const merged = [...(Array.isArray(remoteArr) ? remoteArr : []), ...(Array.isArray(localArr) ? localArr : [])];
    const seen = new Set();
    const out = [];
    for (const m of merged) {
      if (!m || !m.text) continue;
      const key = `${m.role}|${String(m.text).trim()}|${String(m.ts || '').slice(0, 19)}`;
      if (seen.has(key)) continue;
      seen.add(key);
      out.push({ role: m.role === 'user' ? 'user' : 'model', text: String(m.text).trim(), ts: m.ts || new Date().toISOString() });
    }
    out.sort((a, b) => String(a.ts).localeCompare(String(b.ts)));
    return out.slice(-MAX_STORED_TURNS);
  }

  function mergeFactsLists(localArr, remoteArr) {
    const merged = [...(Array.isArray(remoteArr) ? remoteArr : []), ...(Array.isArray(localArr) ? localArr : [])];
    const seen = new Set();
    const out = [];
    for (const f of merged) {
      const txt = String(typeof f === 'string' ? f : f?.text || '').trim();
      const key = txt.toLowerCase();
      if (!txt || seen.has(key)) continue;
      seen.add(key);
      out.push({ text: txt, ts: f?.ts || new Date().toISOString() });
    }
    return out.slice(-MAX_FACTS);
  }

  function setGistStatus(msg) {
    const el = document.getElementById('gcGistStatus');
    if (el) el.textContent = msg;
  }

  async function pullFromGist(silent = true) {
    const c = loadCfg();
    if (!c.gistId || !c.gistToken || gistSyncBusy) return false;
    gistSyncBusy = true;
    try {
      const r = await fetch(`https://api.github.com/gists/${encodeURIComponent(c.gistId)}`, {
        headers: {
          Authorization: `Bearer ${c.gistToken}`,
          Accept: 'application/vnd.github+json'
        },
        cache: 'no-store'
      });
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      const gist = await r.json();
      const file = gist.files?.[GIST_FILENAME] || Object.values(gist.files || {})[0];
      if (file?.content) {
        const data = JSON.parse(file.content);
        const mergedMem = mergeMemoryLists(loadMemory(), data.memory);
        const mergedFacts = mergeFactsLists(loadFacts(), data.facts);
        saveMemory(mergedMem);
        saveFacts(mergedFacts);
        if (typeof data.pinnedNotes === 'string' && data.pinnedNotes.trim() && !c.pinnedNotes.trim()) {
          c.pinnedNotes = data.pinnedNotes;
          saveCfg(c);
          if (notesInput) notesInput.value = c.pinnedNotes;
        }
      }
      setGistStatus(`Synced · ${new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`);
      if (!silent) showSubtitle(`Synced shared memory from GitHub Gist (${loadMemory().length} msgs, ${loadFacts().length} facts).`);
      return true;
    } catch (err) {
      setGistStatus('Sync error: ' + err.message);
      if (!silent) showSubtitle('Gist sync failed: ' + err.message, true);
      return false;
    } finally {
      gistSyncBusy = false;
    }
  }

  async function pushToGist(silent = true) {
    const c = loadCfg();
    if (!c.gistId || !c.gistToken) return false;
    try {
      // Pull & merge first so Discord bot turns are never overwritten
      await pullFromGist(true);
      const latest = loadCfg();
      const payload = {
        version: 2,
        updatedAt: new Date().toISOString(),
        pinnedNotes: latest.pinnedNotes || '',
        facts: loadFacts(),
        memory: loadMemory()
      };
      const r = await fetch(`https://api.github.com/gists/${encodeURIComponent(c.gistId)}`, {
        method: 'PATCH',
        headers: {
          Authorization: `Bearer ${c.gistToken}`,
          Accept: 'application/vnd.github+json',
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({
          files: {
            [GIST_FILENAME]: { content: JSON.stringify(payload, null, 2) }
          }
        })
      });
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      setGistStatus(`Synced · ${new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`);
      if (!silent) showSubtitle('Pushed shared memory to GitHub Gist.');
      return true;
    } catch (err) {
      setGistStatus('Sync error: ' + err.message);
      if (!silent) showSubtitle('Gist push failed: ' + err.message, true);
      return false;
    }
  }

  function scheduleGistPush() {
    clearTimeout(gistPushTimer);
    gistPushTimer = setTimeout(() => { pushToGist(true); }, 1200);
  }

  async function createPrivateGist() {
    const token = (document.getElementById('gcGistToken')?.value || loadCfg().gistToken || '').trim();
    if (!token) {
      showSubtitle('Paste a GitHub Personal Access Token (with Gist permission) first.', true);
      return;
    }
    setGistStatus('Creating private Gist…');
    try {
      const payload = {
        version: 2,
        updatedAt: new Date().toISOString(),
        pinnedNotes: notesInput?.value?.trim() || loadCfg().pinnedNotes || '',
        facts: loadFacts(),
        memory: loadMemory()
      };
      const r = await fetch('https://api.github.com/gists', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          Accept: 'application/vnd.github+json',
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({
          description: 'Makima Shared Memory (Web + Discord Bot)',
          public: false,
          files: {
            [GIST_FILENAME]: { content: JSON.stringify(payload, null, 2) }
          }
        })
      });
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      const created = await r.json();
      const idInput = document.getElementById('gcGistId');
      if (idInput) idInput.value = created.id;
      const cur = loadCfg();
      cur.gistId = created.id;
      cur.gistToken = token;
      saveCfg(cur);
      setGistStatus(`Created private Gist: ${created.id.slice(0, 8)}…`);
      showSubtitle(`Created private Gist (${created.id}). Copy this Gist ID into discord-bot/.env!`);
    } catch (err) {
      setGistStatus('Create failed: ' + err.message);
      showSubtitle('Could not create Gist: ' + err.message, true);
    }
  }

  function buildSystemInstruction(c) {
    const parts = [];
    if (c.language && c.language !== 'Auto') {
      parts.push(
        `LANGUAGE PREFERENCE: Default to ${c.language}, and switch naturally if the user speaks or asks for another language.`
      );
    }
    parts.push(c.persona || DEFAULT_CFG.persona);
    parts.push(
      'If video frames of a shared screen or movie are sent, you are watching together with the user—comment naturally on scenes, characters, or moments when they ask or react.'
    );
    if (c.pinnedNotes && c.pinnedNotes.trim()) {
      parts.push(`Pinned facts & rules from the user:\n${c.pinnedNotes.trim()}`);
    }
    const facts = loadFacts();
    if (facts.length > 0) {
      parts.push(`Remembered long-term facts about the user:\n${facts.map(f => '- ' + f.text).join('\n')}`);
    }
    const mem = loadMemory();
    if (mem.length > 0) {
      const recent = mem.slice(-INJECT_RECENT_TURNS)
        .map(m => `${m.role === 'user' ? 'User' : 'Makima'}: ${m.text}`)
        .join('\n');
      parts.push(
        `Recent conversation memory (use naturally for continuity without repeating verbatim):\n${recent}`
      );
    }
    return parts.join('\n\n');
  }

  function estimateTokens(str) {
    return Math.ceil(String(str || '').length / 4);
  }

  // Automatically pick Makima's facial expression based on her spoken/text answer
  let lastExprApplied = '';
  function reactExpressionFromAnswer(text) {
    const s = String(text || '').toLowerCase();
    if (s.length < 4 || !window.CSMStage?.applyPreset) return;

    let expr = 'neutral';
    if (/\bbang\b/.test(s)) {
      expr = 'smile';
      if (lastExprApplied !== 'bang') {
        lastExprApplied = 'bang';
        window.CSMStage.triggerBang?.();
        window.CSMStage.applyPreset('smile');
      }
      return;
    } else if (/\b(wink|secret|between us|teas|good boy|woof|reward|hehe|playful|cheeky)\b/.test(s)) {
      expr = 'winkL';
    } else if (/\b(oh\?|what\?!|wait|wow|whoa|really\?|unexpected|no way|seriously|surpris)\b|[?!]{2}/.test(s)) {
      expr = 'surprise';
    } else if (/\b(quiet|silence|enough|stop|disappoint|corpse|boring|foolish|don'?t|never|orders|annoy|pathetic)\b/.test(s)) {
      expr = 'jito';
    } else if (/\b(watch|watching|scene|movie|interesting|curious|control|listen|hmm|look closely|cinematography|dark)\b/.test(s)) {
      expr = 'usume';
    } else if (/\b(glad|happy|smile|great|nice|wonderful|love|lovely|haha|fun|good|sweet|thank|enjoy|welcome|cute)\b/.test(s)) {
      expr = 'smile';
    }

    if (expr !== lastExprApplied) {
      lastExprApplied = expr;
      window.CSMStage.applyPreset(expr);
    }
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
  let memTab = 'facts';

  // Screen Share / Movie Watch-Along State
  let screenStream = null;
  let screenTimer = 0;
  const screenCanvas = document.createElement('canvas');
  const screenCtx = screenCanvas.getContext('2d');

  // Screen Share PiP Preview
  const screenPip = document.createElement('div');
  screenPip.id = 'gcScreenPip';
  screenPip.innerHTML = `
    <video id="gcScreenVideo" autoplay muted playsinline></video>
    <div class="gc-pip-bar">
      <span>● Watching Screen</span>
      <button id="gcStopScreen" type="button">Stop</button>
    </div>
  `;
  document.body.appendChild(screenPip);
  const screenVideo = document.getElementById('gcScreenVideo');

  // Settings Modal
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
      <label for="gcPersona">Personality & Style Rules</label>
      <textarea id="gcPersona"></textarea>
      <label for="gcNotes">Pinned Memory</label>
      <textarea id="gcNotes"></textarea>
      <div class="gc-mem-box">
        <div class="gc-mem-head">
          <span>Persistent Memory</span>
          <span id="gcMemCount">0 msgs · 0 facts</span>
        </div>
        <div class="gc-mem-btns">
          <button id="gcOpenMemMgr" type="button">Manage Memory</button>
          <button id="gcExportMem" type="button">Export JSON</button>
          <button id="gcImportMem" type="button">Import JSON</button>
          <button id="gcClearMem" type="button" class="danger">Clear</button>
        </div>
        <input id="gcImportFile" type="file" accept=".json,application/json" hidden>
      </div>
      <div class="gc-mem-box">
        <div class="gc-mem-head">
          <span>Shared Memory Sync (Web ↔ Discord Bot)</span>
          <span id="gcGistStatus">Not configured</span>
        </div>
        <label for="gcGistToken" style="margin-top:4px">GitHub Token (Gist permission)</label>
        <input id="gcGistToken" type="password" placeholder="ghp_... or github_pat_..." autocomplete="off">
        <label for="gcGistId">Private Gist ID</label>
        <input id="gcGistId" type="text" placeholder="Leave blank and click Create Private Gist" autocomplete="off">
        <div class="gc-mem-btns" style="margin-top:10px">
          <button id="gcCreateGist" type="button">Create Private Gist</button>
          <button id="gcSyncGist" type="button">Sync Now</button>
        </div>
      </div>
      <div class="gc-actions">
        <button id="gcClose" type="button">Cancel</button>
        <button id="gcSave" type="button">Save</button>
      </div>
    </div>
  `;
  document.body.appendChild(modal);

  // Dedicated Memory Manager Modal
  const memModal = document.createElement('div');
  memModal.id = 'gcMemModal';
  memModal.innerHTML = `
    <div id="gcMemCard" role="dialog" aria-modal="true" aria-label="Memory Manager">
      <div class="csm-modal-head" style="margin-bottom:2px">
        <div>
          <div class="csm-modal-eyebrow">Persistent Context</div>
          <h3>Makima Memory</h3>
        </div>
        <button class="csm-modal-close" id="gcMemClose" type="button" aria-label="Close">✕</button>
      </div>
      <div class="gc-mem-stats" id="gcMemStats"></div>
      <div class="gc-mem-tabs">
        <button type="button" class="gc-mem-tab active" data-mem-tab="facts">Long-Term Facts</button>
        <button type="button" class="gc-mem-tab" data-mem-tab="turns">Recent Conversation</button>
      </div>
      <form class="gc-mem-add" id="gcFactForm" autocomplete="off">
        <input id="gcFactInput" type="text" placeholder="Add a fact Makima should remember…">
        <button type="submit">Add</button>
      </form>
      <div class="gc-mem-list" id="gcMemList"></div>
      <div class="gc-mem-btns">
        <button id="gcMemExport2" type="button">Export Backup</button>
        <button id="gcMemImport2" type="button">Import Backup</button>
        <button id="gcMemClear2" type="button" class="danger">Clear All</button>
      </div>
    </div>
  `;
  document.body.appendChild(memModal);

  // Discord & Movie Watch-Along Modal
  const discordModal = document.createElement('div');
  discordModal.id = 'gcDiscordModal';
  discordModal.className = '';
  discordModal.style.cssText = 'position:fixed;inset:0;z-index:10012;display:none;align-items:center;justify-content:center;padding:16px;background:rgba(8,4,8,0.74);backdrop-filter:blur(12px);-webkit-backdrop-filter:blur(12px);font-family:var(--csm-sans);';
  discordModal.innerHTML = `
    <div class="csm-modal" role="dialog" aria-modal="true" aria-label="Discord & Watch Together">
      <div class="csm-modal-head">
        <div>
          <div class="csm-modal-eyebrow">Discord & Movie Night</div>
          <h3>Watch Together & Discord Bot</h3>
        </div>
        <button class="csm-modal-close" id="gcDiscordClose" type="button" aria-label="Close">✕</button>
      </div>
      <div class="csm-section-label">Option 1 · Instant Browser Watch-Along</div>
      <p style="margin:0 0 12px;font-size:12.5px;color:var(--csm-muted);line-height:1.5;">
        Share your <b>Discord window</b>, <b>Netflix / YouTube / anime player</b>, or screen directly here. Makima sees live frames (~1 fps), talks with you in real time, and changes her facial expression to match every reaction.
      </p>
      <div class="csm-pill-grid" style="margin-bottom:14px;">
        <button type="button" class="csm-chip active" id="gcDiscordShareNow">🖥 Share Discord / Movie Screen</button>
      </div>
      <div class="csm-section-label">Option 2 · Join Discord Voice Channel (Bot)</div>
      <p style="margin:0 0 10px;font-size:12.5px;color:var(--csm-muted);line-height:1.5;">
        A ready-to-run Node.js Discord Voice Bot is included in the repository under <code>discord-bot/</code> so Makima can join your Discord voice channel directly:
      </p>
      <ul class="csm-guide-list" style="margin-bottom:12px;">
        <li><b>!join</b><span>Makima joins your current Discord voice channel</span></li>
        <li><b>!watch &lt;movie&gt;</b><span>Start movie watch-along mode in voice + text</span></li>
        <li><b>!makima &lt;msg&gt;</b><span>Chat or send a movie screenshot attachment</span></li>
        <li><b>!leave</b><span>Disconnect Makima from voice</span></li>
      </ul>
      <p style="margin:0;font-size:11.5px;color:var(--csm-muted);line-height:1.5;">
        Setup: copy <code>discord-bot/.env.example</code> to <code>.env</code>, add your <code>DISCORD_TOKEN</code> &amp; <code>GEMINI_API_KEY</code>, then run <code>cd discord-bot &amp;&amp; npm install &amp;&amp; npm start</code>.
      </p>
    </div>
  `;
  document.body.appendChild(discordModal);

  const callBtn = document.getElementById('gcCallBtn');
  const muteBtn = document.getElementById('gcMuteBtn');
  const screenBtn = document.getElementById('gcScreenBtn');
  const discordBtn = document.getElementById('gcDiscordBtn');
  const chatToggle = document.getElementById('gcChatToggle');
  const textRow = document.getElementById('gcTextRow');
  const textInput = document.getElementById('gcTextInput');
  const settingsBtn = document.getElementById('gcSettingsBtn');
  const memoryNavBtn = document.getElementById('gcMemoryBtn');
  const keyInput = document.getElementById('gcKey');
  const langSel = document.getElementById('gcLang');
  const modelSel = document.getElementById('gcModel');
  const voiceSel = document.getElementById('gcVoice');
  const personaInput = document.getElementById('gcPersona');
  const notesInput = document.getElementById('gcNotes');
  const memCountEl = document.getElementById('gcMemCount');
  const importFileEl = document.getElementById('gcImportFile');
  const memStatsEl = document.getElementById('gcMemStats');
  const memListEl = document.getElementById('gcMemList');
  const factForm = document.getElementById('gcFactForm');
  const factInput = document.getElementById('gcFactInput');

  function updateMemoryStats() {
    const mem = loadMemory();
    const facts = loadFacts();
    const toks = estimateTokens(buildSystemInstruction(loadCfg()));
    if (memCountEl) {
      memCountEl.textContent = `${mem.length} msgs · ${facts.length} facts · ~${toks} tok`;
    }
    if (memStatsEl) {
      memStatsEl.innerHTML = `
        <span>Stored: <b>${mem.length}</b>/${MAX_STORED_TURNS} msgs · <b>${facts.length}</b> facts</span>
        <span>Sent on connect: last <b>${Math.min(mem.length, INJECT_RECENT_TURNS)}</b> + facts (<b>~${toks}</b> tokens)</span>
      `;
    }
    if (memModal.classList.contains('open')) renderMemList();
  }

  function escapeHtml(s) {
    return String(s || '').replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
  }

  function renderMemList() {
    factForm.style.display = memTab === 'facts' ? 'flex' : 'none';
    if (memTab === 'facts') {
      const facts = loadFacts();
      if (!facts.length) {
        memListEl.innerHTML = `<div class="gc-mem-item"><span style="color:var(--csm-muted)">No long-term facts yet. Add one above or mention details in chat.</span></div>`;
        return;
      }
      memListEl.innerHTML = facts.map((f, i) => `
        <div class="gc-mem-item">
          <div>
            <div class="gc-mem-item-meta">Fact #${i + 1}</div>
            <div>${escapeHtml(f.text)}</div>
          </div>
          <button class="gc-mem-del" type="button" data-del-fact="${i}" title="Delete fact">✕</button>
        </div>
      `).reverse().join('');
      memListEl.querySelectorAll('[data-del-fact]').forEach(b => b.addEventListener('click', () => {
        const arr = loadFacts();
        arr.splice(Number(b.dataset.delFact), 1);
        saveFacts(arr);
      }));
    } else {
      const mem = loadMemory();
      if (!mem.length) {
        memListEl.innerHTML = `<div class="gc-mem-item"><span style="color:var(--csm-muted)">No saved conversation messages yet.</span></div>`;
        return;
      }
      memListEl.innerHTML = mem.map((m, i) => `
        <div class="gc-mem-item">
          <div>
            <div class="gc-mem-item-meta">${m.role === 'user' ? 'You' : 'Makima'} · ${m.ts ? m.ts.slice(0, 16).replace('T', ' ') : ''}</div>
            <div>${escapeHtml(m.text)}</div>
          </div>
          <button class="gc-mem-del" type="button" data-del-turn="${i}" title="Delete message">✕</button>
        </div>
      `).reverse().join('');
      memListEl.querySelectorAll('[data-del-turn]').forEach(b => b.addEventListener('click', () => {
        const arr = loadMemory();
        arr.splice(Number(b.dataset.delTurn), 1);
        saveMemory(arr);
      }));
    }
  }

  function openMemoryManager() {
    modal.classList.remove('open');
    discordModal.style.display = 'none';
    memModal.classList.add('open');
    updateMemoryStats();
    renderMemList();
  }

  updateMemoryStats();

  function setStatus(txt, state = '') {
    if (window.CSMStage) window.CSMStage.setLiveStatus(txt === 'Ready' ? '' : txt, state);
    document.body.classList.toggle('gc-speaking', state === 'speaking');
  }

  function showSubtitle(txt, isError = false) {
    if (!txt) return;
    if (window.CSMStage) window.CSMStage.say(txt, [], isError);
  }

  let lastMouthVal = -1;
  function setMouth(val) {
    const el = document.getElementById('pMouthOpen');
    if (!el) return;
    const clamped = Math.max(0, Math.min(1, val));
    if (Math.abs(clamped - lastMouthVal) < 0.03 && !(clamped === 0 && lastMouthVal !== 0)) return;
    lastMouthVal = clamped;
    el.value = clamped.toFixed(2);
    el.dispatchEvent(new Event('input', { bubbles: true }));
  }

  function ensureStillForLive() {
    if (window.CSMStage?.keepMakimaStill) window.CSMStage.keepMakimaStill();
  }

  // ---------- Live Screen Share / Movie Watch-Along ----------
  function stopScreenShare() {
    if (screenTimer) { clearInterval(screenTimer); screenTimer = 0; }
    if (screenStream) {
      screenStream.getTracks().forEach(t => t.stop());
      screenStream = null;
    }
    if (screenVideo) screenVideo.srcObject = null;
    screenPip.classList.remove('active');
    screenBtn?.classList.remove('active');
  }

  function sendScreenFrame() {
    if (!screenStream || !ws || ws.readyState !== WebSocket.OPEN || !setupReady) return;
    const vw = screenVideo.videoWidth;
    const vh = screenVideo.videoHeight;
    if (!vw || !vh) return;
    const maxDim = 640;
    const scale = Math.min(1, maxDim / Math.max(vw, vh));
    screenCanvas.width = Math.max(2, Math.round(vw * scale));
    screenCanvas.height = Math.max(2, Math.round(vh * scale));
    screenCtx.drawImage(screenVideo, 0, 0, screenCanvas.width, screenCanvas.height);
    const dataUrl = screenCanvas.toDataURL('image/jpeg', 0.6);
    const b64 = dataUrl.split(',')[1];
    if (!b64) return;
    ws.send(JSON.stringify({
      realtimeInput: {
        video: {
          data: b64,
          mimeType: 'image/jpeg'
        }
      }
    }));
  }

  async function startScreenShare() {
    if (screenStream) { stopScreenShare(); return; }
    if (!navigator.mediaDevices?.getDisplayMedia) {
      showSubtitle('Screen sharing is supported on desktop browsers (Chrome, Edge, Safari, Firefox).', true);
      return;
    }
    try {
      screenStream = await navigator.mediaDevices.getDisplayMedia({
        video: { frameRate: { ideal: 2, max: 5 } },
        audio: false
      });
      screenVideo.srcObject = screenStream;
      screenPip.classList.add('active');
      screenBtn?.classList.add('active');
      screenStream.getVideoTracks()[0]?.addEventListener('ended', stopScreenShare);

      // Connect Gemini Live automatically if not already live
      if (!ws || !setupReady) {
        await startCall();
        for (let i = 0; i < 35 && !setupReady; i++) await new Promise(r => setTimeout(r, 150));
      }
      if (ws && ws.readyState === WebSocket.OPEN && setupReady) {
        sendScreenFrame();
        screenTimer = setInterval(sendScreenFrame, 2000);
        window.CSMStage?.applyPreset?.('usume');
        showSubtitle('Watching your screen with you. Tell me what we’re watching.');
      }
    } catch (err) {
      stopScreenShare();
      if (err && err.name !== 'NotAllowedError') {
        showSubtitle('Screen share error: ' + (err.message || err), true);
      }
    }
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
    if (nextPlayTime < now) nextPlayTime = now + 0.03;
    src.start(nextPlayTime);
    activeSources.push(src);
    nextPlayTime += buf.duration;
    if (!speaking) {
      speaking = true;
      setStatus('Speaking', 'speaking');
    }
  }

  function startLipLoop() {
    const data = new Uint8Array(analyser.fftSize);
    let lastTick = 0;
    const loop = (ts) => {
      if (!analyser) return;
      // ~24fps lip-sync sampling keeps CPU & WebGL super smooth without losing natural mouth motion
      if (ts - lastTick >= 40) {
        lastTick = ts;
        analyser.getByteTimeDomainData(data);
        let sum = 0;
        for (let i = 0; i < data.length; i++) {
          const d = (data[i] - 128) / 128;
          sum += d * d;
        }
        const rms = Math.sqrt(sum / data.length);
        const mouth = Math.min(1, Math.max(0, (rms - 0.012) * 7.0));
        setMouth(mouth);
        if (speaking && audioCtx && audioCtx.currentTime > nextPlayTime + 0.16) {
          speaking = false;
          setMouth(0);
          if (ws && ws.readyState === WebSocket.OPEN && setupReady) setStatus('Listening', 'live');
        }
      }
      lipRaf = requestAnimationFrame(loop);
    };
    lipRaf = requestAnimationFrame(loop);
  }

  function attachMicPipeline() {
    if (!audioCtx || !micStream) return;
    micSource = audioCtx.createMediaStreamSource(micStream);
    // 2048-sample buffer cuts voice round-trip latency in half compared to 4096
    micProc = audioCtx.createScriptProcessor(2048, 1, 1);
    silentGain = audioCtx.createGain();
    silentGain.gain.value = 0;

    let lastRing = 0;
    micProc.onaudioprocess = (e) => {
      if (!ws || ws.readyState !== WebSocket.OPEN || !setupReady || muted) {
        if (callBtn && lastRing !== 0) {
          lastRing = 0;
          callBtn.style.setProperty('--mic-ring', '0');
        }
        return;
      }
      const input = e.inputBuffer.getChannelData(0);
      let sum = 0;
      for (let i = 0; i < input.length; i += 8) sum += input[i] * input[i];
      const rms = Math.sqrt(sum / (input.length / 8));
      const ring = Math.round(Math.min(1, rms * 10) * 10) / 10;
      if (callBtn && ring !== lastRing) {
        lastRing = ring;
        callBtn.style.setProperty('--mic-ring', String(ring));
      }

      const b64 = downsampleTo16kB64(input, audioCtx.sampleRate);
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

  function flushTranscripts() {
    if (currentInText.trim()) {
      appendMemory('user', currentInText);
      currentInText = '';
    }
    if (currentOutText.trim()) {
      reactExpressionFromAnswer(currentOutText);
      appendMemory('model', currentOutText);
      currentOutText = '';
    }
  }

  window.addEventListener('pagehide', () => { flushTranscripts(); stopScreenShare(); });
  window.addEventListener('beforeunload', flushTranscripts);

  async function startCall() {
    cfg = loadCfg();
    if (!cfg.apiKey) {
      openSettings();
      showSubtitle('Add your Gemini API key in Settings to start live voice chat.', true);
      return;
    }
    try {
      ensureStillForLive();
      setStatus('Connecting…');
      await pullFromGist(true);
      cfg = loadCfg();
      setupReady = false;
      currentOutText = '';
      currentInText = '';
      lastExprApplied = '';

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
            if (callBtn) {
              callBtn.textContent = 'End Live';
              callBtn.classList.add('live');
            }
            if (muteBtn) muteBtn.hidden = false;
            setStatus('Listening', 'live');
            const memLen = loadMemory().length;
            const factLen = loadFacts().length;
            showSubtitle(memLen > 0 || factLen > 0
              ? `Connected (${cfg.language}) · Loaded ${memLen} messages & ${factLen} facts.`
              : `Connected (${cfg.language}) · Speak whenever you’re ready.`
            );
            return;
          }

          if (msg.serverContent?.interrupted) {
            stopQueuedAudio();
            flushTranscripts();
            setStatus('Listening', 'live');
            return;
          }

          const inTx = msg.serverContent?.inputTranscription?.text;
          if (inTx) currentInText += inTx;

          const outTx = msg.serverContent?.outputTranscription?.text;
          if (outTx) {
            if (currentInText.trim()) {
              appendMemory('user', currentInText);
              currentInText = '';
            }
            currentOutText += outTx;
            showSubtitle(currentOutText.trim());
            reactExpressionFromAnswer(currentOutText);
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
        showSubtitle('WebSocket error — check your API key or try another Live Model in Settings.', true);
      };

      ws.onclose = (ev) => {
        flushTranscripts();
        const hadReason = ev && ev.code && ev.code !== 1000 && ev.code !== 1005;
        stopCall();
        if (hadReason) {
          setStatus('Disconnected', 'error');
          showSubtitle(`Disconnected (${ev.code}${ev.reason ? ': ' + ev.reason : ''}). Try switching Live Model in Settings.`, true);
        }
      };
    } catch (err) {
      console.error(err);
      stopCall();
      setStatus('Mic error', 'error');
      showSubtitle('Could not access microphone: ' + (err.message || err), true);
    }
  }

  function stopCall() {
    flushTranscripts();
    stopScreenShare();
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
    if (callBtn) {
      callBtn.style.setProperty('--mic-ring', '0');
      callBtn.textContent = 'Talk · Live 🎙';
      callBtn.classList.remove('live');
    }
    if (muteBtn) muteBtn.hidden = true;
    setStatus('Ready');
  }

  function openSettings() {
    cfg = loadCfg();
    keyInput.value = cfg.apiKey;
    langSel.value = cfg.language;
    modelSel.value = cfg.model;
    voiceSel.value = cfg.voice;
    personaInput.value = cfg.persona;
    notesInput.value = cfg.pinnedNotes || '';
    const gt = document.getElementById('gcGistToken');
    const gi = document.getElementById('gcGistId');
    if (gt) gt.value = cfg.gistToken || '';
    if (gi) gi.value = cfg.gistId || '';
    setGistStatus(cfg.gistId && cfg.gistToken ? 'Connected' : 'Not configured');
    updateMemoryStats();
    modal.classList.add('open');
  }

  function exportBackup() {
    const c = loadCfg();
    const payload = {
      version: 2,
      exportedAt: new Date().toISOString(),
      settings: {
        language: c.language,
        voice: c.voice,
        model: c.model,
        persona: c.persona,
        pinnedNotes: c.pinnedNotes || ''
      },
      facts: loadFacts(),
      memory: loadMemory()
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `makima-memory-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1500);
    showSubtitle(`Exported ${payload.memory.length} messages & ${payload.facts.length} facts to JSON.`);
  }

  function clearAllMemory() {
    if (!confirm('Clear all saved Makima conversation memory and long-term facts on this device?')) return;
    saveMemory([]);
    saveFacts([]);
    showSubtitle('Conversation memory & facts cleared.');
  }

  document.getElementById('gcExportMem')?.addEventListener('click', exportBackup);
  document.getElementById('gcMemExport2')?.addEventListener('click', exportBackup);
  document.getElementById('gcImportMem')?.addEventListener('click', () => importFileEl?.click());
  document.getElementById('gcMemImport2')?.addEventListener('click', () => importFileEl?.click());
  document.getElementById('gcClearMem')?.addEventListener('click', clearAllMemory);
  document.getElementById('gcMemClear2')?.addEventListener('click', clearAllMemory);
  document.getElementById('gcOpenMemMgr')?.addEventListener('click', openMemoryManager);
  memoryNavBtn?.addEventListener('click', openMemoryManager);

  screenBtn?.addEventListener('click', startScreenShare);
  document.getElementById('gcStopScreen')?.addEventListener('click', stopScreenShare);
  discordBtn?.addEventListener('click', () => { discordModal.style.display = 'flex'; });
  document.getElementById('gcDiscordClose')?.addEventListener('click', () => { discordModal.style.display = 'none'; });
  discordModal.addEventListener('click', e => { if (e.target === discordModal) discordModal.style.display = 'none'; });
  document.getElementById('gcDiscordShareNow')?.addEventListener('click', () => {
    discordModal.style.display = 'none';
    startScreenShare();
  });

  document.getElementById('gcMemClose')?.addEventListener('click', () => memModal.classList.remove('open'));
  memModal.addEventListener('click', e => { if (e.target === memModal) memModal.classList.remove('open'); });
  memModal.querySelectorAll('[data-mem-tab]').forEach(b => {
    b.addEventListener('click', () => {
      memTab = b.dataset.memTab;
      memModal.querySelectorAll('[data-mem-tab]').forEach(x => x.classList.toggle('active', x === b));
      renderMemList();
    });
  });
  factForm.addEventListener('submit', e => {
    e.preventDefault();
    const txt = factInput.value.trim();
    if (!txt) return;
    const arr = loadFacts();
    arr.push({ text: txt, ts: new Date().toISOString() });
    saveFacts(arr);
    factInput.value = '';
  });

  importFileEl?.addEventListener('change', async () => {
    const file = importFileEl.files && importFileEl.files[0];
    if (!file) return;
    try {
      const data = JSON.parse(await file.text());
      if (Array.isArray(data.memory)) saveMemory(data.memory);
      if (Array.isArray(data.facts)) saveFacts(data.facts);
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
      updateMemoryStats();
      showSubtitle(`Restored ${loadMemory().length} messages & ${loadFacts().length} facts from backup.`);
    } catch (err) {
      showSubtitle('Invalid backup JSON file: ' + err.message, true);
    }
    importFileEl.value = '';
  });

  callBtn?.addEventListener('click', () => (ws ? stopCall() : startCall()));

  muteBtn?.addEventListener('click', () => {
    muted = !muted;
    muteBtn.textContent = muted ? '🔇' : '🎙';
    muteBtn.classList.toggle('active', muted);
    if (ws && setupReady) setStatus(muted ? 'Muted' : 'Listening', muted ? '' : 'live');
  });

  chatToggle?.addEventListener('click', () => {
    const open = textRow?.classList.toggle('open');
    chatToggle.classList.toggle('active', !!open);
    if (open) textInput?.focus();
  });

  textRow?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const txt = textInput.value.trim();
    if (!txt) return;
    if (!ws || !setupReady) {
      await startCall();
      for (let i = 0; i < 30 && !setupReady; i++) await new Promise(r => setTimeout(r, 150));
    }
    if (ws && ws.readyState === WebSocket.OPEN && setupReady) {
      currentOutText = '';
      lastExprApplied = '';
      appendMemory('user', txt);
      ws.send(JSON.stringify({ realtimeInput: { text: txt } }));
      textInput.value = '';
      setStatus('Thinking…', 'live');
    }
  });

  document.getElementById('gcCreateGist')?.addEventListener('click', createPrivateGist);
  document.getElementById('gcSyncGist')?.addEventListener('click', async () => {
    const cur = loadCfg();
    cur.gistToken = (document.getElementById('gcGistToken')?.value || cur.gistToken || '').trim();
    cur.gistId = (document.getElementById('gcGistId')?.value || cur.gistId || '').trim();
    saveCfg(cur);
    await pushToGist(false);
  });

  settingsBtn?.addEventListener('click', openSettings);
  modal.addEventListener('click', (e) => { if (e.target === modal) modal.classList.remove('open'); });
  document.getElementById('gcClose')?.addEventListener('click', () => modal.classList.remove('open'));
  document.getElementById('gcSave')?.addEventListener('click', () => {
    cfg = {
      apiKey: keyInput.value.trim(),
      language: langSel.value || 'English',
      model: modelSel.value || DEFAULT_CFG.model,
      voice: voiceSel.value,
      persona: personaInput.value.trim() || DEFAULT_CFG.persona,
      pinnedNotes: notesInput.value.trim(),
      gistToken: (document.getElementById('gcGistToken')?.value || '').trim(),
      gistId: (document.getElementById('gcGistId')?.value || '').trim()
    };
    saveCfg(cfg);
    updateMemoryStats();
    if (cfg.gistId && cfg.gistToken) scheduleGistPush();
    modal.classList.remove('open');
    showSubtitle(ws
      ? 'Settings saved — tap End Live & Talk · Live to apply to the active session.'
      : (cfg.apiKey ? 'Settings & memory saved. Press Talk · Live whenever you’re ready.' : 'Settings saved.')
    );
  });

  // Auto-sync shared memory with Discord bot on load and every 30s
  if (cfg.gistId && cfg.gistToken) {
    pullFromGist(true);
  }
  setInterval(() => {
    const c = loadCfg();
    if (c.gistId && c.gistToken) pullFromGist(true);
  }, 30000);

  // ---------- Main-Screen Idle / Auto Actions Tab ----------
  const autoBar = document.createElement('div');
  autoBar.id = 'gcAutoBar';
  autoBar.innerHTML = `
    <span class="gc-auto-label">Auto</span>
    <button type="button" class="gc-auto-chip" data-tg="tgIdle">Idle</button>
    <button type="button" class="gc-auto-chip" data-tg="tgBlink">Blink</button>
    <button type="button" class="gc-auto-chip" data-tg="tgRand">Motion</button>
    <button type="button" class="gc-auto-chip" data-tg="tgPhys">Hair</button>
    <button type="button" class="gc-auto-chip" data-tg="tgTalk">Talk</button>
  `;
  document.body.appendChild(autoBar);

  function syncAutoChips() {
    autoBar.querySelectorAll('.gc-auto-chip').forEach(chip => {
      const target = document.getElementById(chip.dataset.tg);
      chip.classList.toggle('on', !!(target && target.classList.contains('on')));
    });
  }
  autoBar.querySelectorAll('.gc-auto-chip').forEach(chip => {
    chip.addEventListener('click', () => {
      const target = document.getElementById(chip.dataset.tg);
      if (target) target.click();
      setTimeout(syncAutoChips, 20);
    });
  });
  setTimeout(syncAutoChips, 300);
  setInterval(syncAutoChips, 2000);
})();
