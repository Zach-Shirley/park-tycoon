# Park Tycoon

An amusement park management sim for the browser. Lay paths, place rides, food stalls, restrooms, benches and scenery on a grid, and watch hundreds of guests walk the paths with their own needs: thrills, hunger, thirst, the toilet, tiredness and happiness. Set ticket prices and the entry fee, hire cleaners, mechanics and entertainers, deal with breakdowns, buy new rides from the research shop, and hit each scenario's goal before the deadline. There is also a sandbox.

Play: https://zach-shirley.github.io/park-tycoon/

- Nine scenarios with goals ("X guests and rating Y by the end of year Z") plus two sandbox maps (Meadow and Lakeland)
- 17 rides, 5 stalls, facilities, path items and 8 kinds of scenery, all drawn in code
- Guests pathfind on the path network, queue, ride, eat, litter, get sick and go home
- Later parks start on a small plot: buy more land in 4×4 plots, each dearer than the last
- Prices, upkeep and wages rise every year; rides lose their shine with age until you refurbish them
- Tap ⭐ to see what moves the park rating; the Park overview charts guests and rating month by month against the goal
- A new park waits for its first ride before the clock starts
- Day and night, and rain: outdoor rides empty out while covered and water rides (💦) keep running, and umbrella stands sell
- Custom Coaster: place a station, lay the track piece by piece (level, climbing and dropping turns, chain-lift climbs, drops, loops, tunnels), or let it finish the loop for you. Track 2+ high passes over paths and tunnels go under them. Drops, hills, loops and turns set its excitement and intensity
- Ride it: tap a finished custom coaster and take the front seat for a 3D ride through your own park, past your rides and guests. The park waits while you ride. **Ride a sample coaster** on the title screen shows what is possible before you have built one
- Coaster Canyon scenario (unlocks after Tight Budget): coaster fans flock to a great home-built coaster, and the goal needs one with excitement 7+
- Rainy Valley scenario (unlocks after Riverside Fair): it rains about 40% of the time, so covered and water rides carry the park
- Summer Splash scenario (unlocks after Rainy Valley): June-August heatwaves make guests thirsty and send them to water rides (Splash Pad, Water Slides, River Rapids, Log Flume)
- Ride panels show what riders thought (loved it, fine, too intense, dull) and how many guests found a ride too intense to try
- The park earns while you are away at half its usual net rate, for up to 8 hours (and at most one in-game year of profit). If you pause and switch tabs, it waits
- 25 achievements; saves in localStorage (keys start with `park-tycoon:`)

No build step: open `index.html` through any static server.

## Development

- `node tools/serve.js` serves the folder on http://127.0.0.1:5397
- `node tools/sim-player.js all` runs a simulated player through every scenario and reports how long each goal takes
- `node tools/rideline.js` checks the 3D ride's path on the sample coaster and about 200 random ones, without a browser
- `node tools/shot.js`, `node tools/ui.js`, `node tools/coaster.js`, `node tools/feedback.js`, `node tools/hints.js`, `node tools/rapids.js`, `node tools/s8.js`, `node tools/litter.js`, `node tools/polish2.js`, `node tools/s9.js`, `node tools/endq.js`, `node tools/trees.js`, `node tools/fee.js`, `node tools/snap.js`, `node tools/firstride.js`, `node tools/trend.js`, `node tools/drawer.js` and `node tools/ride.js` are headless browser smoke tests (Playwright, audio muted); `node tools/all.js [url]` runs them all and fails on any page or console error

All rights reserved; source is public to read.
