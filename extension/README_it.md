# Provare l'estensione di Prosa

[English](README.md)

Prosa per Chrome e Firefox sul computer apre gli articoli in una vista di lettura tranquilla, nella stessa scheda. È un esperimento e non si trova negli store dei browser: la scarichi già pronta e la carichi a mano. Una volta caricata, ecco [come si usa](https://ondata.github.io/prosa/it/estensione.html).

Serve Chrome, oppure Firefox 147 o successivo.

## 1. Scaricala

Tra le [release dell'estensione](https://github.com/ondata/prosa/releases?q=%22Prosa+extension%22), prendi il file più recente per il tuo browser: `prosa-chrome-….zip` o `prosa-firefox-….zip`.

## 2. Caricala

**In Chrome**

1. Estrai lo zip in una cartella da conservare: Chrome legge l'estensione da lì.
2. Apri `chrome://extensions`.
3. Attiva la **Modalità sviluppatore**.
4. Scegli **Carica estensione non pacchettizzata** e seleziona la cartella.
5. Fissa Prosa nella barra degli strumenti e ricarica le schede che avevi già aperto.

**In Firefox**

1. Apri `about:debugging#/runtime/this-firefox`.
2. Scegli **Carica componente aggiuntivo temporaneo** e seleziona lo zip, senza estrarlo.

Firefox la toglie al riavvio: ricaricala allo stesso modo. Se gli articoli non si aprono, controlla in `about:addons`, alla voce Prosa › **Permessi**, che possa accedere a tutti i siti web.

## 3. Controlla che funzioni

Apri un articolo, per esempio su [Wikipedia](https://it.wikipedia.org/wiki/Faro): si apre nella vista di lettura. Con **Esc** torni alla pagina.

## Aggiornala

Non si aggiorna da sola. Scarica il nuovo zip, poi:

- in Chrome svuota la cartella, estrai lì il nuovo zip, premi la freccia circolare su Prosa in `chrome://extensions` e ricarica le schede aperte;
- in Firefox carica il nuovo zip come la prima volta.

## Segnala una pagina che non va

Un articolo che non si apre, o una pagina che non dovrebbe aprirsi: [apri una issue](https://github.com/ondata/prosa/issues/new) con l'indirizzo della pagina, che cosa ti aspettavi, che cosa è successo, il browser e la sua versione. Va bene anche in italiano. Le issue sono pubbliche: per una pagina privata, come la tua posta, descrivila senza indirizzo, testo o schermate.

## Compilala da te

Solo per modificarla, o per provare ciò che non è ancora stato rilasciato. Con [Git](https://git-scm.com/) e [Node.js](https://nodejs.org/) 22.12 o successivo, questi comandi scaricano solo le cartelle necessarie e la compilano (circa 130 MB, quasi tutti di strumenti):

```sh
git clone --depth 1 --filter=blob:none --sparse https://github.com/ondata/prosa.git
cd prosa
git sparse-checkout set extension src scripts patches src-tauri/icons
npm ci
npm run extension
```

Ottieni `extension/dist` per Chrome ed `extension/dist-firefox` per Firefox: carica queste cartelle al posto dello zip, in Firefox selezionando il `manifest.json` che c'è dentro. Per aggiornare, `git pull` e poi di nuovo gli ultimi due comandi.

## Per chi sviluppa

Test automatici, firma per Firefox e dettagli tecnici sono nel [README in inglese](README.md#for-developers).
