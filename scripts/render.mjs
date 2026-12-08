import { readFile, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { assertPublicText } from './public-guard.mjs';
import { googleUrl, orgLogos, orgUrls, soloUrl } from './orgs.mjs';

const root = process.env.LINEUP_ROOT
	? resolve(process.env.LINEUP_ROOT)
	: resolve(dirname(fileURLToPath(import.meta.url)), '..');
const scheduleText = await readFile(resolve(root, 'data/schedule.json'), 'utf8');
assertPublicText(scheduleText, 'data/schedule.json');
const schedule = JSON.parse(scheduleText);
const rows = Array.isArray(schedule.rows) ? schedule.rows : [];

// The lineup is approved for discovery. The page sends index, follow.
const discoverable = true;
const siteUrl = 'https://atecon.dev/';
const cfpUrl = 'https://sessionize.com/agent-substrate-day-barcelona/';
// Sessionize publishes the day and the city. It does not publish hours or a venue.
const barcelona = {
	title: 'Agent Substrate Day Barcelona',
	start: '20270315',
	end: '20270316',
	zone: 'Europe/Madrid',
	location: 'Barcelona, Spain',
	details: 'Agent Substrate Day returns in Barcelona. https://atecon.dev/',
};

const aliases = {
	time: ['time', 'start', 'start time', 'slot', 'when', 'session time'],
	speaker: ['speaker', 'name', 'speaker name', 'presenter'],
	role: ['role', 'job title', 'position', 'speaker title'],
	org: ['organization', 'org', 'company', 'affiliation', 'employer'],
	talk: ['talk', 'talk title', 'session title', 'session', 'abstract title', 'title'],
	abstract: ['abstract', 'description', 'details', 'subtitle', 'summary'],
	link: ['link', 'url', 'recording', 'session link'],
	photo: ['photo', 'headshot', 'image', 'avatar', 'picture', 'photo url'],
};

function linkedOrg(value) {
	return String(value || '').split(',').map((part) => {
		const name = part.trim();
		const href = orgUrls[name];
		if (!href) return esc(name);
		return `<a href="${esc(href)}">${esc(name)}</a>`;
	}).join(', ');
}

function esc(value) {
	return String(value ?? '').replace(/[&<>"']/g, (ch) => ({
		'&': '&amp;',
		'<': '&lt;',
		'>': '&gt;',
		'"': '&quot;',
		"'": '&#39;',
	}[ch]));
}

function slidesUrl(value) {
	try {
		const url = new URL(String(value || '').trim());
		if (url.protocol !== 'https:' || url.hostname !== 'pages.solo.io') return '';
		return url.href;
	} catch {
		return '';
	}
}

function youtubeUrl(value) {
	try {
		const url = new URL(String(value || '').trim());
		if (url.protocol !== 'https:') return '';
		const host = url.hostname.toLowerCase();
		if (host === 'www.youtube.com' || host === 'youtube.com') {
			if (url.pathname !== '/watch' || !url.searchParams.get('v')) return '';
			return url.href;
		}
		if (host === 'youtu.be' && url.pathname.length > 1) return url.href;
		return '';
	} catch {
		return '';
	}
}

function safeUrl(value) {
	try {
		const url = new URL(String(value).trim());
		if (url.protocol === 'https:' || url.protocol === 'http:') return url.href;
	} catch {
		return '';
	}
	return '';
}

function take(row, names, used) {
	const keys = Object.keys(row);
	for (const name of names) {
		const key = keys.find((candidate) => candidate.trim().toLowerCase() === name && !used.has(candidate));
		if (!key) continue;
		const value = String(row[key] || '').trim();
		if (!value) continue;
		used.add(key);
		return value;
	}
	return '';
}

function portraitList(row, single, speaker) {
	const fromRow = Array.isArray(row.photos) ? row.photos : [];
	const items = fromRow.length
		? fromRow
		: (single ? [{ src: single, name: speaker || '' }] : []);
	return items.filter((item) => {
		const src = String(item?.src || '');
		return src.startsWith('assets/speakers/') && !src.includes('..');
	});
}

function publicFormat(what) {
	const key = String(what || '').trim().toLowerCase();
	if (/^lightning\b/.test(key)) return '5 min';
	if (/^short talk\b/.test(key)) return '10 min';
	if (/^standard talk\b/.test(key)) return '20 min';
	if (/^extended talk\b/.test(key)) return '30 min';
	if (/^wrap up\b/.test(key)) return 'Wrap up';
	return String(what || '').trim();
}

function initials(name) {
	return String(name || '').split(/\s+/).filter(Boolean).slice(0, 2).map((part) => part[0].toUpperCase()).join('');
}

function bioFor(abstract, name, names) {
	const lines = String(abstract || '').replace(/\r\n/g, '\n').split('\n').map((line) => line.trim()).filter(Boolean);
	const chunks = [];
	let on = false;
	for (const line of lines) {
		const owner = names.find((person) => line.toLowerCase().startsWith(person.toLowerCase()));
		if (owner) {
			const rest = line.slice(owner.length).trim();
			on = owner === name && !rest.startsWith(',');
			if (on) chunks.push(line);
			continue;
		}
		if (on) chunks.push(line);
	}
	return chunks.join('\n');
}

function panelistCards(row) {
	if (!/^panel$/i.test(String(row.what || '').trim())) return '';
	const names = String(row.speaker || '').split(',').map((part) => part.trim()).filter(Boolean);
	if (names.length < 2) return '';
	const orgs = String(row.org || '').split(',').map((part) => part.trim()).filter(Boolean);
	const photos = portraitList(row, '', row.speaker);
	return names.map((name, index) => {
		const org = orgs.length === names.length ? orgs[index] : (orgs.length === 1 ? orgs[0] : '');
		const photo = photos.find((item) => item.name === name) || null;
		const bio = bioFor(row.abstract, name, names);
		const face = photo
			? `<img class="portrait" src="${esc(photo.src)}" alt="${esc(name)}">`
			: `<span class="portrait placeholder" aria-hidden="true">${esc(initials(name))}</span>`;
		const logoSrc = orgLogos[org];
		const logo = logoSrc && logoSrc.startsWith('assets/orgs/') && !logoSrc.includes('..') && orgUrls[org]
			? `<a class="org-mark-link" href="${esc(orgUrls[org])}"><img class="org-mark" src="${esc(logoSrc)}" alt="${esc(org)}"></a>`
			: '';
		const company = logo || (org ? linkedOrg(org) : '');
		const mark = bio ? `<span class="panelist-more" aria-hidden="true"></span>` : '';
		const summary = `<span class="panelist-face">${face}${mark}</span><span class="panelist-id"><span class="panelist-name">${esc(name)}</span>${company}</span>`;
		if (!bio) return `<div class="panelist">${summary}</div>`;
		const body = bio.split(/\n\s*\n/).map((part) => `<p>${esc(part).replace(/\n/g, '<br>')}</p>`).join('');
		return `<details class="panelist"><summary>${summary}</summary>${body}</details>`;
	}).join('');
}

function abstractHtml(text) {
	const parts = String(text || '').replace(/\r\n/g, '\n').split(/\n\s*\n/).map((part) => part.trim()).filter(Boolean);
	if (!parts.length) return '';
	const body = parts.map((part) => `<p>${esc(part).replace(/\n/g, '<br>')}</p>`).join('');
	return `<details class="abstract"><summary>Abstract</summary>${body}</details>`;
}

function plain(value) {
	return String(value || '').replace(/\s+/g, ' ').trim();
}

function eventSchema() {
	return {
		'@context': 'https://schema.org',
		'@type': 'Event',
		'@id': `${siteUrl}#event`,
		name: 'Agent Substrate Day',
		description: 'The community gathering for engineers building infrastructure for AI agents on Kubernetes - brought to you by Google, Solo.io and the Agent Substrate Community.',
		url: siteUrl,
		image: `${siteUrl}assets/ate-logo-with-border.svg`,
		startDate: '2027-03-15',
		endDate: '2027-03-15',
		eventAttendanceMode: 'https://schema.org/OfflineEventAttendanceMode',
		eventStatus: 'https://schema.org/EventScheduled',
		inLanguage: 'en',
		location: {
			'@type': 'Place',
			name: 'Barcelona',
			address: {
				'@type': 'PostalAddress',
				addressLocality: 'Barcelona',
				addressCountry: 'ES',
			},
		},
		organizer: [
			{ '@type': 'Organization', name: 'Google', url: googleUrl },
			{ '@type': 'Organization', name: 'Solo.io', url: soloUrl },
			{ '@type': 'Organization', name: 'Agent Substrate', url: 'https://github.com/agent-substrate/substrate' },
		],
	};
}

function llmsText() {
	const lines = [
		'# Agent Substrate Day',
		'',
		`> The community gathering for engineers building infrastructure for AI agents on Kubernetes - brought to you by [Google](${googleUrl}), [Solo.io](${soloUrl}) and the Agent Substrate Community. Monday, March 15, 2027, in Barcelona.`,
		'',
	];
	lines.push(
		'Hosted by the maintainers and core contributors behind Agent Substrate. One track, in one room.',
		'',
		'## Event',
		'',
		'- [Agent Substrate Day](https://atecon.dev/): the event page',
		`- [Barcelona call for papers](${cfpUrl}): Agent Substrate Day Barcelona`,
		'- Date: Monday, March 15, 2027',
		'- Place: Barcelona. The venue is not published yet.',
		'',
		'## Salt Lake City recordings',
		'',
		'These sessions are from Monday, November 9, 2026, at Sky SLC.',
		'',
	);
	for (const [index, row] of rows.entries()) {
		const href = `https://atecon.dev/#s-${index + 1}`;
		const format = publicFormat(row.what || '');
		if (row.tbd === true) {
			lines.push(`- [${row.time} — TBD${format ? `, ${format}` : ''}](${href})`);
			continue;
		}
		const title = row.title || (row.speaker ? '' : row.what);
		const label = [row.time, row.speaker, title].filter(Boolean).join(' — ');
		const org = String(row.org || '').split(',').map((part) => {
			const name = part.trim();
			if (!name) return '';
			return orgUrls[name] ? `[${name}](${orgUrls[name]})` : name;
		}).filter(Boolean).join(', ');
		const portraits = (Array.isArray(row.photos) ? row.photos : []).map((photo) => `[${photo.name || 'Portrait'}](${siteUrl}${photo.src})`).join(', ');
		const slides = slidesUrl(row.slides);
		const youtube = youtubeUrl(row.youtube);
		const resources = [slides ? `Slides: ${slides}` : '', youtube ? `Watch: ${youtube}` : ''].filter(Boolean).join('. ');
		const detail = [org, plain(row.abstract), portraits ? `Portraits: ${portraits}` : '', resources].filter(Boolean).join('. ');
		lines.push(`- [${label}](${href})${detail ? `: ${detail}` : ''}`);
	}
	lines.push(
		'',
		'## Project',
		'',
		'- [Agent Substrate](https://github.com/agent-substrate/substrate): the open source project',
		'- [CNCF Slack #substrate-users](https://cloud-native.slack.com/archives/C0B6RCAJULW): the community channel',
		'- [ate-dev](https://groups.google.com/g/ate-dev): the mailing list',
		'',
	);
	return lines.join('\n');
}

function sessionHtml(row, index) {
	const id = `s-${index + 1}`;
	if (row.tbd === true) {
		const format = publicFormat(row.what || '');
		return `<article class="session tbd" id="${id}">
        <p class="when">${esc(row.time || '')}</p>
        <div class="session-copy">
          ${format ? `<p class="format">${esc(format)}</p>` : ''}
          <div class="session-head"><h3>TBD</h3></div>
        </div>
      </article>`;
	}
	const used = new Set();
	const time = take(row, aliases.time, used);
	const speaker = take(row, aliases.speaker, used);
	const role = take(row, aliases.role, used);
	const org = take(row, aliases.org, used);
	const talk = take(row, aliases.talk, used);
	const abstract = take(row, aliases.abstract, used);
	const link = safeUrl(take(row, aliases.link, used));
	const slides = slidesUrl(row.slides);
	const youtube = youtubeUrl(row.youtube);
	used.add('slides');
	used.add('youtube');
	const photo = safeUrl(take(row, aliases.photo, used));
	const what = take(row, ['what', 'format', 'kind'], used);
	const roleLine = [role ? esc(role) : '', org ? linkedOrg(org) : ''].filter(Boolean).join(', ');
	const hidden = new Set(['kind', 'sessionize', 'confirmed', 'duration', 'photos', 'tbd', 'what']);
	const extras = Object.entries(row).filter(([key, value]) => !used.has(key) && !hidden.has(key.trim().toLowerCase()) && (typeof value === 'string' || typeof value === 'number'));
	const marker = /^(break|lunch|transition)$/i.test(what) || (!speaker && !talk);
	const format = publicFormat(what);
	const heading = speaker || talk || what || 'Session';
	const cards = panelistCards(row);
	const photos = portraitList(row, photo, speaker);
	const photoHtml = !cards && photos.length
		? `<div class="portraits">${photos.map((item) => `<img class="portrait" src="${esc(item.src)}" alt="${esc(item.name)}">`).join('')}</div>`
		: '';
	const resourceLinks = [
		slides ? `<a href="${esc(slides)}">Slides</a>` : '',
		youtube ? `<a href="${esc(youtube)}">Watch</a>` : '',
	].filter(Boolean).join('');
	const extraHtml = extras.map(([key, value]) => {
		const href = safeUrl(value);
		const body = href ? `<a href="${esc(href)}">${esc(value)}</a>` : esc(value);
		return `<p class="extra"><span>${esc(key)}</span> ${body}</p>`;
	}).join('');
	return `<article class="session${marker ? ' marker' : ''}" id="${id}">
        ${time ? `<p class="when">${esc(time)}</p>` : '<p class="when"></p>'}
        <div class="session-copy">
          ${format && format !== heading ? `<p class="format">${esc(format)}</p>` : ''}
          ${cards ? `<div class="panelists">${cards}</div>` : `<div class="session-head">
            ${photoHtml}
            <h3>${esc(heading)}</h3>
          </div>`}
          ${cards || !roleLine ? '' : `<p class="role">${roleLine}</p>`}
          ${talk && talk !== heading ? (cards ? `<h3 class="talk">${esc(talk)}</h3>` : `<p class="talk">${esc(talk)}</p>`) : ''}
          ${cards ? '' : abstractHtml(abstract)}
          ${resourceLinks ? `<p class="session-resources">${resourceLinks}</p>` : ''}
          ${link ? `<p class="session-link"><a href="${esc(link)}">Session link</a></p>` : ''}
          ${extraHtml}
        </div>
      </article>`;
}

const sessions = rows.length
	? rows.map(sessionHtml).join('\n')
	: '<p class="empty">Sessions, abstracts, and links will be listed here.</p>';
const jsonLd = JSON.stringify(eventSchema()).replace(/</g, '\\u003c');
const robots = discoverable
	? '  <meta name="robots" content="index, follow">\n'
	: '  <meta name="robots" content="noindex, nofollow">\n';
const canonical = `  <link rel="canonical" href="${siteUrl}">\n`;

const html = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
${robots}${canonical}  <title>Agent Substrate Day</title>
  <meta name="description" content="The community gathering for engineers building infrastructure for AI agents on Kubernetes - brought to you by Google, Solo.io and the Agent Substrate Community.">
  <script type="application/ld+json">${jsonLd}</script>
  <link rel="icon" href="assets/ate-logo-with-border.svg" type="image/svg+xml">
  <link rel="preconnect" href="https://fonts.googleapis.com">
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
  <link href="https://fonts.googleapis.com/css2?family=Geist:wght@400;500;600;700;800&display=swap" rel="stylesheet">
  <link rel="stylesheet" href="styles.css?v=18">
  <script>
    window.HIVEMIND_ATTRIBUTION = {
      propertyKey: 'pk_5dc4bcfa84b8c0fb6e3875770fa7c385',
      apiBase: 'https://hivemind.solo.io',
      source: 'atecon'
    };
  </script>
  <script src="https://hivemind.solo.io/hivemind-attribution.js"></script>
</head>
<body>
  <header class="top">
    <p class="wordmark">Agent Substrate Day</p>
    <nav class="top-actions" aria-label="Links">
      <a class="icon-link" href="https://github.com/agent-substrate/substrate" aria-label="Agent Substrate on GitHub">
        <svg width="18" height="18" viewBox="0 0 16 16" aria-hidden="true"><path fill="currentColor" d="M8 0C3.58 0 0 3.58 0 8c0 3.54 2.29 6.53 5.47 7.59.4.07.55-.17.55-.38 0-.19-.01-.82-.01-1.49-2.01.37-2.53-.49-2.69-.94-.09-.23-.48-.94-.82-1.13-.28-.15-.68-.52-.01-.53.63-.01 1.08.58 1.23.82.72 1.21 1.87.87 2.33.66.07-.52.28-.87.51-1.07-1.78-.2-3.64-.89-3.64-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.02.08-2.12 0 0 .67-.21 2.2.82.64-.18 1.32-.27 2-.27.68 0 1.36.09 2 .27 1.53-1.04 2.2-.82 2.2-.82.44 1.1.16 1.92.08 2.12.51.56.82 1.27.82 2.15 0 3.07-1.87 3.75-3.65 3.95.29.25.54.73.54 1.48 0 1.07-.01 1.93-.01 2.2 0 .21.15.46.55.38A8.013 8.013 0 0 0 16 8c0-4.42-3.58-8-8-8z"/></svg>
      </a>
      <a class="icon-link" href="https://cloud-native.slack.com/archives/C0B6RCAJULW" aria-label="CNCF Slack, #substrate-users">
        <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M6 15a2 2 0 0 1-2 2 2 2 0 0 1-2-2 2 2 0 0 1 2-2h2v2zm1 0a2 2 0 0 1 2-2 2 2 0 0 1 2 2v5a2 2 0 0 1-2 2 2 2 0 0 1-2-2v-5zM9 6a2 2 0 0 1-2-2 2 2 0 0 1 2-2 2 2 0 0 1 2 2v2H9zm0 1a2 2 0 0 1 2 2 2 2 0 0 1-2 2H4a2 2 0 0 1-2-2 2 2 0 0 1 2-2h5zm9 2a2 2 0 0 1 2-2 2 2 0 0 1 2 2 2 2 0 0 1-2 2h-2V9zm-1 0a2 2 0 0 1-2 2 2 2 0 0 1-2-2V4a2 2 0 0 1 2-2 2 2 0 0 1 2 2v5zm-2 9a2 2 0 0 1 2 2 2 2 0 0 1-2 2 2 2 0 0 1-2-2v-2h2zm0-1a2 2 0 0 1-2-2 2 2 0 0 1 2-2h5a2 2 0 0 1 2 2 2 2 0 0 1-2 2h-5z"/></svg>
      </a>
      <a class="icon-link" href="https://groups.google.com/g/ate-dev" aria-label="ate-dev mailing list">
        <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="5" width="18" height="14" rx="2" fill="none" stroke="currentColor" stroke-width="1.8"/><path fill="none" stroke="currentColor" stroke-width="1.8" d="M4 7l8 6 8-6"/></svg>
      </a>
      <a class="register cfp" href="${cfpUrl}">Barcelona call for papers</a>
    </nav>
  </header>
  <main>
    <section class="hero">
      <div class="hero-copy">
        <h1>Agent Substrate Day</h1>
        <p class="lede">The community gathering for engineers building infrastructure for AI agents on Kubernetes - brought to you by <a href="${esc(googleUrl)}">Google</a>, <a href="${esc(soloUrl)}">Solo.io</a> and the Agent Substrate Community.</p>
        <p class="lede">Is Sandbox enough? Is a pod the right deployment format for AI agents? Join us at Agent Substrate Day to interact with project maintainers and early adopters of Agent Substrate.</p>
        <p class="lede">Hosted by the maintainers and core contributors behind Agent Substrate, this event is built by the community, for the community. Expect deep technical talks and direct access to Agent Substrate maintainers, contributors, and the broader community.</p>
        <p class="facts">Monday, March 15, 2027 <span>·</span> Barcelona</p>
        <p class="calendar"><span class="cal-label">Add to calendar</span> <a href="${esc(barcelonaGoogle())}">Google</a> <a href="${esc(barcelonaOutlook())}">Outlook</a> <a href="agent-substrate-day.ics">Apple</a></p>
        <p class="hero-actions">
          <a class="register large cfp" href="${cfpUrl}">Barcelona call for papers</a>
        </p>
      </div>
      <img class="yolo" src="assets/ate-logo-with-border.svg" alt="Yolo, the Agent Substrate octopus">
    </section>
    <section class="schedule" id="schedule">
      <h2>Salt Lake City recordings</h2>
      <p class="facts">Monday, November 9, 2026 <span>·</span> Sky SLC</p>
      ${sessions}
    </section>
    <section class="cream">
      <p>More agents. Less overhead.</p>
    </section>
  </main>
  <footer>
    <p>Agent Substrate Day is hosted with <a href="${esc(googleUrl)}">Google</a>, <a href="${esc(soloUrl)}">Solo.io</a>, and the Agent Substrate community.</p>
  </footer>
</body>
</html>
`;

const llms = llmsText();
assertPublicText(html, 'index.html');
assertPublicText(llms, 'llms.txt');
const robotsTxt = [
	'User-agent: *',
	'Allow: /',
	'',
	`Sitemap: ${siteUrl}sitemap.xml`,
	'',
].join('\n');
const sitemap = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
  <url><loc>${siteUrl}</loc></url>
  <url><loc>${siteUrl}llms.txt</loc></url>
</urlset>
`;
const ics = barcelonaCalendar();
assertPublicText(ics, 'agent-substrate-day.ics');
await writeFile(resolve(root, 'index.html'), html);
await writeFile(resolve(root, 'llms.txt'), llms);
await writeFile(resolve(root, 'robots.txt'), robotsTxt);
await writeFile(resolve(root, 'sitemap.xml'), sitemap);
await writeFile(resolve(root, 'agent-substrate-day.ics'), ics);
console.log(`Rendered index.html, llms.txt, robots.txt, sitemap.xml, and agent-substrate-day.ics with ${rows.length} sessions`);

function barcelonaGoogle() {
	const params = new URLSearchParams({
		action: 'TEMPLATE',
		text: barcelona.title,
		ctz: barcelona.zone,
		location: barcelona.location,
		details: barcelona.details,
	});
	return `https://calendar.google.com/calendar/render?${params}&dates=${barcelona.start}/${barcelona.end}`;
}

function barcelonaOutlook() {
	const url = new URL('https://outlook.office.com/calendar/0/deeplink/compose');
	url.searchParams.set('rru', 'addevent');
	url.searchParams.set('subject', barcelona.title);
	url.searchParams.set('startdt', '2027-03-15');
	url.searchParams.set('enddt', '2027-03-16');
	url.searchParams.set('allday', 'true');
	url.searchParams.set('location', barcelona.location);
	url.searchParams.set('body', barcelona.details);
	return url.href;
}

function barcelonaCalendar() {
	return [
		'BEGIN:VCALENDAR',
		'VERSION:2.0',
		'PRODID:-//atecon.dev//Agent Substrate Day//EN',
		'CALSCALE:GREGORIAN',
		'METHOD:PUBLISH',
		'BEGIN:VEVENT',
		'UID:agent-substrate-day-barcelona-2027@atecon.dev',
		'DTSTAMP:20261208T155400Z',
		'DTSTART;VALUE=DATE:20270315',
		'DTEND;VALUE=DATE:20270316',
		'SUMMARY:Agent Substrate Day Barcelona',
		'LOCATION:Barcelona\\, Spain',
		'DESCRIPTION:Agent Substrate Day returns in Barcelona. https://atecon.dev/',
		'URL:https://atecon.dev/',
		'END:VEVENT',
		'END:VCALENDAR',
		'',
	].join('\r\n');
}
