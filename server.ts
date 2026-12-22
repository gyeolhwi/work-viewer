// Work Viewer — ~/Work 폴더·문서·에이전트를 브라우저에서 실시간으로 보는 서버. 쓰기는 /api/upload(새 파일 추가)와 /api/file(텍스트 저장·휴지통 이동)뿐이다.
import { watch, realpathSync, statSync, existsSync } from "node:fs";
import { readdir, stat, realpath, writeFile, unlink, mkdir, rename } from "node:fs/promises";
import { join, resolve, relative, basename, dirname, extname, sep } from "node:path";
import { agentSummary } from "./agent-summary.ts";

const ROOT = realpathSync(resolve(process.env.WORK_ROOT ?? `${process.env.HOME}/Work`));
const PORT = Number(process.env.PORT ?? 7320);
const HOST = process.env.HOST ?? "127.0.0.1";
const PUBLIC = join(import.meta.dir, "public");
// 작업공간 밖에서 따로 여는 폴더: MOUNTS="Downloads=/home/me/Downloads,이름=경로". 루트 목록에 이 이름으로 보인다.
const MOUNTS = new Map<string, string>();
for (const pair of (process.env.MOUNTS ?? "").split(",")) {
  const i = pair.indexOf("="), name = pair.slice(0, i).trim(), dir = pair.slice(i + 1).trim();
  if (i < 1 || !dir || /[\/\\]/.test(name) || name.startsWith(".")) continue;
  try { if (statSync(dir).isDirectory()) MOUNTS.set(name, realpathSync(resolve(dir))); } catch { console.warn(`MOUNTS: ${dir} 없음, 건너뜀`); }
}

// 실시간 감시에서 빼는 경로 조각 (잡음이 많거나 볼 일이 없는 것)
const NOISE = [/(^|\/)\.git(\/|$)/, /node_modules/, /__pycache__/, /(^|\/)\.omc(\/|$)/, /(^|\/)\.cache(\/|$)/, /(^|\/)\.trash(\/|$)/,
  // 빌드·개발 서버 캐시 (Next.js .next, Turborepo, Vite, Nuxt, Svelte, Parcel, 파이썬 도구 캐시)
  /(^|\/)\.(next|turbo|nuxt|svelte-kit|parcel-cache|vite|pytest_cache|mypy_cache|ruff_cache)(\/|$)/,
  /\.swp$/, /~$/, /\.DS_Store$/, /(^|\/)venvs\//, /\.tmp$/, /(^|\/)\.ovis(\/|$)/,
  /\.tmp\.\d+\.[0-9a-f]+$/, /(^|\/)sed[A-Za-z0-9]{6}$/, /\.sw[a-p]x?$/, /(^|\/)\.#/, /(^|\/)4913$/, /\.crswap$/];
// 원자적 저장(임시 파일에 쓰고 이름 바꾸기)을 '수정'으로 보기 위한 기록
const TMP_WRITE = /^(.*)\.tmp\.\d+\.[0-9a-f]+$/;
const recentTmp = new Map<string, number>();
// 목록·검색에서 숨기는 이름
const HIDDEN = new Set([".git", "node_modules", "__pycache__", ".DS_Store", ".omc", ".trash"]);
// 내용을 내려주지 않는 파일 (이름만 보임)
const SECRET = [/^\.env(\..*)?$/, /\.pem$/, /\.key$/, /^id_(rsa|ed25519|ecdsa)/, /credential/i, /\.p12$/];

const TEXT_EXT = new Set([".md", ".txt", ".json", ".yaml", ".yml", ".toml", ".ts", ".tsx", ".js", ".jsx", ".mjs", ".cjs",
  ".py", ".sh", ".bash", ".zsh", ".css", ".scss", ".html", ".htm", ".php", ".sql", ".xml", ".svg", ".csv", ".tsv", ".ini",
  ".conf", ".cfg", ".env.example", ".log", ".rs", ".go", ".java", ".kt", ".rb", ".lua", ".vue", ".svelte", ".gitignore",
  ".gitattributes", ".service", ".lock", ".dockerfile", ".asp", ".jsp", ".htaccess"]);
const MIME: Record<string, string> = {
  ".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".gif": "image/gif", ".webp": "image/webp",
  ".svg": "image/svg+xml", ".avif": "image/avif", ".ico": "image/x-icon", ".bmp": "image/bmp", ".pdf": "application/pdf",
  ".mp4": "video/mp4", ".webm": "video/webm", ".mov": "video/quicktime", ".mp3": "audio/mpeg", ".wav": "audio/wav",
  ".html": "text/plain; charset=utf-8", ".css": "text/css; charset=utf-8", ".js": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8", ".woff2": "font/woff2", ".otf": "font/otf", ".ttf": "font/ttf",
};

// ---------- 경로 안전 ----------
// 첫 조각이 마운트 이름이면 그 폴더가 기준(base)이다. 기준 밖으로는 실제 경로로도 나갈 수 없다.
async function safe(rel: string): Promise<string | null> {
  let clean = (rel ?? "").replace(/^\/+/, "");
  const head = clean.split("/")[0];
  const base = MOUNTS.get(head) ?? ROOT;
  if (MOUNTS.has(head)) clean = clean.slice(head.length).replace(/^\/+/, "");
  const abs = resolve(base, clean);
  if (abs !== base && !abs.startsWith(base + sep)) return null;
  try {
    const real = await realpath(abs);
    if (real !== base && !real.startsWith(base + sep)) return null;
    return real;
  } catch { return null; }
}
function relOf(abs: string) {
  for (const [name, dir] of MOUNTS) if (abs === dir || abs.startsWith(dir + sep)) return [name, ...relative(dir, abs).split(sep).filter(Boolean)].join("/");
  return relative(ROOT, abs).split(sep).join("/");
}
const isSecret = (name: string) => SECRET.some((r) => r.test(name));
// SHOW_SECRETS=1 로 켠 서버에서만 비밀 파일도 보고 고치고 지울 수 있다. 기본은 숨긴다(로그인이 없으므로).
const SHOW_SECRETS = process.env.SHOW_SECRETS === "1";

// 업로드 파일 이름: 경로 조각·점으로 시작하는 이름(.envrc 등)·비밀 이름은 받지 않는다
const badUploadName = (n: string) => !n || n.startsWith(".") || /[\/\\\0]/.test(n) || HIDDEN.has(n) || isSecret(n);
// 업로드를 받는 주소. DNS 리바인딩(공격자 도메인이 127.0.0.1을 가리킴)을 막으려고 정해 둔 이름만 받는다.
// tailnet 주소(*.ts.net)는 Tailscale만 발급하므로 허용. 그 밖의 이름은 ALLOWED_HOSTS(쉼표 구분)에 적는다.
const ALLOWED_HOSTS = new Set(["localhost", "127.0.0.1", "[::1]", ...(process.env.ALLOWED_HOSTS ?? "").split(",").map((h) => h.trim()).filter(Boolean)]);
const hostOk = (host: string) => { const name = host.replace(/:\d+$/, ""); return ALLOWED_HOSTS.has(name) || name.endsWith(".ts.net"); };
// 다른 사이트가 몰래 POST 하는 것(CSRF)을 막는다: Origin 이 이 서버 주소(프록시면 X-Forwarded-Host)와 같고 허용된 이름이어야 한다
function sameOrigin(req: Request): boolean {
  const o = req.headers.get("origin");
  if (!o) return false;
  let host: string;
  try { host = new URL(o).host; } catch { return false; }
  return hostOk(host) && [req.headers.get("host"), req.headers.get("x-forwarded-host")].includes(host);
}
// 비밀 파일 내용을 내줄지: 켠 서버이고, 허용된 Host 로 왔고(DNS 리바인딩으로 키를 읽지 못하게), 점으로 시작하는 폴더(.ssh·.trash 등) 밖이어야 한다
const secretOk = (req: Request, abs: string) => SHOW_SECRETS && hostOk(req.headers.get("host") ?? "")
  && !relOf(abs).split("/").slice(0, -1).some((seg) => seg.startsWith(".") || HIDDEN.has(seg));
// 폴더(dir)에 새 파일만 쓴다. 같은 이름이 있으면 덮어쓰지 않는다(wx).
async function upload(req: Request, dirRel: string): Promise<Response> {
  if (!sameOrigin(req)) return json({ error: "다른 주소에서 온 요청은 받지 않습니다" }, 403);
  const dir = await safe(dirRel);
  // .git/hooks·.omc 같은 숨김 폴더에는 올리지 않는다
  if (!dir || relOf(dir).split("/").some((seg) => seg.startsWith(".") || HIDDEN.has(seg)) || !(await stat(dir)).isDirectory())
    return json({ error: "올릴 폴더를 찾을 수 없습니다" }, 404);
  const files = (await req.formData()).getAll("file").filter((f): f is File => f instanceof File);
  if (!files.length) return json({ error: "파일이 없습니다" }, 400);
  const saved: string[] = [], errors: { name: string; error: string; status: number }[] = [];
  for (const f of files) {
    if (badUploadName(f.name)) { errors.push({ name: f.name, error: "받을 수 없는 파일 이름", status: 400 }); continue; }
    const dest = join(dir, f.name);
    try {
      await writeFile(dest, new Uint8Array(await f.arrayBuffer()), { flag: "wx" });
      saved.push(relOf(dest));
    } catch (e: any) {
      if (e?.code === "EEXIST") { errors.push({ name: f.name, error: "같은 이름의 파일이 이미 있습니다", status: 409 }); continue; }
      // wx 로 우리가 만든 파일이므로, 쓰다 실패한 반쪽 파일은 지워 다시 올릴 수 있게 한다
      await unlink(dest).catch(() => {});
      errors.push({ name: f.name, error: `저장 실패 (${e?.code ?? e?.message ?? e})`, status: 500 });
    }
  }
  return json({ saved, errors }, saved.length ? 200 : errors[0].status);
}
// 고치거나 지울 수 있는 파일인지 본다. 올리기와 같은 방어에 더해 비밀 파일·폴더는 받지 않는다.
async function editable(req: Request, rel: string): Promise<string | Response> {
  if (!sameOrigin(req)) return json({ error: "다른 주소에서 온 요청은 받지 않습니다" }, 403);
  const abs = await safe(rel);
  const dirs = abs ? relOf(abs).split("/") : [], name = dirs.pop() ?? "";
  // 점으로 시작하는 폴더는 늘 막는다. 점으로 시작하는 파일 이름은 보여 주기로 한 비밀 파일(.env 등)만 받는다.
  if (!abs || dirs.some((seg) => seg.startsWith(".") || HIDDEN.has(seg)) || HIDDEN.has(name) || (isSecret(name) ? !SHOW_SECRETS : name.startsWith(".")) || !(await stat(abs)).isFile())
    return json({ error: "고치거나 지울 수 있는 파일이 아닙니다" }, 404);
  return abs;
}
// 텍스트 파일 내용을 바꾼다. 편집을 연 뒤 파일이 바뀌었으면(mtime 불일치) 덮어쓰지 않는다.
async function saveFile(req: Request, rel: string, mtime: string | null): Promise<Response> {
  const abs = await editable(req, rel);
  if (abs instanceof Response) return abs;
  if (!isText(basename(abs))) return json({ error: "텍스트 파일만 고칠 수 있습니다" }, 415);
  const body = new Uint8Array(await req.arrayBuffer());
  if (body.length >= 3_000_000) return json({ error: "3MB 이상은 저장하지 않습니다" }, 413);
  // shortcut: 확인과 쓰기 사이의 아주 짧은 틈은 막지 못한다, 여러 사람이 동시에 고치게 되면 잠금으로 바꾼다
  if ((await stat(abs)).mtimeMs !== Number(mtime)) return json({ error: "여는 사이에 파일이 바뀌었습니다. 다시 불러와 주세요" }, 409);
  await writeFile(abs, body);
  return json({ path: relOf(abs), mtime: (await stat(abs)).mtimeMs });
}
// 지우지 않고 기준 폴더의 .trash/<시각>/<원래 경로> 로 옮긴다 (되살릴 수 있게).
async function trashFile(req: Request, rel: string): Promise<Response> {
  const abs = await editable(req, rel);
  if (abs instanceof Response) return abs;
  // 링크를 지우면 링크가 아니라 가리키는 원본이 옮겨지므로, 요청한 경로가 실제 경로와 다르면 받지 않는다
  if (relOf(abs) !== rel.replace(/^\/+|\/+$/g, "")) return json({ error: "링크로 연결된 파일은 여기서 지울 수 없습니다" }, 400);
  const base = [...MOUNTS.values()].find((d) => abs.startsWith(d + sep)) ?? ROOT;
  const dest = join(base, ".trash", new Date().toISOString().replace(/[:.]/g, "-"), relative(base, abs));
  await mkdir(dirname(dest), { recursive: true });
  await rename(abs, dest);
  return json({ trashed: relative(base, dest).split(sep).join("/") });
}
const isText = (name: string) => {
  const e = extname(name).toLowerCase();
  if (SHOW_SECRETS && isSecret(name)) return e !== ".p12"; // .env·.pem·.key 는 글자 파일이다
  return TEXT_EXT.has(e) || ["Dockerfile", "Makefile", "LICENSE", "README", "AGENTS", "CLAUDE"].includes(name) || (!e && !name.startsWith("."));
};

// ---------- 활동 기록 ----------
type Activity = { t: number; path: string; kind: "created" | "modified" | "deleted"; project: string | null; dir: boolean };
const activity: Activity[] = [];
// 기록은 파일에 남겨 서버를 다시 켜도 유지한다 (최근 KEEP_DAYS일)
const KEEP_DAYS = 30;
const STATE_DIR = process.env.STATE_DIR ?? `${process.env.HOME}/.local/state/work-viewer`;
const LOG_FILE = `${STATE_DIR}/activity.jsonl`;
const { mkdirSync, readFileSync, appendFileSync, writeFileSync } = await import("node:fs");
mkdirSync(STATE_DIR, { recursive: true });
try {
  const cut = Date.now() - KEEP_DAYS * 86400000;
  const rows = readFileSync(LOG_FILE, "utf8").split("\n").filter(Boolean).map((l) => { try { return JSON.parse(l); } catch { return null; } })
    .filter((a) => a && a.t >= cut && !NOISE.some((r) => r.test(a.path))); // 규칙이 늘면 지난 기록에서도 뺀다
  activity.push(...rows.reverse());
  writeFileSync(LOG_FILE, rows.slice().reverse().map((a) => JSON.stringify(a)).join("\n") + (rows.length ? "\n" : ""));
} catch {}
const lastSeen = new Map<string, number>();
const projectTouched = new Map<string, number>();
for (const a of activity) if (a.project && !projectTouched.has(a.project)) projectTouched.set(a.project, a.t);
const clients = new Set<ReadableStreamDefaultController>();
const enc = new TextEncoder();

function broadcast(event: string, data: unknown) {
  const msg = enc.encode(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
  for (const c of clients) { try { c.enqueue(msg); } catch { clients.delete(c); } }
}
function projectOf(rel: string): string | null {
  const m = rel.match(/^Projects\/([^/]+)/);
  return m ? m[1] : null;
}

watch(ROOT, { recursive: true }, (_ev, file) => {
  if (!file) return;
  const rel = String(file).split(sep).join("/");
  const tm = rel.match(TMP_WRITE);
  if (tm) { recentTmp.set(tm[1], Date.now()); return; }
  if (NOISE.some((r) => r.test(rel))) return;
  const now = Date.now();
  const prev = lastSeen.get(rel) ?? 0;
  lastSeen.set(rel, now);
  if (now - prev < 800) return; // 같은 파일 연속 이벤트 합치기
  let kind: Activity["kind"] = "modified";
  let dir = false;
  try {
    const s = statSync(join(ROOT, rel));
    dir = s.isDirectory();
    if (s.birthtimeMs > 0 && now - s.birthtimeMs < 2000 && now - (recentTmp.get(rel) ?? 0) > 3000) kind = "created";
  } catch { kind = "deleted"; }
  if (dir && kind === "modified") return; // 폴더 mtime 변화는 하위 파일 이벤트로 충분
  const a: Activity = { t: now, path: rel, kind, project: projectOf(rel), dir };
  activity.unshift(a);
  if (activity.length > 50_000) activity.length = 50_000;
  try { appendFileSync(LOG_FILE, JSON.stringify(a) + "\n"); } catch {}
  if (a.project) { projectTouched.set(a.project, now); gitCache.delete(a.project); }
  broadcast("activity", a);
});
setInterval(() => { const cut = Date.now() - 10_000; for (const [k, v] of lastSeen) if (v < cut) lastSeen.delete(k); for (const [k, v] of recentTmp) if (v < cut) recentTmp.delete(k); }, 30_000);

// ---------- git ----------
type GitInfo = { branch: string; dirty: number; ahead: number; behind: number; last?: { subject: string; date: string }; worktrees: number; recent: { s: string; t: number }[] };
const gitCache = new Map<string, { at: number; info: GitInfo | null }>();
async function sh(cmd: string[], cwd: string): Promise<string> {
  const p = Bun.spawn(cmd, { cwd, stdout: "pipe", stderr: "ignore", env: { ...process.env, GIT_OPTIONAL_LOCKS: "0" } });
  const out = await new Response(p.stdout).text();
  await p.exited;
  return out;
}
async function gitInfo(name: string, dir: string): Promise<GitInfo | null> {
  const c = gitCache.get(name);
  if (c && Date.now() - c.at < 15_000) return c.info;
  let info: GitInfo | null = null;
  if (existsSync(join(dir, ".git"))) {
    const [st, log, wt, rec] = await Promise.all([
      sh(["git", "status", "--porcelain=v2", "--branch"], dir),
      sh(["git", "log", "-1", "--format=%s%x00%cI"], dir),
      sh(["git", "worktree", "list", "--porcelain"], dir),
      // 홈 요약용: 최근 7일 커밋 (제목·시각)
      sh(["git", "log", "--since=7.days.ago", "-n", "40", "--format=%ct%x00%s"], dir),
    ]);
    const branch = st.match(/^# branch\.head (.+)$/m)?.[1] ?? "?";
    const ab = st.match(/^# branch\.ab \+(\d+) -(\d+)$/m);
    const dirty = st.split("\n").filter((l) => /^[12u?] /.test(l)).length;
    const [subject, date] = log.trim().split("\0");
    info = { branch, dirty, ahead: Number(ab?.[1] ?? 0), behind: Number(ab?.[2] ?? 0),
      last: subject ? { subject, date } : undefined, worktrees: Math.max(0, (wt.match(/^worktree /gm)?.length ?? 1) - 1),
      recent: rec.split("\n").filter(Boolean).map((l) => { const [t, ...r] = l.split("\0"); return { s: r.join(" "), t: Number(t) * 1000 }; }) };
  }
  gitCache.set(name, { at: Date.now(), info });
  return info;
}

// Git 탭: 프로젝트마다 브랜치·워크트리·최근 14일 커밋(모든 브랜치)
async function gitDetail(name: string, dir: string) {
  const [info, refs, wt, log, remote] = await Promise.all([
    gitInfo(name, dir),
    sh(["git", "for-each-ref", "refs/heads", "--sort=-committerdate", "--format=%(refname:short)%00%(committerdate:unix)%00%(subject)%00%(upstream:track,nobracket)"], dir),
    sh(["git", "worktree", "list", "--porcelain"], dir),
    sh(["git", "log", "--all", "--since=14.days.ago", "-n", "300", "--format=@@%h%x00%ct%x00%S%x00%s", "--shortstat"], dir),
    sh(["git", "remote", "get-url", "origin"], dir),
  ]);
  const branches = refs.split("\n").filter(Boolean).map((l) => {
    const [b, t, subject, track] = l.split("\0");
    return { name: b, t: Number(t) * 1000, subject, track: track || "" };
  });
  const worktrees = wt.split("\n\n").map((blk) => ({
    path: blk.match(/^worktree (.+)$/m)?.[1] ?? "", branch: blk.match(/^branch refs\/heads\/(.+)$/m)?.[1] ?? "" }))
    .filter((w) => w.path && w.path !== dir).map((w) => ({ ...w, path: relative(ROOT, w.path) || w.path }));
  const commits = log.split("@@").filter(Boolean).map((chunk) => {
    const [head, ...rest] = chunk.split("\n");
    const [h, t, src, ...sub] = head.split("\0");
    const st = rest.join(" ");
    const n = (re: RegExp) => Number(st.match(re)?.[1] ?? 0);
    return { h, t: Number(t) * 1000, branch: (src || "").replace(/^refs\/(heads|remotes)\//, ""), s: sub.join(" "),
      files: n(/(\d+) files? changed/), add: n(/(\d+) insertions?/), del: n(/(\d+) deletions?/) };
  });
  // 원격 주소에서 계정 정보는 빼고 웹 주소로
  const m = remote.trim().match(/github\.com[:/](.+?)(?:\.git)?$/);
  return { name, branch: info?.branch, dirty: info?.dirty ?? 0, ahead: info?.ahead ?? 0, behind: info?.behind ?? 0,
    github: m ? `https://github.com/${m[1]}` : null, branches, worktrees, commits };
}
// 커밋 그래프: 모든 브랜치를 위상 순서로, 부모 해시와 ref 이름까지
async function gitGraph(name: string, n: number) {
  const dir = join(ROOT, "Projects", name);
  if (name.includes("/") || name.startsWith(".") || !existsSync(join(dir, ".git"))) return null;
  const out = await sh(["git", "log", "--all", "--topo-order", "-n", String(n), "--format=%H%x00%P%x00%ct%x00%D%x00%s%x00%an"], dir);
  return out.split("\n").filter(Boolean).map((l) => {
    const [h, p, t, refs, s, a] = l.split("\0");
    return { h, p: p ? p.split(" ") : [], t: Number(t) * 1000, refs: refs ? refs.split(", ").filter((r) => r !== "origin/HEAD" && !r.startsWith("refs/stash")) : [], s, a };
  });
}
async function gitAll() {
  const base = join(ROOT, "Projects");
  const ents = (await readdir(base, { withFileTypes: true }).catch(() => [])).filter((e) => e.isDirectory() && !e.name.startsWith("."));
  const out = await Promise.all(ents.map((e) => existsSync(join(base, e.name, ".git")) ? gitDetail(e.name, join(base, e.name)) : null));
  return out.filter(Boolean);
}

// ---------- 프로젝트 ----------
const DATED = /^(\d{4}-\d{2}-\d{2})(?:[_-](.+))?$/;
async function newestMtime(dir: string, depth = 2): Promise<number> {
  let best = 0;
  let ents: import("node:fs").Dirent[] = [];
  try { ents = await readdir(dir, { withFileTypes: true }); } catch { return 0; }
  for (const e of ents) {
    if (HIDDEN.has(e.name) || e.name === "backups") continue;
    const p = join(dir, e.name);
    try {
      const s = await stat(p);
      best = Math.max(best, s.mtimeMs);
      if (e.isDirectory() && depth > 0) best = Math.max(best, await newestMtime(p, depth - 1));
    } catch {}
  }
  return best;
}
async function readTitle(dir: string): Promise<string | null> {
  for (const f of ["README.md", "readme.md"]) {
    try {
      const txt = await Bun.file(join(dir, f)).text();
      const h = txt.match(/^#\s+(.+)$/m)?.[1];
      const para = txt.replace(/^---[\s\S]*?---/, "").split("\n").map((l) => l.trim())
        .find((l) => l && !l.startsWith("#") && !l.startsWith(">") && !l.startsWith("|") && !l.startsWith("```") && !l.startsWith("-"));
      return JSON.stringify({ h, para: para?.replace(/\*\*/g, "").slice(0, 160) });
    } catch {}
  }
  return null;
}
async function listProjects() {
  const base = join(ROOT, "Projects");
  const ents = (await readdir(base, { withFileTypes: true }).catch(() => [])).filter((e) => e.isDirectory() && !e.name.startsWith("."));
  return Promise.all(ents.map(async (e) => {
    const dir = join(base, e.name);
    const kids = (await readdir(dir, { withFileTypes: true })).filter((k) => !HIDDEN.has(k.name));
    const git = await gitInfo(e.name, dir);
    const items = kids.filter((k) => k.isDirectory() && DATED.test(k.name)).map((k) => k.name).sort().reverse();
    let backups: string[] = [];
    if (kids.some((k) => k.name === "backups" && k.isDirectory())) {
      backups = (await readdir(join(dir, "backups"))).filter((n) => DATED.test(n)).sort().reverse();
    }
    const kind = git ? "git" : e.name.startsWith("_") ? "common" : items.length || backups.length || /\./.test(e.name) ? "site" : "folder";
    const t = await readTitle(dir);
    const title = t ? JSON.parse(t) : null;
    const mtime = Math.max(await newestMtime(dir, git ? 1 : 2), projectTouched.get(e.name) ?? 0) || (await stat(dir)).mtimeMs;
    return { name: e.name, kind, git, items: items.slice(0, 6), itemCount: items.length, lastBackup: backups[0] ?? null,
      backupCount: backups.length, title: title?.h ?? null, blurb: title?.para ?? null, mtime, touched: projectTouched.get(e.name) ?? null,
      entries: kids.length };
  }));
}

// ---------- 디렉터리·파일 ----------
async function listDir(abs: string) {
  const ents = await readdir(abs, { withFileTypes: true });
  const out = await Promise.all(ents.filter((e) => !HIDDEN.has(e.name)).map(async (e) => {
    const p = join(abs, e.name);
    try {
      const s = await stat(p);
      let count: number | null = null;
      if (s.isDirectory()) { try { count = (await readdir(p)).filter((n) => !HIDDEN.has(n)).length; } catch {} }
      return { name: e.name, dir: s.isDirectory(), size: s.size, mtime: s.mtimeMs, count, secret: isSecret(e.name) };
    } catch { return null; }
  }));
  return out.filter(Boolean);
}

// ---------- 문서 색인 ----------
async function parseIndex(file: string, prefix: string) {
  try {
    const txt = await Bun.file(file).text();
    const block = txt.match(/```ya?ml\n([\s\S]*?)```/)?.[1];
    if (!block) return [];
    const y: any = Bun.YAML.parse(block);
    const arr = y?.docs ?? y?.documents ?? [];
    return arr.map((d: any) => ({ ...d, path: prefix + d.path, scope: prefix ? prefix.split("/")[1] : "Work" }));
  } catch { return []; }
}
async function docsIndex() {
  const all = await parseIndex(join(ROOT, "INDEX.md"), "");
  for (const e of await readdir(join(ROOT, "Projects"), { withFileTypes: true }).catch(() => [])) {
    if (e.isDirectory()) all.push(...await parseIndex(join(ROOT, "Projects", e.name, "INDEX.md"), `Projects/${e.name}/`));
  }
  return all;
}

// ---------- 검색 ----------
async function search(q: string) {
  const needle = q.toLowerCase();
  const hits: { path: string; dir: boolean; mtime: number }[] = [];
  let visited = 0;
  async function walk(abs: string, depth: number) {
    if (hits.length >= 120 || visited > 40_000 || depth > 12) return;
    let ents: import("node:fs").Dirent[] = [];
    try { ents = await readdir(abs, { withFileTypes: true }); } catch { return; }
    for (const e of ents) {
      visited++;
      if (HIDDEN.has(e.name) || e.name === "backups" || e.name === "Obsidian" || e.name === "notion-original") continue;
      const p = join(abs, e.name);
      if (e.name.toLowerCase().includes(needle)) {
        try { hits.push({ path: relOf(p), dir: e.isDirectory(), mtime: (await stat(p)).mtimeMs }); } catch {}
      }
      if (e.isDirectory() && !e.isSymbolicLink()) await walk(p, depth + 1);
    }
  }
  await walk(join(ROOT, "Projects"), 0);
  await walk(join(ROOT, "docs"), 0);
  return hits.sort((a, b) => b.mtime - a.mtime);
}

// ---------- 에이전트 (herdr) ----------
let agents: any[] = [];
let agentsJson = "";
async function pollAgents() {
  try {
    const out = await sh(["herdr", "agent", "list"], ROOT);
    const list = JSON.parse(out)?.result?.agents ?? [];
    const slim = await Promise.all(list.map(async (a: any) => {
      const cwd = a.foreground_cwd ?? a.cwd ?? "";
      const rel = cwd.startsWith(ROOT) ? relOf(cwd) : cwd;
      const summary = await agentSummary(a.pane_id, a.agent, sh, ROOT).catch(() => null);
      return { id: a.pane_id, agent: a.agent, status: a.agent_status, title: a.terminal_title_stripped || a.name,
        cwd: rel, project: projectOf(rel), workspace: a.workspace_id, focused: a.focused, summary };
    }));
    const j = JSON.stringify(slim);
    if (j !== agentsJson) { agentsJson = j; agents = slim; broadcast("agents", agents); }
  } catch { if (agentsJson !== "[]") { agentsJson = "[]"; agents = []; broadcast("agents", agents); } }
}
pollAgents();
setInterval(pollAgents, 3000);

// ---------- HTTP ----------
const json = (d: unknown, status = 200) => new Response(JSON.stringify(d), {
  status, headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" } });

// ---------- 한글 문서 ----------
const HWP_MAX = 50_000_000, HWP_TIMEOUT = 30_000, HWP_JOBS = 2; // 무거운 문서는 하나에 수백 MB 를 쓴다
let hwpRunning = 0;
const hwpQueue: (() => void)[] = [];
const SANDBOX = { "cache-control": "no-cache", "x-content-type-options": "nosniff", "content-security-policy": "sandbox" };
// 화면 안 iframe 에 그대로 보이므로 안내도 HTML 로 답한다
const hwpNote = (msg: string, status: number) => new Response(
  `<!doctype html><html lang="ko"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>미리보기 안내</title><p style="font:16px/1.6 sans-serif;padding:24px;color:#555">${msg}</p></html>`,
  { status, headers: { ...SANDBOX, "content-type": "text/html; charset=utf-8" } });
async function renderHwp(abs: string, signal: AbortSignal): Promise<Response> {
  if (hwpRunning >= HWP_JOBS) await new Promise<void>((go) => hwpQueue.push(go)); // 끝난 변환이 자리를 그대로 넘긴다
  else hwpRunning++;
  try { return signal.aborted ? new Response(null, { status: 499 }) : await convertHwp(abs, signal); }
  finally { const next = hwpQueue.shift(); if (next) next(); else hwpRunning--; }
}
async function convertHwp(abs: string, signal: AbortSignal): Promise<Response> {
  if ((await stat(abs)).size > HWP_MAX) return hwpNote("50MB가 넘는 문서는 미리 볼 수 없습니다. 내려받아 여세요.", 413);
  // shortcut: 변환 중 서버가 강제로 죽으면 자식이 끝날 때까지 남는다, 직접 실행에서 문제가 되면 자식에도 시간 제한을 둔다
  // --no-install: 의존성이 없을 때 bun 이 몰래 내려받지 않게 한다
  const p = Bun.spawn([process.execPath, "--no-install", join(import.meta.dir, "hwp-render.ts"), abs],
    { cwd: import.meta.dir, stdout: "pipe", stderr: "pipe", signal, timeout: HWP_TIMEOUT, killSignal: "SIGKILL" });
  const [html, err, code] = await Promise.all([new Response(p.stdout).arrayBuffer(), new Response(p.stderr).text(), p.exited]);
  if (code === 0) return new Response(html, { headers: { ...SANDBOX, "content-type": "text/html; charset=utf-8" } });
  if (p.signalCode) return hwpNote("문서를 바꾸는 데 너무 오래 걸려 멈췄습니다. 내려받아 여세요.", 504);
  if (/Cannot find (module|package)/.test(err)) return hwpNote("한글 문서 변환 도구가 설치되지 않았습니다. 뷰어 폴더에서 bun install 을 실행하세요.", 503);
  if (/암호/.test(err)) return hwpNote("암호가 걸린 문서라 미리 볼 수 없습니다. 내려받아 여세요.", 422);
  if (/hwp3/.test(err)) return hwpNote("한글 3.x 이전 형식이라 미리 볼 수 없습니다. 내려받아 여세요.", 422);
  console.error(`hwp: ${relOf(abs)}: ${err.slice(0, 500)}`);
  return hwpNote("문서가 깨졌거나 지원하지 않는 형식이라 미리 볼 수 없습니다. 내려받아 여세요.", 422);
}

Bun.serve({
  port: PORT, hostname: HOST, idleTimeout: 0,
  async fetch(req) {
    const url = new URL(req.url);
    const p = url.pathname;
    try {
      if (p === "/api/events") {
        let ctl: ReadableStreamDefaultController;
        let hb: ReturnType<typeof setInterval>;
        const stream = new ReadableStream({
          start(c) {
            ctl = c; clients.add(c);
            c.enqueue(enc.encode(`retry: 2000\nevent: agents\ndata: ${JSON.stringify(agents)}\n\n`));
            hb = setInterval(() => { try { c.enqueue(enc.encode(": hb\n\n")); } catch { clearInterval(hb); } }, 20_000);
          },
          cancel() { clients.delete(ctl); clearInterval(hb); },
        });
        return new Response(stream, { headers: { "content-type": "text/event-stream", "cache-control": "no-store", connection: "keep-alive" } });
      }
      if (p === "/api/projects") return json(await listProjects());
      if (p === "/api/activity") {
        const since = Number(url.searchParams.get("since") ?? 0);
        const limit = Number(url.searchParams.get("limit") ?? 5000);
        const out = [];
        for (const a of activity) { if (a.t < since || out.length >= limit) break; out.push(a); }
        return json(out);
      }
      if (p === "/api/agents") return json(agents);
      if (p === "/api/git") return json(await gitAll());
      if (p === "/api/git/graph") {
        const g = await gitGraph(url.searchParams.get("p") ?? "", Math.min(1000, Number(url.searchParams.get("n") ?? 150)));
        return g ? json(g) : json({ error: "not found" }, 404);
      }
      if (p === "/api/docs") return json(await docsIndex());
      if (p === "/api/index") {
        const abs = await safe(url.searchParams.get("path") ?? "");
        if (!abs || basename(abs) !== "INDEX.md") return json({ error: "not found" }, 404);
        const dir = relOf(abs).split("/").slice(0, -1).join("/");
        return json(await parseIndex(abs, dir ? dir + "/" : ""));
      }
      if (p === "/api/search") return json(await search(url.searchParams.get("q") ?? ""));
      if (p === "/api/upload" && req.method === "POST") return await upload(req, url.searchParams.get("path") ?? "");
      if (p === "/api/file" && req.method === "PUT") return await saveFile(req, url.searchParams.get("path") ?? "", url.searchParams.get("mtime"));
      if (p === "/api/file" && req.method === "DELETE") return await trashFile(req, url.searchParams.get("path") ?? "");
      if (p === "/api/ls") {
        const abs = await safe(url.searchParams.get("path") ?? "");
        if (!abs) return json({ error: "not found" }, 404);
        const entries = await listDir(abs);
        if (abs === ROOT) for (const [name, dir] of MOUNTS) {
          const s = await stat(dir).catch(() => null);
          if (s) entries.push({ name, dir: true, size: s.size, mtime: s.mtimeMs, count: (await readdir(dir).catch(() => [])).filter((n) => !HIDDEN.has(n)).length, secret: false });
        }
        return json({ path: relOf(abs), entries });
      }
      if (p === "/api/stat") {
        const abs = await safe(url.searchParams.get("path") ?? "");
        if (!abs) return json({ error: "not found" }, 404);
        const s = await stat(abs);
        const name = basename(abs);
        return json({ path: relOf(abs), dir: s.isDirectory(), size: s.size, mtime: s.mtimeMs, secret: isSecret(name), locked: isSecret(name) && !secretOk(req, abs),
          text: !s.isDirectory() && isText(name) && s.size < 3_000_000, mime: MIME[extname(name).toLowerCase()] ?? null });
      }
      if (p === "/raw") {
        const abs = await safe(url.searchParams.get("path") ?? "");
        if (!abs || (isSecret(basename(abs)) && !secretOk(req, abs))) return new Response("not found", { status: 404 });
        const f = Bun.file(abs);
        const type = MIME[extname(abs).toLowerCase()] ?? (isText(basename(abs)) ? "text/plain; charset=utf-8" : "application/octet-stream");
        const headers: Record<string, string> = { "content-type": type, "cache-control": "no-cache",
          "x-content-type-options": "nosniff", "content-security-policy": "sandbox" };
        if (url.searchParams.has("download")) headers["content-disposition"] = `attachment; filename*=UTF-8''${encodeURIComponent(basename(abs))}`;
        return new Response(f, { headers });
      }
      if (p === "/hwp") {
        const abs = await safe(url.searchParams.get("path") ?? "");
        if (!abs || !/\.hwpx?$/i.test(abs) || (isSecret(basename(abs)) && !secretOk(req, abs)) || !(await stat(abs)).isFile()) return new Response("not found", { status: 404 });
        return await renderHwp(abs, req.signal);
      }
      // 정적 파일
      const file = p === "/" ? "index.html" : p.slice(1);
      if (!file.includes("..")) {
        const f = Bun.file(join(PUBLIC, file));
        if (await f.exists()) return new Response(f, { headers: { "cache-control": "no-cache" } });
      }
      return new Response("not found", { status: 404 });
    } catch (err: any) {
      return json({ error: String(err?.message ?? err) }, 500);
    }
  },
});
console.log(`work-viewer: http://${HOST}:${PORT}  root=${ROOT}`);
