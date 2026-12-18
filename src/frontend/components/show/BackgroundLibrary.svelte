<script lang="ts">
    import { stockPhotos } from "./stockPhotos"
    import { tick } from "svelte"
    import { Main } from "../../../types/IPC/Main"
    import { requestMain } from "../../IPC/main"
    import { encodeFilePath } from "../helpers/media"
    import Link from "../inputs/Link.svelte"
    import { designs, paint } from "./backdropArt"

    export let apply: (path:string) => void
    export let warning = ""
    export let sample = ""
    export let label = "Backgrounds"
    export let scope = "Use background"
    export let disabled = false
    type Choice = {name:string; thumb:string; art?:number; url?:string; source?:string; path?:string; author?:string}
    let panel: HTMLDialogElement
    let view = "Designs", term = "", query = "mountain sunrise", message = "", error = ""
    let selected: Choice | null = null
    let photos: Choice[] = [], saved: Choice[] = [], cards: Choice[] = []
    let saving = false, shade = 15, page = 1, pending = false, searchId = 0
    let pageQuery = "", provider = "Openverse"
    const prompts = ["Mountain sunrise","Open Bible","Forest mist","Christmas lights","Ocean","Wheat field","Church interior","Stars"]
    $: list = (view==="Designs" ? cards : view==="Photos" ? photos : saved)
        .filter(card => view==="Photos" || card.name.toLowerCase().includes(term.trim().toLowerCase()))

    async function open() {
        term = message = error = ""
        view = "Designs"
        if (!cards.length) {
            cards = designs.map((d,art) => ({name:d.name,art,thumb:paint(document.createElement("canvas"),d,320).toDataURL("image/jpeg",.87)}))
        }
        select(cards[0])
        panel.showModal()
        const paths = await requestMain(Main.CALVARY_BACKDROPS,{})
        saved = (paths || []).map(path => ({name:path.split(/[\\/]/).pop()!.replace(/-[a-f0-9]{20}\.jpg$/,"").replaceAll("_"," "),path,thumb:encodeFilePath(path)}))
    }

    function select(card:Choice) {
        selected = card
        error = ""
        shade = card.path ? 0 : card.art !== undefined ? 10 : 48
    }
    function switchView(tab:string) {
        view = tab
        term = error = ""
        selected = null
        if (view==="Photos" && !photos.length && !pending) search()
    }
    async function search(n = 1) {
        const q = (n===1 ? query : pageQuery).trim()
        if (!q) return
        const id = ++searchId
        pending = true
        message = error = ""
        photos = []
        selected = null
        page = n
        pageQuery = q
        try {
            const commons = provider === "Wikimedia"
            let results = await stockPhotos(q,n,commons).catch(()=>null)
            if (id !== searchId) return
            if (!results?.length && n===1 && !commons) {
                const fallback = await stockPhotos(q,1,true).catch(()=>null)
                if (id !== searchId) return
                if (fallback?.length) { provider="Wikimedia"; results=fallback }
            }
            if (!results) throw Error("No connection")
            photos = results
            if (!photos.length) message = "No usable photos on this page. Try a different search."
        } catch {
            if (id===searchId) message = "Photo search is unavailable. Try again later, or use Designs, Saved or a local photo."
        } finally { if (id===searchId) pending=false }
    }

    async function use() {
        if (!selected || disabled || saving || pending) return
        const choice = selected
        saving = true
        error = ""
        try {
            if (choice.path && !shade) { apply(choice.path); panel.close(); return }
            const canvas = document.createElement("canvas")
            canvas.width=1920
            canvas.height=1080
            const c = canvas.getContext("2d")!
            if (choice.art !== undefined) paint(canvas,designs[choice.art],1920)
            else {
                const image = new Image()
                if (choice.url) image.crossOrigin = "anonymous"
                image.referrerPolicy = "no-referrer"
                image.src = choice.url || choice.thumb
                await Promise.race([image.decode(),new Promise((_,reject)=> setTimeout(()=>reject(Error("Download timeout")),20000))])
                const scale=Math.max(1920/image.width,1080/image.height)
                const w=image.width*scale, h=image.height*scale
                c.drawImage(image,(1920-w)/2,(1080-h)/2,w,h)
            }
            c.fillStyle="rgba(0,0,0,"+shade/100+")"
            c.fillRect(0,0,1920,1080)
            const result=await requestMain(Main.CALVARY_BACKDROPS,{name:choice.name,jpeg:canvas.toDataURL("image/jpeg",.94)})
            if (!result?.[0]) throw Error("Save failed")
            if (!panel.open || disabled) return
            apply(result[0])
            panel.close()
        } catch {
            error = "Could not save this image. Try a different photo or download it from the source and choose Local photo."
        } finally { saving=false }
    }
    async function local(input: HTMLInputElement) {
        const file=input.files?.[0]
        if (!file) return
        const url=URL.createObjectURL(file)
        const img=new Image()
        img.src=url
        try {
            await img.decode()
            select({name:file.name,thumb:url})
            await tick()
            panel.addEventListener("close",()=>URL.revokeObjectURL(url),{once:true})
        } catch { URL.revokeObjectURL(url); error="This file could not be opened." }
        input.value=""
    }
</script>

<button class="browse" {disabled} on:click={open}>{label}</button>
<dialog bind:this={panel} aria-label="Background library" on:keydown|stopPropagation on:keyup|stopPropagation on:cancel={(e)=>{if(saving)e.preventDefault()}} on:close={()=>{selected=null;searchId++;pending=false}}>
    <header><h2>Background library</h2><button disabled={saving} on:click={()=>panel.close()}>Close</button></header>
    <div class="workspace">
        <div class="catalog">
            <nav>
                {#each ["Designs","Photos","Saved"] as tab}
                    <button disabled={saving} class:active={view===tab} on:click={()=>switchView(tab)}>{tab}</button>
                {/each}
                <label>Local photo<input type="file" disabled={saving} accept="image/jpeg,image/png,image/webp" on:change={e=>local(e.currentTarget)} /></label>
            </nav>
            {#if view==="Photos"}
                <div class="row"><button disabled={saving} on:click={()=>{provider=provider==="Openverse"?"Wikimedia":"Openverse";search()}}>Try {provider==="Openverse"?"Wikimedia":"Openverse"}</button><input aria-label="Search photos" bind:value={query} on:keydown={(e)=>{if(e.key==="Enter"&&!saving)search()}}/><button disabled={saving} on:click={()=>search()}>Search</button></div>
                <div class="suggest">{#each prompts as prompt}<button disabled={saving} on:click={()=>{query=prompt;search()}}>{prompt}</button>{/each}</div>
                <p>{provider} · Images marked CC0 or public domain. Verify the source before use.</p>
                {#if pending || message}<p role="status">{pending ? "Searching…" : message}</p>{/if}
            {:else}
                <input aria-label="Filter backgrounds" placeholder="Filter by name or color" bind:value={term}/>
                {#if !list.length}<p>{view==="Saved" && !saved.length ? "Backgrounds you apply are saved here on this computer." : "No matches"}</p>{/if}
            {/if}
            <div class="gallery">
                {#each list as card}
                    <button disabled={saving} class:chosen={selected===card} on:click={()=>select(card)} title={card.name}>
                        <img src={card.thumb} alt="" loading="lazy"/><span>{card.name}</span>
                    </button>
                {/each}
            </div>
            {#if view==="Photos"}
                <div class="row"><button disabled={page===1||pending||saving} on:click={()=>search(page-1)}>Previous</button>Page {page}<button disabled={!photos.length||pending||saving} on:click={()=>search(page+1)}>Next</button></div>
            {/if}
        </div>
        <aside>
            <h3>Text preview</h3>
            {#if selected}
                <div class="preview">
                    <img src={selected.thumb} alt=""/>
                    <div style:background={"rgba(0,0,0,"+shade/100+")"}>{sample.trim().slice(0,135)||"Welcome to Calvary"}</div>
                </div>
                <strong>{selected.name}</strong>
                {#if selected.source}<p>{selected.author} · <Link url={selected.source}>View source</Link></p>{/if}
                <p>Darken background · {shade}%</p>
                <input aria-label="Darken background" type="range" min="0" max="85" step="1" disabled={saving} bind:value={shade}/>
                {#if warning}<p role="alert">{warning}</p>{/if}
                <button class="use" disabled={saving || disabled || pending} on:click={use}>{saving ? "Saving…" : scope}</button>
                <p>1920 × 1080 · Center crop · Saved locally</p>
            {:else}
                <p>Select a background to preview it.</p>
            {/if}
            {#if error}<p role="alert">{error}</p>{/if}
        </aside>
    </div>
</dialog>

<style>
    dialog { position:fixed; inset:0; margin:auto; padding:0; width:min(1140px,94vw); height:min(750px,90vh); color:#f1f6ff; background:#101927; border:1px solid #425774; border-radius:16px; }
    dialog[open] { display:flex; flex-direction:column; }
    dialog::backdrop { background:#050812c9; }
    header,nav,.row,.suggest { display:flex; gap:8px; align-items:center; }
    header,.row { justify-content:space-between; }
    header { padding:16px 22px; border-bottom:1px solid #2a405a; flex:none; }
    h2 { font-size:1.25em; }
    .workspace { display:grid; grid-template-columns:1.5fr 1fr; min-height:0; flex:1; }
    .catalog,aside { padding:18px; overflow:auto; min-width:0; }
    aside { background:#17253a; overflow-wrap:anywhere; }
    nav,.suggest { flex-wrap:wrap; margin-bottom:12px; }
    .row { margin:10px 0; }
    button,label,input { background:#233852; border:1px solid #3d5777; color:#f3f7ff; font:inherit; padding:8px 12px; border-radius:7px; cursor:pointer; white-space:nowrap; }
    input { width:100%; min-width:0; box-sizing:border-box; background:#0c1520; cursor:text; }
    input[type=file] { display:none; }
    input[type=range] { cursor:pointer; accent-color:#74baff; }
    button:hover,label:hover,.active,.use { background:#1e609e; }
    .suggest button { font-size:.84em; padding:4px 8px; }
    .gallery { display:grid; grid-template-columns:repeat(auto-fill,minmax(154px,1fr)); gap:10px; margin-top:14px; }
    .gallery button { padding:0; overflow:hidden; border:2px solid transparent; min-width:0; text-align:left; }
    .gallery .chosen { border-color:#8ecbff; }
    .gallery span { display:block; padding:7px; overflow:hidden; text-overflow:ellipsis; font-size:.85em; }
    img { display:block; width:100%; aspect-ratio:16/9; object-fit:cover; }
    .preview { position:relative; margin:14px 0; }
    .preview div { position:absolute; inset:0; display:grid; place-items:center; overflow:hidden; padding:6%; text-align:center; font-size:clamp(13px,1.55vw,21px); white-space:pre-line; color:white; font-weight:600; }
    .use { margin:18px 0 6px; width:100%; }
    p { color:#b1c8df; font-size:.92em; margin:10px 0; line-height:1.45; }
    p[role=alert] { color:#ffc99c; }
</style>
