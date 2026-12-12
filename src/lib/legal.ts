/**
 * Terms and privacy notice in three languages. Kept out of lib/dict on purpose: the dictionaries
 * travel to the browser with every page, these two documents are only needed on their own pages.
 * `{seller}` is replaced with settings.texts["legal.seller"] (the owner's company details) when set.
 * These are working drafts: the owner fills in the company details and has them checked before launch.
 */
import type { Locale } from "./i18n";

export type LegalDoc = { title: string; updated: string; intro: string; sections: { h: string; p: string[] }[] };
type Legal = { draft: string; seller: string; terms: LegalDoc; privacy: LegalDoc; meta: { terms: string; privacy: string } };

const pl: Legal = {
  draft: "Wzór dokumentu. Przed startem uzupełnij dane firmy (nazwa, NIP) i daj go do sprawdzenia prawnikowi.",
  seller: "Restauracja Zamkowa, ul. Zamkowa 5, 43-430 Skoczów (pełna nazwa firmy i NIP — do uzupełnienia)",
  meta: { terms: "Regulamin — Zamkowa Skoczów", privacy: "Polityka prywatności — Zamkowa Skoczów" },
  terms: {
    title: "Regulamin",
    updated: "Obowiązuje od 12 grudnia 2026",
    intro: "Krótko i po ludzku: jak działa zamawianie, rezerwowanie stolika, opinie i napiwki na tej stronie.",
    sections: [
      { h: "Kto prowadzi stronę", p: ["Stronę prowadzi {seller}.", "Kontakt: telefonicznie w godzinach otwarcia albo e-mailem — dane znajdziesz w stopce."] },
      {
        h: "Zamówienia online",
        p: [
          "Zamówienie składasz przez formularz na stronie. Umowa zostaje zawarta, gdy restauracja przyjmie zamówienie — zobaczysz to na stronie śledzenia, a jeśli podasz e-mail, dostaniesz potwierdzenie.",
          "Ceny są podane w złotych i zawierają podatek. Do zamówień z dostawą i na wynos doliczamy opakowania, a przy dostawie — opłatę zależną od odległości. Pełną kwotę widzisz przed wysłaniem zamówienia.",
          "Zamówienia przyjmujemy w godzinach podanych na stronie. Dowozimy w strefach pokazanych w formularzu; poza nimi zapraszamy po odbiór osobisty.",
          "Jeśli czegoś zabraknie albo nie damy rady zrealizować zamówienia, zadzwonimy i zaproponujemy zamianę lub zwrot pieniędzy.",
        ],
      },
      { h: "Płatność", p: ["Możesz zapłacić kartą online albo gotówką przy odbiorze. Płatności kartą obsługuje zewnętrzny operator płatności — nie widzimy i nie przechowujemy danych Twojej karty."] },
      {
        h: "Dostawa i odbiór",
        p: [
          "Czas podany przy zamówieniu jest orientacyjny: zależy od ruchu w kuchni i na drodze. Gdy kierowca wyruszy, zobaczysz go na mapie razem z przewidywanym czasem dojazdu.",
          "Podaj numer telefonu, pod którym kierowca Cię złapie. Jeśli nie uda się doręczyć zamówienia z przyczyn leżących po Twojej stronie, możemy obciążyć Cię jego kosztem.",
        ],
      },
      {
        h: "Rezygnacja i reklamacje",
        p: [
          "Z zamówienia możesz zrezygnować, dopóki kuchnia nie zaczęła go przygotowywać — najszybciej telefonicznie. Jedzenie to towar, który szybko się psuje, dlatego po rozpoczęciu przygotowania nie przysługuje ustawowe prawo odstąpienia od umowy zawartej na odległość (art. 38 ustawy o prawach konsumenta).",
          "Coś było nie tak? Zadzwoń albo napisz możliwie szybko, najlepiej tego samego dnia. Na reklamację odpowiadamy najpóźniej w ciągu 14 dni.",
        ],
      },
      {
        h: "Rezerwacja stolika",
        p: [
          "Rezerwacja jest bezpłatna. Wybrany stolik trzymamy przez 15 minut od umówionej godziny; jeśli się spóźnisz, daj nam znać.",
          "Plan sali pokazuje stan na daną chwilę i może się zmienić. Wyjątkowo możemy zaproponować inny stolik tej samej wielkości albo poprosić o chwilę cierpliwości, gdy poprzedni goście jeszcze kończą.",
          "Rezerwację odwołasz linkiem z potwierdzenia albo telefonicznie.",
        ],
      },
      {
        h: "Opinie",
        p: [
          "Opinię może zostawić każdy gość. Nie sprawdzamy, czy autor na pewno u nas jadł, chyba że opinia została wysłana z linku do konkretnego zamówienia.",
          "Każdą opinię czyta właściciel. Opinie z niższą oceną publikujemy po przeczytaniu — tak, żebyśmy mogli najpierw zareagować i odpowiedzieć. Nie publikujemy treści obraźliwych, reklam ani danych osobowych innych osób.",
          "Przycisk „Opinie w Google” jest widoczny dla wszystkich i prowadzi do niezależnego serwisu, na który nie mamy wpływu.",
        ],
      },
      { h: "Napiwki", p: ["Napiwek przez stronę (kod QR lub kartę NFC) jest dobrowolny i trafia do osoby lub zespołu wskazanego na karcie. Wpłaconego napiwku nie zwracamy, chyba że doszło do oczywistej pomyłki — wtedy napisz do nas."] },
      { h: "Zmiany regulaminu", p: ["Regulamin możemy zmienić, gdy zmienią się nasze usługi albo przepisy. Do zamówień i rezerwacji złożonych wcześniej stosujemy wersję z dnia ich złożenia."] },
    ],
  },
  privacy: {
    title: "Polityka prywatności",
    updated: "Obowiązuje od 12 grudnia 2026",
    intro: "Zbieramy tylko to, czego potrzebujemy, żeby dowieźć jedzenie, przygotować stolik i odpowiedzieć na wiadomość.",
    sections: [
      { h: "Kto odpowiada za Twoje dane", p: ["Administratorem danych jest {seller}. W sprawach danych napisz na adres e-mail podany w stopce."] },
      {
        h: "Jakie dane i po co",
        p: [
          "Zamówienie: imię, telefon, adres dostawy, opcjonalnie e-mail i uwagi — żeby przygotować i doręczyć zamówienie oraz wysłać potwierdzenie (wykonanie umowy).",
          "Rezerwacja: imię, telefon, opcjonalnie e-mail i uwagi — żeby przygotować stolik i przypomnieć o wizycie (wykonanie umowy).",
          "Opinia: imię lub pseudonim, treść, opcjonalnie kontakt, jeśli chcesz, żebyśmy się odezwali. Kontaktu nigdy nie publikujemy (nasz uzasadniony interes: poprawa jakości).",
          "Napiwek: kwota i informacja, dla kogo jest przeznaczony. Nie zbieramy przy tym Twoich danych osobowych.",
          "Wiadomości e-mail: treść i adres nadawcy — żeby odpowiedzieć. Przy porządkowaniu skrzynki i przygotowaniu odpowiedzi pomaga nam narzędzie AI; odpowiedź zawsze zatwierdza człowiek.",
          "Dokumenty księgowe przechowujemy tak długo, jak wymagają tego przepisy podatkowe (obowiązek prawny).",
        ],
      },
      { h: "Lokalizacja kierowcy", p: ["Pozycję kierowcy pokazujemy tylko osobie, która ma link do śledzenia swojego zamówienia, i tylko od wyjazdu do doręczenia. Nie śledzimy lokalizacji gości."] },
      {
        h: "Komu przekazujemy dane",
        p: ["Dostawcom, bez których strona nie działa: hostingowi i bazie danych, operatorowi płatności, dostawcy poczty e-mail, komunikatorowi, przez który obsługa dostaje powiadomienia, oraz dostawcy map. Każdy z nich dostaje tylko to, co niezbędne. Danych nie sprzedajemy."],
      },
      { h: "Jak długo", p: ["Zamówienia i rezerwacje przechowujemy do 12 miesięcy, chyba że przepisy wymagają dłużej (np. faktury). Opinie — do czasu ich usunięcia. Wiadomości — do 12 miesięcy od zakończenia sprawy."] },
      {
        h: "Pliki cookie i pamięć przeglądarki",
        p: ["Nie używamy reklamowych plików cookie ani zewnętrznych skryptów śledzących. W pamięci przeglądarki zapisujemy koszyk, wybrany język i — po zalogowaniu obsługi — sesję panelu. Liczymy też odwiedziny stron w formie zbiorczej, bez identyfikowania osób."],
      },
      {
        h: "Twoje prawa",
        p: ["Możesz poprosić o dostęp do swoich danych, ich poprawienie, usunięcie, ograniczenie przetwarzania lub przeniesienie, a także zgłosić sprzeciw. Wystarczy wiadomość e-mail. Przysługuje Ci też skarga do Prezesa Urzędu Ochrony Danych Osobowych."],
      },
    ],
  },
};

const en: Legal = {
  draft: "Template document. Before launch, add the company details (name, tax number) and have it reviewed by a lawyer.",
  seller: "Restauracja Zamkowa, ul. Zamkowa 5, 43-430 Skoczów, Poland (full company name and tax number to be added)",
  meta: { terms: "Terms — Zamkowa Skoczów", privacy: "Privacy — Zamkowa Skoczów" },
  terms: {
    title: "Terms",
    updated: "In force from 12 December 2026",
    intro: "In plain words: how ordering, booking a table, reviews and tips work on this site.",
    sections: [
      { h: "Who runs this site", p: ["The site is run by {seller}.", "Get in touch by phone during opening hours or by e-mail — the details are in the footer."] },
      {
        h: "Online orders",
        p: [
          "You place an order through the form on this site. The contract is concluded once the restaurant accepts the order — you will see it on the tracking page and, if you gave an e-mail address, receive a confirmation.",
          "Prices are in Polish złoty and include tax. For delivery and takeaway we add packaging, and for delivery a fee that depends on distance. You see the full amount before you send the order.",
          "We take orders during the hours shown on the site and deliver within the zones shown in the form; beyond them you are welcome to collect in person.",
          "If something runs out or we cannot fulfil your order, we will call you and offer a swap or a refund.",
        ],
      },
      { h: "Payment", p: ["You can pay by card online or in cash on delivery or collection. Card payments are handled by an external payment provider — we never see or store your card details."] },
      {
        h: "Delivery and collection",
        p: [
          "The time shown with your order is an estimate: it depends on how busy the kitchen and the roads are. Once the driver sets off, you can watch them on the map together with the expected arrival time.",
          "Please give a phone number the driver can reach you on. If the order cannot be delivered for reasons on your side, we may charge you for it.",
        ],
      },
      {
        h: "Cancelling and complaints",
        p: [
          "You can cancel an order until the kitchen has started preparing it — a phone call is quickest. Food spoils quickly, so once preparation has begun the statutory right to withdraw from a distance contract does not apply (Article 38 of the Polish Consumer Rights Act).",
          "Something was not right? Call or write as soon as you can, ideally the same day. We answer complaints within 14 days at the latest.",
        ],
      },
      {
        h: "Table bookings",
        p: [
          "Booking is free. We hold your table for 15 minutes after the agreed time; if you are running late, let us know.",
          "The floor plan shows the room at that moment and may change. Occasionally we may offer another table of the same size or ask for a little patience while earlier guests finish.",
          "You can cancel through the link in your confirmation or by phone.",
        ],
      },
      {
        h: "Reviews",
        p: [
          "Any guest can leave a review. We do not check that the author really ate with us, unless the review was sent from a link to a specific order.",
          "The owner reads every review. Reviews with a lower rating are published after they have been read, so that we can react and reply first. We do not publish abuse, advertising or other people's personal data.",
          "The “Reviews on Google” button is shown to everyone and leads to an independent service we have no control over.",
        ],
      },
      { h: "Tips", p: ["A tip left through this site (QR code or NFC card) is voluntary and goes to the person or team named on the card. Tips are not refunded unless there was an obvious mistake — in that case, write to us."] },
      { h: "Changes", p: ["We may change these terms when our services or the law change. Orders and bookings made earlier are governed by the version in force on the day they were made."] },
    ],
  },
  privacy: {
    title: "Privacy",
    updated: "In force from 12 December 2026",
    intro: "We collect only what we need to bring your food, get your table ready and answer your message.",
    sections: [
      { h: "Who is responsible for your data", p: ["The data controller is {seller}. For anything about your data, write to the e-mail address in the footer."] },
      {
        h: "What we collect and why",
        p: [
          "Orders: name, phone, delivery address, optionally e-mail and notes — to prepare and deliver the order and send a confirmation (performance of a contract).",
          "Bookings: name, phone, optionally e-mail and notes — to prepare the table and remind you of your visit (performance of a contract).",
          "Reviews: a name or nickname, the text, and optionally a contact if you want us to get back to you. We never publish the contact (our legitimate interest: improving quality).",
          "Tips: the amount and who it is for. We do not collect your personal data with a tip.",
          "E-mails: the content and sender's address — to reply. An AI tool helps us sort the inbox and draft answers; a person always approves the reply.",
          "Accounting records are kept for as long as tax law requires (legal obligation).",
        ],
      },
      { h: "Driver location", p: ["The driver's position is shown only to the person holding the tracking link for their order, and only from departure to delivery. We do not track guests' locations."] },
      {
        h: "Who receives data",
        p: ["The providers this site cannot work without: hosting and database, the payment provider, the e-mail provider, the messenger through which staff receive notifications, and the map provider. Each gets only what is necessary. We do not sell data."],
      },
      { h: "How long", p: ["Orders and bookings are kept for up to 12 months unless the law requires longer (invoices, for example). Reviews — until they are removed. Messages — up to 12 months after the matter is closed."] },
      {
        h: "Cookies and browser storage",
        p: ["We use no advertising cookies and no third-party tracking scripts. Your browser stores the basket, the chosen language and — for staff — the panel session. We also count page visits in aggregate, without identifying anyone."],
      },
      {
        h: "Your rights",
        p: ["You can ask for access to your data, for it to be corrected, erased, restricted or transferred, and you can object to its use. An e-mail is enough. You may also lodge a complaint with the Polish data protection authority (Prezes Urzędu Ochrony Danych Osobowych)."],
      },
    ],
  },
};

const it: Legal = {
  draft: "Documento modello. Prima del lancio inserisci i dati dell'azienda (ragione sociale, partita IVA) e fallo verificare da un legale.",
  seller: "Restauracja Zamkowa, ul. Zamkowa 5, 43-430 Skoczów, Polonia (ragione sociale completa e partita IVA da inserire)",
  meta: { terms: "Condizioni — Zamkowa Skoczów", privacy: "Privacy — Zamkowa Skoczów" },
  terms: {
    title: "Condizioni",
    updated: "In vigore dal 12 dicembre 2026",
    intro: "In parole semplici: come funzionano su questo sito ordini, prenotazioni, recensioni e mance.",
    sections: [
      { h: "Chi gestisce il sito", p: ["Il sito è gestito da {seller}.", "Puoi contattarci per telefono negli orari di apertura o via e-mail: i recapiti sono in fondo alla pagina."] },
      {
        h: "Ordini online",
        p: [
          "L'ordine si invia dal modulo sul sito. Il contratto si conclude quando il ristorante accetta l'ordine: lo vedi nella pagina di tracciamento e, se hai indicato un'e-mail, ricevi una conferma.",
          "I prezzi sono in złoty polacchi, tasse incluse. Per consegna e asporto aggiungiamo le confezioni e, per la consegna, un costo che dipende dalla distanza. L'importo totale è visibile prima dell'invio.",
          "Accettiamo ordini negli orari indicati sul sito e consegniamo nelle zone mostrate nel modulo; oltre, ti aspettiamo per il ritiro.",
          "Se manca qualcosa o non riusciamo a evadere l'ordine, ti chiamiamo per proporti una sostituzione o il rimborso.",
        ],
      },
      { h: "Pagamento", p: ["Puoi pagare con carta online oppure in contanti alla consegna o al ritiro. I pagamenti con carta sono gestiti da un operatore esterno: non vediamo né conserviamo i dati della tua carta."] },
      {
        h: "Consegna e ritiro",
        p: [
          "L'orario indicato è una stima: dipende dal lavoro in cucina e dal traffico. Quando il fattorino parte, lo vedi sulla mappa insieme all'orario di arrivo previsto.",
          "Indica un numero di telefono a cui il fattorino possa raggiungerti. Se la consegna non riesce per cause a te imputabili, potremo addebitarti il costo dell'ordine.",
        ],
      },
      {
        h: "Annullamento e reclami",
        p: [
          "Puoi annullare l'ordine finché la cucina non ha iniziato a prepararlo: il modo più rapido è telefonare. Il cibo è un bene deperibile, quindi a preparazione iniziata non si applica il diritto di recesso previsto per i contratti a distanza (art. 38 della legge polacca sui diritti dei consumatori).",
          "Qualcosa non andava? Chiamaci o scrivici il prima possibile, meglio in giornata. Rispondiamo ai reclami entro 14 giorni al massimo.",
        ],
      },
      {
        h: "Prenotazione del tavolo",
        p: [
          "La prenotazione è gratuita. Teniamo il tavolo per 15 minuti dopo l'orario concordato; se sei in ritardo, avvisaci.",
          "La piantina mostra la sala in quel momento e può cambiare. In casi eccezionali possiamo proporti un altro tavolo della stessa grandezza o chiederti un attimo di pazienza mentre gli ospiti precedenti finiscono.",
          "Puoi annullare dal link nella conferma o per telefono.",
        ],
      },
      {
        h: "Recensioni",
        p: [
          "Ogni ospite può lasciare una recensione. Non verifichiamo che l'autore abbia davvero mangiato da noi, a meno che la recensione arrivi dal link di un ordine specifico.",
          "La titolare legge ogni recensione. Quelle con un voto più basso vengono pubblicate dopo la lettura, così possiamo prima intervenire e rispondere. Non pubblichiamo insulti, pubblicità o dati personali di altre persone.",
          "Il pulsante «Recensioni su Google» è visibile a tutti e porta a un servizio indipendente su cui non abbiamo alcun controllo.",
        ],
      },
      { h: "Mance", p: ["La mancia lasciata tramite il sito (codice QR o carta NFC) è volontaria e va alla persona o al gruppo indicato sulla carta. Le mance non vengono rimborsate, salvo errore evidente: in quel caso scrivici."] },
      { h: "Modifiche", p: ["Possiamo modificare queste condizioni quando cambiano i nostri servizi o la legge. Per ordini e prenotazioni già effettuati vale la versione in vigore quel giorno."] },
    ],
  },
  privacy: {
    title: "Privacy",
    updated: "In vigore dal 12 dicembre 2026",
    intro: "Raccogliamo solo ciò che serve per portarti da mangiare, preparare il tavolo e rispondere al tuo messaggio.",
    sections: [
      { h: "Chi è responsabile dei tuoi dati", p: ["Il titolare del trattamento è {seller}. Per qualsiasi questione sui dati scrivi all'indirizzo e-mail in fondo alla pagina."] },
      {
        h: "Quali dati e perché",
        p: [
          "Ordini: nome, telefono, indirizzo di consegna, facoltativamente e-mail e note — per preparare e consegnare l'ordine e inviare la conferma (esecuzione del contratto).",
          "Prenotazioni: nome, telefono, facoltativamente e-mail e note — per preparare il tavolo e ricordarti la visita (esecuzione del contratto).",
          "Recensioni: nome o soprannome, testo e, se vuoi essere ricontattato, un recapito. Il recapito non viene mai pubblicato (nostro legittimo interesse: migliorare la qualità).",
          "Mance: l'importo e a chi è destinata. Con la mancia non raccogliamo i tuoi dati personali.",
          "E-mail: contenuto e indirizzo del mittente — per rispondere. Uno strumento di IA ci aiuta a ordinare la posta e a preparare le risposte; una persona approva sempre la risposta.",
          "I documenti contabili vengono conservati per il tempo richiesto dalle norme fiscali (obbligo di legge).",
        ],
      },
      { h: "Posizione del fattorino", p: ["La posizione del fattorino è visibile solo a chi ha il link di tracciamento del proprio ordine, e solo dalla partenza alla consegna. Non tracciamo la posizione degli ospiti."] },
      {
        h: "A chi comunichiamo i dati",
        p: ["Ai fornitori senza i quali il sito non funziona: hosting e database, operatore di pagamento, fornitore di posta elettronica, il servizio di messaggistica con cui il personale riceve le notifiche e il fornitore delle mappe. Ognuno riceve solo il necessario. Non vendiamo dati."],
      },
      { h: "Per quanto tempo", p: ["Ordini e prenotazioni fino a 12 mesi, salvo obblighi di legge più lunghi (per esempio le fatture). Recensioni: finché non vengono rimosse. Messaggi: fino a 12 mesi dalla chiusura della pratica."] },
      {
        h: "Cookie e memoria del browser",
        p: ["Non usiamo cookie pubblicitari né script di tracciamento di terzi. Nel browser salviamo il carrello, la lingua scelta e — per il personale — la sessione del pannello. Contiamo inoltre le visite in forma aggregata, senza identificare nessuno."],
      },
      {
        h: "I tuoi diritti",
        p: ["Puoi chiedere l'accesso ai tuoi dati, la rettifica, la cancellazione, la limitazione o la portabilità, e opporti al trattamento. Basta un'e-mail. Puoi anche presentare reclamo all'autorità polacca per la protezione dei dati (Prezes Urzędu Ochrony Danych Osobowych)."],
      },
    ],
  },
};

const all: Record<Locale, Legal> = { pl, en, it };
export const legal = (locale: Locale): Legal => all[locale];
