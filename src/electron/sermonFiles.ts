import { shell } from "electron"
import fs from "fs"
import path from "path"
import { execFile } from "child_process"
import { promisify } from "util"
import { getDataFolderPath } from "./utils/files"
import { resolveFfmpegPath } from "./streaming/ffmpegManager"
import type { SermonRequest, SermonResult, SermonMeta, Take } from "../types/sermon"

function header(bytes: number, rate: number) {
    const h = Buffer.alloc(44)
    h.write("RIFF")
    h.writeUInt32LE(36 + bytes, 4)
    h.write("WAVEfmt ", 8)
    h.writeUInt32LE(16, 16)
    h.writeUInt16LE(1, 20)
    h.writeUInt16LE(1, 22)
    h.writeUInt32LE(rate, 24)
    h.writeUInt32LE(rate * 2, 28)
    h.writeUInt16LE(2, 32)
    h.writeUInt16LE(16, 34)
    h.write("data", 36)
    h.writeUInt32LE(bytes, 40)
    return h
}
const valid = /^\d{13}-[a-f0-9-]{36}$/
const next = new Map<string, number>()
function clean(m: SermonMeta) {
    const { title, series, speaker, date, tags, description } = m
    const meta = { title, series, speaker, date, tags, description }
    if (Object.values(meta).some((v) => typeof v !== "string" || v.length > 8000 || v.includes("\0")))
        throw Error("Invalid sermon details.")
    return meta
}
export async function sermonFiles(req: SermonRequest, allowed: boolean, launch?: (take: Take) => Promise<void>): Promise<SermonResult> {
    if (!allowed) return { error: "Use the main presenter window." }
    try {
        const dir = getDataFolderPath("recordings", "Sermons")
        const file = (id: string, ext: string) => path.join(dir, id + "." + ext)
        function read(id: string): Take {
            const wav = file(id, "wav")
            const meta = clean(JSON.parse(fs.readFileSync(file(id, "json"), "utf8")))
            const fd = fs.openSync(wav, "r")
            const h = Buffer.alloc(44)
            try {
                fs.readSync(fd, h, 0, 44, 0)
            } finally {
                fs.closeSync(fd)
            }
            const seconds = h.readUInt32LE(40) / h.readUInt32LE(28)
            if (!Number.isFinite(seconds) || seconds <= 0) throw Error("Recording is empty.")
            return { id, meta, seconds, path: wav, mp3: fs.existsSync(file(id, "mp3")) ? file(id, "mp3") : undefined }
        }
        if (req.op === "list") {
            const takes: Take[] = []
            for (const name of fs.readdirSync(dir).sort().reverse()) {
                const id = name.slice(0, -5)
                if (!name.endsWith(".json") || !valid.test(id)) continue
                try {
                    takes.push(read(id))
                } catch {
                    continue
                }
            }
            return { takes }
        }
        const id = req.id
        if (!valid.test(id)) throw Error("Invalid recording ID.")
        const wav = file(id, "wav")
        const json = file(id, "json")
        if (req.op === "append") {
            const pcm = Buffer.from(req.pcm)
            if (
                !Number.isInteger(req.rate) ||
                req.rate < 8000 ||
                req.rate > 192000 ||
                !pcm.length ||
                pcm.length > 65536 ||
                pcm.length % 2
            )
                throw Error("Invalid recording format.")
            if (req.sequence !== (next.get(id) ?? 0)) throw Error("Audio chunk out of order.")
            if (!req.sequence) {
                fs.writeFileSync(json, JSON.stringify(clean(req.meta), null, 2), { flag: "wx" })
                fs.writeFileSync(wav, header(0, req.rate), { flag: "wx" })
            }
            // Update the WAV length after every block so interrupted recordings remain playable.
            const fd = fs.openSync(wav, "r+")
            try {
                const offset = fs.fstatSync(fd).size
                if (offset + pcm.length >= 0xffffffff) throw Error("WAV size limit reached.")
                if (fs.writeSync(fd, pcm, 0, pcm.length, offset) !== pcm.length) throw Error("Short audio write.")
                fs.writeSync(fd, header(offset - 44 + pcm.length, req.rate), 0, 44, 0)
            } finally {
                fs.closeSync(fd)
            }
            next.set(id, req.sequence + 1)
            return {}
        }
        const take = read(id)
        if (req.op === "logos") {
            if (!launch || !take.mp3) return { error: "Prepare the MP3 before opening Logos." }
            await launch(take)
            return {}
        }
        if (req.op === "reveal") {
            shell.showItemInFolder(take.mp3 || wav)
            return {}
        }
        const m = clean(req.meta)
        fs.writeFileSync(json + ".tmp", JSON.stringify(m, null, 2))
        fs.renameSync(json + ".tmp", json)
        if (req.op === "mp3") {
            const bin = await resolveFfmpegPath()
            if (!bin) return { error: "Install FFmpeg to prepare an MP3. Your WAV is saved." }
            const temp = file(id, "partial.mp3")
            await promisify(execFile)(bin, [
                "-nostdin",
                "-v",
                "error",
                "-y",
                "-i",
                wav,
                "-codec:a",
                "libmp3lame",
                "-b:a",
                "128k",
                "-metadata",
                "title=" + m.title,
                "-metadata",
                "artist=" + m.speaker,
                "-metadata",
                "album=" + m.series,
                "-metadata",
                "date=" + m.date,
                "-metadata",
                "genre=" + m.tags,
                "-metadata",
                "comment=" + m.description,
                temp
            ])
            fs.renameSync(temp, file(id, "mp3"))
        }
        return { take: read(id) }
    } catch (e) {
        return { error: req.op === "mp3" ? "MP3 export failed. Check FFmpeg and free space. Your WAV is unchanged." : String(e) }
    }
}
