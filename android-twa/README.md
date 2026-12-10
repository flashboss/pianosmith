# PianoSmith Android TWA

Trusted Web Activity shell (Google Bubblewrap) that produces a Play Store **App Bundle** (`.aab`).

Same approach as MyHomeGames Web (`npm run android:aab`).

```bash
npm run android:aab
npm run android:aab -- --start-url=https://pianosmith.vige.it/
npm run android:aab -- --skip-pwa-validation
```

Requires **JDK 17**. First run creates `android.keystore` and `.keystore-password` (gitignored).
Deploy `assetlinks.json` to `https://<host>/.well-known/assetlinks.json` for fullscreen TWA.
