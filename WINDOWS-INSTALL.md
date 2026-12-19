# CalvaryPresenter Windows pilot

This build targets Windows 10/11 x64 and installs per user. Use an administrator-managed computer only with permission. The installer is unsigned during this pilot. Verify its SHA-256 checksum against the one produced by the build and only run an installer obtained from this repository's own build.

## Download from GitHub Actions

Open [the Windows installer workflow](https://github.com/mattschiesser/CalvaryPresenter/actions/workflows/release.yml). Select a successful run for the intended commit. Download the **CalvaryPresenter-Windows-x64** artifact, unzip it, and locate the setup executable and its .sha256 file. GitHub may require sign-in. If Actions is disabled, enable it in repository settings and run the workflow manually.

Compare the files in PowerShell from the extracted folder:

```powershell
$installer = Get-ChildItem -Filter '*-setup.exe' | Select-Object -First 1
$expected = (Get-Content "$($installer.FullName).sha256").Split(' ')[0]
$actual = (Get-FileHash -Algorithm SHA256 $installer.FullName).Hash
if ($expected -ne $actual) { throw "Checksum mismatch" }
$actual
```

After comparing, double-click the setup executable. Windows may display an unsigned-app warning. Follow your organization's software installation policy. CalvaryPresenter uses its own installation name, application ID and default Documents/CalvaryPresenter data folder. Proclaim remains installed. The Windows installer does not contain any church accounts or services. Import a separate .calvary file through **Transfer**.

Keep a copy of the installer and back up the data folder and user profile before future upgrades. Automatic updates are disabled during the pilot. Uninstalling the program keeps its data by default.

## Build directly on Windows

Use an x64 Windows machine with Git, Node.js 22 LTS (x64, current 22.x patch), Python 3.11, and Visual Studio 2022 Build Tools with the Desktop development with C++ workload. These provide the native build toolchain. Internet access is required for initial dependency and Electron downloads. Use a fresh clone so existing service data and development files are untouched.

```powershell
git clone https://github.com/mattschiesser/CalvaryPresenter.git
Set-Location CalvaryPresenter
npm.cmd ci
npm.cmd run build:calvary:windows
```

The build writes the .exe and .sha256 in `dist/calvary-windows`. If GitHub Actions is available, use that artifact instead of installing development tools on the church PC.

## Acceptance

- Confirm installer opens, installs and creates a CalvaryPresenter shortcut. Launch the installed app with the church operator account.
- Confirm the data folder is separate from any existing FreeShow folder. Shut down, reopen and check that the imported project persists.
- Verify both front projectors and the X32 input on the actual equipment. Perform a full rehearsal, including recovery and parallel audio capture.
- Keep Proclaim available until these checks pass. A successful build does not establish live hardware compatibility.
