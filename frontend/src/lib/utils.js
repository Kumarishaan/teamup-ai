import { clsx } from 'clsx';
import { twMerge } from 'tailwind-merge';

/** Merge conditional class names and resolve Tailwind conflicts (shadcn convention). */
export function cn(...inputs) {
  return twMerge(clsx(inputs));
}

export function initials(name = '') {
  return (
    String(name)
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((p) => p[0]?.toUpperCase())
      .join('') || '?'
  );
}

const rtf = typeof Intl !== 'undefined' ? new Intl.RelativeTimeFormat('en', { numeric: 'auto' }) : null;

export function timeAgo(date) {
  if (!date) return '';
  const diff = (new Date(date).getTime() - Date.now()) / 1000;
  const units = [
    ['year', 31536000],
    ['month', 2592000],
    ['week', 604800],
    ['day', 86400],
    ['hour', 3600],
    ['minute', 60],
  ];
  for (const [unit, secs] of units) {
    if (Math.abs(diff) >= secs) return rtf.format(Math.round(diff / secs), unit);
  }
  return 'just now';
}

export function formatDate(date, opts = { day: 'numeric', month: 'short', year: 'numeric' }) {
  if (!date) return '';
  return new Date(date).toLocaleDateString(undefined, opts);
}

export function formatDateTime(date) {
  if (!date) return '';
  return new Date(date).toLocaleString(undefined, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
}

export function pluralize(n, word, plural = `${word}s`) {
  return `${n} ${n === 1 ? word : plural}`;
}

export const ENUM_LABELS = {
  HACKATHON: 'Hackathon',
  PROJECT: 'Project',
  OPEN: 'Recruiting',
  CLOSED: 'Closed',
  RECRUITING: 'Recruiting',
  IN_PROGRESS: 'In progress',
  COMPLETION_PENDING: 'Completion pending',
  COMPLETED: 'Completed',
  CANCELLED: 'Cancelled',
  AVAILABLE: 'Available',
  LIMITED: 'Limited availability',
  UNAVAILABLE: 'Not available',
  FULL_TIME: 'Full-time',
  PART_TIME: 'Part-time',
  WEEKENDS: 'Weekends',
  FLEXIBLE: 'Flexible',
  PENDING: 'Pending',
  ACCEPTED: 'Accepted',
  REJECTED: 'Declined',
  INVITATION: 'Invitation',
  JOIN_REQUEST: 'Join request',
  DISPUTED: 'Disputed',
  CONFIRMED: 'Confirmed',
  WITHDRAWN: 'Withdrawn',
};

export const label = (value) => ENUM_LABELS[value] ?? value;
