// Which shelf of «Όλα τα προϊόντα» a product stands on, by the stores' own
// aisles (owner 2026-12-22: «a cereal with apple in it showed in fruits»). A
// name can mislead: apple, honey and butter are flavours too, and a «Frozen»
// doll is no frozen food. The aisle cannot: every store keeps its cereal with
// the cereals.
//
// An aisle speaks through its own words (RULES: «Κατεψυγμένα» holds frozen
// food); one whose words say nothing speaks through what most of its products
// are (learnAisles). A product sold by several stores gets a vote from each,
// and its name chooses among the shelves the aisles allow.
//
// Pure: used by scripts/backfill-browse.mts every night.
import { BROWSE_TREE, browsePlace, isKnownKind, isNamedFrozen, isNonGrocery, norm, placeIn, type BrowsePlace } from './browse-tree.ts';

export type StoreAisle = { store: string; aisle: string };
// Shelves an aisle may hold, the likeliest first: category → its shelves (null = any).
export type AisleShelves = Map<string, string[] | null>;
const NONE = 'none';

// First match on «store|aisle» wins (no accents, small letters, «ς» as «σ»).
// «[^>]*$»: only the aisle's own words, not its department's («Πρωινό & Καφές >
// Γκρανόλα» is no coffee).
// Value: places the aisle may hold, the likeliest first — «cat», «cat/shelf» or
// «cat/shelf,shelf»; a product whose name fits none of them stands on the first.
// NONE: this tree has no shelf for it (toys, appliances, stationery).
// '': the aisle holds anything; it says nothing.
const RULES: [RegExp, string][] = [
  // Lidl's site (scripts/lib/lidl-aisle); heard softly, see SOFT_STORES.
  [/^lidl\|κατεψυγμενα[^>]* > κατεψυγμενα ψαρια/, 'frozen/fish'],
  [/^lidl\|κατεψυγμενα[^>]* > κατεψυγμενα κρεατα/, 'frozen/meat'],
  [/^lidl\|κατεψυγμενα[^>]* > κατεψυγμενα φρουτα/, 'frozen/veg'],
  [/^lidl\|κατεψυγμενα[^>]* > παγωτο/, 'frozen/icecream'],
  [/^lidl\|κατεψυγμενα/, 'frozen'],
  [/^lidl\|κρεασ & πουλερικα > πουλερικα/, 'meat/poultry cheese/deli canned/meals'],
  [/^lidl\|κρεασ & πουλερικα > λουκανικα/, 'cheese/deli meat/meat'],
  [/^lidl\|κρεασ/, 'meat/meat cheese/deli'],
  [/^lidl\|ψαρια/, 'meat/fish'],
  [/^lidl\|γλυκα & σνακ > προιοντα σοκολατασ/, 'snacks/chocolate,wafers,biscuits bakery/pastry'],
  [/^lidl\|γλυκα & σνακ > μπισκοτα/, 'snacks/biscuits,wafers,chocolate,candy bakery/pastry'],
  [/^lidl\|γλυκα & σνακ > αλμυρα/, 'snacks/salty,crackers,nuts'],
  [/^lidl\|γλυκα & σνακ > αποξηρ/, 'snacks/nuts,salty'],
  [/^lidl\|γλυκα & σνακ/, 'snacks/candy'],
  [/^lidl\|τυρια[^>]* > τυρι/, 'cheese'],
  [/^lidl\|τυρια[^>]* > επιδορπια/, 'dairy/desserts bakery/pastry'],
  [/^lidl\|τυρια[^>]* > γιαουρτι/, 'dairy/yogurt,desserts cheese/dips'],
  [/^lidl\|τυρια[^>]* > γαλα/, 'dairy/milk,cream'],
  [/^lidl\|τυρια[^>]* > βουτυρο/, 'dairy/butter'],
  [/^lidl\|τυρια[^>]* > αυγα/, 'dairy/eggs'],
  [/^lidl\|κρασι[^>]* > μπυρα/, 'drinks/beer'],
  [/^lidl\|κρασι[^>]* > οινοπνευματωδη/, 'drinks/spirits'],
  [/^lidl\|κρασι[^>]*/, 'drinks/wine'],
  [/^lidl\|ποτα > χυμοι/, 'drinks/juice,soft'],
  [/^lidl\|ποτα > νερο/, 'drinks/water,soft'],
  [/^lidl\|ποτα/, 'drinks/soft,juice,energy,tea'],
  [/^lidl\|καφεσ/, 'drinks/coffee,tea'],
  [/^lidl\|φρουτα & λαχανικα > φρουτα/, 'fresh/fruit'],
  [/^lidl\|φρουτα & λαχανικα/, 'fresh/veg,salads'],
  [/^lidl\|ετοιμα γευματα > σαλατεσ/, 'cheese/dips fresh/salads cooking/olives'],
  [/^lidl\|ετοιμα γευματα > φρεσκα ζυμαρικα/, 'pasta/pasta bakery/pies'],
  [/^lidl\|ετοιμα γευματα/, 'canned/meals bakery/pies'],
  [/^lidl\|αρτοποιειο > αλμυρα/, 'bakery/pies'],
  [/^lidl\|αρτοποιειο > γλυκα/, 'bakery/pastry'],
  [/^lidl\|αρτοποιειο > τοστ/, 'bakery snacks/crackers'],
  [/^lidl\|αρτοποιειο/, 'bakery/bread'],
  [/^lidl\|αποθεματα τροφιμων > συστατικα/, 'cooking/baking,flour,sugar'],
  [/^lidl\|αποθεματα τροφιμων > ρυζι/, 'pasta'],
  [/^lidl\|αποθεματα τροφιμων > κονσερβεσ φρ/, 'canned/veg cooking/sauces'],
  [/^lidl\|αποθεματα τροφιμων > τουρσι/, 'cooking/olives'],
  [/^lidl\|αποθεματα τροφιμων > σουπεσ/, 'cooking/stock,sauces canned/meals'],
  [/^lidl\|αποθεματα τροφιμων/, 'canned'],
  [/^lidl\|λαδια[^>]* > λαδια/, 'cooking/oil dairy/butter'],
  [/^lidl\|λαδια[^>]* > βοτανα/, 'cooking/spices,baking'],
  [/^lidl\|λαδια/, 'cooking/sauces,oil,spices'],
  [/^lidl\|μουσλι[^>]* > μουσλι/, 'bakery/cereal,bars'],
  [/^lidl\|μουσλι/, 'bakery/spreads'],
  [/^lidl\|προυπολογισμοσ > χαρτι/, 'home/paper baby/wipes'],
  [/^lidl\|προυπολογισμοσ > απορρυπ/, 'home/laundry'],
  [/^lidl\|προυπολογισμοσ > καθαρισ/, 'home/clean,kitchen,bath'],
  [/^lidl\|(προυπολογισμοσ|κουζινα & νοικοκυριο > (πλυσιμο|οικιακοσ))/, 'home'],
  [/^lidl\|προιοντα φαρμακειου[^>]* > οδοντ/, 'care/oral'],
  [/^lidl\|προιοντα φαρμακειου[^>]* > περιποιηση μαλλ/, 'care/hair'],
  [/^lidl\|προιοντα φαρμακειου[^>]* > προιοντα υγιεινησ/, 'care/women baby'],
  [/^lidl\|προιοντα φαρμακειου/, 'care'],
  [/^lidl\|προιοντα για κατοικιδια/, 'pets'],
  [/^lidl\|/, NONE],

  [/^ab\|healthy corner|epaggelmatik|^mymarket\|((αρτοζαχ|τροφιμα|πρωινο|μπυρεσ)[^>]*) > \1$|(διεθνησ|απω ανατολ)[^>]*$|diethnh-kouzina|viologik|διαιτητικα προ|ειδικη διατρ/, ''],
  [/κατοικιδι|katoikid|pet-shop/, 'pets'],

  // Baby. Its laundry, insect and tooth shelves are everyone's.
  [/(βρεφ|μωρο|παιδια).*(απορρυπ|μαλακτ)/, 'home/laundry'],
  [/(βρεφ|μωρο|παιδια).*(αντικουνουπ|εντομο)/, 'home/insects care'],
  [/βρεφ.*οδοντ/, 'care/oral'],
  [/βρεφ.*παραφαρμ/, 'care/other,body baby/care'],
  [/(βρεφ|μωρο|vrefi).*(μπατονετ|σφουγγαρ|καλλωπισμ|μπιμπερο|πιπιλ)/, 'baby/care'],
  [/(βρεφ|μωρο|vrefi).*(σαμπουαν|αφρολουτρ|σωματοσ|μαλλι|μπανιου|υγειηνη|kallunt|kallynt)/, 'baby/care,wipes'],
  [/panes-moromantila/, 'baby/nappies,wipes'],
  [/μωρομαντ|moromant|μωρο σασ > (babycare|pampers|septona)$/, 'baby/wipes'],
  [/μωρο σασ > (active baby|calm|pants|premium|safe nights|sensitive)|(παιδικεσ|μωρου.*) πανεσ|πανεσ (μωρου|βρακακι)|panes-vrefik/, 'baby/nappies'],
  [/γιαουρτ.*παιδικ|giaourt.*paidik|giaoyrt.*paidik/, 'dairy/yogurt,desserts'],
  [/(βρεφ|μωρο|vrefi).*(γαλα|τροφ|κρεμ|γευμα|σνακ|diatrof|trofes|krem|gala|snak|geum)|γαλα > βρεφικ|παιδικη διατροφη/, 'baby/food'],
  [/βρεφ|μωρο|vrefi/, 'baby care/oral'],

  // Not food and not care: no shelf here.
  [/βαλιτσ|παντοφλ|καλσον|σακιδια|sxolika|aksesouar-(gunaikeia|ompreles)|khpou|ποτιστηρ|πιστολακια|φραπεδιερ|πολυπριζ|θερμαντικα|ηχεια|φορητα ψυγεια|τσαντεσ δωρων|κουπεσ & μπολ|> χαλια$|> πετσετεσ( >|$)|> μπαλονια/, NONE],
  [/παιχνιδ|ψυχαγωγ|ειδη σχεδιου|γραφικη υλη|στυλο|αρχειοθετ|γραφη ,|γραφειου|ζωγραφικη|τετραδια|χειροτεχν|χριστουγενν|chartopol|vivliopol/, NONE],
  [/ηλεκτρικεσ συσκευ|ηλεκτρολογ|μπαταρι|μικροσυσκευεσ$|mikrosuskeu|hlektri|hlektrolog|mpatari|τοστιερ|καφετιερ|σιδερα ατμου|χαρτοταιν|κολλητικεσ ταιν|autokollhtes/, NONE],
  [/ειδη αυτοκιν|αξεσουαρ αυτοκιν/, 'home/clean'],
  [/σερβιρισμ|servirism|μαγειρικα σκευη|σκευη μαγειρ|skeuh-kouzinas|εργαλεια κουζ|aksesouar-kouzinas|κιγκαλερ|δοχεια φαγητου|φαγητοδοχ|καλαθακια, παγ|αποθηκευτικου χωρου|textile|λευκα ειδη|κηπου|κηπουρ|khpos|isotherm|aksesouar-andrika|ενδυση|καλτσ/, NONE],
  [/bbq, |barbeque|μπαρμπεκ|υγραερι|ugraeri|καμινετ|καρβουν|kausim|αναπτηρ/, NONE],

  [/εντομ|entomo|σκορο|skoro|pontiko|αντικουνουπ/, 'home/insects,clean'],

  // Care, before the house: «Καθαρισμός Προσώπου» is no house cleaning. Paper
  // napkins first: «χαρτοπετσέτες-σερβιέτες».
  [/servietes > chartika|χαρτοπετσ|xartopets/, 'home/paper'],
  [/αντιβακτηρ|αντισηπτικ|πρωτεσ βοηθ|παραφαρμ|farmak|parafarm|φροντιδα υγειασ$/, 'care/body,other,women,condoms'],
  [/επιδεσμ|επιθεματ/, 'care/other'],
  [/σφουγγαρια σωματ|σωμα > .*σφουγγαρ|αξεσουαρ μπανιου > σφ|προσωπικη φροντιδα > σφουγγαρ|eidh-mpaniou/, 'care/body'],
  [/συμπληρωμ|βιταμιν/, 'care/other drinks/energy'],
  [/ασετον|aseton|μασκεσ προστ/, 'care/women'],
  [/ξυρισμα, αποτριχωση > (αποτρ|ταιν)|αποτριχωτ|apotrix/, 'care/women'],
  [/ξυρισμ|ksurism|xyrism|after|ξυραφ|ξυριστ|αφροι, gel$|φροντιδα > ανταλλακτικα$/, 'care/shave,women'],
  [/ανδρεσ > .*προσωπ|ανδρεσ$|ανδρεσ > .*αντιγηρ/, 'care/shave,women,body'],
  [/προφυλακτ|profulak|σεξουαλ/, 'care/condoms'],
  [/οδοντ(?!ογλυφ)|odont(?!oglu)|στοματ|stomati/, 'care/oral'],
  [/μαλλιων|μαλλια|mallion|σαμπουαν|shampoo|βαφεσ|κοκκαλακ/, 'care/hair'],
  [/αντηλιακ|antiliak/, 'care/body,women'],
  [/φροντιδασ σωματ/, 'care/body,women,shave'],
  [/προσωπου|prosopou|prosopoy|προσωπο|μακιγιαζ|makigiaz|ντεμακ|ntemak|νυχι|nuxi|σερβιετ|serviet|ταμπον|tampon|ακρατει|akrateia|πανεσ ενηλικ|enilikon|enhlikon|ευαισθητησ περ|euaisthht|γυναικειασ? προσ/, 'care/women,other,hair,shave'],
  [/προσωπικ|prosopik|kallynt|ygeia/, 'care'],

  // The house.
  [/χαρτι(α)? (κουζ|υγ)|χαρτομαντ|xartika-|χαρτικα > (κουζινασ|υγειασ)$|χρησησ > χαρτικα$/, 'home/paper'],
  [/παπουτσ|υποδηματ|upodhmat/, 'home/clean'],
  [/ρουχων - απορρυπαντικα πιατων/, 'home/laundry,kitchen,clean'],
  [/(sakkoules|σακουλεσ).*(rouxon|xalion|ρουχων|φυλαξ)|φυλαξη ρουχων|fylaxi|σιδερ|sider|απλω|aplom|κρεμαστρ|kremastr/, 'home/laundry,insects,clean'],
  [/σακουλ|sak[ko]*[uy]l|μεμβραν|memvran|αλουμινοχαρτ|ψησιματοσ|psisimatos|ladokol|αναλωσιμα|καλαμακια|kalamakia|οδοντογλυφ|glufides|μιασ χρησησ > |ειδη μιασ χρ|mias-xrhs|servitsia|eidi-parti|ειδη παρτ/, 'home/kitchen,paper'],
  [/σφουγγαρ[ιζ]*στ|σκουπεσ|sfouggaristr|skoupes|(^|[ >,|])πανακια|kseskon|ξεσκον|γαντια|gantia|αποχνουδ|parketez/, 'home/clean'],
  [/(sfouggaria|surma)-ka?[ot]|σφουγγαρακια|πιατ|piaton/, 'home/kitchen'],
  [/αρωματικα χωρου|αποσμητικα χωρου|αρωματικα ρουχ|aposmhtika-xor|aromatika-horou|κερι(α|ων)|υγρασιασ|ugrasias/, 'home/clean,laundry'],
  [/για το μπανιο|wc|αποφρακτ|αλατων|mpaniou|σπιτι > μπανιο|αξεσουαρ μπανιου$|καλλυμα λεκανησ|καλαθια μπανιου|lekanes/, 'home/bath,clean'],
  [/ρουχων|ro[uy][xc]h?on|μαλακτικα$|αποσκληρ|ενισχυτ|(υγρο|σκονη|συμπυκνωμενα|στο χερι|καψουλεσ, ταμπλετεσ)$(?<=φροντιδα.*)/, 'home/laundry'],
  [/χλωριν/, 'home/clean,bath'],
  [/απορρυπ|καθαρι[οσ]|kathari|aporryp|οικιακη φροντιδα|οικιακησ χρ|οικιακησ$|eidi-oikiakis|κουζινα, μικρ|spiti/, 'home'],

  // Frozen, then what is fresh.
  [/κωνοι παγωτ/, 'bakery/pastry snacks/biscuits,wafers cooking/baking'],
  [/για παγωτο|xonakia/, 'cooking/baking'],
  // Its chilled cheeses, filed under the freezer.
  [/^galaxias\|κατεψυγμενα > τυρια/, 'cheese'],
  // Tea in a bottle is a soft drink, tea in bags is not: 28 bottles stood with the bags.
  [/παγωμενο τσαι|κρυο τσαι|\|ice tea$|-md-ice-tea$/, 'drinks/soft'],
  [/pota-ice-tea-ice-coffee$/, 'drinks/soft,energy,coffee'],
  [/χυμοι, τσαι$|χυμοι φρουτων & τσαι$|chymoi-tsai-psygeioy$/, 'drinks/juice,soft'],
  // Frozen dishes: each by its own word, the rest with the meals.
  [/katepsygmena-geymata|κατεψυγμενα γευματα|κατεψυγμενα τροφιμα > ετοιμα φαγητα/, 'frozen/veg,fish,pies,potatoes,meat'],
  [/(παγωτ|pagot)[^>]*$|παγωτα >/, 'frozen/icecream'],
  [/καταψυ|κατεψυγμ|kat[ae]ps[uy]|kataryx/, 'frozen'],
  [/(μαναβ|λαχανικ).*(μυρωδικ|αρωματικα +φυτ)/, 'fresh/veg'],
  [/> φρουτα & λαχανικα$/, 'fresh snacks/nuts'],
  [/(μαναβ|φρουτα).*χυμοι/, 'drinks/juice'],
  [/(μαναβ|φρουτα).*σαλατεσ|salates-freskies|kommena-lahan/, 'fresh/salads,veg cheese/dips'],
  [/(μαναβ|froyta-lachanika|manabikh|φρουτα & λαχανικα).*(> .*(φρουτα|μηλα|αχλαδι|μπανανεσ|πορτοκαλι|φραουλ|ροδια|φρουτοσαλ)|> froyta|-frouta)/, 'fresh/fruit,salads snacks/nuts'],
  [/(μαναβ|froyta-lachanika|manabikh).*(> .*λαχανικα|> lachanika|-laxanika)/, 'fresh/veg,salads'],
  [/μαναβ|froyta-lachanika|manabikh|φρουτα & λαχανικα|οπωροπωλ/, 'fresh snacks/nuts cooking/olives'],
  // Cooked food, before the butcher: «Έτοιμα Γεύματα > με κρέας & πουλερικά» is a plate, not meat.
  [/etoima-geymata > (geymata-|paidika-|ladera|soupes)/, 'canned/meals cheese/dips fresh/salads'],
  [/(κρεοπωλ|κρεασ).*> .*(πουλερικ|κοτοπουλ)|kotopoula-nopa|poulerika-nopa/, 'meat/poultry'],
  [/> φρεσκο κρεασ & ψαρι$/, 'meat'],
  [/(κρεοπωλ|κρεασ).*> (.*ψαρι|.*θαλασσ|παστα)|fresko-psari|psugeiou-psaria/, 'meat/fish'],
  [/loukanika-xor|kreaton-poyl/, 'meat'],
  [/(κρεοπωλ|κρεασ).*> .*(μοσχαρ|χοιριν|βοει|αρνι|κιμα)|(vodina|xoirina)-kreata|arnia-erif/, 'meat/meat'],
  [/κρεοπωλ|kreopol|φρεσκο κρεασ|ψαρικα, κρεασ|κρεασ & ψαρ|fresko-kreas|kreas-poyl/, 'meat'],

  // Mixes for the oven, before what comes out of it.
  [/πουρεσ$|> πουρε/, 'canned/mash'],
  [/ετοιμα μειγματα|(?<!σαλτσεσ, )με?ιγμα(?!τα μπαχ)[^>]*$|migma-gia|meigmata|παντεσπ|διογκωτ|ζελατιν|zelatin|zax.*soda|μαγειρικη σοδα/, 'cooking/baking,flour,sugar snacks/chocolate,nuts'],
  // Bread: «Ψωμί για Τοστ, Σάντουιτς» is no ready sandwich.
  [/αρτοζαχ.* > (απλα|γεμιστα|πολυδημητριακα|digestive|σοκολατα)$/, 'snacks/biscuits,wafers,crackers'],
  [/ο φουρνοσ μασ$/, 'bakery/bread,pastry,pies canned/meals'],
  // Our department's name, from a leaflet (scripts/ab-leaflet): what has no word of its own is a cake.
  [/\|αρτοποιια$/, 'bakery/pastry,bread,pies,rusks'],
  [/ψωμ|psomi|τοστ(?!ιερ)|τορτιγ|tortig|αραβικ|araviki/, 'bakery/bread,pastry,pies,rusks snacks/crackers'],
  [/mprousket|μπρουσκετ/, 'snacks/salty,crackers bakery/rusks'],
  [/παξιμ|pa(ks|x)im|φρυγαν|fr[uy]gan|κρουτον|krouton/, 'bakery/rusks,pastry snacks/crackers,salty'],
  [/κριτσιν|kritsin|κρακερ|kraker/, 'snacks/crackers,salty bakery/rusks'],
  [/φυλλα|ζυμεσ$|fulla|nopes-magia/, 'bakery/pies cooking/baking'],
  [/(κρουασαν|kro[uy]asan|κεικ|keik|τσουρεκ|tso[uy]rek|muffins|pancakes|swiss-roll|αρτοζαχαροπλαστειου|παραδοσιακα +(γλυκα|επιδορπ))[^>]*$/, 'bakery/pastry,pies snacks/biscuits,candy'],
  [/προιοντα ζυμησ$/, 'bakery/pastry,pies'],
  [/αρτοζαχ.* > γλυκα$|βουτηματα$|vouthmat/, 'bakery/pastry snacks/biscuits,crackers bakery/rusks'],

  // Ready food.
  [/σαντουιτσ|santo[uy]its/, 'canned/meals'],
  [/salates-synod/, 'fresh/salads cheese/dips'],
  [/σαλατεσ[ ,&]+αλοιφ|salates-aloif/, 'cheese/dips'],
  [/(allantika|orektika)-delicat/, 'cheese/deli,dips,spread,white,yellow cooking canned meat snacks pasta'],
  [/ετοιμα φαγητα & ζωμοι/, 'canned/meals cooking pasta bakery/pies cheese/dips'],
  [/ετοιμ[αο] (φαγητ|γευμ)[^>]*$|etoima-(fa|ge)|etoima-freska|ετοιμα γευματα > γευμ/, 'canned/meals cheese/dips fresh/salads'],
  [/μανιταρια[,-]? .*λαχανικα$/, 'canned/veg,meals cooking/olives,sauces'],
  [/αλλαντικα σε κονσ|κρεατικα, λουκ/, 'canned/veg,meals'],
  [/(ψαρια|μαλακια|ψαριων).*κονσερβ|κονσερβεσ ψαρ|τονοσ|tonos|τροφιμα > ψαρια/, 'canned/fish'],
  [/πατε, chutney/, 'cooking/sauces cheese/deli canned/veg'],
  [/πουρε|poure/, 'cooking/stock,sauces,spices,flour canned/mash,meals'],
  [/ζωμοι >|(ζωμοι|κυβοι)[^>]*$|kuvoi-zomoi|> zomoi|soupes$/, 'cooking/stock,spices canned/meals'],
  [/noodles/, 'pasta/pasta canned/meals'],

  // Breakfast, before cheese and butter: «Βούτυρα Ξηρών Καρπών».
  [/φιλτρα καφ|filtra-kafe/, 'drinks/coffee'],
  [/φ[υι]στικοβουτ|fustikovout|βουτυρα ξηρων|πραλιν|fountoukokr|μαρμελαδ|marmelad|> (.* )?μελι(?![α-ω])|proino-melia|ταχιν|taxini|γλυκα κουταλ|αλειμματα[^>]*$/, 'bakery/spreads'],
  [/gl[uy]ka-kouta/, 'bakery/pastry,spreads snacks/candy'],
  [/^(?!.*μπαρ).*(ρυζογκοφρετ|r[uy]zogkofret)/, 'snacks/crackers,salty'],
  [/δημητριακα - ροφηματα/, 'bakery/cereal,bars drinks/tea,coffee dairy/milk'],
  [/(δημητριακ|dimitriak|dhmhtriak).*(μπαρ|mpar)|mpares-dimitr|πρωινο.*> μπαρεσ$/, 'bakery/bars,cereal snacks/crackers,nuts'],

  [/αλλαντικα & deli > τυρια, αλλ/, 'cheese cooking/olives'],
  [/τυρια, αλλαντικα > αλλαντικα/, 'cheese/deli,dips,spread'],
  [/τυρια, αλλαντικα > τυρια > λευκ/, 'cheese/white,spread,yellow'],
  [/τυρια|τυροκομ|τυρι |αλλαντικ|tyrokom|turokom|tyria-|allantik/, 'cheese'],

  // The fridge.
  [/κακαο|kakao|ροφημ[^>]*σοκολατ|sokolat[^>]*rofhm/, 'drinks/tea dairy/milk'],
  [/κρεμεσ γαλακτ[^>]*$|kremes-galaktos-(santigi|kremes)|σαντιγ[^>]*$/, 'dairy/cream,desserts'],
  [/φυτικεσ κρεμ/, 'dairy/desserts,cream,yogurt'],
  [/ρυζογαλ|ryzogala|επιδορπια > (ετοιμο|γλυκα|κρεμεσ)|επιδορπια$|ειδη ψυγειου > (ζελε|κρεμεσ)$|kremes-glukism/, 'dairy/desserts,yogurt,milk bakery/pastry'],
  [/γιαουρτ|giaourt|giaoyrt/, 'dairy/yogurt,desserts,milk'],
  [/σοκολατουχ|sokolatoux|γαλα (εβαπ|ζαχαρ)|gala-(evapore|makras|se-|zaxar)|εβαπορε/, 'dairy/milk'],
  [/αυγα$|auga-auga|> ayga$/, 'dairy/eggs'],
  [/βουτυρα[^>]*$|μαργαριν[^>]*$|voutyra-marg|> (voytyra|margarines)$/, 'dairy/butter'],

  [/δημητριακ|dhmhtriak|dimitriaka/, 'bakery/cereal,bars'],
  [/χυλοπιτ|xulopit|τραχαν|traxan/, 'pasta/pasta'],

  // The larder.
  [/κομποστεσ? φρ|κομποστ(α|εσ)$|suskeuasmena-kompost/, 'canned/veg'],
  [/ζελε(?!δ)|(ειδη|υλικα|κρεμα|κρεμεσ|βασεισ) ζαχαροπλαστ|zaxaroplastikhs|zaxaroplastikis|zax-kis|zaharoplast/, 'cooking/baking,flour,sugar snacks/chocolate'],
  [/αλευρι|aleuria/, 'cooking/flour,baking'],
  [/λιαστεσ/, 'cooking/olives,sauces'],
  [/τοματοπολτ|κονσερβεσ λαχ/, 'cooking/sauces canned/veg'],
  [/ελιεσ|elies|πιπεριεσ τουρσ|loipa-toursia/, 'cooking/olives'],
  [/σαλτσ|ketsap|κετσαπ|ντοματ|ntomat|τοματ|dressing|μαγιονεζ|μουσταρδ|moustard|magionez/, 'cooking/sauces,oil'],
  [/> ξυδι|ξιδι|χυμ.*λεμονι|ksudia/, 'cooking/oil'],
  [/μπαχαρικ|mpaxarik/, 'cooking/spices,baking,oil,stock drinks/tea snacks/nuts'],

  // Sweets and snacks.
  [/> .*(ξηροι καρποι|ξηροι|καρποι)|karpoi-(?!snak > patat)|φυστικια|αποξηραμ/, 'snacks/nuts,salty'],
  [/ποπ κορν|pop-korn|garidakia|πατατακ|patatak|γαριδακ/, 'snacks/salty,crackers'],
  [/> [^>]*(καραμελ|τσιχλ|ζελεδακ|χαλβα|λουκουμι|παστελ|υποβρυχ)|vanilies|karamel|tsixl|tsichl|xalvas|loukoumi|loykoymi|pastel/, 'snacks/candy'],
  [/βουτηματ|κουλουρ/, 'bakery/pastry,rusks snacks/biscuits,crackers'],
  [/> [^>]*γκοφρετ|gkofretes$/, 'snacks/wafers,chocolate'],
  [/(σοκολατ|sokolat)[^>]*$/, 'snacks/chocolate,wafers,biscuits bakery/bars'],
  [/μπισκοτ|mpiskot/, 'snacks/biscuits,wafers,crackers'],

  // Drinks.
  [/^ab\|καβα/, 'drinks snacks/nuts,salty'],
  [/ποτα > (cognac|gin|liqueur|rum|sambuca|tequila|vodka|whisky|ουζο|τσιπουρο)/, 'drinks/spirits'],
  [/κρασι(α|ων)[^>]*$|κρασιων >|krasia-/, 'drinks/wine,spirits'],
  [/αλκοολουχα ποτα[^>]*$|oinopneumat/, 'drinks/spirits,wine,beer'],
  [/(κρυο|παγωμενο) τσαι/, 'drinks/soft,tea'],
  [/χυμοι.*τσαι|chymoi-tsai/, 'drinks/juice,tea'],
  [/αναψυκτικα, χυμοι$/, 'drinks'],
  [/(\||> )[^>]*χυμο[ισ][^>]*$|> χυμοι >|xumoi-md-xumoi/, 'drinks/juice'],
  [/αφεψημ[^>]*$|τσαι|afepshmata/, 'drinks/tea,coffee,soft'],
  [/καβα|kava|μπυρεσ|αναψυκτικ|anapsykt|kafedes|> καφ[^>]*$|> καφεσ >/, 'drinks'],
];

// A leaflet has no aisles: where its item stands is our own finding (scripts/lib/dm-shelves),
// saved as an aisle in our own words, «Τυριά & Αλλαντικά > Κίτρινα τυριά». Γαλαξίας has an
// aisle «Κατεψυγμένα > Πατάτες» too, and that one is its own. So a store that is more than
// its leaflet says which is meant: «Φυλλάδιο > Ποτά > Νερό» (Lidl has a «Ποτά > Νερό»).
const LEAFLET_ONLY = new Set(['discountmarkt']);
const LEAFLET = 'Φυλλάδιο > ';
const OUR_SHELVES = new Map<string, { cat: string; sub: string }>(BROWSE_TREE.flatMap((g) => g.subs.map((s) => [`${g.label} > ${s.label}`, { cat: g.id, sub: s.id }] as const)));
const NOWHERE = 'Χωρίς ράφι';
/** Our words for the shelf of a leaflet's item; null: a thing this tree has no shelf for. */
export function shelfAisle(shelf: { cat: string; sub: string } | null, store = 'discountmarkt'): string {
  const words = shelf ? [...OUR_SHELVES].find(([, s]) => s.cat === shelf.cat && s.sub === shelf.sub)?.[0] : NOWHERE;
  return words ? (LEAFLET_ONLY.has(store) ? '' : LEAFLET) + words : '';
}
/** … and back: the words alone, null for a store's own aisle. */
function ourWords({ store, aisle }: StoreAisle): string | null {
  const words = aisle.startsWith(LEAFLET) ? aisle.slice(LEAFLET.length) : LEAFLET_ONLY.has(store) ? aisle : null;
  return words !== null && (words === NOWHERE || OUR_SHELVES.has(words)) ? words : null;
}

const keyOf = (a: StoreAisle) => norm(`${a.store}|${a.aisle}`).replace(/\s+/g, ' ');
// «Σνακς > Σοκολάτες > Γκοφρέτες» → «Σνακς > Σοκολάτες».
const parentOf = (k: string) => (k.includes(' > ') ? k.slice(0, k.lastIndexOf(' > ')) : null);

function parse(v: string): AisleShelves {
  const out: AisleShelves = new Map();
  for (const p of v.split(' ')) {
    const [cat, subs] = p.split('/');
    // «bakery/pastry snacks/biscuits bakery/rusks»: a category named twice keeps both.
    out.set(cat, subs ? [...(out.get(cat) ?? []), ...subs.split(',')] : null);
  }
  return out;
}
const PARSED = RULES.map(([re, v]) => [re, v === '' || v === NONE ? v : parse(v)] as const);
const ruleCache = new Map<string, AisleShelves | typeof NONE | '' | null>();

/** What the aisle's own words say; null = no rule knows them. */
export function ruleOf(a: StoreAisle): AisleShelves | typeof NONE | '' | null {
  const k = keyOf(a);
  let r = ruleCache.get(k);
  if (r === undefined) ruleCache.set(k, r = PARSED.find(([re]) => re.test(k))?.[1] ?? null);
  return r;
}

// Learned aisles. One category with CLEAR of the products is the aisle's; else
// every one with PART of them may be.
const CLEAR = 0.75;
const PART = 0.15;
const CLEAR_SUB = 0.7;
const PART_SUB = 0.1;
// A broad aisle (a whole department, or a store that tells no more) may hold
// anything it has a little of; it only rules out strangers.
const PART_BROAD = 0.03;
const BROAD_STORES = new Set(['ab', 'bazaar']);
// A bare word without its department («Λευκά»: wines or cheeses) speaks only
// when nearly all of it is one thing.
const BARE_STORES = new Set(['kritikos']);
const CLEAR_BARE = 0.9;
// Fewer products say nothing about an aisle: its parent aisle speaks.
const MIN = 4;

// Lidl's site files by machine: mostly right, now and then a beer with the pork. It decides
// between categories, where the name has a word for a shelf it points at («Πίτσα» in the
// freezer) or none at all; inside one the name knows better.
const SOFT_STORES = new Set(['lidl']);

/** What each aisle no rule knows holds, from the places its products have. */
export function learnAisles(products: { place: BrowsePlace | null; aisles: StoreAisle[] }[]): Map<string, AisleShelves> {
  const seen = new Map<string, string[]>();
  const parents = new Set<string>();
  for (const { place, aisles } of products) {
    if (!place) continue;
    for (const a of aisles) {
      for (let k: string | null = keyOf(a); k; k = parentOf(k)) {
        const l = seen.get(k) ?? [];
        l.push(`${place.cat}/${place.sub}`);
        seen.set(k, l);
        if (k !== keyOf(a)) parents.add(k);
      }
    }
  }
  const share = (l: string[]) => {
    const c = new Map<string, number>();
    for (const x of l) c.set(x, (c.get(x) ?? 0) + 1 / l.length);
    return [...c].sort((a, b) => b[1] - a[1]);
  };
  const out = new Map<string, AisleShelves>();
  for (const [k, l] of seen) {
    if (l.length < MIN) continue;
    const store = k.split('|')[0];
    const cats = share(l.map((x) => x.split('/')[0]));
    const subs = share(l);
    if (BARE_STORES.has(store) && cats[0][1] < CLEAR_BARE) continue;
    const broad = parents.has(k) || BROAD_STORES.has(store);
    const may = !broad && cats[0][1] >= CLEAR ? [cats[0]] : cats.filter(([, x]) => x >= (broad ? PART_BROAD : PART));
    const clearSub = !broad && may.length === 1 && subs[0][1] >= CLEAR_SUB;
    out.set(k, new Map(may.map(([c]) => [c, clearSub ? subs.filter(([s, x]) => s.startsWith(`${c}/`) && x >= PART_SUB).map(([s]) => s.split('/')[1]) : null])));
  }
  return out;
}

// What one aisle allows. sure: its words say it, or nearly all of it is one thing;
// a broad learned aisle only says what is found there.
function shelvesOf(a: StoreAisle, learned: Map<string, AisleShelves>): { may: AisleShelves; sure: boolean } | typeof NONE | null {
  const rule = ruleOf(a);
  if (rule === '' || rule === NONE) return rule || null;
  if (rule) {
    // «Κάβα > Τσίπουρο»: the words say drinks, its products which shelf.
    const p = learned.get(keyOf(a));
    return { may: new Map([...rule].map(([c, subs]) => [c, subs ?? (p?.size === 1 ? p.get(c) ?? null : null)])), sure: true };
  }
  for (let k: string | null = keyOf(a); k; k = parentOf(k)) {
    const may = learned.get(k);
    if (may) return { may, sure: may.size === 1 };
  }
  return null;
}

// The values said most often.
function mostSaid<T>(xs: T[]): T[] {
  const c = new Map<T, number>();
  for (const x of xs) c.set(x, (c.get(x) ?? 0) + 1);
  const top = Math.max(0, ...c.values());
  return [...c].filter(([, n]) => n === top).map(([x]) => x);
}

// Even votes go to the store with the most exact aisles; always in one order, so a
// product does not move back and forth from night to night.
const EXACT_FIRST = ['galaxias', 'marketin', 'mymarket', 'masoutis', 'sklavenitis', 'kritikos'];
const rank = (store: string) => (EXACT_FIRST.indexOf(store) + 1 || (BROAD_STORES.has(store) ? 99 : 50));

// Filed with the freezer by one store, frozen by nobody.
const NEVER_FROZEN = /mascarpone|μασκαρπονε/;

// Sold in supermarkets, but no shelf of ours in any aisle.
const NEVER = /(^|\s)(σπιρτα( |$)|ψησταρια υγρ|ραβδομπλεντ|βαλιτσ|παντοφλ|καλτσοπαντοφλ|σαγιοναρ|γαλοτσ|σεσουαρ|multistyler|καλσον|καλτσακι|kαλτσακι|τηλεφωνο ντουσ|σακιδιο|σακβουαγιαζ|μπουκαλακια ταξιδ|επιτραπεζια ταξιδ|ισιωτικ\S* (μαλλ|πρεσ)|γαντια (.*πλεξη|γυναικ|ανδρικ|παιδικ)|χαρτι περ[ιυ]τ[ιυ]λ|αγιοσ βασιλησ \d+ ?cm|(ανδρικ|γυναικει|παιδικ)\S* (φανελ|μποξερ|κολαν|μποτ)|(κολαν|μποτακια) (ανδρ|γυναικ|παιδ)|σετ βαση τουρτ|\S*μονωτικη ταινια|λαδοπαστελ|χρωματα ακουαρελ|(σετ )?βυσματα|\S*ανθοδεσμη|κακτοσ των)|^νεσεσερ/;
/** Slippers, tights, gift wrap: no shelf of ours, whatever the aisle. */
export const isNeverShelved = (name: string): boolean => NEVER.test(norm(name)) || /(^|\s)\.$/.test(name); // «.»: the store has not named it yet

// The small shelf («Γάλα → Φρέσκο») when the name does not say it but the stores' own aisle does:
// «ΔΕΛΤΑ Του Τόπου Μας Γάλα Ελαφρύ 1,5lt» stands under «Γάλα > Υψηλής Παστερίωσης». Only the
// aisle's last step speaks, and only words that mean one small shelf (Γαλαξίας files fresh milk
// under «Φυτικό», so nothing becomes a plant drink this way). Greek aisles and those written in
// Latin letters in the store's web address.
const LEAF_OF_AISLE: Record<string, [RegExp, string][]> = {
  'dairy/milk': [
    [/υψηλησ παστερ|upshlhs-?past|gala-yp-lis|makras-diarkeias$|μακρασ διαρκ/, 'uht'], [/^φρεσκο$|^φρεσκο γαλα|gala-fresko|fresko-gala/, 'fresh'], [/^εβαπορε|evapore|zaxarouxo|ζαχαρουχ/, 'evaporated'],
    [/^σοκολατουχ|sokolatou?xo|sokolatoycha/, 'chocolate'], [/^αριανι|^ξιν?νογαλ|^ξυνογαλ/, 'ariani'], [/χωρισ λακτοζ|xoris-laktoz/, 'lactosefree'],
  ],
  'cheese/yellow': [
    [/τριμμεν|trimmena/, 'grated'], [/^παρμεζανα|^κεφαλοτυρ|^λαδοτυρ|(^|-)sklira-tyria$|tyria-sklira-|^σκληρα τυρια/, 'hard'], [/^imisklira-tyria$|kaseri-imisklira/, 'semihard'],
    [/^γραβιερα$|^κεφαλογραβ/, 'graviera'], [/^κασερι$/, 'kasseri'], [/^(γκουντα|ενταμ|εμμενταλ|τσενταρ)$/, 'edam'], [/^μπλε$/, 'special'], [/^σε φετεσ$/, 'sliced'],
  ],
  'cheese/white': [
    [/^φετα$|^λευκο$|^φετα, λευκα τυρια$|feta-leyka-tyria|^φετα & λευκα|^λευκο τυρι κιλου|feta-syskeyasmen/, 'feta'], [/^(ανθοτυρο|μυζηθρα|κατικι)$/, 'fresh'], [/^μοτσαρελα$/, 'mozzarella'], [/^κατσικισιο$/, 'goat'],
  ],
};
function leafByAisles(place: BrowsePlace | null, aisles: StoreAisle[]): BrowsePlace | null {
  const words = place && !place.leaf ? LEAF_OF_AISLE[`${place.cat}/${place.sub}`] : undefined;
  if (!place || !words) return place;
  const votes = new Map<string, Set<string>>();
  for (const a of aisles) {
    if (SOFT_STORES.has(a.store) || ourWords(a) !== null) continue;
    const last = norm(a.aisle.split('>').pop()).trim();
    const leaf = words.find(([re]) => re.test(last))?.[1];
    if (leaf) votes.set(leaf, (votes.get(leaf) ?? new Set()).add(a.store));
  }
  const [first, second] = [...votes].sort((a, b) => b[1].size - a[1].size);
  return first && first[1].size > (second?.[1].size ?? 0) ? { ...place, leaf: first[0] } : place;
}

// ΑΒ writes the maker in a field of its own, and its older products are named without it. Where a maker
// makes one kind of goods it says what «Ready To Drink Lime 275ml» (Bacardi) is; the others would mislead
// («Friskies» a dog's dinner, «Κρι Κρι» a pudding), so only those that were read by eye (2026-12-25).
const TELLING_MAKER = /^(bacardi|μηλοκλεφτ|soupline|cajoline|mmmilk|milko|εβολ|bonduelle|παλιρροια|johnson.{0,3}s baby|scotch.?brite|air ?wick|αρκαδι|tena|la vache|ogx)/;
export const withMaker = (name: string, maker: string | null | undefined): string =>
  (maker && TELLING_MAKER.test(norm(maker)) && !norm(name).includes(norm(maker)) ? `${maker} ${name}` : name);

/** The product's shelf: its name, corrected by the aisles it stands in, down to the small shelf. */
export function placeByAisles(name: string, dept: string | null | undefined, aisles: StoreAisle[], learned: Map<string, AisleShelves>): BrowsePlace | null {
  return leafByAisles(bigShelf(name, dept, aisles, learned), aisles);
}

function bigShelf(name: string, dept: string | null | undefined, aisles: StoreAisle[], learned: Map<string, AisleShelves>): BrowsePlace | null {
  if (isNeverShelved(name)) return null;
  // Our own finding speaks only where no store has an aisle for it.
  const ours = aisles.filter((a) => ourWords(a) !== null);
  if (ours.length && ours.length < aisles.length) return placeByAisles(name, dept, aisles.filter((a) => !ours.includes(a)), learned);
  if (ours.length) {
    const shelf = OUR_SHELVES.get(ourWords(ours[0])!);
    // A rule written after that finding knows better: roasted peppers now stand with the pickles.
    const known = isKnownKind(name, dept) ? browsePlace(name, dept) : null;
    if (known && (shelf || known.cat === 'home')) return known;
    return shelf ? placeIn(shelf.cat, name, dept, [shelf.sub])?.place ?? null : null;
  }
  const own = browsePlace(name, dept);

  const soft = aisles.filter((a) => SOFT_STORES.has(a.store));
  if (soft.length && soft.length < aisles.length) return placeByAisles(name, dept, aisles.filter((a) => !SOFT_STORES.has(a.store)), learned);
  if (soft.length) {
    const rule = ruleOf(soft[0]);
    if (!rule) return own;
    if (rule === NONE) return null;
    if (own && rule.has(own.cat)) return own;
    const said = [...rule].map(([cat, subs]) => placeIn(cat, name, dept, subs));
    return said.find((p) => p?.byWord)?.place ?? own ?? said[0]?.place ?? null;
  }

  // One voice per store; its most exact aisle speaks. Of two as exact («καθαριστικό
  // πλυντηρίου» stands with the soaps too) the one the name agrees with.
  const width = (s: AisleShelves) => [...s.values()].reduce((n, subs) => n + (subs?.length || 9), 0);
  const agrees = (s: AisleShelves) => (own && s.has(own.cat) && (s.get(own.cat) ?? [own.sub]).includes(own.sub) ? 0 : 1);
  const says: AisleShelves[] = [];
  let sure = false;
  let none = 0;
  let exact = 0; // stores with aisles, not just departments, that do have a shelf
  for (const store of [...new Set(aisles.map((a) => a.store))].sort((a, b) => rank(a) - rank(b) || (a < b ? -1 : 1))) {
    const at = aisles.filter((a) => a.store === store).map((a) => shelvesOf(a, learned)).filter((p) => p != null);
    const best = at.filter((p) => p !== NONE)
      .sort((a, b) => Math.floor(width(a.may) / 9) - Math.floor(width(b.may) / 9) || agrees(a.may) - agrees(b.may) || width(a.may) - width(b.may))[0];
    if (best) { says.push(best.may); sure ||= best.sure; if (!BROAD_STORES.has(store)) exact++; } else if (at.length) none++;
  }
  // A kind that is one thing in every name («noodles») needs no aisle, but the freezer's.
  const frozen = says.length > 0 && says.every((s) => s.size === 1 && s.has('frozen')) && !NEVER_FROZEN.test(norm(name));
  if (own && !frozen && isKnownKind(name, dept)) return own;
  // «Κοτομπουκιές Κατεψυγμένες» under a store's «Κρέας & Πουλερικά»: the name says where it lies. The
  // bread and pies a store bakes from frozen are sold baked, so the bakery keeps its own.
  if (own?.cat === 'frozen' && isNamedFrozen(name) && says.length > 0 && says.every((s) => [...s.keys()].every((c) => c === 'meat' || c === 'canned'))) return own;
  // «Καθαριότητα & Οικιακά» of a store that tells no more does not answer another's «Εργαλεία Κουζίνας».
  if (none > says.length || (none > 0 && exact === 0)) return null;
  if (!says.length) return own;
  // «Γκαζόζα» is no camping gas: the shelf of drinks says so. Household aisles
  // do hold kettles, unless they are for one thing.
  const saysWhat = (s: AisleShelves) => (s.size === 1 && (!s.has('home') || s.get('home')))
    || (sure && [...s].some(([c, subs]) => c !== 'home' && placeIn(c, name, dept, subs)?.byWord));
  if (!own && isNonGrocery(name) && !says.some(saysWhat)) return null;

  const may = mostSaid(says.flatMap((s) => [...s.keys()]));
  const subsOf = (cat: string) => {
    const lists = says.map((s) => s.get(cat)).filter((x): x is string[] => !!x);
    return lists.length ? mostSaid(lists.flat()) : null;
  };
  // Among the categories most stores allow: the name's own when it has a word
  // for one of its shelves there, else another it has a word for, else the
  // likeliest; a broad aisle alone is not enough for a guess.
  const hasWord = (c: string) => !!placeIn(c, name, dept, subsOf(c))?.byWord;
  // ΑΒ has one aisle for the whole house, heaters, toys and pencils too: without a
  // word for one of our shelves such a product has none.
  const strange = (c: string | null) => c === 'home' && exact === 0 && !hasWord('home');
  if (own && may.includes(own.cat)) {
    const subs = subsOf(own.cat);
    if (!subs || subs.includes(own.sub)) return strange(own.cat) ? null : own;
  }
  const cat = own && may.includes(own.cat) && hasWord(own.cat) ? own.cat : may.find(hasWord) ?? (!sure && (own || may.length > 1) ? null : may[0]);
  if (strange(cat)) return null;
  return (cat && placeIn(cat, name, dept, subsOf(cat))?.place) || own;
}

/**
 * Every product's shelf. Twice: what the aisles no rule knows hold is learned
 * from the places the known aisles give, then all are placed with both.
 */
export function placeAll(products: { name: string; maker?: string | null; dept: string | null | undefined; aisles: StoreAisle[] }[]): (BrowsePlace | null)[] {
  const names = products.map((p) => withMaker(p.name, p.maker));
  const byRules = products.map((p, i) => ({ place: placeByAisles(names[i], p.dept, p.aisles, new Map()), aisles: p.aisles }));
  const learned = learnAisles(byRules);
  return products.map((p, i) => placeByAisles(names[i], p.dept, p.aisles, learned));
}
