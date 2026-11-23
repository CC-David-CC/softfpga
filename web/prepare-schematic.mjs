// Compile the upstream netlist schema at build time for browsers with strict CSP.
import { readFile, writeFile } from 'node:fs/promises';
import Ajv from 'ajv';
import standaloneCode from 'ajv/dist/standalone/index.js';
import JSON5 from 'json5';

const [input, output] = process.argv.slice(2);
const bundle = await readFile(input, 'utf8');
const pinnedSchema = bundle.match(/^const schema = Buffer\("([A-Za-z0-9+/=]+)","base64"\);$/m);
const setup = [
  "const Ajv = require('ajv');",
  'var ajv = new Ajv({allErrors: true, jsonPointers: true});',
  "require('ajv-errors')(ajv);",
].join('\n');
const validateCall = '    var valid = ajv.validate(json5.parse(schema), netlistData);';
if (!pinnedSchema || !bundle.includes(setup) || !bundle.includes(validateCall)) {
  throw Error('The netlistsvg browser release changed.');
}

const schema = JSON5.parse(Buffer.from(pinnedSchema[1], 'base64').toString('utf8'));
const ajv = new Ajv({allErrors: true, code: {source: true, lines: true}});
// The original schema uses this keyword only to customize error wording.
ajv.addKeyword('errorMessage');
const compiled = standaloneCode(ajv, ajv.compile(schema));
if (compiled.includes('require(')) throw Error('Unexpected runtime dependency in the netlist validator.');

const validation = `const validateNetlist = (() => {
  const module = {exports: {}};
${compiled}
  return module.exports;
})();`;
const browser = bundle.replace(setup, () => validation).replace(pinnedSchema[0], '')
  .replace(validateCall, '    var valid = validateNetlist(netlistData);')
  .replace('JSON.stringify(ajv.errors, null, 2)', 'JSON.stringify(validateNetlist.errors, null, 2)');
await writeFile(output, browser);
