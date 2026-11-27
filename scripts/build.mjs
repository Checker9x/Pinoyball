import { mkdir, writeFile, copyFile, rm } from 'node:fs/promises';
import { games as staticGames, nbaSchedule } from '../src/data.mjs';
import { hasDatabaseUrl, ensureSchema, listPredictions, upsertPrediction } from '../src/db.mjs';
import {NBA_TEAMS} from '../src/teams.mjs';
import {INDEXNOW_KEY} from '../src/indexnow.mjs';
import {
  renderHomeHtml,
  renderTodayHtml,
  renderTomorrowHtml,
  renderStandingsHtml,
  renderTeamsIndexHtml,
  renderTeamHubHtml,
  renderPredictionHtml,
  renderPredictionMarkdown,
  renderArchiveHtml,
  renderScheduleHtml,
  renderMethodologyHtml,
  renderAboutHtml,
  renderContactHtml,
  renderPrivacyHtml,
  renderNotFoundHtml,
  renderRssXml,
  renderSitemapXml,
  renderLlmsTxt,
  renderLlmsFullTxt,
  renderRobotsTxt
} from '../src/render.mjs';

await rm('dist', { recursive: true, force: true });
await mkdir('dist', { recursive: true });

let games = staticGames.filter(g => g.status !== 'draft');
if (hasDatabaseUrl()) {
  await ensureSchema();
  let dbGames = await listPredictions({includeDrafts: false});
  if (dbGames.length === 0 && staticGames.length > 0) {
    for (const g of staticGames) {
      await upsertPrediction(g);
    }
    dbGames = await listPredictions({includeDrafts: false});
  }
  games = dbGames;
  console.log(`Loaded ${games.length} published prediction(s) from Neon Postgres.`);
}

const nowPht = new Date();
const isVercelBuild = process.env.VERCEL === '1';

// Core static assets always emitted to dist/
await writeFile('dist/schedule.json', JSON.stringify(nbaSchedule, null, 2), 'utf8');
await mkdir('dist/assets', { recursive: true });
await copyFile('public/assets/pinoyball-logo.png', 'dist/assets/pinoyball-logo.png');
for (const f of ['style.css', 'app.js', 'favicon.ico', 'favicon.png', 'apple-touch-icon.png']) {
  await copyFile(`public/${f}`, `dist/${f}`);
}

// Locally (and in automated tests), emit full static pages, team hubs, RSS feed, sitemap, robots, and llms*.txt.
// On Vercel (VERCEL=1), route dynamic HTML/Markdown/XML/TXT requests through /api/render.
if (!isVercelBuild) {
  await writeFile('dist/index.html', renderHomeHtml(games, nowPht), 'utf8');

  for (const [slugDir, html] of [
    ['today', renderTodayHtml(games, nowPht)],
    ['tomorrow', renderTomorrowHtml(games, nowPht)],
    ['standings', renderStandingsHtml({ok: false, conferences: []}, games)],
    ['teams', renderTeamsIndexHtml(games)],
    ['archive', renderArchiveHtml(games)],
    ['schedule', renderScheduleHtml(nbaSchedule, nowPht, games)],
    ['methodology', renderMethodologyHtml(games)],
    ['about', renderAboutHtml(games)],
    ['contact', renderContactHtml(games)],
    ['privacy', renderPrivacyHtml(games)]
  ]) {
    await mkdir(`dist/${slugDir}`, { recursive: true });
    await writeFile(`dist/${slugDir}/index.html`, html, 'utf8');
  }

  for (const team of NBA_TEAMS) {
    const dir = `dist/teams/${team.slug}`;
    await mkdir(dir, {recursive: true});
    await writeFile(`${dir}/index.html`, renderTeamHubHtml(team, games), 'utf8');
  }

  for (const g of games) {
    const dir = `dist/predictions/${g.slug}`;
    await mkdir(dir, { recursive: true });
    await writeFile(`${dir}/index.html`, renderPredictionHtml(g, games), 'utf8');
    await writeFile(`${dir}/index.md`, renderPredictionMarkdown(g), 'utf8');
  }

  await writeFile('dist/404.html', renderNotFoundHtml(), 'utf8');
  await writeFile('dist/games.json', JSON.stringify(games, null, 2), 'utf8');
  await writeFile('dist/feed.xml', renderRssXml(games), 'utf8');
  await writeFile('dist/llms.txt', renderLlmsTxt(games), 'utf8');
  await writeFile('dist/llms-full.txt', renderLlmsFullTxt(games), 'utf8');
  await writeFile('dist/sitemap.xml', renderSitemapXml(games, nowPht), 'utf8');
  await writeFile('dist/robots.txt', renderRobotsTxt(), 'utf8');
  await writeFile(`dist/${INDEXNOW_KEY}.txt`, `${INDEXNOW_KEY}\n`, 'utf8');
}

console.log(`Built site in dist/ (${isVercelBuild ? 'Vercel dynamic SSR + static CDN assets mode' : 'full static build'}).`);
