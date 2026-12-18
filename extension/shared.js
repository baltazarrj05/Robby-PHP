// Shared helpers used by the popup and the background worker.
// Turns a typed line like "PPT1088769 ByBox 1221673" into variables and picks the matching task.
const Robby = {
  // The only sites this extension will read, record, click or type on.
  ALLOWED: /^https:\/\/([a-z0-9-]+\.)*dynamics\.com(\/|$)/i,
  allowed(url) { return Robby.ALLOWED.test(String(url || '')); },

  regex(macro) {
    if (!macro || !macro.pattern) return null;
    try { return new RegExp(macro.pattern, 'i'); } catch (e) { return null; }
  },

  // -> { PPT: "PPT1088769", TRACKING: "ByBox 1221673" }
  parseLine(line, macro) {
    line = String(line || '').trim();
    const names = macro.variables && macro.variables.length ? macro.variables : ['PPT'];
    const re = Robby.regex(macro);
    const m = re && line.match(re);
    if (m && m.groups) {
      const out = {};
      names.forEach((n) => (out[n] = (m.groups[n] || '').trim()));
      return out;
    }
    // no pattern: split on tab/comma if present, otherwise spaces; the last variable takes the rest
    const sep = /[\t,]/.test(line);
    const tokens = sep ? line.split(/[\t,]/).map((s) => s.trim()) : line.split(/\s+/);
    const out = {};
    names.forEach((n, i) => {
      // a one-value task (e.g. just PPT) only takes the first word, never the whole line
      const last = i === names.length - 1 && names.length > 1;
      out[n] = last ? tokens.slice(i).join(sep ? ', ' : ' ') : tokens[i] || '';
    });
    return out;
  },

  // Is this line written for this task? -> null when fine, otherwise a warning text
  warnFor(line, macro, macros) {
    if (!macro || !macro.pattern || Robby.matches(line, macro)) return null;
    const other = Robby.autoPick(line, macros);
    const expects = macro.example ? ` (it expects e.g. "${macro.example}")` : '';
    if (other && other.id !== macro.id) return `This looks like "${other.name}", not "${macro.name}"${expects}.`;
    return null; // plain values (e.g. just "PPT1101231") are fine when you picked the task yourself
  },

  matches(line, macro) {
    const re = Robby.regex(macro);
    return !!(re && re.test(String(line || '').trim()));
  },

  // pick the first task (by its order number) whose input pattern matches this line
  autoPick(line, macros) {
    return (
      Object.values(macros)
        .filter((m) => m.pattern)
        .sort((a, b) => (a.order ?? 99) - (b.order ?? 99) || a.name.localeCompare(b.name))
        .find((m) => Robby.matches(line, m)) || null
    );
  },

  // first open tab whose address is on this host (works with ports too)
  async findTab(host) {
    if (!host) return null;
    const tabs = await chrome.tabs.query({});
    return tabs.find((t) => { try { return Robby.allowed(t.url) && new URL(t.url).host === host; } catch (e) { return false; } }) || null;
  },

  // "SO", "TO" or "PO" from a task's name ("SO – DHL Next Day…"), for the coloured tag in the UI
  kind(macro) {
    const m = /^(SO|TO|PO)\b/i.exec(String((macro && macro.name) || '').trim());
    return m ? m[1].toUpperCase() : 'X';
  },
  // the name without the "SO – " prefix
  shortName(macro) {
    return String((macro && macro.name) || '').replace(/^(SO|TO|PO)\s*[–-]\s*/i, '');
  },

  host(macro) {
    const nav = (macro.steps || []).find((s) => s.type === 'navigate' && !s.disabled);
    if (!nav) return '';
    try { return new URL(nav.url.replace(/\{\{\w+\}\}/g, 'x')).host; } catch (e) { return ''; }
  },
};
if (typeof self !== 'undefined') self.Robby = Robby;
