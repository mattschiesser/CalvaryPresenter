<script lang="ts">
    import { onMount } from "svelte"
    import { sermonControls, sermonStatus } from "../../audio/sermon"
    import { activeProject, projects, shows, outputs, outputState } from "../../stores"
    import { getActiveOutputs } from "../helpers/output"
    import { encodeFilePath } from "../helpers/media"
    import { requestMain } from "../../IPC/main"
    import { Main } from "../../../types/IPC/Main"
    import { sermonPosition, recordingCue, type Take, type SermonMeta, type SermonRequest } from "../../../types/sermon"
    import { stored, remember, localDay } from "./sundayKit"

    let dialog: HTMLDialogElement
    let phase = "idle",
        message = "",
        busy = "",
        pending = "",
        armedProject = "",
        armedOutput = ""
    let device = stored<string>("sermonDevice", ""),
        channel = stored<number>("sermonChannel", 0)
    let devices: MediaDeviceInfo[] = [],
        channels = 0,
        level = 0,
        elapsed = 0,
        started = 0
    let stream: MediaStream | undefined, ctx: AudioContext | undefined, node: AudioWorkletNode | undefined
    let takes: Take[] = [],
        selected = "",
        ffmpeg = false,
        loadedProject = ""
    let meta = defaults(""),
        id = "",
        sequence = 0,
        queue = Promise.resolve(),
        failed = false
    let lastSignal = 0,
        quiet = false
    let flushed = () => {},
        finishing = Promise.resolve()
    const fields: (keyof SermonMeta)[] = ["title", "speaker", "date", "series", "tags", "description"]
    const time = (s: number) => Math.floor(s / 60) + ":" + String(Math.floor(s % 60)).padStart(2, "0")
    $: project = $activeProject ? $projects[$activeProject] : null
    $: targets = getActiveOutputs($outputs, true, true, true).filter(
        (k) => $outputs[k]?.enabled && !$outputs[k].invisible && !$outputs[k].stageOutput
    )
    $: target = armedOutput || targets.find((k) => $outputState.some((o) => o.id === k && o.active === true)) || targets[0] || ""
    $: live = $outputState.some((o) => o.id === target && o.active === true)
    $: out = $outputs[target]?.out
    $: slide = out?.slide
    $: position = sermonPosition(
        project?.shows || [],
        slide?.id || (out?.background?.isStandalone ? out.background.path : "") || "",
        slide?.projectIndex
    )
    $: hasSection = project?.shows.some((i) => i.type === "section" && i.name?.trim().toLowerCase() === "sermon")
    $: locked = phase === "armed" || phase === "recording" || phase === "saving"
    $: cue = recordingCue(
        phase === "armed" || phase === "recording",
        phase === "recording",
        live,
        armedProject === $activeProject,
        position
    )
    $: if (cue === "start") start()
    $: if (cue === "stop") void stop()
    $: if (phase === "armed" && armedProject !== $activeProject) release()
    $: if (pending && !$outputState.some((o) => o.active === true) && phase === "idle" && !busy) open()
    $: $sermonStatus =
        phase === "recording"
            ? "● REC " + time(elapsed) + (quiet ? " · Check signal" : "")
            : phase === "saving"
              ? "Saving audio"
              : phase === "armed"
                ? position === "ambiguous"
                    ? "Check cue"
                    : "Armed"
                : message
                  ? "Check audio"
                  : pending
                    ? "Review sermon"
                    : "Sermons"

    function defaults(name: string): SermonMeta {
        const date = new Date(name.split(" · ").pop() || "")
        return {
            title: "",
            series: stored<string>("sermonSeries", ""),
            speaker: stored<string>("sermonSpeaker", "Matt Schiesser"),
            date: localDay(isNaN(date.valueOf()) ? new Date() : date),
            tags: "",
            description: ""
        }
    }
    async function file(request: SermonRequest) {
        const result = await requestMain(Main.SERMON_AUDIO, request, undefined, request.op === "mp3" ? 300000 : 15000)
        if (!result || result.error) throw Error(result?.error || "Recording storage did not respond.")
        return result
    }
    function choose(key: string) {
        selected = key
        const take = takes.find((t) => t.id === key)
        meta = take ? { ...take.meta } : defaults(project?.name || "")
        loadedProject = $activeProject || ""
    }
    function open() {
        if (!dialog.open) dialog.showModal()
        if (phase !== "idle" || busy) return
        if (pending) {
            choose(pending)
            pending = ""
        } else if (loadedProject !== ($activeProject || "")) choose("")
        void file({ op: "list" })
            .then((r) => (takes = r.takes || []))
            .catch((e) => (message = String(e)))
        void requestMain(Main.FFMPEG_CHECK).then((r) => (ffmpeg = !!r?.installed))
        void enumerate().catch((e) => (message = String(e)))
    }
    async function enumerate() {
        devices = (await navigator.mediaDevices.enumerateDevices()).filter((d) => d.kind === "audioinput")
    }
    function release() {
        node?.disconnect()
        if (node) node.port.onmessage = null
        node = undefined
        stream?.getTracks().forEach((t) => t.stop())
        stream = undefined
        void ctx?.close()
        ctx = undefined
        phase = "idle"
        armedOutput = armedProject = ""
        level = channels = 0
    }
    function fault(reason: string) {
        message = reason
        if (phase === "recording") void stop()
        else if (phase !== "saving") release()
    }
    async function check() {
        release()
        phase = "checking"
        message = ""
        try {
            stream = await navigator.mediaDevices.getUserMedia({
                video: false,
                audio: {
                    deviceId: device ? { exact: device } : undefined,
                    channelCount: { ideal: 32 },
                    echoCancellation: false,
                    autoGainControl: false,
                    noiseSuppression: false
                }
            })
            await enumerate()
            ctx = new AudioContext()
            await ctx.audioWorklet.addModule(new URL("./sermon-pcm.js", location.href).href)
            await ctx.resume()
            node = new AudioWorkletNode(ctx, "sermon-pcm", {
                channelCountMode: "max",
                channelInterpretation: "discrete",
                outputChannelCount: [1]
            })
            node.port.onmessage = onAudio
            node.port.postMessage(channel)
            node.onprocessorerror = () => fault("Audio processing stopped. Check the input.")
            ctx.createMediaStreamSource(stream).connect(node).connect(ctx.destination)
            stream.getAudioTracks()[0].onended = () => fault("Recording input disconnected. Check the saved audio.")
            phase = "ready"
            if (!dialog.open) release()
        } catch (e) {
            fault("Cannot open that input. Check microphone access or select another device. " + String(e))
        }
    }
    function arm() {
        if (!node || !project || channel >= channels || !stream?.active) return
        remember("sermonDevice", device)
        remember("sermonChannel", channel)
        remember("sermonSeries", meta.series)
        remember("sermonSpeaker", meta.speaker)
        armedProject = $activeProject || ""
        armedOutput = target
        phase = "armed"
        dialog.close()
    }
    function start() {
        if (!node || phase !== "armed") return
        meta = { ...meta, title: meta.title.trim() || (slide && $shows[slide.id]?.name) || "Sermon" }
        id = Date.now() + "-" + crypto.randomUUID()
        sequence = elapsed = 0
        started = lastSignal = Date.now()
        quiet = false
        failed = false
        queue = Promise.resolve()
        phase = "recording"
        node.port.postMessage("start")
    }
    function onAudio({ data }: MessageEvent) {
        if (data.done) {
            flushed()
            return
        }
        if (data.channels) {
            channels = data.channels
            level = data.peak
            if (level > 0.0001) lastSignal = Date.now()
            if (locked && channel >= channels && phase !== "saving") fault("Selected channel is unavailable.")
            return
        }
        if (!data.pcm || !ctx || failed) return
        const request: SermonRequest = {
            op: "append",
            id,
            pcm: data.pcm,
            rate: ctx.sampleRate,
            sequence: sequence++,
            meta: { ...meta }
        }
        queue = queue
            .then(async () => {
                if (!failed) await file(request)
            })
            .catch((e) => {
                failed = true
                fault("Audio write failed. " + String(e))
            })
    }
    function stop() {
        if (phase !== "recording") return finishing
        phase = "saving"
        finishing = finish()
        return finishing
    }
    async function finish() {
        const done = new Promise<void>((resolve) => {
            flushed = resolve
        })
        node?.port.postMessage("stop")
        await Promise.race([done, new Promise((resolve) => setTimeout(resolve, 1300))])
        if (node) node.port.onmessage = null
        await queue
        try {
            takes = (await file({ op: "list" })).takes || []
            if (!takes.some((t) => t.id === id)) throw Error("No audio saved. Check your recording input and storage.")
            choose(id)
            if (!dialog.open) pending = id
            else void requestMain(Main.FFMPEG_CHECK).then((r) => (ffmpeg = !!r?.installed))
        } catch (e) {
            message = message || String(e)
        } finally {
            release()
        }
    }
    async function action(op: "save" | "mp3" | "reveal" | "install") {
        if (busy) return
        busy = op
        message = ""
        try {
            if (op === "install") {
                const r = await requestMain(Main.FFMPEG_DOWNLOAD, undefined, undefined, 300000)
                if (!r?.success) throw Error(r?.error || "Download failed.")
                ffmpeg = true
                return
            }
            if (op !== "reveal") {
                const { take } = await file({ op, id: selected, meta: { ...meta } })
                if (take) takes = takes.map((t) => (t.id === selected ? take : t))
                if (op === "save") {
                    dialog.close()
                    return
                }
            }
            dialog.querySelector("audio")?.pause()
            await file({ op: op === "mp3" ? "logos" : "reveal", id: selected })
        } catch (e) {
            message = String(e)
        } finally {
            busy = ""
        }
    }
    onMount(() => {
        sermonControls.open = open
        sermonControls.shutdown = async () => {
            await stop()
            release()
        }
        const timer = setInterval(() => {
            if (phase === "recording") {
                elapsed = Math.floor((Date.now() - started) / 1000)
                quiet = Date.now() - lastSignal > 10000
            }
        }, 500)
        return () => {
            clearInterval(timer)
            void sermonControls.shutdown()
        }
    })
</script>

<dialog
    bind:this={dialog}
    on:close={() => {
        if (phase === "ready") release()
        dialog.querySelector("audio")?.pause()
    }}
    on:keydown|stopPropagation
    on:keyup|stopPropagation
>
    <header>
        <strong>{selected ? "Ready to publish?" : "Sermon recording"}</strong><button on:click={() => dialog.close()}>Close</button>
    </header>
    {#if message}<p role="alert">{message}</p>{/if}
    <fieldset disabled={!!busy || phase === "checking" || phase === "saving"}>
        {#if !locked}
            <select
                aria-label="Recording"
                value={selected}
                on:change={(e) => {
                    release()
                    choose(e.currentTarget.value)
                    message = ""
                }}
            >
                <option value="">New recording · {project?.name || "Open a service"}</option>
                {#each takes as t}<option value={t.id}>{t.meta.date} · {t.meta.title} · {time(t.seconds)}</option>{/each}
            </select>
        {/if}
        {#if selected}
            {#each takes.filter((t) => t.id === selected) as take}
                <audio controls preload="metadata" src={encodeFilePath(take.path)}></audio>
            {/each}
            <p>
                Review the audio and details. Open Logos to fill a Calvary Baptist Church draft and attach your MP3.
                Publish in Logos, then check the podcast feed in the same window.
            </p>
        {:else}
            <p>
                Go live with the first item under <b>Sermon</b> to start. Leaving the section stops recording. A blank screen keeps it running.
                Close output to review.
            </p>
            {#if !hasSection}<p role="alert">Open a project with a section named Sermon.</p>{/if}
            {#if quiet && phase === "recording"}<p role="alert">
                    No signal for 10 seconds. Check the console send and selected channel.
                </p>{/if}
            <label
                >Recording input
                <select
                    disabled={locked}
                    value={device}
                    on:change={(e) => {
                        release()
                        device = e.currentTarget.value
                        channel = 0
                    }}
                >
                    <option value="">System default</option>
                    {#if device && !devices.some((d) => d.deviceId === device)}<option value={device}
                            >Saved input · check connection</option
                        >{/if}
                    {#each devices.filter((d) => d.deviceId) as d, i}<option value={d.deviceId}
                            >{d.label || "Audio input " + (i + 1)}</option
                        >{/each}
                </select></label
            >
            {#if stream}<p>{stream.getAudioTracks()[0]?.label} · {channels} input channels available</p>{/if}
            <footer>
                {#if !locked}<button on:click={check}>{phase === "checking" ? "Connecting…" : "Check input"}</button>{/if}
                {#if channels}
                    <select
                        aria-label="Channel"
                        disabled={locked}
                        value={channel}
                        on:change={(e) => {
                            channel = Number(e.currentTarget.value)
                            node?.port.postMessage(channel)
                        }}
                    >
                        {#if channel >= channels}<option value={channel}>Unavailable</option>{/if}
                        {#each Array(channels) as _, i}<option value={i}>Channel {i + 1}</option>{/each}
                    </select>
                    <meter min="0" max="1" value={Math.sqrt(level)}></meter>
                    {level >= 0.99 ? "Clipping" : level > 0 ? Math.round(20 * Math.log10(level)) + " dBFS" : "No signal"}
                {/if}
            </footer>
            {#if channel >= channels && channels > 0}<p role="alert">Choose an available channel.</p>{/if}
            {#if position === "ambiguous"}<p role="alert">
                    This item occurs inside and outside Sermon. Send it from the service order.
                </p>{/if}
        {/if}
        <section>
            {#each fields as field}
                <label
                    >{field}
                    <input
                        class="edit"
                        disabled={locked}
                        type={field === "date" ? "date" : "text"}
                        value={meta[field]}
                        placeholder={field === "title" ? "Use first sermon slide name" : ""}
                        on:input={(e) => (meta[field] = e.currentTarget.value)}
                    />
                    {#if selected}<button
                            on:click={() =>
                                navigator.clipboard
                                    .writeText(meta[field])
                                    .catch(() => (message = "Copy failed. Select the text manually."))}>Copy</button
                        >{/if}
                </label>
            {/each}
        </section>
        <footer>
            {#if selected}
                <button on:click={() => action("reveal")}>Show file</button>
                <button on:click={() => action("save")}>Save for later</button>
                {#if ffmpeg}<button class="primary" disabled={!meta.title.trim() || !meta.date} on:click={() => action("mp3")}
                        >Open Logos publisher</button
                    >
                {:else}<button class="primary" on:click={() => action("install")}>Download FFmpeg for MP3</button>{/if}
            {:else if phase === "recording"}<b>● REC {time(elapsed)}</b><button on:click={stop}>Stop and review</button>
            {:else if phase === "armed"}<button on:click={release}>Disarm</button>
            {:else if phase === "saving"}Saving recording…
            {:else}
                <button class="primary" disabled={phase !== "ready" || !hasSection || !target || channel >= channels} on:click={arm}
                    >{live && position === "start" ? "Start recording now" : "Arm for this service"}</button
                >
            {/if}
        </footer>
        {#if busy}<p>Working…</p>{/if}
    </fieldset>
</dialog>

<style>
    dialog {
        margin: auto;
        background: #142337;
        color: #eff6ff;
        border: 1px solid #526982;
        border-radius: 14px;
        padding: 24px;
        width: min(680px, 92vw);
        max-height: 90vh;
        overflow: auto;
        font-size: 16px;
        text-align: left;
    }
    dialog::backdrop {
        background: #030916ae;
    }
    fieldset {
        border: 0;
        padding: 0;
        margin: 0;
        min-width: 0;
    }
    header,
    footer,
    label {
        display: flex;
        align-items: center;
        gap: 10px;
    }
    header {
        justify-content: space-between;
        font-size: 22px;
        margin-bottom: 16px;
    }
    footer {
        justify-content: flex-end;
        flex-wrap: wrap;
        margin-top: 16px;
    }
    p {
        white-space: normal;
        line-height: 1.45;
        margin: 14px 0;
        color: #bed0e6;
    }
    p[role="alert"] {
        color: #ffb2aa;
    }
    audio,
    fieldset > select {
        width: 100%;
        margin: 6px 0;
    }
    section {
        display: grid;
        gap: 10px;
        margin-top: 18px;
    }
    label {
        text-transform: capitalize;
    }
    input,
    select,
    button {
        background: #213957;
        color: white;
        border: 1px solid #476383;
        border-radius: 6px;
        padding: 8px;
        min-width: 0;
        font: inherit;
        height: auto;
    }
    label input,
    label select {
        flex: 1;
        margin-left: auto;
        text-transform: none;
    }
    section label {
        display: grid;
        grid-template-columns: 96px 1fr auto;
    }
    section input {
        width: 100%;
    }
    button {
        cursor: pointer;
    }
    button.primary {
        background: #1466ae;
    }
    button:hover {
        filter: brightness(1.2);
    }
    :disabled {
        opacity: 0.55;
        cursor: default;
    }
</style>
