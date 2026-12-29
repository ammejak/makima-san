/* Makima 2.5D · Standalone AIRI Companion Engine
 * 100% client-side AI companion (no external AIRI server required — runs standalone on GitHub Pages / PWA):
 *   - Multi-LLM Brain: OpenRouter, OpenAI, Google Gemini, Groq, DeepSeek, Local Ollama, Custom OpenAI-compatible
 *   - Streaming SSE replies with AIRI-style emotion tags (<|EMOTE_*|>, <|ACT {...}|>, <|BANG|>)
 *   - Multi-TTS Mouth: Free Browser Speech, OpenAI/Kokoro-compatible /audio/speech, ElevenLabs
 *   - Real WebAudio AnalyserNode RMS lip-sync driving Makima's #pMouthOpen
 *   - Hands-Free Mic STT (Web SpeechRecognition) with auto-pause while speaking
 *   - Persistent localStorage memory + durable facts + JSON export/import
 */
(function () {
  'use strict';

  const LS_CFG_KEY = 'makima_airi_standalone_cfg_v1';
  const LS_MEM_KEY = 'makima_airi_standalone_mem_v1';
  const LS_FACTS_KEY = 'makima_airi_standalone_facts_v1';
  const MAX_MEMORY = 200;
  const CONTEXT_TURNS = 16;

  const LLM_PROVIDERS = {
    openrouter: {
      label: 'OpenRouter (Claude / GPT / DeepSeek / Gemini)',
      baseUrl: 'https://openrouter.ai/api/v1/chat/completions',
      defaultModel: 'google/gemini-2.5-flash',
      needsKey: true,
      keyHint: 'sk-or-v1-...',
      keyUrl: 'https://openrouter.ai/keys'
    },
    openai: {
      label: 'OpenAI (GPT-4o / GPT-4.1)',
      baseUrl: 'https://api.openai.com/v1/chat/completions',
      defaultModel: 'gpt-4o-mini',
      needsKey: true,
      keyHint: 'sk-...',
      keyUrl: 'https://platform.openai.com/api-keys'
    },
    gemini: {
      label: 'Google Gemini (OpenAI-compat)',
      baseUrl: 'https://generativelanguage.googleapis.com/v1beta/openai/chat/completions',
      defaultModel: 'gemini-2.5-flash',
      needsKey: true,
      keyHint: 'AIza...',
      keyUrl: 'https://aistudio.google.com/apikey'
    },
    groq: {
      label: 'Groq (Ultra-fast Llama / Qwen)',
      baseUrl: 'https://api.groq.com/openai/v1/chat/completions',
      defaultModel: 'llama-3.3-70b-versatile',
      needsKey: true,
      keyHint: 'gsk_...',
      keyUrl: 'https://console.groq.com/keys'
    },
    deepseek: {
      label: 'DeepSeek',
      baseUrl: 'https://api.deepseek.com/chat/completions',
      defaultModel: 'deepseek-chat',
      needsKey: true,
      keyHint: 'sk-...',
      keyUrl: 'https://platform.deepseek.com/api_keys'
    },
    ollama: {
      label: 'Local Ollama (Free, no key)',
      baseUrl: 'http://localhost:11434/v1/chat/completions',
      defaultModel: 'llama3.2',
      needsKey: false,
      keyHint: '(not required for Ollama)',
      keyUrl: 'https://ollama.com'
    },
    custom: {
      label: 'Custom OpenAI-Compatible Endpoint',
      baseUrl: 'http://localhost:8000/v1/chat/completions',
      defaultModel: 'default',
      needsKey: false,
      keyHint: 'Optional Bearer token',
      keyUrl: ''
    }
  };

  const DEFAULT_PERSONA =
    'You are Makima from Chainsaw Man, leader of Public Safety Special Division 4 in Tokyo. ' +
    'Speak with calm, warm, slightly enigmatic composure. Keep replies concise and conversational (1-3 sentences) so voice chat feels natural and alive.';

  const EMOTION_PROMPT =
    'Always start each reply with exactly ONE emotion tag from: ' +
    '<|EMOTE_NEUTRAL|>, <|EMOTE_SMILE|>, <|EMOTE_USUME|>, <|EMOTE_SURPRISED|>, <|EMOTE_JITO|>, <|EMOTE_WINK|>. ' +
    'Use <|BANG|> only when playfully doing your iconic finger gun. Do not mention or explain the tags.';

  const DEFAULT_CFG = {
    enabled: true,
    provider: 'openrouter',
    baseUrl: LLM_PROVIDERS.openrouter.baseUrl,
    apiKey: '',
    model: LLM_PROVIDERS.openrouter.defaultModel,
    temperature: 0.75,
    persona: DEFAULT_PERSONA,
    sttLang: 'en-US',
    ttsProvider: 'browser', // 'browser' | 'openai' | 'elevenlabs' | 'off'
    ttsBaseUrl: 'https://api.openai.com/v1/audio/speech',
    ttsApiKey: '',
    ttsModel: 'tts-1',
    ttsVoice: 'nova',
    elevenVoiceId: '21m00Tcm4TlvDq8ikWAM', // Rachel default
    browserVoiceName: '',
    speechRate: 1.0,
    speechPitch: 1.0
  };

  function loadCfg() {
    try {
      const raw = JSON.parse(localStorage.getItem(LS_CFG_KEY) || '{}');
      return Object.assign({}, DEFAULT_CFG, raw);
    } catch {
      return Object.assign({}, DEFAULT_CFG);
    }
  }
  function saveCfg(c) {
    localStorage.setItem(LS_CFG_KEY, JSON.stringify(c));
  }

  function loadMemory() {
    try {
      const arr = JSON.parse(localStorage.getItem(LS_MEM_KEY) || '[]');
      return Array.isArray(arr) ? arr : [];
    } catch { return []; }
  }
  function saveMemory(arr) {
    localStorage.setItem(LS_MEM_KEY, JSON.stringify(arr.slice(-MAX_MEMORY)));
    renderMemoryPanel();
  }

  function loadFacts() {
    try {
      const arr = JSON.parse(localStorage.getItem(LS_FACTS_KEY) || '[]');
      return Array.isArray(arr) ? arr : [];
    } catch { return []; }
  }
  function saveFacts(arr) {
    const seen = new Set();
    const clean = [];
    for (const item of arr) {
      const txt = String(typeof item === 'string' ? item : item?.text || '').trim();
      const key = txt.toLowerCase();
      if (txt && !seen.has(key)) {
        seen.add(key);
        clean.push({ text: txt, ts: item?.ts || new Date().toISOString() });
      }
    }
    localStorage.setItem(LS_FACTS_KEY, JSON.stringify(clean.slice(-30)));
    renderMemoryPanel();
  }

  const FACT_PATTERNS = [
    /\b(?:my name is|call me|i'?m called)\s+([a-z0-9][a-z0-9\s'-]{1,30})/i,
    /\b(?:i live in|i'?m from|i am from)\s+([a-z][a-z\s,'-]{1,36})/i,
    /\b(?:i work as|my job is|i study)\s+([^.!?\n]{2,50})/i,
    /\b(?:my favorite|i really like|i love)\s+([^.!?\n]{2,50})/i,
    /\b(?:remember that|don'?t forget(?: that)?)\s+([^.!?\n]{3,80})/i
  ];

  function appendTurn(role, text) {
    const clean = String(text || '').trim();
    if (!clean) return;
    const mem = loadMemory();
    mem.push({ role, text: clean, ts: new Date().toISOString() });
    saveMemory(mem);
    if (role === 'user' && clean.length >= 6 && clean.length <= 220) {
      for (const re of FACT_PATTERNS) {
        if (re.test(clean)) {
          const facts = loadFacts();
          facts.push({ text: clean.replace(/\s+/g, ' ').slice(0, 120), ts: new Date().toISOString() });
          saveFacts(facts);
          break;
        }
      }
    }
  }

  function escapeHtml(s) {
    return String(s || '').replace(/[&<>"']/g, ch => ({
      '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
    }[ch]));
  }

  // ---------- Emotion Tag Parsing ----------
  const EMOTION_MAP = {
    happy: 'smile',
    joy: 'smile',
    smile: 'smile',
    excited: 'smile',
    warm: 'smile',
    love: 'smile',
    wink: 'winkL',
    playful: 'winkL',
    amused: 'winkL',
    surprised: 'surprise',
    surprise: 'surprise',
    shocked: 'surprise',
    jito: 'jito',
    angry: 'jito',
    annoyed: 'jito',
    cold: 'jito',
    serious: 'jito',
    usume: 'usume',
    think: 'usume',
    thinking: 'usume',
    curious: 'usume',
    sad: 'usume',
    calm: 'usume',
    neutral: 'neutral'
  };

  function parseTaggedReply(raw) {
    let text = String(raw || '');
    let emotion = null;
    let bang = false;

    text = text.replace(/<\|ACT\s+(\{[\s\S]*?\})\s*\|>/g, (_, jsonStr) => {
      try {
        const obj = JSON.parse(jsonStr);
        const emo = obj?.emotion?.name || obj?.emotion;
        if (typeof emo === 'string') emotion = emo.toLowerCase();
      } catch {}
      return '';
    });

    text = text.replace(/<\|BANG\|>/gi, () => {
      bang = true;
      emotion = 'smile';
      return '';
    });

    text = text.replace(/<\|EMOTE_([A-Z0-9_-]+)\|>/gi, (_, name) => {
      emotion = String(name).toLowerCase();
      return '';
    });

    // Hide incomplete trailing tag while streaming
    text = text.replace(/<\|[^|]*$/, '');
    text = text.replace(/<\|[A-Z_]+(?::[^|]*)?\|>/gi, '');

    const clean = text.replace(/\s+/g, ' ').trim();
    if (!bang && /\bbang\b/i.test(clean)) bang = true;

    let preset = (emotion && EMOTION_MAP[emotion]) || null;
    if (!preset && clean.length >= 4) {
      const s = clean.toLowerCase();
      if (/\b(wink|secret|between us|teas|good boy|woof|reward|hehe|playful)\b/.test(s)) preset = 'winkL';
      else if (/\b(oh\?|what\?!|wait|wow|whoa|really\?|surpris)\b|[?!]{2}/.test(s)) preset = 'surprise';
      else if (/\b(quiet|silence|enough|stop|disappoint|boring|foolish|orders|pathetic)\b/.test(s)) preset = 'jito';
      else if (/\b(watch|interesting|curious|control|listen|hmm|look closely)\b/.test(s)) preset = 'usume';
      else if (/\b(glad|happy|smile|great|nice|wonderful|love|lovely|haha|fun|good|thank|cute)\b/.test(s)) preset = 'smile';
      else preset = 'neutral';
    }
    return { clean, preset: preset || 'neutral', bang };
  }

  // ---------- Mouth & Real Audio Lip-Sync ----------
  let audioCtx = null;
  let activeAudioSource = null;
  let lipRaf = 0;
  let speaking = false;
  let cadenceEndAt = 0;
  let cadenceSeed = 0;

  function setMouth(val) {
    const el = document.getElementById('pMouthOpen');
    if (!el) return;
    el.value = Math.max(0, Math.min(1, val)).toFixed(2);
    el.dispatchEvent(new Event('input', { bubbles: true }));
  }

  function ensureAudioCtx() {
    if (!audioCtx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (AC) audioCtx = new AC();
    }
    if (audioCtx && audioCtx.state === 'suspended') {
      audioCtx.resume().catch(() => {});
    }
    return audioCtx;
  }

  function stopSpeaking() {
    speaking = false;
    if (lipRaf) { cancelAnimationFrame(lipRaf); lipRaf = 0; }
    if (activeAudioSource) {
      try { activeAudioSource.stop(); } catch {}
      activeAudioSource = null;
    }
    if ('speechSynthesis' in window) {
      try { window.speechSynthesis.cancel(); } catch {}
    }
    setMouth(0);
    document.body.classList.remove('gc-speaking');
    updateStageStatus();
  }

  function startCadenceLipSync(text) {
    const durationMs = Math.max(1100, Math.min(14000, text.length * 68));
    cadenceEndAt = performance.now() + durationMs;
    cadenceSeed = Math.random() * 100;
    if (lipRaf) cancelAnimationFrame(lipRaf);
    const tick = (now) => {
      if (!speaking || now >= cadenceEndAt) {
        lipRaf = 0;
        setMouth(0);
        return;
      }
      const t = (now * 0.001) + cadenceSeed;
      const phrase = 0.55 + 0.45 * Math.sin(t * 2.5);
      const syll = Math.abs(Math.sin(t * 11.8) * 0.65 + Math.sin(t * 17.1) * 0.35);
      const fade = Math.min(1, (cadenceEndAt - now) / 240);
      setMouth(Math.min(0.95, Math.max(0.04, syll * phrase * 0.9 * fade)));
      lipRaf = requestAnimationFrame(tick);
    };
    lipRaf = requestAnimationFrame(tick);
  }

  async function playAudioBufferWithLipSync(arrayBuffer) {
    const ctx = ensureAudioCtx();
    if (!ctx) throw new Error('Web Audio API unavailable');
    const decoded = await ctx.decodeAudioData(arrayBuffer.slice(0));

    return new Promise((resolve) => {
      const src = ctx.createBufferSource();
      src.buffer = decoded;
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 256;
      const data = new Uint8Array(analyser.frequencyBinCount);

      src.connect(analyser);
      analyser.connect(ctx.destination);
      activeAudioSource = src;
      speaking = true;
      document.body.classList.add('gc-speaking');
      window.CSMStage?.setLiveStatus?.('Speaking', 'speaking');
      window.CSMStage?.keepMakimaStill?.();

      const pump = () => {
        if (!speaking || activeAudioSource !== src) return;
        analyser.getByteTimeDomainData(data);
        let sum = 0;
        for (let i = 0; i < data.length; i++) {
          const v = (data[i] - 128) / 128;
          sum += v * v;
        }
        const rms = Math.sqrt(sum / data.length);
        const mouth = Math.min(1, Math.max(0, (rms - 0.015) * 6.5));
        setMouth(mouth);
        lipRaf = requestAnimationFrame(pump);
      };
      lipRaf = requestAnimationFrame(pump);

      src.onended = () => {
        if (activeAudioSource === src) activeAudioSource = null;
        if (lipRaf) { cancelAnimationFrame(lipRaf); lipRaf = 0; }
        speaking = false;
        setMouth(0);
        document.body.classList.remove('gc-speaking');
        updateStageStatus();
        resolve();
      };
      src.start(0);
    });
  }

  let berasEngine = null;

  async function playFloat32PcmWithLipSync(pcm, sampleRate = 24000) {
    const ctx = ensureAudioCtx();
    if (!ctx) throw new Error('Web Audio API unavailable');
    const ab = ctx.createBuffer(1, pcm.length, sampleRate);
    ab.copyToChannel(pcm, 0);

    return new Promise((resolve) => {
      const src = ctx.createBufferSource();
      src.buffer = ab;
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 256;
      const data = new Uint8Array(analyser.frequencyBinCount);

      src.connect(analyser);
      analyser.connect(ctx.destination);
      activeAudioSource = src;
      speaking = true;
      document.body.classList.add('gc-speaking');
      window.CSMStage?.setLiveStatus?.('Speaking', 'speaking');
      window.CSMStage?.keepMakimaStill?.();

      const pump = () => {
        if (!speaking || activeAudioSource !== src) return;
        analyser.getByteTimeDomainData(data);
        let sum = 0;
        for (let i = 0; i < data.length; i++) {
          const v = (data[i] - 128) / 128;
          sum += v * v;
        }
        const rms = Math.sqrt(sum / data.length);
        setMouth(Math.min(1, Math.max(0, (rms - 0.015) * 6.5)));
        lipRaf = requestAnimationFrame(pump);
      };
      lipRaf = requestAnimationFrame(pump);

      src.onended = () => {
        if (activeAudioSource === src) activeAudioSource = null;
        if (lipRaf) { cancelAnimationFrame(lipRaf); lipRaf = 0; }
        speaking = false;
        setMouth(0);
        document.body.classList.remove('gc-speaking');
        updateStageStatus();
        resolve();
      };
      src.start(0);
    });
  }

  async function speakText(text) {
    const clean = String(text || '').trim();
    if (!clean) return;
    cfg = loadCfg();
    if (cfg.ttsProvider === 'off') return;

    stopSpeaking();
    speaking = true;
    document.body.classList.add('gc-speaking');
    window.CSMStage?.setLiveStatus?.('Speaking', 'speaking');
    window.CSMStage?.keepMakimaStill?.();

    try {
      if (cfg.ttsProvider === 'beras' && berasEngine) {
        const res = berasEngine.speak(clean, { speed: Number(cfg.speechRate) || 1.0 });
        await playFloat32PcmWithLipSync(res.pcm, berasEngine.sampleRate || 24000);
        return;
      }

      if (cfg.ttsProvider === 'openai') {
        const key = (cfg.ttsApiKey || cfg.apiKey || '').trim();
        const url = (cfg.ttsBaseUrl || DEFAULT_CFG.ttsBaseUrl).trim();
        const headers = { 'Content-Type': 'application/json' };
        if (key) headers.Authorization = `Bearer ${key}`;
        const res = await fetch(url, {
          method: 'POST',
          headers,
          body: JSON.stringify({
            model: cfg.ttsModel || 'tts-1',
            voice: cfg.ttsVoice || 'nova',
            input: clean,
            speed: Number(cfg.speechRate) || 1.0
          })
        });
        if (!res.ok) throw new Error(`TTS HTTP ${res.status}`);
        const buf = await res.arrayBuffer();
        await playAudioBufferWithLipSync(buf);
        return;
      }

      if (cfg.ttsProvider === 'elevenlabs') {
        const key = (cfg.ttsApiKey || '').trim();
        const voiceId = (cfg.elevenVoiceId || DEFAULT_CFG.elevenVoiceId).trim();
        if (!key) throw new Error('Add your ElevenLabs API key in Voice settings.');
        const res = await fetch(`https://api.elevenlabs.io/v1/text-to-speech/${encodeURIComponent(voiceId)}`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'xi-api-key': key,
            Accept: 'audio/mpeg'
          },
          body: JSON.stringify({
            text: clean,
            model_id: 'eleven_turbo_v2_5',
            voice_settings: { stability: 0.48, similarity_boost: 0.78 }
          })
        });
        if (!res.ok) throw new Error(`ElevenLabs HTTP ${res.status}`);
        const buf = await res.arrayBuffer();
        await playAudioBufferWithLipSync(buf);
        return;
      }

      // Default: Free Browser SpeechSynthesis + Cadence Lip-Sync (with Malay normalization when ms-MY)
      if ('speechSynthesis' in window) {
        const isMalay = /^ms\b/i.test(cfg.sttLang || '');
        const spoken = (isMalay && window.BerasG2P?.normalizeText) ? window.BerasG2P.normalizeText(clean) : clean;
        await new Promise((resolve) => {
          const u = new SpeechSynthesisUtterance(spoken);
          u.lang = cfg.sttLang || 'en-US';
          u.rate = Number(cfg.speechRate) || 1.0;
          u.pitch = Number(cfg.speechPitch) || 1.0;
          const voices = window.speechSynthesis.getVoices();
          if (cfg.browserVoiceName) {
            const v = voices.find(x => x.name === cfg.browserVoiceName);
            if (v) u.voice = v;
          } else if (isMalay) {
            const msV = voices.find(x => /^ms\b/i.test(x.lang)) || voices.find(x => /^id\b/i.test(x.lang));
            if (msV) u.voice = msV;
          }
          u.onstart = () => startCadenceLipSync(spoken);
          u.onend = () => {
            speaking = false;
            if (lipRaf) { cancelAnimationFrame(lipRaf); lipRaf = 0; }
            setMouth(0);
            document.body.classList.remove('gc-speaking');
            updateStageStatus();
            resolve();
          };
          u.onerror = () => {
            speaking = false;
            if (lipRaf) { cancelAnimationFrame(lipRaf); lipRaf = 0; }
            setMouth(0);
            document.body.classList.remove('gc-speaking');
            updateStageStatus();
            resolve();
          };
          window.speechSynthesis.speak(u);
          setTimeout(() => { if (speaking && !lipRaf) startCadenceLipSync(spoken); }, 180);
        });
      } else {
        startCadenceLipSync(clean);
      }
    } catch (err) {
      speaking = false;
      setMouth(0);
      document.body.classList.remove('gc-speaking');
      window.CSMStage?.say?.(`${clean}`, [], false);
      console.warn('[AIRI TTS]', err);
      updateStageStatus();
    }
  }

  // ---------- Multi-LLM Streaming Client ----------
  let cfg = loadCfg();
  let busy = false;
  let activeAbort = null;

  function buildMessages(userText) {
    const sysParts = [cfg.persona || DEFAULT_PERSONA, EMOTION_PROMPT];
    const bondCtx = window.MakimaBond?.getPromptContext?.();
    if (bondCtx) sysParts.push(bondCtx);
    const allFacts = loadFacts();
    const allMem = loadMemory();
    const useRag = window.MiyoriaFeatures?.getSettings?.().enableSmartMemoryRag !== false && !!window.MakimaSmartMemory;

    if (useRag) {
      const hit = window.MakimaSmartMemory.retrieveRelevant(userText, allMem, allFacts, {
        maxMemories: 4,
        maxFacts: 5,
        recentSkip: 6
      });
      if (hit.facts.length) {
        sysParts.push('Relevant remembered facts:\n' + hit.facts.map(f => '- ' + (typeof f === 'string' ? f : f.text)).join('\n'));
      }
      if (hit.memories.length) {
        sysParts.push(
          'Relevant past memories:\n' +
          hit.memories.map(m => `${m.role === 'user' ? 'User' : 'Makima-san'}: ${m.text}`).join('\n')
        );
      }
      const messages = [{ role: 'system', content: sysParts.join('\n\n') }];
      const recent = allMem.slice(-6);
      for (const m of recent) {
        messages.push({ role: m.role === 'user' ? 'user' : 'assistant', content: m.text });
      }
      messages.push({ role: 'user', content: userText });
      return messages;
    }

    if (allFacts.length) {
      sysParts.push('Remembered facts about the user:\n' + allFacts.map(f => '- ' + f.text).join('\n'));
    }
    const messages = [{ role: 'system', content: sysParts.join('\n\n') }];
    const mem = allMem.slice(-CONTEXT_TURNS);
    for (const m of mem) {
      messages.push({ role: m.role === 'user' ? 'user' : 'assistant', content: m.text });
    }
    messages.push({ role: 'user', content: userText });
    return messages;
  }

  async function sendChat(userText) {
    const prompt = String(userText || '').trim();
    if (!prompt) return;
    cfg = loadCfg();

    const presetInfo = LLM_PROVIDERS[cfg.provider] || LLM_PROVIDERS.custom;
    if (presetInfo.needsKey && !cfg.apiKey.trim()) {
      openModal('brain');
      window.CSMStage?.say?.(`Add your ${presetInfo.label.split(' ')[0]} API key in Makima-san Studio → Brain to start chatting.`, [], true);
      return;
    }

    if (activeAbort) {
      try { activeAbort.abort(); } catch {}
    }
    stopSpeaking();
    ensureAudioCtx();

    busy = true;
    activeAbort = new AbortController();
    window.CSMStage?.setLiveStatus?.('Thinking…', 'live');
    window.CSMStage?.applyPreset?.('usume');

    const messages = buildMessages(prompt);
    appendTurn('user', prompt);

    const headers = { 'Content-Type': 'application/json' };
    if (cfg.apiKey && cfg.apiKey.trim()) {
      headers.Authorization = `Bearer ${cfg.apiKey.trim()}`;
    }
    if (cfg.provider === 'openrouter') {
      headers['HTTP-Referer'] = location.origin || 'https://ammejak.github.io';
      headers['X-Title'] = 'Makima 2.5D AIRI Standalone';
    }

    let rawFull = '';
    let appliedPreset = '';
    let triggeredBang = false;

    try {
      const res = await fetch((cfg.baseUrl || presetInfo.baseUrl).trim(), {
        method: 'POST',
        headers,
        signal: activeAbort.signal,
        body: JSON.stringify({
          model: (cfg.model || presetInfo.defaultModel).trim(),
          messages,
          temperature: Number(cfg.temperature) || 0.75,
          stream: true
        })
      });

      if (!res.ok) {
        const errTxt = await res.text().catch(() => '');
        throw new Error(`LLM HTTP ${res.status}: ${errTxt.slice(0, 140) || res.statusText}`);
      }

      const contentType = res.headers.get('content-type') || '';
      if (contentType.includes('text/event-stream') && res.body) {
        const reader = res.body.getReader();
        const decoder = new TextDecoder();
        let buffer = '';

        while (true) {
          const { value, done } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });
          const lines = buffer.split('\n');
          buffer = lines.pop() || '';
          for (const line of lines) {
            const trimmed = line.trim();
            if (!trimmed || !trimmed.startsWith('data:')) continue;
            const payload = trimmed.slice(5).trim();
            if (payload === '[DONE]') continue;
            try {
              const json = JSON.parse(payload);
              const delta = json.choices?.[0]?.delta?.content || json.message?.content || '';
              if (delta) {
                rawFull += delta;
                const parsed = parseTaggedReply(rawFull);
                if (parsed.bang && !triggeredBang) {
                  triggeredBang = true;
                  window.CSMStage?.triggerBang?.();
                }
                if (parsed.preset && parsed.preset !== appliedPreset) {
                  appliedPreset = parsed.preset;
                  window.CSMStage?.applyPreset?.(parsed.preset);
                }
                if (parsed.clean) {
                  window.CSMStage?.say?.(parsed.clean, [], false);
                }
              }
            } catch {}
          }
        }
      } else {
        const json = await res.json();
        rawFull = json.choices?.[0]?.message?.content || json.message?.content || '';
      }

      const finalParsed = parseTaggedReply(rawFull);
      if (finalParsed.bang && !triggeredBang) window.CSMStage?.triggerBang?.();
      if (finalParsed.preset) window.CSMStage?.applyPreset?.(finalParsed.preset);

      if (finalParsed.clean) {
        appendTurn('assistant', finalParsed.clean);
        window.CSMStage?.say?.(finalParsed.clean, [], false);
        busy = false;
        activeAbort = null;
        await speakText(finalParsed.clean);
      } else {
        busy = false;
        activeAbort = null;
        updateStageStatus();
      }
    } catch (err) {
      busy = false;
      activeAbort = null;
      if (err?.name !== 'AbortError') {
        window.CSMStage?.say?.(`Multi-LLM Brain error: ${err.message}`, [], true);
      }
      updateStageStatus();
    } finally {
      if (voiceLoopActive && !speaking) {
        scheduleVoiceListen();
      }
    }
  }

  // ---------- Hands-Free Voice Loop (Web SpeechRecognition) ----------
  const SpeechRecognitionCtor = window.SpeechRecognition || window.webkitSpeechRecognition || null;
  let recognition = null;
  let voiceLoopActive = false;
  let listenRestartTimer = 0;

  function scheduleVoiceListen() {
    if (!voiceLoopActive) return;
    if (listenRestartTimer) clearTimeout(listenRestartTimer);
    listenRestartTimer = setTimeout(() => {
      if (!voiceLoopActive || busy || speaking) return;
      startRecognitionOnce();
    }, 350);
  }

  function startRecognitionOnce() {
    if (!SpeechRecognitionCtor || !voiceLoopActive) return;
    try {
      if (recognition) {
        try { recognition.abort(); } catch {}
      }
      recognition = new SpeechRecognitionCtor();
      recognition.lang = cfg.sttLang || 'en-US';
      recognition.interimResults = false;
      recognition.continuous = false;

      recognition.onstart = () => {
        updateStageStatus();
      };
      recognition.onresult = (ev) => {
        const transcript = Array.from(ev.results || [])
          .map(r => r[0]?.transcript || '')
          .join(' ')
          .trim();
        if (transcript) {
          sendChat(transcript);
        }
      };
      recognition.onerror = (ev) => {
        if (ev.error === 'not-allowed' || ev.error === 'service-not-allowed') {
          stopVoiceLoop();
          window.CSMStage?.say?.('Microphone permission denied. Allow mic access to use hands-free voice.', [], true);
        }
      };
      recognition.onend = () => {
        if (voiceLoopActive && !busy && !speaking) {
          scheduleVoiceListen();
        }
      };
      recognition.start();
    } catch {
      scheduleVoiceListen();
    }
  }

  function startVoiceLoop() {
    if (!SpeechRecognitionCtor) {
      window.CSMStage?.say?.('Your browser does not support Web Speech Recognition. Try Chrome or Edge, or use the text chat bar.', [], true);
      return;
    }
    cfg = loadCfg();
    const presetInfo = LLM_PROVIDERS[cfg.provider] || LLM_PROVIDERS.custom;
    if (presetInfo.needsKey && !cfg.apiKey.trim()) {
      openModal('brain');
      window.CSMStage?.say?.('Add your LLM API key first, then tap Voice Chat.', [], true);
      return;
    }
    ensureAudioCtx();
    voiceLoopActive = true;
    updateStageStatus();
    window.CSMStage?.say?.('I’m listening. Go ahead and speak whenever you’re ready.', [], false);
    startRecognitionOnce();
  }

  function stopVoiceLoop() {
    voiceLoopActive = false;
    if (listenRestartTimer) { clearTimeout(listenRestartTimer); listenRestartTimer = 0; }
    if (recognition) {
      try { recognition.abort(); } catch {}
      recognition = null;
    }
    stopSpeaking();
    updateStageStatus();
  }

  function updateStageStatus() {
    const voiceBtn = document.getElementById('airiVoiceBtn');
    const studioBtn = document.getElementById('airiBtn');
    const wsConnected = window.AiriBridge?.isConnected?.();

    if (voiceBtn) {
      voiceBtn.classList.toggle('active', voiceLoopActive);
      voiceBtn.textContent = voiceLoopActive ? '⏹ Stop Voice' : '🎙 Voice Chat';
    }
    if (studioBtn) {
      const ready = cfg.enabled && (!LLM_PROVIDERS[cfg.provider]?.needsKey || !!cfg.apiKey.trim());
      studioBtn.classList.toggle('airi-connected', ready || !!wsConnected);
    }

    if (wsConnected) return;
    if (speaking) {
      window.CSMStage?.setLiveStatus?.('Speaking', 'speaking');
    } else if (busy) {
      window.CSMStage?.setLiveStatus?.('Thinking…', 'live');
    } else if (voiceLoopActive) {
      window.CSMStage?.setLiveStatus?.('Listening', 'live');
    } else {
      window.CSMStage?.setLiveStatus?.('', '');
    }
  }

  // ---------- Makima-san AI & Voice Studio Modal ----------
  const modal = document.createElement('div');
  modal.id = 'airiStandaloneModal';
  modal.innerHTML = `
    <div id="airiStandaloneCard">
      <div class="airi-head">
        <div>
          <h3>Makima-san · AI &amp; Voice Studio</h3>
          <p class="sub">100% browser-native Multi-LLM brain, Beras-TTS / ElevenLabs / OpenAI lip-sync, voice chat, and memory.</p>
        </div>
        <button id="asCloseX" type="button" class="airi-close-x" aria-label="Close">✕</button>
      </div>

      <div class="airi-tabs" role="tablist">
        <button type="button" class="airi-tab active" data-as-tab="brain">Brain (LLM)</button>
        <button type="button" class="airi-tab" data-as-tab="voice">Voice &amp; Mic</button>
        <button type="button" class="airi-tab" data-as-tab="memory">Memory</button>
        <button type="button" class="airi-tab" data-as-tab="ws">External WS</button>
      </div>

      <div class="airi-pane active" data-as-pane="brain">
        <label class="airi-check" style="margin-bottom:6px">
          <input type="checkbox" id="asEnabled">
          Use Multi-LLM Brain for stage chat bar (💬)
        </label>

        <div class="gc-grid-2">
          <div>
            <label for="asProvider">LLM Provider</label>
            <select id="asProvider">
              ${Object.entries(LLM_PROVIDERS).map(([id, p]) => `<option value="${id}">${p.label}</option>`).join('')}
            </select>
          </div>
          <div>
            <label for="asModel">Model ID</label>
            <input id="asModel" type="text" placeholder="google/gemini-2.5-flash" autocomplete="off">
          </div>
        </div>

        <label for="asApiKey">API Key <a id="asKeyLink" href="https://openrouter.ai/keys" target="_blank" rel="noopener" style="margin-left:6px;text-transform:none;letter-spacing:0">Get key ↗</a></label>
        <input id="asApiKey" type="password" placeholder="sk-or-v1-..." autocomplete="off">

        <label for="asBaseUrl">Endpoint URL</label>
        <input id="asBaseUrl" type="text" autocomplete="off">

        <label for="asPersona">Makima Persona / System Prompt</label>
        <textarea id="asPersona" rows="3"></textarea>
        <div style="display:flex;gap:8px;flex-wrap:wrap">
          <button id="asMalayPresetBtn" type="button" class="gc-btn-secondary">🇲🇾 Switch to Bahasa Melayu Persona + Voice</button>
          <a href="beras-tts/demo.html" target="_blank" rel="noopener" class="gc-btn-secondary" style="text-decoration:none;display:inline-flex;align-items:center">Open beras-tts Malay Lab ↗</a>
        </div>
      </div>

      <div class="airi-pane" data-as-pane="voice">
        <div class="gc-grid-2">
          <div>
            <label for="asTtsProvider">Voice (TTS) Engine</label>
            <select id="asTtsProvider">
              <option value="browser">Free Browser Speech (Auto ms-MY / en-US)</option>
              <option value="beras">beras-tts Local Malay Model (.brs1)</option>
              <option value="openai">OpenAI / Kokoro-FastAPI (/audio/speech)</option>
              <option value="elevenlabs">ElevenLabs (Real waveform lip-sync)</option>
              <option value="off">Off (Text subtitles only)</option>
            </select>
          </div>
          <div>
            <label for="asSttLang">Mic Language (STT)</label>
            <select id="asSttLang">
              <option value="en-US">English (US)</option>
              <option value="en-GB">English (UK)</option>
              <option value="ms-MY">Bahasa Melayu</option>
              <option value="ja-JP">Japanese (日本語)</option>
              <option value="zh-CN">Chinese (中文)</option>
            </select>
          </div>
        </div>

        <div id="asBrowserVoiceWrap">
          <label for="asBrowserVoice">Browser Voice</label>
          <select id="asBrowserVoice"><option value="">System Default (Auto-pick Bahasa Melayu when ms-MY)</option></select>
        </div>

        <div id="asBerasWrap" hidden>
          <label for="asBerasFile">Load Trained <code>beras-ms.brs1</code> (~30 KB Malay Neural Voice)</label>
          <input id="asBerasFile" type="file" accept=".brs1,.bin">
          <p class="sub" id="asBerasStatus">No .brs1 model loaded yet. Train one in <code>beras-tts/train/colab_train_beras.ipynb</code> or use Free Browser Speech (ms-MY).</p>
        </div>

        <div id="asCloudTtsWrap" hidden>
          <label for="asTtsKey">TTS API Key (leave blank to reuse LLM key for OpenAI)</label>
          <input id="asTtsKey" type="password" placeholder="sk-... or xi-..." autocomplete="off">
          <div class="gc-grid-2">
            <div>
              <label for="asTtsVoice">OpenAI Voice / ElevenLabs Voice ID</label>
              <input id="asTtsVoice" type="text" placeholder="nova or 21m00Tcm4TlvDq8ikWAM" autocomplete="off">
            </div>
            <div>
              <label for="asTtsUrl">OpenAI-Compat TTS URL</label>
              <input id="asTtsUrl" type="text" placeholder="https://api.openai.com/v1/audio/speech" autocomplete="off">
            </div>
          </div>
        </div>

        <div class="gc-grid-2">
          <div>
            <label for="asRate">Speech Speed (<span id="asRateVal">1.0</span>x)</label>
            <input id="asRate" type="range" min="0.7" max="1.4" step="0.05" value="1">
          </div>
          <div>
            <label for="asPitch">Browser Pitch (<span id="asPitchVal">1.0</span>)</label>
            <input id="asPitch" type="range" min="0.7" max="1.3" step="0.05" value="1">
          </div>
        </div>

        <div style="display:flex;gap:8px;margin-top:4px">
          <button id="asTestVoiceBtn" type="button" class="gc-btn-secondary">Test Voice &amp; Lip-Sync</button>
          <button id="asStopVoiceBtn" type="button" class="gc-btn-secondary">Stop Speaking</button>
        </div>
      </div>

      <div class="airi-pane" data-as-pane="memory">
        <div class="gc-mem-stats" id="asMemStats"></div>
        <div class="airi-test-row">
          <input id="asFactInput" type="text" placeholder="Add a permanent fact Makima should always remember…">
          <button id="asFactAdd" type="button" class="gc-btn-secondary">Add</button>
        </div>
        <div id="asMemList" class="gc-mem-list" style="max-height:190px"></div>
        <div style="display:flex;gap:8px;flex-wrap:wrap">
          <button id="asExportMem" type="button" class="gc-btn-secondary">Export JSON</button>
          <button id="asClearMem" type="button" class="gc-btn-secondary">Clear Memory</button>
        </div>
      </div>

      <div class="airi-pane" data-as-pane="ws">
        <p class="sub" style="margin-bottom:8px">
          Standalone mode needs no server. Only use External WebSocket Bridge if you want to connect this stage to an external desktop agent server.
        </p>
        <button id="asOpenWsBridge" type="button" class="gc-btn-secondary">Open External WebSocket Bridge…</button>
      </div>

      <div class="gc-modal-actions">
        <button id="asCloseBtn" type="button" class="gc-btn-secondary">Close</button>
        <button id="asSaveBtn" type="button" class="gc-btn-primary">Save Settings</button>
      </div>
    </div>
  `;
  document.body.appendChild(modal);

  const elEnabled = document.getElementById('asEnabled');
  const elProvider = document.getElementById('asProvider');
  const elModel = document.getElementById('asModel');
  const elApiKey = document.getElementById('asApiKey');
  const elKeyLink = document.getElementById('asKeyLink');
  const elBaseUrl = document.getElementById('asBaseUrl');
  const elPersona = document.getElementById('asPersona');
  const elTtsProvider = document.getElementById('asTtsProvider');
  const elSttLang = document.getElementById('asSttLang');
  const elBrowserVoiceWrap = document.getElementById('asBrowserVoiceWrap');
  const elBrowserVoice = document.getElementById('asBrowserVoice');
  const elCloudTtsWrap = document.getElementById('asCloudTtsWrap');
  const elTtsKey = document.getElementById('asTtsKey');
  const elTtsVoice = document.getElementById('asTtsVoice');
  const elTtsUrl = document.getElementById('asTtsUrl');
  const elRate = document.getElementById('asRate');
  const elRateVal = document.getElementById('asRateVal');
  const elPitch = document.getElementById('asPitch');
  const elPitchVal = document.getElementById('asPitchVal');
  const elMemStats = document.getElementById('asMemStats');
  const elMemList = document.getElementById('asMemList');
  const elFactInput = document.getElementById('asFactInput');
  const elBerasWrap = document.getElementById('asBerasWrap');
  const elBerasFile = document.getElementById('asBerasFile');
  const elBerasStatus = document.getElementById('asBerasStatus');

  function populateBrowserVoices() {
    if (!('speechSynthesis' in window) || !elBrowserVoice) return;
    const voices = window.speechSynthesis.getVoices();
    const current = cfg.browserVoiceName || '';
    elBrowserVoice.innerHTML = '<option value="">System Default (Auto-pick Bahasa Melayu when ms-MY)</option>' +
      voices.map(v => `<option value="${escapeHtml(v.name)}">${escapeHtml(v.name)} (${v.lang})</option>`).join('');
    elBrowserVoice.value = current;
  }
  if ('speechSynthesis' in window) {
    window.speechSynthesis.onvoiceschanged = populateBrowserVoices;
  }

  function syncTtsVisibility() {
    const mode = elTtsProvider.value;
    elBrowserVoiceWrap.hidden = mode !== 'browser';
    if (elBerasWrap) elBerasWrap.hidden = mode !== 'beras';
    elCloudTtsWrap.hidden = mode !== 'openai' && mode !== 'elevenlabs';
  }

  function syncForm() {
    cfg = loadCfg();
    elEnabled.checked = cfg.enabled !== false;
    elProvider.value = LLM_PROVIDERS[cfg.provider] ? cfg.provider : 'openrouter';
    elModel.value = cfg.model || '';
    elApiKey.value = cfg.apiKey || '';
    elBaseUrl.value = cfg.baseUrl || LLM_PROVIDERS[elProvider.value].baseUrl;
    elPersona.value = cfg.persona || DEFAULT_PERSONA;
    elTtsProvider.value = cfg.ttsProvider || 'browser';
    elSttLang.value = cfg.sttLang || 'en-US';
    elTtsKey.value = cfg.ttsApiKey || '';
    elTtsVoice.value = cfg.ttsProvider === 'elevenlabs' ? (cfg.elevenVoiceId || '') : (cfg.ttsVoice || 'nova');
    elTtsUrl.value = cfg.ttsBaseUrl || DEFAULT_CFG.ttsBaseUrl;
    elRate.value = String(cfg.speechRate || 1.0);
    elRateVal.textContent = Number(elRate.value).toFixed(2);
    elPitch.value = String(cfg.speechPitch || 1.0);
    elPitchVal.textContent = Number(elPitch.value).toFixed(2);
    const p = LLM_PROVIDERS[elProvider.value];
    elApiKey.placeholder = p.keyHint;
    elKeyLink.href = p.keyUrl || '#';
    elKeyLink.style.display = p.keyUrl ? 'inline' : 'none';
    populateBrowserVoices();
    syncTtsVisibility();
    renderMemoryPanel();
  }

  function renderMemoryPanel() {
    if (!elMemStats || !elMemList) return;
    const mem = loadMemory();
    const facts = loadFacts();
    elMemStats.innerHTML = `<span><b>${mem.length}</b> messages · <b>${facts.length}</b> long-term facts</span><span>Context: last <b>${Math.min(mem.length, CONTEXT_TURNS)}</b> turns</span>`;
    if (!facts.length && !mem.length) {
      elMemList.innerHTML = `<div class="gc-mem-item"><span style="color:var(--csm-muted)">No saved standalone memory yet. Start chatting with Makima!</span></div>`;
      return;
    }
    const items = [];
    facts.forEach((f, idx) => {
      items.push(`
        <div class="gc-mem-item">
          <div><div class="gc-mem-item-meta">Fact #${idx + 1}</div><div>${escapeHtml(f.text)}</div></div>
          <button class="gc-mem-del" type="button" data-as-del-fact="${idx}">✕</button>
        </div>
      `);
    });
    mem.slice(-12).reverse().forEach((m) => {
      items.push(`
        <div class="gc-mem-item">
          <div><div class="gc-mem-item-meta">${m.role === 'user' ? 'You' : 'Makima'}</div><div>${escapeHtml(m.text)}</div></div>
        </div>
      `);
    });
    elMemList.innerHTML = items.join('');
    elMemList.querySelectorAll('[data-as-del-fact]').forEach(b => {
      b.addEventListener('click', () => {
        const arr = loadFacts();
        arr.splice(Number(b.dataset.asDelFact), 1);
        saveFacts(arr);
      });
    });
  }

  function switchTab(tabName) {
    modal.querySelectorAll('[data-as-tab]').forEach(b => b.classList.toggle('active', b.dataset.asTab === tabName));
    modal.querySelectorAll('[data-as-pane]').forEach(p => p.classList.toggle('active', p.dataset.asPane === tabName));
  }

  function openModal(tabName) {
    syncForm();
    if (tabName) switchTab(tabName);
    modal.classList.add('open');
  }
  function closeModal() {
    modal.classList.remove('open');
  }

  modal.querySelectorAll('[data-as-tab]').forEach(b => {
    b.addEventListener('click', () => switchTab(b.dataset.asTab));
  });

  elProvider.addEventListener('change', () => {
    const p = LLM_PROVIDERS[elProvider.value] || LLM_PROVIDERS.custom;
    elBaseUrl.value = p.baseUrl;
    elModel.value = p.defaultModel;
    elApiKey.placeholder = p.keyHint;
    elKeyLink.href = p.keyUrl || '#';
    elKeyLink.style.display = p.keyUrl ? 'inline' : 'none';
  });
  elTtsProvider.addEventListener('change', () => {
    syncTtsVisibility();
    elTtsVoice.value = elTtsProvider.value === 'elevenlabs'
      ? (cfg.elevenVoiceId || DEFAULT_CFG.elevenVoiceId)
      : (cfg.ttsVoice || 'nova');
  });
  elRate.addEventListener('input', () => { elRateVal.textContent = Number(elRate.value).toFixed(2); });
  elPitch.addEventListener('input', () => { elPitchVal.textContent = Number(elPitch.value).toFixed(2); });

  function saveFromForm() {
    const prev = loadCfg();
    const ttsMode = elTtsProvider.value || 'browser';
    cfg = Object.assign({}, prev, {
      enabled: !!elEnabled.checked,
      provider: elProvider.value,
      baseUrl: elBaseUrl.value.trim() || LLM_PROVIDERS[elProvider.value]?.baseUrl || prev.baseUrl,
      apiKey: elApiKey.value.trim(),
      model: elModel.value.trim() || LLM_PROVIDERS[elProvider.value]?.defaultModel || prev.model,
      persona: elPersona.value.trim() || DEFAULT_PERSONA,
      ttsProvider: ttsMode,
      sttLang: elSttLang.value || 'en-US',
      browserVoiceName: elBrowserVoice.value || '',
      ttsApiKey: elTtsKey.value.trim(),
      ttsBaseUrl: elTtsUrl.value.trim() || DEFAULT_CFG.ttsBaseUrl,
      ttsVoice: ttsMode === 'openai' ? (elTtsVoice.value.trim() || 'nova') : prev.ttsVoice,
      elevenVoiceId: ttsMode === 'elevenlabs' ? (elTtsVoice.value.trim() || DEFAULT_CFG.elevenVoiceId) : prev.elevenVoiceId,
      speechRate: Number(elRate.value) || 1.0,
      speechPitch: Number(elPitch.value) || 1.0
    });
    saveCfg(cfg);
    updateStageStatus();
  }

  document.getElementById('asSaveBtn')?.addEventListener('click', () => {
    saveFromForm();
    closeModal();
    window.CSMStage?.say?.('Makima-san Studio settings saved. Open 💬 chat or tap 🎙 Voice Chat whenever you’re ready.', [], false);
  });
  document.getElementById('asCloseBtn')?.addEventListener('click', closeModal);
  document.getElementById('asCloseX')?.addEventListener('click', closeModal);
  modal.addEventListener('click', e => { if (e.target === modal) closeModal(); });

  document.getElementById('asMalayPresetBtn')?.addEventListener('click', () => {
    elPersona.value =
      'Anda ialah Makima daripada Chainsaw Man, ketua Bahagian Khas Empat di Tokyo. ' +
      'Berbual dalam Bahasa Melayu yang tenang, mesra, sopan tetapi sedikit misteri. ' +
      'Pastikan jawapan ringkas dan semula jadi (1 hingga 3 ayat sahaja) supaya sesuai untuk perbualan suara.';
    elSttLang.value = 'ms-MY';
    if (elTtsProvider.value === 'off') elTtsProvider.value = 'browser';
    elBrowserVoice.value = '';
    syncTtsVisibility();
    saveFromForm();
    window.CSMStage?.applyPreset?.('smile');
    window.CSMStage?.say?.('Baiklah. Mulai sekarang, kita berbual dalam Bahasa Melayu.', [], false);
  });

  elBerasFile?.addEventListener('change', async () => {
    const file = elBerasFile.files?.[0];
    if (!file || !window.BerasTTS) return;
    try {
      const buf = await file.arrayBuffer();
      berasEngine = window.BerasTTS.createEngine(buf);
      if (elBerasStatus) {
        elBerasStatus.textContent = `Loaded ${file.name} (${(buf.byteLength / 1024).toFixed(1)} KB, 24 kHz Malay neural voice ready).`;
      }
    } catch (err) {
      berasEngine = null;
      if (elBerasStatus) elBerasStatus.textContent = `Error loading .brs1: ${err.message}`;
    }
  });

  document.getElementById('asTestVoiceBtn')?.addEventListener('click', () => {
    saveFromForm();
    window.CSMStage?.applyPreset?.('smile');
    const isMalay = /^ms\b/i.test(cfg.sttLang || '') || cfg.ttsProvider === 'beras';
    speakText(isMalay
      ? 'Selamat pagi. Harga nasi lemak ini RM 12.50 sahaja.'
      : 'Good. You’re listening closely today.');
  });
  document.getElementById('asStopVoiceBtn')?.addEventListener('click', stopSpeaking);

  document.getElementById('asFactAdd')?.addEventListener('click', () => {
    const txt = elFactInput.value.trim();
    if (!txt) return;
    const facts = loadFacts();
    facts.push({ text: txt, ts: new Date().toISOString() });
    saveFacts(facts);
    elFactInput.value = '';
  });

  document.getElementById('asExportMem')?.addEventListener('click', () => {
    const payload = { exportedAt: new Date().toISOString(), facts: loadFacts(), memory: loadMemory() };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `makima-airi-memory-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1500);
  });

  document.getElementById('asClearMem')?.addEventListener('click', () => {
    if (!confirm('Clear all Makima-san Studio messages and facts?')) return;
    saveMemory([]);
    saveFacts([]);
  });

  document.getElementById('asOpenWsBridge')?.addEventListener('click', () => {
    closeModal();
    window.AiriBridge?.openSettings?.();
  });

  // Wire stage buttons (capture #airiBtn before airi-bridge so standalone studio opens first)
  const airiBtn = document.getElementById('airiBtn');
  if (airiBtn) {
    airiBtn.addEventListener('click', (e) => {
      e.stopImmediatePropagation();
      openModal('brain');
    }, true);
  }

  document.getElementById('airiVoiceBtn')?.addEventListener('click', () => {
    if (voiceLoopActive) stopVoiceLoop();
    else startVoiceLoop();
  });

  // Intercept stage chat bar (#gcTextRow) when Standalone AIRI is enabled & configured (and External WS is not connected)
  const textRow = document.getElementById('gcTextRow');
  const textInput = document.getElementById('gcTextInput');
  textRow?.addEventListener('submit', (e) => {
    if (window.AiriBridge?.isConnected?.()) return;
    if (window.MiyoriaFeatures?.getSettings?.().enableAiriStandalone === false) return;
    cfg = loadCfg();
    const providerReady = !LLM_PROVIDERS[cfg.provider]?.needsKey || !!cfg.apiKey.trim();
    if (!cfg.enabled || !providerReady) return;
    const txt = textInput?.value?.trim();
    if (!txt) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    textInput.value = '';
    sendChat(txt);
  }, true);

  window.AiriStandalone = {
    openSettings: openModal,
    sendChat,
    speakText,
    stopSpeaking,
    startVoiceLoop,
    stopVoiceLoop,
    getConfig: () => loadCfg(),
    parseTaggedReply
  };

  syncForm();
  updateStageStatus();
})();
