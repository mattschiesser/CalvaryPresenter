import type { ProjectShowRef } from "./Projects";

export type PlanSong = {
  title: string;
  key: string;
  lyrics?: { text: string; meta: Record<string, string> };
};
export type PlanningResult = {
  status: "waiting" | "closed" | "error" | "ready";
  heading?: string;
  progress?: string;
  songs?: PlanSong[];
};

export function norm(s: string) {
  return s
    .normalize("NFKC")
    .replace(/[’‘]/g, "'")
    .trim()
    .replace(/\s+/g, " ")
    .toLowerCase();
}

// Planning's Order view renders each title immediately before its musical key.
export function parseOrder(text: string, plain = false): PlanSong[] {
  const lines = text
    .split(/[\r\n]+/)
    .map((line) => line.trim())
    .filter(Boolean);
  const songs: PlanSong[] = [];
  const clean = (s: string) =>
    s.replace(/^(?:\d+:\d\d(?::\d\d)?\s*(?:[ap]m)?\s+)+/i, "").trim();
  for (let i = 0; i < lines.length; i++) {
    const match = lines[i].match(/^(.*?)\bKey\s*:\s*(.*?)$/i);
    if (!match && !plain) continue;
    const title = clean(
      match ? match[1].trim() || lines[i - 1] || "" : lines[i],
    );
    if (
      !title ||
      /^(?:Key:|Before service$|After service$|Service Item$|Total Time)/i.test(
        title,
      )
    )
      continue;
    songs.push({ title, key: match?.[2]?.trim() || "" });
  }
  return songs;
}

export function placeSongs(
  items: ProjectShowRef[],
  songs: PlanSong[],
  refs: ProjectShowRef[],
) {
  if (!songs.length || songs.length !== refs.length)
    throw Error("Check the setlist before importing.");
  const next = items.slice();
  const used = new Set<number>();
  let cursor = 0;
  for (let n = 0; n < songs.length; n++) {
    const song = songs[n];
    const ref = refs[n];
    const name = norm(song.title);
    const index = next.findIndex(
      (x, i) =>
        !used.has(i) &&
        ((x.type === "show_placeholder" && norm(x.name || "") === name) ||
          (ref.type !== "show_placeholder" && x.id === ref.id) ||
          x.data?.wtTitle === name),
    );
    if (
      index >= 0 &&
      (next[index].type !== "show_placeholder" ||
        (ref.type === "show_placeholder" && next[index].data?.wtTitle === name))
    ) {
      if (
        next[index].data?.wtTitle === name &&
        next[index].data?.wtKey !== song.key
      ) {
        const previous = next[index];
        const notes =
          previous.notes === "Key: " + previous.data.wtKey || !previous.notes
            ? song.key
              ? "Key: " + song.key
              : ""
            : previous.notes;
        next[index] = {
          ...previous,
          notes,
          data: { ...previous.data, wtKey: song.key },
        };
      }
      used.add(index);
      cursor = Math.max(cursor, index + 1);
      continue;
    }
    const slot =
      index >= 0
        ? index
        : next.findIndex(
            (x, i) =>
              i >= cursor &&
              x.type === "show_placeholder" &&
              !x.data?.wtTitle &&
              /^(opening song|song \d+|closing song)$/i.test(x.name || ""),
          );
    const entry = {
      ...ref,
      data: { ...ref.data, wtTitle: name, wtKey: song.key },
      notes: song.key ? "Key: " + song.key : "",
    };
    if (slot >= 0) {
      next[slot] = entry;
      used.add(slot);
      cursor = Math.max(cursor, slot + 1);
    } else {
      const boundary = next.findIndex(
        (x) =>
          x.type === "section" &&
          /^(Announcements|Sermon|Post-service loop)$/i.test(x.name || ""),
      );
      const at = cursor || (boundary < 0 ? next.length : boundary);
      next.splice(at, 0, entry);
      used.add(at);
      cursor = at + 1;
    }
  }
  return next;
}

// Accept links to the displayed service list or an individual order only.
// Discard query parameters, including the Charts tab and any sign-in state.
export function planningLink(value: string): string {
  try {
    const url = new URL(value.trim());
    if (
      url.origin !== "https://planning.worshiptools.com" ||
      url.username || url.password ||
      !/^\/app\/account\/[\w-]+\/service(?:\/[\w-]+)?\/?$/.test(url.pathname)
    ) return "";
    return url.origin + url.pathname.replace(/\/$/, "");
  } catch {
    return "";
  }
}
