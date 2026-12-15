// Loads a SuiteScript AMD module in Node by shimming define().
const fs = require('fs');
const path = require('path');
const BASE = path.join(__dirname, '..', 'src', 'FileCabinet', 'SuiteScripts', 'plative_location_gl');

function loadAmd(relPath, deps = {}) {
  const file = path.join(BASE, relPath);
  const src = fs.readFileSync(file, 'utf8');
  let exported;
  const define = (names, factory) => {
    const args = names.map((n) => (n.startsWith('.') ? loadAmd(path.join(path.dirname(relPath), n) + '.js', deps) : deps[n]));
    exported = factory(...args);
  };
  new Function('define', src)(define);
  return exported;
}
module.exports = { loadAmd };
