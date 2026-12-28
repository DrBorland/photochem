# Knowledge base

The **Knowledge base** is your personal photographer's reference: cameras, lenses, developers, films and labs you work with. Cards keep specifications, personal experience, a rating, tags and notes — everything you usually have to recall before a shoot, a development session or a purchase.

![Nikon FM2 camera card](images/knowledge-camera-form.png)

For example, the Nikon FM2 card records the brand, mount, serial number, condition, purchase date and price, rating, tags and a note about servicing.

## Why it is useful

- **Remember your own experience.** Which film pushes well, which developer gives soft shadows, how a particular camera behaves.
- **Find things quickly.** Instead of scrolling through old entries, filter films by ISO and stock on hand, or find a favourite lens by tag.
- **Do not type names twice.** Everything that already appears in the scan catalog, recipes and drafts shows up in the lists automatically. A card only adds information to that row.
- **Keep names tidy.** If the same item was written in two ways, you can merge the card with the history spelling, merge any two rows by hand, or update related records while renaming.

## Sections

| Section | What the card keeps | What the list shows |
| --- | --- | --- |
| **Cameras** | Format, brand, mount, production years, serial number, status, condition, purchase date and price, rating, tags, notes | How many shoots the camera was used for, first and last use, status, condition, price and note |
| **Lenses** | Type (prime or zoom), focal lengths, aperture, brand, mount, production years, status, condition, price, rating, tags, notes | Main specifications, number of shoots, use dates, status, condition and price |
| **Developers** | Notes (formula, dilution, observations), rating, tags | How often the developer appears in scans, drafts and recipes; the note and rating once the card is filled in |
| **Films** | Nominal ISO, colour type, film type, notes, rating, tags | ISO, colour and type, use in scans and recipes, stock remaining by format |
| **Labs** | Address, website (URL), rating, tags, notes | How many scans and drafts were made at the lab, address, website, rating and note |

All five sections are shown as a table on desktop and as cards on a narrow screen. Clicking a name opens the record view page, the pencil edits it; history-only rows have a **“Fill in”** button that opens the create form.

### Cameras

![Camera list](images/knowledge-list.png)

The camera table immediately shows how many shoots a camera has, its first and last appearance in the catalog, its status, condition, price and note. Above the table there is a summary of saved cards: how many cameras in total, how many are in use, borrowed, on the wishlist, and how much was spent. Sold gear, wishlist items and borrowed gear are not included in “Spent”.

Statuses help sort your gear: **in use**, **borrowed**, **wishlist**, **sold**, **not working**. A camera also has a film format, mount and production years — handy for filtering.

### Lenses

![Lens form](images/knowledge-form.png)

A lens can be marked as a **prime** or a **zoom**. A prime has one focal length; a zoom has a range (for example, 28–105 mm), and its aperture may be constant or variable (f/3.5–4.5). In the list this is shown briefly: “85 mm · f/1.8” or “28–105 mm · f/3.5–4.5”.

### Developers

![Developer list](images/knowledge-developers.png)

A developer card is small: name, notes, rating and tags. There are no separate fields for the formula and dilutions yet, so notes are the natural place for them. For example:

- “D-76, 1+1 — 11:30 for HP5 Plus 400 at 20 °C”;
- “Rodinal 1+50 — contrasty, grainy, great for 120 and sheet film”;
- “DD-X — soft shadows, for push up to 1600 I extend the time from the Ilford table”.

Search also looks through notes, so the right formula is easy to find even when it does not fit in the name.

![Developer form](images/knowledge-developer-form.png)

### Films

![Film list](images/knowledge-films.png)

Besides notes, rating and tags, a film card has a **nominal ISO**, **colour type** (B&W or colour) and **film type** (negative, reversal, slide). The list shows them as icon chips, with stock remaining by format underneath. This is handy when you need to see at a glance what you have for a particular shoot.

![Film form](images/knowledge-film-form.png)

### Labs

The **Labs** section keeps the address, website (URL), rating, tags and notes for the labs that appear in scans. A lab name from the scan catalog or drafts shows up in the list automatically; if there is no card yet, it can be filled in with one click. Hovering over a lab name in the catalog opens a mini card with the address, website and note, and clicking opens the record view page.

![Lab list](images/knowledge-labs.png)

![Lab form](images/knowledge-lab-form.png)

![Lab record view](images/knowledge-lab-detail.png)

## History and cards

Rows in the lists come from two sources:

- **History** — names from the scan catalog (cameras and lenses), and from scans, drafts and recipes (developers and films); labs come from the lab field in scans and drafts.
- **Cards** — what you have saved in the knowledge base.

The app compares names ignoring case and extra spaces: “Nikon FM2” and “nikon  fm2” are the same row. If a name exists only in history, the row still appears in the list — marked **“from history”** and with a fill-in button. On cameras and lenses it is called **“Fill in”**; on developers and films it is a plus icon. Click it to create a card with the name already filled in.

If you correct or delete a record in the catalog, the derived row changes or disappears. A saved card stays even when there are no history records left — it can only be deleted manually. Film stock alone does not create a knowledge base row: stock is attached to a film row when the film already exists in history or has a card.

## Record view page

Clicking a camera, lens, developer, film or lab name opens the record view page. It gathers all specifications, Markdown notes, rating, tags and usage, with links to the catalog, recipes and stock. The page has **“Edit”** and **“Back”** buttons; going back returns to where the card was opened from — the catalog, a recipe, stock or a list — keeping the selected filters.

![Record view page](images/knowledge-detail.png)

If a record has no card yet (it exists only in history), the link opens the create form with the name already filled in. After saving, the new card's view page opens.

All links from the scan catalog, recipes and film inventory lead to the exact card, not to a list search — so similar names such as “Nikon FE2” and “Nikon FE2 black” no longer get mixed up. Hovering over such a name opens a mini card with key specifications, rating, tags and the note, plus an “Open card” link.

## Filling in a card

1. Open the section you need: **Cameras**, **Lenses**, **Developers**, **Films** or **Labs**.
2. Find the history row and click the fill-in button in the row — or create a new card with **“Add”**.
3. Fill in what matters to you. The only required field is the **name**; everything else can be added gradually.
4. Save the card.

If you enter a name for which a card already exists, the app asks you to correct the error — no duplicate is created. For a history row, simply use the fill-in button.

### Parsing the name

Cameras and lenses have a magic-wand button next to the name — **“Fill fields from the name”**. It saves typing specifications by hand:

- for a **camera**, only the **brand** (the first word) is filled from the name — still check and add the format, mount and production years yourself;
- for a **lens**, focal lengths, aperture and type are recognised: for example, “Nikon Nikkor 85mm f/1.8” gives 85 mm, f/1.8 and “prime”, while “Canon FD 28-70mm 3.5-4.5” gives 28–70 mm, f/3.5–4.5 and “zoom”.

The button overwrites fields that are already filled, so check the result after clicking. If the name is unusual and nothing was recognised, just fill the fields in by hand.

### Rating, tags and notes

Every card has the same common fields:

- **Rating 1–5** — your personal assessment: how much you like the item and how much you trust it in use.
- **Tags** — short labels. Add them one at a time: `Enter` or a comma adds a tag, the cross on a chip removes it. Duplicates are not created and case does not matter.
- **Notes** — free text with Markdown support. Put a formula, observations, a link to the manual or the purchase story here. Markdown is rendered in lists, on the record view page and in the preview under the textarea.

## Search and filters

Filters help narrow the list quickly. Changes in the panel are a draft: they apply with **“Apply”** (or `Enter` in the search field), while **“Reset”** clears everything. Active filters appear as chips that can be removed one by one. The summary below the panel is recalculated for the filtered rows. Search, filters and the selected page are kept when you return from a card or reload the page. On a phone the filter panel is collapsed by default — open it with the **“Filters”** button.

### Cameras and lenses

- **Search** — by name and serial number;
- **Brand** and **mount** — searchable multi-select;
- cameras have a **format** (135, 120, sheet, etc.), lenses have a **type** (prime/zoom);
- **status** and **condition** — by the selected values.

### Developers and films

![Developer filters](images/knowledge-developers-filters.png)

- **Search** — by name, notes and tags;
- **Tags** — searchable multi-select;
- **Rating** — stars (1–5);
- **Card** — “Has card” or “History only”: handy for finding what is not filled in yet;
- films additionally have **ISO**, **colour type**, **film type** and **stock** (“In stock”, “Low”, “Expired”, “Out of stock”).

The “History only” filter helps check which names from scans and recipes do not have a card yet. The stock filter is useful before a shoot or a purchase: you can see at once what is running low and what has expired.

The numbers in a row — “Scans”, “Drafts”, “Recipes” — are clickable: they open the catalog or recipes with a filter for this card already applied. Stock remaining chips also lead to the film inventory with the name and format search applied. Links work the other way too: in the scan catalog, camera, lenses, film and home developer names open the matching knowledge base section with a search for that name.

## Film and stock

Stock remaining is shown right in the film row — as separate chips per format: for example, “Format 120 — 2 pcs” and “Format 135 (35mm) — 20 pcs”. There is no overall badge: what matters is the remaining amount for each format. If only one roll is left for a format or the film has expired, the chip is highlighted with a warning colour.

Format belongs to the stock entry, not to the film card. That is why the same Fomapan 100 can be kept in stock as two entries — 120 and 135 — with different quantities; the film card is shared by name. An empty stock adds no chip.

![Film stock on a card](images/knowledge-stock-badge.png)

Characteristics are prefilled in both directions:

- when a **film card** is created from history, ISO, colour and type are prefilled from its stock entry if one exists; the fields stay editable;
- when a **new film is added in the inventory section**, the name autocompletes from knowledge base cards, and ISO, colour and type are filled from the card. Fields you have already edited by hand are not overwritten.

![Prefilled characteristics](images/knowledge-prefill.png)

## Renaming and merging

### If a name reached history with a typo

Open the card and correct the name. The form immediately shows how many records in history and stock use the old name and offers to update them together with the card (the checkbox is on by default). After saving, the name is replaced in related records: scans and drafts, recipes, stock or chemistry — depending on the section. No need to edit every record by hand. Sleeve numbering, labels and chemical usage history stay unchanged.

If you do not want to touch history, clear the checkbox — but then the list may keep two rows: one with the old spelling and one with the new one.

![Offer to update related records](images/knowledge-rename.png)

### If one item is written two ways

When a card name is fully contained in a history name (for example, “Nikon Nikkor 28-105 mm” and “Nikkor 28-105 mm”, or “Maxilab” and “Maxilab, St Petersburg”), the row shows a **“Merge with «…»”** button. One click renames the card and its related records to the history spelling; notes, rating and tags are kept. Useful for tidying up after old records or an import.

If the names are not nested (for example, “Nikkor 85 1.8” and “Nikon 85/1.8”), click the merge button in the actions column (merge icon, tooltip **“Merge with…”**). In the dialog you can filter the list, pick the target row and preview which names will be merged. Related records (scans, drafts, recipes, stock or chemistry) are renamed to the selected name and the rows collapse into one. If both rows have cards, the selected card is kept: empty fields are filled from the source card, notes are appended, tags are combined, and the rating comes from the source if the target had none.

![Merge duplicates dialog](images/knowledge-merge-dialog.png)

![Merging a card with history](images/knowledge-merge.png)

## Excel export and import

The **Export** and **Import** buttons are available in all five sections. They are handy for a backup or moving the reference to another place:

- only **saved cards** of the selected section are exported (history-only rows do not go into the file);
- for cameras and lenses the file contains specifications, condition, purchase and notes; camera/lens ratings and tags are not exported to Excel;
- for developers and films the file contains name, rating, tags and notes, and for films also ISO, colour type and film type;
- for labs the file contains name, address, website (URL), rating, tags and notes;
- the import template has an example row, drop-down lists and instructions; column headers are always English and only the `Name` column is required.

When importing, choose a mode: **Append** — existing cards with the same name are skipped, or **Replace all** — current cards in the section are deleted and recreated. Errors are shown per row and do not stop the remaining rows; if the file has no valid rows, “Replace all” deletes nothing.

![Card import](images/knowledge-import.png)

## Suggestions in other sections

Names from cards and history feed the autocomplete in scan and recipe forms — no need to remember the exact spelling every time. The lab name in the scan form is suggested from cards and history too. If a camera card has a note, it is also shown in the scan form.

## Useful scenarios

- **You got a new film.** Add it to the inventory section to track rolls and expiry dates. Once the film appears in a scan or recipe, its row shows up in the knowledge base and ISO, colour and type come from the stock entry. If you want to record impressions right away, create a card manually.
- **You are preparing for a shoot.** Open “Films” and filter by ISO, colour and stock — you can see at once what is available and what is time to buy.
- **You are tidying up old records.** Fix names on cards with related records updated; if there are two spellings of the same item, use the “Merge with «…»” button in the row or click the merge button in the actions column and pick the other row.
- **You are looking for a favourite developer or film.** Give it a rating and tags (for example, “favourite”, “portrait”, “push”), then filter by stars or tag.
- **You want to move the reference.** Export each section to Excel, then load the files through “Import” in the new place.

[Home](../about.md)
