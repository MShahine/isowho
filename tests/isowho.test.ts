import { describe, expect, test } from "bun:test";
import { CATALOG, findEntry, searchCatalog } from "../src/catalog.ts";
import {
  buildDownloadCommand,
  compareVersions,
  parseListing,
  parseSums,
  resolveEntry,
} from "../src/core.ts";
import {
  catalogMatch,
  parseDistroWatchHomepage,
  parseDistroWatchSearch,
  searchDiscovered,
} from "../src/discover.ts";
import { fitLine, handleKey, initialState, render, visibleEntries, visibleWidth } from "../src/tui.ts";

const HASH = "a".repeat(64);
const HASH2 = "b".repeat(64);

describe("catalog", () => {
  test("broad, unique ids, official https sources", () => {
    expect(CATALOG.length).toBeGreaterThanOrEqual(70);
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
    for (const id of ["omarchy","pond","luma","voyager","butterbian","bluefin","bazzite","aurora"])
      expect(findEntry(id)?.id).toBe(id);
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
  test("wget -c resumes into the resolved filename", () => {
    expect(buildDownloadCommand(resolved, "wget", "/tmp/isos")).toEqual([
      "wget", "-c", "-O", "/tmp/isos/archlinux-x86_64.iso", resolved.url,
    ]);
  });
});

describe("niche resolvers (fake fetch)", () => {
  test("github-latest omarchy", async () => {
    const r = await resolveEntry(findEntry("omarchy")!, async (url) => {
      if (url.includes("api.github.com")) return JSON.stringify({ tag_name: "v4.6.3" });
      if (url.endsWith(".sha256")) return `${HASH}  omarchy-4.6.3-x86.iso`;
      throw new Error(url);
    });
    expect(r.filename).toBe("omarchy-4.6.3-x86.iso");
    expect(r.version).toBe("4.6.3");
    expect(r.sha256).toBe(HASH);
  });
  test("embedded-json luma picks newest nightly", async () => {
    const page = [
      String.raw`"filename":"luma-nightly-20261214.1.iso","bytes":100,"sha256":"${HASH2}","visibility":"public","url":"/get/nightly/luma-nightly-20261214.1"`,
      String.raw`"filename":"luma-nightly-20261223.1.iso","bytes":200,"sha256":"${HASH}","visibility":"public","url":"/get/nightly/luma-nightly-20261223.1"`,
      String.raw`\"filename\":\"luma-nightly-20261223.2.iso\",\"bytes\":300,\"sha256\":\"${HASH2}\",\"visibility\":\"public\",\"url\":\"/get/aarch64/nightly/luma-nightly-20261223.2\"`,
    ].join(" ");
    const r = await resolveEntry(findEntry("luma")!, async () => page);
    expect(r.filename).toBe("luma-nightly-20261223.1.iso");
    expect(r.url).toBe("https://simplyluma.com/get/nightly/luma-nightly-20261223.1");
    expect(r.size).toBe(200);
  });
  test("page voyager sha1, snap vs flatpak index", async () => {
    const page = `<a href="https://sourceforge.net/projects/voyagerlive/files/Voyager-26.04.1-lts-amd64.iso/download">snap</a>
      <a href="https://sourceforge.net/projects/voyagerlive/files/Voyager-26.04.1-lts-flatpak-amd64.iso/download">flat</a>
      SHA1: ${"a".repeat(40)} SHA1: ${"b".repeat(40)}`;
    const snap = await resolveEntry(findEntry("voyager")!, async () => page);
    expect(snap.filename).toBe("Voyager-26.04.1-lts-amd64.iso");
    expect(snap.checksumAlgo).toBe("sha1");
    expect(snap.checksum).toBe("a".repeat(40));
    const flat = await resolveEntry(findEntry("voyager-flatpak")!, async () => page);
    expect(flat.checksum).toBe("b".repeat(40));
  });
  test("listing butterbian absolute-path hrefs", async () => {
    const r = await resolveEntry(findEntry("butterbian")!, async (url) => {
      if (url.endsWith(".sha256")) return `${HASH}  butterbian-xfce-0.7.0-trixie-20261213.iso`;
      return '<a href="/butterbian-xfce-0.7.0-trixie-20261213.iso">iso</a><a href="/butterknife-0.5.1-trixie-20261213.iso">k</a>';
    });
    expect(r.filename).toBe("butterbian-xfce-0.7.0-trixie-20261213.iso");
    expect(r.url).toBe("https://get.butterbian.org/butterbian-xfce-0.7.0-trixie-20261213.iso");
  });
  test("redirect-iso pond", async () => {
    const r = await resolveEntry(findEntry("pond")!, async (url) => {
      if (url === "https://releases.butterfly.so/iso") return "pond-installer-0.1.7-x86_64.iso";
      if (url.endsWith(".sha256")) return `${HASH}  pond-installer-0.1.7-x86_64.iso`;
      throw new Error(url);
    });
    expect(r.filename).toBe("pond-installer-0.1.7-x86_64.iso");
    expect(r.version).toBe("0.1.7");
  });
  test("direct bazzite CHECKSUM", async () => {
    const r = await resolveEntry(findEntry("bazzite")!, async () => `${HASH}  bazzite-stable-amd64.iso`);
    expect(r.filename).toBe("bazzite-stable-amd64.iso");
    expect(r.sha256).toBe(HASH);
  });
  test("sourceforge net.sf.files sha256 + version dirs", async () => {
    const entry = findEntry("antix")!;
    const page = (version: string, file: string) =>
      `<script>var net.sf.files = ${JSON.stringify({
        [`antiX-${version}`]: { type: "d" },
        [file]: {
          type: "f",
          name: file,
          sha256: HASH,
          download_url: `https://sourceforge.net/projects/antix-linux/files/Final/antiX-${version}/${file}/download`,
        },
      })};</script>`;
    const fetchText = async (url: string) => {
      if (url.endsWith("/Final/") || url.endsWith("/Final/antiX-26.1"))
        return page("26.1", "antiX-26.1_x64-full.iso");
      if (url.endsWith(".iso/download"))
        return `${HASH}  antiX-26.1_x64-full.iso`;
      throw new Error(`unexpected ${url}`);
    };
    const r = await resolveEntry(entry, fetchText);
    expect(r.filename).toBe("antiX-26.1_x64-full.iso");
    expect(r.version).toBe("26.1");
    expect(r.sha256).toBe(HASH);
    expect(r.url).toContain("sourceforge.net/projects/antix-linux/files/");
  });
  test("page checksumHrefSuffix (nobara)", async () => {
    const html = `<a href="https://nobara-images.nobaraproject.org/Nobara-44-Desktop-2026-12-11.iso.sha256sum">sum</a>
      <a data-url="https://nobara-images.nobaraproject.org/Nobara-44-Desktop-2026-12-11.iso">iso</a>`;
    const r = await resolveEntry(findEntry("nobara")!, async (url) => {
      if (url.endsWith(".sha256sum")) return `${HASH}  Nobara-44-Desktop-2026-12-11.iso`;
      return html;
    });
    expect(r.filename).toBe("Nobara-44-Desktop-2026-12-11.iso");
    expect(r.sha256).toBe(HASH);
    expect(r.version).toBe("44");
  });
});

describe("distrowatch discovery", () => {
  const html = [
    `<b>1. <a href="cachyos">CachyOS</a> (1)</b><br>An Arch-based distro.<br><br>`,
    `<b>2. <a href="mx">MX Linux</a> (2)</b><br>A Debian-based &amp; fast distro.<br><br>`,
    `<b>3. <a href="popos">Pop!_OS</a> (3)</b><br>COSMIC desktop.<br><br>`,
  ].join("\n");
  const distros = parseDistroWatchSearch(html);

  test("parses rank, slug, name, description", () => {
    expect(distros).toHaveLength(3);
    expect(distros[0]).toEqual({
      id: "cachyos",
      name: "CachyOS",
      rank: 1,
      description: "An Arch-based distro.",
      distrowatch: "https://distrowatch.com/table.php?distribution=cachyos",
    });
    expect(distros[1].description).toBe("A Debian-based & fast distro.");
  });
  test("homepage parser", () => {
    expect(
      parseDistroWatchHomepage(
        '<th class="Info">Home Page</th><td class="Info"><a href="https://mxlinux.org/">MX</a></td>',
      ),
    ).toBe("https://mxlinux.org/");
    expect(parseDistroWatchHomepage("<html>no info</html>")).toBeUndefined();
  });
  test("search + catalog match", () => {
    expect(searchDiscovered("cachy", distros).map((d) => d.id)).toEqual(["cachyos"]);
    expect(searchDiscovered("", distros).map((d) => d.rank)).toEqual([1, 2, 3]);
    expect(catalogMatch(distros[0])).toBe("cachyos");
    expect(catalogMatch(distros[1])).toBe("mx");
    expect(catalogMatch(distros[2])).toBeUndefined();
  });
});

describe("tui", () => {
  test("render shows catalog, chips, detail", () => {
    const state = initialState("arch");
    const frame = render(state, 112, 34);
    expect(frame).toContain("ISOWHO");
    expect(frame).toContain("Arch Linux");
    expect(frame).toContain("get via wget -c");
  });
  test("every rendered line fits the terminal exactly (no wrap overlap)", () => {
    for (const [cols, rows] of [[112, 34], [80, 24], [60, 20], [200, 50]] as const) {
      const state = initialState();
      state.resolved["ubuntu"] = {
        id: "ubuntu", filename: "ubuntu-26.04.1-desktop-amd64.iso",
        url: "https://releases.ubuntu.com/26.04/ubuntu-26.04.1-desktop-amd64.iso",
        sha256: HASH, size: 6_000_000_000, version: "26.04.1",
        source: "https://releases.ubuntu.com/26.04/SHA256SUMS",
        resolvedAt: "2026-12-24T00:00:00Z",
      };
      state.popup = ["✓ downloaded with wget -c", "verify: isowho verify ubuntu <file>"];
      for (const line of render(state, cols, rows).split("\n"))
        expect(visibleWidth(line)).toBe(cols);
    }
    expect(visibleWidth(fitLine("\x1b[1mhello world this is long\x1b[0m", 5))).toBe(5);
    expect(visibleWidth(fitLine("hi", 5))).toBe(5);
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
