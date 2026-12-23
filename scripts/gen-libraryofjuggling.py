#!/usr/bin/env python3
"""Regenerate internal/builtin/data/libraryofjuggling.json.

Crawls https://libraryofjuggling.com/ and records the factual metadata of
every trick it lists: name, prop count, siteswap, difficulty, the trick's
own page, its animation, external tutorial links, and its prerequisite /
related / variation edges. The site's descriptions are authored prose and
are deliberately not copied; the seeded tricks link back to their pages.

Usage:
    scripts/gen-libraryofjuggling.py [--cache DIR] [--out PATH]

--cache keeps downloaded pages so repeated runs don't refetch the site.
Standard library only.
"""

from __future__ import annotations

import argparse
import html
import json
import re
import sys
import time
import urllib.parse
import urllib.request
from pathlib import Path

BASE = "https://libraryofjuggling.com/"
DEFAULT_OUT = Path(__file__).resolve().parent.parent / "internal/builtin/data/libraryofjuggling.json"
USER_AGENT = "go-juggle seed generator (+https://github.com/gottschali/go-juggle)"

# Section headings on the home page, mapped to their prop count.
SECTION_PROPS = {"Three": 3, "Four": 4, "Five": 5, "Six": 6}

# Siteswaps the site gets wrong, by trick slug: the fix, or None to leave
# the trick without one. Reported to the site's maintainer.
SITESWAP_FIXES: dict[str, str | None] = {
    # The asterisk is missing; Crossunder and Matt's Mess have it.
    "3balltricks/ReverseCrossunder": "(4x,4x)(4x,0)*",
    # (4x,2x)(4,2) collides: the left 4x and the right 2 land in the right
    # hand together. The intended pattern is unknown.
    "3balltricks/PendulumDrop": None,
    # The asterisk is a typo: 52512 is symmetric already (the review, #366).
    "3balltricks/Burke'sSlam": "52512",
    # Listed as 3; the GIF is 51, the 1 thrown inverted (the review, #366).
    "3balltricks/InvertedShower": "51",
    # 432 collides; the page calls the Weave a variation of the 423 (#498).
    "3balltricks/Weave": "423",
}

# A page that lists several siteswaps as one trick becomes a trick per
# siteswap: (siteswap, slug suffix, name suffix), the first keeping the
# page's slug and name, the others variations of it (the review, #366).
TRICK_SPLITS: dict[str, list[tuple[str, str, str]]] = {
    "5balltricks/FiveBallHalf-Shower": [("73", "", ""), ("(6x,4x)", "Sync", " (sync)")],
}


def fetch(url: str, cache: Path | None) -> str:
    if cache is not None:
        path = cache / urllib.parse.quote(url, safe="")
        if path.exists():
            return path.read_text(encoding="utf-8")
    req = urllib.request.Request(url, headers={"User-Agent": USER_AGENT})
    with urllib.request.urlopen(req, timeout=30) as resp:
        body = resp.read().decode("utf-8", errors="replace")
    time.sleep(0.2)  # be polite: this is a volunteer-run site
    if cache is not None:
        cache.mkdir(parents=True, exist_ok=True)
        path.write_text(body, encoding="utf-8")
    return body


def text(fragment: str) -> str:
    """Strips tags and entities and collapses whitespace."""
    return " ".join(html.unescape(re.sub(r"<[^>]+>", " ", fragment)).split())


def slug_of(url: str) -> str | None:
    """'.../Tricks/3balltricks/Box.html' -> '3balltricks/Box'."""
    path = urllib.parse.unquote(urllib.parse.urlparse(url).path)
    m = re.search(r"/Tricks/(.+)\.html$", path)
    return m.group(1) if m else None


def links(fragment: str, base: str) -> list[tuple[str, str]]:
    """(absolute url, link text) for every <a href> in fragment."""
    out = []
    for m in re.finditer(r'<a\s[^>]*href="([^"]+)"[^>]*>(.*?)</a>', fragment, re.S | re.I):
        out.append((urllib.parse.urljoin(base, html.unescape(m.group(1))), text(m.group(2))))
    return out


def parse_index(page: str) -> list[dict]:
    """Walks the home page's navigation tree. A trick nested under another
    one in the tree is recorded as a variation of it."""
    entries: list[dict] = []
    for section in re.finditer(r"<h3>(\w+) Ball Patterns</h3>(.*?)</ul></li>", page, re.S):
        props = SECTION_PROPS[section.group(1)]
        depth = 0
        last_top: str | None = None
        for tok in re.finditer(r'<ul>|</ul>|<a href="([^"]+)">', section.group(2)):
            if tok.group(0) == "<ul>":
                depth += 1
            elif tok.group(0) == "</ul>":
                depth -= 1
            else:
                slug = slug_of(urllib.parse.urljoin(BASE, html.unescape(tok.group(1))))
                if slug is None:
                    continue
                parent = last_top if depth > 1 else None
                if depth <= 1:
                    last_top = slug
                entries.append({"slug": slug, "props": props, "variationOf": parent})
    return entries


def parse_trick(slug: str, page: str, url: str) -> dict:
    content = page.split('<div id="content">', 1)[-1]
    name_m = re.search(r'<h1 id="Trickname">(.*?)</h1>', content, re.S)
    name = text(name_m.group(1)) if name_m else slug.split("/")[-1]

    info_m = re.search(r'<ul id="otherinfo">(.*?)</ul>', content, re.S)
    info = info_m.group(1) if info_m else ""
    siteswap = difficulty = None
    prerequisites: list[str] = []
    related: list[str] = []
    for li in re.findall(r"<li>(.*?)</li>", info, re.S):
        label = text(li)
        if label.startswith("Siteswap"):
            value = label[len("Siteswap"):].lstrip(" :").strip()
            siteswap = value or None
        elif label.startswith("Difficulty"):
            m = re.search(r"\(1-10\):?\s*(\d+)", label)
            difficulty = int(m.group(1)) if m else None
        elif label.startswith("Prerequisites"):
            prerequisites = [s for s in (slug_of(u) for u, _ in links(li, url)) if s]
        elif label.startswith("Related"):
            related = [s for s in (slug_of(u) for u, _ in links(li, url)) if s]

    if slug in SITESWAP_FIXES:
        siteswap = SITESWAP_FIXES[slug]

    tutorials = []
    tut_m = re.search(r'<p id="tutoriallist">(.*?)<img', content, re.S)
    if tut_m:
        for href, label in links(tut_m.group(1), url):
            if href.startswith("http"):
                tutorials.append({"url": href, "label": label or None})

    gif = None
    img_m = re.search(r'<img[^>]*id="jugglinganimation"[^>]*>', content, re.S)
    if img_m:
        src_m = re.search(r'src="([^"]+)"', img_m.group(0))
        if src_m:
            gif = urllib.parse.urljoin(url, html.unescape(src_m.group(1)))

    return {
        "name": name,
        "siteswap": siteswap,
        "difficulty": difficulty,
        "gif": gif,
        "tutorials": tutorials,
        "prerequisites": prerequisites,
        "related": related,
    }


def dedupe(items: list[str]) -> list[str]:
    return list(dict.fromkeys(items))


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--cache", type=Path, help="directory to cache downloaded pages in")
    parser.add_argument("--out", type=Path, default=DEFAULT_OUT)
    args = parser.parse_args()

    entries = parse_index(fetch(BASE, args.cache))
    seen: dict[str, dict] = {}
    for entry in entries:
        if entry["slug"] in seen:
            continue
        url = urllib.parse.urljoin(BASE, "Tricks/" + urllib.parse.quote(entry["slug"]) + ".html")
        try:
            page = fetch(url, args.cache)
        except Exception as err:  # a dead link in the nav shouldn't sink the run
            print(f"skipping {entry['slug']}: {err}", file=sys.stderr)
            continue
        trick = parse_trick(entry["slug"], page, url)
        seen[entry["slug"]] = {
            "slug": entry["slug"],
            "name": trick["name"],
            "props": entry["props"],
            "siteswap": trick["siteswap"],
            "difficulty": trick["difficulty"],
            "url": url,
            "gif": trick["gif"],
            "tutorials": trick["tutorials"],
            "variationOf": entry["variationOf"],
            "prerequisites": trick["prerequisites"],
            "related": trick["related"],
        }

    split: dict[str, dict] = {}
    for slug, t in seen.items():
        for i, (siteswap, slug_suffix, name_suffix) in enumerate(TRICK_SPLITS.get(slug, [(t["siteswap"], "", "")])):
            one = {**t, "siteswap": siteswap}
            if i > 0:
                one = {**one, "slug": slug + slug_suffix, "name": t["name"] + name_suffix, "variationOf": slug}
            split[one["slug"]] = one
    seen = split

    # Trick names must be unique per owner. The site reuses a few names
    # across prop counts ("Box", "Mills Mess", ...); qualify those.
    counts: dict[str, int] = {}
    for t in seen.values():
        counts[t["name"].lower()] = counts.get(t["name"].lower(), 0) + 1
    for t in seen.values():
        if counts[t["name"].lower()] > 1:
            t["name"] = f"{t['name']} ({t['props']} balls)"

    # Drop edges to pages that aren't in the index (or failed to load), and
    # self-references.
    for t in seen.values():
        for key in ("prerequisites", "related"):
            t[key] = [s for s in dedupe(t[key]) if s in seen and s != t["slug"]]
        if t["variationOf"] not in seen:
            t["variationOf"] = None

    out = {
        "source": BASE,
        "note": "Factual metadata only; descriptions stay on libraryofjuggling.com. "
        "Regenerate with scripts/gen-libraryofjuggling.py.",
        "tricks": list(seen.values()),
    }
    args.out.parent.mkdir(parents=True, exist_ok=True)
    args.out.write_text(json.dumps(out, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    edges = sum(len(t["prerequisites"]) + len(t["related"]) + (t["variationOf"] is not None) for t in seen.values())
    print(f"wrote {len(seen)} tricks, {edges} edges to {args.out}", file=sys.stderr)
    return 0


if __name__ == "__main__":
    sys.exit(main())
