// Known Capital Region venues. Coordinates are approximate (good to ~100 m),
// which is plenty for "walkable / nearby / worth the trip" sorting.
// `aliases` are lowercase substrings used to match venue names from feeds.
export const HOME = { name: 'Albany Med', lat: 42.6527, lon: -73.7752 };

export const VENUES = [
  { name: 'Lark Hall', city: 'Albany, NY', lat: 42.6539, lon: -73.7628, aliases: ['lark hall'], fav: true },
  { name: 'The Egg', city: 'Albany, NY', lat: 42.6513, lon: -73.7598, aliases: ['the egg', 'hart theatre', 'swyer theatre'], fav: true },
  { name: 'Empire Live', city: 'Albany, NY', lat: 42.6533, lon: -73.7519, aliases: ['empire live', 'empire underground'] },
  { name: 'The Hollow', city: 'Albany, NY', lat: 42.6521, lon: -73.7515, aliases: ['the hollow', 'hollow bar'] },
  { name: 'MVP Arena', city: 'Albany, NY', lat: 42.6487, lon: -73.7546, aliases: ['mvp arena', 'times union center'], fav: true },
  { name: 'Palace Theatre', city: 'Albany, NY', lat: 42.6553, lon: -73.7513, aliases: ['palace theatre', 'palace theater'] },
  { name: "Pauly's Hotel", city: 'Albany, NY', lat: 42.6629, lon: -73.7713, aliases: ["pauly's hotel", 'paulys hotel'] },
  { name: 'Troy Savings Bank Music Hall', city: 'Troy, NY', lat: 42.7316, lon: -73.6893, aliases: ['troy savings bank', 'troy music hall'], fav: true },
  { name: 'Cohoes Music Hall', city: 'Cohoes, NY', lat: 42.7748, lon: -73.7003, aliases: ['cohoes music hall'], fav: true },
  { name: 'Frog Alley Brewing', city: 'Schenectady, NY', lat: 42.8147, lon: -73.9450, aliases: ['frog alley'], fav: true },
  { name: 'The Van Dyck', city: 'Schenectady, NY', lat: 42.8166, lon: -73.9393, aliases: ['van dyck', 'van dyke', 'vdmc'], fav: true },
  { name: 'Hudson Hall', city: 'Hudson, NY', lat: 42.2512, lon: -73.7887, aliases: ['hudson hall', 'hudson opera house'], fav: true },
  { name: 'Proctors', city: 'Schenectady, NY', lat: 42.8136, lon: -73.9431, aliases: ['proctors', 'proctor'] },
  { name: 'Caffè Lena', city: 'Saratoga Springs, NY', lat: 43.0820, lon: -73.7862, aliases: ['caffe lena', 'caffè lena'] },
  { name: 'Putnam Place', city: 'Saratoga Springs, NY', lat: 43.0826, lon: -73.7851, aliases: ['putnam place'] },
  { name: 'Saratoga Performing Arts Center', city: 'Saratoga Springs, NY', lat: 43.0614, lon: -73.8050, aliases: ['saratoga performing arts', 'spac', 'broadview stage'], fav: true },
];

export function matchVenue(name = '') {
  const n = name.toLowerCase();
  return VENUES.find(v => v.aliases.some(a => n.includes(a)));
}

// Pages that list upcoming shows. The scraper reads schema.org Event data
// (JSON-LD) from each. Add a venue's calendar URL here to include it.
export const SCRAPE_SOURCES = [
  // Public event-calendar APIs (WordPress "The Events Calendar").
  { label: '518scene', type: 'tribe', url: 'https://518scene.com' },
  { label: 'The Cat Albany', type: 'tribe', url: 'https://thecatalbany.com' },
  { label: 'The Egg', type: 'tribe', url: 'https://theegg.org', venue: 'The Egg' },
  { label: 'Caffè Lena', type: 'tribe', url: 'https://www.caffelena.org', venue: 'Caffè Lena' },
  { label: 'Hudson Hall', type: 'tribe', url: 'https://hudsonhall.org', venue: 'Hudson Hall' },
  // Pages with schema.org Event data (JSON-LD).
  { label: 'Hudson Hall (American Arenas)', url: 'https://americanarenas.com/venue/hudson-hall/', venue: 'Hudson Hall' },
  { label: 'Lark Hall (American Arenas)', url: 'https://americanarenas.com/venue/lark-hall-albany/', venue: 'Lark Hall' },
  { label: 'Cohoes Music Hall (American Arenas)', url: 'https://americanarenas.com/venue/cohoes-music-hall/', venue: 'Cohoes Music Hall' },
  { label: 'Troy Music Hall', url: 'https://www.troymusichall.org/events/', venue: 'Troy Savings Bank Music Hall' },
  { label: 'Upstate Concerts Albany', url: 'https://upstateconcerts.com/albany/' },
];
