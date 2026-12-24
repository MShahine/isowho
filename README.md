<div align="center">

# isowho

**Every Linux ISO in your terminal — official sources only, sha256 pinned before download.**

![version](https://img.shields.io/badge/version-0.1.0-FF6B1A) ![license](https://img.shields.io/badge/license-MIT-028391) ![bun](https://img.shields.io/badge/Bun-zero_deps-16191F) ![TUI+CLI](https://img.shields.io/badge/TUI%2BCLI-museum-FAEBC8)

</div>

![isowho TUI](docs/assets/tui.png)

You want a fresh ISO. The distro site wants you to click through three
pages, pick a mirror, and trust that the file you got is the file they
published. isowho skips the ceremony: search 26 official ISOs from the
terminal, resolve the current version against the distro's **own checksum
file**, and hand the download to
[grabr-rust](https://github.com/LinuxCTRL/grabr) with the sha256 pinned —
so the checksum is verified when the download completes, not whenever you
remember to check.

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
[Bun](https://bun.sh) to build; downloads use `grabr-rust` if present,
else `curl`.

> The one-liner goes live once the repo is pushed to GitHub.

## Quickstart

```sh
isowho                    # TUI: type to search, Enter downloads
isowho search kde         # plain search (scripts, pipes)
isowho resolve arch       # pin current version + sha256 from official sums
isowho get ubuntu         # resolve + queue in grabr-rust, sha256 pinned
isowho get kali --via curl --dir ~/isos
isowho verify debian ~/Downloads/isos/debian-13.8.0-amd64-netinst.iso
isowho sync               # resolve the whole catalog into the cache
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
| Stable "current" URL + checksum | openSUSE Tumbleweed |
| Official JSON manifest | Tails |

Both checksum formats distros publish are parsed
(`<hash>  <file>` and `SHA256 (<file>) = <hash>`), the newest matching ISO
wins, and a freshly-created empty version directory falls through to the
previous one instead of breaking. If a distro doesn't publish a parseable
checksum, it doesn't ship in the catalog — no checksum, no entry.

Resolved results cache in `~/.cache/isowho/resolved.json`; the TUI marks
resolved entries ✓.

## TUI keys

| Key | Action |
|---|---|
| type | search as you type |
| ↑ / ↓ | move |
| Tab | cycle family filter (Debian, Arch, Red Hat, …) |
| R | resolve selected (official checksum fetch, async + spinner) |
| Enter | get: resolve if needed, queue in grabr-rust (curl fallback), popup on done |
| C | copy ISO URL |
| O | open official download page |
| Esc | clear search, then quit |

Uppercase commands, lowercase types into search — searching `arch` or
`cachy` never triggers resolve/copy/open by accident. `NO_COLOR` respected.

## Commands

| Command | What |
|---|---|
| `list [--family F] [--json]` | catalog, ✓ = resolved |
| `search <query> [--json]` | search name / desktop / family / arch |
| `resolve <id> [--json]` | fetch official sums, pin version + sha256 + size |
| `get <id> [--via grabr\|curl\|print] [--dir DIR]` | resolve, then download |
| `verify <id> <file>` | sha256 a local ISO vs official (exit 3 on mismatch) |
| `open <id>` | official download page |
| `sync [--json]` | resolve all 26, report failures honestly |
| `doctor [--json]` | catalog, cache, grabr-rust/curl presence |

Environment: `ISOWHO_DIR` (default `~/Downloads/isos`), `ISOWHO_CACHE`,
`NO_COLOR`. Exit codes: 0 ok · 1 error · 2 usage · 3 checksum mismatch.

![isowho doctor](docs/assets/doctor.png)

## Catalog

Ubuntu Desktop/Server LTS, Kubuntu, Xubuntu, Lubuntu, Debian netinst +
DVD-1, Linux Mint Cinnamon/MATE/Xfce, Arch, CachyOS, Fedora Workstation +
KDE, Rocky boot + DVD, AlmaLinux minimal, openSUSE Tumbleweed, Kali
installer + everything, Alpine standard + extended, Void Xfce + base,
Gentoo minimal, Tails. x86_64/amd64 first; other arches when a distro's
official sums make them trivial to add.

## Honest limits

- Resolving needs network (official mirrors); search/list work offline
  from the built-in catalog + cache.
- Checksums prove the file matches what the mirror published; they are
  not a substitute for the distro's GPG signature where one exists.
- `get --via curl` does not auto-verify — it prints the `verify` command.
  grabr-rust verifies on completion because the sha256 is pinned at queue
  time.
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
