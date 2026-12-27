"""beras-tts — End-to-End PyTorch Training + 3-bit QAT + LZMA Export.

Trains a ~16 KB – 60 KB Bahasa Melayu acoustic model (kome-tts architecture)
on a GPU (e.g. Google Colab T4) and exports `beras-ms.lzma` for browser/Node.

Usage:
    python train_beras.py --data data/ms_yasmin --preset beras-30k --epochs 120 --out beras-ms.lzma
"""
import argparse
import json
import sys
from pathlib import Path

import numpy as np
import soundfile as sf
import torch
import torch.nn.functional as F
from torch.utils.data import DataLoader, Dataset

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
from g2p_ms import VOCAB, encode  # noqa: E402
from model import BerasStudent, PRESETS, export_beras_lzma  # noqa: E402
from vocoder import features_to_wav, wav_to_features  # noqa: E402


def estimate_monotonic_durations(n_tokens: int, n_frames: int, ids: list[int]) -> np.ndarray:
    """Initial heuristic phoneme duration alignment (vowels longer than consonants)."""
    weights = np.ones(n_tokens, dtype=np.float32)
    vowels = {VOCAB.index(v) for v in ("a", "e", "ə", "i", "o", "u", "ai", "au", "oi")}
    pauses = {VOCAB.index("_"), VOCAB.index("/"), VOCAB.index("<bos>"), VOCAB.index("<eos>")}
    for i, tid in enumerate(ids):
        if tid in vowels:
            weights[i] = 2.2
        elif tid in pauses:
            weights[i] = 1.4
    raw = weights / weights.sum() * n_frames
    durs = np.maximum(1, np.round(raw)).astype(np.int64)
    diff = n_frames - int(durs.sum())
    if diff != 0:
        idx = int(np.argmax(durs))
        durs[idx] = max(1, durs[idx] + diff)
    return durs


class MalayTTSDataset(Dataset):
    def __init__(self, data_dir: Path):
        self.items = []
        meta = data_dir / "metadata.jsonl"
        cache_dir = data_dir / "feats_cache"
        cache_dir.mkdir(exist_ok=True)
        all_feats = []

        with open(meta, encoding="utf-8") as f:
            for line in f:
                rec = json.loads(line)
                fp = cache_dir / f"{rec['id']}.npy"
                if fp.exists():
                    feats = np.load(fp)
                else:
                    pcm, sr = sf.read(str(data_dir / rec["wav"]), dtype="float32")
                    assert sr == 24000, f"Expected 24kHz audio, got {sr}"
                    feats = wav_to_features(pcm)
                    np.save(fp, feats)
                durs = estimate_monotonic_durations(len(rec["ids"]), len(feats), rec["ids"])
                self.items.append((np.array(rec["ids"], dtype=np.int64), durs, feats))
                all_feats.append(feats)

        stacked = np.concatenate(all_feats, axis=0)
        self.mean = torch.from_numpy(stacked.mean(axis=0).astype(np.float32))
        self.std = torch.from_numpy((stacked.std(axis=0) + 1e-4).astype(np.float32))

    def __len__(self):
        return len(self.items)

    def __getitem__(self, idx):
        return self.items[idx]


def collate(batch):
    b = len(batch)
    max_tok = max(len(x[0]) for x in batch)
    max_frm = max(len(x[2]) for x in batch)
    ids = torch.zeros(b, max_tok, dtype=torch.long)
    durs = torch.zeros(b, max_tok, dtype=torch.long)
    tok_mask = torch.zeros(b, max_tok, dtype=torch.bool)
    feats = torch.zeros(b, max_frm, batch[0][2].shape[1], dtype=torch.float32)

    for i, (ti, td, tf) in enumerate(batch):
        ids[i, : len(ti)] = torch.from_numpy(ti)
        durs[i, : len(td)] = torch.from_numpy(td)
        tok_mask[i, : len(ti)] = True
        feats[i, : len(tf)] = torch.from_numpy(tf)
    return ids, durs, tok_mask, feats


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--data", default="data/ms_yasmin")
    ap.add_argument("--preset", choices=list(PRESETS.keys()), default="beras-30k")
    ap.add_argument("--epochs", type=int, default=120)
    ap.add_argument("--batch", type=int, default=16)
    ap.add_argument("--lr", type=float, default=3e-3)
    ap.add_argument("--out", default="beras-ms.lzma")
    args = ap.parse_args()

    device = torch.device("cuda" if torch.cuda.is_available() else "cpu")
    print(f"Device: {device} | Preset: {args.preset}")

    ds = MalayTTSDataset(Path(args.data))
    dl = DataLoader(ds, batch_size=min(args.batch, len(ds)), shuffle=True, collate_fn=collate)

    model = BerasStudent(PRESETS[args.preset], vocab_size=len(VOCAB), mean=ds.mean, std=ds.std).to(device)
    print(f"Parameters: {sum(p.numel() for p in model.parameters()):,} | Est. packed size: ~{model.estimate_bytes()/1024:.1f} KB")

    opt = torch.optim.AdamW(model.parameters(), lr=args.lr, weight_decay=1e-4)
    sched = torch.optim.lr_scheduler.CosineAnnealingLR(opt, T_max=args.epochs, eta_min=1e-4)
    qat_start = int(args.epochs * 0.65)

    for epoch in range(1, args.epochs + 1):
        if epoch == qat_start and not model.qat_enabled:
            model.qat_enabled = True
            print(f"--- Enabling {PRESETS[args.preset]['wbits']}-bit QAT at epoch {epoch} ---")

        model.train()
        tot_loss = 0.0
        for ids, durs, tok_mask, feats in dl:
            ids, durs, tok_mask, feats = ids.to(device), durs.to(device), tok_mask.to(device), feats.to(device)
            h, dur_pred = model.encode(ids, tok_mask)
            pred_feats, frm_mask, _ = model.decode(h, durs, tok_mask)

            t_min = min(pred_feats.shape[1], feats.shape[1])
            fm = frm_mask[:, :t_min, None].float()
            spec_loss = (F.l1_loss(pred_feats[:, :t_min], feats[:, :t_min], reduction="none") * fm).sum() / fm.sum().clamp_min(1)
            dur_target = torch.log1p(durs.float())
            dur_loss = (F.l1_loss(dur_pred[..., 0], dur_target, reduction="none") * tok_mask.float()).sum() / tok_mask.float().sum().clamp_min(1)

            loss = spec_loss + 0.35 * dur_loss
            opt.zero_grad()
            loss.backward()
            torch.nn.utils.clip_grad_norm_(model.parameters(), 2.0)
            opt.step()
            tot_loss += float(loss.item())

        sched.step()
        if epoch % 10 == 0 or epoch == args.epochs:
            print(f"Epoch {epoch:03d}/{args.epochs} | loss={tot_loss / len(dl):.4f} | qat={model.qat_enabled}")

    raw_bytes, lzma_bytes = export_beras_lzma(model, args.out)
    print(f"Exported {args.out}: {raw_bytes/1024:.1f} KB raw -> {lzma_bytes/1024:.1f} KB LZMA")

    # Synthesize a sample WAV to verify
    model.eval()
    with torch.no_grad():
        _, _, test_ids = encode("Selamat pagi! Nama saya Makima.")
        ti = torch.tensor([test_ids], dtype=torch.long, device=device)
        tm = torch.ones_like(ti, dtype=torch.bool)
        h, dp = model.encode(ti, tm)
        pdur = torch.round(torch.expm1(dp[..., 0])).clamp(1, 30).long()
        pfeats, _, _ = model.decode(h, pdur, tm)
        wav = features_to_wav(pfeats[0].cpu().numpy())
        sf.write("sample_beras_ms.wav", wav, 24000)
        print("Saved sample_beras_ms.wav (24 kHz)")


if __name__ == "__main__":
    main()
