# Makima-san · QLoRA Memory Fine-Tuning Kit

Bake your Makima-san conversation history and remembered facts directly into a local LLM's weights so she remembers you with **zero extra prompt tokens** per message.

## 3-Step Quick Start (Free Google Colab T4 GPU)

1. **Export your memory dataset (`.jsonl`):**
   - **From the Web App:** Open **⚙️ Makima-san Settings** → click **`Export LoRA .jsonl`**.
   - **From the Discord Bot:** Run:
     ```bash
     python lora-train/export_memory_jsonl.py --input discord-bot/memory.json --output makima-lora.jsonl
     ```
2. **Train on free Google Colab:**
   - Open [`colab_train_lora.ipynb`](colab_train_lora.ipynb) in Google Colab (**Runtime → Change runtime type → T4 GPU**).
   - Upload your `.jsonl` file and run all cells (~5–10 minutes).
3. **Load into Ollama & connect to Makima-san:**
   - Download `unsloth.Q4_K_M.gguf` and `Modelfile` from Colab, then run:
     ```bash
     ollama create makima-san -f Modelfile
     ```
   - In Makima-san, open **⚙️ Settings → 🧠 Multi-LLM & Beras-TTS**, choose **Local Ollama**, and set the model name to `makima-san`.
