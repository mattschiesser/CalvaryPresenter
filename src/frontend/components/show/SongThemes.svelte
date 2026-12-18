<script lang="ts">
    import {uid} from "uid"
    import {activeProject,projects,shows,showsCache,outputs} from "../../stores"
    import {history} from "../helpers/history"
    import {loadShows} from "../helpers/setShow"
    import {doesMediaExist,encodeFilePath} from "../helpers/media"
    import {pasteText} from "../helpers/caretHelper"
    import {getAccess} from "../../utils/profile"
    import type {Show} from "../../../types/Show"
    import {fonts,presets,standard,stored,remember,validTheme,styleSong,measureText,type Theme} from "./sundayKit"
    import BackgroundLibrary from "./BackgroundLibrary.svelte"
    export let showId:string
    export let locked:boolean
    let panel:HTMLDialogElement
    let theme={...standard}, saved:Theme[]=[], all=false, busy=false, note="",joinShort=true
    let page=0
    let sample:string[]=[]
    $: ids=all && $activeProject ? Array.from(new Set(($projects[$activeProject]?.shows || []).filter(x=>$shows[x.id]?.category==="song").map(x=>x.id))) : [showId]
    $: live=Object.values($outputs).some(o=>o.enabled && ids.includes(o.out?.slide?.id || ""))
    $: bg=theme.background || Object.values($showsCache[showId]?.slides || {})[0]?.settings.backgroundImage || ""
    $: sample=preview($showsCache[showId],theme,joinShort)
    function preview(source:Show,t:Theme,join:boolean){
        if(!source)return []
        const copy:Show=JSON.parse(JSON.stringify(source))
        try{
            styleSong(copy,t,uid,measureText(t),join)
            return copy.layouts[copy.settings.activeLayout].slides.flatMap(s=>[s.id,...(copy.slides[s.id].children||[])]).map(id=>copy.slides[id].items[0].lines?.map(l=>l.text.map(x=>x.value).join("")).join("\n")||"")
        }catch{return []}
    }
    function open(){
        saved=stored("themes",[])
        theme={...stored("defaultTheme",standard)}
        all=false;note="";page=0
        panel.showModal()
    }
    function save(){
        try{
            validTheme(theme)
            saved=[...saved.filter(t=>t.name!==theme.name),{...theme}]
            remember("themes",saved)
            remember("defaultTheme",theme)
            note="Saved as the default for new songs on this computer."
        }catch(e){note=String(e)}
    }
    async function apply(){
        if(busy||live||locked)return
        busy=true;note=""
        const batch=[...ids]
        try{
            validTheme(theme)
            if(theme.background && !(await doesMediaExist(theme.background))) throw Error("Choose an available background.")
            await loadShows(batch)
            if(!panel.open || live || locked || batch.join()!==ids.join())return
            const access=getAccess("shows")
            const data:{id:string;show:Show}[]=[]
            const skipped:string[]=[]
            for(const id of batch){
                const original=$showsCache[id]
                try{
                    if(!original || $shows[id]?.locked || access.global==="read" || access[original.category||""]==="read") throw Error("Unavailable or locked")
                    const show:Show=JSON.parse(JSON.stringify(original))
                    styleSong(show,theme,uid,measureText(theme),joinShort)
                    data.push({id,show})
                }catch(e){skipped.push(($shows[id]?.name||id)+" · "+String(e))}
            }
            if(data.length)history({id:"SHOWS",newData:{data,replace:true},location:{page:"show"}})
            note="Updated "+data.length+" songs. "+skipped.join(" ")
        }catch(e){note=String(e)}
        finally{busy=false}
    }
</script>
<button disabled={locked} on:click={open}>Themes</button>
<dialog bind:this={panel} on:keydown|stopPropagation={(e)=>{if((e.metaKey||e.ctrlKey)&&e.key.toLowerCase()==="v" && e.target instanceof HTMLInputElement && e.target.classList.contains("edit")){e.preventDefault();pasteText(e.target)}}} on:keyup|stopPropagation>
    <header><h2>Lyrics & themes</h2><button on:click={()=>panel.close()}>Close</button></header>
    <div class="row">{#each [...presets.filter(p=>!saved.some(s=>s.name===p.name)),...saved] as t}<button on:click={()=>{theme={...t};note="";page=0}}>{t.name}</button>{/each}</div>
    <div class="frame" style="container-type:inline-size" style:background-image={bg ? "url("+JSON.stringify(encodeFilePath(bg))+")":"none"} style:align-items={theme.position==="top"?"flex-start":theme.position==="bottom"?"flex-end":"center"}>
        <div style:font-family={theme.font} style:color={theme.color} style:font-size={theme.size/19.2+"cqw"} style:text-shadow={theme.shadow?"0 1px 4px black":"none"}>{sample[page]||sample[0]||"Preview unavailable"}</div>
    </div>
    <header><button disabled={page<=0} on:click={()=>page--}>Previous</button><span>Preview · {sample[page]?page+1:sample.length?1:0} / {sample.length}</span><button disabled={page>=sample.length-1} on:click={()=>page++}>Next</button></header>
    <div class="row">
        <label>Font<select bind:value={theme.font}>{#each fonts as f}<option>{f}</option>{/each}</select></label>
        <label>Size<input type="number" min="44" max="108" bind:value={theme.size}/></label>
        <label>Color<input type="color" bind:value={theme.color}/></label>
        <label>Position<select bind:value={theme.position}><option value="top">Top</option><option value="center">Center</option><option value="bottom">Bottom</option></select></label>
        <label>Lines<select bind:value={theme.limit}>{#each [2,3,4] as n}<option value={n}>{n}</option>{/each}</select></label>
    </div>
    <div class="row"><label><input type="checkbox" bind:checked={theme.shadow}/> Shadow</label><label><input type="checkbox" bind:checked={joinShort}/> Join stranded words</label>
        <BackgroundLibrary sample={sample[page]||""} apply={path=>theme.background=path} label="Background" />
        {#if theme.background}<button on:click={()=>theme.background=""}>Keep existing instead</button>{/if}
    </div>
    <div class="row"><input class="edit" aria-label="Theme name" bind:value={theme.name}/><button on:click={save}>Save as default</button></div>
    <p>Apply removes chart bars and reflows lyrics. It updates shared library songs and can be undone. {theme.background?"The selected image replaces slide backgrounds.":"Existing backgrounds stay in place."}</p>
    <header><label><input type="checkbox" bind:checked={all}/> All songs in this project</label>
    <button class="primary" disabled={busy||live||locked||!ids.length} on:click={apply}>Apply to {ids.length} {ids.length===1?"song":"songs"}</button></header>
    <p role="status">{live?"Clear the song from output before applying.":note}</p>
</dialog>
<style>
    dialog:not([open]){display:none}
    dialog{position:fixed;inset:0;margin:auto;width:min(650px,92vw);max-height:91vh;overflow:auto;padding:20px;border:1px solid #405976;border-radius:12px;background:#142237;color:#edf5ff}
    dialog::backdrop{background:#060b14bb}
    button,select,input{font:inherit;border-radius:5px;padding:6px 9px;border:1px solid #415975;background:#243850;color:#edf5ff}
    button{cursor:pointer;white-space:nowrap}
    button:hover,.primary{background:#215f9e}
    button:disabled{opacity:.5}
    .row,header{display:flex;gap:9px;flex-wrap:wrap;align-items:center;margin:8px 0}
    header{justify-content:space-between}
    .frame{aspect-ratio:16/9;display:flex;justify-content:center;background:#060b14 center/cover}
    .frame div{white-space:pre-wrap;text-align:center;font-weight:600;line-height:1.18;padding:4%;overflow:visible}
    h2{font-size:1.25em}
    p{color:#c0d6ed;white-space:normal;line-height:1.45;margin:10px 0}
    input[type=number]{width:70px}
    input[type=color]{padding:2px}
    input.edit{flex:1;min-width:110px}
    select,input{margin-left:4px}
</style>
