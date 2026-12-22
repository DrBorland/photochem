# Recipes

![Recipe list](images/devchart-list.png)

A section for keeping a personal collection of development recipes. Each recipe is a combination of a film and a developer with times for different formats.

Film and developer names in the recipe list and recipe card lead to the knowledge base; hovering shows the note from the card.

## What a “recipe” and a “preset” are

It helps to understand the difference:

- **Recipe** — *what* to develop and *for how long*: film, developer, time for each format. Reference data that does not change from run to run.
- **Timer preset** — the *sequence of steps*: developer → stop bath → fixer → wash, with agitation settings. A scenario for the timer.

A recipe can have **one preset**. Without a preset the “To the timer” button is unavailable — the timer does not know what to do. The preset is created automatically when you save a recipe and can be edited manually.

## Creating a recipe

Open the section and click **“New recipe”**.

![New recipe form](images/devchart-form-new.png)

Besides the times and temperature, the “Development conditions” block has the **“Shooting EI”** and **“Push/pull, stops”** fields — they mark the recipe as shot for underexposure (or overexposure):

![Push/pull fields in the development conditions](images/devchart-form-push-fields.png)

Fill in:

1. **Name** — short, for the list. For example: “Tri-X + D-76”.
2. **Film and developer** — start typing; suggestions from the reference appear. Pick from the list or enter your own.
3. **Dilution** — `1+1`, `1+50`, `stock`. If unsure, check the developer instructions.
4. **Film ISO** — the speed the times are given for (usually the film’s nominal ISO).
5. **Process type** — the buttons at the top (B&W, B&W reversal, E-6, C-41). This determines the stages in the timer preset.
6. **Development times** for the three formats. If the time is the same for all, fill in 35 mm only.
7. **Temperature** — 20°C by default for B&W, 38°C for color.
8. **Notes** — your observations, links to sources.

Below you will see a **“Timer stages”** block with a preview of what will be created. If something does not fit, click “Set up in detail” — the recipe is saved and the full timer editor opens.

![Stage preview](images/devchart-form-stages-preview.png)

## Working with the list

![Filters](images/devchart-filters.png)

- **Search** — by name, film, developer
- **Process type** — multi-select pills: B&W / B&W reversal / E-6 / C-41, pick any number
- **Film and developer** — searchable drop-downs filled from your recipes
- **ISO** — multi-select drop-down by nominal recipe sensitivity
- **Push/pull** — multi-select pills: push only / pull only / no note
- **Pagination** — the bar under the list: 20 / 50 / 100 recipes per page or “All”, with the “1–20 of 123” range and the page switch next to it

Filters apply with the **“Apply”** button (or `Enter` in the search field); **“Reset”** clears the selection. Values within one filter are combined with OR, across filters — with AND.

The bottom of the list shows how many recipes were found and which of them are on screen.

Search, filters and the selected page are kept: returning from the recipe form or
reloading the page opens the same filtered list. The link can also be shared.

## Recipe actions

### ▶ Open in the timer

Starts the timer for the recipe. If the times differ between formats, a “Which format are you shooting?” dialog appears — pick the one you are developing. If the time is the same for all formats, the timer starts immediately.

After choosing the format, the “Developer” stage in the timer is recalculated for that time. The other stages (stop, fixer, wash) stay as in the preset.

### Duplicate

Creates an independent copy of the recipe with all fields and **timer stages**. Useful when shooting the same film under different conditions — for example, “Tri-X + D-76 standard” and “Tri-X + D-76 push +1”.

If you change the development time in the copy, the “Developer” stage is synced automatically. The other stages (agitation, stop, fixer) stay as in the original.

### Edit

Edits the metadata: film, times, notes, process type. Timer stages are **not** edited here — open the recipe card and click “Edit stages” for that.

### Delete

Deletes the recipe together with its timer preset, with confirmation.

## Recipe card

![Recipe card](images/devchart-detail.png)

Clicking the name in the list opens the card. Everything about the recipe is shown here:

- **Metadata**: film, developer, ISO, temperature, process type
- **Development times** for each format (or “Universal” if all are the same)
- **Timer stages**: a list with times and agitation settings
- **Notes**

Card buttons:

- **To the timer** — same as ▶ in the list
- **Edit** — edit metadata
- **Copy** — copies the recipe as text to the clipboard (handy for pasting into a chat or note)
- **Edit stages** — opens the timer preset editor. If there is no preset, the button says “Create stages”.

If you delete the preset (the trash icon next to “Edit stages”), the recipe remains, but “To the timer” becomes unavailable until you create the stages again.

## Import and export

- **Export to Excel** — saves all your recipes to an XLSX file. Timer stages are
  stored in the file too, so the export is a complete backup of your recipes.
- **Import from Excel** — loads recipes from an XLSX file. The import dialog has a
  **Download template** button. Two modes: **Append** (recipes with the same name are skipped)
  and **Replace all** (current recipes are deleted first).
- Excel column headers are **always English**; use the downloaded template
  so the file imports correctly.

## Tips

- **Create presets for your workflows.** If you always develop the same way (Jobo, manual inversion, stand) — set the stages once and duplicate recipes.
- **Use notes.** In six months you will not remember why the time is what it is. Write it down: “push +1, 22°C, used DD-X, coarse grain”.
- **Duplicate instead of starting from scratch.** If you already have “Tri-X + D-76 standard” and want “Tri-X + D-76 push +1” — duplicate it and change the time. All other fields and stages are copied.
- **Mark push/pull on the recipe.** The **“Shooting EI”** and **“Push/pull, stops”** fields in the development conditions show in the archive why a time differs from the chart: the list gets a “push +2” badge, and the time itself can be computed in the **Push/pull** calculator tab and saved straight into a recipe.

![Push badge in the recipe list](images/devchart-push-badge.png)
- **The “Push/pull” filter** in the filter panel — “push only”, “pull only” and “no note” can be combined freely — finds recipes shot for underexposure and overexposure in one click.

[Home](../about.md)
