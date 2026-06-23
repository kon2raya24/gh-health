#!/usr/bin/env node

/**
 * 🏥 gh-health — GitHub Repo Health Checker
 * Scores your repos on description, README, topics, freshness, and more.
 *
 * Usage:
 *   node cli.js <username>          — Check all repos
 *   node cli.js <username> --json   — Output as JSON
 *   node cli.js <username> --top N  — Show top N repos only
 */

import https from 'node:https';

// ─── Config ───────────────────────────────────────────────────────────
const FRESHNESS_THRESHOLDS = {
  fresh:    30,   // days — green
  moderate: 90,   // days — yellow
  stale:    180,  // days — orange
  // > 180 days = red
};

const SCORE_WEIGHTS = {
  description:  20,
  readme:       25,
  topics:       15,
  freshness:    20,
  language:     10,
  license:      10,
};

// ─── GitHub API ───────────────────────────────────────────────────────
function fetchJSON(url) {
  return new Promise((resolve, reject) => {
    const opts = {
      headers: {
        'User-Agent': 'gh-health-cli',
        'Accept': 'application/vnd.github.v3+json',
      },
    };
    // Add auth if GITHUB_TOKEN is set
    if (process.env.GITHUB_TOKEN) {
      opts.headers['Authorization'] = `token ${process.env.GITHUB_TOKEN}`;
    }
    https.get(url, opts, (res) => {
      let data = '';
      res.on('data', (chunk) => (data += chunk));
      res.on('end', () => {
        try {
          resolve(JSON.parse(data));
        } catch (e) {
          reject(new Error(`Failed to parse response: ${data.slice(0, 200)}`));
        }
      });
    }).on('error', reject);
  });
}

async function getAllRepos(username) {
  const repos = [];
  let page = 1;
  while (true) {
    const batch = await fetchJSON(
      `https://api.github.com/users/${username}/repos?per_page=100&page=${page}&type=all`
    );
    if (!Array.isArray(batch) || batch.length === 0) break;
    repos.push(...batch);
    if (batch.length < 100) break;
    page++;
  }
  return repos;
}

async function hasReadme(username, repo) {
  try {
    const res = await fetch(`https://api.github.com/repos/${username}/${repo}/readme`, {
      headers: {
        'User-Agent': 'gh-health-cli',
        'Accept': 'application/vnd.github.v3+json',
        ...(process.env.GITHUB_TOKEN ? { 'Authorization': `token ${process.env.GITHUB_TOKEN}` } : {}),
      },
    });
    return res.status === 200;
  } catch {
    return false;
  }
}

// ─── Scoring ──────────────────────────────────────────────────────────
function daysSince(dateStr) {
  return Math.floor((Date.now() - new Date(dateStr).getTime()) / 86_400_000);
}

function scoreRepo(repo, readmeExists) {
  const scores = {};

  // Description (0-20)
  const desc = repo.description || '';
  if (desc.length > 50) scores.description = 20;
  else if (desc.length > 20) scores.description = 15;
  else if (desc.length > 0) scores.description = 10;
  else scores.description = 0;

  // README (0-25)
  scores.readme = readmeExists ? 25 : 0;

  // Topics (0-15)
  const topics = repo.topics?.length || 0;
  if (topics >= 5) scores.topics = 15;
  else if (topics >= 3) scores.topics = 10;
  else if (topics >= 1) scores.topics = 5;
  else scores.topics = 0;

  // Freshness (0-20)
  const days = daysSince(repo.pushed_at || repo.updated_at);
  if (days <= FRESHNESS_THRESHOLDS.fresh) scores.freshness = 20;
  else if (days <= FRESHNESS_THRESHOLDS.moderate) scores.freshness = 15;
  else if (days <= FRESHNESS_THRESHOLDS.stale) scores.freshness = 8;
  else scores.freshness = 2;

  // Language (0-10)
  scores.language = repo.language ? 10 : 0;

  // License (0-10)
  scores.license = repo.license?.spdx_id && repo.license.spdx_id !== 'NOASSERTION' ? 10 : 0;

  const total = Object.values(scores).reduce((a, b) => a + b, 0);
  const max = Object.values(SCORE_WEIGHTS).reduce((a, b) => a + b, 0);
  const percentage = Math.round((total / max) * 100);

  return { scores, total, max, percentage };
}

function grade(pct) {
  if (pct >= 90) return { label: 'S', color: '\x1b[32m', emoji: '🌟' };
  if (pct >= 75) return { label: 'A', color: '\x1b[32m', emoji: '✅' };
  if (pct >= 60) return { label: 'B', color: '\x1b[33m', emoji: '🟡' };
  if (pct >= 40) return { label: 'C', color: '\x1b[33m', emoji: '🟠' };
  if (pct >= 20) return { label: 'D', color: '\x1b[31m', emoji: '🔴' };
  return { label: 'F', color: '\x1b[31m', emoji: '💀' };
}

function freshnessLabel(days) {
  if (days <= FRESHNESS_THRESHOLDS.fresh) return '🟢 fresh';
  if (days <= FRESHNESS_THRESHOLDS.moderate) return '🟡 moderate';
  if (days <= FRESHNESS_THRESHOLDS.stale) return '🟠 stale';
  return '🔴 cold';
}

// ─── Display ──────────────────────────────────────────────────────────
const RESET = '\x1b[0m';
const DIM = '\x1b[2m';
const BOLD = '\x1b[1m';
const CYAN = '\x1b[36m';
const GREEN = '\x1b[32m';
const YELLOW = '\x1b[33m';
const RED = '\x1b[31m';

function bar(pct, width = 20) {
  const filled = Math.round((pct / 100) * width);
  const empty = width - filled;
  const color = pct >= 75 ? GREEN : pct >= 40 ? YELLOW : RED;
  return `${color}${'█'.repeat(filled)}${DIM}${'░'.repeat(empty)}${RESET}`;
}

function printReport(username, results) {
  const total = results.length;
  const avgScore = Math.round(results.reduce((a, r) => a + r.percentage, 0) / total);
  const archived = results.filter((r) => r.repo.archived).length;
  const forks = results.filter((r) => r.repo.fork).length;
  const publicRepos = results.filter((r) => !r.repo.private).length;
  const privateRepos = results.filter((r) => r.repo.private).length;

  console.log(`\n${BOLD}${CYAN}🏥 gh-health — ${username}${RESET}`);
  console.log(`${DIM}━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━${RESET}\n`);

  // Summary
  console.log(`${BOLD}📊 Summary${RESET}`);
  console.log(`   Total: ${total} repos (${publicRepos} public, ${privateRepos} private, ${archived} archived, ${forks} forks)`);
  console.log(`   Average Health: ${bar(avgScore)} ${BOLD}${avgScore}%${RESET}\n`);

  // Score distribution
  const grades = { S: 0, A: 0, B: 0, C: 0, D: 0, F: 0 };
  results.forEach((r) => grades[r.grade.label]++);
  console.log(`${BOLD}📈 Grade Distribution${RESET}`);
  for (const [g, count] of Object.entries(grades)) {
    if (count > 0) {
      const pct = Math.round((count / total) * 100);
      console.log(`   ${g}: ${bar(pct, 15)} ${count} repos (${pct}%)`);
    }
  }
  console.log();

  // Top issues
  const noDesc = results.filter((r) => !r.repo.description);
  const noReadme = results.filter((r) => !r.readme);
  const noTopics = results.filter((r) => !r.repo.topics?.length);
  const stale = results.filter((r) => daysSince(r.repo.pushed_at || r.repo.updated_at) > 90);

  console.log(`${BOLD}⚠️  Issues Found${RESET}`);
  if (noDesc.length) console.log(`   📝 Missing description: ${RED}${noDesc.length}${RESET} repos`);
  if (noReadme.length) console.log(`   📖 Missing README: ${RED}${noReadme.length}${RESET} repos`);
  if (noTopics.length) console.log(`   🏷️  No topics: ${YELLOW}${noTopics.length}${RESET} repos`);
  if (stale.length) console.log(`   🕸️  Stale (>90 days): ${YELLOW}${stale.length}${RESET} repos`);
  console.log();

  // Per-repo breakdown (sorted by score ascending — worst first)
  console.log(`${BOLD}📋 Repo Scores (worst → best)${RESET}\n`);

  const sorted = [...results].sort((a, b) => a.percentage - b.percentage);
  for (const r of sorted) {
    const g = r.grade;
    const days = daysSince(r.repo.pushed_at || r.repo.updated_at);
    const freshness = freshnessLabel(days);
    const vis = r.repo.private ? '🔒' : '🌐';
    const fork = r.repo.fork ? ' 🍴' : '';
    const archived = r.repo.archived ? ' 📦' : '';

    console.log(`   ${g.emoji} ${g.color}${BOLD}${g.label}${RESET} ${bar(r.percentage, 12)} ${BOLD}${r.percentage}%${RESET} ${vis} ${r.repo.name}${fork}${archived}`);
    console.log(`      ${DIM}${r.repo.description || '❌ No description'}${RESET}`);
    console.log(`      Lang: ${r.repo.language || '—'} | Topics: ${r.repo.topics?.length || 0} | Freshness: ${freshness} (${days}d) | License: ${r.repo.license?.spdx_id || '—'}`);

    // Sub-scores detail
    const s = r.scores;
    const issues = [];
    if (s.description < 15) issues.push('📝 desc');
    if (s.readme === 0) issues.push('📖 readme');
    if (s.topics < 10) issues.push('🏷️ topics');
    if (s.freshness < 15) issues.push('⏰ fresh');
    if (s.license === 0) issues.push('📄 license');
    if (issues.length) console.log(`      ${DIM}Needs: ${issues.join(', ')}${RESET}`);
    console.log();
  }

  // Footer
  console.log(`${DIM}━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━${RESET}`);
  console.log(`${DIM}Scored on: description (20), README (25), topics (15), freshness (20), language (10), license (10)${RESET}`);
  console.log(`${DIM}Generated by gh-health v1.0.0 — https://github.com/kon2raya24/gh-health${RESET}\n`);
}

// ─── Main ─────────────────────────────────────────────────────────────
async function main() {
  const args = process.argv.slice(2);
  const username = args.find((a) => !a.startsWith('--'));
  const jsonMode = args.includes('--json');
  const topIdx = args.indexOf('--top');
  const topN = topIdx >= 0 ? parseInt(args[topIdx + 1]) : null;

  if (!username) {
    console.log(`${BOLD}${CYAN}🏥 gh-health${RESET} — GitHub Repo Health Checker\n`);
    console.log(`Usage: node cli.js <username> [--json] [--top N]\n`);
    console.log(`Examples:`);
    console.log(`  node cli.js kon2raya24`);
    console.log(`  node cli.js kon2raya24 --top 5`);
    console.log(`  node cli.js torvalds --json\n`);
    process.exit(0);
  }

  console.log(`\n⏳ Fetching repos for ${BOLD}${username}${RESET}...`);

  const repos = await getAllRepos(username);
  if (!repos.length) {
    console.log(`❌ No repos found for "${username}"`);
    process.exit(1);
  }

  console.log(`⏳ Checking README status for ${repos.length} repos (this may take a moment)...`);

  // Check READMEs (parallel, batched to avoid rate limits)
  const results = [];
  const BATCH = 5;
  for (let i = 0; i < repos.length; i += BATCH) {
    const batch = repos.slice(i, i + BATCH);
    const readmes = await Promise.all(
      batch.map((r) => hasReadme(username, r.name))
    );
    for (let j = 0; j < batch.length; j++) {
      const repo = batch[j];
      const { scores, total, max, percentage } = scoreRepo(repo, readmes[j]);
      results.push({
        repo: {
          name: repo.name,
          description: repo.description,
          language: repo.language,
          topics: repo.topics,
          license: repo.license,
          fork: repo.fork,
          archived: repo.archived,
          private: repo.private,
          pushed_at: repo.pushed_at,
          updated_at: repo.updated_at,
          stargazers_count: repo.stargazers_count,
          open_issues_count: repo.open_issues_count,
        },
        scores,
        total,
        percentage,
        readme: readmes[j],
        grade: grade(percentage),
      });
    }
  }

  // Apply --top filter
  const final = topN
    ? [...results].sort((a, b) => a.percentage - b.percentage).slice(0, topN)
    : results;

  if (jsonMode) {
    console.log(JSON.stringify(final, null, 2));
  } else {
    printReport(username, final);
  }
}

main().catch((err) => {
  console.error(`❌ Error: ${err.message}`);
  process.exit(1);
});
