# eBay Listing Fill (Chrome extension)

The Chrome version of the Cowork **ebay-listing-fill** skill. You paste one line from
your sheet and it fills in an **ebay.co.uk** listing for a refurbished server part.
**It never lists or submits the item.** You check the listing and click List yourself.
It refuses to click any "List it" or "Submit" button.

## Install (once)
1. Download this folder (`ebay-listing-fill`) to your laptop.
2. In Chrome go to `chrome://extensions` and switch on **Developer mode** (top right).
3. Click **Load unpacked** and pick the `ebay-listing-fill` folder.
4. Pin the extension (puzzle-piece icon → pin).

## Use
1. Sign in to eBay in Chrome.
2. Copy one row from your sheet: `PART ⇥ spec ⇥ qty ⇥ £price`,
   e.g. `MMRR9	32GB (1x32GB) DDR4-2133MHz PC4-17000E 4R	3	£345.00`.
3. Click the extension and paste. Check the preview (title, category, specifics,
   description, warnings). Fix the Brand or Category boxes if needed.
4. Click **Fill eBay listing in this tab**. It opens a new listing and searches the part
   number. It skips the catalogue match, picks condition **Used**, then fills the form.
   Leave the tab alone while it works. Progress shows in the popup and in a box at the
   bottom-right of the page.
5. When the box says **NOT listed**, check everything (especially price and quantity), then
   list it yourself.

### Several parts in one go
With **one line** it fills the listing and leaves the page open for you to check.
Paste several rows, one part per line. The popup lists them (click a row to preview it).
It fills part 1, clicks **Save for later**,
opens a new listing for part 2, and so on. At the end the box on the page (and Progress)
lists every part as saved, with anything to fill by hand. Nothing is ever listed; your
parts are in eBay's drafts. With several lines, the Brand and Category boxes are ignored.
If "Save for later" can't be found or eBay doesn't confirm it, it stops there so nothing
is lost.

If it gets stuck before the form, do that step yourself and click **Fill** again. It
carries on from where the page is. If a field can't be filled, the box names it so you
can do it by hand. **Copy title** and **Copy description** are there for that too.

## Options (in the popup, remembered between runs)
- **Show the pointer while it works**: a blue pointer moves to each field it fills or clicks,
  so you can follow along. It disappears when the job is finished.
- **Use real mouse & keyboard (recommended for eBay)**: clicks and typing are sent through
  Chrome's debugger, so eBay treats them as a person's. Chrome shows a bar saying the extension
  is debugging the browser while it runs; it's released when the job ends or you click Stop.
  It only works on www.ebay.co.uk, checks the exact spot it clicks is the field it means, and
  still never clicks List. If a real click can't be made, it falls back to the normal way.

## If it can't get to the listing form
- If eBay's category panel offers nothing that fits, it searches eBay's categories with words
  from your line (e.g. "router components", "Fan Assembly") and takes the best computer category.
- If a page goes nowhere, it starts that part again with a new listing once before asking you.
- Only if both fail does it ask you to do the step (and it carries on by itself after).

## If something doesn't fill
Every run is logged, step by step (each field it looked for, what it searched in each
dropdown, what eBay showed afterwards), with a snapshot of the page layout after each part
and whenever it gets stuck or hits an error. The last 10 runs are kept. After a run, click
**Download logs** in the popup: it saves `ebay-fill-logs-<date>.txt` to Downloads, newest
run first. Send that file and the problem can be found without guessing.

You can also, on the eBay page where it went wrong, click **Save page layout (for fixing)** in the popup.
It saves a text file to Downloads listing the page's field labels, types and button texts,
plus the progress log, so the extension can be matched to eBay's real form. It doesn't
record what's typed in text boxes, and it skips eBay's header (your account name).

## What it fills (same rules as the skill)
**Every other item specific on eBay's form** (Type, Compatible Model, Compatible Product Line,
Power Supply Type, Features…): it opens the box and picks eBay's own option if your title/spec
says it word for word ("Fan Assembly", "3925", "AC"); for lists that take several values it ticks
each one the title names. It also takes eBay's suggested tick-boxes when the title says the same.
Anything the title doesn't state stays blank (never Colour, Warranty, Country, sizes or weights).
These show in the log as "taken from your title" and in the warnings, so you can check them.

**Brand** also comes from the spec when the part number doesn't give it (`3900-FANASSY` with
"Cisco …" in the spec), and the title doesn't repeat it: `Cisco 3900-FANASSY 3925/3945 Fan …`.

| Field | Value |
|---|---|
| Title | Brand + part number + your spec, exactly as given (never "Refurbished") |
| Category | Server Memory (RAM) for RAM, Hard Drives (HDD, SSD & NAS) for HDD/SSD, CPUs/Processors for CPUs (Xeon, Core i, Opteron, EPYC…). Other parts: eBay's top suggested category under Computers/Tablets & Networking, flagged to check; if eBay suggests none, it waits (up to 5 minutes) for you to pick one and click Done, then carries on |
| Cisco parts | The type comes from the part number: switches, switch modules / line cards, switch power supplies, routers, router modules (NIM, EHWIC, HWIC, VWIC, PVDM, SM-X, memory), router power supplies, firewalls (ASA, Firepower, Meraki MX), access points (Aironet, Catalyst 91xx, Meraki MR), wireless controllers, transceivers (SFP, SFP+, SFP28, QSFP+, QSFP28, X2), direct attach cables, stacking / console cables, power cords, fans, rack kits, IP phones, UCS servers, UCS RAID controllers, network cards, memory, drives and CPUs. Meraki parts (`…-HW`, `MA-…`) get the brand Cisco Meraki. In eBay's category panel it picks the suggestion that fits the type (Network Switches, not Switch Modules); if eBay offers none, it takes eBay's top computer-part suggestion and flags it |
| Condition | Used, description `Excellent - Refurbished` |
| Item specifics | RAM: Brand, Type, Capacity per Module, Total Capacity, Number of Modules, Bus Speed, MPN (custom value). Drives: Brand, Storage Capacity, Interface, Rotation Speed, Form Factor, Drive Type, Cache, Type (only if eBay offers "Internal Hard Drive"), MPN. CPUs: Brand, Product Line (e.g. Intel Xeon), Processor Model (E5-2620 v3), Clock Speed, Number of Cores, Number of Threads, Socket Type, MPN; ones eBay's form doesn't have are skipped (they're still in the description). Cisco / network parts: Brand, Model (the part number), MPN, plus Number of Ports (switches, routers, firewalls), Form Factor, Wavelength and Connector Type (transceivers), Wattage or Output Power (power supplies), each only if the spec says it and eBay's form has the box. Only what the spec supports; anything else is left blank |
| Description | The fixed layout: title, condition, one-line summary, Specifications list, "Please message if you require an actual photo of the item" |
| Price / Qty | Your £ price and quantity, Buy It Now |
| Photos | None |

Brand comes from the part number: Intel for CPU sSpec codes (`SR207`, `SR1XS`, `SLBV7`), Dell (e.g. `MMRR9`), HP (`726719-B21`), Cisco (`UCS-…`),
IBM (`46W0798`), Lenovo (`4X…`), plus Samsung, Micron, SK Hynix, Kingston, Seagate, WD,
HGST and Toshiba part numbers. Type it in the Brand box to override.

**Warnings**: RAM marked `PC4-…E` is ECC unbuffered. If the module is 4R, or the part is
actually registered or load-reduced, the popup warns that the title may need R or L. It
never changes your title.

## Files
- `parse.js`: turns the line into title, category, specifics and description (tests: `node test-parse.js`)
- `content.js`: fills the eBay pages
- `popup.html` / `popup.js`: the paste box, preview and progress
- `capture.js`: the page-layout snapshot for fixing
- `background.js`: real mouse & keyboard (ebay.co.uk only)
