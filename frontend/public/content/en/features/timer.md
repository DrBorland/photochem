# Development timer

A multi-stage timer that guides you through the whole development process.

## Quick start

If you are developing from a recipe: open **“Recipes”** → click **“To the timer”** → choose the format → check the stages and click **“Start the process”**.

If you do not have a recipe at hand: open **“Development timer”** in the menu, choose the process type, set up the stages and start.

## How it works

The timer goes through all the stages you have configured in sequence (developer → stop → fixer → wash). At every stage:

- Time is counted down
- Visual and sound cues mark the start and end of agitation
- It moves to the next stage automatically (or on a button press)

![Timer main screen](images/timer.png)

Next to the process type there is an **“i”** button: it opens a short description of the selected process.

## Two ways to start

### From a recipe

The most common scenario. Open a recipe in the “Recipes” section and click **“To the timer”**.

If the recipe has different times for different formats, the app asks which format you are developing (35 mm / 120 / sheet). The “Developer” stage is recalculated for the chosen time.

![Format selection dialog](images/timer-format-modal.png)

If the time is the same for all formats, the timer starts immediately without asking.

### Manually

Via “Development timer” in the main menu. Choose the process type (B&W / B&W reversal / E-6 / C-41), set up the stages and click “Start the process”. This is handy when you want to use your proven workflow without tying it to a specific film.

## Setting up the development process

![Timer setup screen](images/timer-setup.png)

Each process type offers a standard set of stages:

- **B&W** — developer → stop bath → fixer → final wash
- **B&W reversal** — developer → stop → first fixer → wash → bleach → re-exposure → second developer → second fixer → wash
- **E-6 (slide)** — first developer → wash → reversal bath → color developer → pre-bleach → bleach → fixer → wash → stabilizer
- **C-41 (negative)** — developer (rotary) → bleach → wash → fixer → wash → stabilizer

You can enable or disable stages and change their durations. Enabled stages are highlighted with a blue switch.

## Saving a preset

In the setup screen, next to **“Start the process”**, there is a **“Save as...”** button. It opens a dialog where you can:

- save the current stages as a **new personal preset** (the default name is “My preset”);
- when the timer was opened from a recipe, **update that recipe's preset** with the current stages (the 135/120/sheet times in the recipe itself are not changed).

After saving, the setup screen stays open, so you can start the process right away.

Saved personal presets are opened with the **“My presets”** button next to the process type selector. The dialog shows the preset stages with their times and agitation parameters (like in a recipe card) and auto-advance; from there you can **load** a preset into the form, **rename it quickly** (the pencil icon next to the name) or **delete** it. The button is visible to signed-in users.

![Saving a preset](images/timer-save-preset.png)

![My presets](images/timer-presets.png)

## Agitation settings

![Stage card](images/timer-stage-agitation.png)

The main feature of the timer is flexible agitation for every stage. Three modes are available:

### Standard (periodic)

The most common mode. Four parameters are configured:

- **First agitation** — starts immediately when the stage begins. Usually 30 sec.
- **Interval** — how often to repeat agitation (for example, every 60 sec).
- **Duration** — how long each agitation lasts (for example, 10 sec).
- **Final** — agitation during the last N seconds of the stage (for example, 15 sec).

Example: first 30 sec, interval 60 sec, duration 10 sec, final 15 sec. That means: poured the developer → agitated for 30 sec right away → pause → at 90 sec another 10 sec → pause → at 150 sec another 10 sec → and so on, with the last 15 sec agitated intensively.

### Rotary (continuous)

For processors such as Jobo. Agitation runs continuously through the whole stage. No duration setting is needed — it always matches the stage.

### No agitation (stand development)

The solution stands still. Useful for a pre-soak or stand development.

## Temperature correction

![Temperature correction panel](images/timer-temperature-panel.png)

If you develop at a non-standard temperature (usually 20°C for B&W and 38°C for color), the “Temperature correction” panel lets you:

1. Enter your temperature (the recipe value by default)
2. See a preview of the recalculated developer time
3. Apply the correction to all stages or only to the developer

The recalculation uses the Q10 formula: Q10 = 2.0 for B&W and 1.5 for color processes. This means that a 10°C increase halves the development time for B&W or reduces it by 1.5× for color.

**Important:** the correction is always calculated from the original preset values, not from a previous correction. To go back to the original times, click “Reset”.

By default **only the developer** is corrected. The “Apply to all stages” checkbox extends the correction to the stop bath, fixer and wash — usually not needed, but useful for fully synchronized processes.

## While the timer runs

- **Sound cues** mark the start and end of agitation — you will hear when it is time to invert
- The screen shows **“Agitate the solution!”** with a visual indicator
- **The device screen stays on** during the run — if you put the phone nearby, it will not go dark
- **The timer does not drift in the background** — if you switch tabs, you see the actual remaining time when you come back
- **Progress is saved in the browser** — if the tab is closed or reloaded by accident, returning to the timer offers **“Continue process”** from the saved stage (or starting over); the time catches up from the start and pause timestamps
- **The progress bar** shows the current stage and the overall progress

## Protecting against an accidental exit

While the process is not finished, the app tries not to lose the countdown:

- following any menu link, the browser “Back” button and closing or reloading the tab bring up the question “Development in progress. Abort the process and leave?”;
- the default choice is to **stay** — “Abort and leave” has to be clicked deliberately, and `Esc` simply closes the question;
- after the last stage the timer returns to the setup page without asking: the process is already finished.

Forms are protected in the same way: if you entered something and did not save it (a scan, a film, a chemical, a gear card, a recipe, editing/creating timer stages), leaving the page asks for confirmation.

## Auto-advance

![Auto-advance](images/timer-auto-advance.png)

When auto-advance is enabled, there is a countdown pause between stages (for example, 5 seconds). You can **pause** it if you are not ready — for example, you spilled the solution or need to step away. Click “Pause auto-advance”, then “Continue” when you are ready.

## Push/pull correction

![Push/pull correction](images/timer-push-pull.png)

On the running timer screen, next to the temperature correction, there is a **“Push/pull: time correction”** card: enter the stops (positive — push, negative — pull) and the factor per stop (1.3 — gentle, 1.4 — normal, 1.5 — strong). Only the developer stage is recalculated; both corrections — temperature and push — are computed from the original times, so they do not cancel each other.

[Home](../about.md)
