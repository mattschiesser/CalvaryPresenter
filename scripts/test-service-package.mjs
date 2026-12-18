import assert from "node:assert/strict"
import fs from "node:fs/promises"
import path from "node:path"
import { tmpdir } from "node:os"
import { randomUUID } from "node:crypto"
import { pack, unpack } from "../src/electron/serviceArchive.ts"
import { independentCopy } from "../src/types/servicePackage.ts"

const dir = await fs.mkdtemp(path.join(tmpdir(), "calvary-service-"))
const file = path.join(dir, "service.calvary")
try {
    const image = path.join(dir, "backdrop.jpg"),
        movie = path.join(dir, "warmup.mp4"),
        sound = path.join(dir, "cue.wav")
    const data = {
        project: {
            name: "Sunday",
            parent: "/",
            created: 1,
            shows: [{ id: "sec", type: "section", name: "Service" }, { id: "a" }, { id: movie, type: "video" }, { id: "a" }],
            calvaryLoops: { "Pre-service loop": { time: "10:45", minutes: 5, interval: 6, timed: true, opening: true } }
        },
        shows: {
            a: {
                name: "Reading",
                settings: { activeLayout: "main" },
                calvaryNotice: { both: true, seconds: 6 },
                slides: {
                    one: {
                        settings: { backgroundImage: image },
                        items: [{ type: "media", src: image }, { lines: [{ text: [{ value: "Reading", style: "font-size:60px;" }] }] }]
                    }
                },
                layouts: { main: { slides: [{ id: "one", audio: ["sound"] }, { id: "one" }] } },
                media: { sound: { path: sound } }
            }
        }
    }
    await assert.rejects(pack(data, file), (e) => [movie, image, sound].every((p) => e.message.includes(p)))
    await assert.rejects(fs.stat(file))
    await fs.writeFile(image, "image")
    await fs.writeFile(movie, Buffer.alloc(2100000, 42))
    await fs.writeFile(sound, "audio")
    assert.equal(await pack({ ...data, apiKey: "private-test-key" }, file), 3)
    const raw = await fs.readFile(file)
    assert(!raw.includes(dir) && !raw.includes("private-test-key"))
    for (const p of [image, movie, sound]) await fs.unlink(p)
    const imported = await unpack(file, dir)
    assert.deepEqual(imported.project.calvaryLoops, data.project.calvaryLoops)
    const slide = imported.shows.a.slides.one
    assert.equal(slide.settings.backgroundImage, slide.items[0].src)
    assert.equal(await fs.readFile(slide.items[0].src, "utf8"), "image")
    assert.equal(await fs.readFile(imported.shows.a.media.sound.path, "utf8"), "audio")
    assert.deepEqual(await fs.readFile(imported.project.shows[2].id), Buffer.alloc(2100000, 42))
    assert.deepEqual(imported.shows.a.layouts, data.shows.a.layouts)
    assert.deepEqual(imported.shows.a.calvaryNotice, data.shows.a.calvaryNotice)
    const a = independentCopy(imported, randomUUID),
        b = independentCopy(await unpack(file, dir), randomUUID)
    assert.notEqual(a.id, b.id)
    assert.notEqual(a.entries[0].show.name, b.entries[0].show.name)
    assert.equal(a.project.shows[1].id, a.project.shows[3].id)
    assert.notEqual(a.project.shows[1].id, b.project.shows[1].id)
    const before = await fs.readdir(dir)
    raw[raw.length - 33] ^= 1
    await fs.writeFile(file, raw)
    await assert.rejects(unpack(file, dir), /Checksum/)
    assert.deepEqual(await fs.readdir(dir), before)
    await fs.truncate(file, 45)
    await assert.rejects(unpack(file, dir))
    console.log("Transfer passed: missing files, timing, repeat isolation, offline media, checksum and truncation.")
    if (process.argv[2]) {
        const root = process.argv[2]
        const read = async (p) => JSON.parse(await fs.readFile(path.join(root, p), "utf8"))
        const project = Object.values((await read("Config/projects.json")).projects).find((p) => p.name === process.argv[3])
        assert(project, "Project not found")
        const shows = {}
        for (const f of (await fs.readdir(path.join(root, "Shows"))).filter((x) => x.endsWith(".show"))) {
            const [id, s] = await read("Shows/" + f)
            if (project.shows.some((x) => x.id === id)) shows[id] = s
        }
        await pack({ project, shows }, file)
        const copy = await unpack(file, dir)
        const second = path.join(dir, "second.calvary")
        const count = await pack(copy, second)
        assert((await fs.readFile(file)).equals(await fs.readFile(second)), "Second export differs")
        for (const [id, show] of Object.entries(shows)) {
            for (const [key, slide] of Object.entries(show.slides)) {
                const original = slide.settings.backgroundImage
                if (!original) continue
                const restored = copy.shows[id].slides[key].settings.backgroundImage
                assert.notEqual(original, restored)
                assert((await fs.readFile(original)).equals(await fs.readFile(restored)))
                copy.shows[id].slides[key].settings.backgroundImage = original
            }
        }
        console.log(count, "assets, byte-identical re-export")
        assert.deepEqual(copy.shows, shows)
        assert.deepEqual(copy.project.shows, project.shows)
        console.log("Local round trip passed:", project.shows.length, "items,", Object.keys(shows).length, "distinct shows.")
    }
} finally {
    await fs.rm(dir, { recursive: true, force: true })
}
