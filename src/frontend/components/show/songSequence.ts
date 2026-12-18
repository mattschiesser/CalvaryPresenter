import type { SlideData } from "../../../types/Show"

// Layout entries represent whole sections. The output uses flattened slide indexes.
export function jumpTargets(slides: SlideData[]) {
    const result: { id: string; first: number; last: number; target: number }[] = []
    slides.forEach((slide, index) => {
        if (!slide.parent) result.push({ id: slide.id, first: index, last: index, target: -1 })
        const section = result[result.length - 1]
        if (!section) return
        section.last = index
        if (!slide.disabled && section.target < 0) section.target = index
    })
    return result
}

export function moveSection<T>(items: T[], from: number, to: number) {
    if (from < 0 || from >= items.length || to < 0 || to >= items.length || from === to) return items
    const next = items.slice()
    next.splice(to, 0, ...next.splice(from, 1))
    return next
}
