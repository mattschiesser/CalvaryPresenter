<script lang="ts">
    import { onDestroy } from "svelte"
    import { uid } from "uid"
    import type { Show } from "../../../types/Show"
    import type { Project, ProjectShowRef } from "../../../types/Projects"
    import { planningLink, norm, parseOrder, placeSongs, type PlanSong } from "../../../types/worshipPlan"
    import { pasteText } from "../helpers/caretHelper"
    import { standard,stored,styleSong,measureText } from "./sundayKit"
    import { chartLyrics } from "../../../types/planLyrics"
    import { loadShows, setQuickAccessMetadata } from "../helpers/setShow"
    import { Main } from "../../../types/IPC/Main"
    import { requestMain } from "../../IPC/main"
    import { activeProject, shows, showsCache, outputs } from "../../stores"
    import { history } from "../helpers/history"
    import { formatToFileName } from "../helpers/show"
    import { convertText } from "../../converters/txt"

    export let project:Project
    export let projectId:string
    let dialog:HTMLDialogElement
    let waiting=false, generation=0, heading="", error="", raw="", manual=false, loading=false
    let progress=""
    let serviceLink=localStorage.getItem("calvary.planning.services") || ""
    let files:{name:string,title:string,text:string,meta?:Record<string,string>}[]=[]
    let pasted:Record<string,string>={}
    let choices:Record<string,string>={}
    $: songs=parseOrder(raw,manual)
    $: library=Object.entries($shows).filter(([,s])=>s.category==="song").sort((a,b)=>a[1].name.localeCompare(b[1].name))
    $: rows=songs.map(song=>{
        const name=norm(song.title)
        const matches=library.filter(([,s])=>norm(s.name)===name || norm(s.name)===norm(formatToFileName(song.title)))
        const texts=files.map((f,i)=>({f,i})).filter(({f})=>norm(f.title)===name || norm(f.name)===name)
        const source=choices[name] ?? (matches.length===1 ? "lib:"+matches[0][0] : !matches.length && texts.length===1 ? "txt:"+texts[0].i : "")
        return {song,name,source}
    })
    $: missing=rows.filter(r=>!r.source || (r.source.startsWith("new:") && !pasted[r.name]?.trim())).length

    function handleShortcut(event:KeyboardEvent){
        const field=event.target
        if(!(field instanceof HTMLInputElement || field instanceof HTMLTextAreaElement) || !field.classList.contains("edit")) return
        if(!(event.metaKey || event.ctrlKey) || event.altKey || event.defaultPrevented) return
        if(event.key.toLowerCase()==="v"){
            event.preventDefault()
            if(!event.repeat) pasteText(field)
        }else if(event.key.toLowerCase()==="a"){
            event.preventDefault()
            field.select()
        }
    }

    async function pasteLink(){
        try{
            const link=planningLink(await navigator.clipboard.readText())
            if(!link){
                error="Copy a WorshipTools Services or Order link first, then click Paste link."
                return
            }
            serviceLink=link
            error=""
        }catch{
            error="Clipboard unavailable. Drag the Planning address from Chrome into the link field."
        }
    }

    function preview(text:string){
        try { return chartLyrics(text).text }
        catch(e){return String(e)}
    }
    function stop(){
        generation++
        if(waiting) void requestMain(Main.WORSHIP_TOOLS,"close")
        waiting=false
    }
    onDestroy(stop)
    function review(list:PlanSong[]){
        manual=true
        raw=list.map(s=>s.title+(s.key ? "   Key: "+s.key : "")).join("\n")
    }
    async function browse(){
        const link=planningLink(serviceLink)
        if(serviceLink.trim() && !link){
            error="Copy the Services list or Order address from planning.worshiptools.com."
            return
        }
        if(link) localStorage.setItem("calvary.planning.services",link.split("/").slice(0,7).join("/"))
        else localStorage.removeItem("calvary.planning.services")
        const token=++generation
        progress=""
        waiting=true
        error=""
        let first=true
        try{
            while(token===generation){
                const response=await requestMain(Main.WORSHIP_TOOLS,first ? (link ? {service:link} : "open"):"poll")
                first=false
                if(token!==generation) return
                progress=response?.progress || ""
                if(response?.status==="ready" && response.songs){
                    heading=response.heading || "Planning"
                    pasted={}
                    choices={}
                    files=files.filter(f=>!f.meta)
                    for(const s of response.songs){
                        if(s.lyrics && !files.some(f=>f.meta && norm(f.title)===norm(s.title))){
                            files=[...files,{name:s.title,title:s.title,...s.lyrics}]
                        }
                    }
                    review(response.songs)
                    break
                }
                if(response?.status!=="waiting") throw Error("Planning closed or could not be read. Paste the service link from Chrome or use the order text below.")
                await new Promise(resolve=>setTimeout(resolve,900))
            }
        }catch(e){if(token===generation) error=String(e)}
        finally{if(token===generation) stop()}
    }
    async function readFiles(input:HTMLInputElement){
        loading=true
        error=""
        try{
            for(const f of Array.from(input.files || [])){
                if(!/\.(txt|pro|cho|chopro|chordpro)$/i.test(f.name) || f.size>500000) throw Error("Choose text or ChordPro files under 500 KB.")
                const text=(await f.text()).trim()
                if(!text) throw Error("Empty file "+f.name)
                files=[...files,{name:f.name.replace(/\.[^.]+$/,""),title:chartLyrics(text).title || text.split(/[\r\n]/)[0].trim(),text}]
            }
        }catch(e){error=String(e)}
        finally{input.value="";loading=false}
    }
    let repairStatus=""
    $: imported=Array.from(new Set(project.shows.filter(ref=>ref.data?.wtTitle && $shows[ref.id]?.category==="song").map(ref=>ref.id)))
    async function repair(){
        if(loading || waiting || $activeProject!==projectId) return
        const ids=[...imported]
        loading=true
        error=""
        repairStatus=""
        try{
            await loadShows(ids)
            if(!dialog.open || $activeProject!==projectId) return
            const data:{id:string,show:Show}[]=[]
            let skipped=0
            if(Object.values($outputs).some(o=>o.enabled && ids.includes(o.out?.slide?.id || "")))throw Error("Clear the imported song from output before repairing.")
            const theme=stored("defaultTheme",standard)
            for(const id of ids){
                const original=$showsCache[id]
                if(!original || original.locked || $shows[id]?.locked){skipped++;continue}
                const show:typeof original=JSON.parse(JSON.stringify(original))
                try{styleSong(show,theme,uid,measureText(theme))}
                catch{skipped++;continue}
                data.push({id,show})
            }
            if(data.length) history({id:"SHOWS",newData:{data,replace:true},location:{page:"show"}})
            repairStatus=data.length+" songs updated"+(skipped ? " · "+skipped+" skipped (unavailable, custom or locked)":"")
        }catch(e){error=String(e)}
        finally{loading=false}
    }
    function save(){
        if($activeProject!==projectId || !rows.length || waiting || loading) return
        try{
            const created=new Map<string,ReturnType<typeof convertText>>()
            const refs=rows.map(({song,source}):ProjectShowRef=>{
                if(!source) return {id:uid(),type:"show_placeholder",name:song.title}
                const id=source.slice(4)
                if(source.startsWith("lib:")){
                    if(!$shows[id]) throw Error("Choose another match for "+song.title)
                    return {id,type:"show",name:$shows[id].name}
                }
                if(!created.has(source)){
                    const text=source.startsWith("new:") ? pasted[norm(song.title)]?.trim() : files[Number(id)]?.text
                    if(!text) throw Error("Paste lyrics for "+song.title)
                    const parsed=chartLyrics(text)
                    const entry=convertText({name:song.title,category:"song",text:parsed.text,noFormatting:true,returnData:true,open:false})
                    if(source.startsWith("txt:")) Object.assign(parsed.meta,files[Number(id)].meta || {})
                    Object.assign(entry.show.meta,parsed.meta)
                    if(parsed.meta.CCLI) setQuickAccessMetadata(entry.show,"CCLI",parsed.meta.CCLI)
                    if(!Object.keys(entry.show.slides).length) throw Error("No slides found for "+song.title)
                    const arrangement=entry.show.layouts[entry.show.settings.activeLayout]
                    if(arrangement) arrangement.songSectionOrder=Array.from(new Set(arrangement.slides.map(s=>s.id)))
                    const t=stored("defaultTheme",standard)
                    styleSong(entry.show,t,uid,measureText(t),false)
                    created.set(source,entry)
                }
                const entry=created.get(source)!
                return {id:entry.id,type:"show",name:entry.show.name}
            })
            const next=placeSongs(project.shows,songs,refs)
            if(created.size) history({id:"SHOWS",newData:{data:Array.from(created.values())},location:{page:"show"}})
            history({id:"UPDATE",newData:{key:"shows",data:next},oldData:{id:projectId},location:{page:"show",id:"project_key"}})
            dialog.close()
        }catch(e){error=String(e)}
    }
</script>
<button class="launch" on:click={()=>{raw="";heading="";pasted={};choices={};files=[];manual=false;error="";repairStatus="";dialog.showModal()}}>Import from WorshipTools</button>
<dialog bind:this={dialog} on:close={stop} on:keydown|stopPropagation={handleShortcut} on:keyup|stopPropagation>
    <header><h2>WorshipTools Planning</h2><button on:click={()=>dialog.close()}>Close</button></header>
    <p>Destination · {project.name}</p>
    {#if waiting}
        {#if progress}
            <p>{progress}</p>
            <button on:click={()=>dialog.close()}>Cancel search</button>
        {:else}
        <p>In the Planning window, sign in and open Services → your service → Order. The preview opens here when song keys appear.</p>
        <button on:click={stop}>Use pasted order instead</button>
        {/if}
    {:else}
        {#if imported.length}
            <div class="repair">
                <button disabled={loading} on:click={repair}>Repair imported slides ({imported.length})</button>
                <p role="status">{repairStatus || "Remove chart bars and edit history, then reformat with your default theme. This updates the library songs wherever they are used. Undo reverses the batch."}</p>
            </div>
        {/if}
        <label for="planning-link">Planning service or Services list link</label>
        <div class="linkRow">
            <input id="planning-link" class="link edit" type="text" inputmode="url" spellcheck="false" placeholder="Paste a Planning link from Chrome" bind:value={serviceLink} />
            <button type="button" on:click={pasteLink}>Paste link</button>
        </div>
        <p>Only the Services list address is remembered on this computer. Leave blank to sign in through Planning.</p>
        <button class="primary" on:click={browse}>Open in Planning</button>
        {#if heading}<h3>{heading}</h3>{/if}
        <details open={!!raw && !manual}>
            <summary>Paste or edit setlist</summary>
            <label><input type="checkbox" bind:checked={manual}/> One title per line, optionally followed by Key: D</label>
            <textarea class="edit" aria-label="Service order" bind:value={raw} placeholder="Paste the Order including the Key lines"></textarea>
            {#if !manual && songs.length}<button on:click={()=>review(songs)}>Edit extracted titles</button>{/if}
        </details>
        <p>Check the order against Planning. Only rows with a Key line are detected automatically. Add any missing titles above.</p>
        {#if heading}<p>Planning returned lyrics for {files.filter(f=>f.meta).length} distinct songs. Local slides take priority. Review any missing matches below.</p>{/if}
        <label>SongSelect text or ChordPro files <input type="file" multiple accept=".txt,.pro,.cho,.chopro,.chordpro" disabled={loading} on:change={e=>readFiles(e.currentTarget)} /></label>
        {#each rows as row,i}
            <div class="row">
                <span>{i+1}. {row.song.title} <b>{row.song.key}</b></span>
                <select aria-label={"Slides for "+row.song.title} value={row.source} on:change={e=>choices={...choices,[row.name]:e.currentTarget.value}}>
                    <option value="">Needs lyrics</option>
                    <option value={"new:"+row.name}>Paste lyrics or ChordPro…</option>
                    {#each files as file,j}<option value={"txt:"+j}>{file.meta ? "Planning" : "File"} · {file.name}</option>{/each}
                    {#each library as [id,show]}<option value={"lib:"+id}>Library · {show.name}</option>{/each}
                </select>
            </div>
            {#if row.source.startsWith("new:")}
                <textarea class="edit" aria-label={"Lyrics for "+row.song.title} placeholder="Paste lyrics or ChordPro source here" bind:value={pasted[row.name]}></textarea>
            {/if}
            {#if row.source.startsWith("txt:") || row.source.startsWith("new:")}
                <details>
                    <summary>Review lyrics for {row.song.title}</summary>
                    <pre>{preview(row.source.startsWith("txt:") ? files[Number(row.source.slice(4))].text : pasted[row.name] || "")}</pre>
                </details>
            {/if}
        {/each}
        <p>{rows.length-missing} matched · {missing} will need lyrics. Unmatched titles become placeholders. Existing songs stay in place. New songs fill open song slots in order.</p>
        <button class="primary" disabled={!rows.length || loading} on:click={save}>Import all {rows.length} songs</button>
    {/if}
    {#if error}<p role="alert">{error}</p>{/if}
</dialog>
<style>
    dialog:not([open]){display:none}
    dialog{position:fixed;inset:0;margin:auto;width:min(670px,92vw);max-height:84vh;overflow:auto;padding:24px;border:1px solid #425a78;border-radius:14px;color:#f3f7ff;background:#172437}
    dialog::backdrop{background:#050a14ab}
    button,select,textarea{font:inherit;color:inherit;padding:9px;border:1px solid #45688c;background:#233e5f;border-radius:6px;cursor:pointer}
    button:hover{background:#30557c}
    button:disabled{opacity:.5}
    .repair{padding:12px;background:#0d1a2c;border-radius:8px}
    .repair p{margin-bottom:0}
    .linkRow{display:flex;gap:8px;align-items:center}
    .linkRow button{flex:none}
    dialog p,dialog label{white-space:normal;overflow-wrap:anywhere}
    .link{flex:1;min-width:0;box-sizing:border-box;background:#0d1a2c;color:white;border:1px solid #45688c;border-radius:6px;padding:10px}
    .launch{margin:6px 10px 0;flex:none}
    header,.row{display:flex;align-items:center;justify-content:space-between;gap:12px}
    .row{padding:10px 0;border-bottom:1px solid #35475d}
    select{width:44%;flex:none;background:#0d1a2c}
    h2{font-size:1.3em}
    p,label,details{display:block;margin:14px 0;color:#bdd4ed;line-height:1.45}
    b,summary{color:#81c6ff}
    pre{white-space:pre-wrap;overflow-wrap:anywhere;font:inherit}
    summary{cursor:pointer}
    textarea{width:100%;height:115px;cursor:text;background:#0d1a2c}
    .primary{background:#2066ae;width:100%}
    [role=alert]{color:#ffc397}
</style>
