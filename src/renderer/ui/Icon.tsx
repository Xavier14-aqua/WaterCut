import type { ReactNode } from 'react';

type IconName =
  | 'journal'
  | 'projects'
  | 'library'
  | 'studio'
  | 'settings'
  | 'arrow'
  | 'plus';

/** Shared, decorative icons; the adjacent control text supplies its name. */
export function Icon({
  name,
  className = '',
}: {
  name: IconName;
  className?: string;
}) {
  const paths: Record<IconName, ReactNode> = {
    journal: (
      <>
        <rect x="4" y="3" width="16" height="18" rx="1.5" />
        <path d="M8 3v18M11.5 8h5.5M11.5 12h5.5M11.5 16h3.5" />
      </>
    ),
    projects: (
      <>
        <rect x="4" y="3" width="16" height="18" rx="1" />
        <path d="M4 8h16M4 12h16M4 16h16M9 3v18M15 3v18" />
      </>
    ),
    library: (
      <>
        <path d="M7 6.5v-2a1 1 0 0 1 1-1h8a1 1 0 0 1 1 1v2" />
        <path d="M5.25 9.5v-2a1 1 0 0 1 1-1h11.5a1 1 0 0 1 1 1v2" />
        <rect x="3.5" y="9.5" width="17" height="11" rx="1.5" />
        <path d="M9.5 14.5h5" />
      </>
    ),
    studio: (
      <>
        <rect x="5" y="3" width="14" height="18" rx="1" />
        <path d="M8 7h8M8 11h8M8 15h8M8 18h5" />
      </>
    ),
    settings: (
      <>
        <path d="m9 3 .6-1h4.8l.6 2 2 .9 2-.5 2.4 4.2-1.5 1.5V13l1.5 1.4-2.4 4.2-2-.5-2 1-.6 1.9h-4.8L9 19l-2-1-2 .6-2.4-4.2L4 13v-2.8L2.6 8.7 5 4.5l2 .5Z" />
        <circle cx="12" cy="11.5" r="3" />
      </>
    ),
    arrow: <path d="M5 19 19 5M6 5h13v13" />,
    plus: <path d="M12 5v14M5 12h14" />,
  };
  return (
    <svg
      className={`ui-icon ${className}`}
      viewBox="0 0 24 24"
      aria-hidden="true"
      focusable="false"
    >
      {paths[name]}
    </svg>
  );
}
