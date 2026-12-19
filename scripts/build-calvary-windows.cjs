const { spawnSync } = require("node:child_process")
const path = require("node:path")
const fs = require("node:fs")
const crypto = require("node:crypto")
const root = path.resolve(__dirname, "..")
if (process.platform !== "win32" || process.arch !== "x64") {
    console.error("Run this installer build using 64-bit Node on Windows. Native dependencies must match the target.")
    process.exit(1)
}
const env = { ...process.env, CSC_IDENTITY_AUTO_DISCOVERY: "false", GITHUB_REPOSITORY: "mattschiesser/CalvaryPresenter" }
function run(exe, args, shell = false) {
    const result = spawnSync(exe, args, { cwd: root, stdio: "inherit", env, shell })
    if (result.error || result.status !== 0) {
        console.error(result.error || "Build step failed.")
        process.exit(result.status || 1)
    }
}
run("npm.cmd", ["run", "build"], true)
const dist = path.join(root, "dist", "calvary-windows")
fs.mkdirSync(dist, { recursive: true })
// Delete only the matching old installer and checksum in this build directory.
const version = require("../package.json").version
const filename = "CalvaryPresenter-" + version + "-win-x64-setup.exe"
const installer = path.join(dist, filename)
for (const file of [installer, installer + ".sha256"]) if (fs.existsSync(file)) fs.unlinkSync(file)
run(process.execPath, [path.join(root, "node_modules", "electron-builder", "out", "cli", "cli.js"), "--config", "config/building/calvary-windows.yaml", "--win", "nsis", "--x64", "--publish", "never"])
if (!fs.existsSync(installer) || fs.statSync(installer).size < 1000000) throw Error("Expected installer missing or incomplete: " + installer)
const hash = crypto.createHash("sha256").update(fs.readFileSync(installer)).digest("hex")
fs.writeFileSync(installer + ".sha256", hash + "  " + filename + "\n")
console.log("Installer: " + installer)
console.log("SHA-256: " + hash)
