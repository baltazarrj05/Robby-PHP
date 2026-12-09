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
  'Number of Modules': '1', 'Bus Speed': 'PC4-17000 (DDR4-2133)', MPN: 'MMRR9',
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

assert.ok(build('just some text').error);
console.log('All parser tests passed');
