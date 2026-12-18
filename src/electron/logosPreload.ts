import { ipcRenderer } from "electron"
// Only the local controls have this preload. No IPC bridge is exposed to Logos.
window.addEventListener("DOMContentLoaded", () => {
    document.querySelectorAll("button").forEach((button) => {
        if (button.id === "drag") {
            button.ondragstart = (e) => {
                e.preventDefault()
                if (!button.disabled) ipcRenderer.send("calvary-logos", "drag")
            }
        } else button.onclick = () => ipcRenderer.send("calvary-logos", button.id)
    })
})
