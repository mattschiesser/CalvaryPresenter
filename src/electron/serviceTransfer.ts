import { dialog } from "electron"
import { getDataFolderPath } from "./utils/files"
import { pack, unpack } from "./serviceArchive"
import type { TransferRequest, TransferResult } from "../types/servicePackage"

export async function serviceTransfer(request: TransferRequest, authorized: boolean): Promise<TransferResult> {
    if (!authorized) return { error: "Use the main presenter window." }
    const filters = [{ name: "Calvary service", extensions: ["calvary"] }]
    try {
        if (request.op === "export") {
            const name = request.data.project.name.replace(/[^a-zA-Z0-9 -]/g, "").trim() || "Service"
            const { filePath } = await dialog.showSaveDialog({
                title: "Export service",
                defaultPath: name + ".calvary",
                filters
            })
            if (!filePath) return {}
            if (!/\.calvary$/i.test(filePath)) throw Error("Choose a filename ending in .calvary.")
            const count = await pack(request.data, filePath)
            return {
                message: "Saved " + filePath + "\n" + count + " media files included. Copy this one file to the other computer."
            }
        }
        const { filePaths } = await dialog.showOpenDialog({
            title: "Import a trusted Calvary service",
            filters,
            properties: ["openFile"]
        })
        if (!filePaths.length) return {}
        return {
            data: await unpack(filePaths[0], getDataFolderPath("onlineMedia", "Calvary Services"))
        }
    } catch (e) {
        return { error: e instanceof Error ? e.message : String(e) }
    }
}
