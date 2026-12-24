# Prosa

*Il web, da leggere.*

Ogni pagina si apre con il solo testo. Un browser per Android.

Libera e open source · Nessun account · Nessun tracciamento

[Scarica da Google Play](https://play.google.com/store/apps/details?id=io.github.aborruso.prosa) · [Altri modi per installarla](install.html)

Android 10 o successivo · su Google Play e GitHub, presto su F-Droid

## La differenza

Lo stesso articolo di un giornale, aperto dallo stesso link. In un browser normale tutta la prima schermata è logo, menu, video consigliati e pulsanti: dell'articolo, ancora nemmeno una riga. In Prosa il testo comincia subito.

## La pagina originale, a un tocco

Prosa non ti toglie mai la pagina. Un tocco sull'icona del libro mostra il sito così com'è fatto; un altro riporta il testo. Dal menu puoi anche condividere il link o tutto il testo, oppure aprire la pagina in un altro browser. Un sito che leggi spesso può aprirsi sempre come testo, o sempre come pagina originale.

[Nella guida: modalità lettura e pagina originale →](guida.html#lettura-e-originale)

## Aspetto della lettura

Scegli la dimensione, il carattere e il tema. Literata è fatto per leggere sullo schermo; Atkinson Hyperlegible è pensato per chi vede poco. Il tema segue il telefono, oppure resta chiaro o scuro. E, se le vuoi, le immagini dell'articolo: un tasto accanto al libro le mostra o le nasconde.

[Nella guida: aspetto della lettura →](guida.html#aspetto) · [Perché questi caratteri e questa impaginazione →](leggibilita.html)

## Cartoline

Seleziona una frase e trasformala in un'immagine, con il titolo e il sito sotto: quadrata, 4:5 per un post o verticale per una storia. Salvala, mandala in una chat o condividila sui social. Come si fa: tieni il dito sulla frase per selezionarla e, nel menu che compare, tocca **Cartolina**, accanto a Copia e Condividi.

[Nella guida: come si fa una cartolina →](guida.html#cartoline)

## Perché

Se hai aperto un link per leggerlo, il browser dovrebbe mostrarti qualcosa da leggere. Per questo Prosa dà il meglio come **browser predefinito**: i link che tocchi in una chat, in una mail o in un'altra app si aprono come testo.

Tiene anche una cronologia sul telefono, con la ricerca, che cancella da sola le voci più vecchie di 90 giorni. Un testo che selezioni puoi cercarlo con DuckDuckGo senza uscire da Prosa. Un articolo puoi anche [ascoltarlo](guida.html#alta-voce), letto dalla voce del telefono, pure a schermo spento. E Prosa legge solo quello che un sito mostra già a tutti: non aggira mai un paywall o un login.

[Perché ho fatto Prosa →](perche.html)

## Come è fatta

Prosa è un'app Android costruita con Tauri. La pagina che apri si carica in una normale vista web di Android; Readability, la stessa libreria della vista lettura di Firefox, ci trova l'articolo, e una seconda vista mostra soltanto quello, in Literata o Atkinson Hyperlegible. Cronologia, impostazioni e cartoline sono codice Android nativo. Tracker e pubblicità sono bloccati con adblock-rust, di Brave, e gli elenchi di EasyList e uBlock Origin.

Il suo [codice sorgente](https://github.com/ondata/prosa) è libero e aperto, con licenza MIT. I componenti sono descritti nella sezione [How it is built](https://github.com/ondata/prosa#how-it-is-built) del README (in inglese).

## Privacy

Nessun account, nessuna pubblicità, nessuna statistica d'uso, nessun server proprio: chi sviluppa Prosa non riceve dati da chi la usa. Su ogni pagina che apri i tracker sono bloccati, e la pubblicità anche, a meno che tu non la consenta per un sito che vuoi sostenere. Cronologia e impostazioni restano sul tuo telefono. I dettagli sono nelle [note sulla privacy](privacy.html).

## Cosa non fa

- Alcune pagine non sono articoli, come una mappa, aggiungono il testo in ritardo o richiedono un accesso: lì Prosa mostra la pagina originale.
- Non aggira mai un paywall.
- Per ora è solo per Android.

[Nella guida: quando una pagina non si apre in lettura →](guida.html#niente-lettura)

## Scarica

Prosa è su [Google Play](https://play.google.com/store/apps/details?id=io.github.aborruso.prosa): è il modo più semplice per installarla, e le nuove versioni arrivano da sole. Funziona su Android 10 o successivo.

Se preferisci, puoi installarla a mano da [GitHub](https://github.com/ondata/prosa/releases/latest), il sito dove si trova il suo codice. Bastano pochi passaggi, e le nuove versioni escono prima lì: su Google Play arrivano qualche giorno dopo, finita la revisione di Google, e non tutte. Stiamo anche lavorando per pubblicarla su F-Droid, il catalogo di app libere per Android.

Per ricevere in automatico le versioni di GitHub puoi usare [Obtainium](https://obtainium.imranr.dev), un'app libera e open source che controlla le versioni di Prosa su GitHub e la aggiorna.

[Scarica da Google Play](https://play.google.com/store/apps/details?id=io.github.aborruso.prosa) · [Come si installa da GitHub, passo per passo](install.html)

---

[Codice sorgente](https://github.com/ondata/prosa) su GitHub, con licenza MIT. Come si usa ogni funzione, passo per passo: la [guida a Prosa](guida.html). Un'idea di [Andrea Borruso](mailto:aborruso+prosa@gmail.com). [English](../)
