import { XMLParser } from "fast-xml-parser"

export const feedURL = "https://sermons.logos.com/api/channels/9212996/feed"
export function episodes(xml: string) {
    if (/<!DOCTYPE/i.test(xml)) throw Error("Unexpected feed")
    const channel = new XMLParser({ ignoreAttributes: false, parseTagValue: false }).parse(xml)?.rss?.channel
    if (channel?.title !== "Calvary Baptist Church" || channel.link !== "https://sermons.logos.com/profile/9212996" || !channel.item)
        throw Error("Wrong feed")
    const rows: { link: string; title: string; seconds: number }[] = []
    for (const item of [channel.item].flat()) {
        if (
            !/^https:\/\/sermons\.logos\.com\/sermons\/\d+$/.test(item?.link) ||
            item.enclosure?.["@_type"] !== "audio/mpeg" ||
            !item.enclosure["@_url"]?.startsWith("https://")
        )
            continue
        rows.push({ link: item.link, title: String(item.title || ""), seconds: Number(item["itunes:duration"]) })
    }
    if (!rows.length) throw Error("No audio entries")
    return rows
}
export function newEpisode(rows: ReturnType<typeof episodes>, before: Set<string>, title: string, seconds: number) {
    const norm = (s: string) => s.trim().replace(/\s+/g, " ").toLowerCase()
    const matches = rows.filter((r) => !before.has(r.link) && norm(title) === norm(r.title) && Math.abs(r.seconds - seconds) <= 3)
    return matches.length === 1 ? matches[0] : null
}
export function churchPicker(url: string) {
    try {
        const u = new URL(url)
        return (
            u.origin === "https://amber.faithlife.com" &&
            u.pathname === "/embed/9212996" &&
            u.searchParams.get("pickerMode") === "asset"
        )
    } catch {
        return false
    }
}
