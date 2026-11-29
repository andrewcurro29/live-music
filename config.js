// Public settings for the app. Nothing here is secret.
// Spotify Client ID comes from https://developer.spotify.com/dashboard
// (create an app, add this site's URL as a Redirect URI, tick "Web API").
window.APP_CONFIG = {
  spotifyClientId: '',
  // How far you'd travel for an artist you love, in miles.
  roadTripMiles: 400,
  // Anything within this distance of home counts as walkable.
  walkMiles: 1.5,
  // Genres you both like. Shows matching these get picked even without a Spotify match.
  likedGenres: ['funk', 'bluegrass', 'jam band', 'rock', 'folk'],
  // Your top artists, pulled from your Spotify listening (Nov 2026). Used to pick
  // shows without needing a Spotify login, and to find tour dates for road trips.
  favoriteArtists: [
    'Fleetwood Mac', 'The Lumineers', 'Billy Strings', 'AJ Lee & Blue Summit', 'Neil Young',
    'The Brothers Comatose', 'Sierra Ferrell', 'Emily Nenni', 'The Band', 'Ocie Elliott',
    'Little Feat', 'Gregory Alan Isakov', 'Dirty Heads', 'Norah Jones', 'Bob Dylan',
    'Dire Straits', 'Bella White', 'Dave Matthews Band', 'Slightly Stoopid', 'Fugees',
  ],
};
