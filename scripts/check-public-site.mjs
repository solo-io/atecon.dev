// Fail the Pages build when a published file contains a sheet id, credential,
// or any Sessionize URL other than the public Barcelona call for papers.

import { readdir, readFile } from 'node:fs/promises';
import { extname, join } from 'node:path';
import { publicTextProblem } from './public-guard.mjs';

const root = process.argv[2] || '_site';
const textExt = new Set(['.html', '.txt', '.xml', '.css', '.js', '.ics', '.json', '.svg', '.md', '']);

async function walk(dir) {
	for (const entry of await readdir(dir, { withFileTypes: true })) {
		const path = join(dir, entry.name);
		if (entry.isDirectory()) {
			await walk(path);
			continue;
		}
		if (!textExt.has(extname(entry.name).toLowerCase())) continue;
		const problem = publicTextProblem(await readFile(path, 'utf8'), path);
		if (problem) {
			console.error(problem);
			process.exit(1);
		}
	}
}

await walk(root);
