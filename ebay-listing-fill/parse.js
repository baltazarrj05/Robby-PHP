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
      [/^(MR|MS|MX|MV|MG|MT|Z)\d{1,3}[A-Z0-9]*-.*HW|^MA-(SFP|QSFP|CBL|PWR|ANT|MNT|INJ|FAN|PS)/, 'Cisco Meraki'],
      [CISCO_PART, 'Cisco'],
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
      [/^S[LR][A-Z0-9]{3}$/, 'Intel'],                         // Intel sSpec codes: SR207, SR1XS, SLBV7
      [/^(OS|OD)\d{4}[A-Z0-9]{6,}$|^100-0000\d{5}$/, 'AMD'],   // OS6234WKTCGGU, 100-000000045
      [/^0?(?=[A-Z0-9]{5}$)(?=.*\d)(?=.*[A-Z])[A-Z0-9]{5}$/, 'Dell'], // MMRR9, 0MMRR9
    ];
    for (const [re, brand] of rules) if (re.test(p)) return brand;
    return '';
  }

  // ---------- Cisco and other network parts ----------
  const CISCO_PART = new RegExp('^(' + [
    'UCS[A-Z]?-', 'HX-', 'HXAF', 'HX\\d{3}', 'N\\d{1,2}K-', 'N\\d{4}-', 'N77-', 'NXA-', 'NXK-', 'WS-', 'VS-', 'ME-\\d',
    'SFP-', 'QSFP-', 'GLC-', 'CVR-', 'X2-', 'XENPAK-', 'CWDM-', 'DWDM-', 'ONS-', 'CPAK-', 'CFP-', 'DS-',
    'CAB-', 'STACK-', 'PWR-', 'NIM-', 'C-NIM', 'EHWIC-', 'HWIC-', 'VWIC\\d?-', 'PVDM\\d?-', 'SM-', 'NME-', 'EVM-',
    'ISR\\d', 'ISR-', 'ASR\\d', 'ASR-', 'A9K-', 'A99-', 'NCS-?\\d', 'AIR-', 'CW9\\d', 'MEM-', 'SPA-',
    'C\\d{3,4}[A-Z]{0,3}-', 'C\\d{4}[A-Z]?$', 'C3KX-', 'C4KX-', 'C9K-', 'CISCO', 'ASA\\d', 'ASA-', 'FPR\\d', 'FPR-',
    'CP-', 'CTS-', 'CS-', 'CBS\\d', 'SG\\d{3}', 'SF\\d{3}', 'IE-?\\d', 'IR\\d{3,4}', 'VG\\d{3}', 'CGR', 'ACS-',
  ].join('|') + ')');

  // Each type: how it is described, eBay's category (name to show, pattern for eBay's
  // category name, words for eBay's category search). No category: eBay's own suggestion.
  const NET = {
    switch:        { label: 'network switch',          category: 'Network Switches',           re: 'network switches|\\bswitches$', search: 'network switches' },
    switchModule:  { label: 'switch module',           category: 'Switch Modules',             re: 'switch.*modules?|network modules?|line cards?', search: 'switch modules' },
    switchPsu:     { label: 'switch power supply',     category: 'Switch Power Supplies',      re: 'switch power suppl|power suppl', search: 'switch power supplies' },
    router:        { label: 'router',                  category: 'Enterprise Routers',         re: '\\brouters\\b', search: 'enterprise routers' },
    routerModule:  { label: 'router module',           category: 'Enterprise Router Components', re: 'router.*(component|module|card)|interface cards?', search: 'router components' },
    routerPsu:     { label: 'router power supply',     category: 'Enterprise Router Components', re: 'router.*(component|module|card)|power suppl', search: 'router components' },
    firewall:      { label: 'firewall',                category: 'Firewall & VPN Devices',     re: 'firewall', search: 'firewall' },
    accessPoint:   { label: 'wireless access point',   category: 'Wireless Access Points',     re: 'access points?', search: 'wireless access points' },
    transceiver:   { label: 'transceiver',             category: 'Network Transceivers',       re: 'transceiver|gbic|\\bsfp', search: 'transceivers' },
    dac:           { label: 'direct attach cable',     category: 'Network Transceivers',       re: 'transceiver|\\bsfp|network cables?|ethernet cables?', search: 'transceivers' },
    dataCable:     { label: 'cable',                   category: 'Network Cables',             re: '^(?!.*power).*cables?', search: 'network cables' },
    powerCable:    { label: 'power cable',             category: 'Power Cables & Connectors',  re: 'power cables?|power cords?', search: 'power cables' },
    fan:           { label: 'fan module',              category: 'Fans',                       re: '\\bfans?\\b|cooling|router.*(component|module)|switch.*(module|component)|server components|other enterprise', search: 'fans' },
    rack:          { label: 'rack mount kit',          category: 'Rack Mount Accessories',     re: 'rack|mount', search: 'rack mount' },
    phone:         { label: 'IP phone',                category: 'VoIP Business Phones',       re: 'voip|ip phones?|ip pbx', search: 'voip phones' },
    server:        { label: 'server',                  category: 'Servers',                    re: '^servers\\b|servers, clients', search: 'servers' },
    serverPsu:     { label: 'server power supply',     category: 'Server Power Supplies',      re: 'power suppl', search: 'server power supplies' },
    raid:          { label: 'RAID controller',         category: 'RAID Controllers',           re: 'raid|disk controllers?|storage controllers?', search: 'raid controller' },
    nic:           { label: 'network adapter',         category: 'Network Cards',              re: 'network (cards?|adapters?|interface)|\\bnics?\\b', search: 'network cards' },
    wirelessOther: { label: 'wireless part' },
    serverPart:    { label: 'server part' },
  };

  // Type from a Cisco part number (first match wins; the order matters).
  const CISCO_TYPES = [
    ['ram', /^(UCS|HX)-M[RL]-/],
    ['drive', /^(UCS|HX)-(HD|SD|HY|NVME|M2-\d|HDD|SSD)/],
    ['cpu', /^(UCS|HX)-CPU/],
    ['phone', /^(CP-|CTS-|CS-KIT|CS-|SPA\d{3}|DX\d{2})/],
    ['powerCable', /^CAB-(C13|C15|C19|C5|AC|ACU|UK|BS|TA-UK|9K\d|N5K6A|L520P|PWR|SPWR|RPS|CEE|IND|L620|7K|US|EU|CONN)|^CAB-.*(PWR|POWER|AC\d|-UK)$/],
    ['dataCable', /^(CAB-|STACK-T\d|C9[23]00L?-STACK-?\d|CAB-STK)/],
    ['fan', /(^|-)FAN/],
    ['dac', /^(SFP|QSFP)-H\d+G|^(SFP|QSFP)-.*-(CU|ACU|AOC)\d|^QSFP-4SFP|^QSFP-4X10G|(CU|AOC)\d+(\.\d)?M$/],
    ['transceiver', /^(SFP|QSFP|GLC-|X2-|XENPAK|CVR-|DS-SFP|ONS-S|ONS-X|CWDM-|DWDM-|CFP|CPAK|XFP|MA-SFP|MA-QSFP|GBIC|WS-G54)/],
    ['switchPsu', /^(PWR-C\d|C3KX-PWR|C3K-PWR|C9K-PWR|C9400-PWR|C6880-|PWR-RPS|C2960X?-PWR|N\dK-PAC|N\dK-PDC|N2200-P|NXA-PAC|NXA-PDC|NXA-PHV|N9K-PUV|N\d{4}-P|N77-AC|N7K-AC|WS-CAC|WS-C\d{4}-?PWR|PWR-C49|PWR-ME|PWR-IE|DS-CAC|DS-C9\d{3}-.*PS)/],
    ['serverPsu', /^(UCS[A-Z]?|HX)-PSU/],
    ['routerPsu', /^(PWR-\d{4}|PWR-4\d{3}|PWR-1900|PWR-2\d{3}|PWR-3\d{3}|PWR-ASR|ASR\d+-PWR|ASR-\d+-(AC|DC)-|A9K-.*(PWR|AC|DC)|A9K-\d*W|PWR-4430|PWR-4450|PWR-C11|PWR-ISR|.*-PWR-(AC|DC))/],
    ['rack', /(^|-)RM(K|\d|-|$)|RACK|RAIL|BRKT|BRACKET|-MNT|MOUNT|^ACS-/],
    ['switchModule', /^(C3KX-NM|C3850-NM|C38\d0-NM|C9[2-6]00[LX]?-NM|C9[2-6]00[LX]?-STACK-KIT|C9300L?-STACK-KIT|STACK-KIT|C2960X?-STACK|WS-X|WS-SUP|WS-F\d|VS-S|VS-F|N\dK-(X|M\d|F\d|SUP|C\d+-FM|C\d+-SC)|N7K-(M|F|SUP|C7\d+-FAB)|N77-(M|F|SUP|C77\d+-FAB)|N9K-(X|SUP|SC|C95\d+-FM)|C9[46]\d{2}-(LC|SUP)|C9600-|C6800-|C4KX-|N2K-M|N9K-M|C1-|.*-NM-\d)/],
    ['router', /^(CISCO\d{3,4}(\/K9|-|$)|ISR\d{4}(\/K9|-[A-Z0-9]+\/K9|$)|ISR\d{3}-|ISR1100|C11\d{2}[A-Z]?-|C8[2-5]\d{2}-|C8\d{2}-|ASR\d{3,4}(-?X)?(\/K9)?$|ASR-?9\d{2,3}(-AC|-DC|-V)?$|ASR-9\d{2,3}-|ASR-920|IR\d{3,4}|CGR\d|VG\d{3}|C19\d{2}|C29\d{2}|C39\d{2})/],
    ['routerModule', /^(NIM-|C-NIM|EHWIC|HWIC|VWIC|PVDM|SM-|NM-|NME-|EVM-|ISR4\d{3}-|ISR-|MEM-|ASR1000-|ASR100\d-[A-Z]|ASR-9\d+-|A9K-|A99-|SPA-|NCS|VIC\d?-|EM-|FL-|SSD-|CISCO-)/],
    ['switch', /^(WS-C\d|C9[2-6]\d{2}[A-Z]*-\d|C9[2-6]\d{2}[A-Z]*-[0-9A-Z]+|C94\d{2}R|C1[0-3]00[A-Z]*-|CBS\d{3}|SG\d{3}|SF\d{3}|IE-?\d|N\dK-C|N\d{4}-C|N[235679]K-|N77-C|DS-C9|C6[58]\d{2}-|ME-\d|UCS-FI-|MS\d{3}-|C2960|C3560|C3750|C3850|C4500|C4948|CDB-)/],
    ['firewall', /^(ASA\d|ASA-|FPR\d|FPR-|PIX|MX\d{2,3}|Z\d{1,2}[A-Z]?-|FP\d{4}|ISA\d{3})/],
    ['wirelessOther', /^(AIR-CT|C9800|AIR-ANT|AIR-PWRINJ|AIR-PWR|MA-ANT|MA-INJ)/],
    ['accessPoint', /^(AIR-(AP|CAP|LAP|SAP|BR|OEAP)|C91\d{2}AX|CW91\d{2}|MR\d{2})/],
    ['server', /^(UCSC-C\d{3}|UCSB-B\d{3}|UCSX-\d{3}|HX\d{3}|HXAF\d{3}|UCSB-5108|UCSX-9508|UCS-SP-|UCSC-C3X60|UCS-S3260)/],
    ['raid', /^(UCSC|UCSB|UCSX|UCS|HX)-.*(RAID|SAS|HBA|MSTOR)/],
    ['nic', /^(UCSC|UCSB|UCSX|UCS|HX)-.*(PCIE|MLOM|VIC|NIC|ID10GF)/],
    ['serverPart', /^(UCSC|UCSB|UCSX|UCS|HX)-/],
  ];

  function ciscoType(part) {
    const p = String(part || '').trim().toUpperCase().replace(/=+$/, '');
    for (const [t, re] of CISCO_TYPES) if (re.test(p)) return t;
    return '';
  }

  // Type from the spec wording, for parts whose number doesn't say (other brands).
  function specType(spec) {
    const s = String(spec || '');
    const device = /\b\d{1,3}\s*-?\s*(?:x\s*)?(?:port|ports)\b/i.test(s);
    if (/\b(raid (controller|card|adapter)|hba|perc|smart ?array|megaraid|storage controller)\b/i.test(s)) return 'raid';
    if (/\b(network (adapter|card|interface card)|nic|ethernet adapter|converged network adapter|cna)\b/i.test(s)) return 'nic';
    if (/\b(direct attach|dac|twinax)\b/i.test(s)) return 'dac';
    if (!device && (/\b(transceiver|gbic|xfp)\b/i.test(s) ||
        (/\b(SFP\+?|SFP28|QSFP\+?|QSFP28)(?=[\s,]|$)/i.test(s) && /\b(\d{3,4}\s*nm|SR|LR|ER|ZR|SX|LX|LH|ZX|BASE-?[A-Z]+|optic(al)?)\b/i.test(s)))) return 'transceiver';
    const part = /\b(module|card|power supply|psu|fan|cable|cord|bracket|rack|rail|kit|tray|antenna|injector)\b/i.test(s);
    if (device || !part) {
      if (/\bswitch\b/i.test(s)) return 'switch';
      if (/\brouter\b/i.test(s)) return 'router';
      if (/\bfirewall\b|security appliance/i.test(s)) return 'firewall';
      if (/\baccess point\b/i.test(s)) return 'accessPoint';
      if (/\b(ip|voip) phone\b/i.test(s)) return 'phone';
    }
    if (/\b(power supply|psu)\b/i.test(s)) return /\bswitch\b/i.test(s) ? 'switchPsu' : /\brouter\b/i.test(s) ? 'routerPsu' : /\bserver\b/i.test(s) ? 'serverPsu' : '';
    if (/\bfans?\b|fan tray/i.test(s)) return 'fan';
    if (/\b(network module|uplink module|line card|supervisor|stacking (kit|module))\b/i.test(s)) return 'switchModule';
    if (/\b(nim|ehwic|hwic|wan interface card|voice module|router module)\b/i.test(s)) return 'routerModule';
    if (/\bpower (cable|cord|lead)\b/i.test(s)) return 'powerCable';
    if (/\b(cable|lead)\b/i.test(s)) return 'dataCable';
    if (/\b(rack ?mount|rail kit|rails|mounting kit|bracket)\b/i.test(s)) return 'rack';
    return '';
  }

  // Network details from the spec text (and what the Cisco part number itself states).
  function parseNet(part, spec, type) {
    const s = String(spec || '');
    const p = String(part || '').toUpperCase().replace(/=+$/, '');
    const out = {};
    let m;
    if ((m = s.match(/\b(\d{1,3})\s*-?\s*(?:x\s*)?(?:port|ports)\b/i))) out.ports = String(Number(m[1]));
    if (/\bUPOE\+?\b/i.test(s)) out.poe = 'UPOE'; else if (/\bPoE\+/i.test(s)) out.poe = 'PoE+'; else if (/\bPoE\b/i.test(s)) out.poe = 'PoE';
    if ((m = s.match(/\b(\d{3,4}(?:\.\d+)?)\s*nm\b/i))) out.wavelength = m[1] + 'nm';
    if ((m = s.match(/\b(LC|SC|RJ-?45|MPO|MTP|ST)\b(?:\s*(?:connector|duplex|simplex))?/))) out.connector = m[1].toUpperCase().replace('RJ45', 'RJ-45');
    if (type === 'transceiver' || type === 'dac') {
      const ff = s.match(/\b(QSFP28|QSFP-DD|QSFP\+|QSFP|SFP28|SFP\+|SFP|XFP|X2|XENPAK|GBIC|CFP2?|CPAK)(?=[\s,]|$)/i);
      if (ff) out.formFactor = ff[1].toUpperCase().replace(/^QSFP$/, 'QSFP+');
      else if (/^QSFP-(100G|H100G)|^QSFP-100G|^QSFP28/.test(p)) out.formFactor = 'QSFP28';
      else if (/^QSFP/.test(p)) out.formFactor = 'QSFP+';
      else if (/^SFP-(25G|H25G)|^SFP28/.test(p)) out.formFactor = 'SFP28';
      else if (/^SFP-(10G|H10G)|^SFP-10/.test(p)) out.formFactor = 'SFP+';
      else if (/^(GLC-|SFP-GE|SFP-\d{3,4}|MA-SFP-1G|DS-SFP-FC\d)/.test(p)) out.formFactor = 'SFP';
      else if (/^(X2-|CVR-X2)/.test(p)) out.formFactor = 'X2';
      else if (/^XENPAK/.test(p)) out.formFactor = 'XENPAK';
      if ((m = s.match(/\b(\d{1,3})\s*(?:G|Gb|Gbps|GbE|Gbit|Gb\/s)\b/i) || s.match(/\b(\d{1,3})GBASE/i))) out.speed = m[1] + 'Gb/s';
      else if ((m = p.match(/^(?:SFP|QSFP)-H?(\d{1,3})G/))) out.speed = m[1] + 'Gb/s';
      else if (/^GLC-/.test(p)) out.speed = '1Gb/s';
      if ((m = s.match(/\b(\d+(?:\.\d+)?)\s*(m|km)\b/i))) out.reach = m[1] + m[2].toLowerCase();
    }
    if ((m = s.match(/\b(\d{2,4})\s*W\b/i) || p.match(/[-_](\d{2,4})W(?:AC|DC|-|$)/))) out.watts = m[1] + 'W';
    if (/\bAC\b/.test(s) || /\d+W?AC\b|-AC(-|$)|PAC/.test(p)) out.current = 'AC'; else if (/\bDC\b/.test(s) || /\d+W?DC\b|-DC(-|$)|PDC/.test(p)) out.current = 'DC';
    return out;
  }

  // Brand named in the spec text, for part numbers that don't give it away (3900-FANASSY).
  const SPEC_BRANDS = [
    ['Cisco Meraki', /\bmeraki\b/i], ['Cisco', /\bcisco\b/i], ['HPE', /\bhpe\b|hewlett packard enterprise/i], ['HP', /\bhp\b|hewlett[- ]packard/i],
    ['Dell', /\bdell\b/i], ['Lenovo', /\blenovo\b/i], ['IBM', /\bibm\b/i], ['Intel', /\bintel\b/i], ['AMD', /\bamd\b/i],
    ['Juniper', /\bjuniper\b/i], ['Aruba', /\baruba\b/i], ['Netgear', /\bnetgear\b/i], ['Supermicro', /\bsuper ?micro\b/i],
    ['Fujitsu', /\bfujitsu\b/i], ['NetApp', /\bnetapp\b/i], ['EMC', /\bemc\b/i], ['Brocade', /\bbrocade\b/i],
    ['Mellanox', /\bmellanox\b/i], ['Broadcom', /\bbroadcom\b/i], ['QLogic', /\bqlogic\b/i], ['Emulex', /\bemulex\b/i],
    ['Seagate', /\bseagate\b/i], ['Western Digital', /\bwestern digital\b/i], ['HGST', /\bhgst\b/i], ['Toshiba', /\btoshiba\b/i],
    ['Samsung', /\bsamsung\b/i], ['Micron', /\bmicron\b/i], ['Kingston', /\bkingston\b/i], ['SK Hynix', /\b(sk ?)?hynix\b/i],
    ['APC', /\bapc\b/i], ['Eaton', /\beaton\b/i], ['Extreme Networks', /\bextreme networks\b/i], ['Ubiquiti', /\bubiquiti\b/i],
    ['Fortinet', /\bfortinet|fortigate\b/i], ['Palo Alto Networks', /\bpalo alto\b/i], ['SonicWall', /\bsonicwall\b/i],
    ['Arista', /\barista\b/i], ['Huawei', /\bhuawei\b/i], ['NVIDIA', /\bnvidia\b/i], ['LSI', /\blsi\b/i], ['Adaptec', /\badaptec\b/i],
    ['Chelsio', /\bchelsio\b/i], ['Finisar', /\bfinisar\b/i],
  ];
  function brandFromSpec(spec) {
    let best = null;
    for (const [b, re] of SPEC_BRANDS) {
      const m = String(spec || '').match(re);
      if (m && (!best || m.index < best.i)) best = { b, i: m.index };
    }
    return best ? best.b : '';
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

  // CPU details from the spec text. Only what the text actually says.
  function parseCpu(spec) {
    const s = spec;
    const out = {};
    if (/\bxeon\b/i.test(s)) out.line = 'Intel Xeon';
    else if (/\bcore\s*i([3579])\b/i.test(s)) out.line = 'Intel Core i' + s.match(/\bcore\s*i([3579])\b/i)[1];
    else if (/\bpentium\b/i.test(s)) out.line = 'Intel Pentium';
    else if (/\bceleron\b/i.test(s)) out.line = 'Intel Celeron';
    else if (/\bopteron\b/i.test(s)) out.line = 'AMD Opteron';
    else if (/\bepyc\b/i.test(s)) out.line = 'AMD EPYC';
    let m;
    if ((m = s.match(/\b(E[357])-?(\d{4}[A-Z]?)(?:\s*(v\d))?\b/i))) out.model = `${m[1].toUpperCase()}-${m[2].toUpperCase()}${m[3] ? ' ' + m[3].toLowerCase() : ''}`;
    else if ((m = s.match(/\b(Platinum|Gold|Silver|Bronze)\s*(\d{4}[A-Z]{0,2})\b/i))) out.model = `${m[1][0].toUpperCase()}${m[1].slice(1).toLowerCase()} ${m[2].toUpperCase()}`;
    else if ((m = s.match(/\bi([3579])-?(\d{4,5}[A-Z]{0,2})\b/i))) out.model = `i${m[1]}-${m[2].toUpperCase()}`;
    else if ((m = s.match(/\b([XLEW]\d{4}[A-Z]?)\b/))) out.model = m[1];
    else if ((m = s.match(/\b(?:opteron|epyc)\s+(\d{4}[A-Z]{0,2})\b/i))) out.model = m[1].toUpperCase();
    if ((m = s.match(/(\d+(?:\.\d+)?)\s*GHz\b/i))) out.clock = m[1] + 'GHz';
    if ((m = s.match(/\b(\d{1,3})[\s-]*Cores?\b/i) || s.match(/\b(\d{1,3})C\/\d{1,3}T\b/i))) out.cores = String(Number(m[1]));
    else if ((m = s.match(/\b(dual|quad|hexa|six|octa|eight)[\s-]*core\b/i))) out.cores = { dual: '2', quad: '4', hexa: '6', six: '6', octa: '8', eight: '8' }[m[1].toLowerCase()];
    if ((m = s.match(/\b(\d{1,3})[\s-]*Threads?\b/i) || s.match(/\b\d{1,3}C\/(\d{1,3})T\b/i))) out.threads = String(Number(m[1]));
    if ((m = s.match(/\b(\d+(?:\.\d+)?)\s*MB\b/i))) out.cache = m[1] + 'MB';
    if ((m = s.match(/\b(\d{2,3})\s*W\b/i))) out.tdp = m[1] + 'W';
    if ((m = s.match(/\b(?:FC)?LGA[\s-]?(\d{3,4}(?:-\d)?)\b/i))) out.socket = 'LGA ' + m[1];
    else if ((m = s.match(/\bSocket\s+(SP3|SP5|G34|C32|AM[2-5]\+?|F)\b/i))) out.socket = 'Socket ' + m[1].toUpperCase();
    return out;
  }

  function kind(spec, part) {
    const ct = ciscoType(part);
    if (ct) return ct;
    const st0 = /\b(raid|hba|perc|controller|caddy|tray|sled|bracket|backplane|cable|adapter|enclosure)\b/i.test(spec) ? specType(spec) : '';
    if (st0) return st0;
    if (/\b(xeon|opteron|epyc|pentium|celeron|threadripper|ryzen)\b|\bcore\s*i[3579]\b|\b(cpu|processor)\b/i.test(spec)) return 'cpu';
    if (/\bDDR\d|\bPC\d?L?-\d{4,5}|\bDIMM\b/i.test(spec)) return 'ram';
    if (/\b(HDD|SSD|NVMe|SAS|SATA|RPM|\d+K\b|hard (disk|drive))/i.test(spec) &&
        !/\b(caddy|tray|sled|bracket|backplane|cable|controller|raid|hba|adapter|enclosure)\b/i.test(spec)) return 'drive';
    return specType(spec) || 'other';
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
    const brand = (opts.brand || '').trim() || detectBrand(raw.part) || brandFromSpec(raw.spec);
    if (!brand) flags.push(`Couldn't work out the brand from part number ${raw.part}: type it in the Brand box.`);
    const qty = String(parseInt(raw.qty, 10) || '');
    if (!qty) flags.push(`Quantity "${raw.qty}" isn't a number.`);
    const price = cleanPrice(raw.price);
    if (!price) flags.push(`Price "${raw.price}" isn't a number.`);

    // Brand + part + spec; if the spec itself starts with the brand ("Cisco 3925/3945 ..."), don't say it twice
    const specRest = brand && raw.spec.toLowerCase().startsWith(brand.toLowerCase() + ' ') ? raw.spec.slice(brand.length).trim() : raw.spec;
    const title = [brand, raw.part, specRest].filter(Boolean).join(' ').replace(/\s+/g, ' ').trim();
    if (/refurb/i.test(title)) flags.push('The title contains "Refurbished": eBay titles shouldn\'t. Remove it from the spec.');
    if (title.length > 80) flags.push(`Title is ${title.length} characters; eBay allows 80.`);

    const k = kind(raw.spec, raw.part);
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
      specifics.push(['Model', raw.part, { optional: true, custom: true }]);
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
      specifics.push(['Model', raw.part, { optional: true, custom: true }]);
      specifics.push(['MPN', raw.part, { custom: true }]);
      if (d.capacity) specLines.push(['Capacity', d.capacity]);
      specLines.push(['Type', d.driveType]);
      if (d.rpm) specLines.push(['Speed', d.rpm]);
      if (d.interface) specLines.push(['Interface', d.interface]);
      if (d.formFactor) specLines.push(['Form Factor', d.formFactor.replace(' in', '"')]);
    } else if (k === 'cpu') {
      category = 'CPUs/Processors';
      categoryRe = 'cpus\\s*/\\s*processors';
      categorySearch = 'processors';
      summaryNoun = /\b(cpu|processor)\b/i.test(raw.spec) ? '' : 'processor';
      const c = parseCpu(raw.spec);
      // Brand and MPN are on every eBay form; the rest only if this category's form has them
      const opt = { optional: true };
      if (brand) specifics.push(['Brand', brand]);
      if (c.line) specifics.push(['Product Line', c.line, opt]);
      if (c.model) specifics.push(['Processor Model', c.model, opt]);
      if (c.clock) specifics.push(['Clock Speed', c.clock, opt]);
      if (c.cores) specifics.push(['Number of Cores', c.cores, opt]);
      if (c.threads) specifics.push(['Number of Threads', c.threads, opt]);
      if (c.socket) specifics.push(['Socket Type', c.socket, opt]);
      specifics.push(['MPN', raw.part, { custom: true }]);
      if (c.model) specLines.push(['Model', [c.line, c.model].filter(Boolean).join(' ')]);
      if (c.clock) specLines.push(['Clock Speed', c.clock]);
      if (c.cores) specLines.push(['Cores', c.threads ? `${c.cores} (${c.threads} threads)` : c.cores]);
      if (c.cache) specLines.push(['Cache', c.cache]);
      if (c.tdp) specLines.push(['TDP', c.tdp]);
      if (c.socket) specLines.push(['Socket', c.socket]);
    } else if (NET[k]) {
      const t = NET[k];
      category = t.category || '';
      categoryRe = t.re || '';
      categorySearch = t.search || '';
      if (k === 'fan') {
        // a fan for a router / switch / UCS server belongs with that kit's parts, not "Computer Fans"
        const P = raw.part.toUpperCase(), S = raw.spec;
        if (/\brouter|\bISR\b|\bASR\b|\b(19|29|39|43|44|11)\d{2}\b/i.test(S) || /^(\d{4}-|ISR|ASR|CISCO)/.test(P)) {
          category = 'Enterprise Router Components'; categoryRe = 'router.*(component|module|card)'; categorySearch = 'router components';
        } else if (/\bswitch|catalyst|nexus/i.test(S) || /^(C\d|WS-|N\dK|NXA-|C9K)/.test(P)) {
          category = 'Switch Modules'; categoryRe = 'switch.*(module|component|fan)'; categorySearch = 'switch modules';
        } else if (/\bucs\b|\bserver\b/i.test(S) || /^(UCS|HX)/.test(P)) {
          category = 'Server Components'; categoryRe = 'server (components|fans)|fans'; categorySearch = 'server fans';
        }
      }
      const words = t.label.toLowerCase().split(' ');
      summaryNoun = words.some(w => w.length >= 3 && new RegExp('\\b' + w.replace(/s$/, ''), 'i').test(raw.spec)) ? '' : t.label;
      const n = parseNet(raw.part, raw.spec, k);
      const opt = { optional: true };
      if (brand) specifics.push(['Brand', brand]);
      specifics.push(['Model', raw.part.replace(/=+$/, ''), { optional: true, custom: true }]);
      if (n.ports && /^(switch|router|firewall)$/.test(k)) specifics.push(['Number of Ports', n.ports, { optional: true, names: ['Number of Ports', 'Number of LAN Ports', 'Ports'] }]);
      if (n.formFactor) specifics.push(['Form Factor', n.formFactor, opt]);
      if (n.wavelength) specifics.push(['Wavelength', n.wavelength, opt]);
      if (n.connector && /^(transceiver|dac|dataCable)$/.test(k)) specifics.push(['Connector Type', n.connector, { optional: true, names: ['Connector Type', 'Connector', 'Connectors'] }]);
      if (brand && !/^(switch|router|firewall|accessPoint|server|phone)$/.test(k)) specifics.push(['Compatible Brand', brand, { optional: true, names: ['Compatible Brand', 'Compatible Brands'] }]);
      if (n.watts && /Psu$/.test(k)) specifics.push(['Wattage', n.watts, { optional: true, names: ['Wattage', 'Output Power', 'Max. Output Power', 'Power'] }]);
      specifics.push(['MPN', raw.part, { custom: true }]);
      specLines.push(['Type', t.label.replace(/^./, c => c.toUpperCase()).replace(/^Ip /, 'IP ').replace(/^Raid/, 'RAID')]);
      if (n.ports) specLines.push(['Ports', n.ports]);
      if (n.poe) specLines.push(['PoE', n.poe]);
      if (n.formFactor) specLines.push(['Form Factor', n.formFactor]);
      if (n.speed) specLines.push(['Speed', n.speed]);
      if (n.wavelength) specLines.push(['Wavelength', n.wavelength]);
      if (n.connector) specLines.push(['Connector', n.connector]);
      if (n.reach) specLines.push(['Reach', n.reach]);
      if (n.watts && /Psu$/.test(k)) specLines.push(['Power', n.watts + (n.current ? ' ' + n.current : '')]);
      if (!category) flags.push(`${t.label[0].toUpperCase() + t.label.slice(1)}: the extension takes eBay's top suggested category under Computers/Tablets & Networking, or waits for you to pick one. Check the category.`);
    } else {
      category = '';
      summaryNoun = 'server part';
      if (brand) specifics.push(['Brand', brand]);
      specifics.push(['Model', raw.part, { optional: true, custom: true }]);
      if (brand) specifics.push(['Compatible Brand', brand, { optional: true, names: ['Compatible Brand', 'Compatible Brands'] }]);
      specifics.push(['MPN', raw.part, { custom: true }]);
      flags.push('Not RAM, a drive or a CPU: the extension takes eBay\'s top suggested category under Computers/Tablets & Networking, or waits for you to pick one. Check the category.');
    }

    const summary = `${brand ? brand + ' ' : ''}${specRest} ${summaryNoun}, part number ${raw.part}.`.replace(/\s+/g, ' ').replace(/\s+,/g, ',');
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

    const STOP = /^(with|for|and|the|new|used|refurb\w*|genuine|original|oem|tested|working|grade|excellent|inc|incl|including|kit|unit|module)$/i;
    const words = specRest.split(/[\s,/()]+/).filter(w => /^[a-z][a-z-]{2,}$/i.test(w) && !STOP.test(w) && (!brand || w.toLowerCase() !== brand.toLowerCase()));
    const categoryKeywords = [...new Set([categorySearch, NET[k] && NET[k].label, words.slice(0, 2).join(' '), words.slice(-2).join(' ')]
      .filter(x => x && x.length > 2))];

    return {
      part: raw.part, spec: raw.spec, qty, price, brand, kind: k, categoryKeywords,
      title, category, categoryRe, categorySearch, specifics, description, flags,
      condition: 'Used', conditionDescription: 'Excellent - Refurbished', format: 'Buy it now',
    };
  }

  const api = { build, splitLine, detectBrand, parseRam, parseDrive, parseCpu, parseNet, ciscoType, specType, kind, NET, brandFromSpec };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.EbayParse = api;
})(typeof self !== 'undefined' ? self : this);
