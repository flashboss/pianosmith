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
      newsYtTitle: 'New YouTube channel added',
      newsYtLede:
        'Follow PianoSmith on YouTube for demos, tips, and stories from people learning at the keys.',
      newsYtBody:
        'We opened a home for the community on YouTube. Subscribe to see how PianoSmith turns songs into falling-notes lessons, catch setup walkthroughs for web, TV, and phone, and share what you are practicing. Hit like, leave a comment with the piece you are working on, and invite friends who want to learn by watching the keys light up — every view and reply helps the channel grow with the people who use the app.',
      newsYtCta: 'Open the YouTube channel',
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
      privacy: 'Privacy',
      privacyTitle: 'Privacy notice',
      privacyLede: 'PianoSmith is built to work on your device. This page explains what stays local, what may leave your computer when you choose optional features, and what this website does.',
      privacyWhoTitle: 'Who we are',
      privacyWhoBody: 'PianoSmith is developed by Luca Stancapiano. The open-source project is published on GitHub. This notice covers the PianoSmith applications (web, desktop, Android, TV) and the website at pianosmith.vige.it.',
      privacyLocalTitle: 'What stays on your device',
      privacyLocalBody: 'Audio and MIDI you open are processed locally for transcription and playback. Saved songs, folders, and preferences are stored in your browser or app storage (for example IndexedDB and localStorage) on that device. Desktop builds may also keep a library backup in the application data folder on your computer. We do not operate a PianoSmith account system and we do not upload your songs to our servers.',
      privacyOptionalTitle: 'Optional network features',
      privacyOptionalBody: 'If you paste a music link or search YouTube, the local PianoSmith helper on your computer may download audio using tools such as yt-dlp. That traffic goes to the streaming services you asked for, not to a PianoSmith cloud. MIDI and library bridges between your own devices use the PianoSmith server you configure (usually on your LAN). Checking for updates may contact GitHub Releases. Shared-folder sync only writes to the folder you choose.',
      privacySiteTitle: 'This website',
      privacySiteBody: 'The marketing site is a static page. It may load fonts from Google Fonts. Hosting and delivery may produce standard technical logs at the infrastructure level (for example IP address and request time). We do not embed advertising or third-party analytics trackers on this site.',
      privacyNoTitle: 'What we do not do',
      privacyNoBody: 'We do not sell personal data. We do not show ads. We do not require registration. Transcription models run on your device (or in a worker in your browser), not on a PianoSmith transcription cloud.',
      privacyRightsTitle: 'Your choices',
      privacyRightsBody: 'You can clear site or app data in your browser or OS settings, delete saved songs in the app, unlink a sync folder, or uninstall the application. For questions about this notice, open an issue on the GitHub repository or contact the author through that project page.',
      privacyChangesTitle: 'Changes',
      privacyChangesBody: 'If this notice changes in a meaningful way, we will update this page and the date above.',
      privacyDescription: 'Privacy notice for PianoSmith — how the app and website handle your data.',
      privacyOgDescription: 'Transcription and your library stay on your device. No accounts, ads, or analytics trackers.',
      privacyDate: '12 Dec 2026',
      privacyLangLabel: 'Language'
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
      newsYtTitle: 'Aggiunto il nuovo canale YouTube',
      newsYtLede:
        'Segui PianoSmith su YouTube per demo, consigli e storie di chi impara sui tasti.',
      newsYtBody:
        'Abbiamo aperto una casa per la community su YouTube. Iscriviti per vedere come PianoSmith trasforma i brani in lezioni a note cadenti, per guide su web, TV e telefono, e per raccontare cosa stai esercitando. Metti mi piace, lascia un commento con il pezzo che stai studiando e invita amici che vogliono imparare guardando i tasti illuminarsi: ogni visualizzazione e risposta fa crescere il canale insieme a chi usa l’app.',
      newsYtCta: 'Apri il canale YouTube',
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
      privacy: 'Privacy',
      privacyTitle: 'Informativa sulla privacy',
      privacyLede: 'PianoSmith è pensato per funzionare sul tuo dispositivo. Questa pagina spiega cosa resta in locale, cosa può uscire dal computer quando usi funzioni opzionali e cosa fa questo sito.',
      privacyWhoTitle: 'Chi siamo',
      privacyWhoBody: 'PianoSmith è sviluppato da Luca Stancapiano. Il progetto open source è pubblicato su GitHub. Questa informativa riguarda le applicazioni PianoSmith (web, desktop, Android, TV) e il sito pianosmith.vige.it.',
      privacyLocalTitle: 'Cosa resta sul tuo dispositivo',
      privacyLocalBody: 'Audio e MIDI che apri vengono elaborati in locale per trascrizione e riproduzione. Brani salvati, cartelle e preferenze restano nella memoria del browser o dell’app (ad esempio IndexedDB e localStorage) su quel dispositivo. Le build desktop possono anche tenere un backup della libreria nella cartella dati dell’applicazione sul computer. Non gestiamo account PianoSmith e non carichiamo i tuoi brani sui nostri server.',
      privacyOptionalTitle: 'Funzioni di rete opzionali',
      privacyOptionalBody: 'Se incolli un link musicale o cerchi su YouTube, l’helper locale di PianoSmith sul computer può scaricare l’audio con strumenti come yt-dlp. Quel traffico va ai servizi di streaming che hai richiesto, non a un cloud PianoSmith. Ponti MIDI e libreria tra i tuoi dispositivi usano il server PianoSmith che configuri (di solito in LAN). Il controllo aggiornamenti può contattare GitHub Releases. La sync su cartella condivisa scrive solo nella cartella che scegli tu.',
      privacySiteTitle: 'Questo sito',
      privacySiteBody: 'Il sito di presentazione è statico. Può caricare font da Google Fonts. Hosting e distribuzione possono produrre log tecnici a livello di infrastruttura (ad esempio indirizzo IP e orario della richiesta). Non incorporiamo pubblicità né tracker analitici di terze parti.',
      privacyNoTitle: 'Cosa non facciamo',
      privacyNoBody: 'Non vendiamo dati personali. Non mostriamo pubblicità. Non richiediamo registrazione. I modelli di trascrizione girano sul tuo dispositivo (o in un worker nel browser), non su un cloud di trascrizione PianoSmith.',
      privacyRightsTitle: 'Le tue scelte',
      privacyRightsBody: 'Puoi cancellare i dati del sito o dell’app dalle impostazioni del browser o del sistema, eliminare i brani salvati nell’app, scollegare una cartella di sync o disinstallare l’applicazione. Per domande su questa informativa, apri una issue sul repository GitHub o contatta l’autore da quella pagina del progetto.',
      privacyChangesTitle: 'Modifiche',
      privacyChangesBody: 'Se questa informativa cambia in modo rilevante, aggiorneremo questa pagina e la data sopra.',
      privacyDescription: 'Informativa sulla privacy di PianoSmith — come l’app e il sito trattano i tuoi dati.',
      privacyOgDescription: 'Trascrizione e libreria restano sul tuo dispositivo. Niente account, pubblicità o tracker analitici.',
      privacyDate: '12 dic 2026',
      privacyLangLabel: 'Lingua'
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
      newsYtTitle: 'Nouveau canal YouTube',
      newsYtLede:
        'Suivez PianoSmith sur YouTube pour des démos, des conseils et des histoires de ceux qui apprennent au clavier.',
      newsYtBody:
        'Nous avons ouvert un espace pour la communauté sur YouTube. Abonnez-vous pour voir comment PianoSmith transforme les morceaux en leçons à notes tombantes, pour des tutoriels web, TV et téléphone, et pour partager ce que vous pratiquez. Likez, commentez le morceau que vous travaillez et invitez vos amis qui veulent apprendre en regardant les touches s’allumer — chaque vue et réponse fait grandir le canal avec ceux qui utilisent l’app.',
      newsYtCta: 'Ouvrir le canal YouTube',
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
      privacy: 'Confidentialité',
      privacyTitle: 'Avis de confidentialité',
      privacyLede: 'PianoSmith est conçu pour fonctionner sur votre appareil. Cette page explique ce qui reste en local, ce qui peut quitter votre ordinateur lorsque vous utilisez des fonctions optionnelles, et ce que fait ce site.',
      privacyWhoTitle: 'Qui nous sommes',
      privacyWhoBody: 'PianoSmith est développé par Luca Stancapiano. Le projet open source est publié sur GitHub. Cet avis couvre les applications PianoSmith (web, bureau, Android, TV) et le site pianosmith.vige.it.',
      privacyLocalTitle: 'Ce qui reste sur votre appareil',
      privacyLocalBody: 'L’audio et le MIDI que vous ouvrez sont traités localement pour la transcription et la lecture. Les morceaux enregistrés, dossiers et préférences sont stockés dans le navigateur ou l’app (IndexedDB, localStorage, etc.) sur cet appareil. Les builds bureau peuvent aussi garder une sauvegarde de la bibliothèque dans le dossier de données de l’application. Nous n’avons pas de comptes PianoSmith et nous n’envoyons pas vos morceaux sur nos serveurs.',
      privacyOptionalTitle: 'Fonctions réseau optionnelles',
      privacyOptionalBody: 'Si vous collez un lien musical ou cherchez sur YouTube, l’assistant local PianoSmith sur votre ordinateur peut télécharger l’audio avec des outils comme yt-dlp. Ce trafic va vers les services de streaming demandés, pas vers un cloud PianoSmith. Les ponts MIDI et bibliothèque entre vos appareils utilisent le serveur PianoSmith que vous configurez (souvent en LAN). La recherche de mises à jour peut contacter GitHub Releases. La sync dossier partagé n’écrit que dans le dossier que vous choisissez.',
      privacySiteTitle: 'Ce site',
      privacySiteBody: 'Le site marketing est une page statique. Il peut charger des polices via Google Fonts. L’hébergement peut produire des journaux techniques d’infrastructure (adresse IP, heure de requête). Nous n’intégrons ni publicité ni trackers analytiques tiers.',
      privacyNoTitle: 'Ce que nous ne faisons pas',
      privacyNoBody: 'Nous ne vendons pas de données personnelles. Nous n’affichons pas de publicité. Aucune inscription n’est requise. Les modèles de transcription s’exécutent sur votre appareil (ou dans un worker du navigateur), pas sur un cloud de transcription PianoSmith.',
      privacyRightsTitle: 'Vos choix',
      privacyRightsBody: 'Vous pouvez effacer les données du site ou de l’app dans les réglages du navigateur ou du système, supprimer les morceaux dans l’app, détacher un dossier de sync ou désinstaller l’application. Pour toute question, ouvrez une issue sur le dépôt GitHub ou contactez l’auteur via cette page de projet.',
      privacyChangesTitle: 'Modifications',
      privacyChangesBody: 'Si cet avis change de façon significative, nous mettrons à jour cette page et la date ci-dessus.',
      privacyDescription: 'Avis de confidentialité de PianoSmith — comment l’app et le site traitent vos données.',
      privacyOgDescription: 'La transcription et votre bibliothèque restent sur votre appareil. Pas de comptes, pubs ni trackers.',
      privacyDate: '12 déc. 2026',
      privacyLangLabel: 'Langue'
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
      newsYtTitle: 'Nuevo canal de YouTube',
      newsYtLede:
        'Sigue PianoSmith en YouTube para demos, consejos e historias de quien aprende en el teclado.',
      newsYtBody:
        'Abrimos un hogar para la comunidad en YouTube. Suscríbete para ver cómo PianoSmith convierte canciones en lecciones de notas que caen, guías para web, TV y teléfono, y para contar qué estás practicando. Dale me gusta, comenta la pieza que estás estudiando e invita a amigos que quieran aprender mirando cómo se iluminan las teclas: cada visita y respuesta hace crecer el canal con quienes usan la app.',
      newsYtCta: 'Abrir el canal de YouTube',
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
      privacy: 'Privacidad',
      privacyTitle: 'Aviso de privacidad',
      privacyLede: 'PianoSmith está pensado para funcionar en tu dispositivo. Esta página explica qué permanece en local, qué puede salir del ordenador cuando usas funciones opcionales y qué hace este sitio.',
      privacyWhoTitle: 'Quiénes somos',
      privacyWhoBody: 'PianoSmith lo desarrolla Luca Stancapiano. El proyecto de código abierto está en GitHub. Este aviso cubre las aplicaciones PianoSmith (web, escritorio, Android, TV) y el sitio pianosmith.vige.it.',
      privacyLocalTitle: 'Qué permanece en tu dispositivo',
      privacyLocalBody: 'El audio y MIDI que abres se procesan en local para transcripción y reproducción. Canciones guardadas, carpetas y preferencias se almacenan en el navegador o la app (IndexedDB, localStorage, etc.) en ese dispositivo. Las builds de escritorio también pueden guardar una copia de seguridad de la biblioteca en la carpeta de datos de la aplicación. No operamos cuentas PianoSmith ni subimos tus canciones a nuestros servidores.',
      privacyOptionalTitle: 'Funciones de red opcionales',
      privacyOptionalBody: 'Si pegas un enlace musical o buscas en YouTube, el helper local de PianoSmith en tu ordenador puede descargar audio con herramientas como yt-dlp. Ese tráfico va a los servicios de streaming que pediste, no a una nube PianoSmith. Los puentes MIDI y de biblioteca entre tus dispositivos usan el servidor PianoSmith que configures (suele ser en la LAN). La comprobación de actualizaciones puede contactar GitHub Releases. La sync de carpeta compartida solo escribe en la carpeta que elijas.',
      privacySiteTitle: 'Este sitio',
      privacySiteBody: 'El sitio de presentación es estático. Puede cargar fuentes de Google Fonts. El hosting puede generar registros técnicos de infraestructura (por ejemplo IP y hora de la petición). No incrustamos publicidad ni rastreadores analíticos de terceros.',
      privacyNoTitle: 'Qué no hacemos',
      privacyNoBody: 'No vendemos datos personales. No mostramos anuncios. No exigimos registro. Los modelos de transcripción se ejecutan en tu dispositivo (o en un worker del navegador), no en una nube de transcripción PianoSmith.',
      privacyRightsTitle: 'Tus opciones',
      privacyRightsBody: 'Puedes borrar los datos del sitio o de la app en los ajustes del navegador o del sistema, eliminar canciones guardadas, desvincular una carpeta de sync o desinstalar la aplicación. Para preguntas sobre este aviso, abre un issue en el repositorio de GitHub o contacta al autor desde esa página del proyecto.',
      privacyChangesTitle: 'Cambios',
      privacyChangesBody: 'Si este aviso cambia de forma relevante, actualizaremos esta página y la fecha de arriba.',
      privacyDescription: 'Aviso de privacidad de PianoSmith — cómo la app y el sitio tratan tus datos.',
      privacyOgDescription: 'La transcripción y tu biblioteca se quedan en tu dispositivo. Sin cuentas, anuncios ni rastreadores.',
      privacyDate: '12 dic 2026',
      privacyLangLabel: 'Idioma'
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
      newsYtTitle: 'Neuer YouTube-Kanal',
      newsYtLede:
        'Folge PianoSmith auf YouTube für Demos, Tipps und Geschichten von Menschen, die am Klavier lernen.',
      newsYtBody:
        'Wir haben der Community ein Zuhause auf YouTube gegeben. Abonniere den Kanal, um zu sehen, wie PianoSmith Songs in fallende Noten verwandelt, Setup-Guides für Web, TV und Handy zu bekommen und zu teilen, woran du übst. Like, kommentiere das Stück, an dem du arbeitest, und lade Freunde ein, die lernen wollen, indem sie die leuchtenden Tasten sehen — jeder Aufruf und jede Antwort lässt den Kanal mit den Nutzerinnen und Nutzern der App wachsen.',
      newsYtCta: 'YouTube-Kanal öffnen',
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
      privacy: 'Datenschutz',
      privacyTitle: 'Datenschutzhinweis',
      privacyLede: 'PianoSmith ist dafür gebaut, auf Ihrem Gerät zu laufen. Diese Seite erklärt, was lokal bleibt, was bei optionalen Funktionen Ihren Computer verlassen kann und was diese Website tut.',
      privacyWhoTitle: 'Wer wir sind',
      privacyWhoBody: 'PianoSmith wird von Luca Stancapiano entwickelt. Das Open-Source-Projekt liegt auf GitHub. Dieser Hinweis gilt für die PianoSmith-Anwendungen (Web, Desktop, Android, TV) und die Website pianosmith.vige.it.',
      privacyLocalTitle: 'Was auf Ihrem Gerät bleibt',
      privacyLocalBody: 'Audio und MIDI, die Sie öffnen, werden lokal für Transkription und Wiedergabe verarbeitet. Gespeicherte Stücke, Ordner und Einstellungen liegen im Browser- oder App-Speicher (z. B. IndexedDB und localStorage) auf diesem Gerät. Desktop-Builds können zusätzlich ein Bibliotheks-Backup im Anwendungsdatenordner auf dem Computer halten. Wir betreiben kein PianoSmith-Konto und laden Ihre Stücke nicht auf unsere Server.',
      privacyOptionalTitle: 'Optionale Netzwerkfunktionen',
      privacyOptionalBody: 'Wenn Sie einen Musiklink einfügen oder YouTube durchsuchen, kann der lokale PianoSmith-Helfer auf Ihrem Computer Audio mit Tools wie yt-dlp herunterladen. Dieser Verkehr geht zu den angefragten Streaming-Diensten, nicht in eine PianoSmith-Cloud. MIDI- und Bibliotheks-Brücken zwischen Ihren Geräten nutzen den von Ihnen konfigurierten PianoSmith-Server (meist im LAN). Update-Checks können GitHub Releases kontaktieren. Ordner-Sync schreibt nur in den von Ihnen gewählten Ordner.',
      privacySiteTitle: 'Diese Website',
      privacySiteBody: 'Die Marketing-Site ist statisch. Sie kann Schriften von Google Fonts laden. Hosting und Auslieferung können technische Infrastruktur-Logs erzeugen (z. B. IP-Adresse und Anfragezeit). Wir betten keine Werbung und keine Analyse-Tracker Dritter ein.',
      privacyNoTitle: 'Was wir nicht tun',
      privacyNoBody: 'Wir verkaufen keine personenbezogenen Daten. Wir zeigen keine Werbung. Eine Registrierung ist nicht nötig. Transkriptionsmodelle laufen auf Ihrem Gerät (oder in einem Worker im Browser), nicht in einer PianoSmith-Transkriptions-Cloud.',
      privacyRightsTitle: 'Ihre Wahlmöglichkeiten',
      privacyRightsBody: 'Sie können Website- oder App-Daten in den Browser- oder Systemeinstellungen löschen, gespeicherte Stücke in der App entfernen, einen Sync-Ordner trennen oder die Anwendung deinstallieren. Fragen zu diesem Hinweis: Issue im GitHub-Repository öffnen oder den Autor über die Projektseite kontaktieren.',
      privacyChangesTitle: 'Änderungen',
      privacyChangesBody: 'Wenn sich dieser Hinweis wesentlich ändert, aktualisieren wir diese Seite und das Datum oben.',
      privacyDescription: 'Datenschutzhinweis für PianoSmith — wie App und Website mit Ihren Daten umgehen.',
      privacyOgDescription: 'Transkription und Bibliothek bleiben auf Ihrem Gerät. Keine Konten, Werbung oder Analyse-Tracker.',
      privacyDate: '12. Dez. 2026',
      privacyLangLabel: 'Sprache'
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
      newsYtTitle: '新增 YouTube 频道',
      newsYtLede: '在 YouTube 关注 PianoSmith，获取演示、技巧和琴键学习者的故事。',
      newsYtBody:
        '我们为社区在 YouTube 开了一个家。订阅频道，看看 PianoSmith 如何把歌曲变成下落音符课程，获取网页、电视和手机的设置指南，并分享你正在练习的内容。点赞、评论你正在练的曲子，邀请想看着琴键亮起学习的朋友——每一次观看和回复，都让频道与使用应用的人一起成长。',
      newsYtCta: '打开 YouTube 频道',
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
      privacy: '隐私',
      privacyTitle: '隐私声明',
      privacyLede: 'PianoSmith 设计为在您的设备上运行。本页说明哪些数据留在本地、在可选功能下哪些可能离开电脑，以及本网站做什么。',
      privacyWhoTitle: '我们是谁',
      privacyWhoBody: 'PianoSmith 由 Luca Stancapiano 开发。开源项目发布在 GitHub。本声明适用于 PianoSmith 应用（网页、桌面、Android、电视）以及网站 pianosmith.vige.it。',
      privacyLocalTitle: '留在您设备上的内容',
      privacyLocalBody: '您打开的音频和 MIDI 会在本地进行转写与播放处理。已保存的曲目、文件夹和偏好设置保存在该设备的浏览器或应用存储中（例如 IndexedDB 和 localStorage）。桌面版还可能在电脑的应用数据文件夹中保留资料库备份。我们不运营 PianoSmith 账号，也不会把您的曲目上传到我们的服务器。',
      privacyOptionalTitle: '可选网络功能',
      privacyOptionalBody: '如果您粘贴音乐链接或搜索 YouTube，电脑上的本地 PianoSmith 助手可能使用 yt-dlp 等工具下载音频。该流量流向您请求的流媒体服务，而不是 PianoSmith 云。您设备之间的 MIDI 与资料库桥接使用您配置的 PianoSmith 服务器（通常在局域网）。检查更新可能会访问 GitHub Releases。共享文件夹同步只会写入您选择的文件夹。',
      privacySiteTitle: '本网站',
      privacySiteBody: '宣传站点为静态页面。可能会从 Google Fonts 加载字体。托管与分发可能在基础设施层面产生标准技术日志（例如 IP 地址与请求时间）。我们不嵌入广告或第三方分析跟踪器。',
      privacyNoTitle: '我们不会做的事',
      privacyNoBody: '我们不出售个人数据。我们不展示广告。无需注册。转写模型在您的设备上运行（或在浏览器中的 worker 中），而不是在 PianoSmith 转写云上。',
      privacyRightsTitle: '您的选择',
      privacyRightsBody: '您可在浏览器或系统设置中清除站点或应用数据，在应用中删除已保存曲目，取消同步文件夹关联，或卸载应用。关于本声明的问题，请在 GitHub 仓库开 issue，或通过该项目页面联系作者。',
      privacyChangesTitle: '变更',
      privacyChangesBody: '若本声明有实质性变更，我们将更新本页及上方日期。',
      privacyDescription: 'PianoSmith 隐私声明 — 应用与网站如何处理您的数据。',
      privacyOgDescription: '转写与资料库留在您的设备上。无账号、广告或分析跟踪。',
      privacyDate: '2026年12月12日',
      privacyLangLabel: '语言'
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
      newsYtTitle: 'YouTube チャンネルを開設しました',
      newsYtLede:
        'デモやヒント、鍵盤で学ぶ人のストーリーを PianoSmith の YouTube で。',
      newsYtBody:
        'コミュニティの居場所を YouTube に開きました。購読して、PianoSmith が曲を落ちる音符のレッスンに変える様子や、Web・TV・スマホのセットアップ、いま練習している曲の共有を楽しんでください。いいね、取り組んでいる曲へのコメント、鍵盤が光る様子を見て学びたい友人への招待を。視聴と返信のひとつひとつが、アプリを使う人たちと一緒にチャンネルを育てます。',
      newsYtCta: 'YouTube チャンネルを開く',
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
      privacy: 'プライバシー',
      privacyTitle: 'プライバシーに関するお知らせ',
      privacyLede: 'PianoSmith はお使いのデバイス上で動くように作られています。このページでは、何が端末内に留まるか、任意機能で何がパソコンから出うるか、このサイトが何をするかを説明します。',
      privacyWhoTitle: '運営について',
      privacyWhoBody: 'PianoSmith は Luca Stancapiano が開発しています。オープンソースプロジェクトは GitHub で公開されています。本お知らせは PianoSmith アプリ（Web・デスクトップ・Android・TV）およびサイト pianosmith.vige.it を対象とします。',
      privacyLocalTitle: '端末に残るもの',
      privacyLocalBody: '開いた音声や MIDI は、書き起こしと再生のためにローカルで処理されます。保存した曲・フォルダ・設定は、その端末のブラウザまたはアプリのストレージ（IndexedDB や localStorage など）に置かれます。デスクトップ版は、パソコンのアプリデータフォルダにライブラリのバックアップを保持する場合があります。PianoSmith のアカウントは運用しておらず、曲を当社サーバーへアップロードしません。',
      privacyOptionalTitle: '任意のネットワーク機能',
      privacyOptionalBody: '音楽リンクの貼り付けや YouTube 検索を行うと、パソコン上のローカル PianoSmith ヘルパーが yt-dlp などで音声をダウンロードすることがあります。その通信は依頼した配信サービス向けであり、PianoSmith クラウドではありません。ご自身の端末間の MIDI／ライブラリ橋渡しは、設定した PianoSmith サーバー（通常は LAN）を使います。更新確認は GitHub Releases にアクセスすることがあります。共有フォルダ同期は、選んだフォルダにのみ書き込みます。',
      privacySiteTitle: 'このサイト',
      privacySiteBody: '紹介サイトは静的ページです。Google Fonts からフォントを読み込むことがあります。ホスティングによりインフラ上の技術ログ（IP アドレスやリクエスト時刻など）が残ることがあります。広告や第三者の分析トラッカーは埋め込んでいません。',
      privacyNoTitle: '行わないこと',
      privacyNoBody: '個人データを販売しません。広告は表示しません。登録は不要です。書き起こしモデルは端末上（またはブラウザのワーカー）で動き、PianoSmith の書き起こしクラウドではありません。',
      privacyRightsTitle: 'お客様の選択',
      privacyRightsBody: 'ブラウザや OS の設定でサイト／アプリデータを削除したり、アプリ内で保存曲を消したり、同期フォルダのリンクを外したり、アプリをアンインストールできます。本お知らせに関する質問は、GitHub リポジトリで issue を開くか、そのプロジェクトページから作者へご連絡ください。',
      privacyChangesTitle: '変更',
      privacyChangesBody: '本お知らせに実質的な変更がある場合は、このページと上記の日付を更新します。',
      privacyDescription: 'PianoSmith のプライバシーに関するお知らせ — アプリとサイトがデータをどう扱うか。',
      privacyOgDescription: '書き起こしとライブラリは端末内に留まります。アカウント・広告・分析トラッカーはありません。',
      privacyDate: '2026年12月12日',
      privacyLangLabel: '言語'
    },
  }

  const LOCALE_STORAGE_KEY = 'ps_home_lang'
  const LOCALES = ['en', 'it', 'fr', 'es', 'de', 'zh', 'ja']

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

  function readStoredLocale() {
    try {
      const params = new URLSearchParams(window.location.search)
      const fromQuery = matchLocale(params.get('lang') || '')
      if (fromQuery) {
        try {
          localStorage.setItem(LOCALE_STORAGE_KEY, fromQuery)
        } catch (_) {
          /* ignore quota / private mode */
        }
        return fromQuery
      }
      return matchLocale(localStorage.getItem(LOCALE_STORAGE_KEY) || '')
    } catch (_) {
      return null
    }
  }

  function detectLocale() {
    const forced = readStoredLocale()
    if (forced) return forced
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

  function setLocale(next) {
    const locale = matchLocale(next) || 'en'
    try {
      localStorage.setItem(LOCALE_STORAGE_KEY, locale)
    } catch (_) {
      /* ignore */
    }
    const url = new URL(window.location.href)
    url.searchParams.set('lang', locale)
    window.history.replaceState({}, '', url)
    apply()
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

  function syncLangSwitcher(locale, table, en) {
    const label = (table && (table.privacyLangLabel || (en && en.privacyLangLabel))) || 'Language'
    document.querySelectorAll('[data-lang-switch]').forEach((root) => {
      const group = root.querySelector('.lang-switch-list')
      if (group) group.setAttribute('aria-label', label)
      root.querySelectorAll('[data-lang]').forEach((btn) => {
        const code = btn.getAttribute('data-lang')
        const active = code === locale
        btn.setAttribute('aria-pressed', active ? 'true' : 'false')
        btn.classList.toggle('is-active', active)
      })
    })
  }

  function bindLangSwitcher() {
    document.querySelectorAll('[data-lang-switch]').forEach((root) => {
      if (root.getAttribute('data-lang-bound') === '1') return
      root.setAttribute('data-lang-bound', '1')
      root.addEventListener('click', (event) => {
        const btn = event.target && event.target.closest ? event.target.closest('[data-lang]') : null
        if (!btn || !root.contains(btn)) return
        event.preventDefault()
        setLocale(btn.getAttribute('data-lang'))
      })
    })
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

    const descKey = document.body.getAttribute('data-i18n-description') || 'description'
    const ogKey = document.body.getAttribute('data-i18n-og-description') || 'ogDescription'
    const desc = document.querySelector('meta[name="description"]')
    if (desc) desc.setAttribute('content', table[descKey] || en[descKey] || table.description || en.description)
    const og = document.querySelector('meta[property="og:description"]')
    if (og) og.setAttribute('content', table[ogKey] || en[ogKey] || table.ogDescription || en.ogDescription)

    const titleKey = document.body.getAttribute('data-i18n-title')
    if (titleKey && (table[titleKey] || en[titleKey])) {
      document.title = `${table[titleKey] || en[titleKey]} — PianoSmith`
    }

    bindLangSwitcher()
    syncLangSwitcher(locale, table, en)
  }

  window.PS_HOME_I18N = { t, apply, detectLocale, setLocale, LOCALES }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', apply)
  } else {
    apply()
  }
})()
