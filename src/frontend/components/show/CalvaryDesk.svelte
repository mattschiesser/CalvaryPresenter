<script lang="ts">
    import Slide from "../slide/Slide.svelte"
    import type { Show } from "../../../types/Show"
    import { tick } from "svelte"

    import { outputs } from "../../stores"
    import { getActiveOutputs } from "../helpers/output"
    import { deskStatus } from "./deskStatus"

    export let layout: string
    export let show: Show
    export let showId: string
    export let slides: any[]
    export let locked: boolean
    export let take: (event: MouseEvent, index: number) => void

    let position = 0
    let strip: HTMLElement
    $: available = slides.map((ref, i) => ({ ref, i })).filter(({ ref }) => !ref.disabled && show.slides[ref.id])
    $: selected = available[position] || available[0]
    $: current = selected ? available.indexOf(selected) : -1

    $: targets = getActiveOutputs($outputs, true, true, true)
        .map(id => $outputs[id])
        .filter(output => output?.enabled && !output.stageOutput && !("isKeyOutput" in output && output.isKeyOutput))
        .map(output => output.out?.slide)
    $: status = deskStatus(targets, showId, layout, selected?.i ?? -3)

    export function previewSection(slideIndex: number) {
        const position = available.findIndex(entry => entry.i === slideIndex)
        if (position >= 0) void choose(position)
    }

    async function choose(index: number) {
        position = index
        await tick()
        strip?.children[index]?.scrollIntoView({ block: "nearest", inline: "nearest" })
    }
</script>

<div class="desk">
    {#if selected}
        <div class="controls">
            <strong>Preview · Slide {selected.i + 1}</strong>
            <span role="status" class="badge" class:matches={status.matches} title="Compares slide selection only. Check the projector separately.">{status.label}</span>
            <span>{current + 1} / {available.length}</span>
            <button disabled={current <= 0} on:click={() => choose(current - 1)}>Previous</button>
            <button disabled={current + 1 >= available.length} on:click={() => choose(current + 1)}>Next</button>
            <button class="take" disabled={locked} on:click={(e) => take(e, selected.i)}>{locked ? "Output locked" : "Send to output"}</button>
        </div>
        <div class="canvas">
            <div class="picture" inert>
                {#key selected.i}
                    <Slide {showId} {show} slide={show.slides[selected.ref.id]} layoutSlides={slides} layoutSlide={selected.ref} index={selected.i} noQuickEdit centerPreview />
                {/key}
            </div>
        </div>
        <div class="strip" bind:this={strip}>
            {#each available as entry, n}
                <div class="tile" class:chosen={current === n}>
                    {#if status.marked.has(entry.i)}<span class="marker">OUTPUT</span>{/if}
                    <div inert>
                        <Slide {showId} {show} slide={show.slides[entry.ref.id]} layoutSlides={slides} layoutSlide={entry.ref} index={entry.i} noQuickEdit centerPreview />
                    </div>
                    <button aria-label={"Preview slide " + (entry.i + 1)} aria-pressed={current === n} on:click={() => choose(n)}></button>
                </div>
            {/each}
        </div>
    {:else}
        <p>No enabled slides. Switch to Grid to edit this show.</p>
    {/if}
</div>

<style>
    .desk { flex: 1; min-height: 0; display: flex; flex-direction: column; color: #e6f0ff; background: #101722; }
    .marker { position:absolute; top:5px; right:5px; z-index:2; pointer-events:none; font-size:11px; font-weight:700; letter-spacing:0.07em; color:#09261f; background:#74e2bc; border-radius:4px; padding:2px 6px; }
    .badge { color:#ffda97; background:#382f25; padding:5px 9px; border-radius:5px; font-size:.88em; }
    .matches { color:#94ebce; background:#113c36; }
    .controls { flex-wrap:wrap; }
    .strip { padding-inline-end:180px !important; }
    .controls, .strip { display: flex; align-items: center; gap: 8px; background: #19263a; padding: 10px 14px; flex: none; overflow-x: auto; }
    strong { color: #92c9ff; margin-right: auto; }
    span { white-space: nowrap; font-variant-numeric: tabular-nums; }
    button { font: inherit; color: inherit; background: #2b405d; border: 0; border-radius: 6px; padding: 8px 12px; cursor: pointer; white-space: nowrap; }
    button:hover { background: #39557a; }
    button:disabled { opacity: .45; cursor: default; }
    .take { background: #1965bc; }
    .take:hover { background: #2277d6; }
    .canvas { flex: 1; min-height: 0; overflow: auto; container-type: size; display: grid; justify-items: center; align-items: safe center; }
    .picture { width: min(96cqw, 152cqh); }
    .tile { position: relative; flex: 0 0 156px; border: 2px solid transparent; border-radius: 6px; }
    .chosen { border-color: #65bbff; background: #27476c; }
    .tile button { position: absolute; inset: 0; width: 100%; height: 100%; background: transparent; }
    .tile button:hover, button:focus-visible { outline: 2px solid #acd9ff; }
</style>
