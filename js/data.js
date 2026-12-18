// Park Tycoon — static definitions. Shared by the browser and the node sim.
(function (root) {
  'use strict';

  // cat: ride | food | drink | facility | scenery | pathitem
  // exc = excitement (0-10), int = intensity (0-10), cap = riders per cycle, cyc = cycle seconds
  // rel = reliability (lower breaks more), research = shop price to unlock (0 = available from start)
  const DEFS = {
    // ---- rides ----
    carousel: { cat: 'ride', covered: true, name: 'Carousel', w: 3, h: 3, cost: 900, exc: 2.6, int: 1.0, cap: 16, cyc: 12, price: 4, rel: 0.97, upkeep: 25, research: 0, color: '#e0475f', desc: 'Gentle classic. Every age loves it.' },
    cups: { cat: 'ride', name: 'Spinning Cups', w: 3, h: 3, cost: 1300, exc: 3.2, int: 3.8, cap: 12, cyc: 11, price: 4, rel: 0.96, upkeep: 30, research: 0, color: '#f2a33a', desc: 'Dizzy fun. Some guests turn green.' },
    swings: { cat: 'ride', name: 'Chair Swings', w: 3, h: 3, cost: 1900, exc: 4.0, int: 4.2, cap: 16, cyc: 13, price: 6, rel: 0.95, upkeep: 35, research: 1800, color: '#4aa3df', desc: 'Chairs fly out wide as it spins.' },
    wheel: { cat: 'ride', name: 'Big Wheel', w: 3, h: 3, cost: 2600, exc: 4.4, int: 1.4, cap: 16, cyc: 18, price: 6, rel: 0.97, upkeep: 35, research: 2800, color: '#9b6bd6', desc: 'Slow views over the whole park.' },
    bumper: { cat: 'ride', name: 'Bumper Cars', w: 4, h: 3, cost: 2400, exc: 4.2, int: 2.6, cap: 10, cyc: 14, price: 6, rel: 0.95, upkeep: 40, research: 2400, color: '#3fb07a', desc: 'Crash into friends. Loud and happy.' },
    manor: { cat: 'ride', covered: true, name: 'Haunted Manor', w: 3, h: 3, cost: 3600, exc: 5.0, int: 3.0, cap: 12, cyc: 16, price: 8, rel: 0.96, upkeep: 45, research: 5000, color: '#5b5470', desc: 'Creaky halls and jump scares.' },
    ship: { cat: 'ride', name: 'Swinging Ship', w: 4, h: 3, cost: 4200, exc: 5.6, int: 6.2, cap: 18, cyc: 14, price: 8, rel: 0.94, upkeep: 50, research: 6500, color: '#b5713a', desc: 'A huge boat that swings to the sky.' },
    karts: { cat: 'ride', name: 'Go-Karts', w: 5, h: 4, cost: 6200, exc: 6.0, int: 4.0, cap: 8, cyc: 15, price: 10, rel: 0.93, upkeep: 60, research: 10000, color: '#e05a2a', desc: 'Race laps around a tight track.' },
    splash: { cat: 'ride', wet: true, name: 'Splash Pad', w: 3, h: 3, cost: 1400, exc: 3.2, int: 0.8, cap: 20, cyc: 14, price: 3, rel: 0.98, upkeep: 20, research: 2500, color: '#4fc3e8', desc: 'Fountains and spray jets to run through. A cool-off on hot days.' },
    slides: { cat: 'ride', wet: true, name: 'Water Slides', w: 3, h: 4, cost: 5400, exc: 5.9, int: 5.2, cap: 10, cyc: 12, price: 8, rel: 0.94, upkeep: 55, research: 9000, color: '#ff7a45', desc: 'Twisting tube slides from a tall tower into a pool.' },
    rapids: { cat: 'ride', wet: true, name: 'River Rapids', w: 5, h: 4, cost: 7800, exc: 6.4, int: 5.6, cap: 12, cyc: 16, price: 10, rel: 0.93, upkeep: 65, research: 12000, color: '#2f8fb8', desc: 'Round rafts spin down white water. Rain-proof: riders get soaked anyway.' },
    pendulum: { cat: 'ride', name: 'Pendulum Swing', w: 3, h: 3, cost: 12500, exc: 7.1, int: 7.8, cap: 20, cyc: 14, price: 12, rel: 0.92, upkeep: 80, research: 26000, color: '#7c4dff', desc: 'A spinning ring of seats on a giant arm that swings past level. Strong stomachs only.' },
    tower: { cat: 'ride', covered: true, name: 'Sky Tower', w: 2, h: 2, cost: 9000, exc: 5.2, int: 0.6, cap: 20, cyc: 20, price: 8, rel: 0.96, upkeep: 60, research: 16000, color: '#58c7c9', desc: 'A rising cabin with the best view in town.' },
    drop: { cat: 'ride', name: 'Drop Tower', w: 2, h: 2, cost: 11000, exc: 7.4, int: 8.0, cap: 12, cyc: 12, price: 12, rel: 0.92, upkeep: 75, research: 22000, color: '#d23c3c', desc: 'Up slowly. Down very, very fast.' },
    flume: { cat: 'ride', wet: true, name: 'Log Flume', w: 6, h: 4, cost: 15000, exc: 7.0, int: 4.8, cap: 16, cyc: 18, price: 12, rel: 0.93, upkeep: 90, research: 34000, color: '#3b8fd1', desc: 'A splash finale everyone remembers. Rain-proof: riders get wet anyway.' },
    woodie: { cat: 'ride', name: 'Timber Coaster', w: 7, h: 5, cost: 32000, exc: 8.4, int: 7.2, cap: 24, cyc: 20, price: 16, rel: 0.91, upkeep: 140, research: 65000, color: '#a0703f', desc: 'Clattering wooden hills and airtime.' },
    custom: { cat: 'ride', custom: true, name: 'Custom Coaster', w: 4, h: 2, cost: 8000, exc: 0, int: 0, cap: 16, cyc: 12, price: 12, rel: 0.92, upkeep: 50, research: 20000, color: '#e0487f', desc: 'Lay the track yourself, piece by piece. Big drops and hills make it thrilling.' },
    looper: { cat: 'ride', name: 'Loop Coaster', w: 8, h: 5, cost: 64000, exc: 9.5, int: 8.8, cap: 24, cyc: 20, price: 20, rel: 0.9, upkeep: 220, research: 130000, color: '#e33d6e', desc: 'Upside down at sixty. The headline act.' },

    // ---- food & drink ----
    burger: { cat: 'food', name: 'Burger Grill', w: 2, h: 2, cost: 500, price: 5, upkeep: 15, research: 0, color: '#d9553a', icon: 'burger', fill: 60, serve: 1.6, litter: 0.75, desc: 'Fills hungry guests.' },
    drinks: { cat: 'drink', name: 'Drinks Cart', w: 2, h: 2, cost: 400, price: 3, upkeep: 12, research: 0, color: '#3aa0d9', icon: 'cup', fill: 65, serve: 1.2, litter: 0.6, desc: 'Cold drinks for thirsty guests.' },
    icecream: { cat: 'food', name: 'Ice Cream', w: 2, h: 2, cost: 700, price: 4, upkeep: 14, research: 1500, color: '#f08fbf', icon: 'cone', fill: 30, quench: 25, joy: 6, serve: 1.2, litter: 0.4, desc: 'Sweet. Helps hunger and thirst a little.' },
    pizza: { cat: 'food', name: 'Pizza Slice', w: 2, h: 2, cost: 900, price: 7, upkeep: 18, research: 4000, color: '#e8b33a', icon: 'pizza', fill: 75, serve: 1.8, litter: 0.75, desc: 'Big fill, big price.' },
    umbrella: { cat: 'umbrella', name: 'Umbrella Stand', w: 2, h: 2, cost: 600, price: 8, upkeep: 12, research: 0, color: '#2f9e8f', icon: 'umbrella', serve: 1.2, litter: 0, desc: 'Sells only in the rain. Guests with umbrellas stay happy and dry.' },
    gifts: { cat: 'shop', name: 'Souvenir Shop', w: 2, h: 2, cost: 1200, price: 12, upkeep: 20, research: 3000, color: '#9c5bd1', icon: 'gift', joy: 10, serve: 2.0, litter: 0, desc: 'Happy guests buy hats and plushies.' },

    // ---- facilities ----
    toilets: { cat: 'toilet', name: 'Restrooms', w: 2, h: 2, cost: 600, price: 0, upkeep: 10, research: 0, color: '#5a86c6', icon: 'wc', serve: 2.2, desc: 'A must. Guests get desperate fast.' },
    aid: { cat: 'aid', name: 'First Aid', w: 2, h: 2, cost: 900, price: 0, upkeep: 20, research: 3500, color: '#f4f4f4', icon: 'aid', serve: 3, desc: 'Sick guests recover here instead of leaving.' },

    // ---- path items (sit on a path tile) ----
    bench: { cat: 'pathitem', name: 'Bench', w: 1, h: 1, cost: 40, research: 0, desc: 'Tired guests sit and rest.' },
    bin: { cat: 'pathitem', name: 'Litter Bin', w: 1, h: 1, cost: 30, research: 0, desc: 'Guests near a bin throw litter away.' },
    lamp: { cat: 'pathitem', name: 'Lamp', w: 1, h: 1, cost: 35, research: 0, beauty: 1.5, desc: 'Makes paths a little nicer.' },

    // ---- scenery ----
    tree: { cat: 'scenery', name: 'Oak Tree', w: 1, h: 1, cost: 25, research: 0, beauty: 2, radius: 3, desc: 'Shade and charm.' },
    pine: { cat: 'scenery', name: 'Pine Tree', w: 1, h: 1, cost: 25, research: 0, beauty: 2, radius: 3, desc: 'Tall and green.' },
    flowers: { cat: 'scenery', name: 'Flower Bed', w: 1, h: 1, cost: 20, research: 0, beauty: 3, radius: 2, desc: 'Bright color near paths.' },
    hedge: { cat: 'scenery', name: 'Hedge', w: 1, h: 1, cost: 15, research: 0, beauty: 1.5, radius: 2, desc: 'Tidy green walls.' },
    fountain: { cat: 'scenery', name: 'Fountain', w: 2, h: 2, cost: 400, research: 1200, beauty: 10, radius: 5, desc: 'A sparkling centerpiece.' },
    statue: { cat: 'scenery', name: 'Statue', w: 1, h: 1, cost: 250, research: 2000, beauty: 7, radius: 4, desc: 'A proud founder in stone.' },
    topiary: { cat: 'scenery', name: 'Topiary', w: 1, h: 1, cost: 120, research: 2500, beauty: 5, radius: 3, desc: 'A hedge shaped like a bunny.' },
    palm: { cat: 'scenery', name: 'Palm Tree', w: 1, h: 1, cost: 60, research: 1500, beauty: 3, radius: 3, desc: 'A holiday feel.' },
  };

  const STAFF = {
    cleaner: { name: 'Cleaner', hire: 200, wage: 60, research: 0, color: '#3fa34d', desc: 'Sweeps litter and sick off paths.' },
    mechanic: { name: 'Mechanic', hire: 300, wage: 90, research: 0, color: '#3a6fd9', desc: 'Fixes breakdowns and inspects rides.' },
    entertainer: { name: 'Entertainer', hire: 350, wage: 80, research: 4500, color: '#e0a32a', desc: 'Cheers up guests and makes queues bearable.' },
  };

  // Research shop also sells park services (one-off purchases, not a perk draft).
  const SERVICES = {
    maps: { name: 'Park Maps', cost: 3000, desc: 'Guests find what they need faster and get lost less.' },
    umbrellas: { name: 'Shade Canopies', cost: 6000, desc: 'Benches and queues shade guests: tiredness builds slower.' },
    tickets: { name: 'Fast Turnstiles', cost: 8000, desc: 'Rides load faster: shorter queues.' },
    training: { name: 'Staff Training', cost: 12000, desc: 'Staff walk 30% faster and fix rides sooner.' },
  };

  const CAMPAIGNS = {
    flyers: { name: 'Flyers', cost: 800, months: 1, boost: 0.25, desc: '+25% new guests for 1 month.' },
    radio: { name: 'Radio Ads', cost: 3000, months: 2, boost: 0.5, desc: '+50% new guests for 2 months.' },
    tv: { name: 'TV Campaign', cost: 12000, months: 3, boost: 1.0, desc: '+100% new guests for 3 months.' },
  };

  const MONTHS = ['Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct'];
  const MONTH_SECONDS = 120; // game seconds per month at 1x
  const DAYS_PER_MONTH = 30;

  // Scenario maps are generated from a seed and a few features.
  const SCENARIOS = [
    { id: 's1', name: 'Meadow Start', w: 34, h: 30, cash: 12000, goalGuests: 90, goalRating: 520, years: 1, wealth: 1, trees: 30, ponds: 1, river: false, seed: 11, blurb: 'A flat green field and a small loan of faith. Get your first crowd in.' },
    { id: 's2', name: 'Riverside Fair', w: 40, h: 34, cash: 14000, goalGuests: 250, goalRating: 600, years: 2, wealth: 1.1, trees: 50, ponds: 0, river: true, seed: 23, blurb: 'A river cuts the land in two. Bridge it and fill both banks.' },
    { id: 's3', name: 'Tight Budget', w: 40, h: 36, cash: 9000, goalGuests: 350, goalRating: 640, years: 3, wealth: 0.9, trees: 70, ponds: 2, river: false, seed: 37, blurb: 'Little money and thrifty guests. Every dollar must work.' },
    { id: 's4', name: 'Forest Clearing', w: 46, h: 40, cash: 16000, goalGuests: 580, goalRating: 750, years: 3, wealth: 1.2, own: [20, 18], land: 50, trees: 260, ponds: 2, river: false, seed: 41, blurb: 'Dense woods. Clearing costs money, but beauty is free.' },
    { id: 's5', name: 'Lakeside Resort', w: 50, h: 44, cash: 20000, goalGuests: 800, goalRating: 800, years: 7, wealth: 1.35, own: [22, 18], land: 80, trees: 120, ponds: 0, lake: true, river: false, seed: 53, blurb: 'Wealthy visitors expect a beautiful lakeside park.' },
    { id: 's6', name: 'Grand Park', w: 58, h: 50, cash: 25000, goalGuests: 1200, goalRating: 820, years: 9, wealth: 1.5, own: [24, 18], land: 110, trees: 160, ponds: 3, river: true, seed: 67, blurb: 'The big one. Build the region\'s favorite park.' },
    { id: 's7', name: 'Coaster Canyon', after: 's3', w: 46, h: 40, cash: 30000, goalGuests: 600, goalRating: 740, goalCoaster: 7, coasterFans: 3, unlock: ['custom'], years: 3, wealth: 1.2, own: [22, 20], land: 60, trees: 70, ponds: 1, river: false, seed: 77, blurb: 'Coaster fans come from miles away for a great home-built ride. Design one with excitement 7+.' },
    { id: 's8', name: 'Rainy Valley', after: 's2', w: 44, h: 38, cash: 15000, goalGuests: 360, goalRating: 660, years: 2, rainy: 0.8, unlock: ['rapids'], wealth: 1.1, trees: 90, ponds: 3, river: false, seed: 89, blurb: 'It rains here half the summer. Covered and water rides keep the crowds; umbrella stands do a roaring trade.' },
    { id: 's9', name: 'Summer Splash', after: 's8', w: 46, h: 40, cash: 18000, goalGuests: 540, goalRating: 700, years: 2, hot: 0.85, unlock: ['splash'], wealth: 1.15, trees: 60, ponds: 2, river: false, seed: 101, blurb: 'Long, hot summers. Water rides and plenty of drinks keep the crowds cool and happy.' },
    { id: 'sandbox', name: 'Sandbox: Meadow', w: 60, h: 52, cash: 1000000, goalGuests: 0, goalRating: 0, years: 0, wealth: 1.4, trees: 60, ponds: 2, river: false, seed: 99, sandbox: true, hot: 0.3, blurb: 'A million dollars, a big field and no deadline.' },
    { id: 'sandbox2', name: 'Sandbox: Lakeland', w: 64, h: 56, cash: 1000000, goalGuests: 0, goalRating: 0, years: 0, wealth: 1.4, trees: 220, ponds: 4, lake: true, river: true, seed: 131, sandbox: true, hot: 0.3, blurb: 'A lake, a winding river and thick woods. Bridges and shorelines, no deadline.' },
  ];

  const FIRST = ['Ava','Ben','Cleo','Dev','Eli','Fay','Gus','Hana','Ivo','Jade','Kai','Lena','Milo','Nia','Owen','Pia','Quin','Rosa','Sam','Tia','Uma','Vic','Wes','Xia','Yuri','Zoe','Ada','Bo','Cal','Dina','Ezra','Finn','Gia','Hugo','Iris','Joel','Kira','Leo','Maya','Ned','Ola','Pete','Rhea','Sol','Theo','Una','Vera','Will'];
  const LAST = ['A.','B.','C.','D.','E.','F.','G.','H.','J.','K.','L.','M.','N.','P.','R.','S.','T.','V.','W.','Z.'];

  const ACHIEVEMENTS = [
    { id: 'firstride', name: 'Grand Opening', desc: 'A guest finishes their first ride.' },
    { id: 'firstfood', name: 'Snack Time', desc: 'Sell your first food or drink.' },
    { id: 'g50', name: 'Busy Day', desc: '50 guests in the park at once.' },
    { id: 'g150', name: 'Crowd Pleaser', desc: '150 guests in the park at once.' },
    { id: 'g400', name: 'Packed Paths', desc: '400 guests in the park at once.' },
    { id: 'g800', name: 'Theme Town', desc: '800 guests in the park at once.' },
    { id: 'g1200', name: 'Mega Park', desc: '1,200 guests in the park at once.' },
    { id: 'r700', name: 'Well Loved', desc: 'Reach a park rating of 700.' },
    { id: 'r850', name: 'Five Stars', desc: 'Reach a park rating of 850.' },
    { id: 'cash50k', name: 'In the Black', desc: 'Hold $50,000 at once.' },
    { id: 'cash500k', name: 'Tycoon', desc: 'Hold $500,000 at once.' },
    { id: 'rides10', name: 'Ride Collector', desc: 'Operate 10 rides in one park.' },
    { id: 'coaster', name: 'Coaster Country', desc: 'Build a coaster.' },
    { id: 'designer', name: 'Track Designer', desc: 'Finish a custom coaster with excitement 7 or more.' },
    { id: 'allresearch', name: 'Full Catalog', desc: 'Buy every item in the research shop in one park.' },
    { id: 'repairs25', name: 'Wrench Crew', desc: 'Repair 25 breakdowns.' },
    { id: 'staff10', name: 'Big Team', desc: 'Employ 10 staff in one park.' },
    { id: 'clean', name: 'Spotless', desc: '200+ guests and no litter on any path.' },
    { id: 'scenery100', name: 'Gardener', desc: 'Place 100 scenery items in one park.' },
    { id: 'visitors5k', name: 'Five Thousand Smiles', desc: '5,000 guests visit across all parks.' },
    { id: 's1', name: 'Meadow Master', desc: 'Complete Meadow Start.' },
    { id: 's2', name: 'Bridge Builder', desc: 'Complete Riverside Fair.' },
    { id: 's3', name: 'Penny Pincher', desc: 'Complete Tight Budget.' },
    { id: 's4', name: 'Woodland Wonder', desc: 'Complete Forest Clearing.' },
    { id: 's5', name: 'Resort Royalty', desc: 'Complete Lakeside Resort.' },
    { id: 's6', name: 'Grand Champion', desc: 'Complete Grand Park.' },
    { id: 's7', name: 'Canyon Legend', desc: 'Complete Coaster Canyon.' },
    { id: 's8', name: 'Rain Dancer', desc: 'Complete Rainy Valley.' },
    { id: 's9', name: 'Making Waves', desc: 'Complete Summer Splash.' },
  ];

  const api = { DEFS, STAFF, SERVICES, CAMPAIGNS, MONTHS, MONTH_SECONDS, DAYS_PER_MONTH, SCENARIOS, FIRST, LAST, ACHIEVEMENTS };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.PT_DATA = api;
})(this);
