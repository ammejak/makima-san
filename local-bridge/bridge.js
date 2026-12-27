/* Makima Local Bridge — External MCP Tool Server, Built-in PC Tools, CORS Proxy (Ollama/TTS) & Stream Chat SSE
 * Zero npm dependencies (Node.js 20+ built-ins only). Runs on http://127.0.0.1:8787
 */
const http = require('http');
const fs = require('fs');
const path = require('path');
const os = require('os');
const { spawn, execFile } = require('child_process');

const PORT = Number(process.env.MAKIMA_BRIDGE_PORT) || 8787;
const MCP_CONFIG_PATH = path.join(__dirname, 'mcp_servers.json');
const LOCAL_MEM_PATH = path.join(__dirname, 'local_memory.json');

// ---------- Local AI Stack Discovery & Windows Offline WAV TTS ----------
async function probeJson(url, timeoutMs = 1200) {
  const ac = new AbortController();
  const t = setTimeout(() => ac.abort(), timeoutMs);
  try {
    const r = await fetch(url, { signal: ac.signal });
    if (!r.ok) return null;
    return await r.json();
  } catch {
    return null;
  } finally {
    clearTimeout(t);
  }
}

async function getLocalStackStatus() {
  const [ollamaTags, lmModels] = await Promise.all([
    probeJson('http://127.0.0.1:11434/api/tags'),
    probeJson('http://127.0.0.1:1234/v1/models')
  ]);
  return {
    ok: true,
    ollama: {
      running: !!ollamaTags,
      models: Array.isArray(ollamaTags?.models) ? ollamaTags.models.map(m => m.name) : []
    },
    lmstudio: {
      running: !!lmModels,
      models: Array.isArray(lmModels?.data) ? lmModels.data.map(m => m.id) : []
    },
    windowsTts: process.platform === 'win32'
  };
}

function synthesizeWindowsWav(text, voiceHint = '') {
  return new Promise((resolve, reject) => {
    const clean = String(text || '').replace(/[\r\n]+/g, ' ').trim().slice(0, 600);
    if (!clean) return reject(new Error('Empty text'));
    const tmpWav = path.join(os.tmpdir(), `makima_tts_${Date.now()}_${Math.random().toString(36).slice(2)}.wav`);
    const psScript = `
Add-Type -AssemblyName System.Speech
$s = New-Object System.Speech.Synthesis.SpeechSynthesizer
$hint = $env:MAKIMA_TTS_VOICE
if ($hint) {
  $v = $s.GetInstalledVoices() | Where-Object { $_.VoiceInfo.Name -like "*$hint*" } | Select-Object -First 1
  if ($v) { $s.SelectVoice($v.VoiceInfo.Name) }
} else {
  $f = $s.GetInstalledVoices() | Where-Object { $_.VoiceInfo.Gender -eq 'Female' } | Select-Object -First 1
  if ($f) { $s.SelectVoice($f.VoiceInfo.Name) }
}
$s.Rate = 0
$s.SetOutputToWaveFile($env:MAKIMA_TTS_OUT)
$s.Speak($env:MAKIMA_TTS_TEXT)
$s.Dispose()
`;
    execFile(
      'powershell.exe',
      ['-NoProfile', '-Command', psScript],
      {
        timeout: 15000,
        env: Object.assign({}, process.env, {
          MAKIMA_TTS_TEXT: clean,
          MAKIMA_TTS_VOICE: String(voiceHint || '').trim(),
          MAKIMA_TTS_OUT: tmpWav
        })
      },
      (err) => {
        if (err) {
          try { fs.unlinkSync(tmpWav); } catch {}
          return reject(err);
        }
        try {
          const buf = fs.readFileSync(tmpWav);
          fs.unlinkSync(tmpWav);
          resolve(buf);
        } catch (readErr) {
          reject(readErr);
        }
      }
    );
  });
}

// ---------- Built-in External Tools ----------
const BUILTIN_TOOLS = [
  {
    name: 'web_search',
    description: 'Search the web using DuckDuckGo and return concise snippets.',
    source: 'builtin',
    parameters: {
      type: 'OBJECT',
      properties: { query: { type: 'STRING', description: 'Search query' } },
      required: ['query']
    }
  },
  {
    name: 'fetch_url',
    description: 'Fetch a web page URL and return its readable plain text.',
    source: 'builtin',
    parameters: {
      type: 'OBJECT',
      properties: { url: { type: 'STRING', description: 'HTTP/HTTPS URL to read' } },
      required: ['url']
    }
  },
  {
    name: 'get_clipboard',
    description: 'Read the user’s current Windows clipboard text.',
    source: 'builtin',
    parameters: { type: 'OBJECT', properties: {} }
  },
  {
    name: 'get_system_info',
    description: 'Get local PC info (OS, CPU, RAM, uptime, local time).',
    source: 'builtin',
    parameters: { type: 'OBJECT', properties: {} }
  }
];

async function runBuiltinTool(name, args = {}) {
  if (name === 'web_search') {
    const q = String(args.query || '').trim();
    if (!q) return { ok: false, error: 'Missing query' };
    const r = await fetch(`https://api.duckduckgo.com/?q=${encodeURIComponent(q)}&format=json&no_html=1&skip_disambig=1`);
    const d = await r.json();
    const snippets = [];
    if (d.AbstractText) snippets.push(d.AbstractText);
    if (d.Answer) snippets.push(d.Answer);
    for (const topic of (d.RelatedTopics || []).slice(0, 5)) {
      if (topic.Text) snippets.push(topic.Text);
    }
    return {
      ok: true,
      query: q,
      heading: d.Heading || '',
      results: snippets.length ? snippets : ['No instant summary found; try a more specific query.']
    };
  }

  if (name === 'fetch_url') {
    const u = String(args.url || '').trim();
    if (!/^https?:\/\//i.test(u)) return { ok: false, error: 'Invalid URL' };
    let parsed;
    try { parsed = new URL(u); } catch { return { ok: false, error: 'Invalid URL' }; }
    if (isPrivateOrLocalHost(parsed.hostname)) {
      return { ok: false, error: 'Blocked private, loopback, or metadata host (SSRF protection)' };
    }
    const r = await fetch(u, { headers: { 'User-Agent': 'MakimaSan/1.0' } });
    const html = await r.text();
    const text = html
      .replace(/<script[\s\S]*?<\/script>/gi, ' ')
      .replace(/<style[\s\S]*?<\/style>/gi, ' ')
      .replace(/<[^>]+>/g, ' ')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 2400);
    return { ok: true, status: r.status, text };
  }

  if (name === 'get_clipboard') {
    return new Promise((resolve) => {
      execFile('powershell.exe', ['-NoProfile', '-Command', 'Get-Clipboard -Raw'], { timeout: 3000 }, (err, stdout) => {
        if (err) resolve({ ok: false, error: err.message });
        else resolve({ ok: true, text: String(stdout || '').slice(0, 1500) });
      });
    });
  }

  if (name === 'get_system_info') {
    return {
      ok: true,
      platform: `${os.type()} ${os.release()} (${os.arch()})`,
      cpus: os.cpus().length,
      freeMemGB: Number((os.freemem() / 1e9).toFixed(2)),
      totalMemGB: Number((os.totalmem() / 1e9).toFixed(2)),
      uptimeMin: Math.round(os.uptime() / 60),
      localTime: new Date().toLocaleString()
    };
  }

  return null;
}

// ---------- External MCP Stdio Server Client ----------
class McpStdioClient {
  constructor(name, cfg) {
    this.name = name;
    this.cfg = cfg;
    this.proc = null;
    this.buf = '';
    this.nextId = 1;
    this.pending = new Map();
    this.tools = [];
  }

  async start() {
    this.proc = spawn(this.cfg.command, this.cfg.args || [], {
      env: Object.assign({}, process.env, this.cfg.env || {}),
      stdio: ['pipe', 'pipe', 'pipe']
    });
    this.proc.stdout.on('data', (chunk) => {
      this.buf += chunk.toString('utf8');
      let nl;
      while ((nl = this.buf.indexOf('\n')) >= 0) {
        const line = this.buf.slice(0, nl).trim();
        this.buf = this.buf.slice(nl + 1);
        if (!line) continue;
        try {
          const msg = JSON.parse(line);
          if (msg.id != null && this.pending.has(msg.id)) {
            const { resolve, reject } = this.pending.get(msg.id);
            this.pending.delete(msg.id);
            if (msg.error) reject(new Error(msg.error.message || 'MCP error'));
            else resolve(msg.result);
          }
        } catch {}
      }
    });
    this.proc.stderr.on('data', (d) => console.warn(`[MCP ${this.name}]`, d.toString().trim()));
    this.proc.on('exit', () => { this.proc = null; });

    await this.request('initialize', {
      protocolVersion: '2024-11-05',
      capabilities: {},
      clientInfo: { name: 'makima-local-bridge', version: '1.0.0' }
    });
    this.notify('notifications/initialized', {});
    const res = await this.request('tools/list', {});
    this.tools = (res?.tools || []).map(t => ({
      name: `mcp_${this.name}_${t.name}`.replace(/[^a-zA-Z0-9_]/g, '_'),
      originalName: t.name,
      server: this.name,
      source: `mcp:${this.name}`,
      description: t.description || `MCP tool ${t.name} from ${this.name}`,
      parameters: t.inputSchema || { type: 'OBJECT', properties: {} }
    }));
    console.log(`[MCP] Connected "${this.name}" (${this.tools.length} tools)`);
  }

  notify(method, params) {
    if (!this.proc?.stdin?.writable) return;
    this.proc.stdin.write(JSON.stringify({ jsonrpc: '2.0', method, params }) + '\n');
  }

  request(method, params) {
    return new Promise((resolve, reject) => {
      if (!this.proc?.stdin?.writable) return reject(new Error('MCP server not running'));
      const id = this.nextId++;
      this.pending.set(id, { resolve, reject });
      this.proc.stdin.write(JSON.stringify({ jsonrpc: '2.0', id, method, params }) + '\n');
      setTimeout(() => {
        if (this.pending.has(id)) {
          this.pending.delete(id);
          reject(new Error(`MCP timeout: ${method}`));
        }
      }, 15000);
    });
  }

  async callTool(originalName, args) {
    return this.request('tools/call', { name: originalName, arguments: args || {} });
  }
}

const mcpClients = new Map();

async function loadMcpServers() {
  if (!fs.existsSync(MCP_CONFIG_PATH)) return;
  try {
    const raw = JSON.parse(fs.readFileSync(MCP_CONFIG_PATH, 'utf8'));
    const servers = raw.mcpServers || raw;
    for (const [name, cfg] of Object.entries(servers)) {
      if (!cfg?.command || cfg.disabled) continue;
      const client = new McpStdioClient(name, cfg);
      try {
        await client.start();
        mcpClients.set(name, client);
      } catch (err) {
        console.warn(`[MCP] Failed to start "${name}":`, err.message);
      }
    }
  } catch (err) {
    console.warn('[MCP] Could not parse mcp_servers.json:', err.message);
  }
}

function getAllTools() {
  const list = [...BUILTIN_TOOLS];
  for (const c of mcpClients.values()) list.push(...c.tools);
  return list;
}

// ---------- Stream Chat SSE Hub (YouTube / Bilibili / Custom Push) ----------
const sseClients = new Set();

function broadcastStreamEvent(evt) {
  const payload = `data: ${JSON.stringify(evt)}\n\n`;
  for (const res of sseClients) {
    try { res.write(payload); } catch { sseClients.delete(res); }
  }
}

// ---------- HTTP Server ----------
function readJsonBody(req) {
  return new Promise((resolve, reject) => {
    let data = '';
    req.on('data', c => { data += c; if (data.length > 5_000_000) req.destroy(); });
    req.on('end', () => {
      try { resolve(data ? JSON.parse(data) : {}); }
      catch (e) { reject(e); }
    });
  });
}

function isPrivateOrLocalHost(hostname) {
  const h = String(hostname || '').toLowerCase().replace(/^\[|\]$/g, '');
  if (!h || h === 'localhost' || h === '::1' || h === '0.0.0.0' || h.endsWith('.local') || h.endsWith('.internal')) return true;
  if (/^127\./.test(h) || /^10\./.test(h) || /^192\.168\./.test(h) || /^169\.254\./.test(h)) return true;
  if (/^172\.(1[6-9]|2\d|3[01])\./.test(h)) return true;
  if (/^(fc|fd|fe80)/i.test(h)) return true;
  return false;
}

const ALLOWED_PROXY_HOSTS = new Set([
  '127.0.0.1',
  'localhost',
  'api.openai.com',
  'api.elevenlabs.io',
  'openrouter.ai',
  'api.groq.com',
  'api.deepseek.com',
  'generativelanguage.googleapis.com'
]);

function isAllowedProxyTarget(targetUrl) {
  try {
    const u = new URL(String(targetUrl || ''));
    if (u.protocol !== 'http:' && u.protocol !== 'https:') return false;
    return ALLOWED_PROXY_HOSTS.has(u.hostname.toLowerCase());
  } catch {
    return false;
  }
}

const EXTRA_ALLOWED_ORIGIN = (process.env.MAKIMA_ALLOWED_ORIGIN || '').trim();
function getAllowedCorsOrigin(req) {
  const origin = String(req.headers.origin || '').trim();
  if (!origin) return 'http://127.0.0.1:8000';
  if (EXTRA_ALLOWED_ORIGIN && origin === EXTRA_ALLOWED_ORIGIN) return origin;
  if (/^https?:\/\/(127\.0\.0\.1|localhost)(:\d+)?$/i.test(origin)) return origin;
  if (origin === 'https://ammejak.github.io') return origin;
  return null;
}

function sendJson(req, res, status, obj) {
  const corsOrigin = getAllowedCorsOrigin(req);
  const headers = {
    'Content-Type': 'application/json; charset=utf-8',
    'Vary': 'Origin'
  };
  if (corsOrigin) {
    headers['Access-Control-Allow-Origin'] = corsOrigin;
    headers['Access-Control-Allow-Headers'] = 'Content-Type, Authorization';
    headers['Access-Control-Allow-Methods'] = 'GET, POST, OPTIONS';
  }
  res.writeHead(status, headers);
  res.end(JSON.stringify(obj));
}

const server = http.createServer(async (req, res) => {
  const corsOrigin = getAllowedCorsOrigin(req);
  if (req.headers.origin && !corsOrigin) {
    res.writeHead(403, { 'Content-Type': 'application/json; charset=utf-8' });
    return res.end(JSON.stringify({ ok: false, error: 'Forbidden origin' }));
  }

  if (req.method === 'OPTIONS') {
    res.writeHead(204, {
      'Access-Control-Allow-Origin': corsOrigin || 'http://127.0.0.1:8000',
      'Access-Control-Allow-Headers': 'Content-Type, Authorization',
      'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
      'Vary': 'Origin'
    });
    return res.end();
  }

  const urlObj = new URL(req.url, `http://127.0.0.1:${PORT}`);

  try {
    if (req.method === 'GET' && urlObj.pathname === '/local/status') {
      return sendJson(req, res, 200, await getLocalStackStatus());
    }

    if (req.method === 'POST' && urlObj.pathname === '/tts/windows') {
      if (process.platform !== 'win32') return sendJson(req, res, 400, { ok: false, error: 'Windows TTS only available on Windows' });
      const { text, voice } = await readJsonBody(req);
      const wav = await synthesizeWindowsWav(text, voice);
      res.writeHead(200, {
        'Content-Type': 'audio/wav',
        'Content-Length': wav.length,
        'Access-Control-Allow-Origin': corsOrigin || 'http://127.0.0.1:8000',
        'Vary': 'Origin'
      });
      return res.end(wav);
    }

    if (req.method === 'GET' && urlObj.pathname === '/memory') {
      try {
        const raw = fs.existsSync(LOCAL_MEM_PATH) ? JSON.parse(fs.readFileSync(LOCAL_MEM_PATH, 'utf8')) : { version: 2, facts: [], memory: [] };
        return sendJson(req, res, 200, { ok: true, data: raw });
      } catch (err) {
        return sendJson(req, res, 500, { ok: false, error: err.message });
      }
    }

    if (req.method === 'POST' && urlObj.pathname === '/memory') {
      const body = await readJsonBody(req);
      fs.writeFileSync(LOCAL_MEM_PATH, JSON.stringify(body, null, 2), 'utf8');
      return sendJson(req, res, 200, { ok: true });
    }

    if (req.method === 'GET' && urlObj.pathname === '/health') {
      return sendJson(req, res, 200, {
        ok: true,
        port: PORT,
        tools: getAllTools().map(t => ({ name: t.name, source: t.source, description: t.description })),
        mcpServers: [...mcpClients.keys()]
      });
    }

    if (req.method === 'GET' && urlObj.pathname === '/tools') {
      return sendJson(req, res, 200, { ok: true, tools: getAllTools() });
    }

    if (req.method === 'POST' && urlObj.pathname === '/tools/call') {
      const { name, args } = await readJsonBody(req);
      const builtin = await runBuiltinTool(name, args);
      if (builtin !== null) return sendJson(req, res, 200, builtin);

      for (const client of mcpClients.values()) {
        const match = client.tools.find(t => t.name === name || t.originalName === name);
        if (match) {
          const result = await client.callTool(match.originalName, args);
          return sendJson(req, res, 200, { ok: true, server: client.name, result });
        }
      }
      return sendJson(req, res, 404, { ok: false, error: `Unknown tool: ${name}` });
    }

    // Allowlisted CORS-free proxy for local Ollama / LM Studio / TTS & trusted cloud LLM/TTS APIs
    if (req.method === 'POST' && urlObj.pathname === '/proxy') {
      const { targetUrl, method = 'POST', headers = {}, body } = await readJsonBody(req);
      if (!isAllowedProxyTarget(targetUrl)) {
        return sendJson(req, res, 403, { ok: false, error: 'Blocked targetUrl (only localhost/127.0.0.1 and allowlisted AI/TTS API hosts are permitted)' });
      }
      const upstream = await fetch(targetUrl, {
        method,
        headers,
        body: body != null ? (typeof body === 'string' ? body : JSON.stringify(body)) : undefined
      });
      const ct = upstream.headers.get('content-type') || 'application/octet-stream';
      const buf = Buffer.from(await upstream.arrayBuffer());
      res.writeHead(upstream.status, {
        'Content-Type': ct,
        'Access-Control-Allow-Origin': corsOrigin || 'http://127.0.0.1:8000',
        'Vary': 'Origin'
      });
      return res.end(buf);
    }

    if (req.method === 'GET' && urlObj.pathname === '/stream/events') {
      res.writeHead(200, {
        'Content-Type': 'text/event-stream',
        'Cache-Control': 'no-cache',
        'Connection': 'keep-alive',
        'Access-Control-Allow-Origin': corsOrigin || 'http://127.0.0.1:8000',
        'Vary': 'Origin'
      });
      res.write(`data: ${JSON.stringify({ type: 'connected', ts: Date.now() })}\n\n`);
      sseClients.add(res);
      req.on('close', () => sseClients.delete(res));
      return;
    }

    if (req.method === 'POST' && urlObj.pathname === '/stream/push') {
      const body = await readJsonBody(req);
      const evt = {
        type: 'chat',
        platform: String(body.platform || 'custom'),
        user: String(body.user || 'Viewer'),
        text: String(body.text || '').trim(),
        ts: Date.now()
      };
      if (evt.text) broadcastStreamEvent(evt);
      return sendJson(req, res, 200, { ok: true, delivered: sseClients.size });
    }

    sendJson(req, res, 404, { ok: false, error: 'Not found' });
  } catch (err) {
    sendJson(req, res, 500, { ok: false, error: String(err?.message || err) });
  }
});

loadMcpServers().finally(() => {
  server.listen(PORT, '127.0.0.1', () => {
    console.log(`Makima Local Bridge listening at http://127.0.0.1:${PORT}`);
    console.log(`Built-in tools: ${BUILTIN_TOOLS.map(t => t.name).join(', ')}`);
  });
});
