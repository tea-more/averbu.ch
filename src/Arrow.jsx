export function Arrow({ direction = 'out' }) {
  return (
    <svg className={'arrow ' + direction} aria-hidden="true" viewBox="0 0 16 16"
      fill="none" stroke="currentColor" strokeWidth="1.3">
      <path d="M1 8h13M8 2l6 6-6 6" />
    </svg>
  );
}
