# Makima · Gemini Live Companion (iOS & Laptop)

A single-window, Grok-style **live voice AI companion** powered by **Gemini Live (`gemini-3.8-live`)** + your **2K Makima 2.5D avatar** (`makima_seethrough_2k_hd_clean.psd`).

No OBS, no VB-Cable, no virtual audio routing needed!

---

## Option 1: Run on Laptop (1 minute)
1. Unzip `Makima_Gemini_Companion_iOS_Laptop.zip`.
2. Open a terminal inside the folder and run:
   ```bash
   python3 -m http.server 8000
   ```
3. Open **http://127.0.0.1:8000/?companion=1** in Chrome/Edge/Safari.
4. Tap **⚙**, paste your free **Gemini API key** from https://aistudio.google.com/apikey (stored only in your browser), pick a voice, and tap **Save**.
5. Tap **Talk**, allow microphone access, and start talking! Makima's mouth lip-syncs in real time to Gemini's voice.

---

## Option 2: Run on iPhone / iPad (iOS Safari PWA)
iOS Safari requires **HTTPS** for microphone access. The easiest free way to host this folder in 2 minutes:
1. Drag-and-drop the unzipped **`makima_companion`** folder onto **https://app.netlify.com/drop** (or push it to a GitHub repo and enable **GitHub Pages**).
2. Open the `https://...` link in **Safari** on your iPhone or iPad.
3. Tap **Share → Add to Home Screen** to install it like a full-screen app!
4. Open **Makima** from your Home Screen → tap **⚙** → paste your **Gemini API key** → tap **Talk**!

> **Note:** Your API key is never sent anywhere except directly from your browser to Google's Gemini Live API (`wss://generativelanguage.googleapis.com`).
