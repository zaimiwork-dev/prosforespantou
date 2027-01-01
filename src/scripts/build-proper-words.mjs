// Learns how each Greek word of the shelves is written, from our own catalogue, and
// writes src/lib/proper-words-list.ts (lib/proper-words uses it on the cards).
//
// One store prints «ΠΑΠΑΔΟΠΟΥΛΟΥ ΨΙΛΟΚΟΜΜΕΝΑ», the others «Παπαδοπούλου» (658 names) and
// «Ψιλοκομμένα». A word goes in the list only when the names agree on its accent: one
// spelling in 85 % of them, seen at least twice. Nothing is guessed.
//
// Run by hand when many new products came in; reads only, writes that one file.
//   node src/scripts/build-proper-words.mjs
import dotenv from 'dotenv';
import fs from 'node:fs';
dotenv.config({ path: '.env.local', quiet: true });

const { default: prisma } = await import('../lib/prisma.ts');
const { bareWord, GREEK_WORD, isBare } = await import('../lib/proper-words.ts');

const rows = await prisma.$queryRaw`
  SELECT name FROM products WHERE merged_into IS NULL
  UNION ALL SELECT item_name FROM chain_product_mappings WHERE item_name IS NOT NULL
  UNION ALL SELECT product_name FROM discounts WHERE is_active`;
// Of each word: how it is written with small letters, and whether any name writes it
// in capitals or without its accent (only those need help).
const forms = new Map(), needed = new Set();
for (const { name } of rows) for (const w of name.match(GREEK_WORD) ?? []) {
  const key = bareWord(w);
  if (w === w.toUpperCase()) { needed.add(key); continue; }
  const small = w.toLowerCase();
  if (isBare(small)) needed.add(key);
  const of = forms.get(key) ?? forms.set(key, new Map()).get(key);
  of.set(small, (of.get(small) ?? 0) + 1);
}
// One spelling, two words: a serum and a mountain («ορός», «όρος»), and halves of a word.
const NEVER = new Set(['ΟΡΟΣ', 'ΥΠΕΡ', 'ΠΑΙΧΝΙΔΟ']);
const words = [];
for (const key of needed) {
  if (NEVER.has(key)) continue;
  const of = [...(forms.get(key) ?? [])].sort((a, b) => b[1] - a[1]);
  const accented = of.filter(([w]) => !isBare(w));
  const sum = accented.reduce((s, [, n]) => s + n, 0);
  const without = of.find(([w]) => isBare(w))?.[1] ?? 0;
  // One syllable carries no accent: «Τοστ», «Λουξ», «Κρις».
  const syllables = (key.match(/[ΑΕΗΙΟΥΩ]+/g) ?? []).length;
  if (syllables === 1 && without >= sum) { if (without >= 2) words.push(key.toLowerCase().replace(/σ$/, 'ς')); continue; }
  if (accented.length && accented[0][1] >= 2 && accented[0][1] / sum >= 0.85) words.push(accented[0][0]);
}
words.sort((a, b) => a.localeCompare(b, 'el'));
const lines = [];
for (const w of words) { if (!lines.length || lines.at(-1).length + w.length > 150) lines.push(w); else lines[lines.length - 1] += ` ${w}`; }
fs.writeFileSync(new URL('../lib/proper-words-list.ts', import.meta.url), `// Made by src/scripts/build-proper-words.mjs from ${rows.length} names of the catalogue: do not edit by hand.\nexport const PROPER_WORDS = \`\n${lines.join('\n')}\n\`;\n`);
console.log(`${words.length} words from ${rows.length} names`);
await prisma.$disconnect();
