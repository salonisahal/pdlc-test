// Checks every component in sbom.cdx.json against the licence allow-list. Exit code 1 on anything else.
// Regenerate the SBOM first: npm sbom --sbom-format cyclonedx --omit=dev > sbom.cdx.json
import { readFileSync } from 'node:fs';

const ALLOWED = new Set(['MIT', 'ISC', 'BSD-2-Clause', 'BSD-3-Clause', 'Apache-2.0', '0BSD', 'BlueOak-1.0.0']);
const sbom = JSON.parse(readFileSync(new URL('../sbom.cdx.json', import.meta.url), 'utf8'));
const rows = (sbom.components || []).map((c) => ({
  component: `${c.name}@${c.version}`,
  licence: (c.licenses || []).map((l) => l.license?.id || l.license?.name || l.expression).join(' OR ') || 'UNKNOWN',
}));
const rejected = rows.filter((r) => !r.licence.split(' OR ').some((l) => ALLOWED.has(l)));
for (const r of rows) console.log(`${rejected.includes(r) ? 'REJECT' : 'ok    '} ${r.component} ${r.licence}`);
console.log(`${rows.length} components, ${rejected.length} not on the allow-list`);
process.exit(rejected.length ? 1 : 0);
