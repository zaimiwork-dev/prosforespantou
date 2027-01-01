// Foreign brands as Greeks write them: «κολγκέιτ», «αζάξ», «ζιλέτ», «νταβ» (persona test r11,
// Δέσποινα, 2027-01-01). Spelling letter by letter works for «πάμπερς» and «νεσκουίκ»; an English
// or French name is written the way it is HEARD, and no rule gets from «κολγκέιτ» to Colgate. Of
// 255 spellings of 150 brands that our stores sell, half found nothing: Colgate, Ajax, Gillette,
// Glade, Always and Airwick among them. So it is a list, read by a person.
//
// The word as typed is searched too, so a real Greek word loses nothing («ντακ» also finds ντάκο).
// Compared by sound (lib/search-query greekSoundKey), so «κολγκέητ» needs no line of its own.
// Pure and strip-safe. In the search's spelling: small letters, no accents, «σ» for «ς».
import { greekSoundKey } from './search-query.ts';

const BRANDS: Record<string, string> = {
  // Σπίτι
  ajax: 'αζαξ αιαξ ειτζαξ', airwick: 'εργουικ εαργουικ αιργουικ ερουικ', ariel: 'αριελ', baygon: 'μπαιγκον', bref: 'μπρεφ', cajoline: 'καζολιν καζολινε', calgon: 'καλγκον',
  cif: 'σιφ', dettol: 'ντετολ', dixan: 'ντιξαν', domestos: 'ντομεστοσ', duck: 'ντακ', duracell: 'ντουρασελ', energizer: 'ενερτζαιζερ ενεργκαιζερ', essex: 'εσεξ', fairy: 'φερι φεαρι',
  finish: 'φινισ', glade: 'γκλειντ γκλεντ γλειντ γκλαιντ', harpic: 'χαρπικ', kleenex: 'κλινεξ', lenor: 'λενορ', omo: 'ομο', persil: 'περσιλ', raid: 'ρειντ ραιντ', rispet: 'ρισπετ', sanitas: 'σανιτασ',
  skip: 'σκιπ', softex: 'σοφτεξ', somat: 'σοματ', soupline: 'σουπλιν σουπλινε', spontex: 'σποντεξ', swiffer: 'σουιφερ', tide: 'ταιντ', ultrex: 'ουλτρεξ', vanish: 'βανισ', vileda: 'βιλεντα', wettex: 'βετεξ γουετεξ', zewa: 'ζεβα ζεουα',
  // Περιποίηση
  always: 'ολγουεισ ολουεισ ολγουειζ αλγουεισ', aquafresh: 'ακουαφρεσ', axe: 'αξε', carroten: 'καροτεν', colgate: 'κολγκειτ κολγκεητ κολγκετ κολγκεντ κολγκατε', dove: 'νταβ ντοβ ντοουβ', durex: 'ντουρεξ', elvive: 'ελβιβ',
  everyday: 'εβριντει εβερντει εβριντεη', garnier: 'γκαρνιε γκαρνιερ', gillette: 'ζιλετ τζιλετ', head: 'χεντ', shoulders: 'σολντερσ', johnson: 'τζονσον', koleston: 'κολεστον', listerine: 'λιστεριν λιστερινη', maybelline: 'μειμπελιν μειμπελινε',
  nivea: 'νιβεα', noxzema: 'νοξζεμα νοξεμα', palmolive: 'παλμολιβ παλμολιβε', pantene: 'παντεν παντενε', parodontax: 'παροντονταξ', schwarzkopf: 'σβαρτσκοπφ σβαρτσκοφ', sensodyne: 'σενσονταιν σενσοντιν σενσοντινε', syoss: 'σιοσ', tena: 'τενα',
  vaseline: 'βαζελιν βαζελινη', veet: 'βιτ', wella: 'βελα γουελα', wilkinson: 'γουιλκινσον ουιλκινσον', oral: 'οραλ', spice: 'σπαισ', old: 'ολντ', petit: 'πετιτ πτι', marseillais: 'μαρσεγιε μαρσεγιαι μαρσειγ',
  // Μωρό
  babylino: 'μπειμπιλινο μπεμπιλινο μπαμπιλινο', huggies: 'χαγκισ', libero: 'λιμπερο', pampers: 'παμπερσ', almiron: 'αλμιρον', aptamil: 'απταμιλ', hipp: 'χιπ',
  // Καφές, ροφήματα, ποτά
  amstel: 'αμστελ', absolut: 'αμπσολουτ', aperol: 'απερολ', bacardi: 'μπακαρντι', campari: 'καμπαρι', carlsberg: 'καρλσμπεργκ', corona: 'κορονα', fanta: 'φαντα', guinness: 'γκινεσ', heineken: 'χαινεκεν αινεκεν χαινικεν',
  illy: 'ιλι', jacobs: 'τζεικομπσ τζεκομπσ γιακομπσ τζακομπσ', jameson: 'τζειμεσον τζεμεσον', johnnie: 'τζονι', walker: 'γουοκερ ουοκερ γουολκερ', jack: 'τζακ', daniel: 'ντανιελσ ντανιελ', kaiser: 'καιζερ', lavazza: 'λαβατζα λαβατσα λαβαζα', lipton: 'λιπτον',
  martini: 'μαρτινι', monster: 'μονστερ', nescafe: 'νεσκαφε', nespresso: 'νεσπρεσο', pepsi: 'πεπσι', schweppes: 'σουεπσ σβεπσ σουεπεσ σβεπεσ', smirnoff: 'σμιρνοφ', sprite: 'σπραιτ', starbucks: 'σταρμπακσ', tuborg: 'τουμποργκ', twinings: 'τουαινινγκσ τουαινιγκσ τουινινγκσ', red: 'ρεντ', redbull: 'ρεντμπουλ', bull: 'μπουλ', hell: 'χελ',
  // Τρόφιμα
  activia: 'ακτιβια', alpro: 'αλπρο', barilla: 'μπαριλα', becel: 'μπεσελ', bonduelle: 'μποντουελ', bounty: 'μπαουντι', cheerios: 'τσιριοσ', cheetos: 'τσιτοσ', doritos: 'ντοριτοσ', ferrero: 'φερερο', haribo: 'χαριμπο',
  heinz: 'χαινζ χαιντσ χαιντζ χαινσ χειντζ', hellmann: 'χελμανσ χελμαν ελμανσ ελμαν', kellogg: 'κελογκσ κελογκ κελοκσ', kerrygold: 'κεριγκολντ', kinder: 'κιντερ', knorr: 'κνορ', lays: 'λεισ λειζ', lindt: 'λιντ', lurpak: 'λουρπακ', maggi: 'μαγκι', mccain: 'μακειν μακκειν',
  mccormick: 'μακορμικ', milka: 'μιλκα', milner: 'μιλνερ', nesquik: 'νεσκουικ', nutella: 'νουτελα', oreo: 'ορεο', philadelphia: 'φιλαδελφια φιλαντελφια', president: 'πρεζιντεντ πρεσιντεντ', pringles: 'πρινγκλσ πριγκλσ πρινκλσ πρινγκλεσ', quaker: 'κουακερ', ruffles: 'ραφλσ', snickers: 'σνικερσ', tabasco: 'ταμπασκο',
  tasty: 'τειστι', toblerone: 'τομπλερον τομπλερονε', trident: 'τραιντεντ', twix: 'τουιξ', wasa: 'βασα', orbit: 'ορμπιτ', mentos: 'μεντοσ', halls: 'χολσ',
  // Κατοικίδια
  felix: 'φελιξ', friskies: 'φρισκισ', gourmet: 'γκουρμε', pedigree: 'πεντιγκρι πεντιγκρη', purina: 'πουρινα', sheba: 'σιμπα σεμπα', whiskas: 'γουισκασ ουισκασ',
  // Άλλα
  bic: 'μπικ', uhu: 'ουχου', pyrex: 'πυρεξ',
};

let byEar: Map<string, string> | null = null;
function index(): Map<string, string> {
  if (!byEar) {
    byEar = new Map();
    for (const [latin, spellings] of Object.entries(BRANDS)) for (const s of spellings.split(' ')) byEar.set(greekSoundKey(s), latin);
  }
  return byEar;
}

/** «κολγκεητ» → «colgate»; null for any other word. `word`: normalized (lib/search-rank). */
export function brandByEar(word: string): string | null {
  return /^[α-ω]{3,}$/.test(word) ? index().get(greekSoundKey(word)) ?? null : null;
}

/** The same while it is being typed: «κολγ» → [«colgate»]. From four letters on. */
export function brandsStarting(typed: string): string[] {
  if (!/^[α-ω]{4,}$/.test(typed)) return [];
  const key = greekSoundKey(typed);
  return [...new Set([...index()].filter(([k]) => k.startsWith(key)).map(([, latin]) => latin))].slice(0, 3);
}
