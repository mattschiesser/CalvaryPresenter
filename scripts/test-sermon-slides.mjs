import assert from "node:assert/strict"
import fs from "node:fs/promises"
import path from "node:path"
import { tmpdir } from "node:os"
import { block, compose, fillSermon, palettes, wrap } from "../src/frontend/components/show/sermonSlides.ts"
import { pack, unpack } from "../src/electron/serviceArchive.ts"
import { independentCopy } from "../src/types/servicePackage.ts"
import { sermonPosition } from "../src/types/sermon.ts"
import { destination } from "../src/frontend/components/show/servicePlan.ts"

let nextId = 0
const next = () => "item" + ++nextId
const measure = (text, size, bold) => text.length * size * (bold ? 0.58 : 0.53)
const section = (kind, text, source = "", citation = "") => ({ ...block(kind), text, source, citation })
const passage = Array.from(
    { length: 36 },
    (_, i) => i + 1 + "  This line of sample text tests a long reading with verse numbers and several lines per verse."
).join("\n")
const outline = [
    section("Title", "Born to Bear Witness to the Truth", "Advent · John 18:37"),
    section("Main point", "God is withholding good from me.", "Genesis 3"),
    section("Scripture", passage, "Reading 1:1–36 (fixture)", "Test translation credit"),
    section("Main point", "I can find satisfaction apart from God."),
    section("Quotation", "A quotation for testing the layout.", "Sample source"),
    section("Main point", "God is reluctant to receive me.", "John 6:37–40"),
    section("Application", "What keeps you from coming to Christ?")
]
const normalize = (t) => t.replace(/\s+/g, " ").trim()
for (const name of Object.keys(palettes)) {
    const { pages, errors } = compose(outline, name, measure)
    assert.deepEqual(errors, [])
    assert.deepEqual(
        pages.filter((p) => p.group.startsWith("Point")).map((p) => p.group),
        ["Point 1", "Point 2", "Point 3"]
    )
    const reading = pages.filter((p) => p.index === 2)
    assert(reading.length > 2)
    assert.equal(normalize(reading.flatMap((p) => p.boxes[0].rows).join(" ")), normalize(passage))
    for (const page of reading) {
        assert.match(page.boxes[0].rows[0], /^\d+ /)
        assert.equal(page.boxes[1].rows.join(" "), outline[2].source)
        assert.equal(page.boxes[2].rows.join(" "), outline[2].citation)
    }
    for (const page of pages) {
        let bottom = 0
        for (const b of page.boxes) {
            assert(b.y >= bottom)
            bottom = b.y + b.height
            assert(bottom < 1080)
            assert(b.rows.length * b.size * 1.25 <= b.height)
            for (const row of b.rows) assert(measure(row, b.size, b.bold) <= 1570)
        }
    }
}
assert.equal(wrap("x".repeat(300), 88, true, measure).join(""), "x".repeat(300))
assert.throws(() => fillSermon({}, [block("Title")], "Advent", "", measure, next), /Enter text/)
assert.throws(() => fillSermon({}, [section("Scripture", "Text")], "Advent", "", measure, next), /reference/)
assert.throws(() => fillSermon({}, [section("Quotation", "Line", "word ".repeat(80))], "Advent", "", measure, next), /Shorten/)
const dir = await fs.mkdtemp(path.join(tmpdir(), "calvary-sermon-"))
try {
    const bg = path.join(dir, "background.jpg")
    await fs.writeFile(bg, "test image bytes")
    const show = {
        name: "Born To",
        layouts: { default: { slides: [] } },
        settings: { activeLayout: "default" },
        slides: {},
        media: {},
        meta: {}
    }
    fillSermon(show, outline, "Advent", bg, measure, next)
    assert.equal(show.meta.copyright, outline[2].citation)
    assert.equal(show.layouts.default.slides.length, Object.keys(show.slides).length)
    const project = {
        name: "Advent",
        shows: [
            { id: "section", type: "section", name: "Sermon" },
            { id: "slot", type: "show_placeholder" },
            { id: "closing", type: "section", name: "Closing" }
        ]
    }
    const place = destination(project.shows, "slot")
    assert(place.replacePlaceholder)
    project.shows.splice(place.index, 1, { id: "sermon", type: "show" })
    const file = path.join(dir, "test.calvary")
    assert.equal(await pack({ project, shows: { sermon: show } }, file), 1)
    await fs.unlink(bg)
    const imported = independentCopy(await unpack(file, dir), next)
    const entry = imported.entries[0]
    assert.equal(sermonPosition(imported.project.shows, entry.id, 1), "start")
    assert.deepEqual(entry.show.layouts, show.layouts)
    for (const [key, slide] of Object.entries(entry.show.slides)) {
        assert.deepEqual(slide.items, show.slides[key].items)
        assert.equal(await fs.readFile(slide.settings.backgroundImage, "utf8"), "test image bytes")
    }
    console.log(
        Object.keys(show.slides).length,
        "slides passed: Advent, long reading, page geometry, native text, transfer, recording position."
    )
} finally {
    await fs.rm(dir, { recursive: true, force: true })
}
