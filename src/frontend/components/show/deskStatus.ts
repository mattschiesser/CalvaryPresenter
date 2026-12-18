import type { OutSlide } from "../../../types/Show"

// Compare the slide layer only. Projector connectivity and overlays are independent.
export function deskStatus(targets: (OutSlide | null | undefined)[], showId: string, layout: string, preview: number) {
    const indexes = targets.map(slide => {
        if (!slide) return -1
        if (slide.id !== showId || slide.layout !== layout || slide.index === undefined) return -2
        return slide.index
    })
    const marked = new Set(indexes.filter(i => i >= 0))
    const matches = targets.length > 0 && indexes.every(i => i === preview)
    let label = "No output selected"
    if (indexes.length) {
        if (indexes.every(i => i === -1)) label = "Output · No slide"
        else if (matches) label = "Output matches preview slide"
        else if (indexes.every(i => i === indexes[0]) && indexes[0] >= 0) label = "Output · Slide " + (indexes[0] + 1)
        else if (indexes.length > 1) label = indexes.filter(i => i === preview).length + " of " + indexes.length + " outputs match"
        else label = "Output · Different show or layout"
    }
    return { label, matches, marked }
}
