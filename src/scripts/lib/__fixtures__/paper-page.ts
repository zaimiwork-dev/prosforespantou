// Page 15 of Μασούτης' leaflet of 10–31/12/2026 as Windows' text reader saw it, many pieces of the
// page in two languages, with all its mistakes («ισκΙνες», «ΤΙΜΗΙΚΙΛΟ»). Made by paper-read.mjs.
import data from './paper-page-15.json';

type Word = [text: string, x0: number, y0: number, x1: number, y1: number];
export const readings = (data as unknown as [way: string, lang: string, words: Word[]][])
  .map(([way, lang, words]) => ({ way, lang, words: words.map(([t, ...b]) => ({ t, b })) }));
/** The words our stores use, as far as this page needs them. */
export const NAMES = [
  'Κλημεντίνες με φύλλο ελληνικές', 'Πατάτες baby για airfryer 750γρ.', 'Κρεμμύδι κόκκινο, λευκό κομμένο πλυμένο 170γρ.', 'Ντομάτες extra ελληνικές',
  'Δενδρολίβανο, θυμάρι ελληνικό 25γρ.', 'Μήλα delicious Πιλαφά Τριπόλεως', 'Πατάτες πλυμένες εισαγωγής', 'Ρόδι καρπός 150γρ.',
  'Κρεμμυδάκι φρέσκο κομμένο πλυμένο 165γρ.', 'Γλυκοπατάτες κόκκινες ελληνικές',
];
