import type { ProjectShowRef } from "../../../types/Projects"

export const pre = "Pre-service loop", post = "Post-service loop"

export function section(items: ProjectShowRef[], name: string) {
    const start = items.findIndex(x => x.type === "section" && x.name === name)
    if (start < 0) return []
    const list: ProjectShowRef[] = []
    for (const item of items.slice(start + 1)) {
        if (item.type === "section") break
        if (!item.muted && item.type !== "show_placeholder") list.push(item)
    }
    return list
}

export function destination(items: ProjectShowRef[], target: string) {
    if (!target) return { index: items.length, replacePlaceholder: false }
    const i = items.findIndex(x => x.id === target && (x.type === "show_placeholder" || x.type === "section"))
    if (i < 0) throw Error("The selected location changed. Choose another location.")
    if (items[i].type === "show_placeholder") return { index: i, replacePlaceholder: true }
    const next = items.findIndex((x, j) => j > i && x.type === "section")
    return { index: next < 0 ? items.length : next, replacePlaceholder: false }
}

export function pages(text: string) {
    return text.trim().split(/\r?\n\s*\n/).filter(Boolean).flatMap(block => {
        const rows: string[] = []
        for (const line of block.split(/\r?\n/)) {
            let row = ""
            for (const word of line.trim().split(/\s+/)) {
                if (row && row.length + word.length >= 36) { rows.push(row); row = "" }
                row += (row ? " " : "") + word
            }
            if (row) rows.push(row)
        }
        const groups: string[][] = []
        for (let i = 0; i < rows.length; i += 6) groups.push(rows.slice(i, i + 6))
        return groups
    })
}

export function deadline(time: string, now: number) {
    if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(time)) throw Error("Choose a start time.")
    const [hour, minute] = time.split(":").map(Number)
    const d = new Date(now)
    const end = d.setHours(hour, minute, 0, 0)
    if (end <= now) throw Error("That time has passed today. Change the time or turn off the countdown.")
    return end
}

export function phase(now: number, start: number, end: number, seconds: number, count: number) {
    const left = Math.ceil((end - now) / 1000)
    if (end && left <= 0) return "done"
    if (end && left <= 300) return Math.floor(left / 60) + ":" + String(left % 60).padStart(2, "0")
    return Math.floor(Math.max(0, now - start) / (seconds * 1000)) % count
}
