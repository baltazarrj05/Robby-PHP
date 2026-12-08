# 🤖 Robby – Chrome Task Recorder

Teach Chrome a task once, by clicking through it yourself. Robby can then repeat it for any **PPT number** you give it, or for a whole list of them.

It runs as a Chrome extension inside your normal Chrome, so it uses the sites you are already signed in to (e.g. Dynamics 365) and needs no other software.

## Install (one time, about 1 minute)

1. Download this repository (green **Code** button → **Download ZIP**) and unzip it.
2. In Chrome, open `chrome://extensions`.
3. Turn on **Developer mode** (top-right switch).
4. Click **Load unpacked** and select the **`extension`** folder.
5. Click the puzzle-piece icon in the Chrome toolbar and **pin** Robby.

## 1. Record a task ("show it")

1. Open the page where your task starts (e.g. the Sales orders list).
2. Click the Robby icon → **● Record** tab.
3. Give it a name and type a **sample PPT number** you will use while recording.
4. Click **Start recording**. A red "Recording" badge appears in the page.
5. Do the task normally: click, type the PPT number, press Enter, choose dropdowns, and so on.
6. Click **Stop & save** on the red badge.

Each time the sample PPT number appears in what you type or click, Robby saves `{{PPT}}` in its place.

## 2. Run it ("trigger with a PPT number")

1. Click the Robby icon → **▶ Run** tab.
2. Pick the task, paste one or more PPT numbers (one per line), and click **Run**, or press Ctrl+Enter.
3. Robby repeats the task for each number and shows ✔ or ✖ for each one.

## 3. Fine-tune or "tell it" steps

Click **Edit tasks ↗** in the popup to:
- See every step, change typed values, delete steps, reorder them or turn them off.
- **Add steps by hand**: "Click on text…", "Type into field…", "Press key", "Wait", "Wait until text appears", "Open URL".
- Mark a step **Optional**, for a popup that only appears sometimes.
- Add more variables, e.g. `PPT, TRACKING`. When running, each line is then `PPT123, 1Z999…`.
- Export and import tasks as JSON to share them with colleagues.

## Tips
- If a step runs before the page is ready, raise **Pause after (ms)** for that step, or add a "Wait until text appears" step.
- Robby waits up to 15 s (configurable) for each element to appear before reporting an error.
- Run tasks in a tab you're not using: Robby works in the tab that was active when you clicked Run.
