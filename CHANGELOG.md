# Changelog — Makima-san

All notable changes and releases for **Makima-san** (`ammejak/makima-san`).

---

## [v1.2.9] — 2026-12-29

### Added & Improved
- **Discord Mini-Games & Bond System (`discord-bot/bot.js`):** Added `/game` slash commands (`rps`, `guess`, `trivia`, `wyr`, `truth`, `checkin`, `gift`, `stats`), interactive Discord button rounds (`mkgame:*`), and prefix commands (`!game`, `!rps`, `!guess`, `!trivia`, `!wyr`, `!truth`, `!checkin`, `!gift`, `!bond`). Awards affinity points, tracks daily streaks, win/loss records, and gifts, and upgrades `/me profile` and prompt tone across 5 Bond Tiers (*New Recruit* → *Division Partner* → *Close Confidant* → *Devoted Companion* → *Soulbound*).
- **Browser Play & Bond Hub (`lib/makima-bond.js`, `lib/companion.css`):** Added a floating stage bond pill (auto-hidden in OBS overlay mode) and a native modal **Play & Bond Hub** (`<dialog closedby="any">`) with accessible keyboard-navigable tabs for **Bond** (Daily Check-In, custom nickname, tier milestones), **Mini-Games** (Rock-Paper-Scissors, Mind-Read 1–10, Division 4 Trivia, Would You Rather), **Gifts** (6 gifts with unique expressions/sparkles/reactions), and **Hangouts** (4 atmospheric room scenes unlocked by affinity).
- **Stage Touch Affinity & Bond-Aware Companion Tone:** Head-pats and gentle stage touches award affinity on cooldown with animated `+N ♡` feedback, and bond tier/nickname context is injected into both **Gemini Live** and **Voice Studio Multi-LLM** prompts so replies naturally warm up as affinity grows.
- **Unified Settings & `.env` Sync:** Added **Browser Play & Bond Hub**, **Bond-Aware Companion Tone**, and **Discord Mini-Games (`ENABLE_DISCORD_GAMES`)** toggles in **Makima-san Settings**, synced across `discord-bot/.env.example`, `obs_server.py`, `start_local.ps1`, `MakimaLauncher.cs`, and `/makima toggle`, plus Command Palette shortcuts and Gist sync high-water-mark merging.

---

## [v1.2.8] — 2026-12-29

### Added & Improved
- **OBS Bottom-Left Gaming PiP Overlay (`lib/companion.css`, `lib/miyoria-features.js`):** Fixed full transparency for OBS Browser Source (hides room backdrop, FX canvas, hotspots, and QoL widgets cleanly) and added a Picture-in-Picture gaming mode anchored bottom-left by default (`?companion=1&overlay=1&pip=bl&frame=1`). Supports **Bottom-Left**, **Bottom-Right**, **Full**, **Framed** / **Cutout** (transparent no-frame), subtle speaking border glow, side-anchored typewriter subtitles, and a hover-only preview control bar (invisible inside OBS).
- **Polished `MakimaSan.exe` UI (`MakimaLauncher.cs`):** Upgraded window sizing (`840×670`), `DoubleBuffered` obsidian-wine theme, Makima eye header badge, live pill status badges (Web / Discord / Version), crimson-gold accent bar, slim activity progress bar during updates & first-time bot install, hover-tinted buttons, bordered cards with colored left accent bars, **Copy OBS PiP** + **Preview PiP** + **Copy OBS Cutout URL**, and **Open Folder** buttons.

---

## [v1.2.7] — 2026-12-28

### Added & Fixed
- **Full Suite & Small-Fix In-App Updater (`MakimaSan.exe`):** Upgraded the launcher updater to detect **both** new versioned releases (downloading & updating the full suite + EXE) **and** small commits pushed to `main` (highlighting **`Fix +N`**, downloading & applying only updated app files while preserving `.env`, `persona.json`, `memory.json`, `launcher.ini`, and `node_modules`). Tracks applied commit SHA in `launcher.ini`.
- **GitHub Gist / `.env` Saving & Sync Feedback:** Added **Save Gist**, **Disconnect / Clear** (`CLEAR_GITHUB_TOKEN=1` across `obs_server.py`, `start_local.ps1`, and `MakimaLauncher.cs`), and inline `#gcGistFeedback`; **Sync Now** and **Create Private Gist** now save to `discord-bot/.env` first and display exact GitHub HTTP status/error reasons.
- **Dynamic Gist Config & Local Memory Persistence (`discord-bot/bot.js`):** Gist helpers and `!memory` now read `GITHUB_TOKEN`/`GIST_ID` dynamically (persisting auto-created `GIST_ID` to `.env`), and partial `inText`/`outText` flush to local `memory.json` on WS close and `destroySession`.
- **Deduplicated `1011` Quota Fallback (`discord-bot/bot.js`):** Added stale-WS guard, `isSwitchingModel`/`fallbackAttempted`/`quotaNotified`, persisted `GEMINI_LIVE_MODEL=models/gemini-3.8-live` on fallback, and stopped retrying if `gemini-3.8-live` also returns `1011`.
- **Fixed `@Makima join` Timeout (`discord-bot/bot.js`):** Added `getVoiceConnection` check and per-guild `joiningGuilds` lock (replies `"Already in vc."` if `Ready` in the same channel; destroys stale/other connection with 400ms wait before rejoining).
- **Tab Title (`Makimasan`):** Updated `<title>`, `og:title`, `manifest.json` `name`/`short_name`, and dynamic `document.title` in `lib/app.js` to **`Makimasan`**.

---

## [v1.2.6] — 2026-12-28

### Added & Improved
- **Auto First-Time Bot Setup (`MakimaSan.exe` + `start_bot.bat`):** Clicking **Start Bot** now automatically detects missing `discord-bot\node_modules\discord.js\package.json`, runs `discord-bot\start_bot.bat --install-only` in the background (streaming `[BOT SETUP]` logs into the Live Activity Log), and starts the Discord Bot automatically once dependencies finish installing.
- **Included `start_bot.bat` in Standalone Discord Bot ZIP:** Added `discord-bot/start_bot.bat` to the release packaging workflow.

---

## [v1.2.5] — 2026-12-28

### Added
- **Safe In-App Uninstall Button (`MakimaSan.exe`):** Added an **Uninstall** button in the launcher (bottom card footer + `⋯` menu) that cleanly stops all services, removes optional `Makima-san.lnk` shortcuts, and lets you choose between removing **only `MakimaSan.exe`** (keeping `.env`, `persona.json`, and memories) or removing a dedicated Makima-san suite folder (with double confirmation and strict guards protecting Desktop, Documents, Downloads, UserProfile, Program Files, Windows, System, Temp, and drive roots).

---

## [v1.2.4] — 2026-12-28

### Added & Improved
- **1-Click In-App EXE Self-Updater (`MakimaSan.exe`):** Added a dedicated **Update** button in the launcher header (plus `⋯` menu & tray menu). On startup, it silently checks GitHub Releases and highlights the **Update `<tag>`** button in gold whenever a newer version is available.
- **Zero Manual Redownloads:** Clicking **Update** downloads the new `MakimaSan-<tag>.exe` inside the app, validates PE header (`MZ`) and file size bounds, stops running services cleanly, atomically swaps the executable via a hidden temp updater script, and relaunches automatically — preserving `.env`, `persona.json`, `launcher.ini`, and memory files.

---

## [v1.2.3] — 2026-12-28

### Added (12 New Features & QoL Upgrades)
- **Command Palette (`Ctrl+K` / `Cmd+K`):** Zero-dependency fuzzy launcher (`lib/makima-qol.js`) using a native `<dialog>` top-layer modal with keyboard navigation (`↑`/`↓`/`Enter`/`Esc`) over 35+ actions (calls, rooms, outfits, presets, timers, ambient audio, exports, toggles).
- **Focus & Pomodoro Companion Timer:** Floating `#mqFocusPill` countdown with `25m` Focus / `5m` Break / `15m` Long Break presets, WebAudio chime, stage expression reaction, and live Gemini cue.
- **Conversation Transcript Drawer & Export:** Searchable native `<dialog>` transcript viewer with turn count, per-turn copy, **Export `.md`**, **Export `.json`**, and clear memory.
- **Procedural Ambient Soundscapes Mixer:** 100% offline WebAudio soundscape synthesizer (`Rain`, `Division 4 Fan`, `Late Night Cafe`) with persistent volume control.
- **Quick-Prompt Chips & Chat Slash Commands:** One-click chips above the chat bar plus slash commands (`/help`, `/pomodoro`, `/outfit`, `/room`, `/preset`, `/ambient`, `/transcript`, `/export`, `/snapshot`, `/palette`, `/clear`).
- **Push-to-Talk Mode (Hold `Space`):** Optional PTT gating for Gemini Live mic input (off by default) with a live `PTT · LIVE MIC` badge and `audioStreamEnd` flush on release.
- **Auto Time-of-Day Room Sync:** Automatically maps local clock hours to `morning`, `afternoon`, `sunset`, or `night` room lighting when no `?outfit=` or `?time=` query param is set.
- **1-Click Stage Photo Snapshot (`S`):** Composites the active room backdrop, 2.5D character canvas, watermark, and caption into a downloadable PNG.
- **Local Health & Diagnostics (`GET /api/health`):** Unified health endpoint across `obs_server.py`, `start_local.ps1`, and `MakimaSan.exe` with an in-Settings status card.
- **Token-Saver Mode (`TOKEN_SAVER_MODE`):** Trims prompt history turns and remembered facts across both the Web Companion and Discord Bot to minimize token usage.
- **Persona Quick Presets:** One-click `Classic`, `Movie`, `Study`, `Casual`, and `Concise` presets in Web Settings and Discord (`/makima persona`, `!persona`).
- **Settings & Discord QoL Upgrades:** Password reveal eye toggles, live Gemini voice volume slider (`0–150%`), dynamic runtime `OWNER_USER_ID` / `COMMAND_PREFIX` / `TOKEN_SAVER_MODE` reloads in Discord, new `/makima ping|say|persona|voice|model` and `!ping`/`!say`/`!persona` commands, plus `MakimaSan.exe` upgrades (`Auto-Start Web` persisted in `launcher.ini`, **Restart Bot**, **Copy Local URL**, and **Clear Log**).

### Fixed & Improved
- Unified remaining user-facing labels across `lib/airi-standalone.js` and `lib/airi-bridge.js` under **Makima-san** branding (preserving Credits & `LICENSE`).
- All 11 new web QoL features are individually toggleable via checkboxes in **⚙️ Makima-san Settings**.
- Added `launcher.ini` to `.gitignore` and release packaging scrub lists so local launcher preferences never leak into commits or ZIPs.
- Fixed `outGain` / `pttHeld` cleanup on call stop and added `Escape` close handling for the Settings modal.

---

## [v1.2.2] — 2026-12-28

### Fixed & Changed
- Fixed Discord VC turn-2 silence, mid-sentence voice cutoffs, and Spanish language drift.
- Added Discord text warnings for Gemini Live quota errors (`code=1011`) and replaced invalid `Eris` voice fallback with `Fola`.
- Unified Web & Discord settings into a single local `.env` Web UI panel + `persona.json` editor (no Gist required).
- Simplified the Windows EXE launcher UI and cleaned up release packaging.

---

## [v1.2.1] — 2026-12-27

### Added & Changed
- **Eris Voice Default:** Added **`Eris (Default)`** and **`Fola (Live 1 Default)`** to **⚙️ Makima-san Settings → Voice** (`lib/gemini-companion.js`) and set `MAKIMA_VOICE=Eris` as the default in `discord-bot/bot.js` and `discord-bot/.env.example`.
- **Gemini Live 1 & Gemini 4 Live:** Upgraded the default Live API model from legacy `2.5` to **`models/gemini-live-1`** (stable, 70+ languages, 2,000+ preset voices) and added **`models/gemini-4-live`** across both the Web App and Discord Bot.
- **Automated Release Packaging:** Added `.github/workflows/release.yml` to automatically compile `MakimaSan-<tag>.exe`, package `Makima-san-Windows-<tag>.zip` and `Makima-san-Discord-Bot-<tag>.zip`, and publish release notes from `CHANGELOG.md` on every `v*` tag.

---

## [v1.2.0] — 2026-12-27

### Added
- **Smart Memory Search (RAG):** Added zero-dependency client-side TF-IDF + cosine similarity + recency-boosted retrieval (`lib/smart-memory.js`) wired into the Multi-LLM brain (`lib/airi-standalone.js`), injecting only the top relevant past turns & facts per message to keep token usage flat.
- **QLoRA Memory Fine-Tuning Kit (`lora-train/`):**
  - 1-click **`Export LoRA .jsonl`** button inside **⚙️ Makima-san Settings** to export ChatML training pairs directly from browser memory.
  - Local Python exporter (`lora-train/export_memory_jsonl.py`) for `discord-bot/memory.json` and web backups.
  - Ready-to-run free Google Colab T4 notebook (`lora-train/colab_train_lora.ipynb`) using Unsloth (`Qwen2.5-3B-Instruct` / `Llama-3.2-3B-Instruct`) that exports `Q4_K_M` GGUF + Ollama `Modelfile` for 0-token weight-baked memory.
- **Settings Toggle:** Added `Smart Memory Search (RAG — low-token relevant recall)` enable/disable checkbox in **⚙️ Makima-san Settings**.

### Changed
- **Unified Settings Hub:** Consolidated all AI brains, API keys, Multi-LLM & Beras-TTS, VTuber & MCP, and Discord Bot quick-launch controls into **⚙️ Makima-san Settings**, and decluttered the `⋯` More menu.
- **Unified Branding & Graphics:** Updated `README.md`, `assets/makima-san-banner.svg`, `assets/architecture.png`, `beras-tts/train/colab_train_beras.ipynb`, and `MakimaLauncher.cs` to clean **Makima-san** branding.

---

## [v1.1.0] — 2026-12-27

### Added
- **Full Feature Toggles:** Added tick/untick enable/disable checkboxes in **⚙️ Makima-san Settings** for every subsystem (AI Brains, Voice/Beras-TTS, Vision, Stage Reactions, Touch Hotspots, VTuber & MCP, Discord Panel, GitHub Gist Sync, OBS Broadcast Overlay, Mind Loop, Profiles, Reminders, Slash Commands, and **🛑 Emergency Stop**).
- **Autonomy, Social & Broadcast Features (`lib/miyoria-features.js`, `discord-bot/bot.js`):**
  - **OBS Broadcast Overlay Mode (`?overlay=1`):** Transparent stage with typewriter subtitles, emotion dot, live status badge, and left-edge audio voice bars.
  - **Per-User Profiles & Affinity:** Tracks nicknames, affinity (0–100), personal facts, and privacy opt-outs (`opt_out_dm`, `opt_out_proactive`) synced via GitHub Gist.
  - **Reminders:** Add/list/clear reminders in Web or Discord (`/remind`) with live due-time notifications.
  - **Autonomous Mind Loop & Talkativeness Ceiling:** Configurable `off` | `mention-only` | `quiet` | `normal` | `lively` modes + instant Emergency Stop.
  - **Discord Slash Commands:** `/makima` (`talkativeness`, `toggle`, `stop`, `resume`, `status`), `/me`, and `/remind`.
- **Per-User Discord Privacy Isolation:** Setting `OWNER_USER_ID` in `discord-bot/.env` isolates other users' chats into their own profile history so they never mix into or read the owner's private Web Gist memory.
- **Protective `.gitignore`:** Blocks accidental commits of `.env`, `memory.json`, `local_memory.json`, `mcp_servers.json`, private keys, `node_modules/`, and `*.exe`.

### Fixed & Hardened
- **Windows Launcher DPI Clipping (`MakimaLauncher.cs`):** Rebuilt cards with responsive `TableLayoutPanel` + `FlowLayoutPanel` so zero buttons clip at any Windows DPI scaling; added **Run Online**, **OBS Overlay**, and **Gist / `.env`** buttons (`build_app.bat` → `MakimaSan.exe`).
- **Security Hardening:**
  - Replaced wildcard `*` CORS with strict origin allowlist and added SSRF blocking (`fetch_url` & `/proxy`) in `local-bridge/bridge.js`.
  - Blocked serving dotfiles (`.env`, `.git`), backend folders, memory JSONs, and scripts/binaries (`403 Forbidden`) in `MakimaLauncher.cs`.
  - Enforced Discord admin/owner authorization on `/makima` controls and restricted `allowedMentions` to prevent `@everyone`/`@here` pings.
  - Enabled `sandbox: true`, origin-scoped media permissions, and navigation guards in `desktop-pet/main.js`.

---

## [v1.0.0] — 2026-12-27

### Added
- **Unified Repository (`ammejak/makima-san`):** Combined `makima-companion` (Gemini Live native audio, webcam vision, screen share watch-along, VTuber Suite, Electron Desktop Pet, Windows Launcher, Local MCP Bridge, Discord Voice Bot, GitHub Gist Sync) and `makima-companion-airi` (100% browser-standalone Multi-LLM studio, Multi-TTS lip-sync, Project AIRI WebSocket bridge, and `beras-tts` ultra-tiny Bahasa Melayu TTS) into one unified project.
- **Live PWA Deployment:** Published to GitHub Pages (`gh-pages`) at `https://ammejak.github.io/makima-san/`.
- **Visual Documentation:** Added custom SVG banner (`assets/makima-san-banner.svg`), system architecture visual (`assets/architecture.png`), feature tables, and upstream license credits (`MIT`).
