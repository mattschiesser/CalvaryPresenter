import assert from "node:assert/strict"
import {stripTypeScriptTypes} from "node:module"
import {readFileSync} from "node:fs"
import {esvQuery,esvPassage} from "../src/types/esvPassage.ts"

const query="John 6:37–38"
const sample={canonical:"John 6:37–38",parsed:[[43006037,43006038]],passages:[" [37] Test one.\n  [38] Test two. (ESV)"]}
const ref=esvQuery(query)
assert.equal(new URL(ref.url).searchParams.get("q"),"John 6:37-38")
assert.throws(()=>esvQuery("John 6:39-38"))
assert.throws(()=>esvPassage(esvQuery("John 6:37-39"),sample))
assert.throws(()=>esvPassage(ref,{...sample,passages:[]}))
assert.equal(esvPassage(esvQuery("Psalm 1"),{canonical:"Psalm 1",parsed:[[19001001,19001002]],passage_meta:[{chapter_end:[19001001,19001002]}],passages:["[1] A [2] B (ESV)"]}).body,"1  A\n2  B")

const source=readFileSync(new URL("../src/electron/esvLookup.ts",import.meta.url),"utf8")
let disk, status=401
const mock={
    app:{getPath:()=>"demo"},join:()=>"",existsSync:()=>!!disk,readFileSync:()=>disk,
    writeFileSync:(_,value)=>disk=value,rmSync:()=>disk=undefined,
    safeStorage:{isEncryptionAvailable:()=>true,getSelectedStorageBackend:()=>"mock",encryptString:k=>"sealed-"+k,decryptString:k=>k.slice(7)},
    esvQuery,esvPassage,fetch:async(url,opts)=>{
        assert.equal(url,ref.url)
        assert.equal(opts.headers.Authorization,"Token demo")
        assert.equal(opts.redirect,"error")
        return {ok:status===200,status,json:async()=>sample}
    }
}
const lookup=new Function(...Object.keys(mock),stripTypeScriptTypes(source.replace(/^import .*$/gm,"").replace("export async","async"))+";return esvLookup")(...Object.values(mock))
assert.ok((await lookup({query,key:"demo"},false)).error)
assert.ok((await lookup({query,key:"demo"},true)).error)
assert.equal(disk,undefined)
status=200
const result=await lookup({query,key:"demo"},true)
assert.deepEqual(result,{saved:true,title:query+" (ESV)",body:"37  Test one.\n38  Test two."})
assert.equal(disk,"sealed-demo")
assert.deepEqual(await lookup({query},true),result)
assert.deepEqual(await lookup("forget",true),{saved:false})
assert.equal(disk,undefined)
console.log("ESV simulated lookup, reference validation, attribution and key lifecycle passed.")
