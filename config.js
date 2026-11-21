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
};
