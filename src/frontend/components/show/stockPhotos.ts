export type StockPhoto = {name:string; thumb:string; url:string; source:string; author:string}

function secure(value:unknown) {
    if (typeof value !== "string") return ""
    try {
        const u = new URL(value)
        if (u.protocol !== "https:" || u.username || u.password || u.port || !/\.[a-z]{2,}$/i.test(u.hostname) || /\.(local|internal|localhost)$/i.test(u.hostname)) return ""
        return u.href
    } catch { return "" }
}

const cache = new Map<string,StockPhoto[]>()
export async function stockPhotos(q:string,page:number,commons=false):Promise<StockPhoto[]> {
    const key=JSON.stringify([q,page,commons])
    if (cache.has(key)) return cache.get(key)!
    const api = commons ? "https://commons.wikimedia.org/w/api.php" : "https://api.openverse.org/v1/images/"
    const params = commons ? new URLSearchParams({
        action:"query",format:"json",formatversion:"2",origin:"*",generator:"search",gsrnamespace:"6",
        gsrsearch:q+" filetype:bitmap",gsrlimit:"40",gsroffset:String((page-1)*40),prop:"imageinfo",
        iiprop:"url|size|mime|extmetadata",iiextmetadatafilter:"LicenseShortName|AttributionRequired",iiurlwidth:"500"
    }) : new URLSearchParams({q,license:"cc0,pdm",aspect_ratio:"wide",page_size:"20",page:String(page),mature:"false"})
    const response=await fetch(api+"?"+params,{signal:AbortSignal.timeout(12000),credentials:"omit"})
    if (!response.ok) throw Error("Search unavailable")
    const data=await response.json()
    if (data.error) throw Error("Search unavailable")
    const photos:StockPhoto[]=[]
    if (commons) {
        for (const result of data.query?.pages || []) {
            const info=result.imageinfo?.[0]
            const license=info?.extmetadata?.LicenseShortName?.value
            if (!["Public domain","CC0","CC0 1.0"].includes(license) || info.extmetadata?.AttributionRequired?.value==="true") continue
            if (info.mime!=="image/jpeg" || info.width<info.height || info.width<960 || info.size>23000000) continue
            photos.push({name:result.title.replace(/^File:|\.jpe?g$/gi,""),thumb:secure(info.thumburl),url:secure(info.url),source:secure(info.descriptionurl),author:"Wikimedia Commons · "+license})
        }
    } else {
        for (const x of data.results || []) {
            if (x.mature || !["cc0","pdm"].includes(x.license) || /\.(svg|gif|tiff?)(\?|$)/i.test(x.url)) continue
            photos.push({name:x.title||q,thumb:secure(x.thumbnail),url:secure(x.url),author:(x.creator||"Unknown")+" · "+x.license.toUpperCase(),source:secure(x.foreign_landing_url)||"https://openverse.org/image/"+encodeURIComponent(x.id)})
        }
    }
    const usable=photos.filter(x=>x.url && x.thumb && x.source)
    if (usable.length) cache.set(key,usable)
    return usable
}
