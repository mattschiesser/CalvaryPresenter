<script lang="ts">
    import type { Page, Palette } from "./sermonSlides"
    import { palettes } from "./sermonSlides"
    import { encodeFilePath } from "../helpers/media"
    export let pages: Page[]
    export let page: number
    export let theme: Palette
    export let backdrop: string
    $: current = pages[Math.min(page, pages.length - 1)]
</script>

{#if current}
    <div
        class="screen" style="container-type:inline-size"
        style:background-color={palettes[theme].base}
        style:background-image={backdrop ? "url(" + JSON.stringify(encodeFilePath(backdrop)) + ")" : "none"}
    >
        {#each current.boxes as box}
            <div
                class="box"
                style:top={box.y / 10.8 + "%"}
                style:height={box.height / 10.8 + "%"}
                style:font-size={box.size / 19.2 + "cqw"}
                style:font-weight={box.bold ? 700 : 400}
                style:text-align={box.left ? "left" : "center"}
                style:color={box.color}
            >
                {box.rows.join("\n")}
            </div>
        {/each}
    </div>
    <nav aria-label="Sermon section preview">
        <button disabled={page <= 0} on:click={() => page--}>Previous</button>
        <span>{current.group}</span>
        <button disabled={page >= pages.length - 1} on:click={() => page++}>Next</button>
    </nav>
{/if}

<style>
    .screen {
        position: relative;
        aspect-ratio: 16/9;
        overflow: hidden;
        background: center/cover;
        border-radius: 6px;
    }
    .box {
        position: absolute;
        display: flex;
        flex-direction: column;
        justify-content: center;
        left: 7.55%;
        right: 7.55%;
        font-family: Arial, sans-serif;
        line-height: 1.24;
        white-space: pre;
        text-shadow: 0 2px 5px black;
    }
    nav {
        display: flex;
        align-items: center;
        justify-content: space-between;
        margin: 8px 0;
        color: #c5dbf1;
    }
    button {
        font: inherit;
        color: white;
        padding: 8px 14px;
        background: #253c56;
        border: 1px solid #425a78;
        border-radius: 6px;
        cursor: pointer;
    }
    button:disabled {
        opacity: 0.45;
    }
</style>
