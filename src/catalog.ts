// isowho catalog — every entry resolves against the distro's own official
// mirror at runtime (checksum file or directory listing), so versions are
// never hardcoded here and never go stale. Only official sources: if a
// distro does not publish a checksum we can parse, it does not ship.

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
