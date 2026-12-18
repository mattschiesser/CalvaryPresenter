import { app, BrowserWindow, WebContentsView, session, shell, nativeImage, net } from "electron"
import path from "path"
import { draftForm } from "./logosForm"
import { churchPicker, episodes, feedURL, newEpisode } from "./logosFeed"
import type { Take } from "../types/sermon"

const upload = "https://sermons.logos.com/sermons/new"
const partition = "persist:calvary-logos"
let active: BrowserWindow | null = null
function allowed(url: string) {
    try {
        const u = new URL(url)
        return u.protocol === "https:" && !u.port && !u.username && !u.password && /(^|\.)(logos|faithlife)\.com$/.test(u.hostname)
    } catch {
        return false
    }
}
async function readFeed() {
    const response = await net.fetch(feedURL, {
        credentials: "omit",
        cache: "no-store",
        redirect: "error",
        signal: AbortSignal.timeout(15000)
    })
    if (!response.ok) throw Error("Feed unavailable")
    return episodes(await response.text())
}
export async function openPublisher(parent: BrowserWindow, take: Take) {
    const file = take.mp3
    if (!file) throw Error("Prepare an MP3 first.")
    if (active && !active.isDestroyed()) {
        active.focus()
        throw Error("Finish or close the existing Logos window first.")
    }
    const ses = session.fromPartition(partition)
    ses.setPermissionCheckHandler(() => false)
    ses.setPermissionRequestHandler((_wc, _p, cb) => cb(false))
    const safe = { sandbox: true, nodeIntegration: false, contextIsolation: true, webSecurity: true }
    const win = new BrowserWindow({
        parent,
        width: 1200,
        height: 880,
        minWidth: 900,
        minHeight: 560,
        show: false,
        webPreferences: { ...safe, preload: path.join(__dirname, "logosPreload.js") }
    })
    active = win
    const bar = win.webContents
    bar.on("will-navigate", (e) => e.preventDefault())
    bar.setWindowOpenHandler(() => ({ action: "deny" }))
    const view = new WebContentsView({ webPreferences: { ...safe, partition } })
    const web = view.webContents
    win.contentView.addChildView(view)
    function resize() {
        const [width, height] = win.getContentSize()
        view.setBounds({ x: 0, y: 132, width, height: Math.max(1, height - 132) })
    }
    resize()
    win.on("resize", resize)
    web.on("will-navigate", (e, url) => {
        if (!allowed(url)) e.preventDefault()
    })
    web.on("will-redirect", (e, url, _inPlace, main) => {
        if (main && !allowed(url)) e.preventDefault()
    })
    function update(code: string) {
        if (!bar.isDestroyed()) void bar.executeJavaScript(code).catch(() => {})
    }
    function status(message: string) {
        update('document.getElementById("status").textContent=' + JSON.stringify(message))
    }
    function load(url: string) {
        void web.loadURL(url).catch(() => status("Unable to load Logos. Check the connection and select New sermon to retry."))
    }
    // Support sign-in windows without navigating away from the draft.
    web.setWindowOpenHandler(({ url }) =>
        allowed(url)
            ? {
                  action: "allow",
                  overrideBrowserWindowOptions: { parent: win, webPreferences: { ...safe, partition, preload: undefined } }
              }
            : { action: "deny" }
    )
    web.on("did-create-window", (child) => {
        child.webContents.setWindowOpenHandler(() => ({ action: "deny" }))
        child.webContents.on("will-navigate", (e, url) => {
            if (!allowed(url)) e.preventDefault()
        })
    })
    const before = readFeed()
        .then((rows) => new Set(rows.map((r) => r.link)))
        .catch(() => null)
    let checking = false
    async function check() {
        if (checking) return
        checking = true
        status("Checking Calvary’s public podcast feed…")
        try {
            const baseline = await before
            if (!baseline) {
                status("Initial feed check failed. Verify the episode manually in the public RSS feed.")
                return
            }
            const match = newEpisode(await readFeed(), baseline, take.meta.title, take.seconds)
            status(
                match
                    ? "New MP3 listed in Calvary’s feed · " + match.link
                    : "No new match yet. Check the title and duration, then retry in a few minutes. Avoid duplicate uploads."
            )
        } catch {
            status("Could not read the podcast feed. Check your connection and try again.")
        } finally {
            checking = false
        }
    }
    function picker() {
        return !web.isDestroyed() && web.getURL().split(/[?#]/)[0] === upload && web.mainFrame.frames.some((f) => churchPicker(f.url))
    }
    let enabled = false
    const timer = setInterval(() => {
        const ready = picker()
        if (ready !== enabled) {
            enabled = ready
            update('document.getElementById("drag").disabled=' + !ready)
        }
    }, 500)
    win.once("closed", () => {
        clearInterval(timer)
        if (!web.isDestroyed()) web.close({ waitForBeforeUnload: false })
        if (active === win) active = null
    })
    const icon = nativeImage.createFromPath(path.join(app.getAppPath(), "public", "icon.png")).resize({ width: 32, height: 32 })
    bar.ipc.on("calvary-logos", async (e, cmd) => {
        if (e.senderFrame !== bar.mainFrame || web.isDestroyed()) return
        try {
            if (cmd === "drag") {
                if (picker()) bar.startDrag({ file, icon })
                else status("Open Calvary’s Group Files picker before dragging audio.")
            } else if (cmd === "reveal") shell.showItemInFolder(file)
            else if (cmd === "check") await check()
            else if (cmd === "new") {
                if (web.getURL().split(/[?#]/)[0] === upload && !web.isCrashed())
                    status("Already on New sermon. Review your draft before leaving.")
                else load(upload)
            } else if (cmd === "files" || cmd === "fill") {
                if (web.getURL().split(/[?#]/)[0] !== upload) {
                    status("Sign in, then open New sermon.")
                    return
                }
                const script =
                    "(" + draftForm.toString() + ")(" + JSON.stringify(cmd === "fill" ? take.meta : {}) + "," + (cmd === "files") + ")"
                status(await web.executeJavaScriptInIsolatedWorld(721, [{ code: script }], true))
            }
        } catch {
            status("Could not complete that step. Use Show MP3 and review the fields manually.")
        }
    })
    try {
        await win.loadFile("public/logos.html")
        update('document.getElementById("name").textContent=' + JSON.stringify(take.meta.date + " · " + take.meta.title))
        win.show()
        load(upload)
    } catch (err) {
        win.destroy()
        throw err
    }
}
