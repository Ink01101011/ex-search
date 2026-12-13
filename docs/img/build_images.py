#!/usr/bin/env python3
"""Draw the logo and the README hero image, each in a dark and a light theme.

    python3 docs/img/build_images.py

Writes logo.svg (the mark on its own tile), logo-dark.svg / logo-light.svg
(mark and wordmark), hero.svg (dark) / hero-light.svg and, when rsvg-convert
is installed, a 2x PNG of each. Pages show the PNGs: an SVG in <img> loads no
fonts of its own. The rows in the hero are the output of the sample in
__tests__/readme.test.ts; change both together. Standard library only.
"""
import shutil
import subprocess
from pathlib import Path

OUT = Path(__file__).resolve().parent
SANS = "'Helvetica Neue', Helvetica, Arial, sans-serif"
MONO = "Menlo, Consolas, 'DejaVu Sans Mono', monospace"
THEMES = {
    "dark": {
        "bg": "#0D1117", "panel": "#161B22", "line": "#30363D", "text": "#E6EDF3",
        "soft": "#C9D1D9", "grey": "#8B949E", "accent": "#2DD4BF", "on_accent": "#06231F",
    },
    "light": {
        "bg": "#FFFFFF", "panel": "#F6F8FA", "line": "#D0D7DE", "text": "#1F2328",
        "soft": "#424A53", "grey": "#656D76", "accent": "#0F766E", "on_accent": "#FFFFFF",
    },
}


def mark(x, y, size, ring, bars, top):
    """The mark: a lens holding three ranked bars, the best one on top."""
    s = size / 96
    return (
        f'<g transform="translate({x} {y}) scale({s:.4f})">'
        f'<circle cx="42" cy="42" r="27" fill="none" stroke="{ring}" stroke-width="7"/>'
        f'<path d="M62.5 62.5 L80 80" stroke="{ring}" stroke-width="9" stroke-linecap="round"/>'
        f'<rect x="27" y="30" width="30" height="6" rx="3" fill="{top}"/>'
        f'<rect x="27" y="40" width="21" height="6" rx="3" fill="{bars}" opacity="0.85"/>'
        f'<rect x="27" y="50" width="12" height="6" rx="3" fill="{bars}" opacity="0.5"/>'
        "</g>"
    )


def svg(width, height, body, label):
    return (
        f'<svg xmlns="http://www.w3.org/2000/svg" width="{width}" height="{height}" '
        f'viewBox="0 0 {width} {height}" role="img" aria-label="{label}">{body}</svg>\n'
    )


def logo_tile():
    t = THEMES["dark"]
    body = f'<rect width="96" height="96" rx="20" fill="{t["bg"]}"/>' + mark(8, 8, 80, t["accent"], t["text"], t["accent"])
    return svg(96, 96, body, "ex-search logo")


def wordmark(t, x, y, size):
    return (
        f'<text x="{x}" y="{y}" font-family="{SANS}" font-size="{size}" font-weight="700" '
        f'letter-spacing="-0.5" fill="{t["text"]}">ex-<tspan fill="{t["accent"]}">search</tspan></text>'
    )


def logo_wide(theme):
    t = THEMES[theme]
    body = mark(0, 0, 96, t["accent"], t["text"], t["accent"]) + wordmark(t, 108, 66, 56)
    return svg(400, 96, body, "ex-search")


def text(x, y, value, size, fill, weight=400, anchor="start", family=SANS):
    return (
        f'<text x="{x}" y="{y}" font-family="{family}" font-size="{size}" font-weight="{weight}" '
        f'text-anchor="{anchor}" fill="{fill}">{value}</text>'
    )


def arrow(t, x1, x2, y):
    return (
        f'<path d="M{x1} {y} H{x2 - 10}" stroke="{t["grey"]}" stroke-width="2.5" fill="none"/>'
        f'<path d="M{x2 - 12} {y - 7} L{x2} {y} L{x2 - 12} {y + 7}" stroke="{t["grey"]}" stroke-width="2.5" '
        'fill="none" stroke-linecap="round" stroke-linejoin="round"/>'
    )


ROWS_IN = ["Khun Somchai", "Mali Srisuk", "Somchay Dee", "Somchai", "Somchai Jaidee"]
CHECKS = ["Exact", "Starts with", "Contains", "Fuzzy"]
RANKED = [("Somchai", "exact"), ("Somchai Jaidee", "starts with"), ("Khun Somchai", "contains"), ("Somchay Dee", "fuzzy")]


def hero(theme):
    t = THEMES[theme]
    W, H = 1200, 560
    top, bottom, row = 196, 500, 46
    p = [f'<rect width="{W}" height="{H}" fill="{t["bg"]}"/>']
    p.append(mark(60, 36, 52, t["accent"], t["text"], t["accent"]))
    p.append(wordmark(t, 124, 74, 34))
    headline = f'Finds the row even when a letter is wrong, <tspan fill="{t["accent"]}">best match first.</tspan>'
    p.append(text(60, 138, headline, 30, t["text"], 700))

    def panel(x, w, title):
        p.append(f'<rect x="{x}" y="{top}" width="{w}" height="{bottom - top}" rx="14" fill="{t["panel"]}" stroke="{t["line"]}"/>')
        p.append(text(x + 24, top + 38, title, 15, t["grey"], 700))

    # 1. the rows, in the order they are stored
    panel(60, 280, "YOUR ROWS")
    for i, name in enumerate(ROWS_IN):
        p.append(text(84, top + 84 + i * row, name, 21, t["soft"]))

    # 2. the query and the four checks; the fuzzy one is what forgives the typo
    panel(410, 320, "EACH FIELD, FOUR CHECKS")
    p.append(f'<rect x="434" y="{top + 56}" width="272" height="42" rx="21" fill="{t["bg"]}" stroke="{t["line"]}"/>')
    p.append(text(456, top + 84, "query", 15, t["grey"]))
    p.append(text(686, top + 84, "somchai", 20, t["text"], 700, "end", MONO))
    for i, name in enumerate(CHECKS):
        y = top + 116 + i * 44
        fuzzy = name == "Fuzzy"
        fill = t["accent"] if fuzzy else "none"
        stroke = t["accent"] if fuzzy else t["line"]
        p.append(f'<rect x="434" y="{y}" width="272" height="36" rx="8" fill="{fill}" stroke="{stroke}"/>')
        p.append(text(452, y + 24, f"{i + 1}", 15, t["on_accent"] if fuzzy else t["grey"], 700))
        p.append(text(476, y + 24, name, 18, t["on_accent"] if fuzzy else t["text"], 700 if fuzzy else 400))
        if fuzzy:
            p.append(text(688, y + 24, "forgives typos", 15, t["on_accent"], 400, "end"))

    # 3. the ranked results, each with the check that matched it
    panel(800, 340, "RANKED RESULTS")
    for i, (name, check) in enumerate(RANKED):
        y = top + 84 + i * row
        fuzzy = check == "fuzzy"
        p.append(text(824, y, f"{i + 1}", 21, t["grey"], 700))
        p.append(text(850, y, name, 21, t["text"], 700 if fuzzy else 400))
        p.append(text(1116, y, check, 15, t["accent"] if fuzzy else t["grey"], 700 if fuzzy else 400, "end"))
    y = top + 84 + 4 * row
    p.append(f'<path d="M824 {y - 28} H1116" stroke="{t["line"]}"/>')
    p.append(text(824, y + 4, "Mali Srisuk", 19, t["grey"]))
    p.append(text(1116, y + 4, "no match, left out", 15, t["grey"], 400, "end"))

    mid = (top + bottom) // 2
    p.append(arrow(t, 350, 400, mid))
    p.append(arrow(t, 740, 790, mid))
    p.append(text(60, 538, "The first check that fits decides how high a row ranks. Rows and order are the output of a real run.", 15, t["grey"]))
    label = (
        "ex-search: the query somchai is checked against each field in four steps (exact, starts with, contains, "
        "fuzzy) and the rows come back ranked: Somchai, Somchai Jaidee, Khun Somchai, then Somchay Dee through the "
        "fuzzy check that forgives typos. Mali Srisuk does not match and is left out."
    )
    return svg(W, H, "".join(p), label)


def main():
    files = {
        "logo.svg": logo_tile(),
        "logo-dark.svg": logo_wide("dark"),
        "logo-light.svg": logo_wide("light"),
        "hero.svg": hero("dark"),
        "hero-light.svg": hero("light"),
    }
    rsvg = shutil.which("rsvg-convert")
    for name, content in files.items():
        path = OUT / name
        path.write_text(content, encoding="utf-8")
        if rsvg:
            zoom = "8" if name == "logo.svg" else "2"
            subprocess.run([rsvg, "-z", zoom, str(path), "-o", str(path.with_suffix(".png"))], check=True)
        print(f"wrote {path.relative_to(OUT.parent.parent)}")
    if not rsvg:
        print("rsvg-convert not found: no PNGs written")


if __name__ == "__main__":
    main()
