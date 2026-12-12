/**
 * Texts of the hour | minute boxes (components/ui/time-boxes.tsx), shared by the booking page and
 * the ordering page. Keep the three languages in the same shape (en and it are typed by pl).
 */
const pl = {
  hour: "Godzina",
  minute: "Minuty",
  hourUp: "Wcześniejsza godzina",
  hourDown: "Późniejsza godzina",
  minuteUp: "Poprzednie minuty",
  minuteDown: "Następne minuty",
  /** read out after a value that cannot be chosen: "19 — niedostępne" */
  off: "niedostępne",
  none: "Godzina {time} nie jest już dostępna",
  nearest: "Najbliżej: {time}",
};

const en: typeof pl = {
  hour: "Hour",
  minute: "Minutes",
  hourUp: "Earlier hour",
  hourDown: "Later hour",
  minuteUp: "Previous minutes",
  minuteDown: "Next minutes",
  off: "not available",
  none: "{time} is no longer available",
  nearest: "Closest: {time}",
};

const it: typeof pl = {
  hour: "Ora",
  minute: "Minuti",
  hourUp: "Ora precedente",
  hourDown: "Ora successiva",
  minuteUp: "Minuti precedenti",
  minuteDown: "Minuti successivi",
  off: "non disponibile",
  none: "L'orario delle {time} non è più disponibile",
  nearest: "Il più vicino: {time}",
};

export const time = { pl, en, it };
