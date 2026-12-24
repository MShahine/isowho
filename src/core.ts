import { createHash } from "node:crypto";
import { createReadStream, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { basename, join } from "node:path";
import type { IsoEntry } from "./catalog.ts";

export interface Resolved {
  id: string;
  filename: string;
  url: string;
  sha256: string;
  size?: number;
  version?: string;
  source: string;
  resolvedAt: string;
}

export type FetchText = (url: string) => Promise<string>;

export const defaultFetch: FetchText = async (url) => {
  // One retry: mirrors occasionally refuse a first connection.
  let lastError: Error | undefined;
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const res = await fetch(url, {
        redirect: "follow",
        headers: { "user-agent": "isowho/0.1 (+official ISO resolver)" },
        signal: AbortSignal.timeout(30_000),
      });
      if (!res.ok) throw new Error(`HTTP ${res.status} for ${url}`);
      return await res.text();
    } catch (err) {
      lastError = err as Error;
      if (attempt === 0) await Bun.sleep(750);
    }
  }
  throw lastError;
};

/** Parse both checksum formats distros publish:
 *  `<hash>  <file>` / `<hash> *<file>` and `SHA256 (<file>) = <hash>`
 *  (the latter optionally preceded by `# <file>: <bytes> bytes`). */
export function parseSums(
  text: string,
): { filename: string; sha256: string; size?: number }[] {
  const out: { filename: string; sha256: string; size?: number }[] = [];
  const sizes = new Map<string, number>();
  for (const line of text.split(/\r?\n/)) {
    const sizeMatch = line.match(/^#\s*(\S+\.iso):\s*(\d+)\s*bytes/);
    if (sizeMatch) sizes.set(sizeMatch[1], Number(sizeMatch[2]));
    const paren = line.match(/^SHA256\s*\(([^)]+)\)\s*=\s*([a-f0-9]{64})/i);
    if (paren) {
      out.push({
        filename: basename(paren[1]),
        sha256: paren[2].toLowerCase(),
        size: sizes.get(basename(paren[1])),
      });
      continue;
    }
    const plain = line.match(/^([a-f0-9]{64})\s+\*?(\S+)$/i);
    if (plain) {
      out.push({
        filename: basename(plain[2]),
        sha256: plain[1].toLowerCase(),
        size: sizes.get(basename(plain[2])),
      });
    }
  }
  return out;
}

/** href targets from an autoindex listing, decoded, no query/parent links. */
export function parseListing(html: string): string[] {
  const out: string[] = [];
  for (const m of html.matchAll(/href="([^"]+)"/gi)) {
    let href = m[1];
    if (href.startsWith("?") || href.startsWith("/") || href.includes("://"))
      continue;
    href = href.replace(/^\.\//, "");
    try {
      href = decodeURIComponent(href);
    } catch {
      /* keep raw */
    }
    if (href && href !== "../") out.push(href);
  }
  return out;
}

/** Numeric-tuple compare so 22.3 > 9.9 and 261123 > 261122. */
export function compareVersions(a: string, b: string): number {
  const pa = a.split(/[.\-_]/).map((x) => parseInt(x, 10));
  const pb = b.split(/[.\-_]/).map((x) => parseInt(x, 10));
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    const d = (pa[i] || 0) - (pb[i] || 0);
    if (d !== 0) return d;
  }
  return a.localeCompare(b);
}

function versionOf(filename: string): string | undefined {
  const m = filename.match(/(\d+(?:\.\d+){1,3}|\d{4}\.\d{2}\.\d{2}|\d{6,})/);
  return m?.[1];
}

function pickNewest<T extends { filename: string }>(
  items: T[],
  include: RegExp,
  exclude?: RegExp,
): T | undefined {
  return items
    .filter((i) => include.test(i.filename) && !(exclude && exclude.test(i.filename)))
    .sort((a, b) =>
      compareVersions(versionOf(b.filename) ?? "", versionOf(a.filename) ?? ""),
    )[0];
}

async function headSize(url: string): Promise<number | undefined> {
  // Range GET, not HEAD: some mirrors answer HEAD with a tiny error-page
  // length. Content-Range carries the real total; sanity-floor at 1 MB.
  try {
    const res = await fetch(url, {
      headers: { range: "bytes=0-0" },
      redirect: "follow",
      signal: AbortSignal.timeout(15_000),
    });
    const range = res.headers.get("content-range");
    const total = range?.match(/\/(\d+)$/)?.[1];
    const len = total ?? res.headers.get("content-length");
    const size = len ? Number(len) : undefined;
    return size && size > 1_000_000 ? size : undefined;
  } catch {
    return undefined;
  }
}

type SizeLookup = (url: string) => Promise<number | undefined>;

async function resolveInDir(
  entry: IsoEntry,
  baseUrl: string,
  spec: { sumsFile?: string; checksumSuffix?: string; include: RegExp; exclude?: RegExp },
  fetchText: FetchText,
  version?: string,
  sizeLookup: SizeLookup = headSize,
): Promise<Resolved> {
  if (spec.sumsFile) {
    let sumsName = spec.sumsFile;
    if (sumsName.startsWith("*")) {
      // Versioned CHECKSUM filename (Fedora): find it in the listing.
      const listing = parseListing(await fetchText(baseUrl));
      const found = listing.find((f) => f.endsWith("CHECKSUM"));
      if (!found) throw new Error(`no CHECKSUM file in ${baseUrl}`);
      sumsName = found;
    }
    const sumsUrl = baseUrl + sumsName;
    const entries = parseSums(await fetchText(sumsUrl));
    const hit = pickNewest(entries, spec.include, spec.exclude);
    if (!hit) throw new Error(`no ISO matching ${spec.include} in ${sumsUrl}`);
    return {
      id: entry.id,
      filename: hit.filename,
      url: baseUrl + hit.filename,
      sha256: hit.sha256,
      size: hit.size ?? (await sizeLookup(baseUrl + hit.filename)),
      version: version ?? versionOf(hit.filename),
      source: sumsUrl,
      resolvedAt: new Date().toISOString(),
    };
  }
  const listing = parseListing(await fetchText(baseUrl));
  const hit = pickNewest(
    listing.map((filename) => ({ filename })),
    spec.include,
    spec.exclude,
  );
  if (!hit) throw new Error(`no ISO matching ${spec.include} in ${baseUrl}`);
  let sha256 = "";
  if (spec.checksumSuffix) {
    const sums = parseSums(
      await fetchText(baseUrl + hit.filename + spec.checksumSuffix),
    );
    sha256 =
      sums.find((s) => s.filename === hit.filename)?.sha256 ??
      sums[0]?.sha256 ??
      "";
    if (!sha256)
      throw new Error(`no sha256 in ${hit.filename}${spec.checksumSuffix}`);
  }
  return {
    id: entry.id,
    filename: hit.filename,
    url: baseUrl + hit.filename,
    sha256,
    size: await sizeLookup(baseUrl + hit.filename),
    version: version ?? versionOf(hit.filename),
    source: baseUrl,
    resolvedAt: new Date().toISOString(),
  };
}

export async function resolveEntry(
  entry: IsoEntry,
  fetchText: FetchText = defaultFetch,
  // Size HEAD requests only run on the real network path; injected
  // fetchers (tests) stay fully offline unless they opt in.
  sizeLookup: SizeLookup = fetchText === defaultFetch
    ? headSize
    : async () => undefined,
): Promise<Resolved> {
  const spec = entry.resolve;
  switch (spec.kind) {
    case "sums": {
      const entries = parseSums(await fetchText(spec.sumsUrl));
      const hit = pickNewest(entries, spec.include, spec.exclude);
      if (!hit)
        throw new Error(`no ISO matching ${spec.include} in ${spec.sumsUrl}`);
      return {
        id: entry.id,
        filename: hit.filename,
        url: spec.baseUrl + hit.filename,
        sha256: hit.sha256,
        size: hit.size ?? (await sizeLookup(spec.baseUrl + hit.filename)),
        version: versionOf(hit.filename),
        source: spec.sumsUrl,
        resolvedAt: new Date().toISOString(),
      };
    }
    case "listing":
      return resolveInDir(entry, spec.listingUrl, spec, fetchText, undefined, sizeLookup);
    case "direct": {
      const sums = parseSums(await fetchText(spec.checksumUrl));
      if (!sums[0]) throw new Error(`no sha256 in ${spec.checksumUrl}`);
      return {
        id: entry.id,
        filename: sums[0].filename,
        url: spec.url,
        sha256: sums[0].sha256,
        size: await sizeLookup(spec.url),
        version: versionOf(sums[0].filename),
        source: spec.checksumUrl,
        resolvedAt: new Date().toISOString(),
      };
    }
    case "json-iso": {
      const data = JSON.parse(await fetchText(spec.url)) as {
        version?: string;
        installations?: {
          "installation-paths"?: {
            "target-files"?: { url: string; sha256: string; size?: number }[];
          }[];
        }[];
      };
      for (const inst of data.installations ?? [])
        for (const path of inst["installation-paths"] ?? [])
          for (const file of path["target-files"] ?? [])
            if (file.url.endsWith(".iso"))
              return {
                id: entry.id,
                filename: basename(file.url),
                url: file.url,
                sha256: file.sha256.toLowerCase(),
                size: file.size,
                version: data.version ?? versionOf(basename(file.url)),
                source: spec.url,
                resolvedAt: new Date().toISOString(),
              };
      throw new Error(`no .iso target file in ${spec.url}`);
    }
    case "version-dirs": {
      const dirs = parseListing(await fetchText(spec.indexUrl))
        .map((href) => {
          const m = href.match(spec.dirPattern);
          return m ? { dir: href, version: m[1] } : null;
        })
        .filter((d): d is { dir: string; version: string } => d !== null)
        .filter((d) => {
          if (spec.pick !== "lts-even") return true;
          const [major, minor] = d.version.split(".").map(Number);
          return minor === 4 && major % 2 === 0;
        })
        .sort((a, b) => compareVersions(b.version, a.version));
      if (dirs.length === 0)
        throw new Error(`no version dirs at ${spec.indexUrl}`);
      // Newest first, but fall through: a freshly created empty dir (or a
      // stray mirror dir) must not break resolution.
      let lastError: Error | undefined;
      for (const { dir, version } of dirs.slice(0, 6)) {
        const baseUrl =
          spec.indexUrl +
          spec.pathTemplate.replace("{dir}", dir).replace("{version}", version);
        try {
          return await resolveInDir(entry, baseUrl, spec, fetchText, version, sizeLookup);
        } catch (err) {
          lastError = err as Error;
        }
      }
      throw lastError ?? new Error(`could not resolve ${entry.id}`);
    }
  }
}

// ------------------------------------------------------------------- cache

export function cacheDir(): string {
  return (
    process.env.ISOWHO_CACHE ??
    join(process.env.XDG_CACHE_HOME ?? join(homedir(), ".cache"), "isowho")
  );
}

export function loadCache(): Record<string, Resolved> {
  try {
    return JSON.parse(readFileSync(join(cacheDir(), "resolved.json"), "utf8"));
  } catch {
    return {};
  }
}

export function saveCache(cache: Record<string, Resolved>): void {
  mkdirSync(cacheDir(), { recursive: true });
  writeFileSync(join(cacheDir(), "resolved.json"), JSON.stringify(cache, null, 2));
}

export async function resolveAndCache(
  entry: IsoEntry,
  fetchText: FetchText = defaultFetch,
): Promise<Resolved> {
  const resolved = await resolveEntry(entry, fetchText);
  const cache = loadCache();
  cache[entry.id] = resolved;
  saveCache(cache);
  return resolved;
}

// --------------------------------------------------------------- downloads

export type Via = "grabr" | "curl" | "print";

export function downloadDir(): string {
  const dir = process.env.ISOWHO_DIR ?? join(homedir(), "Downloads", "isos");
  return dir.replace(/^~(?=\/|$)/, homedir());
}

export function buildDownloadCommand(
  resolved: Resolved,
  via: Via,
  dir = downloadDir(),
): string[] {
  if (via === "grabr") {
    const cmd = [
      "grabr-rust",
      "add",
      resolved.url,
      "--category",
      "iso",
      "--name",
      resolved.filename,
    ];
    if (resolved.sha256) cmd.push("--sha256", resolved.sha256);
    if (dir) cmd.push("--output", dir);
    return cmd;
  }
  return [
    "curl",
    "-L",
    "--fail",
    "--progress-bar",
    "-o",
    join(dir, resolved.filename),
    resolved.url,
  ];
}

export function which(bin: string): string | null {
  const dirs = (process.env.PATH ?? "").split(":");
  for (const d of dirs) {
    const p = join(d, bin);
    if (existsSync(p)) return p;
  }
  const local = join(homedir(), ".local", "bin", bin);
  return existsSync(local) ? local : null;
}

export function sha256File(path: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const hash = createHash("sha256");
    createReadStream(path)
      .on("data", (chunk) => hash.update(chunk))
      .on("end", () => resolve(hash.digest("hex")))
      .on("error", reject);
  });
}

export function formatSize(bytes?: number): string {
  if (!bytes) return "?";
  const units = ["B", "KB", "MB", "GB", "TB"];
  let n = bytes;
  let i = 0;
  while (n >= 1024 && i < units.length - 1) {
    n /= 1024;
    i++;
  }
  return `${n.toFixed(n >= 100 ? 0 : 1)} ${units[i]}`;
}
