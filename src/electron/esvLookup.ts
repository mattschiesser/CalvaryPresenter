import {app,safeStorage} from "electron"
import {existsSync,readFileSync,writeFileSync,rmSync} from "fs"
import {join} from "path"
import {esvQuery,esvPassage,type EsvRequest,type EsvResult} from "../types/esvPassage"

export async function esvLookup(action:EsvRequest,authorized:boolean):Promise<EsvResult>{
    if(!authorized)return {saved:false,error:"Use the main CalvaryPresenter window."}
    const file=join(app.getPath("userData"),"calvary-esv.bin")
    const saved=existsSync(file)
    try{
        if(action==="forget"){rmSync(file,{force:true});return {saved:false}}
        if(action==="status")return {saved}
        const input=action.key?.trim().replace(/^Token\s+/i,"")
        if(!input && !saved)return {saved,error:"Enter your Crossway API key first."}
        if(!safeStorage.isEncryptionAvailable() || (process.platform==="linux" && safeStorage.getSelectedStorageBackend()==="basic_text"))return {saved,error:"Secure storage is unavailable. Unlock your system keychain."}
        const key=input || safeStorage.decryptString(readFileSync(file))
        if(!key || /\s/.test(key))return {saved,error:"Check the API key for extra spaces."}
        let ref
        try{ref=esvQuery(action.query)}catch{return {saved,error:"Enter a chapter or verse range such as Psalm 33:20-22."}}
        const response=await fetch(ref.url,{redirect:"error",signal:AbortSignal.timeout(10000),headers:{Authorization:"Token "+key}})
        if(!response.ok)return {saved,error:response.status===429?"Crossway request limit reached. Try again later.":[401,403].includes(response.status)?"Crossway rejected this API key. Enter a valid key.":"ESV lookup failed. Check the reference and try again."}
        const data=await response.json()
        let result
        try{result=esvPassage(ref,data)}catch{return {saved,error:"Crossway did not return the full passage. Check the reference."}}
        if(input)writeFileSync(file,safeStorage.encryptString(key),{mode:0o600})
        return {saved:true,...result}
    }catch{return {saved,error:"Could not complete ESV lookup. Check your connection and Mac keychain."}}
}
