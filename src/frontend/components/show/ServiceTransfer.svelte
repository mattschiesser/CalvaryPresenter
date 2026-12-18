<script lang="ts">
    import { uid } from "uid"
    import { Main } from "../../../types/IPC/Main"
    import { independentCopy, type TransferRequest } from "../../../types/servicePackage"
    import { requestMain } from "../../IPC/main"
    import { activeProject, projects, showsCache, projectView, activeRename } from "../../stores"
    import { sermonStatus } from "../../audio/sermon"
    import { formatToFileName } from "../helpers/show"
    import { getAccess } from "../../utils/profile"
    import { history } from "../helpers/history"
    import { loadShows } from "../helpers/setShow"
    import { stored } from "./sundayKit"
    import { pre, post } from "./servicePlan"

    let panel: HTMLDialogElement
    let busy = false,
        message = "",
        error = ""
    $: project = $activeProject ? $projects[$activeProject] : null
    $: blanks = project?.shows.filter((x) => x.type === "show_placeholder").length || 0

    async function transfer(op: "export" | "import") {
        if (busy) return
        busy = true
        error = message = ""
        try {
            let request: TransferRequest
            if (op === "export") {
                if (!project) throw Error("Open a service first.")
                const { name, shows, created, calvaryLoops, timeline } = structuredClone(project)
                const ids = [...new Set(shows.filter((x) => (x.type || "show") === "show").map((x) => x.id))]
                await loadShows(ids)
                const missing = ids.filter((id) => !$showsCache[id])
                if (missing.length)
                    throw Error("Missing shows: " + missing.map((id) => shows.find((x) => x.id === id)?.name || id).join(", "))
                const { time, minutes, interval, timed } = stored("loop", { time: "10:45", minutes: 5, interval: 5, timed: true })
                const defaults = { time, minutes, interval, timed, day: "", startAt: "", finishAt: "", opening: false }
                const loops = { [pre]: defaults, [post]: defaults, ...calvaryLoops }
                request = {
                    op,
                    data: {
                        project: { name, shows, created, parent: "/", timeline, calvaryLoops: loops },
                        shows: Object.fromEntries(ids.map((id) => [id, $showsCache[id]]))
                    }
                }
            } else request = { op }
            const result = await requestMain(Main.SERVICE_TRANSFER, request, undefined, 3600000)
            if (!result) throw Error("Service transfer timed out.")
            if (result.error) throw Error(result.error)
            if (result.data) {
                if ($sermonStatus !== "Sermons") throw Error("Finish recording and disarm before importing.")
                const copy = independentCopy(result.data, () => uid())
                for (const entry of copy.entries) entry.show.name = formatToFileName(entry.show.name)
                const names = new Map(copy.entries.map((x) => [x.id, x.show.name]))
                for (const ref of copy.project.shows) if (names.has(ref.id)) ref.name = names.get(ref.id)
                if (copy.entries.length) history({ id: "SHOWS", newData: { data: copy.entries }, location: { page: "show" } })
                history({
                    id: "UPDATE",
                    newData: { data: copy.project },
                    oldData: { id: copy.id },
                    location: { page: "show", id: "project" }
                })
                activeRename.set("")
                projectView.set(false)
                message =
                    "Opened " +
                    copy.project.name +
                    ". Save the new project and check both loops before rehearsal. Playback is off for this import."
            } else message = result.message || ""
        } catch (e) {
            error = e instanceof Error ? e.message : String(e)
        } finally {
            busy = false
        }
    }
</script>

<button
    class="launch"
    on:click={() => {
        error = message = ""
        panel.showModal()
    }}>Transfer</button
>
<dialog
    bind:this={panel}
    on:cancel={(e) => {
        if (busy) e.preventDefault()
    }}
>
    <h2>Transfer a service</h2>
    <h3>{project?.name || "No service selected"}</h3>
    {#if project}
        <p>{project.shows.length} items including sections · {blanks} unfilled slots</p>
        <p>
            Use Run loop → Save timing only for each loop. Unset loops use this computer’s defaults. Export includes linked media and slide
            text.
        </p>
        <button class="primary" disabled={busy} on:click={() => transfer("export")}>Export service</button>
    {/if}
    <hr />
    <p>Import a trusted .calvary file as a separate project with its own song copies. Existing projects stay in the library.</p>
    {#if $sermonStatus !== "Sermons"}<p>Finish recording, review any pending take and disarm before importing.</p>{/if}
    <button
        disabled={busy || $sermonStatus !== "Sermons" || ["read", "none"].includes(getAccess("projects").global)}
        on:click={() => transfer("import")}>Import as new project</button
    >
    {#if busy}<p role="status">Waiting for file selection or transfer to finish…</p>{/if}
    {#if message}<p role="status">{message}</p>{/if}
    {#if error}<p role="alert">{error}</p>{/if}
    <footer><button disabled={busy} on:click={() => panel.close()}>Close</button></footer>
</dialog>

<style>
    dialog {
        background: #122338;
        color: #f4f8ff;
        border: 1px solid #465e77;
        border-radius: 14px;
        width: min(480px, 80vw);
        padding: 26px;
        max-height: 80vh;
        overflow: auto;
        white-space: normal;
        text-align: left;
    }
    dialog::backdrop {
        background: #06101ebd;
    }
    h2,
    h3 {
        margin: 0 0 14px;
    }
    p {
        font-size: 15px;
        line-height: 1.5;
        color: #c5d6e7;
        white-space: pre-wrap;
        overflow-wrap: anywhere;
    }
    hr {
        border: 0;
        border-top: 1px solid #40546b;
        margin: 20px 0;
    }
    button {
        background: #294a6b;
        color: white;
        border-radius: 6px;
        padding: 10px 14px;
        font-weight: 600;
        cursor: pointer;
    }
    .launch {
        flex: none;
        padding: 0 10px;
        border-radius: 0;
    }
    .primary {
        background: #1563ac;
    }
    button:hover {
        background: #316ea6;
    }
    button:disabled {
        opacity: 0.55;
        cursor: default;
    }
    [role="alert"] {
        color: #ffbdaf;
    }
    [role="status"] {
        color: #8fe6d0;
    }
    footer {
        display: flex;
        justify-content: flex-end;
        margin-top: 12px;
    }
</style>
