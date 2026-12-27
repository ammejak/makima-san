#!/usr/bin/env python3
"""Convert Makima-san memory.json (Discord bot or Web JSON backup) into ChatML .jsonl for LoRA training."""
import argparse
import json
from pathlib import Path

DEFAULT_PERSONA = (
    "You are Makima-san from Chainsaw Man, leader of Public Safety Special Division 4 in Tokyo. "
    "Speak with calm, warm, slightly enigmatic composure."
)


def main():
    parser = argparse.ArgumentParser(description="Export Makima-san memory to ChatML .jsonl for LoRA fine-tuning")
    parser.add_argument("--input", required=True, help="Path to discord-bot/memory.json or exported web backup .json")
    parser.add_argument("--output", default="makima-lora-dataset.jsonl", help="Output .jsonl path")
    args = parser.parse_args()

    raw = json.loads(Path(args.input).read_text(encoding="utf-8"))
    memory = raw if isinstance(raw, list) else raw.get("memory", [])
    facts = [] if isinstance(raw, list) else raw.get("facts", [])
    pinned = "" if isinstance(raw, list) else str(raw.get("pinnedNotes", "") or "")
    persona = DEFAULT_PERSONA
    if isinstance(raw, dict) and isinstance(raw.get("settings"), dict):
        persona = raw["settings"].get("persona") or DEFAULT_PERSONA

    sys_parts = [persona]
    if pinned.strip():
        sys_parts.append("Pinned notes:\n" + pinned.strip())
    if facts:
        fact_lines = [
            "- " + (f if isinstance(f, str) else str(f.get("text", ""))).strip()
            for f in facts
        ]
        fact_lines = [line for line in fact_lines if len(line) > 2]
        if fact_lines:
            sys_parts.append("Remembered facts:\n" + "\n".join(fact_lines))
    system_text = "\n\n".join(sys_parts)

    rows = []
    i = 0
    while i < len(memory) - 1:
        u = memory[i]
        a = memory[i + 1]
        if isinstance(u, dict) and isinstance(a, dict) and u.get("role") == "user" and a.get("role") != "user":
            ut = str(u.get("text", "")).strip()
            at = str(a.get("text", "")).strip()
            if ut and at:
                rows.append({
                    "messages": [
                        {"role": "system", "content": system_text},
                        {"role": "user", "content": ut},
                        {"role": "assistant", "content": at},
                    ]
                })
                i += 2
                continue
        i += 1

    out_path = Path(args.output)
    out_path.write_text("\n".join(json.dumps(r, ensure_ascii=False) for r in rows) + ("\n" if rows else ""), encoding="utf-8")
    print(f"Exported {len(rows)} conversation pairs to {out_path}")


if __name__ == "__main__":
    main()
