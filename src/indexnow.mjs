import {siteMeta} from './data.mjs';
import {findTeamByAny} from './teams.mjs';

export const INDEXNOW_KEY = (process.env.INDEXNOW_KEY || 'pinoyball9f4a2e8c7b1d6a3e5f0c8d2a').trim();

export function buildIndexNowUrlsForGame(game) {
  const base = siteMeta.url.replace(/\/$/, '');
  const urls = new Set([
    `${base}/`,
    `${base}/today/`,
    `${base}/tomorrow/`,
    `${base}/predictions/${game.slug}/`
  ]);
  if (game.archived) urls.add(`${base}/archive/`);
  const awayTeam = findTeamByAny(game.away) || findTeamByAny(game.awayAbbr);
  const homeTeam = findTeamByAny(game.home) || findTeamByAny(game.homeAbbr);
  if (awayTeam) urls.add(`${base}/teams/${awayTeam.slug}/`);
  if (homeTeam) urls.add(`${base}/teams/${homeTeam.slug}/`);
  return [...urls];
}

export async function notifyIndexNow(urlList = []) {
  if (!Array.isArray(urlList) || !urlList.length) {
    return {ok: false, skipped: true, reason: 'No URLs provided'};
  }
  const base = siteMeta.url.replace(/\/$/, '');
  const host = new URL(base).host;
  try {
    const res = await fetch('https://api.indexnow.org/indexnow', {
      method: 'POST',
      headers: {'Content-Type': 'application/json; charset=utf-8'},
      signal: AbortSignal.timeout(4000),
      body: JSON.stringify({
        host,
        key: INDEXNOW_KEY,
        keyLocation: `${base}/${INDEXNOW_KEY}.txt`,
        urlList
      })
    });
    return {
      ok: res.status >= 200 && res.status < 300,
      status: res.status,
      submittedCount: urlList.length
    };
  } catch (err) {
    console.error('[indexnow] Ping error:', err?.message || err);
    return {ok: false, error: err?.message || 'IndexNow request failed', submittedCount: 0};
  }
}
