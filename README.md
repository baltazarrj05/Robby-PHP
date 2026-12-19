# 🤖 F&O Procurement Automation (Chrome extension)

Teach Chrome a task once, by clicking through it yourself. The extension can then repeat it for any **PPT number** you give it, or for a whole list of them.

It runs as a Chrome extension inside your normal Chrome, so it uses the sites you are already signed in to (e.g. Dynamics 365) and needs no other software.

> **Sharing with colleagues:** send them `FO-Procurement-Automation.zip`. Step-by-step install instructions are inside it in `HOW-TO-INSTALL.html` (works in Google Chrome only).

## Install (one time, about 1 minute)

1. Download this repository (green **Code** button → **Download ZIP**) and unzip it.
2. In Chrome, open `chrome://extensions`.
3. Turn on **Developer mode** (top-right switch).
4. Click **Load unpacked** and select the **`extension`** folder.
5. Click the puzzle-piece icon in the Chrome toolbar and **pin** the extension.

## Use it like your Claude plug-ins

Press **Alt+Shift+R** (or click the extension icon), leave the task on **⚡ Auto**, type the same thing you'd send Claude and press **Enter**:

| You type | The extension runs |
|---|---|
| `PPT1091351 SO` | SO – DHL Next Day + Release to warehouse |
| `PPT1087587 TO` | TO – DHL Next Day + Release to warehouse |
| `PPT1088769 1221673` (PPT + tracking number) | TO – ByBox pick pack ship (F&O Tracking ID is filled as `ByBox 1221673`) |
| `PPT1094471 TO Z7069078` (PPT + TO + Z/G tracking) | TO – Pick pack ship (Manual; the tracking goes in Pro number and Tracking ID) |
| `PPT1094471 G7069078` (PPT + tracking starting with G or Z) | SO – Pick pack ship (Manual + tracking) |
| `PUK-115046 KDB4T0001I0404T0Q 15:42 SOFIA A 02/12/26` | PO – serial (optional) + tracking/POD, confirm, product receipt |

PO task: the serial goes in **Line details › Product › Tracking dimensions › Serial number**, and the tracking/POD goes in the header **Tracking number**. A serial is one word with at least one digit (e.g. `091226RB`); if the second word has no digit, it's treated as the start of the POD (e.g. `PUK-115046 SOFIA A 02/12/26`). Every typed value is read back, and the run stops if F&O shows something else.

- Paste several lines, even mixed ones. The extension runs them one after another and picks the right task for each line.
- A preview under the box shows which task each line will run and how it was split (PPT, tracking, etc.).
- The extension works in your current tab. If that tab isn't on F&O, it reuses an F&O tab you already have open. It never closes tabs.
- The results show what the extension read off the screen, such as the **wave number** or **product receipt number**. Every run is also saved in the **Run log** (clock button in the popup), which you can download as CSV. This replaces your release log.
- If a step fails, the extension stops and tells you which step and why, instead of forcing it.
- **Real mouse & keyboard** (on by default, like Claude in Chrome): Dynamics 365 ignores simulated clicks on grid links and some fields, so the extension clicks and types the way a person does. While a task runs, Chrome shows a bar saying the extension *"started debugging this browser"*. That bar is expected; leave it open. It goes away when the run ends. If you click *Cancel* on it, the extension falls back to simulated clicks.
- **You can watch it work**: a blue pointer moves to each button or field, a box highlights what it uses, and a bubble shows what it types (e.g. `⌨ DHL-DHLN`). A bar at the bottom of the page shows the step and has a **■ Stop** button. To run faster without the animation, untick *Show the pointer and each step on the page* in the popup.

### ⚠ First run of each starter task

The 5 starter tasks are built from the steps in your plug-ins. They find buttons and fields by their on-screen names (Header, Mode of delivery, Save, Release to warehouse…), not by screen positions. They have not been tried on the real F&O yet. Run each one once on a real ticket and watch it. If a step misses:
- open **Edit tasks**, fix that step (change the text or label it looks for, add a pause, or mark it *Optional*), **or**
- simply **record** that routine yourself (see below) and give it the same auto-pick pattern. A recording of your own clicks is the most reliable option.

## Record your own task ("show it")

1. Open the page where your task starts.
2. Click the extension icon → **● Record** tab. Name the task, and type a **sample PPT number** (and optionally a sample tracking number).
3. Click **Start recording** and do the task normally, then click **Stop & save** on the red badge.

Anywhere the sample values appear, the extension saves `{{PPT}}` / `{{TRACKING}}` in their place. Clicking a link in a grid row that contains the PPT number is saved as "the link in the row with {{PPT}}", so it finds the right row next time even if the list order changes.

## Fine-tune or "tell it" steps (Edit tasks)

- **Auto-pick pattern**: what input selects this task. The example box shows live whether it matches.
- Steps can be edited, reordered, turned off, marked *Optional* (e.g. a dialog that only appears sometimes), or given a pause.
- Steps you can add by hand: click on text, type into a field, press a key, wait, wait until text appears, open a URL, **click link in the row with {{PPT}}**, **set a Yes/No switch**, **read text into the result** (e.g. the wave number), and **if a field is already X, skip steps** (e.g. Mode of delivery already DHL-DHLN).
- Export and import tasks as JSON to share them with colleagues.

## When a step fails ("Could not click …")

1. Open the **Run log** (clock button in the popup). Next to the failed run, click **Copy report** and paste it to Claude, or click **Screenshot** to see the page at the moment it stopped, plus the buttons and tabs that were visible.
2. In F&O, get the page to where that step should happen. For example, open the order by hand.
3. Open **Edit tasks** (sliders button in the popup), select the task, and click the **target** button (re-teach) on the failed step. F&O comes to the front with a purple banner. Click the element that step should use. The click is only recorded, not performed.
4. Click the **play** button (run from here) on the same step to run the task from there on the page as it is now, and check that it carries on.

## Resume (SO pick pack ship, TO pick pack ship, TO ByBox, PO)

Restarting these from the top would repeat something that can't be undone, once a run has got past **Generate picking list** (SO pick pack ship, TO pick pack ship, TO ByBox) or **Confirm** (PO). If one of them fails after that point, the popup and the Run log say *"Already past … – don't restart"* and show **Resume from step N**. Fix whatever is on the F&O screen if needed, then click Resume: it carries on from the failed step (from the tab click just before it), with the values the first try had read, such as the TO number. Typing the same line again shows a warning first. For other failures, just run the line again.

## Safety and privacy

- **Works only on Dynamics 365.** Chrome only lets the extension read, record, click or type on `https://….dynamics.com` pages. On every other website it is not loaded at all.
- **Real mouse & keyboard only on F&O.** It is switched on only for a Dynamics 365 tab, only while a task runs, and it stops at once if the tab leaves Dynamics 365. Chrome's "started debugging this browser" bar shows when it is on.
- **Tasks can't send you elsewhere.** An *Open URL* step (including in an imported task file) is refused unless it points to Dynamics 365.
- **Passwords are never recorded.** Password, card-number and one-time-code fields are skipped while recording.
- **Nothing leaves your PC.** The extension makes no internet requests. Tasks, the run log and failure screenshots stay in this Chrome profile. *Clear* in the Log deletes the log and its screenshots. Only the last 30 failure screenshots are kept.
- **Web pages can't control it.** Only the extension's own popup, editor and log can start runs or change tasks.
- **Data stays in your hands.** **Export** writes your tasks (steps only, no passwords) to a file you choose. **Copy report** puts a report on your clipboard, which may include order numbers and F&O page names. Share it only where that is OK.
