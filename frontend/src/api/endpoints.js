import { apiClient } from './client';
import { config } from '@/lib/config';

/** Strip empty values and join arrays so query strings stay clean. */
function qs(params = {}) {
  const out = {};
  for (const [k, v] of Object.entries(params)) {
    if (v === undefined || v === null || v === '' || (Array.isArray(v) && !v.length)) continue;
    out[k] = Array.isArray(v) ? v.join(',') : v;
  }
  return { params: out };
}

const data = (p) => p.then((body) => body.data);
const page = (p) => p.then((body) => ({ items: body.data, meta: body.meta }));

export const api = {
  health: () => data(apiClient.get('/health')),

  auth: {
    register: (body) => data(apiClient.post('/auth/register', body)),
    login: (body) => data(apiClient.post('/auth/login', body)),
    logout: () => apiClient.post('/auth/logout'),
    me: () => data(apiClient.get('/auth/me')),
  },

  github: {
    startOAuth: (platform) => data(apiClient.post('/github/oauth/start', { platform })),
    myAnalytics: () => data(apiClient.get('/github/analytics/me')),
    refresh: () => data(apiClient.post('/github/analytics/refresh')),
    analyticsFor: (userId) => data(apiClient.get(`/github/analytics/${userId}`)),
  },

  profile: {
    update: (body) => data(apiClient.put('/profile', body)),
  },

  dashboard: () => data(apiClient.get('/dashboard/summary')),

  users: {
    search: (params) => page(apiClient.get('/users', qs(params))),
    get: (id) => data(apiClient.get(`/users/${id}`)),
  },

  teams: {
    discover: (params) => page(apiClient.get('/teams', qs(params))),
    mine: () => data(apiClient.get('/teams/mine')),
    get: (id) => data(apiClient.get(`/teams/${id}`)),
    create: (body) => data(apiClient.post('/teams', body)),
    update: (id, body) => data(apiClient.patch(`/teams/${id}`, body)),
    setRecruitment: (id, status) => data(apiClient.patch(`/teams/${id}/recruitment`, { status })),
    cancel: (id) => data(apiClient.post(`/teams/${id}/cancel`)),
    leave: (id) => apiClient.post(`/teams/${id}/leave`),
    removeMember: (id, memberId) => data(apiClient.delete(`/teams/${id}/members/${memberId}`)),
    assignRole: (id, memberId, role) => data(apiClient.patch(`/teams/${id}/members/${memberId}/role`, { role })),
    start: (id) => data(apiClient.post(`/teams/${id}/start`)),
    submitCompletion: (id, body) => data(apiClient.post(`/teams/${id}/completion`, body)),
    completion: (id) => data(apiClient.get(`/teams/${id}/completion`)),
    joinCode: (id) => data(apiClient.get(`/teams/${id}/join-code`)),
    regenerateJoinCode: (id, ttlHours) => data(apiClient.post(`/teams/${id}/join-code`, { ttlHours })),
    revokeJoinCode: (id) => data(apiClient.delete(`/teams/${id}/join-code`)),
  },

  invitations: {
    list: (params) => page(apiClient.get('/invitations', qs(params))),
    invite: (body) => data(apiClient.post('/invitations', body)),
    requestToJoin: (teamId, message) => data(apiClient.post('/invitations/join-requests', { teamId, message })),
    respond: (id, action) => data(apiClient.post(`/invitations/${id}/respond`, { action })),
    cancel: (id) => data(apiClient.post(`/invitations/${id}/cancel`)),
  },

  joinCodes: {
    resolve: (code) => data(apiClient.post('/join-codes/resolve', { code })),
    request: (code, message) => data(apiClient.post('/join-codes/request', { code, message })),
  },

  completions: {
    mine: () => data(apiClient.get('/completions')),
    respond: (id, body) => data(apiClient.post(`/completions/${id}/respond`, body)),
    withdraw: (id) => data(apiClient.post(`/completions/${id}/withdraw`)),
  },

  notifications: {
    list: (params) => page(apiClient.get('/notifications', qs(params))),
    unreadCount: () => data(apiClient.get('/notifications/unread-count')),
    markRead: (id) => data(apiClient.patch(`/notifications/${id}/read`)),
    markAllRead: () => data(apiClient.post('/notifications/read-all')),
  },

  devices: {
    register: (token, platform) => apiClient.post('/devices', { token, platform }),
    unregister: (token) => apiClient.delete('/devices', { data: { token } }),
  },

  ai: {
    status: () => data(apiClient.get('/ai/status')),
    assist: (body) => data(apiClient.post('/ai/assist', body, { timeout: config.aiTimeoutMs })),
    rank: (params) => data(apiClient.get('/ai/rank', qs(params))),
    approve: (body) => data(apiClient.post('/ai/approve', body)),
  },
};
