/**
 * Texts of the mascot: Baszta, a small brick tower of the restaurant's castle (components/mascot/).
 * It never says anything gendered about itself or about the guest ("Zapomniało się czegoś?").
 * `{what}` is the label of the field it points at, as the form shows it; in the middle of a sentence
 * it is written with a small first letter. Keep the three languages in the same shape.
 */
const pl = {
  name: "Baszta, maskotka Zamkowej",
  /** a field was left empty or is wrong */
  forgot: ["Zapomniało się czegoś? Zerknij na: {what}.", "Najlepszym się zdarza. Brakuje: {what}.", "Psst… jeszcze {what}.", "Hej, bez tego ani rusz: {what}.", "Prawie gotowe! Jeszcze tylko: {what}."],
  /** the field's label is a question ("Na kogo stolik?", "Co poszło nie tak?") */
  ask: ["{what} Bez tego ani rusz.", "Psst… {what} Wpisz to tutaj.", "Hej, {what} Czekam na odpowiedź."],
  /** the same, while it is still sulking after being teased */
  sulky: ["Nadal się gniewam. Ale zerknij: {what}.", "Nie odzywam się… no dobra: {what}.", "Hmpf. {what}.", "Mówię tylko raz: {what}."],
  /** the first time after the sulk has passed */
  makeUp: "Już się nie gniewam. Zerknij tu: {what}.",
  /** tapped */
  hit: ["Ała!", "Hej!", "Auć, cegła mi odpadła.", "To łaskocze!", "Ej, to boli.", "Spokojnie, stoję tu od lat.", "Tylko nie w blanki!"],
  /** picked up and carried */
  drag: ["Wooo!", "Gdzie mnie niesiesz?", "Postaw mnie!", "Mam lęk wysokości. Ja, wieża."],
  /** teased once too often: it turns its back and walks off */
  offended: ["Dobra. Obrażam się.", "Nie to nie. Idę sobie.", "Wieże też mają uczucia."],
  /** touched while sulking */
  noTouch: "Nie dotykaj. Gniewam się.",
  /** leaving by itself */
  bye: ["Dasz radę!", "Trzymam kciuki.", "Wracam na mury."],
  /** the sign it holds up at the end of every page */
  signs: ["Smacznego!", "Do zobaczenia!", "Pizza czeka", "Wpadnij na pizzę"],
  toTop: "Na górę",
};

const en: typeof pl = {
  name: "Baszta, Zamkowa's little tower",
  forgot: ["Forgot something? Have a look at: {what}.", "Happens to the best of us. Missing: {what}.", "Psst… {what}, please.", "Hey, can't go on without this: {what}.", "Almost there! Just the {what}."],
  ask: ["{what} Can't go on without it.", "Psst… {what} Type it right here.", "Hey, {what} I'm all ears."],
  sulky: ["Still sulking. But look: {what}.", "Not talking to you… fine: {what}.", "Hmph. {what}.", "I'll say it once: {what}."],
  makeUp: "I'm over it. Look here: {what}.",
  hit: ["Ouch!", "Hey!", "Ow, I lost a brick.", "That tickles!", "Hey, that hurts.", "Easy, I've stood here for years.", "Not the battlements!"],
  drag: ["Wheee!", "Where are you taking me?", "Put me down!", "I'm scared of heights. Me, a tower."],
  offended: ["Fine. I'm offended.", "Right, I'm off.", "Towers have feelings too."],
  noTouch: "Don't touch. I'm sulking.",
  bye: ["You've got this!", "Fingers crossed.", "Back to the walls."],
  signs: ["Enjoy your meal!", "See you soon!", "Pizza's waiting", "Drop in for pizza"],
  toTop: "Back to top",
};

const it: typeof pl = {
  name: "Baszta, la torretta di Zamkowa",
  forgot: ["Dimenticato qualcosa? Guarda qui: {what}.", "Capita anche ai migliori. Manca: {what}.", "Psst… qui manca qualcosa: {what}.", "Ehi, senza questo non si va avanti: {what}.", "Quasi fatto! Manca solo: {what}."],
  ask: ["{what} Senza questo non si va avanti.", "Psst… {what} Scrivilo qui.", "Ehi, {what} Sono tutt'orecchi."],
  sulky: ["Ce l'ho ancora con te. Ma guarda: {what}.", "Non ti parlo… va bene: {what}.", "Uffa. {what}.", "Lo dico una volta sola: {what}."],
  makeUp: "Mi è passata. Guarda qui: {what}.",
  hit: ["Ahia!", "Ehi!", "Ahi, mi è caduto un mattone.", "Fa il solletico!", "Ehi, fa male.", "Piano, sto qui da anni.", "Non sui merli!"],
  drag: ["Uiii!", "Dove mi porti?", "Mettimi giù!", "Soffro di vertigini. Io, una torre."],
  offended: ["Va bene. Mi offendo.", "E va bene, me ne vado.", "Anche le torri hanno un cuore."],
  noTouch: "Non toccarmi. Ce l'ho con te.",
  bye: ["Ce la fai!", "Incrocio le dita.", "Torno sulle mura."],
  signs: ["Buon appetito!", "A presto!", "La pizza ti aspetta", "Passa per una pizza"],
  toTop: "Torna su",
};

export const mascot = { pl, en, it };
