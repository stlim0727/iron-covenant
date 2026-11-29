import { execFileSync } from 'node:child_process';
import { writeFileSync } from 'node:fs';

const git = (...args) => execFileSync('git', args, { encoding: 'utf8' }).trim();
const commit = git('rev-parse', '--short', 'HEAD');
const message = git('log', '-1', '--pretty=%s');
const committedAt = git('log', '-1', '--date=iso-strict', '--pretty=%ad');
writeFileSync('src/build-info.js', `export const BUILD = Object.freeze({\n  commit: '${commit}',\n  message: ${JSON.stringify(message)},\n  committedAt: '${committedAt}',\n});\n`);
console.log(`${commit} ${message}`);
