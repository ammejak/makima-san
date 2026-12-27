/* beras-tts — Pure-JS Browser & Node Runtime (Looped-CNN + 24 kHz DSP Vocoder)
 * Loads an uncompressed BRS1 binary (or LZMA-decompressed buffer) exported by
 * beras-tts/train/model.py, runs forward inference in pure JS, and synthesizes
 * 24 kHz Float32Array PCM + WAV with zero external dependencies.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory(require('../g2p_ms.js'));
  } else {
    root.BerasTTS = factory(root.BerasG2P);
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, function (G2P) {
  'use strict';

  const SR = 24000;
  const HOP = 240;
  const N_FFT = 1024;
  const N_BINS = N_FFT / 2 + 1;
  const N_HARM = 48;
  const N_NOISE = 32;

  // IEEE-754 float16 -> float32 decoder
  function f16ToF32(h) {
    const s = (h & 0x8000) >> 15;
    const e = (h & 0x7c00) >> 10;
    const f = h & 0x03ff;
    if (e === 0) return (s ? -1 : 1) * Math.pow(2, -14) * (f / 1024);
    if (e === 0x1f) return f ? NaN : (s ? -Infinity : Infinity);
    return (s ? -1 : 1) * Math.pow(2, e - 15) * (1 + f / 1024);
  }

  function decodeF16Array(buf, byteOffset, count) {
    const u16 = new Uint16Array(buf, byteOffset, count);
    const out = new Float32Array(count);
    for (let i = 0; i < count; i++) out[i] = f16ToF32(u16[i]);
    return out;
  }

  function decodeQuantTensor(buf, offset, spec) {
    const codes = new Int8Array(buf, offset, spec.c_bytes);
    const scales = decodeF16Array(buf, offset + spec.c_bytes, spec.s_bytes / 2);
    const out = new Float32Array(codes.length);
    const shape = spec.shape;
    if (shape.length === 2) {
      const [R, C] = shape;
      for (let r = 0; r < R; r++) {
        for (let c = 0; c < C; c++) {
          const s = spec.dim === 0 ? scales[c] : scales[r];
          out[r * C + c] = (codes[r * C + c] + 0.5) * s;
        }
      }
    } else if (shape.length === 3) {
      // dw: (d, 1, k), dim=2 -> scales length d
      const [D, , K] = shape;
      for (let d = 0; d < D; d++) {
        const s = scales[d];
        for (let k = 0; k < K; k++) {
          out[d * K + k] = (codes[d * K + k] + 0.5) * s;
        }
      }
    }
    return out;
  }

  function parseBRS1(arrayBuffer) {
    const u8 = new Uint8Array(arrayBuffer);
    const magic = String.fromCharCode(u8[0], u8[1], u8[2], u8[3]);
    if (magic !== 'BRS1') {
      throw new Error('Expected uncompressed BRS1 buffer (decompress .lzma first if compressed).');
    }
    const dv = new DataView(arrayBuffer);
    const hdrLen = dv.getUint32(4, true);
    const header = JSON.parse(new TextDecoder().decode(u8.subarray(8, 8 + hdrLen)));
    let off = 8 + hdrLen;
    const weights = {};
    for (const t of header.tensors) {
      if (t.dtype === 'f16') {
        weights[t.name] = decodeF16Array(arrayBuffer, off, t.bytes / 2);
        off += t.bytes;
      } else {
        weights[t.name] = decodeQuantTensor(arrayBuffer, off, t);
        off += t.c_bytes + t.s_bytes;
      }
    }
    return { header, weights };
  }

  function rmsNormRows(x, T, D) {
    const out = new Float32Array(T * D);
    for (let t = 0; t < T; t++) {
      let ss = 0;
      const base = t * D;
      for (let d = 0; d < D; d++) ss += x[base + d] * x[base + d];
      const inv = 1 / Math.sqrt(ss / D + 1.2e-7);
      for (let d = 0; d < D; d++) out[base + d] = x[base + d] * inv;
    }
    return out;
  }

  function runStack(h, T, D, ex, blocks, loops, prefix, w) {
    const H = Math.floor(D * ex);
    const K = 7;
    const halfK = 3;
    const cur = new Float32Array(h);
    const gAll = w[`${prefix}.g`];
    const bAll = w[`${prefix}.b`];
    let step = 0;

    for (let l = 0; l < loops; l++) {
      const dl = 1 << (l % 3);
      for (let blk = 0; blk < blocks; blk++) {
        const dw = w[`${prefix}.dw.${blk}`];
        const w1 = w[`${prefix}.w1.${blk}`];
        const w2 = w[`${prefix}.w2.${blk}`];
        const normed = rmsNormRows(cur, T, D);
        const r = new Float32Array(T * D);
        const gOff = step * D;
        for (let t = 0; t < T; t++) {
          for (let d = 0; d < D; d++) {
            r[t * D + d] = normed[t * D + d] * gAll[gOff + d] + bAll[gOff + d];
          }
        }
        step++;

        // Depthwise dilated 1D conv + ReLU(x @ w1) @ w2
        for (let t = 0; t < T; t++) {
          const convOut = new Float32Array(D);
          for (let d = 0; d < D; d++) {
            let acc = 0;
            for (let k = 0; k < K; k++) {
              const srcT = t + (k - halfK) * dl;
              if (srcT >= 0 && srcT < T) acc += r[srcT * D + d] * dw[d * K + k];
            }
            convOut[d] = acc;
          }
          const hidden = new Float32Array(H);
          for (let j = 0; j < H; j++) {
            let acc = 0;
            for (let d = 0; d < D; d++) acc += convOut[d] * w1[d * H + j];
            hidden[j] = acc > 0 ? acc : 0;
          }
          for (let d = 0; d < D; d++) {
            let acc = 0;
            for (let j = 0; j < H; j++) acc += hidden[j] * w2[j * D + d];
            cur[t * D + d] += acc;
          }
        }
      }
    }
    return rmsNormRows(cur, T, D);
  }

  // Pure-JS 24 kHz harmonic + filtered-noise overlap-add vocoder
  function synthesizeFrames(feats, nFrames, outDim) {
    const out = new Float32Array(nFrames * HOP + N_FFT);
    const win = new Float32Array(N_FFT);
    for (let i = 0; i < N_FFT; i++) win[i] = 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / (N_FFT - 1));
    let phase = 0;

    for (let t = 0; t < nFrames; t++) {
      const fBase = t * outDim;
      const logF0 = feats[fBase];
      const voiced = logF0 > 3.5;
      const f0 = voiced ? Math.min(520, Math.max(65, Math.exp(logF0))) : 0;

      // Sum weighted harmonics directly in time domain (fast for 24kHz browser playback)
      const nHarm = voiced ? Math.min(36, Math.floor((SR * 0.42) / f0)) : 0;
      let noiseAmp = 0;
      for (let b = 0; b < N_NOISE; b++) noiseAmp += Math.exp(Math.max(-11.5, Math.min(2, feats[fBase + 1 + N_HARM + b])));
      noiseAmp = (noiseAmp / N_NOISE) * 0.35;

      const start = t * HOP;
      for (let n = 0; n < N_FFT; n++) {
        let s = (Math.random() * 2 - 1) * noiseAmp;
        if (voiced) {
          const sec = n / SR;
          let hs = 0;
          for (let k = 1; k <= nHarm; k++) {
            const band = Math.min(N_HARM - 1, Math.floor((k / nHarm) * N_HARM));
            const amp = Math.exp(Math.max(-11.5, Math.min(2, feats[fBase + 1 + band])));
            hs += amp * Math.cos(2 * Math.PI * k * f0 * sec + k * phase);
          }
          s += hs / Math.sqrt(Math.max(1, nHarm));
        }
        out[start + n] += s * win[n];
      }
      if (voiced) phase = (phase + 2 * Math.PI * f0 * (HOP / SR)) % (2 * Math.PI);
    }

    let peak = 1e-6;
    for (let i = 0; i < nFrames * HOP; i++) peak = Math.max(peak, Math.abs(out[i]));
    const scale = peak > 0.92 ? 0.92 / peak : 1;
    const pcm = new Float32Array(nFrames * HOP);
    for (let i = 0; i < pcm.length; i++) pcm[i] = out[i] * scale;
    return pcm;
  }

  function createEngine(brs1Buffer) {
    const { header, weights: w } = parseBRS1(brs1Buffer);
    const { d: D, ex, eb, el, db, dl } = header.cfg;
    const outDim = header.out_dim;

    return {
      sampleRate: SR,
      header,
      speak(text, { speed = 1.0 } = {}) {
        const { normalized, phonemes, ids } = G2P.encode(text);
        const L = ids.length;
        const h0 = new Float32Array(L * D);
        for (let i = 0; i < L; i++) {
          const off = ids[i] * D;
          for (let j = 0; j < D; j++) h0[i * D + j] = w.tok[off + j];
        }
        const enc = runStack(rmsNormRows(h0, L, D), L, D, ex, eb, el, 'enc', w);

        // Predict integer phoneme durations
        const durs = new Int32Array(L);
        let totalFrames = 0;
        for (let i = 0; i < L; i++) {
          let pred = w.durb[0];
          for (let j = 0; j < D; j++) pred += enc[i * D + j] * w.dur[j * 2];
          const frames = Math.max(1, Math.min(35, Math.round(Math.expm1(Math.max(0, pred)) / Math.max(0.5, speed))));
          durs[i] = frames;
          totalFrames += frames;
        }

        // Expand encoder states to frame-level decoder input
        const decIn = new Float32Array(totalFrames * D);
        let f = 0;
        for (let i = 0; i < L; i++) {
          const own = durs[i];
          for (let off = 0; off < own; off++, f++) {
            const p0 = (off + 0.5) / own;
            const p1 = 1 - p0;
            const p2 = Math.log1p(own) / 4;
            const p3 = Math.min(off, own - 1 - off, 8) / 8;
            for (let j = 0; j < D; j++) {
              decIn[f * D + j] =
                enc[i * D + j] +
                p0 * w.pos[j] +
                p1 * w.pos[D + j] +
                p2 * w.pos[2 * D + j] +
                p3 * w.pos[3 * D + j];
            }
          }
        }

        const dec = runStack(rmsNormRows(decIn, totalFrames, D), totalFrames, D, ex, db, dl, 'dec', w);
        const feats = new Float32Array(totalFrames * outDim);
        for (let t = 0; t < totalFrames; t++) {
          for (let o = 0; o < outDim; o++) {
            let acc = w.outb[o];
            for (let j = 0; j < D; j++) acc += dec[t * D + j] * w.out[j * outDim + o];
            feats[t * outDim + o] = acc * w.std[o] + w.mean[o];
          }
        }
        const pcm = synthesizeFrames(feats, totalFrames, outDim);
        return { pcm, normalized, phonemes, frames: totalFrames };
      }
    };
  }

  function encodeWav(pcm, sampleRate = SR) {
    const buf = new ArrayBuffer(44 + pcm.length * 2);
    const v = new DataView(buf);
    const writeStr = (o, s) => { for (let i = 0; i < s.length; i++) v.setUint8(o + i, s.charCodeAt(i)); };
    writeStr(0, 'RIFF');
    v.setUint32(4, 36 + pcm.length * 2, true);
    writeStr(8, 'WAVEfmt ');
    v.setUint32(16, 16, true);
    v.setUint16(20, 1, true);
    v.setUint16(22, 1, true);
    v.setUint32(24, sampleRate, true);
    v.setUint32(28, sampleRate * 2, true);
    v.setUint16(32, 2, true);
    v.setUint16(34, 16, true);
    writeStr(36, 'data');
    v.setUint32(40, pcm.length * 2, true);
    for (let i = 0; i < pcm.length; i++) {
      v.setInt16(44 + i * 2, Math.max(-1, Math.min(1, pcm[i])) * 32767, true);
    }
    return new Uint8Array(buf);
  }

  return {
    SR,
    parseBRS1,
    createEngine,
    encodeWav
  };
});
