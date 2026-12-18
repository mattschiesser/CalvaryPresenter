import { uid } from "uid"
import type { Project } from "../../../types/Projects"

const order = [
    ["Pre-service loop", "Welcome & announcements"],
    ["Warm-up", "Five-minute countdown"],
    ["Service", "Call to worship"],
    ["Set 1", "Opening song", "Pastoral prayer", "Welcome one another"],
    ["Set 2", "Song 2", "Song 3"],
    ["Set 3", "Scripture reading", "Offering", "Song 4", "Song 5"],
    ["Announcements", "Church announcements"],
    ["Sermon", "Sermon slides"],
    ["Closing", "The Lord’s Supper", "Closing song"],
    ["Post-service loop", "Goodbye & announcements"]
]

export function calvarySunday(parent: string, now = new Date()): Project {
    const sunday = new Date(now)
    sunday.setDate(now.getDate() + (7 - now.getDay()) % 7)
    const shows: Project["shows"] = []
    for (const [section, ...items] of order) {
        shows.push({ id: uid(), type: "section", name: section, color: section.startsWith("Set ") ? "#587ca5" : "#3287de" })
        for (const name of items) shows.push({ id: uid(), type: "show_placeholder", name })
    }
    return {
        name: "Sunday Morning · " + sunday.toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric" }),
        parent, shows, created: now.getTime()
    }
}
