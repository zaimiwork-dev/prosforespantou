// My Market's departments, every page of each. Read by the catalogue
// (../mymarket-catalog.mjs) and by the offers importer (../adapters/mymarket.mjs),
// because the store's own list of offers leaves some out: in the departments each
// product stands once (13,870 on 13,870 places, 2026-12-27).
import { load as loadHtml } from 'cheerio';
import { envInt, fetchWithBackoff, pace } from './polite-http.mjs';

export const SITE = 'https://www.mymarket.gr';
const SITEMAP = `${SITE}/sitemap/categories-tree`;
const PACE_MS = envInt('PACE_MS', 1200);
const JITTER_MS = envInt('JITTER_MS', 600);

const HEADERS = {
  'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
  Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
  'Accept-Language': 'el-GR,el;q=0.9,en;q=0.8',
  Referer: `${SITE}/`,
};

async function fetchHtml(url, label) {
  const res = await fetchWithBackoff(url, { headers: HEADERS }, { label });
  if (!res.ok) throw Object.assign(new Error(`${label} HTTP ${res.status}`), { status: res.status });
  return res.text();
}

export function absoluteUrl(raw) {
  if (!raw) return null;
  try {
    return new URL(raw, SITE).href;
  } catch {
    return null;
  }
}

function pageUrl(departmentUrl, page) {
  const url = new URL(departmentUrl);
  url.searchParams.set('page', String(page));
  return url.href;
}

function readDepartments(html) {
  const $ = loadHtml(html);
  const byPath = new Map();
  $('h2 a[href]').each((_, el) => {
    const $a = $(el);
    const url = absoluteUrl($a.attr('href'));
    if (!url) return;
    const u = new URL(url);
    if (u.origin !== SITE) return;
    const path = u.pathname.replace(/\/+$/, '') || '/';
    if (path === '/offers' || byPath.has(path)) return;
    byPath.set(path, { name: $a.text().replace(/\s+/g, ' ').trim() || path.slice(1), url: `${SITE}${path}` });
  });
  if (byPath.size === 0) throw new Error('No My Market category roots found in sitemap');
  return [...byPath.values()];
}

function readMaxPage(html, departmentUrl) {
  const $ = loadHtml(html);
  const pages = [1];
  $('a[href*="page="]').each((_, el) => {
    try {
      const n = Number(new URL($(el).attr('href'), departmentUrl).searchParams.get('page'));
      if (Number.isInteger(n) && n > 0) pages.push(n);
    } catch {
      // Ignore malformed pagination links.
    }
  });
  return Math.max(...pages);
}

/**
 * Every page of every department, to `onPage({ html, department, index, count, page, pages })`,
 * which says how many products it found there, or 'stop'. A department that breaks off
 * does not stop the others: `problems` tells, and then the walk was not whole.
 */
export async function walkDepartments({ onPage, getHtml = fetchHtml, wait = () => pace(PACE_MS, JITTER_MS), maxDepartments = Infinity, maxPages = 120, log = console.log }) {
  const all = readDepartments(await getHtml(SITEMAP, 'My Market category sitemap'));
  const departments = all.slice(0, maxDepartments);
  log(`   ${departments.length} product departments discovered`);
  const problems = [];

  // Products leave the shelves while we read: on 2026-12-27 the drinks had 33 pages at
  // the start and 32 at the end, and page 33 answered 404. The department's first page
  // says so. What moved up to the page before in the meantime is read there again.
  const endedBefore = async (department, page, read) => {
    await wait();
    const now = readMaxPage(await getHtml(pageUrl(department.url, 1), `My Market ${department.name} page 1 again`), department.url);
    if (now !== page - 1) return false;
    await wait();
    await read(now);
    return true;
  };

  for (const [i, department] of departments.entries()) {
    let found = 0;
    let stopped = false;
    let failed = false;
    try {
      let pages = null;
      const read = async (page) => {
        const html = await getHtml(pageUrl(department.url, page), `My Market ${department.name} page ${page}`);
        if (page === 1) {
          pages = readMaxPage(html, department.url);
          if (pages > maxPages) problems.push(`${department.name} has ${pages} pages; capped at ${maxPages}.`);
        }
        return onPage({ html, department, index: i + 1, count: departments.length, page, pages });
      };
      for (let page = 1; page <= maxPages; page++) {
        let n;
        try {
          n = await read(page);
        } catch (e) {
          if (e.status !== 404 || page === 1 || !(await endedBefore(department, page, read))) throw e;
          log(`\n   ${department.name}: ${page - 1} pages now, ${pages} when the reading began`);
          break;
        }
        if (n === 'stop') { stopped = true; break; }
        found += n;
        if (page >= pages) break;
        if (n === 0) {
          problems.push(`${department.name}: page ${page} of ${pages} is empty.`);
          break;
        }
        await wait();
      }
    } catch (e) {
      failed = true;
      problems.push(`${department.name} failed (${e.message}).`);
      log(`\n   ${problems.at(-1)}`);
    }
    if (stopped) break;
    // None of the 15 is ever empty: such a page is broken, not a department without products.
    if (found === 0 && !failed) {
      problems.push(`${department.name} returned 0 products.`);
      log(`\n   ${problems.at(-1)}`);
    }
    await wait();
  }
  return { departments, problems };
}
