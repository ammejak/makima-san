/* Makima Discord Voice & Movie Watch-Along Bot (Gemini Live API) */
require('dotenv').config();
const fs = require('fs');
const path = require('path');
const { PassThrough } = require('stream');
const WebSocket = require('ws');
const prism = require('prism-media');
const { Client, GatewayIntentBits } = require('discord.js');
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

const DISCORD_TOKEN = process.env.DISCORD_TOKEN;
const GEMINI_API_KEY = process.env.GEMINI_API_KEY;
const GEMINI_MODEL = process.env.GEMINI_LIVE_MODEL || 'models/gemini-2.5-flash-native-audio-preview-12-2025';
const MAKIMA_LANGUAGE = process.env.MAKIMA_LANGUAGE || 'English';
const MAKIMA_VOICE = process.env.MAKIMA_VOICE || 'Aoede';
const PREFIX = process.env.COMMAND_PREFIX || '!';
const MEM_FILE = path.join(__dirname, 'memory.json');

if (!DISCORD_TOKEN || !GEMINI_API_KEY) {
  console.error('Missing DISCORD_TOKEN or GEMINI_API_KEY in .env');
  process.exit(1);
}

// ---------- Persistent Memory ----------
function loadMemory() {
  try {
    const data = JSON.parse(fs.readFileSync(MEM_FILE, 'utf8'));
    return Array.isArray(data) ? data : [];
  } catch {
    return [];
  }
}
function appendMemory(role, text) {
  const clean = String(text || '').trim();
  if (!clean) return;
  const mem = loadMemory();
  const last = mem[mem.length - 1];
  if (last && last.role === role && last.text === clean) return;
  mem.push({ role, text: clean, ts: new Date().toISOString() });
  fs.writeFileSync(MEM_FILE, JSON.stringify(mem.slice(-300), null, 2));
}

function buildSystemPrompt(movieTitle) {
  const parts = [
    `LANGUAGE PREFERENCE: Default to ${MAKIMA_LANGUAGE}, and switch naturally if the user speaks or asks for another language.`,
    'You are Makima from Chainsaw Man, leader of Public Safety Special Division 4. You are hanging out in a Discord voice channel with the user. Speak with calm, warm, slightly enigmatic composure in 1-2 short natural sentences.',
    movieTitle
      ? `MOVIE WATCH-ALONG MODE: You are currently watching "${movieTitle}" together with the user. React naturally when they talk about scenes or send screenshots.`
      : 'If the user shares movie screenshots or talks about a film, watch along and react naturally.'
  ];
  const recent = loadMemory().slice(-20);
  if (recent.length) {
    parts.push(
      'Recent conversation memory:\n' +
      recent.map(m => `${m.role === 'user' ? 'User' : 'Makima'}: ${m.text}`).join('\n')
    );
  }
  return parts.join('\n\n');
}

// ---------- Audio Resamplers ----------
// Discord 48kHz stereo Int16 PCM -> Gemini 16kHz mono Int16 PCM (3:1 decimation + L/R mix)
function discord48kStereoTo16kMono(buf) {
  const frameCount = Math.floor(buf.length / 4); // 2 channels * 2 bytes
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

// Gemini 24kHz mono Int16 PCM -> Discord 48kHz stereo Int16 PCM (2x linear upsample + mono->stereo)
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

  ws.on('close', () => {
    session.setupReady = false;
  });
  ws.on('error', (err) => {
    console.error('Gemini Live WS error:', err.message);
  });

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
}

// ---------- Discord Client ----------
const client = new Client({
  intents: [
    GatewayIntentBits.Guilds,
    GatewayIntentBits.GuildMessages,
    GatewayIntentBits.MessageContent,
    GatewayIntentBits.GuildVoiceStates
  ]
});

client.once('ready', () => {
  console.log(`Makima Discord Bot logged in as ${client.user.tag}`);
});

client.on('messageCreate', async (message) => {
  if (message.author.bot || !message.guild) return;
  const content = message.content.trim();
  const mentioned = message.mentions.has(client.user);

  if (!content.startsWith(PREFIX) && !mentioned) return;

  const withoutPrefix = content.startsWith(PREFIX)
    ? content.slice(PREFIX.length).trim()
    : content.replace(`<@${client.user.id}>`, '').replace(`<@!${client.user.id}>`, '').trim();

  const [cmdRaw, ...rest] = withoutPrefix.split(/\s+/);
  const cmd = (cmdRaw || '').toLowerCase();
  const arg = rest.join(' ');

  if (cmd === 'join' || cmd === 'watch') {
    const vc = message.member?.voice?.channel;
    if (!vc) {
      return message.reply('Join a Discord voice channel first, then run `!join` or `!watch <movie>`.');
    }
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

    return message.reply(
      cmd === 'watch'
        ? `Joined **${vc.name}** for movie watch-along${arg ? ` (**${arg}**)` : ''}. Speak in voice or drop a screenshot anytime.`
        : `Joined **${vc.name}**. Speak whenever you’re ready.`
    );
  }

  if (cmd === 'leave') {
    destroySession(message.guild.id);
    return message.reply('Left the voice channel.');
  }

  if (cmd === 'makima' || mentioned) {
    const promptText = cmd === 'makima' ? arg : withoutPrefix;
    const session = sessions.get(message.guild.id);
    if (!session || !session.setupReady || session.ws.readyState !== WebSocket.OPEN) {
      return message.reply('Run `!join` in a voice channel first so Makima can connect to Gemini Live.');
    }

    // Forward any attached movie screenshot so Makima can see the scene!
    const imgAttachment = [...message.attachments.values()].find(a =>
      String(a.contentType || '').startsWith('image/')
    );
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
  }
});

client.login(DISCORD_TOKEN);
