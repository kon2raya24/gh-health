# 🏥 gh-health

> GitHub repo health checker — scores your repos on description, README, topics, freshness, and more.

Ever wondered which of your repos are thriving and which are gathering digital dust? `gh-health` audits every repo in a GitHub account and gives each one a health grade from **S** to **F**.

## Quick Start

```bash
# Clone and run
git clone https://github.com/kon2raya24/gh-health.git
cd gh-health
node cli.js <github-username>
```

No dependencies. Pure Node.js. Just point and shoot.

## Features

- 🎯 **Health scoring** — Weighted scoring across 6 dimensions (description, README, topics, freshness, language, license)
- 📊 **Grade distribution** — See your portfolio at a glance (S/A/B/C/D/F)
- ⚠️ **Issue detection** — Highlights missing descriptions, READMEs, topics, and stale repos
- 📋 **Per-repo breakdown** — Worst-to-sorted report with actionable fixes
- 🔄 **Freshness tracking** — How recently each repo was pushed
- 📦 **JSON output** — Pipe-friendly `--json` mode for CI/CD integration

## Usage

```bash
# Check all repos for a user
node cli.js torvalds

# Show only the top 5 worst repos
node cli.js kon2raya24 --top 5

# JSON output for scripting
node cli.js kon2raya24 --json
```

## Scoring

Each repo is scored on 6 dimensions (100 points total):

| Dimension | Points | What it checks |
|-----------|--------|----------------|
| Description | 20 | Length and quality of repo description |
| README | 25 | Whether a README.md exists |
| Topics | 15 | Number of GitHub topics (0-5+) |
| Freshness | 20 | Days since last push (fresh → cold) |
| Language | 10 | Whether a primary language is set |
| License | 10 | Whether a valid license exists |

### Grades

| Grade | Score | Meaning |
|-------|-------|---------|
| 🌟 S | 90-100% | Ship it! Perfect health |
| ✅ A | 75-89% | Great shape, minor polish |
| 🟡 B | 60-74% | Solid, room to improve |
| 🟠 C | 40-59% | Needs attention |
| 🔴 D | 20-39% | Significant gaps |
| 💀 F | 0-19% | SOS |

## Auth (optional)

Set `GITHUB_TOKEN` for higher rate limits and private repo access:

```bash
export GITHUB_TOKEN=ghp_xxxxx
node cli.js your-username
```

## License

MIT
