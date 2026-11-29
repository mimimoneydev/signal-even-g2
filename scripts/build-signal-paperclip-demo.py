#!/usr/bin/env python3
"""Build a Full HD narrated demo from real simulator frames and a male voiceover."""

from __future__ import annotations

import os
import subprocess
import wave
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont
import imageio_ffmpeg

ROOT = Path(__file__).resolve().parents[1]
FRAMES = ROOT / "docs" / "futures-frames"
OLD_FRAMES = ROOT / "docs" / "demo-frames"
OUT_DIR = ROOT / "docs" / "futures-video"
TMP = OUT_DIR / "_tmp_paperclip_demo"
OUT = OUT_DIR / "signal-paperclip-workspace-g2-demo.mp4"
TRANSCRIPT = OUT_DIR / "signal-paperclip-workspace-transcript.txt"
FFMPEG = imageio_ffmpeg.get_ffmpeg_exe()

W, H = 1920, 1080
BG = "#07100C"
PANEL = "#0E1B14"
GREEN = "#9FE870"
GREEN2 = "#5DC98A"
WHITE = "#E9F4EC"
MUTED = "#9BB0A1"
LINE = "#234A33"
AMBER = "#F2C14E"

FONT_TITLE = "/System/Library/Fonts/PingFang.ttc"
FONT_MONO = "/System/Library/Fonts/Menlo.ttc"


SEGMENTS = [
    ("title", None, "Signal", [
        "AI-assisted paper trading and work briefings",
        "on Even Realities G2 glasses",
        "",
        "Track 03 · Exchanges & Stocks",
        "Track 04 · AI Assistants & Work",
    ], "Signal is an AI-assisted paper trading and work assistant for Even Realities G2 glasses. It brings Binance market data, OpenRouter interpretation, Telegram messages and Google Workspace context into one glanceable, reversible experience."),
    ("frame", OLD_FRAMES / "00-pairing.png", "Pair once", [
        "Six-digit Telegram bot code",
        "Four-character device suffix",
        "Per-device token in SQLite",
        "No account or wallet",
    ], "This is the Even Hub simulator running the current Signal plugin. Pairing uses a six-digit Telegram bot code and a four-character device suffix. Each pair of glasses gets its own token and SQLite state."),
    ("frame", FRAMES / "00-session.png", "Paper exchange session", [
        "Live Binance 24-hour prices",
        "Seeded paper positions, value and PnL",
        "Read-only public REST",
        "No exchange key or custody",
    ], "The session screen shows seeded paper positions with live Binance prices, value and PnL. No account, API key or wallet is used. Binance public REST is read-only, so the exchange side cannot place a real order."),
    ("frame", FRAMES / "01-backtest.png", "Deterministic backtest", [
        "96 public 15-minute candles",
        "SMA7 / SMA25 crossover",
        "Trades, win rate, return, drawdown",
        "Computed on the server",
    ], "A tap fetches ninety-six public fifteen-minute candles and computes an SMA seven and twenty-five crossover backtest. Trade count, win rate, simulated return, drawdown and the last signal are all computed on the server."),
    ("frame", FRAMES / "02-ai-options.png", "AI reading, honest fallback", [
        "OpenRouter reads computed metrics only",
        "Strict JSON · exactly three options",
        "A paper buy · B wait · C reduce",
        "Without a key: explicit RULES badge",
    ], "The same numbers go to OpenRouter. The model must return strict JSON: one short reading and exactly three options. Without a key, the app shows an explicit RULES badge instead. The model never invents prices or returns."),
    ("frame", FRAMES / "03-paper-order.png", "One tap to send", [
        "Option A places a paper buy",
        "Ledger updates immediately",
        "Telegram receipt is sent",
        "Undo window starts now",
    ], "Option A places a paper buy. The order updates the paper ledger and sends a receipt to Telegram. For three seconds, a tap can cancel the order, restore the previous position and send a cancellation message."),
    ("frame", FRAMES / "04-paper-undone.png", "Three-second undo", [
        "PAPER CANCELLED on G2",
        "Position restored in SQLite",
        "Telegram receives cancellation",
        "No real trade — ever",
    ], "The undo tap cancels that paper order. The previous position is restored and Telegram receives the cancellation. This is the safety story of the exchange track: a fast action, but a reversible one."),
    ("frame", FRAMES / "06-voice-command.png", "Voice-driven work", [
        "Long press and speak",
        "“backtest ETH and give me options”",
        "Transcript interpreted into a symbol",
        "Fresh backtest and options",
    ], "Voice commands use the same pipeline. Long press and say, backtest ETH and give me options, and the backtest and options refresh on the glasses."),
    ("frame", FRAMES / "05-alert-digest.png", "Digest and channels", [
        "Long press opens the digest",
        "Alerts and latest channels",
        "Telegram remains the nervous system",
        "Every action is attributable",
    ], "A long press opens the digest of channels and armed alerts. Telegram remains the nervous system of the project: pairing, option summaries, alerts, receipts, cancellations and the original message triage all travel through it."),
    ("architecture", None, "Paperclip + Google Workspace", [
        "Briefing Analyst agent",
        "Calendar · Gmail · Drive, read-only OAuth",
        "Signal MCP: session, backtest, interpret, order, undo, alert, notify",
        "Artifact + Telegram note, fully auditable",
    ], "Behind the glasses, Paperclip is the agent operating system. A Briefing Analyst combines Calendar, Gmail and Drive context with Signal tools, then writes an artifact and sends a Telegram note through OAuth consent. No Google credentials are stored in the project."),
    ("urls", None, "Live deployment", [
        "signal.mimi.money — G2 backend, webhook and MCP",
        "g2.mimi.money — project website, tracks and testing steps",
        "paperclip.mimi.money — agent OS orchestration",
        "Paper only · NOT ADVICE",
    ], "All of this runs on the VPS over HTTPS. Paperclip uses an authenticated MCP bridge. Visit signal dot mimi dot money for the live backend and Telegram service. Visit g2 dot mimi dot money for the website with features, tracks and testing steps. Visit paperclip dot mimi dot money for the agent OS orchestrating Binance paper trading, Google Workspace and every message on the glasses or Telegram. Thank you."),
]


def font(size: int, mono: bool = False):
    return ImageFont.truetype(FONT_MONO if mono else FONT_TITLE, size)


def base_frame(title: str, subtitle: str | None = None) -> tuple[Image.Image, ImageDraw.ImageDraw]:
    img = Image.new("RGB", (W, H), BG)
    d = ImageDraw.Draw(img)
    d.rectangle((0, 0, W, 7), fill=GREEN)
    d.text((80, 52), "SIGNAL  ·  EVEN G2  ·  TRACK 03 + TRACK 04", font=font(24, True), fill=GREEN2)
    d.text((80, 108), title, font=font(62), fill=WHITE)
    if subtitle:
        d.text((82, 184), subtitle, font=font(30), fill=MUTED)
    d.line((80, 210, W - 80, 210), fill=LINE, width=2)
    d.text((80, H - 62), "SIMULATOR CAPTURE  ·  REAL G2 TEXT CONTAINER", font=font(22, True), fill=MUTED)
    return img, d


def wrap(draw, text: str, fnt, max_width: int) -> list[str]:
    words = text.split()
    lines: list[str] = []
    current = ""
    for word in words:
        trial = f"{current} {word}".strip()
        if draw.textbbox((0, 0), trial, font=fnt)[2] <= max_width:
            current = trial
        else:
            if current:
                lines.append(current)
            current = word
    if current:
        lines.append(current)
    return lines


def draw_panel(d: ImageDraw.ImageDraw, x: int, y: int, w: int, lines: list[str]):
    d.rounded_rectangle((x, y, x + w, y + 430), radius=24, fill=PANEL, outline=LINE, width=2)
    yy = y + 34
    for line in lines:
        if not line:
            yy += 24
            continue
        wrapped = wrap(d, line, font(30), w - 64)
        for part in wrapped:
            d.text((x + 32, yy), "• " + part, font=font(30), fill=WHITE)
            yy += 48
        yy += 14


def make_frame(kind: str, source: Path | None, title: str, lines: list[str], idx: int) -> Path:
    subtitle = "Current project · simulator walkthrough" if kind == "frame" else None
    img, d = base_frame(title, subtitle)
    if kind == "frame" and source:
        with Image.open(source) as raw:
            raw = raw.convert("RGBA")
            max_w, max_h = 1080, 540
            scale = min(max_w / raw.width, max_h / raw.height)
            size = (int(raw.width * scale), int(raw.height * scale))
            raw = raw.resize(size, Image.Resampling.LANCZOS)
            x, y = 80, 310
            d.rounded_rectangle((x - 18, y - 18, x + size[0] + 18, y + size[1] + 18), radius=18, fill="#06120C", outline=GREEN, width=2)
            canvas = Image.new("RGBA", size, (6, 18, 12, 255))
            canvas.alpha_composite(raw)
            img.paste(canvas.convert("RGB"), (x, y))
            d.text((x, y + size[1] + 34), "Even G2 · 576×288 monochrome text container", font=font(24, True), fill=MUTED)
        draw_panel(d, 1240, 286, 600, lines)
    elif kind == "architecture":
        boxes = [
            (80, 300, 500, "GOOGLE WORKSPACE", "Calendar · Gmail · Drive\nOAuth consent"),
            (710, 300, 500, "PAPERCLIP", "Briefing Analyst\nRoutines · budgets · audit"),
            (1340, 300, 500, "SIGNAL MCP", "7 paper-only tools\nAuthenticated bridge"),
        ]
        for x, y, w, heading, body in boxes:
            d.rounded_rectangle((x, y, x + w, y + 260), radius=22, fill=PANEL, outline=LINE, width=2)
            d.text((x + 26, y + 28), heading, font=font(26, True), fill=GREEN)
            for j, line in enumerate(body.split("\n")):
                d.text((x + 26, y + 88 + j * 48), line, font=font(30), fill=WHITE)
        d.text((100, 640), "Artifact + Telegram note · Every action auditable", font=font(38), fill=AMBER)
        d.text((100, 710), "No Google credential in repo · Paper only", font=font(30), fill=MUTED)
    elif kind == "urls":
        for j, line in enumerate(lines):
            color = GREEN if j < 3 else AMBER
            d.text((100, 300 + j * 92), line, font=font(38), fill=color)
        d.text((100, 740), "signal.mimi.money   ·   g2.mimi.money   ·   paperclip.mimi.money", font=font(34, True), fill=WHITE)
    else:
        for j, line in enumerate(lines):
            d.text((120, 330 + j * 92), line, font=font(42), fill=GREEN if j < 2 else WHITE)
    path = TMP / f"frame_{idx:02d}.png"
    img.save(path, "PNG", optimize=True)
    return path


def main():
    OUT_DIR.mkdir(parents=True, exist_ok=True)
    TMP.mkdir(parents=True, exist_ok=True)

    transcript_lines = [
        "# Signal + Paperclip + Google Workspace demo narration",
        "",
        "Label: Signal Paperclip Workspace G2 Demo",
        "",
        "This is a narrator transcript of the video. The visuals are real Even Hub simulator frames.",
        "",
    ]

    audio_files = []
    image_files = []
    durations = []

    for i, (kind, source, title, lines, narration) in enumerate(SEGMENTS, 1):
        aiff = TMP / f"audio_{i:02d}.aiff"
        wav = TMP / f"audio_{i:02d}.wav"
        subprocess.run(["say", "-v", "Daniel", "-r", "182", "-o", str(aiff), narration], check=True)
        subprocess.run([FFMPEG, "-y", "-loglevel", "error", "-i", str(aiff), "-ar", "44100", "-ac", "1", str(wav)], check=True)
        with wave.open(str(wav), "rb") as w:
            duration = w.getnframes() / w.getframerate()
        audio_files.append(wav)
        durations.append(duration + 0.4)
        image_files.append(make_frame(kind, source, title, lines, i))
        transcript_lines.append(f"{i:02d}. {narration}")
        transcript_lines.append("")

    transcript_lines.append("URLs: signal.mimi.money · g2.mimi.money · paperclip.mimi.money")
    TRANSCRIPT.write_text("\n".join(transcript_lines), encoding="utf-8")

    concat_list = TMP / "frames.txt"
    concat_list.write_text(
        "".join(f"file '{p}'\nduration {d:.3f}\n" for p, d in zip(image_files, durations))
        + f"file '{image_files[-1]}'\n",
        encoding="utf-8",
    )

    with wave.open(str(audio_files[0]), "rb") as template:
        params = template.getparams()
    with wave.open(str(TMP / "narration.wav"), "wb") as out:
        out.setparams(params)
        for i, wav in enumerate(audio_files):
            with wave.open(str(wav), "rb") as part:
                out.writeframes(part.readframes(part.getnframes()))
            if i < len(audio_files) - 1:
                out.writeframes(b"\x00\x00" * int(0.4 * params.framerate))

    subprocess.run([
        FFMPEG, "-y", "-loglevel", "error",
        "-f", "concat", "-safe", "0", "-i", str(concat_list),
        "-i", str(TMP / "narration.wav"),
        "-c:v", "libx264", "-preset", "medium", "-crf", "18", "-pix_fmt", "yuv420p",
        "-c:a", "aac", "-b:a", "192k", "-af", "loudnorm=I=-16:TP=-1.5:LRA=11",
        "-movflags", "+faststart", "-shortest", str(OUT),
    ], check=True)

    print(f"video: {OUT}")
    print(f"transcript: {TRANSCRIPT}")
    print(f"duration: {sum(durations):.1f}s")


if __name__ == "__main__":
    main()
