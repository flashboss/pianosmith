/** Homepage i18n from browser language: it, en, fr, es, de, zh, ja. */
;(function () {
  const TABLES = {
    en: {
      description:
        'PianoSmith turns audio, MIDI, or a music link into a falling-notes piano tutorial with hands on the keys.',
      ogDescription: 'From a track to a piano tutorial — notes fall, keys light up, hands play.',
      headline: 'From a track to a piano tutorial.',
      lede: 'Notes fall toward the keys, the keyboard lights up, and two hands play along — the picture you see is the video you export.',
      getStarted: 'Get started',
      downloadEllipsis: 'Download…',
      download: 'Download',
      downloadFor: 'Download for {{platform}}',
      viewAllReleases: 'Other packages',
      osWin: 'Windows',
      osMacArm: 'macOS (Apple Silicon)',
      osMacIntel: 'macOS (Intel)',
      osLinuxDeb: 'Linux (.deb)',
      osLinuxRpm: 'Linux (.rpm)',
      osLinux: 'Linux',
      osAndroid: 'Android',
      osTizen: 'Samsung TV',
      osPlatform: 'your platform',
      github: 'GitHub',
      inputTitle: 'One input. A playable lesson.',
      inputBody:
        'Drop an MP3, WAV, or MIDI file, paste a music link, or open the built-in demo. Transcription runs on your device with Spotify Basic Pitch; shared links use a small local helper with yt-dlp.',
      platformsTitle: 'Web, TV, and phone.',
      platformsBody:
        'Run it in the browser, install the Samsung Tizen widget, or build the Android app. Local audio and MIDI work offline; start the app on your computer (`npm run dev`) when you need a web link.',
      newsTitle: 'News',
      newsIntro: 'Product updates as they ship — tap an item for the full story.',
      newsHome: '← Home',
      newsBack: '← News',
      newsMidiTitle: 'MIDI keyboard & wait-for-keys practice',
      newsMidiLede:
        'Playback can pause on each chord until you play those keys — on one device, or with the display on a TV and the keyboard on another.',
      news103Title: 'PianoSmith 1.0.3 is here',
      news103Lede:
        'A smoother app while notes are transcribed, more reliable downloads from music links, and clearer desktop installs for your computer.',
      news103SmoothTitle: 'The app stays responsive while it listens',
      news103SmoothBody:
        'Turning a song into falling notes used to make the page feel frozen. Transcription now runs in the background, so you can keep using the interface while PianoSmith works through the audio.',
      news103LinksTitle: 'Music links download more reliably',
      news103LinksBody:
        'YouTube and similar links sometimes failed after recent streaming changes. PianoSmith 1.0.3 updates how audio is fetched so more tracks download successfully again. If a link still fails, you can always drop in an audio or MIDI file instead.',
      news103DesktopTitle: 'Desktop apps that look and start better',
      news103DesktopBody:
        'macOS, Windows, and Linux packages now carry proper app icons. Opening the app starts the local server and opens your browser for you. Windows also gains an MSIX install option. On the website, Download picks a package for your operating system.',
      news103PortTitle: 'Fewer clashes with other apps on your computer',
      news103PortBody:
        'If another program is already using the usual local address, PianoSmith chooses the next free one automatically. A second copy of PianoSmith reuses the instance that is already running instead of fighting over the same port.',
      news103SyncTitle: 'Shared-folder sync is clearer',
      news103SyncBody:
        'When a linked library folder was no longer available, the app could still show the old name and then fail on Sync now. It now notices the missing folder so you can link it again without guessing.',
      news103Download: 'Download',
      news103Release: 'GitHub release',
      midiDocWhatTitle: 'What it does',
      midiDocWhatBody:
        'In Options → Practice, turn on Wait for keys. While a song plays, PianoSmith freezes on each chord until those MIDI notes are held. Difficulty still controls which notes appear. The MIDI button in Options still exports a file; this feature is live keyboard input.',
      midiDocSameTitle: 'Same device',
      midiDocSameBody:
        'Use a browser with Web MIDI (Chrome or Edge on desktop or Android). Safari on iPhone usually cannot read USB MIDI.',
      midiDocSame1: 'Open PianoSmith and plug in a USB (or compatible) MIDI keyboard.',
      midiDocSame2: 'Options → Practice → Wait for keys.',
      midiDocSame3: 'Load a song and press Play. Notes wait until you play the highlighted chord.',
      midiDocSameNote: 'No bridge code is needed when the keyboard is on the same device as the screen.',
      midiDocBridgeTitle: 'Display + keyboard on two devices',
      midiDocBridgeIntro:
        'Samsung Tizen cannot read a USB MIDI keyboard plugged into the TV. Put the tutorial on the TV (or any display) and send keys from a phone, tablet, or PC that supports Web MIDI.',
      midiDocBridgeServer:
        'Both devices must use the same Server — http://<lan-host>:<port> (see the terminal when the server starts; usually 5173) while PianoSmith is running on your computer. The server relays notes between them.',
      midiDocBridge1:
        'On the display: home → TV, devices, and server → set Server if needed → Display: create code. Keep the four-character code.',
      midiDocBridge2:
        'On the keyboard device: open PianoSmith on that same Server (home is enough; you do not need to load a song) → enter the code → Connect → plug in the MIDI keyboard.',
      midiDocBridge3:
        'On the display: Options → Wait for keys → load a song → Play. Playback pauses until the correct keys arrive from the other device.',
      midiDocBridgeStop:
        'Stop bridge ends the link on that device. Create/Connect live under TV, devices, and server on the home screen so a keyboard device can join without opening Options.',
      midiDocTechTitle: 'Technical notes',
      midiDocTech1: 'Relay API: POST /api/midi/:code for note on/off; GET /api/midi/:code/stream (SSE) on the display.',
      midiDocTech2: 'POST /api/midi/room creates a short-lived room code on the app server.',
      midiDocTech3:
        'Packaged Tizen defaults Server to http://127.0.0.1:5173 when the widget has no usable page origin — set it to your computer’s LAN address and port on the TV.',
      midiDocReadme: 'README',
      licenseLine: 'MIT License · © 2026 Luca Stancapiano',
      source: 'Source',
      license: 'License',
    },
    it: {
      description:
        'PianoSmith trasforma audio, MIDI o un link musicale in un tutorial di pianoforte con note che scendono e le mani sui tasti.',
      ogDescription: 'Da un brano a un tutorial di pianoforte — le note scendono, i tasti si illuminano, le mani suonano.',
      headline: 'Da un brano a un tutorial di pianoforte.',
      lede: 'Le note scendono verso i tasti, la tastiera si illumina e due mani suonano — l’immagine che vedi è il video che esporti.',
      getStarted: 'Inizia',
      downloadEllipsis: 'Scarica…',
      download: 'Scarica',
      downloadFor: 'Scarica per {{platform}}',
      viewAllReleases: 'Altri pacchetti',
      osWin: 'Windows',
      osMacArm: 'macOS (Apple Silicon)',
      osMacIntel: 'macOS (Intel)',
      osLinuxDeb: 'Linux (.deb)',
      osLinuxRpm: 'Linux (.rpm)',
      osLinux: 'Linux',
      osAndroid: 'Android',
      osTizen: 'TV Samsung',
      osPlatform: 'la tua piattaforma',
      github: 'GitHub',
      inputTitle: 'Un input. Una lezione suonabile.',
      inputBody:
        'Trascina un MP3, WAV o MIDI, incolla un link musicale o apri la demo integrata. La trascrizione gira sul dispositivo con Spotify Basic Pitch; i link condivisi usano un piccolo helper locale con yt-dlp.',
      platformsTitle: 'Web, TV e telefono.',
      platformsBody:
        'Usalo nel browser, installa il widget Samsung Tizen o compila l’app Android. Audio e MIDI locali funzionano offline; avvia l’app sul computer (`npm run dev`) quando ti serve un link web.',
      newsTitle: 'News',
      newsIntro: 'Aggiornamenti del prodotto man mano che arrivano — tocca una voce per il dettaglio.',
      newsHome: '← Home',
      newsBack: '← News',
      newsMidiTitle: 'Tastiera MIDI e modalità aspetta i tasti',
      newsMidiLede:
        'Lo scorrimento può fermarsi su ogni accordo finché non suoni quei tasti — sullo stesso dispositivo, o con lo schermo sulla TV e la tastiera su un altro.',
      news103Title: 'È arrivato PianoSmith 1.0.3',
      news103Lede:
        'App più fluida mentre trascrive le note, download dai link musicali più affidabili e installazioni desktop più chiare.',
      news103SmoothTitle: 'L’app resta utilizzabile mentre ascolta',
      news103SmoothBody:
        'Trasformare un brano in note che scendono faceva sembrare la pagina bloccata. Ora la trascrizione gira in background: puoi continuare a usare l’interfaccia mentre PianoSmith elabora l’audio.',
      news103LinksTitle: 'I link musicali si scaricano meglio',
      news103LinksBody:
        'YouTube e link simili a volte fallivano dopo i recenti cambiamenti dello streaming. La 1.0.3 aggiorna il modo in cui viene preso l’audio, così più brani tornano a scaricarsi. Se un link non funziona ancora, puoi sempre trascinare un file audio o MIDI.',
      news103DesktopTitle: 'App per computer più curate all’avvio',
      news103DesktopBody:
        'I pacchetti macOS, Windows e Linux hanno icone dedicate. Aprendo l’app si avvia il server locale e si apre il browser. Su Windows c’è anche l’installazione MSIX. Sul sito, Scarica sceglie il pacchetto per il tuo sistema.',
      news103PortTitle: 'Meno conflitti con altre app sul computer',
      news103PortBody:
        'Se un altro programma usa già l’indirizzo locale abituale, PianoSmith sceglie automaticamente il successivo libero. Una seconda copia riusa l’istanza già in esecuzione invece di litigare sulla stessa porta.',
      news103SyncTitle: 'La sync della cartella condivisa è più chiara',
      news103SyncBody:
        'Quando la cartella collegata non era più disponibile, l’app poteva ancora mostrare il vecchio nome e poi fallire su Sincronizza ora. Ora si accorge della cartella mancante, così puoi ricollegarla senza indovinare.',
      news103Download: 'Scarica',
      news103Release: 'Release su GitHub',
      midiDocWhatTitle: 'Cosa fa',
      midiDocWhatBody:
        'In Opzioni → Studio, attiva Aspetta i tasti. Durante il brano PianoSmith si ferma su ogni accordo finché non tieni quelle note MIDI. La difficoltà continua a scegliere quali note vedere. Il pulsante MIDI in Opzioni esporta ancora un file; questa funzione è l’input live dalla tastiera.',
      midiDocSameTitle: 'Stesso dispositivo',
      midiDocSameBody:
        'Serve un browser con Web MIDI (Chrome o Edge su desktop o Android). Safari su iPhone di solito non legge il MIDI USB.',
      midiDocSame1: 'Apri PianoSmith e collega una tastiera MIDI USB (o compatibile).',
      midiDocSame2: 'Opzioni → Studio → Aspetta i tasti.',
      midiDocSame3: 'Carica un brano e premi Play. Le note aspettano finché non suoni l’accordo indicato.',
      midiDocSameNote: 'Non serve un codice ponte se tastiera e schermo sono sullo stesso dispositivo.',
      midiDocBridgeTitle: 'Schermo + tastiera su due dispositivi',
      midiDocBridgeIntro:
        'Samsung Tizen non legge una tastiera MIDI USB collegata alla TV. Metti il tutorial sulla TV (o su un altro schermo) e invia i tasti da telefono, tablet o PC con Web MIDI.',
      midiDocBridgeServer:
        'Entrambi i dispositivi devono usare lo stesso Server — http://<host-lan>:<porta> (vedi il terminale all’avvio; di solito 5173) mentre PianoSmith è in esecuzione sul computer. Il server inoltra le note.',
      midiDocBridge1:
        'Sul display: home → TV, dispositivi e server → imposta Server se serve → Schermo: crea codice. Annota il codice di quattro caratteri.',
      midiDocBridge2:
        'Sul dispositivo con la tastiera: apri PianoSmith sullo stesso Server (basta la home; non serve caricare un brano) → inserisci il codice → Collega → collega la tastiera MIDI.',
      midiDocBridge3:
        'Sul display: Opzioni → Aspetta i tasti → carica un brano → Play. Lo scorrimento si ferma finché non arrivano i tasti giusti dall’altro dispositivo.',
      midiDocBridgeStop:
        'Ferma ponte chiude il collegamento su quel dispositivo. Crea/Collega stanno sotto TV, dispositivi e server nella home, così il dispositivo tastiera può unirsi senza aprire Opzioni.',
      midiDocTechTitle: 'Note tecniche',
      midiDocTech1: 'API di relay: POST /api/midi/:code per note on/off; GET /api/midi/:code/stream (SSE) sul display.',
      midiDocTech2: 'POST /api/midi/room crea un codice stanza temporaneo sul server dell’app.',
      midiDocTech3:
        'Il widget Tizen usa di default http://127.0.0.1:5173 quando non ha un origin di pagina utilizzabile — sulla TV imposta indirizzo LAN e porta del computer.',
      midiDocReadme: 'README',
      licenseLine: 'Licenza MIT · © 2026 Luca Stancapiano',
      source: 'Sorgente',
      license: 'Licenza',
    },
    fr: {
      description:
        'PianoSmith transforme un fichier audio, un MIDI ou un lien musical en tutoriel de piano avec notes qui tombent et mains sur les touches.',
      ogDescription: 'D’un morceau à un tutoriel de piano — les notes tombent, les touches s’allument, les mains jouent.',
      headline: 'D’un morceau à un tutoriel de piano.',
      lede: 'Les notes tombent vers les touches, le clavier s’allume et deux mains jouent — l’image que vous voyez est la vidéo que vous exportez.',
      getStarted: 'Commencer',
      downloadEllipsis: 'Télécharger…',
      download: 'Télécharger',
      downloadFor: 'Télécharger pour {{platform}}',
      viewAllReleases: 'Autres paquets',
      osWin: 'Windows',
      osMacArm: 'macOS (Apple Silicon)',
      osMacIntel: 'macOS (Intel)',
      osLinuxDeb: 'Linux (.deb)',
      osLinuxRpm: 'Linux (.rpm)',
      osLinux: 'Linux',
      osAndroid: 'Android',
      osTizen: 'TV Samsung',
      osPlatform: 'votre plateforme',
      github: 'GitHub',
      inputTitle: 'Une entrée. Une leçon jouable.',
      inputBody:
        'Déposez un MP3, WAV ou MIDI, collez un lien musical ou ouvrez la démo intégrée. La transcription tourne sur votre appareil avec Spotify Basic Pitch ; les liens partagés passent par un petit helper local avec yt-dlp.',
      platformsTitle: 'Web, TV et téléphone.',
      platformsBody:
        'Lancez-le dans le navigateur, installez le widget Samsung Tizen ou compilez l’app Android. Audio et MIDI locaux fonctionnent hors ligne ; démarrez l’app sur l’ordinateur (`npm run dev`) pour un lien web.',
      newsTitle: 'Actualités',
      newsIntro: 'Mises à jour du produit au fil du temps — touchez un élément pour le détail.',
      newsHome: '← Accueil',
      newsBack: '← Actualités',
      newsMidiTitle: 'Clavier MIDI et mode attendre les touches',
      newsMidiLede:
        'La lecture peut s’arrêter sur chaque accord jusqu’à ce que vous jouiez ces touches — sur un seul appareil, ou avec l’écran sur une TV et le clavier sur un autre.',
      news103Title: 'PianoSmith 1.0.3 est disponible',
      news103Lede:
        'Une app plus fluide pendant la transcription, des téléchargements de liens musicaux plus fiables, et des installs bureau plus claires.',
      news103SmoothTitle: 'L’app reste réactive pendant qu’elle écoute',
      news103SmoothBody:
        'Transformer un morceau en notes qui tombent pouvait figer la page. La transcription tourne maintenant en arrière-plan : vous pouvez continuer à utiliser l’interface pendant que PianoSmith analyse l’audio.',
      news103LinksTitle: 'Les liens musicaux se téléchargent mieux',
      news103LinksBody:
        'YouTube et des liens similaires échouaient parfois après les récents changements de streaming. La 1.0.3 met à jour la façon dont l’audio est récupéré pour que plus de titres se téléchargent à nouveau. Si un lien échoue encore, déposez un fichier audio ou MIDI.',
      news103DesktopTitle: 'Apps bureau plus soignées au démarrage',
      news103DesktopBody:
        'Les paquets macOS, Windows et Linux ont de vraies icônes. Lancer l’app démarre le serveur local et ouvre le navigateur. Windows gagne aussi une option MSIX. Sur le site, Télécharger choisit le paquet pour votre système.',
      news103PortTitle: 'Moins de conflits avec d’autres apps',
      news103PortBody:
        'Si un autre programme utilise déjà l’adresse locale habituelle, PianoSmith choisit automatiquement la suivante libre. Une seconde copie réutilise l’instance déjà lancée au lieu de se battre pour le même port.',
      news103SyncTitle: 'La sync du dossier partagé est plus claire',
      news103SyncBody:
        'Quand le dossier lié n’était plus disponible, l’app pouvait encore afficher l’ancien nom puis échouer sur Sync now. Elle détecte maintenant le dossier manquant pour que vous puissiez le relier sans deviner.',
      news103Download: 'Télécharger',
      news103Release: 'Release GitHub',
      licenseLine: 'Licence MIT · © 2026 Luca Stancapiano',
      source: 'Code source',
      license: 'Licence',
    },
    es: {
      description:
        'PianoSmith convierte audio, MIDI o un enlace musical en un tutorial de piano con notas que caen y manos en las teclas.',
      ogDescription: 'De una pista a un tutorial de piano — las notas caen, las teclas se encienden, las manos tocan.',
      headline: 'De una pista a un tutorial de piano.',
      lede: 'Las notas caen hacia las teclas, el teclado se ilumina y dos manos tocan — la imagen que ves es el vídeo que exportas.',
      getStarted: 'Empezar',
      downloadEllipsis: 'Descargar…',
      download: 'Descargar',
      downloadFor: 'Descargar para {{platform}}',
      viewAllReleases: 'Otros paquetes',
      osWin: 'Windows',
      osMacArm: 'macOS (Apple Silicon)',
      osMacIntel: 'macOS (Intel)',
      osLinuxDeb: 'Linux (.deb)',
      osLinuxRpm: 'Linux (.rpm)',
      osLinux: 'Linux',
      osAndroid: 'Android',
      osTizen: 'TV Samsung',
      osPlatform: 'tu plataforma',
      github: 'GitHub',
      inputTitle: 'Una entrada. Una lección tocable.',
      inputBody:
        'Suelta un MP3, WAV o MIDI, pega un enlace musical o abre la demo integrada. La transcripción corre en tu dispositivo con Spotify Basic Pitch; los enlaces compartidos usan un pequeño helper local con yt-dlp.',
      platformsTitle: 'Web, TV y teléfono.',
      platformsBody:
        'Úsalo en el navegador, instala el widget Samsung Tizen o compila la app Android. El audio y MIDI locales funcionan sin conexión; arranca la app en el ordenador (`npm run dev`) cuando necesites un enlace web.',
      newsTitle: 'Novedades',
      newsIntro: 'Actualizaciones del producto a medida que llegan — toca un elemento para el detalle.',
      newsHome: '← Inicio',
      newsBack: '← Novedades',
      newsMidiTitle: 'Teclado MIDI y modo esperar teclas',
      newsMidiLede:
        'La reproducción puede pausarse en cada acorde hasta que toques esas teclas — en un solo dispositivo, o con la pantalla en la TV y el teclado en otro.',
      news103Title: 'Llega PianoSmith 1.0.3',
      news103Lede:
        'Una app más fluida al transcribir notas, descargas de enlaces musicales más fiables e instalaciones de escritorio más claras.',
      news103SmoothTitle: 'La app sigue respondiendo mientras escucha',
      news103SmoothBody:
        'Convertir una canción en notas que caen hacía sentir la página congelada. Ahora la transcripción corre en segundo plano: puedes seguir usando la interfaz mientras PianoSmith procesa el audio.',
      news103LinksTitle: 'Los enlaces musicales se descargan mejor',
      news103LinksBody:
        'YouTube y enlaces similares a veces fallaban tras cambios recientes del streaming. La 1.0.3 actualiza cómo se obtiene el audio para que más pistas vuelvan a descargarse. Si un enlace sigue fallando, suelta un archivo de audio o MIDI.',
      news103DesktopTitle: 'Apps de escritorio más cuidadas al arrancar',
      news103DesktopBody:
        'Los paquetes de macOS, Windows y Linux llevan iconos propios. Abrir la app inicia el servidor local y abre el navegador. Windows también gana instalación MSIX. En el sitio, Descargar elige el paquete para tu sistema.',
      news103PortTitle: 'Menos choques con otras apps en el ordenador',
      news103PortBody:
        'Si otro programa ya usa la dirección local habitual, PianoSmith elige automáticamente la siguiente libre. Una segunda copia reutiliza la instancia en marcha en lugar de pelear por el mismo puerto.',
      news103SyncTitle: 'La sync de la carpeta compartida es más clara',
      news103SyncBody:
        'Cuando la carpeta enlazada ya no estaba disponible, la app podía seguir mostrando el nombre antiguo y fallar en Sync now. Ahora detecta la carpeta ausente para que puedas volver a enlazarla sin adivinar.',
      news103Download: 'Descargar',
      news103Release: 'Release en GitHub',
      licenseLine: 'Licencia MIT · © 2026 Luca Stancapiano',
      source: 'Código',
      license: 'Licencia',
    },
    de: {
      description:
        'PianoSmith macht aus Audio, MIDI oder einem Musiklink ein Klavier-Tutorial mit fallenden Noten und Händen auf den Tasten.',
      ogDescription: 'Vom Track zum Klavier-Tutorial — Noten fallen, Tasten leuchten, Hände spielen.',
      headline: 'Vom Track zum Klavier-Tutorial.',
      lede: 'Noten fallen auf die Tasten, die Tastatur leuchtet auf und zwei Hände spielen mit — das Bild, das du siehst, ist das Video, das du exportierst.',
      getStarted: 'Loslegen',
      downloadEllipsis: 'Download…',
      download: 'Download',
      downloadFor: 'Download für {{platform}}',
      viewAllReleases: 'Andere Pakete',
      osWin: 'Windows',
      osMacArm: 'macOS (Apple Silicon)',
      osMacIntel: 'macOS (Intel)',
      osLinuxDeb: 'Linux (.deb)',
      osLinuxRpm: 'Linux (.rpm)',
      osLinux: 'Linux',
      osAndroid: 'Android',
      osTizen: 'Samsung TV',
      osPlatform: 'deine Plattform',
      github: 'GitHub',
      inputTitle: 'Ein Input. Eine spielbare Lektion.',
      inputBody:
        'Lege eine MP3-, WAV- oder MIDI-Datei ab, füge einen Musiklink ein oder öffne die eingebaute Demo. Die Transkription läuft auf dem Gerät mit Spotify Basic Pitch; geteilte Links nutzen einen kleinen lokalen Helper mit yt-dlp.',
      platformsTitle: 'Web, TV und Telefon.',
      platformsBody:
        'Im Browser starten, das Samsung-Tizen-Widget installieren oder die Android-App bauen. Lokales Audio und MIDI funktionieren offline; für Weblinks die App auf dem Computer starten (`npm run dev`).',
      newsTitle: 'Neuigkeiten',
      newsIntro: 'Produkt-Updates nach und nach — tippe auf einen Eintrag für die Details.',
      newsHome: '← Start',
      newsBack: '← Neuigkeiten',
      newsMidiTitle: 'MIDI-Tastatur und Warten-auf-Tasten',
      newsMidiLede:
        'Die Wiedergabe kann bei jedem Akkord pausieren, bis du diese Tasten spielst — auf einem Gerät, oder mit dem Display auf dem TV und der Tastatur auf einem anderen.',
      news103Title: 'PianoSmith 1.0.3 ist da',
      news103Lede:
        'Flüssigere App während der Transkription, zuverlässigere Downloads von Musiklinks und klarere Desktop-Installationen.',
      news103SmoothTitle: 'Die App bleibt bedienbar, während sie zuhört',
      news103SmoothBody:
        'Ein Stück in fallende Noten zu verwandeln ließ die Seite oft einfrieren. Die Transkription läuft jetzt im Hintergrund — du kannst die Oberfläche weiter nutzen, während PianoSmith das Audio verarbeitet.',
      news103LinksTitle: 'Musiklinks laden zuverlässiger',
      news103LinksBody:
        'YouTube und ähnliche Links scheiterten manchmal nach aktuellen Streaming-Änderungen. 1.0.3 aktualisiert, wie Audio geholt wird, damit mehr Titel wieder herunterladen. Scheitert ein Link weiter, ziehe einfach eine Audio- oder MIDI-Datei herein.',
      news103DesktopTitle: 'Desktop-Apps mit besserem Start',
      news103DesktopBody:
        'macOS-, Windows- und Linux-Pakete haben passende App-Icons. Beim Öffnen startet der lokale Server und der Browser. Windows erhält außerdem eine MSIX-Installation. Auf der Website wählt Download das Paket für dein System.',
      news103PortTitle: 'Weniger Konflikte mit anderen Programmen',
      news103PortBody:
        'Nutzt ein anderes Programm schon die übliche lokale Adresse, wählt PianoSmith automatisch die nächste freie. Eine zweite Instanz nutzt die bereits laufende statt um denselben Port zu streiten.',
      news103SyncTitle: 'Sync des freigegebenen Ordners ist klarer',
      news103SyncBody:
        'Wenn der verknüpfte Bibliotheksordner fehlte, zeigte die App oft noch den alten Namen und Sync now scheiterte. Sie erkennt den fehlenden Ordner jetzt, damit du ihn erneut verknüpfen kannst.',
      news103Download: 'Download',
      news103Release: 'GitHub-Release',
      licenseLine: 'MIT-Lizenz · © 2026 Luca Stancapiano',
      source: 'Quellcode',
      license: 'Lizenz',
    },
    zh: {
      description: 'PianoSmith 将音频、MIDI 或音乐链接转为带下落音符与双手按键的钢琴教程。',
      ogDescription: '从一首曲到钢琴教程——音符下落、琴键点亮、双手演奏。',
      headline: '从一首曲到钢琴教程。',
      lede: '音符落向琴键，键盘亮起，双手同步演奏——你看到的画面就是导出的视频。',
      getStarted: '开始使用',
      downloadEllipsis: '下载…',
      download: '下载',
      downloadFor: '下载 {{platform}} 版',
      viewAllReleases: '其他安装包',
      osWin: 'Windows',
      osMacArm: 'macOS（Apple Silicon）',
      osMacIntel: 'macOS（Intel）',
      osLinuxDeb: 'Linux（.deb）',
      osLinuxRpm: 'Linux（.rpm）',
      osLinux: 'Linux',
      osAndroid: 'Android',
      osTizen: '三星电视',
      osPlatform: '你的平台',
      github: 'GitHub',
      inputTitle: '一种输入。一节可弹的课。',
      inputBody:
        '拖入 MP3、WAV 或 MIDI，粘贴音乐链接，或打开内置演示。转录在本地用 Spotify Basic Pitch 完成；共享链接通过带 yt-dlp 的本地小助手处理。',
      platformsTitle: '网页、电视与手机。',
      platformsBody:
        '在浏览器中运行、安装三星 Tizen 组件，或构建 Android 应用。本地音频与 MIDI 可离线使用；需要网页链接时在电脑上启动应用（`npm run dev`）。',
      newsTitle: '动态',
      newsIntro: '产品更新会陆续发布——点开条目查看详情。',
      newsHome: '← 首页',
      newsBack: '← 动态',
      newsMidiTitle: 'MIDI 键盘与等待按键练习',
      newsMidiLede:
        '播放可在每个和弦处暂停，直到你按下对应键——可在同一设备上，也可把画面放在电视、键盘接在另一设备上。',
      news103Title: 'PianoSmith 1.0.3 已发布',
      news103Lede: '转录时更流畅、音乐链接下载更可靠，桌面安装也更清晰。',
      news103SmoothTitle: '听歌转谱时界面仍可操作',
      news103SmoothBody:
        '以前把歌曲变成下落音符时，页面常会卡住。现在转录在后台运行，PianoSmith 处理音频时你仍可继续使用界面。',
      news103LinksTitle: '音乐链接下载更稳',
      news103LinksBody:
        '在近期流媒体变更后，YouTube 等链接有时会失败。1.0.3 更新了获取音频的方式，让更多曲目能再次成功下载。若链接仍失败，也可直接拖入音频或 MIDI 文件。',
      news103DesktopTitle: '桌面应用启动更完整',
      news103DesktopBody:
        'macOS、Windows 与 Linux 安装包带有正式图标。打开应用会启动本地服务器并打开浏览器。Windows 还增加了 MSIX 安装选项。网站上的「下载」会按你的系统选择对应安装包。',
      news103PortTitle: '减少与其他程序的端口冲突',
      news103PortBody:
        '若常用本地地址已被占用，PianoSmith 会自动改用下一个空闲端口。再次启动会复用已在运行的实例，而不是抢同一个端口。',
      news103SyncTitle: '共享文件夹同步更清晰',
      news103SyncBody:
        '当已关联的曲库文件夹不可用时，应用仍可能显示旧名称，随后「立即同步」失败。现在会识别文件夹缺失，方便你重新关联。',
      news103Download: '下载',
      news103Release: 'GitHub 发布页',
      licenseLine: 'MIT 许可证 · © 2026 Luca Stancapiano',
      source: '源码',
      license: '许可证',
    },
    ja: {
      description: 'PianoSmith は音声・MIDI・音楽リンクを、落ちる音符と鍵盤上の両手付きピアノチュートリアルに変換します。',
      ogDescription: '1曲からピアノチュートリアルへ — 音符が落ち、鍵盤が光り、手が演奏します。',
      headline: '1曲からピアノチュートリアルへ。',
      lede: '音符が鍵盤へ落ち、鍵盤が光り、両手が合わせて演奏します — 見えている画面がそのまま書き出す動画です。',
      getStarted: 'はじめる',
      downloadEllipsis: 'ダウンロード…',
      download: 'ダウンロード',
      downloadFor: '{{platform}} 向けダウンロード',
      viewAllReleases: 'その他のパッケージ',
      osWin: 'Windows',
      osMacArm: 'macOS（Apple Silicon）',
      osMacIntel: 'macOS（Intel）',
      osLinuxDeb: 'Linux（.deb）',
      osLinuxRpm: 'Linux（.rpm）',
      osLinux: 'Linux',
      osAndroid: 'Android',
      osTizen: 'Samsung TV',
      osPlatform: 'お使いの環境',
      github: 'GitHub',
      inputTitle: 'ひとつの入力。弾けるレッスン。',
      inputBody:
        'MP3・WAV・MIDI をドロップするか、音楽リンクを貼るか、内蔵デモを開きます。書き起こしは Spotify Basic Pitch で端末上で実行され、共有リンクは yt-dlp 付きの小さなローカルヘルパーを使います。',
      platformsTitle: 'Web・TV・スマホ。',
      platformsBody:
        'ブラウザで動かす、Samsung Tizen ウィジェットを入れる、または Android アプリをビルド。ローカルの音声と MIDI はオフラインで使え、Web リンクが必要なときは PC でアプリを起動します（`npm run dev`）。',
      newsTitle: 'ニュース',
      newsIntro: '製品の更新を随時掲載 — 項目を開くと詳細が見られます。',
      newsHome: '← ホーム',
      newsBack: '← ニュース',
      newsMidiTitle: 'MIDI キーボードとキー待ち練習',
      newsMidiLede:
        '各和音で再生を止め、正しいキーを弾くまで待てます — 同じ端末でも、画面を TV・キーボードを別端末でも。',
      news103Title: 'PianoSmith 1.0.3 を公開しました',
      news103Lede:
        '書き起こし中も快適に使えるようになり、音楽リンクのダウンロードが安定し、デスクトップ版の導入も分かりやすくなりました。',
      news103SmoothTitle: '聞き取り中もアプリが止まりにくく',
      news103SmoothBody:
        '曲を落ちる音符にするとき、ページが固まったように感じることがありました。書き起こしはバックグラウンドで進むため、PianoSmith が音声を処理しているあいだも画面を操作できます。',
      news103LinksTitle: '音楽リンクの取得が安定',
      news103LinksBody:
        '配信の仕様変更のあと、YouTube などのリンクが失敗することがありました。1.0.3 では音声の取得方法を更新し、より多くの曲が再びダウンロードできるようにしています。リンクがまだ失敗する場合は、音声や MIDI ファイルを直接ドロップしてください。',
      news103DesktopTitle: 'デスクトップ版の起動がより丁寧に',
      news103DesktopBody:
        'macOS・Windows・Linux のパッケージに正式なアイコンが付きました。アプリを開くとローカルサーバーが起動し、ブラウザも開きます。Windows には MSIX インストールも追加。サイトのダウンロードはお使いの OS 向けパッケージを選びます。',
      news103PortTitle: '他アプリとのポート競合を軽減',
      news103PortBody:
        'いつものローカルアドレスが他のプログラムに使われている場合、PianoSmith は自動で次の空きを選びます。2 つ目の起動は、すでに動いているインスタンスを再利用します。',
      news103SyncTitle: '共有フォルダ同期が分かりやすく',
      news103SyncBody:
        'リンクしたライブラリフォルダが使えなくなっても、古い名前が表示されたまま Sync now が失敗することがありました。フォルダ欠如を検知するようになり、迷わず再リンクできます。',
      news103Download: 'ダウンロード',
      news103Release: 'GitHub リリース',
      licenseLine: 'MIT ライセンス · © 2026 Luca Stancapiano',
      source: 'ソース',
      license: 'ライセンス',
    },
  }

  function matchLocale(tag) {
    // Browsers use it-IT; some runtimes report it_IT — normalize before matching.
    const lower = String(tag || '').toLowerCase().replace(/_/g, '-')
    const primary = lower.split('-')[0]
    if (primary === 'zh') return 'zh'
    if (primary === 'ja') return 'ja'
    if (primary === 'fr') return 'fr'
    if (primary === 'es') return 'es'
    if (primary === 'de') return 'de'
    if (primary === 'it') return 'it'
    if (primary === 'en') return 'en'
    return null
  }

  function detectLocale() {
    const languages =
      navigator.languages && navigator.languages.length
        ? navigator.languages
        : [navigator.language || navigator.userLanguage]
    for (const tag of languages) {
      const hit = matchLocale(tag)
      if (hit) return hit
    }
    return 'en'
  }

  function currentTable() {
    const locale = detectLocale()
    return { locale, table: TABLES[locale] || TABLES.en, en: TABLES.en }
  }

  function t(key, vars) {
    const { table, en } = currentTable()
    let text = table[key] || en[key] || key
    if (vars && typeof vars === 'object') {
      text = String(text).replace(/\{\{(\w+)\}\}/g, (_, name) =>
        vars[name] != null ? String(vars[name]) : '',
      )
    }
    return text
  }

  function apply() {
    const { locale, table, en } = currentTable()
    document.documentElement.lang = locale === 'zh' ? 'zh-Hans' : locale

    document.querySelectorAll('[data-i18n]').forEach((node) => {
      const key = node.getAttribute('data-i18n')
      if (!key) return
      const text = table[key] || en[key]
      if (text) node.textContent = text
    })

    const desc = document.querySelector('meta[name="description"]')
    if (desc) desc.setAttribute('content', table.description || en.description)
    const og = document.querySelector('meta[property="og:description"]')
    if (og) og.setAttribute('content', table.ogDescription || en.ogDescription)

    const titleKey = document.body.getAttribute('data-i18n-title')
    if (titleKey && (table[titleKey] || en[titleKey])) {
      document.title = `${table[titleKey] || en[titleKey]} — PianoSmith`
    }
  }

  window.PS_HOME_I18N = { t, apply, detectLocale }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', apply)
  } else {
    apply()
  }
})()
