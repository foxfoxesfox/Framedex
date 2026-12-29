// Reads a Lua table literal, such as the data modules on the Warframe wiki, into plain JS objects and arrays.
// Only literals: strings, numbers, booleans, nil and nested tables. Code is not run.
// parseLuaTable(source, startIndex) reads the table whose "{" is at or after startIndex.
export function parseLuaTable(src, start = 0) {
  let i = src.indexOf('{', start);
  if (i < 0) throw new Error('no table found');

  const skip = () => {
    for (;;) {
      while (i < src.length && /\s/.test(src[i])) i++;
      if (src.startsWith('--[[', i)) { const e = src.indexOf(']]', i); i = e < 0 ? src.length : e + 2; continue; }
      if (src.startsWith('--', i)) { const e = src.indexOf('\n', i); i = e < 0 ? src.length : e + 1; continue; }
      return;
    }
  };
  const fail = what => { throw new Error(`${what} at ${i}: ${JSON.stringify(src.slice(i, i + 40))}`); };

  function string() {
    const q = src[i++];
    let out = '';
    while (i < src.length && src[i] !== q) {
      if (src[i] === '\\') {
        const c = src[++i];
        out += c === 'n' ? '\n' : c === 'r' ? '\r' : c === 't' ? '\t' : c;
        i++;
      } else out += src[i++];
    }
    i++;
    return out;
  }
  function longString() {
    const m = src.slice(i).match(/^\[(=*)\[/);
    const close = `]${m[1]}]`;
    const end = src.indexOf(close, i + m[0].length);
    const s = src.slice(i + m[0].length, end);
    i = end + close.length;
    return s.replace(/^\n/, '');
  }
  function value() {
    skip();
    const c = src[i];
    if (c === '{') return table();
    if (c === '"' || c === "'") return string();
    if (c === '[' && /^\[=*\[/.test(src.slice(i, i + 10))) return longString();
    const num = src.slice(i).match(/^-?(?:0x[0-9a-f]+|\d*\.?\d+(?:e[+-]?\d+)?)/i);
    if (num) {
      i += num[0].length;
      // simple arithmetic between numbers, e.g. "1000 * 80", read left to right
      let n = Number(num[0]);
      for (;;) {
        const m = src.slice(i).match(/^\s*([*/+-])\s*(\d*\.?\d+(?:e[+-]?\d+)?)/i);
        if (!m) break;
        const b = Number(m[2]);
        n = m[1] === '*' ? n * b : m[1] === '/' ? n / b : m[1] === '+' ? n + b : n - b;
        i += m[0].length;
      }
      return n;
    }
    const word = src.slice(i).match(/^[A-Za-z_][\w.]*/);
    if (word) {
      i += word[0].length;
      if (word[0] === 'true') return true;
      if (word[0] === 'false') return false;
      if (word[0] === 'nil') return null;
      // a reference to another variable or a function call: keep its name, it isn't data
      skip();
      if (src[i] === '(') { let d = 0; do { if (src[i] === '(') d++; else if (src[i] === ')') d--; i++; } while (d && i < src.length); }
      return { ref: word[0] };
    }
    fail('unexpected value');
  }
  function table() {
    i++; // {
    const arr = [], obj = {};
    let keyed = false;
    for (;;) {
      skip();
      if (src[i] === '}') { i++; break; }
      let key;
      if (src[i] === '[' && !/^\[=*\[/.test(src.slice(i, i + 10))) {
        i++;
        key = value();
        skip();
        if (src[i] !== ']') fail('expected ]');
        i++; skip();
        if (src[i] !== '=') fail('expected =');
        i++;
      } else {
        const m = src.slice(i).match(/^([A-Za-z_]\w*)\s*=(?!=)/);
        if (m) { key = m[1]; i += m[0].length; }
      }
      const v = value();
      if (key !== undefined) { obj[key] = v; keyed = true; } else arr.push(v);
      skip();
      if (src[i] === ',' || src[i] === ';') i++;
    }
    if (!keyed) return arr;
    arr.forEach((v, k) => { obj[k + 1] = v; });
    return obj;
  }
  return table();
}
