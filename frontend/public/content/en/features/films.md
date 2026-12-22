# Film inventory

The section helps you keep track of physical film rolls: how many, which ones, and until when.

![Films](images/films-list.png)

## What you see on the screen

At the top — a **dashboard by format**. For each format (135, 120, sheet, etc.) that you have films in, it shows:

- Total rolls of this format
- Of them, color and B&W
- Total value

Below — **warnings**:
- **Running low** — films with 2 or fewer rolls left
- **Expiry date** — films that are expired or expire within the next 30 days

Below the warnings — a table of all films (cards on mobile). The film name leads to the knowledge base card (or to the create form if no card exists yet), and hovering shows its note.

## Adding a film

Click **“New entry”** (or “New” on mobile).

![Film form](images/films-form.png)

Fill in:

- **Name** — with autocomplete from the reference (400+ films). For example: “Kodak Tri-X 400”.
- **ISO** — the nominal speed.
- **Format** — 135, 120, 220, sheet, etc.
- **Frames per roll** — the nominal figure: 36 or 24 for 135, 12 or 16 for 120;
  sheets for sheet film (optional). The value is carried into the scan draft.
- **Film type** — negative / reversal / slide.
- **Color** — color / B&W.
- **Quantity** — how many rolls you have.
- **Expiry date** — month and year, as printed on the box (MM/YYYY). The film
  is considered valid through the end of that month, no day is needed.
- **Price per roll** — for value tracking (optional).
- **Notes** — e.g. “kept in the fridge”, “bought on sale”.

## Using a roll

When you develop a roll, click **“Minus”** in the table row (or in the card on mobile). The quantity decreases by 1.

If it was the last roll, the record is removed from the catalog. If you wrote off the wrong film, add it again.

Writing off a roll can create a **scan draft** right away — a checkbox in the
confirmation dialog (checked by default). Clear it when the roll was not used for
shooting: given away, damaged, written off by mistake — and no draft is created.

The draft appears as a row above the catalog list with a “Draft” badge: the
“Complete” button opens the form with the film already filled in — together with
the **film format** and **frames** (if you set them in the stock). Frames stay
editable: fewer were shot than the nominal figure. Set the camera, location and
the rest; the draft disappears after saving. A draft never takes a sheet number,
so numbering and labels do not shift.

## Filters

![Film filters](images/films-filters.png)

The “Filters” button opens a panel:

- **Search** — by name
- **Format** — 135 / 120 / sheet (multi-select)
- **Type** — negative / reversal / slide (multi-select)
- **Color** — color / B&W (multi-select)
- **ISO** — multi-select by sensitivity (100, 400, 800…)
- **Quantity** — “from” and “to”
- **Expiry date** — “from” and “to” month (MM/YYYY)

Changes in the panel are a draft: they apply when you press **“Apply”** (or `Enter` in the search field). **“Reset”** clears both the panel and the list. When filters are applied, badges of active filters appear below the panel and can be removed one by one.

Applied filters, the search query and pagination (page and page size) are kept: returning from the film form or reloading the page opens the same filtered list. The link can also be shared.

## Excel export and import

- **Export to Excel** — downloads all films (respecting the current filters) as an XLSX file.
- **Import from Excel** — loads films from an XLSX file. The import dialog has a
  **Download template** button. Two modes: **Append** (existing films are skipped by name)
  and **Replace all** (current films are deleted first).
- Excel column headers are **always English**; use the downloaded template
  so the file imports correctly.

## Email notifications

If you enable notifications in the profile, the app will send:

- **A write-off email** — how many rolls are left and the expiry date
- **A daily digest** (at a convenient time) — total films, what is running low, what is expiring

The digest time is configured per user, in your time zone.

[Home](../about.md)
