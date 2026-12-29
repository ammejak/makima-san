<div align="center">

<img src="assets/makima-san-banner.svg" alt="Makima-san — Unified 2.5D AI Companion" width="100%">

<p>
  <strong>An AI companion who lives in your browser, floats on your desktop, streams to OBS, and hangs out in your Discord.</strong><br>
  Zero GPU required · 100% browser-standalone PWA or full local desktop suite · Every feature toggleable in Settings.
</p>

<p>
  <a href="https://ammejak.github.io/makima-san/"><img src="https://img.shields.io/badge/Live%20PWA-ammejak.github.io%2Fmakima--san-c9384a?style=for-the-badge" alt="Live PWA"></a>
  <a href="CHANGELOG.md"><img src="https://img.shields.io/badge/Changelog-v1.2.9-f2b866?style=for-the-badge" alt="Changelog"></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/License-MIT-f2b866?style=for-the-badge" alt="MIT License"></a>
  <img src="https://img.shields.io/badge/2.5D%20Rig-WebGL%20PSD-2b121d?style=for-the-badge" alt="WebGL 2.5D PSD">
  <img src="https://img.shields.io/badge/TTS-Beras--TTS%20(BM)%20%7C%20ElevenLabs%20%7C%20OpenAI-2b121d?style=for-the-badge" alt="Multi-TTS">
</p>

<p>
  <a href="https://ammejak.github.io/makima-san/">Live Web App</a> ·
  <a href="https://github.com/ammejak/makima-san/releases">Downloads &amp; Releases</a> ·
  <a href="#architecture-at-a-glance">Architecture</a> ·
  <a href="#what-makima-san-does">Features</a> ·
  <a href="#quick-start">Quick Start</a> ·
  <a href="#documentation">Docs</a> ·
  <a href="#credits-upstream-projects--licenses">Credits</a>
</p>

</div>

---

<!-- WHATS_NEW_START -->
## What's New (`v1.2.9`)

- **Discord Mini-Games & Bond System:** Play `/game` slash commands (`rps`, `guess`, `trivia`, `wyr`, `truth`, `checkin`, `gift`, `stats`), interactive Discord button rounds, and prefix commands (`!rps`, `!guess`, `!trivia`, `!wyr`, `!truth`, `!checkin`, `!gift`, `!bond`) to earn affinity, build daily streaks, and progress across 5 Bond Tiers.
- **Browser Play & Bond Hub:** Floating stage bond pill (auto-hidden in OBS overlay mode) and native **Play & Bond Hub** modal with **Bond**, **Mini-Games**, **Gifts**, and **Hangouts** tabs, stage touch/head-pat affinity gains, custom nickname, and **Bond-Aware Companion Tone** injected into Gemini Live and Multi-LLM replies.
- **Toggleable & Synced:** New **Browser Play & Bond Hub**, **Bond-Aware Companion Tone**, and **Discord Mini-Games (`ENABLE_DISCORD_GAMES`)** checkboxes in Settings, synced across `.env`, local servers, Command Palette, and optional Gist backup.

*Looking for older releases? See [`CHANGELOG.md`](CHANGELOG.md).*
<!-- WHATS_NEW_END -->

---

## Why Makima-san?

Most AI VTuber stacks force you to run Docker, VTube Studio, and a dedicated NVIDIA GPU just to say hello. **Makima-san** unifies everything — **Gemini Live**, **Multi-LLM + Beras-TTS**, **OBS Broadcast Overlay**, **Desktop Pet**, **Local MCP Tools**, and a **Discord Voice & Slash-Command Bot** — into a single lightweight codebase with **one unified Settings hub** that runs straight in your browser (GitHub Pages / PWA) or as a Windows desktop suite.

---

## Architecture at a Glance

<p align="center">
  <img src="assets/architecture.png" alt="Makima-san System Architecture" width="100%">
</p>

---

## What Makima-san Does

| Area | What she does |
| :--- | :--- |
| **2.5D Live Stage** | Auto-rigs layered PSD art in WebGL (`lib/app.js`, `lib/csm-stage.js`) with hair physics, auto-blink, outfits, Special Division 4 room lighting, touch/head-pat hotspots, and a decluttered 5-button dock + `⋯` More menu. |
| **Unified Settings Hub** | One **⚙️ Makima-san Settings** panel for your default Gemini API key, Multi-LLM & Beras-TTS studio, VTuber & MCP tools, Discord bot setup, local `.env` / `persona.json` editing, health diagnostics, and enable/disable checkboxes for every feature. |
| **QoL & Productivity Suite** | Zero-dependency Command Palette (`Ctrl+K`), Focus/Pomodoro timer, searchable `.md`/`.json` transcript drawer, offline WebAudio ambient mixer, quick-prompt chips, chat slash commands, Push-to-Talk (`Space`), Auto Time-of-Day room sync, and PNG Stage Snapshot (`S`) (`lib/makima-qol.js`). |
| **Gemini Live Brain** | Real-time native audio voice chat, webcam vision, Discord/movie screen share watch-along, function/tool calling, inner thoughts, volume slider, Token-Saver mode, and bilingual voice (`lib/gemini-companion.js`). |
| **Multi-LLM Brain Studio** | 100% client-side OpenRouter, OpenAI, Gemini, Groq, DeepSeek, local Ollama, or custom OpenAI-compatible endpoints with streaming SSE replies and live emotion tags (`<\|EMOTE_*\|>`, `<\|BANG\|>`) (`lib/airi-standalone.js`). |
| **Voice TTS & Beras-TTS** | Free browser speech, OpenAI / Kokoro-FastAPI TTS, ElevenLabs with real WebAudio `AnalyserNode` waveform lip-sync, Windows offline WAV TTS, plus **[`beras-tts`](beras-tts/README.md)** — an ultra-tiny (~30 KB) Bahasa Melayu neural/DSP TTS. |
| **Autonomy & Mind Loop** | Periodic autonomous check-ins governed by a per-channel **talkativeness ceiling** (`off` \| `mention-only` \| `quiet` \| `normal` \| `lively`) and an instant **🛑 Emergency Stop** (`lib/miyoria-features.js`, `discord-bot/bot.js`). |
| **Profiles & Reminders** | Tracks per-user nicknames, affinity (0–100), personal facts, privacy opt-outs (`opt_out_dm`, `opt_out_proactive`), and due-time reminders — synced between Web and Discord via GitHub Gist. |
| **OBS Broadcast Overlay** | Dedicated transparent broadcast mode (`?overlay=1` or `⋯` → `📺 OBS Overlay`) featuring typewriter subtitles, a color-coded emotion dot, live status badge, and left-edge audio voice bars. |
| **VTuber & Desktop Pet** | Transparent always-on-top Electron Desktop Pet (`desktop-pet/`), Twitch/Stream Chat, Multi-Character & Group Chat (`lib/vtuber-suite.js`), and external MCP stdio server tools (`local-bridge/bridge.js`). |
| **External WebSocket Bridge** | Optional WebSocket bridge (`lib/airi-bridge.js`) to connect your 2.5D stage to an external agent server (`ws://localhost:6121/ws`). |
| **Smart Memory (RAG & LoRA)** | Client-side semantic memory retrieval (`lib/smart-memory.js`) injects only the top relevant past turns & facts per message (flat token cost), plus 1-click **Export LoRA `.jsonl`** and a free Colab QLoRA kit ([`lora-train/`](lora-train/README.md)) to bake memories into local Ollama models. |
| **Discord Bot & Gist Sync** | Joins Discord voice channels for live talk & movie watch-alongs, responds to DMs and `@mentions`, registers `/me`, `/remind`, and `/makima` slash commands, and syncs memory bidirectionally with the web app via a private GitHub Gist (with `OWNER_USER_ID` privacy isolation). |

---

## Every Feature Toggleable in Settings

Open **⚙️ Settings → All Feature Toggles** (or use `/makima toggle` on Discord) to tick or untick **any** subsystem cleanly:

| Category | Toggleable Features |
| :--- | :--- |
| **AI Brains & Voice** | Gemini Live Voice & Chat · Makima-san Multi-LLM Studio & Voice · Beras-TTS (Bahasa Melayu) · External WebSocket Bridge |
| **Vision & Stage** | Webcam Vision · Screen Share Watch-Along · Stage Reactions/Expressions/Moments/Outfits · Touch, Head-Pat & Desk Hotspots |
| **VTuber, Discord & Broadcast** | VTuber Suite (Local LLM / MCP / Twitch / Group Chat) · Discord & Watch-Along Panel · Discord Voice Call Input · VC Echo Guard · GitHub Gist Cloud Memory Sync · Smart Memory Search (RAG) · OBS Broadcast Overlay |
| **QoL & Productivity Suite** | Command Palette (`Ctrl+K`) · Focus & Pomodoro Timer · Transcript Drawer & Export · Ambient Soundscapes Mixer · Quick-Prompt Chips & Slash Commands · Push-to-Talk (`Space`) · Auto Time-of-Day Room Sync · Stage Photo Snapshot (`S`) · Local Health & Diagnostics Card · Token-Saver Mode · Persona Quick Presets |
| **Autonomy & Social** | Autonomous Mind Loop (+ interval) · Per-User Profiles & Affinity · Reminders · Discord Slash Commands · Talkativeness Ceiling · **🛑 Emergency Stop** |

---

## Discord Commands

| Command | Access | What it does |
| :--- | :--- | :--- |
| `/me profile` | Everyone | View your nickname, affinity score (0–100), remembered facts, and privacy flags |
| `/me nickname <name>` | Everyone | Set what Makima-san calls you |
| `/me privacy` | Everyone | Opt out of DMs (`opt_out_dm`) or proactive check-ins (`opt_out_proactive`) |
| `/game <rps\|guess\|trivia\|wyr\|truth\|checkin\|gift\|stats>` | Everyone | Play mini-games, claim daily streaks, give gifts, and grow Bond Tier & affinity |
| `!rps` / `!guess` / `!trivia` / `!wyr` / `!truth` / `!checkin` / `!gift` / `!bond` | Server / DM | Prefix shortcuts for mini-games, daily check-in, gifts, and bond stats |
| `/remind add <in> <text>` | Everyone | Set a reminder (e.g. `15m`, `2h`, `1d`) synced with the Web app |
| `/remind list` / `clear` | Everyone | View or clear your pending reminders |
| `/makima join` / `leave` | Server Voice | Join/leave voice channel for Gemini Live voice chat (with optional `movie` watch-along) |
| `/makima talkativeness <mode>` | Admin / Owner | Set channel ceiling: `off` \| `mention-only` \| `quiet` \| `normal` \| `lively` |
| `/makima toggle <feature> <on/off>` | Admin / Owner | Live-toggle Mind Loop, Profiles, Reminders, OBS Overlay, Slash Commands, or Token-Saver |
| `/makima persona <preset\|custom\|reset>` | Admin / Owner | Switch persona preset (`classic`, `movie`, `study`, `casual`, `concise`), set custom text, or reset |
| `/makima voice <name>` / `model <id>` | Admin / Owner | Switch Gemini Live voice or model at runtime and save to `.env` |
| `/makima say <text>` / `ping` | Admin / Everyone | Make Makima-san send a line or check bot latency & voice status |
| `/makima stop` / `/makima resume` | Admin / Owner | **Emergency Stop** (leaves voice, silences autonomous actions) / Resume |
| `/makima status` | Everyone | Show active flags, Token-Saver state, memory counts, and Gist sync status |
| `!join` / `!watch <movie>` / `!leave` / `!resetvc` | Server Voice | Join/leave/reset voice channel for Gemini Live voice chat or movie watch-along |
| `!ping` / `!say <text>` / `!persona <preset>` | Server / DM | Check bot latency, speak a line, or switch persona preset |
| `!remember <fact>` / `!memory` / `!sync` | Server / DM | Save a fact, inspect memory stats, or force GitHub Gist sync |

---

## Security Hardening

Makima-san is hardened for safe local and public use:
- **Strict CORS & SSRF Protection (`local-bridge/bridge.js`):** Replaces wildcard `*` CORS with an explicit origin allowlist (`localhost`/`127.0.0.1`, `https://ammejak.github.io`, or `MAKIMA_ALLOWED_ORIGIN`); blocks private, loopback, and cloud metadata IPs (`169.254.169.254`, `10.0.0.0/8`, `192.168.0.0/16`, etc.) in `fetch_url`; restricts `/proxy` to allowlisted local & cloud AI/TTS hosts.
- **Secret-Safe Embedded HTTP Server (`MakimaLauncher.cs` / `obs_server.py` / `start_local.ps1`):** Enforces strict root directory prefix checks and blocks serving dotfiles (`.env`, `.git`), backend folders (`discord-bot/`, `local-bridge/`, `desktop-pet/`), memory/config files (`memory.json`, `persona.json`, `launcher.ini`), and scripts/binaries over HTTP (`403 Forbidden` + `X-Content-Type-Options: nosniff`).
- **Discord Authorization & Mention Safety (`discord-bot/bot.js`):** Restricts `/makima` admin controls to `Administrator` / `ManageGuild` or `OWNER_USER_ID`, and enforces `allowedMentions: { parse: ['users'] }` so LLM outputs can never ping `@everyone` or `@here`.
- **Sandboxed Desktop Pet (`desktop-pet/main.js`):** Runs with `contextIsolation: true`, `nodeIntegration: false`, `sandbox: true`, origin-scoped media permissions, and locked navigation.

---

## Repository Structure

```text
makima-san/
├── index.html                 # Main 2.5D Companion & Studio entry point (PWA)
├── manifest.json              # PWA manifest
├── CHANGELOG.md               # Release patch notes (v1.0.0 – v1.2.3+)
├── assets/                    # README banner & system architecture PNG
├── docs/                      # Setup & feature guides (iOS/Laptop, Multi-LLM & Voice)
├── .github/workflows/         # Automated Windows EXE & ZIP release packaging
├── lib/
│   ├── app.js, renderer.js…   # 2.5D WebGL PSD auto-rigging & physics engine
│   ├── csm-stage.js           # Special Division 4 stage UI, outfits, reactions & More menu
│   ├── smart-memory.js        # Client-side Smart Memory RAG & LoRA .jsonl exporter
│   ├── gemini-companion.js    # Unified Settings Hub, Gemini Live, vision, tools & Gist sync
│   ├── makima-qol.js          # v1.2.3 QoL Suite (Palette, Timer, Transcript, Ambient, PTT, Snapshot)
│   ├── airi-standalone.js     # Standalone Multi-LLM brain, Multi-TTS lip-sync & voice loop
│   ├── airi-bridge.js         # Optional External WebSocket Bridge (:6121)
│   ├── miyoria-features.js    # OBS Broadcast Overlay, Profiles, Reminders, Mind Loop & Toggles
│   └── vtuber-suite.js        # Local LLM/TTS, Twitch chat, Multi-character & MCP UI
├── beras-tts/                 # Ultra-tiny Bahasa Melayu neural/DSP TTS + Colab training
├── lora-train/                # Free Colab QLoRA memory fine-tuning kit + JSONL exporter
├── discord-bot/               # Discord Voice, Slash Commands (/makima, /me, /remind) & Gist Sync
├── local-bridge/              # Hardened local MCP stdio bridge & allowlisted AI/TTS proxy
├── desktop-pet/               # Transparent Electron Desktop Pet
├── MakimaLauncher.cs          # Windows Desktop & Online Suite launcher (build_app.bat → MakimaSan.exe)
└── obs_server.py              # Optional local server, .env/persona API & health diagnostics
```

---

## Documentation

| Guide | What it covers |
| :--- | :--- |
| **[`CHANGELOG.md`](CHANGELOG.md)** | Full release patch notes for `v1.0.0` through `v1.2.3` |
| **[`docs/IOS_AND_LAPTOP.md`](docs/IOS_AND_LAPTOP.md)** | Installing & running Makima-san on iPhone/iPad (PWA) and laptops |
| **[`docs/MULTI_LLM_AND_VOICE.md`](docs/MULTI_LLM_AND_VOICE.md)** | Multi-LLM providers, TTS lip-sync, voice chat, and External WS Bridge |
| **[`beras-tts/README.md`](beras-tts/README.md)** | Ultra-tiny (~30 KB) Bahasa Melayu TTS lab & free Colab training |
| **[`lora-train/README.md`](lora-train/README.md)** | Free Colab QLoRA fine-tuning to bake memory into local Ollama models |
| **[`discord-bot/README.md`](discord-bot/README.md)** | Discord voice/text bot setup, slash commands, and GitHub Gist sync |

---

## Quick Start

### 1. Run Online (Zero Install)
Open **https://ammejak.github.io/makima-san/** in Chrome, Edge, or Safari (installable as a PWA).
- Click **⚙️ Makima-san Settings** (or `⋯` → `⚙️ All Settings & Brains`) to add your Gemini API key, switch to **Multi-LLM & Beras-TTS**, configure **GitHub Gist Sync**, or tick/untick any feature.

### 2. Run Locally (Windows Desktop Suite)
Download **`Makima-san-Windows-*.zip`** or **`MakimaSan-*.exe`** from **[Releases](https://github.com/ammejak/makima-san/releases)** — or build locally:
```bat
build_app.bat
MakimaSan.exe
```
Click **Run Online**, **Start Local**, **OBS Overlay**, **Desktop Pet**, or **Gist / `.env`** right from the launcher.

### 3. Run the Discord Bot
Download **`Makima-san-Discord-Bot-*.zip`** from **[Releases](https://github.com/ammejak/makima-san/releases)** or run from source:
```bash
cd discord-bot
cp .env.example .env   # Add DISCORD_TOKEN, GEMINI_API_KEY, OWNER_USER_ID, and optional GITHUB_TOKEN + GIST_ID
npm install
npm start
```

### 4. Try Beras-TTS (Bahasa Melayu) & QLoRA Memory Training
- **Beras-TTS:** Open [`beras-tts/demo.html`](beras-tts/demo.html) or select **Beras-TTS** inside **⚙️ Settings → `🧠 Multi-LLM & Beras-TTS` → `Voice & Mic`**.
- **QLoRA Training:** Click **`Export LoRA .jsonl`** in **⚙️ Settings** and follow [`lora-train/README.md`](lora-train/README.md).

---

## Credits, Upstream Projects & Licenses

**Makima-san** builds on and draws inspiration from the following open-source projects — full credit and thanks to their authors:

| Project | Role / Inspiration in Makima-san | License |
| :--- | :--- | :--- |
| **[Anime2.5DRig](https://852wa.com/)** (`hakoniwa`) | Core 2.5D WebGL PSD auto-rigging, mesh deformation, hair physics, and OBS tracking engine (`lib/app.js`, `lib/rigger.js`, `lib/deformer.js`, `lib/renderer.js`, `obs_server.py`). Original copyright preserved in [`LICENSE`](LICENSE). | **MIT License** |
| **[moeru-ai/airi](https://github.com/moeru-ai/airi)** | `@proj-airi/server-sdk` WebSocket bridge protocol (`lib/airi-bridge.js`) and standalone Multi-LLM / emotion-tag / TTS studio design (`lib/airi-standalone.js`). | **MIT License** |
| **[satoru-net/kome-tts](https://github.com/satoru-net/kome-tts)** | Architectural inspiration for [`beras-tts`](beras-tts/README.md) (ultra-tiny looped-CNN + pure-DSP vocoder adapted for Bahasa Melayu). | **Apache License 2.0** |
| **[owenliu0924/Miyoria](https://github.com/owenliu0924/Miyoria)** | Conceptual inspiration for the autonomous mind loop, per-user profiles & affinity, reminders, `/me` & `/makima` slash commands, talkativeness ceilings, emergency stop, and OBS broadcast overlay (independently implemented in JS/Node). | **All Rights Reserved** *(no code copied)* |
| **[ag-psd](https://github.com/Agamnentzar/ag-psd)** | Browser-side PSD file parsing (`lib/ag-psd.min.js`). | **MIT License** |

### License

This project is released under the **MIT License** — see [`LICENSE`](LICENSE) for full details.
*Note: Chainsaw Man / Makima character concepts belong to Tatsuki Fujimoto / Shueisha. This is an unofficial fan-made companion project.*
