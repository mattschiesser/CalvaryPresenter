// No monitor signal is sent to speakers. Only levels leave this node until the live cue.
class SermonPCM extends AudioWorkletProcessor {
    constructor() {
        super()
        this.samples = new Int16Array(16384)
        this.used = 0
        this.channel = 0
        this.peak = 0
        this.count = 0
        this.port.onmessage = ({ data }) => {
            if (data === "start") this.recording = true
            else if (data === "stop") {
                this.recording = false
                this.flush()
                this.port.postMessage({ done: true })
            } else this.channel = data
        }
    }
    flush() {
        if (!this.used) return
        const pcm = this.samples.slice(0, this.used).buffer
        this.port.postMessage({ pcm }, [pcm])
        this.used = 0
    }
    process(inputs) {
        const channels = inputs[0]
        if (!channels.length) return true
        const source = channels[this.channel]
        for (let i = 0; i < channels[0].length; i++) {
            const sample = source?.[i] || 0
            this.peak = Math.max(this.peak, Math.abs(sample))
            if (this.recording) {
                this.samples[this.used++] = Math.round(Math.max(-1, Math.min(1, sample)) * 32767)
                if (this.used === this.samples.length) this.flush()
            }
        }
        this.count += channels[0].length
        if (this.count >= sampleRate / 10) {
            this.port.postMessage({ peak: this.peak, channels: channels.length })
            this.peak = this.count = 0
        }
        return true
    }
}
registerProcessor("sermon-pcm", SermonPCM)
