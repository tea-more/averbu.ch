// Lucide file-text, globe and github paths from the supplied portfolio markup.
const resources = [
  {
    key: 'post',
    label: 'Blog post',
    icon: <>
      <path d="M6 22a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h8a2.4 2.4 0 0 1 1.704.706l3.588 3.588A2.4 2.4 0 0 1 20 8v12a2 2 0 0 1-2 2z" />
      <path d="M14 2v5a1 1 0 0 0 1 1h5M10 9H8M16 13H8M16 17H8" />
    </>,
  },
  {
    key: 'site',
    label: 'Website',
    icon: <>
      <circle cx="12" cy="12" r="10" />
      <path d="M12 2a14.5 14.5 0 0 0 0 20 14.5 14.5 0 0 0 0-20M2 12h20" />
    </>,
  },
  {
    key: 'code',
    label: 'GitHub',
    icon: <>
      <path d="M15 22v-4a4.8 4.8 0 0 0-1-3.5c3 0 6-2 6-5.5.08-1.25-.27-2.48-1-3.5.28-1.15.28-2.35 0-3.5 0 0-1 0-3 1.5-2.64-.5-5.36-.5-8 0C6 2 5 2 5 2c-.3 1.15-.3 2.35 0 3.5A5.403 5.403 0 0 0 4 9c0 3.5 3 5.5 6 5.5-.39.49-.68 1.05-.85 1.65-.17.6-.22 1.23-.15 1.85v4" />
      <path d="M9 18c-4.51 2-5-2-7-2" />
    </>,
  },
]

export function ResourceLinks({ item }) {
  const links = resources.filter(({ key }) => item[key])
  if (!links.length) return null

  return (
    <span className="resource-links">
      {links.map(({ key, label, icon }) => (
        <a key={key} className="resource-link" href={item[key]} target="_blank"
          rel="noopener noreferrer" aria-label={`${item.short ?? item.title} — ${label}`} title={label}>
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor"
            strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
            {icon}
          </svg>
        </a>
      ))}
    </span>
  )
}
