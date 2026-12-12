# Throwout helper

Run [throwout_helper.js](./throwout_helper.js) in the browser on **Plemię →
Członkowie** (`screen=ally&mode=members`) or **Wojska**
(`screen=ally&mode=members_troops`), for example as a Tribal Wars quick-bar script.

## Quick-bar launcher

Create a quick-bar script and paste this entire line as its address:

```javascript
javascript:fetch('https://raw.githubusercontent.com/EvilPingu-dev/plemionaskrypty/main/throwout_helper.js',{cache:'no-store'}).then(r=>{if(!r.ok)throw new Error('HTTP '+r.status);return r.text();}).then(code=>$.globalEval(code)).catch(e=>{console.error('[throwout-helper]',e);UI.ErrorMessage('Nie udało się wczytać skryptu: '+e.message);});void(0);
```

This loads the current version from GitHub. It fetches the source as text because
GitHub Raw does not serve JavaScript with an executable script MIME type.
Run the launcher from either member page described above, not from the forum.

## Usage

1. Click **Pobierz wszystkie dane**. The script reads all members, their shared
   troops and village buildings, and the in-game farming record rankings.
2. Review village details and missing-data warnings. **Ponów brakujące dane**
   retries incomplete collection.
3. Select multiple players individually or use the name, maximum troop-count
   and maximum loot-record filters, then **Zaznacz widocznych**. Filtering does
   not clear earlier selections; **Odznacz wszystkich** does.
4. Enter or edit descriptions, click **Generuj BBCode**, and copy the result to
   the tribe forum. Yellow and red activity dots automatically prefill inactivity
   descriptions (2+ and 7+ days); sitter and blocked statuses also prefill the
   description. Green dots leave it empty. You can change or remove this text.
   Selection/description changes invalidate the previous output.

The **Wyrzuceni** BBCode table contains one row per village: player, coordinates,
troops belonging to that village (including those away), farming record,
farmed-village record, wall level, economy levels (wood/clay/iron), and description.
The preview also shows all available building levels, including the farm building.
The forum table uses compact unit icons and counts, one unit per line.
Tables are not nested: the game's forum parser breaks nested `[table]` markup.
Known zero counts are omitted; an entirely known empty army displays `0`, while
unknown counts display `?`. Coordinates are plain text to prevent the forum from
expanding them into long village names. Record values are bold, with their full
dates on the next line; the **Opis** column still contains your editable description.
Troop and building columns support both PNG and WebP game icons. Buildings are
fetched separately for each player. Collection errors appear only in the helper's
**Uwagi pobierania** column; they never populate the forum's editable description.

Farming values are **daily records**, not today's totals or lifetime sums.
Both dates are included because the records may come from different days.
These values come from `ranking&mode=in_a_day&type=loot_res` and `loot_vil`,
like [rankingfarma.js](./rankingfarma.js); no external service receives game data.
Each ranking scan stops after all members are found, the ranking ends, or 5,000
entries have been checked. Missing records and unshared information are explicitly
marked **brak danych**, never zero. Numeric filters exclude unknown values.

Requests are sequential, spaced by at least 250 ms, and HTTP 429 retries are
bounded. Closing the helper cancels collection. The script never removes a member,
changes permissions, or posts to the forum.
