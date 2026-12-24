// isowho catalog — every entry resolves against the distro's own official
// source at runtime (checksum file, directory listing, release API or the
// project's download page), so versions are never hardcoded here and never
// go stale. Mainstream and niche distros alike; checksums pinned wherever
// the project publishes one (Voyager publishes SHA1 only — labelled so).

export type ResolveSpec =
  | {
      kind: "sums";
      /** Official checksum file (SHA256SUMS / CHECKSUM / sha256sum.txt). */
      sumsUrl: string;
      /** Base URL the ISO filenames in the sums file live under. */
      baseUrl: string;
      include: RegExp;
      exclude?: RegExp;
    }
  | {
      kind: "listing";
      listingUrl: string;
      include: RegExp;
      exclude?: RegExp;
      /** Fetch `<iso><suffix>` for the checksum, e.g. ".sha256". */
      checksumSuffix?: string;
      /** Or fetch this sums file next to the ISO. */
      sumsFile?: string;
    }
  | {
      kind: "version-dirs";
      indexUrl: string;
      /** Matches a directory name; capture group 1 is the version. */
      dirPattern: RegExp;
      /** "lts-even" keeps Ubuntu-style even-year .04 LTS dirs only. */
      pick?: "max" | "lts-even";
      /** Path under indexUrl for one version dir; {dir} and {version}. */
      pathTemplate: string;
      sumsFile?: string;
      checksumSuffix?: string;
      include: RegExp;
      exclude?: RegExp;
    }
  | {
      kind: "json-iso";
      /** Official JSON manifest listing target files with sha256 + size. */
      url: string;
    }
  | {
      kind: "direct";
      /** Stable "current" ISO URL that redirects to the real file. */
      url: string;
      checksumUrl: string;
    }
  | {
      kind: "github-latest";
      /** owner/repo whose latest release tag versions the ISO. */
      repo: string;
      /** ISO filename template; {version} = tag without leading v. */
      filenameTemplate: string;
      /** Base URL the ISO + `<iso>.sha256` live under. */
      baseUrl: string;
    }
  | {
      kind: "embedded-json";
      /** Official page embedding JSON image records (filename/sha256/url). */
      pageUrl: string;
      include: RegExp;
      /** Drop records whose url matches (e.g. other arches on the page). */
      excludeUrl?: RegExp;
      /** Origin prepended to relative record urls. */
      origin: string;
    }
  | {
      kind: "page";
      /** Official download page linking the ISO (and maybe a checksum). */
      pageUrl: string;
      /** Matches the ISO href on the page. */
      include: RegExp;
      /** Checksum printed on the page, capture group 1; nth match wins. */
      checksumPattern?: RegExp;
      checksumIndex?: number;
      checksumAlgo?: "sha256" | "sha1";
      /** Or fetch the sidecar `<iso><suffix>` linked on the page, e.g. ".sha256sum". */
      checksumHrefSuffix?: string;
    }
  | {
      kind: "sourceforge";
      /** Official SourceForge /files/ listing exposing `net.sf.files` sha256 metadata. */
      baseUrl: string;
      /** Path under /files/, e.g. "Final/Xfce/" or "stable/". */
      path?: string;
      /** If set, child dirs of `path` matching this pattern are tried newest-first. */
      dirPattern?: RegExp;
      include: RegExp;
      exclude?: RegExp;
    }
  | {
      kind: "redirect-iso";
      /** Stable URL serving the current ISO with a filename header. */
      url: string;
      /** Base URL where `<filename>.sha256` lives. */
      checksumBaseUrl: string;
    };

export interface IsoEntry {
  id: string;
  name: string;
  family: string;
  desktop: string;
  arch: string;
  homepage: string;
  blurb: string;
  resolve: ResolveSpec;
}

const ubuntuDirs = (
  flavor: string,
  include: RegExp,
): ResolveSpec => ({
  kind: "version-dirs",
  indexUrl:
    flavor === "ubuntu"
      ? "https://releases.ubuntu.com/"
      : `https://cdimage.ubuntu.com/${flavor}/releases/`,
  dirPattern: /^(\d+\.\d+)\/$/,
  pick: "lts-even",
  pathTemplate:
    flavor === "ubuntu" ? "{dir}" : "{dir}release/",
  sumsFile: "SHA256SUMS",
  include,
});

const fedoraSpin = (dir: string, include: RegExp): ResolveSpec => ({
  kind: "version-dirs",
  indexUrl: "https://download.fedoraproject.org/pub/fedora/linux/releases/",
  dirPattern: /^(\d+)\/$/,
  pathTemplate: `{dir}${dir}/x86_64/iso/`,
  sumsFile: "*CHECKSUM",
  include,
});

export const CATALOG: IsoEntry[] = [
  {
    id: "ubuntu",
    name: "Ubuntu Desktop (LTS)",
    family: "Debian",
    desktop: "GNOME",
    arch: "amd64",
    homepage: "https://ubuntu.com/download/desktop",
    blurb: "The default recommendation; latest LTS desktop.",
    resolve: ubuntuDirs("ubuntu", /^ubuntu-[\d.]+-desktop-amd64\.iso$/),
  },
  {
    id: "ubuntu-server",
    name: "Ubuntu Server (LTS)",
    family: "Debian",
    desktop: "Server",
    arch: "amd64",
    homepage: "https://ubuntu.com/download/server",
    blurb: "Latest LTS live-server installer.",
    resolve: ubuntuDirs("ubuntu", /^ubuntu-[\d.]+-live-server-amd64\.iso$/),
  },
  {
    id: "kubuntu",
    name: "Kubuntu (LTS)",
    family: "Debian",
    desktop: "KDE Plasma",
    arch: "amd64",
    homepage: "https://kubuntu.org/getkubuntu/",
    blurb: "Ubuntu with KDE Plasma.",
    resolve: ubuntuDirs("kubuntu", /^kubuntu-[\d.]+-desktop-amd64\.iso$/),
  },
  {
    id: "xubuntu",
    name: "Xubuntu (LTS)",
    family: "Debian",
    desktop: "Xfce",
    arch: "amd64",
    homepage: "https://xubuntu.org/download/",
    blurb: "Ubuntu with Xfce, light and fast.",
    resolve: ubuntuDirs("xubuntu", /^xubuntu-[\d.]+-desktop-amd64\.iso$/),
  },
  {
    id: "lubuntu",
    name: "Lubuntu (LTS)",
    family: "Debian",
    desktop: "LXQt",
    arch: "amd64",
    homepage: "https://lubuntu.me/downloads/",
    blurb: "Ubuntu with LXQt for older hardware.",
    resolve: ubuntuDirs("lubuntu", /^lubuntu-[\d.]+-desktop-amd64\.iso$/),
  },
  {
    id: "debian",
    name: "Debian (netinst)",
    family: "Debian",
    desktop: "Installer",
    arch: "amd64",
    homepage: "https://www.debian.org/download",
    blurb: "Small network installer, current stable.",
    resolve: {
      kind: "sums",
      sumsUrl:
        "https://cdimage.debian.org/debian-cd/current/amd64/iso-cd/SHA256SUMS",
      baseUrl: "https://cdimage.debian.org/debian-cd/current/amd64/iso-cd/",
      include: /^debian-[\d.]+-amd64-netinst\.iso$/,
    },
  },
  {
    id: "debian-dvd",
    name: "Debian (DVD-1)",
    family: "Debian",
    desktop: "Installer",
    arch: "amd64",
    homepage: "https://www.debian.org/CD/http-ftp/",
    blurb: "Full first DVD, installs offline.",
    resolve: {
      kind: "sums",
      sumsUrl:
        "https://cdimage.debian.org/debian-cd/current/amd64/iso-dvd/SHA256SUMS",
      baseUrl: "https://cdimage.debian.org/debian-cd/current/amd64/iso-dvd/",
      include: /^debian-[\d.]+-amd64-DVD-1\.iso$/,
    },
  },
  {
    id: "mint-cinnamon",
    name: "Linux Mint Cinnamon",
    family: "Debian",
    desktop: "Cinnamon",
    arch: "x86_64",
    homepage: "https://linuxmint.com/download.php",
    blurb: "Friendly desktop, Cinnamon edition.",
    resolve: {
      kind: "version-dirs",
      indexUrl: "https://mirrors.edge.kernel.org/linuxmint/stable/",
      dirPattern: /^(\d+(?:\.\d+)?)\/$/,
      pathTemplate: "{dir}",
      sumsFile: "sha256sum.txt",
      include: /^linuxmint-[\d.]+-cinnamon-64bit\.iso$/,
    },
  },
  {
    id: "mint-mate",
    name: "Linux Mint MATE",
    family: "Debian",
    desktop: "MATE",
    arch: "x86_64",
    homepage: "https://linuxmint.com/download.php",
    blurb: "Linux Mint, MATE edition.",
    resolve: {
      kind: "version-dirs",
      indexUrl: "https://mirrors.edge.kernel.org/linuxmint/stable/",
      dirPattern: /^(\d+(?:\.\d+)?)\/$/,
      pathTemplate: "{dir}",
      sumsFile: "sha256sum.txt",
      include: /^linuxmint-[\d.]+-mate-64bit\.iso$/,
    },
  },
  {
    id: "mint-xfce",
    name: "Linux Mint Xfce",
    family: "Debian",
    desktop: "Xfce",
    arch: "x86_64",
    homepage: "https://linuxmint.com/download.php",
    blurb: "Linux Mint, Xfce edition.",
    resolve: {
      kind: "version-dirs",
      indexUrl: "https://mirrors.edge.kernel.org/linuxmint/stable/",
      dirPattern: /^(\d+(?:\.\d+)?)\/$/,
      pathTemplate: "{dir}",
      sumsFile: "sha256sum.txt",
      include: /^linuxmint-[\d.]+-xfce-64bit\.iso$/,
    },
  },
  {
    id: "arch",
    name: "Arch Linux",
    family: "Arch",
    desktop: "Installer",
    arch: "x86_64",
    homepage: "https://archlinux.org/download/",
    blurb: "Rolling release, monthly ISO.",
    resolve: {
      kind: "sums",
      sumsUrl: "https://geo.mirror.pkgbuild.com/iso/latest/sha256sums.txt",
      baseUrl: "https://geo.mirror.pkgbuild.com/iso/latest/",
      include: /^archlinux-\d{4}\.\d{2}\.\d{2}-x86_64\.iso$/,
    },
  },
  {
    id: "cachyos",
    name: "CachyOS Desktop",
    family: "Arch",
    desktop: "KDE Plasma",
    arch: "x86_64",
    homepage: "https://cachyos.org/download/",
    blurb: "Performance-tuned Arch derivative.",
    resolve: {
      kind: "version-dirs",
      indexUrl: "https://mirror.cachyos.org/ISO/desktop/",
      dirPattern: /^(\d{6})\/$/,
      pathTemplate: "{dir}",
      checksumSuffix: ".sha256",
      include: /^cachyos-desktop-linux-\d+\.iso$/,
    },
  },
  {
    id: "fedora",
    name: "Fedora Workstation",
    family: "Red Hat",
    desktop: "GNOME",
    arch: "x86_64",
    homepage: "https://fedoraproject.org/workstation/download",
    blurb: "Latest Fedora Workstation live ISO.",
    resolve: {
      kind: "version-dirs",
      indexUrl:
        "https://download.fedoraproject.org/pub/fedora/linux/releases/",
      dirPattern: /^(\d+)\/$/,
      pathTemplate: "{dir}Workstation/x86_64/iso/",
      include: /^Fedora-Workstation-Live-\d+-[\d.]+\.x86_64\.iso$/,
      // CHECKSUM filename is versioned; resolved via listing scan below.
      sumsFile: "*CHECKSUM",
    },
  },
  {
    id: "fedora-kde",
    name: "Fedora KDE Plasma",
    family: "Red Hat",
    desktop: "KDE Plasma",
    arch: "x86_64",
    homepage: "https://fedoraproject.org/spins/kde/",
    blurb: "Fedora KDE Plasma spin.",
    resolve: {
      kind: "version-dirs",
      indexUrl:
        "https://download.fedoraproject.org/pub/fedora/linux/releases/",
      dirPattern: /^(\d+)\/$/,
      pathTemplate: "{dir}KDE/x86_64/iso/",
      include: /^Fedora-KDE-Desktop-Live-\d+-[\d.]+\.x86_64\.iso$/,
      sumsFile: "*CHECKSUM",
    },
  },
  {
    id: "rocky",
    name: "Rocky Linux (boot)",
    family: "Red Hat",
    desktop: "Server",
    arch: "x86_64",
    homepage: "https://rockylinux.org/download",
    blurb: "RHEL-compatible, small boot ISO.",
    resolve: {
      kind: "sums",
      sumsUrl: "https://dl.rockylinux.org/pub/rocky/9/isos/x86_64/CHECKSUM",
      baseUrl: "https://dl.rockylinux.org/pub/rocky/9/isos/x86_64/",
      include: /^Rocky-9-latest-x86_64-boot\.iso$/,
    },
  },
  {
    id: "rocky-dvd",
    name: "Rocky Linux (DVD)",
    family: "Red Hat",
    desktop: "Server",
    arch: "x86_64",
    homepage: "https://rockylinux.org/download",
    blurb: "RHEL-compatible, full DVD.",
    resolve: {
      kind: "sums",
      sumsUrl: "https://dl.rockylinux.org/pub/rocky/9/isos/x86_64/CHECKSUM",
      baseUrl: "https://dl.rockylinux.org/pub/rocky/9/isos/x86_64/",
      include: /^Rocky-9-latest-x86_64-dvd\.iso$/,
    },
  },
  {
    id: "alma",
    name: "AlmaLinux (minimal)",
    family: "Red Hat",
    desktop: "Server",
    arch: "x86_64",
    homepage: "https://almalinux.org/get-almalinux/",
    blurb: "RHEL-compatible, minimal ISO.",
    resolve: {
      kind: "sums",
      sumsUrl: "https://repo.almalinux.org/almalinux/9/isos/x86_64/CHECKSUM",
      baseUrl: "https://repo.almalinux.org/almalinux/9/isos/x86_64/",
      include: /^AlmaLinux-9-latest-x86_64-minimal\.iso$/,
    },
  },
  {
    id: "opensuse",
    name: "openSUSE Tumbleweed",
    family: "SUSE",
    desktop: "Installer",
    arch: "x86_64",
    homepage: "https://get.opensuse.org/tumbleweed/",
    blurb: "Rolling release DVD, current snapshot.",
    resolve: {
      kind: "direct",
      url: "https://download.opensuse.org/tumbleweed/iso/openSUSE-Tumbleweed-DVD-x86_64-Current.iso",
      checksumUrl:
        "https://download.opensuse.org/tumbleweed/iso/openSUSE-Tumbleweed-DVD-x86_64-Current.iso.sha256",
    },
  },
  {
    id: "kali",
    name: "Kali Linux (installer)",
    family: "Debian",
    desktop: "Xfce",
    arch: "amd64",
    homepage: "https://www.kali.org/get-kali/",
    blurb: "Pentesting distro, standard installer.",
    resolve: {
      kind: "sums",
      sumsUrl: "https://cdimage.kali.org/current/SHA256SUMS",
      baseUrl: "https://cdimage.kali.org/current/",
      include: /^kali-linux-[\d.]+-installer-amd64\.iso$/,
    },
  },
  {
    id: "kali-everything",
    name: "Kali Linux (everything)",
    family: "Debian",
    desktop: "Xfce",
    arch: "amd64",
    homepage: "https://www.kali.org/get-kali/",
    blurb: "Kali with every tool preinstalled.",
    resolve: {
      kind: "sums",
      sumsUrl: "https://cdimage.kali.org/current/SHA256SUMS",
      baseUrl: "https://cdimage.kali.org/current/",
      include: /^kali-linux-[\d.]+-installer-everything-amd64\.iso$/,
    },
  },
  {
    id: "alpine",
    name: "Alpine Linux (standard)",
    family: "Independent",
    desktop: "Installer",
    arch: "x86_64",
    homepage: "https://alpinelinux.org/downloads/",
    blurb: "Tiny musl/BusyBox distro, latest stable.",
    resolve: {
      kind: "listing",
      listingUrl:
        "https://dl-cdn.alpinelinux.org/alpine/latest-stable/releases/x86_64/",
      include: /^alpine-standard-[\d.]+-x86_64\.iso$/,
      checksumSuffix: ".sha256",
    },
  },
  {
    id: "alpine-extended",
    name: "Alpine Linux (extended)",
    family: "Independent",
    desktop: "Installer",
    arch: "x86_64",
    homepage: "https://alpinelinux.org/downloads/",
    blurb: "Alpine with more drivers/firmware included.",
    resolve: {
      kind: "listing",
      listingUrl:
        "https://dl-cdn.alpinelinux.org/alpine/latest-stable/releases/x86_64/",
      include: /^alpine-extended-[\d.]+-x86_64\.iso$/,
      checksumSuffix: ".sha256",
    },
  },
  {
    id: "void",
    name: "Void Linux (Xfce)",
    family: "Independent",
    desktop: "Xfce",
    arch: "x86_64",
    homepage: "https://voidlinux.org/download/",
    blurb: "Independent rolling distro, runit, Xfce live.",
    resolve: {
      kind: "listing",
      listingUrl: "https://repo-default.voidlinux.org/live/current/",
      include: /^void-live-x86_64-\d+-xfce\.iso$/,
      sumsFile: "sha256sum.txt",
    },
  },
  {
    id: "void-base",
    name: "Void Linux (base)",
    family: "Independent",
    desktop: "Installer",
    arch: "x86_64",
    homepage: "https://voidlinux.org/download/",
    blurb: "Void base live image, build your own.",
    resolve: {
      kind: "listing",
      listingUrl: "https://repo-default.voidlinux.org/live/current/",
      include: /^void-live-x86_64-\d+-base\.iso$/,
      sumsFile: "sha256sum.txt",
    },
  },
  {
    id: "gentoo",
    name: "Gentoo (minimal)",
    family: "Independent",
    desktop: "Installer",
    arch: "amd64",
    homepage: "https://www.gentoo.org/downloads/",
    blurb: "Source-based distro, minimal install ISO.",
    resolve: {
      kind: "listing",
      listingUrl:
        "https://distfiles.gentoo.org/releases/amd64/autobuilds/current-install-amd64-minimal/",
      include: /^install-amd64-minimal-\d+T\d+Z\.iso$/,
      checksumSuffix: ".sha256",
    },
  },
  {
    id: "tails",
    name: "Tails",
    family: "Debian",
    desktop: "GNOME",
    arch: "amd64",
    homepage: "https://tails.net/install/",
    blurb: "Privacy-focused live system, latest stable.",
    resolve: {
      kind: "json-iso",
      url: "https://tails.net/install/v2/Tails/amd64/stable/latest.json",
    },
  },
  // ---------------------------------------------------------- niche picks
  {
    id: "omarchy",
    name: "Omarchy",
    family: "Arch",
    desktop: "Hyprland",
    arch: "x86_64",
    homepage: "https://omarchy.org/",
    blurb: "Opinionated Arch + Hyprland setup by DHH's team.",
    resolve: {
      kind: "github-latest",
      repo: "omacom/omarchy",
      filenameTemplate: "omarchy-{version}-x86.iso",
      baseUrl: "https://iso.omarchy.org/",
    },
  },
  {
    id: "pond",
    name: "Pond (Butterfly)",
    family: "Arch",
    desktop: "niri",
    arch: "x86_64",
    homepage: "https://www.butterfly.so/pond",
    blurb: "Butterfly's Arch-based OS, niri compositor, early preview.",
    resolve: {
      kind: "redirect-iso",
      url: "https://releases.butterfly.so/iso",
      checksumBaseUrl: "https://releases.butterfly.so/iso/",
    },
  },
  {
    id: "luma",
    name: "Luma (nightly)",
    family: "Red Hat",
    desktop: "Prairie",
    arch: "x86_64",
    homepage: "https://simplyluma.com/download/desktop",
    blurb: "Fedora-based OS with Prairie desktop, alpha nightly ISO.",
    resolve: {
      kind: "embedded-json",
      pageUrl: "https://simplyluma.com/download/desktop",
      include: /^luma-nightly-[\d.]+\.iso$/,
      excludeUrl: /aarch64|arm64/,
      origin: "https://simplyluma.com",
    },
  },
  {
    id: "voyager",
    name: "Voyager 26.04 LTS",
    family: "Debian",
    desktop: "GNOME",
    arch: "amd64",
    homepage: "https://voyagerlive.org/voyager-26-04-lts/",
    blurb: "French Ubuntu LTS remix, polished GNOME (SHA1 published).",
    resolve: {
      kind: "page",
      pageUrl: "https://voyagerlive.org/voyager-26-04-lts/",
      include: /Voyager-[\d.]+-lts-amd64\.iso/,
      checksumPattern: /SHA1:\s*([a-f0-9]{40})/i,
      checksumIndex: 0,
      checksumAlgo: "sha1",
    },
  },
  {
    id: "voyager-flatpak",
    name: "Voyager 26.04 LTS (Flatpak)",
    family: "Debian",
    desktop: "GNOME",
    arch: "amd64",
    homepage: "https://voyagerlive.org/voyager-26-04-lts/",
    blurb: "Voyager LTS, lighter Flatpak edition (SHA1 published).",
    resolve: {
      kind: "page",
      pageUrl: "https://voyagerlive.org/voyager-26-04-lts/",
      include: /Voyager-[\d.]+-lts-flatpak-amd64\.iso/,
      checksumPattern: /SHA1:\s*([a-f0-9]{40})/i,
      checksumIndex: 1,
      checksumAlgo: "sha1",
    },
  },
  {
    id: "butterbian",
    name: "Butterbian XFCE",
    family: "Debian",
    desktop: "Xfce",
    arch: "amd64",
    homepage: "https://butterbian.org/",
    blurb: "Debian Trixie + Btrfs snapshots, themed Xfce.",
    resolve: {
      kind: "listing",
      listingUrl: "https://get.butterbian.org/",
      include: /^butterbian-xfce-[\d.]+-trixie-\d+\.iso$/,
      checksumSuffix: ".sha256",
    },
  },
  {
    id: "butterknife",
    name: "Butterknife",
    family: "Debian",
    desktop: "Installer",
    arch: "amd64",
    homepage: "https://butterbian.org/",
    blurb: "Butterbian's TUI installer, pick your desktop.",
    resolve: {
      kind: "listing",
      listingUrl: "https://get.butterbian.org/",
      include: /^butterknife-[\d.]+-trixie-\d+\.iso$/,
      checksumSuffix: ".sha256",
    },
  },
  {
    id: "bluefin",
    name: "Bluefin",
    family: "Atomic",
    desktop: "GNOME",
    arch: "x86_64",
    homepage: "https://projectbluefin.io/",
    blurb: "Universal Blue's atomic GNOME desktop, stable stream.",
    resolve: {
      kind: "direct",
      url: "https://projectbluefin.dev/bluefin-stable-x86_64.iso",
      checksumUrl:
        "https://projectbluefin.dev/bluefin-stable-x86_64.iso-CHECKSUM",
    },
  },
  {
    id: "bazzite",
    name: "Bazzite (KDE)",
    family: "Atomic",
    desktop: "KDE Plasma",
    arch: "x86_64",
    homepage: "https://bazzite.gg/",
    blurb: "Gaming-first atomic Fedora, KDE desktop edition.",
    resolve: {
      kind: "direct",
      url: "https://download.bazzite.gg/bazzite-stable-amd64.iso",
      checksumUrl:
        "https://download.bazzite.gg/bazzite-stable-amd64.iso-CHECKSUM",
    },
  },
  {
    id: "bazzite-gnome",
    name: "Bazzite (GNOME)",
    family: "Atomic",
    desktop: "GNOME",
    arch: "x86_64",
    homepage: "https://bazzite.gg/",
    blurb: "Bazzite gaming image, GNOME desktop edition.",
    resolve: {
      kind: "direct",
      url: "https://download.bazzite.gg/bazzite-gnome-stable-amd64.iso",
      checksumUrl:
        "https://download.bazzite.gg/bazzite-gnome-stable-amd64.iso-CHECKSUM",
    },
  },
  {
    id: "bazzite-nvidia",
    name: "Bazzite (KDE, NVIDIA)",
    family: "Atomic",
    desktop: "KDE Plasma",
    arch: "x86_64",
    homepage: "https://bazzite.gg/",
    blurb: "Bazzite KDE with NVIDIA drivers baked in.",
    resolve: {
      kind: "direct",
      url: "https://download.bazzite.gg/bazzite-nvidia-stable-amd64.iso",
      checksumUrl:
        "https://download.bazzite.gg/bazzite-nvidia-stable-amd64.iso-CHECKSUM",
    },
  },
  {
    id: "bazzite-deck",
    name: "Bazzite (Steam Deck)",
    family: "Atomic",
    desktop: "Gamescope",
    arch: "x86_64",
    homepage: "https://bazzite.gg/",
    blurb: "Bazzite handheld/Steam Deck image.",
    resolve: {
      kind: "direct",
      url: "https://download.bazzite.gg/bazzite-deck-stable-amd64.iso",
      checksumUrl:
        "https://download.bazzite.gg/bazzite-deck-stable-amd64.iso-CHECKSUM",
    },
  },
  {
    id: "aurora",
    name: "Aurora",
    family: "Atomic",
    desktop: "KDE Plasma",
    arch: "x86_64",
    homepage: "https://getaurora.dev/",
    blurb: "Universal Blue's atomic KDE workstation, stable stream.",
    resolve: {
      kind: "direct",
      url: "https://dl.getaurora.dev/aurora-stable-x86_64.iso",
      checksumUrl:
        "https://dl.getaurora.dev/aurora-stable-x86_64.iso-CHECKSUM",
    },
  },
  {
    id: "aurora-nvidia",
    name: "Aurora (NVIDIA)",
    family: "Atomic",
    desktop: "KDE Plasma",
    arch: "x86_64",
    homepage: "https://getaurora.dev/",
    blurb: "Aurora with NVIDIA open kernel modules.",
    resolve: {
      kind: "direct",
      url: "https://dl.getaurora.dev/aurora-nvidia-open-stable-x86_64.iso",
      checksumUrl:
        "https://dl.getaurora.dev/aurora-nvidia-open-stable-x86_64.iso-CHECKSUM",
    },
  },
  // ---------------------------------------------- expanded official catalog
  // Popular DistroWatch picks with official checksum sources. SourceForge
  // entries read the sha256 embedded in each folder's `net.sf.files` JSON.
  {
    id: "lmde",
    name: "Linux Mint Debian Edition",
    family: "Debian",
    desktop: "Cinnamon",
    arch: "x86_64",
    homepage: "https://linuxmint.com/download_lmde.php",
    blurb: "Linux Mint built on Debian stable instead of Ubuntu.",
    resolve: {
      kind: "sums",
      sumsUrl: "https://mirrors.edge.kernel.org/linuxmint/debian/sha256sum.txt",
      baseUrl: "https://mirrors.edge.kernel.org/linuxmint/debian/",
      include: /^lmde-\d+-cinnamon-64bit\.iso$/,
    },
  },
  {
    id: "zorin",
    name: "Zorin OS (Core)",
    family: "Debian",
    desktop: "GNOME",
    arch: "x86_64",
    homepage: "https://zorin.com/os/download/",
    blurb: "Windows-friendly Ubuntu-based desktop, Core edition.",
    resolve: {
      kind: "version-dirs",
      indexUrl: "https://mirrors.edge.kernel.org/zorinos-isos/",
      dirPattern: /^(\d+)\/$/,
      pathTemplate: "{dir}",
      sumsFile: "SHA256SUMS.txt",
      include: /^Zorin-OS-\d+(?:\.\d+)?-Core-64-bit\.iso$/,
    },
  },
  {
    id: "zorin-education",
    name: "Zorin OS (Education)",
    family: "Debian",
    desktop: "GNOME",
    arch: "x86_64",
    homepage: "https://zorin.com/os/download/",
    blurb: "Zorin OS with educational apps preinstalled.",
    resolve: {
      kind: "version-dirs",
      indexUrl: "https://mirrors.edge.kernel.org/zorinos-isos/",
      dirPattern: /^(\d+)\/$/,
      pathTemplate: "{dir}",
      sumsFile: "SHA256SUMS.txt",
      include: /^Zorin-OS-\d+(?:\.\d+)?-Education-64-bit\.iso$/,
    },
  },
  {
    id: "zorin-lite",
    name: "Zorin OS (Lite)",
    family: "Debian",
    desktop: "Xfce",
    arch: "x86_64",
    homepage: "https://zorin.com/os/download/",
    blurb: "Lightweight Zorin OS with Xfce for older machines.",
    resolve: {
      kind: "version-dirs",
      indexUrl: "https://mirrors.edge.kernel.org/zorinos-isos/",
      dirPattern: /^(\d+)\/$/,
      pathTemplate: "{dir}",
      sumsFile: "SHA256SUMS.txt",
      include: /^Zorin-OS-\d+(?:\.\d+)?-Lite-64-bit\.iso$/,
    },
  },
  {
    id: "mx",
    name: "MX Linux (Xfce)",
    family: "Debian",
    desktop: "Xfce",
    arch: "x86_64",
    homepage: "https://mxlinux.org/download-links/",
    blurb: "Mid-weight Debian stable distro from the antiX/MEPIS community.",
    resolve: {
      kind: "sourceforge",
      baseUrl: "https://sourceforge.net/projects/mx-linux/files/",
      path: "Final/Xfce/",
      include: /^MX-[\d.]+_Xfce_x64\.iso$/,
    },
  },
  {
    id: "mx-kde",
    name: "MX Linux (KDE)",
    family: "Debian",
    desktop: "KDE Plasma",
    arch: "x86_64",
    homepage: "https://mxlinux.org/download-links/",
    blurb: "MX Linux with KDE Plasma and AHS firmware/drivers.",
    resolve: {
      kind: "sourceforge",
      baseUrl: "https://sourceforge.net/projects/mx-linux/files/",
      path: "Final/KDE/",
      include: /^MX-[\d.]+_KDE_x64\.iso$/,
    },
  },
  {
    id: "antix",
    name: "antiX (full)",
    family: "Debian",
    desktop: "IceWM",
    arch: "x86_64",
    homepage: "https://antixlinux.com/download/",
    blurb: "Lightweight Debian-based distro for older hardware, full edition.",
    resolve: {
      kind: "sourceforge",
      baseUrl: "https://sourceforge.net/projects/antix-linux/files/",
      path: "Final/",
      dirPattern: /^antiX-([\d.]+)$/,
      include: /^antiX-[\d.]+_x64-full\.iso$/,
    },
  },
  {
    id: "antix-core",
    name: "antiX (core)",
    family: "Debian",
    desktop: "IceWM",
    arch: "x86_64",
    homepage: "https://antixlinux.com/download/",
    blurb: "Minimal antiX ISO, bring your own apps.",
    resolve: {
      kind: "sourceforge",
      baseUrl: "https://sourceforge.net/projects/antix-linux/files/",
      path: "Final/",
      dirPattern: /^antiX-([\d.]+)$/,
      include: /^antiX-[\d.]+_x64-core\.iso$/,
    },
  },
  {
    id: "q4os",
    name: "Q4OS (Plasma)",
    family: "Debian",
    desktop: "KDE Plasma",
    arch: "x86_64",
    homepage: "https://www.q4os.org/downloads1.html",
    blurb: "Lightweight Debian distro with a classic desktop, plasma edition.",
    resolve: {
      kind: "sourceforge",
      baseUrl: "https://sourceforge.net/projects/q4os/files/",
      path: "stable/",
      include: /^q4os-\d+\.\d+-x64(?:\.r\d+)?\.iso$/,
    },
  },
  {
    id: "q4os-tde",
    name: "Q4OS (TDE)",
    family: "Debian",
    desktop: "TDE",
    arch: "x86_64",
    homepage: "https://www.q4os.org/downloads1.html",
    blurb: "Q4OS with the Trinity Desktop Environment.",
    resolve: {
      kind: "sourceforge",
      baseUrl: "https://sourceforge.net/projects/q4os/files/",
      path: "stable/",
      include: /^q4os-\d+\.\d+-x64-tde(?:\.r\d+)?\.iso$/,
    },
  },
  {
    id: "ubuntu-budgie",
    name: "Ubuntu Budgie (LTS)",
    family: "Debian",
    desktop: "Budgie",
    arch: "amd64",
    homepage: "https://ubuntubudgie.org/downloads/",
    blurb: "Ubuntu with the Budgie desktop.",
    resolve: ubuntuDirs("ubuntu-budgie", /^ubuntu-budgie-[\d.]+-desktop-amd64\.iso$/),
  },
  {
    id: "edubuntu",
    name: "Edubuntu (LTS)",
    family: "Debian",
    desktop: "GNOME",
    arch: "amd64",
    homepage: "https://edubuntu.org/download/",
    blurb: "Ubuntu for education and classrooms.",
    resolve: ubuntuDirs("edubuntu", /^edubuntu-[\d.]+-desktop-amd64\.iso$/),
  },
  {
    id: "fedora-xfce",
    name: "Fedora Xfce",
    family: "Red Hat",
    desktop: "Xfce",
    arch: "x86_64",
    homepage: "https://fedoraproject.org/spins/xfce/",
    blurb: "Fedora Spin with the Xfce desktop.",
    resolve: fedoraSpin("Spins", /^Fedora-Xfce-Live-\d+-[\d.]+\.x86_64\.iso$/),
  },
  {
    id: "fedora-lxqt",
    name: "Fedora LXQt",
    family: "Red Hat",
    desktop: "LXQt",
    arch: "x86_64",
    homepage: "https://fedoraproject.org/spins/lxqt/",
    blurb: "Fedora Spin with the lightweight LXQt desktop.",
    resolve: fedoraSpin("Spins", /^Fedora-LXQt-Live-\d+-[\d.]+\.x86_64\.iso$/),
  },
  {
    id: "fedora-cinnamon",
    name: "Fedora Cinnamon",
    family: "Red Hat",
    desktop: "Cinnamon",
    arch: "x86_64",
    homepage: "https://fedoraproject.org/spins/cinnamon/",
    blurb: "Fedora Spin with the Cinnamon desktop.",
    resolve: fedoraSpin("Spins", /^Fedora-Cinnamon-Live-\d+-[\d.]+\.x86_64\.iso$/),
  },
  {
    id: "fedora-mate",
    name: "Fedora MATE",
    family: "Red Hat",
    desktop: "MATE",
    arch: "x86_64",
    homepage: "https://fedoraproject.org/spins/mate/",
    blurb: "Fedora Spin with MATE Compiz.",
    resolve: fedoraSpin("Spins", /^Fedora-MATE_Compiz-Live-\d+-[\d.]+\.x86_64\.iso$/),
  },
  {
    id: "fedora-i3",
    name: "Fedora i3",
    family: "Red Hat",
    desktop: "i3",
    arch: "x86_64",
    homepage: "https://fedoraproject.org/spins/i3/",
    blurb: "Fedora Spin with the i3 tiling window manager.",
    resolve: fedoraSpin("Spins", /^Fedora-i3-Live-\d+-[\d.]+\.x86_64\.iso$/),
  },
  {
    id: "fedora-sway",
    name: "Fedora Sway",
    family: "Red Hat",
    desktop: "Sway",
    arch: "x86_64",
    homepage: "https://fedoraproject.org/spins/sway/",
    blurb: "Fedora Spin with the Sway Wayland compositor.",
    resolve: fedoraSpin("Spins", /^Fedora-Sway-Live-\d+-[\d.]+\.x86_64\.iso$/),
  },
  {
    id: "fedora-budgie",
    name: "Fedora Budgie",
    family: "Red Hat",
    desktop: "Budgie",
    arch: "x86_64",
    homepage: "https://fedoraproject.org/spins/budgie/",
    blurb: "Fedora Spin with the Budgie desktop.",
    resolve: fedoraSpin("Spins", /^Fedora-Budgie-Live-\d+-[\d.]+\.x86_64\.iso$/),
  },
  {
    id: "fedora-cosmic",
    name: "Fedora COSMIC",
    family: "Red Hat",
    desktop: "COSMIC",
    arch: "x86_64",
    homepage: "https://fedoraproject.org/spins/cosmic/",
    blurb: "Fedora Spin with System76's COSMIC desktop.",
    resolve: fedoraSpin("Spins", /^Fedora-COSMIC-Live-\d+-[\d.]+\.x86_64\.iso$/),
  },
  {
    id: "fedora-silverblue",
    name: "Fedora Silverblue",
    family: "Atomic",
    desktop: "GNOME",
    arch: "x86_64",
    homepage: "https://fedoraproject.org/silverblue/",
    blurb: "Immutable desktop Fedora with rpm-ostree.",
    resolve: fedoraSpin("Silverblue", /^Fedora-Silverblue-ostree-x86_64-\d+-[\d.]+\.iso$/),
  },
  {
    id: "fedora-kinoite",
    name: "Fedora Kinoite",
    family: "Atomic",
    desktop: "KDE Plasma",
    arch: "x86_64",
    homepage: "https://fedoraproject.org/kinoite/",
    blurb: "Immutable KDE Plasma Fedora with rpm-ostree.",
    resolve: fedoraSpin("Kinoite", /^Fedora-Kinoite-ostree-x86_64-\d+-[\d.]+\.iso$/),
  },
  {
    id: "centos-stream",
    name: "CentOS Stream 9 (boot)",
    family: "Red Hat",
    desktop: "Server",
    arch: "x86_64",
    homepage: "https://www.centos.org/download/",
    blurb: "RHEL upstream rolling stream, small boot ISO.",
    resolve: {
      kind: "listing",
      listingUrl: "https://mirror.stream.centos.org/9-stream/BaseOS/x86_64/iso/",
      include: /^CentOS-Stream-9-[\d.]+(?:-\d+)?-x86_64-boot\.iso$/,
      checksumSuffix: ".SHA256SUM",
    },
  },
  {
    id: "centos-stream-dvd",
    name: "CentOS Stream 9 (DVD)",
    family: "Red Hat",
    desktop: "Server",
    arch: "x86_64",
    homepage: "https://www.centos.org/download/",
    blurb: "CentOS Stream 9 full installation DVD.",
    resolve: {
      kind: "listing",
      listingUrl: "https://mirror.stream.centos.org/9-stream/BaseOS/x86_64/iso/",
      include: /^CentOS-Stream-9-[\d.]+(?:-\d+)?-x86_64-dvd1\.iso$/,
      checksumSuffix: ".SHA256SUM",
    },
  },
  {
    id: "devuan",
    name: "Devuan (netinstall)",
    family: "Debian",
    desktop: "Installer",
    arch: "amd64",
    homepage: "https://www.devuan.org/get-devuan",
    blurb: "Debian without systemd, small netinstall ISO.",
    resolve: {
      kind: "sums",
      sumsUrl: "https://files.devuan.org/devuan_excalibur/installer-iso/SHA256SUMS.txt",
      baseUrl: "https://files.devuan.org/devuan_excalibur/installer-iso/",
      include: /^devuan_\w+_[\d.]+_amd64_netinstall\.iso$/,
    },
  },
  {
    id: "devuan-desktop",
    name: "Devuan (desktop)",
    family: "Debian",
    desktop: "Xfce",
    arch: "amd64",
    homepage: "https://www.devuan.org/get-devuan",
    blurb: "Devuan with a desktop environment, current stable.",
    resolve: {
      kind: "sums",
      sumsUrl: "https://files.devuan.org/devuan_excalibur/installer-iso/SHA256SUMS.txt",
      baseUrl: "https://files.devuan.org/devuan_excalibur/installer-iso/",
      include: /^devuan_\w+_[\d.]+_amd64_desktop\.iso$/,
    },
  },
  {
    id: "devuan-live",
    name: "Devuan (desktop-live)",
    family: "Debian",
    desktop: "Xfce",
    arch: "amd64",
    homepage: "https://www.devuan.org/get-devuan",
    blurb: "Devuan live desktop ISO with sidecar sha256.",
    resolve: {
      kind: "listing",
      listingUrl: "https://files.devuan.org/devuan_excalibur/desktop-live/",
      include: /^devuan_\w+_[\d.]+_amd64_desktop-live\.iso$/,
      checksumSuffix: ".sha256",
    },
  },
  {
    id: "ultramarine",
    name: "Ultramarine Linux (Plasma)",
    family: "Red Hat",
    desktop: "KDE Plasma",
    arch: "x86_64",
    homepage: "https://ultramarine-linux.org/download/",
    blurb: "Fyra Labs' Fedora derivative with polished Plasma.",
    resolve: {
      kind: "version-dirs",
      indexUrl: "https://images.fyralabs.com/isos/ultramarine/",
      dirPattern: /^(\d+)\/$/,
      pathTemplate: "{dir}",
      checksumSuffix: ".sha256sum",
      include: /^ultramarine-\d+-live-anaconda-x86_64\.iso$/,
    },
  },
  {
    id: "ultramarine-gnome",
    name: "Ultramarine Linux (GNOME)",
    family: "Red Hat",
    desktop: "GNOME",
    arch: "x86_64",
    homepage: "https://ultramarine-linux.org/download/",
    blurb: "Ultramarine Linux with GNOME.",
    resolve: {
      kind: "version-dirs",
      indexUrl: "https://images.fyralabs.com/isos/ultramarine/",
      dirPattern: /^(\d+)\/$/,
      pathTemplate: "{dir}",
      checksumSuffix: ".sha256sum",
      include: /^ultramarine-gnome-\d+-live-anaconda-x86_64\.iso$/,
    },
  },
  {
    id: "nobara",
    name: "Nobara (Desktop)",
    family: "Red Hat",
    desktop: "GNOME",
    arch: "x86_64",
    homepage: "https://nobaraproject.org/download.html",
    blurb: "Gaming- and creator-focused Fedora remix.",
    resolve: {
      kind: "page",
      pageUrl: "https://nobaraproject.org/download.html",
      include: /\/Nobara-\d+-Desktop-\d{4}-\d{2}-\d{2}\.iso$/,
      checksumHrefSuffix: ".sha256sum",
    },
  },
  {
    id: "nobara-steam",
    name: "Nobara (Steam HTPC)",
    family: "Red Hat",
    desktop: "Gamescope",
    arch: "x86_64",
    homepage: "https://nobaraproject.org/download.html",
    blurb: "Nobara for living-room Steam and gamepad use.",
    resolve: {
      kind: "page",
      pageUrl: "https://nobaraproject.org/download.html",
      include: /\/Nobara-\d+-Steam-HTPC-\d{4}-\d{2}-\d{2}\.iso$/,
      checksumHrefSuffix: ".sha256sum",
    },
  },
  {
    id: "sparky",
    name: "SparkyLinux (Xfce)",
    family: "Debian",
    desktop: "Xfce",
    arch: "x86_64",
    homepage: "https://sparkylinux.org/download/",
    blurb: "Fast Debian-based distro with Xfce and gaming/media spins.",
    resolve: {
      kind: "sourceforge",
      baseUrl: "https://sourceforge.net/projects/sparkylinux/files/",
      path: "xfce/",
      include: /^sparkylinux-\d+(?:\.\d+)?-x86_64-xfce\.iso$/,
    },
  },
  {
    id: "linux-lite",
    name: "Linux Lite",
    family: "Debian",
    desktop: "Xfce",
    arch: "x86_64",
    homepage: "https://www.linuxliteos.com/download.php",
    blurb: "Beginner-friendly Ubuntu-based Xfce desktop.",
    resolve: {
      kind: "sourceforge",
      baseUrl: "https://sourceforge.net/projects/linux-lite/files/",
      dirPattern: /^(\d+\.\d+)$/,
      include: /^linux-lite-[\d.]+-64bit\.iso$/,
    },
  },
  {
    id: "peppermint",
    name: "Peppermint OS (Debian)",
    family: "Debian",
    desktop: "Xfce",
    arch: "amd64",
    homepage: "https://peppermintos.com/download-and-install/",
    blurb: "Lightweight cloud-focused Xfce distro, Debian base.",
    resolve: {
      kind: "sourceforge",
      baseUrl: "https://sourceforge.net/projects/peppermintos/files/",
      path: "isos/XFCE/",
      include: /^peppermint_debian-amd64\.iso$/,
    },
  },
];

export function findEntry(idOrQuery: string): IsoEntry | undefined {
  const q = idOrQuery.toLowerCase();
  return (
    CATALOG.find((e) => e.id === q) ??
    CATALOG.find((e) => e.name.toLowerCase() === q) ??
    searchCatalog(q)[0]
  );
}

export function searchCatalog(query: string, family?: string): IsoEntry[] {
  const tokens = query.toLowerCase().split(/\s+/).filter(Boolean);
  const pool = family
    ? CATALOG.filter((e) => e.family.toLowerCase() === family.toLowerCase())
    : CATALOG;
  if (tokens.length === 0) return pool;
  const scored = pool
    .map((e) => {
      const hay =
        `${e.id} ${e.name} ${e.family} ${e.desktop} ${e.arch} ${e.blurb}`.toLowerCase();
      let score = 0;
      for (const t of tokens) {
        if (e.id === t) score += 10;
        else if (e.id.startsWith(t)) score += 6;
        else if (e.name.toLowerCase().includes(t)) score += 4;
        else if (hay.includes(t)) score += 2;
        else return { e, score: -1 };
      }
      return { e, score };
    })
    .filter((s) => s.score >= 0)
    .sort((a, b) => b.score - a.score || a.e.name.localeCompare(b.e.name));
  return scored.map((s) => s.e);
}

export const FAMILIES = [...new Set(CATALOG.map((e) => e.family))];
