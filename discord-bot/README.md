# Makima Discord Voice & Movie Watch-Along Bot (with Shared Web Memory)

Let Makima join your Discord voice channel, talk with you in real time via Gemini Live, watch movies with you, and **share memory simultaneously with the [Makima Website](https://ammejak.github.io/makima-companion/?outfit=maid)** via a Private GitHub Gist.

## 1. Create the Discord Bot (3 minutes)
1. Open the [Discord Developer Portal](https://discord.com/developers/applications) → **New Application** → name it `Makima`.
2. Go to **Bot** → enable **Message Content Intent** → click **Reset Token** and copy your **Bot Token**.
3. Go to **OAuth2 → URL Generator**:
   - Scopes: `bot`
   - Bot Permissions: **Send Messages**, **Read Message History**, **Connect**, **Speak**
   - Open the generated invite URL to add Makima to your Discord server.

## 2. Enable Shared Memory Sync (Web ↔ Discord Bot)
1. Go to [GitHub Personal Access Tokens](https://github.com/settings/tokens) → generate a token with **Gist** permission only.
2. In the **Makima Website** → **⚙ Settings** → **Shared Memory Sync**:
   - Paste your **GitHub Token** and click **Create Private Gist**.
   - Copy the generated **Private Gist ID** and click **Save**.
3. Paste the same `GITHUB_TOKEN` and `GIST_ID` into `discord-bot/.env`.

Now anything you say on Discord or on the website automatically syncs every 30 seconds and after every turn!

## 3. Run the Bot (Node.js 20+)
```bash
cd discord-bot
cp .env.example .env
# Edit .env with DISCORD_TOKEN, GEMINI_API_KEY, GITHUB_TOKEN, and GIST_ID
npm install
npm start
```

## Commands

| Command | Action |
|---|---|
| `!join` | Makima joins your current Discord voice channel (syncs latest web memory first) |
| `!watch <movie>` | Joins voice in Movie Watch-Along mode |
| `!makima <msg>` | Chat or attach a movie screenshot so Makima can see the scene |
| `!remember <fact>` | Save a long-term fact that syncs straight to the website |
| `!memory` | Show synced message & fact counts |
| `!sync` | Force immediate sync with the website's GitHub Gist |
| `!leave` | Leave voice channel and push latest memory to Gist |
