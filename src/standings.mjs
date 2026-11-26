import {findTeamByAny} from './teams.mjs';

const ESPN_STANDINGS_URL = 'https://site.api.espn.com/apis/v2/sports/basketball/nba/standings';

function statValue(stats, names, preferDisplay = true) {
  for (const name of names) {
    const found = stats.find(s => s.name === name || s.abbreviation === name || s.type === name);
    if (found) {
      if (preferDisplay && found.displayValue !== undefined && found.displayValue !== '') {
        return String(found.displayValue);
      }
      if (found.summary !== undefined && found.summary !== '') {
        return String(found.summary);
      }
      if (found.value !== undefined) {
        return String(found.value);
      }
    }
  }
  return '—';
}

export async function fetchNbaStandings() {
  try {
    const res = await fetch(ESPN_STANDINGS_URL, {
      signal: AbortSignal.timeout(5000),
      headers: {Accept: 'application/json'}
    });
    if (!res.ok) throw new Error(`ESPN standings HTTP ${res.status}`);
    const data = await res.json();
    const conferences = [];

    for (const conf of data.children || []) {
      const confName = conf.name || conf.shortName || 'Conference';
      const entries = (conf.standings?.entries || []).map((entry, idx) => {
        const t = entry.team || {};
        const stats = entry.stats || [];
        const matched = findTeamByAny(t.displayName) || findTeamByAny(t.abbreviation);
        const seedRaw = statValue(stats, ['playoffSeed'], false);
        const seed = Number.isFinite(Number(seedRaw)) && Number(seedRaw) > 0 ? Number(seedRaw) : idx + 1;
        return {
          seed,
          name: matched?.name || t.displayName || t.shortDisplayName || 'NBA Team',
          abbr: matched?.abbr || t.abbreviation || '',
          slug: matched?.slug || '',
          logo: matched?.logo || t.logos?.[0]?.href || '',
          wins: statValue(stats, ['wins']),
          losses: statValue(stats, ['losses']),
          pct: statValue(stats, ['winPercent']),
          gb: statValue(stats, ['gamesBehind']),
          home: statValue(stats, ['Home', 'home']),
          away: statValue(stats, ['Road', 'away', 'road']),
          streak: statValue(stats, ['streak']),
          last10: statValue(stats, ['Last Ten Games', 'lastTen', 'L10']),
          diff: statValue(stats, ['differential', 'pointDifferential'])
        };
      });
      entries.sort((a, b) => a.seed - b.seed);
      conferences.push({name: confName, entries});
    }

    return {
      ok: conferences.length > 0,
      retrievedAt: new Date().toISOString(),
      conferences
    };
  } catch (err) {
    console.error('[standings] Failed to fetch ESPN NBA standings:', err?.message || err);
    return {
      ok: false,
      retrievedAt: new Date().toISOString(),
      conferences: []
    };
  }
}
