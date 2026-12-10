# PianoSmith Windows MSIX

The package contains the `pkg` server (`pianosmith-win-x64.exe`), `PianoSmith-Tray.ps1`, optional `PianoSmith-Tray.png`, `PianoSmith.env`, `server-info.json`, and `README.txt`. `PianoSmith.exe` is the entry point: it starts the server (PowerShell cannot CreateProcess under WindowsApps), opens the browser, then runs the tray. Windows creates the Start Menu entry from `AppxManifest.xml`.

Tray menu: **Open in Browser**, **Start with Windows**, **About…**, **Quit PianoSmith**. Port preference is 5173 (auto-bumps if busy unless PianoSmith is already running).

The config file is `PianoSmith.env` rather than `.env`. An extensionless file has no Appx content type, and Windows refuses to install the package. The launcher reads `PianoSmith.env` and passes those variables to the server process.

## Build

From the repo root:

```bash
npm run build:win-msix
```

Requires **Go 1.21+**. Runs `pkg` (`node18-win-x64`) if `build/` has no Windows server exe. Implementation: `scripts/windows-msix/build.cjs`.

On macOS and Linux this writes a signed `build/PianoSmith-<version>-win-x64.msix` and `build/PianoSmith-<version>.cer`. The MSIX `Identity` version is that value padded to four parts (`1.0.2` → `1.0.2.0`). Packing uses [openappx](https://github.com/gianlucamazza/openappx) (Python 3.10+). The first run creates `build/openappx-venv` and a self-signed certificate for `CN=E85A2E78-E3FE-4829-96B9-294CD6CDD7C2` in `build/msix-signing/`. Package identity is `lucastancapiano.pianosmith`.

`npm run build:desktop` and `npm run release` also build the MSIX when the Windows exe is available.

Install or upgrade on Windows (sideload or Developer Mode enabled). Prefer the helper so a running instance is closed and the new build relaunches:

```powershell
# From the folder that contains the .msix, .cer, and install-update.ps1
powershell -ExecutionPolicy Bypass -File .\install-update.ps1
```

Manual equivalent:

```powershell
Import-Certificate -FilePath PianoSmith-<version>.cer -CertStoreLocation Cert:\CurrentUser\TrustedPeople
Add-AppxPackage -Path PianoSmith-<version>-win-x64.msix -ForceApplicationShutdown
```
