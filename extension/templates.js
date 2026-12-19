// Starter tasks that mirror the user's Dynamics 365 F&O routines.
// They find things by on-screen text and field labels (not screen positions),
// so they survive different window sizes. Test each once and re-record any step that misses.
(() => {
  const FO = 'https://ppt-prod.operations.dynamics.com';
  const SO_LINES = `${FO}/?cmp=puk&mi=VLSGlobalSalesLineOpenOrder`;
  const TO_LINES = `${FO}/?cmp=pusa&mi=VLSGlobalTransferOrderline`;
  const PO_LIST = `${FO}/?cmp=puk&mi=PurchTableListPage`;

  // --- little step builders ---
  const nav = (url) => ({ type: 'navigate', url, desc: 'Open page' });
  const btn = (text, extra = {}) => ({ type: 'click', locator: { text, exact: true, tag: '*' }, desc: text, ...extra });
  const tab = (text, extra = {}) => ({ type: 'click', locator: { text, exact: true, role: 'tab', tag: '*' }, desc: `${text} tab`, ...extra });
  const save = (extra = {}) => ({ type: 'click', locator: { dyn: 'SystemDefinedSaveButton', text: 'Save', label: 'Save' }, desc: 'Save', ...extra });
  const ok = (extra = {}) => ({ type: 'click', locator: { text: 'OK', exact: true, tag: 'button' }, desc: 'OK', ...extra });
  const field = (label, value, extra = {}) => ({ type: 'type', locator: { label }, value, desc: label, ...extra });
  const tabKey = () => ({ type: 'key', key: 'Tab', code: 'Tab', keyCode: 9, locator: null, desc: 'focused field' });
  const enter = () => ({ type: 'key', key: 'Enter', code: 'Enter', keyCode: 13, locator: null, desc: 'focused field' });
  const rowLink = (varName, desc, prefer) => ({ type: 'click', locator: { row: `{{${varName}}}`, prefer }, desc: desc || 'link' });
  const SO_NUM = '^[A-Z]{2,6}-[A-Z]{1,4}-?\\d{4,}$'; // e.g. PNLD-IC-000004712
  const WAVE_RE = 'Wave\\s+([A-Z]{2,6}-[0-9A-Z-]*\\d)'; // e.g. "Wave PNLD-000012345 has been submitted…"
  const TO_NUM = '^TO-[A-Z]+-\\d+$'; // e.g. TO-PUK-000014971
  const waitText = (pattern, extra = {}) => ({ type: 'waitFor', pattern, desc: pattern, ...extra });
  // "You are about to post the document without printing it": wait for the pop-up, press its OK, make sure it closed
  const postOk = () => [
    waitText('without printing', { optional: true, timeout: 15000, desc: 'post-without-printing pop-up' }),
    // no pop-up yet? F&O ignored the OK (dialog still loading): press the dialog's OK again and wait once more
    { type: 'check', test: 'textVisible', pattern: 'without printing', timeout: 1000, then: 'skip', count: 2, desc: 'pop-up open' },
    ok({ optional: true, desc: 'OK (2nd try)' }),
    waitText('without printing', { optional: true, timeout: 20000, desc: 'post-without-printing pop-up' }),
    ok({ optional: true, desc: 'OK (post without printing)', delayAfter: 3000 }),
    { type: 'check', test: 'textMissing', pattern: 'without printing', timeout: 2000, then: 'skip', count: 1, desc: 'pop-up closed' },
    ok({ optional: true, desc: 'OK (post without printing, 2nd try)', delayAfter: 3000 }),
    { type: 'check', test: 'textVisible', pattern: 'without printing', timeout: 2000, then: 'fail', message: 'The "post without printing" pop-up is still open – click its OK', desc: 'pop-up closed' },
  ];
  const capture = (saveAs, pattern, extra = {}) => ({ type: 'capture', pattern, saveAs, ...extra });
  const wait = (ms) => ({ type: 'wait', ms });
  // wait until F&O has actually opened the next page (its tab title changes), so we don't click the old page
  const waitTitle = (pattern) => ({ type: 'waitTitle', pattern, desc: pattern.replace(/^\^/, '') + ' page' });
  const ifValue = (label, values, count, then = 'skip') => ({ type: 'check', test: 'valueIn', locator: { label }, values, count, then, desc: label });
  const ifEmpty = (v, count) => ({ type: 'check', test: 'varEmpty', var: v, count, then: 'skip', desc: v });

  // Release to warehouse like the plug-in: click it, look for the wave message, and only if no wave
  // appeared click Release once more (F&O only releases what isn't released yet).
  const release = (tabName, wavePattern) => [
    tab(tabName, { delayAfter: 800 }),
    btn('Release to warehouse'),
    capture('WAVE', wavePattern, { timeout: 15000, optional: true }),
    { type: 'check', test: 'varFilled', var: 'WAVE', count: 4, then: 'skip', desc: 'WAVE' },
    { type: 'check', test: 'exists', locator: { text: 'Release to warehouse', exact: true, tag: '*' }, count: 1, then: 'skip', timeout: 1500, desc: 'Release to warehouse button' },
    tab(tabName, { delayAfter: 800 }),
    btn('Release to warehouse', { desc: 'Release to warehouse (2nd try)' }),
    capture('WAVE', wavePattern, { timeout: 15000, optional: true }),
  ];

  // Open the TO from Global transfer order lines. F&O sometimes swallows the first click while it
  // switches company, so if the Transfer orders page hasn't opened after 15 s, click the TO once more.
  const openTO = () => [
    rowLink('PPT', 'Transfer number', TO_NUM),
    { ...waitTitle('^Transfer orders'), timeout: 15000, optional: true },
    { type: 'check', test: 'title', pattern: '^Transfer orders', count: 2, then: 'skip', desc: 'Transfer orders page' },
    { ...rowLink('PPT', 'Transfer number', TO_NUM), desc: 'Transfer number (2nd try)' },
    waitTitle('^Transfer orders'),
  ];

  // open the sales order from the PPT row; if F&O ignored the click, click it once more
  const openSO = () => [
    rowLink('PPT', 'Sales order', SO_NUM),
    { ...waitTitle('^Sales order'), timeout: 15000, optional: true },
    { type: 'check', test: 'title', pattern: '^Sales order', count: 2, then: 'skip', desc: 'Sales order page' },
    { ...rowLink('PPT', 'Sales order', SO_NUM), desc: 'Sales order (2nd try)' },
    waitTitle('^Sales order'),
  ];

  // open the PO from the filtered list; if F&O ignored the click, click it once more.
  // F&O keeps the "All purchase orders" tab title on the PO page, so look for its "Line details" section instead.
  const PO_OPEN = { text: 'Line details', exact: true, tag: '*' };
  const poPage = (extra = {}) => ({ type: 'waitFor', locator: PO_OPEN, desc: 'purchase order page', message: 'Purchase order {{PO}} did not open', ...extra });
  const openPO = () => [
    rowLink('PO', 'Purchase order'),
    poPage({ timeout: 4000, optional: true }), // F&O often only selects the cell on the first click; the 2nd click opens it
    { type: 'check', test: 'exists', locator: PO_OPEN, count: 2, then: 'skip', timeout: 1500, desc: 'purchase order page' },
    { ...rowLink('PO', 'Purchase order'), desc: 'Purchase order (2nd try)' },
    poPage(),
  ];

  // TO pick pack ship: mode of delivery (+ extra header fields), pick, register, ship with a tracking ID
  const toPPS = (mode, trackingId, headerExtra = []) => [
    nav(TO_LINES),
    { type: 'capture', locator: { row: '{{PPT}}', prefer: TO_NUM }, saveAs: 'TO', desc: 'Transfer number' },
    ...openTO(),
    { type: 'click', locator: { text: '{{TO}}', textHasVar: true, tag: '*' }, desc: '{{TO}}' },
    tab('Header', { locator: { text: 'Header', exact: true, tag: '*' } }),
    field('Mode of delivery', mode),
    tabKey(),
    ...headerExtra,
    { type: 'toggle', locator: { label: 'Reserve items automatically' }, value: true, optional: true, desc: 'Reserve items automatically' },
    save(),
    tab('Ship'),
    btn('Generate picking list'),
    ok({ delayAfter: 4000 }),
    tab('Ship', { optional: true }),
    btn('Picking list registration'),
    btn('Updates'),
    btn('Update all', { delayAfter: 3000 }),
    { type: 'check', test: 'valueNot', locator: { label: 'Handling status' }, values: ['Completed'], then: 'fail', message: 'Handling status did not change to Completed', timeout: 20000, desc: 'Handling status' },
    { type: 'click', locator: { label: 'Back', tag: 'button' }, desc: 'Back' },
    { type: 'click', locator: { label: 'Refresh', tag: 'button' }, desc: 'Refresh', delayAfter: 1500 },
    tab('Ship', { optional: true }),
    btn('Ship transfer order'),
    field('Tracking ID', trackingId),
    tabKey(),
    ok(),
    waitText('Operation completed', { timeout: 30000 }),
    capture('STATUS', '\\b(Shipped)\\b', { timeout: 10000, optional: true }),
  ];

  const base = { timeout: 20000, stepDelay: 300, stopOnError: true, starter: true, rev: 14 };

  self.ROBBY_TEMPLATES = [
    {
      ...base,
      templateId: 'so-dhl-release',
      order: 10,
      name: 'SO – DHL Next Day + Release to warehouse',
      variables: ['PPT'],
      pattern: '^(?<PPT>PPT\\d+)\\s+SO$',
      example: 'PPT1091351 SO',
      steps: [
        nav(SO_LINES),
        ...openSO(),
        tab('Header', { locator: { text: 'Header', exact: true, tag: '*' } }),
        ifValue('Mode of delivery', ['DHL-DHLN'], 5),
        field('Mode of delivery', 'DHL-DHLN'),
        tabKey(),
        save(),
        { type: 'toggle', locator: { label: 'Mode of delivery', scope: 'Update order lines', tag: '[role=switch],input[type=checkbox],[aria-checked]' }, value: true, optional: true, desc: 'Update Mode of delivery' },
        ok({ optional: true, delayAfter: 3000 }),
        ...release('Warehouse', WAVE_RE),
      ],
    },
    {
      ...base,
      templateId: 'to-dhl-release',
      order: 20,
      name: 'TO – DHL Next Day + Release to warehouse',
      variables: ['PPT'],
      pattern: '^(?<PPT>PPT\\d+)\\s+TO$',
      example: 'PPT1087587 TO',
      steps: [
        nav(TO_LINES),
        { type: 'capture', locator: { row: '{{PPT}}', prefer: TO_NUM }, saveAs: 'TO', desc: 'Transfer number' },
        ...openTO(),
        { type: 'click', locator: { text: '{{TO}}', textHasVar: true, tag: '*' }, desc: '{{TO}}' },
        tab('Header', { locator: { text: 'Header', exact: true, tag: '*' } }),
        ifValue('Mode of delivery', ['DHL-DHLN', 'Pick_Up'], 2),
        field('Mode of delivery', 'DHL-DHLN'),
        tabKey(),
        save(),
        ...release('Ship', WAVE_RE + '|(No new transfer lines have been released)'),
      ],
    },
    {
      ...base,
      templateId: 'to-bybox-pps',
      order: 45,
      name: 'TO – ByBox pick pack ship',
      variables: ['PPT', 'TRACKING'],
      // PPT + tracking. Tracking starting with G/Z goes to SO pick pack ship (priority 40) first.
      pattern: '^(?<PPT>(?:PPT\\d+|TO-[A-Z]+-\\d+))\\s+(?:ByBox\\s*)?(?<TRACKING>(?!(?:SO|TO)$)\\S+)$',
      example: 'PPT1088769 1221673',
      steps: toPPS('ByBox', 'ByBox {{TRACKING}}'), // you type just the number; F&O gets "ByBox 1221673"
    },
    {
      ...base,
      templateId: 'to-manual-pps',
      order: 42,
      name: 'TO – Pick pack ship (Manual + tracking)',
      variables: ['PPT', 'TRACKING'],
      // PPT + "TO" + the Z/G tracking ("PPT… Z…" alone is the SO pick pack ship)
      pattern: '^(?<PPT>(?:PPT\\d+|TO-[A-Z]+-\\d+))\\s+TO\\s+(?<TRACKING>[GZ]\\S+)$',
      example: 'PPT1094471 TO Z7069078',
      // the tracking also goes in the header's Pro number
      steps: toPPS('Manual', '{{TRACKING}}', [field('Pro number', '{{TRACKING}}'), tabKey()]),
    },
    {
      ...base,
      templateId: 'so-manual-pps',
      order: 40,
      name: 'SO – Pick pack ship (Manual + tracking)',
      variables: ['PPT', 'TRACKING'],
      pattern: '^(?<PPT>PPT\\d+)\\s+(?<TRACKING>[GZ]\\S+)$',
      example: 'PPT1094471 G7069078',
      steps: [
        nav(SO_LINES),
        ...openSO(),
        tab('Header', { locator: { text: 'Header', exact: true, tag: '*' } }),
        field('Mode of delivery', 'Manual'),
        tabKey(),
        save(),
        { type: 'toggle', locator: { label: 'Mode of delivery', scope: 'Update order lines', tag: '[role=switch],input[type=checkbox],[aria-checked]' }, value: true, optional: true, desc: 'Update Mode of delivery' },
        ok({ optional: true, delayAfter: 2000 }),
        tab('Pick and pack'),
        btn('Generate picking list'),
        waitText('Posting picking list', { optional: true, timeout: 15000 }), // let the dialog load before pressing OK
        ok(),
        ...postOk(),
        tab('Pick and pack', { optional: true }),
        btn('Picking list registration', { timeout: 40000 }), // stays greyed out until the picking list is posted
        btn('Updates'),
        btn('Update all', { delayAfter: 3000 }),
        { type: 'check', test: 'valueNot', locator: { label: 'Handling status' }, values: ['Completed'], then: 'fail', message: 'Handling status did not change to Completed', timeout: 20000, desc: 'Handling status' },
        { type: 'click', locator: { label: 'Back', tag: 'button' }, desc: 'Back' },
        { type: 'click', locator: { label: 'Refresh', tag: 'button' }, desc: 'Refresh', delayAfter: 1500 },
        tab('Pick and pack', { optional: true }),
        btn('Post packing slip'),
        btn('Tracking information'),
        btn('Add'),
        field('Tracking number', '{{TRACKING}}'),
        tabKey(),
        save(),
        { type: 'click', locator: { label: 'Back', tag: 'button' }, desc: 'Back' },
        ok(),
        ...postOk(),
        waitText('Operation completed', { timeout: 30000, optional: true }),
      ],
    },
    {
      ...base,
      templateId: 'closing-po',
      order: 50,
      name: 'PO – Serial + tracking/POD, confirm, product receipt',
      variables: ['PO', 'SERIAL', 'POD'],
      pattern: '^(?<PO>PUK-\\d+)(?:\\s+(?<SERIAL>(?=[A-Za-z]*\\d)[A-Z0-9]{5,}))?\\s+(?<POD>.+)$',
      example: 'PUK-115046 KDB4T0001I0404T0Q 15:42 SOFIA A 02/12/26',
      steps: [
        nav(PO_LIST),
        field('Filter', '{{PO}}'),
        enter(),
        ...openPO(),
        btn('Edit', { optional: true }),
        ifEmpty('SERIAL', 4),
        // Line details > Product > Serial number (open Line details only if it is collapsed)
        { type: 'click', locator: { text: 'Line details', exact: true, tag: '*' }, onlyIfCollapsed: true, desc: 'Line details' },
        tab('Product', { locator: { text: 'Product', exact: true, role: 'tab', tag: '*' } }),
        field('Serial number', '{{SERIAL}}', { locator: { label: 'Serial number', scope: 'Tracking dimensions', tag: 'input' } }),
        tabKey(), // confirm the serial and close its lookup before typing the tracking number
        field('Tracking number', '{{POD}}'),
        tabKey(),
        save(),
        tab('Purchase'),
        btn('Confirm'),
        waitText('Operation completed', { optional: true }),
        tab('Receive'),
        btn('Product receipt'),
        ok(),
        capture('RECEIPT', '({{PO}}-\\d+)', { optional: true, timeout: 15000 }),
      ],
    },
  ];
})();
