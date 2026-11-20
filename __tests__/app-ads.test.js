/* app-ads.txt guard.
 *
 * AdMob verification crawls https://ucp.animezone.me/app-ads.txt (the
 * developer website for UCP University on Google Play). The IAB Tech Lab
 * spec is strict: one record per line, comma-separated, no extra spaces,
 * no comments, no BOM. A malformed file fails verification silently, so
 * this test keeps the publisher line byte-exact.
 */

import fs from 'node:fs';
import path from 'node:path';

const FILE = path.join(process.cwd(), 'public', 'app-ads.txt');
const EXPECTED = 'google.com, pub-6696399034620004, DIRECT, f08c47fec0942fa0';

test('app-ads.txt exists in public/ so it is served from the site root', () => {
  expect(fs.existsSync(FILE)).toBe(true);
});

test('app-ads.txt contains exactly the AdMob record for this app', () => {
  const raw = fs.readFileSync(FILE, 'utf8');

  // No BOM — some parsers reject it outright.
  expect(raw.charCodeAt(0)).not.toBe(0xfeff);

  const lines = raw
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 0);

  expect(lines).toEqual([EXPECTED]);

  // Every record needs 4 fields: exchange, publisher id, relationship, tag.
  for (const line of lines) {
    const fields = line.split(',').map((f) => f.trim());
    expect(fields).toHaveLength(4);
    expect(fields[0]).toMatch(/^[a-z0-9.-]+$/i);
    expect(fields[1]).toMatch(/^pub-\d+$/);
    expect(fields[2]).toMatch(/^(DIRECT|RESELLER)$/);
    expect(fields[3]).toMatch(/^[a-z0-9]+$/i);
  }
});

test('robots.txt does not block the app-ads.txt crawler', () => {
  const robots = fs.readFileSync(path.join(process.cwd(), 'public', 'robots.txt'), 'utf8');
  expect(robots).not.toMatch(/Disallow:\s*\/app-ads\.txt/i);
});
