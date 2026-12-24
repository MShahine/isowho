#!/bin/sh
# isowho installer — builds a single binary at ~/.local/bin/isowho.
#
# From a clone:
#   ./install.sh
#
# One-liner (downloads the source tarball from GitHub, then builds):
#   curl -fsSL https://raw.githubusercontent.com/MShahine/isowho/main/install.sh | sh
#
# Review first (recommended for any curl | sh):
#   curl -fsSL https://raw.githubusercontent.com/MShahine/isowho/main/install.sh -o install.sh
#   less install.sh && sh install.sh
#
# Options / environment:
#   --ref <ref>            git ref to download        (ISOWHO_REF, default: main)
#   --repo <owner/name>    GitHub repo to download    (ISOWHO_REPO, default: MShahine/isowho)
#   --install-dir <dir>    where the binary goes      (ISOWHO_INSTALL_DIR, default: ~/.local/bin)
#   ISOWHO_TARBALL_URL     full tarball URL override (mirrors / testing)
#   ISOWHO_DRY_RUN=1       print the plan, change nothing
#
# Requires Bun (https://bun.sh) to build; grabr-rust or curl at runtime to download.
# The installer never installs Bun for you and never uses sudo.
set -eu

REPO="${ISOWHO_REPO:-MShahine/isowho}"
REF="${ISOWHO_REF:-main}"
INSTALL_DIR="${ISOWHO_INSTALL_DIR:-$HOME/.local/bin}"
TARBALL_URL="${ISOWHO_TARBALL_URL:-}"

while [ $# -gt 0 ]; do
  case "$1" in
    --ref) REF="${2:?--ref needs a value}"; shift 2 ;;
    --repo) REPO="${2:?--repo needs a value}"; shift 2 ;;
    --install-dir) INSTALL_DIR="${2:?--install-dir needs a value}"; shift 2 ;;
    -h|--help)
      echo "usage: install.sh [--ref REF] [--repo OWNER/NAME] [--install-dir DIR]"
      echo "  curl -fsSL https://raw.githubusercontent.com/MShahine/isowho/main/install.sh | sh"
      exit 0
      ;;
    *) echo "isowho install: unknown option: $1" >&2; exit 2 ;;
  esac
done

# Are we inside a clone, or piped from curl (where $0 is just "sh")?
SCRIPT_DIR=""
case "$0" in
  */*) SCRIPT_DIR=$(CDPATH= cd -- "$(dirname -- "$0")" && pwd) ;;
esac
if [ -n "$SCRIPT_DIR" ] && [ -f "$SCRIPT_DIR/src/isowho.ts" ]; then
  MODE="local"
  SOURCE_DIR="$SCRIPT_DIR"
else
  MODE="download"
  SOURCE_DIR=""
  if [ -z "$TARBALL_URL" ]; then
    TARBALL_URL="https://github.com/$REPO/archive/refs/heads/$REF.tar.gz"
    # Tags don't live under refs/heads; a ref like v0.1.0 is a tag.
    case "$REF" in
      v[0-9]*) TARBALL_URL="https://github.com/$REPO/archive/refs/tags/$REF.tar.gz" ;;
    esac
  fi
fi

echo "isowho installer"
if [ "$MODE" = "local" ]; then
  echo "  source:  local checkout ($SOURCE_DIR)"
else
  echo "  source:  $TARBALL_URL"
fi
echo "  install: $INSTALL_DIR/isowho"

if [ "${ISOWHO_DRY_RUN:-}" = "1" ]; then
  echo "  dry run: nothing downloaded, built, or changed."
  exit 0
fi

# Bun is required to build. Point at it; don't silently install toolchains.
export PATH="$HOME/.bun/bin:$INSTALL_DIR:$PATH"
if ! command -v bun >/dev/null 2>&1; then
  echo "isowho install: Bun is required to build isowho but was not found." >&2
  echo "  Install it from https://bun.sh, then re-run this installer." >&2
  exit 1
fi
if ! command -v git >/dev/null 2>&1; then
  echo "isowho install: warning: 'curl or grabr-rust needed to download ISOs."
fi

TMP_DIR=""
cleanup() {
  if [ -n "$TMP_DIR" ] && [ -d "$TMP_DIR" ]; then
    rm -rf "$TMP_DIR"
  fi
}
trap cleanup EXIT INT TERM

if [ "$MODE" = "download" ]; then
  TMP_DIR=$(mktemp -d "${TMPDIR:-/tmp}/isowho-install.XXXXXX")
  echo "Downloading $TARBALL_URL"
  if command -v curl >/dev/null 2>&1; then
    curl -fsSL "$TARBALL_URL" -o "$TMP_DIR/isowho.tar.gz"
  elif command -v wget >/dev/null 2>&1; then
    wget -qO "$TMP_DIR/isowho.tar.gz" "$TARBALL_URL"
  else
    echo "isowho install: need curl or wget to download the source." >&2
    exit 1
  fi
  tar -xzf "$TMP_DIR/isowho.tar.gz" -C "$TMP_DIR"
  # GitHub tarballs contain a single top-level directory (isowho-<ref>/).
  SOURCE_DIR=$(find "$TMP_DIR" -mindepth 1 -maxdepth 1 -type d | head -n 1)
  if [ -z "$SOURCE_DIR" ] || [ ! -f "$SOURCE_DIR/src/isowho.ts" ]; then
    echo "isowho install: downloaded archive does not look like isowho source." >&2
    exit 1
  fi
fi

mkdir -p "$INSTALL_DIR"
echo "Building isowho (bun build --compile)…"
(cd "$SOURCE_DIR" && bun build --compile src/isowho.ts --outfile "$INSTALL_DIR/isowho")
chmod +x "$INSTALL_DIR/isowho"

# Make sure the install dir is on PATH in future shells (idempotent).
# Keep the literal $HOME form for the default dir so re-runs match the
# line earlier versions of this installer already wrote.
if [ "$INSTALL_DIR" = "$HOME/.local/bin" ]; then
  PATH_LINE='export PATH="$HOME/.local/bin:$PATH"'
  FISH_LINE='fish_add_path "$HOME/.local/bin"'
else
  PATH_LINE="export PATH=\"$INSTALL_DIR:\$PATH\""
  FISH_LINE="fish_add_path \"$INSTALL_DIR\""
fi

add_shell_path_line() {
  file="$1"
  line="$2"
  touch "$file"
  if ! grep -Fqx "$line" "$file"; then
    printf '\n# Added by isowho installer\n%s\n' "$line" >> "$file"
    echo "  PATH: added $INSTALL_DIR to $file"
  fi
}

add_shell_path_line "$HOME/.profile" "$PATH_LINE"
case "${SHELL:-}" in
  */bash) add_shell_path_line "$HOME/.bashrc" "$PATH_LINE" ;;
  */zsh) add_shell_path_line "$HOME/.zshrc" "$PATH_LINE" ;;
  */fish)
    mkdir -p "${XDG_CONFIG_HOME:-$HOME/.config}/fish"
    add_shell_path_line "${XDG_CONFIG_HOME:-$HOME/.config}/fish/config.fish" "$FISH_LINE"
    ;;
esac

echo "Installed: $INSTALL_DIR/isowho"
"$INSTALL_DIR/isowho" --version
echo "Restart your shell or run: export PATH=\"$INSTALL_DIR:\$PATH\""
echo "Then: isowho   (search ISOs, Enter downloads via grabr-rust)"
