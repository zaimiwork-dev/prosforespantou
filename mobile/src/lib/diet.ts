// Diet labels read from the FULL product name, shown on cards even when the
// name is cut with «…» (persona round 5: a dietitian whose son is lactose
// intolerant could not tell regular from lactose-free ΔΕΛΤΑ milk on a card).
// Pure, unit-tested.
import { isLactoseFree } from '@shared/similar-diet';

const fold = (s: string) => s.toLowerCase().replace(/ς/g, 'σ').normalize('NFD').replace(/[̀-ͯ]/g, '');

const LABELS: { label: string; re: RegExp }[] = [
  // [χx]: some stores type «Xωρίς» with a Latin X (mapping audit 12-06).
  { label: 'Χωρίς γλουτένη', re: /[χx]ωρισ\s+γλουτενη|gluten[\s-]?free/ },
  { label: 'Βιολογικό', re: /(^|[^a-zα-ω])(βιολογικ|bio|organic)/ },
];

export function dietLabels(name: string | null | undefined): string[] {
  if (!name) return [];
  const n = fold(name);
  // Lactose-free by the same words as «Παρόμοιες», also «0% λακτόζη».
  return [...(isLactoseFree(name) ? ['Χωρίς λακτόζη'] : []), ...LABELS.filter((l) => l.re.test(n)).map((l) => l.label)];
}
