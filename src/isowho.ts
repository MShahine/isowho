#!/usr/bin/env bun
import { existsSync, mkdirSync } from "node:fs";
import { CATALOG, FAMILIES, findEntry, searchCatalog } from "./catalog.ts";
import {
  buildDownloadCommand,
  cacheDir,
  downloadDir,
  formatSize,
  loadCache,
  resolveAndCache,
  hashFile,
  which,
  type Resolved,
  type Via,
} from "./core.ts";
import {
  catalogMatch,
  discoverCachePath,
  fetchDiscovered,
  findDiscovered,
  loadDiscovered,
  saveDiscovered,
  searchDiscovered,
} from "./discover.ts";
import { runTui } from "./tui.ts";

export const VERSION = "0.3.0";

const HELP = `isowho ${VERSION} — every Linux ISO, official + niche sources

Usage:
  isowho [query]                 TUI: search, resolve, download (TTY only)
  isowho list [--all] [--family F] [--json]
  isowho search <query> [--all] [--json]
  isowho discover [query] [--json] [--limit N]
                                 DistroWatch discovery cache (names only)
  isowho discover update [--homepages] [--limit N]
                                 refresh discovery cache from DistroWatch
  isowho resolve <id> [--json]   fetch official checksum file, pin version+sha256
  isowho get <id> [--via wget|print] [--dir DIR]
                                 resolve, then download with wget -c
                                 (resumes partials; checksum pinned)
  isowho verify <id> <file>      compare a downloaded ISO against official sha256
  isowho open <id>               open the official download page
  isowho sync [--json]           resolve the whole catalog into the cache
  isowho doctor [--json]
  isowho --help | --version

Catalog: ${CATALOG.length} downloadable ISOs · families: ${FAMILIES.join(", ")}
Env: ISOWHO_DIR (download dir, default ~/Downloads/isos), ISOWHO_CACHE, NO_COLOR
Exit codes: 0 ok · 1 error · 2 usage · 3 checksum mismatch`;

function fail(message: string, code = 1, json = false): never {
  if (json) console.error(JSON.stringify({ error: message }));
  else console.error(`isowho: ${message}`);
  process.exit(code);
}

function printResolved(r: Resolved): void {
  console.log(`file    ${r.filename}`);
  if (r.version) console.log(`version ${r.version}`);
  console.log(`size    ${formatSize(r.size)}`);
  const sum = r.checksum ?? r.sha256;
  if (sum) console.log(`${(r.checksumAlgo ?? "sha256").padEnd(8)}${sum}`);
  console.log(`url     ${r.url}`);
  console.log(`source  ${r.source}`);
}

function noResolverMessage(id: string): string {
  const d = findDiscovered(id, loadDiscovered()?.distros ?? []);
  if (!d) return `unknown ISO "${id}" — try: isowho list`;
  return `no ISO resolver for "${id}" yet — DistroWatch #${d.rank} ${d.name} (${d.distrowatch}); try 'isowho open ${id}' or 'isowho discover'`;
}

async function main(argv: string[]): Promise<void> {
  const json = argv.includes("--json");
  const args = argv.filter((a) => a !== "--json");
  const [cmd, ...rest] = args;

  if (cmd === "--help" || cmd === "-h" || cmd === "help") {
    console.log(HELP);
    return;
  }
  if (cmd === "--version" || cmd === "-V") {
    console.log(VERSION);
    return;
  }

  if (!cmd || !["list", "search", "discover", "resolve", "get", "verify", "open", "sync", "doctor"].includes(cmd)) {
    if (process.stdout.isTTY && process.stdin.isTTY) {
      await runTui(args.join(" "));
      return;
    }
    if (!cmd) {
      console.log(HELP);
      return;
    }
    // Non-TTY query = plain search, script-friendly.
    const hits = searchCatalog(args.join(" "));
    if (json) console.log(JSON.stringify(hits.map(({ resolve, ...e }) => e), null, 2));
    else for (const e of hits) console.log(`${e.id.padEnd(16)} ${e.name} (${e.family} · ${e.desktop} · ${e.arch})`);
    if (hits.length === 0) process.exit(1);
    return;
  }

  if (cmd === "discover") {
    const update = rest[0] === "update";
    const flags = update ? rest.slice(1) : rest;
    const homepages = flags.includes("--homepages");
    const limitIdx = flags.indexOf("--limit");
    const limit = limitIdx >= 0 ? Number(flags[limitIdx + 1]) : undefined;
    if (limitIdx >= 0 && (!Number.isFinite(limit) || limit! <= 0))
      fail("--limit expects a positive number", 2, json);

    if (update) {
      try {
        const cache = await fetchDiscovered({ homepages, limit });
        saveDiscovered(cache);
        const withHome = cache.distros.filter((d) => d.homepage).length;
        if (json)
          console.log(
            JSON.stringify(
              { fetchedAt: cache.fetchedAt, count: cache.count, homepages: withHome, path: discoverCachePath() },
              null,
              2,
            ),
          );
        else
          console.log(
            `✓ updated ${cache.count} DistroWatch distros${homepages ? ` (${withHome} homepages)` : ""} → ${discoverCachePath()}`,
          );
      } catch (err) {
        fail((err as Error).message, 1, json);
      }
      return;
    }

    const query = flags
      .filter((a, i) =>
        a !== "--homepages" &&
        a !== "--all" &&
        a !== "--limit" &&
        (limitIdx < 0 || i !== limitIdx + 1),
      )
      .join(" ");
    let cache = loadDiscovered();
    if (!cache) {
      try {
        cache = await fetchDiscovered();
        saveDiscovered(cache);
      } catch (err) {
        fail(
          `no discovery cache (${discoverCachePath()}) and fetch failed: ${(err as Error).message}`,
          1,
          json,
        );
      }
    }
    const cap = limit ?? (query ? 25 : 40);
    const hits = searchDiscovered(query, cache.distros).slice(0, cap);
    if (json) {
      console.log(
        JSON.stringify(hits.map((d) => ({ ...d, resolver: catalogMatch(d) ?? null })), null, 2),
      );
    } else {
      if (hits.length === 0) {
        console.log(`no DistroWatch distro matches "${query}"`);
        process.exit(1);
      }
      for (const d of hits) {
        const iso = catalogMatch(d);
        const desc = d.description.length > 88 ? d.description.slice(0, 85) + "..." : d.description;
        console.log(
          `#${String(d.rank).padEnd(4)} ${d.id.padEnd(16)} ${d.name.padEnd(24)} ${iso ? `iso:${iso}` : "no ISO resolver"}  ${desc}`,
        );
      }
      console.log(
        `\n${hits.length} of ${cache.count} DistroWatch distros · 'iso:<id>' = downloadable via isowho`,
      );
      if (!query && cache.count > hits.length)
        console.log(`narrow with: isowho discover <query> · refresh with: isowho discover update`);
    }
    return;
  }

  if (cmd === "list" || cmd === "search") {
    const all = rest.includes("--all");
    const clean = rest.filter((a) => a !== "--all");
    const famIdx = clean.indexOf("--family");
    const family = famIdx >= 0 ? clean[famIdx + 1] : undefined;
    const args2 = famIdx >= 0 ? clean.filter((_, i) => i !== famIdx && i !== famIdx + 1) : clean;
    const query = cmd === "search" ? args2.join(" ") : "";
    const hits = searchCatalog(query, family);
    const cache = loadCache();
    const discovered = all ? loadDiscovered() : undefined;
    const extra = discovered
      ? searchDiscovered(query, discovered.distros)
          .filter((d) => !catalogMatch(d))
          .slice(0, 25)
      : [];
    if (json) {
      console.log(
        JSON.stringify(
          all
            ? {
                catalog: hits.map(({ resolve, ...e }) => ({ ...e, resolved: cache[e.id] ?? null })),
                discovered: extra.map((d) => ({ ...d, hasIsoResolver: false })),
              }
            : hits.map(({ resolve, ...e }) => ({ ...e, resolved: cache[e.id] ?? null })),
          null,
          2,
        ),
      );
    } else {
      for (const e of hits) {
        const r = cache[e.id];
        console.log(
          `${r ? "✓" : "○"} ${e.id.padEnd(16)} ${e.name.padEnd(28)} ${e.family.padEnd(12)} ${e.desktop.padEnd(12)} ${e.arch}${r ? `  ${r.filename} (${formatSize(r.size)})` : ""}`,
        );
      }
      console.log(`\n${hits.length} ISOs · ✓ = resolved (version+sha256 pinned)`);
      if (all) {
        if (!discovered)
          console.log(`no DistroWatch cache — run 'isowho discover update' for ~1,250 extra names`);
        else {
          for (const d of extra)
            console.log(`· #${String(d.rank).padEnd(4)} ${d.id.padEnd(16)} ${d.name} — no ISO resolver yet`);
          console.log(`${extra.length} discovered (of ${discovered.count} on DistroWatch) · no ISO resolver yet`);
        }
      }
    }
    if (hits.length === 0 && extra.length === 0) process.exit(1);
    return;
  }

  if (cmd === "doctor") {
    const cache = loadCache();
    const discovered = loadDiscovered();
    const checks = {
      version: VERSION,
      catalog: CATALOG.length,
      families: FAMILIES,
      discovery: discovered?.count ?? 0,
      discoveryUpdatedAt: discovered?.fetchedAt ?? null,
      resolvedCached: Object.keys(cache).length,
      cacheDir: cacheDir(),
      downloadDir: downloadDir(),
      wget: which("wget"),
    };
    if (json) console.log(JSON.stringify(checks, null, 2));
    else {
      console.log(`isowho ${VERSION}`);
      console.log(`catalog:   ${checks.catalog} ISOs (${FAMILIES.join(", ")})`);
      if (discovered) console.log(`discovery: ${checks.discovery} DistroWatch names (${discoverCachePath()})`);
      console.log(`resolved:  ${checks.resolvedCached} cached in ${checks.cacheDir}`);
      console.log(`downloads: ${checks.downloadDir}`);
      console.log(`wget:      ${checks.wget ?? "not found (needed for get)"}`);
    }
    if (!checks.wget) process.exit(1);
    return;
  }

  if (cmd === "sync") {
    const results: { id: string; ok: boolean; filename?: string; error?: string }[] = [];
    for (const entry of CATALOG) {
      try {
        const r = await resolveAndCache(entry);
        results.push({ id: entry.id, ok: true, filename: r.filename });
        if (!json) console.log(`✓ ${entry.id.padEnd(16)} ${r.filename}`);
      } catch (err) {
        results.push({ id: entry.id, ok: false, error: (err as Error).message });
        if (!json) console.log(`✗ ${entry.id.padEnd(16)} ${(err as Error).message}`);
      }
    }
    if (json) console.log(JSON.stringify(results, null, 2));
    else console.log(`\n${results.filter((r) => r.ok).length}/${results.length} resolved`);
    if (results.some((r) => !r.ok)) process.exit(1);
    return;
  }

  const entry = rest[0] ? findEntry(rest[0]) : undefined;
  if (!entry) fail(noResolverMessage(rest[0] ?? ""), 2, json);

  if (cmd === "open") {
    const d = findDiscovered(rest[0], loadDiscovered()?.distros ?? []);
    const url = entry.homepage ?? d?.homepage ?? d?.distrowatch;
    if (!url) fail(`no homepage for "${rest[0]}"`, 2, json);
    const opener = which("xdg-open") ?? which("open");
    if (!opener) fail("no xdg-open/open found", 1, json);
    Bun.spawn([opener, url], { stdout: "ignore", stderr: "ignore" });
    console.log(url);
    return;
  }

  if (cmd === "resolve") {
    try {
      const r = await resolveAndCache(entry);
      if (json) console.log(JSON.stringify(r, null, 2));
      else printResolved(r);
    } catch (err) {
      fail((err as Error).message, 1, json);
    }
    return;
  }

  if (cmd === "verify") {
    const file = rest[1];
    if (!file || !existsSync(file)) fail(`file not found: ${file ?? ""}`, 2, json);
    try {
      const r = loadCache()[entry.id] ?? (await resolveAndCache(entry));
      const expected = r.checksum ?? r.sha256;
      if (!expected) fail(`${entry.id} publishes no checksum to verify against`, 1, json);
      const algo = r.checksumAlgo ?? "sha256";
      const actual = await hashFile(file, algo);
      const ok = actual === expected;
      if (json)
        console.log(JSON.stringify({ id: entry.id, file, algo, expected, actual, ok }, null, 2));
      else {
        console.log(`expected ${expected} (${algo})`);
        console.log(`actual   ${actual}`);
        console.log(ok ? `✓ checksum matches official ${algo}` : "✗ MISMATCH — do not boot this ISO");
      }
      if (!ok) process.exit(3);
    } catch (err) {
      fail((err as Error).message, 1, json);
    }
    return;
  }

  if (cmd === "get") {
    const viaIdx = rest.indexOf("--via");
    const dirIdx = rest.indexOf("--dir");
    const dir = dirIdx >= 0 ? rest[dirIdx + 1] : downloadDir();
    let via = (viaIdx >= 0 ? rest[viaIdx + 1] : undefined) as Via | undefined;
    if (via && !["wget", "print"].includes(via))
      fail(`--via must be wget|print`, 2, json);
    if (!via) via = "wget";
    try {
      const r = await resolveAndCache(entry);
      const command = buildDownloadCommand(r, "wget", dir);
      if (via === "print") {
        if (json) console.log(JSON.stringify({ ...r, command }, null, 2));
        else {
          printResolved(r);
          console.log(`\n${command.map((c) => (/\s/.test(c) ? `'${c}'` : c)).join(" ")}`);
        }
        return;
      }
      if (via === "wget") mkdirSync(dir, { recursive: true });
      if (!json) {
        printResolved(r);
        console.log(`\n→ ${command.join(" ")}`);
      }
      const proc = Bun.spawn(command, { stdout: "inherit", stderr: "inherit" });
      const code = await proc.exited;
      if (code !== 0) fail(`${command[0]} exited ${code}`, 1, json);
      if (json) console.log(JSON.stringify({ ...r, via, downloaded: true }, null, 2));
      else console.log(`✓ downloaded — verify: isowho verify ${entry.id} ${dir}/${r.filename}`);
    } catch (err) {
      fail((err as Error).message, 1, json);
    }
    return;
  }
}

if (import.meta.main) {
  main(process.argv.slice(2)).catch((err) => fail((err as Error).message));
}
