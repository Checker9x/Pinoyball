import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {Resvg} from '@resvg/resvg-js';
import {games as staticGames} from '../src/data.mjs';
import {hasDatabaseUrl, getPredictionBySlug} from '../src/db.mjs';
import {teamBySlug, findTeamByAny} from '../src/teams.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const FONT_FILES = [
  path.resolve(__dirname, '../src/fonts/BarlowCondensed-Bold.ttf'),
  path.resolve(__dirname, '../src/fonts/Barlow-SemiBold.ttf')
];

function escSvg(str) {
  return String(str || '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&apos;');
}

async function fetchImageDataUri(url) {
  if (!url) return '';
  try {
    const res = await fetch(url, {signal: AbortSignal.timeout(3000)});
    if (!res.ok) return '';
    const ct = res.headers.get('content-type') || 'image/png';
    const buf = Buffer.from(await res.arrayBuffer());
    return `data:${ct};base64,${buf.toString('base64')}`;
  } catch {
    return '';
  }
}

function renderSvgToPng(svg) {
  const resvg = new Resvg(svg, {
    fitTo: {mode: 'width', value: 1200},
    font: {
      fontFiles: FONT_FILES,
      loadSystemFonts: false
    }
  });
  return resvg.render().asPng();
}

function buildMatchupOgSvg(game, awayUri, homeUri) {
  const phtDate = new Intl.DateTimeFormat('en-PH', {
    timeZone: 'Asia/Manila',
    month: 'short',
    day: 'numeric',
    year: 'numeric'
  }).format(new Date(game.date));
  const phtTime = game.dateOnly
    ? `${phtDate} · PHT`
    : `${phtDate} · ${new Intl.DateTimeFormat('en-PH', {timeZone: 'Asia/Manila', hour: 'numeric', minute: '2-digit'}).format(new Date(game.date))} PHT`;

  const pickLabel = game.level === 'No pick' ? 'DECISION: NO PICK' : `OUR PICK: ${game.pick.toUpperCase()}`;
  const awayShort = game.away.length > 20 ? game.awayAbbr : game.away;
  const homeShort = game.home.length > 20 ? game.homeAbbr : game.home;

  return `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630" viewBox="0 0 1200 630">
    <defs>
      <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0%" stop-color="#0b1b2d"/>
        <stop offset="55%" stop-color="#133459"/>
        <stop offset="100%" stop-color="#155799"/>
      </linearGradient>
    </defs>
    <rect width="1200" height="630" fill="url(#bg)"/>
    <rect x="0" y="0" width="1200" height="10" fill="#e6a52e"/>
    <rect x="48" y="42" width="1104" height="546" rx="18" fill="rgba(255,255,255,0.06)" stroke="rgba(255,255,255,0.16)" stroke-width="2"/>

    <text x="88" y="102" fill="#e6a52e" font-family="Barlow Condensed" font-weight="700" font-size="30" letter-spacing="3">PINOY BALL · INDEPENDENT NBA MATCH PREDICTION</text>
    <text x="1112" y="102" text-anchor="end" fill="#cbd5e1" font-family="Barlow" font-weight="600" font-size="24">${escSvg(phtTime)}</text>
    <line x1="88" y1="124" x2="1112" y2="124" stroke="rgba(255,255,255,0.16)" stroke-width="2"/>

    <rect x="88" y="156" width="430" height="240" rx="14" fill="rgba(15,35,56,0.72)" stroke="rgba(255,255,255,0.14)" stroke-width="2"/>
    ${awayUri ? `<image href="${awayUri}" x="233" y="176" width="140" height="140"/>` : `<text x="303" y="265" text-anchor="middle" fill="#fff" font-family="Barlow Condensed" font-weight="700" font-size="64">${escSvg(game.awayAbbr)}</text>`}
    <text x="303" y="348" text-anchor="middle" fill="#ffffff" font-family="Barlow Condensed" font-weight="700" font-size="34">${escSvg(awayShort.toUpperCase())}</text>
    <text x="303" y="380" text-anchor="middle" fill="#93c5fd" font-family="Barlow" font-weight="600" font-size="20">AWAY${game.awayRecord ? ` · ${escSvg(game.awayRecord)}` : ''}</text>

    <circle cx="600" cy="276" r="44" fill="#e6a52e"/>
    <text x="600" y="291" text-anchor="middle" fill="#0b1b2d" font-family="Barlow Condensed" font-weight="700" font-size="42">VS</text>

    <rect x="682" y="156" width="430" height="240" rx="14" fill="rgba(15,35,56,0.72)" stroke="rgba(255,255,255,0.14)" stroke-width="2"/>
    ${homeUri ? `<image href="${homeUri}" x="827" y="176" width="140" height="140"/>` : `<text x="897" y="265" text-anchor="middle" fill="#fff" font-family="Barlow Condensed" font-weight="700" font-size="64">${escSvg(game.homeAbbr)}</text>`}
    <text x="897" y="348" text-anchor="middle" fill="#ffffff" font-family="Barlow Condensed" font-weight="700" font-size="34">${escSvg(homeShort.toUpperCase())}</text>
    <text x="897" y="380" text-anchor="middle" fill="#93c5fd" font-family="Barlow" font-weight="600" font-size="20">HOME${game.homeRecord ? ` · ${escSvg(game.homeRecord)}` : ''}</text>

    <rect x="88" y="424" width="1024" height="92" rx="12" fill="#ffffff"/>
    <text x="118" y="458" fill="#145a9f" font-family="Barlow" font-weight="600" font-size="20" letter-spacing="1">${escSvg((game.level || 'LEAN').toUpperCase())} · ${escSvg(game.league || 'NBA')}</text>
    <text x="118" y="498" fill="#0f2338" font-family="Barlow Condensed" font-weight="700" font-size="40">${escSvg(pickLabel)}</text>
    <text x="1084" y="482" text-anchor="end" fill="#475569" font-family="Barlow" font-weight="600" font-size="22">www.pinoyball.com</text>

    <text x="88" y="560" fill="#cbd5e1" font-family="Barlow" font-weight="600" font-size="20">${escSvg((game.venue || 'Philippine Standard Time · Independent Basketball Analysis').slice(0, 82))}</text>
  </svg>`;
}

function buildTeamOgSvg(team, logoUri) {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630" viewBox="0 0 1200 630">
    <defs>
      <linearGradient id="tbg" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0%" stop-color="#0b1b2d"/>
        <stop offset="100%" stop-color="${escSvg(team.color || '#145a9f')}"/>
      </linearGradient>
    </defs>
    <rect width="1200" height="630" fill="url(#tbg)"/>
    <rect x="0" y="0" width="1200" height="10" fill="#e6a52e"/>
    <rect x="54" y="54" width="1092" height="522" rx="18" fill="rgba(11,27,45,0.72)" stroke="rgba(255,255,255,0.18)" stroke-width="2"/>
    ${logoUri ? `<image href="${logoUri}" x="106" y="165" width="240" height="240"/>` : ''}
    <text x="396" y="196" fill="#e6a52e" font-family="Barlow Condensed" font-weight="700" font-size="30" letter-spacing="3">PINOY BALL · ${escSvg(team.conference.toUpperCase())} CONFERENCE</text>
    <text x="396" y="286" fill="#ffffff" font-family="Barlow Condensed" font-weight="700" font-size="68">${escSvg(team.name.toUpperCase())}</text>
    <text x="396" y="346" fill="#dbeafe" font-family="Barlow" font-weight="600" font-size="30">2026–27 NBA Predictions &amp; PHT Schedule Hub</text>
    <text x="396" y="420" fill="#93c5fd" font-family="Barlow" font-weight="600" font-size="24">${escSvg(team.division)} Division · Philippine Standard Time (UTC+8)</text>
    <text x="396" y="520" fill="#cbd5e1" font-family="Barlow" font-weight="600" font-size="24">www.pinoyball.com/teams/${escSvg(team.slug)}/</text>
  </svg>`;
}

function buildBrandOgSvg() {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630" viewBox="0 0 1200 630">
    <linearGradient id="bbg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="#0b1b2d"/>
      <stop offset="100%" stop-color="#145a9f"/>
    </linearGradient>
    <rect width="1200" height="630" fill="url(#bbg)"/>
    <rect x="0" y="0" width="1200" height="10" fill="#e6a52e"/>
    <text x="90" y="230" fill="#e6a52e" font-family="Barlow Condensed" font-weight="700" font-size="34" letter-spacing="4">INDEPENDENT NBA MATCH PREDICTION</text>
    <text x="90" y="330" fill="#ffffff" font-family="Barlow Condensed" font-weight="700" font-size="96">PINOY BALL</text>
    <text x="90" y="405" fill="#dbeafe" font-family="Barlow" font-weight="600" font-size="34">2026–27 NBA Picks, Tactical Previews &amp; PHT Schedules</text>
    <text x="90" y="530" fill="#93c5fd" font-family="Barlow" font-weight="600" font-size="26">www.pinoyball.com · Made for the Philippine basketball fan</text>
  </svg>`;
}

export async function GET(request) {
  try {
    const url = new URL(request.url);
    const slug = (url.searchParams.get('slug') || '').trim();
    const teamSlug = (url.searchParams.get('team') || '').trim().toLowerCase();

    let svg = '';
    if (slug) {
      let game = null;
      if (hasDatabaseUrl()) {
        game = await getPredictionBySlug(slug);
      } else {
        game = staticGames.find(g => g.slug === slug) || null;
      }
      if (game) {
        const awayTeam = findTeamByAny(game.away) || findTeamByAny(game.awayAbbr);
        const homeTeam = findTeamByAny(game.home) || findTeamByAny(game.homeAbbr);
        const [awayUri, homeUri] = await Promise.all([
          fetchImageDataUri(game.awayLogo || awayTeam?.logo),
          fetchImageDataUri(game.homeLogo || homeTeam?.logo)
        ]);
        svg = buildMatchupOgSvg(game, awayUri, homeUri);
      }
    }

    if (!svg && teamSlug) {
      const team = teamBySlug.get(teamSlug);
      if (team) {
        const logoUri = await fetchImageDataUri(team.logo);
        svg = buildTeamOgSvg(team, logoUri);
      }
    }

    if (!svg) {
      svg = buildBrandOgSvg();
    }

    const png = renderSvgToPng(svg);
    return new Response(png, {
      status: 200,
      headers: {
        'Content-Type': 'image/png',
        'Cache-Control': 'public, max-age=300, s-maxage=3600, stale-while-revalidate=86400'
      }
    });
  } catch (err) {
    console.error('[api/og] Failed to generate OG card:', err);
    return new Response('OG image generation error', {
      status: 500,
      headers: {'Content-Type': 'text/plain; charset=utf-8'}
    });
  }
}
