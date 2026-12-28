# FC 27 Gallery Optimizer

A Chrome extension for the FC 27 Ultimate Team Web App. It lists the Gallery sets, and its **Solve** button picks the highest-scoring cards for any set from your full Gallery history (every card you've ever owned), including the tag bonuses that the in-game Autocomplete ignores. You add the cards and grade the set yourself in-game.

It also has an **SBC solver**: on any SBC challenge it finds the cheapest squad from your club and SBC storage that meets the requirements, and can place it in the squad for you. It never buys cards and never submits: it only suggests cards to buy, and you press Submit yourself.

## Install

1. Unzip this folder.
2. Open `chrome://extensions` and turn on **Developer mode**.
3. Click **Load unpacked** and select the unzipped folder.
4. Open the [Web App](https://www.ea.com/ea-sports-fc/ultimate-team/web-app/), log in, and click the green **Gallery** button in the bottom-right corner.

**Updates are automatic.** Each time the Web App opens, the extension loads the latest version from this repository (`dist/gx.js`), the same file the phone bookmark uses. If GitHub can't be reached, it uses the copy built into the extension. You only need to reinstall if `manifest.json`, `src/hook.js` or `src/loader.js` change.

## On a phone (no extension needed)

Phone browsers can't run extensions, but the Web App works in them, and a bookmark can load the optimizer into it. It works in Safari on iPhone and Chrome on Android.

1. On your phone, bookmark any page (this one is fine).
2. Edit that bookmark. Name it `Gallery`, and replace its address with this whole line:

```
javascript:(function(){if(window.__gxOpen){window.__gxOpen();return}if(!/ultimate-team\/web-app/.test(location.href)){alert('Open the FC 27 Web App first, then tap this bookmark.');return}fetch('https://raw.githubusercontent.com/MMusa39/fc27-gallery-optimizer/main/dist/gx.js?t='+Date.now(),{cache:'no-store'}).then(function(r){if(!r.ok)throw new Error('HTTP '+r.status);return r.text()}).then(function(t){var s=document.createElement('script');s.textContent=t;document.documentElement.appendChild(s)}).catch(function(e){alert('Gallery Optimizer could not load: '+e.message)})})();
```

3. Open the [Web App](https://www.ea.com/ea-sports-fc/ultimate-team/web-app/) and log in.
4. Open the bookmark: in Safari, from Bookmarks; in Chrome on Android, type `Gallery` in the address bar and tap the bookmark in the suggestions. The Gallery opens.

Tap the bookmark again each time you open the Web App. The phone keeps its own card history, so press **Sync** the first time. To move first-owner marks between your phone and computer, see below.

### Automatically, like the extension (recommended)

A userscript loads the optimizer every time you open the Web App in your phone's browser, with no bookmark to tap. It updates itself from this repository like the extension does.

- **iPhone:** install the free **Userscripts** app from the App Store, then turn it on in Settings > Apps > Safari > Extensions (allow it on www.ea.com). In Safari, open https://raw.githubusercontent.com/MMusa39/fc27-gallery-optimizer/main/dist/fc27-optimizer.user.js, tap the Userscripts icon in the address bar, and choose to install/save the script.
- **Android:** install **Firefox**, add the **Tampermonkey** add-on, then open the same link and tap Install.

Then open the Web App in that browser and log in: the Gallery and SBC SOLVER buttons appear. Without the FUTNEXT extension (phone browsers don't have it), SBC prices are rough estimates; untradeable-only solves aren't affected.

## Use

Open the Web App and click the **GALLERY** button in the bottom-right corner. A full-screen Gallery opens, styled like the game's:

- **Sets** tab:
  - **Home** lists the categories, each showing how many of its sets are ready to grade and the grades they reach.
  - **A category** shows its sets, each with a progress bar (eligible cards out of the set size) and the best grade you can reach.
  - **A set** shows its grade ladder (D to S), score breakdown and active bonuses, plus the cards to add, displayed as cards. Tick a card once you've added it in-game. **Lock** keeps a card in the set, **Exclude** keeps it out, and **Re-solve** recalculates. Sets you can't complete yet still show your progress and best cards so far.
- **Cards** tab: every card in your Gallery history.
- **Sync** reads your club and your full Gallery history (a few minutes the first time). The **⋯** menu has Sync club only, Stop sync, Download for offline use, Back up and Restore.

### Cheapest way to a grade

On a set's page, pick a grade (D to S) and press **Find cheapest**. The optimizer combines your cards with cards on the transfer market and shows:

- **Fewest coins at once:** the lowest possible price for the most expensive card you need. You can buy a card, let it join your Gallery history, sell it, and then buy the next, so this is the most coins you need at any one time.
- **Fewest coins in total:** the lowest sum of all the cards you'd buy.

If one lineup is best on both counts, it shows a single plan. Each plan lists the cards to buy (most expensive first) and about how much EA's 5% sale tax costs if you resell them all. Bought cards are never first-owner, so they never add to the First Owner bonus.

**Prices come from FUTNEXT.** The optimizer asks the FUTNEXT enhancer, if it's installed in the same browser, for prices on your platform (console or PC), 50 cards per request, and keeps them for an hour. Without FUTNEXT, the panel says so. A downloaded copy keeps the prices of the sets you checked. The cards you could buy come from the Gallery history sync, so run **Sync** once after updating.

### First-owner status

First Owner is usually the biggest bonus (up to +500%), so the extension needs to know which of your cards are first-owner. It knows for cards it has seen in your club, and for cards FUTNEXT remembers. It doesn't know for cards that left your club before that ("1st owner?").

When a set can be completed and some of its eligible cards are "1st owner?", the set page shows **Mark first owners**. It lists those cards, with the ones in the suggested lineup first.

1. Check the cards in the game's Gallery. First-owner cards show a small triangle with a 1.
2. Tap the ones that are first-owner, then **Save**. The set re-solves.

First-owner marks are saved for good, so those cards are never asked about again. Cards you leave unticked count as not first-owner **for this session only** (until you close the tab). Next session, they're unknown again and show up in **Mark first owners**, in case you've packed one since. If the extension sees a first-owner copy of an unknown card (a club sync, a pack opened in the Web App, or FUTNEXT's flags), it resolves on its own.

You can also change a single card's label in the **Cards** tab.

**Phone and computer.** Each device saves its own marks. To bring them across, open **Cards › Copy share code** on one device, send the code to yourself, and paste it under **Add code from another device** on the other. Marks for cards the other device hasn't seen yet are applied after its next sync.

### More than one FC account

Everything personal (card history, first-owner marks, locks, ticks) is saved per FC account, so several accounts can use the same browser without mixing. The account that's signed in to the Web App is used automatically, and its name shows at the top of the Gallery. When nobody is signed in, the last account is shown, and the **⋯** menu can switch to another account's saved cards. Share codes and backups only go into the account they came from.

### After your Web App login expires

Logging in to the game logs you out of the Web App. Two ways to keep going:

- **Download for offline use** (⋯ menu) saves the whole Gallery as one HTML file, including your cards, every set and the solver. Open it on your computer or phone any time, even with no Web App session. You can browse, solve, lock, exclude and tick cards in it. Card pictures load whenever you're online.
- **Inside the Web App**, the GALLERY button keeps working after you're logged out. Your history is saved, so only syncing needs a login.

## SBC solver

Open an SBC in the Web App and click the blue **SBC SOLVER** button. It adapts to the SBC:

- **Squad SBCs** (a formation): it fills only the open slots (blocked slots are skipped), or as many players as the SBC asks for.
- **Work Area SBCs** (FC 27's points SBCs, e.g. upgrades): any number of cards that meet the rules (such as OVR 45+), whose points must add up to a target. It picks the cheapest cards that reach the points still needed (proven cheapest), and **Select in Work Area** ticks them for you, up to the 30 cards one submission takes. If more are needed, submit, then press Solve again.
  - **Rating combinations** lists the mixes of ratings that reach the target (e.g. 87, or 86 + 84, or 2×85 + 84). Every common card of a rating is worth the same points. Mixes are ranked by fodder value: each card counts at the cheapest market price of its rating (FUTNEXT), even if yours is untradeable, since using it still uses up that card. Your own cards fill a mix first, and "To buy" shows the coins for the rest (checked for 3+ listings when you pick it). Pick one with **Use** and it fills in the cards.

- **Cost:** untradeable cards are free; tradeable cards cost what you could sell them for (FUTNEXT prices, so install FUTNEXT for real numbers; without it, prices are rough estimates by rating). Among free cards it uses lower-rated ones first.
- **Filters:** rating range, untradeable only, bronze / silver / gold, special cards allowed, keep your active squad out, use SBC storage, and cards you exclude from a solution.
- **Cards to buy:** if your club can't complete the SBC, it suggests the cheapest cards to buy (market prices from FUTNEXT; needs one Gallery Sync so it knows every card). You can also have it suggest buys whenever that's cheaper than using your own cards. It never buys anything itself.
- **Market check (on by default):** prices from FUTNEXT guide the search, then every tradeable card in the answer is checked on the transfer market. A price only counts when at least 3 of that card are listed at or below it (so the price used is the 3rd-cheapest listing); a card to buy with fewer than 3 listed is dropped. If any price moves, it solves again. Searches run one at a time, 2-4 seconds apart, and results are kept for 15 minutes.
- **Place in squad** puts the players in the challenge's squad (cards to buy go in as placeholders for you to buy). It never buys or submits; check the squad and press Submit yourself.
- **Proven cheapest vs Best found:** without chemistry requirements the answer is proven cheapest. With chemistry it searches for the set time and says **Best found**, with the lowest cost any squad could have.
- Requirements it can't model yet are marked in yellow; check those yourself.

The exact optimiser is [GLPK](https://www.gnu.org/software/glpk/) (WebAssembly build from [glpk.js](https://github.com/jvail/glpk.js), in `vendor/glpk/`). Its JavaScript is part of `dist/gx.js` and its `glpk.wasm` downloads from this repository the first time you solve, so it updates like everything else and works from the phone bookmark too.

### FUTNEXT prices

Every card in a solution (Cheapest squad, Repeat, Work Area) shows its FUTNEXT price, untradeables included, with a total per squad. It's for information: untradeables still count as free when solving. It needs the FUTNEXT enhancer in the same browser.

### Special cards

With **Allow all special cards** off, the solver uses only the special cards an SBC requires (exactly one TOTW for "min. 1 TOTW"), plus any types you add under **Only allow** (e.g. Team of the Week and nothing else). **Required special cards up to** is a second cap, for those required cards only: with a maximum of 82 and this at 85, an 85 TOTW can fill "min. 1 TOTW" while every other card stays at 82 or under. It uses only as many as the SBC needs, ones under the normal maximum first, then the lowest rated. Blank means the same maximum for all.

When a requirement can't be met, it says which of your matching cards were left out and why (maximum rating, active squad, never-use list, ...).

### Never use in SBCs

**Never used: N → choose…** (in the SBC panel's filters) opens a list of every card in your club and SBC storage, with a name search, a minimum rating and "Only ticked". Tick the cards the solver must never use; Cheapest squad, Repeat and Work Area all leave them out. It goes by card (that version of the player), so other versions can still be used, and buy suggestions aren't affected. Every card in a solution also has a **never use** button. The list applies to every SBC and is kept per FC account (in this browser).

### Repeat (squad builder)

For repeatable SBCs, pick the **Repeat (squad builder)** tab at the top of the SBC panel. It fills the squad the way EA's squad builder does, round after round, from the cards that pass your filters (quality, rating range, untradeables only, specials): **Ignore position**, **Sort** rating low to high (or high to low), and **Prioritize SBC storage** (storage cards first). At the same rating, untradeables go before tradeables. If the SBC asks for a squad rating, a round's lowest cards are swapped for the next ones up until it's reached. **Solve repeats** shows how many times you can complete it (capped by how many repeats EA still allows and your "Up to" limit) and the players each round would use. **exclude** takes a card out and plans every round again. **Place round N in squad** fills the squad with that round for you to submit. **Submit N rounds…** does them all: it first lists what will be used (how many cards, how many from storage or tradeable, the highest rating) and waits for **Yes**. Then, about 4 seconds apart, each round is placed, checked (the squad must hold exactly the planned cards and EA's own requirement check must pass) and submitted. It stops at the first round that fails a check or that EA refuses, and **Stop after this round** halts it. The Cheapest squad tab still never submits.

## Auto-bid

On the Transfers screens (hub, Search the Transfer Market, Transfer Targets) an **AUTO-BID** button appears. Choose a rating, quality and/or rarity, your **bid**, how soon the cards must end (e.g. within 5 minutes) and, optionally, a spend limit, then press **Start**.

- It bids **exactly your amount** on each fitting card where that's a valid bid (no bids yet and a starting price at or below it, or a current bid it beats), ending soonest first, until your Transfer Targets are full (50). It doesn't re-bid when outbid.
- **Style: Cycle up to max** instead bids halfway between the current bid (or the starting price, with no bids) and your max, rounded to a price EA accepts (never below the least it accepts). About every 15 seconds it checks your targets and does the same again on any card it's been outbid on, up to your max; a card that goes past your max is removed from your targets. If a bid is refused because someone bid meanwhile, it reads the price and tries again (up to your max). Without "Run for" it stops taking new cards once targets have filled, and stops when its bids have all finished.
- **Tally:** the panel counts cards **won** (with coins spent) and **lost** for the run, and keeps all-time totals in this browser (with an average price per win; "reset" clears them). Each win is also logged. Without "Run for", once targets have filled it places no new bids but follows its bids until they finish (checking every ~15 seconds), so the tally is complete when it stops.
- It skips cards whose Buy Now is at or below your bid (it never uses Buy Now) and cards you're already winning.
- **Keep going when targets are full** (always on with a "Run for" time) works the same way without a time limit: it carries on until you press Stop, or reaches your spend or search limit.
- **Won cards** go to your club (duplicates to the transfer list) or to the transfer list. When there's no room, or you choose Unassigned, they stay in Unassigned and their target is freed. EA has no "move to Unassigned": a won card is already there while it also holds a target, so it's taken off the target list, only after EA shows it in Unassigned (the first one is checked again afterwards).
- **Run for 0, Keep going off:** no new bids once your targets are full; it follows its bids to the end for the tally, then stops.
- **Run for N minutes:** when your targets are full, it deals with whatever has finished straight away (clears expired cards, sends won cards to your club, transfer list or unassigned) and carries on bidding into the space; if nothing has finished yet, it looks again every 15-20 seconds. When the time is up it places no new bids, waits for its last ones to finish, tidies up, and stops. A spend limit caps coins won plus coins held in bids.

**By player.** Type a name in **Player** (suggestions come from EA's full player list, Icons included; accents don't matter) and pick one. It then bids only on that player: Rarity **Regular** is their base card (an Icon's or Hero's base card too), a special rarity is that version, **Any** is every version it knows (the special versions come from the Gallery Sync's card list), and a rating narrows it to versions with that rating. Each version is searched on its own, so cards with no bids are found too.

**Filters.** Rating, quality (bronze, silver, gold) and rarity, in any mix that narrows things down (not all three left open):
- **Rating** (Rarity: Regular or Any): the regular cards of that rating, as below.
- **Rating + a special rarity** (e.g. 87 TOTW): those exact cards, from the card list the Gallery Sync saves, cheapest first by FUTNEXT price, searched one per search.
- **No rating** (e.g. Silver, or TOTW, or Gold + TOTW): one search covers every such card on the market (EA's quality and rarity filters both work), soonest-ending first.

In FC 27 every regular card has the same rarity code, so "rare" and "common" can't be told apart; bronze, silver and gold are EA's separate quality filter. The rarity list uses EA's own names (Team of the Week, Thunderstruck, Future Stars...).

**How it finds the rating.** EA's search ignores its rating filter, and a search for a list of cards only searches the first one. So it works like FUTNEXT's rating search: it takes the regular cards of that rating from EA's own player list (players.json; Icons and Heroes left out), keeps the cheapest few by FUTNEXT price (up to 8, those worth at most about 1.6x your bid), and searches them one player per search, in rotation, soonest-ending first. Each search finds that player's cards whether or not anyone has bid on them. If even the cheapest player of that rating costs far more than your bid, it says so instead of searching.

EA doesn't allow automated trading and watches for it. It paces itself (2-4 s between searches, 1-2 s between bids), stops at the first captcha, coins or permission error, and stops after 400 searches unless you change **Stop after … searches**. Bids hold your coins until you're outbid.

## Stock club

The **STOCK CLUB** button appears on the Transfers screens. Add players by name (or **Import FUTNEXT filters…** to load a FUTNEXT filters file, with each filter's max Buy Now as the price) and set a max price for each. **Start** buys one of each at or below its price, the moment one shows up; when several are listed, it goes for the last one.

- **Add card** works like a FUTNEXT filter: **Player** (optional) → **Version** (one choice per rarity, e.g. "Regular 89 · Team of the Week 90 · 2 cards · Thunderstruck 90 · 2 cards"; a choice covers every card of that rarity in a single search; "Any version" covers them all), **Quality**, **Rarity**, **Rating** and **Max Buy Now**. With no player, set a rarity and/or quality (e.g. any gold TOTW up to 10,000). An exact version is searched by its card ID, a player by EA's player search (all versions, or one rarity), and a filter without a player by rarity and quality, the same way FUTNEXT searches. Imported FUTNEXT filters keep their meaning (player, any version unless the filter names a rarity).
- **Add rating** adds every regular gold card of one rating (e.g. all 28 non-special 87s) at one price. Icons are left out, and Heroes too when this browser has Gallery Sync.
- Any player can be removed from the list with its ✕ button; adding the rating again puts them back. **Remove ones I own (tradeable)** checks your club and takes off every player you already have a tradeable copy of.
- Speed: the purchase is sent from inside EA's own search callback, before anything else runs (no screen redraw or logging first). It takes the last listed card at or under the price; if someone beats it to that card, it fires at the next one up from the same results straight away (up to 3 tries, still one purchase per search). The panel shows the average reaction time: from EA's results arriving to the purchase request leaving.
- It searches the list in turns: one search per player, then on to the next. A player with nothing listed gets searched again on the next pass, so the whole list moves at once.
- Players you already own a tradeable copy of are skipped (you can turn this off).
- **− / +** next to each rating (and **All**) move the max Buy Now of every card of that rating on the list one EA price step, each from its own price (2,900 → 3,000, 10,000 → 10,250). It also works during a run, from the next search on.
- **Keep buying a player after one is bought** leaves bought players in the rotation, up to a number of each (0 = no limit). Extra copies go to your transfer list. Owned players aren't skipped in this mode. Set a spend limit if you don't want it to use all your coins.
- Each entry shows its FUTNEXT price; an entry that covers several cards shows the cheapest ("from"). Needs the FUTNEXT enhancer in the same browser.
- No copy in your club: the new card goes to your club. An untradeable copy in your club: the new card is swapped in and the untradeable copy goes to SBC storage. A tradeable copy already there: the new card goes to your transfer list. If the transfer list (or SBC storage, for a swap) is full, the new card stays in unassigned and the run carries on; it stops only when EA itself has no room for more cards (473).
- Pacing: a random 3–4 s between searches (change it with **Seconds between searches**; 1 s minimum), a 15 s pause every minute, one buy per search (with no delay before buying), a stop on the first 401/429/458 (captcha)/470 (coins)/473 (no room)/494/512/521, and a stop after a 60–120 min run (no search cap). The search count updates after every search, and each pass with no buys is logged. There is also an optional spend limit.
- It only ever buys with Buy Now at or under your price, and never lists or sells anything.

**SWAP UNTRADEABLES** (the blue button on the Transfer List screen) lists the tradeable players on your transfer list (not listed right now, not sold) whose club copy is untradeable, as soon as you tap it. **Swap N** swaps each into your club the way EA's own Swap button does (`move(card, CLUB)`), a second or so apart; EA itself sends the untradeable copy to SBC storage. It checks SBC storage isn't full first. Cards bought by Stock club are placed the same way.

## Bulk list

**BULK LIST** (the green button on the Transfer List screen) shows the ratings of the cards waiting on your transfer list (not listed now, not sold). Tick ratings, set a Buy Now for each and a duration, then **Review**: it shows every card with its FUTNEXT price (orange when it's higher than your Buy Now; needs the FUTNEXT enhancer in the same browser) and your price, and ✕ leaves one out. **Yes, list N** lists them 1–2 s apart, with the start price one step under the Buy Now. Special cards are left out unless you tick **Include special cards**. A card whose price is outside EA's range for it is skipped, and the run stops on a captcha or other EA stop code, or after 3 refusals in a row.

## Send Unassigned to the transfer list

**SEND TO TRANSFER LIST** (the blue button on the Unassigned screen) sends the first tradeable players there to your transfer list, as many as it has room for: regular ones first, then duplicates. It says how many EA moved and how many didn't fit. Untradeables can't go to the transfer list.

## Storage to club

**STORAGE TO CLUB** (the blue button on the SBC Storage list and the Club screen) finds every SBC storage player whose card isn't in your club, one of each, and shows them; ✕ leaves one in storage. **Move N** moves them to your club. Cards your club already has stay in storage, and nothing in the club is swapped out. Untradeables can't go back to storage unless you get another copy.

## Keeping the repo private

The extension and the phone userscript can load everything from a private repo with a read-only token:

1. Create a fine-grained personal access token on GitHub (Settings → Developer settings → Personal access tokens → Fine-grained tokens) with **Only select repositories** → this repo, and **Contents: Read-only**.
2. **Extension:** click its icon in Chrome's toolbar, paste the token, **Save & test**, then reload the Web App. The loader fetches the build, the SBC solver's engine and the set catalog through GitHub's API with the token; the Web App page never sees it.
3. **Phone userscript:** open it in the Userscripts app and paste the token between the quotes of `var GX_TOKEN = "";`. The userscript doesn't update itself, so the token stays; the optimizer still updates on every load.
4. Then make the repo private. (The bookmarklet has no token and stops working; use the userscript.)

## Where the Gallery history comes from

EA attaches an `isCollected` flag to every item it sends: true means that card version is in your Gallery history. The Web App ignores the flag, so the extension copies it onto each item as it loads. **Sync Gallery history** then runs the Web App's concept-player search over every player definition in the game and keeps the results marked `isCollected`.

It uses the same pattern as the FUTNEXT enhancer: 1,000 IDs per query, 250 results per page, and 1 second between requests. If EA starts rate-limiting, it stops.

**First Owner** isn't included in that search. It comes from cards you actually hold, when `owners = 1` (FUTNEXT uses the same test). So **Sync club** before you sell cards you packed in-game. Once a card is recorded as First Owner, it stays that way.

The extension also records cards whenever the Web App loads them: packs, purchases, the transfer list, and any card EA marks `isCollected`.

## Scoring model

The set's score is its **base** plus its **tag bonuses**:

- **Base:** the sum of each card's Gallery item score (`gradingScore` from EA).
- **Tag bonuses:** only the **10 largest** count.
- **Each tag's bonus:** its tier % of the scores of the cards that tag counts, rounded down.
  - "Same League/Club/Nation" count the largest group. Ties go to the group with the higher score.
  - "Different League/Club/Nation" count the highest-scoring card for each value.
  - "Multiples!" counts the most versions of one player.
  - Position tags count a card if **any** of its positions is in the zone. GK is Hands Only. SW through LWB are defenders. RDM through CAM are midfielders. LAM, CF and everything further forward are attackers.

This matches the FUTNEXT enhancer's scoring code, and it reproduces published in-game breakdowns. The tag tiers are in `src/tags.js`.

The solver uses local search over 1-for-1 swaps, plus moves that push a tag to its next tier and random restarts. It matched the brute-force optimum in 40 of 40 random tests, and a 3,000-card pool solves in about 2 seconds.

## Set catalog and tag rules

`src/catalog.js` holds all 256 Gallery sets from December 2026, each with its exact size, requirement, grade thresholds (D to S) and the tokens an S grade pays. The rules were checked against the players FUTNEXT lists for each set:

- **Club sets** match the club. "Men or Women" sets also accept the linked women's team, using EA's own `getLinkedTeam`.
- **League sets** match the league.
- **Rarity sets:**
  - Heroes, Icons and Hall of FUT match their club (any version).
  - POTM, Ultimate Scream and Barclaysmen match EA's rarity name.
  - Season 1 is Ones to Watch, Destined for Glory or Future Stars.
  - TOTW, Squad Foundations and Holographics match their rarity.
  - Starter Set accepts any card.

The tag rules match FUTNEXT's tag definitions:
- Bronze is ≤64, Silver 65–74 and Gold ≥75.
- **Iconic** counts only Base Icons (rarity 12), and **Heroic** only Base Heroes (rarity 72).
- TOTW tiers are 3 → 4%, 6 → 8% and 10 → 15%.
- Holographic is any card where EA's `getFoilSubtype()` is 0 or more.

### Staying current

- **New players** need nothing. Gallery history sync covers every player in EA's database.
- **New sets:** the extension reads the hosted set list in [`catalog/catalog.json`](catalog/catalog.json) on start and every 6 hours. A daily scheduled task (6:05 PM UK, just after EA's content refresh) compares it with the public set list (FUT.GG, FUTNEXT/FUTBIN pages) and commits changes, so new sets show up with a **new** badge without an extension update. New sets name their club, league or rarity (e.g. `club:Arsenal`), and the extension finds the ids in EA's own data. If the list can't be reached, the last saved copy is used, then the list built into `src/catalog.js`.
- **FUTNEXT is optional.** If it's installed, its live set list and first-owner flags are used too.

## Files

- `src/`: the source. The installed extension runs only `src/hook.js` (watches the Web App's responses) and `src/loader.js` (loads `dist/gx.js`).
- `dist/gx.js`: all of `src/` in one file. The extension and the phone bookmark both load it from GitHub, so pushing a new build updates everyone. Rebuild it with `node tools/build-bookmarklet.js` after changing `src/`.
- `catalog/catalog.json`: the hosted set list.
- `vendor/glpk/`: GLPK for the SBC solver (bundled into `dist/gx.js`; `glpk.wasm` is fetched from here).

## Licence

GNU General Public License v3 (see `LICENSE`), because the extension includes GLPK, which is GPL-3.

## Tests

```
node test/test.js        # scoring and optimizer, including brute-force comparisons
node test/test-sbc.mjs   # SBC solver model vs. brute force
python3 test/e2e.py      # runs the extension on a mock Web App in Chrome
```
