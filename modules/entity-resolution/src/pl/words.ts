// Polish language data for normalisation: legal forms and filler words dropped from business names, street prefixes
// dropped from addresses, and the phone extension marker. Merged with the international lists in `../keys.ts`.

/** Legal forms (spółka z o.o., S.A., s.c., sp.j., sp.k., S.K.A.) and filler words, folded and split into words. */
export const POLISH_NAME_STOP_WORDS = ["sp", "z", "o", "oo", "zoo", "spolka", "sa", "sc", "sj", "sk", "ska", "spk", "jdg", "i", "oraz"] as const;

/** Street prefixes: ul., ulica, al., aleja, aleje, pl., plac, os., osiedle, lok. and m. (flat). */
export const POLISH_ADDRESS_STOP_WORDS = ["ul", "ulica", "al", "aleja", "aleje", "pl", "plac", "os", "osiedle", "lok", "m"] as const;

/** Extension markers written after a phone number: wew. (wewnętrzny). */
export const POLISH_PHONE_EXTENSION_MARKERS = ["wew"] as const;
