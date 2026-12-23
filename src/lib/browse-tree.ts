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

export type BrowseLeaf = { id: string; label: string; terms: string[] };
// other: the name a search facet gives the products of this subgroup that match
// none of its leaves («Άλλα λευκά τυριά»); the subgroup's own label when absent.
// rest: the leaf a product of this subgroup gets when no leaf's words match
// (its last leaf when that one has no words).
export type BrowseSub = { id: string; label: string; terms: string[]; leaves?: BrowseLeaf[]; other?: string; rest?: string };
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
      { id: 'desserts', label: 'Επιδόρπια ψυγείου', terms: ['ρυζογαλ', 'πουτιγκ', 'pudding', 'επιδορπ', 'κρεμ καραμελ', 'creme caramel', 'panna cotta', 'πανακοτ', 'πανα κοτ', 'μους', 'mousse', 'ζελε', 'dessert', 'κρεμα', 'μπουγατσ', 'γαλακτομπουρεκ', 'προφιτερολ'] },
      { id: 'milk', label: 'Γάλα', terms: [
        '=γαλα=', 'milk', 'ροφημα βρωμ', 'ροφημα αμυγδ', 'ροφημα φιστικ', 'ροφημα φυστικ', 'ροφημα καρποσ', 'drink eat', 'ροφημα σογι', 'ροφημα γαλακτ', 'ροφημα καρυδ', 'ροφημα ρυζ',
        'ροφημα καρπ', 'ροφημα κασιου', 'ροφημα φουντουκ', 'καρυδα ροφημα', 'φυτικο ροφημα', 'εβαπορε', 'εβαπ', 'συμπυκνωμ', 'ζαχαρουχο', 'σοκολατουχ', 'oatly', 'alpro', '=καρποσ', 'γαλακτοσ αγελ',
        'γαλα αγελαδ', 'κατσικισιο γαλα', 'αριανι', 'ξινογαλ', 'βουτυρογαλ'], other: 'Άλλα γάλατα', leaves: [
        { id: 'plant', label: 'Φυτικά ροφήματα', terms: ['ροφημα φιστικ', 'ροφημα φυστικ', 'ροφημα καρποσ', 'drink eat', 'ροφημα κασιου', 'ροφημα φουντουκ', 'καρυδα ροφημα', 'φυτικο ροφημα', 'ροφημα βρωμ', 'ροφημα αμυγδ', 'ροφημα σογι', 'ροφημα καρυδ', 'ροφημα ρυζ', 'ροφημα καρπ', 'ροφημα φυστικ', 'ροφημα φουντουκ', 'oatly', 'alpro', 'φυτικο ροφημα', 'φυτικο γαλα',
          'γαλα καρυδ', 'coconut milk', 'γαλα αμυγδαλ', 'γαλα βρωμ', 'γαλα σογι', 'γαλα ρυζ'] },
        { id: 'chocolate', label: 'Σοκολατούχο', terms: ['σοκολατουχ', 'γαλα κακαο', 'γαλα με κακαο', 'ροφημα σοκολατ', 'chocolate milk', 'choco milk', 'chocomilk', 'milko'] },
        { id: 'evaporated', label: 'Εβαπορέ & ζαχαρούχο', terms: ['εβαπορε', 'εβαπ', 'συμπυκνωμ', 'ζαχαρουχο'] },
        { id: 'lactosefree', label: 'Χωρίς λακτόζη', terms: ['λακτοζ', 'lactose'] },
        { id: 'goat', label: 'Κατσικίσιο', terms: ['κατσικισι'] },
        { id: 'uht', label: 'Υψηλής παστερίωσης', terms: ['υψηλησ παστερ', 'υψηλη παστερ', 'υψηλησ θερμικ', 'υψηλ.', 'uht', 'long life', 'μακρασ διαρκ'] },
        { id: 'fresh', label: 'Φρέσκο', terms: ['φρεσκο', 'φρεσκου', 'παστεριωμεν'] },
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
      { id: 'white', label: 'Λευκά τυριά', terms: ['=φετα', 'μυζηθρ', 'ανθοτυρ', 'κατικ', 'κοττατζ', 'cottage', 'ricott', 'ρικοτ', 'μοτσαρελ', 'mozzarel', 'μανουρ', 'λευκο τυρ', 'τελεμ', 'χαλουμ', 'χαλλουμ', 'halloum', 'ξινομυζ', 'burrata', 'κοπανιστη', 'γαλοτυρ', 'κατσικισιο τυρ', 'λευκο αγελαδ', 'νηστισιμο λευκο', 'λευκο νηστισιμο', 'αγελαδινο ελαφρυ', 'mozarrel', 'τυρι λευκο', 'τυρι σε αλμη', 'ελαφρυ σε αλμη', 'μαλακο σε αλμη', '~=ηπειροσ=', '~=kolios', '~αιγοπροβει', '~σε αλμη'], other: 'Άλλα λευκά τυριά', leaves: [
        { id: 'feta', label: 'Φέτα & λευκό τυρί', terms: ['=φετα', 'feta', 'λευκο τυρ', 'βαρελισι'] },
        { id: 'fresh', label: 'Μυζήθρα, ανθότυρο & κατίκι', terms: ['μυζηθρ', 'ανθοτυρ', 'κατικ', 'ξινομυζ', 'μανουρ', 'κοττατζ', 'cottage', 'ricott', 'ρικοτ'] },
        { id: 'mozzarella', label: 'Μοτσαρέλα', terms: ['μοτσαρελ', 'mozzarel', 'mozarrel', 'burrata'] },
        { id: 'halloumi', label: 'Χαλούμι', terms: ['χαλουμ', 'χαλλουμ', 'halloum'] },
      ] },
      { id: 'yellow', label: 'Κίτρινα τυριά', terms: [
        '=τυρ', 'κασερ', 'γραβιερ', 'κεφαλοτυρ', 'gouda', 'γκουντα', '=edam', 'ενταμ', 'emmental', 'εμενταλ', 'cheddar',
        'τσενταρ', 'parmes', 'παρμεζ', 'grana', 'pecorin', 'πεκοριν', 'regato', 'ρεγκατο', 'μετσοβον', 'σαν μιχαλη', 'λαδοτυρ',
        'κεφαλογραβ', 'babybel', 'gruyere', 'γρυερ', 'provolon', 'brie', '=μπρι=', 'camembert', 'καμαμπερ', 'cheese', 'havarti',
        'ταλαγαν', 'λογαδι', 'κρασοτυρ', 'γκερεμεζ', 'αρσενικο', 'maasdam', 'leerdammer', 'τυροπ', 'gorgonz', 'γκοργκονζ',
        'roquefort', 'ροκφορ', 'raclette', 'εμμενταλ', 'καπνιστο βερμιου', 'φρατζολα', '=φρατζ', '=κολιοσ', 'φετεσ τοστ', 'ημισκληρ', 'σκληρο', 'πρεσιντ', 'president', 'kerrygold', 'κεφαλι', 'violife', 'parmigian', 'reggian', 'μιτατοτυρ'], other: 'Άλλα κίτρινα τυριά', leaves: [
        { id: 'light', label: 'Light', terms: ['light', 'ελαφρ', 'fit line', '10% λιπαρ', '5% λιπαρ'] },
        { id: 'grated', label: 'Τριμμένο', terms: ['τριμμεν', 'grated', 'φρεσκοτριμ'] },
        { id: 'kasseri', label: 'Κασέρι', terms: ['κασερ'] },
        { id: 'graviera', label: 'Γραβιέρα', terms: ['γραβιερ'] },
        { id: 'hard', label: 'Παρμεζάνα & σκληρά', terms: ['παρμεζ', 'parmes', 'parmigian', 'reggian', 'grana', 'pecorin', 'πεκοριν', 'κεφαλοτυρ', 'regato', 'ρεγκατο', 'σκληρο'] },
        { id: 'edam', label: 'Edam, Gouda & τσένταρ', terms: ['edam', 'ενταμ', 'gouda', 'γκουντα', 'γκαουντα', 'emmental', 'εμενταλ', 'εμμενταλ', 'cheddar', 'τσενταρ', 'maasdam', 'leerdammer'] },
        { id: 'semihard', label: 'Ημίσκληρα', terms: ['ημισκληρ', 'τρικαλιν', 'μετσοβον', 'τοστ', 'φρατζολα'] },
        { id: 'sliced', label: 'Σε φέτες', terms: ['φετεσ'] },
        { id: 'special', label: 'Brie, μπλε & ειδικά', terms: ['brie', '=μπρι=', 'camembert', 'καμαμπερ', 'gorgonz', 'γκοργκονζ', 'roquefort', 'ροκφορ', 'raclette', 'μπλε τυρ', 'danablu', 'fondue', 'gruyere', 'γρυερ'] },
      ] },
    ],
  },
  {
    id: 'bakery', label: 'Αρτοποιείο & Πρωινό', face: { sub: 'bread', words: ['=ψωμι'] }, subs: [
      { id: 'spreads', label: 'Μαρμελάδα, μέλι & άλειμμα', terms: ['μαρμελαδ', '=μελι=', '=μελι ', 'honey', 'πραλιν', 'nutella', 'merenda', 'αλειμμα', 'φυστικοβουτ', 'φιστικοβουτ', 'αμυγδαλοβουτ', 'φουντουκοβουτ', 'κασιουβουτ', 'βουτυρο φυστικ', 'βουτυρο φιστικ', 'βουτυρο αμυγδ', 'βουτυρο φουντουκ', 'βουτυρο κασιου', 'αμυγδαλοπαστ', 'παστα αμυγδ', 'παστα φουντουκ', 'παστα φυστικ', 'ταχιν', 'jam', 'μερμαλαδ', 'μερμελαδ', 'mermelad', 'πευκομελ', 'θυμαρομελ', 'ανθομελ', 'ελατομελ', 'πετιμεζ', 'κρεμα φουντουκ', '~κρεμα κακαο', 'φουντουκοπαστ', '~κρεμα φιστικ', '~κρεμα φυστικ', '~κρεμα pistac', '~κρεμα καστανο', 'κρ.φουντουκ', 'κρ. φουντουκ', 'spread', 'επαλειμ', 'επαλλειμ', 'γλυκα εδεσσ', 'γλυκο κουταλ', 'γλυκα κουταλ', 'γλ.κουτ', 'γλ. κουτ'] },
      { id: 'cereal', label: 'Δημητριακά', terms: ['δημητριακ', 'δημητρ.', 'flakes', 'μουσλι', 'musli', 'muesli', 'granola', 'γκρανολ', 'βρωμ', 'νιφαδ', 'cereal', 'kellogg', 'fitness', 'cheerios', 'coco pops', 'chocapic', 'nesquik'] },
      { id: 'bars', label: 'Μπάρες', terms: ['μπαρα', 'μπαρες', '=bar=', 'bars'] },
      { id: 'rusks', label: 'Φρυγανιές & παξιμάδια', terms: ['φρυγαν', 'παξιμαδ', 'ντακακ', 'μπουκιτσ', 'κριθιν', 'κριθαροκουλουρ', 'κρουτον', 'τριμμα', 'friganie', 'crispbread', 'crisp bread'] },
      { id: 'pastry', label: 'Κρουασάν, κέικ & κουλούρια', terms: ['κρουασαν', 'croissant', 'κουλουρ', 'βουτημ', 'κεικ', 'cake', 'τσουρεκ', 'κεκακ', 'donut', 'ντονατ', 'μαφιν', 'muffin', 'μπριος', 'brioche', 'κεκ', 'πανετον', 'panetton', 'penetton', 'pandoro', 'βασιλοπιτ', 'κουραμπι', 'μελομακαρ', 'τουρτ', 'stollen', 'βαφλ', 'waffle', 'strudel', 'στρουντελ', 'pancake', 'πανκεικ', '=κρεπ', 'λουκουμαδ', 'cinnamon roll'] },
      { id: 'pies', label: 'Πίτες, πίτσες & ζύμες', terms: ['pinsa', 'πινσα', 'οπιτ', 'πιτουλ', 'μπουγατσ', 'σφολιατ', 'κουρου', 'τριγων', 'στριφτ', '=κιχι', '=κιχα', 'πεινιρλ', 'πιροσκ', 'κασσιατ', 'bougatsa', 'φυλλο', '=ζυμη', 'πιτσ', 'pizza', 'καταιφ', 'μπουρεκ'] },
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
        'ριγκατον', 'pasta', 'παστα', 'φιογκ', 'tabbouleh', 'ταμπουλε', 'τριβελ', 'paccheri', 'ramen', 'βερμισελ', 'orzo', 'ραβιολ', 'ravioli', 'κανελονι', 'cannelloni', 'tagliolini', 'pappardel',
        'σπαγκετ', 'conchiglie', 'barilla', 'misko', 'μισκο', 'melissa', 'μελισσα', 'φαρφαλ', 'ελικοειδ', 'κοχυλ', 'μακαρονακ'] },
    ],
  },
  {
    id: 'canned', label: 'Κονσέρβες & Έτοιμα', exclude: ['αποξηραμ', 'καραμελ', 'μαφιν', 'κεφιρ', '=ποτο=', 'τουρσι', 'κυβοι', 'κυβοσ', 'τορτελ', 'νιφαδ', 'δημητριακ'],
    unless: ['μανιταρ', 'λαχανικ'], subs: [
      { id: 'fish', label: 'Τόνος & θαλασσινά', terms: ['=τονο', 'tuna', 'σαρδελ', 'σκουμπρ', 'rio mare', 'trata', 'τρατα', 'σολομ', 'γαυρ', 'αντζουγ', '=μυδι', 'καλαμαρ', 'χταπ', 'σκουμπρι', 'ψαρ'] },
      // '=πουρε': must start a word — «Γαλακτομπουρεκάκια» sat under Πουρές (12-19).
      { id: 'mash', label: 'Πουρές', terms: ['=πουρε', 'puree'] },
      { id: 'meals', label: 'Έτοιμα γεύματα', terms: ['ετοιμ', 'παστιτσ', 'γιουβαρλ', 'τουρλου', 'ντολμαδ', 'γιαπρακ', 'σπανακορυζ', 'φασολαδ', 'μουσακ', 'γιουβετσ', 'σουπ', 'φαγητ', 'γιγαντες', 'φακες', 'ρεβυθ', 'μελιτζανες ιμαμ', 'ιμαμ', 'ravioli', 'chili'] },
      { id: 'veg', label: 'Λαχανικά, φρούτα & αλλαντικά', terms: [
        'κονσερβ', 'καλαμποκ', 'μανιταρ', 'μπιζελ', 'αρακα', 'φασολακ', 'κομποστ', 'κορνμπιφ', 'corned', 'luncheon',
        'λουκανικακ', 'χοιρομερι', 'πατε', 'αγγιναρ', 'αγκιναρ', '=ανανα', 'φρουτοσαλατ', 'ροδακιν', 'κερασι', 'βερικοκ',
        'φασολια', 'ρεβυθια', 'πιπεριε', 'μπαμιε', 'κρεασ', 'σε νερο', 'σε αλμη', 'σε χυμο', 'σε φυσικο χυμο', 'στον ατμο', '=ατμου', 'πιπερια φλωριν', 'πιπερια κοκκινη', 'πιπερια κοκ.', 'πιπερια ψητ', 'λαχανικ'] },
    ], fallback: 'veg',
  },
  {
    id: 'frozen', label: 'Κατεψυγμένα', locked: true, subs: [
      { id: 'icecream', label: 'Παγωτά & γλυκά', terms: ['παγωτ', 'ice cream', 'γρανιτ', 'magnum', 'sorbet', 'σορμπε', 'κασατ', 'algida', 'εβγα παγ', 'σουφλε', 'κεικ', 'cake', 'τουρτ', 'προφιτερολ', 'cheesecake', 'τσιζκεικ', 'γλυκο', 'ντονατ', 'donut', 'εκλερ', 'strudel', 'στρουντελ',
        'σοκολατ', 'chocolate', 'βανιλ', 'vanill', 'cookie', 'bueno', 'snickers', 'bounty', '=mars', 'twix', 'kinder', 'oreo', 'viennetta', 'manhattan',
        'parfait', 'heartmade', 'nirvana', 'haagen', 'ben & jerry', 'carte d', 'kayak', 'πυραυλ', 'ξυλακ', 'χωνακ', 'bonora', 'εκμεκ', 'καταιφ', 'μπακλαβ', 'γαλακτομπουρ', 'μπενιε', 'cinnamon roll'] },
      { id: 'fish', label: 'Ψάρια & θαλασσινά', terms: ['ψαρ', 'μπακαλιαρ', 'γαριδ', 'καλαμαρ', 'σουπι', 'χταπ', '=μυδ', 'σολομ', 'πανγκασ', 'παγκασ', 'γλωσσ', 'fish', '~θαλασσιν', 'βακαλα', 'κολιο', 'γαυρ', 'σαρδελ', 'θραψαλ', 'περκα', 'λαβρακ', 'τσιπουρ', 'ξιφι', 'τονο', 'πεσκανδριτσ', 'μπαρμπουν', 'αθεριν', 'αστακ', 'καβουρ'] },
      { id: 'potatoes', label: 'Πατάτες', terms: ['~πατατ', 'fries', 'τηγανητ', '~potato', 'wedges', 'ροστι'] },
      { id: 'pies', label: 'Πίτες, πίτσες & ψωμιά', terms: [
        'πιτ', 'ζυμ', 'φυλλο', 'κρουασαν', 'μπουγατσ', 'πιτσ', 'pizza', 'σφολιατ', 'κουρου', 'ψωμακ', 'μπαγκετ', 'μπουρεκ',
        'κιχι', 'rollitos', 'τριγων', 'στριφτ', 'πεινιρλ', 'λουκουμαδ', 'βαφλ', 'κρεπ', 'πανκεικ', 'ψωμ', 'bread', 'κουβερ', 'pretzel', 'πρετσελ', 'buns', 'μπακετ', 'κουλουρ', 'focaccia', 'φοκατσ', 'αραβικ', 'αρτοσκευασμ', 'pinsa', 'πινσα', '=κιχα', 'κασσιατ', 'τσιαπατ', 'ciabatta', 'πιροσκ', 'calzone', 'καλτσον', 'φλογερ', '=ρολα', 'ρολακ', 'ρολινι', 'spring roll', 'donat', 'sticks'] },
      { id: 'meat', label: 'Κρέας & κοτόπουλο', terms: ['κοτοπουλ', 'nuggets', 'μπιφτεκ', 'burger', 'μπεργκερ', 'σνιτσελ', 'κεμπαπ', 'γυρο', 'λουκανικ', 'κιμα', 'μπουκιτσ', 'σουβλακ', 'κοτομπουκ', 'γαλοπουλ', 'χοιριν', 'μοσχαρ', 'αρνι', 'κεφτε', 'σουτζουκ', 'schnitzel', 'χαμπουργκ', 'μπουργκερ', 'hamburger', 'μπριζολ', 'φιλετο κοτ', 'φτερουγ', 'μπουτ', 'ρολο κοτ'] },
      { id: 'veg', label: 'Λαχανικά & γεύματα', terms: [
        'λαχανικ', 'αρακα', 'φασολακ', 'μπαμι', 'σπανακ', 'μπροκολ', 'ανακατεμ', 'καλαμποκ', 'γιουβετσ', 'μουσακ', 'παστιτσ',
        'φαγητ', 'γευμα', 'κροκετ', 'σουπ', 'μανεστρ', 'ριζοτο', '=mix', 'σαλατα', 'κρεμμυδ', 'μανιταρ', 'αγκιναρ', 'κουνουπιδ',
        'καροτ', 'κολοκυθ', 'μελιτζαν', 'μπριαμ', 'γεμιστ', 'stir fry', 'φασολ', 'ρεβιθ', 'κουκι', 'ανηθ', 'μαιντανο', 'κερασ', 'μυρτιλ', 'berr',
        'wok', 'bonduelle', 'φρουτ', 'βατομουρ', 'φραουλ', 'smoothie', 'τουρλου', 'ανανα', 'πιπεριε', 'ιμαμ'] },
    ], fallback: 'veg',
  },
  {
    id: 'snacks', label: 'Σνακ & Γλυκά', byWord: true, subs: [
      // Sweets before nuts and crisps: a chocolate with hazelnuts is a chocolate
      // (nut words are flavour words, so a sweet's product word wins first).
      { id: 'crackers', label: 'Κριτσίνια & crackers', terms: ['κριτσιν', 'cracker', 'κρακερ', 'ρυζογκοφρετ', 'ρυζοκεικ', 'rice cake', 'καλαμποκογκοφρ', 'καλαμπογκοφρ', 'grissini', 'κριτσ'] },
      { id: 'candy', label: 'Καραμέλες, τσίχλες & παραδοσιακά', terms: ['καραμελ', 'τσιχλ', 'τσικλ', '@orbit', '=gum', 'ζελεδ', '@haribo', 'λουκουμι', 'χαλβα', 'παστελ', 'μαντολατ', 'lollipop', 'γλειφιτζ', '@mentos', '@stimorol', '@dentyne', 'φουντουνι', '@werther', '@trident', '@airwaves', '@smint', '@tic tac', 'μαστιχ', 'καραμ'] },
      { id: 'wafers', label: 'Γκοφρέτες & σοκολατοειδή', terms: ['γκοφρετ', 'wafer', 'kitkat', 'kit kat', 'κιτ κατ', 'σοκοφρετ', 'bueno', 'twix', 'mars', 'snickers', 'bounty', '@kinder', 'πασχαλ', 'αυγο σοκολ', 'σοκολατακ', 'τρουφ', 'bonbon', 'πραλιν', 'πουρακ'] },
      { id: 'chocolate', label: 'Σοκολάτες', terms: ['σοκολατ', 'σοκολ.', '~=σοκ.', 'chocolate', '~=choco', '@feastables', '@smarties', '@m&m', 'κουφετ', '@=lacta=', '@=ion ', '@=ιον ', '@milka', '@merci', '@ferrero', '@lindt', '@toblerone', '@cadbury', 'κουβερτουρ'] },
      { id: 'biscuits', label: 'Μπισκότα', terms: ['μπισκοτ', 'μπισκ.', 'cookie', 'biscuit', 'biscott', 'cantucc', 'πτι μπερ', '@oreo', 'digestive', 'κουλουρακ', '@παπαδοπουλ', '@μιραντα', '@caprice', 'savoiardi', 'σαβαγιαρ', 'σαβουαγιαρ'] },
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
      { id: 'water', label: 'Νερό', terms: ['νερο', 'water', 'σοδα', 'ανθρακουχ', '~αυρα', '~ζαγορι', '~λουτρακι', '~σαριζ', '~βικος', 'perrier', 'san pellegrino'] },
      { id: 'soft', label: 'Αναψυκτικά', terms: [
        'cola', '=κολα', 'pepsi', 'fanta', 'sprite', '7up', '7 up', 'λεμοναδ', 'πορτοκαλαδ', 'γκαζοζ', 'βυσσιναδ', 'αναψυκτ',
        'tonic', 'τονικ', 'schweppes', 'ice tea', 'iced tea', 'icetea', 'fuze', 'κρυο τσαι', 'cool tea', 'bubble tea', 'xixo', 'tuvunu', 'λουξ', 'loux', 'ηβη',
        'epsa', 'εψα', 'σοδα', 'lucozade', 'κρανιωτ', 'μαστιχοποτ', 'mastih', 'kombucha', 'κομπουχ', 'vitamin well', 'aloe vera ποτο', 'soda'] },
      { id: 'coffee', label: 'Καφές', terms: ['καφε', 'coffee', 'nescafe', 'espresso', 'εσπρεσο', 'καψουλ', 'capsul', 'nespresso', 'dolce gusto', 'cappuccino', 'καπουτσιν', 'latte', 'λουμιδ', 'bravo', 'jacobs', 'lavazza', 'illy', 'segafredo', 'kimbo', 'frappe', 'φραπε', 'freddo', 'φρεντο', 'tassimo', 'ταμπλετ καφ'], leaves: [
        { id: 'instant', label: 'Στιγμιαίος', terms: ['στιγμιαι', 'instant'] },
        { id: 'cappuccino', label: 'Καπουτσίνο & latte', terms: ['cappuccino', 'καπουτσιν', 'latte', 'λατε', 'freddo', 'φρεντο', 'mocha', 'μοκα', 'macchiato'] },
        { id: 'espresso', label: 'Εσπρέσο & κάψουλες', terms: ['espresso', 'εσπρεσο', 'καψουλ', 'capsul', 'nespresso', 'dolce gusto', 'tassimo', 'κοκκοι', 'beans', 'lavazza', 'illy', 'segafredo', 'kimbo', 'ristretto', 'lungo'] },
        { id: 'greek', label: 'Ελληνικός', terms: ['ελληνικ', 'greek', 'λουμιδ', 'bravo', 'παπαγαλ', 'μπραβο'] },
        { id: 'filter', label: 'Φίλτρου', terms: ['φιλτρ', 'filter', 'γαλλικ', 'jacobs', 'αλεσμεν'] },
      ], rest: 'instant' },
      { id: 'tea', label: 'Τσάι, κακάο & αφεψήματα', terms: ['φακελακια', 'φακελλα', 'chamomile', 'δικταμ', 'μελισσοχορτ', 'αγριαδ', '=τσαι', '=tea', 'αφεψημ', 'χαμομηλ', 'ροφημα κακαο', 'κακαο σε σκον', 'κακαο ροφ', 'cocoa', 'ροφημα σοκολατ', 'σοκολατα ροφ', 'φασκομηλ', 'τιλιο', 'λουιζα', 'λεμονοχορτ', 'rooibos', 'σαλεπι', 'lipton', 'twinings', 'caotonic', 'ροφημα'] },
      { id: 'energy', label: 'Ενεργειακά & ισοτονικά', terms: ['red bull', 'monster', 'ενεργειακ', 'ισοτονικ', 'powerade', 'gatorade', 'ηλεκτρολυτ', 'energy', 'isotonic', 'hell '] },
      { id: 'juice', label: 'Χυμοί', terms: ['χυμο', '=life=', '=frutop=', 'φρουτοποτ', 'φρ/ποτο', 'φρουτοχυμ', 'juice', 'νεκταρ', 'smoothie', 'σμουθι', 'αμιτα', 'amita', 'λακωνια', 'florida', 'nutri valley pj', 'ζωγας', 'happy day', 'frulite', 'φρουλαιτ'] },
      { id: 'beer', label: 'Μπύρα', terms: ['μπυρ', 'μπιρα', 'tuborg', 'μπιρεσ', 'beer', 'alfa', 'mythos', 'μυθος', 'heineken', 'amstel', '=fix', '=φιξ', 'corona', 'kaiser', 'stella', 'peroni', 'βεργινα', 'vergina', 'nissos', '=σκα ', 'lager', 'pils', 'weiss', 'guinness', 'carlsberg', 'kozel', 'erdinger', 'radler', 'μαμος', 'zeos'] },
      { id: 'wine', label: 'Κρασί', terms: ['κρασ', '=κτημα', 'οινοποι', 'ερυθρο', 'ξηρο', 'ημιξηρ', '=οινο', 'οινοσ', 'wine', 'ρετσιν', 'ροζε', 'rose', 'merlot', 'cabernet', 'sauvignon', 'chardonnay', 'αγιωργιτικ', 'ξινομαυρ', 'μοσχοφιλερ', 'ασυρτικ', 'assyrtiko', 'syrah', '~μαλαγουζ', '~malagouz', 'primitivo', 'riesling', 'viognier', 'pinot', 'σαμπαν', 'prosecco', 'αφρωδ', 'λευκος', 'ερυθρος', 'κοκκινος', 'κουρτακη', 'μαλαματιν', 'τσανταλ', 'μπουταρ', 'sangria', 'lambrusco', 'imiglykos', 'ημιγλυκ'] },
      { id: 'spirits', label: 'Ποτά & λικέρ', terms: [
        'ουζο', 'ouzo', 'τσιπουρ', 'tsipouro', 'βοτκα', 'vodka', 'ουισκ', 'whisk', '=gin', '=τζιν=', 'ρουμι', '=rum=',
        'λικερ', 'liqueur', 'κονιακ', 'μεταξα', 'metaxa', 'aperol', 'aperitivo', 'απεριτιβο', 'limoncello', 'limonchello', 'lemoncello', 'cognac', 'sambuc', 'sambuk', 'batida', 'underberg', 'χωνευτικο', 'λιμοντσελ', 'luxardo', 'campari', 'martini', 'μηλιτ', 'cider', 'somersby',
        'τεκιλα', 'tequila', 'brandy', 'μπρεντυ', 'baileys', 'jagermeister', 'τσικουδ', '=ρακη', 'μαστιχα', 'κιτρο',
        'johnnie', 'jameson', 'absolut', 'smirnoff', 'bacardi', 'bombay', 'gordon', 'κοκτειλ', 'cocktail', 'spritz', 'πλωμαρ', 'βαρβαγιαν'] },
    ], fallback: 'soft',
  },
  {
    id: 'care', label: 'Προσωπική Φροντίδα', exclude: ['οδοντογλυφ', 'ζαχαροπλαστ', 'κρεμα γαλακτ', 'ορου γαλακτ', 'οροσ γαλακτ'], subs: [
      { id: 'condoms', label: 'Προφυλακτικά', terms: ['προφυλακτ', 'durex', 'condom', 'λιπαντικ', 'lubric'] },
      { id: 'oral', label: 'Στοματική υγιεινή', terms: ['οδοντ', 'toothpaste', 'colgate', 'στοματικ', 'mouthwash', 'listerine', 'sensodyne', '=aim', 'elmex', 'corega', 'oral', 'μεσοδοντ', 'signal', 'parodontax', 'meridol', 'απολυμαντικο στοματ'] },
      { id: 'hair', label: 'Μαλλιά', terms: ['μαλλ', 'μασκα μαλ', 'keratin', 'κερατιν', 'hair', 'σαμπουαν', 'shampoo', 'conditioner', 'μαλακτικ', 'βαφη', 'βαφες', 'koleston', 'excellence', 'nutrisse', 'palette', '=λακ=', 'styling', 'κερι μαλλ', 'ζελε μαλλ', 'αφρος μαλλ', 'pantene', 'head & shoulders', 'head&shoulders', 'elvive', 'garnier fructis', 'syoss', 'schwarzkopf', 'wella', 'taft', 'gliss', 'herbal essences', 'dove care', 'alfaparf', 'kerastase', 'κερατιν', 'elnett', 'studio line', 'κλαμερ', 'ogx', '=λακα'], leaves: [
        { id: 'shampoo', label: 'Σαμπουάν', terms: ['σαμπουαν', 'shampoo'] },
        { id: 'colour', label: 'Βαφές', terms: ['retouch', 'βαφη', 'βαφες', 'color', 'colour', 'koleston', 'excellence', 'nutrisse', 'palette', 'casting', 'βαμμ', 'απόχρωσ', 'αποχρωσ', 'olia', 'prodigy', 'syoss color', 'ριζες', 'oxycream', 'ντεκαπαζ'] },
        { id: 'styling', label: 'Styling', terms: ['=λακ=', '=λακα', 'ζελε', '=gel', 'wax', 'κερι', 'mousse', 'αφρος', 'spray', 'σπρει', 'styling', 'taft', 'paste', 'πηλος', 'pomade', 'strong hold', 'βουρτσ', 'χτεν', 'klamer', 'στεκα', '=κλιπ', 'πιρουνα'] },
        { id: 'conditioner', label: 'Μαλακτική & μάσκες', terms: ['μαλακτικ', 'conditioner', 'μασκα', 'mask', 'κρεμα μαλλ', 'balm'] },
        { id: 'treatment', label: 'Θεραπείες', terms: ['αμπουλ', 'serum', 'ορος', '=λαδι', '=oil', 'θεραπει', 'λοσιον', 'tonic', 'αντιτριχοπτ', 'αμπουλες'] },
      ], rest: 'shampoo' },
      { id: 'women', label: 'Γυναικεία φροντίδα & πρόσωπο', terms: [
        'σερβιετ', 'ταμπον', 'always', '=ob', 'o.b.', 'carefree', 'μακιγιαζ', 'κρεμα προσωπ', 'προσωπ', 'face', 'ντεμακιγ', 'demaquill',
        'micellar', 'μικυλλ', 'μασκαρα', 'mascara', 'κραγιον', 'lipstick', 'βερνικ νυχ', 'ασετον', 'αποτριχ', 'veet', 'ευαισθ περιοχ',
        'intimate', 'σερβιετακ', 'make up', 'makeup', 'foundation', '=ματιων', 'χειλ', 'νυχ', 'toner', 'cleansing', 'αντιρυτιδ', 'anti age', 'anti-age', '=ματια', 'nivea q10', 'maybelline', 'concealer', 'liner', 'σκιων', '=lip', 'serum', '=ορο', 'micellair', 'patches', '=mask', 'μασκα προσ', 'liposan', 'labello', 'lip balm', 'everyday', 'libresse', '=σερβ', 'ακρατει', 'tena', 'l\'oreal paris', 'garnier', '=βαμβακι', 'ντεμακ', 'γυναικειο αρωμα', 'ανδρικο αρωμα', 'parfum', 'κολωνια', 'eau de'] },
      { id: 'body', label: 'Σώμα', terms: [
        'σωμα', 'body', 'αφρολουτρ', '=αφρολ', '=αφρ/τρο', '=αφρον.', 'shower', 'αφρος μπαν', 'bath', 'αντηλιακ', 'spf', 'μαυρισμ', 'αποσμητ', 'deo', 'roll on',
        'antiperspir', 'αποσμ', 'σαπουν', 'soap', 'αντισηπτ', 'handwash', 'χεριων', 'γαλακτωμα', 'lotion', 'ενυδατ', 'βαζελιν', 'vaseline',
        'dettol', 'rexona', 'axe', 'palmolive', 'nivea', 'dove', 'fa ', '=lux=', 'johnson', 'marseillais', 'marsellais', '?κρεμα', '?~cream'], leaves: [
        { id: 'sun', label: 'Αντηλιακά', terms: ['αντηλιακ', 'spf', '=sun', 'sun ', 'μαυρισμ', 'after sun', 'tan', 'αυτομαυρ', 'solar'] },
        { id: 'deo', label: 'Αποσμητικά', terms: ['αποσμ', 'deo', 'roll on', 'roll-on', 'antiperspir', 'αντιιδρωτ', 'axe', 'rexona'] },
        { id: 'soap', label: 'Σαπούνια & αντισηπτικά', terms: ['σαπουν', 'soap', 'αντισηπτ', 'handwash', 'hand wash', 'απολυμαντικ', 'χεριων', 'καθαριστικο χεριων', 'dettol'] },
        { id: 'moist', label: 'Ενυδάτωση', terms: ['κρεμα σωματ', 'γαλακτωμα', 'lotion', 'body milk', 'λοσιον', 'ενυδατ', 'body butter', 'κρεμα', 'cream', 'λαδι σωματ', 'βαζελιν', 'vaseline'] },
        { id: 'wash', label: 'Αφρόλουτρα', terms: [] },
      ] },
      { id: 'shave', label: 'Ξύρισμα & ανδρική φροντίδα', terms: ['ξυρ', 'gillette', 'razor', 'after shave', 'aftershave', 'shave', '=bic=', 'wilkinson', '=ανδρ', '=αντρικ', '=men', 'for men', '=γενει'] },
      // Adult incontinence (stores file it under baby goods; baby excludes it).
      { id: OTHER, label: 'Άλλα', terms: ['πανεσ ενηλικ', 'πανα ενηλικ', 'ενηλικων', 'ακρατει', '=tena', 'hansaplast', 'επιδεσμ', 'επιθεμα', 'εσωρουχο μιασ', 'εσωρουχα μιασ'] },
    ], fallback: OTHER,
  },
  {
    id: 'home', label: 'Καθαριότητα & Σπίτι', subs: [
      { id: 'insects', label: 'Εντομοκτόνα', terms: ['μυγοπαγιδ', 'εντομ', 'κουνουπια', 'κουνουπιω', 'κουνουπικ', 'κουνουπιερ', 'κατσαριδ', 'raid', 'μυρμηγκ', 'baygon', 'σκοροκτον', '=σκορο', '=σκορω', 'aroxol', 'φιδακ', 'ταμπλετες κουνουπ', 'insect', 'μυγοκτον', 'ποντικ', 'autan', 'off!', 'ναφθαλιν', '=απωθητικο'] },
      { id: 'paper', label: 'Χαρτικά', terms: ['=χαρτι=', '=χαρτια', '=χαρτινα=', '=χαρτινεσ', 'χαρτομαντ', 'χαρτοπετσετ', 'ρολο κουζ', 'ρολο υγει', 'χαρτι κουζ', 'χαρτι υγει', 'tissue', 'zewa', 'softex', 'kleenex', 'endless', 'χαρτοβαμβακ', 'υγρα μαντηλ', 'χαρτοπ', 'χειροπετσετ'] },
      { id: 'kitchen', label: 'Κουζίνα & πιάτα', terms: ['οδοντογλυφ', '=πιατ', 'πλυντηριου πιατ', 'finish', 'fairy', 'σφουγγαρ', 'σκουριν', 'λιποκαθαρ', 'αλουμινοχαρτ', 'μεμβραν', 'σακουλεσ', 'σακουλα απορ', 'σακουλα αποθηκ', 'σακουλα φυλαξ', 'ψησιμ', '?φουρνου', 'παγοκυψελ', 'λαδοχαρτ', '?κουζιν', 'πλυντηριο πιατ', 'αλατι πλυντ', 'λαμπρυντ', 'sun ', 'dishwash', 'συρματακι', 'σακοι απορ', 'σακοσ απορ'], other: 'Άλλα για την κουζίνα', leaves: [
        { id: 'dishwasher', label: 'Πλυντήριο πιάτων', terms: ['πλυντηριο πιατ', 'πλυντηριου πιατ', 'πλυντυριου πιατ', 'ταμπλετ', 'caps', 'αλατι πλυντ', 'λαμπρυντ', 'dishwash', 'finish', 'somat', 'calgonit', 'all in 1', 'all in one', 'καψουλ'] },
        { id: 'sponges', label: 'Σφουγγάρια & βούρτσες', terms: ['σφουγγαρ', 'σκουριν', 'συρμα', 'wettex', 'spontex', 'σπογγοπετσ', 'βουρτσ', '=λολα'] },
        { id: 'dishes', label: 'Υγρό πιάτων', terms: ['υγρο πιατ', 'υγρο για πιατ', 'απορρυπαντικο πιατ', 'απορρυπαντικο για πιατ', 'απορρυπαντικο χεριου', 'πλυσιμο πιατ', 'πιατων', 'fairy', 'dreft', '=sun '] },
        { id: 'wrap', label: 'Αλουμινόχαρτο & σακούλες', terms: ['αλουμινοχαρτ', 'αλουμινιο', 'μεμβραν', 'λαδοχαρτ', 'σακουλεσ', 'σακουλα απορ', 'σακουλα αποθηκ', 'σακουλα φυλαξ', 'σακοι απορ', 'σακοσ απορ', 'ψησιμ', 'ταψακ', 'ταψι', '=zip', 'σελοφαν'] },
      ] },
      { id: 'laundry', label: 'Ρούχα', terms: ['cajoline', 'χρωμοπαγιδ', 'colour catcher', 'color catcher', 'απορρυπ', 'απορυπ', '=ρουχ', 'πλυντηριο ρουχ', 'αποσκληρυντ', 'υγρο πλυντηρ', 'μαλακτικ', 'ariel', 'skip', 'persil', 'dixan', 'soupline', 'vanish', 'λεκε', 'σιδερ', 'ενισχυτ', 'λευκαντ', 'omino bianco', 'tide', 'lenor', 'comfort', 'klinex ρουχ', 'calgon', 'ασπρα ρουχ', 'πλυσιμ', 'μανταλακ', 'σκονη πλυντηρ', 'αποσκληρυνσ', 'διχτυ πλυντ'], other: 'Άλλα για τα ρούχα', leaves: [
        // First match wins: a softener or a stain remover in powder is not «Σκόνη ρούχων».
        { id: 'machine', label: 'Για το πλυντήριο', terms: ['calgon', 'αποσκληρυντ', 'αποσκληρυνσ', 'καθαριστικο πλυντηρ', 'καθαριστικο για πλυντηρ', 'καθαρισμου πλυντηρ', 'αλατων πλυντηρ'] },
        { id: 'softener', label: 'Μαλακτικό ρούχων', terms: ['μαλακτικ', 'soupline', 'lenor', 'comfort', 'softener', 'αρωματικο ρουχ', 'αρωμα ρουχ'] },
        { id: 'stains', label: 'Λεκέδες & λεύκανση', terms: ['vanish', 'λεκε', 'λευκαντ', 'λευκανσ', 'ενισχυτ', '=oxi', 'ξεβαφ', 'χρωμοπαγιδ', 'colour catcher', 'color catcher'] },
        { id: 'capsules', label: 'Κάψουλες ρούχων', terms: ['καψουλ', 'kαψουλ', 'caps', 'pods', 'ταμπλετ', '=tabs'] },
        { id: 'powder', label: 'Σκόνη ρούχων', terms: ['σκονη', 'powder'] },
        { id: 'liquid', label: 'Υγρό ρούχων', terms: ['υγρο', 'yγρο', 'liquid', '=gel', 'τζελ'] },
      ] },
      { id: 'bath', label: 'Μπάνιο', terms: ['=μπανι', '=wc', 'τουαλετ', 'λεκαν', 'αλατων', 'αποφρακτ', 'μουχλ', 'harpic', 'domestos', 'duck', 'καζανακ', 'πιγκαλ'] },
      { id: 'clean', label: 'Γενικό καθάρισμα & αρώματα', terms: [
        'καθαριστ', 'καθαρισμ', 'πατωματ', 'τζαμ', 'χλωρ', 'απολυμαντ', 'αρωματικ', 'air wick', 'airwick', 'glade', 'ambi pur',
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
        'βρεφικ', 'νηπιακ', 'sanilac', 'γαλα παιδικ', '=γαλα 1', '=γαλα 2', '=γαλα 3', 'φρουτοκρεμ', 'φρουτοπουρ', 'παιδικη τροφ', 'babyfood', 'baby food', '=nan', 'almiron',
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
  return (s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/ς/g, 'σ')
    .replace(/[a-zα-ω]*[α-ω][a-zα-ω]*/g, (w) => (/[a-z]/.test(w) ? w.replace(/[a-z]/g, (c) => LOOKALIKE[c] ?? c) : w));
}

const WORD = 'a-z0-9α-ω';
// Where the term starts in the text; -1 = not there.
function compile(term: string): (text: string) => number {
  let t = norm(term.replace(/^[~@?]+/, ''));
  const start = t.startsWith('=');
  const end = t.endsWith('=') && t.length > 1;
  t = t.replace(/^=/, '').replace(/=$/, '');
  if (!start && !end && !/^[a-z0-9]/.test(t)) return (text) => text.indexOf(t);
  const esc = t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  // Latin words always start a word: 'bar' must not fire inside «μπάρμπεκιου».
  const lead = start || /^[a-z0-9]/.test(t);
  const re = new RegExp(`${lead ? `(^|[^${WORD}])` : ''}${esc}${end ? `([^${WORD}]|$)` : ''}`);
  return (text) => { const m = re.exec(text); return m ? m.index + (lead ? m[1].length : 0) : -1; };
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
  'florabest', 'playtive', 'home comfort', 'artisti italiani', 'viomes', 'chef basics', 'casa basics', "baker's secret",
  'pierre cardin', 'migato', 'carioca', 'sensiplast', 'tronic', 'tabletop', '=picks', 'φαγητοδ', 'φαγητ/χ', 'ποτηρι χαρτιν', 'γυαλινο δοχει', 'φρυγανιερ', 'σαντουιτσιερ', 'γκριλιερ', 'αναδευτηρ', 'φλογιστρ', 'ζυγαρι', 'στιφτησ ανοξ', 'περιτυλιγμ', '=zenker', 'παραφινελ', 'καρβουν', 'μπρικετ', 'φωτιστικο λαδι', 'λαδι λαμπ', 'lamp oil', 'karelia', 'τσιγαρ', '=καπνοσ=', 'camping', 'biofyt', 'βιοφυτ',
  // Sports supplements: this tree has no shelf for them (they stood with the make-up).
  'ορου γαλακτ', 'οροσ γαλακτ', 'σκονη πρωτειν', 'κρεατιν', 'bcaa', '=whey',
];
// Homeware words. On food they name the pack or the use («Φέτα … Δοχείο», «Πατάτες
// για Τηγάνι», «Τζιν + δώρο Ποτήρι»), so a weighed product with its own word first stays.
const HOMEWARE = [
  'φορμα κεικ', 'φορμα για', 'φορμα μαφιν', 'φορμα ζαχ', '=φορμεσ',   '=πετσετ', 'μαξιλαρ', 'παντοφλ', 'μπλουζ', 'καλσον',
  'καλτσ', 'δραπαν', 'κατσαβιδ', '=τηγανι=', 'κατσαρολ', 'βαλιτσ', 'σκοινι', 'παιχνιδ', 'κηρομπογ', '=λαμπα', 'λαμπακ',
  'μπαταρι', 'αλκαλικ', 'φορμα ψησ', 'σουρωτηρ', 'λεμονοστιφτ', 'γλαστρ', '=σκουπα', '=κουβα', 'ποτηρ', 'δοχει', 'πιαστρ',
  'ffp2', 'ομπρελ', 'φωτιστ', '=led', 'θερμομετρ', 'πιεσομετρ', 'ζουλιχτ', 'ξυλιν', 'διακοσμ', 'σεντον', 'κουβερτα',
  'παπλωμ', 'μαξιλαροθ', 'μπρελοκ', 'τσαντα', 'κουπα', 'πιατελ', 'μαχαιρ', 'πιρουν', '=κουταλι=', '=κουταλια=', '=κουταλα', '=κουταλεσ', 'κουταλακ', 'κουταλοπ', 'βουρτσα μαλλ', 'καθρεφτ',
  'ρολοι', 'ηλεκτρικ', 'συσκευη', '=καλωδιο', 'φορτιστ', 'ακουστικ', 'βιβλι', 'τετραδ', 'στυλο', 'μαρκαδορ', 'ψαλιδ',
  'κοσμημ', 'γυαλια', 'φουστ', 'παντελον', 'πιζαμ', 'εσωρουχο γυν', 'σορτσ', '=μαγιο=', '=δεντρο', 'μπουφαν', 'παπουτσι', 'σαγιοναρ', 'θυμιαμ', 'λουμιν', 'γκαζ', 'τραπεζομαντ', 'τραπ/λο', 'σανσεβιερ', 'non-woven', 'καρεκλ', 'πολυθρον', 'τραπεζακ', 'παγοθηκ',
  '=καφετιερα=', 'καφεστια', 'τοστιερ', 'πολυκοπτ', 'βραστηρασ', 'coffee mug', 'τσιμπιδα bbq', 'σπατουλ', '=κορδονια', 'μηχανη espresso',
  'κανατα', 'μπουκαλι νερου', 'μπουκαλι λαδιου', 'αντλια λαδιου', 'προσαναμμ', 'κερια γενεθλ', 'αυγοδαρτ', 'διαχωριστησ αυγ',
];
// Groceries that carry such a word: a cleaner for wooden floors, an electric
// toothbrush or air freshener, «Γκαζόζα», the wines «Κούπα» and «Βιβλία Χώρα».
const GROCERY_ANYWAY = /\s(καθαριστικ|απορρυπαντ|γυαλιστικ|air ?wick|glade|baygon|aroxol|teza|oral-? ?b|οδοντοβουρτσ|υποσεντον|αρωματικο χωρου|αποσμητικο χωρου|swiffer|vileda|wettex|γκαζοζ|βιβλια χωρα|αλουμινοχαρτ|"?(βαλεσ|νταμα|ρηγασ) κουπα)/;
// «Επιτραπέζιο Tapple», not «Επιτραπέζιο νερό».
const BOARD_GAME = /^\s*επιτραπεζιο (?!νερο|αλατι|κρασι|οινο)/;
// A chocolate Santa is a chocolate; a Hello Kitty figure is a toy.
const TOY = /φιγουρ|λουτριν|monsterverse/;
const CHOCOLATE = /σοκ|choco|kinder|πραλιν/;
const WEIGHED = /\d\s*(gr|g|γρ|γραμ|kg|κιλ|κιλα|lt|l|λιτ|ml|cl)\b|\d\s*(γρ|κιλ|λιτ)|τιμη κιλου|το κιλο/;
const FOOD = ['drinks', 'canned', 'snacks', 'bakery', 'pasta', 'cooking', 'cheese', 'dairy', 'meat', 'fresh'];
function nonGrocery(full: string): boolean {
  if (hits('never-grocery', NEVER_GROCERY, full) || BOARD_GAME.test(full) || (TOY.test(full) && !CHOCOLATE.test(full))) return true;
  if (GROCERY_ANYWAY.test(full)) return false;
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
// not: other things that carry the word («Πίτσα Σαλάμι»).
const KNOWN: { cat: string; sub: string; terms: string[]; not?: string[] }[] = [
  { cat: 'pasta', sub: 'pasta', terms: ['noodle', 'nooodle', 'νουντλ', 'νουτλ'] },
  // «σε φυσικό ζωμό» (tuna) is not «ζωμός».
  { cat: 'cooking', sub: 'stock', terms: ['ζωμοσ', 'ζωμου', 'knorr κυβοι'] },
  { cat: 'cooking', sub: 'spices', terms: ['air fryer mix', 'air fryer μειγμα', 'μειγμα air fryer', 'maggi παναρισμα', 'knorr παναρισμα'] },
  { cat: 'snacks', sub: 'biscuits', terms: ['goody', 'μπισκοτα βρωμ', 'μπισκοτα μαλακα βρωμ', 'πολυδημητριακα'], not: ['ψωμ', 'τοστ', 'φρυγαν', 'μπαρ', 'κρακερ', 'κριτσιν', 'αλευρ'] },
  { cat: 'bakery', sub: 'spreads', terms: ['κουταλιου', 'γλ.κουτ'] },
  { cat: 'home', sub: 'clean', terms: ['airwick', 'air wick', '=glade', 'αρωματικο χωρου', 'αποσμητικο χωρου', 'οινοπνευμα φωτιστ', 'φωτιστικο οινοπν'] },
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
  { cat: 'drinks', sub: 'spirits', terms: ['=ουζο=', 'αλκοολουχο ποτο'], not: ['γευσ', 'καραμελ'] },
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
  { cat: 'home', sub: 'clean', terms: ['=λεκανη=', 'λεκανακι'], not: ['αλατ', '=wc', 'τουαλετ', 'καθαρ'] },
  { cat: 'drinks', sub: 'energy', terms: ['powerade', 'gatorade', 'ισοτονικο', 'sports drink', 'energy drink', 'ενεργειακο ποτο'], not: ['μπαρ', 'σκονη', 'ζελε'] },
  { cat: 'snacks', sub: 'crackers', terms: ['κριτσιν', 'grissini'], not: ['τυρι', 'παγωτ'] },
  { cat: 'cooking', sub: 'baking', terms: ['μειγμα για κεικ', 'μιγμα για κεικ', 'μειγμα για muffin', 'μιγμα για muffin', 'μειγμα για pancake', 'μιγμα για pancake', 'μειγμα για brownie', 'μειγμα για κρεπ', 'μιγμα για κρεπ', 'μειγμα για βαφλ', 'μειγμα για cookies', 'μειγμα για cake', 'μειγμα για παγωτ', 'μιγμα για παγωτ', 'μειγμα κεικ', 'μιγμα κεικ', 'μειγμα για προφ', 'μειγμα προφιτ', 'γιωτησ προφιτ', 'easy bake', '1,2 bake'] },
  { cat: 'care', sub: 'body', terms: ['κρεμα σωματοσ', 'γαλακτωμα σωματοσ', 'λοσιον σωματοσ', 'λαδι σωματοσ', 'body lotion', 'body butter', 'body milk', 'body cream', 'body scrub', 'body mist', '=σωματοσ', 'κρεμα χεριων'],
    not: ['βρεφ', 'μωρ', 'baby', 'παιδ', 'αποτριχ', 'προσωπ'] },
  { cat: 'fresh', sub: 'veg', terms: ['πιπεριεσ πορτοκαλι', 'πιπερια πορτοκαλι'] },
  { cat: 'drinks', sub: 'coffee', terms: ['φιλτρα καφ', 'φιλτρο καφ', 'jacoqmotte φιλτρ', 'jacqmotte φιλτρ'], not: ['μηχαν', 'καφετιερ'] },
  { cat: 'snacks', sub: 'crackers', terms: ['wasa sandwich'] },
  { cat: 'dairy', sub: 'cream', terms: ['φινα κουζινα'] },
  { cat: 'drinks', sub: 'coffee', terms: ['=καφεσ espresso', '=καφεσ ελληνικοσ', '=καφεσ φιλτρου'], not: ['μηχαν', 'καφετιερ', 'φλιτζ', 'κουπα', 'θερμοσ', 'παγωτ', 'σοκολ', 'λικερ', 'γευσ'] },
  { cat: 'home', sub: 'kitchen', terms: ['σφουγγαρακι κουζιν', 'σφουγγαρακια κουζιν', 'σφουγγαρι κουζιν'] },
  // Cut fruit in a cup is fruit, «κομπόστα» is a tin; neither is a salad.
  { cat: 'fresh', sub: 'fruit', terms: ['αγροκηποσ  φρουτοσαλατ', 'αγροκηποσ φρουτοσαλατ', 'αγροκηποσ ροδακιν', 'αγροκηποσ τροπικ', 'τροπικα φρουτα αγροκηπ'] },
  { cat: 'canned', sub: 'veg', terms: ['=κομποστα=', '=κομποστεσ=', 'φρουτοσαλατα σε', 'φρουτοσαλατα 5 φρουτα'], not: ['κηπ', 'φυτ', 'χωμα', 'μηνων'] },
  { cat: 'fresh', sub: 'fruit', terms: ['=φρουτοσαλατα'], not: ['σιροπ', 'μηνων', 'βρεφ', 'χυμοσ', 'monte', 'ζελε', 'γευσ'] },
  { cat: 'home', sub: 'clean', terms: ['=scourer'] },
  { cat: 'bakery', sub: 'spreads', terms: ['=μαρμελαδα=', '=mermelada'], not: ['με μαρμελ', 'μπισκ', 'κρουασαν', 'ντονατ', 'κεικ', 'μπαρ', 'παστα φλ', 'πιτ', 'σοκολατακ', 'μπουκι', 'λουκουμ', 'κρεμα', 'τυρι', 'γεμισ', 'κουλουρ', 'πουρακ', 'τσουρεκ', 'παγωτ', 'βαζ', 'γευσ'] },
  { cat: 'bakery', sub: 'bars', terms: ['=μπαρα χουρμ', '=μπαρα πρωτειν', '=μπαρεσ πρωτειν'] },
  { cat: 'drinks', sub: 'coffee', terms: ['κρεμα compleat'] },
  { cat: 'dairy', sub: 'milk', terms: ['=yfood'] },
  { cat: 'fresh', sub: 'veg', terms: ['=σχοινοπρασο εγχ', '=σχοινοπρασο  25', '=σχοινοπρασο 25', '=σχοινοπρασο chiv'] },
  { cat: 'drinks', sub: 'tea', terms: ['φιλτρα τσαγιου', 'φιλτρο τσαγιου'] },
  { cat: 'bakery', sub: 'spreads', terms: ['=φυστικοβουτυρ', '=φιστικοβουτυρ'], not: ['μπαρ', '=bar', 'μπισκ', 'cookie', 'ταρτακ', 'πουρακ', 'granola', 'γκρανολ', 'βρωμ', 'μπουκι', 'cups', 'παγωτ', 'γευσ', 'κριτσιν', 'γκοφρ', 'σε σχημα', 'κρουασαν', 'ντονατ', 'δημητριακ', 'σνακ'] },
  // Straws, not the grill's «καλαμάκια κοτόπουλο».
  { cat: 'home', sub: 'kitchen', terms: ['=καλαμακι'], not: ['κοτοπουλ', 'χοιριν', 'σουβλ', 'κρεα', 'αρνι', 'μοσχ', 'κατεψ', 'κτψ', 'γαλοπουλ', 'προβατ', 'γυρο', 'νωπ', 'φιλετ', 'ποτηρι', 'παγουρ', 'μαρινα', 'κιλο', 'γαριδ', 'ξιφι'] },
];
// The smell of a soap, the vinegar in a washing-up liquid, the cat's dinner: a food
// word in such a name is no food.
const NOT_FOOD = /πιατων|απορρυπαντ|καθαριστ|σαπουν|αφρολουτρ|σαμπουαν|σωματοσ|σερβιετ|\s(body|κερι|κερια|γατ\S*|σκυλ\S*|friskies|whiskas)\s/;
const knownKind = (text: string) => {
  const notFood = NOT_FOOD.test(text);
  return KNOWN.find((k, i) => !(notFood && FOOD.includes(k.cat)) && hits(`known${i}`, k.terms, text) && !(k.not && hits(`known${i}!`, k.not, text)));
};

// Groups tried, in this order, when a product's own department finds no
// words: the specific ones first, fresh last (its words are the most common).
// Frozen is not here: a frozen product is known by its aisle or its name
// (FROZEN_WORD); a plain «Λαβράκι» is fresh fish.
const GLOBAL_ORDER = ['baby', 'pets', 'care', 'home', 'drinks', 'canned', 'snacks', 'bakery', 'pasta', 'cooking', 'cheese', 'dairy', 'meat', 'fresh'];
const ML = /\d\s*(ml|lt|l|λιτ)\b/;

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
const FROZEN_WORD = /κατεψυγμ|\sκτψ[\s.]|χρυση ζυμη|mccain|ecofrost|\s(ardo|hortex|lutosa|farm frites|harvest basket|εκλεκτη σοδεια|7 θαλασσεσ|μουραγιο|kolymbi|sargopesca)\s|φουρνιστο\s|=?gelato|gelatelli|mr\.? croquette|mr\.? croket|τυροκροκετ|ψαροκροκετ|πατατοκροκετ/;
// A jar with a drained weight is not frozen, whatever a leaflet reader said.
const JARRED = /στραγγι\S* βαρ|τουρσι|πολτοσ ψητ/;
const TINNED = /σε σιροπ|γιαχνι|κονσερβ|κομποστα/;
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

function place(g: BrowseGroup, sub: BrowseSub, head: string, full: string): BrowsePlace {
  let leaf: BrowseLeaf | null = null;
  if (sub.leaves) {
    leaf = pickIn(`${g.id}/${sub.id}`, sub.leaves, head) ?? pickIn(`${g.id}/${sub.id}`, sub.leaves, full);
    if (!leaf && sub.rest) leaf = sub.leaves.find((x) => x.id === sub.rest) ?? null;
    if (!leaf) { const last = sub.leaves[sub.leaves.length - 1]; if (last.terms.length === 0) leaf = last; }
  }
  return { cat: g.id, sub: sub.id, leaf: leaf?.id ?? null };
}

/** True for a product whose photo may stand for its whole group (BrowseGroup.face). */
export function isFace(cat: string, sub: string, name: string): boolean {
  const face = GROUP_BY_ID.get(cat)?.face;
  return !!face && face.sub === sub && hits(`face:${cat}`, face.words, ` ${norm(name)} `);
}

const fullName = (name: string) =>
  ` ${norm(name).replace(/γαλαξια[σ]?|μικρεσ φαρμεσ του βουνου|χαλβατζη[σ]?|καραμολεγκο[σ]?/g, ' ').replace('στο πιατο', 'ετοιμο γευμα')} `;

/** A kettle, a mug: this tree has no shelf for it. */
export const isNonGrocery = (name: string): boolean => nonGrocery(fullName(name));

/** True when the name says one kind in every aisle (KNOWN). */
export const isKnownKind = (name: string): boolean => !!knownKind(headOf(fullName(name)));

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
  const s = g.subs.find((x) => x.id === (shelves?.[0] ?? g.fallback)) ?? g.subs[g.subs.length - 1];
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
  let own: BrowseGroup | undefined;
  if (dept && DEPT_GROUP[dept]) {
    let id = DEPT_GROUP[dept];
    for (const [i, s] of SPLITS.entries()) {
      if (s.depts.includes(dept) && hits(`split${i}`, s.terms, head)) { id = s.to; break; }
    }
    own = GROUP_BY_ID.get(id);
  }
  if (own?.id === 'frozen' && JARRED.test(full) && !FROZEN_WORD.test(full)) own = undefined;
  else if (isFrozen(dept, head, full)) own = GROUP_BY_ID.get('frozen');
  const known = own?.id === 'frozen' ? undefined : knownKind(head);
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
