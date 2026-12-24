#!/usr/bin/env python3
"""Regenerate README screenshots from real isowho rendering.

Stages a demo resolved-cache (example.test URLs, fake hashes), captures
the TUI and a `doctor` run through a pseudo-TTY, renders ANSI frames
to SVG + PNG.

Requires: bun, rsvg-convert (for PNG).
Usage:    python3 scripts/screenshots.py
"""
import fcntl, os, pty, re, select, struct, subprocess, sys, tempfile, termios, time
from pathlib import Path
from xml.sax.saxutils import escape

REPO = Path(__file__).resolve().parent.parent
ASSETS = REPO / "docs" / "assets"
INK = "#16191F"
CREAM = "#FAEBC8"
ANSI_RE = re.compile(r"\x1b\[([0-9;?]*)([A-Za-z])")

def capture_pty(argv, env, cols=112, rows=34, settle=2.5, keys=b"", wait_for=b"ISOWHO"):
    """Run argv in a pty, return raw output text."""
    pid, fd = pty.fork()
    if pid == 0:  # child
        os.environ.update(env)
        os.execvpe(argv[0], argv, os.environ)
    fcntl.ioctl(fd, termios.TIOCSWINSZ, struct.pack("HHHH", rows, cols, 0, 0))
    out = b""
    deadline = time.time() + settle
    sent = False
    while time.time() < deadline:
        r, _, _ = select.select([fd], [], [], 0.1)
        if fd in r:
            try:
                chunk = os.read(fd, 65536)
            except OSError:
                break
            if not chunk:
                break
            out += chunk
            if keys and not sent and wait_for in out:
                time.sleep(0.6)
                os.write(fd, keys)
                sent = True
                deadline = time.time() + 1.0
    try:
        os.close(fd)
    except OSError:
        pass
    try:
        os.waitpid(pid, 0)
    except ChildProcessError:
        pass
    return out.decode("utf-8", errors="replace")


def last_frame(raw: str) -> str:
    """Extract the final full-screen frame (after the last cursor-home)."""
    parts = raw.split("\x1b[H")
    frame = ""
    for part in parts:  # last frame wins; earlier ones are spinner ticks
        if part.count("\n") >= frame.count("\n"):
            frame = part
    frame = frame.replace("\x1b[J", "")
    frame = re.sub(r"\x1b\[\?[0-9;]*[hl]", "", frame)
    lines = [ln.rstrip("\r") for ln in frame.split("\n")]
    while lines and not ANSI_RE.sub("", lines[-1]).strip():
        lines.pop()
    return "\n".join(lines)


def plain(frame: str) -> str:
    return ANSI_RE.sub("", frame)


# ------------------------------------------------------------- ANSI -> SVG
def parse_spans(line: str):
    """Yield (text, fg, bg, bold, dim) spans for one ANSI line."""
    fg, bg, bold, dim = INK, CREAM, False, False
    pos = 0
    for m in ANSI_RE.finditer(line):
        if m.start() > pos:
            yield line[pos:m.start()], fg, bg, bold, dim
        if m.group(2) == "m":
            codes = [int(c) if c else 0 for c in m.group(1).split(";")]
            i = 0
            while i < len(codes):
                c = codes[i]
                if c == 0:
                    fg, bg, bold, dim = INK, CREAM, False, False
                elif c == 1:
                    bold = True
                elif c == 2:
                    dim = True
                elif c == 22:
                    bold = dim = False
                elif c == 39:
                    fg = INK
                elif c == 49:
                    bg = CREAM
                elif c in (38, 48) and i + 4 < len(codes) and codes[i + 1] == 2:
                    hexcol = "#%02X%02X%02X" % tuple(codes[i + 2:i + 5])
                    if c == 38:
                        fg = hexcol
                    else:
                        bg = hexcol
                    i += 4
                i += 1
        pos = m.end()
    if pos < len(line):
        yield line[pos:], fg, bg, bold, dim


def render_svg(frame: str, title: str) -> str:
    lines = frame.split("\n")
    char_w, line_h, font = 8.43, 19, 14
    cols = max((len(plain(ln)) for ln in lines), default=80)
    width = int(cols * char_w) + 32
    height = len(lines) * line_h + 32
    parts = [
        f'<svg xmlns="http://www.w3.org/2000/svg" width="{width}" height="{height}" '
        f'viewBox="0 0 {width} {height}" role="img" aria-label="{escape(title)}">',
        f'<rect width="{width}" height="{height}" rx="10" fill="{CREAM}"/>',
    ]
    for row, line in enumerate(lines):
        y = 16 + row * line_h
        x = 16.0
        for text, fg, bg, bold, dim in parse_spans(line):
            if not text:
                continue
            w = len(text) * char_w
            if bg:
                parts.append(
                    f'<rect x="{x:.1f}" y="{y - 13}" width="{w:.1f}" '
                    f'height="{line_h}" fill="{bg}"/>'
                )
            opacity = ' opacity="0.62"' if dim else ""
            weight = ' font-weight="bold"' if bold else ""
            parts.append(
                f'<text x="{x:.1f}" y="{y}" font-family="DejaVu Sans Mono, '
                f'monospace" font-size="{font}" fill="{fg}"{weight}{opacity} '
                f'xml:space="preserve">{escape(text)}</text>'
            )
            x += w
    parts.append("</svg>")
    return "\n".join(parts) + "\n"



def write_asset(name, frame, title):
    assert "ISOWHO" in plain(frame) or "isowho" in plain(frame), name
    ASSETS.mkdir(parents=True, exist_ok=True)
    svg = ASSETS / f"{name}.svg"
    svg.write_text(render_svg(frame, title))
    subprocess.run(["rsvg-convert", "-w", "1800", str(svg), "-o", str(ASSETS / f"{name}.png")], check=True)
    print("wrote", svg)


def stage_cache(root):
    import json
    root.mkdir(parents=True, exist_ok=True)
    demo = {
        "arch": {"id": "arch", "filename": "archlinux-2026.12.01-x86_64.iso",
                 "url": "https://example.test/archlinux-2026.12.01-x86_64.iso",
                 "sha256": "a" * 64, "size": 1207959552, "version": "2026.12.01",
                 "source": "https://geo.mirror.pkgbuild.com/iso/latest/sha256sums.txt",
                 "resolvedAt": "2026-12-24T00:00:00Z"},
        "ubuntu": {"id": "ubuntu", "filename": "ubuntu-26.04.2-desktop-amd64.iso",
                   "url": "https://example.test/ubuntu-26.04.2-desktop-amd64.iso",
                   "sha256": "b" * 64, "size": 6657199309, "version": "26.04",
                   "source": "https://releases.ubuntu.com/26.04/SHA256SUMS",
                   "resolvedAt": "2026-12-24T00:00:00Z"},
        "cachyos": {"id": "cachyos", "filename": "cachyos-desktop-linux-261123.iso",
                    "url": "https://example.test/cachyos-desktop-linux-261123.iso",
                    "sha256": "c" * 64, "size": 3221225472, "version": "261123",
                    "source": "https://mirror.cachyos.org/ISO/desktop/261123/",
                    "resolvedAt": "2026-12-24T00:00:00Z"},
    }
    (root / "resolved.json").write_text(json.dumps(demo))
    return root

def main():
    bun = os.path.expanduser("~/.bun/bin/bun")
    if not Path(bun).exists(): bun = "bun"
    src = str(REPO / "src" / "isowho.ts")
    with tempfile.TemporaryDirectory(prefix="isowho-demo-") as tmp:
        cache = stage_cache(Path(tmp) / "cache")
        env = {"ISOWHO_CACHE": str(cache), "TERM": "xterm-256color",
               "PATH": os.path.expanduser("~/.bun/bin") + ":" + os.environ["PATH"]}
        raw = capture_pty([bun, "run", src], env, keys=b"arch", wait_for=b"ISOWHO")
        write_asset("tui", last_frame(raw), "isowho TUI - search")
        raw = capture_pty([bun, "run", src, "doctor"], env, settle=3.0)
        frame = last_frame(raw).replace(str(cache), "~/.cache/isowho")
        write_asset("doctor", frame, "isowho doctor")
    return 0

if __name__ == "__main__":
    sys.exit(main())
