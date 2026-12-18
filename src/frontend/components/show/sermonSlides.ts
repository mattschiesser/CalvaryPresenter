import type { Show, Item } from "../../../types/Show"

export const kinds = ["Title", "Main point", "Scripture", "Quotation", "Application"] as const
type Kind = (typeof kinds)[number]
export type Block = { kind: Kind; text: string; source: string; citation: string }
export const block = (kind: Kind): Block => ({ kind, text: "", source: "", citation: "" })
export type Measure = (s: string, size: number, bold: boolean) => number
export type Box = { rows: string[]; y: number; height: number; size: number; color: string; bold: boolean; left: boolean }
export type Page = { group: string; boxes: Box[]; index: number }
export const palettes = {
    Advent: { base: "#102239", accent: "#f4ce86" },
    Paper: { base: "#252420", accent: "#e9d6b6" },
    Midnight: { base: "#0b1321", accent: "#89d6ff" }
}
export type Palette = keyof typeof palettes

export function wrap(text: string, size: number, bold: boolean, measure: Measure) {
    const lines: string[] = []
    for (const paragraph of text.trim().split(/\r?\n/)) {
        let line = ""
        for (const word of paragraph.split(/\s+/).filter(Boolean)) {
            if (line && measure(line + " " + word, size, bold) > 1570) {
                lines.push(line)
                line = ""
            }
            if (measure(word, size, bold) > 1570) {
                for (const char of word) {
                    if (measure(line + char, size, bold) > 1570) {
                        lines.push(line)
                        line = ""
                    }
                    line += char
                }
            } else line += (line ? " " : "") + word
        }
        if (line) lines.push(line)
    }
    return lines
}

// Keep a verse on one screen when possible. Only split a verse longer than a screen.
function readingPages(text: string, measure: Measure) {
    const pages: string[][] = []
    let current: string[] = []
    for (const verse of text.trim().split(/\r?\n/)) {
        const lines = wrap(verse, 64, false, measure)
        if (current.length && current.length + lines.length > 7) {
            pages.push(current)
            current = []
        }
        while (lines.length > 7) {
            const count = Math.ceil(lines.length / Math.ceil(lines.length / 7))
            pages.push(lines.splice(0, count))
        }
        current.push(...lines)
    }
    if (current.length || !pages.length) pages.push(current)
    return pages
}

export function compose(blocks: Block[], theme: Palette, measure: Measure) {
    const pages: Page[] = []
    const errors: string[] = []
    let point = 0
    blocks.forEach((b, index) => {
        const title = b.kind === "Title",
            scripture = b.kind === "Scripture",
            quote = b.kind === "Quotation"
        const left = scripture || quote
        const group = b.kind === "Main point" ? "Point " + ++point : b.kind
        const label = title ? b.source.trim() : scripture ? "" : quote ? "" : b.kind === "Application" ? "APPLICATION" : "POINT " + point
        const footer = title ? "" : b.source.trim()
        const accent = palettes[theme].accent
        const size = title ? 106 : left ? 64 : 88
        const rows = wrap(b.text, size, !left, measure)
        const limit = title ? 4 : left ? 7 : 5
        const heads = wrap(label, 46, true, measure)
        const refs = wrap(footer, 46, true, measure)
        const credit = wrap(b.citation, 30, false, measure)
        if (!rows.length) errors.push("Enter text for " + group + " (section " + (index + 1) + ").")
        if (scripture && !footer) errors.push("Include a Scripture reference and translation.")
        if (heads.length > 2 || refs.length > 2 || credit.length > 2)
            errors.push("Shorten the source or attribution in section " + (index + 1) + ".")
        const reading = scripture ? readingPages(b.text, measure) : null
        const total = reading?.length ?? Math.max(1, Math.ceil(rows.length / limit))
        let start = 0
        for (let n = 0; n < total; n++) {
            const count = Math.ceil((rows.length - start) / (total - n))
            const boxes: Box[] = []
            const add = (lines: string[], y: number, height: number, font: number, color: string, bold: boolean) => {
                if (lines.length) boxes.push({ rows: lines, y, height, size: font, color, bold, left })
            }
            if (heads.length) add(heads, 85, 135, 46, accent, true)
            add(reading?.[n] ?? rows.slice(start, start + count), left ? 90 : 225, left ? 680 : 580, size, "#ffffff", !left)
            add(refs, 815, 130, 46, accent, true)
            add(credit, 945, 86, 30, "#e3e8f0", false)
            pages.push({ group: group + (total > 1 ? " " + (n + 1) + "/" + total : ""), boxes, index })
            start += count
        }
    })
    return { pages, errors }
}

function toItem(box: Box): Item {
    return {
        type: "text",
        style: "top:" + box.y + "px;left:145px;height:" + box.height + "px;width:1630px;",
        align: "align-items:center;justify-content:center;",
        lines: box.rows.map((value) => ({
            align: "text-align:" + (box.left ? "left" : "center") + ";",
            text: [
                {
                    value,
                    style:
                        "font-family:Arial;font-size:" +
                        box.size +
                        "px;color:" +
                        box.color +
                        ";font-weight:" +
                        (box.bold ? 700 : 400) +
                        ";text-shadow:0 3px 9px #000000;"
                }
            ]
        }))
    }
}

export function fillSermon(show: Show, blocks: Block[], theme: Palette, background: string, measure: Measure, next: () => string) {
    const { pages, errors } = compose(blocks, theme, measure)
    if (errors.length) throw Error(errors[0])
    if (!pages.length) throw Error("Add a sermon section first.")
    const credits = [...new Set(blocks.map((b) => b.citation).filter(Boolean))]
    if (credits.length) show.meta.copyright = credits.join(" · ")
    const layout = show.layouts[show.settings.activeLayout]
    for (const page of pages) {
        const id = next()
        show.slides[id] = {
            group: page.group,
            color: null,
            notes: "",
            settings: background ? { backgroundImage: background } : { color: palettes[theme].base },
            items: page.boxes.map(toItem)
        }
        layout.slides.push({ id })
    }
}
