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
  sha256File,
  which,
  type Resolved,
  type Via,
} from "./core.ts";
import { runTui } from "./tui.ts";

export const VERSION = "0.1.0";

const HELP = `isowho ${VERSION} — every Linux ISO, official sources only

Usage:
  isowho [query]                 TUI: search, resolve, download (TTY only)
  isowho list [--family F] [--json]
  isowho search <query> [--json]
  isowho resolve <id> [--json]   fetch official checksum file, pin version+sha256
  isowho get <id> [--via grabr|curl|print] [--dir DIR]
                                 resolve, then download (grabr-rust default,
                                 sha256 pinned + verified; curl fallback)
  isowho verify <id> <file>      compare a downloaded ISO against official sha256
  isowho open <id>               open the official download page
  isowho sync [--json]           resolve the whole catalog into the cache
  isowho doctor [--json]
  isowho --help | --version

Catalog: ${CATALOG.length} ISOs · families: ${FAMILIES.join(", ")}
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
  console.log(`sha256  ${r.sha256}`);
  console.log(`url     ${r.url}`);
  console.log(`source  ${r.source}`);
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

  if (!cmd || !["list", "search", "resolve", "get", "verify", "open", "sync", "doctor"].includes(cmd)) {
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

  if (cmd === "list" || cmd === "search") {
    const famIdx = rest.indexOf("--family");
    const family = famIdx >= 0 ? rest[famIdx + 1] : undefined;
    const query =
      cmd === "search"
        ? rest
            .filter((a, i) => famIdx < 0 || (a !== "--family" && i !== famIdx + 1))
            .join(" ")
        : "";
    const hits = searchCatalog(query, family);
    const cache = loadCache();
    if (json) {
      console.log(
        JSON.stringify(
          hits.map(({ resolve, ...e }) => ({ ...e, resolved: cache[e.id] ?? null })),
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
    }
    if (hits.length === 0) process.exit(1);
    return;
  }

  if (cmd === "doctor") {
    const cache = loadCache();
    const checks = {
      version: VERSION,
      catalog: CATALOG.length,
      families: FAMILIES,
      resolvedCached: Object.keys(cache).length,
      cacheDir: cacheDir(),
      downloadDir: downloadDir(),
      grabrRust: which("grabr-rust"),
      curl: which("curl"),
    };
    if (json) console.log(JSON.stringify(checks, null, 2));
    else {
      console.log(`isowho ${VERSION}`);
      console.log(`catalog:   ${checks.catalog} ISOs (${FAMILIES.join(", ")})`);
      console.log(`resolved:  ${checks.resolvedCached} cached in ${checks.cacheDir}`);
      console.log(`downloads: ${checks.downloadDir}`);
      console.log(`grabr-rust: ${checks.grabrRust ?? "not found (curl fallback)"}`);
      console.log(`curl:       ${checks.curl ?? "not found"}`);
    }
    if (!checks.grabrRust && !checks.curl) process.exit(1);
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
  if (!entry) fail(`unknown ISO "${rest[0] ?? ""}" — try: isowho list`, 2, json);

  if (cmd === "open") {
    const opener = which("xdg-open") ?? which("open");
    if (!opener) fail("no xdg-open/open found", 1, json);
    Bun.spawn([opener, entry.homepage], { stdout: "ignore", stderr: "ignore" });
    console.log(entry.homepage);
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
      const actual = await sha256File(file);
      const ok = actual === r.sha256;
      if (json)
        console.log(JSON.stringify({ id: entry.id, file, expected: r.sha256, actual, ok }, null, 2));
      else {
        console.log(`expected ${r.sha256}`);
        console.log(`actual   ${actual}`);
        console.log(ok ? "✓ checksum matches official sha256" : "✗ MISMATCH — do not boot this ISO");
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
    if (via && !["grabr", "curl", "print"].includes(via))
      fail(`--via must be grabr|curl|print`, 2, json);
    if (!via) via = which("grabr-rust") ? "grabr" : "curl";
    try {
      const r = await resolveAndCache(entry);
      const command = buildDownloadCommand(r, via === "print" ? "grabr" : via, dir);
      if (via === "print") {
        if (json) console.log(JSON.stringify({ ...r, command }, null, 2));
        else {
          printResolved(r);
          console.log(`\n${command.map((c) => (/\s/.test(c) ? `'${c}'` : c)).join(" ")}`);
        }
        return;
      }
      if (via === "curl") mkdirSync(dir, { recursive: true });
      if (!json) {
        printResolved(r);
        console.log(`\n→ ${command.join(" ")}`);
      }
      const proc = Bun.spawn(command, {
        stdout: via === "curl" ? "inherit" : "pipe",
        stderr: via === "curl" ? "inherit" : "pipe",
      });
      const code = await proc.exited;
      if (code !== 0) fail(`${command[0]} exited ${code}`, 1, json);
      if (json) console.log(JSON.stringify({ ...r, via, queued: via === "grabr" }, null, 2));
      else if (via === "grabr")
        console.log(`✓ queued in grabr-rust — sha256 pinned, verified on completion`);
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
