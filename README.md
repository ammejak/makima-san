# Makima-san

Unified 2.5D AI Companion combining **Makima Companion** (Gemini Live, VTuber Suite, Desktop Pet, Discord Bot, GitHub Gist Memory Sync) and **Makima AIRI** (100% browser-standalone Multi-LLM AIRI Studio, Project AIRI WebSocket bridge, and `beras-tts` Bahasa Melayu TTS) into one project.

## Highlights

- **2.5D Live PSD Stage**: Auto-rigged eyes, mouth, hair physics, blinking, outfits, room lighting, OBS sync, and decluttered 5-button dock with a `⋯` More menu.
- **Gemini Live Companion**: Real-time voice chat, tool calling, proactive speaking, webcam vision, screen sharing (watch Discord/movies together), inner thoughts, and bidirectional Private GitHub Gist memory sync.
- **AIRI Standalone Studio (`⋯` → `AIRI Studio`)**:
  - **Multi-LLM Brain**: OpenRouter, OpenAI, Gemini, Groq, DeepSeek, local Ollama, or any OpenAI-compatible API with AIRI emotion tags.
  - **Multi-TTS & Lip-Sync**: Browser Speech, OpenAI / Kokoro-FastAPI TTS, ElevenLabs TTS, and **[`beras-tts`](beras-tts/README.md)** (ultra-tiny Bahasa Melayu neural/DSP TTS).
  - **Hands-Free Voice Chat (`⋯` → `🎙 AIRI Voice`)** and optional **Project AIRI (`moeru-ai/airi`) WebSocket Bridge** (`ws://localhost:6121/ws`).
- **VTuber & Desktop Suite (`⋯` → `⚡ VTuber Suite`)**:
  - Transparent Electron Desktop Pet ([`desktop-pet/`](desktop-pet/))
  - Native Windows launcher (`MakimaLauncher.cs` / `build_app.bat`)
  - Local MCP Bridge ([`local-bridge/`](local-bridge/)), Twitch/Stream Chat, Multi-Character & Group Chat
- **Discord Voice & Text Bot** ([`discord-bot/`](discord-bot/)): Voice chat, DMs, `@mentions`, and shared GitHub Gist memory.

## Quick Start

- **Web / PWA**: Open `index.html` via GitHub Pages or run a local server (`start_local.bat` / `start_local.ps1` / `python3 -m http.server`).
- **Desktop Pet**: `cd desktop-pet && npm install && npm start`
- **Discord Bot**: See [`discord-bot/README.md`](discord-bot/README.md).
- **AIRI & Beras-TTS**: See [`AIRI_INTEGRATION.md`](AIRI_INTEGRATION.md) and [`beras-tts/README.md`](beras-tts/README.md).
