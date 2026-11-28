import bcrypt from 'bcryptjs';
import {
  COMPLETION_STATUS,
  DATA_SOURCE,
  DeviceToken,
  GitHubAnalytics,
  GITHUB_VERIFICATION,
  Invitation,
  JoinToken,
  LIFECYCLE,
  Notification,
  ProjectCompletion,
  RECRUITMENT_STATUS,
  SCAN_STATUS,
  Session,
  StudentProfile,
  Team,
  User,
} from '../models/index.js';
import { aggregateRepositories } from '../modules/github/github.detect.js';
import { recomputeCompletedCount } from '../modules/completions/completions.service.js';

/**
 * SYNTHETIC DEMO DATA — fictional students, teams and GitHub analytics.
 * - Every record is flagged isSynthetic / dataSource=SYNTHETIC and shown with a "Demo" badge.
 * - Emails and repository links use the reserved ".invalid" TLD so they can never
 *   point at a real person or repository. GitHub account IDs are negative so they
 *   can never collide with a real GitHub account.
 */
export const DEMO_DOMAIN = 'demo.teamup.invalid';
export const DEMO_LOGIN = { email: `demo@${DEMO_DOMAIN}`, password: 'DemoPass123' };

const R = (name, techs, extra = {}) => ({ name, techs, ...extra });

const STUDENTS = [
  {
    key: 'demo', name: 'Aarav Demo', college: 'Demo Institute of Technology', email: DEMO_LOGIN.email,
    bio: 'Full-stack student who loves fintech hackathons.', skills: ['react', 'nodejs', 'mongodb', 'pitching'],
    interests: ['fintech', 'hackathons'], availability: 'AVAILABLE',
    repos: [R('expense-tracker', ['javascript', 'react', 'tailwind']), R('upi-mock-api', ['javascript', 'nodejs', 'express', 'mongodb'])],
  },
  {
    key: 'priya', name: 'Priya Raman', college: 'Demo Institute of Technology', bio: 'Frontend engineer, design systems nerd.',
    skills: ['react', 'typescript', 'tailwind', 'figma'], interests: ['fintech', 'ui design'], availability: 'AVAILABLE',
    repos: [
      R('budget-buddy', ['javascript', 'typescript', 'react', 'tailwind']), R('portfolio-site', ['typescript', 'react', 'nextjs', 'tailwind']),
      R('crypto-ticker', ['javascript', 'react']), R('ui-kit', ['typescript', 'react', 'tailwind']), R('landing-pages', ['javascript', 'react']),
      R('react-native-notes', ['javascript', 'react']), R('old-jquery-app', ['javascript'], { archived: true }),
    ],
  },
  {
    key: 'rohan', name: 'Rohan Mehta', college: 'Demo Institute of Technology', bio: 'Backend & APIs. Node.js + MongoDB.',
    skills: ['nodejs', 'express', 'mongodb', 'docker'], interests: ['fintech', 'devops'], availability: 'AVAILABLE',
    repos: [
      R('payments-gateway-sim', ['javascript', 'nodejs', 'express', 'mongodb', 'docker']), R('chat-server', ['javascript', 'nodejs', 'express']),
      R('url-shortener', ['typescript', 'nodejs', 'express', 'postgresql', 'docker']), R('auth-service', ['javascript', 'nodejs', 'express', 'mongodb']),
      R('fork-of-express', ['javascript', 'nodejs'], { fork: true }),
    ],
  },
  {
    key: 'sneha', name: 'Sneha Iyer', college: 'Demo College of Engineering', bio: 'React developer and hackathon regular.',
    skills: ['react', 'javascript', 'pitching'], interests: ['edtech', 'fintech'], availability: 'LIMITED',
    repos: [R('quiz-app', ['javascript', 'react']), R('study-planner', ['javascript', 'react', 'tailwind']), R('weather-now', ['javascript', 'react'])],
  },
  {
    key: 'kabir', name: 'Kabir Singh', college: 'Demo College of Engineering', bio: 'ML engineer — computer vision and PyTorch.',
    skills: ['python', 'pytorch', 'fastapi'], interests: ['healthtech', 'ai'], availability: 'AVAILABLE',
    repos: [
      R('xray-classifier', ['python', 'pytorch']), R('vision-api', ['python', 'fastapi', 'pytorch', 'docker']),
      R('sentiment-bert', ['python', 'pytorch']), R('kaggle-notebooks', ['python', 'tensorflow']),
    ],
  },
  {
    key: 'ananya', name: 'Ananya Gupta', college: 'Demo University', bio: 'Django + PostgreSQL backend developer.',
    skills: ['python', 'django', 'postgresql'], interests: ['climate', 'civic tech'], availability: 'AVAILABLE',
    repos: [R('green-route-api', ['python', 'django', 'postgresql']), R('civic-issues', ['python', 'django', 'postgresql', 'docker']), R('flask-blog', ['python', 'flask'])],
  },
  {
    key: 'vikram', name: 'Vikram Nair', college: 'Demo University', bio: 'Java & Spring Boot microservices.',
    skills: ['java', 'springboot', 'mysql'], interests: ['enterprise', 'fintech'], availability: 'AVAILABLE',
    repos: [R('bank-ledger', ['java', 'springboot', 'mysql']), R('inventory-service', ['java', 'springboot', 'postgresql', 'docker']), R('dsa-in-java', ['java'])],
  },
  {
    key: 'meera', name: 'Meera Joshi', college: 'Demo Institute of Technology', bio: 'Full-stack: Next.js and Node.',
    skills: ['nextjs', 'react', 'nodejs', 'pitching'], interests: ['fintech', 'startups'], availability: 'AVAILABLE',
    repos: [R('split-bills', ['typescript', 'nextjs', 'react', 'tailwind', 'nodejs', 'postgresql']), R('event-hub', ['typescript', 'nextjs', 'react'])],
  },
  {
    key: 'arjun', name: 'Arjun Patel', college: 'Demo College of Engineering', bio: 'Competitive programmer, C++ and Python.',
    skills: ['cpp', 'python'], interests: ['algorithms'], availability: 'UNAVAILABLE',
    repos: [R('cp-solutions', ['cpp']), R('graph-lib', ['cpp']), R('scraper', ['python'])],
  },
  {
    key: 'isha', name: 'Isha Kulkarni', college: 'Demo University', bio: 'Vue + Flask, mobile-first UIs.',
    skills: ['vue', 'flask', 'python'], interests: ['healthtech'], availability: 'AVAILABLE',
    repos: [R('med-reminder', ['javascript', 'vue', 'python', 'flask']), R('vue-dashboard', ['javascript', 'vue', 'tailwind'])],
  },
  {
    key: 'dev', name: 'Dev Malhotra', college: 'Demo Institute of Technology', bio: 'Node.js backend developer, new to hackathons.',
    skills: ['nodejs', 'express'], interests: ['fintech'], availability: 'AVAILABLE',
    repos: [R('todo-api', ['javascript', 'nodejs', 'express'])],
  },
  {
    key: 'tara', name: 'Tara Bose', college: 'Demo College of Engineering', bio: 'Angular + TypeScript.',
    skills: ['angular', 'typescript'], interests: ['edtech'], availability: 'AVAILABLE',
    repos: [R('angular-lms', ['typescript', 'angular']), R('ts-utils', ['typescript'])],
  },
  {
    key: 'neil', name: 'Neil Fernandes', college: 'Demo University', bio: 'Just joined — GitHub scan still pending.',
    skills: ['react', 'nodejs'], interests: ['fintech'], availability: 'AVAILABLE', repos: null, // scan pending
  },
];

const DAY = 86_400_000;

function buildAnalytics(student, userId, username) {
  if (!student.repos) {
    return { user: userId, githubAccountId: student.accountId, githubUsername: username, scanStatus: SCAN_STATUS.QUEUED, dataSource: DATA_SOURCE.SYNTHETIC };
  }
  const repositories = student.repos.map((r, i) => ({
    repoId: -(student.accountId * 100 + i),
    name: r.name,
    fullName: `${username}/${r.name}`,
    url: `https://${DEMO_DOMAIN}/${username}/${r.name}`,
    isFork: Boolean(r.fork),
    isArchived: Boolean(r.archived),
    isEmpty: false,
    eligible: !r.fork,
    languages: r.techs.filter((t) => ['javascript', 'typescript', 'python', 'java', 'cpp'].includes(t)),
    technologies: r.fork ? [] : [...r.techs].sort(),
    evidence: r.fork ? [] : r.techs.map((t) => ({ technology: t, source: 'SYNTHETIC', detail: 'demo data' })),
    pushedAt: new Date(Date.now() - (i + 1) * 9 * DAY),
  }));
  return {
    user: userId,
    githubAccountId: student.accountId,
    githubUsername: username,
    ...aggregateRepositories(repositories),
    analyzedRepoCount: repositories.filter((r) => r.eligible).length,
    repositories,
    scanStatus: SCAN_STATUS.COMPLETE,
    scanProgress: { processed: repositories.length, total: repositories.length },
    scanNotes: ['Synthetic demo data — not fetched from GitHub'],
    lastSyncedAt: new Date(Date.now() - 2 * 3600_000),
    dataSource: DATA_SOURCE.SYNTHETIC,
  };
}

/** Delete only synthetic records (and records attached to synthetic users/teams). */
export async function removeDemoData() {
  const users = await User.find({ isSynthetic: true }).distinct('_id');
  const teams = await Team.find({ isSynthetic: true }).distinct('_id');
  await Promise.all([
    StudentProfile.deleteMany({ user: { $in: users } }),
    GitHubAnalytics.deleteMany({ user: { $in: users } }),
    Notification.deleteMany({ recipient: { $in: users } }),
    Session.deleteMany({ user: { $in: users } }),
    DeviceToken.deleteMany({ user: { $in: users } }),
    Invitation.deleteMany({ $or: [{ isSynthetic: true }, { team: { $in: teams } }] }),
    ProjectCompletion.deleteMany({ $or: [{ isSynthetic: true }, { team: { $in: teams } }] }),
    JoinToken.deleteMany({ team: { $in: teams } }),
  ]);
  await Team.deleteMany({ _id: { $in: teams } });
  await User.deleteMany({ _id: { $in: users } });
  return { users: users.length, teams: teams.length };
}

export async function seedDemoData({ bcryptRounds = 10 } = {}) {
  await removeDemoData();
  const passwordHash = await bcrypt.hash(DEMO_LOGIN.password, bcryptRounds);
  const ids = {};

  for (const [i, s] of STUDENTS.entries()) {
    s.accountId = -(1000 + i); // negative → can never match a real GitHub account id
    const username = `demo-${s.key}`;
    const user = await User.create({
      email: s.email ?? `${s.key}@${DEMO_DOMAIN}`,
      passwordHash,
      status: 'ACTIVE',
      isSynthetic: true,
      github: {
        submittedUrl: `https://${DEMO_DOMAIN}/${username}`,
        submittedUsername: username,
        accountId: s.accountId,
        username,
        profileUrl: `https://${DEMO_DOMAIN}/${username}`,
        verificationStatus: GITHUB_VERIFICATION.VERIFIED,
        verifiedAt: new Date(Date.now() - 20 * DAY),
      },
    });
    ids[s.key] = user._id;
    await StudentProfile.create({
      user: user._id,
      fullName: s.name,
      college: s.college,
      bio: s.bio,
      skills: s.skills,
      interests: s.interests,
      availability: { status: s.availability, commitment: 'FLEXIBLE', hoursPerWeek: 12 },
      portfolioLinks: [{ label: 'Portfolio', url: `https://${DEMO_DOMAIN}/${username}/portfolio` }],
      onboardingCompleted: true,
      isSynthetic: true,
    });
    await GitHubAnalytics.create(buildAnalytics(s, user._id, username));
  }

  const team = (data) =>
    Team.create({
      isSynthetic: true,
      availabilityRequirement: { status: 'AVAILABLE', commitment: 'FLEXIBLE' },
      deadline: new Date(Date.now() + 14 * DAY),
      ...data,
      members: data.members.map(([key, role]) => ({ user: ids[key], role })),
    });

  const finflow = await team({
    name: 'FinFlow', type: 'HACKATHON', eventName: 'Microland Hackathon (demo)',
    description: 'Smart expense splitting and UPI insights for students. Need a React dev, a Node.js backend dev and a pitch lead.',
    leader: ids.demo, members: [['demo', 'Team Lead']], requiredSkills: ['react', 'nodejs', 'mongodb'],
    requiredRoles: ['Frontend Developer', 'Backend Developer', 'Pitch Lead'], maxSize: 4,
  });
  const greenroute = await team({
    name: 'GreenRoute', type: 'PROJECT', eventName: 'Campus Sustainability Project',
    description: 'Carbon-aware commute planner for campuses using open transit data.',
    leader: ids.ananya, members: [['ananya', 'Team Lead']], requiredSkills: ['python', 'django', 'react'],
    requiredRoles: ['Frontend Developer', 'Data Engineer'], maxSize: 4,
  });
  await team({
    name: 'MediMate', type: 'HACKATHON', eventName: 'HealthHack (demo)',
    description: 'Medicine reminders and caregiver alerts for elderly patients.',
    leader: ids.isha, members: [['isha', 'Team Lead'], ['kabir', 'ML Engineer']], requiredSkills: ['vue', 'flask', 'pytorch'],
    requiredRoles: ['Backend Developer'], maxSize: 4,
  });
  await team({
    name: 'VisionAid', type: 'PROJECT', eventName: 'Assistive Vision Research',
    description: 'Scene description for visually impaired users using on-device models.',
    leader: ids.kabir, members: [['kabir', 'Team Lead'], ['arjun', 'Algorithms']], requiredSkills: ['pytorch', 'fastapi'],
    requiredRoles: ['ML Engineer'], maxSize: 3, lifecycleStatus: LIFECYCLE.IN_PROGRESS, startedAt: new Date(Date.now() - 5 * DAY),
  });
  await team({
    name: 'LedgerLite', type: 'HACKATHON', eventName: 'FinTech Sprint (demo)',
    description: 'Lightweight double-entry ledger API for student clubs.',
    leader: ids.vikram, members: [['vikram', 'Team Lead']], requiredSkills: ['java', 'springboot', 'react'],
    requiredRoles: ['Frontend Developer'], maxSize: 3,
  });

  // Completed projects (peer-confirmed) → platform project credits.
  async function completed(name, eventName, members, techs) {
    const t = await team({
      name, type: 'PROJECT', eventName, description: `${name} — completed demo project.`,
      leader: ids[members[0][0]], members, requiredSkills: techs, requiredRoles: [], maxSize: Math.max(2, members.length),
      lifecycleStatus: LIFECYCLE.COMPLETED, recruitmentStatus: RECRUITMENT_STATUS.CLOSED,
      deadline: new Date(Date.now() + DAY), startedAt: new Date(Date.now() - 40 * DAY), completedAt: new Date(Date.now() - 10 * DAY),
    });
    const at = new Date(Date.now() - 10 * DAY);
    await ProjectCompletion.create({
      team: t._id, teamName: name, submittedBy: ids[members[0][0]], isSynthetic: true,
      memberSnapshot: members.map(([key, role], i) => ({ user: ids[key], fullName: STUDENTS.find((s) => s.key === key).name, role, isLeader: i === 0 })),
      repositoryUrl: `https://${DEMO_DOMAIN}/demo-${members[0][0]}/${name.toLowerCase()}`,
      description: `${name} was built and demoed by the team (synthetic record).`,
      confirmations: members.slice(1).map(([key]) => ({ user: ids[key], decision: 'CONFIRMED', at })),
      status: COMPLETION_STATUS.COMPLETED, creditedUsers: members.map(([key]) => ids[key]),
      auditLog: [{ action: 'SUBMITTED', actor: ids[members[0][0]], attempt: 1, at }, { action: 'COMPLETED', attempt: 1, at }],
      submittedAt: at, completedAt: at,
    });
  }
  await completed('CampusCart', 'Campus Commerce (demo)', [['priya', 'Team Lead'], ['rohan', 'Backend'], ['demo', 'Frontend']], ['react', 'nodejs']);
  await completed('StudySync', 'EdTech Weekend (demo)', [['rohan', 'Team Lead'], ['sneha', 'Frontend'], ['meera', 'Full-stack']], ['react', 'nodejs']);
  await completed('PayBuddy', 'FinTech Sprint 2025 (demo)', [['priya', 'Team Lead'], ['meera', 'Backend']], ['nextjs']);
  await completed('CivicFix', 'Civic Hack (demo)', [['ananya', 'Team Lead'], ['vikram', 'Backend']], ['django']);

  // Pending invitation to the demo user and a pending join request to their team.
  await Invitation.create({
    team: greenroute._id, sender: ids.ananya, receiver: ids.demo, applicant: ids.demo, type: 'INVITATION',
    message: 'Hi Aarav! We could use your React skills on GreenRoute.', proposedRole: 'Frontend Developer', isSynthetic: true,
  });
  await Invitation.create({
    team: finflow._id, sender: ids.dev, receiver: ids.demo, applicant: ids.dev, type: 'JOIN_REQUEST',
    message: 'I would love to build the Node.js backend for FinFlow!', isSynthetic: true,
  });
  await Notification.insertMany([
    { recipient: ids.demo, type: 'INVITATION_RECEIVED', title: 'Team invitation', message: 'Ananya Gupta invited you to join GreenRoute as Frontend Developer.', link: '/app/invitations' },
    { recipient: ids.demo, type: 'JOIN_REQUEST_RECEIVED', title: 'New join request', message: 'Dev Malhotra wants to join FinFlow.', link: '/app/invitations' },
  ]);

  await Promise.all(Object.values(ids).map((id) => recomputeCompletedCount(id)));
  return { users: STUDENTS.length, login: DEMO_LOGIN };
}
