<div align="center">

# isowho

**Every Linux ISO in your terminal — official + niche sources, checksum pinned, `wget -c` download.**

![version](https://img.shields.io/badge/version-0.3.0-FF6B1A) ![license](https://img.shields.io/badge/license-MIT-028391) ![bun](https://img.shields.io/badge/Bun-zero_deps-16191F) ![TUI+CLI](https://img.shields.io/badge/TUI%2BCLI-museum-FAEBC8)

</div>

![isowho TUI](docs/assets/tui.png)

You want a fresh ISO. The distro site wants you to click through three
pages, pick a mirror, and trust that the file you got is the file they
published. isowho skips the ceremony: search 74 downloadable ISOs —
mainstream and niche — from the terminal, resolve the current version
against the project's **own checksum source**, and download with plain
`wget -c`, so a dropped connection resumes instead of restarting a 6 GB
ISO. A DistroWatch-backed `discover` cache adds ~1,250 more distro names
for browsing (clearly labelled as having no ISO resolver yet).

Part of the `*who` series: [ghwho](https://github.com/MShahine/ghwho)
(which GitHub account), envwho, pathwho, hackwho — same museum palette,
same doctor/`--json` shape.

## Install

```sh
curl -fsSL https://raw.githubusercontent.com/MShahine/isowho/main/install.sh | sh
```

Review first (recommended for any `curl | sh`):

```sh
curl -fsSL https://raw.githubusercontent.com/MShahine/isowho/main/install.sh -o install.sh
less install.sh && sh install.sh
```

Or from a clone: `./install.sh`. Builds a single binary at
`~/.local/bin/isowho`, adds it to PATH idempotently, no sudo. Requires
[Bun](https://bun.sh) to build and `wget` to download.

> The one-liner goes live once the repo is pushed to GitHub.

## Quickstart

```sh
isowho                    # TUI: type to search, Enter downloads
isowho search kde         # plain search (scripts, pipes)
isowho resolve arch       # pin current version + sha256 from official sums
isowho get ubuntu         # resolve + wget -c (resumes partials)
isowho get omarchy --dir ~/isos
isowho verify debian ~/Downloads/isos/debian-13.8.0-amd64-netinst.iso
isowho sync               # resolve the whole catalog into the cache
isowho discover popos     # find a distro in the DistroWatch cache
isowho discover update    # refresh the DistroWatch cache
isowho doctor
```

## How resolving works

Versions are **never hardcoded**. Each catalog entry knows where the
distro publishes truth, and `resolve` fetches it live:

| Source shape | Examples |
|---|---|
| Official checksum file (`SHA256SUMS`, `CHECKSUM`, `sha256sum.txt`) | Arch, Debian, Kali, Rocky, Alma |
| Version directories + sums file | Ubuntu LTS + flavors, Mint, Fedora |
| Directory listing + per-ISO `.sha256` | Alpine, CachyOS, Gentoo, Void |
| Stable "current" URL + checksum | openSUSE Tumbleweed, Bluefin, Bazzite, Aurora |
| Official JSON manifest | Tails |
| GitHub latest release + `.sha256` sidecar | Omarchy |
| Download page with embedded JSON records | Luma |
| Download page link + printed checksum | Voyager (SHA1) |
| Download page link + `.sha256sum` sidecar | Nobara |
| SourceForge `net.sf.files` embedded sha256 | MX Linux, antiX, Q4OS, SparkyLinux, Linux Lite, Peppermint |
| Stable URL serving the ISO + sidecar | Pond |
| Project download listing + `.sha256` | Butterbian / Butterknife |

Both checksum formats distros publish are parsed
(`<hash>  <file>` and `SHA256 (<file>) = <hash>`), the newest matching ISO
wins, and a freshly-created empty version directory falls through to the
previous one instead of breaking. Checksums are pinned wherever the
project publishes one; Voyager publishes SHA1 only, so it is labelled
SHA1 everywhere instead of pretending otherwise.

Resolved results cache in `~/.cache/isowho/resolved.json`; the TUI marks
resolved entries ✓.

## TUI keys

| Key | Action |
|---|---|
| type | search as you type |
| ↑ / ↓ | move |
| Tab | cycle family filter (Debian, Arch, Red Hat, …) |
| R | resolve selected (official checksum fetch, async + spinner) |
| Enter | get: resolve if needed, download with `wget -c`, popup on done |
| C | copy ISO URL |
| O | open official download page |
| Esc | clear search, then quit |

Uppercase commands, lowercase types into search — searching `arch` or
`cachy` never triggers resolve/copy/open by accident. `NO_COLOR` respected.

## Commands

| Command | What |
|---|---|
| `list [--all] [--family F] [--json]` | catalog, ✓ = resolved; `--all` adds cached discovery hits |
| `search <query> [--all] [--json]` | search name / desktop / family / arch |
| `discover [query] [--json] [--limit N]` | search DistroWatch discovery cache (auto-fetches once if empty) |
| `discover update [--homepages] [--limit N]` | refresh DistroWatch cache; `--homepages` fetches official home links |
| `resolve <id> [--json]` | fetch official sums, pin version + sha256 + size |
| `get <id> [--via wget\|print] [--dir DIR]` | resolve, then `wget -c` download |
| `verify <id> <file>` | sha256 a local ISO vs official (exit 3 on mismatch) |
| `open <id>` | official download page |
| `sync [--json]` | resolve the whole catalog, report failures honestly |
| `doctor [--json]` | catalog, cache, wget presence |

Environment: `ISOWHO_DIR` (default `~/Downloads/isos`), `ISOWHO_CACHE`,
`NO_COLOR`. Exit codes: 0 ok · 1 error · 2 usage · 3 checksum mismatch.

![isowho doctor](docs/assets/doctor.png)

## Catalog

Mainstream: Ubuntu Desktop/Server/Budgie/Edubuntu LTS, Kubuntu,
Xubuntu, Lubuntu, Debian netinst + DVD-1, Linux Mint Cinnamon/MATE/Xfce
+ LMDE, Zorin Core/Education/Lite, MX Linux Xfce + KDE, antiX full +
core, Q4OS Plasma + TDE, Arch, CachyOS, Fedora Workstation + KDE + 8
Spins (Xfce, LXQt, Cinnamon, MATE, i3, Sway, Budgie, COSMIC) +
Silverblue + Kinoite, CentOS Stream 9 boot + DVD, Rocky boot + DVD,
AlmaLinux minimal, Devuan netinstall/desktop/live, openSUSE Tumbleweed,
Kali installer + everything, Alpine standard + extended, Void Xfce +
base, Gentoo minimal, Tails.

Flavors & remixes: Peppermint OS, SparkyLinux, Linux Lite, Ultramarine
(Plasma + GNOME), Nobara (Desktop + Steam HTPC), Omarchy, Pond
(Butterfly), Luma nightly, Voyager 26.04 LTS (Snap + Flatpak),
Butterbian XFCE + Butterknife, Bluefin, Bazzite (KDE / GNOME / NVIDIA /
Steam Deck), Aurora (+ NVIDIA).
x86_64/amd64 first; other arches when a project's sums make them
trivial to add.

### Discovery cache (~1,250 distros, names only)

Inspired by the archived `devnyxie/distro-api` project, `discover` scrapes
DistroWatch's Linux search page for names, descriptions, popularity ranks
and (with `--homepages`) official home links from `table.php`. It caches
the result offline in `~/.cache/isowho/distrowatch.json`. DistroWatch
publishes **no ISO URLs or checksums**, so these entries are kept separate
from `CATALOG` and are never presented as downloadable: `discover` marks
which names already have an `iso:<id>` resolver, and `resolve` on the
others explains that no ISO resolver exists yet.

## Honest limits

- Resolving needs network (official mirrors); search/list work offline
  from the built-in catalog + cache, as does `discover` once its
  DistroWatch cache has been fetched.
- Discovery entries are metadata only (DistroWatch does not publish ISO
  URLs or checksums); only `CATALOG` entries can be resolved and downloaded.
- Checksums prove the file matches what the mirror published; they are
  not a substitute for the distro's GPG signature where one exists.
- `get` does not auto-verify after `wget -c` — run `isowho verify <id>
  <file>`; the checksum was pinned from the official source at resolve
  time. Voyager's published checksum is SHA1, weaker than SHA256.
- Mirror layouts change; `sync` reports per-distro failures instead of
  hiding them, and the resolver falls through empty version dirs.

## Development

```sh
bun test
bunx tsc --noEmit
python3 scripts/screenshots.py   # staged demo cache, real TUI capture
```

## License

MIT. ISO images are downloaded from each distro's official mirror at
runtime; nothing is bundled or redistributed.
