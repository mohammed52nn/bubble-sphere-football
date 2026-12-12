import { useEffect, useRef, useState, type ReactNode } from "react";
import { RefreshCw, Search, Sparkles, Volume2, VolumeX, X } from "lucide-react";
import { useSoundEnabled } from "@/hooks/useSoundEnabled";
import { useSearchSuggestions } from "@/hooks/useSearchSuggestions";
import { AccountMenu } from "@/components/auth/AccountMenu";
import { MenuIcon } from "@/components/football/MenuIcon";
import {
  SUGGESTIONS_ID,
  SearchSuggestions,
  suggestionId,
} from "@/components/football/SearchSuggestions";
import { playSound } from "@/lib/football/sound";
import { MIN_CHARS, nextCursor, type Suggestion } from "@/lib/football/suggest";
import { cn } from "@/lib/utils";

interface Props {
  value: string;
  busy: boolean;
  interpretation: string | null;
  sources?: { label: string; url: string }[];
  onSubmit: (query: string) => void;
  onClear: () => void;
  onShuffle: () => void;
  onFocusChange: (focused: boolean) => void;
  /** Shown directly above the search field (the "compare players" entry). */
  aboveSearch?: ReactNode | undefined;
  /** Opens the home menu; the menu button is drawn only when this is given. */
  onOpenMenu?: (() => void) | undefined;
  /** The menu is open right now (for screen readers). */
  menuOpen?: boolean | undefined;
}

export function ResearchBox({
  value,
  busy,
  interpretation,
  sources,
  onSubmit,
  onClear,
  onShuffle,
  onFocusChange,
  aboveSearch,
  onOpenMenu,
  menuOpen,
}: Props) {
  const [draft, setDraft] = useState(value);
  // A search started somewhere else (the home menu's examples) must show in the field too. While the
  // visitor types, `value` stays as it was, so this never overwrites what is being typed.
  useEffect(() => {
    setDraft(value);
  }, [value]);
  const sound = useSoundEnabled();
  const input = useRef<HTMLInputElement>(null);
  const [focused, setFocused] = useState(false);
  // Closed by choosing, searching or Escape; typing opens it again.
  const [dismissed, setDismissed] = useState(false);
  const [cursor, setCursor] = useState(-1);
  const suggestions = useSearchSuggestions(draft, focused);
  const open =
    focused &&
    !dismissed &&
    draft.trim().length >= MIN_CHARS &&
    (suggestions.rows.length > 0 || suggestions.pending);

  /** Search for exactly this text and close the list. */
  const search = (text: string) => {
    setDraft(text);
    setDismissed(true);
    setCursor(-1);
    onSubmit(text);
    input.current?.blur();
  };
  const pick = (row: Suggestion) => {
    playSound("tap");
    search(row.label);
  };

  return (
    // `relative z-30`: the list must stay above the bubbles that float below the search box.
    <div className="animate-rise-in relative z-30 px-4 pt-[max(0.75rem,env(safe-area-inset-top))]">
      <div className="mx-auto w-full max-w-xl">
        <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2 px-1 pb-2">
          <div className="flex min-w-0 items-center gap-2">
            {onOpenMenu ? (
              <button
                type="button"
                onClick={onOpenMenu}
                aria-label="فتح القائمة"
                aria-haspopup="dialog"
                aria-expanded={menuOpen === true}
                className="glass-panel flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-silver/90 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
              >
                <MenuIcon className="h-5 w-5" />
              </button>
            ) : null}
            {/* A little smaller on narrow phones, so the menu button next to it never pushes the buttons onto a second row. */}
            <h1 className="font-display text-silver-gradient text-[length:clamp(1rem,4.6vw,1.125rem)] leading-none font-bold tracking-tight">
              فقاعات كرة القدم
            </h1>
          </div>
          <div className="ms-auto flex items-center gap-2">
            <AccountMenu />
            <button
              type="button"
              onClick={() => sound.setOn(!sound.on)}
              aria-label={sound.on ? "كتم الأصوات" : "تشغيل الأصوات"}
              aria-pressed={sound.on}
              className="glass-panel flex h-9 w-9 items-center justify-center rounded-full text-silver/90 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
            >
              {sound.on ? (
                <Volume2 className="h-4 w-4" aria-hidden />
              ) : (
                <VolumeX className="h-4 w-4" aria-hidden />
              )}
            </button>
            <button
              type="button"
              onClick={() => {
                playSound("refresh");
                onShuffle();
              }}
              aria-label="اكتشاف مجموعة جديدة"
              className="glass-panel flex h-9 w-9 items-center justify-center rounded-full text-silver/90 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
            >
              <RefreshCw className={cn("h-4 w-4", busy && "animate-spin")} aria-hidden />
            </button>
          </div>
        </div>

        {aboveSearch ? <div className="pb-2.5">{aboveSearch}</div> : null}

        <div className="relative">
          <form
            onSubmit={(event) => {
              event.preventDefault();
              // Enter on a highlighted suggestion chooses it; otherwise the typed text is searched as before.
              const chosen = open && cursor >= 0 ? suggestions.rows[cursor] : undefined;
              search(chosen ? chosen.label : draft.trim());
            }}
            className="glass-panel search-field flex items-center gap-2 rounded-full px-3 py-2"
          >
            <Search className="h-4 w-4 shrink-0 text-primary/90" aria-hidden />
            <input
              ref={input}
              value={draft}
              onChange={(event) => {
                setDraft(event.target.value);
                setDismissed(false);
                setCursor(-1);
              }}
              onFocus={() => {
                setFocused(true);
                onFocusChange(true);
              }}
              onBlur={() => {
                setFocused(false);
                setCursor(-1);
                onFocusChange(false);
              }}
              onKeyDown={(event) => {
                if (!open) return;
                if (event.key === "ArrowDown" || event.key === "ArrowUp") {
                  event.preventDefault();
                  setCursor((current) =>
                    nextCursor(
                      current,
                      event.key as "ArrowDown" | "ArrowUp",
                      suggestions.rows.length,
                    ),
                  );
                } else if (event.key === "Escape") {
                  event.preventDefault();
                  setDismissed(true);
                  setCursor(-1);
                }
              }}
              role="combobox"
              aria-expanded={open}
              aria-controls={SUGGESTIONS_ID}
              aria-autocomplete="list"
              aria-activedescendant={open && cursor >= 0 ? suggestionId(cursor) : undefined}
              autoComplete="off"
              enterKeyHint="search"
              placeholder="اسم لاعب، نادٍ، دوري، أو سؤال..."
              aria-label="ابحث عن لاعبين"
              className="min-w-0 flex-1 bg-transparent py-1 text-sm text-foreground placeholder:text-muted-foreground/80 focus:outline-none"
            />
            {draft.length > 0 && (
              <button
                type="button"
                aria-label="مسح البحث"
                onClick={() => {
                  setDraft("");
                  onClear();
                }}
                className="flex h-7 w-7 items-center justify-center rounded-full text-muted-foreground transition-colors hover:text-foreground"
              >
                <X className="h-4 w-4" aria-hidden />
              </button>
            )}
            <button
              type="submit"
              disabled={busy}
              className="btn-primary-glass rounded-full px-4 py-1.5 text-xs font-semibold text-primary-foreground transition-transform hover:scale-[1.03] active:scale-95 disabled:opacity-60 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
            >
              بحث
            </button>
          </form>
          {open && (
            <SearchSuggestions
              rows={suggestions.rows}
              active={cursor}
              pending={suggestions.pending}
              onPick={pick}
              onHover={setCursor}
            />
          )}
        </div>

        {interpretation && (
          <p className="animate-rise-in mt-2 flex items-start gap-1.5 px-2 text-[12px] leading-relaxed text-muted-foreground">
            <Sparkles className="mt-[2px] h-3.5 w-3.5 shrink-0 text-accent/90" aria-hidden />
            <span>{interpretation}</span>
          </p>
        )}
        {sources && sources.length > 0 && (
          <div className="mt-1 flex flex-wrap gap-x-3 gap-y-1 px-2 text-[11px] text-primary">
            {sources.map(source => (
              <a key={source.url} href={source.url} target="_blank" rel="noopener noreferrer" className="underline underline-offset-2">
                {source.label}
              </a>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
