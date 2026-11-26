import {readFileSync} from 'node:fs';
import path from 'node:path';
import {neon} from '@neondatabase/serverless';

let _envLoaded = false;

export function loadLocalEnv() {
  if (_envLoaded) return;
  _envLoaded = true;
  for (const fileName of ['.env.local', '.env']) {
    try {
      const raw = readFileSync(path.resolve(fileName), 'utf8');
      for (const line of raw.split('\n')) {
        const trimmed = line.trim();
        if (!trimmed || trimmed.startsWith('#')) continue;
        const eq = trimmed.indexOf('=');
        if (eq > 0) {
          const key = trimmed.slice(0, eq).trim();
          const val = trimmed.slice(eq + 1).trim().replace(/^['"]|['"]$/g, '');
          if (val && !process.env[key]) {
            process.env[key] = val;
          }
        }
      }
    } catch {
      // Optional local env files (not present in serverless runtime)
    }
  }
}

export function getDatabaseConnectionString() {
  loadLocalEnv();
  const url = process.env.DATABASE_URL || process.env.POSTGRES_URL || '';
  return url.startsWith('postgres') ? url : '';
}

export function hasDatabaseUrl() {
  return Boolean(getDatabaseConnectionString());
}

let _sql = null;
let _sqlUrl = '';

export function getSql() {
  const connStr = getDatabaseConnectionString();
  if (!connStr) {
    throw new Error('DATABASE_URL is not configured.');
  }
  if (!_sql || _sqlUrl !== connStr) {
    _sql = neon(connStr);
    _sqlUrl = connStr;
  }
  return _sql;
}

let _schemaReady = false;

export async function ensureSchema() {
  if (_schemaReady) return;
  const sql = getSql();
  await sql`
    CREATE TABLE IF NOT EXISTS predictions (
      slug TEXT PRIMARY KEY,
      espn_id TEXT NOT NULL DEFAULT '',
      game_date TIMESTAMPTZ NOT NULL,
      date_only BOOLEAN NOT NULL DEFAULT FALSE,
      league TEXT NOT NULL DEFAULT 'NBA',
      away TEXT NOT NULL,
      away_abbr TEXT NOT NULL,
      home TEXT NOT NULL,
      home_abbr TEXT NOT NULL,
      pick TEXT NOT NULL,
      level TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'published',
      archived BOOLEAN NOT NULL DEFAULT FALSE,
      winner TEXT NOT NULL DEFAULT '',
      final_score TEXT NOT NULL DEFAULT '',
      summary TEXT NOT NULL DEFAULT '',
      payload JSONB NOT NULL,
      published_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  `;
  await sql`
    ALTER TABLE predictions
    ADD COLUMN IF NOT EXISTS status TEXT NOT NULL DEFAULT 'published'
  `;
  await sql`
    CREATE INDEX IF NOT EXISTS idx_predictions_game_date
    ON predictions (game_date ASC, slug ASC)
  `;
  await sql`
    CREATE INDEX IF NOT EXISTS idx_predictions_archived_date
    ON predictions (archived, game_date ASC)
  `;
  await sql`
    CREATE INDEX IF NOT EXISTS idx_predictions_status_date
    ON predictions (status, game_date ASC)
  `;
  await sql`
    CREATE TABLE IF NOT EXISTS prediction_votes (
      slug TEXT PRIMARY KEY,
      away_votes INTEGER NOT NULL DEFAULT 0,
      home_votes INTEGER NOT NULL DEFAULT 0,
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  `;
  _schemaReady = true;
}

function rowToGame(row) {
  const base = typeof row.payload === 'string' ? JSON.parse(row.payload) : {...(row.payload || {})};
  base.slug = row.slug || base.slug;
  base.espnId = row.espn_id ?? base.espnId ?? '';
  base.dateOnly = Boolean(row.date_only ?? base.dateOnly);
  base.status = (row.status === 'draft' || base.status === 'draft') ? 'draft' : 'published';
  base.archived = Boolean(row.archived ?? base.archived);
  base.winner = row.winner ?? base.winner ?? '';
  base.finalScore = row.final_score ?? base.finalScore ?? '';
  if (!base.date && row.game_date) {
    base.date = new Date(row.game_date).toISOString();
  }
  return base;
}

export async function listPredictions({includeDrafts = false} = {}) {
  await ensureSchema();
  const sql = getSql();
  const rows = includeDrafts
    ? await sql`
        SELECT slug, espn_id, game_date, date_only, status, archived, winner, final_score, payload
        FROM predictions
        ORDER BY game_date ASC, slug ASC
      `
    : await sql`
        SELECT slug, espn_id, game_date, date_only, status, archived, winner, final_score, payload
        FROM predictions
        WHERE status = 'published'
        ORDER BY game_date ASC, slug ASC
      `;
  return rows.map(rowToGame);
}

export async function getPredictionBySlug(slug, {includeDrafts = false} = {}) {
  await ensureSchema();
  const sql = getSql();
  const rows = includeDrafts
    ? await sql`
        SELECT slug, espn_id, game_date, date_only, status, archived, winner, final_score, payload
        FROM predictions
        WHERE slug = ${slug}
        LIMIT 1
      `
    : await sql`
        SELECT slug, espn_id, game_date, date_only, status, archived, winner, final_score, payload
        FROM predictions
        WHERE slug = ${slug} AND status = 'published'
        LIMIT 1
      `;
  return rows.length ? rowToGame(rows[0]) : null;
}

export async function upsertPrediction(game, originalSlug = null) {
  await ensureSchema();
  const sql = getSql();
  const nowIso = new Date().toISOString();
  const status = game.status === 'draft' ? 'draft' : 'published';
  const normalized = {
    ...game,
    status,
    publishedAt: game.publishedAt || nowIso,
    updatedAt: game.updatedAt || nowIso
  };

  if (originalSlug && originalSlug !== normalized.slug) {
    await sql`DELETE FROM predictions WHERE slug = ${originalSlug}`;
  }

  await sql`
    INSERT INTO predictions (
      slug, espn_id, game_date, date_only, league,
      away, away_abbr, home, home_abbr,
      pick, level, status, archived, winner, final_score, summary,
      payload, published_at, updated_at
    ) VALUES (
      ${normalized.slug},
      ${normalized.espnId || ''},
      ${normalized.date},
      ${Boolean(normalized.dateOnly)},
      ${normalized.league || 'NBA'},
      ${normalized.away},
      ${normalized.awayAbbr || ''},
      ${normalized.home},
      ${normalized.homeAbbr || ''},
      ${normalized.pick},
      ${normalized.level},
      ${status},
      ${Boolean(normalized.archived)},
      ${normalized.winner || ''},
      ${normalized.finalScore || ''},
      ${normalized.summary || ''},
      ${JSON.stringify(normalized)}::jsonb,
      ${normalized.publishedAt},
      ${normalized.updatedAt}
    )
    ON CONFLICT (slug) DO UPDATE SET
      espn_id = EXCLUDED.espn_id,
      game_date = EXCLUDED.game_date,
      date_only = EXCLUDED.date_only,
      league = EXCLUDED.league,
      away = EXCLUDED.away,
      away_abbr = EXCLUDED.away_abbr,
      home = EXCLUDED.home,
      home_abbr = EXCLUDED.home_abbr,
      pick = EXCLUDED.pick,
      level = EXCLUDED.level,
      status = EXCLUDED.status,
      archived = EXCLUDED.archived,
      winner = EXCLUDED.winner,
      final_score = EXCLUDED.final_score,
      summary = EXCLUDED.summary,
      payload = EXCLUDED.payload,
      updated_at = EXCLUDED.updated_at
  `;

  return listPredictions({includeDrafts: true});
}

export async function deletePrediction(slug) {
  await ensureSchema();
  const sql = getSql();
  await sql`DELETE FROM predictions WHERE slug = ${slug}`;
  await sql`DELETE FROM prediction_votes WHERE slug = ${slug}`;
  return listPredictions({includeDrafts: true});
}

export async function getVotesForSlug(slug) {
  await ensureSchema();
  const sql = getSql();
  const rows = await sql`
    SELECT away_votes, home_votes
    FROM prediction_votes
    WHERE slug = ${slug}
    LIMIT 1
  `;
  const awayVotes = Number(rows[0]?.away_votes || 0);
  const homeVotes = Number(rows[0]?.home_votes || 0);
  return {slug, awayVotes, homeVotes, total: awayVotes + homeVotes};
}

export async function castVoteForSlug(slug, side) {
  if (side !== 'away' && side !== 'home') {
    throw new Error('Vote side must be "away" or "home".');
  }
  await ensureSchema();
  const sql = getSql();
  const addAway = side === 'away' ? 1 : 0;
  const addHome = side === 'home' ? 1 : 0;
  const rows = await sql`
    INSERT INTO prediction_votes (slug, away_votes, home_votes, updated_at)
    VALUES (${slug}, ${addAway}, ${addHome}, NOW())
    ON CONFLICT (slug) DO UPDATE SET
      away_votes = prediction_votes.away_votes + ${addAway},
      home_votes = prediction_votes.home_votes + ${addHome},
      updated_at = NOW()
    RETURNING away_votes, home_votes
  `;
  const awayVotes = Number(rows[0]?.away_votes || 0);
  const homeVotes = Number(rows[0]?.home_votes || 0);
  return {slug, awayVotes, homeVotes, total: awayVotes + homeVotes};
}
