/* Makima Discord Voice & Movie Watch-Along Bot — Shared Private GitHub Gist Memory Sync */
require('dotenv').config();
const fs = require('fs');
const path = require('path');
const { PassThrough } = require('stream');
const WebSocket = require('ws');
const prism = require('prism-media');
const { Client, GatewayIntentBits, Partials } = require('discord.js');
const {
  joinVoiceChannel,
  createAudioPlayer,
  createAudioResource,
  StreamType,
  EndBehaviorType,
  NoSubscriberBehavior,
  entersState,
  VoiceConnectionStatus
} = require('@discordjs/voice');

const DISCORD_TOKEN = (process.env.DISCORD_TOKEN || '').trim();
const GEMINI_API_KEY = (process.env.GEMINI_API_KEY || '').trim();
const GEMINI_MODEL = process.env.GEMINI_LIVE_MODEL || 'models/gemini-2.5-flash-native-audio-preview-12-2025';
const GEMINI_TEXT_MODEL = (process.env.GEMINI_TEXT_MODEL || 'gemini-3.5-flash-lite').replace(/^models\//, '');
const MAKIMA_LANGUAGE = process.env.MAKIMA_LANGUAGE || 'English';
const MAKIMA_VOICE = process.env.MAKIMA_VOICE || 'Aoede';
const PREFIX = process.env.COMMAND_PREFIX || '!';

// Optional Private GitHub Gist sync (shares memory simultaneously with the website!)
const GITHUB_TOKEN = (process.env.GITHUB_TOKEN || '').trim();
let GIST_ID = (process.env.GIST_ID || '').trim();
const GIST_FILENAME = 'makima-memory.json';

const MEM_FILE = path.join(__dirname, 'memory.json');
const MAX_STORED_TURNS = 300;
const INJECT_RECENT_TURNS = 20;
const MAX_FACTS = 25;

if (!DISCORD_TOKEN || !GEMINI_API_KEY) {
  console.error('Missing DISCORD_TOKEN or GEMINI_API_KEY in discord-bot/.env');
  process.exit(1);
}

// ---------- Shared Memory Store (v2 schema, identical to Web App) ----------
function loadStore() {
  try {
    const raw = JSON.parse(fs.readFileSync(MEM_FILE, 'utf8'));
    if (Array.isArray(raw)) {
      return { version: 2, pinnedNotes: '', facts: [], memory: raw };
    }
    return {
      version: 2,
      pinnedNotes: String(raw.pinnedNotes || ''),
      facts: Array.isArray(raw.facts) ? raw.facts : [],
      memory: Array.isArray(raw.memory) ? raw.memory : []
    };
  } catch {
    return { version: 2, pinnedNotes: '', facts: [], memory: [] };
  }
}

function saveStore(store) {
  const clean = {
    version: 2,
    updatedAt: new Date().toISOString(),
    pinnedNotes: String(store.pinnedNotes || ''),
    facts: mergeFactsLists(store.facts, []),
    memory: mergeMemoryLists(store.memory, [])
  };
  fs.writeFileSync(MEM_FILE, JSON.stringify(clean, null, 2));
  return clean;
}

function mergeMemoryLists(a, b) {
  const merged = [...(Array.isArray(b) ? b : []), ...(Array.isArray(a) ? a : [])];
  const seen = new Set();
  const out = [];
  for (const m of merged) {
    if (!m || !m.text) continue;
    const key = `${m.role}|${String(m.text).trim()}|${String(m.ts || '').slice(0, 19)}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({
      role: m.role === 'user' ? 'user' : 'model',
      text: String(m.text).trim(),
      ts: m.ts || new Date().toISOString()
    });
  }
  out.sort((x, y) => String(x.ts).localeCompare(String(y.ts)));
  return out.slice(-MAX_STORED_TURNS);
}

function mergeFactsLists(a, b) {
  const merged = [...(Array.isArray(b) ? b : []), ...(Array.isArray(a) ? a : [])];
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

let gistPushTimer = null;

function appendMemory(role, text) {
  const clean = String(text || '').trim();
  if (!clean) return;
  const store = loadStore();
  const last = store.memory[store.memory.length - 1];
  if (last && last.role === role && last.text === clean) return;
  store.memory.push({ role, text: clean, ts: new Date().toISOString() });
  if (role === 'user') {
    const fact = extractDurableFact(clean);
    if (fact) store.facts.push({ text: fact, ts: new Date().toISOString() });
  }
  saveStore(store);
  scheduleGistPush();
}

function addFact(text) {
  const clean = String(text || '').trim();
  if (!clean) return;
  const store = loadStore();
  store.facts.push({ text: clean, ts: new Date().toISOString() });
  saveStore(store);
  scheduleGistPush();
}

// ---------- Private GitHub Gist Sync ----------
async function ensureGistExists() {
  if (!GITHUB_TOKEN || GIST_ID) return;
  try {
    const store = loadStore();
    const r = await fetch('https://api.github.com/gists', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${GITHUB_TOKEN}`,
        Accept: 'application/vnd.github+json',
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        description: 'Makima Shared Memory (Web + Discord Bot)',
        public: false,
        files: {
          [GIST_FILENAME]: { content: JSON.stringify(store, null, 2) }
        }
      })
    });
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    const created = await r.json();
    GIST_ID = created.id;
    console.log(`\n[Gist Sync] Created private Gist! Add this to your .env AND website Settings:\nGIST_ID=${GIST_ID}\n`);
  } catch (err) {
    console.warn('[Gist Sync] Could not auto-create Gist:', err.message);
  }
}

async function pullFromGist() {
  if (!GITHUB_TOKEN || !GIST_ID) return false;
  try {
    const r = await fetch(`https://api.github.com/gists/${encodeURIComponent(GIST_ID)}`, {
      headers: {
        Authorization: `Bearer ${GITHUB_TOKEN}`,
        Accept: 'application/vnd.github+json'
      }
    });
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    const gist = await r.json();
    const file = gist.files?.[GIST_FILENAME] || Object.values(gist.files || {})[0];
    if (file?.content) {
      const remote = JSON.parse(file.content);
      const local = loadStore();
      saveStore({
        pinnedNotes: remote.pinnedNotes || local.pinnedNotes || '',
        facts: mergeFactsLists(local.facts, remote.facts),
        memory: mergeMemoryLists(local.memory, remote.memory)
      });
    }
    return true;
  } catch (err) {
    console.warn('[Gist Sync] Pull failed:', err.message);
    return false;
  }
}

async function pushToGist() {
  if (!GITHUB_TOKEN || !GIST_ID) return false;
  try {
    await pullFromGist();
    const store = loadStore();
    const r = await fetch(`https://api.github.com/gists/${encodeURIComponent(GIST_ID)}`, {
      method: 'PATCH',
      headers: {
        Authorization: `Bearer ${GITHUB_TOKEN}`,
        Accept: 'application/vnd.github+json',
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        files: {
          [GIST_FILENAME]: { content: JSON.stringify(store, null, 2) }
        }
      })
    });
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    return true;
  } catch (err) {
    console.warn('[Gist Sync] Push failed:', err.message);
    return false;
  }
}

function scheduleGistPush() {
  if (!GITHUB_TOKEN || !GIST_ID) return;
  clearTimeout(gistPushTimer);
  gistPushTimer = setTimeout(() => { pushToGist(); }, 1200);
}

function buildSystemPrompt(movieTitle) {
  const store = loadStore();
  const parts = [
    `LANGUAGE PREFERENCE: Default to ${MAKIMA_LANGUAGE}, and switch naturally if the user speaks or asks for another language.`,
    'You are Makima from Chainsaw Man, leader of Public Safety Special Division 4. You are hanging out in a Discord voice channel with the user. Speak with calm, warm, slightly enigmatic composure in 1-2 short natural sentences.',
    movieTitle
      ? `MOVIE WATCH-ALONG MODE: You are currently watching "${movieTitle}" together with the user. React naturally when they talk about scenes or send screenshots.`
      : 'If the user shares movie screenshots or talks about a film, watch along and react naturally.'
  ];
  if (store.pinnedNotes && store.pinnedNotes.trim()) {
    parts.push(`Pinned facts & rules from the user:\n${store.pinnedNotes.trim()}`);
  }
  if (store.facts.length) {
    parts.push(`Remembered long-term facts about the user:\n${store.facts.map(f => '- ' + f.text).join('\n')}`);
  }
  const recent = store.memory.slice(-INJECT_RECENT_TURNS);
  if (recent.length) {
    parts.push(
      'Recent conversation memory (shared with the Makima web companion):\n' +
      recent.map(m => `${m.role === 'user' ? 'User' : 'Makima'}: ${m.text}`).join('\n')
    );
  }
  return parts.join('\n\n');
}

// ---------- Audio Resamplers ----------
function discord48kStereoTo16kMono(buf) {
  const frameCount = Math.floor(buf.length / 4);
  const outSamples = Math.floor(frameCount / 3);
  const out = Buffer.allocUnsafe(outSamples * 2);
  for (let i = 0; i < outSamples; i++) {
    const idx = i * 3 * 4;
    const l = buf.readInt16LE(idx);
    const r = buf.readInt16LE(idx + 2);
    out.writeInt16LE(Math.round((l + r) * 0.5), i * 2);
  }
  return out;
}

function gemini24kMonoTo48kStereo(buf) {
  const inSamples = Math.floor(buf.length / 2);
  const out = Buffer.allocUnsafe(inSamples * 2 * 4);
  for (let i = 0; i < inSamples; i++) {
    const s0 = buf.readInt16LE(i * 2);
    const s1 = i + 1 < inSamples ? buf.readInt16LE((i + 1) * 2) : s0;
    const mid = Math.round((s0 + s1) * 0.5);
    const o0 = i * 8;
    out.writeInt16LE(s0, o0);
    out.writeInt16LE(s0, o0 + 2);
    out.writeInt16LE(mid, o0 + 4);
    out.writeInt16LE(mid, o0 + 6);
  }
  return out;
}

// ---------- Guild Session Manager ----------
const sessions = new Map();

function createGeminiSession(guildId, textChannel, movieTitle = '') {
  const url =
    'wss://generativelanguage.googleapis.com/ws/google.ai.generativelanguage.v1beta.GenerativeService.BidiGenerateContent?key=' +
    encodeURIComponent(GEMINI_API_KEY);

  const ws = new WebSocket(url);
  const pcmOut = new PassThrough();
  const player = createAudioPlayer({
    behaviors: { noSubscriber: NoSubscriberBehavior.Play }
  });
  const resource = createAudioResource(pcmOut, { inputType: StreamType.Raw });
  player.play(resource);

  const session = {
    ws,
    player,
    pcmOut,
    connection: null,
    setupReady: false,
    movieTitle,
    outText: '',
    inText: '',
    textChannel,
    subscriptions: new Set()
  };

  ws.on('open', () => {
    ws.send(JSON.stringify({
      setup: {
        model: GEMINI_MODEL,
        generationConfig: {
          responseModalities: ['AUDIO'],
          speechConfig: {
            voiceConfig: { prebuiltVoiceConfig: { voiceName: MAKIMA_VOICE } }
          }
        },
        inputAudioTranscription: {},
        outputAudioTranscription: {},
        systemInstruction: { parts: [{ text: buildSystemPrompt(session.movieTitle) }] }
      }
    }));
  });

  ws.on('message', (raw) => {
    try {
      const msg = JSON.parse(raw.toString());
      if (msg.setupComplete) {
        session.setupReady = true;
        return;
      }
      const inTx = msg.serverContent?.inputTranscription?.text;
      if (inTx) session.inText += inTx;

      const outTx = msg.serverContent?.outputTranscription?.text;
      if (outTx) {
        if (session.inText.trim()) {
          appendMemory('user', session.inText);
          session.inText = '';
        }
        session.outText += outTx;
      }

      if (msg.serverContent?.turnComplete) {
        if (session.outText.trim()) {
          const line = session.outText.trim();
          appendMemory('model', line);
          if (session.textChannel) {
            session.textChannel.send(`**Makima:** ${line}`).catch(() => {});
          }
          session.outText = '';
        }
      }

      const parts = msg.serverContent?.modelTurn?.parts || [];
      for (const p of parts) {
        if (p.inlineData?.data && String(p.inlineData.mimeType || '').startsWith('audio/')) {
          const mono24 = Buffer.from(p.inlineData.data, 'base64');
          const stereo48 = gemini24kMonoTo48kStereo(mono24);
          session.pcmOut.write(stereo48);
        }
      }
    } catch (err) {
      console.warn('Gemini Live message parse error:', err.message);
    }
  });

  ws.on('close', () => { session.setupReady = false; });
  ws.on('error', (err) => { console.error('Gemini Live WS error:', err.message); });

  sessions.set(guildId, session);
  return session;
}

function attachVoiceReceiver(session) {
  const receiver = session.connection.receiver;
  receiver.speaking.on('start', (userId) => {
    if (session.subscriptions.has(userId)) return;
    session.subscriptions.add(userId);

    const opusStream = receiver.subscribe(userId, {
      end: { behavior: EndBehaviorType.AfterSilence, duration: 900 }
    });
    const decoder = new prism.opus.Decoder({ rate: 48000, channels: 2, frameSize: 960 });
    opusStream.pipe(decoder);

    decoder.on('data', (pcm48) => {
      if (!session.setupReady || session.ws.readyState !== WebSocket.OPEN) return;
      const pcm16 = discord48kStereoTo16kMono(pcm48);
      session.ws.send(JSON.stringify({
        realtimeInput: {
          audio: {
            data: pcm16.toString('base64'),
            mimeType: 'audio/pcm;rate=16000'
          }
        }
      }));
    });

    const cleanup = () => {
      session.subscriptions.delete(userId);
      decoder.destroy();
    };
    opusStream.on('end', cleanup);
    opusStream.on('error', cleanup);
  });
}

function destroySession(guildId) {
  const s = sessions.get(guildId);
  if (!s) return;
  try { s.ws.close(); } catch {}
  try { s.player.stop(); } catch {}
  try { s.connection?.destroy(); } catch {}
  sessions.delete(guildId);
  pushToGist();
}

// ---------- Text Reply Helper (for DMs & server text chat when not in voice) ----------
async function replyViaGeminiText(promptText, imgAttachment) {
  await pullFromGist();
  const parts = [];
  if (imgAttachment) {
    try {
      const res = await fetch(imgAttachment.url);
      const arr = Buffer.from(await res.arrayBuffer());
      parts.push({
        inlineData: {
          mimeType: imgAttachment.contentType || 'image/jpeg',
          data: arr.toString('base64')
        }
      });
    } catch {}
  }
  parts.push({ text: promptText || 'What do you think of this?' });

  const fallbackModels = [...new Set([GEMINI_TEXT_MODEL, 'gemini-3.5-flash-lite', 'gemini-3.5-flash', 'gemini-flash-latest'])];
  let data = null;
  let lastStatus = 0;
  for (const modelName of fallbackModels) {
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(modelName)}:generateContent?key=${encodeURIComponent(GEMINI_API_KEY)}`;
    const r = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: buildSystemPrompt('') }] },
        contents: [{ role: 'user', parts }]
      })
    });
    if (r.ok) {
      data = await r.json();
      break;
    }
    lastStatus = r.status;
    if (r.status !== 404 && r.status !== 503 && r.status !== 429) {
      throw new Error(`Gemini HTTP ${r.status}`);
    }
  }
  if (!data) throw new Error(`Gemini HTTP ${lastStatus}`);
  const reply = data.candidates?.[0]?.content?.parts?.map(p => p.text || '').join('').trim();
  if (reply) {
    appendMemory('user', promptText || '[shared image]');
    appendMemory('model', reply);
  }
  return reply || '…';
}

// ---------- Discord Client ----------
const intents = [
  GatewayIntentBits.Guilds,
  GatewayIntentBits.GuildMessages,
  GatewayIntentBits.DirectMessages,
  GatewayIntentBits.GuildVoiceStates
];
if (process.env.ENABLE_MESSAGE_CONTENT === '1') {
  intents.push(GatewayIntentBits.MessageContent);
}
const client = new Client({
  intents,
  partials: [Partials.Channel]
});

client.once('clientReady', async () => {
  console.log(`Makima Discord Bot logged in as ${client.user.tag}`);
  if (GITHUB_TOKEN) {
    await ensureGistExists();
    const ok = await pullFromGist();
    console.log(ok ? `[Gist Sync] Connected to private Gist ${GIST_ID}` : '[Gist Sync] Running with local memory.json');
    setInterval(() => { pullFromGist(); }, 30000);
  }
});

client.on('messageCreate', async (message) => {
  if (message.author.bot) return;
  const content = message.content.trim();
  const isDM = !message.guild;
  const mentioned = !isDM && message.mentions.has(client.user);

  const imgAttachment = [...message.attachments.values()].find(a =>
    String(a.contentType || '').startsWith('image/')
  );

  // Direct Message chat with Makima (no prefix needed!)
  if (isDM && !content.startsWith(PREFIX)) {
    if (!content && !imgAttachment) return;
    try {
      await message.channel.sendTyping();
      const reply = await replyViaGeminiText(content, imgAttachment);
      return message.reply(reply);
    } catch (err) {
      return message.reply('Could not reach Gemini right now: ' + err.message);
    }
  }

  if (!content.startsWith(PREFIX) && !mentioned) return;

  const withoutPrefix = content.startsWith(PREFIX)
    ? content.slice(PREFIX.length).trim()
    : content.replace(`<@${client.user.id}>`, '').replace(`<@!${client.user.id}>`, '').trim();

  const [cmdRaw, ...rest] = withoutPrefix.split(/\s+/);
  const cmd = (cmdRaw || '').toLowerCase();
  const arg = rest.join(' ');

  if (cmd === 'join' || cmd === 'watch') {
    if (isDM) return message.reply('Use `!join` or `!watch <movie>` inside a server channel while connected to a voice channel.');
    const vc = message.member?.voice?.channel;
    if (!vc) {
      return message.reply('Join a Discord voice channel first, then run `!join` or `!watch <movie>`.');
    }
    await pullFromGist();
    destroySession(message.guild.id);
    const session = createGeminiSession(message.guild.id, message.channel, cmd === 'watch' ? (arg || 'our movie') : '');
    const connection = joinVoiceChannel({
      channelId: vc.id,
      guildId: vc.guild.id,
      adapterCreator: vc.guild.voiceAdapterCreator,
      selfDeaf: false
    });
    session.connection = connection;
    connection.subscribe(session.player);
    await entersState(connection, VoiceConnectionStatus.Ready, 15_000);
    attachVoiceReceiver(session);

    const st = loadStore();
    return message.reply(
      cmd === 'watch'
        ? `Joined **${vc.name}** for movie watch-along${arg ? ` (**${arg}**)` : ''} (loaded ${st.memory.length} msgs & ${st.facts.length} facts).`
        : `Joined **${vc.name}** (loaded ${st.memory.length} msgs & ${st.facts.length} facts). Speak whenever you’re ready.`
    );
  }

  if (cmd === 'leave') {
    if (isDM) return;
    destroySession(message.guild.id);
    return message.reply('Left the voice channel and synced memory.');
  }

  if (cmd === 'remember') {
    if (!arg) return message.reply('Usage: `!remember <fact>`');
    addFact(arg);
    return message.reply(`Remembered & synced: "${arg}"`);
  }

  if (cmd === 'memory') {
    const st = loadStore();
    return message.reply(
      `Shared memory: **${st.memory.length}** messages · **${st.facts.length}** long-term facts · Gist sync: **${GITHUB_TOKEN && GIST_ID ? 'ON' : 'OFF (local only)'}**`
    );
  }

  if (cmd === 'sync') {
    const ok = await pushToGist();
    const st = loadStore();
    return message.reply(
      ok
        ? `Synced with website Gist! (${st.memory.length} messages, ${st.facts.length} facts)`
        : 'Gist sync is not configured yet—add `GITHUB_TOKEN` and `GIST_ID` to `discord-bot/.env`.'
    );
  }

  if (cmd === 'makima' || mentioned) {
    const promptText = cmd === 'makima' ? arg : withoutPrefix;
    const session = !isDM ? sessions.get(message.guild.id) : null;

    if (session && session.setupReady && session.ws.readyState === WebSocket.OPEN) {
      if (imgAttachment) {
        try {
          const res = await fetch(imgAttachment.url);
          const arr = Buffer.from(await res.arrayBuffer());
          session.ws.send(JSON.stringify({
            realtimeInput: {
              video: {
                data: arr.toString('base64'),
                mimeType: imgAttachment.contentType || 'image/jpeg'
              }
            }
          }));
        } catch (err) {
          console.warn('Could not fetch attachment:', err.message);
        }
      }
      if (promptText) {
        appendMemory('user', promptText);
        session.ws.send(JSON.stringify({ realtimeInput: { text: promptText } }));
      }
      return;
    }

    // Fallback to direct text reply when not in a voice channel
    try {
      await message.channel.sendTyping();
      const reply = await replyViaGeminiText(promptText, imgAttachment);
      return message.reply(reply);
    } catch (err) {
      return message.reply('Could not reach Gemini right now: ' + err.message);
    }
  }
});

client.login(DISCORD_TOKEN);
