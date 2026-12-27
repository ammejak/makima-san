<div align="center">

<img src="assets/makima-san-banner.svg" alt="Makima-san — Unified 2.5D AI Companion" width="100%">

<p>
  <strong>An AI companion who lives in your browser, floats on your desktop, streams to OBS, and hangs out in your Discord.</strong><br>
  Zero GPU required · 100% browser-standalone PWA or full local desktop suite · Every feature toggleable in Settings.
</p>

<p>
  <a href="https://ammejak.github.io/makima-san/"><img src="https://img.shields.io/badge/Live%20PWA-ammejak.github.io%2Fmakima--san-c9384a?style=for-the-badge" alt="Live PWA"></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/License-MIT-f2b866?style=for-the-badge" alt="MIT License"></a>
  <img src="https://img.shields.io/badge/2.5D%20Rig-WebGL%20PSD-2b121d?style=for-the-badge" alt="WebGL 2.5D PSD">
  <img src="https://img.shields.io/badge/TTS-Beras--TTS%20(BM)%20%7C%20ElevenLabs%20%7C%20OpenAI-2b121d?style=for-the-badge" alt="Multi-TTS">
</p>

</div>

---

## Why Makima-san?

Most AI VTuber stacks force you to run Docker, VTube Studio, and a dedicated NVIDIA GPU just to say hello. **Makima-san** unifies two full companion lineages — a **Gemini Live + Desktop/VTuber Suite** and a **100% Browser-Standalone Multi-LLM AIRI + Beras-TTS Edition** — into a single lightweight codebase that runs straight in your browser (GitHub Pages / PWA) and scales up cleanly to a Windows desktop pet, OBS broadcast overlay, local MCP tools, and a Discord voice & slash-command bot.

---

## Architecture at a Glance

```mermaid
flowchart TB
    subgraph Client["Browser / PWA · 2.5D PSD Stage (index.html)"]
        Stage["2.5D WebGL Rig & Stage<br/>(app.js · csm-stage.js)<br/>Hair physics · Blink · Outfits · Touch"]
        OBS["OBS Broadcast Overlay<br/>(miyoria-features.js)<br/>Typewriter subtitles · Emotion dot · Voice bars"]
        Settings["Unified Settings & Feature Toggles<br/>(Tick / Untick EVERY feature + Emergency Stop)"]
    end

    subgraph Brains["Pluggable AI Brains & Voices"]
        Gemini["Gemini Live API<br/>(gemini-companion.js)<br/>Native audio · Webcam · Screen share · Tools"]
        AIRI["AIRI Standalone Studio<br/>(airi-standalone.js)<br/>OpenRouter · OpenAI · Groq · DeepSeek · Ollama"]
        TTS["Multi-TTS & Lip-Sync<br/>Beras-TTS (Bahasa Melayu ~30 KB)<br/>ElevenLabs · OpenAI/Kokoro · Browser · WinTTS"]
        AIRIWS["Project AIRI WS Bridge<br/>(airi-bridge.js → ws://localhost:6121/ws)"]
    end

    subgraph Local["Optional Local Desktop Suite (Windows / Node.js)"]
        Launcher["MakimaSan.exe Launcher<br/>(MakimaLauncher.cs)<br/>Built-in HTTP server · Run Online · 1-Click Local"]
        Pet["Transparent Electron Desktop Pet<br/>(desktop-pet/main.js)<br/>Always-on-top · Click-through Ctrl+Shift+T"]
        Bridge["Hardened Local MCP Bridge (:8787)<br/>(local-bridge/bridge.js)<br/>MCP stdio · Web/PC tools · Allowlisted CORS proxy"]
    end

    subgraph Social["Discord Bot & Shared Cloud Memory"]
        Bot["Discord Voice & Slash Bot<br/>(discord-bot/bot.js)<br/>/me · /remind · /miyo · Mind Loop · Voice"]
        Gist[("Private GitHub Gist<br/>makima-memory.json<br/>Turns · Facts · Profiles · Reminders · Toggles")]
    end

    Stage <--> Gemini
    Stage <--> AIRI
    AIRI --> TTS
    Stage <--> AIRIWS
    Stage --> OBS
    Settings --> Stage
    Settings --> Gemini
    Settings --> AIRI
    Settings --> OBS

    Launcher --> Stage
    Launcher --> Pet
    Launcher --> Bridge
    Launcher --> Bot
    Gemini <--> Bridge

    Gemini <--> Gist
    Bot <--> Gist
```

---

## What Makima-san Does

| Area | What she does |
| :--- | :--- |
| **2.5D Live Stage** | Auto-rigs layered PSD art in WebGL (`lib/app.js`, `lib/csm-stage.js`) with hair physics, auto-blink, outfits, Special Division 4 room lighting, touch/head-pat hotspots, and a decluttered 5-button dock + `⋯` More menu. |
| **Gemini Live Brain** | Real-time native audio voice chat, webcam vision, Discord/movie screen share watch-along, function/tool calling, inner thoughts, and bilingual voice (`lib/gemini-companion.js`). |
| **AIRI Multi-LLM Studio** | 100% client-side OpenRouter, OpenAI, Gemini, Groq, DeepSeek, local Ollama, or custom OpenAI-compatible endpoints with streaming SSE replies and AIRI emotion tags (`<\|EMOTE_*\|>`, `<\|BANG\|>`) (`lib/airi-standalone.js`). |
| **Voice TTS & Beras-TTS** | Free browser speech, OpenAI / Kokoro-FastAPI TTS, ElevenLabs with real WebAudio `AnalyserNode` waveform lip-sync, Windows offline WAV TTS, plus **[`beras-tts`](beras-tts/README.md)** — an ultra-tiny (~30 KB) Bahasa Melayu neural/DSP TTS. |
| **Autonomy & Mind Loop** | Periodic autonomous check-ins governed by a per-channel **talkativeness ceiling** (`off` \| `mention-only` \| `quiet` \| `normal` \| `lively`) and an instant **🛑 Emergency Stop** (`lib/miyoria-features.js`, `discord-bot/bot.js`). |
| **Profiles & Reminders** | Tracks per-user nicknames, affinity (0–100), personal facts, privacy opt-outs (`opt_out_dm`, `opt_out_proactive`), and due-time reminders — synced between Web and Discord via GitHub Gist. |
| **OBS Broadcast Overlay** | Dedicated transparent broadcast mode (`?overlay=1` or `⋯` → `📺 OBS Overlay`) featuring typewriter subtitles, a color-coded emotion dot, live status badge, and left-edge audio voice bars. |
| **VTuber & Desktop Pet** | Transparent always-on-top Electron Desktop Pet (`desktop-pet/`), Twitch/Stream Chat, Multi-Character & Group Chat (`lib/vtuber-suite.js`), and external MCP stdio server tools (`local-bridge/bridge.js`). |
| **Project AIRI Bridge** | Native `@proj-airi/server-sdk` WebSocket bridge (`lib/airi-bridge.js`) to connect your 2.5D stage to a local `moeru-ai/airi` server (`ws://localhost:6121/ws`). |
| **Discord Bot & Gist Sync** | Joins Discord voice channels for live talk & movie watch-alongs, responds to DMs and `@mentions`, registers `/me`, `/remind`, and `/miyo` slash commands, and syncs memory bidirectionally with the web app via a private GitHub Gist. |

---

## Every Feature Toggleable in Settings

Open **⚙️ Settings → All Feature Toggles** (or use `/miyo toggle` on Discord) to tick or untick **any** subsystem cleanly:

| Category | Toggleable Features |
| :--- | :--- |
| **AI Brains & Voice** | Gemini Live Voice & Chat · AIRI Standalone Studio & Multi-LLM Voice · Beras-TTS (Bahasa Melayu) · Project AIRI External WS Bridge |
| **Vision & Stage** | Webcam Vision · Screen Share Watch-Along · Stage Reactions/Expressions/Moments/Outfits · Touch, Head-Pat & Desk Hotspots |
| **VTuber, Discord & Broadcast** | VTuber Suite (Local LLM / MCP / Twitch / Group Chat) · Discord & Watch-Along Panel · GitHub Gist Cloud Memory Sync · OBS Broadcast Overlay |
| **Autonomy & Social** | Autonomous Mind Loop (+ interval) · Per-User Profiles & Affinity · Reminders · Discord Slash Commands · Talkativeness Ceiling · **🛑 Emergency Stop** |

---

## Discord Commands

| Command | Access | What it does |
| :--- | :--- | :--- |
| `/me profile` | Everyone | View your nickname, affinity score (0–100), remembered facts, and privacy flags |
| `/me nickname <name>` | Everyone | Set what Makima-san calls you |
| `/me privacy` | Everyone | Opt out of DMs (`opt_out_dm`) or proactive check-ins (`opt_out_proactive`) |
| `/remind add <in> <text>` | Everyone | Set a reminder (e.g. `15m`, `2h`, `1d`) synced with the Web app |
| `/remind list` / `clear` | Everyone | View or clear your pending reminders |
| `/miyo talkativeness <mode>` | Admin / Owner | Set channel ceiling: `off` \| `mention-only` \| `quiet` \| `normal` \| `lively` |
| `/miyo toggle <feature> <on/off>` | Admin / Owner | Live-toggle Mind Loop, Profiles, Reminders, OBS Overlay, or Slash Commands |
| `/miyo stop` / `/miyo resume` | Admin / Owner | **Emergency Stop** (leaves voice, silences autonomous actions) / Resume |
| `/miyo status` | Everyone | Show active flags, memory counts, and Gist sync status |
| `!join` / `!watch <movie>` / `!leave` | Server Voice | Join/leave voice channel for Gemini Live voice chat or movie watch-along |
| `!remember <fact>` / `!memory` / `!sync` | Server / DM | Save a fact, inspect memory stats, or force GitHub Gist sync |

---

## Security Hardening

Makima-san is hardened for safe local and public use:
- **Strict CORS & SSRF Protection (`local-bridge/bridge.js`):** Replaces wildcard `*` CORS with an explicit origin allowlist (`localhost`/`127.0.0.1`, `https://ammejak.github.io`, or `MAKIMA_ALLOWED_ORIGIN`); blocks private, loopback, and cloud metadata IPs (`169.254.169.254`, `10.0.0.0/8`, `192.168.0.0/16`, etc.) in `fetch_url`; restricts `/proxy` to allowlisted local & cloud AI/TTS hosts.
- **Secret-Safe Embedded HTTP Server (`MakimaLauncher.cs`):** Enforces strict root directory prefix checks and blocks serving dotfiles (`.env`, `.git`), backend folders (`discord-bot/`, `local-bridge/`, `desktop-pet/`), memory files (`memory.json`), and scripts/binaries over HTTP (`403 Forbidden` + `X-Content-Type-Options: nosniff`).
- **Discord Authorization & Mention Safety (`discord-bot/bot.js`):** Restricts `/miyo` admin controls to `Administrator` / `ManageGuild` or `OWNER_USER_ID`, and enforces `allowedMentions: { parse: ['users'] }` so LLM outputs can never ping `@everyone` or `@here`.
- **Sandboxed Desktop Pet (`desktop-pet/main.js`):** Runs with `contextIsolation: true`, `nodeIntegration: false`, `sandbox: true`, origin-scoped media permissions, and locked navigation.

---

## Repository Structure

```text
makima-san/
├── index.html                 # Main 2.5D Companion & Studio entry point (PWA)
├── manifest.json              # PWA manifest
├── assets/                    # README banner & visual assets
├── lib/
│   ├── app.js, renderer.js…   # 2.5D WebGL PSD auto-rigging & physics engine
│   ├── csm-stage.js           # Special Division 4 stage UI, outfits, reactions & More menu
│   ├── gemini-companion.js    # Gemini Live native audio, vision, tools, Gist sync & Settings
│   ├── airi-standalone.js     # Standalone Multi-LLM brain, Multi-TTS lip-sync & voice loop
│   ├── airi-bridge.js         # Project AIRI (@proj-airi/server-sdk) WebSocket bridge
│   ├── miyoria-features.js    # OBS Broadcast Overlay, Profiles, Reminders, Mind Loop & Toggles
│   └── vtuber-suite.js        # Local LLM/TTS, Twitch chat, Multi-character & MCP UI
├── beras-tts/                 # Ultra-tiny Bahasa Melayu neural/DSP TTS + Colab training
├── discord-bot/               # Discord Voice, Slash Commands, Mind Loop & Gist Sync bot
├── local-bridge/              # Hardened local MCP stdio bridge & allowlisted AI/TTS proxy
├── desktop-pet/               # Transparent Electron Desktop Pet
├── MakimaLauncher.cs          # Windows Desktop & Online Suite launcher (build_app.bat → MakimaSan.exe)
└── obs_server.py              # Optional local editor-to-OBS tracking relay
```

---

## Quick Start

### 1. Run Online (Zero Install)
Open **https://ammejak.github.io/makima-san/** in Chrome, Edge, or Safari (installable as a PWA).
- Click **⚙️ Settings** to add a Gemini API key, configure **GitHub Gist Sync**, or tick/untick any feature.
- Or click **`⋯` → `AIRI Studio`** to use OpenRouter, OpenAI, Groq, DeepSeek, Ollama, ElevenLabs, or **Beras-TTS (Bahasa Melayu)**.

### 2. Run Locally (Windows Desktop Suite)
```bat
build_app.bat
MakimaSan.exe
```
Click **Run Online**, **Start Local**, **OBS Overlay**, **Desktop Pet**, or **Gist / `.env`** right from the launcher.

### 3. Run the Discord Bot
```bash
cd discord-bot
cp .env.example .env   # Add DISCORD_TOKEN, GEMINI_API_KEY, and optional GITHUB_TOKEN + GIST_ID
npm install
npm start
```

### 4. Try Beras-TTS (Bahasa Melayu)
Open [`beras-tts/demo.html`](beras-tts/demo.html) or select **Beras-TTS** inside **`⋯` → `AIRI Studio` → `Voice & Mic`**. See [`beras-tts/README.md`](beras-tts/README.md) to train your own ~30 KB Malay voice on free Google Colab.

---

## Credits, Upstream Projects & Licenses

**Makima-san** builds on and draws inspiration from the following open-source projects — full credit and thanks to their authors:

| Project | Role / Inspiration in Makima-san | License |
| :--- | :--- | :--- |
| **[Anime2.5DRig](https://852wa.com/)** (`hakoniwa`) | Core 2.5D WebGL PSD auto-rigging, mesh deformation, hair physics, and OBS tracking engine (`lib/app.js`, `lib/rigger.js`, `lib/deformer.js`, `lib/renderer.js`, `obs_server.py`). Original copyright preserved in [`LICENSE`](LICENSE). | **MIT License** |
| **[moeru-ai/airi](https://github.com/moeru-ai/airi)** | `@proj-airi/server-sdk` WebSocket bridge protocol (`lib/airi-bridge.js`) and standalone Multi-LLM / emotion-tag / TTS studio design (`lib/airi-standalone.js`). | **MIT License** |
| **[satoru-net/kome-tts](https://github.com/satoru-net/kome-tts)** | Architectural inspiration for [`beras-tts`](beras-tts/README.md) (ultra-tiny looped-CNN + pure-DSP vocoder adapted for Bahasa Melayu). | **Apache License 2.0** |
| **[owenliu0924/Miyoria](https://github.com/owenliu0924/Miyoria)** | Conceptual inspiration for the autonomous mind loop, per-user profiles & affinity, reminders, `/me` & `/miyo` slash commands, talkativeness ceilings, emergency stop, and OBS broadcast overlay (independently implemented in JS/Node). | **All Rights Reserved** *(no code copied)* |
| **[ag-psd](https://github.com/Agamnentzar/ag-psd)** | Browser-side PSD file parsing (`lib/ag-psd.min.js`). | **MIT License** |

### License

This project is released under the **MIT License** — see [`LICENSE`](LICENSE) for full details.
*Note: Chainsaw Man / Makima character concepts belong to Tatsuki Fujimoto / Shueisha. This is an unofficial fan-made companion project.*
