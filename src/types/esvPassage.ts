export type EsvRequest = "status" | "forget" | {query:string; key?:string}
export type EsvResult = {saved:boolean; error?:string; body?:string; title?:string}

export function esvQuery(input:string){
    const m=input.trim().match(/^((?:[123]\s*)?[a-zA-Z ]{2,40})\s+(\d{1,3})(?::(\d{1,3})(?:\s*[-–—]\s*(\d{1,3}))?)?$/)
    if(!m || !+m[2] || (m[3] && !+m[3]) || (m[4] && +m[4]<+m[3]))throw Error("Enter a chapter or range such as John 6:37-40.")
    const query=input.trim().replace(/\s*[-–—]\s*/g,"-")
    const params=new URLSearchParams({q:query,"include-passage-references":"false","include-verse-numbers":"true","include-first-verse-numbers":"true","include-headings":"false","include-footnotes":"false","include-footnote-body":"false","include-short-copyright":"true","include-passage-horizontal-lines":"false","line-length":"0"})
    return {url:"https://api.esv.org/v3/passage/text/?"+params,chapter:+m[2],first:Number(m[3]||1),last:Number(m[4]||m[3]||0)}
}

export function esvPassage(ref:ReturnType<typeof esvQuery>,data:any){
    const [a,b]=data?.parsed?.[0]||[]
    const text=data?.passages?.[0]
    if(!data?.canonical || data.passages?.length!==1 || typeof text!=="string" || !Number.isSafeInteger(a) || !Number.isSafeInteger(b) ||
        Math.floor(a/1000)!==Math.floor(b/1000) || Math.floor(a/1000)%1000!==ref.chapter || a%1000!==ref.first || (ref.last && b%1000!==ref.last) ||
        (!ref.last && data.passage_meta?.[0]?.chapter_end?.[1]!==b)) throw Error("Crossway could not match the full reference. Check the book, chapter and verses.")
    const body=text.trim().replace(/\s*\(ESV\)$/,"").replace(/\s+/g," ").replace(/\s*\[(\d+)\]\s*/g,"\n$1  ").trim()
    if(!body || !body.startsWith(ref.first+"  ") || !body.split("\n").at(-1)?.startsWith(b%1000+"  "))throw Error("Incomplete ESV passage. Check the reference.")
    return {title:data.canonical+" (ESV)",body}
}
