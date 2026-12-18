export type SermonMeta = { title: string; series: string; speaker: string; date: string; tags: string; description: string }
export type Take = { id: string; meta: SermonMeta; seconds: number; path: string; mp3?: string }
export type SermonRequest =
    | { op: "list" }
    | { op: "append"; id: string; pcm: ArrayBuffer; rate: number; meta: SermonMeta; sequence: number }
    | { op: "save" | "mp3"; id: string; meta: SermonMeta }
    | { op: "reveal"; id: string }
    | { op: "logos"; id: string }
export type SermonResult = { error?: string; takes?: Take[]; take?: Take }

type Ref = { id: string; name?: string; type?: string }
export function sermonPosition(items: Ref[], id: string, index?: number) {
    if (!id || id === "temp") return "hold"
    let inSermon = false
    const hits = new Set<boolean>()
    for (const [i, item] of items.entries()) {
        if (item.type === "section") {
            inSermon = item.name?.trim().toLowerCase() === "sermon"
            continue
        }
        if (item.id !== id || item.type === "show_placeholder") continue
        if (i === index) return inSermon ? "start" : "stop"
        hits.add(inSermon)
    }
    if (hits.size > 1) return "ambiguous"
    return hits.has(true) ? "start" : "stop"
}
export function recordingCue(armed: boolean, recording: boolean, live: boolean, sameProject: boolean, position: string) {
    if (!armed) return "hold"
    if (!live || !sameProject || position === "stop") return recording ? "stop" : "hold"
    return !recording && position === "start" ? "start" : "hold"
}
