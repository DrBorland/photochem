# About the “Photochem” project

The project was born from the idea of building a handy personal tool that makes working with analog photography easier.  
It brings together a personal development recipe library, calculators and a film organizer to manage your materials efficiently.

![Main screen](images/about-main.png)

From any main page the **?** icon next to the heading opens the matching help article.

## What is available without registration

You can try the core tools right now without creating an account:
- **Development timer** — in manual mode, with stage setup
- **Calculators**
- **This help**

*Registration is required to save recipes, keep a catalog (films, chemicals, scans) and receive notifications.*

## Interface language

The interface and this help are available in **Russian** and **English**. The switch is in the navbar and on the profile page; the choice is stored in the profile and applied to API errors, emails and dashboard labels.

## Features

### Development recipes
[Main article](features/devchart.md)

- A personal recipe collection: “film + developer + dilution” with times for different formats
- Four process types: **B&W**, **B&W reversal**, **E-6 (slide)**, **C-41 (negative)**
- Every recipe can be linked to a **timer preset** — a ready-made set of development stages
- Duplicating recipes
- Search and filters by film, developer and process type
- Autocomplete for films and developers from the reference (400+ films, 200+ developers)

### Catalog
[Main article](features/scan-catalog.md)

- Track scans linked to your physical negative archive
- Keep hyperlinks to film scans (for example, in your personal cloud storage)
- Store information about the camera and the lenses used
- Separate home and lab development
- **Generate and print QR labels for sleeves (eTone format)**
- Search and filtering across the catalog

### Knowledge base
[Main article](features/knowledge.md)

- Personal cards for cameras, lenses, developers and films: characteristics, notes, rating and tags
- Lists combine scan, draft and recipe history — nothing to type twice
- Every record has a view page with Markdown notes, usage and links to the catalog, recipes and stock
- Renaming updates related records and stock; drifted cards merge in one click
- Film cards show stock on hand by format, and characteristics prefill in both directions
- Camera and lens specs can be filled from the name (“Nikon Nikkor 85mm f/1.8”)

### Film inventory
[Main article](features/films.md)

- A full catalog of the films you have with a breakdown by format
- Roll quantity tracking with the remaining amount per format
- Expiry date control
- Cost tracking (film value, total investment)
- Excel (XLSX) export and import of the catalog

### Photo chemistry inventory
[Main article](features/chemicals.md)

- A chemistry catalog grouped by type
- **Two tracking modes**: volume (for powders and concentrates) and capacity (for working solutions)
- Expiry dates and storage locations
- Cost tracking (chemistry value, total investment)
- Excel (XLSX) export and import of the catalog

### Universal development timer
[Main article](features/timer.md)

A multi-stage timer that guides you through the whole development process:

- Stage setup: developer, stop bath, fixer, rinse, etc.
- **Flexible agitation settings** for every stage (standard, rotary, no agitation)
- **Temperature correction** with Q10 recalculated right in the launch form
- Sound cues when stages change
- Background operation without freezing (Wake Lock keeps the screen awake)
- Saving the setup to a recipe preset or a personal preset

### Calculators
[Main article](features/calcs.md)

- Development time from a film test snippet
- Development time correction depending on the solution temperature
- Component volumes from a ratio for a target solution volume
- An exposure calculator that accounts for reciprocity failure on long exposures

### Email notifications

All notifications are **off by default** and are configured in the profile:

- Film and chemical write-offs
- A digest of expiry dates and stock levels (once a day, at a convenient time)
- Daily statistics for the whole collection
- New user registrations (for administrators)
- Application startup (for administrators)

Every email contains a link to the notification settings — you can unsubscribe in one click.

---

The project keeps evolving, with new features added to make analog photography workflows easier.  
The system is especially useful for photographers working with many different films and developing materials on their own.


### Registration and access

- Signing up takes a username, a password and an email. If the instance
  administrator enabled email confirmation, a letter with a link is sent after
  registration: sign-in stays closed until you follow it.
- No email? Try to log in — the login page will point out the unconfirmed
  address and offer a “Resend the email” button.
- Forgot your password — use the “Forgot your password?” link on the login
  page. A letter with a link arrives; the link is one-time, and after the
  password changes all previous sessions are closed.
- If registration is closed on the instance, the sign-up form says so and the
  account is created by the administrator.
- Changing the address in the profile saves it but revokes the confirmation: a
  letter goes to the new address, and sign-in stays closed until the link is
  followed.
- On an instance without configured email, letters are not delivered — the
  administrator confirms accounts manually and can pass a password reset link
  over by hand.

