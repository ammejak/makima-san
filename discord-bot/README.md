# Makima Discord Voice & Movie Watch-Along Bot

Let Makima join your Discord voice channel, talk with you in real time via Gemini Live, remember conversations in `memory.json`, and watch movies with you.

> **Tip:** Want Makima to see your live Discord screen or movie player in real time (1 fps video)? Use the **🖥 Share Screen** button right inside the [Makima Web App](https://ammejak.github.io/makima-companion/?outfit=maid)!

## Setup (5 minutes)

1. Go to the [Discord Developer Portal](https://discord.com/developers/applications) → **New Application** → **Bot**.
2. Under **Privileged Gateway Intents**, enable **Message Content Intent**.
3. Copy your **Bot Token**.
4. Under **OAuth2 → URL Generator**, select `bot` scope and permissions: **Send Messages**, **Read Message History**, **Connect**, **Speak** — open the generated link to invite Makima to your server.
5. Configure environment variables:
   ```bash
   cd discord-bot
   cp .env.example .env
   # Edit .env and paste DISCORD_TOKEN and GEMINI_API_KEY
   ```
6. Install & start (Node.js 20+):
   ```bash
   npm install
   npm start
   ```

## Commands

| Command | Action |
|---|---|
| `!join` | Makima joins your current Discord voice channel and starts listening |
| `!watch <movie name>` | Joins voice in Movie Watch-Along mode |
| `!makima <message>` | Chat with Makima (you can also attach a movie screenshot!) |
| `!leave` | Disconnect Makima from the voice channel |
