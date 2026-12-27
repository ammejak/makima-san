"""beras-tts — Pure-DSP 24kHz Harmonic + Noise Vocoder & Feature Extractor.

Converts between 24 kHz mono audio and compact 81-dim frames (10 ms hop = 240 samples):
  - [0]     : logF0 (natural log of Hz, 0.0 when unvoiced)
  - [1:49]  : 48-band log harmonic spectral envelope
  - [49:81] : 32-band log aperiodic/noise spectral envelope

No neural vocoder needed — the exact same synthesis math runs in pure JS/WASM in the browser.
"""
import numpy as np
from model import N_HARM, N_NOISE, OUT_DIM

SR = 24000
HOP = 240       # 10 ms
N_FFT = 1024
N_BINS = N_FFT // 2 + 1


def _mel_filterbank(n_bands: int, sr: int = SR, n_fft: int = N_FFT) -> np.ndarray:
    """Triangular mel filterbank (n_bands x n_bins) normalized to unit row sum."""
    def hz_to_mel(hz): return 2595.0 * np.log10(1.0 + hz / 700.0)
    def mel_to_hz(m): return 700.0 * (10.0 ** (m / 2595.0) - 1.0)

    mels = np.linspace(hz_to_mel(40.0), hz_to_mel(sr / 2.0), n_bands + 2)
    hz = mel_to_hz(mels)
    bins = np.floor((n_fft + 1) * hz / sr).astype(int)
    fb = np.zeros((n_bands, n_fft // 2 + 1), dtype=np.float32)
    for i in range(n_bands):
        l, c, r = bins[i], max(bins[i + 1], bins[i] + 1), max(bins[i + 2], bins[i + 1] + 1)
        c = min(c, fb.shape[1] - 1)
        r = min(r, fb.shape[1] - 1)
        if c > l:
            fb[i, l:c] = np.linspace(0.0, 1.0, c - l, endpoint=False)
        if r > c:
            fb[i, c:r] = np.linspace(1.0, 0.0, r - c, endpoint=False)
        s = fb[i].sum()
        if s > 1e-8:
            fb[i] /= s
    return fb


FB_HARM = _mel_filterbank(N_HARM)
FB_NOISE = _mel_filterbank(N_NOISE)
# Pseudo-inverse-like interpolation matrices for fast DSP resynthesis
INV_HARM = FB_HARM.T / (FB_HARM.sum(axis=0, keepdims=True).T + 1e-6)
INV_NOISE = FB_NOISE.T / (FB_NOISE.sum(axis=0, keepdims=True).T + 1e-6)


def estimate_f0_autocorr(frame: np.ndarray, sr: int = SR, fmin: float = 75.0, fmax: float = 480.0) -> float:
    """Fast autocorrelation pitch tracker (no heavy external binary required)."""
    x = frame - frame.mean()
    energy = float(np.dot(x, x))
    if energy < 1e-5:
        return 0.0
    corr = np.correlate(x, x, mode="full")[len(x) - 1:]
    min_lag = max(1, int(sr / fmax))
    max_lag = min(len(corr) - 1, int(sr / fmin))
    if max_lag <= min_lag:
        return 0.0
    seg = corr[min_lag:max_lag]
    peak_idx = int(np.argmax(seg))
    peak_val = float(seg[peak_idx]) / (energy + 1e-8)
    if peak_val < 0.38:
        return 0.0
    return float(sr / (min_lag + peak_idx))


def wav_to_features(pcm: np.ndarray) -> np.ndarray:
    """Extract (T, 81) DSP features from 24 kHz mono float32 audio."""
    pcm = np.asarray(pcm, dtype=np.float32)
    win = np.hanning(N_FFT).astype(np.float32)
    pad = N_FFT // 2
    padded = np.pad(pcm, (pad, pad))
    n_frames = max(1, len(pcm) // HOP)
    feats = np.zeros((n_frames, OUT_DIM), dtype=np.float32)

    for t in range(n_frames):
        start = t * HOP
        frame = padded[start:start + N_FFT]
        if len(frame) < N_FFT:
            frame = np.pad(frame, (0, N_FFT - len(frame)))
        f0 = estimate_f0_autocorr(frame)
        spec = np.abs(np.fft.rfft(frame * win)) / (N_FFT * 0.5)
        log_h = np.log(np.maximum(FB_HARM @ spec, 1e-5))
        # High-frequency / unvoiced energy proxy for noise excitation
        noise_scale = 0.25 if f0 > 0 else 1.0
        log_n = np.log(np.maximum((FB_NOISE @ spec) * noise_scale, 1e-5))
        feats[t, 0] = np.log(f0) if f0 > 0 else 0.0
        feats[t, 1:1 + N_HARM] = log_h
        feats[t, 1 + N_HARM:] = log_n
    return feats


def features_to_wav(feats: np.ndarray) -> np.ndarray:
    """Pure-DSP overlap-add harmonic + filtered-noise 24 kHz vocoder."""
    feats = np.asarray(feats, dtype=np.float32)
    n_frames = len(feats)
    out = np.zeros(n_frames * HOP + N_FFT, dtype=np.float32)
    win = np.hanning(N_FFT).astype(np.float32)
    phase = 0.0
    rng = np.random.default_rng(42)

    for t in range(n_frames):
        log_f0 = float(feats[t, 0])
        h_env = np.exp(np.clip(INV_HARM @ feats[t, 1:1 + N_HARM], -11.5, 2.0))
        n_env = np.exp(np.clip(INV_NOISE @ feats[t, 1 + N_HARM:], -11.5, 2.0))

        # 1. Noise excitation shaped by noise spectral envelope
        noise = rng.standard_normal(N_FFT).astype(np.float32)
        noise_spec = np.fft.rfft(noise * win)
        noise_frame = np.fft.irfft(noise_spec * n_env, n=N_FFT).astype(np.float32)

        # 2. Harmonic pulse-train excitation shaped by harmonic spectral envelope
        harm_frame = np.zeros(N_FFT, dtype=np.float32)
        if log_f0 > 3.5:  # voiced (~33 Hz+)
            f0 = float(np.clip(np.exp(log_f0), 65.0, 520.0))
            t_axis = np.arange(N_FFT, dtype=np.float32) / SR
            # Band-limited impulse train via additive harmonics up to Nyquist
            n_harm = min(48, int((SR * 0.45) / f0))
            pulse = np.zeros(N_FFT, dtype=np.float32)
            for k in range(1, n_harm + 1):
                pulse += np.cos(2.0 * np.pi * k * f0 * t_axis + k * phase)
            pulse /= max(1.0, np.sqrt(n_harm))
            phase = (phase + 2.0 * np.pi * f0 * (HOP / SR)) % (2.0 * np.pi)
            h_spec = np.fft.rfft(pulse * win)
            harm_frame = np.fft.irfft(h_spec * h_env, n=N_FFT).astype(np.float32)

        frame = (harm_frame + noise_frame * 0.45) * win
        start = t * HOP
        out[start:start + N_FFT] += frame

    peak = float(np.max(np.abs(out))) + 1e-8
    if peak > 0.95:
        out = out / peak * 0.92
    return out[:n_frames * HOP]
