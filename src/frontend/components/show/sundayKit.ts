import type {Show, Slide, Item} from "../../../types/Show"

export const fonts=["Arial","Georgia","Helvetica Neue","Verdana","Trebuchet MS","Times New Roman"]
export type Theme={name:string;font:string;size:number;color:string;shadow:boolean;position:"center"|"top"|"bottom";background:string;limit:number}
export const standard:Theme={name:"Sanctuary",font:"Arial",size:78,color:"#ffffff",shadow:true,position:"center",background:"",limit:4}
export const presets:Theme[]=[standard,{...standard,name:"Hymnal",font:"Georgia",size:74,color:"#fff3d9"},{...standard,name:"Lower third",position:"bottom",size:66,limit:2}]
export function stored<T>(key:string,fallback:T):T{
    try{return JSON.parse(localStorage.getItem("calvary."+key)||"null")??fallback}catch{return fallback}
}
export function remember(key:string,value:unknown){localStorage.setItem("calvary."+key,JSON.stringify(value))}
export function validTheme(t:Theme){
    if(!t.name.trim() || !fonts.includes(t.font) || !Number.isInteger(t.size) || t.size<44 || t.size>108 || ![2,3,4].includes(t.limit)) throw Error("Name the theme and choose a font size from 44 to 108.")
}
export function ink(t:Theme,size=t.size){
    return "font-family:"+t.font+";font-size:"+size+"px;color:"+t.color+";font-weight:600;"+(t.shadow?"text-shadow:0 3px 8px #000000;":"")
}
export function lyricBox(rows:string[],t:Theme):Item{
    const align={top:"flex-start",center:"center",bottom:"flex-end"}[t.position]
    return {type:"text",style:"top:90px;left:100px;height:900px;width:1720px;",align:"align-items:"+align+";justify-content:center;",lines:rows.map(value=>({align:"text-align:center;",text:[{value,style:ink(t)}]}))}
}
export function measureText(t:Theme){
    const ctx=document.createElement("canvas").getContext("2d")
    if(ctx) ctx.font='600 '+t.size+'px "'+t.font+'"'
    return (s:string)=>ctx ? ctx.measureText(s).width : s.length*t.size*.58
}
export function musicalLines(values:string[],width:(s:string)=>number,joinShort:boolean){
    const lines:string[]=[]
    for(const input of values){
        const value=input.trim()
        if(!value || /^[|:\s%/𝄆𝄇-]+$/.test(value) || /^(?:last (?:edited|updated|modified) (?:by|on)\b|CCLI (?:song|license)\s*#|planning by worshiptools\b|for use solely with the songselect\b|rendered by chordpro\b|all rights reserved\.?$)/i.test(value)) continue
        const prev=lines.at(-1)||""
        if(joinShort && prev.length>=18 && !/[.!?]$/.test(prev) && /^[a-zA-Z’']{1,14}[,.!?]?$/.test(value) && width(prev+" "+value)<=1660){
            lines[lines.length-1]+=" "+value
        }else lines.push(value)
    }
    return lines.flatMap(line=>{
        const parts:string[]=[]
        let words=line.split(/\s+/)
        while(words.length>1 && width(words.join(" "))>1660){
            let best=1, score=Infinity
            for(let i=1;i<words.length;i++){
                const left=words.slice(0,i).join(" "),right=words.slice(i).join(" ")
                const w=width(left)
                if(w>1660) break
                const cost=Math.abs(w-Math.min(1450,width(line)/2))+(words.length-i===1?600:0)+(/[,;.!?]$/.test(left)?-280:0)+(/^(and|but|for|to|with|when|that|in)$/i.test(words[i])?-125:0)
                if(right && cost<score){score=cost;best=i}
            }
            parts.push(words.splice(0,best).join(" "))
        }
        if(words.length) parts.push(words.join(" "))
        return parts
    })
}
export function chunks(rows:string[],limit:number){
    const result:string[][]=[]
    let at=0
    while(at<rows.length){
        const left=rows.length-at
        const size=left<=limit ? left : left%limit===1 && limit>2 ? limit-1 : left===6 && limit===4 ? 3 : limit
        result.push(rows.slice(at,at+size))
        at+=size
    }
    return result
}

// Only rebuild simple lyric groups. Leave timed, linked or manually composed slides intact.
export function styleSong(show:Show,t:Theme,uid:()=>string,width:(s:string)=>number,joinShort=true){
    validTheme(t)
    if(show.locked || show.category!=="song" || show.reference) throw Error("Select an unlocked song.")
    const layouts=Object.values(show.layouts)
    if(layouts.some(l=>l.timeline?.actions?.length || l.recording?.length)) throw Error("This song has timed actions. Edit it manually.")
    const parents=Object.entries(show.slides).filter(([,s])=>s.group!==null)
    const removed=new Set<string>()
    let count=0
    for(const [id,parent] of parents){
        const ids=[id,...(parent.children || [])]
        const group=ids.map(k=>show.slides[k])
        if(group.some((s,i)=>!s || s.locked || s.timeline || (i && s.notes) || s.items.length!==1 || !s.items[0].lines || s.items[0].media || s.items[0].timer || s.items[0].lines.some(l=>l.chords?.length || l.text.some(x=>x.customType || x.sourceDynamicKey)))) throw Error("Custom or locked slides require manual editing.")
        const refs=layouts.flatMap(l=>l.slides.filter(r=>r.id===id))
        if(refs.some(r=>Object.values(r.children||{}).some(c=>Object.keys(c||{}).some(k=>k!=="id")))) throw Error("This song has slide cues. Edit it manually.")
        const raw=group.flatMap(s=>s.items[0].lines!.map(l=>l.text.map(x=>x.value).join("")))
        if(!raw.some(line=>line.trim()))continue
        const pages=chunks(musicalLines(raw,width,joinShort),t.limit)
        if(!pages.length){
            if(refs.some(r=>Object.keys(r).some(k=>!["id","children","disabled"].includes(k))) || parent.notes) throw Error("An empty section has cues or notes.")
            removed.add(id)
        }
        if(!t.background && new Set(group.map(s=>s.settings.backgroundImage||"")).size>1) throw Error("This section uses multiple backgrounds.")
        for(const ref of refs) delete ref.children
        for(const k of ids) delete show.slides[k]
        const keys=pages.map((_,i)=>ids[i] || uid())
        pages.forEach((rows,i)=>{
            const slide:Slide={...parent,settings:{...parent.settings},items:[lyricBox(rows,t)]}
            delete slide.id
            delete slide.settings.template
            if(t.background) slide.settings.backgroundImage=t.background
            if(!i) slide.children=keys.slice(1)
            else {slide.group=null;delete slide.globalGroup;delete slide.children;slide.notes=""}
            show.slides[keys[i]]=slide
            count++
        })
    }
    for(const layout of layouts){
        layout.slides=layout.slides.filter(s=>!removed.has(s.id))
        if(layout.songSectionOrder)layout.songSectionOrder=layout.songSectionOrder.filter(id=>!removed.has(id))
        if(!layout.slides.length) throw Error("No singable lines found in this layout.")
    }
    show.settings.template=null
    show.timestamps.modified=Date.now()
    return count
}

export type Schedule={from:string;until:string;seconds:number}
export function localDay(d=new Date()){
    return [d.getFullYear(),String(d.getMonth()+1).padStart(2,"0"),String(d.getDate()).padStart(2,"0")].join("-")
}
export function eligible(rule:Schedule|undefined,day:string){
    return !rule || ((!rule.from || rule.from<=day) && (!rule.until || rule.until>=day))
}
export function frameAt(seconds:number[],elapsed:number){
    let offset=Math.max(0,elapsed)%seconds.reduce((a,b)=>a+b,0)
    for(let i=0;i<seconds.length;i++){offset-=seconds[i];if(offset<0)return i}
    return 0
}
export function timedCue(now:number,start:number,end:number,duration:number,seconds:number[]){
    if(now<start) return "armed"
    const left=Math.ceil((end-now)/1000)
    if(end && left<=0) return "done"
    if(end && left<=duration) return Math.floor(left/60)+":"+String(left%60).padStart(2,"0")
    return frameAt(seconds,(now-start)/1000)
}

export function parsePassage(input:string){
    const m=input.trim().match(/^(.+?)\s+(\d{1,3})(?::(\d{1,3})(?:\s*[-–—]\s*(\d{1,3}))?)?$/)
    if(!m || !Number(m[2]) || m[3]==="0" || (m[4] && +m[4]<+m[3]))throw Error("Enter one chapter or a verse range, such as Psalm 33:20-22.")
    return {book:m[1],chapter:+m[2],first:Number(m[3]||1),last:Number(m[4]||m[3]||0)}
}
export function passageText(input:string,read:(n:number)=>string,max:number){
    const ref=parsePassage(input)
    const last=ref.last||max
    if(!max || last>max || ref.first>last || !ref.first)throw Error("Check the verse numbers in this chapter.")
    const rows:string[]=[]
    for(let i=ref.first;i<=last;i++){
        const verse=read(i)?.trim()
        if(!verse)throw Error("Verse "+i+" is unavailable in this translation.")
        rows.push(i+"  "+verse)
    }
    return rows.join("\n")
}

export type Notice={name:string;title:string;body:string;background:string;design:string;accent:string}
export const notices:Notice[]=[
    {name:"Welcome",title:"Welcome to Calvary",body:"Sunday worship · 10:45 AM",background:"",design:"Centered",accent:"#f7d599"},
    {name:"Event",title:"Upcoming event",body:"Date and time\nLocation",background:"",design:"Left aligned",accent:"#8ce2ef"},
    {name:"Closing",title:"See you next Sunday",body:"Sunday school · 9:45 AM\nWorship · 10:45 AM",background:"",design:"Centered",accent:"#d1e7ff"}
]
export function noticeBox(title:string,rows:string[],design:string,accent:string):Item{
    const left=design==="Left aligned"
    const line=(value:string,size:number,color:string,bold:boolean)=>({align:"text-align:"+(left?"left":"center")+";",text:[{value,style:"font-family:Arial;font-size:"+size+"px;color:"+color+";font-weight:"+(bold?700:400)+";text-shadow:0 3px 9px #000000;"}]})
    return {type:"text",style:"top:90px;left:135px;height:900px;width:1650px;",align:"align-items:center;justify-content:center;",lines:[line(title,Math.min(112,Math.max(56,Math.floor(2600/title.length))),accent,true),...rows.map(s=>line(s,68,"#ffffff",false))]}
}
