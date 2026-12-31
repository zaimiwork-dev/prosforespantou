// The «Όλα τα προϊόντα» tree: every product, on offer or not, in groups →
// subgroups → (for a few) a third level. Modelled on gov.gr «Πόσο Κάνει»
// (read 2026-12-11, .local-scratch/posokanei-tree.md), plus the fresh aisles
// it does not have. Owner-approved 2026-12-11. ONLY for the browse screen: the
// offer aisles keep lib/categories.ts DEPARTMENTS.
//
// A product's place = its department (lib/categories, already tuned) picks the
// group, a few departments split by keyword (coffee is a drink here, pasta has
// its own group), then the first subgroup whose words match the name — the
// words before «με» first, so «Μπιφτέκι με γραβιέρα» is not cheese.
//
// Flavour words lose to product words (owner 12-16: «ΙΟΝ Σοκοφρέτα
// φουντουκιού» was a nut, «Κέικ λεμόνι» a fruit, «Κράκερ πατάτα & θυμάρι» a
// vegetable). A fruit, vegetable, nut, herb or cheese word is often only the
// taste of something else, so it is marked as a flavour word ('~', or a whole
// group with weak: true) and decides only when the name has no product word:
// every group is tried with product words first, then with all words.
//
// Terms: accent-free lowercase, ς written as σ. Plain = substring. A leading
// '=' = must start a word; a trailing '=' = must end a word; a leading '~' =
// flavour word; a leading '?' = a word food uses too («κομμάτια», «πανάκια»):
// it never pulls a product out of a food aisle into care, home or pets.
import { oneAlphabet } from './one-alphabet.ts';

export type BrowseLeaf = { id: string; label: string; terms: string[] };
// other: the name a search facet gives the products of this subgroup that match
// none of its leaves («Άλλα λευκά τυριά»); the subgroup's own label when absent.
// A product no leaf has a word for gets none and shows under «other»: a hair clip is no shampoo.
// onlyNamed: reached only by the names in KNOWN, never as «the likeliest» for a name that says nothing.
export type BrowseSub = { id: string; label: string; terms: string[]; leaves?: BrowseLeaf[]; other?: string; onlyNamed?: true };
// fallback: the subgroup a product of this group's department gets when no
// words match anywhere (only where the department is reliable on its own).
// exclude: words that mean «not this group» («Νερό γεύση λεμόνι» is not fruit).
// weak: every word of the group is a flavour word.
// unless: words that cancel exclude («Σολομός καπνιστός» is still fish).
// locked: a product of this group's department never leaves it (pet food is not «meat»).
// byWord: between this group's shelves the product word that comes first in
// the name wins, not the list order («Μπισκότα … Σοκολάτα» is biscuits,
// «Σοκολάτα … Μπισκότο» chocolate). Brand terms there carry '@' and count only
// when no product word is found («ΙΟΝ Σοκοφρέτα» is a wafer, «ΙΟΝ 100g» a
// chocolate). Not in dairy, where brands are not marked («Φάγε Κρέμα» is cream).
// face: whose photo stands for the group on its tile — a kind everyone knows it
// by (the most sold product put a packet of Maggi on «Κρέας», 2026-12-22).
export type BrowseGroup = { id: string; label: string; face?: { sub: string; words: string[] }; subs: BrowseSub[]; fallback?: string; exclude?: string[]; unless?: string[]; weak?: boolean; locked?: boolean; byWord?: boolean };
export type BrowsePlace = { cat: string; sub: string; leaf: string | null };

const OTHER = 'other';

export const BROWSE_TREE: BrowseGroup[] = [
  {
    id: 'fresh', label: 'Φρούτα & Λαχανικά', face: { sub: 'fruit', words: ['=μηλα', '=μπανανεσ', '=πορτοκαλια', '=νεκταρινια'] }, weak: true, exclude: [
      'νερο', '=ποτο', '=χυμοσ', '=χυμοι', 'φρουτοχυμ', 'αφεψημ', '=τσαι', 'γευσ', 'αρωμα', 'μαντηλ', 'σαπουν', 'αφρολουτρ', 'σπρει', 'spray', 'κρεμα',
      'γιαουρτ', '=γαλα', 'παγωτ', 'γρανιτ', 'ζελε', 'μαρμελαδ', 'κομποστ', 'χαλβα', 'marshmallow', 'σοκολατ', 'μπισκοτ',
      'καραμελ', 'chips', 'τσιπς', 'μπαρα', 'βαλιτσ', 'τροφη', 'βρεφ', 'κοκτειλ', 'λεμοναδ', 'πορτοκαλαδ', 'αποξηραμ',
      'κονσερβ', 'βαζο', 'γυαλιν', 'ψιλοκομμ', 'πελτ', 'σαλτσ', 'προτηγαν', 'κατεψ', 'τουρσ', 'σιροπ', 'σε αλμη', 'αλεσμ',
      'τριμμ', 'σκονη', 'φακελ', 'μυλοσ', 'ολοκληρο μυλ', 'σπορ', 'ξηρ', 'καβουρδ', 'ψημεν', '=λαδι', 'κερασμ', 'πιπερο', 'μειγμα', 'μιγμα', 'ολοκληρ', 'πολτ', 'παστα', 'πουρε', 'χυλοπ', 'κεικ', 'κουλουρ', 'κουλ.', 'μπισκ', 'μαφιν', 'κινοα', 'dressing', 'pause', 'γκοφρετ',
      'κρουασαν', 'τσιχλ', 'ψητ', 'κομμεν', 'bonduelle', 'σπυρι', 'ατμο', 'ημερολογ', 'ραβιολ', 'τορτελ', 'μπαρεσ', 'doypack', 'strudel', '7days', 'γεμιση', 'γλυκο ', 'ποτο',
      'απυρην', 'chutney', 'τσατνι', 'γλ.κουτ', 'κουταλιου', 'ξινο λαχαν', 'whey', 'bcaa', 'αμινοξ', 'protein', 'πρωτειν', 'φαριν', 'κρακερ', 'cracker', 'κριτσιν', 'νιοκ', 'gnocchi', 'ζαχαροπλαστ',
      'ντονατ', 'donut', 'μερμελαδ', 'mermelad', 'παστιλι', 'liposan', 'panettone', 'πανετον', 'fruyo', 'μπαγκετ', 'ταπερ', 'καροτσι ', 'κεφτεδ', 'croquette', 'σπανακορυζ', 'σπανακοπιτ', 'πανε ', 'πιπερια σ', 'μουστοπιπερ', 'σκελιδ', 'γιαχνι', 'χειλιων',
      '=αλλατινη', '=palse', '=royal med', 'μακεδονικη γη', 'φιλεντεμ', '=kuhne', "d'amico", '=carcar', '=διρφυσ', '=viva', '=freshona', 'σκλαβενιτησ παραγωγ'],
    unless: ['κομμενεσ καθαρισμεν', 'φρεσκεσ κομμεν', 'κομμενο πλυμεν', 'σκορδο φρεσκο', 'φρεσκο σκορδο'],
    subs: [
      { id: 'salads', label: 'Έτοιμες σαλάτες', terms: ['σαλατα', 'salad', 'μιξ φυλλ', 'baby leaf', 'βαλεριαν'] },
      { id: 'fruit', label: 'Φρούτα', terms: [
        'μηλα', 'μηλο', '=μηλ', 'μπαναν', 'πορτοκαλ', 'λεμον', 'μανταριν', 'ακτινιδ', 'αχλαδ', 'σταφυλ', 'φραουλ',
        'κερασ', 'ροδακιν', 'βερικοκ', 'νεκταριν', 'καρπουζ', 'πεπον', 'αβοκαντ', '=ανανα', 'μανγκ', 'mango',
        '=ροδι', '=συκ', 'δαμασκ', 'γκρειπφρ', 'φρουτ', 'κουμκουατ', '=λωτ', 'κυδων', 'μυρτιλ', 'βατομουρ',
        'blueberr', '=λαιμ', '=lime', 'παπαγια', 'χουρμ', 'kiwi', 'βυσσιν', 'μουσμουλ', 'κρανμπερ', 'cranberr', 'φρουτα', '=βανιλιεσ', '=καστανα=', 'κλημεντιν', 'γκρειπ φρ'] },
      { id: 'veg', label: 'Λαχανικά', terms: [
        'ντοματ', 'τοματ', 'αγγουρ', 'πατατ', 'κρεμμυδ', 'σκορδ', 'καροτ', 'πιπεριε', 'πιπερια', 'μελιτζαν', 'κολοκυθ',
        'μαρουλ', 'λαχαν', 'σπανακ', 'μπροκολ', 'κουνουπιδ', 'μανιταρ', '=πρασα', '=πρασο', 'σελιν', 'παντζαρ', 'ραπαν', '=ρεπανια', '=ροκα',
        'μαιντανο', 'ανηθ', 'ανιθο', 'δυοσμο', '=αισμπεργκ', 'φασολακ', 'μπαμι', 'αρακα', 'καλαμποκ', 'αγκιναρ', 'αγγιναρ', 'σπαραγγ', 'βλητ', 'χορτ',
        'ραδικ', 'αντιδ', 'γλυκοπατατ', 'τζιντζερ', 'πιπερορ', 'καυκαληθρ', 'ζοχ', 'σταμναγκαθ', 'μυρωδικ', 'φινοκ', 'iceberg',
        'λολα', 'κρεσ', 'σπορ', 'κολιανδρ', 'θρακακ', 'μπρουκσελ', 'κολραμπ', 'κουκια', 'σεσκουλ', 'λαχανικ', 'φρεσκ κρεμμ'] },
    ],
  },
  {
    id: 'meat', label: 'Κρέας, Πουλερικά & Ψάρι', face: { sub: 'poultry', words: ['=νωπο'] }, exclude: ['=γατ', '=σκυλ', 'μειγμα', 'μιγμα', 'humus', '=πιτα', 'πιτεσ', 'ραβιολ', 'τορτελ', 'φετεσ', 'χαμον', 'παστουρμ', 'σαλαμ', 'ζαμπον', 'καπνιστ', 'κονσερβ', 'σε ηλιελαι', 'σε ελαιολαδ', 'σαλτσ'],
    unless: ['σολομ', 'πεστροφ', 'σκουμπρ', 'ρεγγα', 'χελι', 'ψαρ', 'fish', 'σαρδελ', 'μπακαλιαρ'], subs: [
      { id: 'poultry', label: 'Πουλερικά', terms: ['κοτοπουλ', '=κοτα', 'γαλοπουλ', 'chicken', 'φτερουγ', 'παπια', 'ορνιθ', 'κοτομπουκ', 'μπουτακ', 'κοκκορα', '=κοκορα', '=κοκορι', '=κοκκορι'] },
      { id: 'fish', label: 'Ψάρια & θαλασσινά', terms: [
        'ψαρ', 'σολομ', 'τσιπουρ', 'λαβρακ', '=γοπ', 'σαρδελ', 'γαυρ', 'μπαρμπουν', 'πεστροφ', 'ξιφι', '=τονο',
        'καβουρ', 'αστακ', 'γαριδ', 'καλαμαρ', 'χταποδ', 'σουπι', '=μυδι', 'μπακαλιαρ', 'γλωσσ', 'φαγκρ', 'κολιο',
        'σκουμπρ', 'πανγκασ', 'παγκασ', '~θαλασσιν', 'fish', 'βακαλα', 'ρεγγα', 'αυγοταραχ', 'θραψαλ', '=ling=', 'υγραλατ'] },
      { id: 'meat', label: 'Κρέας', terms: [
        'μοσχαρ', 'χοιριν', 'χοιριδι', '=αρνι', '=αρνακι', 'προβει', 'αρνισ', 'κατσικ', 'κιμα', 'μπριζολ', 'σνιτσελ', 'μπιφτεκ', 'σουβλακ', 'λουκανικ',
        'κεμπαπ', '=γυρο', 'παιδακ', 'μπουτι', 'σπαλα', 'κοτσι', 'συκωτ', 'κρεα', 'burger', 'μπεργκερ', 'φιλετο', 'ψαρονεφρ',
        'πανσετ', 'κοντοσουβλ', 'κεφτεδ', 'beef', 'pork', 'lamb', 'σουτζουκακ', 'γαρδουμπ', 'κοκορετσ', 'βοδιν', 'βοει', 'σεφταλ', 'οσομπουκ',
        'κοτολετ', 'ριμπ', '=rib=', 'στεικ', 'steak', 'γουρουν', '=κουνελι=', 'μαυρου χοιρ'] },
    ],
  },
  {
    id: 'dairy', label: 'Γάλα, Γιαούρτι & Αυγά', face: { sub: 'milk', words: ['=γαλα πληρεσ'] }, exclude: ['νηπιακ', 'ηλικια', 'sanilac', 'γαλα παιδικ', 'πρ. γαλα', 'πρ.γαλα', 'προελευση γαλ', 'πεκοριν', '=τυρ', 'κασερ', 'γραβιερ', 'κεφαλοτ', '=φετα', 'μυζηθρ'], unless: ['γιαουρτ'], subs: [
      { id: 'eggs', label: 'Αυγά', terms: ['=αυγα', '=αυγο=', '=αυγουλ', '=αυγοδ/', 'ασπραδι', 'eggs'] },
      { id: 'cream', label: 'Κρέμα γάλακτος', terms: ['κρεμα γαλακτ', 'κρεμα μαγειρ', 'cooking cream', 'μαγειρικησ', 'σαντιγ', 'κρεμα για μαγειρ', 'κρεμα γαλ', 'φυτικη κρεμα', 'κρεμα φυτικη'] },
      { id: 'yogurt', label: 'Γιαούρτι', terms: ['γιαουρτ', 'yogurt', 'yoghurt', 'skyr', 'κεφιρ', 'kefir', 'activia', 'danone', 'total 2', 'fage', 'φαγε', 'fruyo', 'κρι κρι'] },
      { id: 'butter', label: 'Βούτυρο & μαργαρίνη', terms: ['βουτυρ', 'μαργαριν', 'flora', 'becel', '=vitam=', '=βιταμ=', 'butter', 'lurpak'] },
      { id: 'desserts', label: 'Επιδόρπια ψυγείου', terms: ['ρυζογαλ', 'πουτιγκ', 'pudding', 'επιδορπ', 'κρεμ καραμελ', 'creme caramel', 'panna cotta', 'πανακοτ', 'πανα κοτ', '=μουσ=', 'mousse', 'ζελε', 'dessert', 'κρεμα', 'μπουγατσ', 'γαλακτομπουρεκ', 'προφιτερολ'] },
      { id: 'milk', label: 'Γάλα', terms: [
        '=γαλα=', 'milk', 'ροφημα βρωμ', 'ροφημα αμυγδ', 'ροφημα φιστικ', 'ροφημα φυστικ', 'ροφημα καρποσ', 'drink eat', 'ροφημα σογι', 'ροφημα γαλακτ', 'ροφημα καρυδ', 'ροφημα ρυζ',
        'ροφημα καρπ', 'ροφημα κασιου', 'ροφημα φουντουκ', 'καρυδα ροφημα', 'φυτικο ροφημα', 'εβαπορε', 'εβαπ', 'συμπυκνωμ', 'ζαχαρουχο', 'σοκολατουχ', 'oatly', 'alpro', '=καρποσ', 'γαλακτοσ αγελ',
        'γαλα αγελαδ', 'κατσικισιο γαλα', 'αριανι', 'ξινογαλ', 'βουτυρογαλ'], other: 'Άλλα γάλατα', leaves: [
        { id: 'plant', label: 'Φυτικά ροφήματα', terms: ['ροφημα φιστικ', 'ροφημα φυστικ', 'ροφημα καρποσ', '=καρποσ', 'φυτ.ροφ', 'απο σογια', 'κρεμα καρυδασ', 'ροφημα κασιου', 'ροφημα φουντουκ', 'καρυδα ροφημα', 'φυτικο ροφημα', 'ροφημα βρωμ', 'ροφημα αμυγδ', 'ροφημα σογι', 'ροφημα καρυδ', 'ροφημα ρυζ', 'ροφημα καρπ', 'ροφημα φυστικ', 'ροφημα φουντουκ', 'oatly', 'alpro', 'φυτικο ροφημα', 'φυτικο γαλα',
          'γαλα καρυδ', 'coconut milk', 'γαλα αμυγδαλ', 'γαλα βρωμ', 'γαλα σογι', 'γαλα ρυζ'] },
        { id: 'chocolate', label: 'Σοκολατούχο & με γεύσεις', terms: ['σοκολατουχ', 'γαλα κακαο', 'γαλα με κακαο', 'ροφημα σοκολατ', 'chocolate milk', 'choco milk', 'chocomilk', 'milko', 'drink eat', 'yfood', 'stay strong', 'vitaline',
          '~κακαο', '~σοκολατ', '~choco', '~protein', '~πρωτειν', '~=shake', '~milkshake', '~γευση', '~φραουλ', '~βανιλ', '~vanilla', '~μπανανα'] },
        { id: 'evaporated', label: 'Εβαπορέ, ζαχαρούχο & σκόνη', terms: ['σε σκονη', 'εβαπορε', 'εβαπ', 'συμπυκνωμ', 'ζαχαρουχο', 'γαλα καραμελωμ', 'γευσεισ σπιτικ'] },
        { id: 'lactosefree', label: 'Χωρίς λακτόζη', terms: ['λακτοζ', 'lactose', 'lactoce'] },
        { id: 'goat', label: 'Κατσικίσιο', terms: ['κατσικισι'] },
        { id: 'ariani', label: 'Αριάνι & ξινόγαλο', terms: ['αριανι', '=ariani', 'ξυνογαλ', 'ξινογαλ', 'βουτυρογαλ'] },
        { id: 'uht', label: 'Υψηλής παστερίωσης', terms: ['υψηλησ παστ', 'υψηλη παστερ', 'υψ.παστ', 'υψ. παστ', 'υψηλησ θερμικ', 'υψηλ.', 'uht', '=esl=', 'long life', 'μακρασ διαρκ', '~barista', '~mmmilk', '~Μμμmilk'] },
        { id: 'fresh', label: 'Φρέσκο', terms: ['φρεσκο', 'φρεσκου', 'παστεριωμεν', 'παστερ.', '~my fresco', '~=εβολ', '~διπλοφιλτραρ'] },
      ] },
    ],
  },
  {
    id: 'cheese', label: 'Τυριά & Αλλαντικά', exclude: ['κρακερ', 'cracker', 'κριτσιν', 'τσιπς', 'chips', 'πατατακ', 'γαριδακ', 'χοιριδι', '=αρνακι', 'κατσικακι'], unless: ['τυρι κρεμα', 'τυροβουτ'], subs: [
      { id: 'dips', label: 'Σαλάτες & αλοιφές ψυγείου', terms: ['guacamol', 'γουακαμολ', 'τζατζικ', 'ταραμ', 'τυροκαυτερ', 'μελιτζανοσαλ', 'χουμου', 'hummus', 'ρωσικ', 'κτιποτ', 'σαλατα', 'σκορδαλι', 'αλοιφ', 'dip', 'φαβα'] },
      { id: 'deli', label: 'Αλλαντικά', terms: [
        'ζαμπον', 'γαλοπουλ', 'σαλαμ', 'μπεικον', 'bacon', 'λουκανικ', 'παριζα', 'προσουτ', 'prosciutto', 'μορταδελ', 'αεροσ με γραβιερ',
        'παστουρμ', 'σουτζουκ', '~καπνιστ', '=μπουτι', '=μπουτακ', 'πανσετ', 'λουντζ', 'chorizo', 'πατε', 'αλλαντ', 'φιλετο κοτ', 'κοτοπουλ', 'σπαλα', 'μπριζολ', 'ωμοπλατ', 'μπρεσαολ', 'bresaol', '=coppa', 'κοππα', 'jamon', 'χαμον', 'χοιρομερ', 'mortadell', '=απακι', '=fuet', 'antipasto', 'γαλοπ.'] },
      { id: 'spread', label: 'Αλοιφώμενα', terms: ['κρεμα τυρ', 'τυρι κρεμα', 'philadelphia', 'αλειφομεν', 'αλειμμα', 'τριγωνακ', 'vache', 'kiri', 'cream cheese', 'κρεμωδ', 'creamy original', 'κρεμα light', 'cream chese'] },
      { id: 'white', label: 'Λευκά τυριά', terms: ['=φετα', 'μυζηθρ', 'ανθοτυρ', 'κατικ', 'κοττατζ', 'cottage', 'ricott', 'ρικοτ', 'μοτσαρελ', 'mozzarel', 'μανουρ', 'λευκο τυρ', 'τελεμ', 'χαλουμ', 'χαλλουμ', 'halloum', 'ξινομυζ', 'burrata', 'κοπανιστη', 'γαλοτυρ', 'κατσικισιο τυρ', 'λευκο αγελαδ', 'νηστισιμο λευκο', 'λευκο νηστισιμο', 'αγελαδινο ελαφρυ', 'mozarrel', 'τυρι λευκο', 'τυρι κατσικισ', 'κατσικισιοσ κορμ', 'chavroux', 'chevre', 'βαρελισιο τυρ', 'τυρι βαρελισ', 'κοφινακι', 'αγελαδινο λευκο', 'τυρι σε αλμη', 'ελαφρυ σε αλμη', 'μαλακο σε αλμη', '~=ηπειροσ=', '~=kolios', '~αιγοπροβει', '~σε αλμη'], other: 'Άλλα λευκά τυριά', leaves: [
        { id: 'halloumi', label: 'Χαλούμι & για σαγανάκι', terms: ['χαλουμ', 'χαλλουμ', 'halloum', 'ταλαγαν', 'μαστελο', '=grill', 'σχαρασ', 'σχαροτυρ', 'σαγανακι'] },
        { id: 'goat', label: 'Κατσικίσιο', terms: ['κατσικισ', 'chevre', 'chavroux', 'soignon', '=γιδιν', '=εριφι'] },
        { id: 'feta', label: 'Φέτα & λευκό τυρί', terms: ['=φετα', 'feta', 'λευκο τυρ', 'βαρελισι', '=λευκο=', '=ασπρο=', 'αγελαδινο ελαφρυ', 'τελεμ', 'καλαθακι λημν', 'τσαντιλασ', 'τουλουμοτυρ', 'κοφινακι', 'βουβαλισιο τυρ', 'ελαφρυ σε', 'μαλακο σε αλμη', 'αιγοπροβειο', 'freelact', 'freevia', 'fit&slim', 'σε αλμη', 'δωδωνη ελαφρυ', '~=ηπειροσ='] },
        { id: 'fresh', label: 'Μυζήθρα, ανθότυρο & κατίκι', terms: ['μυζηθρ', 'ανθοτυρ', 'κατικ', 'ξινομυζ', 'μανουρ', 'κοττατζ', 'cottage', 'ricott', 'ρικοτ', 'γαλοτυρ', 'τσαλαφουτ', 'ξινοτυρ', 'κοπανιστ', 'σταμνοτυρ'] },
        { id: 'mozzarella', label: 'Μοτσαρέλα', terms: ['μοτσαρελ', 'mozzarel', 'mozarrel', 'burrata'] },
      ] },
      { id: 'yellow', label: 'Κίτρινα τυριά', terms: [
        '=τυρ', 'κασερ', 'γραβιερ', 'κεφαλοτυρ', 'gouda', 'γκουντα', '=edam', 'ενταμ', 'emmental', 'εμενταλ', 'cheddar',
        'τσενταρ', 'parmes', 'παρμεζ', 'grana', 'pecorin', 'πεκοριν', 'regato', 'ρεγκατο', 'μετσοβον', 'σαν μιχαλη', 'λαδοτυρ',
        'κεφαλογραβ', 'babybel', 'gruyere', 'γρυερ', 'provolon', 'brie', '=μπρι=', 'camembert', 'καμαμπερ', 'cheese', 'havarti',
        'ταλαγαν', 'λογαδι', 'κρασοτυρ', 'γκερεμεζ', 'αρσενικο', 'maasdam', 'leerdammer', 'τυροπ', 'gorgonz', 'γκοργκονζ',
        'roquefort', 'ροκφορ', 'raclette', 'εμμενταλ', 'καπνιστο βερμιου', 'φρατζολα', '=φρατζ', '=κολιοσ', 'φετεσ τοστ', 'ημισκληρ', 'σκληρο', 'πρεσιντ', 'president', 'kerrygold', 'κεφαλι', 'violife', 'parmigian', 'reggian', 'μιτατοτυρ'], other: 'Άλλα κίτρινα τυριά', leaves: [
        { id: 'light', label: 'Light', terms: ['light', 'ελαφρ', 'fit line', '10% λιπαρ', '5% λιπαρ'] },
        { id: 'grated', label: 'Τριμμένο', terms: ['τριμμεν', 'grated', 'φρεσκοτριμ', '=τριμ=', 'mix 3', '3 τυριων', '3τυριων', 'φλυδεσ'] },
        { id: 'kasseri', label: 'Κασέρι', terms: ['κασερ'] },
        { id: 'graviera', label: 'Γραβιέρα', terms: ['γραβιερ', '/βιερα', '=γραβ-'] },
        { id: 'hard', label: 'Παρμεζάνα & σκληρά', terms: ['παρμεζ', 'parmes', 'parmigian', 'reggian', 'grana', 'pecorin', 'πεκοριν', 'κεφαλοτυρ', 'regato', 'ρεγκατο', '=σκληρο', '=σκλ.', '=σκλ ', 'gran form', 'gran italiano', 'λαδοτυρ', 'κρασοτυρ', 'μιτατοτυρ', 'σαν μιχαλη', 'αρσενικο'] },
        { id: 'edam', label: 'Edam, Gouda & τσένταρ', terms: ['edam', 'ενταμ', 'gouda', 'γκουντα', 'γκαουντα', 'emmental', 'εμενταλ', 'εμμενταλ', 'cheddar', 'τσενταρ', 'maasdam', 'leerdammer'] },
        // Slices before the kinds a loaf is cut from: «σε φέτες» is what one buys for toast.
        { id: 'sliced', label: 'Σε φέτες', terms: ['φετεσ'] },
        { id: 'semihard', label: 'Ημίσκληρα', terms: ['ημισκ', 'τρικαλιν', 'μετσοβ', 'τοστ', '=φρατζ', 'φραντζολα', 'milner', '=λογαδι', 'dirollo', 'βερμιου', 'παραδοσιακο φρ', '~καπνιστο τυρ'] },
        { id: 'special', label: 'Brie, μπλε & ειδικά', terms: ['brie', '=μπρι=', 'camembert', 'καμαμπερ', 'gorgonz', 'γκοργκονζ', 'roquefort', 'ροκφορ', 'raclette', 'μπλε τυρ', 'danablu', 'fondue', 'φοντυ', 'gruyere', 'γρυερ', 'blue', 'stilton', 'γκοργκοντζ', 'manchego', 'wensleydale', 'scamorza', 'provolon', 'προβολον', 'comte', 'asiago', '=tomme', 'fontina', 'fontal', 'taleggio', 'brillat', 'brin paille', 'petit basque', 'lancashire', 'trufflewood', 'rambol', 'carembert', 'le roule', '=jermi', 'γκερεμεζ', 'περλεσ'] },
      ] },
      { id: 'plant', label: 'Φυτικά & νηστίσιμα', terms: [], onlyNamed: true },
    ],
  },
  {
    id: 'bakery', label: 'Αρτοποιείο & Πρωινό', face: { sub: 'bread', words: ['=ψωμι'] }, subs: [
      { id: 'spreads', label: 'Μαρμελάδα, μέλι & άλειμμα', terms: ['μαρμελαδ', '=μελι=', '=μελι ', 'honey', 'πραλιν', 'nutella', 'merenda', 'αλειμμα', 'φυστικοβουτ', 'φιστικοβουτ', 'αμυγδαλοβουτ', 'φουντουκοβουτ', 'κασιουβουτ', 'βουτυρο φυστικ', 'βουτυρο φιστικ', 'βουτυρο αμυγδ', 'βουτυρο φουντουκ', 'βουτυρο κασιου', 'αμυγδαλοπαστ', 'παστα αμυγδ', 'παστα φουντουκ', 'παστα φυστικ', 'ταχιν', 'jam', 'μερμαλαδ', 'μερμελαδ', 'mermelad', 'πευκομελ', 'θυμαρομελ', 'ανθομελ', 'ελατομελ', 'πετιμεζ', 'κρεμα φουντουκ', '~κρεμα κακαο', 'φουντουκοπαστ', '~κρεμα φιστικ', '~κρεμα φυστικ', '~κρεμα pistac', '~κρεμα καστανο', 'κρ.φουντουκ', 'κρ. φουντουκ', 'spread', 'επαλειμ', 'επαλλειμ', 'γλυκα εδεσσ', 'γλυκο κουταλ', 'γλυκα κουταλ', 'γλ.κουτ', 'γλ. κουτ'] },
      { id: 'cereal', label: 'Δημητριακά', terms: ['δημητριακ', 'δημητρ.', 'flakes', 'μουσλι', 'musli', 'muesli', 'granola', 'γκρανολ', 'βρωμ', 'νιφαδ', 'cereal', 'kellogg', 'fitness', 'cheerios', 'coco pops', 'chocapic', 'nesquik'] },
      { id: 'bars', label: 'Μπάρες', terms: ['μπαρα', 'μπαρες', '=bar=', 'bars'] },
      { id: 'rusks', label: 'Φρυγανιές & παξιμάδια', terms: ['φρυγαν', 'παξιμαδ', 'ντακακ', 'μπουκιτσ', 'κριθιν', 'κριθαροκουλουρ', 'κρουτον', 'τριμμα', 'friganie', 'crispbread', 'crisp bread'] },
      { id: 'pastry', label: 'Κρουασάν, κέικ & κουλούρια', terms: ['κρουασαν', 'croissant', 'κουλουρ', 'βουτημ', 'κεικ', 'cake', 'τσουρεκ', 'κεκακ', 'donut', 'ντονατ', 'μαφιν', 'muffin', 'μπριος', 'brioche', 'κεκ', 'πανετον', 'panetton', 'penetton', 'pandoro', 'βασιλοπιτ', 'κουραμπι', 'μελομακαρ', 'τουρτ', 'stollen', 'βαφλ', 'waffle', 'strudel', 'στρουντελ', 'pancake', 'πανκεικ', '=κρεπ', 'λουκουμα', 'μπενιε', 'cinnamon roll'] },
      { id: 'pies', label: 'Πίτες, πίτσες & ζύμες', terms: ['pinsa', 'πινσα', 'οπιτ', 'πιτουλ', 'μπουγατσ', 'σφολιατ', 'κουρου', 'τριγων', 'στριφτ', '=κιχι', '=κιχα', 'πεινιρλ', 'πιροσκ', 'κασσιατ', 'bougatsa', 'φυλλο', '=ζυμη', 'πιτσ', 'pizza', 'καταιφ', 'μπουρεκ', 'καλτσονε', 'calzone', 'burger μπιφτ', '=φωλια', 'φλογερ'] },
      { id: 'bread', label: 'Ψωμί', terms: [
        'ψωμ', 'bread', '=τοστ', 'αρτοσ', 'αραβικ', '=πιτα', '=πιτεσ', 'πιτεσ για', 'χωριατικ', 'μπαγκετ', 'φραντζολ', 'φρατζολ',
        'τορτιγ', 'tortilla', '=wrap', 'χαμπουργκερ', 'λαγαν', 'μπαστουν', 'σικαλ', 'πολυσπορ', 'ολικησ αλεσ', 'baguette',
        'ciabatta', 'τσιαπατ', 'φοκατσ', 'focaccia', 'κριτσινι', 'πιτακ', 'κουλουρι θεσσ', 'σταρενι', 'εφταζυμ', 'προζυμ', 'ζυμη ψωμ'] },
    ],
  },
  {
    id: 'cooking', label: 'Μαγειρική & Βασικά', face: { sub: 'oil', words: ['=ελαιολαδο'] }, subs: [
      { id: 'oil', label: 'Λάδι & ξύδι', terms: ['=λαδι', 'ελαιολαδ', 'ηλιελαι', 'σπορελαι', 'αραβοσιτελ', 'πυρηνελ', 'ελαιο', '=oil', 'ξυδι', 'ξιδι', 'βαλσαμικ', 'μηλοξιδ', 'μηλοξυδ', 'balsamic', 'οξυμελ', 'vinegar'] },
      { id: 'sauces', label: 'Τομάτα, σάλτσες & μαγιονέζα', terms: ['τοματ', 'κονκασε', 'πελτ', 'πασσατ', 'passata', 'κετσαπ', 'ketchup', 'μαγιονεζ', 'mayo', 'μουσταρδ', 'mustard', 'σαλτσ', 'sauce', 'ντρεσιν', 'dressing', 'hellmann', 'heinz', 'barbecue', 'bbq', 'pesto', 'πεστο', 'σοια', 'σογια', '=σωσ', 'soy', 'μπεσαμελ', '=ντιπ', 'παστα τοματ', 'παστα ντοματ', 'παστα πιπερ', 'παστα γλυκοπικ'] },
      { id: 'flour', label: 'Αλεύρι', terms: ['αλευρ', 'φαριν', 'σιμιγδαλ', 'κορν φλαουρ', 'corn flour', 'νισεστ', 'για παναρισμα', 'παναρισματοσ', 'flour'] },
      { id: 'baking', label: 'Ζαχαροπλαστική', terms: ['ζαχαροπλ', 'σιροπ', 'μπεικιν', 'baking', 'μαγια', 'βανιλ', 'ζελατιν', 'κουβερτουρ', 'σαντιγ', 'μιγμα', 'mix για', '=σοδα=', 'σοδα φαγ', 'σοδα μαγειρ', 'ζελε', 'κακαο', 'κρεμα βανιλ', 'κρεμα αραβοσ', 'μειγμα πανακοτ', 'καραμελα υγρ', 'τρουφα', 'πουδρα', 'ανθος αραβοσ'] },
      { id: 'sugar', label: 'Ζάχαρη & γλυκαντικά', terms: ['ζαχαρ', 'στεβια', 'stevia', 'γλυκαντ', 'sucralose', 'canderel', 'sugar', 'φρουκτοζ'] },
      { id: 'stock', label: 'Ζωμοί & σούπες', terms: ['ζωμ', 'κυβο', 'σουπ', 'soup', 'knorr'] },
      { id: 'spices', label: 'Μπαχαρικά & αλάτι', terms: [
        'μπαχαρ', '~πιπερ', '~αλατι=', '~αλατιου', '~ριγαν', '~κανελ', 'παπρικ', 'κυμιν', '~βασιλικ', '~δυοσμ', '~θυμαρ', 'δαφν',
        'μοσχοκαρ', 'κουρκουμ', 'γαρυφαλ', 'γαριφαλ', 'καρδαμ', 'κακουλε', 'μαντζουραν', 'γλυκανισ', 'καρυκευ', 'κολιανδρ', 'παστα σκορδ', 'πολτοσ σκορδ', 'σκορδο πολτ', 'σκορδο τριμμ', 'σκορδο ξηρ', 'σκορδο αποξηρ', 'σκορδο σκον', 'κρεμμυδι σκον', '~σκορδο', 'κρεμμυδι τριμμ', '~μαιντανο', '~ανηθ', 'δενδρολιβ', '~τζιντζερ', '~salt', '~pepper', '~curry', '~κάρι', '~καρι', '~=καρυ='] },
      { id: 'olives', label: 'Ελιές & τουρσιά', terms: ['ελιε', 'ελια', '=ελιων', 'τουρσ', 'ξινο λαχαν', 'καπαρ', 'πιπεριτσ', 'αγγουρακ'] },
      { id: OTHER, label: 'Άλλα', terms: ['κρεμα καρυδ'] },
    ], fallback: OTHER,
  },
  {
    id: 'pasta', label: 'Ζυμαρικά, Ρύζι & Όσπρια', exclude: ['παστα σκορδ', 'παστα ελι', 'παστα τοματ', 'παστα ντοματ', 'παστα πιπερ', 'παστα γλυκοπικ'], subs: [
      { id: 'rice', label: 'Ρύζι', terms: ['=ρυζι', '=ρυζ', 'rice', 'basmati', 'μπασματ', 'καρολιν', 'νυχακ', 'γλασε', 'ριζοτ', 'risotto', 'jasmine', 'αρμπορ', 'parboiled'] },
      { id: 'legumes', label: 'Όσπρια', terms: ['=φακεσ', '=φακη', 'φασολ', 'ρεβυθ', 'ρεβιθ', 'φαβα', 'γιγαντ', 'λουβι', 'οσπρ', 'κουκι', 'μαυρομματ', 'lentil', 'bean'] },
      { id: 'pasta', label: 'Ζυμαρικά', terms: [
        'ζυμαρικ', 'μακαρον', 'σπαγγετ', 'spaghetti', 'πεννε', 'πενε', 'penne', 'κριθαρακ', 'χυλοπιτ', 'τορτελιν', 'tortellin', 'τορτελον', 'tortellon', 'ριγατον', 'παπαρδελ',
        'ταλιατελ', 'tagliatel', '=φιδε', 'λιγκουιν', 'linguin', 'φουσιλ', 'fusill', 'κοφτο', 'βιδε', 'νιοκ', 'gnocchi', 'λαζαν',
        'lasagn', 'noodle', 'νουντλ', 'τραχαν', 'κουσ κουσ', 'couscous', 'πλιγουρ', 'κινοα', 'quinoa', 'φαγοπυρ', 'farfalle', 'rigatoni',
        'ριγκατον', 'pasta', 'παστα', 'φιογκ', 'tabbouleh', 'ταμπουλε', 'τριβελ', 'paccheri', 'ramen', 'βερμισελ', 'orzo', 'ραβιολ', 'ravioli', 'κριθαροτ', 'κανελονι', 'cannelloni', 'tagliolini', 'pappardel',
        'σπαγκετ', 'conchiglie', 'barilla', 'misko', 'μισκο', 'melissa', 'μελισσα', 'φαρφαλ', 'ελικοειδ', 'κοχυλ', 'μακαρονακ'] },
    ],
  },
  {
    id: 'canned', label: 'Κονσέρβες & Έτοιμα', exclude: ['αποξηραμ', 'καραμελ', 'μαφιν', 'κεφιρ', '=ποτο=', 'τουρσι', 'κυβοι', 'κυβοσ', 'τορτελ', 'νιφαδ', 'δημητριακ'],
    unless: ['μανιταρ', 'λαχανικ'], subs: [
      { id: 'fish', label: 'Τόνος & θαλασσινά', terms: ['=τονο', 'tuna', 'σαρδελ', 'σκουμπρ', 'rio mare', 'trata', 'τρατα', 'σολομ', 'γαυρ', 'αντζουγ', '=μυδι', 'καλαμαρ', 'χταπ', 'σκουμπρι', 'ψαρ'] },
      // '=πουρε': must start a word — «Γαλακτομπουρεκάκια» sat under Πουρές (12-19).
      { id: 'mash', label: 'Πουρές', terms: ['=πουρε', 'puree'] },
      { id: 'meals', label: 'Έτοιμα γεύματα', terms: ['ετοιμ', 'παστιτσ', 'γιουβαρλ', 'τουρλου', 'ντολμαδ', 'γιαπρακ', 'σπανακορυζ', 'φασολαδ', 'μουσακ', 'γιουβετσ', 'σουπ', 'φαγητ', 'γιγαντες', 'φακες', 'ρεβυθ', 'μελιτζανες ιμαμ', 'ιμαμ', 'ravioli', 'chili con'] },
      { id: 'veg', label: 'Λαχανικά, φρούτα & αλλαντικά', terms: [
        'κονσερβ', 'καλαμποκ', 'μανιταρ', 'μπιζελ', 'αρακα', 'φασολακ', 'κομποστ', 'κορνμπιφ', 'corned', 'luncheon',
        'λουκανικακ', 'χοιρομερι', 'πατε', 'αγγιναρ', 'αγκιναρ', '=ανανα', 'φρουτοσαλατ', 'ροδακιν', 'κερασι', 'βερικοκ',
        'φασολια', 'ρεβυθια', 'πιπεριε', 'μπαμιε', 'κρεασ', 'σε νερο', 'σε αλμη', 'σε χυμο', 'σε φυσικο χυμο', 'στον ατμο', '=ατμου', 'πιπερια φλωριν', 'πιπερια κοκκινη', 'πιπερια κοκ.', 'πιπερια ψητ', 'λαχανικ'] },
    ], fallback: 'veg',
  },
  {
    id: 'frozen', label: 'Κατεψυγμένα', locked: true, subs: [
      { id: 'icecream', label: 'Παγωτά & γλυκά', terms: ['παγωτ', 'ice cream', 'rich cup', 'γρανιτ', 'magnum', 'sorbet', 'σορμπε', 'κασατ', 'algida', 'εβγα παγ', 'σουφλε', 'κεικ', 'cake', 'τουρτ', 'προφιτερολ', 'cheesecake', 'τσιζκεικ', '=γλυκο=', '~=γλυκα=', '=γλυκισμ', 'biscoff', 'ντονατ', 'donut', 'εκλερ', 'strudel', 'στρουντελ',
        'σοκολατ', 'chocolate', 'βανιλ', 'vanill', 'cookie', 'bueno', 'snickers', 'bounty', '=mars', 'twix', 'kinder', 'oreo', 'viennetta', 'manhattan',
        'parfait', 'heartmade', 'nirvana', 'haagen', 'ben & jerry', 'carte d', 'kayak', 'πυραυλ', 'ξυλακ', 'χωνακ', 'bonora', 'εκμεκ', '~καταιφ', 'μπακλαβ', 'γαλακτομπουρ', 'μπενιε', 'cinnamon roll', 'cinamon roll', 'λουκουμα', 'ραβανι', 'καρυδοπιτ', 'πορτοκαλοπιτ', 'μηλοπιτ', 'macaron', 'τιραμισ', 'tiramisu', 'brownie'] },
      { id: 'fish', label: 'Ψάρια & θαλασσινά', terms: ['ψαρ', 'σουριμ', 'surimi', 'γλαυκ', 'μπακαλιαρ', 'γαριδ', '=γαμπαρ', 'καλαμαρ', 'σουπι', 'χταπ', '=μυδ', 'σολομ', 'πανγκασ', 'παγκασ', 'γλωσσ', 'fish', '~θαλασσιν', 'βακαλα', '~κολιο', 'γαυρ', 'σαρδελ', 'θραψαλ', 'περκα', 'λαβρακ', 'τσιπουρ', 'ξιφι', 'τονο', 'πεσκανδριτσ', 'μπαρμπουν', 'αθεριν', 'αστακ', 'καβουρ'] },
      { id: 'potatoes', label: 'Πατάτες', terms: ['=mydibel', 'γλυκοπατατ', '~πατατ', 'fries', 'τηγανητ', '~potato', 'wedges', 'ροστι'] },
      { id: 'pies', label: 'Πίτες, πίτσες & ψωμιά', terms: [
        'φυλλο καταιφ', 'φυλλο κρουστ', 'σουσαμινι', 'churros', '=wagner=', 'pickers', 'φραντολ', 'springs roll', 'πιτ', '=ζυμη', '=ζυμεσ', 'χειροζυμ', 'προζυμ', 'ζυμωτο', '=αρτοσ', 'καρβελι', 'pizzotto', '~φυλλο', 'κρουασαν', 'μπουγατσ', 'πιτσ', 'pizza', 'σφολιατ', 'κουρου', 'ψωμακ', 'μπαγκετ', 'μπουρεκ',
        'κιχι', 'rollitos', 'τριγων', 'στριφτ', 'πεινιρλ', '=καλτσονε=', 'calzone', 'λουκουμαδ', 'βαφλ', 'κρεπ', 'πανκεικ', 'ψωμ', 'bread', 'κουβερ', 'pretzel', 'πρετσελ', 'buns', 'μπακετ', 'κουλουρ', 'focaccia', 'φοκατσ', 'αραβικ', 'αρτοσκευασμ', 'pinsa', 'πινσα', '=κιχα', 'κασσιατ', 'τσιαπατ', 'ciabatta', 'πιροσκ', 'calzone', 'καλτσον', 'φλογερ', '=ρολα', 'ρολακ', 'ρολινι', 'spring roll', 'donat', 'sticks'] },
      { id: 'meat', label: 'Κρέας & κοτόπουλο', terms: ['κοτοπουλ', 'μπουκιεσ κοτοπ', 'γαρδουμπ', 'κοκορετσ', 'παστουρμασ', 'vegan burg', 'nuggets', 'μπιφτεκ', 'burger', 'μπεργκερ', 'σνιτσελ', 'κεμπαπ', 'γυρο', 'λουκανικ', 'κιμα', 'μπουκιτσ', 'σουβλακ', 'κοτομπουκ', 'γαλοπουλ', 'χοιριν', 'μοσχαρ', 'αρνι', 'κεφτε', 'σουτζουκ', 'schnitzel', 'χαμπουργκ', 'μπουργκερ', 'hamburger', 'κεμπαμπ', 'μπριζολ', 'φιλετο κοτ', 'φτερουγ', 'μπουτ', 'ρολο κοτ'] },
      { id: 'veg', label: 'Λαχανικά & γεύματα', terms: [
        'βαρενικ', 'πελμεν', 'λαχανικ', 'αρακα', 'φασολακ', 'μπαμι', 'σπανακ', 'μπροκολ', 'ανακατεμ', 'καλαμποκ', 'γιουβετσ', 'μουσακ', 'παστιτσ',
        'φαγητ', 'γευμα', 'κροκετ', 'σουπ', 'μανεστρ', 'ριζοτο', '=mix', 'σαλατα', 'κρεμμυδ', 'μανιταρ', 'αγκιναρ', 'κουνουπιδ',
        'καροτ', 'κολοκυθ', 'μελιτζαν', 'μπριαμ', 'γεμιστ', 'stir fry', 'φασολ', 'ρεβιθ', 'κουκι', 'ανηθ', 'μαιντανο', 'κερασ', 'μυρτιλ', 'berr',
        'wok', 'bonduelle', 'φρουτ', 'βατομουρ', 'φραουλ', 'smoothie', 'τουρλου', 'ανανα', 'πιπεριε', 'ιμαμ', 'φραγκοσταφυλ', '=χυμοσ='] },
    ], fallback: 'veg',
  },
  {
    id: 'snacks', label: 'Σνακ & Γλυκά', byWord: true, subs: [
      // Sweets before nuts and crisps: a chocolate with hazelnuts is a chocolate
      // (nut words are flavour words, so a sweet's product word wins first).
      { id: 'crackers', label: 'Κριτσίνια & crackers', terms: ['κριτσιν', 'cracker', 'κρακερ', 'ρυζογκοφρετ', 'ρυζοκεικ', 'rice cake', 'καλαμποκογκοφρ', 'καλαμπογκοφρ', 'grissini', 'κριτσ'] },
      { id: 'candy', label: 'Καραμέλες, τσίχλες & παραδοσιακά', terms: ['καραμελ', 'τσιχλ', 'τσικλ', '@orbit', '=gum', 'ζελεδ', '@haribo', 'λουκουμι', 'χαλβα', 'παστελ', 'μαντολατ', 'lollipop', 'γλειφιτζ', '@mentos', '@stimorol', '@dentyne', 'φουντουνι', '@werther', '@trident', '@airwaves', '@smint', '@tic tac', 'μαστιχ', 'καραμ'] },
      { id: 'wafers', label: 'Γκοφρέτες & σοκολατοειδή', terms: ['γκοφρετ', 'wafer', 'kitkat', 'kit kat', 'κιτ κατ', 'σοκοφρετ', 'bueno', 'twix', 'mars', 'snickers', 'bounty', '@kinder', 'πασχαλ', 'αυγο σοκολ', 'σοκολατακ', 'τρουφ', 'bonbon', 'πραλιν', 'πουρακ'] },
      { id: 'chocolate', label: 'Σοκολάτες', terms: ['σοκολατ', 'σοκολ.', '~=σοκ.', 'chocolate', '~=choco', '@feastables', '@smarties', '@m&m', 'κουφετ', '@=lacta=', '@=ion ', '@=ιον ', '@milka', '@merci', '@ferrero', '@lindt', '@toblerone', '@cadbury', '@roshen', 'κουβερτουρ'] },
      { id: 'biscuits', label: 'Μπισκότα', terms: ['μπισκοτ', 'μπισκ.', 'cookie', '=multicake', 'biscuit', 'biscott', 'cantucc', 'πτι μπερ', '@oreo', 'digestive', 'κουλουρακ', '@παπαδοπουλ', '@μιραντα', '@caprice', 'savoiardi', 'σαβαγιαρ', 'σαβουαγιαρ'] },
      { id: 'nuts', label: 'Ξηροί καρποί & αποξηραμένα', terms: [
        '~ξηροι καρπ', '~ξηρων καρπ', '~ξηρουσ καρπ', '~φυστικ', '~φιστικ', '~πινατσ', '~αμυγδαλ', '~κασιου', '~cashew', '~καρυδι', '~καρυδοψ', '~=καρυδα', '~ινδοκαρυδ', '~ινδικη καρυδ', '~φουντουκ',
        '~σταφιδ', '~πασατεμπ', '~ηλιοσπορ', '~κολοκυθοσπορ', '~σποροι', '~σπορων', '~ωμων καρπ', '~στραγαλ', '~nuts', '~macadamia',
        '~μακανταμ', '~πεκαν', '~pecan', '~κουκουναρ', '~αποξηραμ', '~επανυδατ', '~απυρην', '~ξηρα συκ', '~ξερα συκ', '~συκα ξηρ', '~συκα καλαμ', '~συκα κυμ', '~χουρμαδ', '~cranberr', '~κρανμπερ', '~goji', '~γκοτζι'] },
      { id: 'salty', label: 'Πατατάκια & αλμυρά σνακ', terms: [
        'τσιπς', 'chips', 'natuchips', 'πατατακ', 'γαριδακ', 'γαριδαρ', 'ποπ κορν', 'popcorn', 'nachos', 'πρετσελ', 'pretzel', '@pringles', '@lays', "@lay's", '@tyrrell', 'bruschett', 'μπρουσκετ', '@doritos',
        '@cheetos', 'ρουφλ', '@ruffles', 'κροκερ', '@bake rolls', '@tsakiris', '@τσακιρη', 'φυστικομπαλ', '~=στικ', '~σνακ', '~snack', '~κρισπ', '~πατατα', '~αλμυρ'] },
      { id: OTHER, label: 'Άλλα γλυκά', terms: [] },
    ], fallback: OTHER,
  },
  {
    id: 'drinks', label: 'Ποτά', exclude: ['κομποστ', 'φρουτοσαλατ', 'σε χυμο', 'σε φυσικο χυμο', 'υποδηματ', 'αλατων', '=φυλλο', 'κιχι', 'τορτιγ', 'pitak', 'βενζιν', 'white spirit', 'rolls'], subs: [
      { id: 'water', label: 'Νερό', terms: ['νερο', '=water=', 'σοδα', 'ανθρακουχ', '~αυρα', '~ζαγορι', '~λουτρακι', '~σαριζ', '~βικος', 'perrier', 'san pellegrino'] },
      { id: 'soft', label: 'Αναψυκτικά', terms: [
        'cola', '=κολα', 'pepsi', 'fanta', 'sprite', '7up', '7 up', 'λεμοναδ', 'πορτοκαλαδ', 'γκαζοζ', 'βυσσιναδ', 'αναψυκτ',
        'tonic', '=τονικ', 'schweppes', 'ice tea', 'iced tea', 'icetea', 'fuze', 'κρυο τσαι', 'cool tea', 'bubble tea', 'xixo', 'tuvunu', 'λουξ', 'loux', 'ηβη',
        'epsa', 'εψα', 'σοδα', 'lucozade', 'κρανιωτ', 'μαστιχοποτ', 'mastih', 'kombucha', 'κομπουχ', 'vitamin well', 'aloe vera ποτο', 'soda'] },
      { id: 'coffee', label: 'Καφές', terms: ['καφε', 'coffee', 'nescafe', 'espresso', 'εσπρεσο', 'καψουλ', 'capsul', 'nespresso', 'dolce gusto', 'cappuccino', 'καπουτσιν', 'latte', 'λουμιδ', 'bravo', 'jacobs', 'lavazza', 'illy', 'segafredo', 'kimbo', 'frappe', 'φραπε', 'freddo', 'φρεντο', 'tassimo', 'ταμπλετ καφ'], leaves: [
        { id: 'instant', label: 'Στιγμιαίος', terms: ['στιγμιαι', 'στιγμαι', 'στιγιμ', 'στιγμησ', 'στιγμ.', 'instant', 'φραπε', 'frappe', '~nescafe'] },
        { id: 'cappuccino', label: 'Καπουτσίνο & latte', terms: ['cappuccino', 'cappucino', 'καπουτσιν', 'latte', 'λατε', 'frappucino', 'frappuccino', '~freddo', '~φρεντο', 'mocha', 'μοκα', 'macchiato'] },
        { id: 'espresso', label: 'Εσπρέσο & κάψουλες', terms: ['espresso', 'expresso', 'εσπρεσο', 'εσπρεσσο', 'καψουλ', 'capsul', '=caps=', 'nespresso', 'dolce gusto', 'tassimo', 'κοκκοι', 'κοκκουσ', 'beans', '~lavazza', '~illy', '~segafredo', '~kimbo', 'ristretto', 'lungo'] },
        { id: 'greek', label: 'Ελληνικός', terms: ['ελληνικ', 'greek', 'γκρεκο', 'παραδοσιακ', '~λουμιδ', '~bravo', '~παπαγαλ', '~μπραβο', '~εκαστοσ'] },
        { id: 'filter', label: 'Φίλτρου', terms: ['φιλτρ', 'φιλτ.', 'φιτρα', 'filter', 'γαλλικ', 'prodomo', '~jacobs', '~αλεσμεν'] },
      ], other: 'Άλλα για τον καφέ' },
      { id: 'tea', label: 'Τσάι, κακάο & αφεψήματα', terms: ['φακελακια', 'φακελλα', 'chamomile', 'δικταμ', 'μελισσοχορτ', 'αγριαδ', '=τσαι', '=tea', 'αφεψημ', 'χαμομηλ', 'ροφημα κακαο', 'κακαο σε σκον', 'κακαο ροφ', 'cocoa', 'ροφημα σοκολατ', 'σοκολατα ροφ', 'φασκομηλ', 'τιλιο', 'λουιζα', 'λεμονοχορτ', 'rooibos', 'σαλεπι', 'lipton', 'twinings', 'caotonic', 'ροφημα'] },
      { id: 'energy', label: 'Ενεργειακά, ισοτονικά & πρωτεΐνες', terms: ['red bull', 'monster', 'ενεργειακ', 'ισοτονικ', 'powerade', 'gatorade', 'ηλεκτρολυτ', 'energy', 'isotonic', 'hell '] },
      { id: 'juice', label: 'Χυμοί', terms: ['χυμο', '=life=', '=frutop=', 'φρουτοποτ', 'φρ/ποτο', 'φρουτοχυμ', 'juice', 'νεκταρ', 'smoothie', 'σμουθι', 'αμιτα', 'amita', 'λακωνια', 'florida', 'nutri valley pj', 'ζωγας', 'happy day', 'frulite', 'φρουλαιτ'] },
      { id: 'beer', label: 'Μπύρα', terms: ['μπυρ', 'μπιρα', 'tuborg', 'μπιρεσ', 'beer', 'alfa', 'mythos', 'μυθος', 'heineken', 'amstel', '=fix', '=φιξ', 'corona', 'kaiser', 'stella', 'peroni', 'βεργινα', 'vergina', 'nissos', '=σκα ', 'lager', 'pils', 'weiss', 'guinness', 'carlsberg', 'kozel', 'erdinger', 'radler', 'μαμος', 'zeos'] },
      { id: 'wine', label: 'Κρασί', terms: ['κρασ', '=κτημα', 'οινοποι', 'ερυθρο', 'ξηρο', 'ημιξηρ', '=οινο', 'οινοσ', 'wine', 'ρετσιν', 'ροζε', 'rose', 'merlot', 'cabernet', 'sauvignon', 'chardonnay', 'αγιωργιτικ', 'ξινομαυρ', 'μοσχοφιλερ', 'ασυρτικ', 'assyrtiko', 'syrah', '~μαλαγουζ', '~malagouz', 'primitivo', 'riesling', 'viognier', 'pinot', 'σαμπαν', 'prosecco', 'αφρωδ', 'λευκος', 'ερυθρος', 'κοκκινος', 'κουρτακη', 'μαλαματιν', 'τσανταλ', 'μπουταρ', 'sangria', 'σαγκρι', 'μαυροδαφν', 'lambrusco', 'imiglykos', 'ημιγλυκ'] },
      { id: 'spirits', label: 'Ποτά & λικέρ', terms: [
        'ουζο', 'ouzo', 'τσιπουρ', 'tsipouro', 'βοτκα', 'vodka', 'ουισκ', 'whisk', '=gin=', '=τζιν=', 'ρουμι', '=rum=',
        'λικερ', 'liqueur', 'κονιακ', 'μεταξα', 'metaxa', 'aperol', 'aperitivo', 'aperitif', 'απεριτιβο', 'απεριτιφ', 'crodino', 'βερμουτ', 'vermouth', 'coctail', 'limoncello', 'limonchello', 'lemoncello', 'cognac', 'sambuc', 'sambuk', 'batida', 'underberg', 'χωνευτικο', 'λιμοντσελ', 'luxardo', 'campari', 'martini', 'μηλιτ', 'cider', 'somersby',
        'τεκιλα', 'tequila', 'brandy', 'μπρεντυ', 'baileys', 'jagermeister', 'τσικουδ', '=ρακη', 'μαστιχα', 'κιτρο',
        'johnnie', 'jameson', 'absolut', 'smirnoff', 'bacardi', 'bombay', 'gordon', 'κοκτειλ', 'cocktail', 'spritz', 'πλωμαρ', 'βαρβαγιαν'] },
    ], fallback: 'soft',
  },
  {
    id: 'care', label: 'Προσωπική Φροντίδα', exclude: ['οδοντογλυφ', 'ζαχαροπλαστ', 'κρεμα γαλακτ', 'ορου γαλακτ', 'οροσ γαλακτ'], subs: [
      { id: 'condoms', label: 'Προφυλακτικά', terms: ['προφυλακτ', 'durex', 'condom', 'λιπαντικ', 'lubric'] },
      { id: 'oral', label: 'Στοματική υγιεινή', terms: ['οδοντ', 'toothpaste', 'colgate', 'στοματικ', 'mouthwash', 'listerine', 'sensodyne', '=aim', 'elmex', 'corega', 'oral', 'μεσοδοντ', 'signal', 'parodontax', 'meridol', 'απολυμαντικο στοματ'] },
      { id: 'hair', label: 'Μαλλιά', terms: ['μαλλ', 'μασκα μαλ', 'keratin', 'κερατιν', 'hair', 'σαμπουαν', 'shampoo', 'conditioner', 'μαλακτικ', 'βαφη', 'βαφες', 'koleston', 'excellence', 'nutrisse', 'palette', '=λακ=', 'styling', 'κερι μαλλ', 'ζελε μαλλ', 'αφρος μαλλ', 'pantene', 'head & shoulders', 'head&shoulders', 'elvive', 'garnier fructis', 'syoss', 'schwarzkopf', 'wella', 'taft', 'gliss', 'herbal essences', 'dove care', 'alfaparf', 'kerastase', 'κερατιν', 'elnett', 'studio line', 'κλαμερ', 'ogx', '=λακα'], leaves: [
        { id: 'shampoo', label: 'Σαμπουάν', terms: ['σαμπουαν', 'shampoo', '=shamp', 'σαμπ.', 'wash & go', '~classic clean', '~orzene', '~marseillais'] },
        { id: 'colour', label: 'Βαφές', terms: ['retouch', 'βαφη', 'βαφες', '~color', '~colour', 'koleston', 'excellence', 'nutrisse', 'palette', 'casting', '~βαμμ', 'απόχρωσ', 'αποχρωσ', 'olia', 'prodigy', 'syoss color', '~ριζες', 'oxycream', 'ντεκαπαζ', 'brow tint', 'oleo intense', 'σαντρε', 'ξανθηντικ', '=ξανθο', '=καστανο'] },
        { id: 'styling', label: 'Styling', terms: ['=λακ=', '=λακα', 'ζελε', '=gel', 'wax', 'κερι', 'mousse', 'αφρος', '~spray', '~σπρει', '~σπρευ', 'styling', 'taft', 'paste', 'πηλος', 'pomade', 'strong hold', 'βουρτσ', 'χτεν', 'klamer', 'κλαμερ', 'λαστιχ', 'τσιμπιδ', 'φουρκετ', 'κοκκαλακ', 'κοκαλακ', 'σουρα μαλλ', 'στεκα', '=κλιπ', 'πιρουνα', 'hairspray', 'τζελ', 'θερμοπροστ', 'heat slayer', 'curl & waves', 'wellaflex', 'surfer gum', 'παστα μαλλ', 'παστα διαμορφ', 'volume powder', 'powderfull', 'pre-styler', 'grooming', 'φορμαρισμ', 'φριζαρισμ', 'elnett'] },
        { id: 'conditioner', label: 'Μαλακτική & μάσκες', terms: ['μαλακτικ', 'μαλακ.', 'conditioner', 'μασκα', 'mask', 'κρεμα μαλλ', 'κρεμα αναδομ', 'pantene κρεμα', '~leave in', '~leave-in', 'balm'] },
        { id: 'treatment', label: 'Θεραπείες', terms: ['αμπουλ', 'serum', 'ορος', '=λαδι', '=ελαιο', '=oil', 'θεραπει', 'treatment', 'λοσιον', 'tonic', 'αντιτριχοπτ', 'αμπουλες', 'σιλικον', 'activator', '~περιποιηση'] },
      ], other: 'Άλλα για τα μαλλιά' },
      { id: 'women', label: 'Γυναικεία φροντίδα & πρόσωπο', terms: [
        'σερβιετ', 'ταμπον', 'always', '=ob', 'o.b.', 'carefree', 'μακιγιαζ', 'κρεμα προσωπ', 'προσωπ', 'face', 'ντεμακιγ', 'demaquill',
        'micellar', 'μικυλλ', 'μασκαρα', 'mascara', 'κραγιον', 'lipstick', 'βερνικ νυχ', 'ασετον', 'αποτριχ', 'veet', 'ευαισθ περιοχ',
        'intimate', 'σερβιετακ', 'make up', 'makeup', 'foundation', '=ματιων', 'χειλ', 'νυχ', 'toner', 'cleansing', 'αντιρυτιδ', 'anti age', 'anti-age', '=ματια', 'nivea q10', 'maybelline', 'concealer', 'liner', 'σκιων', '=lip', 'serum', '=ορο', 'micellair', 'patches', '=mask', 'μασκα προσ', 'liposan', 'labello', 'lip balm', 'everyday', 'libresse', '=σερβ', 'ακρατει', 'tena', 'l\'oreal paris', 'garnier', '=βαμβακι', 'ντεμακ', 'γυναικειο αρωμα', 'ανδρικο αρωμα', 'parfum', 'κολωνια', 'eau de'] },
      { id: 'body', label: 'Σώμα', terms: [
        'σωμα', 'body', 'αφρολουτρ', '=αφρολ', '=αφρ/τρο', '=αφρον.', 'shower', 'αφρος μπαν', 'bath', 'αντηλιακ', 'spf', 'μαυρισμ', 'αποσμητ', 'deo', 'roll on',
        'antiperspir', 'αποσμ', 'σαπουν', 'soap', 'αντισηπτ', 'handwash', 'χεριων', 'γαλακτωμα', 'lotion', 'ενυδατ', 'βαζελιν', 'vaseline',
        'dettol', 'rexona', 'axe', 'palmolive', 'nivea', 'dove', 'fa ', '=lux=', 'johnson', 'marseillais', 'marsellais', '?κρεμα', '?~cream'], leaves: [
        { id: 'sun', label: 'Αντηλιακά', terms: ['αντηλιακ', 'spf', '=sun=', 'sunscreen', 'suncare', 'μαυρισμ', 'after sun', '=tan=', 'tanning', 'αυτομαυρ', 'solar'] },
        { id: 'deo', label: 'Αποσμητικά', terms: ['αποσμ', 'αποσ/κο', 'αποσ.', 'deo', 'roll on', 'roll-on', 'antiperspir', 'αντιιδρωτ', '~axe', '~rexona', '~black & white', '~fresh sensation'] },
        { id: 'soap', label: 'Σαπούνια & αντισηπτικά', terms: ['σαπουν', 'κρεμοσ.', 'κρεμοσαπ', 'κρεμοσπουν', 'κρεμ/νο', '=κρ/νο', 'soap', 'αντισηπτ', 'handwash', 'hand wash', 'απολυμαντικ', 'καθαριστικο χεριων', 'καθαρισμου χεριων', 'wet hankies', '~αντιβακτηρ', '~μαντηλακ', '~wipes', '~χεριων', '~=κρεμ.', '~dettol'] },
        { id: 'moist', label: 'Ενυδάτωση', terms: ['κρεμα σωματ', 'κρεμα χεριων', 'κρ. χεριων', 'κρ.χεριων', 'hand cream', 'κρεμα ποδιων', 'γαλακτωμα', 'γαλακτ.', 'lotion', 'body milk', 'b.milk', 'λοσιον', 'ενυδατ', '~κυτταριτιδ', 'slim gel', 'body butter', 'body oil', 'ορος σωματ', '~κρεμα', '~cream', '~creme', 'λαδι σωματ', 'βαζελιν', 'vaseline', 'μασκα ποδιων', 'απολεπισησ ποδ', 'pedi mask', 'nivea body', 'body jelly', 'soothing gel'] },
        { id: 'wash', label: 'Αφρόλουτρα', terms: ['αφρολουτρ', 'αφροντουσ', '=αφρολ', '=αφρ/τρο', '=αφ/τρο', '=αφρ.', '=ντουσ', 'κρεμοντουσ', 'shower', '=sh gel', '=sh.gel', '~=bath', 'αφρος μπαν', '~3in1', '~3σε1', '~3 σε 1', '~scrub', '~απολεπιστ'] },
        { id: 'sponge', label: 'Σφουγγάρια μπάνιου', terms: ['σφουγγαρ', 'σπογγ', '=λουφα', '=λυφι', 'lifi', 'τουλι', 'γαντι μπανι', 'γαντι απολεπ', 'γαντια απολεπ', 'τριφτησ', 'βουρτσα πλατ', 'ελαφροπετρ'] },
        { id: 'mist', label: 'Body mist & αρώματα σώματος', terms: ['~=mist', '~αρωμα σπρ', '~αρωματικο σπρ', '~σπρευ σωματ', '~σπευ σωματ', '~σπρει σωματ', '~αρωμα σωματ'] },
      ], other: 'Άλλα για το σώμα' },
      { id: 'shave', label: 'Ξύρισμα & ανδρική φροντίδα', terms: ['ξυρ', 'gillette', 'razor', 'after shave', 'aftershave', 'shave', '=bic=', 'wilkinson', '=ανδρ', '=αντρικ', '=men', 'for men', '=γενει'] },
      // Adult incontinence (stores file it under baby goods; baby excludes it).
      { id: OTHER, label: 'Άλλα', terms: ['πανεσ ενηλικ', 'πανα ενηλικ', 'ενηλικων', 'ακρατει', '=tena', 'hansaplast', 'επιδεσμ', 'επιθεμα', 'εσωρουχο μιασ', 'εσωρουχα μιασ'] },
    ], fallback: OTHER,
  },
  {
    id: 'home', label: 'Καθαριότητα & Σπίτι', subs: [
      { id: 'insects', label: 'Εντομοκτόνα', terms: ['μυγοπαγιδ', 'εντομ', 'κουνουπια', 'κουνουπιω', 'κουνουπικ', 'κουνουπιερ', 'κατσαριδ', 'raid', 'μυρμηγκ', 'baygon', 'σκοροκτον', '=σκορο', '=σκορω', 'aroxol', 'φιδακ', 'ταμπλετες κουνουπ', 'insect', 'μυγοκτον', 'ποντικ', 'autan', 'off!', 'ναφθαλιν', '=απωθητικο'] },
      { id: 'paper', label: 'Χαρτικά', terms: ['=χαρτι=', '=χαρτια', '=χαρτινα=', '=χαρτινεσ', 'χαρτομαντ', 'χαρτοπετσετ', 'ρολο κουζ', 'ρολο υγει', 'χαρτι κουζ', 'χαρτι υγει', 'tissue', '~zewa', '~softex', '~kleenex', '~endless', 'χαρτοβαμβακ', 'υγρα μαντηλ', 'χαρτοπ', 'χειροπετσετ'] },
      { id: 'kitchen', label: 'Κουζίνα & πιάτα', terms: ['οδοντογλυφ', '=πιατ', 'πλυντηριου πιατ', 'finish', 'fairy', 'σφουγγαρ', 'σκουριν', 'λιποκαθαρ', 'αλουμινοχαρτ', 'μεμβραν', 'σακουλεσ', 'σακουλα απορ', 'σακουλα αποθηκ', 'σακουλα φυλαξ', 'ψησιμ', '?φουρνου', 'παγοκυψελ', 'λαδοχαρτ', '?κουζιν', 'πλυντηριο πιατ', 'αλατι πλυντ', 'λαμπρυντ', 'sun ', 'dishwash', 'συρματακι', 'σακοι απορ', 'σακοσ απορ'], other: 'Άλλα για την κουζίνα', leaves: [
        { id: 'dishwasher', label: 'Πλυντήριο πιάτων', terms: ['πλυντηριο πιατ', 'πλυντηριου πιατ', 'πλυντυριου πιατ', 'πλυντ.πιατ', 'πλυντ. πιατ', 'ταμπλετ', 'caps', 'αλατι πλυντ', 'λαμπρυντ', 'dishwash', 'finish', 'somat', 'calgonit', 'all in 1', 'all in one', 'καψουλ'] },
        { id: 'sponges', label: 'Σφουγγάρια & βούρτσες', terms: ['σφουγγ', 'σφουγκ', 'σκουριν', 'συρμα', '~scotch', '~wettex', 'spontex', 'σπογγο', '=βουρτσα', '=βουρτσεσ', '=λολα', 'ατσαλομαλλ', 'σπιρπολ', 'scourer', 'ρολακι', 'grillmax', '=scrub', 'νεροχυτ', 'πετσετακι κουζ', 'πετσετακια κουζ', 'μικροιν', 'μικροϊν'] },
        { id: 'dishes', label: 'Υγρό πιάτων', terms: ['υγρο πιατ', 'υγρο για πιατ', 'απορρυπαντικο πιατ', 'απορρυπαντικο για πιατ', 'απορρυπαντικο χεριου', 'πλυσιμο πιατ', 'πιατων', 'fairy', 'dreft', '=sun ', '~=ava='] },
        { id: 'party', label: 'Μίας χρήσης & πάρτι', terms: ['οδοντογ', 'οδοντ/δεσ', 'οδ/δεσ', '=πιατο=', '=πιατα=', '=πιατακ', 'ποτηρι', 'ποτηρακ', '=ποτ.', 'κυπελ', '=κυπ.', '=μπολ=', '=μπωλ=', 'κουταλι', 'κουταλακ', 'πιρουν', 'πηρουν', 'μαχαιρι', 'τραπεζομαντ', 'τραπ/λο', 'τραπεζ/λ', 'καλαμακ', 'γενεθλ', 'κερακι αριθμ', 'κερια τυπ', 'γιρλαντ', 'κονφετ', 'confetti', 'σερπαντιν', 'καραμουζ', 'καπελ', 'μπαλον', 'παρτυ', 'party', 'birthday', '=pick', 'fingerfood', 'δαντελ', 'ξυλακια', '=sticks', 'ομπρελιτσ', 'νερομπομπ', 'banner', 'σουβερ', 'γυαλια', '=chopsticks', 'ποτηρ.', 'decorata', 'lariplast', 'λαριπλαστ', 'σπαθακ', 'πυρσ'] },
        { id: 'wrap', label: 'Αλουμινόχαρτο & σακούλες', terms: ['=τσαντεσ', 'παγοκυψ', 'παγοθηκ', 'σακ.απορ', 'σακ. απορ', 'σακ.ψυγ', 'σακουλα', 'σακουλεσ', 'καλυμματα τροφ', 'καλυμμα τροφ', 'alutray', 'foodbags', '=αλουμ.', 'σκευη τροφ', 'σκευη αλουμ', 'σκευη φαγ', 'σκευη pp', 'σκευοσ', '=wrap', 't-handle', 'θηκεσ κεικ', 'θηκεσ για κεκ', 'φορμεσ κεικ', 'φορμακια', 'αλουμινοχαρτ', 'αλουμινιο', 'μεμβραν', 'λαδοχαρτ', 'λαδοκολλ', 'αντικολλητικ', 'αντ/τικ', 'απορ/των', 'θηκεσ cupcake', 'baking paper', 'σακουλεσ', 'σακουλα απορ', 'σακουλα αποθηκ', 'σακουλα φυλαξ', 'σακοι απορ', 'σακοσ απορ', 'ψησιμ', 'ταψακ', 'ταψι', '=zip', 'σελοφαν'] },
        { id: 'clean', label: 'Καθαριστικά κουζίνας', terms: ['φουρν', 'εστι', 'λιποκαθαρ', 'λιποδιαλ', 'λιπη', 'κεραμικ', 'κεραμ.', 'καθαρισμ', 'καθαριστ', 'αλατων', '=grill', 'απορροφητηρ', 'ξυστρα', 'power & pure'] },
      ] },
      { id: 'laundry', label: 'Ρούχα', terms: ['cajoline', 'χρωμοπαγιδ', 'colour catcher', 'color catcher', 'απορρυπ', 'απορυπ', '=ρουχ', 'πλυντηριο ρουχ', 'αποσκληρυντ', 'υγρο πλυντηρ', 'μαλακτικ', 'ariel', 'skip', 'persil', 'dixan', 'soupline', 'vanish', 'λεκε', 'σιδερ', 'ενισχυτ', 'λευκαντ', 'omino bianco', 'tide', 'lenor', 'comfort', 'klinex ρουχ', 'calgon', 'ασπρα ρουχ', 'πλυσιμ', 'μανταλακ', 'σκονη πλυντηρ', 'αποσκληρυνσ', 'διχτυ πλυντ'], other: 'Άλλα για τα ρούχα', leaves: [
        { id: 'drying', label: 'Άπλωμα, σιδέρωμα & φύλαξη', terms: ['μανταλακ', 'απλωστρ', 'κρεμαστρ', 'σιδερωστρ', 'σιδεροπαν', 'πανι σιδερ', 'σακουλεσ', 'σακκουλεσ', 'σακουλια', 'σακουλα φυλ', 'σακουλα αποθ', 'θηκη', 'διχτυ', 'κολλαρισμ', 'κολλα σιδερ', 'σχοινι', 'συρματοσχ', '=merito', '=κολλα', 'σακοι ρουχ', 'καλαθι ρουχ', 'καλαθι πλυμ', 'βουρτσα ρουχ', 'κουτι αποθηκ', '=αγκιστρ', 'σακουλα χαλ', 'σπαγγοσ', 'καλυμμα πλυντ', '~σιδερωμα', '~=λεβαντα=', '~αρωματικα λεβαντ'] },
        // First match wins: a softener or a stain remover in powder is not «Σκόνη ρούχων».
        { id: 'machine', label: 'Για το πλυντήριο', terms: ['calgon', 'αποσκληρυντ', 'αποσκληρυνσ', 'καθαριστικο πλυντηρ', 'καθαριστικο για πλυντηρ', 'καθαρισμου πλυντηρ', 'απολυμαντικο πλυντ', 'απολυμαντικο για πλυντ', 'καθ. υγ. πλυντ', 'αλατων', 'ατμοσιδερ'] },
        { id: 'softener', label: 'Μαλακτικό ρούχων', terms: ['μαλακτικ', 'μαλ/κο', 'συμπ.μαλ', '~soupline', '~lenor', '~comfort', 'softener', '~cajoline', 'αρωματικο ρουχ', 'αρωμα ρουχ', 'αρωματικα φακελ', 'αρωματικο φακελ', '~φακελακι', 'ενισχυτικο αρωμ'] },
        { id: 'stains', label: 'Λεκέδες & λεύκανση', terms: ['vanish', 'λεκε', 'λευκαντ', 'λευκανσ', 'ενισχυτ', '=oxi', 'ξεβαφ', 'χρωμοπαγιδ', 'χρωμοφυλακ', 'χρωμοκυνηγ', 'χρωμοσυλλ', 'παγιδευ', 'colour catcher', 'color catcher', 'διαβολακ', '=shout', 'stain remover', 'σοδα πλυσ', 'quick white', 'απολυμαντικο ρουχ', 'απολυμαντικο για ρουχ', 'απολυμαντικο spray υφασμ', 'στεγνο καθ'] },
        { id: 'capsules', label: 'Κάψουλες ρούχων', terms: ['καψουλ', 'kαψουλ', 'caps', 'pods', 'ταμπλετ', '=tabs'] },
        { id: 'powder', label: 'Σκόνη ρούχων', terms: ['σκονη', 'powder'] },
        { id: 'liquid', label: 'Υγρό ρούχων', terms: ['υγρο', 'yγρο', '=υγ.', 'liquid', '=gel', 'τζελ'] },
      ] },
      { id: 'bath', label: 'Μπάνιο', terms: ['=μπανι', '=wc', 'τουαλετ', 'λεκαν', 'αλατων', 'αποφρακτ', 'σιφωνι', 'μουχλ', 'harpic', 'domestos', 'duck', 'καζανακ', 'πιγκαλ'] },
      { id: 'clean', label: 'Γενικό καθάρισμα & αρώματα', terms: [
        'καθαριστ', 'καθαρισμο', 'καθαρισμ.', 'πατωματ', 'τζαμ', 'χλωρ', 'απολυμαντ', 'αρωματικ', 'air wick', 'airwick', 'glade', 'ambi pur',
        'γυαλιστ', '=πανακ', '=πανι', 'σφουγγαριστρ', 'σφουγγαρ', 'γαντια', 'απιονισμεν', 'υποδηματ', 'sneaker', 'αυτοκινητου', 'σακουλεσ σκουπ', 'σκουπιδ', 'κρεμα καθαρ', 'cif',
        'ajax', 'klinex', 'dettol', 'swiffer', 'wettex', 'vileda', 'σπογγοπετσ', 'αφυγραντ', 'υγρασι', 'ρεσω', 'αρωματικο κερι',
        'οινοπνευμ', 'αμμωνι', 'σαπουνι πρασ', 'πρασινο σαπουν', 'ξυδι λευκ',
        '=φαρασι', '=φαρασακι', '=duster', 'κονταρι σκουπ', 'κονταρι σφουγ', 'κονταρι μεταλ', 'αποχνουδωτ', 'ξειδωτεσ επιφ', 'πολυπετσετ', '=λιβανι=', 'μοσχολιβαν'] },
    ], fallback: 'clean',
  },
  {
    id: 'baby', label: 'Βρεφικά', face: { sub: 'nappies', words: ['=πανεσ'] }, exclude: ['ακρατει', 'tena', 'ενηλικ', '=σκυλ', '=γατ'], subs: [
      { id: 'wipes', label: 'Μωρομάντηλα', terms: ['μωρομαντ', 'wipes', 'υγρα μαντηλ', 'μαντηλακ'] },
      { id: 'nappies', label: 'Πάνες', terms: ['=πανα=', '=πανες', 'pampers', 'babylino', 'huggies', 'pants', 'βρακακ', 'nappies', 'diaper'] },
      { id: 'food', label: 'Βρεφικές τροφές', terms: [
        'βρεφικ', 'νηπιακ', 'sanilac', 'γαλα παιδικ', '=γαλα 1', '=γαλα 2', '=γαλα 3', 'φρουτοκρεμ', 'φρουτοπουρ', 'φρουτοπολτ', 'παιδικη τροφ', 'babyfood', 'baby food', '=nan', 'almiron',
        'frezylac', 'humana', 'bledina', 'hipp', 'gerber', 'φαριν λακτε', 'nutricia', 'aptamil', 'novalac', 'similac', 'optipro', 'organix', 'holle', 'frisogrow', 'neslac', 'κρεμα για μωρ', 'για βρεφ'] },
      { id: 'care', label: 'Βρεφική φροντίδα', terms: [
        'βρεφ', 'baby', 'μωρου', 'chicco', 'πιπιλ', 'μπιμπερο', 'κρεμα αλλαγ', 'συγκαμα', 'sudocrem', 'mustela', 'bebe'] },
    ], fallback: 'care',
  },
  {
    id: 'pets', label: 'Κατοικίδια', locked: true, exclude: ['ψαροκροκετ', 'τυροκροκετ'], subs: [
      { id: 'cat', label: 'Γάτα', terms: ['=γατ', '=cat=', '=cats=', 'whiskas', 'felix', 'friskies', '?gourmet', 'sheba', 'αμμος', 'kitten', 'catsan', 'perfect fit cat'] },
      { id: 'dog', label: 'Σκύλος', terms: ['σκυλ', '=dog', 'pedigree', 'chappi', 'frolic', 'puppy', 'cesar', 'dentastix'] },
      { id: OTHER, label: 'Άλλα κατοικίδια', terms: [] },
    ], fallback: OTHER,
  },
];

// Department (lib/categories) → group, and the keyword splits that send part
// of a department to another group (checked first, in order).
const DEPT_GROUP: Record<string, string> = {
  'Φρούτα & Λαχανικά': 'fresh',
  'Κρέας & Ψάρι': 'meat',
  'Γαλακτοκομικά & Είδη Ψυγείου': 'dairy',
  'Τυριά & Αλλαντικά': 'cheese',
  'Σαλάτες & Αλοιφές': 'cheese',
  'Κονσέρβες': 'canned',
  'Αρτοποιία': 'bakery',
  'Κατεψυγμένα': 'frozen',
  'Είδη Παντοπωλείου': 'cooking',
  'Πρωινό & Ροφήματα': 'bakery',
  'Σνακ & Γλυκά': 'snacks',
  'Κάβα': 'drinks',
  'Προσωπική Φροντίδα': 'care',
  'Βρεφικά Είδη': 'baby',
  'Είδη Καθαρισμού & Σπιτιού': 'home',
  'Είδη Κατοικιδίων': 'pets',
};

const SPLITS: { depts: string[]; to: string; terms: string[] }[] = [
  // Before the plain words «ρύζι», «πάστα» and «βρώμη» below: a drink of rice is no rice,
  // a hazelnut paste no pasta.
  { depts: ['Είδη Παντοπωλείου', 'Σνακ & Γλυκά'], to: 'dairy', terms: ['ροφημα ρυζ', 'ροφημα βρωμ'] },
  { depts: ['Είδη Παντοπωλείου'], to: 'bakery', terms: ['παστα φουντουκ', 'παστα φυστικ', 'παστα αμυγδ'] },
  // Coffee, tea, cocoa and juice are drinks here (PosoKanei: Ποτά).
  { depts: ['Πρωινό & Ροφήματα', 'Γαλακτοκομικά & Είδη Ψυγείου', 'Είδη Παντοπωλείου'], to: 'drinks', terms: [
    'καφε', 'coffee', 'nescafe', 'espresso', 'εσπρεσο', 'καψουλ', 'capsul', 'nespresso', 'dolce gusto', 'cappuccino',
    'καπουτσιν', 'freddo', 'φρεντο', 'λουμιδ', '=τσαι', '=tea', 'αφεψημ', 'χαμομηλ', 'ροφημα κακαο', 'κακαο σε σκον', 'cocoa', 'ροφημα σοκολατ',
    'σοκολατα ροφ', 'φασκομηλ', 'τιλιο', '=χυμο', 'φρουτοποτ', 'nutri valley pj', 'juice', 'νεκταρ', 'smoothie'] },
  // Pasta, rice and pulses have their own group.
  { depts: ['Είδη Παντοπωλείου'], to: 'pasta', terms: [
    'ζυμαρικ', 'μακαρον', 'σπαγγετ', 'spaghetti', 'πεννε', 'πενε', 'penne', 'κριθαρακ', 'χυλοπιτ', 'τορτελιν', 'ταλιατελ',
    'tagliatel', '=φιδε', 'λιγκουιν', 'linguin', 'φουσιλ', 'fusill', 'κοφτο', 'βιδε', 'νιοκ', 'gnocchi', 'λαζαν', 'lasagn',
    'noodle', 'νουντλ', 'τραχαν', 'κους κους', 'couscous', 'πλιγουρ', 'κινοα', 'quinoa', 'farfalle', 'rigatoni', 'ριγκατον',
    'πάστα', 'pasta', 'βερμισελ', 'ορζο', 'orzo',
    '=ρυζι', '=ρυζ', 'rice', 'basmati', 'καρολιν', 'νυχακ', 'γλασε', 'αρμπορ', 'parboiled',
    '=φακεσ', '=φακη', 'φασολ', 'ρεβυθ', 'φαβα', 'γιγαντ', 'λουβι', 'οσπρ', 'κουκι', 'μαυρομματ'] },
  { depts: ['Είδη Παντοπωλείου'], to: 'canned', terms: ['=πουρε', 'puree', 'κονσερβ', 'ντολμαδ', 'γιαπρακ', 'ετοιμο φαγ', 'ετοιμο γευμ'] },
  // «Μπουρέκι … & Φέτα / & Μέλι» is a pie, not feta or honey (12-19).
  { depts: ['Τυριά & Αλλαντικά'], to: 'bakery', terms: ['μπουρεκ'] },
  { depts: ['Σνακ & Γλυκά'], to: 'snacks', terms: ['μπαρα σοκολατ', 'μπαρα μαυρησ σοκολατ', 'μπαρα λευκησ σοκολατ', 'μπαρα γαλακτοσ'] },
  { depts: ['Είδη Παντοπωλείου', 'Σνακ & Γλυκά'], to: 'bakery', terms: [
    'μαρμελαδ', '=μελι=', '=μελι ', 'honey', 'πραλιν', 'nutella', 'merenda', 'φυστικοβουτ', 'φιστικοβουτ', 'αμυγδαλοβουτ', 'φουντουκοβουτ', 'κασιουβουτ', 'βουτυρο φυστικ', 'βουτυρο φιστικ', 'βουτυρο αμυγδ', 'βουτυρο φουντουκ', 'βουτυρο κασιου', 'αμυγδαλοπαστ', 'παστα αμυγδ', 'παστα φουντουκ', 'παστα φυστικ', 'ταχιν', 'πετιμεζ', 'κομποστ',
    'δημητριακ', 'corn flakes', 'μουσλι', 'muesli', 'musli', 'granola', 'νιφαδ', 'βρωμ', 'κρουασαν', 'croissant', 'κεικ', 'cake', 'τσουρεκ',
    'βουτημ', 'φρυγαν', 'παξιμαδ', 'μπαρα', 'μπαρες', '=bar=', 'κεκακ', 'μαφιν', 'muffin', 'donut', 'τουρτ', 'stollen', 'panettone', 'πανετον', 'κουραμπι', 'μελομακαρ', 'strudel', 'στρουντελ'] },
  // A nut word with a cooking word is an ingredient («Αλεύρι αμυγδάλου»,
  // «Λάδι καρύδας»), with a drink word a plant drink («Ρόφημα αμυγδάλου»).
  { depts: ['Είδη Παντοπωλείου', 'Σνακ & Γλυκά', 'Πρωινό & Ροφήματα'], to: 'dairy', terms: ['σοκολατουχ', 'γαλα κακαο', 'choco milk', 'chocomilk', 'milko', 'pudding', 'πουτιγκ', 'ροφημα αμυγδ', 'ροφημα φιστικ', 'ροφημα φυστικ', 'ροφημα καρποσ', 'drink eat', 'ροφημα καρυδ', 'ροφημα κασιου', 'ροφημα φουντουκ', 'ροφημα βρωμ', 'ροφημα σογι', 'ροφημα ρυζ', 'φυτικο ροφημα', 'καρυδα ροφημα', 'γαλα καρυδ', 'coconut milk'] },
  { depts: ['Είδη Παντοπωλείου'], to: 'cooking', terms: ['αλευρ', '=λαδι', 'ελαιο', '=oil', 'ζαχαρ', 'sugar', 'κρεμα καρυδ', 'μοσχοκαρυδ'] },
  { depts: ['Είδη Παντοπωλείου'], to: 'snacks', terms: ['κρακερ', 'cracker', 'κριτσιν', 'ξηροι καρπ', 'φυστικ', 'αμυγδαλ', 'κασιου', 'καρυδι', 'τσιπς', 'chips', 'πατατακ', 'σοκολατ', 'μπισκοτ', 'καραμελ', 'χαλβα'] },
  // Tomato tins are cooking basics (PosoKanei: Προϊόντα τομάτας).
  { depts: ['Κονσέρβες'], to: 'cooking', terms: ['τοματ', 'πελτ', 'πασσατ', 'passata', 'σαλτσ', 'sauce'] },
  // Coffee capsules and drinking chocolate filed with the sweets are drinks.
  { depts: ['Σνακ & Γλυκά'], to: 'drinks', terms: ['καψουλ', 'capsul', 'dolce gusto', 'nespresso', 'ροφημα', 'κακαο σε σκον'] },
  // Syrups and pastry cream sold beside the sweets are baking goods.
  { depts: ['Σνακ & Γλυκά'], to: 'cooking', terms: ['σιροπ', 'κρεμα ζαχαροπλαστ'] },
];

// Latin letters that look Greek, typed inside a Greek word («Kάψουλες»,
// «Yγρό», «Mεσογειακά»): read as the Greek letter they look like.
const LOOKALIKE: Record<string, string> = {
  a: 'α', b: 'β', e: 'ε', h: 'η', i: 'ι', k: 'κ', m: 'μ', n: 'ν', o: 'ο', p: 'ρ', t: 'τ', x: 'χ', y: 'υ', z: 'ζ',
};

export function norm(s: string | null | undefined): string {
  return oneAlphabet(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/ς/g, 'σ')
    .replace(/[a-zα-ω]*[α-ω][a-zα-ω]*/g, (w) => (/[a-z]/.test(w) ? w.replace(/[a-z]/g, (c) => LOOKALIKE[c] ?? c) : w));
}

// a-z, 0-9, α-ω: a letter or digit of a word, in a text that went through norm().
const isWord = (c: number) => (c >= 97 && c <= 122) || (c >= 48 && c <= 57) || (c >= 0x3b1 && c <= 0x3c9);
// Where the term starts in the text; -1 = not there.
function compile(term: string): (text: string) => number {
  let t = norm(term.replace(/^[~@?]+/, ''));
  const start = t.startsWith('=');
  const end = t.endsWith('=') && t.length > 1;
  t = t.replace(/^=/, '').replace(/=$/, '');
  if (!start && !end && !/^[a-z0-9]/.test(t)) return (text) => text.indexOf(t);
  // Latin words always start a word: 'bar' must not fire inside «μπάρμπεκιου».
  const lead = start || /^[a-z0-9]/.test(t);
  // Plain searching, no regular expression: a product is held against ~3,000 of these.
  return (text) => {
    for (let i = text.indexOf(t); i >= 0; i = text.indexOf(t, i + 1)) {
      if (lead && i > 0 && isWord(text.charCodeAt(i - 1))) continue;
      const after = i + t.length;
      if (end && after < text.length && isWord(text.charCodeAt(after))) continue;
      return i;
    }
    return -1;
  };
}

// weak: a flavour word ('~'), skipped while product words are tried.
// brand: '@', a brand name (byWord groups only; see BrowseGroup).
// shy: '?', a word that food uses too («κρέμα», «φούρνου», «gourmet»): it does
// not pull a product of a food aisle into a non-food group.
type Compiled = { at: (text: string) => number; weak: boolean; brand: boolean; shy: boolean };
const C = new Map<string, Compiled[]>();
function tests(key: string, terms: string[]): Compiled[] {
  let c = C.get(key);
  if (!c) { c = terms.map((t) => ({ at: compile(t), weak: /^\??~/.test(t), brand: t.startsWith('@'), shy: t.startsWith('?') })); C.set(key, c); }
  return c;
}
const hits = (key: string, terms: string[], text: string, strongOnly = false, fromFood = false) =>
  tests(key, terms).some((t) => !(strongOnly && t.weak) && !(fromFood && t.shy) && t.at(text) >= 0);
// The first place any product word (not a brand) starts in the text; -1 = none.
function firstAt(key: string, terms: string[], text: string, strongOnly: boolean): number {
  let best = -1;
  for (const t of tests(key, terms)) {
    if ((strongOnly && t.weak) || t.brand) continue;
    const i = t.at(text);
    if (i >= 0 && (best < 0 || i < best)) best = i;
  }
  return best;
}

const INGREDIENT_SPLIT = /\s+(?:με|γεμιστ\S*)\s+/;
// The words before «με»: what it is, not what is in it.
const headOf = (full: string) => `${full.split(INGREDIENT_SPLIT)[0]} `;

// Store items that are not groceries (Lidl's weekly non-food, homeware).
// PosoKanei lists none of these; neither does this tree.
const NEVER_GROCERY = [
  'livarno', 'parkside', 'silvercrest', 'esmara', 'lupilu', 'crivit', 'pepperts', 'ernesto', 'auriol', 'melinera',
  'florabest', 'crelando', 'γραφικησ υλησ', 'ταινια βαφησ', 'μονωτικη ταινια', '=βυσματα=', 'μπλοκ σημειωσ', 'μπλοκ ζωγραφ', 'playtive', 'home comfort', 'artisti italiani', 'viomes', 'chef basics', 'casa basics', "baker's secret",
  'pierre cardin', 'migato', 'carioca', 'sensiplast', 'tronic', 'tabletop', 'φαγητοδ', 'φαγητ/χ', 'γυαλινο δοχει', 'φρυγανιερ', 'σαντουιτσιερ', 'γκριλιερ', 'αναδευτηρ', 'φλογιστρ', 'ζυγαρι', 'στιφτησ ανοξ', 'περιτυλιγμ', '=zenker', 'παραφινελ', 'ξυλοκαρβουν', '=καρβουνα=', '=καρβουνου', 'πυρηνοκαρβ', 'πυρινοκαρβ', 'μπρικετ', 'φωτιστικο λαδι', 'λαδι λαμπ', 'lamp oil', 'karelia', 'τσιγαρ', '=καπνοσ=', 'camping', 'biofyt', 'βιοφυτ',
  'πιστολακ', 'κουρευτικ', 'αεροστοπ', '=καροτσι λαικ', 'φωτοτυπικ', 'χιονοκουβερτ', 'πιατοθηκ', 'δισκοσ σερβιρ', 'ζαρντινιερ', 'λουκετ', 'cristal d', '=hendi', 'κουζινομηχαν', 'γυαλινο σκευ', 'σιδερο ατμου', 'συστημα σιδερ', '=ατμοσιδερο αντικ',
];
// Homeware words. On food they name the pack or the use («Φέτα … Δοχείο», «Πατάτες
// για Τηγάνι», «Τζιν + δώρο Ποτήρι»), so a weighed product with its own word first stays.
const HOMEWARE = [
  'φορμα κεικ', 'φορμα για', 'φορμα μαφιν', 'φορμα ζαχ', '=φορμεσ',   '=πετσετ', 'μαξιλαρ', 'παντοφλ', 'μπλουζ', 'καλσον',
  '=καλτσα', '=καλτσεσ', '=καλτσων', '=καλτσον=', '=καλτσοπαντ', 'δραπαν', 'κατσαβιδ', '=τηγανι=', 'κατσαρολ', 'βαλιτσ', 'σκοινι', 'παιχνιδ', 'κηρομπογ', '=λαμπα', 'λαμπακ',
  'μπαταρι', 'αλκαλικ', 'φορμα ψησ', 'σουρωτηρ', 'λεμονοστιφτ', 'γλαστρ', 'σκουπα stick', 'σκουπα σταχτ', 'ηλεκτ. σκουπ', 'ποτηρ', 'δοχει', 'πιαστρ',
  'ffp2', 'ομπρελ', 'φωτιστ', '=led', 'θερμομετρ', 'πιεσομετρ', 'ζουλιχτ', 'ξυλιν', 'διακοσμ', 'σεντον', 'κουβερτα',
  'παπλωμ', 'μαξιλαροθ', 'μπρελοκ', 'τσαντα', '=κουπα', 'πιατελ', 'μαχαιρ', 'πιρουν', '=κουταλι=', '=κουταλια=', '=κουταλα', '=κουταλεσ', 'κουταλακ', 'κουταλοπ', 'βουρτσα μαλλ', 'καθρεφτ',
  'ρολοι', 'ηλεκτρικ', 'συσκευη', '=καλωδιο', 'φορτιστ', 'ακουστικ', 'βιβλι', 'τετραδ', 'στυλο', 'μαρκαδορ', 'ψαλιδ',
  'κοσμημ', 'γυαλια', 'φουστ', 'παντελον', 'πιζαμ', 'εσωρουχο γυν', 'σορτσ', '=μαγιο=', '=δεντρο', 'μπουφαν', 'παπουτσι', 'σαγιοναρ', 'θυμιαμ', 'λουμιν', 'γκαζ', 'τραπεζομαντ', 'τραπ/λο', 'σανσεβιερ', 'non-woven', 'καρεκλ', 'πολυθρον', 'τραπεζακ', 'παγοθηκ', '=αγκιστρ', 'πενταλ κουζ',
  '=καφετιερα=', 'καφεστια', 'τοστιερ', 'πολυκοπτ', 'βραστηρασ', 'coffee mug', 'τσιμπιδα bbq', 'σπατουλ', '=κορδονια', 'μηχανη espresso', 'φλιτζαν', 'φλυτζαν',
  'κανατα', 'μπουκαλι νερου', 'μπουκαλι λαδιου', 'αντλια λαδιου', 'προσαναμμ', 'προσανναμμ', 'πελλετ', 'μπωλ ζελε', 'βαση για χαρτ', 'αυγοδαρτ', 'διαχωριστησ αυγ',
];
// Groceries that carry such a word: a cleaner for wooden floors, an electric
// toothbrush or air freshener, «Γκαζόζα», the wines «Κούπα» and «Βιβλία Χώρα».
const GROCERY_ANYWAY = /\s(roshen|δωδωνη|φετα τυρι|κολιοσ|kolios|libero|scotch-? ?brite|δεντρολιβαν|σχοινοπρασ|κουπακια (ανανα|ροδακιν|αχλαδ|μηλ|mix|φρουτ|βαφλ)|παν(ι|ακια?) (μικροιν|για ξυλιν)|υγρη πετσετα|πετσετα απορροφ|σακουλ(α|εσ) ηλεκτ|γυαλιστο |καθαριστικ|απορρυπαντ|γυαλιστικ|air ?wick|glade|baygon|aroxol|teza|oral-? ?b|οδοντοβουρτσ|υποσεντον|αρωματικο χωρου|αποσμητικο χωρου|swiffer|vileda|wettex|γκαζοζ|βιβλια χωρα|αλουμινοχαρτ|αρωματικο κερι|αρωματικα κερ|επιδορπιο σε ποτηρ|πραλινεσ σοκολ|(?<!φορμ.*)σοκολατακια|σκευ(οσ|η|ων) αλουμ|(ταψ\S*|φορμ\S*|σκευ\S*) αλουμ.*(τεμ|τμχ|μεριδ|μιασ χρ)|(μοσχο)?θυμιαμα|λουμινι|λουμινακι|πατοι|πατοσ|υποπτερνι|κορδονια|μανταλακι|απλωστρα|κρεμαστρ(α|εσ)\s|σιδερωστρα|σιδεροπανο|θηκη (αποθηκευσησ|φυλαξησ|φυλ\.)|σακουλεσ αποθηκ|eyeliner|οινοπνευμα\s|μασκ(α|εσ) .*(ffp2|μιασ χρησ)|"?(βαλεσ|νταμα|ρηγασ) κουπα)/;
// «Επιτραπέζιο Tapple», not «Επιτραπέζιο νερό».
const BOARD_GAME = /^\s*επιτραπεζιο (?!νερο|αλατι|κρασι|οινο)/;
// A chocolate Santa is a chocolate; a Hello Kitty figure is a toy.
const TOY = /φιγουρ|λουτριν|monsterverse|playmobil|fisher.?price|cookeez|αγιοσ βασιλησ \d+ ?cm/;
const CHOCOLATE = /σοκ|choco|kinder|πραλιν|roshen|αυγο γαλακτ/;
const WEIGHED = /\d\s*(gr|g|γρ|γραμ|kg|κιλ|κιλα|lt|l|λιτ|ml|cl)\b|\d\s*(γρ|κιλ|λιτ)|τιμη κιλου|το κιλο/;
// For one use (plates, cups and cutlery of paper, cane or wood) and for a party: one place, whatever
// they are made of (149 stood with the kitchen, 60 with the paper goods, 90 nowhere, 2026-12-24).
const TABLEWARE = /\s(ποτηρ(ι|ια|ακι|ακια)|ποτ\.|πιατ(ο|α|ακι|ακια)|πιατελ[εα]σ?|κυπ\.|κυπελλ?[οα]|κυπελλ?ακι?α?|μπ[οω]λ(ακι|ακια)?|κουταλ(ι|ια|ακι|ακια)|π[ιη]ρουν(ι|ια|ακι|ακια)|μαχαιρ(ι|ια)|μαχαιροπ[ιη]ρουν\S*|τραπεζομαντ\S*|τραπ\/λ\S*|τραπεζ\/λ\S*)(?![α-ω])/;
const ONE_USE = /χαρτιν|χαρτ\.|μιασ χρησ|ζαχαροκ|β[ιυ]οδιασπ|κομποστοποι|επαναχρησιμ|πολλαπλ\S* χρησ|birthday|γενεθλ|παρτ[υι]\s|party|κοκλικ|κοκλ\.|kokliko|decorata|procos|προκοσ|tefaco|μορνοσ|λαριπλαστ|lariplast|nedelpac|oki doki|ready ?2 ?u|ecocare|next gen|pj masks|sparkl\S* ball|eco friendly|non-?w|πλαστικα\s|τραπεζομαντ\S* πλαστ|(^|\D)([89]|[1-9]\d\d?) ?(τεμ|τμχ|αδα)/;
const FOR_PARTY = /οδοντογ(λυφ|\/)|πυρσ\S* τουρτ|οδ(οντ)?\/δεσ|γιρλαντ|κονφετ|confetti|σερπαντιν|καραμουζ|νερομπομπ|ομπρελιτσ|\sμπαλονι?α?\s|\spicks?\s|fingerfood|κερ(ι|ια|ακι|ακια) (γενεθλ|αριθμ|τυπωμενα)|(καπελ|banner|κουρτιν|γυαλια|προσκλησ|τοπερ|topper)\S* .*(παρτ[υι]\s|party|birthday|γενεθλ|decorata|χαρτιν)|(decorata|κοκλικο|kokliko|procos) .*(καπελ|banner|κουρτιν|σουβερ)|(ξυλακ|καλαμακ|sticks?)\S* .*(σουβλ|bamboo|μπαμπου)|δαντελ(εσ|ενια) .*\d/;
const NOT_PARTY = /σαλαμι|πιατων|πλυντηρ|απορρυπ|καθαρισ|σφουγγ|δωρο|\+ ?\d* ?ποτηρ|κατοικ|σκυλ|\sγατ|μαλλ|inox|ανοξ|πορσελαν|κεραμ|γυαλιν|κρυσταλλιν|καφεσ|οδοντικο νημα|interdental|\stepe\s|αρωματικ|χαρτοπετσ|παγωτ[οα]\s|κιλου|\d\s*(gr|g|γρ|γραμ|kg|κιλ|κιλα)(?![a-zα-ω])/;
const isParty = (full: string): boolean => (FOR_PARTY.test(full) || (TABLEWARE.test(full) && ONE_USE.test(full))) && !NOT_PARTY.test(full);
const FOOD = ['drinks', 'canned', 'snacks', 'bakery', 'pasta', 'cooking', 'cheese', 'dairy', 'meat', 'fresh'];
function nonGrocery(full: string): boolean {
  if (hits('never-grocery', NEVER_GROCERY, full) || BOARD_GAME.test(full) || (TOY.test(full) && !CHOCOLATE.test(full))) return true;
  if (GROCERY_ANYWAY.test(full) || isParty(full)) return false;
  const at = firstAt('homeware', HOMEWARE, full, false);
  if (at < 0) return false;
  if (!WEIGHED.test(full)) return true;
  const before = `${full.slice(0, at)} `;
  return !FOOD.some((id) => GROUP_BY_ID.get(id)!.subs.some((s) => s.terms.length > 0 && hits(`${id}/${s.id}`, s.terms, before)));
}

// What the product IS, before its aisle and its flavour: noodles «Κοτόπουλο»
// stood with the poultry, stock cubes «Ζυμαρικών» with the pasta, a chocolate
// in the shape of a chicken leg with the chicken (2026-12-22). Only words that
// mean one thing in every name; frozen meals keep their own aisle.
// not: other things that carry the word («Πίτσα Σαλάμι»). and: the whole name must have one of
// these too («STR8 … Eau De Toilette» is a man's perfume, «STR8 … Αφρόλουτρο» a shower gel).
const KNOWN: { cat: string; sub: string; terms: string[]; and?: string[]; not?: string[] }[] = [
  // A second pair of eyes (2026-12-25): the shelves the stores' exact aisles confirm taught a plain word
  // count, and every product it would have put elsewhere was read by eye. These stood wrong.
  { cat: 'drinks', sub: 'coffee', terms: ['coffee way', '=στιγμιαιοσ καφ', '=καφεσ φιλτρου', '=καφε φιλτρου'], not: ['παγωτ'] },
  // Words that a shorter word of another shelf stands inside of, or comes before (12-25).
  { cat: 'dairy', sub: 'milk', terms: ['=βουτυρογαλ'], not: ['κεικ', 'μειγμα', 'μιγμα', 'pancake', 'μπισκοτ', 'ψωμ', 'dressing', 'αλευρ', 'γευσ', '=πιτ', 'παγωτ', 'κοτοπουλ'] },
  { cat: 'pasta', sub: 'pasta', terms: ['=χυλοπιτ'], not: ['κοτοπουλ', 'κοκορ', 'μοσχαρ', 'ετοιμ', 'γευμα', 'σουπ'] },
  { cat: 'cheese', sub: 'deli', terms: ['ψαρονεφρι καπνιστ', 'ψαρονεφρι χοιρινο καπνιστ', 'καπνιστο ψαρονεφρι'] },
  { cat: 'cooking', sub: 'baking', terms: ['μαγειρικη σοδα', '=σοδα μαγειρ', '=σοδα φαγητ'], not: ['οδοντ', 'tooth', 'στομα', 'αποσμητ', 'πλυσ', 'πλυντ', 'ρουχ', 'λεκε', 'καθαρ', 'αμμοσ', 'ψυγει', 'κρεμα', 'σπρει', 'υγρο'] },
  { cat: 'drinks', sub: 'soft', terms: ['=tonic water', '=πορτοκαλαδα ανθρακουχ', '=λεμοναδα ανθρακουχ', '=ανθρακουχα πορτοκαλαδ', '=ανθρακουχα λεμοναδ'], not: ['προσωπ', 'face', 'σκονη', 'σιροπ'] },
  { cat: 'cooking', sub: 'spices', terms: ['=μαινταν', '=δυοσμ', '=ανηθ', '=βασιλικ', '=ριγαν', '=θυμαρι', '=δενδρολιβ', '=δεντρολιβ'], and: ['αποξηρ'], not: ['τοματ', 'αφεψ', '=τσαι', 'τυρι', 'ελιεσ', 'παξιμ', 'κρακερ'] },
  { cat: 'fresh', sub: 'veg', terms: ['=μαινταν', '=δυοσμ'], and: ['=ματσακι', '=ματσο', '=φρεσκοσ'], not: ['αποξηρ', 'τριμμ', 'κατεψ', 'σαλτσ', 'αφεψ', '=τσαι', 'τυρι'] },
  { cat: 'drinks', sub: 'tea', terms: ['=τσαι μαυρο', '=μαυρο τσαι', '=τσαι πρασινο', '=πρασινο τσαι'], and: ['=10x', '=12x', '=20x', '=25x', 'φακ', 'πυραμ'], not: ['κρυο', 'ice', 'cool', 'αφρολ', 'σαπουν', 'καψουλ', 'κρεμα', 'σαμπου'] },
  { cat: 'pets', sub: 'cat', terms: ['γατοτροφ'] },
  { cat: 'pets', sub: 'dog', terms: ['σκυλοτροφ', '=masky', '=μασκυ', '=μαsκυ'] },
  // A maker of both: «Friskies Junior Ξηρά Τροφή για Σκύλο» stood under Γάτα by its brand (tester, 2026-12-31).
  { cat: 'pets', sub: 'dog', terms: ['=σκυλο', '=σκυλου', '=σκυλων', '=σκυλουσ'], and: ['friskies', 'purina', 'perfect fit', 'felix', 'gourmet'], not: ['=γατ', '=cat='] },
  { cat: 'dairy', sub: 'eggs', terms: ['=sovimo', 'ασπραδι παστερ', 'ασπραδι νωπ', 'κροκοσ νωπ'], not: ['γιαουρτ', 'ζελε', 'ροφημα'] },
  { cat: 'snacks', sub: 'chocolate', terms: ['=αυγο σοκ', '=αυγο γαλακτ', '=αυγα σοκ', 'παιχνιδοαυγ', '=tabby αυγ'], not: ['παγωτ', 'κρουασαν'] },
  { cat: 'cooking', sub: 'sauces', terms: ['σαλτσα για ζυμαρ', 'σαλτσα για πιτσ', 'σαλτσα ντοματασ για', 'σαλτσα μακαρονια', 'misko σαλτσα', 'chili sauce', 'chilli sauce', '=biffi'], not: ['σοκολατ', 'καραμελ', 'φραουλ'] },
  // Soup to be cooked from a sachet stands with the stock; soup ready to eat with the ready meals.
  { cat: 'cooking', sub: 'stock', terms: ['σουπα', 'σουπεσ', 'quick soup', 'q.soup', '=primerba'], and: ['=knorr', '=maggi', '=calnort', '=bonito', '=vegeta', '=quick soup', 'στιγμησ', '=kikkoman'], not: ['noodles', 'νουντλ'] },
  { cat: 'pasta', sub: 'legumes', terms: ['σουπα οσπρι', '3α σουπα', '3αλφα γιγαντ', '3 αλφα γιγαντ', 'κιμασ σογι', 'σογια κιμα'] },
  { cat: 'canned', sub: 'veg', terms: ['=globus'], and: ['kidney', 'ρεβιθ', 'ρεβυθ', 'mexican', 'μεξικαν'] },
  { cat: 'canned', sub: 'veg', terms: ['ζαναε κρεμμυδ', 'μανιταρια αποξ', 'μανιταρια λεντινουλα αποξ', 'αποξηραμενα μανιτ'] },
  { cat: 'canned', sub: 'fish', terms: ['=wiko φιλετα', 'αντσουγι', 'αντζουγι', 'αντζουγα φιλ', 'γαυροσ μαριν', 'αργω σαρδελ', 'trata μοσχ'], not: ['τιμη κιλου', 'ελιεσ', 'πιτσα', 'σαλτσα', 'παστα'] },
  { cat: 'cooking', sub: 'spices', terms: ['μιγμα μπαχαρ', 'μειγμα μπαχαρ'] },
  { cat: 'cooking', sub: 'spices', terms: ['=wiko'], and: ['τριφτη', 'μπαχαρ'] },
  { cat: 'cooking', sub: 'spices', terms: ['=mc cormick', '=mccormick', 'σκορδο πουδρα', 'κακουλε'], not: ['καφε', 'coffee', 'τσαι'] },
  { cat: 'cooking', sub: 'olives', terms: ['παστα ελιασ', 'παστα πρασινησ ελι', 'παστα πρασινη ελι', '=καπαρη='], not: ['πιτσα', 'σαλτσα', 'κριτσιν', 'κρακερ', 'παξιμ', 'τονο', 'σαλατα', 'ψωμ'] },
  { cat: 'cooking', sub: 'olives', terms: ['γλυκεσ πιπεριεσ', 'almito'], and: ['κρεμα τυρι', 'γεμιστ', 'τυρι'] },
  // One jar of roasted peppers stood on two shelves; most stores keep it with the pickles.
  { cat: 'cooking', sub: 'olives', terms: ['=πιπεριεσ=', '=πιπερια='], and: ['ψητ', 'ψημεν', 'σε αλμη', '=βαζο', '=φιλεντεμ', '=ζαναε', '=zanae'],
    not: ['κατεψ', 'κτψ', 'κιλου', 'σαλτσα', 'παστα', 'dip', 'χουμ', 'humm', 'τυρι', 'σαλατα', 'τσιπσ', 'κριτσιν', 'κρακερ', 'παξιμ', 'λουκαν', 'κιμα', 'μπιφτεκ', 'αλλαντικ', 'σαλαμι', 'πιτα', 'πιτσα', 'πεστο', 'ντιπ', 'σκον', 'τριμμ', 'αλεσμ', 'μυλοσ', '=μιχ', '=mix', 'κοκκοι', 'σπυρι'] },
  { cat: 'cooking', sub: 'olives', terms: ['πιπεροριζα πικλ', 'πικλα πιπεροριζ', 'τζιντζερ πικλ', 'πικλα τζιντζερ', 'pickled ginger', 'sushi ginger', 'σουσι τζιντζερ', 'παστα λιαστη', 'παστα γλυκοπικαντ'] },
  { cat: 'cooking', sub: 'olives', terms: ['=παντζαρι', '=πατζαρι'], and: ['σε αλμη', '=βαζο', '=εδεμ', '=royal', 'στρ.', 'ολοκληρα 500γρ'], not: ['ατμο', 'χυμο', 'κριτσιν', 'χουμ', 'dip', 'βιολογικ', 'bio'] },
  { cat: 'cooking', sub: 'olives', terms: ['=σολωμοσ'], and: ['σε αλμη'] },
  { cat: 'canned', sub: 'veg', terms: ['καρδιεσ αγγιν'] },
  { cat: 'cooking', sub: 'olives', terms: ['αγγουρακι'], and: ['σε αλμη', 'βαζο', '=bazo', 'τουρσ', 'στρ.', 'σ.β.'], not: ['tabby', 'σοκολ', 'σαλατα'] },
  { cat: 'home', sub: 'paper', terms: ['=ρ.υ.', '=ρ.υγειασ', '=ρ. υγειασ'] },
  { cat: 'cooking', sub: 'baking', terms: ['=ροδονερο', '=ανθονερο', '=ροδοσταμο'], not: ['προσωπ', 'λοσιον', 'ντεμακ', 'micell', 'φασεων', 'καθαρισμ', 'λουκουμ', 'σαπουν', 'αφρολ', 'κρεμα', 'tonic', 'τονωτ'] },
  { cat: 'cooking', sub: 'baking', terms: ['=αμμωνια'], and: ['σκονη', 'φακ', '28γρ', '28 γρ', '30gr', '30γρ'], not: ['τζαμ', 'καθαρισ', 'βαφη', 'bite'] },
  { cat: 'cooking', sub: 'baking', terms: ['ζελε κερασ', 'ζελε αναν', 'ζελε ροδακιν', 'ζελε φραουλ', 'ζελε πορτοκ', 'ζελε λεμον', 'ζελε μπαναν', 'ζελε ροδι'], and: ['14.5', '14,5', '200g', '2x100', 'σκονη'], not: ['καραμελ', 'ζαχαρωτ', 'επιδορπ', 'κεσε'] },
  { cat: 'cooking', sub: 'baking', terms: ['σιροπι κοκτ', 'σιροπι σφεν', 'σιροπι ρυζ', 'σιροπι κερασ', 'σιροπι γλυκοζ', 'κρεμα στιγμησ', '=βαφη αυγ', '=βαφεσ αυγ', 'ανατολη βαφη'] },
  { cat: 'cooking', sub: 'baking', terms: ['κρεμα καραμελε'], and: ['112', '114', '2kg', '2 kg'] },
  { cat: 'cooking', sub: 'baking', terms: ['κερασακι'], and: ['κοκτ', 'ζαχαροπλ'] },
  { cat: 'dairy', sub: 'desserts', terms: ['στεργιου ζελε', 'γαλακτοκεικ'] },
  // Strained like yogurt, with vegetable fat: «ιδανικό για τζατζίκι» says the bucket.
  { cat: 'dairy', sub: 'yogurt', terms: ['=ταβερνακι', 'εδεσμα perla'] },
  { cat: 'cooking', sub: 'other', terms: ['=old el paso', '=el sabor', 'meal kit'], and: ['=kit=', 'taco shells'] },
  { cat: 'bakery', sub: 'pastry', terms: ['=cake bar', 'swiss roll', '=πορτοκαλοπιτ', '=μηλοπιτ', '=καρυδοπιτ', 'κουλουρια αμυγδ', 'κουλουρια γλυκ', 'κουλουρια κομματ', 'κουλτουρακι', 'αλλατινη κεικ', 'mr.brownie', 'mr brownie', 'lacta brownie κεικ', 'soft brownies'],
    not: ['τσαι', 'αφεψ', 'καφε', 'γευσ', 'παγωτ', 'ροφημ', 'μειγμα', 'μιγμα', 'γιαουρτ', 'κατεψ', 'κτψ', 'αλευρ', 'επιδορπ'] },
  { cat: 'snacks', sub: 'biscuits', terms: ['μπισκοτα πρωτ', 'μπισκοτο πρωτ', 'μπισκοτα soft', 'δερμισησ μπισκοτ', 'gullon μπισκοτα', 'βιολαντα μπισκοτ', '=gingerbread house', '=gingerbread cookie'], not: ['σκυλ', 'βρεφ', 'παγωτ', 'χαρτοπ', 'σαπουν', 'latte', 'φιγουρα', 'κερι'] },
  { cat: 'baby', sub: 'food', terms: ['βρεφικη κρεμα', 'hipp φρουτ', 'hipp παιδικα', 'hipp bircher'], not: ['συγκαμ', 'ενυδατ', 'σωματ', 'προσωπ', 'μπανι', 'μαλλ', 'χεριων', 'αλλαγησ', 'πανασ'] },
  { cat: 'baby', sub: 'care', terms: ["calm n' care", 'calm n care'], and: ['δισκοι'] },
  { cat: 'bakery', sub: 'cereal', terms: ['=slim & fit', '=slim&fit', 'honey rings', 'farmer choco balls'], not: ['γαλα', 'τυρι', 'γιαουρτ', 'μπαρ', 'ψωμ'] },
  { cat: 'bakery', sub: 'bars', terms: ['naturals crunchy', '=protein bars'], not: ['μειγμα'] },
  { cat: 'meat', sub: 'meat', terms: ['=ζαρκαδ', 'πανσετακι μαριν', 'μπουτακι αρνι', 'ρολο καπνιστο εκτρεφ'], not: ['λουκανικ', 'σκυλ', 'γατ', 'κατεψ', 'κτψ'] },
  { cat: 'meat', sub: 'poultry', terms: ['=mimikos', '=μιμικοσ'], not: ['αυγ', 'κατεψ', 'κτψ', 'αλλαντικ', 'φετεσ', 'σαλαμι', 'παριζ'] },
  { cat: 'cheese', sub: 'deli', terms: ['=μπεικον καπν', 'beretta χοιρινη πανσετα', 'γευσεισ πικ νικ', 'σαλαμι ουγγαρ'], not: ['τσιπσ', 'κρακερ', 'πιτσα', 'σαντουιτσ'] },
  { cat: 'canned', sub: 'meals', terms: ['beretta sandwich', 'beretta club', 'fresco sandwich', 'panini σαντουιτσ', '=παλιρροια', '=paliria', 'ζαναε φασολ', 'viva la mamma & go'], not: ['αμπελοφ', 'πολτοσ', 'πελτε', 'τοματακι', 'πιπεριεσ'] },
  { cat: 'canned', sub: 'meals', terms: ['=ζαναε'], not: ['κρεμμυδ', 'πιπερι', 'αμπελοφ', 'πολτ', 'πελτ', 'τοματ'] },
  { cat: 'canned', sub: 'meals', terms: ['=chef select'], and: ['γεμιστη μπαγκ', 'σαντουιτσ', 'sandwich'] },
  { cat: 'canned', sub: 'meals', terms: ['panini κουλουροψωμ', 'panini τορτιγια', 'φρατζολακι παριζα', 'ψωμι μπιφτεκι'] },
  { cat: 'canned', sub: 'meals', terms: ['νουντλ', 'τσιπουρα φιλετο', 'πατατεσ φουρνου'], and: ['παραγωγησ μασ'] },
  { cat: 'canned', sub: 'meals', terms: ['αραβικη πιτα'], and: ['τονοσαλ', 'κοτοσαλ'] },
  { cat: 'canned', sub: 'meals', terms: ['=γιγαντεσ'], and: ['με σαλτσα', 'σε σαλτσα'] },
  { cat: 'fresh', sub: 'salads', terms: ['salatiko', 'σαλατα caesar', 'ετοιμα γευματα σαλατα', 'σαλατα σπιρτοζα', 'μαυροματικα σαλατα', 'σαλατα γευμα', 'σαλατα κοτοπουλο τυρι', 'μακαρονοσαλατα κοτοπ'], not: ['dressing', 'σωσ', 'σαλτσα'] },
  { cat: 'fresh', sub: 'salads', terms: ['=σαλατα κινοα', '=σαλατα ζυμαρικ'], and: ['παραγωγησ μασ'] },
  { cat: 'cheese', sub: 'dips', terms: ['υφαντησ χτυπ', 'gaea κοπαν', 'πιτενησ τονοσ'] },
  { cat: 'dairy', sub: 'milk', terms: ['arla protein protein shake', 'don simon σογια'] },
  { cat: 'dairy', sub: 'yogurt', terms: ['=activia', 'δελτα advance κολοκ'], not: ['κεφιρ'] },
  { cat: 'dairy', sub: 'butter', terms: ['βουτυρο προβειο'] },
  { cat: 'home', sub: 'laundry', terms: ['=αρκαδι'], and: ['πλακεσ', 'πλακα', '2x220', '2χ220', '4x150', '4χ150', '4x125'], not: ['υγρο', 'κρεμοσ', 'babycare', 'baby care'] },
  { cat: 'home', sub: 'kitchen', terms: ['αποσμητικο πλυντ', 'αντικολλητικο χαρτι', 'φορμακια χαρτ', 'φορμακια κεικ', 'χαρτινεσ θηκεσ'] },
  { cat: 'home', sub: 'clean', terms: ['=ariasana', '=collonil'] },
  { cat: 'home', sub: 'insects', terms: ['=teza'] },
  { cat: 'home', sub: 'bath', terms: ['αντλια σαπουνιου', 'αντλια κεραμικη σαπουνιου'] },
  { cat: 'drinks', sub: 'juice', terms: ['φρουτοποτο', 'ginger shot', 'χυμοσ λεμοναδ', '=eviaju'], not: ['σκονη', 'bolero'] },
  { cat: 'drinks', sub: 'soft', terms: ['ολυμποσ τσαι', 'ginger ale', 'ginger beer'] },
  { cat: 'drinks', sub: 'wine', terms: ['=apelia', '=moet', '=αφρωδησ οιν'] },
  { cat: 'pasta', sub: 'pasta', terms: ['ravioletti', '=pagani', 'viva la mamma', 'famiglia σελιν'], not: ['κατεψ', 'κτψ'] },
  { cat: 'care', sub: 'women', terms: ['γαλακτωμα καθαρισμ', 'demak'], not: ['κουζιν', 'πατωμ', 'επιπλ', 'αποσμητ'] },
  { cat: 'care', sub: 'other', terms: ['επιχειλι'], not: ['balm', 'lip', 'κραγιον'] },
  { cat: 'care', sub: 'other', terms: ['=hansaplast σπρ', '=hansaplast spray'], not: ['αποσμητ'] },
  { cat: 'care', sub: 'hair', terms: ['αμπουλεσ επανορθ', 'for curls'] },
  { cat: 'care', sub: 'body', terms: ['κρεμ. εξ. φρ', '=nivea body'], not: ['αντηλιακ', 'sun'] },
  { cat: 'fresh', sub: 'fruit', terms: ['=λεμονια='], not: ['γλυκο', 'μαρμελ'] },
  { cat: 'fresh', sub: 'veg', terms: ['μαιντανοσ εγχ'] },
  { cat: 'snacks', sub: 'candy', terms: ['μαρσμελ'], not: ['μπαρα', 'αποσμ', 'βερνικ', 'παγωτ', 'μπισκοτ', 'κρεμα', 'γευσ'] },
  { cat: 'snacks', sub: 'salty', terms: ['potato sticks', 'croco sticks', '=φουντουνια'] },
  { cat: 'snacks', sub: 'nuts', terms: ['κοντοσ ευβοιασ'] }, // figs
  { cat: 'snacks', sub: 'wafers', terms: ['=truffles', 'τρουφεσ βελγ'], not: ['μαυρη', 'black', 'λαδι'] },
  // Cones to be filled at home are sold beside the ice cream.
  { cat: 'frozen', sub: 'icecream', terms: ['κωνοι παγωτ', 'χωνακια παγωτ', 'χωνακια βαφλ', 'χωνακια για παγωτ', 'κωνακια παγωτ', 'κουπακια βαφλ'], not: ['κατεψ'] },
  { cat: 'bakery', sub: 'spreads', terms: ['αλειμμα αμυγδ'] },
  { cat: 'bakery', sub: 'rusks', terms: ['wasa sandwich', 'wasa σαντουιτσ'] },
  { cat: 'bakery', sub: 'bread', terms: ['brioche sandwich', 'brioche burger', 'brioche toast', 'brioche σαντουιτσ'], not: ['κατεψ', 'κτψ'] },
  { cat: 'bakery', sub: 'rusks', terms: ['=croutons'], not: ['σουπα', 'soup', 'σαλατα'] },
  { cat: 'bakery', sub: 'pies', terms: ['κασεροπιτ'], not: ['κατεψ', 'κτψ'] },
  { cat: 'cheese', sub: 'yellow', terms: ['τρικαλινο', 'τριμμενων τυρι', 'τριμμενα τυρια'], not: ['λευκο', 'πιτ', 'λουκανικ', 'βουτυρ', 'γιαουρτ', 'γαλα='] },
  { cat: 'cheese', sub: 'white', terms: ['=ασπρο δοχειο'] },
  { cat: 'cheese', sub: 'yellow', terms: ['=la vache'], and: ['φετεσ'] },
  // One kind, one shelf (every shelf read by eye 2026-12-24: 119 oat bars stood with the cereal,
  // 131 incontinence pads with the make-up, 32 mops with the kitchen sponges).
  // Bars: a child's, then a chocolate one, then those of oats and nuts.
  { cat: 'baby', sub: 'food', terms: ['παιδικη μπαρα', 'παιδικεσ μπαρεσ', 'hipp μπαρ', 'holle μπαρ', 'μπισκοτομπαρ', 'nestle επιδορπιο γαλακτ', '=neslac', '=nan=', 'frisogrow'] },
  { cat: 'snacks', sub: 'chocolate', terms: ['μπαρα σοκολατασ', 'μπαρεσ σοκολατασ', 'μπαρα μαυρησ σοκ', 'μπαρα λευκησ σοκ', '=3 bit', 'nutrageous', 'tibtop'], not: ['twix', 'snickers', 'bounty', '=mars', 'πρωτειν', 'protein', 'βρωμ', 'δημητριακ', 'παγωτ'] },
  { cat: 'bakery', sub: 'bars', terms: ['=μπαρα=', '=μπαρεσ=', '=μπαρακια=', '=μπαρακι=', '=granola bar=', '=granola bars=', '=cereal bar', '=maxi bar=', '=fitness bars', '=oddkin bar', 'protein vitamin bar', 'pellito lov', 'oat bites'],
    not: ['σαπουν', 'χαλβα', 'παστελ', 'παγωτ', 'twix', 'snickers', 'bounty', '=mars', 'μειγμα', 'μιγμα'] },
  { cat: 'snacks', sub: 'wafers', terms: ['=σοκολατακια', '=πραλινεσ=', 'kinder bueno'], not: ['παγωτ', '=cone', 'καφε', 'ροφημ', 'γευσ', 'κρουασαν', 'τσουρεκ', 'ντονατ', 'brioche', 'επιδορπ'] },
  { cat: 'snacks', sub: 'crackers', terms: ['ρυζογκοφρετ', 'καλαμποκογκοφρ', 'καλαμπογκοφρ', 'οσπριογκοφρ', 'ρεβυθογκοφρ', 'ρεβιθογκοφρ', 'φακογκοφρ', 'crispy king', '=rice up'], not: ['παιδικ', 'βρεφ', 'μηνων', 'hipp', 'τσιπσ', 'chips', 'protein bar'] },
  { cat: 'snacks', sub: 'wafers', terms: ['=γκοφρετα=', '=γκοφρετεσ=', '=γκοφρετακι', '=γκοφρετινια', 'wafer bar'], not: ['ρυζ', 'καλαμπ', 'φακ', 'ρεβ', 'οσπρ', 'αφρατ', 'παγωτ', 'γευσ', 'παιδικ', 'βρεφ', 'μηνων', 'choco fresh', 'κερασμα', 'μπισκοτ', 'biscuit', 'σοκολ.', 'σοκολατα γαλακτοσ γκοφρ', 'μπαρ'] },
  { cat: 'snacks', sub: 'salty', terms: ['mypopcorn', 'my popcorn'] },
  { cat: 'canned', sub: 'meals', terms: ['κρουασαν ζαμπον'] },
  { cat: 'bakery', sub: 'pastry', terms: ['=κρουασαν', '=croissant', 'τυλιχτα κερασμ'], not: ['για κρουασαν', 'κατεψ', 'κτψ', 'ζυμη', 'γαλοπουλ', 'σαντουιτσ', 'γευσ', 'παγωτ'] },
  { cat: 'bakery', sub: 'bread', terms: ['αρτ/σμα fitness', 'ψωμακια σαντουιτσ', 'ψωμακια για σαντ'], not: ['κατεψ'] },
  { cat: 'snacks', sub: 'biscuits', terms: ['γλυκοκερασμα', '=speculoos'], not: ['σοκολατα', 'σοκολ.', 'παγωτ', 'granola', 'μπαρ', 'τρουφ', 'μελομακαρ', 'κεικ', 'αλλειμα', 'αλειμμα', 'χαλβα', 'cheesecake', 'popcorn', 'muffin', 'γλυκο ', 'γλυκακι', 'γευσ', 'γκοφρετα', 'γκοφρετεσ', 'καφε', 'dream', 'spread', 'κρεμα', 'bake', 'ντονατ', 'brioche'] },
  { cat: 'snacks', sub: 'candy', terms: ['εδεσμα σησαμ', 'μακεδ.εδεσμα', '=marshmallow', 'mr mallo', '=ζαχαρωτα'], not: ['μπαρα', 'cake', 'αποσμητ', 'βερνικ', 'παγωτ', 'spray', 'σαπουν', 'αφρολ', 'shower', 'κρεμα', 'μπισκοτ', 'cookie', 'γευσ', 'κερι'] },
  { cat: 'snacks', sub: 'other', terms: ['=mochi'], not: ['παγωτ', 'ice cream'] },
  { cat: 'snacks', sub: 'nuts', terms: ['=λιναροσπορ', 'σποροι chia', 'chia σποροι', 'σποροι τσια'],
    not: ['ψωμ', 'μπαρ', '=bar', 'κρακερ', 'cracker', 'παξιμ', 'φρυγαν', 'crisp', 'granola', 'κριτσιν', 'ταχιν', 'μπισκοτ', 'cookie', 'γιαουρτ', 'κεφιρ', 'τορτιγ', 'ρυζογκοφ', 'λαδι', 'ελαιο', 'δημητριακ', 'χυμοσ'] },
  // The fridge.
  { cat: 'dairy', sub: 'desserts', terms: ['high protein επιδορπ', 'φυτικο επιδορπ', 'επιδορπιο κρεμασ', 'επιδορπιο σε ποτηρ', '=danette', '=cheesecake=', 'τσιζ κεικ', 'τσιζκεικ', '=pingui', 'choco fresh', 'γαλακτοφετ'],
    not: ['μηνων', 'βρεφ', 'σκονη', 'μειγμα', 'μιγμα', 'γιαουρτ', 'superspoon', 'παγωτ', 'λευκη σοκολατα', 'soft kings', 'μπαρα', '=bar', 'μπουκι', 'γευσ', 'βαφλ', 'tabby', 'schogetten', 'σοκολατα big', 'big time', 'μπισκοτ', 'cookie', 'oreo', 'γκοφρετα', 'granola', 'cereal'] },
  { cat: 'dairy', sub: 'desserts', terms: ['fresh milk snack', 'choco snack bar', 'γλυκισμα με γαλα'] },
  { cat: 'dairy', sub: 'yogurt', terms: ['=actimel', 'frutomaniacs'] },
  { cat: 'dairy', sub: 'cream', terms: ['φυτικη ζαχαροπλαστ', 'φυτικη κρεμα', 'κρεμα φυτικη'], not: ['επιδορπ', 'γιαουρτ', 'φουντουκ', 'κακαο'] },
  { cat: 'dairy', sub: 'milk', terms: ['protein ροφημα', 'πρωτεινουχο ροφημα'], not: ['γιαουρτ', 'καφε', 'super shake', 'starbucks', 'αυγ', 'σκονη'] },
  // Cheese and cold cuts made from plants: the stores keep them on an aisle of their own.
  { cat: 'cheese', sub: 'plant', terms: ['violife', '=viofast', 'εβλογημενο νηστ', 'εβλογημενο λευκ', 'κιτρινο αναπληρ', '=nuttrie', 'plantein', '=τοφου', '=tofu', 'tofunistas', '=tempeh', '=φυταλ', 'vegan deli', 'deli vegan', '=esti plant', '=esti φυτικ', 'ifantis esti', 'νηστισιμο φρατζ', 'νηστισιμη φρατζ', 'νηστισιμο μπαστ', 'φρατζολα αναπληρ', 'νηστισιμο τριμ',
    'νηστισιμο pizza', 'νηστισιμο pasta', 'αναπληρωμα τυρ', 'αναπληρωμα φρ', 'υποκαταστατο τυρ', 'υποκαταστατο γαλακτοκ', 'σαρακοστιανο νηστ', 'green vie', 'spageto club', 'ανοστρου κασσιου', '=κολιοσ νηστ', '=κολιοσ vegan', '=kolios νηστ', '=kolios vegan', 'happy vegan φυτ', 'νηστισιμο λευκο', 'λευκο νηστισιμο', 'σαλαμι vegan', 'λευκο εδεσμα', 'νηστισιμο γευση'],
    not: ['crem', 'κρεμα', 'πιτσα', 'burger', 'παγωτ', 'επιδορπ', 'βουτυρ', 'σοκολ', 'σαλατα', 'κατεψ', 'κτψ', 'νιοκι', 'nuggets', 'μαγιον'] },
  { cat: 'cheese', sub: 'plant', terms: ['=νηστισιμο='], and: ['με γευση γκουντ', 'με γευση καπνιστη γκ', 'με γευση μοτσ', 'με γευση φρεσκια μοτσ', 'με γευση cheddar', 'με γευση τσενταρ', 'βασιλικοσ φετ', 'με γευση gouda'] },
  { cat: 'cheese', sub: 'deli', terms: ['=συγλινο', '=συγκλινο'], not: ['κατεψ', 'κτψ', 'πιτ', 'ομελετ'] },
  { cat: 'cheese', sub: 'spread', terms: ['lvqr τριγων', 'τυρακια τηγμεν', 'τηγμενα τριγων', '=τυροβουτι'] },
  { cat: 'cheese', sub: 'white', terms: ['τυροκομικο προιον'], and: ['cottage'] },
  { cat: 'cheese', sub: 'white', terms: ['καλαθακι λημν', 'τυρι τσαντιλασ', '=τουλουμοτυρ', '=τσαλαφουτ', '=ξινοτυρι', 'γιδινο τυρι', '=κολιοσ ασπρο', '=κολιοσ λευκο', '=κολιοσ φαστ', '=κολιοσ κατσικ', 'κατσικισιο κολιοσ', 'τυρι kolios σε αλμη', '=βουβαλισιο τυρι', '=εριφι κατσ', 'ραχουλα τυρι', 'τυρι fit&slim', 'κολιοσ σπιτικο', 'κολιοσ high protein σπιτικο', 'βαλμα τυρι ελαφρ', '=σταμνοτυρι', '=ταλαγανι', '=μαστελο', 'grill cheese', 'grill τυρι',
    'σχαροτυρι', '=τυρι σαγανακι', 'adoro σαγανακι', 'σαγανακι παρνασσ', 'ασπρο συσκευασμενο', '=ασπρο το κιλο', 'δωδωνη κατσικισιο δοχ', 'δωδωνη ελαφρυ', 'παραδοσιακο κατσικισιο τυρ'], not: ['=πιτ', 'οπιτ', 'κατεψ', 'κτψ', 'κρακερ', 'σαλατ', 'τσιπσ', 'παξιμ', 'σαλτσ', 'μπιφτεκ', 'λουκαν', 'burger', 'σνακ', 'παγωτ', 'κεφιρ', 'γιαουρτ', 'γαρνιτ'] },
  { cat: 'cheese', sub: 'white', terms: ['freelact', 'freevia'], and: ['=τυρι='] },
  { cat: 'cheese', sub: 'spread', terms: ['=ηπειροσ αλειφωτ', 'fit & slim spread'] },
  { cat: 'cheese', sub: 'yellow', terms: ['ημισκληρ', '=ημισκ', 'κατσικισιο τυρι φρατζ', 'κατσικισιο φρατζ'], not: ['πιτ', 'κατεψ', 'παξιμ', 'κρακερ', 'σαλτσ'] },
  { cat: 'dairy', sub: 'desserts', terms: ['=γλυκισμα='], and: ['με γαλα'] },
  { cat: 'dairy', sub: 'desserts', terms: ['=exquisa cheese cake', 'σφουγγαρακησ μπανανα'] },
  { cat: 'dairy', sub: 'butter', terms: ['βουτυρο λιωμενο'] },
  { cat: 'dairy', sub: 'yogurt', terms: ['=κεφιρ=', '=kefir='], not: ['παγωτ', 'μπαρεσ', 'μιγμα', 'μειγμα'] },
  { cat: 'cheese', sub: 'white', terms: ['=χαλλουμι', '=χαλουμι', '=halloumi', '=μυζηθρα=', '=ξινομυζηθρα=', '=μοτσαρελα=', '=μοτσαρελλα=', '=mozzarella=', '=mozarella='],
    not: ['πιτ', 'pizza', 'pinsa', 'pinsetta', 'ραβιολ', 'σαλτσ', 'sauce', 'σαλατ', 'στικσ', 'sticks', 'κρουασαν', 'τορτελ', 'σαντουιτσ', 'mac&', 'mac &', 'pesto', 'πεστο', 'ψωμ', 'bread', 'σκιουφ', 'τσιπσ', 'chips', 'μπουρεκ', 'κροκετ', 'burger', 'μπιφτεκ', 'φυλλο', 'calzone', 'λουκανικ', 'ρολο', 'ρολα', 'σουφλε', 'snack', 'σνακ', 'μακαρον', 'κρακερ', 'κουλουρ', 'παξιμ', 'φρυγαν', 'τοστ ', 'κεφτ', 'πενεσ', 'πεννεσ', 'σπαγγ', 'γευσ', 'σουπ', 'τυρι κρεμα', 'κρεμα τυρ', 'creamy', 'τριγων', 'λαζαν', 'knorr', 'μπαγκετ', 'wrap', 'κεμπαπ', 'κοτοπ'] },
  { cat: 'cheese', sub: 'deli', terms: ['παστραμι', 'foie gras', 'φουα γκρα', 'μουσ παπιασ', 'mousse παπιασ', 'μουσ χην'], not: ['σαντουιτσ', 'τοστ', 'κατεψ', 'γατ', 'bagel'] },
  { cat: 'meat', sub: 'meat', terms: ['ψαρονεφρι'], not: ['καπνιστ', 'σαλτσα'] },
  // Fish: smoked, salted and roe with the fish, tins with the tins.
  { cat: 'meat', sub: 'fish', terms: ['καπνιστοσ σολομ', 'σολομοσ καπνιστ', 'σολομοσ σκωτιασ καπνιστ', 'σολομου καπνιστ', 'σολομοσ gravad', 'καπνιστη πεστροφ', 'πεστροφα καπνιστ', '=λακερδα', '=ρεγγεσ', 'σκουμπρι φετα', 'χαβιαρι', 'μπρικ αγρι', 'μπρικ σολομ', 'μπρικ πεστρ', 'αυγοταραχο'],
    not: ['γατ', 'σαντουιτσ', 'κονσερβ', 'trata', 'pocket', 'τυρι κρ', 'κρεμα τυρ', 'σαλατα', 'πιτσ', 'πατε', 'αλοιφ', 'μακαρον', 'ριζοτ', 'τροφη', 'friskies', 'felix', 'μπιφτεκ'] },
  { cat: 'canned', sub: 'fish', terms: ['=τονοσ=', 'φιλετο τονου σε', 'φιλετα τονου σε', '=nixe', '=αντζουγια', '=αντζουγιεσ', 'σαρδελεσ σε', 'σαρδελα σε', 'σκουμπρι σε', 'φιλετα γαυρου σε', 'ρεγγασ σε', 'ρεγγα φιλετο σε'],
    not: ['γατ', '=cat=', 'νωπ', 'φρεσκ', 'carpaccio', 'μεριδ', 'whiskas', 'sheba', 'felix', 'friskies', 'gourmet', 'purina', 'kitekat', 'perfect fit', 'σκυλ', 'τροφη', 'σαντουιτσ', 'τοστ', 'πιτσ', 'pizza', 'πιπερ', 'ζυμαρικ', 'παστεσ', 'τιμη κιλου', 'καπνιστ', 'πατε', 'τυρι κρ', 'ελιεσ'] },
  { cat: 'canned', sub: 'fish', terms: ['τονοσαλατα'], and: ['2x160', '2 x 160', '=trata', 'rio mare'] },
  // The larder.
  { cat: 'canned', sub: 'veg', terms: ['=bonduelle', 'αγκιναρα σε', 'αγκιναρεσ σε', 'αγγιναρα σε', 'αγγιναρεσ σε', 'μανιταρια σε λαδ', 'μανιταρια σε ηλιελ', 'πλευρωτουσ μαριναρ', 'κομποστ.'], not: ['κατεψ', 'κτψ', 'ρυζι', 'cereali', 'europe mix', 'thailand'] },
  { cat: 'canned', sub: 'veg', terms: ['λαντσιον', 'luncheon', 'κορνμπιφ', 'κορν μπιφ', 'corned beef'], not: ['λουκανικ', 'κατεψ', 'σαντουιτσ'] },
  { cat: 'cooking', sub: 'olives', terms: ['λιαστη ντοματ', 'λιαστη τοματ', 'λιαστεσ ντοματ', 'λιαστεσ τοματ', 'λιαστησ ντοματ', 'λιαστησ τοματ', 'ντοματα λιαστ', 'τοματα λιαστ', 'ντοματεσ λιαστ', 'τοματεσ λιαστ', 'πιπεριεσ κερασι', 'πιπεριεσ καρδουλ', '=πιπερακι=', '=πιπερακια='],
    not: ['ατσαλ', 'μπακαλικ', 'φρεσκ', 'κατεψ', 'τσιπσ', 'chips', 'παξιμ', 'κουλουρ', 'κριτσιν', 'τορτιγ', 'ψωμ', 'λουκανικ', 'σαλτσ', 'πεστο', 'pesto', 'οινοσ', 'σαλατα', 'τυρι', 'μακαρον', 'σπαγγ', 'ζυμαρ', 'κρακερ', 'μπρουσκ', 'σουπ', 'πιτ', 'ρολο', 'πενν', 'στριφτ', 'ριζοτ', 'farmer', 'φυτο', 'φετα'] },
  { cat: 'cooking', sub: 'baking', terms: ['αντικολλητικο spray', 'αντικολλητικο σπρει', 'αντικολλητικο σπρευ', 'κυβοι φρουτων', 'μειγμα παγωτου', 'μιγμα παγωτου', 'μειγμα protein pancake', 'μειγμα pancake', 'μειγμα κρεπ', 'μειγμα για λουκουμ', 'μειγμα τουρτ', 'μειγμα red velvet', 'μειγμα muffin', 'μιγμα για πορτοκαλ', 'μειγμα για mousse', 'μειγμα μαγιασ', 'bake μιγμα', 'bake μειγμα', 'ξηρη ζυμη', 'ξηρη μαγια', 'ακτινα κρεμα'] },
  { cat: 'cooking', sub: 'spices', terms: ['μειγμα μπιφτεκ', 'μειγμα για μπιφτεκ', 'μειγμα για σουτζουκ', 'μειγμα για κρεασ', 'μειγμα για κοτοπ', 'μειγμα για μπαρμπεκ', 'μειγμα μπαρμπεκ', 'μειγμα για taco', 'μειγμα για φαχιτ', 'μειγμα για ψηστ', 'μειγμα χωριατικη σαλ', 'μειγμα για σουβλ', 'μειγμα για γυρο', 'μειγμα για πατατ'] },
  { cat: 'cooking', sub: 'spices', terms: ['=παπαρουνοσπορ'], not: ['ψωμ', 'κουλουρ', 'κρακερ', 'παξιμ', 'κεικ', 'κριτσ', 'μπαρ', 'dressing'] },
  { cat: 'cooking', sub: 'spices', terms: ['=γλυκανισο'], not: ['ουζο', 'τσιπουρ', 'τσικουδ', 'ρακη', 'ποτο', 'αποσταγμ', 'παξιμ', 'κουλουρ', 'φακελλα', '10φακ', 'τσαι', 'αφεψ', 'καραμελ', 'γευσ'] },
  { cat: 'bakery', sub: 'spreads', terms: ['=πετιμεζι='], not: ['ξυδι', 'κουλουρ', 'παστελ', 'χαλβα', 'γευσ', 'μπισκοτ', 'σαλτσα', 'dressing'] },
  { cat: 'pasta', sub: 'pasta', terms: ['μακαρονια σπαγγετ', 'σκιουφικτ', 'φλωμαρι', '=risoni', '=noodls', '=ραβιολι', '=ραβιολεσ'], not: ['κατεψ', 'κτψ', 'κονσερβ', 'σαλτσα για'] },
  { cat: 'pasta', sub: 'pasta', terms: ['=στριφτο='], not: ['αρτοσκ', 'τυρι', 'πιτ', 'σπανακ', 'μπλε μυλ', 'κουλουρ', 'φυλλο', 'κατεψ', 'μυζηθρ', 'φετα', 'κανελ'] },
  // Drinks.
  { cat: 'drinks', sub: 'tea', terms: ['signature chocolate'] },
  { cat: 'drinks', sub: 'coffee', terms: ['=starbucks', 'ice coffee', 'iced coffee', 'cold brew'], not: ['παγωτ', 'κουπα', '=mug', 'ποτηρ', '=τσαι', 'λικερ'] },
  { cat: 'drinks', sub: 'soft', terms: ['ginger beer', '=αναψυκτικο=', 'tuborg pink', 'tuborg τονικ', 'tuborg tonic'], not: ['ενεργειακ', 'energy', 'σκονη', 'σιροπ', 'καψουλ'] },
  // Care. Men's perfume with the men's things, the rest together.
  { cat: 'care', sub: 'other', terms: ['ακρατει', 'ακρατ.', 'πανεσ ενηλικ', 'πανα ενηλικ', 'βρακακι ενηλικ', 'βρακακια ενηλικ', 'εσωρουχο ενηλικ', 'εσωρουχα ενηλικ', '=tena=', 'always discreet'] },
  { cat: 'baby', sub: 'care', terms: ['μπατονετ', 'ωτοκαθ', 'ωτ/στεσ'], and: ['baby', 'παιδ', 'βρεφ', 'ασφαλ', 'chicco'] },
  { cat: 'care', sub: 'other', terms: ['μπατονετεσ', 'ωτοκαθ', 'ωτ/στεσ', 'cotton buds', 'χαρτοβαμβακ', 'seniovita', 'συμπληρωμα διατροφ', 'φαρμακειο αυτοκιν'], not: ['παπαδοπ', 'κρακερ'] },
  { cat: 'baby', sub: 'care', terms: ['φυσιολογικοσ ορ', 'φυσιολογικου διαλ'], and: ['baby', 'παιδ', 'βρεφ', 'μωρ', 'otrisalin'] },
  { cat: 'care', sub: 'other', terms: ['φυσιολογικοσ ορ', 'φυσιολογικου διαλ'] },
  // For the mouth and nose, not for the skin.
  { cat: 'care', sub: 'other', terms: ['μασκα', 'μασκεσ'], and: ['=ffp2', 'μιασ χρησ', 'ιατρ. μασκ', 'ιατρικη μασκ', 'ιατρικεσ μασκ', 'φιλτραρ', 'υψηλησ προστασ'], not: ['υφασμ', 'υφ.', 'μαλλ', 'ενυδατ', 'ματιων'] },
  { cat: 'care', sub: 'other', terms: ['τσιροτ', 'λευκοπλαστ', 'κομπρεσ', '=mrgrand strips', 'επιθ.', 'πρωτων βοηθ', '=γαζεσ', 'hansaplast'], not: ['γατ', 'σκυλ', 'ματιων', 'προσωπ', 'μυτησ', 'αποτριχ', 'κρεμα', 'αποσμητ', 'σπρει ποδ', 'σπρευ ποδ'] },
  { cat: 'care', sub: 'shave', terms: ['for men', 'for him', '=homme', 'ανδρικο', 'ανδρικη', '=str8', 'old spice', '=men='], and: ['eau de', '=edt', '=edp', '=αρωμα=', 'κολωνια', 'σετ δωρου'], not: ['βρεφ', 'παιδ', 'μαλακτικ'] },
  { cat: 'care', sub: 'women', terms: ['eau de toilette', 'eau de parfum', '=edt=', '=edp=', 'γυναικειο αρωμα'], not: ['μαλακτικ', '=kids', 'παιδικ', 'baby', 'βρεφ'] },
  { cat: 'care', sub: 'women', terms: ['κολωνια', '=ασετον', 'νυχοκοπτ', 'παρανυχ', 'βερνικι νυχ', 'ψαλιδακι νυχ', 'ψαλιδι νυχ', 'λιμα νυχ', 'λιμεσ νυχ', 'μανικιουρ', 'nivea face'], not: ['παιδ', 'βρεφ', 'baby', '=kids', 'chicco', 'μωρ', 'κρεμα χερ'] },
  { cat: 'care', sub: 'women', terms: ['κρεμα καθαρισμου'], and: ['garnier', 'προσωπ', 'nivea', '=face'] },
  { cat: 'care', sub: 'shave', terms: ['=venus'], not: ['oral', 'αφρολουτρ'] },
  { cat: 'care', sub: 'oral', terms: ['=oral-b', '=oral b', 'κεφαλεσ io', 'κεφαλεσ cross', 'οδοντικο νημα', 'μεσοδοντ', 'interdental', '=tepe='], not: ['trident', 'τσιχλ'] },
  { cat: 'care', sub: 'women', terms: ['κρεμα ημερασ', 'κρεμα νυχτασ', 'κρεμα προσωπου', 'κρεμα ματιων', 'revitalift', 'age perfect'], not: ['βρεφ', 'μωρ', 'baby', 'παιδ', 'ανδρ', '=men=', 'for men'] },
  { cat: 'baby', sub: 'wipes', terms: ['μωρομαντηλ', 'μωρομαντιλ'], not: ['θηκη'] },
  { cat: 'baby', sub: 'care', terms: ['συγκαματ', 'babycare κρεμα', 'babycare ενυδατ', "johnson's baby", 'johnsons baby', 'johnson baby'], not: ['μαντηλ'] },
  { cat: 'care', sub: 'body', terms: ['body serum', 'serum lotion', 'αφρολουτρο', 'αφροντουσ', '=shower gel', '=sh gel', 'τζελ ντουσ', '=ντουσ gel', 'gel ντουσ'],
    not: ['βρεφ', 'μωρ', 'baby', 'παιδ', '=kids', 'σαμπ', 'shampoo', 'johnson', 'ετων', 'chicco', 'disney', 'bebe', 'septona calm', 'fissan', 'proderm', 'mustela', 'σφουγγ'] },
  { cat: 'baby', sub: 'care', terms: ['σαμπουαν', 'σαμπ.'], and: ['βρεφ', 'παιδικ', 'baby', '=kids', 'μωρ', 'chicco', 'johnson', 'bebe', 'frozen'], not: ['σκυλ', 'γατ', 'κατοικιδ', 'χαλι'] },
  { cat: 'care', sub: 'hair', terms: ['=elvive', 'elvital', 'pantene', 'head & shoulders', 'head&shoulders', '=syoss', 'wellaflex'], not: ['αφρολουτρ'] },
  { cat: 'care', sub: 'women', terms: ['lip gloss', 'lifter gloss', '=eyeliner', '=primer=', '=concealer', '=mascara', 'μολυβι φρυδ', 'μολυβι ματ', '=ρουζ=', 'infaillible', 'clean & clear', 'χαλαουα', '=λιμα=', 'maybell'], not: ['bic ', 'ξυλου', 'σκληρ'] },
  { cat: 'care', sub: 'body', terms: ['αποσμητικο', 'invincible'], and: ['men expert'], not: ['σετ '] },
  { cat: 'care', sub: 'shave', terms: ["l'oreal mex", 'men expert', '=μen expert', 'ανταλλακτικεσ λεπιδ'], not: ['αποσμητ', 'invincible', 'πηλοσ', 'pomade', 'grooming'] },
  { cat: 'care', sub: 'hair', terms: ['χτενισματοσ', 'heat protect', '=στεκα', '=στεφανη', 'ρολλευ', 'scrunchies', 'iris βουρ', 'κλικ κλακ', 'φορμαρισμα', 'θεραπεια μαλλ', 'λαδι μαλλ', 'λαδι για μαλλ', 'λαδι για τα μαλλ', 'μασαζ κεφαλ'] },
  { cat: 'care', sub: 'body', terms: ['=κρεμοσ.', '=κρεμοσαπ', '=κρεμ/νο', '=κρ/νο', 'κρεμοσπουν', 'κρεμοντουσ', 'κυτταριτιδ', 'slim gel'], not: ['βρεφ', 'baby'] },
  { cat: 'care', sub: 'women', terms: ['ευαισθητησ περιοχ', '=lactacyd'], not: ['κεφαλ', 'μηχαν', 'ξυρ', 'κουρεμ', 'ανδρ'] },
  { cat: 'care', sub: 'body', terms: ['pedi mask', 'μασκα ποδιων', 'κρεμα ποδιων'] },
  // Insoles and laces, of every maker, next to the shoe polish.
  { cat: 'home', sub: 'clean', terms: ['=πατοι=', '=πατοσ=', 'υποπτερνι', 'κορδονια υποδ', 'κορδονια παπ', 'κορδονια sport', 'κοδονια υποδ', 'γομα υποδ', '=αναβατησ', 'σφουγγαρακι γυαλ'], not: ['αγκιναρ', 'αγγιναρ', 'κατεψ'] },
  { cat: 'care', sub: 'other', terms: ['scholl'], not: ['κρεμα', 'αποσμ', 'mask', 'spray'] },
  { cat: 'care', sub: 'body', terms: ['σφουγγαρι μπανι', 'σφουγγαρια μπανι', 'σφουγγαρι σωμα', 'σφουγγαρια σωμα', 'φυσικο σφουγγαρ', 'σφουγγαρι τουλι', 'σφουγγαρι με τουλι', 'σφουγγαρι σιλικον', 'σπογγοσ μπανι', '=λουφα', '=λυφι', 'τριφτησ μπανι', 'τριφτησ πλατ', 'γαντι μπανι', 'γαντι απολεπ', 'γαντια απολεπ', 'τουλι μπανι', 'σφουγγαρι παιδικ', 'με λουφα'],
    not: ['βρεφ', 'baby', 'μωρ', 'σκυλ', 'κουζιν'] },
  // The house.
  { cat: 'home', sub: 'paper', terms: ['χαρτομαντηλα', 'χαρτομανδηλα', '=χαρτομ.'], not: ['θηκη'] },
  { cat: 'home', sub: 'laundry', terms: ['soupline', 'cajoline', '=lenor'] },
  { cat: 'home', sub: 'laundry', terms: ['omino bianco', 'υγρο πλυντηρ', 'σκονη πλυντηρ', 'stain white', 'χρωμοπαγιδ', '=merito spray'], not: ['πιατ', 'καθαριστ', 'χαλι'] },
  { cat: 'home', sub: 'laundry', terms: ['=σχοινι=', 'συρματοσχοινο απλ'], not: ['σκυλ', 'γατ', 'παιχνιδ', 'τυρ', 'λουκουμ'] },
  // What scrubs the pots, a bottle, the sink; the hood's filter.
  { cat: 'home', sub: 'kitchen', terms: ['=συρμα=', '=συρματινο', 'σπιρπολ', '=scourer', 'ανοξειδωτο ρολακ', 'grillmax', 'scrub mommy', 'scrub daddy', 'βουρτσα πιατ', '=λολα βουρτσ', 'βουρτσα λολα', 'βουρτσα πλαστικη πιατ', 'βουρτσα νεροχ', 'βουρτσα φαρασακι νεροχ', 'βουρτσα φιαλ', 'καθαρισμου φιαλ', 'για σκευη/πιατ', 'ξυστρα για κεραμ', 'φιλτρο απορροφητηρ', 'φιλτρα απορροφητηρ', 'απορ/των', 'θηκεσ cupcake'],
    not: ['παρκε', 'κηπουρ', 'κανταιφι', 'κιλου'] },
  // Aluminium trays and boxes sold by the piece count: with the foil, not with the pans.
  { cat: 'home', sub: 'kitchen', terms: ['σκευοσ αλουμ', 'σκευη αλουμ', 'σκευων αλουμ', 'ταψι αλουμ', 'ταψια αλουμ', 'ταψακι αλουμ', 'ταψακια αλουμ', 'σκευοσ φαγητ', 'σκευη φαγητ', 'σκευη pp'], and: ['τεμ', 'τμχ', 'μεριδ', 'μιασ χρ'], not: ['αντικολλ', 'inox', 'ανοξ'] },
  { cat: 'home', sub: 'bath', terms: ['=afroso wc', '=bref ', 'καλυμμα λεκαν', 'καλυμματα λεκαν'], not: ['κουζιν', 'λιπη'] },
  { cat: 'home', sub: 'laundry', terms: ['απολυμαντικο πλυντηρ', 'απολυμαντικο για πλυντ', 'απολυμαντικο ρουχ', 'απολυμαντικο για ρουχ'], not: ['πιατ'] },
  // What takes the lime off an iron, off a coffee machine; the rest is for the bathroom.
  { cat: 'home', sub: 'laundry', terms: ['αλατων'], and: ['σιδερ'] },
  { cat: 'home', sub: 'kitchen', terms: ['αλατων'], and: ['εσπρεσ', 'espresso', 'καφετ', 'βραστηρ'] },
  { cat: 'home', sub: 'laundry', terms: ['μανταλακι', 'απλωστρα', '=κρεμαστρα=', '=κρεμαστρεσ=', 'σιδερωστρα', 'σιδεροπανο', 'πανι σιδερ'], not: ['σκορ', 'σκωρ', 'vapona'] },
  { cat: 'home', sub: 'laundry', terms: ['σακουλ', 'σακκουλ', 'θηκη'], and: ['κουστουμ', 'κοστουμ', 'παλτ', 'πλεκτ', 'χαλι', 'φορεμα', 'κουβερτ', 'παπλωμ', 'φυλαξησ ρουχ', 'φυλαξησ παπ', 'αποθηκευσησ παπ', 'κενο αεροσ'],
    not: ['τροφ', 'φαγητ', 'ψυγ', 'καταψ', 'απορ', 'σκουπ', 'πλυντηρ', 'μαλακτικ', 'σκορ', 'σκωρ', 'καθαριστ', 'χαλιφ'] },
  { cat: 'home', sub: 'clean', terms: ['χλωρινη', 'chloroactive', 'chloro gel', 'cloran', 'χλωροκαθ', '=chlor='], not: ['ρουχ', 'πλυντ', '=wc', 'τουαλετ', 'λεκαν', 'μπανι', 'λευκαντ'] },
  { cat: 'home', sub: 'clean', terms: ['απιονισμεν', 'καθαρο οινοπν', 'οινοπνευμα καθαρ'], not: ['μαντηλ', 'ποτο'] },
  { cat: 'home', sub: 'insects', terms: ['εντομοαπωθητικ', 'εντομοαποθητ', 'αντικουνουπικ', 'after bite', '=tai new', '=ται new', '=pyrox', '=spira=', '=καμφορα', 'για ακαρεα', 'λεβαντα σε πλακ', 'πλακετα φυσικη λεβ'], not: ['γατ', 'σκυλ', 'κατοικιδ', 'pet care', 'βρεφ', 'μωρ', 'baby', 'παιδ', 'chicco'] },
  { cat: 'home', sub: 'kitchen', terms: ['αντικολλητικο χαρτι', 'αντ/τικο χαρτι', 'χαρτι ψησιμ', 'λαδοχαρτ', '=λαδοκολλ', 'baking paper', 'ατσαλοσυρμ', 'ατσαλομαλλ', 'συρμα κουζ', 'συρμα σαπων', 'συρμα μεταλλ', 'συρμα inox', 'inox συρμα', 'καθαριστικο εστι', 'καθαρισμου εστι', 'κεραμ.εστ', '& εστιων', 'και εστιων',
    '=κερι γενεθλ', '=κερια γενεθλ', '=κερακι γενεθλ', '=κερακια γενεθλ', 'κερακι αριθμ'], not: ['στη λαδοκ', 'σε λαδοκ', 'πουγκι', 'σχοινι'] },
  { cat: 'home', sub: 'clean', terms: ['multisurface', 'μαντηλακια πατωμ', '=w5 υγρα μαντηλ', 'σφουγγαριστρ', 'σφουγγαρισμ', 'σαμπουαν για χαλ', 'σαμπουαν χαλι', 'υγρο καθαριστικο πατωμ', 'καθαριστικο υγρο πατωμ', 'καθαριστικο πατωμ', 'υγρο πατωματοσ'] },
  // For the icons: next to the candles, where most stores have it.
  { cat: 'home', sub: 'clean', terms: ['καρβουνακ', 'θυμιαμα', '=λουμινι', '=λουμινακι', 'μοσχολιβαν'] },
  { cat: 'home', sub: 'laundry', terms: ['απορρυπαντικο ρουχων', 'απορρυπαντικο πλυντηριου ρουχ', 'πληντυριου ρουχων'], not: ['θηκη', 'διχτυ'] },
  { cat: 'pets', sub: 'dog', terms: ['ακαθαρσιων σκυλ', 'σακουλεσ ακαθαρσ', 'σακουλακια ακαθαρσ'] },
  { cat: 'pasta', sub: 'pasta', terms: ['noodle', 'nooodle', 'νουντλ', 'νουτλ'] },
  // «σε φυσικό ζωμό» (tuna) is not «ζωμός».
  { cat: 'cooking', sub: 'stock', terms: ['ζωμοσ', 'ζωμου', 'knorr κυβοι'] },
  { cat: 'cooking', sub: 'spices', terms: ['air fryer mix', 'air fryer μειγμα', 'μειγμα air fryer', 'maggi παναρισμα', 'knorr παναρισμα'] },
  { cat: 'snacks', sub: 'biscuits', terms: ['goody', 'μπισκοτα βρωμ', 'μπισκοτα μαλακα βρωμ', 'πολυδημητριακα'], not: ['ψωμ', 'τοστ', 'φρυγαν', 'μπαρ', 'κρακερ', 'κριτσιν', 'αλευρ'] },
  { cat: 'bakery', sub: 'spreads', terms: ['κουταλιου', 'γλ.κουτ'] },
  { cat: 'home', sub: 'clean', terms: ['airwick', 'air wick', '=glade', 'αρωματικο χωρου', 'αποσμητικο χωρου', 'οινοπνευμα φωτιστ', 'φωτιστικο οινοπν', 'κερια με ζελατιν', 'lion μπωλ'] },
  { cat: 'pets', sub: 'other', terms: ['pet υποσεντον'] },
  { cat: 'care', sub: 'body', terms: ['κρεμοσαπουν', 'αλκοολουχοσ λοσιον', 'αντισηπτικη λοσιον'] },
  { cat: 'dairy', sub: 'desserts', terms: ['γλυκοκουταλι'] },
  { cat: 'fresh', sub: 'veg', terms: ['πατατεσ baby', 'baby πατατ', 'σπανακι baby', 'baby σπανακ'], not: ['σαλατ', 'leaf', 'κατεψ', 'κτψ', 'βρεφ', 'μηνων'] },
  { cat: 'fresh', sub: 'fruit', terms: ['=πορτοκαλια='], not: ['χυμοσ', 'μαρμελαδ', 'σιροπ', 'αποξηρ', 'σοκολ'] },
  { cat: 'fresh', sub: 'salads', terms: ['σαλατα iceberg', 'σαλατα σγουρ', 'σαλατα φριζ', 'σαλατα λολα', 'σαλατα γαλλικ', 'σαλατα ροκα'] },
  { cat: 'cheese', sub: 'yellow', terms: ['καπνιστο βερμιου', 'dirollo καπνιστ'] },
  { cat: 'cheese', sub: 'deli', terms: ['καβουρμα', '=χοιρομερι'], not: ['πιτ', 'κονσερβ', 'κρουασαν', 'τοστ', 'τσιπσ', 'chips', 'κριτσιν'] },
  { cat: 'bakery', sub: 'pies', terms: ['ταρτα κισ', '=κισ='] },
  { cat: 'bakery', sub: 'pastry', terms: ['μελομακαρον', 'κουραμπι', 'βασιλοπιτ', 'panettone', 'πανετον', 'pandoro', '=stollen', '=τσουρεκι', 'σιροπιαστ', 'μπακλαβ', 'παστακια', 'ρολακια κανελ', 'σοκολατοπιτ', 'ντονατ', 'honey cake'],
    not: ['μειγμα', 'μιγμα', 'αλευρι', 'χοιριν', 'νωπ', 'χαλβασ', 'γευσ', 'πραλινα με', 'παγωτ', 'λικερ', 'καφε', 'τσαι', 'αρωμα', 'κερι', 'μπυρα', 'φυλλο', 'μπαχαρ', 'σοκολατα γ', 'μπαρα', 'γιαουρτ', 'κατεψ', 'καψουλ'] },
  { cat: 'bakery', sub: 'cereal', terms: ['ποριτζ', 'πορριτζ', 'porridge'], not: ['μηνων', 'βρεφ', 'μπαρ', 'baby'] },
  { cat: 'cooking', sub: 'olives', terms: ['=πικλα', '=πικλεσ', 'αμπελοφυλλ'], not: ['πιπεροριζ', 'κοτοπουλ', 'κατεψ', 'σαλτσ', 'chips', 'τσιπσ', 'γευσ', 'burger', 'σαντουιτσ', 'ντολμα'] },
  { cat: 'drinks', sub: 'spirits', terms: ['=ουζο=', 'αλκοολουχο ποτο', 'οινοπνευματωδεσ ποτο'], not: ['γευσ', 'καραμελ'] },
  { cat: 'home', sub: 'bath', terms: ['βεντουζα αποφρ'] },
  { cat: 'home', sub: 'clean', terms: ['καθαριστικο για χαλι', 'καθαριστικο χαλι'] },
  { cat: 'home', sub: 'insects', terms: ['μυγοσκοτωστρ'] },
  { cat: 'fresh', sub: 'veg', terms: ['σελερι εγχωρ', 'ανιθα εγχωρ'] },
  { cat: 'cooking', sub: 'olives', terms: ['=ελιεσ='], not: ['ψωμ', 'κριτσιν', 'πιτ', 'μπισκοτ', 'κρακερ', 'τυρι', 'λαδι', 'σαλτσ', 'κουλουρ', 'σαπουν', 'μπρουσκετ', 'παξιμαδ', 'φοκατσ', 'focaccia', 'πεστο', 'pesto', 'μπαγκετ', 'cracker', 'ζυμαρικ', 'σαλαμ', 'μορταδελ', 'οινοσ', 'κρασ'] },
  { cat: 'cooking', sub: 'oil', terms: ['=ξυδι=', '=ξιδι='], not: ['τουρσ', 'τσιπσ', 'chips', 'πατατ', 'αγγουρ', 'πικλ', 'πιπερ', 'σνακ', 'κρεμμυδ', 'γευσ', '=lay'] },
  { cat: 'cooking', sub: 'baking', terms: ['καψουλεσ βανιλ'] },
  { cat: 'snacks', sub: 'nuts', terms: ['=φιστικια', '=φυστικια', '=πινατσ', '=peanuts=', 'nut mix', 'mix ξηρων καρπ', 'χουανιτ'], not: ['σοκολ', 'μπαρ', 'βουτυρ', 'παγωτ', 'χαλβ', 'παστελ', 'μπισκ', 'cookie', 'κρεμα', 'γκοφρ', 'μειγμα για'] },
  { cat: 'care', sub: 'other', terms: ['υποσεντον'], not: ['βρεφ', 'μωρ', '=pet', 'σκυλ'] },
  { cat: 'snacks', sub: 'crackers', terms: ['γκοφρετεσ φακ', 'γκοφρετεσ καλαμποκ', 'γκοφρετεσ ρεβ', 'γκοφρετεσ αφρατ', 'γκοφρετεσ ρυζ'] },
  { cat: 'snacks', sub: 'chocolate', terms: ['tabby μπουτι', 'tabby σοκολατα γαλ', 'tabby σε σχημα'] },
  { cat: 'bakery', sub: 'spreads', terms: ['tabby κρεμα', 'ζωγραφοσ μαρμ', 'μαρμελαδα φρουτα'] },
  // Goat's milk is not goat; «Στραγγάτο» and «Ρεγγάτο» are no cat («γάτο»).
  { cat: 'dairy', sub: 'milk', terms: ['=γαλα κατσικισ', '=γαλα esl'] },
  { cat: 'dairy', sub: 'yogurt', terms: ['=γιαουρτι κατσικισ', 'επιδορπιο γιαουρτι', 'απλα στραγγατο'] },
  { cat: 'cheese', sub: 'yellow', terms: ['ρεγγατο', 'regato'] },
  { cat: 'pasta', sub: 'rice', terms: ['ρυζι risotto'] },
  { cat: 'pets', sub: 'dog', terms: ['μπισκοτα σκυλ'] },
  // Said by the stores' own aisles (lib/shelf-aisles), for the stores that tell none.
  { cat: 'cheese', sub: 'deli', terms: ['μορταδελ', '=σαλαμι', 'παριζα', 'φρανκφουρτ', '=wudy', 'λουκανικο', 'λουκανικα='],
    not: ['πιτσ', 'pizza', 'σαντουιτσ', 'ψωμ', 'τοστ', 'πιτα', 'πιτεσ', 'πιτακ', 'πεινιρλ', 'κρουασαν', 'κονσερβ', 'σκυλ', 'γατ', 'dog snack', 'καψουλ', 'μουσταρδ', 'λουκανικοπ', 'μπαχαρ', 'καρυκευμ', 'φασολ', 'σε αλμη'] },
  { cat: 'snacks', sub: 'candy', terms: ['=παστελι', 'παστελακ', '=χαλβασ', '=χαλβα=', 'τσιχλεσ', 'τσιχλα=', '=trident', 'dentyne', '=gummy', 'γλειφιτζουρ'], not: ['μειγμα', 'μιγμα', 'παγωτ', 'σαπουν', 'αφρολουτρ', 'οδοντοκρ', 'γευση τσιχλ'] },
  { cat: 'snacks', sub: 'salty', terms: ['popcorn', 'pop corn', 'ποπ κορν'], not: ['μηχαν', 'κοτοπ', 'παγωτ', 'παρασκευ'] },
  { cat: 'bakery', sub: 'cereal', terms: ['=δημητριακα=', 'corn flakes', '=μουσλι', 'granola', 'γκρανολα'], not: ['μπαρ', '=bar', 'μπισκοτ', 'γιαουρτ', 'κρεμα', 'γαλα', 'σνακ', 'παγωτ', 'ψωμι', 'cookie', 'παστελ', 'κρακερ', 'cake', 'μηνων', 'επιδορπ', 'μπουκι', 'κρεμουλ', '=nan', 'βρεφικ', 'μπολ', 'φρυγαν', 'σπαγγετ', 'κριθαρακ', 'πεν', 'μακβελ', 'ζυμαρ', 'τροφη', 'σοκ.', 'σοκολατα', 'γκοφρετ'] },
  { cat: 'cooking', sub: 'sauces', terms: ['καραμελωμενα κρεμμυδ'] },
  // One odd word sent them elsewhere: «κρέμα» to the body creams, «Gourmet» to
  // the cat, «κοκτέιλ» to the spirits, «τρίγωνα» to the pies (2026-12-23).
  { cat: 'cooking', sub: 'oil', terms: ['κρεμα βαλσαμικ'] },
  // Flour named after what is made of it («Αλεύρι για τσουρέκι», «Αλεύρι Σπιτικά Ζυμώματα Ψωμί»).
  { cat: 'cooking', sub: 'flour', terms: ['αλευρι για', 'αλευρι σπιτικ'] },
  { cat: 'cooking', sub: 'baking', terms: ['κρεμα αραβοσ'], not: ['επιδορπ', 'μηνων', 'βρεφ'] },
  { cat: 'cooking', sub: 'olives', terms: ['αγγουρακι τουρσ', 'αγγουρακια τουρσ'] },
  { cat: 'canned', sub: 'veg', terms: ['πολτοσ ψητησ μελιτζ'] },
  { cat: 'cheese', sub: 'deli', terms: ['πεπερονε', 'πεπερονι'], not: ['πιτσ', 'pizza', 'ριζοτ', 'ψωμ', 'bread', 'τοστ', 'σαντουιτσ', 'σαλτσ', 'κρουασαν', 'τσιπσ', 'chips', 'κατεψ', 'κτψ', 'γευσ', 'πιτα'] },
  { cat: 'cheese', sub: 'spread', terms: ['τριγωνα τυρακ', 'τυρακια τριγων'] },
  { cat: 'cheese', sub: 'spread', terms: ['=mascarpone', '=μασκαρπον'], not: ['gorgonz', 'παγωτ', 'cake', 'κεικ', 'σαλτσ', 'ραβιολ', 'τορτελ', 'πιτσ', 'γευσ', 'σοκολ', 'επιδορπ', 'τιραμισ', 'κρουασαν'] },
  { cat: 'cheese', sub: 'dips', terms: ['παστα ψητησ', 'παστα κοκκινησ ψητησ'] },
  { cat: 'pasta', sub: 'pasta', terms: ['=κουσκουσακ'] },
  { cat: 'drinks', sub: 'soft', terms: ['mocktail'], not: ['perrier', 'νερο'] },
  { cat: 'drinks', sub: 'spirits', terms: ['μηλιτησ', 'μηλοκλεφτ', 'kopparberg', 'strongbow', 'somersby'] },
  { cat: 'meat', sub: 'meat', terms: ['σουτζουκακια προψημ'] },
  { cat: 'care', sub: 'women', terms: ['liposan', 'labello', 'lip balm', 'balm χειλ'] },
  { cat: 'fresh', sub: 'salads', terms: ['σαλατα φρεσκουλησ', 'φρεσκουλησ σαλατ', 'μπαρμπα σταθησ σαλατ'] },
  { cat: 'baby', sub: 'nappies', terms: ['υποσεντονα βρεφ', 'βρεφικα υποσεντ', 'υποσεντονα μωρ'] },
  { cat: 'bakery', sub: 'bread', terms: ['=ψωμι=', '=ψωμακια'], not: ['κατεψ', 'φρυγαν', 'σαντουιτσ', 'μειγμα', 'αλευρι', 'τριμμα', 'λουκανικ', 'μαγια', 'για ψωμ', 'μαχαιρ', 'σακουλ', 'θηκη', 'ταψακ', 'φορμα'] },
  { cat: 'care', sub: 'shave', terms: ['ξυρισμα', 'after shave', 'aftershave', '=gillette'], not: ['αποτριχ'] },
  { cat: 'home', sub: 'clean', terms: ['=λεκανη=', 'λεκανακι'], not: ['αλατ', '=wc', 'τουαλετ', 'καθαρ', 'χλωρ', 'μπανι', 'foam'] },
  { cat: 'drinks', sub: 'energy', terms: ['powerade', 'gatorade', 'ισοτονικο', 'sports drink', 'energy drink', 'ενεργειακο ποτο'], not: ['μπαρ', 'σκονη', 'ζελε'] },
  { cat: 'snacks', sub: 'crackers', terms: ['κριτσιν', 'grissini'], not: ['τυρι', 'παγωτ'] },
  { cat: 'cooking', sub: 'baking', terms: ['μειγμα για κεικ', 'μιγμα για κεικ', 'μειγμα για muffin', 'μιγμα για muffin', 'μειγμα για pancake', 'μιγμα για pancake', 'μειγμα για brownie', 'μειγμα για κρεπ', 'μιγμα για κρεπ', 'μειγμα για βαφλ', 'μειγμα για cookies', 'μειγμα για cake', 'μειγμα για παγωτ', 'μιγμα για παγωτ', 'μειγμα κεικ', 'μιγμα κεικ', 'μειγμα για προφ', 'μειγμα προφιτ', 'γιωτησ προφιτ', 'easy bake', '1,2 bake'] },
  { cat: 'care', sub: 'body', terms: ['κρεμα σωματοσ', 'γαλακτωμα σωματοσ', 'λοσιον σωματοσ', 'λαδι σωματοσ', 'body lotion', 'body butter', 'body milk', 'body cream', 'body scrub', 'body mist', '=σωματοσ', 'κρεμα χεριων'],
    not: ['βρεφ', 'μωρ', 'baby', 'παιδ', 'αποτριχ', 'προσωπ'] },
  { cat: 'fresh', sub: 'veg', terms: ['πιπεριεσ πορτοκαλι', 'πιπερια πορτοκαλι'] },
  { cat: 'drinks', sub: 'coffee', terms: ['φιλτρα καφ', 'φιλτρο καφ', 'jacoqmotte φιλτρ', 'jacqmotte φιλτρ'], not: ['μηχαν', 'καφετιερ'] },
  { cat: 'dairy', sub: 'cream', terms: ['φινα κουζινα'] },
  { cat: 'drinks', sub: 'coffee', terms: ['=καφεσ espresso', '=καφεσ ελληνικοσ', '=καφεσ φιλτρου'], not: ['μηχαν', 'καφετιερ', 'φλιτζ', 'κουπα', 'θερμοσ', 'παγωτ', 'σοκολ', 'λικερ', 'γευσ'] },
  { cat: 'home', sub: 'kitchen', terms: ['σφουγγαρακι κουζιν', 'σφουγγαρακια κουζιν', 'σφουγγαρι κουζιν'] },
  // Cut fruit in a cup is fruit, «κομπόστα» is a tin; neither is a salad.
  { cat: 'fresh', sub: 'fruit', terms: ['αγροκηποσ  φρουτοσαλατ', 'αγροκηποσ φρουτοσαλατ', 'αγροκηποσ ροδακιν', 'αγροκηποσ τροπικ', 'τροπικα φρουτα αγροκηπ'] },
  { cat: 'canned', sub: 'veg', terms: ['=κομποστα=', '=κομποστεσ=', 'φρουτοσαλατα σε', 'φρουτοσαλατα 5 φρουτα'], not: ['κηπ', 'φυτ', 'χωμα', 'μηνων'] },
  { cat: 'fresh', sub: 'fruit', terms: ['=φρουτοσαλατα'], not: ['σιροπ', 'μηνων', 'βρεφ', 'χυμοσ', 'monte', 'ζελε', 'γευσ'] },
  { cat: 'bakery', sub: 'spreads', terms: ['=μαρμελαδα=', '=mermelada'], not: ['με μαρμελ', 'μπισκ', 'κρουασαν', 'ντονατ', 'κεικ', 'μπαρ', 'παστα φλ', 'πιτ', 'σοκολατακ', 'μπουκι', 'λουκουμ', 'κρεμα', 'τυρι', 'γεμισ', 'κουλουρ', 'πουρακ', 'τσουρεκ', 'παγωτ', 'βαζ', 'γευσ'] },
  { cat: 'bakery', sub: 'bars', terms: ['=μπαρα χουρμ', '=μπαρα πρωτειν', '=μπαρεσ πρωτειν'] },
  { cat: 'drinks', sub: 'coffee', terms: ['κρεμα compleat'] },
  { cat: 'dairy', sub: 'milk', terms: ['=yfood'] },
  // Words that mislead where the name is all we have (Lidl's and the leaflets' own things,
  // 2026-12-24): a beef cut called «ποντίκι», a chocolate liqueur. The shelf is the other stores'.
  { cat: 'meat', sub: 'meat', terms: ['=ποντικι'], and: ['βοει', 'βοδιν', 'μοσχ'] },
  { cat: 'meat', sub: 'meat', terms: ['=ribs=', 'spareribs', '=πορκετα'], not: ['chips', 'τσιπσ', 'πατατ', 'σαλτσα', 'sauce', 'γευσ', 'μπαχαρ'] },
  { cat: 'meat', sub: 'poultry', terms: ['cordon bleu'], not: ['χοιριν', 'μοσχ', 'βοδιν', 'ψαρ'] },
  { cat: 'drinks', sub: 'spirits', terms: ['=λικερ='], not: ['σοκολατιν', 'σοκολατακ', 'πραλιν', 'τρουφ', 'παγωτ', 'καραμελεσ', 'γεμισ', 'γευσ', 'ποτηρ'] },
  { cat: 'drinks', sub: 'tea', terms: ['=κακαο σκονη', '=κακαο σε σκονη'], not: ['τρουφ', 'πασπαλ'] },
  { cat: 'dairy', sub: 'milk', terms: ['drink eat', 'drink & eat'] },
  { cat: 'dairy', sub: 'milk', terms: ['becel'], and: ['=γαλα=', 'ροφημα γαλακτ'] },
  { cat: 'dairy', sub: 'desserts', terms: ['=κωκ=', '=κανταιφακι', '=παστα αμυγδαλου', '=παστα σοκολατιν', '=παστεσ='], not: ['=σοκολατα=', 'σαρδελ', 'penne', 'barilla', 'ζυμαρικ', 'σιροπιαστ'] },
  { cat: 'baby', sub: 'food', terms: ['ροφημα γαλακτοσ σκονη', 'ροφημα γαλακτοσ plus'] },
  { cat: 'snacks', sub: 'candy', terms: ['=καριοκ'] },
  { cat: 'snacks', sub: 'wafers', terms: ['lacta πραλιν', '=ιον 3 γευσεισ'] },
  { cat: 'snacks', sub: 'biscuits', terms: ['=λεπκουχ', 'lebkuch'] },
  { cat: 'cooking', sub: 'sauces', terms: ['κρεμμυδια καραμελ', 'καραμελωμενα κρεμμυδ', 'καραμελωμενο κρεμμυδ'], not: ['chips', 'τυρι', 'χουμουσ', 'λουκανικ', 'χοιριν', 'μπιφτεκ', '=με καραμελ'] },
  { cat: 'cheese', sub: 'dips', terms: ['=κηπουρου='], not: ['ετοιμη σαλατα'] },
  { cat: 'fresh', sub: 'veg', terms: ['τοματεσ τσαμπι', 'τοματεσ σε τσαμπι', 'τοματα τσαμπι'] },
  { cat: 'fresh', sub: 'fruit', terms: ['=litchi', '=λιτσι'], not: ['χυμο', 'οινοσ', 'αφρωδ', 'τσαι', 'ποτο', 'παγωτ', 'γευσ', 'αρωμα'] },
  { cat: 'pasta', sub: 'pasta', terms: ['=girasoli', '=τζιραζολι'] },
  { cat: 'fresh', sub: 'veg', terms: ['=σχοινοπρασο εγχ', '=σχοινοπρασο  25', '=σχοινοπρασο 25', '=σχοινοπρασο chiv'] },
  { cat: 'drinks', sub: 'tea', terms: ['φιλτρα τσαγιου', 'φιλτρο τσαγιου'] },
  { cat: 'bakery', sub: 'spreads', terms: ['=φυστικοβουτυρ', '=φιστικοβουτυρ'], not: ['μπαρ', '=bar', 'μπισκ', 'cookie', 'ταρτακ', 'πουρακ', 'granola', 'γκρανολ', 'βρωμ', 'μπουκι', 'cups', 'παγωτ', 'γευσ', 'κριτσιν', 'γκοφρ', 'σε σχημα', 'κρουασαν', 'ντονατ', 'δημητριακ', 'σνακ'] },
  // Straws, not the grill's «καλαμάκια κοτόπουλο».
  { cat: 'home', sub: 'kitchen', terms: ['=καλαμακι'], not: ['κοτοπουλ', 'χοιριν', 'σουβλ', 'κρεα', 'αρνι', 'μοσχ', 'κατεψ', 'κτψ', 'γαλοπουλ', 'προβατ', 'γυρο', 'νωπ', 'φιλετ', 'ποτηρι', 'παγουρ', 'μαρινα', 'κιλο', 'γαριδ', 'ξιφι'] },
  // What stood on no shelf, or on two, for want of a word (every shelf-less name read 2026-12-25).
  { cat: 'home', sub: 'clean', terms: ['=σκουπα=', '=σκουπεσ=', '=σκουπακι', '=φαρασ', '=κουβασ=', '=κουβα=', '=παρκετεζ', 'πανι μικροιν', 'πανακια για ξυλιν', 'πετσετα απορροφ', 'σακουλεσ ηλεκτ', 'σακουλα ηλεκτ', 'αλκοολουχα λοσιον', 'sanitizer spray', 'γυαλιστο ξυλιν'],
    not: ['παιδικ', 'παιχνιδ', 'τουαλετ', '=wc', 'γιαουρτ', 'τυρ', 'φετα', 'ελιεσ', 'μπαχαρ', 'αλατι', 'μαγιον', 'κιλ', 'σκυλ', 'γατ'] },
  { cat: 'home', sub: 'kitchen', terms: ['=chopsticks'] },
  { cat: 'baby', sub: 'nappies', terms: ['=libero='] },
  { cat: 'care', sub: 'body', terms: ['σαπουνι λευκο'] },
  { cat: 'drinks', sub: 'energy', terms: ['ορου γαλακτ', 'οροσ γαλακτ', 'σκονη πρωτειν', 'πρωτεινη αρακα', 'μειγμα πρωτειν', 'κρεατιν', 'creatine', 'bcaa', '=whey', 'on gold', 'pre workout', 'biotechusa πρωτ', 'πρωτεινη vegan'],
    not: ['μπαρα', 'μπαρεσ', '=bar', 'μπισκοτ', 'κροκετ', 'βουτυρ', 'γιαουρτ', 'τυρι', 'ψωμ', 'σκυλ', 'γατ'] },
  { cat: 'drinks', sub: 'coffee', terms: ['=milcafe', 'melitta compleat', 'κρεμα compleat'] },
  { cat: 'drinks', sub: 'tea', terms: ['=marchoc', 'κακαο criollo'] },
  { cat: 'snacks', sub: 'salty', terms: ['σνακ φετα', '=palse=', 'κρακερ γαριδ', 'crisp protein'] },
  { cat: 'snacks', sub: 'candy', terms: ['παρασκευασμα σησαμ', 'εδεσμα σησαμ', 'εδεσμα ταχιν', 'original caramel bites'] },
  { cat: 'canned', sub: 'veg', terms: ['ψητη μελιτζανα', 'σταμναγκαθι φιλ'], not: ['κατεψ', 'κτψ', 'σαλατ', 'παστα'] },
  { cat: 'cooking', sub: 'sauces', terms: ['κρεμα μαυρησ τρουφ', 'κρεμα λευκησ τρουφ', 'κρεμα τρουφασ'], not: ['βαλσαμικ', 'σαλτσα'] },
  { cat: 'care', sub: 'women', terms: ['σφουγγαρι καθαρισμου προσωπ'] },
  { cat: 'home', sub: 'clean', terms: ['γαντια κουζιν', 'γαντια latex', 'γαντια comfort'] },
  { cat: 'drinks', sub: 'tea', terms: ['=ιβισκοσ='], and: ['20x', '10x', 'φακ', 'αφεψ'], not: ['κρυο', 'σαπουν', 'αφρολ', 'καθαρ'] },
  { cat: 'drinks', sub: 'spirits', terms: ['=rtd='] },
  { cat: 'drinks', sub: 'wine', terms: ['=moscato'], not: ['spritz', 'γευσ', 'ξυδι', 'ποτηρ', 'κολων'] },
  { cat: 'dairy', sub: 'milk', terms: ['=ξυνογαλ', '=ξινογαλ', '=noulac', 'protein food to go'], not: ['τραχαν', 'πιτ'] },
  { cat: 'dairy', sub: 'yogurt', terms: ['στραγγιστο αγελ', 'στραγγιστο προβ', 'στραγγιστο κατσ'], not: ['τυρι', 'κρεμα'] },
  { cat: 'dairy', sub: 'butter', terms: ['so_soft', 'βουτ.&φυτ'] },
  { cat: 'dairy', sub: 'desserts', terms: ['=τιραμισου', 'bonta divina'], not: ['παγωτ', 'κεικ', 'μπισκοτ', 'σοκολατ', 'panettone', 'pandoro', 'γευσ', 'λικερ', 'κρεμα', 'μπαρα', '=bar', 'gelato', 'καφε', 'cookie', 'πρωτειν', 'protein'] },
  { cat: 'meat', sub: 'poultry', terms: ['=κοπανακι', 'νεαρη χηνα'], not: ['κατεψ', 'κτψ', 'πανε', 'αρνι', 'σοκολ', 'γευσ', 'chips', 'γατ', 'σκυλ'] },
  { cat: 'meat', sub: 'fish', terms: ['=γαμπαρη', '=γαμπαρεσ'], not: ['κατεψ', 'κτψ', 'πιτσ', 'σαλτσ', 'ζυμαρ', 'σουπ'] },
  { cat: 'meat', sub: 'meat', terms: ['αγριοχοιρ'], not: ['σκυλ', 'γατ', 'nugget', 'purina', 'καπνιστ', 'σαλαμ', 'λουκαν', 'πατε', 'κροκετ'] },
  { cat: 'pasta', sub: 'pasta', terms: ['=bucatin', '=fettucc', '=fettucin', '=mafaldin', '=vermicell', '=sedani', '=κοραλλακι', 'ελληνικη σπορα', '=κουσκουσ=', '=couscous', 'maggi pan meal'], not: ['ρυζ', 'σαλατ', 'salad', 'σαλτσ', 'κατεψ', 'ετοιμ', 'φυτ', 'λιπασμ', 'carbonara'] },
  { cat: 'canned', sub: 'veg', terms: ['sweet corn', 'mexican mix', 'mexico mix', 'el dorado mix', 'βλασταρια μπαμπου', 'κουπακια ανανα', 'κουπακια ροδακιν', 'κουπακια mix φρουτ'], not: ['κατεψ', 'κτψ', 'chips', 'τσιπσ', 'γευσ', 'snack', 'σνακ'] },
  { cat: 'canned', sub: 'meals', terms: ['chef select spring'] },
  { cat: 'cooking', sub: 'olives', terms: ['=jalapeno'], not: ['chips', 'τσιπσ', 'nacho', '=dip', 'cheese', 'τυρι', 'salsa', 'sauce', 'σαλτσ', 'γευσ', 'burger', 'λουκαν', 'κατεψ', 'πατατ', 'μπιφτεκ', 'τορτιγ', 'mayo', 'μαγιον', 'popper', 'cracker', 'snack', 'σνακ', 'φιστικ', 'φυστικ', 'σκονη', 'ταμπασκ', 'tabasco'] },
  { cat: 'cooking', sub: 'spices', terms: ['=μαχλεπι'], not: ['τσουρεκ', 'κουλουρ', 'μπισκοτ', 'κεικ', 'λικερ', 'γευσ'] },
  { cat: 'cooking', sub: 'spices', terms: ['=μπουκοβο', 'κροκοσ κοζανησ', 'σαφραν νημ', '=δεντρολιβανο', '=mccormick', 'spice mix', 'maggi air fryer'],
    not: ['βουτυρ', 'τυρι', 'γραβιερ', 'κεφαλ', 'κασερ', 'ταλαγαν', 'μουσταρδ', 'σαλτσ', 'μελι', 'τσαι', 'ριζοτ', 'λουκαν', 'ψωμ', 'παξιμ', 'κουλουρ', 'κριτσ', 'τσουρεκ', 'καθαρ', 'χωρου', 'σαμπουαν', 'μαλλι', 'ελιεσ', 'γευσ', 'τσιπσ', 'chips', 'λαδι', 'φυτο', 'πατατ', 'κρακερ', 'αφεψ', 'φακελ'] },
  { cat: 'cooking', sub: 'spices', terms: ['=σουσαμι', '=σησαμι'],
    not: ['παρασκευασμα', 'γκουμα', 'παστελ', 'κουλουρ', 'κριτσ', 'κρακερ', 'cracker', 'ψωμ', 'μπαγκετ', 'παξιμ', 'φρυγαν', 'noodle', 'ramen', 'μπαρ', 'χαλβα', 'ταχιν', 'λαδι', 'ελαιο', 'σνακ', 'snack', 'πιτ', 'φυλλο', 'μπισκοτ', 'cookie', 'τυρ', 'φετα', 'stick', 'στικ', 'στιξ', 'ροδελ', 'burger', 'hot dog', 'bagel', 'φιλετ', 'κοτοπ', 'dressing', 'σαλτσ', 'sauce', 'μελι', 'αμυγδ', 'mix', 'μιξ', 'μειγμα', 'μιγμα', 'παστα', 'γλυκ', 'μαντολ', 'γκοφρ', 'ρυζ', 'τορτιγ', 'bites', 'μπουκ', 'κατεψ', 'σολομ', 'τονο', 'γευσ', 'καρυδ', 'φιστικ', 'φυστικ', 'ξηρ', 'εδεσμα', 'σιμιτ', 'χειροποιητ', 'pretzel', 'πρετσελ', 'grissini', 'thins', 'τραγαν'] },
  { cat: 'cooking', sub: 'baking', terms: ['=κρεμοριο', '=γλυκοζη=', 'mincemeat', 'ξινο σκονη', 'κιτρικο οξυ'], not: ['καθαρ', 'αφαιρετ', 'ποτο', 'καραμελ', 'ταμπλετ'] },
  { cat: 'cooking', sub: 'sugar', terms: ['=μελασα='], not: ['βουτυρ', 'μπισκοτ', 'bbq', 'sauce', 'σαλτσ', 'κρακερ', 'δημητριακ', 'μπαρ', 'ταχιν'] },
  { cat: 'cooking', sub: 'oil', terms: ['αρτυμα λεμον', 'αρτυμα πρασινο λεμον', 'μειγμα φυτικων ελαι'] },
  { cat: 'cooking', sub: 'stock', terms: ['demi glace'] },
  { cat: 'cooking', sub: 'other', terms: ['taco kit', 'dinner kit', 'taco shells', 'σουσι meal kit'] },
  { cat: 'bakery', sub: 'spreads', terms: ['=γυρη=', 'αλλειμα', 'σαραντη γλυκο'], not: ['μπαρ', 'σαμπουαν', 'κρεμα προσ'] },
  { cat: 'bakery', sub: 'rusks', terms: ['=ντακοσ', '=ντακοι', '=παξιμ.'], not: ['παστ', 'σοκ', 'σαλατα', 'τσιπσ', 'chips', 'γευσ'] },
  { cat: 'bakery', sub: 'pastry', terms: ['=ταρτακι=', '=σαραγλ', '=χανουμ', '=μιλφειγ', '=tortini'], not: ['παγωτ', 'κατεψ', 'κρεμα', 'κρ.ζαχ', 'γευσ', 'μειγμα', 'μιγμα', 'φυλλ', 'σφολιατ'] },
  { cat: 'snacks', sub: 'candy', terms: ['=μελεκουν', 'chupa chups', '=skittles'], not: ['μπαρ', '=bar', 'αναψυκτ', 'ml', 'παγωτ', 'drink'] },
  { cat: 'snacks', sub: 'wafers', terms: ['=tronky', '=pralines='], not: ['παγωτ', 'ice cream', 'cone', 'σοκ'] },
  { cat: 'snacks', sub: 'salty', terms: ['pop-o-tops'] },
  // Placed by a store's aisle or by habit for want of a word (the ~2,300 such names, 2026-12-25).
  { cat: 'drinks', sub: 'spirits', terms: ['=μπραντυ', '=breezer', 'mg spirit'], not: ['σοκολατ', 'γευσ μπραντ', 'κεικ', 'cake'] },
  { cat: 'drinks', sub: 'energy', terms: ['vitamin well'] },
  { cat: 'drinks', sub: 'soft', terms: ['=bolero', 'dellos aloe', 'aloe vera pineapple', 'λουξ βυσσιναδα'] },
  { cat: 'drinks', sub: 'juice', terms: ['nutrino lab'] },
  { cat: 'drinks', sub: 'tea', terms: ['mrgrand κακαο'] },
  { cat: 'snacks', sub: 'nuts', terms: ['=αραχιδεσ', '=αραχιδα='], not: ['βουτυρ', 'σοκολ', 'μπαρ', '=bar', 'παγωτ', 'λαδι', 'μπισκοτ', 'γαριδακ', 'ελαιο', 'cookie', 'πραλιν'] },
  { cat: 'snacks', sub: 'nuts', terms: ['βυσσινο επικαλ'] },
  { cat: 'snacks', sub: 'chocolate', terms: ['=maltesers'], not: ['παγωτ', 'ροφημ', 'μπισκοτ', 'biscuit', 'πραλιν', 'αλειμμ', 'spread', 'κεικ', 'τουρτ', 'drink', 'cookie'] },
  { cat: 'cheese', sub: 'deli', terms: ['=speck='], not: ['πιτσ', 'pizza', 'σαντουιτ', 'τορτελ', 'ζυμαρ', 'chips', 'κατεψ'] },
  { cat: 'cheese', sub: 'deli', terms: ['παστουρμασ', 'παστιρμασ'], not: ['πιτ', 'κατεψυγμενη', 'πιτσ'] },
  { cat: 'cooking', sub: 'baking', terms: ['=vahine', 'διττανθρακικο αμμων', 'μαστιχα χιου ψιλ'] },
  { cat: 'cooking', sub: 'oil', terms: ['=φυτινη', '=μινερβινη'] },
  { cat: 'cooking', sub: 'sauces', terms: ['=mirin=', 'wok sauce', '=chutney', '=τσατνεϊ', '=τσατνει'], not: ['τυρι', 'κρακερ', 'cracker', 'chips', 'τσιπσ'] },
  { cat: 'cooking', sub: 'spices', terms: ['εστραγκον', 'krokos koz', 'τσιλι τριμμ', 'κρεμμυδι αποξηρ', 'crispy onions', 'fried onions'], not: ['κατεψ', 'κτψ', 'chips', 'burger', 'τυρι', 'ψωμ', 'sauce', 'σαλτσ', 'μουσταρδ'] },
  { cat: 'pasta', sub: 'pasta', terms: ['=πληγουρι', '=πλιγουρι', '=κινοα bio', 'λευκη κινοα', 'κινοα τριχρωμ', 'κινοα βασιλ', 'φαγοπυρο σπορ', 'κεχρι αποφλ', 'σιταρι αποφλ', 'σιταρι ελλην'],
    not: ['κατεψ', 'κτψ', 'σαλατ', 'salad', 'λαχανικ', 'κοτοπ', 'φακεσ', 'ατμο', 'γευμα', 'ποπ=', 'οσπριαδ', 'κρουτ', 'ψωμ', 'παξιμ', 'dressing', 'δημητριακ', 'μπουρεκ', 'ντολμ'] },
  { cat: 'canned', sub: 'fish', terms: ['=τσιροσ='], not: ['σιτ', 'κατεψ', 'κιλου', 'κιλο='] },
  { cat: 'canned', sub: 'veg', terms: ['φασολια λευκα βρασ', 'φασολια κοκκινα 400', 'ρεβιθια βρασμ', 'φασολια λευκα μαγ', 'nutri valley γαλοπ', 'nutri valley κοτοπ', 'μπηφ'], not: ['κατεψ', 'κτψ', 'μπιφτεκ', 'burger'] },
  { cat: 'canned', sub: 'meals', terms: ['κεφτεδακια σε σαλτσα', '=ρεβιθαδα=', 'φαβα με κρεμμυδ'], not: ['κατεψ', 'κτψ'] },
  { cat: 'baby', sub: 'food', terms: ['nestle μπισκοτακια'] },
  { cat: 'baby', sub: 'care', terms: ['chicco κουταλ'] },
  { cat: 'snacks', sub: 'candy', terms: ['=υποβρυχιο', 'βανιλια χιου'], not: ['παγωτ', 'λικερ', 'γιαουρτ', 'μπισκοτ', 'κεικ'] },
  { cat: 'snacks', sub: 'chocolate', terms: ['=smarties=', '=m&m'], and: ['κουφετ'], not: ['παγωτ', 'επιδορπ', 'γιαουρτ', 'cookie'] },
  { cat: 'snacks', sub: 'biscuits', terms: ['=πλεξουδακι'], not: ['ψωμ', 'τσουρεκ', 'κατεψ'] },
  { cat: 'bakery', sub: 'spreads', terms: ['γλυκο κερασι βαζο'] },
  { cat: 'bakery', sub: 'pastry', terms: ['μουστοκουλουρ', 'πτι φουρ', '=πτιφουρ'], not: ['φορμ', 'θηκ', 'κατεψ'] },
  { cat: 'bakery', sub: 'rusks', terms: ['=καυκαλο', 'παξιμαδια κριθαρ'] },
  { cat: 'bakery', sub: 'bars', terms: ['=instabar'] },
  { cat: 'pasta', sub: 'legumes', terms: ['=φακορυζο'], not: ['παλιρρ', 'paliria', 'κονσερβ', 'ετοιμ', 'κατεψ'] },
  { cat: 'cooking', sub: 'sauces', terms: ['σαλτσα rana', 'σαλτσα κρανμπ'] },
  { cat: 'cooking', sub: 'other', terms: ['κρεμα καρυδασ'], not: ['σωσ', 'sauce', 'korma', 'παγωτ', 'μαλλι', 'σωματ', 'γεμιστ', 'κεικ', 'cake'] },
  { cat: 'cooking', sub: 'olives', terms: ['=κριταμο', 'λαχανο kuhne'] },
  { cat: 'care', sub: 'oral', terms: ['οδοντοβουρτσα παιδ', 'junior οδοντ'] },
  { cat: 'home', sub: 'bath', terms: ['=viakal'] },
  { cat: 'home', sub: 'kitchen', terms: ['scotch brite fresh'] },
  { cat: 'home', sub: 'laundry', terms: ['color block', '=ace gentile'] },
  { cat: 'home', sub: 'clean', terms: ['=wd-40', 'αντισκωριακ'] },
  { cat: 'pets', sub: 'other', terms: ['petline μαντ'] },
  { cat: 'bakery', sub: 'cereal', terms: ['minions cr. pil', 'παιδ.δημ.'] },
  { cat: 'bakery', sub: 'bars', terms: ['=flapjack'] },
  { cat: 'frozen', sub: 'fish', terms: ['=surimi', '=σουριμι', '=γλαυκοσ', '=γλαυκου'], not: ['σαλατ', 'σουσι', 'sushi', 'γατ'] },
  { cat: 'frozen', sub: 'icecream', terms: ['=polaretti'] },
  { cat: 'care', sub: 'women', terms: ['3 enzyme peel', 'anti pore strips', 'clean control strip', 'clear up strips', 'gel καθαρισμου detox', 'derma skin clear', 'αναζωογονητικο gel καθαρ', 'cleans gel', 'μασκα για το πηγουν', 'hertleaf', 'dermo expert', '4brows', 'red berries scrub', '=tampax'] },
  { cat: 'care', sub: 'other', terms: ['υγιεινησ ενηλικ', 'καθαρισμου ενηλικ'] },
  { cat: 'baby', sub: 'care', terms: ['kids κρεμα μαλλ'] },
  { cat: 'pets', sub: 'cat', terms: ['m.g.στειρ', '=sterilcat', 'perfect fit', '=catnip', '=catisfactions'] },
  { cat: 'pets', sub: 'dog', terms: ['=κοκαλο=', '=κοκκαλο=', 'κοκκαλο κομπ', 'πουρακια στριφ', 'πουρακια φυσικ', 'πουρακια τραγ', '=adventuros', 'κουταβι', 'chewy braids', 'flavour rolls', 'οδηγοσ πτυσσ', 'πτυσσομενοσ οδηγ', 'οδηγοσ μονοσ', '=περιλαιμιο', 'ρυζι μαsκυ', 'ρυζι μασκυ', 'dentalife small', 'dentalife medium', 'dentalife large'],
    and: ['pet', 'le chef', '8in1', 'adventuros', 'flexi', 'κουταβι', 'swweeties', 'sweeties', 'περιλαιμ', 'μαsκυ', 'μασκυ', 'purina'], not: ['γατ', '=cat='] },
];
// The smell of a soap, the vinegar in a washing-up liquid, the cat's dinner: a food
// word in such a name is no food.
const NOT_FOOD = /πιατων|απορρυπαντ|καθαριστ|σαπουν|αφρολουτρ|σαμπουαν|σωματοσ|σερβιετ|\s(body|κερι|κερια|γατ\S*|σκυλ\S*|friskies|whiskas)\s/;
/** The kinds above, for the test that finds the ones no name can reach. */
export const KNOWN_KINDS: readonly { cat: string; sub: string; terms: string[]; and?: string[]; not?: string[] }[] = KNOWN;
const PARTY = { cat: 'home', sub: 'kitchen' };
type At = (text: string) => number;
let knownTests: { food: boolean; terms: At[]; and?: At[]; not?: At[] }[] | undefined;
const knownKind = (text: string, full = text): { cat: string; sub: string } | undefined => {
  if (isParty(full)) return PARTY;
  const notFood = NOT_FOOD.test(text);
  knownTests ??= KNOWN.map((k) => ({ food: FOOD.includes(k.cat), terms: k.terms.map(compile), and: k.and?.map(compile), not: k.not?.map(compile) }));
  const i = knownTests.findIndex((k) => !(notFood && k.food) && k.terms.some((at) => at(text) >= 0)
    && !(k.and && !k.and.some((at) => at(full) >= 0)) && !k.not?.some((at) => at(text) >= 0));
  return KNOWN[i];
};

// Groups tried, in this order, when a product's own department finds no
// words: the specific ones first, fresh last (its words are the most common).
// Frozen is not here: a frozen product is known by its aisle or its name
// (FROZEN_WORD); a plain «Λαβράκι» is fresh fish.
const GLOBAL_ORDER = ['baby', 'pets', 'care', 'home', 'drinks', 'canned', 'snacks', 'bakery', 'pasta', 'cooking', 'cheese', 'dairy', 'meat', 'fresh'];
// No \b after λιτ: in JavaScript it never holds between two Greek letters («1 λίτρο»).
const ML = /\d\s*((ml|lt|l)\b|λιτ)/;

function pickIn<T extends { id: string; terms: string[] }>(key: string, list: T[], text: string, strongOnly = false, byWord = false, fromFood = false): T | null {
  // Product words only: flavour words keep the list order («Snack Break
  // Φουντούκι» is a nut, though «snack» comes first).
  if (byWord && strongOnly) {
    let pick: T | null = null;
    let at = -1;
    for (const x of list) {
      if (x.terms.length === 0) continue;
      const i = firstAt(`${key}/${x.id}`, x.terms, text, strongOnly);
      if (i >= 0 && (at < 0 || i < at)) { pick = x; at = i; }
    }
    if (pick) return pick;
  }
  // List order (and, in a byWord group, the brands once no product word hit).
  for (const x of list) if (x.terms.length > 0 && hits(`${key}/${x.id}`, x.terms, text, strongOnly, fromFood)) return x;
  return null;
}

// «Κατεψυγμένο»/«ΚΤΨ» in the name or the store's aisle, or «Παγωτό» as the
// product word: it is in the freezer, whatever aisle it is filed under (not
// «κατάψυξης», which is freezer bags; not «μείγμα για παγωτό» or cones).
// Brands that only sell frozen goods count too («Χρυσή Ζύμη Τρίγωνα»).
const FROZEN_WORD = /κατεψυγμ|\sκτψ[\s.]|culinea paella|χρυση ζυμη|mccain|ecofrost|\s(ardo|hortex|lutosa|farm frites|harvest basket|vegeterra|καρδισ|kardis|εκλεκτη σοδεια|7 θαλασσεσ|μουραγιο|kolymbi|sargopesca)\s|φουρνιστο\s|=?gelato|gelatelli|mr\.? croquette|mr\.? croket|τυροκροκετ|ψαροκροκετ|πατατοκροκετ/;
// A jar with a drained weight is not frozen, whatever a leaflet reader said.
const JARRED = /στραγ\S* βαρ|τουρσι|πολτοσ ψητ|κομποστ|κονσερβ|με?ιγμα (για )?(παναρισμ|παγωτ)/;
const TINNED = /σε σιροπ|γιαχνι|κονσερβ|κομποστα/;
const NOT_ICE = /σαμπουαν|αφρολουτρ|οδοντ|oral-? ?b\s|χαρτομαντ|χαρτοπετσ|μαντηλακ|\slip\s/; // «Frozen», the film
const ICE_CREAM = /παγωτ|γρανιτ[αε]|σορμπε|sorbet|algida|cornetto|calippo|magnum|ξυλακι.*(βανιλ|κακαο|σοκολ)/;
const NOT_ICE_CREAM = /μειγμα|μιγμα|καλαμακ|χωνακια για|για παγωτ|γευσ/;
// Stores file ice cream under «Σνακ & Γλυκά» too: a sweet sold by volume
// there («Magic Ξυλάκι Double Chocolate 85ml») that is not a drink.
const SWEET = /βανιλ|σοκολ|choco|καραμελ|cookie|μπισκοτ|κακαο|φραουλ|φουντουκ|hazelnut|oreo|bueno|kinder|snickers|bounty|ξυλακ|κυπελ|χωνακ/;
const NOT_SWEET_ICE = /ροφημ|drink|(^|\s)γαλα(\s|$)|milk|protein|πρωτειν|ποτο|χυμ|καφε|coffee|latte|shake|pudding|πουτιγκ|σιροπ|εκχυλισμ|γλυκαντικ|βαλσαμ|(^|\s)υγρο|σαντιγ|κρεμα γαλακτ|(^|\s)(fanta|cola|coca|pepsi|sprite|soda)|αναψυκτ/;
function isFrozen(dept: string | null | undefined, head: string, full: string): boolean {
  return FROZEN_WORD.test(full) || (!!dept && FROZEN_WORD.test(` ${norm(dept)} `) && !TINNED.test(full)) || (!(dept && NON_FOOD.has(DEPT_GROUP[dept])) && ICE_CREAM.test(head) && !NOT_ICE_CREAM.test(head))
    || (dept === 'Σνακ & Γλυκά' && ML.test(full) && SWEET.test(full) && !NOT_SWEET_ICE.test(full));
}

const GROUP_BY_ID = new Map(BROWSE_TREE.map((g) => [g.id, g]));

const BY_WEIGHT = new Set(['fresh', 'snacks']);
function excluded(g: BrowseGroup, full: string): boolean {
  if (g.exclude && hits(`${g.id}!`, g.exclude, full) && !(g.unless && hits(`${g.id}+`, g.unless, full))) return true;
  // Nothing sold by volume is produce or a snack («Ρόφημα Φιστίκι 1lt»).
  return BY_WEIGHT.has(g.id) && ML.test(full);
}

// Fruit and vegetables: only what IS the fruit. A store's fresh aisle may name
// it any way; anywhere else the name must start with it («Αχλάδια Κρυστάλλια»,
// «Ελληνικοί λωτοί»), not with a brand («Γιώτης Φαρίνα Πορτοκάλι»). Frozen,
// tinned, snack and non-food aisles are never fresh produce.
const FRESH_DEPT = 'Φρούτα & Λαχανικά';
const NON_FOOD = new Set(['care', 'home', 'baby']);
const NEVER_FRESH = new Set(['Κατεψυγμένα', 'Κονσέρβες', 'Σνακ & Γλυκά', 'Κάβα', 'Προσωπική Φροντίδα', 'Είδη Καθαρισμού & Σπιτιού', 'Είδη Κατοικιδίων', 'Βρεφικά Είδη']);
const FRESH_LEAD = /^(ελληνικ|βιολογικ|βιο|bio|εγχωρι|φρεσκ|νωπ|ωριμ|μινι|mini|baby|φυλλ|αγρι|κινεζικ|ιταλικ|ισπανικ|κρητικ|κοκκιν|πρασιν|κιτριν|λευκ|ασπρ|μαυρ)\S*$/;
function freshAllowed(dept: string | null | undefined, head: string): boolean {
  if (dept === FRESH_DEPT) return true;
  if (dept && NEVER_FRESH.has(dept)) return false;
  const words = head.trim().split(/\s+/);
  const first = words.find((w) => !FRESH_LEAD.test(w));
  return !!first && !!pickIn('fresh', GROUP_BY_ID.get('fresh')!.subs, ` ${first} `);
}

// In the freezer: patties of vegetables, «meat» made from plants and cooked dishes carry the
// words of meat and fish, but stand with the vegetables and the meals.
const FROZEN_DISH = /φυτικ|vegan|plant.?based|meatless|genio?us|unc?onventional|garden gourmet|beyond|λαχανικων|(κολοκυθ|ρεβ[ιυ]θ|τοματ|πατατ)οκεφτ|φαλαφελ|falafel|gyoza|dumpling|noodles|νουντλσ|κριθαρ(οτ|ακι)|λαζανι|σκιουφ|paella|παε[λγ]ια|μακαροναδ|high protein meals|kids meals|\sπενν?εσ|ριζοτ|μαγειρευω/;

function place(g: BrowseGroup, sub: BrowseSub, head: string, full: string): BrowsePlace {
  if (g.id === 'frozen' && (sub.id === 'meat' || sub.id === 'fish') && FROZEN_DISH.test(full)) sub = g.subs.find((x) => x.id === 'veg')!;
  let leaf: BrowseLeaf | null = null;
  const leaves = sub.leaves;
  if (leaves) {
    // Product words before brands and loose words («Axe», «κρέμα»): «Axe Αφρόλουτρο» is no deodorant.
    const pick = (text: string) => pickIn(`${g.id}/${sub.id}`, leaves, text, true) ?? pickIn(`${g.id}/${sub.id}`, leaves, text);
    leaf = pick(head) ?? pick(full);
  }
  return { cat: g.id, sub: sub.id, leaf: leaf?.id ?? null };
}

/** True for a product whose photo may stand for its whole group (BrowseGroup.face). */
export function isFace(cat: string, sub: string, name: string): boolean {
  const face = GROUP_BY_ID.get(cat)?.face;
  return !!face && face.sub === sub && hits(`face:${cat}`, face.words, ` ${norm(name)} `);
}

const fullName = (name: string) =>
  ` ${norm(name).replace(/γαλαξια[σ]?|μικρεσ φαρμεσ του βουνου|χαλβατζη[σ]?|καραμολεγκο[σ]?|σεφ στο σπιτι/g, ' ').replace('στο πιατο', 'ετοιμο γευμα')} `;

/** «Κατεψυγμένο» or a maker of frozen food in the name: it is in the freezer, whatever similar names say. */
export const isNamedFrozen = (name: string): boolean => FROZEN_WORD.test(fullName(name));

/** A kettle, a mug: this tree has no shelf for it. */
export const isNonGrocery = (name: string): boolean => nonGrocery(fullName(name));

// The department's own group, or the one a split sends the product to; the freezer's for a frozen one.
function groupOf(dept: string | null | undefined, head: string, full: string): BrowseGroup | undefined {
  let own: BrowseGroup | undefined;
  if (dept && DEPT_GROUP[dept]) {
    let id = DEPT_GROUP[dept];
    for (const [i, s] of SPLITS.entries()) {
      if (s.depts.includes(dept) && hits(`split${i}`, s.terms, head)) { id = s.to; break; }
    }
    own = GROUP_BY_ID.get(id);
  }
  if (own?.id === 'frozen' && (NOT_ICE.test(full) || (JARRED.test(full) && !FROZEN_WORD.test(full)))) return undefined;
  return isFrozen(dept, head, full) ? GROUP_BY_ID.get('frozen') : own;
}

/** True when the name says one kind in every aisle (KNOWN); for a product of the freezer, only one of the freezer's. */
export const isKnownKind = (name: string, dept?: string | null): boolean => {
  const full = fullName(name);
  const head = headOf(full);
  const known = knownKind(head, full);
  return !!known && (known.cat === 'frozen' || groupOf(dept, head, full)?.id !== 'frozen');
};

/**
 * The product's place inside one group, when something better than its name
 * (the stores' aisles, lib/shelf-aisles) says which group. shelves: the only
 * ones it may stand on, the likeliest first. byWord: the name has a word for it.
 */
export function placeIn(cat: string, name: string, dept?: string | null, shelves?: string[] | null): { place: BrowsePlace; byWord: boolean } | null {
  const g = GROUP_BY_ID.get(cat);
  if (!g) return null;
  const full = fullName(name);
  if (BY_WEIGHT.has(cat) && ML.test(full)) return null;
  const head = headOf(full);
  const subs = shelves?.length ? g.subs.filter((s) => shelves.includes(s.id)) : g.subs;
  for (const text of head === full ? [full] : [head, full]) {
    const s = pickIn(g.id, subs, text, true, g.byWord) ?? pickIn(g.id, subs, text, false, g.byWord);
    if (s) return { place: place(g, s, head, full), byWord: true };
  }
  const s = g.subs.find((x) => x.id === (shelves?.[0] ?? g.fallback)) ?? g.subs.findLast((x) => !x.onlyNamed)!;
  return { place: place(g, s, head, full), byWord: false };
}

/** Where a product sits in the browse tree; null = not placed. */
export function browsePlace(name: string | null | undefined, dept: string | null | undefined): BrowsePlace | null {
  if (!name) return null;
  // Store brands that read as product words: «Γαλαξίας» is not «γάλα»,
  // «Μικρές Φάρμες του Βουνού» not «τσάι του βουνού», «Χαλβατζή» not «χαλβά».
  const full = fullName(name);
  if (nonGrocery(full)) return null;
  const head = headOf(full);

  // 1. The department's own group (or the group a split sends it to).
  const own = groupOf(dept, head, full);
  const known = own?.id === 'frozen' ? undefined : knownKind(head, full);
  if (known) {
    const g = GROUP_BY_ID.get(known.cat)!;
    return place(g, g.subs.find((x) => x.id === known.sub)!, head, full);
  }
  // 2. The words before «με» decide first, then the whole name. Each time the
  //    store's own group with all its words, then every other group with
  //    product words, then every other group with flavour words too.
  const fresh = freshAllowed(dept, head);
  for (const text of head === full ? [full] : [head, full]) {
    // Fruit and vegetables only by the product's own words, never by its
    // filling («Strudel με γέμιση μήλο» is not fruit).
    const skip = (g: BrowseGroup) => excluded(g, full) || (g.id === 'fresh' && (text !== head || !fresh));
    if (own && !skip(own)) {
      const sub = pickIn(own.id, own.subs, text, true, own.byWord) ?? pickIn(own.id, own.subs, text, false, own.byWord);
      if (sub) return place(own, sub, head, full);
    }
    if (own?.locked && !excluded(own, full)) continue;
    // Flavour words of another group never pull a product out of a non-food
    // aisle («Σαπούνι αμυγδάλου» stays in care); fruit has its own stricter
    // test (freshAllowed).
    const keep = !!own && NON_FOOD.has(own.id);
    const fromFood = !!own && !keep && own.id !== 'pets';
    for (const strongOnly of [true, false]) {
      for (const id of GLOBAL_ORDER) {
        const g = GROUP_BY_ID.get(id)!;
        if (g === own || skip(g) || (strongOnly && g.weak) || (!strongOnly && keep && g.id !== 'fresh')) continue;
        const sub = pickIn(g.id, g.subs, text, strongOnly, g.byWord, fromFood);
        if (sub) return place(g, sub, head, full);
      }
    }
  }
  // 3. The department's catch-all, where it has one; a frozen product sold by
  //    volume («Bounty 6 τεμ 301ml») is ice cream.
  if (own?.id === 'frozen' && ML.test(full)) return place(own, own.subs.find((x) => x.id === 'icecream')!, head, full);
  if (own?.fallback && !excluded(own, full)) {
    const sub = own.subs.find((x) => x.id === own.fallback)!;
    return place(own, sub, head, full);
  }
  return null;
}

/** Labels for ids, for the API and tests. */
export function browseLabels(cat: string, sub?: string | null, leaf?: string | null) {
  const g = GROUP_BY_ID.get(cat);
  const s = g?.subs.find((x) => x.id === sub);
  const l = s?.leaves?.find((x) => x.id === leaf);
  return { cat: g?.label ?? null, sub: s?.label ?? null, leaf: l?.label ?? null };
}

export function isBrowsePath(cat: string, sub?: string | null, leaf?: string | null): boolean {
  const g = GROUP_BY_ID.get(cat);
  if (!g) return false;
  if (sub == null) return leaf == null;
  const s = g.subs.find((x) => x.id === sub);
  if (!s) return false;
  return leaf == null || !!s.leaves?.some((x) => x.id === leaf);
}

/**
 * The «what kind?» a search result falls under: its leaf when the subgroup has
 * leaves and one matched (Καφές → Ελληνικός), the subgroup's «other» name when
 * it has leaves and none matched, else the subgroup. key is stable and is what
 * the search API's `type` takes: «drinks/coffee/greek», «cheese/yellow».
 */
export function browseType(p: BrowsePlace): { key: string; label: string; other?: true } | null {
  const g = GROUP_BY_ID.get(p.cat);
  const s = g?.subs.find((x) => x.id === p.sub);
  if (!g || !s) return null;
  const leaf = p.leaf ? s.leaves?.find((x) => x.id === p.leaf) : undefined;
  if (leaf) return { key: `${g.id}/${s.id}/${leaf.id}`, label: leaf.label };
  return s.leaves ? { key: `${g.id}/${s.id}`, label: s.other ?? s.label, other: true } : { key: `${g.id}/${s.id}`, label: s.label };
}
