import assert from "node:assert/strict"
import fs from "node:fs"
import path from "node:path"
import { tmpdir } from "node:os"
import { stripTypeScriptTypes } from "node:module"
import { promisify } from "node:util"
import { recordingCue, sermonPosition } from "../src/types/sermon.ts"

const section = (name) => ({ id: name, type: "section", name })
const items = [section("Announcements"), { id: "a" }, section(" Sermon "), { id: "a" }, { id: "b" }, section("Closing"), { id: "c" }]
const pos = (id, i) => sermonPosition(items, id, i)
assert.equal(pos("a"), "ambiguous")
assert.equal(pos("a", 1), "stop")
assert.equal(pos("a", 3), "start")
assert.equal(recordingCue(false, false, true, true, pos("b")), "hold")
assert.equal(recordingCue(true, false, false, true, pos("b")), "hold")
assert.equal(recordingCue(true, false, true, true, pos("b")), "start")
for (const id of ["a", "b", "", "temp"]) assert.equal(recordingCue(true, true, true, true, pos(id)), "hold")
assert.equal(recordingCue(true, true, true, true, pos("c")), "stop")
assert.equal(recordingCue(true, true, false, true, pos("b")), "stop")
assert.equal(recordingCue(true, true, true, false, pos("b")), "stop")
const source = (p) => fs.readFileSync(new URL(p, import.meta.url), "utf8")
let processor
const messages = []
new Function("AudioWorkletProcessor", "registerProcessor", "sampleRate", source("../public/sermon-pcm.js"))(
    class {
        port = { postMessage: (m) => messages.push(m) }
    },
    (name, C) => {
        processor = new C()
    },
    48000
)
const send = (data) => processor.port.onmessage({ data })
send(1)
const block = () => processor.process([[new Float32Array(128).fill(-1), new Float32Array(128).fill(0.5)]])
for (let n = 0; n < 160; n++) block()
assert.ok(messages.every((m) => m.peak === 0.5 && m.channels === 2))
send("start")
for (let n = 0; n < 129; n++) block()
send("stop")
block()
assert.equal(messages.at(-1).done, true)
const chunks = messages.filter((m) => m.pcm)
assert.deepEqual(
    chunks.map((c) => c.pcm.byteLength),
    [32768, 256]
)
assert.ok(chunks.every((c) => new Int16Array(c.pcm).every((v) => v === 16384)))
const dir = fs.mkdtempSync(path.join(tmpdir(), "sermon-test-"))
try {
    const js = stripTypeScriptTypes(
        source("../src/electron/sermonFiles.ts")
            .replace(/^import .*$/gm, "")
            .replace("export async", "async")
    )
    const run = new Function("fs", "path", "getDataFolderPath", "resolveFfmpegPath", "promisify", js + "\nreturn sermonFiles")(
        fs,
        path,
        () => dir,
        () => null,
        promisify
    )
    const id = Date.now() + "-" + crypto.randomUUID()
    const meta = { title: "Sermon", series: "Advent", date: "2026-12-20", speaker: "Speaker", tags: "John", description: "" }
    const append = (sequence) => run({ id, meta, op: "append", sequence, rate: 48000, pcm: chunks[sequence].pcm }, true)
    assert.ok((await run({ op: "list" }, false)).error)
    assert.ok((await run({ op: "save", id: "../wrong", meta }, true)).error)
    assert.ok((await append(1)).error)
    assert.deepEqual(await append(0), {})
    assert.ok((await append(0)).error)
    assert.equal((await run({ op: "list" }, true)).takes[0].seconds, 16384 / 48000)
    assert.deepEqual(await append(1), {})
    const updated = { ...meta, title: "Revised" }
    const { take } = await run({ op: "save", id, meta: updated }, true)
    assert.equal(take.seconds, 16512 / 48000)
    const wav = fs.readFileSync(take.path)
    assert.equal(wav.readUInt32LE(40), wav.length - 44)
    assert.equal(wav.readUInt32LE(4), wav.length - 8)
    assert.equal(wav.readInt16LE(44), 16384)
    assert.deepEqual((await run({ op: "list" }, true)).takes[0].meta, updated)
    assert.match((await run({ op: "mp3", id, meta: updated }, true)).error, /FFmpeg/)
    assert.deepEqual(fs.readFileSync(take.path), wav)
} finally {
    fs.rmSync(dir, { recursive: true })
}
console.log("Sermon cues, channel isolation, flush, WAV recovery and metadata passed")
