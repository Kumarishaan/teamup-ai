/** Mirror of the backend technology catalogue (keys are canonical). */
export const TECHNOLOGIES = [
  ['javascript', 'JavaScript'],
  ['typescript', 'TypeScript'],
  ['java', 'Java'],
  ['python', 'Python'],
  ['cpp', 'C++'],
  ['react', 'React'],
  ['nextjs', 'Next.js'],
  ['angular', 'Angular'],
  ['vue', 'Vue'],
  ['nodejs', 'Node.js'],
  ['express', 'Express.js'],
  ['mongodb', 'MongoDB'],
  ['postgresql', 'PostgreSQL'],
  ['mysql', 'MySQL'],
  ['springboot', 'Spring Boot'],
  ['django', 'Django'],
  ['flask', 'Flask'],
  ['fastapi', 'FastAPI'],
  ['tensorflow', 'TensorFlow'],
  ['pytorch', 'PyTorch'],
  ['docker', 'Docker'],
  ['tailwind', 'Tailwind CSS'],
].map(([value, label]) => ({ value, label }));

const LABELS = Object.fromEntries(TECHNOLOGIES.map((t) => [t.value, t.label]));

/** Display label for a canonical key; free-form skills are title-cased. */
export function techLabel(key) {
  if (LABELS[key]) return LABELS[key];
  return String(key).replace(/\b\w/g, (c) => c.toUpperCase());
}

export const ROLE_SUGGESTIONS = ['Frontend Developer', 'Backend Developer', 'Full-stack Developer', 'ML Engineer', 'UI/UX Designer', 'Pitch Lead', 'Mobile Developer', 'DevOps'].map(
  (r) => ({ value: r, label: r }),
);
