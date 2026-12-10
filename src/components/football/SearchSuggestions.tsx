import { initialsOf } from "@/lib/football/format";
import type { Suggestion } from "@/lib/football/suggest";
import { cn } from "@/lib/utils";

export const SUGGESTIONS_ID = "search-suggestions";
export const suggestionId = (index: number) => `search-suggestion-${index}`;

interface Props {
  rows: Suggestion[];
  /** Highlighted row (keyboard or pointer); -1 = none. */
  active: number;
  /** The web answer is still coming; with no rows yet a short waiting line is shown. */
  pending: boolean;
  onPick: (row: Suggestion) => void;
  onHover: (index: number) => void;
}

/** The drop-down under the search field. It never takes focus away from the field (the keyboard stays up). */
export function SearchSuggestions({ rows, active, pending, onPick, onHover }: Props) {
  return (
    <div
      className="glass-card absolute inset-x-0 top-full z-40 mt-2 overflow-hidden rounded-2xl p-1.5"
      // Nearly solid on purpose (the same tint as the app's menus): the floating bubbles behind the list
      // would otherwise show through the glass and make the names hard to read.
      style={{ backgroundColor: "var(--popover)" }}
      // Pressing a row must not blur the field first: the choice would be lost and the keyboard would drop.
      onMouseDown={(event) => event.preventDefault()}
    >
      {rows.length === 0 ? (
        <p role="status" className="px-3 py-2.5 text-xs text-muted-foreground">
          {pending ? "جارٍ البحث…" : ""}
        </p>
      ) : (
        <>
          <ul id={SUGGESTIONS_ID} role="listbox" aria-label="اقتراحات البحث">
            {rows.map((row, index) => (
              <li
                key={`${row.source}:${row.qid ?? row.label}`}
                id={suggestionId(index)}
                role="option"
                aria-selected={index === active}
                onClick={() => onPick(row)}
                onPointerEnter={() => onHover(index)}
                className={cn(
                  "flex cursor-pointer items-center gap-2.5 rounded-xl px-2.5 py-2 transition-colors",
                  index === active && "bg-white/10",
                )}
              >
                <span
                  aria-hidden
                  className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-white/10 text-[11px] font-semibold text-silver"
                >
                  {initialsOf(row.label)}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-medium text-foreground">
                    {row.label}
                  </span>
                  {row.hint && (
                    <span className="block truncate text-[11px] text-muted-foreground">
                      <bdi>{row.hint}</bdi>
                    </span>
                  )}
                </span>
              </li>
            ))}
          </ul>
          <p role="status" className="sr-only">
            {rows.length} اقتراحات
          </p>
        </>
      )}
    </div>
  );
}
