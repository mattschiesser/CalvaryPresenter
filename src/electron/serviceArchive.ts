import fs from "node:fs/promises"
import path from "node:path"
import { createHash, randomUUID } from "node:crypto"
import type { ServiceData } from "../types/servicePackage"

// CAL1, 32-bit manifest length, UTF-8 JSON, ordered raw media, SHA-256 trailer.
const limit = 32 * 1024 * 1024
const extension = /^\.(png|jpg|jpeg|webp|gif|bmp|tiff?|avif|mp4|m4v|mov|webm|mkv|avi|mpg|mpeg|wmv|mp3|aac|wav|m4a|ogg|flac|opus|pdf|pptx?)$/
type Asset = { ext: string; size: number }
function check(ok: unknown, reason = "Invalid or damaged service package."): asserts ok {
    if (!ok) throw Error(reason)
}
function clean(key: string, value: any) {
    check(!["__proto__", "prototype", "constructor"].includes(key))
    if (
        /^(apiKey|token|accessToken|refreshToken|password|cookies?|session|credentials|sourcePath|cloud|providerItemId|providerHash|origin|midi|customAction|recordingDevice|outputSettings|recording|mics|mixerSettings|access_token|refresh_token|authorization)$/i.test(
            key
        )
    )
        return undefined
    if (["slideActions", "overlays", "customFonts", "effects"].includes(key) && value?.length)
        throw Error("Remove external actions, overlays, effects or custom fonts before transfer.")
    return value
}

// The same traversal creates portable references and restores them on the destination.
function remap(data: ServiceData, file: (p: string) => string) {
    const { project, shows } = data
    check(typeof project.name === "string" && Array.isArray(project.shows) && shows && !Array.isArray(shows))
    check(!project.timeline, "Timeline projects cannot be transferred yet.")
    const used = new Set<string>()
    for (const item of project.shows) {
        check(typeof item.id === "string")
        const type = item.type || "show"
        if (type === "show") {
            check(Object.hasOwn(shows, item.id), "Missing show: " + (item.name || item.id))
            used.add(item.id)
        } else if (["video", "audio", "image", "pdf", "ppt"].includes(type)) item.id = file(item.id)
        else check(["section", "show_placeholder"].includes(type), "Unsupported service item: " + type)
    }
    check(used.size === Object.keys(shows).length)
    for (const show of Object.values(shows)) {
        check(
            typeof show.name === "string" && show.settings && show.layouts && show.slides && show.layouts[show.settings.activeLayout],
            "Missing show layout: " + show.name
        )
        const media = show.media || {}
        for (const m of Object.values(media)) {
            const original = m.path || m.id
            check(original, "Missing media in " + show.name)
            const p = file(original)
            if (m.id === original) m.id = p
            m.path = p
        }
        for (const layout of Object.values(show.layouts)) {
            check(!layout.timeline, "Remove the timeline from " + show.name + " before transfer.")
            for (const slide of layout.slides) {
                check(Object.hasOwn(show.slides, slide.id), "Missing slide in " + show.name)
                for (const key of Object.keys(slide.children || {}))
                    check(Object.hasOwn(show.slides, key), "Missing child slide in " + show.name)
                for (const ref of [slide, ...Object.values(slide.children || {})]) {
                    for (const key of [ref.background, ...(ref.audio || [])])
                        if (key) check(Object.hasOwn(media, key), "Missing media reference in " + show.name)
                }
            }
        }
        for (const slide of Object.values(show.slides)) {
            if (slide.settings?.backgroundImage) slide.settings.backgroundImage = file(slide.settings.backgroundImage)
            for (const item of slide.items) if (item.type === "media" && item.src) item.src = file(item.src)
        }
    }
}
async function write(h: fs.FileHandle, b: Buffer) {
    for (let pos = 0; pos < b.length;) {
        const { bytesWritten } = await h.write(b, pos, b.length - pos, null)
        check(bytesWritten, "Could not write package.")
        pos += bytesWritten
    }
}
async function read(h: fs.FileHandle, n: number) {
    const b = Buffer.alloc(n)
    for (let pos = 0; pos < n;) {
        const { bytesRead } = await h.read(b, pos, n - pos, null)
        check(bytesRead)
        pos += bytesRead
    }
    return b
}
export async function pack(input: ServiceData, target: string) {
    const data: ServiceData = JSON.parse(JSON.stringify(input, clean))
    const paths = new Map<string, number>()
    remap(data, (p) => {
        if (!paths.has(p)) paths.set(p, paths.size)
        return "@" + paths.get(p)
    })
    const missing: string[] = [],
        assets: Asset[] = []
    for (const p of paths.keys()) {
        const ext = path.extname(p).toLowerCase()
        const stat = await fs.lstat(p).catch(() => null)
        if (!path.isAbsolute(p) || !extension.test(ext) || !stat?.isFile() || !stat.size || /[\\/]Recordings[\\/]Sermons[\\/]/i.test(p))
            missing.push(p)
        else assets.push({ ext, size: stat.size })
    }
    check(!missing.length, "Missing or unsupported media:\n" + missing.join("\n"))
    const json = Buffer.from(JSON.stringify({ data, assets }))
    check(json.length <= limit, "Service metadata exceeds 32 MB.")
    const header = Buffer.from("CAL1....")
    header.writeUInt32LE(json.length, 4)
    const hash = createHash("sha256")
    const temp = target + "." + randomUUID() + ".part"
    const out = await fs.open(temp, "wx")
    try {
        try {
            for (const b of [header, json]) {
                hash.update(b)
                await write(out, b)
            }
            for (const [p, i] of paths) {
                let size = 0
                for await (const chunk of (await fs.open(p)).createReadStream({
                    highWaterMark: 1024 * 1024
                })) {
                    size += chunk.length
                    hash.update(chunk)
                    await write(out, chunk)
                }
                check(size === assets[i].size, "Media changed during export. Try again.")
            }
            await write(out, hash.digest())
            await out.sync()
        } finally {
            await out.close()
        }
        await fs.rename(temp, target)
        return assets.length
    } catch (e) {
        await fs.rm(temp, { force: true })
        throw e
    }
}
export async function unpack(source: string, root: string) {
    const h = await fs.open(source)
    try {
        const header = await read(h, 8),
            n = header.readUInt32LE(4)
        check(header.toString("ascii", 0, 4) === "CAL1" && n <= limit)
        const json = await read(h, n)
        const hash = createHash("sha256").update(header).update(json)
        const { data, assets }: { data: ServiceData; assets: Asset[] } = JSON.parse(json.toString(), clean)
        check(Array.isArray(assets) && assets.length <= 10000)
        let total = n + 40
        for (const a of assets) {
            check(typeof a.ext === "string" && extension.test(a.ext) && Number.isSafeInteger(a.size) && a.size > 0)
            total += a.size
        }
        check(total === (await h.stat()).size)
        const folder = path.join(root, randomUUID())
        const files = assets.map((a, i) => path.join(folder, i + a.ext))
        const used = new Set<string>()
        remap(data, (key) => {
            check(/^@(0|[1-9]\d*)$/.test(key) && files[Number(key.slice(1))])
            used.add(key)
            return files[Number(key.slice(1))]
        })
        check(used.size === assets.length)
        if (files.length) await fs.mkdir(folder)
        try {
            for (const [i, a] of assets.entries()) {
                const out = await fs.open(files[i], "wx")
                try {
                    for (let left = a.size; left > 0;) {
                        const b = await read(h, Math.min(left, 1024 * 1024))
                        hash.update(b)
                        await write(out, b)
                        left -= b.length
                    }
                } finally {
                    await out.close()
                }
            }
            check(hash.digest().equals(await read(h, 32)), "Checksum failed. Copy the package again.")
            return data
        } catch (e) {
            if (files.length) await fs.rm(folder, { recursive: true, force: true })
            throw e
        }
    } finally {
        await h.close()
    }
}
