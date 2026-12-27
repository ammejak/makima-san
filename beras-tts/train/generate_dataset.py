"""beras-tts — Malay Teacher Audio Dataset Generator (Knowledge Distillation).

Just like kome-tts distills from chibi-tts, this script generates clean 24 kHz
Bahasa Melayu training audio from Microsoft Edge TTS (`ms-MY-YasminNeural` or
`ms-MY-OsmanNeural`) — or accepts your own text corpus file (one sentence/line).

Usage:
    pip install edge-tts soundfile librosa
    python generate_dataset.py --voice ms-MY-YasminNeural --out data/ms_yasmin
"""
import argparse
import asyncio
import json
import os
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
from g2p_ms import encode  # noqa: E402

STARTER_CORPUS = [
    "Selamat pagi! Apa khabar hari ini?",
    "Nama saya Makima, ketua Bahagian Khas Empat di Tokyo.",
    "Harga nasi lemak ayam goreng ini RM 12.50 sahaja.",
    "Saya suka menyanyi bersama kawan-kawan di Kuala Lumpur.",
    "Cuaca petang ini sangat redup, mungkin hujan akan turun sebentar lagi.",
    "Jangan lupa minum air secukupnya dan berehat bila penat.",
    "Kita ada mesyuarat penting pada pukul tiga petang esok.",
    "Terima kasih banyak kerana sudi menemani saya menonton filem malam ini.",
    "Adakah awak sudah makan tengah hari? Mari kita pergi ke kafe itu.",
    "Bahasa Melayu sangat indah dan mudah difahami oleh semua orang.",
    "Sila semak dokumen rasmi sebelum menghantarnya ke ibu pejabat.",
    "Saya dengar bunyi hujan di luar tingkap, suasananya sangat tenang.",
    "Nombor telefon kecemasan ialah sembilan sembilan sembilan.",
    "Sekolah itu mempunyai seramai seribu dua ratus lima puluh orang pelajar.",
    "Komputer riba ini sangat pantas walaupun saiz modelnya cuma tiga puluh kilobait.",
    "Kucing oren itu sedang tidur nyenyak di atas meja kayu.",
    "Kalau awak perlukan bantuan, beritahu sahaja kepada saya.",
    "Pemandangan matahari terbenam di tepi pantai sungguh mempesonakan.",
    "Saya memilih teh tarik kurang manis dan roti canai sekeping.",
    "Esok kita akan bertolak ke Pulau Pinang menaiki kereta api laju.",
    "Tolong tutup pintu perlahan-lahan supaya tidak mengganggu orang lain.",
    "Kejayaan memerlukan usaha yang konsisten dan kesabaran yang tinggi.",
    "Diskaun sebanyak dua puluh lima peratus ditawarkan sehingga hujung bulan.",
    "Anjing yang baik sentiasa mendengar arahan dengan patuh.",
]


async def synth_one(text: str, voice: str, mp3_path: Path):
    import edge_tts
    comm = edge_tts.Communicate(text, voice=voice)
    await comm.save(str(mp3_path))


async def build_dataset(sentences: list[str], voice: str, out_dir: Path):
    import librosa
    import soundfile as sf

    wav_dir = out_dir / "wavs"
    wav_dir.mkdir(parents=True, exist_ok=True)
    meta_path = out_dir / "metadata.jsonl"

    with open(meta_path, "w", encoding="utf-8") as mf:
        for idx, text in enumerate(sentences):
            text = text.strip()
            if not text:
                continue
            uid = f"ms_{idx:05d}"
            mp3_path = wav_dir / f"{uid}.mp3"
            wav_path = wav_dir / f"{uid}.wav"

            if not wav_path.exists():
                await synth_one(text, voice, mp3_path)
                y, _ = librosa.load(str(mp3_path), sr=24000, mono=True)
                y, _ = librosa.effects.trim(y, top_db=32)
                sf.write(str(wav_path), y, 24000)
                mp3_path.unlink(missing_ok=True)

            norm, phonemes, ids = encode(text)
            rec = {
                "id": uid,
                "wav": str(wav_path.relative_to(out_dir)),
                "text": text,
                "normalized": norm,
                "phonemes": phonemes,
                "ids": ids,
            }
            mf.write(json.dumps(rec, ensure_ascii=False) + "\n")
            if (idx + 1) % 25 == 0 or idx + 1 == len(sentences):
                print(f"[{idx + 1}/{len(sentences)}] {uid}: {norm[:60]}")


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--voice", default="ms-MY-YasminNeural", help="Edge TTS Malay voice")
    ap.add_argument("--corpus", default="", help="Optional UTF-8 text file (1 sentence per line)")
    ap.add_argument("--limit", type=int, default=2000)
    ap.add_argument("--out", default="data/ms_yasmin")
    args = ap.parse_args()

    if args.corpus and os.path.exists(args.corpus):
        with open(args.corpus, encoding="utf-8") as f:
            sentences = [line.strip() for line in f if 8 <= len(line.strip()) <= 180][: args.limit]
    else:
        sentences = STARTER_CORPUS
        print(f"Using built-in starter corpus ({len(sentences)} sentences). Pass --corpus for full 2-5h training.")

    asyncio.run(build_dataset(sentences, args.voice, Path(args.out)))
    print(f"Done! Dataset written to {args.out}")


if __name__ == "__main__":
    main()
