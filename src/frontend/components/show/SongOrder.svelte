<script lang="ts">
    import SongThemes from "./SongThemes.svelte"
    import type { Show, SlideData } from "../../../types/Show"
    import { cachedShowsData, outputs, outLocked } from "../../stores"
    import { history } from "../helpers/history"
    import { getSlideGroups } from "./tools/groups"
    import { jumpTargets, moveSection } from "./songSequence"

    export let show: Show
    export let showId: string
    export let layout: string
    export let slides: SlideData[]
    export let locked: boolean
    export let take: (event: MouseEvent, index: number) => void

    let editor: HTMLDialogElement
    let draft: SlideData[] = []
    let snapshot = ""
    let drag = -1, over = -1
    $: arrangement = show.layouts[layout]
    $: groups = getSlideGroups(showId, {[showId]:show}, $cachedShowsData) as {id:string;group:string;color:string|null}[]
    $: labels = new Map(groups.map(g=>[g.id,g.group]))
    $: targets = jumpTargets(slides)
    $: live = Object.values($outputs).filter(o=>o.enabled && o.out?.slide?.id===showId && o.out.slide.layout===layout).map(o=>o.out!.slide!.index)
    $: stale = snapshot !== JSON.stringify(arrangement?.slides)
    $: blocked = locked || !!arrangement?.timeline?.actions?.length || !!arrangement?.recording?.length || !!arrangement?.slides.some(s=>show.slides[s.id]?.locked)

    function open(){
        snapshot=JSON.stringify(arrangement.slides)
        draft=JSON.parse(snapshot)
        editor.showModal()
    }
    function save(){
        if(blocked || stale || live.length || !draft.length) return
        const songSectionOrder = Array.from(new Set([
            ...(arrangement.songSectionOrder || []),
            ...arrangement.slides.map(s => s.id),
            ...Object.keys(show.slides).filter(id => show.slides[id].group !== null)
        ]))
        history({id:"UPDATE",newData:{key:"layouts",subkey:layout,data:{...arrangement,slides:draft,songSectionOrder}},oldData:{id:showId},location:{page:"show",id:"show_key"}})
        editor.close()
    }
    function repeat(index:number){
        const copy=JSON.parse(JSON.stringify(draft[index]))
        draft=[...draft.slice(0,index+1),copy,...draft.slice(index+1)]
    }
    function start(e:DragEvent,index:number){
        drag=index
        if(e.dataTransfer){
            e.dataTransfer.effectAllowed="move"
            e.dataTransfer.setData("text/plain",String(index))
        }
    }
    function drop(index:number){
        draft=moveSection(draft,drag,index)
        drag=over=-1
    }
</script>

<div class="bar">
    <button class="arrange" disabled={blocked} on:click={open}>Arrange</button>
    <SongThemes {showId} {locked} />
    <strong>{$outLocked ? "Output locked" : "Jump live"}</strong>
    <div class="strip">
        {#each targets as section,i}
            {@const name=labels.get(section.id) || show.slides[section.id]?.group || "Section "+(i+1)}
            <button class:live={live.some(n=>n!==undefined && n>=section.first && n<=section.last)}
                disabled={$outLocked || section.target<0} title={"Send "+name+" to output · Slide "+(section.target+1)}
                on:click={(event)=>take(event,section.target)}>{name}</button>
        {/each}
    </div>
</div>
<dialog bind:this={editor} on:keydown|stopPropagation on:keyup|stopPropagation on:close={()=>drag=over=-1}>
    <header><h2>Arrange song</h2><button on:click={()=>editor.close()}>Cancel</button></header>
    <p>{show.name} · {arrangement?.name || "Current layout"}</p>
    <p>Drag a row or use the arrows. Repeat inserts a copy directly below. Removing a section keeps its lyrics in Groups.</p>
    <div class="list">
        {#each draft as section,i}
            {@const slide=show.slides[section.id]}
            {@const name=labels.get(section.id) || slide?.group || "Section "+(i+1)}
            <div class="row" role="group" aria-label={name} draggable="true"
                class:before={over===i && drag>i} class:after={over===i && drag>=0 && drag<i}
                on:dragstart|stopPropagation={(e)=>start(e,i)}
                on:dragover|preventDefault|stopPropagation={()=>over=i}
                on:drop|preventDefault|stopPropagation={()=>drop(i)}
                on:dragend|stopPropagation={()=>drag=over=-1}>
                <span class="handle">⠿ {i+1}</span>
                <div class="title"><b>{name}{section.disabled ? " (disabled)" : ""}</b>
                    <small>{slide?.items[0]?.lines?.[0]?.text.map(t=>t.value).join("") || "No text"}</small>
                </div>
                <span>{1+(slide?.children?.length || 0)} {slide?.children?.length ? "slides" : "slide"}</span>
                <button aria-label={"Move "+name+" up"} disabled={i===0} on:click={()=>draft=moveSection(draft,i,i-1)}>↑</button>
                <button aria-label={"Move "+name+" down"} disabled={i===draft.length-1} on:click={()=>draft=moveSection(draft,i,i+1)}>↓</button>
                <button on:click={()=>repeat(i)}>Repeat</button>
                <button aria-label={"Remove "+name} title="Remove from order" disabled={draft.length===1} on:click={()=>draft=draft.filter((_,n)=>n!==i)}>×</button>
            </div>
        {/each}
    </div>
    {#if live.length}<p role="status">This song is on output. Clear it or switch songs before saving.</p>
    {:else if stale}<p role="status">The order changed. Reopen Arrange to load the latest version.</p>
    {:else}<p>Saving updates this layout wherever it is used.</p>{/if}
    <footer><button on:click={()=>draft=JSON.parse(snapshot)}>Reset</button>
        <button class="arrange" disabled={blocked || !!live.length || stale || !draft.length || JSON.stringify(draft)===snapshot} on:click={save}>Save order</button>
    </footer>
</dialog>
<style>
    .bar,header,footer,.row,.strip{display:flex;align-items:center;gap:8px}
    .bar{flex:none;min-width:0;background:#142238;padding:5px 12px 8px;color:#eef5ff}
    .strip{overflow-x:auto;min-width:0;gap:5px}
    button{cursor:pointer;background:#243850;color:#edf5ff;border:1px solid #415975;border-radius:5px;padding:6px 10px;white-space:nowrap;font:inherit;flex:none}
    button:hover:not(:disabled){background:#315883}
    button:disabled{opacity:.45;cursor:default}
    button.live{background:#105846;border-color:#41d2a0}
    strong{color:#a9c3e0;white-space:nowrap;font-size:.9em;margin:0 4px}
    .arrange{background:#215f9e;border-color:#478bd1}
    dialog:not([open]){display:none}
    dialog{position:fixed;inset:0;margin:auto;width:min(720px,94vw);max-height:86vh;display:flex;flex-direction:column;background:#152238;color:#eef5ff;padding:22px;border:1px solid #395674;border-radius:12px}
    dialog::backdrop{background:#050a14b5}
    h2{font-size:1.3em}
    header,footer{justify-content:space-between;flex:none}
    p{color:#bcd0e7;white-space:normal;line-height:1.45;margin:8px 0;flex:none}
    p[role=status]{color:#ffcf87}
    .list{min-height:0;overflow:auto;margin:8px 0}
    .row{background:#0e1a2c;margin-bottom:4px;padding:8px;cursor:grab;border-block:2px solid transparent;user-select:none}
    .before{border-top-color:#78bbff}
    .after{border-bottom-color:#78bbff}
    .title{flex:1;min-width:0}
    small,b{display:block;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
    small,span{color:#acc3df;font-size:.87em}
    .handle{width:42px;font-size:1em}
</style>
