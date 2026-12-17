// Run with: node test-parse.js
const assert = require('assert');
const { build, detectBrand } = require('./parse.js');

assert.strictEqual(detectBrand('MMRR9'), 'Dell');
assert.strictEqual(detectBrand('726719-B21'), 'HP');
assert.strictEqual(detectBrand('UCS-MR-1X322RV-A'), 'Cisco');
assert.strictEqual(detectBrand('46W0798'), 'IBM');
assert.strictEqual(detectBrand('4X70G88320'), 'Lenovo');

const r = build('MMRR9\t32GB (1x32GB) DDR4-2133MHz PC4-17000E 4R\t3\t£345.00');
assert.strictEqual(r.title, 'Dell MMRR9 32GB (1x32GB) DDR4-2133MHz PC4-17000E 4R');
assert.strictEqual(r.category, 'Server Memory (RAM)');
assert.strictEqual(r.qty, '3');
assert.strictEqual(r.price, '345.00');
const sp = Object.fromEntries(r.specifics.map(([n, v]) => [n, v]));
assert.deepStrictEqual(sp, {
  Brand: 'Dell', Type: 'DDR4 SDRAM', 'Capacity per Module': '32GB', 'Total Capacity': '32GB',
  'Number of Modules': '1', 'Bus Speed': 'PC4-17000 (DDR4-2133)', Model: 'MMRR9', MPN: 'MMRR9',
});
assert.ok(r.description.startsWith(r.title + '\n\nCondition: Excellent - Refurbished\n'));
assert.ok(r.description.endsWith('Please message if you require an actual photo of the item'));
assert.ok(r.flags.some(f => /LRDIMM/.test(f)));
assert.ok(!/refurb/i.test(r.title));

const d = build('0XRJ9V\t1.2TB SAS 10K 2.5" 12Gb/s HDD\t1\t£1,050.50');
assert.strictEqual(d.category, 'Hard Drives (HDD, SSD & NAS)');
assert.ok(new RegExp(d.categoryRe, 'i').test('Computers/Tablets & Networking > Drives, Storage & Blank Media > Hard Drives (HDD, SSD & NAS)'));
assert.strictEqual(d.price, '1050.50');
assert.ok(d.specifics.some(([n, v]) => n === 'Rotation Speed' && v === '10000 RPM'));

// CPUs: Intel sSpec codes are Intel, not Dell
assert.strictEqual(detectBrand('SR207'), 'Intel');
assert.strictEqual(detectBrand('SR1XS'), 'Intel');
assert.strictEqual(detectBrand('H8DVC'), 'Dell');
const c = build('SR207\tXeon E52620 v3 2.40GHz 6-Core 15MB 85W CPU\t2\t£12.00');
assert.strictEqual(c.title, 'Intel SR207 Xeon E52620 v3 2.40GHz 6-Core 15MB 85W CPU');
assert.strictEqual(c.kind, 'cpu');
assert.strictEqual(c.category, 'CPUs/Processors');
assert.ok(new RegExp(c.categoryRe, 'i').test('Computers/Tablets & Networking > Computer Components & Parts > CPUs/Processors'));
assert.deepStrictEqual(Object.fromEntries(c.specifics.map(([n, v]) => [n, v])), {
  Brand: 'Intel', 'Product Line': 'Intel Xeon', 'Processor Model': 'E5-2620 v3', 'Clock Speed': '2.40GHz',
  'Number of Cores': '6', MPN: 'SR207',
});
assert.ok(/- Cache: 15MB\n- TDP: 85W/.test(c.description));
assert.strictEqual(build('MMRR9\t32GB DDR4\t1\t£1').kind, 'ram');
assert.strictEqual(build('H8DVC\t300GB 15K SAS 2.5in HDD\t1\t£1').kind, 'drive');

// Cisco
const t = n => build(n + '\tx\t1\t£1');
assert.strictEqual(t('WS-C2960X-48FPD-L').brand, 'Cisco');
assert.strictEqual(t('MR33-HW').brand, 'Cisco Meraki');
for (const [part, k] of [['WS-C2960X-48FPD-L', 'switch'], ['C9300-NM-8X', 'switchModule'], ['PWR-C1-715WAC=', 'switchPsu'],
  ['ISR4331/K9', 'router'], ['NIM-2GE-CU-SFP', 'routerModule'], ['SFP-10G-SR', 'transceiver'], ['SFP-H10GB-CU3M', 'dac'],
  ['CAB-STK-E-0.5M', 'dataCable'], ['CAB-9K10A-UK', 'powerCable'], ['N9K-C9300-FAN3', 'fan'], ['ASA5506-K9', 'firewall'],
  ['AIR-AP2802I-E-K9', 'accessPoint'], ['CP-8845-K9', 'phone'], ['UCSC-C220-M5SX', 'server'], ['UCSC-MRAID12G', 'raid'],
  ['UCS-MR-X32G2RW', 'ram'], ['UCS-CPU-I6130', 'cpu'], ['C1000-24P-4G-L', 'switch'], ['C1111-8P', 'router']]) {
  assert.strictEqual(t(part).kind, k, part);
}
const sfp = build('SFP-10G-SR\t10GBASE-SR SFP+ 850nm MMF LC\t5\t£8.00');
assert.strictEqual(sfp.title, 'Cisco SFP-10G-SR 10GBASE-SR SFP+ 850nm MMF LC');
assert.deepStrictEqual(Object.fromEntries(sfp.specifics.map(([n, v]) => [n, v])), {
  Brand: 'Cisco', Model: 'SFP-10G-SR', 'Form Factor': 'SFP+', Wavelength: '850nm', 'Connector Type': 'LC', 'Compatible Brand': 'Cisco', MPN: 'SFP-10G-SR',
});
assert.ok(new RegExp(sfp.categoryRe, 'i').test('Network Transceivers'));
const sw = build('WS-C2960X-48FPD-L\t48 Port PoE+ Gigabit Switch\t1\t£100');
assert.ok(sw.specifics.some(([n, v]) => n === 'Number of Ports' && v === '48'));
assert.ok(new RegExp(sw.categoryRe, 'i').test('Network Switches') && !new RegExp(sw.categoryRe, 'i').test('Switch Modules'));
assert.strictEqual(build('0K5WJ6\tPERC H730P 12Gb/s SAS RAID Controller\t1\t£1').kind, 'raid');

// brand from the spec when the part number doesn't say; not said twice in the title
const fan = build('3900-FANASSY\tCisco 3925/3945 Fan Assembly with Bezel\t5\t£85.00');
assert.strictEqual(fan.brand, 'Cisco');
assert.strictEqual(fan.title, 'Cisco 3900-FANASSY 3925/3945 Fan Assembly with Bezel');
assert.strictEqual(fan.kind, 'fan');
assert.ok(new RegExp(fan.categoryRe, 'i').test('Enterprise Router Components'));
assert.strictEqual(build('PWR-2901-AC\tCisco 2901 Integrated Services Router AC Power Supply\t5\t£70.00').kind, 'routerPsu');

assert.ok(build('just some text').error);
console.log('All parser tests passed');
