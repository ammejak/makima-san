"""beras-tts — Ultra-tiny Looped-CNN Malay Acoustic Model (kome-tts architecture).

Adapted directly from satoru-net/kome-tts (voice/micro/student.py) for Bahasa Melayu:
  - Weight-shared dilated depthwise-separable Conv1d encoder & decoder
  - 3-bit / 4-bit Quantization-Aware Training (QAT)
  - Predicts phoneme durations + 81-dim 24kHz DSP vocoder features (1 logF0 + 48 harmonic + 32 noise)
  - Exports to a single LZMA-compressed binary (.lzma) at ~16 KB – 60 KB
"""
import io
import json
import lzma
import struct
import numpy as np
import torch
import torch.nn as nn
import torch.nn.functional as F

# Acoustic feature layout (10ms hop at 24kHz):
#   [0]     : logF0 (0.0 when unvoiced)
#   [1:49]  : 48-band log harmonic spectral envelope (mel-spaced 0..12kHz)
#   [49:81] : 32-band log aperiodic / noise spectral envelope (0..12kHz)
N_HARM = 48
N_NOISE = 32
OUT_DIM = 1 + N_HARM + N_NOISE  # 81 dims per 10ms frame

PRESETS = {
    "beras-min": {"d": 48, "ex": 2.0, "eb": 1, "el": 4, "db": 1, "dl": 8, "wbits": 3},  # ~16 KB lzma
    "beras-30k": {"d": 64, "ex": 2.5, "eb": 1, "el": 4, "db": 1, "dl": 8, "wbits": 3},  # ~30 KB lzma
    "beras-60k": {"d": 96, "ex": 2.5, "eb": 1, "el": 4, "db": 1, "dl": 8, "wbits": 3},  # ~59 KB lzma
}


class Q(torch.autograd.Function):
    """Straight-through symmetric uniform quantizer (2/3/4-bit) matching kome-tts."""

    @staticmethod
    def forward(ctx, w, bits, dim):
        n = 2 ** (bits - 1) - 0.5
        scale_factor = {2: 1.0, 3: 0.62, 4: 0.36}[bits]
        s = (w.pow(2).mean(dim, keepdim=True).sqrt() * scale_factor) + 1e-8
        return torch.clamp(torch.floor(w / s) + 0.5, -n, n) * s

    @staticmethod
    def backward(ctx, g):
        return g, None, None


def quant(w, bits, dim=0):
    return Q.apply(w, bits, dim) if bits else w


def rms_norm(x):
    return x * torch.rsqrt(x.pow(2).mean(-1, keepdim=True) + 1.2e-7)


class LoopedConvStack(nn.Module):
    def __init__(self, d: int, ex: float, blocks: int, loops: int, k: int = 7):
        super().__init__()
        self.d, self.loops, self.k = d, loops, k
        h = int(d * ex)
        self.dw = nn.ParameterList([nn.Parameter(torch.randn(d, 1, k) * 0.2) for _ in range(blocks)])
        self.w1 = nn.ParameterList([nn.Parameter(torch.randn(d, h) / (d ** 0.5)) for _ in range(blocks)])
        self.w2 = nn.ParameterList([nn.Parameter(torch.randn(h, d) / (h ** 0.5) * 0.3) for _ in range(blocks)])
        self.g = nn.Parameter(torch.ones(blocks * loops, d))
        self.b = nn.Parameter(torch.zeros(blocks * loops, d))

    def forward(self, h, mask, bits: int):
        idx = 0
        weights = [
            (quant(dw, 4 if bits else 0, 2), quant(w1, bits, 0), quant(w2, bits, 0))
            for dw, w1, w2 in zip(self.dw, self.w1, self.w2)
        ]
        m = mask[..., None].to(h.dtype)
        for loop in range(self.loops):
            dl = 2 ** (loop % 3)
            for dw, w1, w2 in weights:
                r = (rms_norm(h) * self.g[idx] + self.b[idx]) * m
                idx += 1
                r = F.conv1d(
                    r.transpose(1, 2), dw, padding=dl * (self.k // 2), dilation=dl, groups=self.d
                ).transpose(1, 2)
                h = h + F.relu(r @ w1) @ w2
        return rms_norm(h)


class BerasStudent(nn.Module):
    def __init__(self, cfg: dict, vocab_size: int, mean=None, std=None):
        super().__init__()
        d = cfg["d"]
        self.cfg = dict(cfg)
        self.vocab_size = vocab_size
        self.qat_enabled = False

        self.tok = nn.Parameter(torch.randn(vocab_size, d) * 0.5)
        self.pos = nn.Parameter(torch.randn(4, d) * 0.3)
        self.enc = LoopedConvStack(d, cfg["ex"], cfg["eb"], cfg["el"])
        self.dec = LoopedConvStack(d, cfg["ex"], cfg["db"], cfg["dl"])
        self.dur = nn.Parameter(torch.zeros(d, 2))
        self.durb = nn.Parameter(torch.tensor([1.8, 0.0]))
        self.out = nn.Parameter(torch.randn(d, OUT_DIM) / (d ** 0.5) * 0.1)
        self.outb = nn.Parameter(torch.zeros(OUT_DIM))
        self.register_buffer("mean", torch.zeros(OUT_DIM) if mean is None else mean.clone())
        self.register_buffer("std", torch.ones(OUT_DIM) if std is None else std.clone())

    def _wbits(self) -> int:
        return self.cfg["wbits"] if self.qat_enabled else 0

    def encode(self, ids, mask):
        ebits = 4 if self.qat_enabled else 0
        h = quant(self.tok, ebits, 1)[ids]
        h = self.enc(rms_norm(h), mask, self._wbits())
        dur_pred = h @ quant(self.dur, ebits, 0) + self.durb
        return h, dur_pred

    def decode(self, h, durations, mask):
        """Expand phoneme hidden states by integer durations -> predict 81-dim DSP frames."""
        lengths = durations.sum(1).clamp_min(1)
        max_t = int(lengths.max().item())
        end = durations.cumsum(1)
        f = torch.arange(max_t, device=h.device)[None].expand(len(h), max_t).contiguous()
        ix = torch.searchsorted(end, f, right=True).clamp(max=durations.shape[1] - 1)
        own = durations.gather(1, ix).clamp_min(1)
        off = (f - (end.gather(1, ix) - own)).float()
        rel = (off + 0.5) / own
        pos_feat = torch.stack(
            (rel, 1.0 - rel, torch.log1p(own.float()) / 4.0, torch.minimum(off, own - 1.0 - off).clamp(0, 8) / 8.0),
            dim=-1,
        )
        frame_mask = f < lengths[:, None]
        expanded = h.gather(1, ix[..., None].expand(-1, -1, h.shape[-1])) + pos_feat.to(h.dtype) @ self.pos
        dec_out = self.dec(rms_norm(expanded), frame_mask, self._wbits())
        ebits = 4 if self.qat_enabled else 0
        raw = dec_out @ quant(self.out, ebits, 0) + self.outb
        feats = raw * self.std + self.mean
        return feats, frame_mask, lengths

    def estimate_bytes(self) -> int:
        total = 0
        for name, p in self.named_parameters():
            key = name.split(".")[-2] if name[-1].isdigit() and "." in name else name
            if key in ("w1", "w2"):
                total += p.numel() * self.cfg["wbits"] / 8 + p.shape[1] * 2
            elif key in ("dw", "tok", "out", "dur"):
                total += p.numel() / 2 + 2 * max(p.shape)
            else:
                total += p.numel() * 2
        return int(total) + OUT_DIM * 8


def _pack_quant_int8(tensor: torch.Tensor, bits: int, dim: int):
    """Quantize tensor to signed integer levels [-n..+n] + float16 per-channel scales."""
    w = tensor.detach().cpu().float()
    levels = 2 ** (bits - 1) - 0.5
    scale_factor = {2: 1.0, 3: 0.62, 4: 0.36}[bits]
    scale = (w.pow(2).mean(dim, keepdim=True).sqrt() * scale_factor) + 1e-8
    q_idx = torch.clamp(torch.floor(w / scale) + 0.5, -levels, levels)
    # Shift by +0.5 -> integer codes in [-2^(b-1), 2^(b-1)-1]
    codes = torch.round(q_idx - 0.5).to(torch.int8).numpy()
    scales = scale.squeeze(dim).numpy().astype(np.float16)
    return codes, scales


def export_beras_lzma(model: BerasStudent, out_path: str):
    """Pack model into a compact BERAS1 LZMA binary (~16-60 KB) readable by Python & browser JS."""
    header = {
        "magic": "BERAS1",
        "cfg": model.cfg,
        "vocab_size": model.vocab_size,
        "out_dim": OUT_DIM,
        "sample_rate": 24000,
        "hop_length": 240,
        "tensors": [],
    }
    blob = io.BytesIO()
    wbits = model.cfg["wbits"]

    def add_fp16(name, arr: np.ndarray):
        raw = arr.astype(np.float16).tobytes()
        header["tensors"].append({"name": name, "dtype": "f16", "shape": list(arr.shape), "bytes": len(raw)})
        blob.write(raw)

    def add_q(name, tensor: torch.Tensor, bits: int, dim: int):
        codes, scales = _pack_quant_int8(tensor, bits, dim)
        c_raw = codes.tobytes()
        s_raw = scales.tobytes()
        header["tensors"].append({
            "name": name, "dtype": f"q{bits}", "dim": dim,
            "shape": list(codes.shape), "c_bytes": len(c_raw), "s_bytes": len(s_raw),
        })
        blob.write(c_raw)
        blob.write(s_raw)

    for name, p in model.named_parameters():
        key = name.split(".")[-2] if name[-1].isdigit() and "." in name else name
        if key in ("w1", "w2"):
            add_q(name, p, wbits, 0)
        elif key == "dw":
            add_q(name, p, 4, 2)
        elif key == "tok":
            add_q(name, p, 4, 1)
        elif key in ("out", "dur"):
            add_q(name, p, 4, 0)
        else:
            add_fp16(name, p.detach().cpu().numpy())

    add_fp16("mean", model.mean.detach().cpu().numpy())
    add_fp16("std", model.std.detach().cpu().numpy())

    hdr_bytes = json.dumps(header, separators=(",", ":")).encode("utf-8")
    uncompressed = struct.pack("<4sI", b"BRS1", len(hdr_bytes)) + hdr_bytes + blob.getvalue()
    compressed = lzma.compress(uncompressed, preset=9)
    with open(out_path, "wb") as f:
        f.write(compressed)
    return len(uncompressed), len(compressed)
