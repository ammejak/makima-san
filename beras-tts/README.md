# beras-tts — Ultra-Tiny Bahasa Melayu Neural TTS

*Beras* (uncooked rice in Bahasa Melayu) is the Malay counterpart to [`satoru-net/kome-tts`](https://github.com/satoru-net/kome-tts) (*kome* = rice).

## Why Malay Is Even Smaller Than Japanese `kome-tts`
- **No 213 KB Kanji/Accent Neural Model Needed:** Bahasa Melayu uses Latin script with nearly 100% phonemic spelling. Our complete Malay text normalizer + G2P ([`g2p_ms.js`](g2p_ms.js) / [`g2p_ms.py`](g2p_ms.py)) handles numbers, `RM` currency, percentages, abbreviations, digraphs (`ng`, `ny`, `sy`, `kh`, `gh`), diphthongs (`ai`, `au`, `oi`), final glottal `k` (`ʔ`), and schwa `ə` vs `e`-taling in **~10 KB of pure code**.
- **Ultra-Tiny Looped-CNN Acoustic Model ([`train/model.py`](train/model.py)):** Weight-shared dilated depthwise-separable Conv1d encoder (1 block × 4 loops) + decoder (1 block × 8 loops) with 3-bit/4-bit QAT and LZMA compression:
  - `beras-min`: **~16 KB** (`.lzma`)
  - `beras-30k`: **~30 KB** (`.lzma`)
  - `beras-60k`: **~59 KB** (`.lzma`)
- **Pure-DSP 24 kHz Vocoder ([`train/vocoder.py`](train/vocoder.py) & [`runtime/beras.js`](runtime/beras.js)):** No neural vocoder required — runs in pure JS in any browser or Node.js.

## Quick Start

### 1. Try the Browser Demo Right Now
Open [`demo.html`](demo.html) in your browser to inspect live Bahasa Melayu G2P / IPA phonemes, test instant browser Malay voice, or load a trained `.brs1` model.

### 2. Train Your Own ~30 KB Malay Voice on Free Google Colab (T4 GPU)
Open [`train/colab_train_beras.ipynb`](train/colab_train_beras.ipynb) in Google Colab, or run locally:

```bash
cd beras-tts/train
pip install torch soundfile librosa edge-tts
python generate_dataset.py --voice ms-MY-YasminNeural --out data/ms_yasmin
python train_beras.py --data data/ms_yasmin --preset beras-30k --epochs 150 --out beras-ms.lzma
```

Then decompress `beras-ms.lzma` → `beras-ms.brs1` and load it directly in `beras-tts/demo.html` or inside **Makima-san → `⋯` → AI & Voice Studio → Voice & Mic → beras-tts Local Malay Model (.brs1)**!
