/**
 * The menu mark: two rounded lines, the upper one longer, both starting from the same edge.
 * Drawn here because the icon set has no two-line version (its "menu" has three equal lines).
 */
export function MenuIcon({ className }: { className?: string | undefined }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      aria-hidden="true"
      focusable="false"
      className={className}
    >
      <path d="M4 9h16" />
      <path d="M4 15h9.5" />
    </svg>
  );
}
