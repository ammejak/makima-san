"""beras-tts — Bahasa Melayu Text Normalizer & Grapheme-to-Phoneme (G2P) Engine.

Exact Python counterpart to beras-tts/g2p_ms.js so training (PyTorch) and
browser inference (JS/WASM) share the exact same 40-symbol phoneme vocabulary.
"""
import re
import unicodedata

VOCAB = [
    "<pad>", "<bos>", "<eos>", "_", "/", "?",
    "a", "e", "ə", "i", "o", "u", "ai", "au", "oi",
    "p", "b", "t", "d", "k", "g", "ʔ",
    "tʃ", "dʒ",
    "f", "v", "s", "z", "ʃ", "x", "ɣ", "h",
    "m", "n", "ɲ", "ŋ",
    "l", "r", "w", "j",
]
PHONEME_TO_ID = {p: i for i, p in enumerate(VOCAB)}
ID_TO_PHONEME = {i: p for i, p in enumerate(VOCAB)}

ABBREV = {
    "dr": "doktor", "en": "encik", "pn": "puan", "cik": "cik",
    "yb": "yang berhormat", "yg": "yang", "dgn": "dengan", "utk": "untuk",
    "dlm": "dalam", "pd": "pada", "kpd": "kepada", "drpd": "daripada",
    "sbb": "sebab", "org": "orang", "tak": "tak", "tk": "tak", "x": "tak",
    "bkn": "bukan", "skrg": "sekarang", "cth": "contoh",
    "dll": "dan lain-lain", "dsb": "dan sebagainya", "sgt": "sangat",
    "lg": "lagi", "kl": "kuala lumpur", "jb": "johor bahru", "my": "malaysia",
}

E_TALING_WORDS = {
    "ekor", "elok", "enak", "esok", "eja", "ejek", "edar", "efek", "eh", "ehsan",
    "ekonomi", "ekspres", "ekstra", "elektrik", "elektronik", "elemen", "emosi", "energi",
    "enjin", "era", "etnik", "euro", "bebek", "beza", "bela", "belok", "bengkel",
    "bento", "beres", "besok", "beta", "cek", "cekap", "cerek", "cetak", "cewek",
    "dekan", "dekor", "demo", "dendeng", "desa", "desember", "detail", "dewa", "dewan",
    "fesyen", "filem", "fobia", "gelek", "geng", "gesek", "golek", "goreng",
    "hebat", "heboh", "helikopter", "helo", "heran", "hero", "hotel",
    "idea", "imej", "internet", "jaket", "jendela", "jeneral", "jet", "joket",
    "kafe", "kamera", "kare", "kaset", "keju", "kek", "kelab", "kemeja", "kemera",
    "khemah", "kolej", "komedi", "komen", "komputer", "konsert", "konsep", "konteks",
    "kopi", "korek", "kredit", "krem", "kereta", "leher", "leka", "lelong", "lenyek",
    "lesen", "lesung", "letih", "level", "meja", "mekanik", "mekap", "melodi", "memang",
    "memo", "memori", "menu", "merah", "mesej", "mesin", "meter", "metro", "mewah",
    "mode", "model", "moden", "momen", "monyet", "molek", "moto", "nenek", "negeri",
    "net", "normal", "novel", "objek", "oktober", "oleh", "operasi", "oren", "orkestra",
    "pakej", "panel", "patek", "pek", "peka", "pekan", "pelik", "pen", "pena", "pendek",
    "penting", "perak", "perang", "pesta", "peta", "petak", "petang", "planet", "poet",
    "poket", "polisi", "projek", "proses", "protes", "rehat", "rekod", "rela", "renang",
    "rentak", "resep", "resipi", "restoran", "rokok", "roket", "romen", "sate", "sehat",
    "seksyen", "selera", "selebriti", "semek", "sen", "seni", "sepa", "sepak", "september",
    "seret", "seri", "serius", "seronok", "set", "sistem", "skema", "sketsa", "snek",
    "sosej", "spesial", "stesen", "stres", "teh", "teka", "teknik", "teknologi", "teks",
    "teksi", "telefon", "telegram", "televisyen", "tema", "tembak", "tempe", "tempoh",
    "tenis", "tentera", "teori", "teras", "teres", "terima", "tiket", "tisu", "toilet",
    "tokek", "topeng", "tren", "video", "web", "wek", "yeh", "zero", "zon",
}

ONES = ["", "satu", "dua", "tiga", "empat", "lima", "enam", "tujuh", "lapan", "sembilan"]


def int_to_malay(n: int) -> str:
    n = abs(int(n))
    if n == 0:
        return "kosong"
    if n < 10:
        return ONES[n]
    if n == 10:
        return "sepuluh"
    if n == 11:
        return "sebelas"
    if n < 20:
        return f"{ONES[n - 10]} belas"
    if n < 100:
        t, r = divmod(n, 10)
        return f"{ONES[t]} puluh {ONES[r]}" if r else f"{ONES[t]} puluh"
    if n < 1000:
        h, r = divmod(n, 100)
        head = "seratus" if h == 1 else f"{ONES[h]} ratus"
        return f"{head} {int_to_malay(r)}" if r else head
    if n < 1_000_000:
        th, r = divmod(n, 1000)
        head = "seribu" if th == 1 else f"{int_to_malay(th)} ribu"
        return f"{head} {int_to_malay(r)}" if r else head
    if n < 1_000_000_000:
        m, r = divmod(n, 1_000_000)
        head = f"{int_to_malay(m)} juta"
        return f"{head} {int_to_malay(r)}" if r else head
    return " ".join(ONES[int(d)] or "kosong" for d in str(n))


def expand_number(num_str: str) -> str:
    if "." in num_str:
        whole, frac = num_str.split(".", 1)
        frac_words = " ".join("kosong" if d == "0" else ONES[int(d)] for d in frac)
        return f"{int_to_malay(int(whole))} perpuluhan {frac_words}"
    return int_to_malay(int(num_str))


def normalize_text(text: str) -> str:
    s = unicodedata.normalize("NFC", str(text or "")).strip()
    if not s:
        return ""

    def _rm(m):
        whole = int(m.group(1).replace(",", ""))
        sen = m.group(2)
        w = int_to_malay(whole)
        if sen and int(sen) > 0:
            sen_val = int(sen + "0" if len(sen) == 1 else sen)
            return f"{w} ringgit {int_to_malay(sen_val)} sen"
        return f"{w} ringgit"

    s = re.sub(r"\bRM\s*(\d+(?:,\d{3})*)(?:\.(\d{1,2}))?\b", _rm, s, flags=re.I)
    s = re.sub(r"(\d+(?:\.\d+)?)\s*%", lambda m: f"{expand_number(m.group(1))} peratus", s)
    s = re.sub(r"\b\d+(?:,\d{3})*(?:\.\d+)?\b", lambda m: expand_number(m.group(0).replace(",", "")), s)
    s = re.sub(
        r"\b([A-Za-z]+)\.?(?=\s|$|[,;!?])",
        lambda m: ABBREV.get(m.group(1).lower(), m.group(0)),
        s,
    )
    s = re.sub(r"([A-Za-zÀ-ÿ])-([A-Za-zÀ-ÿ])", r"\1 \2", s)
    return re.sub(r"\s+", " ", s).strip()


def _classify_e(word: str, idx: int) -> str:
    if word[idx] in ("é", "è"):
        return "e"
    plain = word.replace("é", "e").replace("è", "e")
    if idx == 1 and re.match(r"^(me|be|pe|te|se|ke)[a-z]{3,}", plain) and plain not in E_TALING_WORDS:
        return "ə"
    if plain in E_TALING_WORDS:
        return "e"
    if idx == len(plain) - 1:
        return "e"
    if idx == len(plain) - 2 and plain[-1] in "kntg" and len(plain) <= 5:
        return "e"
    return "ə"


def word_to_phonemes(raw_word: str) -> list[str]:
    w = re.sub(r"[^a-zà-ÿ']", "", raw_word.lower())
    if not w:
        return []
    out = []
    i = 0
    while i < len(w):
        ch = w[i]
        nxt = w[i + 1] if i + 1 < len(w) else ""
        pair = ch + nxt

        if pair == "ng":
            out.append("ŋ"); i += 2; continue
        if pair == "ny":
            out.append("ɲ"); i += 2; continue
        if pair == "sy":
            out.append("ʃ"); i += 2; continue
        if pair == "kh":
            out.append("x"); i += 2; continue
        if pair == "gh":
            out.append("ɣ"); i += 2; continue

        if pair in ("ai", "au", "oi") and (i + 2 >= len(w) or w[i + 2] not in "aeiouéè"):
            out.append(pair); i += 2; continue

        if ch in ("e", "é", "è"):
            out.append(_classify_e(w, i))
        elif ch == "c":
            out.append("tʃ")
        elif ch == "j":
            out.append("dʒ")
        elif ch == "y":
            out.append("j")
        elif ch == "q":
            out.append("k")
        elif ch == "x":
            out.extend(["k", "s"])
        elif ch == "k":
            is_final = i == len(w) - 1
            before_cons = bool(nxt) and nxt not in "aeiouéè"
            out.append("ʔ" if (is_final or before_cons) else "k")
        elif ch == "'":
            out.append("ʔ")
        elif ch in PHONEME_TO_ID:
            out.append(ch)
        i += 1
    return out


def text_to_phonemes(text: str) -> list[str]:
    norm = normalize_text(text)
    if not norm:
        return []
    tokens = re.findall(r"[A-Za-zÀ-ÿ']+|[.,!?;:\n]+", norm)
    seq = []
    for tok in tokens:
        if re.match(r"^[.,!?;:\n]+$", tok):
            if "?" in tok:
                seq.append("?")
            if any(c in tok for c in ".!?\n"):
                seq.append("_")
            else:
                seq.append("/")
        else:
            if seq and seq[-1] not in ("_", "/", "?"):
                seq.append("/")
            seq.extend(word_to_phonemes(tok))
    return seq


def encode(text: str) -> tuple[str, list[str], list[int]]:
    phonemes = text_to_phonemes(text)
    ids = [PHONEME_TO_ID["<bos>"]] + [PHONEME_TO_ID[p] for p in phonemes if p in PHONEME_TO_ID] + [PHONEME_TO_ID["<eos>"]]
    return normalize_text(text), phonemes, ids


if __name__ == "__main__":
    samples = [
        "Selamat pagi! Harga nasi lemak ini RM 12.50 sahaja.",
        "Saya suka menyanyi dengan kawan-kawan di KL.",
        "Adakah awak sudah makan? Tidak mengapa, kita rehat dulu.",
    ]
    for s in samples:
        norm, ph, ids = encode(s)
        print("IN :", s)
        print("NRM:", norm)
        print("IPA:", " ".join(ph))
        print("LEN:", len(ids), "\n")
