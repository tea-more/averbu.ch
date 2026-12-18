import { model } from './config.js';
import { retry } from './store.js';

// Draw the site's 16-pixel favicon directly so the steam can move independently.
export function Tea() {
  return <svg className="tea" viewBox="0 0 16 16" fill="currentColor" aria-hidden="true">
    <path d="M1 6h13v1h1v3h-1v1h-4v1H9v1H4v-1H3v-1H2v-1H1zm2 1v2h1V7zm8 0v3h2V7zM0 14h14v1h-2v1H1v-1H0z" fillRule="evenodd" />
    <path className="steam" d="M6 0h1v1H6zM4 1h1v1H4zM5 2h1v1H5zM4 3h1v1H4zM5 4h1v1H5z" />
    <path className="steam" d="M9 0h1v1H9zM8 1h1v1H8zM9 2h1v1H9zM8 3h1v1H8zM9 4h1v1H9z" />
  </svg>;
}

export function Glyph({ kind }) {
  const paths = {
    done: 'M3.5 10.5 8 15l9-10',
    retry: 'M16.5 9a6.5 6.5 0 1 0-1.6 5.5M16.5 4v5h-5',
    close: 'm5 5 10 10M15 5 5 15',
    clear: 'M3 5h14M8 5V3h4v2M5 5l1 12h8l1-12M8.5 8v6m3-6v6',
    enter: 'M10 16V4m-5 5 5-5 5 5',
    go: 'M4 10h12m-5-5 5 5-5 5',
  };
  return <svg viewBox="0 0 20 20" width="18" height="18" fill="none" stroke="currentColor"
    strokeWidth="1.45" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    {kind === 'stop' ? <rect x="5" y="5" width="10" height="10" rx="1.5" fill="currentColor" stroke="none" /> :
      <path d={paths[kind]} />}
  </svg>;
}

const errors = {
  https: 'Chat needs HTTPS',
  browser: 'Chat unavailable in this browser',
  storage: 'Storage unavailable',
  download: 'Download interrupted',
  startup: 'Couldn’t start chat',
};

export function chipProgress({ phase, part, cached }) {
  if (phase === 'ready' || phase === 'failed' || phase === 'unsupported') return -1;
  if (cached || phase === 'starting' || phase === 'fetched') return 1;
  return Math.max(0, Math.min(1, part || 0));
}

// Adapted from React Bits CallChip. The check waits for a successful warm-up.
export function CallChip({ state }) {
  const { phase, cached, reason } = state;
  const done = phase === 'ready';
  const retryable = phase === 'failed';
  const error = retryable || phase === 'unsupported';
  const loading = cached || phase === 'starting' || phase === 'fetched';
  const percent = Math.floor(chipProgress(state) * 100);
  const label = error ? errors[reason] ?? 'Couldn’t load chat' : done ? 'Ready' :
    loading ? 'Starting ' + model.name : 'Downloading ' + model.megabytes + ' MB';
  const glyph = done ? 'done' : error ? 'retry' : 'tea';
  return (
    <div className="call-chip" data-state={error ? 'error' : done ? 'done' : loading ? 'starting' : 'fetching'}>
      <span className="call-mark">
        <span key={glyph}>{glyph === 'tea' ? <Tea /> : <Glyph kind={glyph} />}</span>
      </span>
      <span className="call-copy" role="status">{label}</span>
      {!error && !done && (loading ? <span className="thinking" aria-hidden="true"><i/><i/><i/></span> :
        <span className="progress-number" role="progressbar" aria-label={'Download ' + model.name}
          aria-valuenow={percent} aria-valuemin="0" aria-valuemax="100">{percent}%</span>)}
      {retryable && <button className="retry-model" type="button" onClick={retry}>Retry</button>}
    </div>
  );
}
