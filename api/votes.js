import {hasDatabaseUrl, getVotesForSlug, castVoteForSlug} from '../src/db.mjs';

const SLUG_RE = /^[a-z0-9][a-z0-9-]{1,120}$/;

function jsonRes(status, payload) {
  return new Response(JSON.stringify(payload), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store'
    }
  });
}

export async function GET(request) {
  try {
    const url = new URL(request.url);
    const slug = (url.searchParams.get('slug') || '').trim();
    if (!SLUG_RE.test(slug)) {
      return jsonRes(400, {ok: false, error: 'Invalid matchup slug.'});
    }
    if (!hasDatabaseUrl()) {
      return jsonRes(200, {ok: true, slug, awayVotes: 0, homeVotes: 0, total: 0});
    }
    const tally = await getVotesForSlug(slug);
    return jsonRes(200, {ok: true, ...tally});
  } catch (err) {
    console.error('[api/votes] GET error:', err);
    return jsonRes(500, {ok: false, error: 'Unable to load community votes.'});
  }
}

export async function POST(request) {
  try {
    const body = await request.json().catch(() => ({}));
    const slug = String(body.slug || '').trim();
    const side = String(body.side || '').trim();
    if (!SLUG_RE.test(slug)) {
      return jsonRes(400, {ok: false, error: 'Invalid matchup slug.'});
    }
    if (side !== 'away' && side !== 'home') {
      return jsonRes(400, {ok: false, error: 'Vote side must be "away" or "home".'});
    }
    if (!hasDatabaseUrl()) {
      const awayVotes = side === 'away' ? 1 : 0;
      const homeVotes = side === 'home' ? 1 : 0;
      return jsonRes(200, {ok: true, slug, awayVotes, homeVotes, total: 1});
    }
    const tally = await castVoteForSlug(slug, side);
    return jsonRes(200, {ok: true, ...tally});
  } catch (err) {
    console.error('[api/votes] POST error:', err);
    return jsonRes(500, {ok: false, error: 'Unable to record community vote.'});
  }
}
