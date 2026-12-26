// The nightly workflow, shorter: the same opening steps of every job become one
// line (.github/actions/prepare), and DIRECT_URL goes (only prisma.config.ts and the
// backup read it, no importer does). Text in, text out: comments stay.
//
//   node src/scripts/shorten-workflow.mjs            # writes .github/workflows-next/scrape-chains.yml
//   node src/scripts/shorten-workflow.mjs --check    # writes nothing
//
// Then it reads both files, puts the steps of the local actions back in their place
// and compares everything: triggers, permissions, concurrency, env and, job by job,
// limits, conditions, steps and their env. Exit 1 on any difference.
// GitHub ignores .github/workflows-next: nothing runs from there.
import fs from 'node:fs';
import { isDeepStrictEqual } from 'node:util';
import yaml from 'js-yaml';

const OLD = '.github/workflows/scrape-chains.yml';
const NEW = '.github/workflows-next/scrape-chains.yml';
const OPENING = [
  '      - uses: actions/setup-node@v4', '        with:', "          node-version: '24'", "          cache: 'npm'",
  '      - run: npm ci', '      - run: npx prisma generate', '',
].join('\n');
const UNREAD = /^ +DIRECT_URL: \$\{\{ secrets\.DIRECT_URL \}\}\n/gm;

const shorten = (text) => text.replaceAll(OPENING, '      - uses: ./.github/actions/prepare\n').replace(UNREAD, '');

/** The workflow as GitHub runs it: local actions replaced by their own steps. */
function expand(text) {
  const doc = yaml.load(text);
  for (const job of Object.values(doc.jobs)) {
    job.steps = job.steps.flatMap((step, i, steps) => {
      if (!step.uses?.startsWith('./')) return [step];
      if (!steps.slice(0, i).some((s) => s.uses?.startsWith('actions/checkout@'))) throw new Error(`${step.uses}: only there after the checkout`);
      if (Object.keys(step).length > 1) throw new Error(`${step.uses}: its step has more than «uses», this script cannot compare that`);
      return yaml.load(fs.readFileSync(`${step.uses}/action.yml`, 'utf8')).runs.steps.map(({ shell: _bash, ...own }) => own);
    });
  }
  return doc;
}

function withoutDirectUrl(doc) {
  for (const job of Object.values(doc.jobs)) for (const step of job.steps) if (step.env) delete step.env.DIRECT_URL;
  return doc;
}

const old = fs.readFileSync(OLD, 'utf8').replace(/\r\n/g, '\n');
const short = shorten(old);
const [a, b] = [withoutDirectUrl(expand(old)), expand(short)];
const differ = [
  ...[...new Set([...Object.keys(a), ...Object.keys(b)])].filter((k) => k !== 'jobs' && !isDeepStrictEqual(a[k], b[k])),
  ...[...new Set([...Object.keys(a.jobs), ...Object.keys(b.jobs)])].filter((id) => !isDeepStrictEqual(a.jobs[id], b.jobs[id])).map((id) => `job ${id}`),
];
if (!isDeepStrictEqual(Object.keys(a.jobs), Object.keys(b.jobs))) differ.push('the order of the jobs');
const lines = (s) => s.split('\n').length - 1;
console.log(`${OLD}: ${lines(old)} lines, ${Object.keys(a.jobs).length} jobs. Shorter: ${lines(short)} lines, ${short.split('./.github/actions/prepare').length - 1} jobs with the shared opening.`);
if (differ.length) {
  console.error(`❌ not the same: ${differ.join(', ')}`);
  process.exit(1);
}
console.log('✅ every job has the same steps, limits, conditions and env (apart from DIRECT_URL).');
if (!process.argv.includes('--check')) {
  fs.mkdirSync('.github/workflows-next', { recursive: true });
  fs.writeFileSync(NEW, short);
}
