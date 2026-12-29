#!/usr/bin/env python3
"""预生成固定题目的语音文件，输出 audio/<id>.mp3|wav 与 audio/manifest.json。

优先用在线 edge-tts（音质好）；失败时用本地 Piper 兜底（需设置 PIPER_MODEL）。
断点续跑：已存在的文件跳过，--force 重做。

用法：
    python prewarm.py --texts texts.json --out audio --voice zh-CN-XiaoxiaoNeural
"""
from __future__ import annotations

import argparse
import datetime as dt
import json
import os
import wave
from pathlib import Path

import server as tts

# 批量生成不必抢时间，给在线合成更宽的窗口（单句实测 2–4 秒，偶发 >5 秒）
os.environ.setdefault("TTS_EDGE_TIMEOUT", "15")


def wav_duration_ms(path: Path) -> int | None:
    try:
        with wave.open(str(path), "rb") as w:
            return int(1000 * w.getnframes() / w.getframerate())
    except Exception:  # noqa: BLE001
        return None


def main() -> None:
    parser = argparse.ArgumentParser(description="预生成题目语音")
    parser.add_argument("--texts", default="texts.json", help="题目 JSON：[{id, text}]")
    parser.add_argument("--out", default="audio", help="输出目录")
    parser.add_argument("--voice", default=tts.DEFAULT_VOICE)
    parser.add_argument("--engine", choices=["auto", "edge", "piper"], default="auto")
    parser.add_argument("--force", action="store_true")
    args = parser.parse_args()

    base = Path(__file__).resolve().parent
    texts_path = (base / args.texts).resolve() if not Path(args.texts).is_absolute() else Path(args.texts)
    out_dir = (base / args.out).resolve() if not Path(args.out).is_absolute() else Path(args.out)
    out_dir.mkdir(parents=True, exist_ok=True)

    items = json.loads(texts_path.read_text(encoding="utf-8"))
    manifest = {
        "voice": args.voice,
        "generatedAt": dt.datetime.now().astimezone().isoformat(timespec="seconds"),
        "items": [],
    }
    manifest_path = out_dir / "manifest.json"
    ok = skip = fail = 0
    for item in items:
        item_id = str(item["id"])
        text = tts.normalize_text(item["text"])
        edge_path = out_dir / f"{item_id}.mp3"
        wav_path = out_dir / f"{item_id}.wav"
        path = None
        source = None
        generated = False
        if not args.force:
            if edge_path.is_file():
                path, source = edge_path, "edge"
            elif wav_path.is_file():
                path, source = wav_path, "piper"
        if path is None:
            if args.engine in ("auto", "edge"):
                last_error = None
                for attempt in (1, 2):
                    tmp = edge_path.with_suffix(".mp3.part")
                    try:
                        tts.synth_edge(text, args.voice, tmp)
                        tmp.replace(edge_path)
                        path, source = edge_path, "edge"
                        generated = True
                        break
                    except Exception as exc:  # noqa: BLE001
                        last_error = f"{type(exc).__name__}: {exc}"
                        tmp.unlink(missing_ok=True)
                        if attempt == 1:
                            print(f"[edge] {item_id} 第 1 次失败，重试：{last_error}"[:200])
                if path is None:
                    print(f"[edge] {item_id} 失败：{last_error}"[:200])
            if path is None and args.engine in ("auto", "piper"):
                tmp = wav_path.with_suffix(".wav.part")
                try:
                    tts.synth_piper(text, tmp)
                    tmp.replace(wav_path)
                    path, source = wav_path, "piper"
                    generated = True
                except Exception as exc:  # noqa: BLE001
                    tmp.unlink(missing_ok=True)
                    print(f"[piper] {item_id} 失败：{type(exc).__name__}: {exc}"[:200])
        if path is None:
            fail += 1
            print(f"[fail] {item_id} 无可用合成")
            continue
        entry = {
            "id": item_id,
            "text": text,
            "file": path.name,
            "source": source,
            "bytes": path.stat().st_size,
            "duration_ms": wav_duration_ms(path) if source == "piper" else None,
        }
        manifest["items"].append(entry)
        manifest_path.write_text(json.dumps(manifest, ensure_ascii=False, indent=2), encoding="utf-8")
        if generated:
            ok += 1
        else:
            skip += 1
        print(f"[{source}] {item_id} -> {path.name} ({entry['bytes']} B)", flush=True)

    print(f"完成：生成 {ok}，复用 {skip}，失败 {fail}；清单 {manifest_path}", flush=True)


if __name__ == "__main__":
    main()
