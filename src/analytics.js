// Keep local builds, private evaluations and offline copies out of the dashboard.
export function startAnalytics({ location, document }) {
  if (location.origin !== 'https://averbu.ch' || document.querySelector('script[data-cf-beacon]')) return;
  const beacon = document.createElement('script');
  beacon.type = 'module';
  beacon.src = 'https://static.cloudflareinsights.com/beacon.min.js';
  beacon.dataset.cfBeacon = JSON.stringify({ token: '8545b0535d82495c9de430aef3585f16' });
  document.head.append(beacon);
}
