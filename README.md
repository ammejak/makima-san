# Makima-san

Unified 2.5D AI Companion combining **Makima Companion** (Gemini Live, VTuber Suite, Desktop Pet, Discord Bot, GitHub Gist Memory Sync) and **Makima AIRI** (100% browser-standalone Multi-LLM AIRI Studio, Project AIRI WebSocket bridge, and `beras-tts` Bahasa Melayu TTS) into one project.

## Highlights

- **2.5D Live PSD Stage**: Auto-rigged eyes, mouth, hair physics, blinking, outfits, room lighting, OBS sync, and decluttered 5-button dock with a `⋯` More menu.
- **Gemini Live Companion**: Real-time voice chat, tool calling, proactive speaking, webcam vision, screen sharing (watch Discord/movies together), inner thoughts, and bidirectional Private GitHub Gist memory sync.
- **AIRI Standalone Studio (`⋯` → `AIRI Studio`)**:
  - **Multi-LLM Brain**: OpenRouter, OpenAI, Gemini, Groq, DeepSeek, local Ollama, or any OpenAI-compatible API with AIRI emotion tags.
  - **Multi-TTS & Lip-Sync**: Browser Speech, OpenAI / Kokoro-FastAPI TTS, ElevenLabs TTS, and **[`beras-tts`](beras-tts/README.md)** (ultra-tiny Bahasa Melayu neural/DSP TTS).
  - **Hands-Free Voice Chat (`⋯` → `🎙 AIRI Voice`)** and optional **Project AIRI (`moeru-ai/airi`) WebSocket Bridge** (`ws://localhost:6121/ws`).
- **Autonomy, Social & Broadcast Features (all toggleable via checkboxes in ⚙️ Settings & `/miyo toggle`)**:
  - **Autonomous Mind Loop**: Periodic check-ins respecting per-channel talkativeness ceilings (`off` | `mention-only` | `quiet` | `normal` | `lively`) and an instant **Emergency Stop**.
  - **Per-User Profiles & Affinity**: Tracks nicknames, affinity (0–100), personal facts, and privacy opt-outs (`opt_out_dm`, `opt_out_proactive`), synced between Web and Discord via GitHub Gist.
  - **Reminders**: Create reminders in Web (`⋯` → `📌 Profiles & Reminders`) or Discord (`/remind add 15m ...`), synced via Gist with live due-time notifications.
  - **OBS Broadcast Overlay Mode (`⋯` → `📺 OBS Overlay` or `?overlay=1`)**: Transparent stage with typewriter subtitles, live emotion dot, status badge, and left-edge audio voice bars.
  - **Discord Slash Commands**: `/me` (profile, nickname, privacy), `/remind` (add, list, clear), and `/miyo` (talkativeness, feature toggles, emergency stop/resume, status).
- **VTuber & Desktop Suite (`⋯` → `⚡ VTuber Suite`)**:
  - Transparent Electron Desktop Pet ([`desktop-pet/`](desktop-pet/))
  - Native Windows launcher (`MakimaLauncher.cs` / `build_app.bat` → `MakimaSan.exe`) with responsive DPI-safe `TableLayoutPanel` layout, **Run Online**, **OBS Overlay**, and **Gist / .env** quick buttons
  - Local MCP Bridge ([`local-bridge/`](local-bridge/)), Twitch/Stream Chat, Multi-Character & Group Chat
- **Discord Voice & Text Bot** ([`discord-bot/`](discord-bot/)): Voice chat, DMs, `@mentions`, slash commands (`/me`, `/remind`, `/miyo`), and shared GitHub Gist memory.

## Quick Start

- **Web / PWA**: Open `index.html` via GitHub Pages or run a local server (`start_local.bat` / `start_local.ps1` / `python3 -m http.server`).
- **Desktop Pet**: `cd desktop-pet && npm install && npm start`
- **Discord Bot**: See [`discord-bot/README.md`](discord-bot/README.md).
- **AIRI & Beras-TTS**: See [`AIRI_INTEGRATION.md`](AIRI_INTEGRATION.md) and [`beras-tts/README.md`](beras-tts/README.md).
