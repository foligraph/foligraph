/**
 * A small YAML reader for the files the repository's checks read: GitHub workflows and pnpm-lock.yaml.
 * It reads block mappings and sequences, one-line flow collections ({ a: b }, [a, b]), quoted and plain
 * scalars, comments and block scalars (| and >). Anchors, tags, multi-line flow collections and
 * multi-line plain scalars are not YAML these files use, and are refused.
 */

/** Parses a YAML document into plain objects, arrays and scalars. */
export function parseYaml(text) {
  const lines = [];
  text.split(/\r?\n/).forEach((raw, i) => {
    if (/^\s*(#.*)?$/.test(raw) || raw === '---') {
      lines.push({ n: i + 1, raw, blank: true });
      return;
    }
    if (/^\t/.test(raw)) throw new Error(`line ${i + 1}: tabs are not YAML indentation`);
    const indent = raw.match(/^ */)[0].length;
    lines.push({ n: i + 1, raw, indent, text: stripComment(raw.slice(indent)) });
  });
  const state = { lines, i: 0 };
  skipBlank(state);
  if (state.i >= lines.length) return null;
  const value = parseNode(state, lines[state.i].indent);
  skipBlank(state);
  if (state.i < lines.length) throw new Error(`line ${lines[state.i].n}: unexpected indentation`);
  return value;
}

function skipBlank(state) {
  while (state.i < state.lines.length && state.lines[state.i].blank) state.i++;
}

function stripComment(s) {
  let quote = null;
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (quote) {
      if (c === quote) quote = quote === "'" && s[i + 1] === "'" ? (i++, quote) : null;
      else if (c === '\\' && quote === '"') i++;
    } else if ((c === '"' || c === "'") && (i === 0 || /[\s:[{,-]/.test(s[i - 1]))) quote = c;
    else if (c === '#' && (i === 0 || /\s/.test(s[i - 1]))) return s.slice(0, i).trimEnd();
  }
  return s.trimEnd();
}

function parseNode(state, indent) {
  const line = state.lines[state.i];
  return line.text.startsWith('- ') || line.text === '-' ? parseSequence(state, indent) : parseMapping(state, indent);
}

function parseSequence(state, indent) {
  const out = [];
  for (;;) {
    skipBlank(state);
    const line = state.lines[state.i];
    if (!line || line.indent !== indent || !(line.text.startsWith('- ') || line.text === '-')) break;
    const rest = line.text === '-' ? '' : line.text.slice(2).replace(/^ +/, '');
    const inner = indent + (line.text.length - rest.length);
    if (rest === '') {
      state.i++;
      skipBlank(state);
      const next = state.lines[state.i];
      out.push(next && next.indent > indent ? parseNode(state, next.indent) : null);
    } else if (rest.startsWith('- ') || (isKey(rest) && !/^["'[{]/.test(rest))) {
      // "- key: value" opens a mapping whose further keys sit at the item's column
      line.indent = inner;
      line.text = rest;
      out.push(parseNode(state, inner));
    } else {
      state.i++;
      out.push(parseValue(state, rest, indent, line.n));
    }
  }
  return out;
}

const KEY = /^("(?:[^"\\]|\\.)*"|'(?:[^']|'')*'|[^\s"'#[\]{},][^:#]*?|[^\s"'#[\]{},]):(?: +|$)/;

function isKey(text) {
  return KEY.test(text);
}

function parseMapping(state, indent) {
  const out = {};
  for (;;) {
    skipBlank(state);
    const line = state.lines[state.i];
    if (!line || line.indent < indent) break;
    if (line.indent > indent) throw new Error(`line ${line.n}: unexpected indentation`);
    if (line.text.startsWith('- ')) break;
    const m = line.text.match(KEY);
    if (!m) throw new Error(`line ${line.n}: expected "key: value", got "${line.text}"`);
    const key = String(scalar(m[1]));
    const rest = line.text.slice(m[0].length);
    state.i++;
    if (rest === '') {
      skipBlank(state);
      const next = state.lines[state.i];
      if (next && (next.indent > indent || (next.indent === indent && next.text.startsWith('- ')))) out[key] = parseNode(state, next.indent);
      else out[key] = null;
    } else out[key] = parseValue(state, rest, indent, line.n);
  }
  return out;
}

function parseValue(state, rest, indent, n) {
  if (/^[|>][+-]?$/.test(rest)) return blockScalar(state, rest, indent);
  if (rest.startsWith('{') || rest.startsWith('[')) {
    const reader = { s: rest, i: 0, n };
    const value = flow(reader);
    if (reader.s.slice(reader.i).trim()) throw new Error(`line ${n}: text after a flow collection`);
    return value;
  }
  if (/^[&*!]/.test(rest)) throw new Error(`line ${n}: anchors, aliases and tags are not read`);
  return scalar(rest);
}

function blockScalar(state, header, indent) {
  const body = [];
  let block = -1;
  while (state.i < state.lines.length) {
    const line = state.lines[state.i];
    const own = line.raw.match(/^ */)[0].length;
    if (line.raw.trim() !== '' && own <= indent) break;
    if (line.raw.trim() !== '' && block < 0) block = own;
    body.push(line.raw.trim() === '' ? '' : line.raw.slice(block));
    state.i++;
  }
  while (body.length && body[body.length - 1] === '') body.pop();
  const text = header[0] === '|' ? body.join('\n') : body.join('\n').replace(/([^\n])\n(?=[^\n])/g, '$1 ');
  return header.endsWith('-') ? text : `${text}\n`;
}

function flow(r) {
  ws(r);
  const c = r.s[r.i];
  if (c === '{' || c === '[') {
    const close = c === '{' ? '}' : ']';
    const out = c === '{' ? {} : [];
    r.i++;
    for (;;) {
      ws(r);
      if (r.s[r.i] === close) {
        r.i++;
        return out;
      }
      if (c === '{') {
        const key = String(flowScalar(r, true));
        ws(r);
        if (r.s[r.i] !== ':') throw new Error(`line ${r.n}: expected ":" in a flow mapping`);
        r.i++;
        out[key] = flow(r);
      } else out.push(flow(r));
      ws(r);
      if (r.s[r.i] === ',') r.i++;
      else if (r.s[r.i] !== close) throw new Error(`line ${r.n}: expected "," or "${close}"`);
    }
  }
  return flowScalar(r, false);
}

function ws(r) {
  while (r.s[r.i] === ' ') r.i++;
}

function flowScalar(r, isKey) {
  ws(r);
  const q = r.s[r.i];
  if (q === '"' || q === "'") {
    const m = r.s.slice(r.i).match(q === '"' ? /^"(?:[^"\\]|\\.)*"/ : /^'(?:[^']|'')*'/);
    if (!m) throw new Error(`line ${r.n}: unterminated string`);
    r.i += m[0].length;
    return scalar(m[0]);
  }
  const m = r.s.slice(r.i).match(isKey ? /^[^:,{}[\]]+/ : /^(?:[^,{}[\]:]|:(?! ))+/);
  if (!m) throw new Error(`line ${r.n}: expected a value`);
  r.i += m[0].length;
  return scalar(m[0].trim());
}

function scalar(s) {
  if (s.startsWith('"')) return JSON.parse(s);
  if (s.startsWith("'")) return s.slice(1, -1).replace(/''/g, "'");
  if (s === 'true') return true;
  if (s === 'false') return false;
  if (s === 'null' || s === '~') return null;
  if (/^-?(0|[1-9]\d*)(\.\d+)?$/.test(s)) return Number(s);
  return s;
}
