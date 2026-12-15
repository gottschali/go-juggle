#!/usr/bin/env python3
"""Regenerate internal/builtin/data/passingzone.json.

Reads every pattern https://passing.zone/patterns/ lists, through the site's
WordPress REST API (the page itself loads them a few at a time), and
records its factual metadata: title, page, number of jugglers, difficulty,
types and tags. The pattern descriptions are the authors' prose and are
not copied; built-in tricks link to the pattern's page instead.

Usage:
    scripts/gen-passingzone.py [--out PATH]

Standard library only.
"""

from __future__ import annotations

import argparse
import html
import json
import urllib.request
from pathlib import Path

API = "https://passing.zone/wp-json/wp/v2/"
DEFAULT_OUT = Path(__file__).resolve().parent.parent / "internal/builtin/data/passingzone.json"
# The site's firewall turns away a bare script user agent.
HEADERS = {"User-Agent": "Mozilla/5.0 (compatible; go-juggle-data/1.0; +https://juggle.ch)"}
TAXONOMIES = ["number-of-jugglers", "pattern-difficulty", "pattern-type", "pattern-tag"]


def get(path: str) -> tuple[list, int]:
    req = urllib.request.Request(API + path, headers=HEADERS)
    with urllib.request.urlopen(req, timeout=60) as resp:
        return json.load(resp), int(resp.headers.get("X-WP-TotalPages", "1"))


def every(path: str) -> list:
    sep = "&" if "?" in path else "?"
    items, page, pages = [], 1, 1
    while page <= pages:
        batch, pages = get(f"{path}{sep}per_page=100&page={page}")
        items += batch
        page += 1
    return items


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--out", type=Path, default=DEFAULT_OUT)
    args = parser.parse_args()

    names = {t: {term["id"]: html.unescape(term["name"]) for term in every(f"{t}?_fields=id,name")} for t in TAXONOMIES}
    fields = ",".join(["link", "title", *TAXONOMIES])
    patterns = []
    for p in every(f"pattern?_fields={fields}&orderby=title&order=asc"):
        terms = {t: [names[t][i] for i in p.get(t, []) if i in names[t]] for t in TAXONOMIES}
        patterns.append({
            "title": html.unescape(p["title"]["rendered"]).strip(),
            "url": p["link"],
            "jugglers": terms["number-of-jugglers"],
            "difficulty": terms["pattern-difficulty"],
            "types": terms["pattern-type"],
            "tags": terms["pattern-tag"],
        })
    patterns.sort(key=lambda p: p["url"])
    args.out.write_text(json.dumps({"source": "https://passing.zone/patterns/", "patterns": patterns},
                                   ensure_ascii=False, indent=1) + "\n")
    print(f"wrote {len(patterns)} patterns to {args.out}")


if __name__ == "__main__":
    main()
