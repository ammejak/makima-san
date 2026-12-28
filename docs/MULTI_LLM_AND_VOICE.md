# Makima-san · AIRI Standalone & Beras-TTS

Live URL: **https://ammejak.github.io/makima-san/**

Open **`⋯` (More) → `AIRI Studio`** to configure Multi-LLM, Voice TTS (including **Beras-TTS Bahasa Melayu**), Persistent Memory, or the optional Project AIRI WebSocket bridge — **no external server required**.

## Built-in Standalone Features ([`lib/airi-standalone.js`](lib/airi-standalone.js))

1. **Multi-LLM Brain** *(click `AIRI Studio` → `Brain (LLM)`)*:
   - **OpenRouter** (Claude, GPT, DeepSeek, Gemini, Llama, Qwen)
   - **OpenAI** (`gpt-4o-mini`, `gpt-4.1`, etc.)
   - **Google Gemini** (OpenAI-compatible endpoint)
   - **Groq** (fast Llama / Qwen)
   - **DeepSeek**
   - **Local Ollama** (`http://localhost:11434/v1/chat/completions` — free, no key)
   - **Custom OpenAI-compatible** endpoint
   - Streaming SSE replies with AIRI-style emotion tags (`<|EMOTE_SMILE|>`, `<|EMOTE_USUME|>`, `<|EMOTE_SURPRISED|>`, `<|EMOTE_JITO|>`, `<|EMOTE_WINK|>`, `<|BANG|>`) automatically driving Makima's 2.5D expressions and effects.

2. **Voice TTS & Real Lip-Sync** *(click `AIRI Studio` → `Voice & Mic`)*:
   - **Free Browser Speech** (works immediately with zero API key + cadence lip-sync)
   - **OpenAI / Kokoro-FastAPI TTS** (`/v1/audio/speech`) with **real WebAudio `AnalyserNode` RMS waveform lip-sync**
   - **ElevenLabs TTS** with **real WebAudio `AnalyserNode` RMS waveform lip-sync**

3. **Hands-Free Voice Chat (`🎙 AIRI Voice`)**:
   - Uses Web Speech Recognition (`SpeechRecognition`) so you can speak naturally to Makima with any LLM + TTS provider. Automatically pauses listening while Makima speaks and resumes when she finishes.

4. **Persistent Memory** *(click `AIRI Studio` → `Memory`)*:
   - Saves conversation history and auto-extracted long-term facts locally in your browser (`localStorage`), with JSON export and clear controls.

5. **Optional External AIRI WebSocket Bridge** *(click `AIRI Studio` → `External AIRI WS`)*:
   - Still available if you ever want to connect Makima 2.5D to a local `moeru-ai/airi` desktop/server instance (`ws://localhost:6121/ws`) for Minecraft/Factorio agents.
