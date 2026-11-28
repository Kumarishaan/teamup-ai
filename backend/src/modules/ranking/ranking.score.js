/**
 * Deterministic two-parameter candidate scoring (no I/O, no LLM).
 *
 *   GitHubScore   = 100 × min(R, capG) / capG × coverage
 *       R        = number of distinct eligible repositories containing ANY requested technology
 *                  (a repository using React AND Node counts once)
 *       coverage = requested technologies with ≥1 repository ÷ requested technologies
 *   PlatformScore = 100 × min(P, capP) / capP
 *       P        = peer-confirmed completed platform projects
 *   FinalScore    = wG × GitHubScore + wP × PlatformScore      (default 0.6 / 0.4)
 *
 * Weight redistribution: if a whole component is *genuinely* zero for every
 * candidate (GitHub: evidence available and R = 0 for all), its weight moves to
 * the other component. Unavailable GitHub evidence is not "genuinely zero".
 *
 * Nothing else (stars, followers, unrelated repos, self-declared skills) is scored.
 */
import { technologyLabel } from '../../utils/technologies.js';

export const DEFAULT_CONFIG = Object.freeze({ githubWeight: 0.6, platformWeight: 0.4, githubCap: 10, platformCap: 5 });

const round2 = (n) => Math.round(n * 100) / 100;

/** COMPLETE → AVAILABLE, PARTIAL → PARTIAL, everything else → UNAVAILABLE. */
export function evidenceStatus(analytics) {
  if (!analytics) return 'UNAVAILABLE';
  if (analytics.scanStatus === 'COMPLETE') return 'AVAILABLE';
  if (analytics.scanStatus === 'PARTIAL') return 'PARTIAL';
  return 'UNAVAILABLE';
}

export function githubEvidence(analytics, technologies) {
  const status = evidenceStatus(analytics);
  const perTechnology = Object.fromEntries(technologies.map((t) => [t, 0]));
  const relevant = new Map(); // url → { name, url, technologies[] }
  if (status !== 'UNAVAILABLE') {
    for (const repo of analytics.repositories ?? []) {
      if (!repo.eligible) continue;
      const matched = technologies.filter((t) => repo.technologies?.includes(t));
      if (!matched.length) continue;
      for (const t of matched) perTechnology[t] += 1;
      const key = repo.url || repo.name;
      if (!relevant.has(key)) relevant.set(key, { name: repo.name, url: repo.url, technologies: matched });
    }
  }
  const covered = technologies.filter((t) => perTechnology[t] > 0).length;
  return {
    status,
    relevantRepoCount: relevant.size,
    perTechnology,
    coverage: technologies.length ? covered / technologies.length : 0,
    supportingRepositories: [...relevant.values()]
      .sort((a, b) => b.technologies.length - a.technologies.length || a.name.localeCompare(b.name))
      .slice(0, 8),
  };
}

function explain(c, weights, technologies, config) {
  const techs = technologies.map(technologyLabel).join(', ');
  const parts = [];
  if (c.githubEvidenceStatus === 'UNAVAILABLE') {
    parts.push('GitHub evidence is not available yet (scan pending or failed), so the GitHub component is 0');
  } else {
    const covered = technologies.filter((t) => c.perTechnology[t] > 0).map(technologyLabel);
    parts.push(
      `${c.relevantRepoCount} eligible GitHub ${c.relevantRepoCount === 1 ? 'repository uses' : 'repositories use'} ${techs}` +
        (technologies.length > 1 ? ` (covers ${covered.length}/${technologies.length}: ${covered.join(', ') || 'none'})` : '') +
        (c.relevantRepoCount > config.githubCap ? ` — capped at ${config.githubCap}` : ''),
    );
    if (c.githubEvidenceStatus === 'PARTIAL') parts.push('GitHub scan was partial, so this may be an undercount');
  }
  parts.push(
    `${c.platformProjectCount} peer-confirmed completed platform ${c.platformProjectCount === 1 ? 'project' : 'projects'}` +
      (c.platformProjectCount > config.platformCap ? ` — capped at ${config.platformCap}` : ''),
  );
  parts.push(
    `Score = ${Math.round(weights.github * 100)}% × ${c.githubScore} (GitHub) + ${Math.round(weights.platform * 100)}% × ${c.platformScore} (platform) = ${c.finalScore}`,
  );
  if (weights.redistributed) parts.push(weights.redistributed);
  return `${parts.join('. ')}.`;
}

/**
 * @param candidates [{ id, fullName, profileImage, githubUsername, isSynthetic, analytics, platformProjectCount }]
 * @param technologies canonical technology keys (already normalized)
 */
export function scoreCandidates(candidates, technologies, config = DEFAULT_CONFIG) {
  const rows = candidates.map((cand) => {
    const ev = githubEvidence(cand.analytics, technologies);
    const githubScore = round2((100 * Math.min(ev.relevantRepoCount, config.githubCap)) / config.githubCap * ev.coverage);
    const platformProjectCount = Math.max(0, cand.platformProjectCount ?? 0);
    const platformScore = round2((100 * Math.min(platformProjectCount, config.platformCap)) / config.platformCap);
    return {
      candidateId: String(cand.id),
      candidateName: cand.fullName,
      profileImage: cand.profileImage ?? null,
      githubUsername: cand.githubUsername ?? null,
      isSynthetic: Boolean(cand.isSynthetic),
      requestedTechnologies: technologies,
      githubEvidenceStatus: ev.status,
      relevantRepoCount: ev.relevantRepoCount,
      perTechnology: ev.perTechnology,
      technologyCoverage: round2(ev.coverage),
      supportingRepositories: ev.supportingRepositories,
      platformProjectCount,
      githubScore,
      platformScore,
    };
  });

  // Redistribution only when a component is genuinely zero for ALL candidates.
  const githubGenuinelyZero =
    rows.length > 0 && rows.every((r) => r.githubEvidenceStatus !== 'UNAVAILABLE' && r.relevantRepoCount === 0);
  const platformAllZero = rows.length > 0 && rows.every((r) => r.platformProjectCount === 0);
  let weights = { github: config.githubWeight, platform: config.platformWeight, redistributed: null };
  if (platformAllZero && !githubGenuinelyZero) {
    weights = { github: 1, platform: 0, redistributed: 'No candidate has completed platform projects yet, so the platform weight was redistributed to GitHub' };
  } else if (githubGenuinelyZero && !platformAllZero) {
    weights = { github: 0, platform: 1, redistributed: 'No candidate has relevant GitHub repositories, so the GitHub weight was redistributed to platform projects' };
  }

  for (const r of rows) {
    r.finalScore = round2(weights.github * r.githubScore + weights.platform * r.platformScore);
    r.weights = { github: weights.github, platform: weights.platform };
    r.explanation = explain(r, weights, technologies, config);
  }

  // Deterministic ordering with explicit tie-breakers.
  rows.sort(
    (a, b) =>
      b.finalScore - a.finalScore ||
      b.githubScore - a.githubScore ||
      b.platformScore - a.platformScore ||
      b.relevantRepoCount - a.relevantRepoCount ||
      a.candidateId.localeCompare(b.candidateId),
  );
  rows.forEach((r, i) => {
    r.rank = i + 1;
  });
  return { candidates: rows, weights };
}
