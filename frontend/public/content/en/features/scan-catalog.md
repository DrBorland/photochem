# Catalog

The catalog is designed to organize your physical negative archive and give quick access to digital copies.

![Catalog](images/scans-list.png)

## The idea

You have sleeves with negatives numbered by hand, and folders with digitized scans in the cloud (Google Drive, a personal NAS, etc.).

The catalog lets you:

- Give each sleeve a **unique number** (for example, “#42”)
- Record metadata: camera, lens, film, development details
- Attach a **link to the cloud folder** with scans
- **Print a QR label** to stick on the sleeve

After that, point your phone at the QR code on the sleeve and land right in the cloud folder with the scans. No need to remember the number or where the files live.

## Adding an entry

Click **“New entry”**.

![Scan form](images/scans-form.png)

Fill in:

- **Shooting date** — when the photos were taken (not when they were scanned).
- **Location** — where you shot.
- **Camera** — with autocomplete from your previous entries.
- **Film** — with autocomplete.
- **Film format** — 135, 120, sheet, etc. Optional: a draft brings it along.
- **Frame count** — how many frames were actually shot; sheets for sheet film.
  A draft brings this one along as well.
- **EI (ISO)** — the speed you actually shot at: the film ISO at box speed, a
  tested value for expired film or EI for push/pull (1600 with ISO 800 is
  push +1). Optional; empty means not specified. You can enter the nominal
  ISO too when shooting at box speed.
- **Lenses** — you can add several, comma-separated (for example, “Helios 44-2, Jupiter 8”).
- **Development** — home or lab.
  - For home: developer, dilution, time
  - For lab: the lab name
- **Link to scans** — a URL of the cloud folder
- **Comments** — notes

The catalog number is assigned automatically (the next one in order).

Under the film name the list shows the format and the frame count — you can read
the catalog without opening a card.

The **camera**, **lenses**, **film** and **home developer** names in the catalog
are clickable: they open the knowledge base card (or the create form with the name
filled in when no card exists yet). Hovering shows the note from the card. The lab
name stays plain text.

## Copying an entry

If you shot similar frames with the same camera and film — click **“Copy”** in the row. The create form opens prefilled from the original. Change the date and location, then save. Faster than filling everything from scratch.

## Drafts

Writing off a roll can create a draft — a card that still has to be completed.
The **“Create a scan draft”** checkbox sits in the write-off confirmation
(checked by default): clear it when the roll was not used for shooting — given
away, damaged, written off by mistake — and no draft is created.

A draft is the same catalog entry, just without a sheet number. Drafts are
shown as **rows in the common catalog list**, always on top, with a “Draft”
badge instead of a number, and carry all the same fields: date, location,
camera, lenses, film, format, frames, EI (ISO), development, link and comments.
Filters and search apply to them just like to entries; drafts are counted and
paginated together with entries (if there are more drafts than rows per page,
they continue on the next page).

- The **pencil (“Complete”)** opens the scan form with the fields prefilled. The
  draft is deleted automatically after saving.
- **Copy** on a draft opens the form with the same fields (the date becomes
  today): save it as a new scan or as another draft — handy when you shot
  several rolls of the same film.
- The **trash** button removes a draft you no longer need.
- You can also create a draft by hand: the new-entry form has a **“Save as
  draft”** button (only the film and the date are required). When the form was
  opened from a draft, that button saves the changes into it without completing
  the catalog card.
- A draft **never takes a sheet number**, so numbering and labels do not shift.
- Drafts are **not exported to or imported from Excel**. Import (including
  “Replace all”) touches only catalog entries — drafts stay. Labels for drafts
  are not printed until they are completed.

## QR labels

![QR label](images/scans-label.png)

The most useful feature of the catalog. Click **“Labels (N)”** under the filters — a PDF with label strips is generated for printing. It prints the entries matching the current filter (not just the current page), ordered by catalog number; drafts are not printed because they have no number yet. The range from the yellow renumbering warning is printed regardless of the filters.

Each label contains:

- **Date** and **catalog number** (for example, “15 Mar 2025 · #42”)
- **Location**, **camera**, **lenses**, **film**
- A **QR code** with the cloud link (if specified)

The format is **eTone** — long narrow strips that fit into a sleeve so the edge sticks out. Print on plain paper, cut out and insert into the sleeve pocket.

**How to use it:**

1. Scanned the film and uploaded the scans to a cloud folder
2. Created an entry in the catalog and pasted the folder link
3. Printed the labels and stuck them on the sleeves
4. Six months later, take a sleeve — point your phone at the QR code — the scans folder opens

## Filters

![Scan filters](images/scans-filters.png)

- **Search** — by location, camera, film, developer, lab, comments
- **Multi-select filters**: film, film format, EI (ISO), camera, lens — you can
  pick several values (OR inside a filter, AND between filters)
- **Development type** — a single option, **dates** — a range
- **Entries per page** — in the bar under the catalog: 20 / 50 / 100 / all

Filters affect the list (drafts included) and label printing. Excel export and
import always work with the whole catalog and do not include drafts.

Applied filters, the search query and pagination (page and page size) are kept:
returning from the entry form or reloading the page opens the same filtered list.
The link can also be shared. Chips under the filters remove a single value
immediately.

## Pagination and catalog numbers

Large catalogs are split into pages — 20 entries by default; in the bar under the catalog you can switch to 50, 100 or show everything. The same bar shows the range of visible entries (“1–20 of 123”) and the page switch — identical in every section of the app.

Catalog numbers are recalculated automatically by shooting date. When deleting an entry or importing a catalog the numbering can shift — the app tells you which label numbers have changed and reminds you to reprint those labels.

## Excel export and import

- **Export the catalog to Excel** — downloads all entries as an XLSX file. Filters do not apply; drafts are not included.
- **Import from Excel** — loads entries from an XLSX file; the dialog has a **Download template** button.
  The catalog number is not entered in the file — it is recalculated automatically by chronology.
  Two modes: **Append** (old entries are kept, duplicates are not filtered) and **Replace all**
  (the whole current catalog is deleted and recreated from the file).
  Drafts are not part of Excel and are not deleted by import.
- Excel column headers are **always English**; use the downloaded template.

![The EI field on a scan](images/scans-form-ei.png)

- The **“EI (ISO)”** field on a scan records the speed you actually shot at:
  the film ISO at box speed, a tested value for expired film (ISO 100 at 25 → `25`)
  or EI for push/pull (1600 with ISO 800 is push +1). Empty means not specified.
  The catalog shows it under the development type, and it is exported to XLSX as `EI`.

[Home](../about.md)
