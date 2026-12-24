import { describe, expect, test } from "bun:test";
import { CATALOG, findEntry, searchCatalog } from "../src/catalog.ts";
import {
  buildDownloadCommand,
  compareVersions,
  parseListing,
  parseSums,
  resolveEntry,
} from "../src/core.ts";
import { handleKey, initialState, render, visibleEntries } from "../src/tui.ts";

const HASH = "a".repeat(64);
const HASH2 = "b".repeat(64);

describe("catalog", () => {
  test("broad, unique ids, official https sources", () => {
    expect(CATALOG.length).toBeGreaterThanOrEqual(20);
    expect(new Set(CATALOG.map((e) => e.id)).size).toBe(CATALOG.length);
    for (const e of CATALOG) {
      expect(e.homepage.startsWith("https://")).toBe(true);
      const spec = JSON.stringify(e.resolve);
      expect(spec).toContain("https://");
      expect(spec).not.toContain("http://");
    }
  });
  test("search finds by name, desktop, family", () => {
    expect(searchCatalog("arch")[0].id).toBe("arch");
    expect(searchCatalog("kde").map((e) => e.id)).toContain("kubuntu");
    expect(searchCatalog("", "Arch").map((e) => e.id)).toContain("cachyos");
    expect(findEntry("ubuntu")?.name).toContain("Ubuntu");
    expect(searchCatalog("zzzznope")).toEqual([]);
  });
});

describe("parsers", () => {
  test("plain and paren checksum formats, with sizes", () => {
    const sums = parseSums(
      [
        `${HASH}  archlinux-2026.12.01-x86_64.iso`,
        `${HASH2} *ubuntu-26.04-desktop-amd64.iso`,
        `# Rocky-9-latest-x86_64-boot.iso: 12345 bytes`,
        `SHA256 (Rocky-9-latest-x86_64-boot.iso) = ${HASH}`,
        "not a checksum line",
      ].join("\n"),
    );
    expect(sums).toHaveLength(3);
    expect(sums[2]).toEqual({
      filename: "Rocky-9-latest-x86_64-boot.iso",
      sha256: HASH,
      size: 12345,
    });
  });
  test("listing hrefs, version compare", () => {
    expect(
      parseListing(
        '<a href="../">..</a><a href="?C=N">n</a><a href="./22.3/">22.3</a><a href="https://x.test/">x</a>',
      ),
    ).toEqual(["22.3/"]);
    expect(compareVersions("22.3", "9.9")).toBeGreaterThan(0);
    expect(compareVersions("261123", "261122")).toBeGreaterThan(0);
  });
});

describe("resolver (fake fetch)", () => {
  test("sums kind picks newest matching ISO only", async () => {
    const entry = findEntry("ubuntu")!;
    const fetchText = async (url: string) => {
      if (url === "https://releases.ubuntu.com/")
        return '<a href="24.04/">a</a><a href="25.10/">b</a><a href="26.04/">c</a><a href="26.10/">d</a>';
      if (url.endsWith("26.04/SHA256SUMS"))
        return [
          `${HASH} *ubuntu-26.04.1-desktop-amd64.iso`,
          `${HASH2} *ubuntu-26.04.2-desktop-amd64.iso`,
          `${HASH} *ubuntu-26.04.2-live-server-amd64.iso`,
        ].join("\n");
      throw new Error(`unexpected ${url}`);
    };
    const r = await resolveEntry(entry, fetchText);
    expect(r.filename).toBe("ubuntu-26.04.2-desktop-amd64.iso");
    expect(r.sha256).toBe(HASH2);
    expect(r.url).toContain("26.04/ubuntu-26.04.2-desktop-amd64.iso");
  });

  test("version-dirs falls through an empty newest dir", async () => {
    const entry = findEntry("mint-cinnamon")!;
    const fetchText = async (url: string) => {
      if (url.endsWith("/stable/"))
        return '<a href="22.2/">a</a><a href="22.3/">b</a><a href="27/">stray</a>';
      if (url.includes("/27/")) throw new Error("HTTP 404");
      if (url.endsWith("22.3/sha256sum.txt"))
        return `${HASH}  linuxmint-22.3-cinnamon-64bit.iso\n${HASH2}  linuxmint-22.3-mate-64bit.iso`;
      throw new Error(`unexpected ${url}`);
    };
    const r = await resolveEntry(entry, fetchText);
    expect(r.filename).toBe("linuxmint-22.3-cinnamon-64bit.iso");
    expect(r.version).toBe("22.3");
  });

  test("listing + .sha256 suffix (alpine)", async () => {
    const entry = findEntry("alpine")!;
    const fetchText = async (url: string) => {
      if (url.endsWith(".sha256"))
        return `${HASH}  alpine-standard-3.25.1-x86_64.iso`;
      return '<a href="alpine-standard-3.25.0-x86_64.iso">a</a><a href="alpine-standard-3.25.1-x86_64.iso">b</a><a href="alpine-extended-3.25.1-x86_64.iso">c</a>';
    };
    const r = await resolveEntry(entry, fetchText);
    expect(r.filename).toBe("alpine-standard-3.25.1-x86_64.iso");
    expect(r.sha256).toBe(HASH);
  });

  test("fedora versioned CHECKSUM filename via listing", async () => {
    const entry = findEntry("fedora")!;
    const fetchText = async (url: string) => {
      if (url.endsWith("/releases/"))
        return '<a href="43/">a</a><a href="44/">b</a>';
      if (url.endsWith("/iso/"))
        return '<a href="./Fedora-Workstation-44-1.7-x86_64-CHECKSUM">c</a>';
      if (url.endsWith("-CHECKSUM"))
        return `# Fedora-Workstation-Live-44-1.7.x86_64.iso: 2851612672 bytes\nSHA256 (Fedora-Workstation-Live-44-1.7.x86_64.iso) = ${HASH}`;
      throw new Error(`unexpected ${url}`);
    };
    const r = await resolveEntry(entry, fetchText);
    expect(r.filename).toBe("Fedora-Workstation-Live-44-1.7.x86_64.iso");
    expect(r.size).toBe(2851612672);
  });
});

describe("download command", () => {
  const resolved = {
    id: "arch",
    filename: "archlinux-x86_64.iso",
    url: "https://example.test/archlinux-x86_64.iso",
    sha256: HASH,
    source: "https://example.test/sha256sums.txt",
    resolvedAt: "2026-12-24T00:00:00Z",
  };
  test("grabr pins category + sha256", () => {
    expect(buildDownloadCommand(resolved, "grabr", "/tmp/isos")).toEqual([
      "grabr-rust", "add", resolved.url,
      "--category", "iso", "--name", "archlinux-x86_64.iso",
      "--sha256", HASH, "--output", "/tmp/isos",
    ]);
  });
  test("curl fallback", () => {
    const cmd = buildDownloadCommand(resolved, "curl", "/tmp/isos");
    expect(cmd[0]).toBe("curl");
    expect(cmd).toContain("/tmp/isos/archlinux-x86_64.iso");
  });
});

describe("tui", () => {
  test("render shows catalog, chips, detail", () => {
    const state = initialState("arch");
    const frame = render(state, 112, 34);
    expect(frame).toContain("ISOWHO");
    expect(frame).toContain("Arch Linux");
    expect(frame).toContain("get via grabr");
  });
  test("typing searches, uppercase commands, tab cycles family", () => {
    const state = initialState();
    for (const k of "cachy") handleKey(state, k);
    expect(state.query).toBe("cachy");
    expect(visibleEntries(state)[0].id).toBe("cachyos");
    expect(handleKey(state, "R").type).toBe("resolve");
    handleKey(state, "\x1b"); // clears query
    expect(state.query).toBe("");
    handleKey(state, "\t");
    expect(state.family).not.toBeNull();
    handleKey(state, "\x1b[B");
    expect(state.selected).toBe(1);
  });
});
