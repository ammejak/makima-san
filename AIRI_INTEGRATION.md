# Connecting Makima 2.5D to Project AIRI (`moeru-ai/airi`)

This repository includes a built-in native WebSocket bridge ([`lib/airi-bridge.js`](lib/airi-bridge.js)) that connects your **Makima 2.5D PSD stage** directly to **[moeru-ai/airi](https://github.com/moeru-ai/airi)** using AIRI's `@proj-airi/server-sdk` protocol.

Your Makima 2.5D rig keeps all of its hair physics, blinking, outfits, room lighting, and OBS sync while AIRI acts as the **AI brain** (multi-LLM providers, TTS, long-term memory, Discord/Telegram, Minecraft/Factorio, MCP tools).

---

## Quick Start

### 1. Start Project AIRI's WebSocket Server
Run AIRI on the same machine (default WebSocket port is `6121`):

```bash
# Inside your moeru-ai/airi clone:
pnpm dev              # Web stage + server-runtime (ws://localhost:6121/ws)
# or desktop:
pnpm dev:tamagotchi
```

*(If you run AIRI Desktop installed via winget/Homebrew/Scoop, enable the **Server Channel** in AIRI's Settings so `ws://localhost:6121/ws` is active.)*

### 2. Start Makima 2.5D
Serve this repo locally (for example with your existing OBS server):

```bash
python3 obs_server.py
```

Open the local URL in your browser.

### 3. Connect Makima to AIRI
1. Click the **`AIRI`** button in the bottom action bar of the Makima stage.
2. Confirm **AIRI WebSocket URL** is `ws://localhost:6121/ws` (add your **Auth Token** only if you configured one in AIRI).
3. Choose your **Lip-Sync Mode**:
   - **Cadence (pairs with AIRI TTS)** *(default)* — animates Makima's mouth naturally while AIRI plays its own TTS audio (ElevenLabs, Kokoro, OpenAI, Azure, etc.) so there is no double voice.
   - **Browser TTS + Lip-Sync** — speaks AIRI's replies in the browser if you are running AIRI headless without audio output.
   - **Off (use Mic Lip-Sync)** — use Studio's real-time audio/mic lip-sync (e.g., via a virtual audio cable from AIRI).
4. Click **Connect to AIRI**. The indicator dot turns green once AIRI acknowledges the `makima-25d-stage` module.

---

## What Gets Synced

| Direction | AIRI Event | Makima 2.5D Behavior |
|---|---|---|
| AIRI → Makima | `output:gen-ai:chat:message` / `output:gen-ai:chat:complete` | Strips `<|ACT ...|>` and `<|EMOTE_...|>` tags, updates Makima's caption, switches facial expression (`smile`, `surprise`, `jito`, `usume`, `winkL`, `neutral`, or `"Bang."` effect), and drives `#pMouthOpen` lip-sync. |
| AIRI → Makima | `output:gen-ai:chat:tool-call` | Switches to thoughtful `usume` expression and `AIRI Thinking` status while AIRI executes tools / game actions. |
| AIRI → Makima | `spark:notify` | Displays proactive AIRI notifications and reacts with an expression. |
| Makima → AIRI | `input:text` | While connected to AIRI, messages typed into the stage chat bar (`💬`) or the AIRI modal test box are sent directly to AIRI instead of Gemini Live. |
| Both | `transport:connection:heartbeat` | Automatic `ping` (`🩵`) / `pong` (`💛`) keepalive every 15s with auto-reconnect. |

---

## Tip: Using with OBS
Run `python3 obs_server.py`, enable **OBS Sync** in Studio mode, and paste the OBS Browser Source URL into OBS. Every expression and lip-sync movement driven by AIRI will mirror live into your OBS scene with a transparent background.
