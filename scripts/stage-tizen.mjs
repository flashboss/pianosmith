import { cpSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import path from 'node:path'

if (!existsSync('dist/index.html')) {
  console.error('dist/ is missing. Run vite build first.')
  process.exit(1)
}
rmSync('tizen-app', { recursive: true, force: true })
mkdirSync('tizen-app', { recursive: true })
cpSync('dist', 'tizen-app', { recursive: true })
cpSync('tizen/config.xml', path.join('tizen-app', 'config.xml'))
if (existsSync('tizen/icon.png')) cpSync('tizen/icon.png', path.join('tizen-app', 'icon.png'))

const indexPath = path.join('tizen-app', 'index.html')
let html = readFileSync(indexPath, 'utf8')

// webapis MUST load as a classic blocking script before the deferred module bundle.
const webapis =
  '<script type="text/javascript" src="$WEBAPIS/webapis/webapis.js"></script>\n' +
  `<script type="text/javascript">
(function () {
  // While playing: screensaver OFF + SCREEN_NORMAL hold.
  // While idle: screensaver ON + release hold (otherwise Auto Protection never starts).
  function setSaver(wantOff) {
    try {
      var ac = window.webapis && webapis.appcommon;
      if (!ac || !ac.setScreenSaver) return;
      var st = ac.AppCommonScreenSaverState;
      var off = st ? st.SCREEN_SAVER_OFF : 0;
      var on = st ? st.SCREEN_SAVER_ON : 1;
      ac.setScreenSaver(wantOff ? off : on, function () {}, function () {});
    } catch (e) {}
  }
  function setPower(hold) {
    try {
      if (!window.tizen || !tizen.power) return;
      if (hold) {
        if (tizen.power.request) tizen.power.request('SCREEN', 'SCREEN_NORMAL');
        if (tizen.power.setScreenState) tizen.power.setScreenState('SCREEN_NORMAL');
      } else if (tizen.power.release) {
        tizen.power.release('SCREEN');
      }
    } catch (e) {}
  }
  window.__pianosmithScreenOff = function () { setSaver(true); setPower(true); };
  window.__pianosmithScreenOn = function () { setSaver(false); setPower(false); };
  window.__pianosmithKeepAwake = false;
  setInterval(function () {
    if (window.__pianosmithKeepAwake) {
      setSaver(true);
      setPower(true);
    } else {
      setSaver(false);
      setPower(false);
    }
  }, 2000);
})();
</script>\n`

html = html.replace(/<script[^>]*\$WEBAPIS\/webapis\/webapis\.js[\s\S]*?<\/script>\s*/gi, '')
if (html.includes('<head>')) {
  html = html.replace('<head>', `<head>\n    ${webapis}`)
} else {
  html = webapis + html
}

writeFileSync(indexPath, html)
console.log('Staged Tizen package in tizen-app/')
