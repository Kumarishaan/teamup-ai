import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import {
  aggregateRepositories,
  detectFromLanguages,
  detectFromManifest,
  detectFromPaths,
  selectManifestPaths,
  summarizeEvidence,
} from '../src/modules/github/github.detect.js';
import { parseGitHubProfileUrl } from '../src/utils/github.js';
import { extractTechnologiesFromText, normalizeTechnologies, normalizeTechnology } from '../src/utils/technologies.js';

const techs = (evidence) => summarizeEvidence(evidence).technologies;

describe('technology aliases', () => {
  test('normalizes common aliases to canonical keys', () => {
    assert.equal(normalizeTechnology('React.js'), 'react');
    assert.equal(normalizeTechnology('ReactJS'), 'react');
    assert.equal(normalizeTechnology('node'), 'nodejs');
    assert.equal(normalizeTechnology('Spring Boot'), 'springboot');
    assert.equal(normalizeTechnology('C++'), 'cpp');
    assert.equal(normalizeTechnology('cobol'), null);
    assert.deepEqual(normalizeTechnologies(['React', 'react.js', 'Express', 'unknown']), ['react', 'express']);
  });

  test('extracts technologies from natural language (fallback planner only)', () => {
    assert.deepEqual(
      extractTechnologiesFromText('Find me two React developers and one Node.js developer').sort(),
      ['nodejs', 'react'],
    );
  });
});

describe('GitHub profile URL parsing', () => {
  test('accepts profile URLs and rejects others', () => {
    assert.equal(parseGitHubProfileUrl('https://github.com/Octo-Cat'), 'octo-cat');
    assert.equal(parseGitHubProfileUrl('github.com/octocat/'), 'octocat');
    assert.equal(parseGitHubProfileUrl('https://www.github.com/octocat'), 'octocat');
    assert.equal(parseGitHubProfileUrl('https://github.com/octocat/repo'), null);
    assert.equal(parseGitHubProfileUrl('https://evil.com/octocat'), null);
    assert.equal(parseGitHubProfileUrl('https://github.com.evil.com/octocat'), null);
    assert.equal(parseGitHubProfileUrl('https://user:pw@github.com/octocat'), null);
    assert.equal(parseGitHubProfileUrl('https://github.com/settings'), null);
    assert.equal(parseGitHubProfileUrl('https://github.com/-bad-'), null);
    assert.equal(parseGitHubProfileUrl('javascript:alert(1)'), null);
  });
});

describe('language detection', () => {
  test('uses byte share threshold', () => {
    const ev = detectFromLanguages({ JavaScript: 9000, TypeScript: 100, Python: 900, 'C++': 0, Shell: 50 });
    assert.deepEqual(techs(ev), ['javascript', 'python']); // TS is ~1% → ignored
  });
});

describe('manifest detection', () => {
  test('package.json: React SPA is not Node.js; Express backend is', () => {
    const spa = detectFromManifest('package.json', JSON.stringify({ dependencies: { react: '19', 'react-dom': '19' }, devDependencies: { vite: '7', tailwindcss: '4' } }));
    assert.deepEqual(techs(spa), ['javascript', 'react', 'tailwind']);
    const api = detectFromManifest('server/package.json', JSON.stringify({ dependencies: { express: '5', mongoose: '8' } }));
    assert.deepEqual(techs(api), ['express', 'javascript', 'mongodb', 'nodejs']);
  });

  test('Python manifests', () => {
    const req = detectFromManifest('requirements.txt', 'Django==5.0\npsycopg2-binary>=2.9\n# torch is commented out\nnumpy');
    assert.deepEqual(techs(req), ['django', 'postgresql', 'python']);
    const pyproject = detectFromManifest('pyproject.toml', '[project]\ndependencies = ["fastapi>=0.110", "uvicorn", "torch==2.3"]');
    assert.deepEqual(techs(pyproject), ['fastapi', 'python', 'pytorch']);
  });

  test('JVM manifests', () => {
    const pom = detectFromManifest('pom.xml', '<artifactId>spring-boot-starter-web</artifactId><artifactId>mysql-connector-j</artifactId>');
    assert.deepEqual(techs(pom), ['java', 'mysql', 'springboot']);
  });

  test('malformed package.json yields nothing (never executes code)', () => {
    assert.deepEqual(detectFromManifest('package.json', '{ not json'), []);
  });

  test('README content is never a source of evidence', () => {
    assert.deepEqual(detectFromManifest('README.md', 'Built with React, Django and TensorFlow'), []);
    assert.deepEqual(selectManifestPaths(['README.md', 'docs/README.md']), []);
  });
});

describe('monorepo / path handling', () => {
  test('selects nested manifests (frontend/backend/apps/*) and skips vendored dirs', () => {
    const paths = [
      'package.json',
      'frontend/package.json',
      'backend/requirements.txt',
      'apps/web/package.json',
      'node_modules/react/package.json',
      'a/b/c/d/package.json',
      'vendor/pom.xml',
      '.github/package.json',
    ];
    assert.deepEqual(selectManifestPaths(paths), ['package.json', 'backend/requirements.txt', 'frontend/package.json', 'apps/web/package.json']);
  });

  test('config files: Dockerfile, compose, tailwind, next config', () => {
    const ev = detectFromPaths(['Dockerfile', 'backend/Dockerfile', 'docker-compose.yml', 'web/tailwind.config.ts', 'next.config.mjs', 'node_modules/x/Dockerfile']);
    assert.deepEqual(techs(ev), ['docker', 'nextjs', 'tailwind']);
  });

  test('a technology is counted once per repository even with multiple evidence files', () => {
    const ev = [
      ...detectFromManifest('frontend/package.json', JSON.stringify({ dependencies: { react: '1' } })),
      ...detectFromManifest('admin/package.json', JSON.stringify({ dependencies: { react: '1' } })),
    ];
    assert.deepEqual(techs(ev), ['javascript', 'react']);
  });
});

describe('aggregation', () => {
  test('excludes forks/empty repos; one repo can count for several technologies', () => {
    const agg = aggregateRepositories([
      { name: 'a', url: 'u/a', eligible: true, technologies: ['react', 'nodejs'] },
      { name: 'b', url: 'u/b', eligible: true, technologies: ['react'] },
      { name: 'fork', url: 'u/f', isFork: true, eligible: false, technologies: ['react'] },
      { name: 'empty', url: 'u/e', isEmpty: true, eligible: false, technologies: [] },
      { name: 'old', url: 'u/o', isArchived: true, eligible: true, technologies: ['python'] },
    ]);
    assert.equal(agg.totalPublicRepos, 5);
    assert.equal(agg.eligibleRepoCount, 3);
    assert.equal(agg.forkCount, 1);
    assert.equal(agg.emptyRepoCount, 1);
    assert.equal(agg.archivedRepoCount, 1);
    const counts = Object.fromEntries(agg.technologyCounts.map((t) => [t.technology, t.count]));
    assert.deepEqual(counts, { react: 2, nodejs: 1, python: 1 });
  });
});
