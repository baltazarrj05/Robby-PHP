// Turns one spreadsheet line (PART<tab>spec<tab>qty<tab>£price) into everything
// the eBay listing needs: title, category, item specifics, description and flags.
// Used by the popup (preview) and by the Node tests.

(function (root) {
  'use strict';

  function splitLine(line) {
    const text = String(line || '').replace(/\r/g, '').split('\n').find(l => l.trim()) || '';
    let parts = text.split('\t');
    if (parts.length < 4) parts = text.split(/\s{2,}|\s*\|\s*/);
    parts = parts.map(p => p.trim()).filter(p => p !== '');
    if (parts.length < 4) return null;
    // PART, spec (may itself contain separators), qty, price
    const part = parts[0];
    const price = parts[parts.length - 1];
    const qty = parts[parts.length - 2];
    const spec = parts.slice(1, -2).join(' ');
    return { part, spec, qty, price };
  }

  function detectBrand(part) {
    const p = String(part || '').trim().toUpperCase();
    const rules = [
      [/^(UCS[A-Z]?-|N\d{1,2}K-|WS-|SFP-|GLC-|CAB-|PWR-|NIM-|ISR\d|ASR\d|AIR-|C\d{4}-|CISCO)/, 'Cisco'],
      [/^[A-Z]?\d{5,6}-[A-Z0-9]{3}$/, 'HP'],                  // 726719-B21, P00924-B21, 809082-091
      [/^4X[A-Z0-9]{8}$/, 'Lenovo'],                           // 4X70G88320
      [/^\d{2}[A-Z]{1,2}\d{3,4}$/, 'IBM'],                     // 46W0798, 00D5048, 00YK123
      [/^(M3\d{2}[A-Z]|M4\d{2}[A-Z])/, 'Samsung'],
      [/^MTA?\d/, 'Micron'],
      [/^HM[ATC]/, 'SK Hynix'],
      [/^KT[DHLM]|^KVR|^KSM/, 'Kingston'],
      [/^ST\d{2,}/, 'Seagate'],
      [/^WD\d/, 'Western Digital'],
      [/^(HUS|HUC|HUH|HUA)\d/, 'HGST'],
      [/^(AL\d{2}|MG\d{2}|MBF\d|PX\d{2})/, 'Toshiba'],
      [/^0?(?=[A-Z0-9]{5}$)(?=.*\d)(?=.*[A-Z])[A-Z0-9]{5}$/, 'Dell'], // MMRR9, 0MMRR9
    ];
    for (const [re, brand] of rules) if (re.test(p)) return brand;
    return '';
  }

  const RANKS = { 1: 'Single Rank', 2: 'Dual Rank', 4: 'Quad Rank', 8: 'Octal Rank' };

  function parseRam(spec) {
    const s = spec;
    const out = {};
    const modules = s.match(/\((\d+)\s*x\s*(\d+(?:\.\d+)?)\s*(GB|MB)\)/i);
    const firstSize = s.match(/(\d+(?:\.\d+)?)\s*(GB|MB)\b/i);
    if (modules) {
      out.modules = Number(modules[1]);
      out.perModule = modules[2] + modules[3].toUpperCase();
      out.total = firstSize ? firstSize[1] + firstSize[2].toUpperCase()
        : (Number(modules[1]) * Number(modules[2])) + modules[3].toUpperCase();
    } else if (firstSize) {
      out.modules = 1;
      out.perModule = out.total = firstSize[1] + firstSize[2].toUpperCase();
    }
    const gen = s.match(/\bDDR(\d)L?\b|\bDDR(\d)L?-/i) || s.match(/\bPC(\d)L?-/i);
    if (gen) out.gen = gen[1] || gen[2];
    const mhz = s.match(/DDR\d?L?-?(\d{3,4})\s*(?:MHz|MT\/s)?/i) || s.match(/(\d{3,4})\s*(?:MHz|MT\/s)/i);
    if (mhz) out.mhz = mhz[1];
    const pc = s.match(/\b(PC\d?L?-(\d{4,5}))([A-Z]{0,2})\b/i);
    if (pc) {
      out.pc = pc[1].toUpperCase();
      out.bufferLetter = (pc[3] || '').toUpperCase();
      if (!out.gen) { const g = out.pc.match(/^PC(\d)/); out.gen = g ? g[1] : '3'; }
    }
    const rank = s.match(/\b(\d)R(?:x\d+)?\b/i);
    if (rank) out.rank = Number(rank[1]);
    return out;
  }

  function parseDrive(spec) {
    const s = spec;
    const out = {};
    const cap = s.match(/(\d+(?:\.\d+)?)\s*(TB|GB)\b/i);
    if (cap) out.capacity = cap[1] + cap[2].toUpperCase();
    const iface = s.match(/\b(NVMe|SAS|SATA|SCSI|FC|Fibre Channel)\b(?:[\s-]*(\d+(?:\.\d+)?)\s*Gb(?:\/s|ps)?)?/i);
    if (iface) {
      const name = iface[1].toUpperCase() === 'NVME' ? 'NVMe' : iface[1].toUpperCase() === 'FIBRE CHANNEL' ? 'Fibre Channel' : iface[1].toUpperCase();
      out.interface = iface[2] ? `${name} ${iface[2]}Gb/s` : name;
      out.interfaceShort = name;
    }
    const rpm = s.match(/(\d{1,2}(?:\.\d)?)\s*K\b(?:\s*RPM)?/i) || s.match(/(\d{4,5})\s*RPM/i);
    if (rpm) {
      const n = Number(rpm[1]);
      out.rpm = (n < 100 ? Math.round(n * 1000) : n) + ' RPM';
    }
    const ff = s.match(/\b(2\.5|3\.5)\s*(?:"|''|in\b|inch)?/i);
    if (ff) out.formFactor = ff[1] + ' in';
    else if (/\bSFF\b/i.test(s)) out.formFactor = '2.5 in';
    else if (/\bLFF\b/i.test(s)) out.formFactor = '3.5 in';
    out.driveType = /\bSSD\b|NVMe|solid state/i.test(s) ? 'SSD' : 'HDD';
    const cache = s.match(/\b(\d+)\s*MB\b/i);
    if (cache) out.cache = cache[1] + 'MB';
    return out;
  }

  function kind(spec) {
    if (/\bDDR\d|\bPC\d?L?-\d{4,5}|\bDIMM\b/i.test(spec)) return 'ram';
    if (/\b(HDD|SSD|NVMe|SAS|SATA|RPM|\d+K\b|hard (disk|drive))/i.test(spec)) return 'drive';
    return 'other';
  }

  function cleanPrice(price) {
    const n = String(price || '').replace(/[£,\s]/g, '').replace(/GBP/i, '');
    return /^\d+(\.\d+)?$/.test(n) ? Number(n).toFixed(2) : '';
  }

  function build(line, opts) {
    opts = opts || {};
    const raw = splitLine(line);
    if (!raw) return { error: 'Expected one line: PART<tab>spec<tab>qty<tab>£price' };
    const flags = [];
    const brand = (opts.brand || '').trim() || detectBrand(raw.part);
    if (!brand) flags.push(`Couldn't work out the brand from part number ${raw.part}: type it in the Brand box.`);
    const qty = String(parseInt(raw.qty, 10) || '');
    if (!qty) flags.push(`Quantity "${raw.qty}" isn't a number.`);
    const price = cleanPrice(raw.price);
    if (!price) flags.push(`Price "${raw.price}" isn't a number.`);

    const title = [brand, raw.part, raw.spec].filter(Boolean).join(' ').replace(/\s+/g, ' ').trim();
    if (/refurb/i.test(title)) flags.push('The title contains "Refurbished": eBay titles shouldn\'t. Remove it from the spec.');
    if (title.length > 80) flags.push(`Title is ${title.length} characters; eBay allows 80.`);

    const k = kind(raw.spec);
    let category = '';
    let categoryRe = '';      // what counts as the right category on eBay's pages
    let categorySearch = '';  // what to type in eBay's category search
    const specifics = [];   // [name, value, {custom}]
    const specLines = [['Part Number', raw.part], ['Brand', brand]];
    let summaryNoun = '';

    if (k === 'ram') {
      category = 'Server Memory (RAM)';
      categoryRe = 'server memory';
      categorySearch = 'server memory';
      summaryNoun = 'server memory module';
      const r = parseRam(raw.spec);
      const type = r.gen ? `DDR${r.gen} SDRAM` : '';
      const busSpeed = r.pc && r.gen && r.mhz ? `${r.pc} (DDR${r.gen}-${r.mhz})` : '';
      if (brand) specifics.push(['Brand', brand]);
      if (type) specifics.push(['Type', type]);
      if (r.perModule) specifics.push(['Capacity per Module', r.perModule]);
      if (r.total) specifics.push(['Total Capacity', r.total]);
      if (r.modules) specifics.push(['Number of Modules', String(r.modules)]);
      if (busSpeed) specifics.push(['Bus Speed', busSpeed]);
      specifics.push(['MPN', raw.part, { custom: true }]);

      if (r.total) specLines.push(['Capacity', r.modules && r.perModule ? `${r.total} (${r.modules}x${r.perModule})` : r.total]);
      if (type) specLines.push(['Type', type]);
      const speed = [r.gen && r.mhz ? `DDR${r.gen}-${r.mhz}MHz` : '', r.pc ? r.pc + (r.bufferLetter || '') : ''].filter(Boolean).join(' ');
      if (speed) specLines.push(['Speed', speed]);
      if (r.rank) specLines.push(['Rank', `${r.rank}R (${RANKS[r.rank] || r.rank + ' Rank'})`]);

      if (r.bufferLetter === 'E') {
        if (r.rank === 4) flags.push('The title says PC…E (ECC unbuffered) but the module is 4R, which is usually load-reduced (LRDIMM). Check the part: the title may need L instead of E.');
        else flags.push('The title says PC…E, which means ECC unbuffered (UDIMM). If this part is registered (RDIMM) or load-reduced (LRDIMM), the title may need R or L.');
      } else if (r.bufferLetter === 'R' && r.rank === 4) {
        flags.push('4R modules are usually load-reduced (LRDIMM): check whether the title needs L instead of R.');
      }
      if (!busSpeed) flags.push('Couldn\'t work out Bus Speed from the spec: left blank.');
    } else if (k === 'drive') {
      category = 'Hard Drives (HDD, SSD & NAS)';
      categoryRe = 'hard drives \\(hdd|hard disk drives';
      categorySearch = 'hard drives';
      const d = parseDrive(raw.spec);
      summaryNoun = d.driveType === 'SSD' ? 'solid state drive' : 'hard drive';
      if (brand) specifics.push(['Brand', brand]);
      if (d.capacity) specifics.push(['Storage Capacity', d.capacity]);
      if (d.interface) specifics.push(['Interface', d.interfaceShort]);
      if (d.rpm) specifics.push(['Rotation Speed', d.rpm]);
      if (d.formFactor) specifics.push(['Form Factor', d.formFactor]);
      if (d.driveType) specifics.push(['Drive Type(s) Supported', d.driveType]);
      if (d.cache) specifics.push(['Cache', d.cache]);
      // eBay's required "Type": only picked if eBay offers exactly this, never typed in
      specifics.push(['Type', 'Internal Hard Drive', { custom: false }]);
      specifics.push(['MPN', raw.part, { custom: true }]);
      if (d.capacity) specLines.push(['Capacity', d.capacity]);
      specLines.push(['Type', d.driveType]);
      if (d.rpm) specLines.push(['Speed', d.rpm]);
      if (d.interface) specLines.push(['Interface', d.interface]);
      if (d.formFactor) specLines.push(['Form Factor', d.formFactor.replace(' in', '"')]);
    } else {
      category = '';
      summaryNoun = 'server part';
      if (brand) specifics.push(['Brand', brand]);
      specifics.push(['MPN', raw.part, { custom: true }]);
      flags.push('Not RAM or a drive: check the category yourself (the extension leaves eBay\'s choice alone).');
    }

    const summary = `${brand ? brand + ' ' : ''}${raw.spec} ${summaryNoun}, part number ${raw.part}.`.replace(/\s+/g, ' ');
    const description = [
      title,
      '',
      'Condition: Excellent - Refurbished',
      '',
      summary,
      '',
      'Specifications:',
      ...specLines.filter(([, v]) => v).map(([n, v]) => `- ${n}: ${v}`),
      '',
      'Please message if you require an actual photo of the item',
    ].join('\n');

    return {
      part: raw.part, spec: raw.spec, qty, price, brand, kind: k,
      title, category, categoryRe, categorySearch, specifics, description, flags,
      condition: 'Used', conditionDescription: 'Excellent - Refurbished', format: 'Buy it now',
    };
  }

  const api = { build, splitLine, detectBrand, parseRam, parseDrive };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.EbayParse = api;
})(typeof self !== 'undefined' ? self : this);
