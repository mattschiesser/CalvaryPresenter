import type { Project } from "./Projects"
import type { Shows } from "./Show"

export type LoopPreset = {
    time: string
    minutes: number
    interval: number
    timed: boolean
    day: string
    startAt: string
    finishAt: string
    opening: boolean
}
export type ServiceData = { project: Project; shows: Shows }
export type TransferRequest = { op: "import" } | { op: "export"; data: ServiceData }
export type TransferResult = {
    error?: string
    message?: string
    data?: ServiceData
}

// Use fresh names as well as IDs. Show filenames share a namespace on Windows.
export function independentCopy(data: ServiceData, next: () => string) {
    const { project, shows } = structuredClone(data)
    const id = next()
    const ids = new Map<string, string>()
    const entries = Object.entries(shows).map(([old, show]) => {
        const key = next()
        ids.set(old, key)
        delete show.id
        delete show.origin
        show.name =
            show.name
                .replace(/[\\/:*?"<>|]/g, " ")
                .slice(0, 85)
                .trim() +
            " (" +
            key +
            ")"
        return { id: key, show }
    })
    project.name += " (Import " + id.slice(-6) + ")"
    project.created = Date.now()
    project.parent = "/"
    project.shows.forEach((item, index) => {
        item.index = index
        delete item.played
        if ((item.type || "show") === "show") {
            item.name = shows[item.id].name
            item.id = ids.get(item.id)!
        } else if (item.type === "section" || item.type === "show_placeholder") item.id = next()
    })
    return { id, project, entries }
}
