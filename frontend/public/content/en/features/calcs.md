# Calculators

A set of tools for calculations while shooting and developing.

All calculators work instantly, without reloading the page, and are available even without an account. Open them from the **“Calculators”** menu.

| When you need a calculation | Which calculator to open |
| --- | --- |
| You do not know the time for a new film or developer | Development time |
| You need to dilute a concentrate with water | Developer mixing |
| The solution is colder or warmer than the standard temperature | Temperature correction |
| You need another shutter speed or aperture, or a long exposure | Exposure |
| You shot off nominal speed and need push or pull | Push/pull |

## Development time calculator

![Development time calculator](images/calc-dev-time.png)

**The test-strip method.** Helps you find the exact development time for a film or developer that is **new to you**, when there is no proven time table.

**How it works:**

1. Cut a small piece of exposed film (for example, from the end of a roll)
2. In room light, dip half of it into the working developer
3. Start a stopwatch
4. Watch for the moment when the wet (dipped) and dry parts match in density
5. Note the time, enter it into the calculator — it converts it into the full development time

The `×0.367` factor is empirical, derived from practice. It accounts for the fact that the first phase of development is faster than the later one.

**Tip:** repeat the measurement 2–3 times and take the average. Especially if the film is old or you are unsure about the temperature.

## Developer mixing calculator

![Mixing calculator](images/calc-volume-mixer.png)

Helps you dilute a concentrate with water in the right ratio.

**Example:** you have D-76 stock. You need 500 ml of D-76 1:1.

Enter:

- Part 1: **1**
- Part 2: **1**
- Part 3: **0**
- Final volume: **500**

You get: 250 ml of D-76 + 250 ml of water = 500 ml.

**Smart rounding:** with a complex ratio (for example, 1:1:100) the calculator guarantees that the components add up exactly to the final volume. The remainder is assigned to the last component, so there is no 0.1 ml shortfall.

**Tip:** always check the final volume with a measuring cylinder. Measuring jugs have a 5–10% error.

## Temperature correction calculator

![Temperature correction calculator](images/calc-temp-correction.png)

Recalculates the development time when the solution temperature differs from the standard one.

**Formula:** Q10 is the factor showing how many times the reaction rate changes when the temperature rises by 10°C.

- For **B&W** films: Q10 = 2.0 (a +10°C increase halves the time)
- For **color** (C-41, E-6): Q10 = 1.5 (a +10°C increase reduces the time by 1.5×)

**Example:** standard development time is 5 min at 20°C. You develop at 24°C. For B&W: `5 × 2^((20−24)/10) = 5 × 0.76 = 3.8 min` (3:47).

**Important:** for color processes keeping the temperature is **critical**. A 1°C deviation in C-41 already causes a noticeable color shift. The calculator gives a mathematically exact time, but the physical process at the wrong temperature will still give a wrong result.

**Tip:** use the calculator freely for B&W. For color — only if you have a precise thermostat.

## Exposure calculator

![Exposure calculator](images/calc-exposure.png)

An advanced tool for exposure calculation that accounts for reciprocity failure.

### Equivalent exposure pairs

Enter the current settings (aperture, shutter speed, ISO) and get a table of equivalent pairs:

- `ƒ/2.8 · 1/125` = `ƒ/4 · 1/60` = `ƒ/5.6 · 1/30` …

If you want a wider aperture (for bokeh) — see which shutter speed keeps the same exposure. If there is an EV difference, it is shown (+0.1 EV / −0.1 EV).

### Reciprocity failure correction

On long exposures (from 1 second) film **loses sensitivity**. That means: if the meter says 10 seconds, you actually need 15. The effect happens because during long exposure the silver in the emulsion oxidizes faster than it recovers.

The **“Reciprocity failure correction”** checkbox enables automatic compensation:

- from 1/4 to 1 second — +0.25 EV
- from 2 to 8 seconds — +0.5 EV
- from 15 to 30 seconds — +1 EV
- from 60 to 120 seconds — +1.5 EV
- over 120 seconds — +2 EV

**Important:** these values are generalized. Different films have a different tendency to reciprocity failure. For example, Fuji Acros 100 barely loses sensitivity up to 120 seconds, while Fomapan 100 loses a lot. If you shoot long exposures on a specific film often — check the manufacturer’s datasheet.

**Example:** shooting a night landscape on Tri-X 400. The meter says 30 seconds at ƒ/8. Enable the correction → you get 60 seconds (×2, because +1 EV doubles the time).

## Push/pull (underexposure and overexposure)

![Push/pull calculator](images/calc-push-pull.png)

The Push/pull calculator recalculates development time when you did not shoot at nominal:

- **stops** come from EI: an EI twice the film ISO is push +1, half is pull −1;
- **time** grows as the factor to the power of stops: 1.3 — gentle, 1.4 — normal, 1.5 — strong; the factor can be typed in;
- you get the new **MM:SS** time and **“Save as a recipe”**: a new recipe form opens with the film, developer, dilution, time and a “push +2, EI 1600” note filled in.

**Example:** HP5 Plus (ISO 400) shot at EI 1600, standard time 9:30, factor 1.4. Two stops → 9:30 × 1.96 ≈ 18:37.

Push adds density but does not bring shadows back: shadow detail is lost for good, grain and contrast grow. Check the first roll on a frame or two.

[Home](../about.md)
