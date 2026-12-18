<script lang="ts">
    import { onDestroy } from "svelte"
    import { uid } from "uid"
    import type { Project, ProjectShowRef } from "../../../types/Projects"
    import { activeProject, activeShow, outLocked, outputs, showsCache, scriptures, activeScripture } from "../../stores"
    import { ShowObj } from "../../classes/Show"
    import { checkName } from "../helpers/show"
    import { history } from "../helpers/history"
    import { getExtension, getMediaType, isMediaExtension, doesMediaExist } from "../helpers/media"
    import { loadShows } from "../helpers/setShow"
    import { getActiveOutputs, setOutput } from "../helpers/output"
    import { _show } from "../helpers/shows"
    import { pre, post, destination, section, pages } from "./servicePlan"
    import { notices, type Notice, noticeBox, localDay, eligible, timedCue, standard, stored, remember, styleSong, measureText } from "./sundayKit"
    import {Main} from "../../../types/IPC/Main"
    import {requestMain} from "../../IPC/main"
    import Link from "../inputs/Link.svelte"
    import {readPassage} from "./sundayScripture"
    import {pasteText} from "../helpers/caretHelper"
    import {convertText} from "../../converters/txt"
    import {chartLyrics} from "../../../types/planLyrics"

    import SermonPreview from "./SermonPreview.svelte"
    import {kinds,block,compose,fillSermon,palettes,type Palette,type Block} from "./sermonSlides"

    let outline:Block[]=[block("Title")]
    let current=0
    let theme:Palette="Advent"
    const context=document.createElement("canvas").getContext("2d")
    function width(text:string,size:number,bold:boolean){
        if(!context)return text.length*size*.62
        context.font=(bold?"700 ":"400 ")+size+"px Arial"
        return context.measureText(text).width
    }
    $: deck=compose(outline,theme,width)
    $: previewPages=deck.pages.filter(x=>x.index===current)
    function selectSection(index:number){
        current=index
        page=0
        query=error=info=""
        lookupId++
        finding=false
    }
    function moveSection(offset:number){
        const next=current+offset
        const list=[...outline]
        list.splice(next,0,...list.splice(current,1))
        outline=list
        selectSection(next)
    }
    function acceptReading(){
        if(kind!=="Sermon")return
        outline[current]={kind:"Scripture",text:body,source:title,citation}
        title=body=citation=""
    }

    export let project: Project
    export let projectId: string
    import BackgroundLibrary from "./BackgroundLibrary.svelte"
    import { encodeFilePath } from "../helpers/media"
    let backdrop = ""
    let dialog: HTMLDialogElement
    let mode = "", target = "", kind = "Song", title = "", body = "", error = ""
    let files: FileList
    let interval = 5, time = "10:45", timed = true, loop = pre
    const esv="calvary-crossway-esv"
    let apiKey="",savedKey=false
    async function keyStatus(action:"forget"|"status"){
        const result=await requestMain(Main.ESV_LOOKUP,action)
        savedKey=!!result?.saved
        if(action==="forget"){apiKey="";error=result?.error||""}
    }
    let version="", finding=false, query="", citation="", lookupId=0
    let design="Centered",accent="#f7d599",templateName="",custom:Notice[]=[],info=""
    let from="",until="",seconds=5,both=false,day=localDay(),startAt="",minutes=5,finishAt="",opening=false
    let page=0
    $: versions=Object.entries($scriptures).filter(([,b])=>!b.collection)
    $: shown=content[page] || content[0] || []
    function paste(e:KeyboardEvent){
        const target=e.target
        if((target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement) && target.readOnly)return
        if((e.ctrlKey||e.metaKey) && e.key.toLowerCase()==="v" && (target instanceof HTMLTextAreaElement || target instanceof HTMLInputElement) && target.classList.contains("edit")){
            e.preventDefault()
            if(!e.repeat)pasteText(target)
        }
    }
    function setNotice(t:Notice){
        title=t.title;body=t.body;backdrop=t.background;design=t.design;accent=t.accent;templateName=t.name;page=0
    }
    function saveNotice(){
        if(!templateName.trim() || !title.trim()){error="Enter a template name and headline.";return}
        const t={name:templateName.trim(),title,body,background:backdrop,design,accent}
        custom=[...custom.filter(n=>n.name!==t.name),t]
        remember("notices",custom)
        error="";info="Template saved on this computer."
    }
    async function lookup(){
        const token=++lookupId
        finding=true;error="";info="";body="";title="";citation=""
        try{
            if(version===esv){
                const result=await requestMain(Main.ESV_LOOKUP,{query,key:apiKey.trim()})
                if(token!==lookupId || !dialog.open)return
                if(!result?.body || !result.title)throw Error(result?.error||"ESV lookup timed out.")
                savedKey=result.saved;apiKey=""
                title=result.title;body=result.body;page=0
                citation="© 2001 Crossway · www.esv.org"
                acceptReading()
                info="Check the reference before saving."
                return
            }
            const result=await readPassage(query,version)
            if(token!==lookupId || !dialog.open)return
            const bible=$scriptures[version]
            const name=bible.customName||bible.name
            title=result.title+" · "+name
            citation=bible.attributionString || bible.copyright || (bible.attributionRequired ? name : "")
            body=result.body;page=0
            acceptReading()
            info="Review the passage and translation before saving."
        }catch(e){if(token===lookupId)error=String(e)}
        finally{if(token===lookupId)finding=false}
    }
    function chooseKind(value:string){
        if(kind===value)return
        lookupId++;finding=false;kind=value;error="";info="";page=0;citation=""
        if(value==="Sermon"){
            const sermon=items.find(x=>x.type==="show_placeholder"&&x.name==="Sermon slides")||items.find(x=>x.type==="section"&&x.name==="Sermon")
            if(sermon)target=sermon.id
        }
        if(value==="Scripture"){title="";body=""}
    }
    let status = "", busy = false, generation = 0
    let timer: ReturnType<typeof setInterval> | undefined
    $: items = project.shows
    $: selected = items[$activeShow?.index ?? -1]
    $: slot = selected?.type === "show_placeholder" ? selected : null
    $: choices = items.filter(x => x.type === "section" || x.type === "show_placeholder")
    $: content = pages(body)

    function open(which: string) {
        mode = which
        outline=[block("Title")]
        selectSection(0)
        const last=stored<Palette>("sermonPalette","Advent")
        theme=Object.hasOwn(palettes,last)?last:"Advent"
        page=0;query="";citation="";info="";finding=false;lookupId++
        apiKey=""
        void keyStatus("status")
        const preferred=stored<string>("version","") || $activeScripture.id
        version=preferred===esv ? esv : versions.find(([id])=>id===preferred)?.[0] || versions[0]?.[0] || ""
        custom=stored("notices",[]);templateName="";design="Centered";accent="#f7d599";from="";until="";seconds=5;both=false
        day=localDay();startAt="";finishAt="";opening=false
        const prefs=stored("loop",{time:"10:45",minutes:5,interval:5,timed:true})
        time=prefs.time;minutes=prefs.minutes;interval=prefs.interval;timed=prefs.timed
        error = ""
        const i = $activeShow?.index ?? -1
        target = slot?.id || items.slice(0, i + 1).reverse().find(x => x.type === "section")?.id || ""
        title = slot?.name || ""
        backdrop = ""
        body = ""
        kind = /^Sermon slides$/i.test(title) ? "Sermon" : /scripture|reading/i.test(title) ? "Scripture" : /song/i.test(title) ? "Song" : /countdown/i.test(title) ? "Media" : "Announcement"
        loop = items.slice(0, i + 1).reverse().find(x => x.type === "section")?.name === post ? post : pre
        if(which==="loop") loadTiming()
        dialog.showModal()
    }

    function loadTiming(){
        const preset=project.calvaryLoops?.[loop]
        const fallback=stored("loop",{time:"10:45",minutes:5,interval:5,timed:true})
        ;({time,minutes,interval,timed}=preset || fallback)
        day=preset?.day || localDay()
        startAt=preset?.startAt || ""
        finishAt=preset?.finishAt || ""
        opening=preset?.opening || false
    }
    function saveTiming(){
        const data={...project.calvaryLoops,[loop]:{day,startAt,finishAt,time,minutes,interval,timed,opening}}
        history({id:"UPDATE",newData:{key:"calvaryLoops",data},oldData:{id:projectId},location:{page:"show",id:"project_key"}})
    }

    function textBox(rows: string[], size = 76) {
        return { style: "top:80px;left:80px;height:920px;width:1760px;", align: "align-items:center;justify-content:center;",
            lines: rows.map(value => ({ align: "text-align:center;", text: [{ value, style: "font-size:" + size + "px;color:#ffffff;font-weight:600;" }] })) }
    }

    function add() {
        try {
            const place = destination(items, target)
            if (kind === "Media") {
                if (!files?.length) throw Error("Select an image or video.")
                const refs: ProjectShowRef[] = Array.from(files).map(file => {
                    const id = window.api.showFilePath(file)
                    if (!id || !isMediaExtension(getExtension(id))) throw Error("Unsupported file: " + file.name)
                    return { id, name: file.name, type: getMediaType(getExtension(id)) }
                })
                const next = [...items]
                next.splice(place.index, Number(place.replacePlaceholder), ...refs)
                history({ id:"UPDATE", newData:{key:"shows",data:next}, oldData:{id:projectId}, location:{page:"show",id:"project_key"} })
                activeShow.set({ ...refs[0], index: place.index })
            } else {
                if (kind!=="Sermon" && (!title.trim() || (!content.length && kind!=="Announcement"))) throw Error("Enter a title and slide text.")
                if(kind==="Announcement" && ((from && until && from>until) || !Number.isInteger(seconds) || seconds<1 || seconds>120)) throw Error("Check the dates and choose 1 to 120 seconds.")
                if(kind==="Scripture" && version)remember("version",version)
                let show = new ShowObj(false,"presentation","default",Date.now(),false)
                show.name=checkName(title.trim())
                if(kind==="Sermon"){
                    const name=outline.find(b=>b.kind==="Title")?.text||outline[0].text
                    show.name=checkName(name.trim().split(/\r?\n/)[0].slice(0,100))
                    fillSermon(show,outline,theme,backdrop,width,uid)
                    remember("sermonPalette",theme)
                }else if(kind==="Song"){
                    const parsed=chartLyrics(body)
                    const entry=convertText({name:title.trim(),category:"song",text:parsed.text,noFormatting:true,returnData:true,open:false})
                    const t={...stored("defaultTheme",standard)}
                    if(backdrop)t.background=backdrop
                    Object.assign(entry.show.meta,parsed.meta)
                    styleSong(entry.show,t,uid,measureText(t),false)
                    show=entry.show as ShowObj
                }else{
                    if(kind==="Announcement")Object.assign(show,{calvaryNotice:{from,until,seconds,both}})
                    if(citation)show.meta.copyright=citation
                    for(const rows of (content.length?content:[[]])){
                        const id=uid()
                        const box=kind==="Announcement"?noticeBox(title,rows,design,accent):textBox(rows,66)
                        const boxes:import("../../../types/Show").Item[]=[box]
                        if(kind==="Scripture"){
                            box.style="top:70px;left:110px;height:770px;width:1700px;"
                            const footer=textBox([title,...(citation?[citation]:[])],38)
                            footer.style="top:850px;left:100px;height:180px;width:1720px;"
                            boxes.push(footer)
                        }
                        show.slides[id]={group:"",color:null,settings:backdrop?{backgroundImage:backdrop}:{color:"#0c1b32"},notes:"",items:boxes}
                        show.layouts.default.slides.push({id})
                    }
                }
                history({id:"UPDATE", newData:{data:show,remember:{project:projectId,...place,calvarySlot:place.replacePlaceholder ? {...items[place.index]} : undefined}},oldData:{id:uid()},location:{page:"show",id:"show"}})
            }
            dialog.close()
        } catch (e) { error = String(e) }
    }

    function stop(message = "") {
        generation++
        clearInterval(timer)
        timer = undefined
        busy = false
        status = message
    }
    onDestroy(() => stop())
    $: if (busy && ($outLocked || $activeProject !== projectId)) stop("Stopped")
    function ids() {
        return getActiveOutputs($outputs,true,false,true).filter(id => $outputs[id]?.enabled && !$outputs[id].stageOutput)
    }
    function signature() {
        return JSON.stringify(ids().map(id => {
            const out = $outputs[id].out
            return [id, out?.slide, out?.background?.path]
        }))
    }
    async function run() {
        const token = ++generation
        const before = signature()
        busy = true
        error = ""
        try {
            if (!ids().length || $outLocked) throw Error("Enable and unlock an output first.")
            if (!Number.isInteger(interval) || interval < 1 || interval > 120) throw Error("Use 1–120 seconds.")
            const now=Date.now()
            const at=(clock:string)=>new Date(day+"T"+clock+":00").getTime()
            const start=startAt?at(startAt):now
            const end=loop===pre && timed ? at(time) : 0
            const finish=loop===post && finishAt ? at(finishAt) : 0
            if(!day || !Number.isFinite(start) || !Number.isFinite(end) || !Number.isFinite(finish) || (!startAt && day!==localDay()))throw Error("Use today for an immediate start or set the scheduled start time.")
            if(!Number.isInteger(minutes)||minutes<1||minutes>30)throw Error("Choose a countdown of 1 to 30 minutes.")
            if((end && end<=Math.max(now,start)) || (finish && finish<=Math.max(now,start)))throw Error("Choose a service or stop time after the start.")
            if(startAt && start<now)throw Error("Set a future start or clear the start time to begin now.")
            const list=section(items,loop)
            const extra=section(items,loop===pre?post:pre)
            const warm=end && minutes===5 ? section(items,"Warm-up").find(x=>x.type==="video"):undefined
            const first=end && opening ? section(items,"Service")[0] : undefined
            if(end && opening && (!first || (first.type && first.type!=="show")))throw Error("Fill the first Service item with a slide show before selecting automatic opening.")
            type Frame={slide?:any;path?:string;duration:number}
            const queue:Frame[]=[]
            let opener:Frame|undefined
            await loadShows(Array.from(new Set([...list,...extra,...(first?[first]:[])].filter(x=>!x.type||x.type==="show").map(x=>x.id))))
            for(const x of extra){
                if($showsCache[x.id]?.calvaryNotice?.both && !list.some(a=>a.id===x.id))list.push(x)
            }
            for(const [i,entry] of [...list,...(first?[first]:[])].entries()){
                const isOpener=i===list.length
                if(entry.type==="image"){queue.push({path:entry.id,duration:interval});continue}
                if(entry.type && entry.type!=="show") throw Error("Use images and slide shows in the loops. Put countdown video in Warm-up.")
                const show=$showsCache[entry.id]
                if(!show)throw Error("An announcement could not be loaded.")
                if(!isOpener && !eligible(show.calvaryNotice,day))continue
                const duration=show.calvaryNotice?.seconds || interval
                const layout = entry.layout || show.settings.activeLayout
                let path = ""
                const refs = _show(entry.id).layouts([layout]).ref()[0] || []
                refs.forEach((ref, index) => {
                    if (ref.data.disabled || !show.slides[ref.id]) return
                    if (ref.data.bindings?.length) throw Error("Use slides without output bindings in a loop.")
                    if (ref.data.background) path = show.media[ref.data.background]?.path || ""
                    const frame={slide:{id:entry.id,layout,index},path:show.slides[ref.id].settings?.backgroundImage || path,duration}
                    if(isOpener)opener??=frame
                    else queue.push(frame)
                })
            }
            if(first && !opener)throw Error("No enabled opening slide.")
            if(!queue.length && !end)throw Error("No eligible slides for this loop and date.")
            if(!queue.length && end && start<end-minutes*60000) status="Waiting for countdown"
            if(!queue.length && end)queue.push({duration:interval})
            for (const path of new Set([...queue.map(x => x.path), warm?.id,opener?.path])) {
                if (path && !(await doesMediaExist(path))) throw Error("Missing media: " + path)
            }
            if (token !== generation) return
            if (end && end <= Date.now()) throw Error("Service time passed while loading.")
            if (before !== signature() || $outLocked || !dialog.open) throw Error("Output changed. Start again.")
            remember("loop",{time,minutes,interval,timed})
            saveTiming()
            const durations=queue.map(x=>x.duration)
            function display(frame:Frame){
                setOutput("slide",frame.slide || null)
                setOutput("background",frame.path ? {path:frame.path,type:getMediaType(getExtension(frame.path)),loop:true,muted:true}:null)
            }
            let last: string | number = -1
            let expected = before
            function tick() {
                if (generation !== token) return
                if ($outLocked || expected !== signature()) return stop("Stopped · Output changed")
                const now=Date.now()
                if(now<start){status="Armed · "+day+" "+startAt;return}
                if(finish && now>=finish){display({duration:0});return stop("Post-service loop finished")}
                const cue=timedCue(now,start,end,minutes*60,durations)
                if(cue==="armed")return
                if (cue === last) return
                const previous = last
                last = cue
                if (cue === "done") {
                    display(opener||{duration:0})
                    return stop(opener?"Service · Opening slide":"Service time · Select opening slide")
                }
                if (typeof cue === "string") {
                    status = "Countdown · " + cue
                    if (warm) {
                        if (typeof previous !== "string") {
                            const [m,s] = cue.split(":").map(Number)
                            setOutput("slide",null)
                            setOutput("background",{type:"video",path:warm.id,name:warm.name,loop:false,startAt:300 - m*60 - s,isStandalone:true})
                        }
                    } else {
                        if (typeof previous !== "string") setOutput("background",null)
                        setOutput("slide",{id:"temp",tempItems:[textBox([cue],220)],settings:{backgroundColor:"#0c1b32"}})
                    }
                } else {
                    status = loop + " · " + (cue+1) + "/" + queue.length

                    const frame = queue[cue]
                    if(frame.slide || frame.path)display(frame)
                    else status="Waiting for countdown"
                }
                expected = signature()
            }
            dialog.close()
            timer = setInterval(() => { try { tick() } catch { stop("Stopped · Output error") } }, 250)
            tick()
        } catch (e) {
            if (token !== generation) return
            stop()
            error = String(e)
            if (!dialog.open) status = error
        }
    }
</script>

{#if status}<div class="status" role="status">{status}</div>{/if}
<div class="tools">
    <button class="primary" disabled={busy} on:click={() => open("add")}>{slot ? "Fill item" : "Create item"}</button>
    {#if busy}
        <button class="stop" on:click={() => stop("Stopped · Last frame held")}>Stop loop</button>
    {:else}
        <button on:click={() => open("loop")}>Run loop</button>
    {/if}
</div>
<dialog bind:this={dialog} on:close={()=>{apiKey="";lookupId++}} on:cancel={() => { if (busy) stop() }} on:keydown|stopPropagation={paste} on:keyup|stopPropagation>
    {#if mode === "add"}
        <h2>New service item</h2>
        <label>Location
            <select bind:value={target}>
                {#each choices as entry}
                    <option value={entry.id}>{entry.type === "section" ? "Add to" : "Fill"} · {entry.name}</option>
                {/each}
                <option value="">End of project</option>
            </select>
        </label>
        <div class="types">
            {#each ["Song","Scripture","Sermon","Announcement","Media"] as option}
                <button class:primary={kind === option} on:click={() => chooseKind(option)}>{option}</button>
            {/each}
        </div>
        {#if kind === "Media"}
            <label>Images or videos<input type="file" accept="video/*,image/*" multiple bind:files /></label>
            <p>Keep files in their current folder. For countdown playback, add one five-minute video to Warm-up.</p>
        {:else}
            {#if kind==="Sermon"}
                <div class="fields">
                    <label>Outline · {deck.pages.length} slides
                        <select value={current} disabled={finding} on:change={e=>selectSection(+e.currentTarget.value)}>
                            {#each outline as entry,i}
                                <option value={i}>{i+1}. {entry.kind} · {entry.text.slice(0,32)}</option>
                            {/each}
                        </select>
                    </label>
                    <label>Style<select bind:value={theme}>{#each Object.keys(palettes) as t}<option>{t}</option>{/each}</select></label>
                </div>
                <div class="fields">
                    <button disabled={finding||!current} on:click={()=>moveSection(-1)}>Move up</button>
                    <button disabled={finding||current===outline.length-1} on:click={()=>moveSection(1)}>Move down</button>
                    <button disabled={finding||outline.length===1} on:click={()=>{outline=outline.filter((_,i)=>i!==current);selectSection(Math.max(0,current-1))}}>Remove section</button>
                </div>
                <div class="fields">
                    <span>Add</span>
                    {#each kinds as option}
                        <button disabled={finding} on:click={()=>{outline=[...outline,block(option)];selectSection(outline.length-1)}}>{option}</button>
                    {/each}
                </div>
                <p>Editing {current+1} · {outline[current].kind}. New sections go at the end.</p>
            {/if}
            {#if kind==="Scripture" || (kind==="Sermon" && outline[current].kind==="Scripture")}
                <label>Bible translation
                    <select disabled={finding} bind:value={version} on:change={()=>{apiKey="";body="";title="";citation="";info="";error=""}}>
                        <option value={esv}>ESV · English Standard Version</option>
                        {#each versions as [id,bible]}<option value={id}>{bible.customName||bible.name}</option>{/each}
                    </select>
                </label>
                {#if version===esv}
                    {#if savedKey}
                        <div class="fields"><span>ESV key saved on this computer</span><button disabled={finding} on:click={()=>keyStatus("forget")}>Forget key</button></div>
                    {:else}
                        <label>Crossway API key<input class="edit" type="password" autocomplete="off" disabled={finding} bind:value={apiKey}/></label>
                        <p><Link url="https://api.esv.org/account/create-application/">Get an API key</Link> · Saved encrypted on this computer after a successful lookup.</p>
                    {/if}
                    <p><Link url="https://www.esv.org/">ESV® Bible</Link> © 2001 by Crossway, a publishing ministry of Good News Publishers. Used by permission. All rights reserved.</p>
                    <p>Keep stored passages within <Link url="https://api.esv.org/">Crossway’s limits</Link> of 500 verses total and half of each book. Remove older readings as needed.</p>
                {/if}
                <div class="fields">
                    <input class="edit" aria-label="Bible reference" on:input={()=>{if(version===esv){title="";body="";citation="";info=""}}} placeholder="Psalm 33:20-22" bind:value={query} disabled={finding} on:keydown={e=>{if(e.key==="Enter"&&!finding&&version)void lookup()}}/>
                    <button disabled={finding||!version||!query.trim()} on:click={lookup}>{finding?"Looking up…":"Look up"}</button>
                </div>
                {#if version===esv}<p>Enter a chapter or verse range. Lookup requires internet access. Saved slides work offline.</p>
                {:else}<p>Enter a chapter or verse range, or paste a passage below. Online translations require a connection during lookup.</p>{/if}
            {:else if kind==="Announcement"}
                <div class="fields">{#each [...notices,...custom] as t}<button on:click={()=>setNotice(t)}>{t.name}</button>{/each}</div>
                <div class="fields">
                    <label>Layout<select bind:value={design}><option>Centered</option><option>Left aligned</option></select></label>
                    <label>Headline color<input type="color" bind:value={accent}/></label>
                </div>
            {/if}
            {#if kind==="Sermon"}
                <label>{outline[current].kind}
                    <textarea class="edit" rows="3" disabled={finding} readonly={!!outline[current].citation} bind:value={outline[current].text} on:input={()=>{page=0;error=""}}></textarea>
                </label>
                <label>{outline[current].kind==="Title"?"Series or passage":outline[current].kind==="Scripture"?"Reference and translation":outline[current].kind==="Quotation"?"Author and source":"Supporting reference (optional)"}
                    <input class="edit" disabled={finding} readonly={!!outline[current].citation} bind:value={outline[current].source}/>
                </label>
                {#if outline[current].citation}
                    <button disabled={finding} on:click={()=>{outline[current]=block("Scripture");page=0}}>Clear passage</button>
                {/if}
                {#if !["Sermon slides","Sermon"].includes(items.find(x=>x.id===target)?.name||"")}<p>Check the location above. Automatic recording requires an item inside the Sermon section.</p>{/if}
                <SermonPreview pages={previewPages} bind:page {theme} {backdrop}/>
            {:else}
            <label>{kind==="Scripture"?"Passage and translation":kind==="Announcement"?"Headline":"Song title"}<input class="edit" readonly={kind==="Scripture" && version===esv} bind:value={title}/></label>
            <label>{kind==="Song"?"Lyrics or ChordPro":kind==="Scripture"?"Passage text":"Details"}
                <textarea class="edit" readonly={kind==="Scripture" && version===esv} rows="4" bind:value={body} on:input={()=>page=0} placeholder="Leave a blank line between slides"></textarea>
            </label>
            {#if kind!=="Song"}
                <div class="preview" style="container-type:inline-size" style:background-image={backdrop?"url("+JSON.stringify(encodeFilePath(backdrop))+")":"none"} class:left={kind==="Announcement"&&design==="Left aligned"}>
                    {#if kind==="Announcement"}<b style:color={accent}>{title}</b>{/if}
                    <div>{shown.join("\n")}</div>
                    {#if kind==="Scripture"}<small>{title}</small>{/if}
                </div>
                {#if content.length>1}
                    <div class="fields"><button disabled={page<=0} on:click={()=>page--}>Previous</button><span>Preview {page+1} / {content.length}</span><button disabled={page>=content.length-1} on:click={()=>page++}>Next</button></div>
                {/if}
            {/if}
            {/if}
            <div class="types">
                <BackgroundLibrary apply={path=>backdrop=path} sample={kind==="Sermon"?outline[current].text:content[0]?.join("\n") || title} label={backdrop ? "Change background" : "Backgrounds"} />
                {#if backdrop}
                    <img style="width:86px;aspect-ratio:16/9;object-fit:cover;border-radius:4px" src={encodeFilePath(backdrop)} alt="Current background" />
                    <button on:click={()=>backdrop=""}>Remove</button>
                {/if}
            </div>
            {#if kind==="Announcement"}
                <div class="fields">
                    <label>Show from<input type="date" bind:value={from}/></label>
                    <label>Through<input type="date" bind:value={until}/></label>
                    <label>Seconds per slide<input type="number" min="1" max="120" bind:value={seconds}/></label>
                </div>
                <label class="check"><input type="checkbox" bind:checked={both}/> Include in both loops when placed in either loop</label>
                <p>Blank dates are unrestricted. Dates affect automated loops only. Save a template to reuse the design and wording.</p>
                <div class="fields"><input class="edit" aria-label="Template name" placeholder="Template name" bind:value={templateName}/><button on:click={saveNotice}>Save template</button></div>
            {:else if kind==="Song"}
                <p>Separate sections with blank lines. The default song theme is applied when you save.</p>
            {/if}
            {#if info}<p role="status">{info}</p>{/if}
        {/if}
    {:else if mode === "loop"}
        <h2>Announcement playback</h2>
        <label>Section<select value={loop} on:change={e=>{loop=e.currentTarget.value;loadTiming()}}><option>{pre}</option><option>{post}</option></select></label>
        <div class="fields">
            <label>Playback date<input type="date" bind:value={day}/></label>
            <label>Start at · optional<input type="time" bind:value={startAt}/></label>
            <label>Default seconds<input type="number" bind:value={interval} min="1" max="120"/></label>
        </div>
        <p>Leave Start at blank to begin now. Keep CalvaryPresenter running with this project open. Times use this computer’s clock. A manual slide or background change stops automation.</p>
        {#if loop===pre}
            <label class="check"><input type="checkbox" bind:checked={timed}/> Switch from announcements to countdown</label>
            {#if timed}
                <div class="fields">
                    <label>Service starts<input type="time" bind:value={time}/></label>
                    <label>Countdown minutes<input type="number" min="1" max="30" bind:value={minutes}/></label>
                </div>
                <p>{minutes===5 && section(items,"Warm-up").find(x=>x.type==="video")?.name || "Built-in countdown"} · Use five minutes for a Warm-up video. With no announcements the countdown runs by itself.</p>
                <label class="check"><input type="checkbox" bind:checked={opening}/> At service time show the first filled slide in Service</label>
                {#if !opening}<p>At service time the slide and background clear for manual control.</p>{/if}
            {/if}
        {:else}
            <label>Stop and clear at · optional<input type="time" bind:value={finishAt}/></label>
        {/if}
        <p>Playback uses enabled slides and backgrounds. Announcement durations override the default. Slide actions and audio cues are skipped.</p>
    {/if}
    {#if error}<p role="alert">{error}</p>{/if}
    <div class="actions">
        {#if mode==="loop"}<button disabled={busy} on:click={()=>{saveTiming();dialog.close()}}>Save timing only</button>{/if}
        <button on:click={() => { if (busy) stop(); dialog.close() }}>Cancel</button>
        <button class="primary" disabled={busy || finding || (mode === "loop" && $outLocked)} on:click={() => mode === "add" ? add() : run()}>
            {mode === "add" ? "Save to service" : busy ? "Loading…" : $outLocked ? "Output locked" : startAt ? "Arm scheduled loop" : "Start on output"}
        </button>
    </div>
</dialog>
<style>
    dialog:not([open]) { display:none; }
    .tools,.actions,.types { display:flex; gap:6px; }
    .tools { padding:7px 10px 0; background:#142236; flex:none; }
    .tools button,.types button { flex:1; }
    .status { padding:7px 10px; color:#98d9ff; background:#112032; flex:none; }
    button,input,textarea,select { font:inherit; color:#f5f8ff; background:#0e192a; border:1px solid #425a78; padding:9px; border-radius:6px; }
    button { background:#253c56; cursor:pointer; }
    button:hover { filter:brightness(1.2); }
    button:disabled { opacity:.55; cursor:default; }
    button.primary { background:#205eaa; border-color:#4b8edb; }
    button.stop { background:#933732; }
    dialog { position:fixed; inset:0; margin:auto; width:min(640px,92vw); max-height:86vh; overflow:auto; background:#172437; color:#f2f7ff; padding:24px; border-radius:14px; border:1px solid #425a78; }
    dialog::backdrop { background:#050a14ac; }
    h2 { font-size:1.35em; }
    label { display:flex; flex-direction:column; gap:7px; margin:16px 0; color:#c5dbf1; }
    label.check { flex-direction:row; align-items:center; }
    input[type=checkbox] { width:18px; height:18px; }
    textarea { resize:vertical; min-height:80px; }
    .fields {display:flex;gap:10px;flex-wrap:wrap;align-items:center;margin:10px 0}
    .fields select{max-width:100%;min-width:0}
    .fields input.edit,.fields label{flex:1;min-width:110px;margin:0}
    .fields input{min-width:0;box-sizing:border-box;max-width:100%}
    .preview{display:flex;flex-direction:column;align-items:center;justify-content:center;aspect-ratio:16/9;background:#0c1b32 center/cover;text-align:center;border-radius:7px;text-shadow:0 2px 5px black;margin:10px 0}
    .preview.left{align-items:flex-start;text-align:left}
    .preview div,.preview b,.preview small{margin:0 7%;white-space:pre-wrap;overflow-wrap:anywhere}
    .preview b{font-size:4.7cqw}
    .preview div{font-size:3.2cqw;line-height:1.22}
    .preview small{font-size:2cqw;margin-top:2%}
    label,p,.status{white-space:normal;overflow-wrap:anywhere}
    input[type=color]{width:100%;height:40px;padding:3px}
    p { line-height:1.45; color:#b4c9e1; margin:8px 0; }
    p[role=alert] { color:#ffbf96; }
    .actions { justify-content:flex-end; margin-top:20px; }
</style>
