/**
 * Browser smoke test (desktop + mobile viewport) against a running dev stack.
 *   1. npm run dev:memory   (backend, in-memory MongoDB + synthetic demo data)
 *   2. npm run dev:frontend
 *   3. cd tools && npm i puppeteer-core@24 && CHROME_PATH="<path to chrome>" node e2e-smoke.mjs
 * Screenshots are written to tools/shots/. Exits non-zero on any failure or console error.
 * Run against a FRESH dev:memory instance (it mutates the demo data).
 */
import puppeteer from 'puppeteer-core';
import path from 'node:path';

const BASE = 'http://localhost:5173';
const OUT = path.resolve('shots');
const errors = [];
const log = (...a) => console.log('•', ...a);

const browser = await puppeteer.launch({
  executablePath: process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe',
  headless: true,
  args: ['--no-sandbox'],
});

async function newPage(viewport) {
  const page = await browser.newPage();
  await page.setViewport(viewport);
  page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
  page.on('console', (m) => {
    if (m.type() === 'error' && !/Failed to load resource|favicon/.test(m.text())) errors.push(`console: ${m.text()}`);
  });
  return page;
}

const wait = (ms) => new Promise((r) => setTimeout(r, ms));
async function shot(page, name) {
  await wait(400);
  await page.screenshot({ path: `${OUT}/${name}.png`, fullPage: false });
}
async function clickText(page, selector, text) {
  const ok = await page.evaluate(
    (sel, t) => {
      const el = [...document.querySelectorAll(sel)].find((e) => e.textContent.trim().toLowerCase().includes(t.toLowerCase()));
      if (el) el.click();
      return Boolean(el);
    },
    selector,
    text,
  );
  if (!ok) throw new Error(`No ${selector} with text "${text}"`);
}
const text = (page) => page.evaluate(() => document.body.innerText);

import fs from 'node:fs';
fs.mkdirSync(OUT, { recursive: true });

// ── Desktop flow ──
const page = await newPage({ width: 1366, height: 900 });
await page.goto(BASE, { waitUntil: 'networkidle0' });
await shot(page, '01-landing');

await page.goto(`${BASE}/login`, { waitUntil: 'networkidle0' });
await page.type('input[type=email]', 'demo@demo.teamup.invalid');
await page.type('input[autocomplete=current-password]', 'DemoPass123');
await shot(page, '02-login');
await Promise.all([page.waitForNavigation({ waitUntil: 'networkidle0' }), page.click('button[type=submit]')]);
log('after login →', page.url());
await shot(page, '03-dashboard');
const dash = await text(page);
log('dashboard has 4 entry points:', ['Join a Team', 'Create a Team', 'Search Users', 'AI Assistant'].every((t) => dash.includes(t)));

await page.goto(`${BASE}/app/teams`, { waitUntil: 'networkidle0' });
await shot(page, '04-join-teams');
log('discovery shows teams:', (await page.$$('a[href^="/app/teams/"]')).length);

// Team details of GreenRoute
await clickText(page, 'a', 'GreenRoute');
await page.waitForNetworkIdle();
await shot(page, '05-team-details');

await page.goto(`${BASE}/app/users?technologies=react`, { waitUntil: 'networkidle0' });
await shot(page, '06-search-users');
await clickText(page, 'a', 'Priya Raman');
await page.waitForNetworkIdle();
await shot(page, '07-student-profile');

// AI assistant on FinFlow
await page.goto(`${BASE}/app/my-teams`, { waitUntil: 'networkidle0' });
await shot(page, '08-my-teams');
await clickText(page, 'a', 'FinFlow');
await page.waitForNetworkIdle();
const teamUrl = page.url();
const teamId = teamUrl.split('/').pop();
await shot(page, '09-my-team-leader-view');

await page.goto(`${BASE}/app/assistant?teamId=${teamId}`, { waitUntil: 'networkidle0' });
await page.type('#ai-prompt', 'Find me two React developers and one Node.js developer for my fintech hackathon');
await page.click('button[aria-label="Send"]');
await page.waitForFunction(() => document.body.innerText.includes('Review & approve'), { timeout: 30000 });
await shot(page, '10-assistant-results');
const ai = await text(page);
log('assistant mode fallback shown:', ai.includes('Deterministic planner'));
// Expand breakdown of first card, then approve
await clickText(page, 'button', 'Score breakdown');
await shot(page, '11-assistant-breakdown');
await clickText(page, 'button', 'Review & approve');
await page.waitForSelector('dialog[open]');
await shot(page, '12-approval-dialog');
await clickText(page, 'dialog[open] button', 'Approve & send');
await page.waitForFunction(() => document.body.innerText.match(/invitations sent/), { timeout: 15000 });
await shot(page, '13-approval-results');
log('approval result:', (await text(page)).match(/\d+ of \d+ invitations sent/)?.[0]);

// Invitations: accept Dev's join request
await page.goto(`${BASE}/app/invitations`, { waitUntil: 'networkidle0' });
await shot(page, '14-invitations');
await clickText(page, 'li', 'wants to join'); // no-op focus
const before = await text(page);
log('incoming pending has join request:', before.includes('wants to join FinFlow'));
// Accept the join request specifically (second item)
await page.evaluate(() => {
  const li = [...document.querySelectorAll('li')].find((l) => l.innerText.includes('wants to join FinFlow'));
  [...li.querySelectorAll('button')].find((b) => b.innerText.includes('Accept')).click();
});
await page.waitForNetworkIdle();
await wait(500);
log('after accept toast:', (await text(page)).includes('joined FinFlow'));

await page.goto(`${BASE}/app/notifications`, { waitUntil: 'networkidle0' });
await shot(page, '15-notifications');
await page.goto(`${BASE}/app/completions`, { waitUntil: 'networkidle0' });
await shot(page, '16-completions');
await page.goto(`${BASE}/app/github`, { waitUntil: 'networkidle0' });
await shot(page, '17-github');
await page.goto(`${BASE}/app/profile`, { waitUntil: 'networkidle0' });
await shot(page, '18-profile');
await clickText(page, 'button[role=radio]', 'Dark');
await page.goto(`${BASE}/app`, { waitUntil: 'networkidle0' });
const isDark = await page.evaluate(() => document.documentElement.classList.contains('dark'));
log('dark mode persisted after navigation:', isDark);
await shot(page, '19-dashboard-dark');

// Leader QR
await page.goto(teamUrl, { waitUntil: 'networkidle0' });
await clickText(page, 'button', 'Generate QR invite');
await page.waitForSelector('img[alt^="QR code"]', { timeout: 10000 });
await shot(page, '20-qr-invite');
const code = await page.evaluate(() => document.querySelector('.select-all')?.textContent);
log('QR code generated:', code);

await page.goto(`${BASE}/app/teams/new`, { waitUntil: 'networkidle0' });
await page.click('button[type=submit]');
await wait(300);
await shot(page, '21-create-team-validation');
log('create team validation errors:', (await page.$$('[role=alert]')).length);

// ── Mobile flow as another demo user (Priya) joining with the code ──
const ctx = await browser.createBrowserContext();
const mobile = await ctx.newPage();
await mobile.setViewport({ width: 390, height: 844, isMobile: true, hasTouch: true, deviceScaleFactor: 2 });
mobile.on('pageerror', (e) => errors.push(`mobile pageerror: ${e.message}`));
await mobile.goto(`${BASE}/login`, { waitUntil: 'networkidle0' });
await mobile.type('input[type=email]', 'tara@demo.teamup.invalid');
await mobile.type('input[autocomplete=current-password]', 'DemoPass123');
await Promise.all([mobile.waitForNavigation({ waitUntil: 'networkidle0' }), mobile.click('button[type=submit]')]);
await shot(mobile, '22-mobile-dashboard');
await mobile.goto(`${BASE}/join/${code}`, { waitUntil: 'networkidle0' });
await mobile.waitForFunction(() => document.body.innerText.includes('Request to join FinFlow'), { timeout: 10000 });
await shot(mobile, '23-mobile-join-code');
await clickText(mobile, 'button', 'Confirm & send request');
await mobile.waitForNetworkIdle();
await wait(500);
log('mobile QR join request →', mobile.url());
await mobile.goto(`${BASE}/app/assistant`, { waitUntil: 'networkidle0' });
await shot(mobile, '24-mobile-assistant');
await mobile.goto(`${BASE}/app/teams`, { waitUntil: 'networkidle0' });
await shot(mobile, '25-mobile-join-teams');
const overflow = await mobile.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);
log('mobile horizontal overflow:', overflow);

await browser.close();
console.log('\nERRORS:', errors.length ? errors : 'none');
if (errors.length) process.exit(1);
