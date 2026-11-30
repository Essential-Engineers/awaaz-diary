// Runs the same self-test cases as the in-app panel: `npm test`
import { runSelfTests } from '../public/js/selftest.js';

const results = runSelfTests();
for (const r of results) {
  console.log(`${r.pass ? 'PASS' : 'FAIL'}  [${r.group}] ${r.label}${r.pass ? '' : `\n      ${r.detail}`}`);
}
const failed = results.filter((r) => !r.pass).length;
console.log(`\n${results.length - failed}/${results.length} passed`);
process.exit(failed ? 1 : 0);
