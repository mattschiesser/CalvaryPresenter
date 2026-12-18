import assert from "node:assert/strict"
import {readFileSync} from "node:fs"
import {stripTypeScriptTypes} from "node:module"
import Bible from "json-bible"
import {standard,styleSong,eligible,timedCue,noticeBox,parsePassage,passageText,remember,stored} from "../src/frontend/components/show/sundayKit.ts"
import {pages} from "../src/frontend/components/show/servicePlan.ts"

const slide=(...words)=>({group:"Verse",items:[{lines:words.map(value=>({text:[{value}]}))}],settings:{backgroundImage:"blue"}})
const show={category:"song",timestamps:{},settings:{},slides:{a:slide("One","Two","Three","Four","Five","Last edited by A"),b:slide("| | |")},
    layouts:{main:{slides:[{id:"a"},{id:"b"},{id:"a"}],songSectionOrder:["a","b"]}}}
let id=0
const apply=()=>styleSong(show,{...standard,limit:2},()=>String(++id),s=>s.length*35)
assert.equal(apply(),3)
assert.equal(apply(),3)
assert.deepEqual(show.layouts.main.slides,[{id:"a"},{id:"a"}])
assert.deepEqual(show.layouts.main.songSectionOrder,["a"])
assert.deepEqual(["a",...show.slides.a.children].flatMap(k=>{
    const s=show.slides[k]
    assert.equal(s.settings.backgroundImage,"blue")
    return s.items[0].lines.map(l=>l.text[0].value)
}),["One","Two","Three","Four","Five"])
show.layouts.main.slides[0].children={"1":{disabled:true}}
assert.throws(apply,/cues/)
const data=new Map()
Object.defineProperty(globalThis,"localStorage",{value:{getItem:k=>data.get(k),setItem:(k,v)=>data.set(k,v)}})
remember("defaultTheme",standard)
assert.deepEqual(stored("defaultTheme",null),standard)
const rule={from:"2026-12-18",until:"2026-12-20",seconds:5}
for(const day of [17,18,19,20,21])assert.equal(eligible(rule,"2026-12-"+day),day>=18&&day<=20)
assert.equal(noticeBox("Welcome",["Sunday"],"Left aligned","#ffffff").lines.length,2)
const cue=t=>timedCue(t*1000,10000,330000,300,[5,8])
assert.deepEqual([9,10,15,22,23,30,329,330].map(cue),["armed",0,1,1,0,"5:00","0:01","done"])
assert.equal(timedCue(7000,0,0,300,[5,10]),1)
assert.equal(parsePassage("1 John 2:1–4").last,4)
assert.throws(()=>parsePassage("Psalm 33:22-20"))
// Use a sparse local Bible so missing references cannot silently return the first verse.
const bible=await (Bible.default ?? Bible)({name:"Test",metadata:{},books:[{number:43,name:"John",chapters:[{number:6,verses:[37,38,40].map(number=>({number,text:"Test "+number}))}]}]})
const source=readFileSync(new URL("../src/frontend/components/show/sundayScripture.ts",import.meta.url),"utf8")
const read=new Function("parsePassage","passageText","loadJsonBible","formatBibleText",
    stripTypeScriptTypes(source.replace(/^import .*$/gm,"").replace("export async","async"))+";return readPassage")(parsePassage,passageText,async()=>bible,s=>s)
const result=await read("John 6:37-38","test")
assert.deepEqual(pages(result.body),[["37 Test 37","38 Test 38"]])
assert.equal(result.title,"John 6:37–38")
await assert.rejects(read("John 6:39","test"))
await assert.rejects(read("John 7:37","test"))
console.log("Lyric order, themes, announcement windows, loop timing and Scripture passed.")
