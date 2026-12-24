// DistroWatch-backed discovery, inspired by devnyxie/distro-api (archived).
// DistroWatch's search page lists every Linux distribution with a description;
// each table.php page links the project's home page. This is metadata only —
// no ISO URLs or checksums — so discovered entries are kept separate from
// CATALOG (which holds resolvable, checksum-pinned ISOs).
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { CATALOG } from "./catalog.ts";
import { cacheDir, defaultFetch, type FetchText } from "./core.ts";

/** Same query distro-api used to collect its 900+ distributions. */
export const DISTROWATCH_SEARCH_URL =
  "https://distrowatch.com/search.php?ostype=Linux&category=All&origin=All&basedon=All&notbasedon=None&desktop=All&architecture=All&package=All&rolling=All&isosize=All&netinstall=All&language=All&defaultinit=All&status=All";

export interface DiscoveredDistro {
  /** DistroWatch slug, e.g. "mx", "popos". */
  id: string;
  name: string;
  /** Popularity rank on the DistroWatch search page. */
  rank: number;
  description: string;
  distrowatch: string;
  homepage?: string;
}

export interface DiscoverCache {
  fetchedAt: string;
  source: string;
  url: string;
  count: number;
  distros: DiscoveredDistro[];
}

function clean(text: string): string {
  return text
    .replace(/<[^>]+>/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&quot;/g, '"')
    .replace(/&#0?39;|&apos;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&nbsp;/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/** Parse `<b>1. <a href="slug">Name</a> (1)</b><br>description<br><br>`. */
export function parseDistroWatchSearch(html: string): DiscoveredDistro[] {
  const re =
    /<b>(\d+)\.\s+<a href="([^"]+)">([^<]+)<\/a>[^<]*<\/b><br>([\s\S]*?)<br><br>/g;
  const out: DiscoveredDistro[] = [];
  for (const m of html.matchAll(re)) {
    const slug = m[2].trim();
    const name = clean(m[3]);
    if (!slug || !name) continue;
    out.push({
      id: slug.toLowerCase().replace(/[\/\s]+/g, "_"),
      name,
      rank: Number(m[1]),
      description: clean(m[4]),
      distrowatch: `https://distrowatch.com/table.php?distribution=${slug}`,
    });
  }
  return out;
}

/** Extract the "Home Page" link from a DistroWatch table.php page. */
export function parseDistroWatchHomepage(html: string): string | undefined {
  const m = html.match(
    /<th class="Info">Home Page<\/th>\s*<td class="Info"><a href="([^"]+)"/i,
  );
  return m?.[1]?.trim();
}

export function discoverCachePath(): string {
  return join(cacheDir(), "distrowatch.json");
}

export function loadDiscovered(): DiscoverCache | undefined {
  try {
    const data = JSON.parse(readFileSync(discoverCachePath(), "utf8")) as DiscoverCache;
    return Array.isArray(data.distros) ? data : undefined;
  } catch {
    return undefined;
  }
}

export function saveDiscovered(cache: DiscoverCache): void {
  mkdirSync(cacheDir(), { recursive: true });
  writeFileSync(discoverCachePath(), JSON.stringify(cache, null, 2));
}

export interface FetchDiscoveredOptions {
  fetchText?: FetchText;
  /** Enrich the top `limit` entries with homepages from table.php (0 = all). */
  homepages?: boolean;
  limit?: number;
  concurrency?: number;
}

export async function fetchDiscovered(
  opts: FetchDiscoveredOptions = {},
): Promise<DiscoverCache> {
  const fetchText = opts.fetchText ?? defaultFetch;
  const distros = parseDistroWatchSearch(await fetchText(DISTROWATCH_SEARCH_URL));
  if (distros.length === 0)
    throw new Error(`no distributions parsed from ${DISTROWATCH_SEARCH_URL}`);

  if (opts.homepages) {
    const cap = opts.limit && opts.limit > 0 ? opts.limit : distros.length;
    const pool = distros.slice(0, cap);
    const concurrency = opts.concurrency ?? 10;
    let next = 0;
    const workers = Array.from({ length: Math.min(concurrency, pool.length) }, async () => {
      while (next < pool.length) {
        const d = pool[next++];
        try {
          d.homepage = parseDistroWatchHomepage(await fetchText(d.distrowatch));
        } catch {
          // A single table.php failure never invalidates the catalog.
        }
      }
    });
    await Promise.all(workers);
  }

  return {
    fetchedAt: new Date().toISOString(),
    source: "https://distrowatch.com/",
    url: DISTROWATCH_SEARCH_URL,
    count: distros.length,
    distros,
  };
}

/** Same token scoring as searchCatalog, with popularity as the tie-breaker. */
export function searchDiscovered(
  query: string,
  distros: DiscoveredDistro[],
): DiscoveredDistro[] {
  const tokens = query.toLowerCase().split(/\s+/).filter(Boolean);
  if (tokens.length === 0) return [...distros].sort((a, b) => a.rank - b.rank);
  const scored = distros
    .map((d) => {
      const hay = `${d.id} ${d.name} ${d.description} ${d.homepage ?? ""}`.toLowerCase();
      let score = 0;
      for (const t of tokens) {
        if (d.id === t) score += 10;
        else if (d.id.startsWith(t)) score += 6;
        else if (d.name.toLowerCase().includes(t)) score += 4;
        else if (hay.includes(t)) score += 2;
        else return { d, score: -1 };
      }
      return { d, score };
    })
    .filter((s) => s.score >= 0)
    .sort((a, b) => b.score - a.score || a.d.rank - b.d.rank);
  return scored.map((s) => s.d);
}

export function findDiscovered(
  idOrName: string,
  distros: DiscoveredDistro[],
): DiscoveredDistro | undefined {
  const q = idOrName.toLowerCase();
  return (
    distros.find((d) => d.id === q) ??
    distros.find((d) => d.name.toLowerCase() === q) ??
    searchDiscovered(q, distros)[0]
  );
}

/** DistroWatch slugs whose downloadable ISO lives under another isowho id. */
const ALIASES: Record<string, string> = {
  mint: "mint-cinnamon",
  linuxmint: "mint-cinnamon",
  suse: "opensuse",
  almalinux: "alma",
};

/** The downloadable catalog entry for a discovered distro, if one exists. */
export function catalogMatch(d: DiscoveredDistro): string | undefined {
  const id = ALIASES[d.id] ?? d.id;
  const name = d.name.toLowerCase();
  return (
    CATALOG.find((e) => e.id === id)?.id ??
    CATALOG.find((e) => e.name.toLowerCase() === name)?.id
  );
}
