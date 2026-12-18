import type { SermonMeta } from "../types/sermon"

// This function is serialized into a sandboxed, isolated world. Keep it self-contained.
export function draftForm(meta: SermonMeta, files: boolean) {
    if (location.origin !== "https://sermons.logos.com" || !/^\/sermons\/new\/?$/.test(location.pathname))
        return "Open New sermon and sign in first."
    const buttons = Array.from(document.querySelectorAll("button"))
    function selected(label: string) {
        return buttons.find((b) => b.parentElement?.innerText.trim().startsWith(label + "\n"))?.innerText.trim()
    }
    if (selected("Publish as") !== "Calvary Baptist Church") return "Choose Calvary Baptist Church under Publish as first."
    if (selected("Publication status") !== "Draft") return "Select Draft before attaching or filling details."
    if (files) {
        const add = buttons.find((b) => b.innerText.trim() === "Add files")
        if (!add) return "Open Add files in Logos."
        add.click()
        return "Sign in to Group Files if prompted. Drag the MP3 into Calvary’s picker and select the uploaded file."
    }
    const fields = Array.from(document.querySelectorAll<HTMLInputElement | HTMLTextAreaElement>("input[type=text],textarea"))
    const missed: string[] = []
    for (const key of ["title", "speaker", "series", "tags", "description", "date"] as const) {
        let value = meta[key]
        if (!value) continue
        const label = {
            title: "Title",
            speaker: "Speaker",
            series: "Sermon series",
            tags: "Tags",
            description: "Description",
            date: "Date presented"
        }[key]
        const found = fields.filter((input) => {
            let parent = input.parentElement
            for (let i = 0; parent && i < 4; i++, parent = parent.parentElement) {
                if (parent.innerText.trim() === label) return true
            }
            return false
        })
        const field = found[0]
        if (found.length !== 1 || field.disabled || field.readOnly) {
            missed.push(label)
            continue
        }
        if (key === "date") {
            const d = new Date(value + "T12:00:00")
            if (isNaN(d.getTime())) {
                missed.push(label)
                continue
            }
            const n = d.getDate()
            const suffix = n >= 11 && n <= 13 ? "th" : ["th", "st", "nd", "rd"][n % 10] || "th"
            value =
                d.toLocaleDateString("en-US", { weekday: "short" }) +
                ", " +
                d.toLocaleDateString("en-US", { month: "long" }) +
                " " +
                n +
                suffix +
                ", " +
                d.getFullYear()
        }
        if (field.value === value) continue
        if (field.value.trim() && key !== "date") {
            missed.push(label)
            continue
        }
        const proto = field instanceof HTMLInputElement ? HTMLInputElement.prototype : HTMLTextAreaElement.prototype
        field.focus()
        Object.getOwnPropertyDescriptor(proto, "value")?.set?.call(field, value)
        field.dispatchEvent(new Event("input", { bubbles: true }))
        field.dispatchEvent(new Event("change", { bubbles: true }))
        field.blur()
        if (field.value !== value) missed.push(label)
    }
    return missed.length
        ? "Check or enter manually: " + missed.join(", ")
        : "Review all fields, especially date and series. Attach audio before saving."
}
