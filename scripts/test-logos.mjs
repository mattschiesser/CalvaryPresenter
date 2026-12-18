import assert from "node:assert/strict"
import { churchPicker, episodes, newEpisode } from "../src/electron/logosFeed.ts"
import { draftForm } from "../src/electron/logosForm.ts"

const picker = "https://amber.faithlife.com/embed/9212996?ssi=1&pickerMode=asset"
assert.ok(churchPicker(picker))
for (const url of [picker.replace("9212996", "222"), picker.replace("com/", "com.fake/"), picker.replace("asset", "other"), ""])
    assert.ok(!churchPicker(url))
const xml = `<rss><channel><title><![CDATA[Calvary Baptist Church]]></title><link>https://sermons.logos.com/profile/9212996</link><item><title><![CDATA[Born to: Serve]]></title><link>https://sermons.logos.com/sermons/1903772</link><enclosure type="audio/mpeg" url="https://example.com/test.mp3"/><itunes:duration>2624</itunes:duration></item></channel></rss>`
const rows = episodes(xml)
const old = new Set(rows.map((r) => r.link))
assert.equal(newEpisode(rows, old, "Born to: Serve", 2624), null)
assert.equal(newEpisode(rows, new Set(), "Born to: Serve", 440), null)
assert.equal(newEpisode(rows, new Set(), " Born TO: serve ", 2623).link, rows[0].link)
assert.equal(newEpisode([...rows, ...rows], new Set(), "Born to: Serve", 2624), null)
assert.throws(() => episodes(xml.replace("9212996", "999")))
assert.throws(() => episodes(xml.replace("audio/mpeg", "text/html")))
assert.throws(() => episodes("<!DOCTYPE rss>" + xml))

let clicked = 0
const button = (label, innerText) => ({
    parentElement: { innerText: label + "\n" + innerText },
    innerText,
    click() {
        assert.equal(this.innerText, "Add files")
        clicked++
    }
})
const buttons = [
    button("Publish as", "Calvary Baptist Church"),
    button("Publication status", "Draft"),
    button("Files", "Add files"),
    button("", "Save")
]
class Input {
    constructor(name, depth) {
        let parent = { innerText: name }
        while (--depth > 0) parent = { parentElement: parent, innerText: "" }
        this.parentElement = parent
    }
    get value() {
        return this.text || ""
    }
    set value(text) {
        this.text = text
    }
    focus() {}
    blur() {}
    dispatchEvent(event) {
        assert.ok(["input", "change"].includes(event.type))
    }
}
const fields = ["Title", "Speaker", "Sermon series", "Date presented", "Tags", "Description"].map(
    (name, i) => new Input(name, [1, 2, 2, 4, 1, 1][i])
)
const run = new Function("location", "document", "HTMLInputElement", "return (" + draftForm.toString() + ")")(
    { origin: "https://sermons.logos.com", pathname: "/sermons/new" },
    { querySelectorAll: (s) => (s === "button" ? buttons : fields) },
    Input
)
const meta = { title: "Born to: Serve", speaker: "Matt", series: "Born To", date: "2026-12-20", tags: "Bible", description: "Mark" }
buttons[0].innerText = "Personal"
assert.match(run(meta, true), /Choose/)
buttons[0].innerText = "Calvary Baptist Church"
buttons[1].innerText = "Published"
assert.match(run(meta, false), /Draft/)
assert.equal(fields[0].value, "")
buttons[1].innerText = "Draft"
assert.match(run(meta, false), /Review/)
assert.deepEqual(
    fields.map((f) => f.value),
    [meta.title, meta.speaker, meta.series, "Sun, December 20th, 2026", meta.tags, meta.description]
)
fields[0].value = "Manual"
assert.match(run(meta, false), /Title/)
assert.equal(fields[0].value, "Manual")
run(meta, true)
assert.equal(clicked, 1)
console.log("Logos draft fields, church picker guards, old and ambiguous RSS entries passed")
