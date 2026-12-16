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
// Terms: accent-free lowercase, ς written as σ. Plain = substring. A leading
// '=' = must start a word; a trailing '=' = must end a word.

export type BrowseLeaf = { id: string; label: string; terms: string[] };
// other: the name a search facet gives the products of this subgroup that match
// none of its leaves («Άλλα λευκά τυριά»); the subgroup's own label when absent.
export type BrowseSub = { id: string; label: string; terms: string[]; leaves?: BrowseLeaf[]; other?: string };
// fallback: the subgroup a product of this group's department gets when no
// words match anywhere (only where the department is reliable on its own).
// exclude: words that mean «not this group» («Νερό γεύση λεμόνι» is not fruit).
export type BrowseGroup = { id: string; label: string; subs: BrowseSub[]; fallback?: string; exclude?: string[] };
export type BrowsePlace = { cat: string; sub: string; leaf: string | null };

const OTHER = 'other';

export const BROWSE_TREE: BrowseGroup[] = [
  {
    id: 'fresh', label: 'Φρούτα & Λαχανικά', exclude: [
      'νερο', '=ποτο', 'χυμ', 'αφεψημ', '=τσαι', 'γευσ', 'αρωμα', 'μαντηλ', 'σαπουν', 'αφρολουτρ', 'σπρει', 'spray', 'κρεμα',
      'γιαουρτ', '=γαλα', 'παγωτ', 'γρανιτ', 'ζελε', 'μαρμελαδ', 'κομποστ', 'χαλβα', 'marshmallow', 'σοκολατ', 'μπισκοτ',
      'καραμελ', 'chips', 'τσιπς', 'μπαρα', 'βαλιτσ', 'τροφη', 'βρεφ', 'κοκτειλ', 'λεμοναδ', 'πορτοκαλαδ', 'αποξηραμ',
      'κονσερβ', 'βαζο', 'γυαλιν', 'ψιλοκομμ', 'πελτ', 'σαλτσ', 'προτηγαν', 'κατεψ', 'τουρσ', 'σιροπ', 'σε αλμη', 'αλεσμ',
      'τριμμ', 'σκονη', 'φακελ', 'μυλοσ', 'ολοκληρο μυλ', 'σπορ', 'ξηρ', 'καβουρδ', 'ψημεν', '=λαδι', 'κερασμ', 'πιπερο', 'μειγμα', 'μιγμα', 'ολοκληρ', 'πολτ', 'παστα', 'πουρε', 'χυλοπ', 'κεικ', 'κουλουρ', 'κουλ.', 'μπισκ', 'μαφιν', 'κινοα', 'dressing', 'pause', 'γκοφρετ',
      'κρουασαν', 'τσιχλ', 'ψητ', 'κομμεν', 'bonduelle', 'σπυρι', 'ατμο', 'ημερολογ', 'ραβιολ', 'τορτελ', 'μπαρ', 'strudel', '7days', 'γεμιση', 'γλυκο ', 'ποτο'],
      subs: [
      { id: 'salads', label: 'Έτοιμες σαλάτες', terms: ['σαλατα', 'salad', 'μιξ φυλλ', 'baby leaf'] },
      { id: 'fruit', label: 'Φρούτα', terms: [
        'μηλα', 'μηλο', '=μηλ', 'μπαναν', 'πορτοκαλ', 'λεμον', 'μανταριν', 'ακτινιδ', 'αχλαδ', 'σταφυλ', 'φραουλ',
        'κερασ', 'ροδακιν', 'βερικοκ', 'νεκταριν', 'καρπουζ', 'πεπον', 'αβοκαντ', 'ανανα', 'μανγκ', 'mango',
        '=ροδι', '=συκ', 'δαμασκ', 'γκρειπφρ', 'φρουτ', 'κουμκουατ', '=λωτ', 'κυδων', 'μυρτιλ', 'βατομουρ',
        'blueberr', '=λαιμ', '=lime', 'παπαγια', 'χουρμ', 'kiwi', 'βυσσιν', 'μουσμουλ', 'φρουτα'] },
      { id: 'veg', label: 'Λαχανικά', terms: [
        'ντοματ', 'τοματ', 'αγγουρ', 'πατατ', 'κρεμμυδ', 'σκορδ', 'καροτ', 'πιπεριε', 'πιπερια', 'μελιτζαν', 'κολοκυθ',
        'μαρουλ', 'λαχαν', 'σπανακ', 'μπροκολ', 'κουνουπιδ', 'μανιταρ', '=πρασα', '=πρασο', 'σελιν', 'παντζαρ', 'ραπαν', '=ροκα',
        'μαιντανο', 'ανηθ', 'δυοσμο', 'φασολακ', 'μπαμι', 'αρακα', 'καλαμποκ', 'αγκιναρ', 'αγγιναρ', 'σπαραγγ', 'βλητ', 'χορτ',
        'ραδικ', 'αντιδ', 'γλυκοπατατ', 'τζιντζερ', 'πιπερορ', 'καυκαληθρ', 'ζοχ', 'σταμναγκαθ', 'μυρωδικ', 'φινοκ', 'iceberg',
        'λολα', 'κρεσ', 'σπορ', 'μπρουκσελ', 'κολραμπ', 'κουκια', 'σεσκουλ', 'λαχανικ', 'φρεσκ κρεμμ'] },
    ],
  },
  {
    id: 'meat', label: 'Κρέας, Πουλερικά & Ψάρι', exclude: ['γατ', 'σκυλ', 'μειγμα', 'μιγμα', 'humus', '=πιτα', 'πιτεσ', 'ραβιολ', 'τορτελ', 'φετεσ', 'χαμον', 'παστουρμ', 'σαλαμ', 'ζαμπον', 'καπνιστ', 'κονσερβ', 'σε ηλιελαι', 'σε ελαιολαδ', 'σαλτσ'], subs: [
      { id: 'poultry', label: 'Πουλερικά', terms: ['κοτοπουλ', '=κοτα', 'γαλοπουλ', 'chicken', 'φτερουγ', 'παπια', 'ορνιθ', 'κοτομπουκ', 'μπουτακ'] },
      { id: 'fish', label: 'Ψάρια & θαλασσινά', terms: [
        'ψαρ', 'σολομ', 'τσιπουρ', 'λαβρακ', 'γοπ', 'σαρδελ', 'γαυρ', 'μπαρμπουν', 'πεστροφ', 'ξιφι', '=τονο',
        'καβουρ', 'αστακ', 'γαριδ', 'καλαμαρ', 'χταποδ', 'σουπι', 'μυδι', 'μπακαλιαρ', 'γλωσσ', 'φαγκρ', 'κολιο',
        'σκουμπρ', 'πανγκασ', 'θαλασσιν', 'fish', 'βακαλα', 'ρεγγα'] },
      { id: 'meat', label: 'Κρέας', terms: [
        'μοσχαρ', 'χοιριν', '=αρνι', 'αρνισ', 'κατσικ', 'κιμα', 'μπριζολ', 'σνιτσελ', 'μπιφτεκ', 'σουβλακ', 'λουκανικ',
        'κεμπαπ', '=γυρο', 'παιδακ', 'μπουτι', 'σπαλα', 'κοτσι', 'συκωτ', 'κρεα', 'burger', 'μπεργκερ', 'φιλετο', 'ψαρονεφρ',
        'πανσετ', 'κοντοσουβλ', 'κεφτεδ', 'beef', 'pork', 'lamb', 'σουτζουκακ', 'γαρδουμπ', 'κοκορετσ', 'βοδιν', 'βοει', 'σεφταλ', 'οσομπουκ',
        'κοτολετ', 'ριμπ', '=rib=', 'στεικ', 'steak'] },
    ],
  },
  {
    id: 'dairy', label: 'Γάλα, Γιαούρτι & Αυγά', exclude: ['πρ. γαλα', 'πρ.γαλα', 'προελευση γαλ', 'πεκοριν', '=τυρ', 'κασερ', 'γραβιερ', 'κεφαλοτ', '=φετα', 'μυζηθρ'], subs: [
      { id: 'eggs', label: 'Αυγά', terms: ['=αυγα', '=αυγο', 'eggs'] },
      { id: 'yogurt', label: 'Γιαούρτι', terms: ['γιαουρτ', 'yogurt', 'yoghurt', 'skyr', 'κεφιρ', 'kefir', 'activia', 'danone', 'total 2', 'fage', 'φαγε', 'fruyo'] },
      { id: 'butter', label: 'Βούτυρο & μαργαρίνη', terms: ['βουτυρ', 'μαργαριν', 'flora', 'becel', 'vitam', 'butter', 'lurpak'] },
      { id: 'cream', label: 'Κρέμα γάλακτος', terms: ['κρεμα γαλακτ', 'κρεμα μαγειρ', 'cooking cream', 'μαγειρικησ', 'σαντιγ', 'κρεμα για μαγειρ', 'κρεμα γαλ'] },
      { id: 'desserts', label: 'Επιδόρπια ψυγείου', terms: ['ρυζογαλ', 'πουτιγκ', 'pudding', 'επιδορπ', 'κρεμ καραμελ', 'creme caramel', 'μους', 'mousse', 'ζελε', 'dessert', 'κρεμα', 'μπουγατσ'] },
      { id: 'milk', label: 'Γάλα', terms: [
        '=γαλα=', 'milk', 'ροφημα βρωμ', 'ροφημα αμυγδ', 'ροφημα σογι', 'ροφημα γαλακτ', 'ροφημα καρυδ', 'ροφημα ρυζ',
        'ροφημα καρπ', 'εβαπορε', 'εβαπ', 'συμπυκνωμ', 'ζαχαρουχο', 'σοκολατουχ', 'oatly', 'alpro', 'καρποσ', 'γαλακτοσ αγελ',
        'γαλα αγελαδ', 'κατσικισιο γαλα', 'αριανι', 'ξινογαλ', 'βουτυρογαλ'], other: 'Άλλα γάλατα', leaves: [
        { id: 'plant', label: 'Φυτικά ροφήματα', terms: ['ροφημα βρωμ', 'ροφημα αμυγδ', 'ροφημα σογι', 'ροφημα καρυδ', 'ροφημα ρυζ', 'ροφημα καρπ', 'ροφημα φυστικ', 'ροφημα φουντουκ', 'oatly', 'alpro', 'φυτικο ροφημα', 'φυτικο γαλα',
          'γαλα καρυδ', 'coconut milk', 'γαλα αμυγδαλ', 'γαλα βρωμ', 'γαλα σογι', 'γαλα ρυζ'] },
        { id: 'chocolate', label: 'Σοκολατούχο', terms: ['σοκολατουχ', 'γαλα κακαο', 'γαλα με κακαο', 'ροφημα σοκολατ', 'chocolate milk'] },
        { id: 'evaporated', label: 'Εβαπορέ & ζαχαρούχο', terms: ['εβαπορε', 'εβαπ', 'συμπυκνωμ', 'ζαχαρουχο'] },
        { id: 'lactosefree', label: 'Χωρίς λακτόζη', terms: ['λακτοζ', 'lactose'] },
        { id: 'goat', label: 'Κατσικίσιο', terms: ['κατσικισι'] },
        { id: 'uht', label: 'Υψηλής παστερίωσης', terms: ['υψηλησ παστερ', 'υψηλη παστερ', 'υψηλησ θερμικ', 'υψηλ.', 'uht', 'long life', 'μακρασ διαρκ'] },
        { id: 'fresh', label: 'Φρέσκο', terms: ['φρεσκο', 'φρεσκου', 'παστεριωμεν'] },
      ] },
    ],
  },
  {
    id: 'cheese', label: 'Τυριά & Αλλαντικά', subs: [
      { id: 'dips', label: 'Σαλάτες & αλοιφές ψυγείου', terms: ['τζατζικ', 'ταραμοσαλ', 'τυροκαυτερ', 'μελιτζανοσαλ', 'χουμου', 'hummus', 'ρωσικ', 'κτιποτ', 'σαλατα', 'αλοιφ', 'dip', 'φαβα'] },
      { id: 'deli', label: 'Αλλαντικά', terms: [
        'ζαμπον', 'γαλοπουλ', 'σαλαμ', 'μπεικον', 'bacon', 'λουκανικ', 'παριζα', 'προσουτ', 'prosciutto', 'μορταδελ',
        'παστουρμ', 'σουτζουκ', 'καπνιστ', 'μπουτ', 'πανσετ', 'λουντζ', 'chorizo', 'πατε', 'αλλαντ', 'φιλετο κοτ', 'κοτοπουλ', 'σπαλα'] },
      { id: 'spread', label: 'Αλοιφώμενα', terms: ['κρεμα τυρ', 'τυρι κρεμα', 'philadelphia', 'αλειφομεν', 'αλειμμα', 'τριγωνακ', 'vache', 'kiri', 'cream cheese', 'κρεμωδ'] },
      { id: 'white', label: 'Λευκά τυριά', terms: ['φετα', 'μυζηθρ', 'ανθοτυρ', 'κατικ', 'κοττατζ', 'cottage', 'ricott', 'ρικοτ', 'μοτσαρελ', 'mozzarel', 'μανουρ', 'λευκο τυρ', 'τελεμ', 'χαλουμ', 'halloum', 'ξινομυζ', 'burrata', 'κοπανιστ', 'κατσικισιο τυρ'], other: 'Άλλα λευκά τυριά', leaves: [
        { id: 'feta', label: 'Φέτα & λευκό τυρί', terms: ['=φετα', 'feta', 'λευκο τυρ', 'βαρελισι'] },
        { id: 'fresh', label: 'Μυζήθρα, ανθότυρο & κατίκι', terms: ['μυζηθρ', 'ανθοτυρ', 'κατικ', 'ξινομυζ', 'μανουρ', 'κοττατζ', 'cottage', 'ricott', 'ρικοτ'] },
        { id: 'mozzarella', label: 'Μοτσαρέλα', terms: ['μοτσαρελ', 'mozzarel', 'burrata'] },
        { id: 'halloumi', label: 'Χαλούμι', terms: ['χαλουμ', 'halloum'] },
      ] },
      { id: 'yellow', label: 'Κίτρινα τυριά', terms: [
        '=τυρ', 'κασερ', 'γραβιερ', 'κεφαλοτυρ', 'gouda', 'γκουντα', '=edam', 'ενταμ', 'emmental', 'εμενταλ', 'cheddar',
        'τσενταρ', 'parmes', 'παρμεζ', 'grana', 'pecorin', 'πεκοριν', 'regato', 'ρεγκατο', 'μετσοβον', 'σαν μιχαλη', 'λαδοτυρ',
        'κεφαλογραβ', 'babybel', 'gruyere', 'γρυερ', 'provolon', 'brie', '=μπρι', 'camembert', 'καμαμπερ', 'cheese', 'havarti',
        'ταλαγαν', 'λογαδι', 'κρασοτυρ', 'γκερεμεζ', 'αρσενικο', 'maasdam', 'leerdammer', 'τυροπ', 'gorgonzol', 'γκοργκονζ',
        'roquefort', 'φρατζολα', 'φετεσ τοστ', 'ημισκληρ', 'σκληρο', 'πρεσιντ', 'president', 'kerrygold', 'κεφαλι'], other: 'Άλλα κίτρινα τυριά', leaves: [
        { id: 'light', label: 'Light', terms: ['light', 'ελαφρ', 'fit line', '10% λιπαρ', '5% λιπαρ'] },
        { id: 'grated', label: 'Τριμμένο', terms: ['τριμμεν', 'grated', 'φρεσκοτριμ'] },
        { id: 'kasseri', label: 'Κασέρι', terms: ['κασερ'] },
        { id: 'graviera', label: 'Γραβιέρα', terms: ['γραβιερ'] },
        { id: 'hard', label: 'Παρμεζάνα & σκληρά', terms: ['παρμεζ', 'parmes', 'grana', 'pecorin', 'πεκοριν', 'κεφαλοτυρ', 'regato', 'ρεγκατο', 'σκληρο'] },
        { id: 'edam', label: 'Edam, Gouda & τσένταρ', terms: ['edam', 'ενταμ', 'gouda', 'γκουντα', 'γκαουντα', 'emmental', 'εμενταλ', 'cheddar', 'τσενταρ', 'maasdam', 'leerdammer'] },
        { id: 'semihard', label: 'Ημίσκληρα', terms: ['ημισκληρ', 'τρικαλιν', 'μετσοβον', 'τοστ', 'φρατζολα'] },
        { id: 'sliced', label: 'Σε φέτες', terms: ['φετεσ'] },
        { id: 'special', label: 'Brie, μπλε & ειδικά', terms: ['brie', '=μπρι', 'camembert', 'καμαμπερ', 'gorgonzol', 'γκοργκονζ', 'roquefort', 'μπλε τυρ', 'danablu', 'fondue', 'gruyere', 'γρυερ'] },
      ] },
    ],
  },
  {
    id: 'bakery', label: 'Αρτοποιείο & Πρωινό', subs: [
      { id: 'spreads', label: 'Μαρμελάδα, μέλι & άλειμμα', terms: ['μαρμελαδ', '=μελι=', '=μελι ', 'honey', 'πραλιν', 'nutella', 'merenda', 'αλειμμα', 'φυστικοβουτ', 'ταχιν', 'jam', 'πετιμεζ', 'κομποστ', 'κρεμα φουντουκ', 'spread'] },
      { id: 'cereal', label: 'Δημητριακά', terms: ['δημητριακ', 'flakes', 'μουσλι', 'musli', 'muesli', 'granola', 'γκρανολ', 'βρωμ', 'νιφαδ', 'cereal', 'kellogg', 'fitness', 'cheerios', 'coco pops', 'chocapic', 'nesquik'] },
      { id: 'bars', label: 'Μπάρες', terms: ['μπαρα', 'μπαρες', '=bar', 'bars'] },
      { id: 'rusks', label: 'Φρυγανιές & παξιμάδια', terms: ['φρυγαν', 'παξιμαδ', 'κρουτον', 'τριμμα', 'friganie'] },
      { id: 'pastry', label: 'Κρουασάν, κέικ & κουλούρια', terms: ['κρουασαν', 'croissant', 'κουλουρ', 'βουτημ', 'κεικ', 'cake', 'τσουρεκ', 'κεκακ', 'donut', 'ντονατ', 'μαφιν', 'muffin', 'μπριος', 'brioche', 'κεκ', 'πανετον', 'panetton', 'pandoro', 'βασιλοπιτ', 'κουραμπι', 'μελομακαρ'] },
      { id: 'bread', label: 'Ψωμί', terms: [
        'ψωμ', 'bread', '=τοστ', 'αρτοσ', 'αραβικ', '=πιτα', 'πιτεσ για', 'χωριατικ', 'μπαγκετ', 'φραντζολ', 'φρατζολ',
        'τορτιγ', 'tortilla', '=wrap', 'χαμπουργκερ', 'λαγαν', 'μπαστουν', 'σικαλ', 'πολυσπορ', 'ολικησ αλεσ', 'baguette',
        'ciabatta', 'τσιαπατ', 'φοκατσ', 'focaccia', 'κριτσινι', 'πιτακ', 'κουλουρι θεσσ', 'σταρενι', 'εφταζυμ', 'προζυμ', 'ζυμη ψωμ'] },
    ],
  },
  {
    id: 'cooking', label: 'Μαγειρική & Βασικά', subs: [
      { id: 'oil', label: 'Λάδι & ξύδι', terms: ['=λαδι', 'ελαιολαδ', 'ηλιελαι', 'σπορελαι', 'αραβοσιτελ', 'πυρηνελ', 'ελαιο', '=oil', 'ξυδι', 'ξιδι', 'βαλσαμικ', 'μηλοξιδ', 'vinegar'] },
      { id: 'sauces', label: 'Τομάτα, σάλτσες & μαγιονέζα', terms: ['τοματ', 'πελτ', 'πασσατ', 'passata', 'κετσαπ', 'ketchup', 'μαγιονεζ', 'mayo', 'μουσταρδ', 'mustard', 'σαλτσ', 'sauce', 'ντρεσιν', 'dressing', 'hellmann', 'heinz', 'barbecue', 'bbq', 'pesto', 'πεστο', 'σοια', 'σογια', '=σωσ', 'soy'] },
      { id: 'flour', label: 'Αλεύρι', terms: ['αλευρ', 'σιμιγδαλ', 'κορν φλαουρ', 'corn flour', 'νισεστ', 'flour'] },
      { id: 'baking', label: 'Ζαχαροπλαστική', terms: ['ζαχαροπλ', 'μπεικιν', 'baking', 'μαγια', 'βανιλ', 'ζελατιν', 'κουβερτουρ', 'σαντιγ', 'μιγμα', 'mix για', 'ζελε', 'κακαο', 'καραμελα υγρ', 'τρουφα', 'πουδρα', 'ανθος αραβοσ'] },
      { id: 'sugar', label: 'Ζάχαρη & γλυκαντικά', terms: ['ζαχαρ', 'στεβια', 'stevia', 'γλυκαντ', 'sucralose', 'canderel', 'sugar', 'φρουκτοζ'] },
      { id: 'stock', label: 'Ζωμοί & σούπες', terms: ['ζωμ', 'κυβο', 'σουπ', 'soup', 'knorr'] },
      { id: 'spices', label: 'Μπαχαρικά & αλάτι', terms: [
        'μπαχαρ', 'πιπερ', 'αλατι', 'ριγαν', 'κανελ', 'παπρικ', 'κυμιν', 'βασιλικ', 'δυοσμ', 'θυμαρ', 'δαφν',
        'μοσχοκαρ', 'κουρκουμ', 'γαρυφαλ', 'καρυκευ', 'σκορδο σκον', 'κρεμμυδι σκον', 'μαιντανο', 'ανηθ', 'δενδρολιβ', 'salt', 'pepper', 'curry', 'κάρι', 'καρι'] },
      { id: 'olives', label: 'Ελιές & τουρσιά', terms: ['ελιε', 'ελια', 'τουρσ', 'καπαρ', 'πιπεριτσ', 'αγγουρακ'] },
      { id: OTHER, label: 'Άλλα', terms: [] },
    ], fallback: OTHER,
  },
  {
    id: 'pasta', label: 'Ζυμαρικά, Ρύζι & Όσπρια', subs: [
      { id: 'rice', label: 'Ρύζι', terms: ['=ρυζι', '=ρυζ', 'rice', 'basmati', 'μπασματ', 'καρολιν', 'νυχακ', 'γλασε', 'ριζοτ', 'risotto', 'jasmine', 'αρμπορ', 'parboiled'] },
      { id: 'legumes', label: 'Όσπρια', terms: ['=φακε', '=φακη', 'φασολ', 'ρεβυθ', 'ρεβιθ', 'φαβα', 'γιγαντ', 'λουβι', 'οσπρ', 'κουκι', 'μαυρομματ', 'lentil', 'bean'] },
      { id: 'pasta', label: 'Ζυμαρικά', terms: [
        'ζυμαρικ', 'μακαρον', 'σπαγγετ', 'spaghetti', 'πεννε', 'πενε', 'penne', 'κριθαρακ', 'χυλοπιτ', 'τορτελιν', 'tortellin',
        'ταλιατελ', 'tagliatel', 'φιδε', 'λιγκουιν', 'linguin', 'φουσιλ', 'fusill', 'κοφτο', 'βιδε', 'νιοκ', 'gnocchi', 'λαζαν',
        'lasagn', 'noodle', 'νουντλ', 'τραχαν', 'κουσ κουσ', 'couscous', 'πλιγουρ', 'κινοα', 'quinoa', 'farfalle', 'rigatoni',
        'ριγκατον', 'pasta', 'παστα', 'τριβελ', 'paccheri', 'ramen', 'βερμισελ', 'orzo', 'ραβιολ', 'ravioli', 'κανελονι', 'cannelloni', 'tagliolini', 'pappardel',
        'σπαγκετ', 'conchiglie', 'barilla', 'misko', 'μισκο', 'melissa', 'μελισσα', 'φαρφαλ', 'ελικοειδ', 'κοχυλ', 'μακαρονακ'] },
    ],
  },
  {
    id: 'canned', label: 'Κονσέρβες & Έτοιμα', subs: [
      { id: 'fish', label: 'Τόνος & θαλασσινά', terms: ['τονο', 'tuna', 'σαρδελ', 'σκουμπρ', 'rio mare', 'trata', 'τρατα', 'σολομ', 'γαυρ', 'αντζουγ', 'μυδι', 'καλαμαρ', 'χταπ', 'σκουμπρι', 'ψαρ'] },
      { id: 'mash', label: 'Πουρές', terms: ['πουρε', 'puree'] },
      { id: 'meals', label: 'Έτοιμα γεύματα', terms: ['ετοιμ', 'ντολμαδ', 'γιαπρακ', 'φασολαδ', 'μουσακ', 'γιουβετσ', 'σουπ', 'φαγητ', 'γιγαντες', 'φακες', 'ρεβυθ', 'μελιτζανες ιμαμ', 'ιμαμ', 'ravioli', 'chili'] },
      { id: 'veg', label: 'Λαχανικά, φρούτα & αλλαντικά', terms: [
        'κονσερβ', 'καλαμποκ', 'μανιταρ', 'μπιζελ', 'αρακα', 'φασολακ', 'κομποστ', 'σιροπ', 'κορνμπιφ', 'corned', 'luncheon',
        'λουκανικακ', 'χοιρομερι', 'πατε', 'αγγιναρ', 'αγκιναρ', 'ανανα', 'φρουτοσαλατ', 'ροδακιν', 'κερασι', 'βερικοκ',
        'φασολια', 'ρεβυθια', 'πιπεριε', 'μπαμιε', 'κρεασ', 'βραστ', 'σε νερο', 'σε αλμη'] },
    ], fallback: 'veg',
  },
  {
    id: 'frozen', label: 'Κατεψυγμένα', subs: [
      { id: 'icecream', label: 'Παγωτά', terms: ['παγωτ', 'ice cream', 'γρανιτ', 'magnum', 'sorbet', 'σορμπε', 'κασατ', 'algida', 'εβγα παγ'] },
      { id: 'fish', label: 'Ψάρια & θαλασσινά', terms: ['ψαρ', 'μπακαλιαρ', 'γαριδ', 'καλαμαρ', 'σουπι', 'χταπ', 'μυδ', 'σολομ', 'πανγκασ', 'γλωσσ', 'fish', 'θαλασσιν', 'βακαλα', 'κολιο', 'γαυρ', 'σαρδελ'] },
      { id: 'potatoes', label: 'Πατάτες', terms: ['πατατ', 'fries', 'τηγανητ', 'potato', 'wedges', 'ροστι'] },
      { id: 'pies', label: 'Πίτες, ζύμες & πίτσες', terms: [
        'πιτ', 'ζυμ', 'φυλλο', 'κρουασαν', 'μπουγατσ', 'πιτσ', 'pizza', 'σφολιατ', 'κουρου', 'ψωμακ', 'μπαγκετ',
        'κιχι', 'rollitos', 'τριγων', 'στριφτ', 'πεινιρλ', 'λουκουμαδ', 'βαφλ', 'κρεπ', 'πανκεικ'] },
      { id: 'meat', label: 'Κρέας & κοτόπουλο', terms: ['κοτοπουλ', 'nuggets', 'μπιφτεκ', 'burger', 'μπεργκερ', 'σνιτσελ', 'κεμπαπ', 'γυρο', 'λουκανικ', 'κιμα', 'μπουκιτσ', 'σουβλακ', 'κοτομπουκ', 'γαλοπουλ', 'χοιριν', 'μοσχαρ', 'αρνι'] },
      { id: 'veg', label: 'Λαχανικά & γεύματα', terms: [
        'λαχανικ', 'αρακα', 'φασολακ', 'μπαμι', 'σπανακ', 'μπροκολ', 'ανακατεμ', 'καλαμποκ', 'γιουβετσ', 'μουσακ', 'παστιτσ',
        'φαγητ', 'γευμα', 'κροκετ', 'σουπ', 'μανεστρ', 'ριζοτο', '=mix', 'σαλατα', 'κρεμμυδ', 'μανιταρ', 'αγκιναρ', 'κουνουπιδ',
        'καροτ', 'κολοκυθ', 'μελιτζαν', 'μπριαμ', 'γεμιστ', 'stir fry',
        'wok', 'bonduelle', 'φρουτ', 'βατομουρ', 'φραουλ', 'smoothie'] },
    ], fallback: 'veg',
  },
  {
    id: 'snacks', label: 'Σνακ & Γλυκά', subs: [
      { id: 'crackers', label: 'Κριτσίνια & crackers', terms: ['κριτσιν', 'cracker', 'κρακερ', 'ρυζογκοφρετ', 'ρυζοκεικ', 'rice cake', 'καλαμποκογκοφρ', 'grissini', 'κριτσ'] },
      { id: 'salty', label: 'Πατατάκια, ξηροί καρποί & αλμυρά', terms: [
        'τσιπς', 'chips', 'πατατακ', 'γαριδακ', 'ποπ κορν', 'popcorn', 'nachos', 'ξηρ', 'φυστικ', 'αμυγδαλ',
        'κασιου', 'cashew', 'καρυδ', 'πρετσελ', 'pretzel', 'pringles', 'lays', 'doritos', 'cheetos', 'ρουφλ', 'σποροι',
        'πασατεμπ', 'στικ', 'ruffles', 'σταφιδ', 'στραγαλ', 'ωμων καρπ', 'σπορων', 'κροκερ', 'bake rolls', 'σνακ', 'φουντουκ', 'κρισπ', 'tsakiris', 'τσακιρη', 'πατατα', 'αλμυρ', 'snack'] },
      { id: 'candy', label: 'Καραμέλες, τσίχλες & παραδοσιακά', terms: ['καραμελ', 'τσιχλ', '=gum', 'ζελεδ', 'haribo', 'λουκουμ', 'χαλβα', 'παστελ', 'μαντολατ', 'lollipop', 'γλειφιτζ', 'mentos', 'stimorol', 'dentyne', 'φουντουνι', 'werther', 'trident', 'airwaves', 'smint', 'tic tac', 'μαστιχ', 'καραμ'] },
      { id: 'wafers', label: 'Γκοφρέτες & σοκολατοειδή', terms: ['γκοφρετ', 'wafer', 'kitkat', 'kit kat', 'κιτ κατ', 'σοκοφρετ', 'bueno', 'twix', 'mars', 'snickers', 'bounty', 'kinder', 'πασχαλ', 'αυγο σοκολ', 'σοκολατακ', 'τρουφ', 'bonbon', 'πραλιν'] },
      { id: 'chocolate', label: 'Σοκολάτες', terms: ['σοκολατ', 'chocolate', 'lacta', '=ion ', 'milka', 'merci', 'ferrero', 'lindt', 'toblerone', 'cadbury', 'κουβερτουρ'] },
      { id: 'biscuits', label: 'Μπισκότα', terms: ['μπισκοτ', 'cookie', 'biscuit', 'πτι μπερ', 'oreo', 'digestive', 'κουλουρακ', 'παπαδοπουλ', 'μιραντα', 'caprice', 'savoiardi', 'σαβαγιαρ'] },
      { id: OTHER, label: 'Άλλα γλυκά', terms: [] },
    ], fallback: OTHER,
  },
  {
    id: 'drinks', label: 'Ποτά', subs: [
      { id: 'water', label: 'Νερό', terms: ['νερο', 'water', 'σοδα', 'ανθρακουχ', 'αυρα', 'ζαγορι', 'λουτρακι', 'σαριζ', 'βικος', 'perrier', 'san pellegrino'] },
      { id: 'soft', label: 'Αναψυκτικά', terms: [
        'cola', '=κολα', 'pepsi', 'fanta', 'sprite', '7up', '7 up', 'λεμοναδ', 'πορτοκαλαδ', 'γκαζοζ', 'βυσσιναδ', 'αναψυκτ',
        'tonic', 'τονικ', 'schweppes', 'ice tea', 'iced tea', 'icetea', 'fuze', 'κρυο τσαι', 'cool tea', 'bubble tea', 'xixo', 'tuvunu', 'λουξ', 'loux', 'ηβη',
        'epsa', 'εψα', 'σοδα', 'lucozade', 'κρανιωτ', 'μαστιχοποτ', 'mastih', 'kombucha', 'κομπουχ', 'soda'] },
      { id: 'coffee', label: 'Καφές', terms: ['καφε', 'coffee', 'nescafe', 'espresso', 'εσπρεσο', 'καψουλ', 'capsul', 'nespresso', 'dolce gusto', 'cappuccino', 'καπουτσιν', 'latte', 'λουμιδ', 'bravo', 'jacobs', 'lavazza', 'illy', 'segafredo', 'kimbo', 'frappe', 'φραπε', 'freddo', 'φρεντο', 'tassimo', 'ταμπλετ καφ'], leaves: [
        { id: 'cappuccino', label: 'Καπουτσίνο & latte', terms: ['cappuccino', 'καπουτσιν', 'latte', 'λατε', 'freddo', 'φρεντο', 'mocha', 'μοκα', 'macchiato'] },
        { id: 'espresso', label: 'Εσπρέσο & κάψουλες', terms: ['espresso', 'εσπρεσο', 'καψουλ', 'capsul', 'nespresso', 'dolce gusto', 'tassimo', 'κοκκοι', 'beans', 'lavazza', 'illy', 'segafredo', 'kimbo', 'ristretto', 'lungo'] },
        { id: 'greek', label: 'Ελληνικός', terms: ['ελληνικ', 'greek', 'λουμιδ', 'bravo', 'παπαγαλ', 'μπραβο'] },
        { id: 'filter', label: 'Φίλτρου', terms: ['φιλτρ', 'filter', 'γαλλικ', 'jacobs', 'αλεσμεν'] },
        { id: 'instant', label: 'Στιγμιαίος', terms: [] },
      ] },
      { id: 'tea', label: 'Τσάι, κακάο & αφεψήματα', terms: ['=τσαι', '=tea', 'αφεψημ', 'χαμομηλ', 'ροφημα κακαο', 'κακαο σε σκον', 'κακαο ροφ', 'cocoa', 'ροφημα σοκολατ', 'σοκολατα ροφ', 'φασκομηλ', 'τιλιο', 'λουιζα', 'λεμονοχορτ', 'rooibos', 'σαλεπι', 'lipton', 'twinings', 'caotonic', 'ροφημα'] },
      { id: 'energy', label: 'Ενεργειακά & ισοτονικά', terms: ['red bull', 'monster', 'ενεργειακ', 'ισοτονικ', 'powerade', 'gatorade', 'ηλεκτρολυτ', 'energy', 'isotonic', 'hell '] },
      { id: 'juice', label: 'Χυμοί', terms: ['χυμο', 'φρουτοποτ', 'φρουτοχυμ', 'juice', 'νεκταρ', 'smoothie', 'σμουθι', 'αμιτα', 'amita', 'λακωνια', 'florida', 'ζωγας', 'happy day', 'frulite', 'φρουλαιτ'] },
      { id: 'beer', label: 'Μπύρα', terms: ['μπυρ', 'μπιρα', 'μπιρεσ', 'beer', 'alfa', 'mythos', 'μυθος', 'heineken', 'amstel', '=fix', '=φιξ', 'corona', 'kaiser', 'stella', 'peroni', 'βεργινα', 'vergina', 'nissos', 'σκα ', 'lager', 'pils', 'weiss', 'guinness', 'carlsberg', 'kozel', 'erdinger', 'radler', 'μαμος', 'zeos'] },
      { id: 'wine', label: 'Κρασί', terms: ['κρασ', '=κτημα', 'οινοποι', 'ερυθρο', 'ξηρο', 'ημιξηρ', 'οινο', 'οινοσ', 'wine', 'ρετσιν', 'ροζε', 'rose', 'merlot', 'cabernet', 'sauvignon', 'chardonnay', 'αγιωργιτικ', 'ξινομαυρ', 'μοσχοφιλερ', 'ασυρτικ', 'σαμπαν', 'prosecco', 'αφρωδ', 'λευκος', 'ερυθρος', 'κοκκινος', 'κουρτακη', 'μαλαματιν', 'τσανταλ', 'μπουταρ', 'sangria', 'lambrusco', 'imiglykos', 'ημιγλυκ'] },
      { id: 'spirits', label: 'Ποτά & λικέρ', terms: [
        'ουζο', 'ouzo', 'τσιπουρ', 'tsipouro', 'βοτκα', 'vodka', 'ουισκ', 'whisk', '=gin', 'τζιν', 'ρουμι', '=rum',
        'λικερ', 'liqueur', 'κονιακ', 'μεταξα', 'metaxa', 'aperol', 'campari', 'martini', 'μηλιτ', 'cider', 'somersby',
        'τεκιλα', 'tequila', 'brandy', 'μπρεντυ', 'baileys', 'jagermeister', 'τσικουδ', 'ρακη', 'μαστιχα', 'κιτρο',
        'johnnie', 'jameson', 'absolut', 'smirnoff', 'bacardi', 'bombay', 'gordon', 'κοκτειλ', 'cocktail', 'spritz', 'πλωμαρ', 'βαρβαγιαν'] },
    ], fallback: 'soft',
  },
  {
    id: 'care', label: 'Προσωπική Φροντίδα', subs: [
      { id: 'condoms', label: 'Προφυλακτικά', terms: ['προφυλακτ', 'durex', 'condom', 'λιπαντικ', 'lubric'] },
      { id: 'oral', label: 'Στοματική υγιεινή', terms: ['οδοντ', 'toothpaste', 'colgate', 'στοματικ', 'mouthwash', 'listerine', 'sensodyne', '=aim', 'elmex', 'corega', 'oral', 'μεσοδοντ', 'signal', 'parodontax', 'meridol', 'απολυμαντικο στοματ'] },
      { id: 'hair', label: 'Μαλλιά', terms: ['μαλλ', 'hair', 'σαμπουαν', 'shampoo', 'conditioner', 'μαλακτικ', 'βαφη', 'βαφες', 'koleston', 'excellence', 'nutrisse', 'palette', 'λακ=', 'styling', 'κερι μαλλ', 'ζελε μαλλ', 'αφρος μαλλ', 'pantene', 'head & shoulders', 'head&shoulders', 'elvive', 'garnier fructis', 'syoss', 'schwarzkopf', 'wella', 'taft', 'gliss', 'herbal essences', 'dove care', 'alfaparf', 'kerastase', 'κερατιν', 'elnett', 'studio line', 'κλαμερ', 'ogx', 'λακα'], leaves: [
        { id: 'colour', label: 'Βαφές', terms: ['βαφη', 'βαφες', 'color', 'colour', 'koleston', 'excellence', 'nutrisse', 'palette', 'casting', 'βαμμ', 'απόχρωσ', 'αποχρωσ', 'olia', 'prodigy', 'syoss color', 'ριζες'] },
        { id: 'styling', label: 'Styling', terms: ['λακ=', 'λακα', 'ζελε', '=gel', 'wax', 'κερι', 'mousse', 'αφρος', 'spray', 'σπρει', 'styling', 'taft', 'paste', 'πηλος'] },
        { id: 'conditioner', label: 'Μαλακτική & μάσκες', terms: ['μαλακτικ', 'conditioner', 'μασκα', 'mask', 'κρεμα μαλλ', 'balm'] },
        { id: 'treatment', label: 'Θεραπείες', terms: ['αμπουλ', 'serum', 'ορος', '=λαδι', '=oil', 'θεραπει', 'λοσιον', 'tonic', 'αντιτριχοπτ', 'αμπουλες'] },
        { id: 'shampoo', label: 'Σαμπουάν', terms: [] },
      ] },
      { id: 'women', label: 'Γυναικεία φροντίδα & πρόσωπο', terms: [
        'σερβιετ', 'ταμπον', 'always', '=ob', 'carefree', 'μακιγιαζ', 'κρεμα προσωπ', 'προσωπ', 'face', 'ντεμακιγ', 'demaquill',
        'micellar', 'μικυλλ', 'μασκαρα', 'mascara', 'κραγιον', 'lipstick', 'βερνικ νυχ', 'ασετον', 'αποτριχ', 'veet', 'ευαισθ περιοχ',
        'intimate', 'σερβιετακ', 'make up', 'makeup', 'foundation', 'ματιων', 'χειλ', 'νυχ', 'αντιρυτιδ', 'anti age', 'anti-age', 'ματια', 'nivea q10', 'maybelline', 'concealer', 'liner', 'σκιων', '=lip', 'serum', '=ορο', 'micellair', 'patches', '=mask', 'μασκα προσ', 'everyday', 'libresse', '=σερβ', 'ακρατει', 'tena', 'l\'oreal paris', 'garnier', '=βαμβακι', 'ντεμακ', 'γυναικειο αρωμα', 'ανδρικο αρωμα', 'parfum', 'κολωνια', 'eau de'] },
      { id: 'body', label: 'Σώμα', terms: [
        'σωμα', 'body', 'αφρολουτρ', 'shower', 'αφρος μπαν', 'bath', 'αντηλιακ', 'spf', 'μαυρισμ', 'αποσμητ', 'deo', 'roll on',
        'antiperspir', 'αποσμ', 'σαπουν', 'soap', 'αντισηπτ', 'handwash', 'χεριων', 'γαλακτωμα', 'lotion', 'ενυδατ', 'βαζελιν', 'vaseline',
        'dettol', 'rexona', 'axe', 'palmolive', 'nivea', 'dove', 'fa ', 'lux', 'johnson', 'κρεμα', 'cream'], leaves: [
        { id: 'sun', label: 'Αντηλιακά', terms: ['αντηλιακ', 'spf', '=sun', 'sun ', 'μαυρισμ', 'after sun', 'tan', 'αυτομαυρ', 'solar'] },
        { id: 'deo', label: 'Αποσμητικά', terms: ['αποσμ', 'deo', 'roll on', 'roll-on', 'antiperspir', 'αντιιδρωτ', 'axe', 'rexona'] },
        { id: 'soap', label: 'Σαπούνια & αντισηπτικά', terms: ['σαπουν', 'soap', 'αντισηπτ', 'handwash', 'hand wash', 'απολυμαντικ', 'χεριων', 'καθαριστικο χεριων', 'dettol'] },
        { id: 'moist', label: 'Ενυδάτωση', terms: ['κρεμα σωματ', 'γαλακτωμα', 'lotion', 'body milk', 'λοσιον', 'ενυδατ', 'body butter', 'κρεμα', 'cream', 'λαδι σωματ', 'βαζελιν', 'vaseline'] },
        { id: 'wash', label: 'Αφρόλουτρα', terms: [] },
      ] },
      { id: 'shave', label: 'Ξύρισμα & ανδρική φροντίδα', terms: ['ξυρ', 'gillette', 'razor', 'after shave', 'aftershave', 'shave', 'bic', 'wilkinson', 'ανδρ', '=men', 'for men', 'γενει'] },
      { id: OTHER, label: 'Άλλα', terms: [] },
    ], fallback: OTHER,
  },
  {
    id: 'home', label: 'Καθαριότητα & Σπίτι', subs: [
      { id: 'insects', label: 'Εντομοκτόνα', terms: ['εντομ', 'κουνουπ', 'κατσαριδ', 'raid', 'μυρμηγκ', 'baygon', 'σκοροκτον', 'σκορ', 'aroxol', 'φιδακ', 'ταμπλετες κουνουπ', 'insect', 'μυγοκτον', 'ποντικ', 'autan', 'off!'] },
      { id: 'paper', label: 'Χαρτικά', terms: ['χαρτι', 'χαρτομαντ', 'χαρτοπετσετ', 'ρολο κουζ', 'χαρτι κουζ', 'χαρτι υγει', 'tissue', 'zewa', 'softex', 'kleenex', 'endless', 'χαρτοβαμβακ', 'υγρα μαντηλ', 'χαρτοπ'] },
      { id: 'kitchen', label: 'Κουζίνα & πιάτα', terms: ['πιατ', 'πλυντηριου πιατ', 'finish', 'fairy', 'σφουγγαρ', 'σκουριν', 'λιποκαθαρ', 'αλουμινοχαρτ', 'μεμβραν', 'σακουλεσ', 'σακουλα απορ', 'σακουλα αποθηκ', 'σακουλα φυλαξ', 'ψησιμ', 'φουρνου', 'λαδοχαρτ', 'κουζιν', 'πλυντηριο πιατ', 'αλατι πλυντ', 'λαμπρυντ', 'sun ', 'dishwash'], other: 'Άλλα για την κουζίνα', leaves: [
        { id: 'dishwasher', label: 'Πλυντήριο πιάτων', terms: ['πλυντηριο πιατ', 'πλυντηριου πιατ', 'πλυντυριου πιατ', 'ταμπλετ', 'caps', 'αλατι πλυντ', 'λαμπρυντ', 'dishwash', 'finish', 'somat', 'calgonit', 'all in 1', 'all in one', 'καψουλ'] },
        { id: 'sponges', label: 'Σφουγγάρια & βούρτσες', terms: ['σφουγγαρ', 'σκουριν', 'συρμα', 'wettex', 'spontex', 'σπογγοπετσ', 'βουρτσ', '=λολα'] },
        { id: 'dishes', label: 'Υγρό πιάτων', terms: ['υγρο πιατ', 'υγρο για πιατ', 'απορρυπαντικο πιατ', 'απορρυπαντικο για πιατ', 'απορρυπαντικο χεριου', 'πλυσιμο πιατ', 'πιατων', 'fairy', 'dreft', '=sun '] },
        { id: 'wrap', label: 'Αλουμινόχαρτο & σακούλες', terms: ['αλουμινοχαρτ', 'αλουμινιο', 'μεμβραν', 'λαδοχαρτ', 'σακουλεσ', 'σακουλα απορ', 'σακουλα αποθηκ', 'σακουλα φυλαξ', 'ψησιμ', 'ταψακ', 'ταψι', '=zip', 'σελοφαν'] },
      ] },
      { id: 'laundry', label: 'Ρούχα', terms: ['απορρυπ', 'απορυπ', 'ρουχ', 'πλυντηριο ρουχ', 'μαλακτικ', 'ariel', 'skip', 'persil', 'dixan', 'soupline', 'vanish', 'λεκε', 'σιδερ', 'ενισχυτ', 'λευκαντ', 'omino bianco', 'tide', 'lenor', 'comfort', 'klinex ρουχ', 'calgon', 'ασπρα ρουχ', 'πλυσιμ'], other: 'Άλλα για τα ρούχα', leaves: [
        // First match wins: a softener or a stain remover in powder is not «Σκόνη ρούχων».
        { id: 'machine', label: 'Για το πλυντήριο', terms: ['calgon', 'αποσκληρυντ', 'καθαριστικο πλυντηρ', 'καθαριστικο για πλυντηρ', 'καθαρισμου πλυντηρ', 'αλατων πλυντηρ'] },
        { id: 'softener', label: 'Μαλακτικό ρούχων', terms: ['μαλακτικ', 'soupline', 'lenor', 'comfort', 'softener', 'αρωματικο ρουχ', 'αρωμα ρουχ'] },
        { id: 'stains', label: 'Λεκέδες & λεύκανση', terms: ['vanish', 'λεκε', 'λευκαντ', 'λευκανσ', 'ενισχυτ', '=oxi', 'ξεβαφ', 'χρωμοπαγιδ', 'colour catcher', 'color catcher'] },
        { id: 'capsules', label: 'Κάψουλες ρούχων', terms: ['καψουλ', 'kαψουλ', 'caps', 'pods', 'ταμπλετ', '=tabs'] },
        { id: 'powder', label: 'Σκόνη ρούχων', terms: ['σκονη', 'powder'] },
        { id: 'liquid', label: 'Υγρό ρούχων', terms: ['υγρο', 'yγρο', 'liquid', '=gel', 'τζελ'] },
      ] },
      { id: 'bath', label: 'Μπάνιο', terms: ['μπανι', '=wc', 'τουαλετ', 'λεκαν', 'αλατων', 'αποφρακτ', 'μουχλ', 'harpic', 'domestos', 'duck', 'καζανακ'] },
      { id: 'clean', label: 'Γενικό καθάρισμα & αρώματα', terms: [
        'καθαριστ', 'καθαρισμ', 'πατωματ', 'τζαμ', 'χλωρ', 'απολυμαντ', 'αρωματικ', 'air wick', 'airwick', 'glade', 'ambi pur',
        'γυαλιστ', '=πανακ', '=πανι', 'σφουγγαριστρ', 'σφουγγαρ', 'γαντια', 'σακουλεσ σκουπ', 'σκουπιδ', 'κρεμα καθαρ', 'cif',
        'ajax', 'klinex', 'dettol', 'swiffer', 'wettex', 'vileda', 'σπογγοπετσ', 'αφυγραντ', 'υγρασι', 'ρεσω', 'αρωματικο κερι',
        'οινοπνευμ', 'αμμωνι', 'σαπουνι πρασ', 'πρασινο σαπουν', 'ξυδι λευκ'] },
    ], fallback: 'clean',
  },
  {
    id: 'baby', label: 'Βρεφικά', exclude: ['ακρατει', 'tena', 'ενηλικ', 'σκυλ', 'γατ'], subs: [
      { id: 'wipes', label: 'Μωρομάντηλα', terms: ['μωρομαντ', 'wipes', 'υγρα μαντηλ', 'μαντηλακ'] },
      { id: 'nappies', label: 'Πάνες', terms: ['=πανα', '=πανες', 'pampers', 'babylino', 'huggies', 'pants', 'βρακακ', 'nappies', 'diaper'] },
      { id: 'food', label: 'Βρεφικές τροφές', terms: [
        'βρεφικ', 'νηπιακ', 'γαλα 1', 'γαλα 2', 'γαλα 3', 'φρουτοκρεμ', 'παιδικη τροφ', 'babyfood', 'baby food', '=nan', 'almiron',
        'frezylac', 'humana', 'bledina', 'hipp', 'nutricia', 'aptamil', 'novalac', 'similac', 'optipro', 'κρεμα για μωρ', 'για βρεφ'] },
      { id: 'care', label: 'Βρεφική φροντίδα', terms: [
        'βρεφ', 'baby', 'μωρου', 'chicco', 'πιπιλ', 'μπιμπερο', 'κρεμα αλλαγ', 'συγκαμα', 'sudocrem', 'mustela', 'bebe'] },
    ], fallback: 'care',
  },
  {
    id: 'pets', label: 'Κατοικίδια', subs: [
      { id: 'cat', label: 'Γάτα', terms: ['γατ', '=cat', 'whiskas', 'felix', 'friskies', 'gourmet', 'sheba', 'αμμος', 'kitten', 'catsan', 'perfect fit cat'] },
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
    'σοκολατα ροφ', 'φασκομηλ', 'τιλιο', '=χυμο', 'juice', 'νεκταρ', 'smoothie'] },
  // Pasta, rice and pulses have their own group.
  { depts: ['Είδη Παντοπωλείου'], to: 'pasta', terms: [
    'ζυμαρικ', 'μακαρον', 'σπαγγετ', 'spaghetti', 'πεννε', 'πενε', 'penne', 'κριθαρακ', 'χυλοπιτ', 'τορτελιν', 'ταλιατελ',
    'tagliatel', 'φιδε', 'λιγκουιν', 'linguin', 'φουσιλ', 'fusill', 'κοφτο', 'βιδε', 'νιοκ', 'gnocchi', 'λαζαν', 'lasagn',
    'noodle', 'νουντλ', 'τραχαν', 'κους κους', 'couscous', 'πλιγουρ', 'κινοα', 'quinoa', 'farfalle', 'rigatoni', 'ριγκατον',
    'πάστα', 'pasta', 'βερμισελ', 'ορζο', 'orzo',
    '=ρυζι', '=ρυζ', 'rice', 'basmati', 'καρολιν', 'νυχακ', 'γλασε', 'αρμπορ', 'parboiled',
    '=φακε', '=φακη', 'φασολ', 'ρεβυθ', 'φαβα', 'γιγαντ', 'λουβι', 'οσπρ', 'κουκι', 'μαυρομματ'] },
  { depts: ['Είδη Παντοπωλείου'], to: 'canned', terms: ['πουρε', 'puree', 'κονσερβ', 'ντολμαδ', 'γιαπρακ', 'ετοιμο φαγ', 'ετοιμο γευμ'] },
  { depts: ['Είδη Παντοπωλείου', 'Σνακ & Γλυκά'], to: 'bakery', terms: [
    'μαρμελαδ', '=μελι=', '=μελι ', 'honey', 'πραλιν', 'nutella', 'merenda', 'φυστικοβουτ', 'ταχιν', 'πετιμεζ', 'κομποστ',
    'δημητριακ', 'corn flakes', 'μουσλι', 'granola', 'νιφαδ', 'βρωμ', 'κρουασαν', 'croissant', 'κεικ', 'cake', 'τσουρεκ',
    'βουτημ', 'φρυγαν', 'παξιμαδ', 'μπαρα', 'μπαρες', '=bar', 'κεκακ', 'μαφιν', 'muffin', 'donut'] },
  { depts: ['Είδη Παντοπωλείου'], to: 'snacks', terms: ['ξηροι καρπ', 'φυστικ', 'αμυγδαλ', 'κασιου', 'καρυδ', 'τσιπς', 'chips', 'πατατακ', 'σοκολατ', 'μπισκοτ', 'καραμελ', 'χαλβα'] },
  // Tomato tins are cooking basics (PosoKanei: Προϊόντα τομάτας).
  { depts: ['Κονσέρβες'], to: 'cooking', terms: ['τοματ', 'πελτ', 'πασσατ', 'passata', 'σαλτσ', 'sauce'] },
];

function norm(s: string | null | undefined): string {
  return (s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/ς/g, 'σ');
}

const WORD = 'a-z0-9α-ω';
function compile(term: string): (text: string) => boolean {
  let t = norm(term);
  const start = t.startsWith('=');
  const end = t.endsWith('=') && t.length > 1;
  t = t.replace(/^=/, '').replace(/=$/, '');
  if (!start && !end && !/^[a-z0-9]+$/.test(t)) return (text) => text.includes(t);
  const esc = t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  // Latin words always start a word: 'bar' must not fire inside «μπάρμπεκιου».
  const re = new RegExp(`${start || /^[a-z0-9]/.test(t) ? `(^|[^${WORD}])` : ''}${esc}${end ? `([^${WORD}]|$)` : ''}`);
  return (text) => re.test(text);
}

type Compiled = { test: (text: string) => boolean };
const C = new Map<string, Compiled[]>();
function tests(key: string, terms: string[]): Compiled[] {
  let c = C.get(key);
  if (!c) { c = terms.map((t) => ({ test: compile(t) })); C.set(key, c); }
  return c;
}
const hits = (key: string, terms: string[], text: string) => tests(key, terms).some((t) => t.test(text));

const INGREDIENT_SPLIT = /\s+(?:με|γεμιστ\S*)\s+/;

// Store items that are not groceries (Lidl's weekly non-food, homeware).
// PosoKanei lists none of these; neither does this tree.
const NON_GROCERY = [
  'livarno', 'parkside', 'silvercrest', 'esmara', 'lupilu', 'crivit', 'pepperts', 'ernesto', 'auriol', 'melinera',
  'florabest', 'playtive', 'home comfort', 'artisti italiani', 'viomes', 'chef basics', 'casa basics', "baker's secret",
  'pierre cardin', 'migato', 'carioca', 'sensiplast', 'tronic', '=πετσετ', 'μαξιλαρ', 'παντοφλ', 'μπλουζ', 'καλσον',
  'καλτσ', 'δραπαν', 'κατσαβιδ', '=τηγανι', 'κατσαρολ', 'βαλιτσ', 'σκοινι', 'παιχνιδ', 'κηρομπογ', '=λαμπα', 'λαμπακ',
  'μπαταρι', 'αλκαλικ', 'φορμα ψησ', 'σουρωτηρ', 'λεμονοστιφτ', 'γλαστρ', '=σκουπα', '=κουβα', 'ποτηρ', 'δοχει', 'πιαστρ',
  'ffp2', 'ομπρελ', 'φωτιστ', '=led', 'θερμομετρ', 'πιεσομετρ', 'ζουλιχτ', 'ξυλιν', 'διακοσμ', 'σεντον', 'κουβερτα',
  'παπλωμ', 'μαξιλαροθ', 'μπρελοκ', 'τσαντα', 'κουπα', 'πιατελ', 'μαχαιρ', 'πιρουν', 'κουταλ', 'βουρτσα μαλλ', 'καθρεφτ',
  'ρολοι', 'ηλεκτρικ', 'συσκευη', 'καλωδ', 'φορτιστ', 'ακουστικ', 'βιβλι', 'τετραδ', 'στυλο', 'μαρκαδορ', 'ψαλιδ',
  'κοσμημ', 'γυαλια', 'φουστ', 'παντελον', 'πιζαμ', 'εσωρουχο γυν', 'σορτσ', '=μαγιο=', '=καπνοσ=', 'τσιγαρ', 'karelia', '=δεντρο', 'μπουφαν', 'παπουτσ', 'σαγιοναρ', 'θυμιαμ', 'λουμιν', 'καρβουν', 'camping', 'γκαζ', 'τραπεζομαντ', 'τραπ/λο', 'σανσεβιερ', 'non-woven',
];
const NON_GROCERY_KEY = 'non-grocery';

// Groups tried, in this order, when a product's own department finds no
// words: the specific ones first, fresh last (its words are the most common).
const GLOBAL_ORDER = ['baby', 'pets', 'care', 'home', 'drinks', 'frozen', 'canned', 'snacks', 'bakery', 'pasta', 'cooking', 'cheese', 'dairy', 'meat', 'fresh'];
const ML = /\d\s*(ml|lt|l|λιτ)\b/;

function pickIn<T extends { id: string; terms: string[] }>(key: string, list: T[], text: string): T | null {
  for (const x of list) if (x.terms.length > 0 && hits(`${key}/${x.id}`, x.terms, text)) return x;
  return null;
}

const GROUP_BY_ID = new Map(BROWSE_TREE.map((g) => [g.id, g]));

function excluded(g: BrowseGroup, full: string): boolean {
  if (g.exclude && hits(`${g.id}!`, g.exclude, full)) return true;
  return g.id === 'fresh' && ML.test(full);
}

function place(g: BrowseGroup, sub: BrowseSub, head: string, full: string): BrowsePlace {
  let leaf: BrowseLeaf | null = null;
  if (sub.leaves) {
    leaf = pickIn(`${g.id}/${sub.id}`, sub.leaves, head) ?? pickIn(`${g.id}/${sub.id}`, sub.leaves, full);
    if (!leaf) { const last = sub.leaves[sub.leaves.length - 1]; if (last.terms.length === 0) leaf = last; }
  }
  return { cat: g.id, sub: sub.id, leaf: leaf?.id ?? null };
}

/** Where a product sits in the browse tree; null = not placed. */
export function browsePlace(name: string | null | undefined, dept: string | null | undefined): BrowsePlace | null {
  if (!name) return null;
  // Store brands that read as product words: «Γαλαξίας» is not «γάλα»,
  // «Μικρές Φάρμες του Βουνού» not «τσάι του βουνού».
  const full = ` ${norm(name).replace(/γαλαξια[σ]?|μικρεσ φαρμεσ του βουνου/g, ' ')} `;
  if (hits(NON_GROCERY_KEY, NON_GROCERY, full)) return null;
  const head = `${full.split(INGREDIENT_SPLIT)[0]} `;

  // 1. The department's own group (or the group a split sends it to).
  let own: BrowseGroup | undefined;
  if (dept && DEPT_GROUP[dept]) {
    let id = DEPT_GROUP[dept];
    for (const [i, s] of SPLITS.entries()) {
      if (s.depts.includes(dept) && hits(`split${i}`, s.terms, head)) { id = s.to; break; }
    }
    own = GROUP_BY_ID.get(id);
  }
  // 2. The words before «με» decide first, own group then every group; then
  //    the whole name the same way.
  for (const text of head === full ? [full] : [head, full]) {
    // Fruit and vegetables only by the product's own words, never by its
    // filling («Strudel με γέμιση μήλο» is not fruit).
    const skip = (g: BrowseGroup) => excluded(g, full) || (g.id === 'fresh' && text !== head);
    if (own && !skip(own)) {
      const sub = pickIn(own.id, own.subs, text);
      if (sub) return place(own, sub, head, full);
    }
    for (const id of GLOBAL_ORDER) {
      const g = GROUP_BY_ID.get(id)!;
      if (g === own || skip(g)) continue;
      const sub = pickIn(g.id, g.subs, text);
      if (sub) return place(g, sub, head, full);
    }
  }
  // 3. The department's catch-all, where it has one.
  if (own?.fallback) {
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
