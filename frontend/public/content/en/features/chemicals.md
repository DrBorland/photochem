# Photo chemistry inventory

A section for tracking chemistry with a unique stock-control system.

![My chemicals](images/chemicals-list.png)

## Two accounting types

When adding a chemical you choose an accounting type. This is important to understand before you start.

| What you have | Accounting type | How it is written off |
| --- | --- | --- |
| Powder, concentrate, fixer, stop bath | Volume | Enter the used volume — ml or l |
| A ready working solution designed for N films | Capacity (uses) | One click — minus one use |

### Volume

For powders, concentrates, fixers, stop baths. You write off an **exact volume** (for example, 100 ml), and the system subtracts it from the remaining amount.

Example: you have 1 litre of D-76 stock. Developed a film — wrote off 300 ml. 700 ml (70%) remain.

### Capacity (uses)

For working solutions designed for N films. You do not measure millilitres — just click “Use”. The system counts **1 use**, and the capacity decreases by 1.

Example: mixed 1 litre of D-76 1:1 — per the instructions it is enough for 10 films. Set the maximum uses to 10. Developed the first film — clicked “Use”, 9 of 10 left (90%). And so on.

## What you see on the screen

At the top — a **dashboard by chemistry type** (developers, fixers, stop baths, etc.). For each type it shows:

- How many items
- Of them, volume and capacity
- Average remaining percentage across all items

Below — **warnings**:
- **Running low** — less than 15% left
- **Expiry date** — expired or expiring within the next 30 days
- **Exhausted** — volume accounting at 0, or capacity accounting reached max uses

## Adding a chemical

Click **“Add”** in the section header.

![Chemical form](images/chemicals-form.png)

Fill in:

- **Name** — for example, “D-76”.
- **Brand** — Kodak, Ilford, Foma, etc. (optional).
- **Chemical type** — developer / fixer / stop bath / other. The list is a shared reference with separate Russian and English names, so you see it in your interface language.
- **State** — powder / liquid / concentrate.
- **Accounting type** — volume or capacity.
- **Quantity** and **unit** — ml, l, g, kg.
- **For capacity accounting**: maximum uses, current uses, manufacturer recommendation.
- **Expiry date**, **storage location**, **storage conditions**.
- **Price**, **purchase date** — for value tracking.

## Using a chemical

The **“Minus”** button in the table row. A dialog opens:

![Usage dialog](images/chemicals-use-modal.png)

- **For volume accounting**: enter the volume (for example, 300 ml); the system subtracts it.
- **For capacity accounting**: just confirm — one use is counted.

Optionally you can specify a **process type** (“film development”, “fixing”) — it goes into the usage history.

## Filters, export and import

![Chemical filters](images/chemicals-filters.png)

- Search, filters by type, state, accounting type and expiry status
- **Export to Excel** — downloads all chemicals (respecting the current filters) as an XLSX file
- **Import from Excel** — loads chemicals from an XLSX file. The dialog has a **Download template**
  button. Two modes: **Append** (existing chemicals are skipped by name) and **Replace all**
  (current chemicals are deleted first). The chemical type must exist in the reference — it is
  matched by the Russian or English name.
- Excel column headers are **always English**; use the downloaded template.
  The chemical type is matched by its name in the reference list.

Applied filters, the search query and pagination (page and page size) are kept:
returning from the chemical form or reloading the page opens the same filtered
list. The link can also be shared.

## Email notifications

- A write-off email when a chemical is used
- A daily digest — what is running low (<15%), what is expired

[Home](../about.md)
