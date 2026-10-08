#!/usr/bin/env node
// Extracts the `hands=` MHN hand-layout tables from Juggling Lab's pattern
// files into jl-hands.json next to this script. Parsing mirrors MhnHands.kt
// in the Juggling Lab repo (references/repos/jugglinglab); _meta.semantics in
// the output (and @gojuggle/jif-io's jlChoreo.ts) describes the timing of the
// parsed structure.
//
// Usage: node packages/animator-presets/data/extract-jl-hands.mjs [path/to/jugglinglab]

import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const jlRoot = process.argv[2] ?? join(here, "..", "..", "..", "references", "repos", "jugglinglab");
const sourceFile = "basic_solo.jml";
const outFile = join(here, "jl-hands.json");

function unescapeXml(s) {
  return s
    .replaceAll("&apos;", "'")
    .replaceAll("&quot;", '"')
    .replaceAll("&lt;", "<")
    .replaceAll("&gt;", ">")
    .replaceAll("&amp;", "&");
}

// (...)^n repeat expansion, per jlExpandRepeats in JlFunc.kt
function expandRepeats(str) {
  let out = "";
  let pos = 0;
  while (pos < str.length) {
    const ch = str[pos];
    if (ch !== "(") {
      out += ch;
      pos++;
      continue;
    }
    let depth = 1;
    let end = pos + 1;
    while (end < str.length && depth > 0) {
      if (str[end] === "(") depth++;
      if (str[end] === ")") depth--;
      end++;
    }
    const closeIdx = end - 1;
    const m = str.slice(end).match(/^\^(\d+)/);
    if (depth !== 0 || !m) {
      out += ch;
      pos++;
      continue;
    }
    const inner = expandRepeats(str.slice(pos + 1, closeIdx));
    out += inner.repeat(parseInt(m[1], 10));
    pos = end + m[0].length;
  }
  return out;
}

function splitOutsideParens(str, sep) {
  const parts = [];
  let depth = 0;
  let cur = "";
  for (const ch of str) {
    if (ch === "(") depth++;
    if (ch === ")") depth--;
    if (ch === sep && depth === 0) {
      parts.push(cur);
      cur = "";
    } else {
      cur += ch;
    }
  }
  if (cur.trim() !== "") parts.push(cur);
  return parts;
}

// Parses one hands= string per MhnHands.kt. Coordinates come back in the JML
// event frame: [x, y, z] cm with z up (input order is (x, z, y)).
function parseHands(config) {
  const clean = expandRepeats(config).replace(/[<>{}]/g, "");
  const jugglerStrings = clean.split(/[|!]/);
  return jugglerStrings.map((jugglerStr) => {
    const beatStrings = splitOutsideParens(jugglerStr.trim(), ".");
    const beats = beatStrings.map((beatStr) => {
      const coords = [];
      let catchIndex = -1;
      let pos = 0;
      while (pos < beatStr.length) {
        const ch = beatStr[pos];
        if (ch === " ") {
          pos++;
        } else if (ch === "-") {
          coords.push(null);
          pos++;
        } else if (ch === "T" || ch === "t") {
          if (coords.length > 0) throw new Error(`T not at start: ${beatStr}`);
          pos++;
        } else if (ch === "C" || ch === "c") {
          if (coords.length === 0) throw new Error(`C at start: ${beatStr}`);
          if (catchIndex !== -1) throw new Error(`two catches: ${beatStr}`);
          catchIndex = coords.length;
          pos++;
        } else if (ch === "(") {
          const close = beatStr.indexOf(")", pos + 1);
          if (close < 0) throw new Error(`unclosed paren: ${beatStr}`);
          const parts = beatStr
            .slice(pos + 1, close)
            .split(",")
            .map((p) => parseFloat(p.trim()));
          if (parts.some(Number.isNaN)) throw new Error(`bad coord: ${beatStr}`);
          coords.push([parts[0] ?? 0, parts[2] ?? 0, parts[1] ?? 0]);
          pos = close + 1;
        } else {
          throw new Error(`bad character '${ch}' in: ${beatStr}`);
        }
      }
      if (coords.length < 2) throw new Error(`fewer than 2 coords: ${beatStr}`);
      if (coords[0] === null) throw new Error(`no throw coord: ${beatStr}`);
      const finalCatchIndex = catchIndex !== -1 ? catchIndex : coords.length - 1;
      if (coords[finalCatchIndex] === null) throw new Error(`no catch coord: ${beatStr}`);
      return { coords, catchIndex: finalCatchIndex };
    });
    return { beats };
  });
}

// Pulls every siteswap parameter string (pattern=...;hands=...) out of a JML
// patternlist file, from both plain siteswap lines and <basepattern> tags.
function extractParamStrings(xml) {
  const found = [];
  const lineRe = /<line[^>]*notation="siteswap"[^>]*>([\s\S]*?)<\/line>/g;
  const baseRe = /<basepattern notation="siteswap">([\s\S]*?)<\/basepattern>/g;
  for (const m of xml.matchAll(lineRe)) {
    const body = m[1].trim();
    if (!body.includes("<")) found.push({ params: body, source: "line" });
  }
  for (const m of xml.matchAll(baseRe)) {
    found.push({ params: m[1].trim(), source: "basepattern" });
  }
  return found;
}

function parseParams(str) {
  const params = {};
  for (const part of unescapeXml(str).split(";")) {
    const eq = part.indexOf("=");
    if (eq < 0) continue;
    params[part.slice(0, eq).trim()] = part.slice(eq + 1).trim();
  }
  return params;
}

const xml = readFileSync(join(jlRoot, "patterns", sourceFile), "utf8");
const entries = [];
const seen = new Set();
for (const { params: raw, source } of extractParamStrings(xml)) {
  const p = parseParams(raw);
  if (!p.hands || !p.pattern) continue;
  const title = p.title ?? p.pattern;
  const key = `${title}|${p.pattern}|${p.hands}`;
  if (seen.has(key)) continue;
  seen.add(key);
  let jugglers;
  try {
    jugglers = parseHands(p.hands);
  } catch (err) {
    console.error(`skipping "${title}": ${err.message}`);
    continue;
  }
  const entry = { title, pattern: p.pattern, hands: p.hands, source };
  if (p.dwell !== undefined) entry.dwell = parseFloat(p.dwell);
  if (p.bps !== undefined) entry.bps = parseFloat(p.bps);
  if (p.prop !== undefined) entry.prop = p.prop;
  entry.jugglers = jugglers;
  entries.push(entry);
}

const doc = {
  _meta: {
    source: `Juggling Lab patterns/${sourceFile} (GPL-2.0, github.com/jkboyce/jugglinglab)`,
    extractor: "packages/animator-presets/data/extract-jl-hands.mjs",
    frame:
      "coords are [x, y, z] in cm, JML event frame: x lateral (mirrored for the left hand), y front/back, z up. Input order in hands= strings is (x, z, y).",
    semantics:
      "Per hands-table beat: index 0 is the throw position; catchIndex marks the catch position (default: last). The catch for the throw on siteswap beat b reads entry (b - 2) mod period. Coords after catchIndex interpolate catch->throw; coords before catchIndex (from index 1) interpolate throw->next catch. null = interpolate.",
  },
  patterns: entries,
};

writeFileSync(outFile, JSON.stringify(doc, null, 2) + "\n");
console.log(`wrote ${entries.length} patterns to ${outFile}`);
