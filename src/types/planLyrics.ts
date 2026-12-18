import type { Show, Line, Slide } from "./Show";

export function chartLyrics(raw: string) {
  const source = raw.trim().replace(/\r\n?/g, "\n");
  const title = source.match(/^\s*\{(?:t|title):\s*([^}]+)\}/im)?.[1]?.trim();
  const chart =
    !!title ||
    /^\s*\{(?:start_of_\w+|soc|c|comment|key|artist|sov|chorus)\b/im.test(
      source,
    ) ||
    /\[[A-G][#b]?(?:m|sus|add|maj|dim|aug|\d|\/[A-G#b])*\]/.test(source);
  if (!chart)
    return {
      text: /^### /m.test(source) ? sections(source) : source,
      title,
      meta: {},
    };
  const lines: string[] = [];
  const meta: Record<string, string> = {};
  let chorus: string[] = [],
    recording = false,
    skip = false;
  for (const line of source.split("\n")) {
    const row = line.trim();
    if (row.startsWith("#")) continue;
    const directive = row.match(/^\{([\w-]+)(?:\s*:\s*(.*?))?\}$/);
    if (directive) {
      const key = directive[1].toLowerCase(),
        value = directive[2] || "";
      if (/^(start_of_(tab|grid|abc|lilypond)|sot)$/.test(key)) skip = true;
      if (/^(end_of_(tab|grid|abc|lilypond)|eot)$/.test(key)) skip = false;
      if (key === "ccli" && /^\d+$/.test(value)) meta.CCLI = value;
      if (key === "copyright") meta.copyright = value;
      if (key === "artist" || key === "lyricist") meta.author = value;
      if (key === "chorus") {
        if (!chorus.length || value)
          throw Error(
            "Expand the chorus reference before importing this chart.",
          );
        lines.push("", "[Chorus]", ...chorus, "");
        recording = false;
      } else if (/^(start_of_|soc$|sov$|sob$|comment$|c$)/.test(key)) {
        const label =
          value ||
          (
            { soc: "chorus", sov: "verse", sob: "bridge" } as Record<
              string,
              string
            >
          )[key] ||
          key.replace("start_of_", "");
        recording =
          /^(soc|start_of_chorus)$/.test(key) || /^chorus\b/i.test(label);
        if (recording) chorus = [];
        lines.push("");
        if (
          /^(verse|chorus|pre[- ]?chorus|bridge|refrain|tag|ending)\b/i.test(
            label,
          )
        )
          lines.push(
            "[" + label.charAt(0).toUpperCase() + label.slice(1) + "]",
          );
      } else if (/^(end_of_|eoc$|eov$|eob$)/.test(key)) {
        recording = false;
        lines.push("");
      }
      continue;
    }
    if (skip) continue;
    if (/[{}]/.test(row))
      throw Error("Place each ChordPro directive on its own line.");
    const lyric = row
      .replace(/\[(?:[A-Ga-g0-9][^\]]{0,30}|N\.?C\.?|[|/:% -]+)\]/g, (token) =>
        /^\[(?:chorus|bridge|ending|intro|tag|verse|refrain|pre[- ]?chorus)\b/i.test(
          token,
        )
          ? token
          : "",
      )
      .replace(/(\w)\s+-\s+([a-z])/g, "$1$2")
      .trim();
    if (row && !lyric) continue;
    if (recording) chorus.push(lyric);
    lines.push(lyric);
  }
  const text = lines
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
  if (!text.replace(/^\[.*\]$/gm, "").trim())
    throw Error("No lyrics found in this chart.");
  return { text, title, meta };
}

export function sections(source: string) {
  const result: string[] = [];
  for (const row of source.replace(/\r/g, "").split("\n")) {
    const line = row.trim();
    if (!line) continue;
    if (footer(line)) break;
    const heading = line.match(
      /^(?:#{1,4}\s*)?(verse|chorus|pre[- ]?chorus|bridge|refrain|tag|intro|ending|outro|interlude|instrumental)(\s*\d*[a-z]?)\s*:?$/i,
    );
    if (heading) result.push("", "[" + heading[1] + heading[2] + "]");
    else result.push(line);
  }
  return result.join("\n").trim();
}

export function songPage(body: string, expected: string) {
  const text = body.replace(/\r/g, "");
  const norm = (s: string) =>
    s
      .normalize("NFKC")
      .replace(/[’‘]/g, "'")
      .trim()
      .replace(/\s+/g, " ")
      .toLowerCase();
  const title = text.match(
    /\bBack\s*([\s\S]{1,320}?)\s+Charts\s*\+?\s*Add to Service\s*Edit\b/i,
  )?.[1];
  if (!title || norm(title) !== norm(expected)) return null;
  const tabs = /\bLyrics\s+ChordPro®?\s+Attachments\s+Uses\b/i.exec(text);
  if (!tabs) return null;
  const tail = text
    .slice(tabs.index + tabs[0].length)
    .split(
      /(?:Planning by WorshipTools|© \d{4} WorshipTools|All rights reserved\.\s*Build:)/i,
    )[0]
    .trim();
  const lyrics = sections(tail);
  if (
    !/^\[[^\]]+\]\n/.test(lyrics) ||
    lyrics.length > 50000 ||
    !lyrics.replace(/^\[.*\]$/gm, "").trim()
  )
    return null;
  const meta: Record<string, string> = {};
  const info = text.slice(0, tabs.index);
  const author = info.match(
    /\bArtist\s+([^\n\t]+?)(?=\s+Copyright|\s+CCLI|\n|\t)/i,
  )?.[1];
  const copyright = info.match(
    /\bCopyright\s+([^\n\t]+?)(?=\s+CCLI|\s+Default Key|\n|\t)/i,
  )?.[1];
  const ccli = info.match(/CCLI\s*#\s*(\d+)/i)?.[1];
  if (author) meta.author = author;
  if (copyright) meta.copyright = copyright;
  if (ccli) meta.CCLI = ccli;
  return { text: lyrics, meta };
}

// Planning puts the edit history below the final verse.
function footer(line: string) {
  return /^(?:last\s+(?:edited|modified|updated)\s+(?:by\b|on\b|:|\d)|planning by worshiptools\b|©\s*\d{4}\s+worshiptools\b|CCLI\s+(?:Song|License)\s*#|for use solely with the songselect\b|rendered by chordpro\b|all rights reserved\.?$|build:\s*[a-f0-9]+\s*$)/i.test(
    line.trim(),
  );
}

function words(line: Line) {
  return line.text
    .map((t) => t.value)
    .join("")
    .trim();
}

// Preserve the original group and layout references. FreeShow renders the extra
// pages as child slides, so repeated sections still follow their arrangement.
export function paginateSong(
  show: Show,
  makeId: () => string,
  fits: (text: string) => boolean,
) {
  let added = 0,
    removed = 0,
    changed = false;
  const ids = Object.keys(show.slides);
  for (const id of ids) {
    const parent = show.slides[id];
    if (parent.group === null || parent.locked) continue;
    const children: string[] = [];
    for (const part of [id, ...(parent.children || [])]) {
      const current = show.slides[part];
      if (part !== id) children.push(part);
      if (
        !current ||
        current.locked ||
        current.timeline ||
        current.items.length !== 1
      )
        continue;
      const item = current.items[0];
      if (!item.lines?.length || item.media || item.timer) continue;
      const lines: Line[] = [];
      for (const line of item.lines) {
        const text = words(line);
        if (footer(text)) {
          removed++;
          continue;
        }
        if (!text) continue;
        if (fits(text) || line.text.length !== 1 || line.chords?.length || !/\s/.test(text)) {
          lines.push(line);
          continue;
        }
        let row = "";
        for (const word of text.split(/\s+/)) {
          if (row && !fits(row + " " + word)) {
            lines.push({ ...line, text: [{ ...line.text[0], value: row }] });
            row = "";
          }
          row += (row ? " " : "") + word;
        }
        if (row)
          lines.push({ ...line, text: [{ ...line.text[0], value: row }] });
      }
      if (!lines.length) {
        if (item.lines.some((l) => footer(words(l)))) {
          item.lines = [];
          changed = true;
        }
        continue;
      }
      const pages = Math.ceil(lines.length / 4);
      if (
        pages === 1 &&
        lines.length === item.lines.length &&
        lines.every((line, i) => line === item.lines![i])
      )
        continue;
      changed = true;
      let offset = 0;
      for (let i = 0; i < pages; i++) {
        const count = Math.ceil((lines.length - offset) / (pages - i));
        const chunk = lines.slice(offset, offset + count);
        offset += count;
        if (!i) {
          item.lines = chunk;
          delete item.autoFontSize;
          continue;
        }
        const childId = makeId();
        const child: Slide = JSON.parse(JSON.stringify(current));
        child.group = null;
        delete child.id;
        delete child.globalGroup;
        delete child.children;
        child.notes = "";
        child.items[0].lines = chunk;
        show.slides[childId] = child;
        children.push(childId);
        added++;
      }
    }
    if (children.length) parent.children = children;
  }
  return { added, removed, changed };
}
