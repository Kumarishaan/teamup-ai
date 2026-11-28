/**
 * Pure technology-detection rules. Evidence comes ONLY from:
 *  - GitHub's Languages API (byte counts), and
 *  - dependency manifests / build & config files.
 * README files are never fetched or used. Repository code is never executed —
 * manifests are parsed as text/JSON only.
 */

export const LANGUAGE_MAP = {
  JavaScript: 'javascript',
  TypeScript: 'typescript',
  Java: 'java',
  Python: 'python',
  'C++': 'cpp',
};
/** A language counts if it is at least this share of the repository's code bytes. */
export const MIN_LANGUAGE_SHARE = 0.02;

const MANIFEST_NAMES = new Set([
  'package.json',
  'requirements.txt',
  'pyproject.toml',
  'pipfile',
  'setup.py',
  'setup.cfg',
  'environment.yml',
  'pom.xml',
  'build.gradle',
  'build.gradle.kts',
]);

const IGNORED_DIRS = new Set([
  'node_modules', 'vendor', 'dist', 'build', 'out', '.next', 'target', '.venv', 'venv', 'env',
  'site-packages', '__pycache__', 'bower_components', '.git', 'third_party', 'external', 'deps',
]);

export const MAX_MANIFEST_DEPTH = 3; // e.g. apps/web/package.json
export const MAX_MANIFESTS_PER_REPO = 10;

const CONFIG_FILE_RULES = [
  { re: /^dockerfile(\..+)?$/i, tech: 'docker' },
  { re: /^(docker-)?compose\.ya?ml$/i, tech: 'docker' },
  { re: /^tailwind\.config\.(js|cjs|mjs|ts)$/i, tech: 'tailwind' },
  { re: /^next\.config\.(js|cjs|mjs|ts)$/i, tech: 'nextjs' },
  { re: /^angular\.json$/i, tech: 'angular' },
  { re: /^tsconfig\.json$/i, tech: 'typescript' },
];

function segmentsOf(path) {
  return path.split('/').filter(Boolean);
}

function isIgnored(path) {
  return segmentsOf(path)
    .slice(0, -1)
    .some((seg) => IGNORED_DIRS.has(seg.toLowerCase()) || seg.startsWith('.'));
}

export function detectFromLanguages(languages = {}) {
  const total = Object.values(languages).reduce((sum, bytes) => sum + (Number(bytes) || 0), 0);
  const evidence = [];
  if (!total) return evidence;
  for (const [language, bytes] of Object.entries(languages)) {
    const tech = LANGUAGE_MAP[language];
    const share = bytes / total;
    if (tech && share >= MIN_LANGUAGE_SHARE) {
      evidence.push({
        technology: tech,
        source: 'LANGUAGES_API',
        detail: `${language}: ${(share * 100).toFixed(1)}% of code`,
      });
    }
  }
  return evidence;
}

/** Choose which manifest files to download from a repository tree listing (shallowest first). */
export function selectManifestPaths(paths = []) {
  return paths
    .filter((p) => {
      const segs = segmentsOf(p);
      if (segs.length === 0 || segs.length > MAX_MANIFEST_DEPTH || isIgnored(p)) return false;
      return MANIFEST_NAMES.has(segs.at(-1).toLowerCase());
    })
    .sort((a, b) => segmentsOf(a).length - segmentsOf(b).length || a.localeCompare(b))
    .slice(0, MAX_MANIFESTS_PER_REPO);
}

/** Evidence from the mere presence of well-known config files. */
export function detectFromPaths(paths = []) {
  const evidence = [];
  for (const path of paths) {
    const segs = segmentsOf(path);
    if (!segs.length || segs.length > MAX_MANIFEST_DEPTH || isIgnored(path)) continue;
    const name = segs.at(-1);
    for (const rule of CONFIG_FILE_RULES) {
      if (rule.re.test(name)) evidence.push({ technology: rule.tech, source: 'CONFIG_FILE', file: path });
    }
  }
  return evidence;
}

const NPM_RULES = [
  { deps: ['react', 'react-dom'], tech: 'react' },
  { deps: ['next'], tech: 'nextjs' },
  { deps: ['@angular/core'], tech: 'angular' },
  { deps: ['vue', 'nuxt'], tech: 'vue' },
  { deps: ['express'], tech: 'express' },
  { deps: ['mongoose', 'mongodb'], tech: 'mongodb' },
  { deps: ['pg', 'postgres', 'pg-promise', '@neondatabase/serverless'], tech: 'postgresql' },
  { deps: ['mysql', 'mysql2'], tech: 'mysql' },
  { deps: ['tailwindcss', '@tailwindcss/vite', '@tailwindcss/postcss'], tech: 'tailwind' },
  { deps: ['typescript'], tech: 'typescript' },
  { deps: ['@tensorflow/tfjs', '@tensorflow/tfjs-node'], tech: 'tensorflow' },
];
/** Server-side packages that indicate a Node.js runtime project (a React SPA alone is not "Node.js"). */
const NODE_SERVER_DEPS = [
  'express', 'fastify', 'koa', '@nestjs/core', '@hapi/hapi', 'socket.io', 'mongoose', 'mongodb', 'pg',
  'mysql2', 'sequelize', 'prisma', '@prisma/client', 'nodemon',
];

function parsePackageJson(path, content) {
  let pkg;
  try {
    pkg = JSON.parse(content);
  } catch {
    return [];
  }
  if (!pkg || typeof pkg !== 'object') return [];
  const deps = {
    ...(pkg.dependencies || {}),
    ...(pkg.devDependencies || {}),
    ...(pkg.peerDependencies || {}),
  };
  const names = new Set(Object.keys(deps).map((d) => d.toLowerCase()));
  const evidence = [{ technology: 'javascript', source: 'MANIFEST', file: path, detail: 'package.json present' }];
  for (const rule of NPM_RULES) {
    const hit = rule.deps.find((d) => names.has(d));
    if (hit) evidence.push({ technology: rule.tech, source: 'MANIFEST', file: path, detail: `depends on ${hit}` });
  }
  const serverDep = NODE_SERVER_DEPS.find((d) => names.has(d));
  const scripts = Object.values(pkg.scripts || {}).join(' ');
  if (serverDep || /\bnode\s+(--\S+\s+)*[\w./-]+\.(c|m)?js\b/.test(scripts)) {
    evidence.push({
      technology: 'nodejs',
      source: 'MANIFEST',
      file: path,
      detail: serverDep ? `server dependency ${serverDep}` : 'node start script',
    });
  }
  return evidence;
}

const PY_RULES = [
  { pkgs: ['django', 'djangorestframework'], tech: 'django' },
  { pkgs: ['flask'], tech: 'flask' },
  { pkgs: ['fastapi'], tech: 'fastapi' },
  { pkgs: ['tensorflow', 'tensorflow-cpu', 'tensorflow-gpu', 'tf-nightly', 'keras'], tech: 'tensorflow' },
  { pkgs: ['torch', 'pytorch', 'torchvision', 'pytorch-lightning', 'lightning'], tech: 'pytorch' },
  { pkgs: ['pymongo', 'motor', 'mongoengine', 'beanie'], tech: 'mongodb' },
  { pkgs: ['psycopg2', 'psycopg2-binary', 'psycopg', 'asyncpg'], tech: 'postgresql' },
  { pkgs: ['mysqlclient', 'pymysql', 'mysql-connector-python', 'aiomysql'], tech: 'mysql' },
];

/** Extract normalised Python package names from requirement-like text. */
function pythonPackages(content) {
  const names = new Set();
  const re = /(?:^|["'\s,[])([A-Za-z][A-Za-z0-9._-]*)\s*(?:\[[^\]]*\])?\s*(?:[<>=!~;]|$|["',\]])/gm;
  for (const line of content.split(/\r?\n/)) {
    const trimmed = line.replace(/#.*$/, '').trim();
    if (!trimmed || trimmed.startsWith('-')) continue;
    let m;
    re.lastIndex = 0;
    while ((m = re.exec(trimmed)) !== null) names.add(m[1].toLowerCase().replace(/_/g, '-'));
  }
  return names;
}

function parsePython(path, content) {
  const names = pythonPackages(content);
  const evidence = [{ technology: 'python', source: 'MANIFEST', file: path, detail: `${path.split('/').at(-1)} present` }];
  for (const rule of PY_RULES) {
    const hit = rule.pkgs.find((p) => names.has(p));
    if (hit) evidence.push({ technology: rule.tech, source: 'MANIFEST', file: path, detail: `requires ${hit}` });
  }
  return evidence;
}

function parseJvm(path, content) {
  const text = content.toLowerCase();
  const evidence = [{ technology: 'java', source: 'MANIFEST', file: path, detail: `${path.split('/').at(-1)} present` }];
  const rules = [
    { needles: ['spring-boot', 'org.springframework.boot'], tech: 'springboot' },
    { needles: ['org.postgresql', 'postgresql</artifactid>', "'org.postgresql"], tech: 'postgresql' },
    { needles: ['mysql-connector', 'com.mysql'], tech: 'mysql' },
    { needles: ['spring-boot-starter-data-mongodb', 'mongodb-driver', 'org.mongodb'], tech: 'mongodb' },
  ];
  for (const rule of rules) {
    const hit = rule.needles.find((n) => text.includes(n));
    if (hit) evidence.push({ technology: rule.tech, source: 'MANIFEST', file: path, detail: `declares ${hit}` });
  }
  return evidence;
}

/** Evidence from one downloaded manifest file. */
export function detectFromManifest(path, content) {
  if (typeof content !== 'string' || !content) return [];
  const name = path.split('/').at(-1).toLowerCase();
  if (name === 'package.json') return parsePackageJson(path, content);
  if (['requirements.txt', 'pyproject.toml', 'pipfile', 'setup.py', 'setup.cfg', 'environment.yml'].includes(name)) {
    return parsePython(path, content);
  }
  if (['pom.xml', 'build.gradle', 'build.gradle.kts'].includes(name)) return parseJvm(path, content);
  return [];
}

/** Merge evidence into a de-duplicated technology list (each tech once per repo). */
export function summarizeEvidence(evidence) {
  const technologies = [];
  const unique = [];
  const seen = new Set();
  for (const e of evidence) {
    if (!technologies.includes(e.technology)) technologies.push(e.technology);
    const key = `${e.technology}|${e.source}|${e.file ?? ''}`;
    if (!seen.has(key)) {
      seen.add(key);
      unique.push(e);
    }
  }
  return { technologies: technologies.sort(), evidence: unique.slice(0, 40) };
}

/**
 * Aggregate per-repository results into technology-wise counts.
 * Only eligible repositories (non-fork, non-empty) count; each repository
 * contributes at most once to each technology but may count for several.
 */
export function aggregateRepositories(repositories) {
  const byTech = new Map();
  for (const repo of repositories) {
    if (!repo.eligible) continue;
    for (const tech of new Set(repo.technologies)) {
      if (!byTech.has(tech)) byTech.set(tech, []);
      byTech.get(tech).push({ name: repo.name, url: repo.url });
    }
  }
  const technologyCounts = [...byTech.entries()]
    .map(([technology, repos]) => ({ technology, count: repos.length, repositories: repos.slice(0, 25) }))
    .sort((a, b) => b.count - a.count || a.technology.localeCompare(b.technology));
  return {
    technologies: technologyCounts.map((t) => t.technology),
    technologyCounts,
    totalPublicRepos: repositories.length,
    eligibleRepoCount: repositories.filter((r) => r.eligible).length,
    forkCount: repositories.filter((r) => r.isFork).length,
    emptyRepoCount: repositories.filter((r) => r.isEmpty && !r.isFork).length,
    archivedRepoCount: repositories.filter((r) => r.isArchived).length,
  };
}
