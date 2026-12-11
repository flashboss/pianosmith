# PianoSmith

PianoSmith turns a music file, a MIDI file, or a shared music link into a piano tutorial: notes fall toward the keyboard, the keys light up, and two hands play at the bottom. The picture you see is what the exported video contains.

Project site: https://pianosmith.vige.it/ (GitHub Pages, custom domain — marketing site only).

In the repo settings, set Pages to deploy from the `main` branch `/docs` folder. The `docs/CNAME` file points the site to `pianosmith.vige.it`.

Transcription runs on the device with [Spotify Basic Pitch](https://github.com/spotify/basic-pitch) (Apache-2.0). Audio and MIDI never need a server. Any public `http` or `https` link is accepted. Direct audio and MIDI files (MP3, WAV, FLAC, M4A, AAC, OGG, Opus, WebM, AIFF, WMA, MIDI) are downloaded as files. Other pages are downloaded with `yt-dlp`, which covers YouTube, SoundCloud, Bandcamp, Mixcloud, Vimeo, and the other sites it supports. A playlist or album uses the first playable item. A Spotify link is resolved from public embed metadata (title, artist, duration), then matched to a recording by duration, because the stream itself is not available.

## Run locally

Shared links need `yt-dlp` and `ffmpeg` on the machine running the server. Tracks longer than 10 minutes are rejected. Direct files are limited to 45 MB.

```bash
npm install
npm run dev
```

Open the URL printed in the terminal (default http://localhost:5173; another port if that one is already taken). Drop an MP3, WAV, M4A, FLAC, or MIDI file, paste a music link, or play the built-in demo. Loaded tracks are kept in a local library (IndexedDB): open **Brani salvati** to browse them, create folders, move tracks, or remove them without downloading or transcribing again. Use the gear next to **Nuova cartella** for sync: a **device bridge** (TV creates a code, another device sends the library over the same Server as MIDI), a **live shared folder** on Chromium (Drive, Dropbox, network share), and **ZIP** only as transport into that folder (import deposits songs; it never replaces the linked folder). **Video** records a 1920×1080 WebM of the performance. **MIDI** downloads the transcribed notes.

```bash
npm run build
npm start
```

Phones and TVs on the same LAN should set **Server** in the app to `http://<your-computer-lan-ip>:<port>` (use the port printed when the server starts; usually 5173). There is no hosted cloud download server anymore — YouTube and other link downloads always go through your local machine.

## GitHub release (installable packages)

`npm run release` bumps the version (via [release-it](https://github.com/release-it/release-it)), builds installers, tags, and uploads them to a GitHub Release — same flow as MyHomeGames Server:

| Package | Platform |
| --- | --- |
| `PianoSmith-*-mac-arm64.pkg` | macOS Apple Silicon |
| `PianoSmith-*-mac-x64.pkg` | macOS Intel |
| `pianosmith_*_amd64.deb` | Debian / Ubuntu |
| `pianosmith-*-1.x86_64.rpm` | Fedora / RHEL |
| `PianoSmith-*-win-x64.zip` | Windows x64 (portable) |
| `PianoSmith-*-win-x64.msix` | Windows x64 (MSIX sideload; install `.cer` first) |
| `PianoSmith-*.wgt` | Samsung Tizen TV |
| `PianoSmith-*.apk` | Android sideload (Capacitor) |
| `PianoSmith-*.aab` | Android Play Store (Capacitor) |

```bash
# Put a GitHub token with repo scope in .env:
# GITHUB_TOKEN=ghp_...

npm run release                 # patch bump + packages + GitHub release
npm run release -- --increment=minor
npm run release -- --increment=major
npm run build:desktop           # desktop packages only (into build/)
npm run build:win-msix          # Windows MSIX (+ .cer) into build/
npm run tizen:package           # .wgt into build/
npm run android:aab             # Capacitor .aab + .apk into build/ (needs JDK 17 + signing)
npm run tizen:deploy -- --tv=192.168.0.165
```

Requires a clean git tree, macOS for `.pkg` builds, and `rpmbuild` for `.rpm` (`brew install rpm`). Desktop packages need **yt-dlp** and **ffmpeg** on the user’s PATH for shared links. Android packages are **Capacitor** builds that embed the local web UI (`dist/`): use the `.apk` to install on a phone, the `.aab` for Play Console.


## Samsung Tizen TV

The TV build is a web widget staged in `tizen-app/` by `npm run build`.

```bash
TV_IP=192.168.0.165 ./scripts/tizen-install.sh
```

That requires the Tizen Studio CLI (`tizen`, `sdb`) and a TV certificate profile. Local audio and MIDI **files** work inside the widget. For shared links, set **Server** to `http://<computer-lan-ip>:<port>` (the port printed by the server) while `npm run dev` / `npm start` is running on that computer.

The package id is `PianoSmith` and the app id is `PianoSmith.player`.

A USB MIDI keyboard plugged into the TV is **not** readable by the Tizen web app (no Web MIDI). Use the [MIDI practice bridge](#midi-practice-and-keyboard-bridge) below: the TV displays, another device sends the keys. The public site also has a [News](https://pianosmith.vige.it/news/) page and a [MIDI keyboard article](https://pianosmith.vige.it/news/midi-keyboard.html) with the same setup guide.

## MIDI practice and keyboard bridge

**Wait for keys** (Options → Practice) freezes playback on each chord until those MIDI notes are held. Difficulty still controls which notes appear.

### Same device (browser or phone)

1. Open PianoSmith in a browser with [Web MIDI](https://developer.mozilla.org/en-US/docs/Web/API/Web_MIDI_API) (Chrome/Edge on desktop or Android; Safari/iPhone usually do not support it).
2. Plug in a USB (or compatible) MIDI keyboard.
3. Turn on **Wait for keys**, load a song, press Play.

No bridge code is needed.

### Display + keyboard on two devices (e.g. Samsung TV + phone/PC)

Both devices must use the **same Server** (`http://<lan-host>:<port>` while `npm run dev` / `npm start` is running). The app server relays notes (`POST /api/midi/:code`, SSE `GET /api/midi/:code/stream`).

1. On the **display** (usually the TV): home → **TV, devices, and server** → set Server if needed → **Display: create code**. Note the four-character code.
2. On the **keyboard device** (phone, tablet, or PC with Web MIDI): open PianoSmith on the same Server (home screen is enough; you do not need to load a song) → enter the code → **Connect** → plug the MIDI keyboard into that device.
3. On the display: Options → enable **Wait for keys** → load a song → Play. Notes pause until the correct keys arrive from the other device.

**Stop bridge** ends the link on that device. Create/connect live on the home screen so a phone can join without opening Options (which requires a loaded song).

## Android

Android is a **Capacitor** app (`android/`). It ships the built web UI from `dist/` inside a native shell — there is no hosted web app URL (the public site is marketing only).

```bash
npm run android:add     # first time only (creates android/)
npm run android:sync    # vite build + cap sync
npm run android:open    # Android Studio
npm run android:aab     # signed .aab (Play) + .apk (sideload) → build/
```

`android:aab` needs **JDK 17** (not newer JDKs), an **Android SDK** (`ANDROID_HOME` or Homebrew’s `/opt/homebrew/share/android-commandlinetools` with platforms/build-tools), and signing via `android/keystore.properties` (or `ANDROID_KEYSTORE_*` env vars). The Gradle wrapper is **8.2.1** (required by Capacitor’s Android Gradle Plugin 8.2). A one-time migrate from the old TWA key is supported if `android-twa/android.keystore` still exists locally. Install the `.apk` on a phone; upload the `.aab` to Play Console.

On the phone, file and MIDI import work offline. For a shared link, set **Server** to the computer running `npm run dev` / the desktop app.

The app is an Android **share target**: from YouTube, Spotify, Chrome, etc., use **Share → PianoSmith** (needs a reachable local link server for non-file URLs).

You can still install a **PWA** from Chrome against the LAN server (**Install app** / Add to Home screen) with the same [Web Share Target](https://developer.mozilla.org/en-US/docs/Web/Manifest/share_target).

## Keys

Space or the play button pauses. Drag the timeline under the controls, or use **−** / **+**, to move backward or forward. Tap the seconds button (**1s**, **2s**, **5s**, **10s**) to choose the jump size; Left/Right arrows use that step on PC and on the Samsung remote (Shift uses the next larger step). Home and End jump to the start or end. Media Play/Pause pauses, and rewind / fast-forward (or previous / next track) seek the same way. Back opens the start screen; with a song already loaded, Escape, Back, or a click outside closes that screen and returns to the song. **Nomi** prints note names on the falling bars. **Mani** shows or hides the playing hands (each hand opens at most 9 white keys). **Zoom** follows the active notes; when it is off, the keyboard stays fixed and fills the full width (default from A0 / La; bass **+** can extend left to C0 / Do, treble up to C8). Speed cycles through 1×, 0.75×, and 0.5×.

## License

PianoSmith is released under the [MIT License](LICENSE). Copyright (c) 2026 Luca Stancapiano.

Third-party packages keep their own licenses; transcription uses [Spotify Basic Pitch](https://github.com/spotify/basic-pitch) (Apache-2.0).
