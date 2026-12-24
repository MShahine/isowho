import { CATALOG, FAMILIES, searchCatalog, type IsoEntry } from "./catalog.ts";
import {
  buildDownloadCommand,
  formatSize,
  loadCache,
  resolveAndCache,
  which,
  type Resolved,
} from "./core.ts";

// ghwho museum palette
const C = {
  cream: [250, 235, 200],
  ink: [22, 25, 31],
  vermillion: [255, 107, 26],
  orange: [224, 122, 61],
  teal: [2, 131, 145],
  paper: [246, 220, 172],
} as const;

const noColor = () => Boolean(process.env.NO_COLOR);
const fg = (c: readonly number[]) =>
  noColor() ? "" : `\x1b[38;2;${c[0]};${c[1]};${c[2]}m`;
const bg = (c: readonly number[]) =>
  noColor() ? "" : `\x1b[48;2;${c[0]};${c[1]};${c[2]}m`;
const BOLD = () => (noColor() ? "" : "\x1b[1m");
const DIM = () => (noColor() ? "" : "\x1b[2m");
const RESET = "\x1b[0m";

export interface TuiState {
  query: string;
  family: string | null;
  selected: number;
  resolved: Record<string, Resolved>;
  status: string;
  busy: string | null;
  popup: string[] | null;
  quit: boolean;
}

export function initialState(query = ""): TuiState {
  return {
    query,
    family: null,
    selected: 0,
    resolved: loadCache(),
    status: `${CATALOG.length} ISOs · type to search · Enter downloads with wget -c`,
    busy: null,
    popup: null,
    quit: false,
  };
}

export function visibleEntries(state: TuiState): IsoEntry[] {
  return searchCatalog(state.query, state.family ?? undefined);
}

function trunc(s: string, w: number): string {
  return s.length <= w ? s : s.slice(0, Math.max(0, w - 1)) + "…";
}
function pad(s: string, w: number): string {
  return trunc(s, w).padEnd(w);
}

/** Visible width ignoring ANSI escapes. */
export function visibleWidth(s: string): number {
  return s.replace(/\x1b\[[0-9;]*m/g, "").length;
}

/** Truncate/pad to exactly `w` visible cells, ANSI-aware. */
export function fitLine(s: string, w: number): string {
  let out = "";
  let width = 0;
  for (let i = 0; i < s.length && width < w; ) {
    if (s[i] === "\x1b") {
      const m = s.slice(i).match(/^\x1b\[[0-9;]*m/);
      if (m) {
        out += m[0];
        i += m[0].length;
        continue;
      }
    }
    out += s[i];
    i++;
    width++;
  }
  return out + " ".repeat(Math.max(0, w - width));
}

function chips(items: [string, string][]): string {
  return items
    .map(
      ([key, label]) =>
        `${bg(C.ink)}${fg(C.cream)} ${key} ${RESET}${bg(C.cream)}${fg(C.teal)} ${label} ${RESET}`,
    )
    .join(" ");
}

export function render(state: TuiState, cols = 112, rows = 34): string {
  const entries = visibleEntries(state);
  const sel = entries[Math.min(state.selected, entries.length - 1)];
  const lines: string[] = [];
  const head = `${fg(C.vermillion)}${BOLD()}ISOWHO${RESET}${bg(C.cream)}${fg(C.teal)} every Linux ISO, official + niche${RESET}`;
  const fam = state.family ? ` · family: ${state.family}` : "";
  lines.push(`${head}   ${fg(C.ink)}search: ${BOLD()}${state.query || "…"}${RESET}${bg(C.cream)}${fg(C.teal)}${fam}${RESET}`);
  lines.push(`${fg(C.orange)}${"─".repeat(cols)}${RESET}`);

  const listW = Math.floor(cols * 0.44);
  const detailW = cols - listW - 3;
  const bodyRows = rows - 6;
  const start = Math.max(
    0,
    Math.min(state.selected - Math.floor(bodyRows / 2), entries.length - bodyRows),
  );
  const detail: string[] = [];
  if (sel) {
    const r = state.resolved[sel.id];
    detail.push(`${BOLD()}${fg(C.ink)}${sel.name}${RESET}`);
    detail.push(`${fg(C.teal)}${sel.family} · ${sel.desktop} · ${sel.arch}${RESET}`);
    detail.push("");
    detail.push(trunc(sel.blurb, detailW));
    detail.push("");
    detail.push(`${DIM()}homepage${RESET} ${trunc(sel.homepage, detailW - 9)}`);
    if (r) {
      detail.push("");
      detail.push(`${fg(C.teal)}✓ resolved ${r.resolvedAt.slice(0, 10)}${RESET}`);
      detail.push(`file    ${trunc(r.filename, detailW - 8)}`);
      if (r.version) detail.push(`version ${r.version}`);
      detail.push(`size    ${formatSize(r.size)}`);
      const sum = r.checksum ?? r.sha256;
      const algo = r.checksumAlgo ?? "sha256";
      detail.push(
        sum
          ? `${algo.padEnd(8)}${sum.slice(0, 16)}…${sum.slice(-8)}`
          : `${DIM()}checksum not published${RESET}`,
      );
      detail.push(`${DIM()}source  ${trunc(r.source, detailW - 8)}${RESET}`);
      detail.push("");
      detail.push(
        `${fg(C.orange)}Enter${RESET} → wget -c ${trunc(r.filename, Math.max(8, detailW - 14))}`,
      );
    } else {
      detail.push("");
      detail.push(`${DIM()}not resolved yet — press R to fetch the official${RESET}`);
      detail.push(`${DIM()}checksum file and pin version + sha256.${RESET}`);
    }
  } else {
    detail.push("No ISO matches. Backspace to widen the search.");
  }

  for (let i = 0; i < bodyRows; i++) {
    const idx = start + i;
    const e = entries[idx];
    let left = " ".repeat(listW);
    if (e) {
      const mark = state.resolved[e.id] ? "✓" : "○";
      const label = `${mark} ${e.name}`;
      const meta = `${e.desktop}`;
      const raw = pad(label, listW - meta.length - 1) + meta;
      left =
        idx === state.selected
          ? `${bg(C.orange)}${fg(C.ink)}${BOLD()}${pad(raw, listW)}${RESET}`
          : `${fg(e.id === sel?.id ? C.ink : C.ink)}${pad(raw, listW)}${RESET}`;
    }
    const right = detail[i] ?? "";
    lines.push(`${left} ${fg(C.orange)}│${RESET} ${right}`);
  }

  lines.push(`${fg(C.orange)}${"─".repeat(cols)}${RESET}`);
  lines.push(
    trunc(state.busy ? `⠹ ${state.busy}` : state.status, cols),
  );
  lines.push(
    chips([
      ["type", "search"],
      ["↑↓", "move"],
      ["Tab", "family"],
      ["R", "resolve"],
      ["Enter", "get via wget -c"],
      ["C", "copy URL"],
      ["O", "open page"],
      ["Esc", "quit"],
    ]),
  );
  lines.push(
    `${DIM()}official sources · checksum pinned before download · wget -c resumes partials${RESET}`,
  );

  // Every line is fitted to exactly `cols` visible cells. A line wider
  // than the terminal wraps, and the next redraw (cursor-home, no clear)
  // then leaves the wrapped remainder behind — the overlap garbage.
  let frame = lines
    .slice(0, rows)
    .map((l) => `${bg(C.cream)}${fg(C.ink)}${fitLine(l, cols)}${RESET}`)
    .join("\n");

  if (state.popup) {
    const w = Math.min(cols - 8, 84);
    const box = [
      `┌${"─".repeat(w - 2)}┐`,
      ...state.popup.map((l) => `│ ${pad(l, w - 4)} │`),
      `│ ${pad("press any key to dismiss", w - 4)} │`,
      `└${"─".repeat(w - 2)}┘`,
    ];
    const frameLines = frame.split("\n");
    const top = Math.max(2, Math.floor((rows - box.length) / 2));
    const leftPad = Math.max(0, Math.floor((cols - w) / 2));
    box.forEach((l, i) => {
      frameLines[top + i] =
        `${bg(C.cream)}${" ".repeat(leftPad)}${bg(C.paper)}${fg(C.ink)}${BOLD()}${l}${RESET}` +
        `${bg(C.cream)}${" ".repeat(Math.max(0, cols - leftPad - w))}${RESET}`;
    });
    frame = frameLines.join("\n");
  }
  return frame;
}

export type Action =
  | { type: "none" }
  | { type: "resolve"; entry: IsoEntry }
  | { type: "get"; entry: IsoEntry }
  | { type: "copy"; entry: IsoEntry }
  | { type: "open"; entry: IsoEntry };

export function handleKey(state: TuiState, key: string): Action {
  if (state.popup) {
    state.popup = null;
    return { type: "none" };
  }
  const entries = visibleEntries(state);
  const sel = entries[state.selected];
  if (key === "\x03" || key === "\x1b") {
    if (key === "\x1b" && state.query) {
      state.query = "";
      state.selected = 0;
    } else state.quit = true;
    return { type: "none" };
  }
  if (key === "\x1b[A" || key === "\x1b[B") {
    const d = key === "\x1b[A" ? -1 : 1;
    state.selected = Math.max(
      0,
      Math.min(entries.length - 1, state.selected + d),
    );
    return { type: "none" };
  }
  if (key === "\t") {
    const all: (string | null)[] = [null, ...FAMILIES];
    const i = all.indexOf(state.family);
    state.family = all[(i + 1) % all.length];
    state.selected = 0;
    state.status = state.family
      ? `family: ${state.family} (${visibleEntries(state).length} ISOs)`
      : `all families (${CATALOG.length} ISOs)`;
    return { type: "none" };
  }
  if (key === "\x7f" || key === "\b") {
    state.query = state.query.slice(0, -1);
    state.selected = 0;
    return { type: "none" };
  }
  if (key === "\r" || key === "\n")
    return sel ? { type: "get", entry: sel } : { type: "none" };
  // Uppercase commands, lowercase types into search — so searching
  // "arch" or "cachy" never triggers resolve/copy/open by accident.
  if (key === "R" || key === "C" || key === "O") {
    if (!sel) return { type: "none" };
    return {
      type: key === "R" ? "resolve" : key === "C" ? "copy" : "open",
      entry: sel,
    };
  }
  if (key.length === 1 && key >= " " && key !== "\x7f") {
    state.query += key;
    state.selected = 0;
  }
  return { type: "none" };
}

async function copyText(text: string): Promise<void> {
  process.stdout.write(
    `\x1b]52;c;${Buffer.from(text).toString("base64")}\x07`,
  );
  for (const cmd of [["wl-copy"], ["xclip", "-selection", "clipboard"], ["pbcopy"]]) {
    if (which(cmd[0])) {
      const p = Bun.spawn(cmd, { stdin: "pipe", stdout: "ignore", stderr: "ignore" });
      p.stdin.write(text);
      await p.stdin.end();
      break;
    }
  }
}

export async function runTui(query = ""): Promise<void> {
  const state = initialState(query);
  const out = process.stdout;
  out.write("\x1b[?1049h\x1b[?25l");
  process.stdin.setRawMode?.(true);
  process.stdin.resume();
  let spinner: ReturnType<typeof setInterval> | null = null;

  const draw = () => {
    const cols = out.columns ?? 112;
    const rows = out.rows ?? 34;
    out.write(`\x1b[H${render(state, cols, rows)}\x1b[J`);
  };
  const cleanup = () => {
    if (spinner) clearInterval(spinner);
    process.stdin.setRawMode?.(false);
    out.write("\x1b[?25h\x1b[?1049l");
  };
  process.on("SIGWINCH", draw);
  draw();

  const runAction = async (action: Action) => {
    if (action.type === "none" || state.busy) return;
    const { entry } = action;
    try {
      if (action.type === "open") {
        const opener = which("xdg-open") ?? which("open");
        if (opener) Bun.spawn([opener, entry.homepage], { stdout: "ignore", stderr: "ignore" });
        state.status = `opened ${entry.homepage}`;
        draw();
        return;
      }
      state.busy = `resolving ${entry.name} from official source…`;
      spinner = setInterval(draw, 120);
      draw();
      const resolved =
        state.resolved[entry.id] ?? (await resolveAndCache(entry));
      state.resolved[entry.id] = resolved;
      if (action.type === "resolve") {
        state.status = `✓ ${resolved.filename} · ${formatSize(resolved.size)} · sha256 ${resolved.sha256.slice(0, 12)}…`;
      } else if (action.type === "copy") {
        await copyText(resolved.url);
        state.status = `copied ${resolved.url}`;
      } else if (action.type === "get") {
        const cmd = buildDownloadCommand(resolved, "wget");
        state.busy = `downloading ${resolved.filename} with wget -c…`;
        draw();
        // wget owns the terminal while it runs: leave alt-screen so its
        // progress bar is readable, then come back for the popup.
        cleanup();
        const proc = Bun.spawn(cmd, { stdout: "inherit", stderr: "inherit" });
        const code = await proc.exited;
        out.write("\x1b[?1049h\x1b[?25l");
        process.stdin.setRawMode?.(true);
        const sum = resolved.checksum ?? resolved.sha256;
        const algo = resolved.checksumAlgo ?? "sha256";
        state.popup =
          code === 0
            ? [
                `✓ ${resolved.filename}`,
                "downloaded with wget -c to ~/Downloads/isos —",
                sum
                  ? `verify: isowho verify ${entry.id} <file> (${algo} pinned)`
                  : "no checksum published by the project",
                sum ? `${algo} ${sum.slice(0, 24)}…` : "",
              ]
            : [
                `✗ wget exited ${code} — rerun to resume with -c`,
                `try: isowho get ${entry.id} --via print`,
              ];
        state.status =
          code === 0 ? `✓ ${resolved.filename}` : `✗ download failed (${code})`;
      }
    } catch (err) {
      state.popup = [
        `✗ ${(err as Error).message}`,
        "official source unreachable or layout changed —",
        `homepage: ${entry.homepage}`,
      ];
      state.status = `✗ ${(err as Error).message}`;
    } finally {
      if (spinner) clearInterval(spinner);
      spinner = null;
      state.busy = null;
      draw();
    }
  };

  await new Promise<void>((resolve) => {
    process.stdin.on("data", (data: Buffer) => {
      const key = data.toString();
      // Split escape sequences from plain text chunks.
      const keys = key.match(/\x1b\[[AB]|\x1b|[\s\S]/g) ?? [];
      for (const k of keys) {
        const action = handleKey(state, k);
        if (state.quit) {
          cleanup();
          resolve();
          return;
        }
        draw();
        void runAction(action);
      }
    });
  });
}
