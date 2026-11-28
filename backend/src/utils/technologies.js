/**
 * Canonical technology catalogue shared by GitHub analysis, search and ranking.
 * Keys are stable identifiers stored in the database; labels are for display.
 */
export const TECHNOLOGIES = Object.freeze({
  javascript: { label: 'JavaScript', aliases: ['js', 'javascript', 'ecmascript', 'es6'] },
  typescript: { label: 'TypeScript', aliases: ['ts', 'typescript'] },
  java: { label: 'Java', aliases: ['java'] },
  python: { label: 'Python', aliases: ['python', 'py', 'python3'] },
  cpp: { label: 'C++', aliases: ['c++', 'cpp', 'cplusplus', 'c plus plus'] },
  react: { label: 'React', aliases: ['react', 'reactjs', 'react.js', 'react js'] },
  nextjs: { label: 'Next.js', aliases: ['next', 'nextjs', 'next.js', 'next js'] },
  angular: { label: 'Angular', aliases: ['angular', 'angularjs', 'angular.js'] },
  vue: { label: 'Vue', aliases: ['vue', 'vuejs', 'vue.js', 'vue js'] },
  nodejs: { label: 'Node.js', aliases: ['node', 'nodejs', 'node.js', 'node js'] },
  express: { label: 'Express.js', aliases: ['express', 'expressjs', 'express.js', 'express js'] },
  mongodb: { label: 'MongoDB', aliases: ['mongodb', 'mongo', 'mongoose'] },
  postgresql: { label: 'PostgreSQL', aliases: ['postgresql', 'postgres', 'psql', 'pg'] },
  mysql: { label: 'MySQL', aliases: ['mysql'] },
  springboot: { label: 'Spring Boot', aliases: ['spring boot', 'springboot', 'spring-boot', 'spring'] },
  django: { label: 'Django', aliases: ['django'] },
  flask: { label: 'Flask', aliases: ['flask'] },
  fastapi: { label: 'FastAPI', aliases: ['fastapi', 'fast api'] },
  tensorflow: { label: 'TensorFlow', aliases: ['tensorflow', 'tf', 'tensor flow'] },
  pytorch: { label: 'PyTorch', aliases: ['pytorch', 'torch', 'py torch'] },
  docker: { label: 'Docker', aliases: ['docker', 'dockerfile', 'docker compose', 'docker-compose'] },
  tailwind: { label: 'Tailwind CSS', aliases: ['tailwind', 'tailwindcss', 'tailwind css'] },
});

export const TECHNOLOGY_KEYS = Object.freeze(Object.keys(TECHNOLOGIES));

const ALIAS_INDEX = new Map();
for (const [key, { label, aliases }] of Object.entries(TECHNOLOGIES)) {
  ALIAS_INDEX.set(key, key);
  ALIAS_INDEX.set(label.toLowerCase(), key);
  for (const alias of aliases) ALIAS_INDEX.set(alias, key);
}

function clean(value) {
  return String(value ?? '')
    .toLowerCase()
    .trim()
    .replace(/\s+/g, ' ');
}

/** Map any alias ("React.js", "ReactJS", "node") to a canonical key, or null. */
export function normalizeTechnology(value) {
  const v = clean(value);
  if (!v) return null;
  return ALIAS_INDEX.get(v) ?? ALIAS_INDEX.get(v.replace(/[\s-]/g, '')) ?? null;
}

/** Normalize a list, dropping unknowns and duplicates (order preserved). */
export function normalizeTechnologies(values = []) {
  const out = [];
  for (const value of values) {
    const key = normalizeTechnology(value);
    if (key && !out.includes(key)) out.push(key);
  }
  return out;
}

export function technologyLabel(key) {
  return TECHNOLOGIES[key]?.label ?? key;
}

/**
 * Normalize free-form self-declared skills: known technologies become canonical
 * keys, anything else is kept as a trimmed lowercase tag (max 40 chars).
 */
export function normalizeSkillTags(values = []) {
  const out = [];
  for (const value of values) {
    const key = normalizeTechnology(value) ?? clean(value).slice(0, 40);
    if (key && !out.includes(key)) out.push(key);
  }
  return out;
}

/**
 * Find catalogue technologies mentioned in free text (used only by the
 * deterministic AI fallback planner — never as GitHub evidence).
 */
export function extractTechnologiesFromText(text) {
  const haystack = ` ${clean(text).replace(/[^a-z0-9.+#\s-]/g, ' ')} `;
  const found = [];
  const entries = [...ALIAS_INDEX.entries()].sort((a, b) => b[0].length - a[0].length);
  for (const [alias, key] of entries) {
    if (alias.length < 2 || ['tf', 'pg', 'py', 'ts', 'js'].includes(alias)) continue;
    const escaped = alias.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    if (new RegExp(`[\\s(,/]${escaped}(?=[\\s),/.!?]|developer|dev)`, 'i').test(haystack) && !found.includes(key)) {
      found.push(key);
    }
  }
  return found;
}
