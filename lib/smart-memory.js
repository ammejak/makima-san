/* Makima-san · Smart Memory RAG (Local Semantic Retrieval) + LoRA JSONL Exporter
 *   - Zero-dependency client-side TF-IDF + cosine similarity + recency boost
 *   - Retrieves only the top-K most relevant past memories & facts per message (flat, low token cost)
 *   - Exports conversation memory into ChatML .jsonl ready for Unsloth / Colab LoRA fine-tuning
 */
(function () {
  'use strict';

  const STOPWORDS = new Set([
    'a', 'an', 'the', 'is', 'am', 'are', 'was', 'were', 'be', 'been', 'being',
    'i', 'me', 'my', 'mine', 'you', 'your', 'yours', 'he', 'she', 'it', 'we', 'they',
    'this', 'that', 'these', 'those', 'in', 'on', 'at', 'to', 'for', 'of', 'with',
    'by', 'from', 'as', 'and', 'or', 'but', 'if', 'so', 'not', 'no', 'yes', 'do',
    'does', 'did', 'have', 'has', 'had', 'can', 'could', 'will', 'would', 'should',
    'just', 'very', 'too', 'also', 'then', 'than', 'what', 'when', 'where', 'who',
    'why', 'how', 'aku', 'saya', 'awak', 'kau', 'dia', 'kami', 'kita', 'yang', 'dan',
    'di', 'ke', 'dari', 'ini', 'itu', 'tidak', 'tak', 'ada', 'untuk', 'dengan'
  ]);

  function tokenize(text) {
    const clean = String(text || '').toLowerCase().replace(/[^\p{L}\p{N}\s]/gu, ' ');
    const raw = clean.split(/\s+/).filter(w => w.length >= 2 && !STOPWORDS.has(w));
    // Add character bigrams for short/CJK/Malay fuzzy matching
    const tokens = [...raw];
    for (const w of raw) {
      if (w.length >= 5) tokens.push(w.slice(0, 4));
    }
    return tokens;
  }

  function termFreq(tokens) {
    const tf = new Map();
    for (const t of tokens) tf.set(t, (tf.get(t) || 0) + 1);
    return tf;
  }

  function retrieveRelevant(query, memoryList = [], factsList = [], opts = {}) {
    const maxMemories = opts.maxMemories || 4;
    const maxFacts = opts.maxFacts || 5;
    const recentSkip = opts.recentSkip || 6; // Skip very latest turns already in short-term window

    const qTokens = tokenize(query);
    if (!qTokens.length) {
      return {
        facts: (Array.isArray(factsList) ? factsList : []).slice(-maxFacts),
        memories: []
      };
    }

    const qTf = termFreq(qTokens);
    const docs = [];

    const olderMem = Array.isArray(memoryList)
      ? memoryList.slice(0, Math.max(0, memoryList.length - recentSkip))
      : [];

    olderMem.forEach((m, idx) => {
      if (!m || !m.text) return;
      const toks = tokenize(m.text);
      if (!toks.length) return;
      docs.push({ kind: 'mem', item: m, tf: termFreq(toks), len: toks.length, recency: (idx + 1) / Math.max(1, olderMem.length) });
    });

    (Array.isArray(factsList) ? factsList : []).forEach((f, idx) => {
      const txt = typeof f === 'string' ? f : f?.text;
      if (!txt) return;
      const toks = tokenize(txt);
      if (!toks.length) return;
      docs.push({ kind: 'fact', item: f, tf: termFreq(toks), len: toks.length, recency: (idx + 1) / Math.max(1, factsList.length) });
    });

    if (!docs.length) return { facts: [], memories: [] };

    // Compute IDF across corpus
    const df = new Map();
    for (const d of docs) {
      for (const term of d.tf.keys()) df.set(term, (df.get(term) || 0) + 1);
    }
    const N = docs.length;
    const idf = (term) => Math.log(1 + N / (1 + (df.get(term) || 0)));

    let qNorm = 0;
    for (const [t, c] of qTf.entries()) {
      const w = c * idf(t);
      qNorm += w * w;
    }
    qNorm = Math.sqrt(qNorm) || 1;

    const scoredMem = [];
    const scoredFacts = [];

    for (const d of docs) {
      let dot = 0;
      let dNorm = 0;
      for (const [t, c] of d.tf.entries()) {
        const w = c * idf(t);
        dNorm += w * w;
        const qc = qTf.get(t);
        if (qc) dot += w * (qc * idf(t));
      }
      if (dot <= 0) continue;
      const cosine = dot / (qNorm * (Math.sqrt(dNorm) || 1));
      const score = cosine * 0.85 + d.recency * 0.15;
      if (d.kind === 'mem') scoredMem.push({ score, item: d.item });
      else scoredFacts.push({ score, item: d.item });
    }

    scoredMem.sort((a, b) => b.score - a.score);
    scoredFacts.sort((a, b) => b.score - a.score);

    return {
      memories: scoredMem.slice(0, maxMemories).map(x => x.item),
      facts: scoredFacts.slice(0, maxFacts).map(x => x.item)
    };
  }

  function buildLoraJsonl(memoryList = [], factsList = [], persona = '', pinnedNotes = '') {
    const sysParts = [
      persona || 'You are Makima-san from Chainsaw Man, leader of Public Safety Special Division 4 in Tokyo. Speak with calm, warm, slightly enigmatic composure.'
    ];
    if (pinnedNotes && pinnedNotes.trim()) sysParts.push('Pinned notes:\n' + pinnedNotes.trim());
    if (Array.isArray(factsList) && factsList.length) {
      sysParts.push('Remembered facts:\n' + factsList.map(f => '- ' + (typeof f === 'string' ? f : f?.text || '')).filter(Boolean).join('\n'));
    }
    const systemText = sysParts.join('\n\n');

    const lines = [];
    const mem = Array.isArray(memoryList) ? memoryList : [];
    for (let i = 0; i < mem.length - 1; i++) {
      const u = mem[i];
      const a = mem[i + 1];
      if (u && a && u.role === 'user' && a.role !== 'user' && u.text && a.text) {
        lines.push(JSON.stringify({
          messages: [
            { role: 'system', content: systemText },
            { role: 'user', content: String(u.text).trim() },
            { role: 'assistant', content: String(a.text).trim() }
          ]
        }));
        i++; // advance pair
      }
    }
    return lines.join('\n') + (lines.length ? '\n' : '');
  }

  function downloadLoraJsonl(memoryList, factsList, persona, pinnedNotes) {
    const jsonl = buildLoraJsonl(memoryList, factsList, persona, pinnedNotes);
    if (!jsonl.trim()) return { ok: false, count: 0 };
    const blob = new Blob([jsonl], { type: 'application/x-ndjson;charset=utf-8' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `makima-san-lora-${new Date().toISOString().slice(0, 10)}.jsonl`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1500);
    return { ok: true, count: jsonl.trim().split('\n').length };
  }

  window.MakimaSmartMemory = {
    retrieveRelevant,
    buildLoraJsonl,
    downloadLoraJsonl
  };
})();
