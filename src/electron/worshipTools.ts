import { BrowserWindow, session } from "electron";
import {
  planningLink,
  parseOrder,
  type PlanningResult,
} from "../types/worshipPlan";

const home = "https://planning.worshiptools.com";
const partition = "persist:calvary-planning";
let picker: BrowserWindow | null = null;
let start = home + "/";
let target = start;
let retried = false;
let last = "";
let configured = false;

function allowed(url: string) {
  try {
    const u = new URL(url);
    return (
      u.protocol === "https:" &&
      !u.port &&
      /(^|\.)worshiptools\.com$/.test(u.hostname)
    );
  } catch {
    return false;
  }
}

// Runs in an isolated world with no preload or app bindings.
function readOrder() {
  if (
    location.origin !== "https://planning.worshiptools.com" ||
    !/^\/app\/account\/[\w-]+\/service\/[\w-]+\/?$/.test(location.pathname)
  )
    return null;
  const body = document.body.innerText;
  const start = body.search(/\bService Item\b/i);
  if (start < 0) return null;
  const heading =
    body.slice(0, start).match(/(?:^|\n)Back\s*([^\n]+)/i)?.[1] ||
    document.title;
  return {
    heading: heading.slice(0, 160),
    text: body.slice(start, start + 60000).split(/Total Time\s*\/\s*End/i)[0],
  };
}

export async function planning(
  action: "open" | "poll" | "close" | { service: string },
  parent: BrowserWindow | null,
  sender: number,
): Promise<PlanningResult> {
  if (!parent || parent.webContents.id !== sender) return { status: "error" };
  try {
    if (action === "close") {
      lookup = null;
      picker?.destroy();
      return { status: "closed" };
    }
    if ((action === "open" || typeof action === "object") && !picker) {
      target = action === "open" ? start : planningLink(action.service);
      if (!target) return { status: "error" };
      retried = false;
      lookup = null;
      last = "";
      const ses = session.fromPartition(partition);
      if (!configured) {
        ses.setPermissionRequestHandler((_wc, _permission, cb) => cb(false));
        ses.setPermissionCheckHandler(() => false);
        ses.on("will-download", (e) => e.preventDefault());
        configured = true;
      }
      const win = new BrowserWindow({
        parent,
        width: 1150,
        height: 840,
        webPreferences: {
          partition,
          contextIsolation: true,
          sandbox: true,
          nodeIntegration: false,
          webSecurity: true,
        },
      });
      picker = win;
      win.once("closed", () => {
        if (picker === win) picker = null;
      });
      win.webContents.setWindowOpenHandler(({ url }) => {
        if (url.startsWith(home + "/") && !lookup)
          void win.loadURL(planningLink(url) || url).catch(() => {});
        return { action: "deny" };
      });
      win.webContents.on("will-navigate", (e) => {
        if (!allowed(e.url)) e.preventDefault();
      });
      win.webContents.on("will-redirect", (e) => {
        if (!allowed(e.url)) e.preventDefault();
      });
      void win.loadURL(target).catch((error) => {
        if (error.code === "ERR_ABORTED") return;
        if (!win.isDestroyed()) win.destroy();
      });
      return { status: "waiting" };
    }
    const win = picker;
    if (!win) return { status: "closed" };
    if (lookup) {
      const state = lookup;
      if (state.status === "ready") {
        lookup = null;
        win.destroy();
      }
      return state;
    }
    const url = new URL(win.webContents.getURL() || "about:blank");
    if (
      allowed(url.href) &&
      url.origin !== home &&
      !win.webContents.isLoading()
    ) {
      const onPlan = await win.webContents
        .executeJavaScriptInIsolatedWorld(1234, [
          {
            code: 'document.title.includes("Account") && /Your Subscription/i.test(document.body.innerText) && /Manage Account/i.test(document.body.innerText)',
          },
        ])
        .catch(() => false);
      if (onPlan && picker === win && win.webContents.getURL() === url.href) {
        if (retried) return { status: "error" };
        retried = true;
        void win
          .loadURL(target === home + "/" ? home + "/app" : target)
          .catch(() => {});
      }
      return { status: "waiting" };
    }
    if (
      url.origin !== home ||
      !/^\/app\/account\/[\w-]+\/service\/[\w-]+\/?$/.test(url.pathname)
    )
      return { status: "waiting" };
    const result = await win.webContents.executeJavaScriptInIsolatedWorld(
      1234,
      [{ code: "(" + readOrder.toString() + ")()" }],
    );
    if (!result || win !== picker || win.webContents.getURL() !== url.href)
      return { status: "waiting" };
    const songs = parseOrder(result.text);
    const fingerprint = url.pathname + JSON.stringify(songs);
    if (!songs.length || fingerprint !== last) {
      last = fingerprint;
      return { status: "waiting" };
    }
    start = home + url.pathname.replace(/\/[\w-]+\/?$/, "");
    win.hide();
    parent.focus();
    lookup = {
      status: "waiting",
      heading: result.heading,
      progress: "Opening Your Library",
    };
    void readLibrary(
      win,
      start.slice(home.length).replace(/service$/, "song"),
      songs,
      lookup,
    );
    return lookup;
  } catch {
    return { status: "error" };
  }
}

import { songPage } from "../types/planLyrics";
import { norm, type PlanSong } from "../types/worshipPlan";
let lookup: PlanningResult | null = null;

// Runs inside the signed-in Planning window. Only interact with the library search
// and the exact title in Your Library. Never choose a SongSelect search result.
function libraryPage(path: string, title: string, action: string) {
  if (location.origin !== "https://planning.worshiptools.com") return null;
  const route = location.pathname.replace(/\/$/, "");
  if (
    route.startsWith(path + "/") &&
    /^[\w-]+$/.test(route.slice(path.length + 1))
  ) {
    return { body: document.body.innerText.slice(0, 65000) };
  }
  if (route !== path || !/Your Library/i.test(document.body.innerText))
    return null;
  const input = Array.from(document.querySelectorAll("input")).find(
    (el) => el.offsetWidth && /^search songs/i.test(el.placeholder),
  );
  if (!input) return null;
  if (action === "search") {
    const setter = Object.getOwnPropertyDescriptor(
      HTMLInputElement.prototype,
      "value",
    )?.set;
    if (!setter) return null;
    setter.call(input, title);
    input.dispatchEvent(new Event("input", { bubbles: true }));
    input.dispatchEvent(new Event("change", { bubbles: true }));
    return { searched: true };
  }
  if (input.value !== title || action !== "select") return null;
  const normal = (s: string) =>
    s
      .normalize("NFKC")
      .replace(/[’‘]/g, "'")
      .trim()
      .replace(/\s+/g, " ")
      .toLowerCase();
  const entries = Array.from(
    document.querySelectorAll<HTMLElement>(
      "a,span,strong,b,td,div,p,h3,h4,h5,h6",
    ),
  ).filter(
    (el) =>
      el.offsetWidth &&
      normal(el.innerText || "") === normal(title) &&
      !el.closest("button,label,nav,header,form"),
  );
  const hits = entries.filter(
    (el) => !entries.some((other) => other !== el && el.contains(other)),
  );
  if (hits.length !== 1) return null;
  const anchor = hits[0].closest("a");
  if (
    anchor &&
    (anchor.origin !== location.origin ||
      !anchor.pathname.startsWith(path + "/"))
  )
    return null;
  hits[0].click();
  return { clicked: true };
}

async function readLibrary(
  win: BrowserWindow,
  path: string,
  songs: PlanSong[],
  state: PlanningResult,
) {
  const pause = (ms: number) =>
    new Promise((resolve) => setTimeout(resolve, ms));
  const valid = () => picker === win && lookup === state && !win.isDestroyed();
  const done = new Set<string>();
  for (const song of songs) {
    if (!valid()) return;
    const key = norm(song.title);
    if (done.has(key)) continue;
    done.add(key);
    state.progress = "Searching Your Library · " + song.title;
    try {
      const run = (action: string) =>
        win.webContents.executeJavaScriptInIsolatedWorld(1234, [
          {
            code:
              "(" +
              libraryPage.toString() +
              ")(..." +
              JSON.stringify([path, song.title, action]) +
              ")",
          },
        ]);
      await Promise.race([win.loadURL(home + path), pause(6000)]);
      let action = "search";
      let previous = "";
      for (let i = 0; i < 19 && valid(); i++) {
        await pause(320);
        if (!valid()) return;
        const page = await run(action).catch(() => null);
        if (page?.searched) {
          action = "select";
          await pause(650);
        }
        if (page?.clicked) action = "read";
        if (page?.body) {
          const hit = songPage(page.body, song.title);
          if (hit && previous === hit.text) {
            for (const row of songs)
              if (norm(row.title) === key) row.lyrics = hit;
            break;
          }
          previous = hit?.text || "";
        }
      }
    } catch {
      /* Keep the title for local matching if Planning is unavailable. */
    }
  }
  if (valid()) {
    state.status = "ready";
    state.songs = songs;
    delete state.progress;
  }
}
