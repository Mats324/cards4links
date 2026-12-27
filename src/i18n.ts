import { moment } from "obsidian";

export type Lang = "en" | "it";
export type LanguageSetting = "auto" | Lang;

const en = {
  "command.pasteAndEnhance": "Paste URL and enhance to card link",
  "command.upgradeOldCards": "Add view field to old cardlink cards",
  "command.enhanceSelected": "Enhance selected URL to card link",
  "command.createCarousel": "Create carousel from selected URLs",
  "command.openSettings": "Open plugin settings",

  "notice.welcome":
    "Cards4Links activated! Paste a URL into a note, or select a URL and press Mod+Shift+E.",
  "milestone.1":
    "First card created! 🎉 Enable 'Enhance default paste' in settings to convert URLs automatically on paste.",
  "milestone.3":
    "3 cards created! Select 2+ URLs and press Mod+Shift+C to build a carousel, or turn it into a grid from the ⋯ menu.",
  "milestone.5":
    "5 cards created! 🎉 Thanks for using Cards4Links! https://github.com/Mats324/cards4links",
  "milestone.10":
    "10 cards created! Try a card theme (light/dark) in settings for a different look.",
  "milestone.25":
    "25 cards created! Mark videos and articles as watched or read with the circle on each card.",
  "milestone.50":
    "50 cards created! Try the other views from the ⋯ menu: cover, compact and minimal.",
  "milestone.100":
    "100 cards created! Turn on 'Cache images locally' to keep card images available offline.",
  "notice.selectTwoUrls": "Cards4Links: select 2+ URLs to create a carousel",
  "notice.noOldCards": "Cards4Links: no old cards found",
  "notice.updatedCards": "Cards4Links: updated {count} card(s)",

  "notice.fetchingMetadata": "Cards4Links: fetching metadata...",
  "notice.fetchFailed": "Cards4Links: couldn't fetch link metadata",
  "notice.fetchingMetadataGroup":
    "Cards4Links: fetching metadata for {count} links...",
  "notice.fetchFailedAll": "Cards4Links: couldn't fetch any link metadata",
  "notice.createdCarousel":
    "Cards4Links: created carousel with {count} cards",
  "notice.linksNotFetched":
    "Cards4Links: couldn't fetch {count} link(s), left as plain links",

  "notice.urlCopied": "URL copied to clipboard",
  "notice.cannotEditReading": "Cards4Links: cannot edit in Reading view",
  "notice.errorUpdatingCard": "Cards4Links: error updating card state",

  "error.yamlParse":
    "Failed to parse YAML. Check debug console for details.",
  "error.requiredParams": "Required params [url, title] not found.",
  "error.cardlink": "cardlink error: {message}",

  "label.watched": "Watched",
  "label.read": "Read",

  "aria.turnIntoCarousel": "Add links and turn into a carousel",
  "modal.addLinksTitle": "Add links",
  "modal.links": "Links",
  "modal.linksDesc": "One or more URLs or markdown links. They are added at the end of the carousel.",
  "ui.add": "Add",
  "ui.adding": "Adding...",
  "notice.noLinks": "Cards4Links: no valid link found",
  "notice.linksNotAdded": "Cards4Links: couldn't fetch {count} link(s), not added",
  "command.saveNoteToRaindrop": "Save all cards in this note to Raindrop",
  "command.insertFromRaindrop": "Insert cards from Raindrop",
  "aria.saveToRaindrop": "Save to Raindrop",
  "aria.savedToRaindrop": "Saved to Raindrop",
  "raindrop.saved": "Cards4Links: {count} card(s) saved to Raindrop",
  "raindrop.saving": "Cards4Links: saving {count} card(s) to Raindrop...",
  "raindrop.alreadySaved": "Cards4Links: this card is already in Raindrop",
  "raindrop.nothingToSave": "Cards4Links: no cards left to save in this note",
  "raindrop.noToken": "Cards4Links: set your Raindrop token in the plugin settings",
  "raindrop.collectionsLoaded": "Cards4Links: {count} collection(s) loaded",
  "raindrop.error.auth": "Raindrop rejected the token. Check it in the plugin settings.",
  "raindrop.error.limit": "Too many requests to Raindrop. Wait a minute and try again.",
  "raindrop.error.failed": "Couldn't reach Raindrop. Try again later.",
  "raindrop.searchTitle": "Insert from Raindrop",
  "raindrop.searchPlaceholder": "Search your bookmarks",
  "raindrop.searching": "Searching...",
  "raindrop.noResults": "No bookmarks found",
  "raindrop.loadMore": "Load more",
  "raindrop.insertCard": "Insert card",
  "raindrop.insertCarousel": "Insert carousel ({count})",
  "settings.section.raindrop": "Raindrop",
  "settings.raindropEnabled": "Enable Raindrop",
  "settings.raindropEnabledDesc": "Save cards to your Raindrop.io account and insert bookmarks as cards. Links are sent only when you save them.",
  "settings.raindropToken": "Raindrop token",
  "settings.raindropTokenDesc": "In Raindrop, open Settings > Integrations, create an app and copy its Test token. It is kept in Obsidian's secret storage.",
  "settings.raindropCollection": "Collection for saved cards",
  "settings.raindropCollectionDesc": "Use the button to load your collections.",
  "settings.raindropUnsorted": "Unsorted",
  "settings.raindropLoadCollections": "Load collections",
  "settings.raindropTags": "Tags for saved cards",
  "settings.raindropTagsDesc": "Optional, separated by commas.",
  "command.createCard": "Create card",
  "aria.editCard": "Edit card",
  "aria.moreActions": "More actions",
  "menu.copyUrl": "Copy link",
  "menu.addLinks": "Add links",
  "menu.removeCard": "Remove this card",
  "settings.view.cover": "Cover",
  "settings.view.grid": "Grid",
  "editor.createTitle": "Create card",
  "editor.editTitle": "Edit card",
  "editor.url": "Link",
  "editor.title": "Title",
  "editor.titleDesc": "Leave empty to use the page title.",
  "editor.view": "View",
  "editor.fetch": "Fetch details",
  "editor.fetchDesc": "Read title, description and image from the page",
  "editor.fetching": "Fetching...",
  "editor.create": "Create",
  "editor.invalidUrl": "Cards4Links: enter a valid link",
  "command.clearCache": "Clear image cache",
  "menu.refreshImage": "Refresh image",
  "notice.refreshFailed": "Cards4Links: couldn't download the image",
  "notice.cacheEmpty": "Cards4Links: the image cache is empty",
  "notice.clearFailed": "Cards4Links: couldn't clear the whole cache",
  "cache.clearConfirm": "Move {count} cached image(s) to the trash? Cards will load them from the web again.",
  "cache.clearButton": "Clear cache",
  "editor.thumbnail": "Image position",
  "editor.thumbnailDefault": "As in settings",
  "settings.tips": "Tips",
  "settings.tipsDesc": "Read again the tips you have received so far.",
  "settings.tipsButton": "Show tips",
  "aria.carousel": "Card carousel",
  "aria.carouselRoledescription": "carousel",
  "aria.slideRoledescription": "slide",
  "aria.slideOf": "Slide {current} of {total}",
  "aria.slideNavigation": "Slide navigation",
  "aria.goToSlide": "Go to slide {index}",
  "aria.previousSlide": "Previous slide",
  "aria.nextSlide": "Next slide",
  "aria.markAs": "Mark as {label}",
  "aria.markUnread": "Mark as Unread",


  "modal.imageUrl": "Image URL",
  "modal.description": "Description",
  "ui.save": "Save",
  "ui.cancel": "Cancel",
  "ui.confirm": "Confirm",
  "modal.confirmTitle": "Confirmation",

  "settings.language": "Language",
  "settings.languageDesc":
    "Interface language (auto follows the Obsidian language)",
  "settings.language.auto": "Auto",
  "settings.language.en": "English",
  "settings.language.it": "Italiano",
  "settings.cardsCreated": "Cards created",
  "settings.cardsCreatedDesc":
    "Number of cards generated with Cards4Links since the last reset: {count}",
  "settings.globalCardsCreated":
    "Total cards created since install (never reset): {count}",
  "settings.resetCounter": "Reset counter",
  "settings.resetCounterConfirm":
    "Reset the card counter? This will also restart the milestone notifications.",
  "settings.enhancePaste": "Enhance default paste",
  "settings.enhancePasteDesc":
    "Automatically fetch metadata when pasting a URL with the default paste command",
  "settings.hoverEnhance": "Enhance on hover",
  "settings.hoverEnhanceDesc":
    "Hover over a URL in the editor to show a button that converts it to a card",
  "settings.hoverDuration": "Tooltip lifetime",
  "settings.hoverDurationDesc":
    "Minimum time the hover tooltip stays visible before hiding",
  "settings.hoverDuration.0": "No minimum (hide immediately)",
  "settings.hoverDuration.500": "500 ms",
  "settings.hoverDuration.1000": "1 s",
  "settings.hoverDuration.1500": "1.5 s",
  "settings.hoverDuration.2000": "2 s",
  "settings.hoverDuration.3000": "3 s",
  "settings.hoverDuration.5000": "5 s",
  "hover.convertButton": "Convert to card",
  "settings.thumbnailPosition": "Thumbnail position",
  "settings.thumbnailPositionDesc": "Where to show the thumbnail image in the card",
  "settings.thumbnail.right": "Right",
  "settings.thumbnail.left": "Left",
  "settings.thumbnail.none": "No thumbnail",
  "settings.showInMenu": "Show commands in menu item",
  "settings.showInMenuDesc":
    "Add paste/enhance commands to the right-click context menu",
  "settings.enableWatched": "Enable watched/read checkbox",
  "settings.enableWatchedDesc":
    "Show a checkbox on cards to track watched (video) or read (article) status",
  "settings.defaultView": "Default card view",
  "settings.defaultViewDesc": "Default view style for newly created cards",
  "settings.view.card": "Card",
  "settings.view.compact": "Compact",
  "settings.view.minimal": "Minimal",
  "settings.view.carousel": "Carousel",
  "settings.theme": "Card theme",
  "settings.themeDesc": "Override card colors (default follows Obsidian theme)",
  "settings.theme.default": "Default",
  "settings.theme.light": "Light",
  "settings.theme.dark": "Dark",
  "settings.cacheImages": "Cache images locally",
  "settings.cacheImagesDesc":
    "Download card images to the vault for offline access",
  "settings.cacheStorage": "Cache storage",
  "settings.cacheStorageDesc":
    "Store images in a global vault folder or next to each note",
  "settings.cacheLocation.vault": "Global folder",
  "settings.cacheLocation.note": "Per note",
  "settings.cacheFolder": "Cache folder name",
  "settings.cacheFolderDesc": "Folder path for cached images (vault root)",
  "settings.cacheTtl": "Cache TTL",
  "settings.cacheTtlDesc": "How long before re-downloading a cached image",
  "settings.ttl.7": "7 days",
  "settings.ttl.30": "30 days",
  "settings.ttl.90": "90 days",
  "settings.ttl.180": "180 days",
  "settings.ttl.0": "Never expire",
  "settings.manageCache": "Manage cache",
  "settings.manageCacheDesc": "View cache contents and clean up files",
  "settings.manageCacheButton": "Manage cache…",

  "settings.section.integration": "Paste & Integration",
  "settings.section.style": "Card Style",
  "settings.section.cache": "Image Cache",
  "settings.section.plugin": "Plugin",

  "cache.title": "Cache Cleanup",
  "cache.scanning": "Scanning cache…",
  "cache.summary": "{count} files — {size}",
  "cache.summaryExpired": " — {count} expired",
  "cache.selectAll": "Select all",
  "cache.selectExpired": "Select expired",
  "cache.selectOrphans": "Select orphans",
  "cache.deselectAll": "Deselect all",
  "cache.headerFile": "File",
  "cache.headerSize": "Size",
  "cache.headerAge": "Age",
  "cache.orphan": "orphan",
  "cache.expired": "expired",
  "cache.ok": "ok",
  "cache.deleteSelected": "Delete selected",
  "notice.noFilesSelected": "No files selected",
  "notice.deletedFiles": "Deleted {count} file(s)",
  "cache.age.today": "today",
  "cache.age.oneDay": "1 day",
  "cache.age.days": "{days} days",
  "cache.age.oneMonth": "1 month",
  "cache.age.months": "{months} months",
};

export type Translations = Record<keyof typeof en, string>;
export type TKey = keyof typeof en;

const it: Translations = {
  "command.pasteAndEnhance": "Incolla URL e converti in card link",
  "command.upgradeOldCards": "Aggiungi campo view alle card cardlink datate",
  "command.enhanceSelected": "Converti l'URL selezionato in card link",
  "command.createCarousel": "Crea carosello dagli URL selezionati",
  "command.openSettings": "Apri le impostazioni del plugin",

  "notice.welcome":
    "Cards4Links attivato! Incolla un URL in una nota, oppure seleziona un URL e premi Mod+Shift+E.",
  "milestone.1":
    "Prima card creata! 🎉 Attiva 'Migliora incolla predefinito' nelle impostazioni per convertire automaticamente gli URL in card all'incolla.",
  "milestone.3":
    "3 card create! Seleziona 2+ URL e premi Mod+Shift+C per creare un carosello, o trasformalo in griglia dal menu ⋯.",
  "milestone.5":
    "5 card create! 🎉 Grazie per usare Cards4Links! https://github.com/Mats324/cards4links",
  "milestone.10":
    "10 card create! Prova un tema card (chiaro/scuro) nelle impostazioni per un aspetto diverso.",
  "milestone.25":
    "25 card create! Segna video e articoli come visti o letti con il cerchio su ogni card.",
  "milestone.50":
    "50 card create! Prova le altre viste dal menu ⋯: copertina, compatta e minimale.",
  "milestone.100":
    "100 card create! Attiva 'Salva immagini localmente' per mantenere le immagini delle card disponibili offline.",
  "notice.selectTwoUrls": "Cards4Links: seleziona 2+ URL per creare un carosello",
  "notice.noOldCards": "Cards4Links: nessuna card datata trovata",
  "notice.updatedCards": "Cards4Links: aggiornate {count} card",

  "notice.fetchingMetadata": "Cards4Links: recupero metadati...",
  "notice.fetchFailed": "Cards4Links: impossibile recuperare i metadati del link",
  "notice.fetchingMetadataGroup":
    "Cards4Links: recupero metadati per {count} link...",
  "notice.fetchFailedAll":
    "Cards4Links: impossibile recuperare i metadati di alcun link",
  "notice.createdCarousel":
    "Cards4Links: carosello creato con {count} card",
  "notice.linksNotFetched":
    "Cards4Links: impossibile recuperare {count} link, lasciati come link semplici",

  "notice.urlCopied": "URL copiato negli appunti",
  "notice.cannotEditReading": "Cards4Links: impossibile modificare in Visualizzazione Lettura",
  "notice.errorUpdatingCard": "Cards4Links: errore durante l'aggiornamento della card",

  "error.yamlParse":
    "Impossibile analizzare lo YAML. Controlla la console di debug per i dettagli.",
  "error.requiredParams": "Parametri obbligatori [url, title] non trovati.",
  "error.cardlink": "errore cardlink: {message}",

  "label.watched": "Visto",
  "label.read": "Letto",

  "aria.turnIntoCarousel": "Aggiungi link e trasforma in carosello",
  "modal.addLinksTitle": "Aggiungi link",
  "modal.links": "Link",
  "modal.linksDesc": "Uno o più URL o link markdown. Vengono aggiunti in fondo al carosello.",
  "ui.add": "Aggiungi",
  "ui.adding": "Aggiunta in corso...",
  "notice.noLinks": "Cards4Links: nessun link valido trovato",
  "notice.linksNotAdded": "Cards4Links: impossibile recuperare {count} link, non aggiunti",
  "command.saveNoteToRaindrop": "Salva in Raindrop tutte le card della nota",
  "command.insertFromRaindrop": "Inserisci card da Raindrop",
  "aria.saveToRaindrop": "Salva in Raindrop",
  "aria.savedToRaindrop": "Salvata in Raindrop",
  "raindrop.saved": "Cards4Links: {count} card salvate in Raindrop",
  "raindrop.saving": "Cards4Links: salvataggio di {count} card in Raindrop...",
  "raindrop.alreadySaved": "Cards4Links: questa card è già in Raindrop",
  "raindrop.nothingToSave": "Cards4Links: nessuna card da salvare in questa nota",
  "raindrop.noToken": "Cards4Links: imposta il token Raindrop nelle impostazioni del plugin",
  "raindrop.collectionsLoaded": "Cards4Links: {count} raccolte caricate",
  "raindrop.error.auth": "Raindrop ha rifiutato il token. Controllalo nelle impostazioni del plugin.",
  "raindrop.error.limit": "Troppe richieste a Raindrop. Aspetta un minuto e riprova.",
  "raindrop.error.failed": "Impossibile contattare Raindrop. Riprova più tardi.",
  "raindrop.searchTitle": "Inserisci da Raindrop",
  "raindrop.searchPlaceholder": "Cerca tra i tuoi segnalibri",
  "raindrop.searching": "Ricerca in corso...",
  "raindrop.noResults": "Nessun segnalibro trovato",
  "raindrop.loadMore": "Carica altri",
  "raindrop.insertCard": "Inserisci card",
  "raindrop.insertCarousel": "Inserisci carosello ({count})",
  "settings.section.raindrop": "Raindrop",
  "settings.raindropEnabled": "Attiva Raindrop",
  "settings.raindropEnabledDesc": "Salva le card nel tuo account Raindrop.io e inserisci i segnalibri come card. I link vengono inviati solo quando li salvi.",
  "settings.raindropToken": "Token Raindrop",
  "settings.raindropTokenDesc": "In Raindrop apri Impostazioni > Integrazioni, crea un'app e copia il suo Test token. Resta nell'archivio segreti di Obsidian.",
  "settings.raindropCollection": "Raccolta per le card salvate",
  "settings.raindropCollectionDesc": "Usa il pulsante per caricare le tue raccolte.",
  "settings.raindropUnsorted": "Non classificati",
  "settings.raindropLoadCollections": "Carica raccolte",
  "settings.raindropTags": "Tag per le card salvate",
  "settings.raindropTagsDesc": "Facoltativi, separati da virgole.",
  "command.createCard": "Crea card",
  "aria.editCard": "Modifica card",
  "aria.moreActions": "Altre azioni",
  "menu.copyUrl": "Copia link",
  "menu.addLinks": "Aggiungi link",
  "menu.removeCard": "Rimuovi questa card",
  "settings.view.cover": "Copertina",
  "settings.view.grid": "Griglia",
  "editor.createTitle": "Crea card",
  "editor.editTitle": "Modifica card",
  "editor.url": "Link",
  "editor.title": "Titolo",
  "editor.titleDesc": "Lascialo vuoto per usare il titolo della pagina.",
  "editor.view": "Vista",
  "editor.fetch": "Recupera dati",
  "editor.fetchDesc": "Legge titolo, descrizione e immagine dalla pagina",
  "editor.fetching": "Recupero...",
  "editor.create": "Crea",
  "editor.invalidUrl": "Cards4Links: inserisci un link valido",
  "command.clearCache": "Svuota la cache delle immagini",
  "menu.refreshImage": "Aggiorna immagine",
  "notice.refreshFailed": "Cards4Links: impossibile scaricare l'immagine",
  "notice.cacheEmpty": "Cards4Links: la cache delle immagini è vuota",
  "notice.clearFailed": "Cards4Links: impossibile svuotare tutta la cache",
  "cache.clearConfirm": "Spostare nel cestino {count} immagini della cache? Le card le caricheranno di nuovo dal web.",
  "cache.clearButton": "Svuota cache",
  "editor.thumbnail": "Posizione immagine",
  "editor.thumbnailDefault": "Come nelle impostazioni",
  "settings.tips": "Suggerimenti",
  "settings.tipsDesc": "Rileggi i suggerimenti ricevuti finora.",
  "settings.tipsButton": "Mostra suggerimenti",
  "aria.carousel": "Carosello di card",
  "aria.carouselRoledescription": "carosello",
  "aria.slideRoledescription": "slide",
  "aria.slideOf": "Slide {current} di {total}",
  "aria.slideNavigation": "Navigazione slide",
  "aria.goToSlide": "Vai alla slide {index}",
  "aria.previousSlide": "Slide precedente",
  "aria.nextSlide": "Slide successiva",
  "aria.markAs": "Segna come {label}",
  "aria.markUnread": "Segna come Non Letto",


  "modal.imageUrl": "URL immagine",
  "modal.description": "Descrizione",
  "ui.save": "Salva",
  "ui.cancel": "Annulla",
  "ui.confirm": "Conferma",
  "modal.confirmTitle": "Conferma",

  "settings.language": "Lingua",
  "settings.languageDesc":
    "Lingua dell'interfaccia (auto segue la lingua di Obsidian)",
  "settings.language.auto": "Auto",
  "settings.language.en": "English",
  "settings.language.it": "Italiano",
  "settings.cardsCreated": "Card create",
  "settings.cardsCreatedDesc":
    "Numero di card generate con Cards4Links dall'ultimo reset: {count}",
  "settings.globalCardsCreated":
    "Card totali create dall'installazione (mai azzerate): {count}",
  "settings.resetCounter": "Azzera contatore",
  "settings.resetCounterConfirm":
    "Azzera il contatore delle card? Verranno riattivate anche le notifiche dei traguardi.",
  "settings.enhancePaste": "Migliora incolla predefinito",
  "settings.enhancePasteDesc":
    "Recupera automaticamente i metadati quando incolli un URL con il comando di incolla predefinito",
  "settings.hoverEnhance": "Migliora al passaggio del mouse",
  "settings.hoverEnhanceDesc":
    "Passa il mouse su un URL nell'editor per mostrare un pulsante che lo converte in card",
  "settings.hoverDuration": "Durata tooltip",
  "settings.hoverDurationDesc":
    "Tempo minimo in cui il tooltip di hover resta visibile prima di scomparire",
  "settings.hoverDuration.0": "Nessun minimo (chiudi subito)",
  "settings.hoverDuration.500": "500 ms",
  "settings.hoverDuration.1000": "1 s",
  "settings.hoverDuration.1500": "1,5 s",
  "settings.hoverDuration.2000": "2 s",
  "settings.hoverDuration.3000": "3 s",
  "settings.hoverDuration.5000": "5 s",
  "hover.convertButton": "Converti in card",
  "settings.thumbnailPosition": "Posizione anteprima",
  "settings.thumbnailPositionDesc": "Dove mostrare l'immagine di anteprima nella card",
  "settings.thumbnail.right": "Destra",
  "settings.thumbnail.left": "Sinistra",
  "settings.thumbnail.none": "Nessuna anteprima",
  "settings.showInMenu": "Mostra comandi nel menu contestuale",
  "settings.showInMenuDesc":
    "Aggiungi i comandi incolla/converti al menu contestuale del tasto destro",
  "settings.enableWatched": "Attiva checkbox visto/letto",
  "settings.enableWatchedDesc":
    "Mostra una checkbox sulle card per monitorare lo stato visto (video) o letto (articolo)",
  "settings.defaultView": "Vista predefinita della card",
  "settings.defaultViewDesc": "Stile di vista predefinito per le nuove card",
  "settings.view.card": "Card",
  "settings.view.compact": "Compatta",
  "settings.view.minimal": "Minimale",
  "settings.view.carousel": "Carosello",
  "settings.theme": "Tema card",
  "settings.themeDesc": "Sovrascrivi i colori delle card (predefinito segue il tema di Obsidian)",
  "settings.theme.default": "Predefinito",
  "settings.theme.light": "Chiaro",
  "settings.theme.dark": "Scuro",
  "settings.cacheImages": "Salva immagini localmente",
  "settings.cacheImagesDesc":
    "Scarica le immagini delle card nel vault per l'accesso offline",
  "settings.cacheStorage": "Archiviazione cache",
  "settings.cacheStorageDesc":
    "Salva le immagini in una cartella globale del vault o accanto a ogni nota",
  "settings.cacheLocation.vault": "Cartella globale",
  "settings.cacheLocation.note": "Per nota",
  "settings.cacheFolder": "Nome cartella cache",
  "settings.cacheFolderDesc": "Percorso cartella per le immagini in cache (root del vault)",
  "settings.cacheTtl": "TTL cache",
  "settings.cacheTtlDesc": "Dopo quanto tempo riscaricare un'immagine in cache",
  "settings.ttl.7": "7 giorni",
  "settings.ttl.30": "30 giorni",
  "settings.ttl.90": "90 giorni",
  "settings.ttl.180": "180 giorni",
  "settings.ttl.0": "Mai",
  "settings.manageCache": "Gestisci cache",
  "settings.manageCacheDesc": "Visualizza il contenuto della cache e ripulisci i file",
  "settings.manageCacheButton": "Gestisci cache…",

  "settings.section.integration": "Incolla e Integrazione",
  "settings.section.style": "Stile Card",
  "settings.section.cache": "Cache Immagini",
  "settings.section.plugin": "Plugin",

  "cache.title": "Pulizia cache",
  "cache.scanning": "Analisi cache in corso…",
  "cache.summary": "{count} file — {size}",
  "cache.summaryExpired": " — {count} scaduti",
  "cache.selectAll": "Seleziona tutto",
  "cache.selectExpired": "Seleziona scaduti",
  "cache.selectOrphans": "Seleziona orfani",
  "cache.deselectAll": "Deseleziona tutto",
  "cache.headerFile": "File",
  "cache.headerSize": "Dimensione",
  "cache.headerAge": "Età",
  "cache.orphan": "orfano",
  "cache.expired": "scaduto",
  "cache.ok": "ok",
  "cache.deleteSelected": "Elimina selezionati",
  "notice.noFilesSelected": "Nessun file selezionato",
  "notice.deletedFiles": "Eliminati {count} file",
  "cache.age.today": "oggi",
  "cache.age.oneDay": "1 giorno",
  "cache.age.days": "{days} giorni",
  "cache.age.oneMonth": "1 mese",
  "cache.age.months": "{months} mesi",
};

const dictionaries: Record<Lang, Translations> = { en, it };

let currentLang: Lang = "en";

export function setLanguage(lang: Lang): void {
  currentLang = lang;
}

export function detectLang(): Lang {
  let locale = "";
  try {
    locale = moment.locale();
  } catch {
    locale = navigator?.language ?? "";
  }
  if (!locale) locale = navigator?.language ?? "";
  return locale.toLowerCase().startsWith("it") ? "it" : "en";
}

export function resolveLang(setting: LanguageSetting): Lang {
  if (setting === "en" || setting === "it") return setting;
  return detectLang();
}

export function t(key: TKey, vars?: Record<string, string | number>): string {
  let str = dictionaries[currentLang][key];
  if (vars) {
    for (const [name, value] of Object.entries(vars)) {
      str = str.split(`{${name}}`).join(String(value));
    }
  }
  return str;
}