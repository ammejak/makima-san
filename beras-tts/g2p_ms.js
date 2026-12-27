/* beras-tts — Bahasa Melayu Text Normalizer & Grapheme-to-Phoneme (G2P) Engine
 * Zero-dependency (~10 KB) Malay frontend for ultra-tiny neural TTS (kome-tts architecture).
 * Works in Browser (ESM / window.BerasG2P) and Node.js.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.BerasG2P = factory();
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  // Compact 40-symbol Malay phoneme vocabulary (matches beras-tts/g2p_ms.py)
  const VOCAB = [
    '<pad>', '<bos>', '<eos>', '_', '/', '?',
    // Vowels & diphthongs
    'a', 'e', 'ə', 'i', 'o', 'u', 'ai', 'au', 'oi',
    // Stops & glottal
    'p', 'b', 't', 'd', 'k', 'g', 'ʔ',
    // Affricates
    'tʃ', 'dʒ',
    // Fricatives
    'f', 'v', 's', 'z', 'ʃ', 'x', 'ɣ', 'h',
    // Nasals
    'm', 'n', 'ɲ', 'ŋ',
    // Liquids & glides
    'l', 'r', 'w', 'j'
  ];
  const PHONEME_TO_ID = Object.fromEntries(VOCAB.map((p, i) => [p, i]));

  // Common Bahasa Melayu abbreviations & casual chat shorthands
  const ABBREV = {
    'dr': 'doktor',
    'en': 'encik',
    'pn': 'puan',
    'cik': 'cik',
    'yb': 'yang berhormat',
    'yg': 'yang',
    'dgn': 'dengan',
    'utk': 'untuk',
    'dlm': 'dalam',
    'pd': 'pada',
    'kpd': 'kepada',
    'drpd': 'daripada',
    'sbb': 'sebab',
    'org': 'orang',
    'tak': 'tak',
    'tk': 'tak',
    'x': 'tak',
    'bkn': 'bukan',
    'skrg': 'sekarang',
    'cth': 'contoh',
    'dll': 'dan lain-lain',
    'dsb': 'dan sebagainya',
    'sgt': 'sangat',
    'lg': 'lagi',
    'kl': 'kuala lumpur',
    'jb': 'johor bahru',
    'my': 'malaysia'
  };

  // High-frequency words containing /e/ (e-taling) rather than schwa /ə/ (e-pepet).
  // Maps word -> syllable/character indices where 'e' is pronounced /e/ (e-taling),
  // or true if all 'e' in the word are /e/.
  const E_TALING_WORDS = new Set([
    'ekor', 'elok', 'enak', 'esok', 'eja', 'ejek', 'edar', 'efek', 'eh', 'ehsan',
    'ekonomi', 'ekspres', 'ekstra', 'elektrik', 'elektronik', 'elemen', 'emosi', 'energi',
    'enjin', 'era', 'etnik', 'euro',
    'bebek', 'beza', 'bela', 'belok', 'bengkel', 'bento', 'beres', 'besok', 'beta',
    'cek', 'cekap', 'cerek', 'cetak', 'cewek',
    'dekan', 'dekor', 'demo', 'dendeng', 'desa', 'desember', 'detail', 'dewa', 'dewan',
    'fesyen', 'filem', 'fobia',
    'gelek', 'geng', 'gesek', 'golek', 'goreng',
    'hebat', 'heboh', 'helikopter', 'helo', 'heran', 'hero', 'hotel',
    'idea', 'imej', 'internet',
    'jaket', 'jendela', 'jeneral', 'jet', 'joket',
    'kafe', 'kamera', 'kare', 'kaset', 'keju', 'kek', 'kelab', 'kemeja', 'kemera',
    'khemah', 'kolej', 'komedi', 'komen', 'komputer', 'konsert', 'konsep', 'konteks',
    'kopi', 'korek', 'kredit', 'krem', 'kereta',
    'leher', 'leka', 'lelong', 'lenyek', 'lesen', 'lesung', 'letih', 'level',
    'meja', 'mekanik', 'mekap', 'melodi', 'memang', 'memo', 'memori', 'menu', 'merah',
    'mesej', 'mesin', 'meter', 'metro', 'mewah', 'mode', 'model', 'moden', 'momen',
    'monyet', 'molek', 'moto',
    'nenek', 'negeri', 'net', 'normal', 'novel',
    'objek', 'oktober', 'oleh', 'operasi', 'oren', 'orkestra',
    'pakej', 'panel', 'patek', 'pek', 'peka', 'pekan', 'pelik', 'pen', 'pena',
    'pendek', 'penting', 'perak', 'perang', 'pesta', 'peta', 'petak', 'petang',
    'planet', 'poet', 'poket', 'polisi', 'projek', 'proses', 'protes',
    'rehat', 'rekod', 'rela', 'renang', 'rentak', 'resep', 'resipi', 'restoran',
    'rokok', 'roket', 'romen',
    'sate', 'sehat', 'seksyen', 'selera', 'selebriti', 'semek', 'sen', 'seni',
    'sepa', 'sepak', 'september', 'seret', 'seri', 'serius', 'seronok', 'set',
    'sistem', 'skema', 'sketsa', 'snek', 'sosej', 'spesial', 'stesen', 'stres',
    'teh', 'teka', 'teknik', 'teknologi', 'teks', 'teksi', 'telefon', 'telegram',
    'televisyen', 'tema', 'tembak', 'tempe', 'tempoh', 'tenis', 'tentera', 'teori',
    'teras', 'teres', 'terima', 'tiket', 'tisu', 'toilet', 'tokek', 'topeng', 'tren',
    'video', 'web', 'wek', 'yeh', 'zero', 'zon'
  ]);

  // Malay number words (0..999,999,999)
  const ONES = ['', 'satu', 'dua', 'tiga', 'empat', 'lima', 'enam', 'tujuh', 'lapan', 'sembilan'];

  function intToMalay(n) {
    n = Math.floor(Math.abs(Number(n)));
    if (!Number.isFinite(n)) return '';
    if (n === 0) return 'kosong';
    if (n < 10) return ONES[n];
    if (n === 10) return 'sepuluh';
    if (n === 11) return 'sebelas';
    if (n < 20) return `${ONES[n - 10]} belas`;
    if (n < 100) {
      const t = Math.floor(n / 10);
      const r = n % 10;
      return r ? `${ONES[t]} puluh ${ONES[r]}` : `${ONES[t]} puluh`;
    }
    if (n < 1000) {
      const h = Math.floor(n / 100);
      const r = n % 100;
      const head = h === 1 ? 'seratus' : `${ONES[h]} ratus`;
      return r ? `${head} ${intToMalay(r)}` : head;
    }
    if (n < 1000000) {
      const th = Math.floor(n / 1000);
      const r = n % 1000;
      const head = th === 1 ? 'seribu' : `${intToMalay(th)} ribu`;
      return r ? `${head} ${intToMalay(r)}` : head;
    }
    if (n < 1000000000) {
      const m = Math.floor(n / 1000000);
      const r = n % 1000000;
      const head = `${intToMalay(m)} juta`;
      return r ? `${head} ${intToMalay(r)}` : head;
    }
    return String(n).split('').map(d => ONES[Number(d)] || 'kosong').join(' ');
  }

  function normalizeText(input) {
    let s = String(input || '').normalize('NFC').trim();
    if (!s) return '';

    // Currency: RM 12.50 or RM100
    s = s.replace(/\bRM\s*(\d+(?:,\d{3})*)(?:\.(\d{1,2}))?\b/gi, (_, whole, sen) => {
      const w = intToMalay(Number(whole.replace(/,/g, '')));
      if (sen && Number(sen) > 0) {
        const senNum = Number(sen.length === 1 ? sen + '0' : sen);
        return `${w} ringgit ${intToMalay(senNum)} sen`;
      }
      return `${w} ringgit`;
    });

    // Percentage: 50%
    s = s.replace(/(\d+(?:\.\d+)?)\s*%/g, (_, num) => `${expandNumber(num)} peratus`);

    // Decimal & integer numbers
    s = s.replace(/\b\d+(?:,\d{3})*(?:\.\d+)?\b/g, (m) => expandNumber(m.replace(/,/g, '')));

    // Expand abbreviations (preserve punctuation)
    s = s.replace(/\b([A-Za-z]+)\.?(?=\s|$|[,;!?])/g, (full, word) => {
      const low = word.toLowerCase();
      return ABBREV[low] ? ABBREV[low] : full;
    });

    // Reduplication hyphen: "jalan-jalan" -> "jalan jalan"
    s = s.replace(/([A-Za-zÀ-ÿ])-([A-Za-zÀ-ÿ])/g, '$1 $2');
    return s.replace(/\s+/g, ' ').trim();
  }

  function expandNumber(numStr) {
    if (numStr.includes('.')) {
      const [whole, frac] = numStr.split('.');
      const fracWords = frac.split('').map(d => d === '0' ? 'kosong' : ONES[Number(d)]).join(' ');
      return `${intToMalay(Number(whole))} perpuluhan ${fracWords}`;
    }
    return intToMalay(Number(numStr));
  }

  function classifyE(word, idx) {
    // Explicit acute accent é -> /e/
    if (word[idx] === 'é' || word[idx] === 'è') return 'e';
    const plain = word.replace(/[éè]/g, 'e');
    // Standard Malay prefixes me-, be-, pe-, te-, se-, ke- almost always use schwa /ə/
    if (idx === 1 && /^(me|be|pe|te|se|ke)[a-z]{3,}/.test(plain) && !E_TALING_WORDS.has(plain)) {
      return 'ə';
    }
    if (E_TALING_WORDS.has(plain)) return 'e';
    // Final open -e or -ek/-eng/-et/-en in loanwords often /e/
    if (idx === plain.length - 1) return 'e';
    if (idx === plain.length - 2 && /[kntg]$/.test(plain) && plain.length <= 5) return 'e';
    // Default Bahasa Melayu 'e' is schwa /ə/ (e-pepet)
    return 'ə';
  }

  function wordToPhonemes(rawWord) {
    const w = rawWord.toLowerCase().replace(/[^a-zà-ÿ']/g, '');
    if (!w) return [];
    const out = [];
    let i = 0;

    while (i < w.length) {
      const ch = w[i];
      const next = w[i + 1] || '';
      const pair = ch + next;

      // Digraphs
      if (pair === 'ng') { out.push('ŋ'); i += 2; continue; }
      if (pair === 'ny') { out.push('ɲ'); i += 2; continue; }
      if (pair === 'sy') { out.push('ʃ'); i += 2; continue; }
      if (pair === 'kh') { out.push('x'); i += 2; continue; }
      if (pair === 'gh') { out.push('ɣ'); i += 2; continue; }

      // Diphthongs (when at end of word or before consonant)
      if ((pair === 'ai' || pair === 'au' || pair === 'oi') && (i + 2 >= w.length || !/[aeiouéè]/.test(w[i + 2]))) {
        out.push(pair);
        i += 2;
        continue;
      }

      // Single letters
      if (ch === 'e' || ch === 'é' || ch === 'è') {
        out.push(classifyE(w, i));
      } else if (ch === 'c') {
        out.push('tʃ');
      } else if (ch === 'j') {
        out.push('dʒ');
      } else if (ch === 'y') {
        out.push('j');
      } else if (ch === 'q') {
        out.push('k');
      } else if (ch === 'x') {
        out.push('k', 's');
      } else if (ch === 'k') {
        // Syllable-final / word-final 'k' in Bahasa Melayu is glottal stop /ʔ/
        const isFinal = i === w.length - 1;
        const beforeConsonant = next && !/[aeiouéè]/.test(next);
        out.push((isFinal || beforeConsonant) ? 'ʔ' : 'k');
      } else if (ch === "'") {
        out.push('ʔ');
      } else if (PHONEME_TO_ID[ch] !== undefined) {
        out.push(ch);
      }
      i++;
    }
    return out;
  }

  function textToPhonemes(text) {
    const norm = normalizeText(text);
    if (!norm) return [];
    const tokens = norm.match(/[A-Za-zÀ-ÿ']+|[.,!?;:\n]+/g) || [];
    const seq = [];

    for (let t = 0; t < tokens.length; t++) {
      const tok = tokens[t];
      if (/^[.,!?;:\n]+$/.test(tok)) {
        if (tok.includes('?')) seq.push('?');
        if (/[.!?\n]/.test(tok)) seq.push('_');
        else seq.push('/');
      } else {
        if (seq.length && !['_', '/', '?'].includes(seq[seq.length - 1])) {
          seq.push('/');
        }
        seq.push(...wordToPhonemes(tok));
      }
    }
    return seq;
  }

  function encode(text) {
    const phonemes = textToPhonemes(text);
    const ids = [PHONEME_TO_ID['<bos>']];
    for (const p of phonemes) {
      const id = PHONEME_TO_ID[p];
      if (id !== undefined) ids.push(id);
    }
    ids.push(PHONEME_TO_ID['<eos>']);
    return { normalized: normalizeText(text), phonemes, ids };
  }

  // Zero-training fallback mapper: Malay phonemes -> Japanese Katakana reading
  // Allows immediate offline synthesis through kome-tts's existing Japanese WASM model
  const KANA_CV = {
    '':   { a: 'ア', i: 'イ', u: 'ウ', e: 'エ', ə: 'ウ', o: 'オ', ai: 'アイ', au: 'アウ', oi: 'オイ' },
    'k':  { a: 'カ', i: 'キ', u: 'ク', e: 'ケ', ə: 'ク', o: 'コ', ai: 'カイ', au: 'カウ', oi: 'コイ' },
    'g':  { a: 'ガ', i: 'ギ', u: 'グ', e: 'ゲ', ə: 'グ', o: 'ゴ', ai: 'ガイ', au: 'ガウ', oi: 'ゴイ' },
    's':  { a: 'サ', i: 'シ', u: 'ス', e: 'セ', ə: 'ス', o: 'ソ', ai: 'サイ', au: 'サウ', oi: 'ソイ' },
    'ʃ':  { a: 'シャ', i: 'シ', u: 'シュ', e: 'シェ', ə: 'シュ', o: 'ショ', ai: 'シャイ', au: 'シャウ', oi: 'ショイ' },
    'z':  { a: 'ザ', i: 'ジ', u: 'ズ', e: 'ゼ', ə: 'ズ', o: 'ゾ', ai: 'ザイ', au: 'ザウ', oi: 'ゾイ' },
    't':  { a: 'タ', i: 'ティ', u: 'トゥ', e: 'テ', ə: 'トゥ', o: 'ト', ai: 'タイ', au: 'タウ', oi: 'トイ' },
    'd':  { a: 'ダ', i: 'ディ', u: 'ドゥ', e: 'デ', ə: 'ドゥ', o: 'ド', ai: 'ダイ', au: 'ダウ', oi: 'ドイ' },
    'tʃ': { a: 'チャ', i: 'チ', u: 'チュ', e: 'チェ', ə: 'チュ', o: 'チョ', ai: 'チャイ', au: 'チャウ', oi: 'チョイ' },
    'dʒ': { a: 'ジャ', i: 'ジ', u: 'ジュ', e: 'ジェ', ə: 'ジュ', o: 'ジョ', ai: 'ジャイ', au: 'ジャウ', oi: 'ジョイ' },
    'n':  { a: 'ナ', i: 'ニ', u: 'ヌ', e: 'ネ', ə: 'ヌ', o: 'ノ', ai: 'ナイ', au: 'ナウ', oi: 'ノイ' },
    'ɲ':  { a: 'ニャ', i: 'ニ', u: 'ニュ', e: 'ニェ', ə: 'ニュ', o: 'ニョ', ai: 'ニャイ', au: 'ニャウ', oi: 'ニョイ' },
    'ŋ':  { a: 'ンガ', i: 'ンギ', u: 'ング', e: 'ンゲ', ə: 'ング', o: 'ンゴ', ai: 'ンガイ', au: 'ンガウ', oi: 'ンゴイ' },
    'h':  { a: 'ハ', i: 'ヒ', u: 'フ', e: 'ヘ', ə: 'フ', o: 'ホ', ai: 'ハイ', au: 'ハウ', oi: 'ホイ' },
    'x':  { a: 'ハ', i: 'ヒ', u: 'フ', e: 'ヘ', ə: 'フ', o: 'ホ', ai: 'ハイ', au: 'ハウ', oi: 'ホイ' },
    'f':  { a: 'ファ', i: 'フィ', u: 'フ', e: 'フェ', ə: 'フ', o: 'フォ', ai: 'ファイ', au: 'ファウ', oi: 'フォイ' },
    'v':  { a: 'ヴァ', i: 'ヴィ', u: 'ヴ', e: 'ヴェ', ə: 'ヴ', o: 'ヴォ', ai: 'ヴァイ', au: 'ヴァウ', oi: 'ヴォイ' },
    'b':  { a: 'バ', i: 'ビ', u: 'ブ', e: 'ベ', ə: 'ブ', o: 'ボ', ai: 'バイ', au: 'バウ', oi: 'ボイ' },
    'p':  { a: 'パ', i: 'ピ', u: 'プ', e: 'ペ', ə: 'プ', o: 'ポ', ai: 'パイ', au: 'パウ', oi: 'ポイ' },
    'm':  { a: 'マ', i: 'ミ', u: 'ム', e: 'メ', ə: 'ム', o: 'モ', ai: 'マイ', au: 'マウ', oi: 'モイ' },
    'j':  { a: 'ヤ', i: 'イ', u: 'ユ', e: 'イェ', ə: 'ユ', o: 'ヨ', ai: 'ヤイ', au: 'ヤウ', oi: 'ヨイ' },
    'r':  { a: 'ラ', i: 'リ', u: 'ル', e: 'レ', ə: 'ル', o: 'ロ', ai: 'ライ', au: 'ラウ', oi: 'ロイ' },
    'l':  { a: 'ラ', i: 'リ', u: 'ル', e: 'レ', ə: 'ル', o: 'ロ', ai: 'ライ', au: 'ラウ', oi: 'ロイ' },
    'w':  { a: 'ワ', i: 'ウィ', u: 'ウ', e: 'ウェ', ə: 'ウ', o: 'ウォ', ai: 'ワイ', au: 'ワウ', oi: 'ウォイ' },
    'ɣ':  { a: 'ガ', i: 'ギ', u: 'グ', e: 'ゲ', ə: 'グ', o: 'ゴ', ai: 'ガイ', au: 'ガウ', oi: 'ゴイ' }
  };
  const VOWELS = new Set(['a', 'e', 'ə', 'i', 'o', 'u', 'ai', 'au', 'oi']);

  function toKomeKana(text) {
    const ph = textToPhonemes(text);
    let out = '';
    for (let i = 0; i < ph.length; i++) {
      const p = ph[i];
      if (p === '_') { out += '_'; continue; }
      if (p === '/') { out += '/'; continue; }
      if (p === '?') { continue; }
      if (p === 'ʔ') { out += 'ッ'; continue; }
      if (VOWELS.has(p)) {
        out += KANA_CV[''][p];
      } else {
        const next = ph[i + 1];
        if (next && VOWELS.has(next)) {
          out += (KANA_CV[p] && KANA_CV[p][next]) || KANA_CV[''][next];
          i++;
        } else if (p === 'n' || p === 'm' || p === 'ŋ') {
          out += 'ン';
        } else if (KANA_CV[p]) {
          out += KANA_CV[p].u;
        }
      }
    }
    return out;
  }

  return {
    VOCAB,
    PHONEME_TO_ID,
    intToMalay,
    normalizeText,
    wordToPhonemes,
    textToPhonemes,
    encode,
    toKomeKana
  };
});
