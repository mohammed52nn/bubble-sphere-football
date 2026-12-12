import { useCallback, useEffect, useId, useRef, type ReactNode } from "react";
import { AlarmClock, ChevronLeft, Heart, Info, LogIn, Pin, PinOff, Search, X } from "lucide-react";
import { Portrait } from "@/components/football/compare/Portrait";
import { FIND_HABITS, FIND_TIPS } from "@/lib/football/find-tips";
import { MAX_PINS } from "@/lib/football/pinned";
import { recentAgo, type RecentPlayer } from "@/lib/football/recent";
import { playSound } from "@/lib/football/sound";
import type { PlayerSeed } from "@/lib/football/types";

/** How many favourites the menu lists before it sends the visitor to the full page. */
const FAVORITES_SHOWN = 5;

/** What the menu knows about the favourites: they live in the account, so signing in comes first. */
export type FavoritesState =
  | { status: "signed-out" }
  | { status: "loading" }
  | { status: "failed" }
  | { status: "ready"; items: readonly PlayerSeed[] };

interface Props {
  favorites: FavoritesState;
  /** Pinned players (this device): they stay among the bubbles. */
  pins: readonly PlayerSeed[];
  /** Profiles opened on this device, newest first. */
  recent: readonly RecentPlayer[];
  onOpenPlayer: (seed: PlayerSeed) => void;
  onUnpin: (seed: PlayerSeed) => void;
  /** Run this search on the home page. */
  onSearch: (query: string) => void;
  onClearRecent: () => void;
  onSignIn: () => void;
  onOpenFavorites: () => void;
  onOpenHall: () => void;
  onRetryFavorites: () => void;
  onClose: () => void;
}

const FOCUSABLE = "button:not([disabled]), a[href], [tabindex]:not([tabindex='-1'])";

/** A player's one-line description: the club, else the position, else the country. */
const describe = (seed: PlayerSeed) => seed.club ?? seed.position ?? seed.nationality ?? null;

const ringClass = "focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none";

/**
 * The home menu: a panel from the right edge with the visitor's favourite players, the pinned ones,
 * a short guide to finding players, and the profiles opened last. It only shows what it is given, so
 * the page decides where each list comes from.
 */
export function MenuDrawer({
  favorites,
  pins,
  recent,
  onOpenPlayer,
  onUnpin,
  onSearch,
  onClearRecent,
  onSignIn,
  onOpenFavorites,
  onOpenHall,
  onRetryFavorites,
  onClose,
}: Props) {
  const titleId = useId();
  const panel = useRef<HTMLDivElement>(null);
  const closeButton = useRef<HTMLButtonElement>(null);
  const restoreFocus = useRef(true);
  const closeRef = useRef(onClose);
  closeRef.current = onClose;

  /** Closed by the visitor's own wish (cross, tap outside, Escape): focus returns to the button that opened it. */
  const dismiss = useCallback(() => {
    playSound("close");
    closeRef.current();
  }, []);

  /** Leaving for somewhere else (a profile, a search, another page): that place takes the focus. */
  const leave = (action: () => void) => {
    restoreFocus.current = false;
    action();
    closeRef.current();
  };

  useEffect(() => {
    playSound("open");
  }, []);

  // Focus goes into the panel and comes back to the opening button; the page behind stays still.
  useEffect(() => {
    const opener = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    closeButton.current?.focus({ preventScroll: true });
    return () => {
      if (restoreFocus.current && opener?.isConnected) opener.focus({ preventScroll: true });
    };
  }, []);

  useEffect(() => {
    const root = document.documentElement;
    const overflow = document.body.style.overflow;
    root.classList.add("fb-overlay-open");
    document.body.style.overflow = "hidden";

    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        dismiss();
        return;
      }
      if (event.key !== "Tab") return;
      // Tab walks round inside the panel and never reaches the page under it.
      const items = Array.from(panel.current?.querySelectorAll<HTMLElement>(FOCUSABLE) ?? []);
      const first = items[0];
      const last = items[items.length - 1];
      if (!first || !last) return;
      const inside = panel.current?.contains(document.activeElement) ?? false;
      if (event.shiftKey && (!inside || document.activeElement === first)) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && (!inside || document.activeElement === last)) {
        event.preventDefault();
        first.focus();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("keydown", onKey);
      root.classList.remove("fb-overlay-open");
      document.body.style.overflow = overflow;
    };
  }, [dismiss]);

  const now = Date.now();

  return (
    <div className="fixed inset-0 z-50">
      <div
        aria-hidden
        className="animate-overlay-in absolute inset-0 bg-black/55"
        onClick={dismiss}
      />
      <div
        ref={panel}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        className="animate-drawer-in bg-background absolute inset-y-0 right-0 flex w-[min(22rem,calc(100vw-2.5rem))] flex-col rounded-l-3xl border-l border-white/10 shadow-2xl"
      >
        <div className="flex items-start justify-between gap-3 border-b border-white/10 px-4 pt-[max(1rem,env(safe-area-inset-top))] pb-3">
          <div className="min-w-0">
            <h2
              id={titleId}
              className="font-display text-silver-gradient text-lg leading-tight font-bold"
            >
              تخصيص تجربتك
            </h2>
            <p className="mt-1 text-[11px] leading-relaxed text-muted-foreground">
              لاعبوك المفضّلون، ومحفوظاتك، وآخر ما فتحت.
            </p>
          </div>
          <button
            ref={closeButton}
            type="button"
            onClick={dismiss}
            aria-label="إغلاق القائمة"
            className={`grid h-9 w-9 shrink-0 place-items-center rounded-full bg-white/10 text-silver/90 transition-colors hover:bg-white/15 ${ringClass}`}
          >
            <X className="h-4 w-4" aria-hidden />
          </button>
        </div>

        <div className="min-h-0 flex-1 space-y-3 overflow-y-auto overscroll-contain px-3 pt-3 pb-[max(1rem,env(safe-area-inset-bottom))]">
          <Section
            icon={<Heart className="h-4 w-4" aria-hidden />}
            title="المفضّلون"
            aside={
              favorites.status === "ready" && favorites.items.length > 0 ? (
                <Count>{favorites.items.length}</Count>
              ) : null
            }
          >
            <FavoritesBody
              favorites={favorites}
              onOpenPlayer={(seed) => leave(() => onOpenPlayer(seed))}
              onSignIn={() => leave(onSignIn)}
              onOpenAll={() => leave(onOpenFavorites)}
              onRetry={onRetryFavorites}
            />
          </Section>

          <Section
            icon={<Pin className="h-4 w-4" aria-hidden />}
            title="المحفوظات"
            note="اللاعبون المثبَّتون في فقاعاتك."
            aside={
              <Count>
                {pins.length} من {MAX_PINS}
              </Count>
            }
          >
            {pins.length === 0 ? (
              <p className="text-xs leading-relaxed text-muted-foreground">
                لا يوجد لاعب مثبَّت. اضغط مطوّلًا على أي فقاعة ثم اختر «تثبيت اللاعب» ليبقى بين
                فقاعاتك.
              </p>
            ) : (
              <ul>
                {pins.map((seed) => (
                  <PlayerRow
                    key={seed.id}
                    seed={seed}
                    hint={describe(seed)}
                    onOpen={() => leave(() => onOpenPlayer(seed))}
                    action={
                      <button
                        type="button"
                        onClick={() => {
                          playSound("tap");
                          onUnpin(seed);
                        }}
                        aria-label={`إلغاء تثبيت ${seed.displayName}`}
                        className={`grid h-10 w-10 shrink-0 place-items-center rounded-full text-muted-foreground transition-colors hover:bg-white/10 hover:text-foreground ${ringClass}`}
                      >
                        <PinOff className="h-4 w-4" aria-hidden />
                      </button>
                    }
                  />
                ))}
              </ul>
            )}
          </Section>

          <Section
            icon={<AlarmClock className="h-4 w-4" aria-hidden />}
            title="الأخيرة"
            note="آخر ملفات اللاعبين التي فتحتها، ويُحفظ هذا السجل على جهازك فقط."
            aside={
              recent.length > 0 ? (
                <button
                  type="button"
                  onClick={onClearRecent}
                  className={`inline-flex min-h-8 items-center rounded-full px-3 text-[11px] text-muted-foreground underline underline-offset-2 transition-colors hover:text-foreground ${ringClass}`}
                >
                  مسح السجل
                </button>
              ) : null
            }
          >
            {recent.length === 0 ? (
              <p className="text-xs leading-relaxed text-muted-foreground">
                ستظهر هنا ملفات اللاعبين التي تفتحها، الأحدث أولًا.
              </p>
            ) : (
              <ul>
                {recent.map((entry) => (
                  <PlayerRow
                    key={entry.seed.id}
                    seed={entry.seed}
                    hint={describe(entry.seed)}
                    trailing={recentAgo(entry.at, now)}
                    onOpen={() => leave(() => onOpenPlayer(entry.seed))}
                  />
                ))}
              </ul>
            )}
          </Section>

          <Section icon={<Info className="h-4 w-4" aria-hidden />} title="كيف تجد اللاعبين؟">
            <p className="text-xs leading-relaxed text-muted-foreground">
              جرّب أي طريقة من هذه الطرق. اضغط على المثال ليُنفَّذ البحث فورًا.
            </p>
            <ul className="mt-2 divide-y divide-white/10">
              {FIND_TIPS.map((tip) => (
                <li key={tip.id} className="py-2 first:pt-0 last:pb-0">
                  <div className="flex items-center justify-between gap-2">
                    <p className="shrink-0 text-xs font-semibold text-foreground">{tip.way}</p>
                    <button
                      type="button"
                      onClick={() => {
                        playSound("tap");
                        leave(() => onSearch(tip.example));
                      }}
                      aria-label={`ابحث عن: ${tip.example}`}
                      className={`inline-flex min-h-9 min-w-0 items-center gap-1.5 rounded-full bg-white/10 px-3 text-xs text-foreground transition-colors hover:bg-white/15 ${ringClass}`}
                    >
                      <Search className="h-3 w-3 shrink-0 text-primary" aria-hidden />
                      <span className="truncate">{tip.example}</span>
                    </button>
                  </div>
                  <p className="mt-1 text-[11px] leading-relaxed text-muted-foreground">
                    {tip.text}
                  </p>
                </li>
              ))}
            </ul>
            <ul className="mt-3 list-disc space-y-1.5 ps-4 text-[11px] leading-relaxed text-muted-foreground marker:text-primary">
              {FIND_HABITS.map((line) => (
                <li key={line}>{line}</li>
              ))}
            </ul>
            <button
              type="button"
              onClick={() => leave(onOpenHall)}
              className={`mt-2 inline-flex min-h-9 items-center gap-1 rounded-full px-3 text-xs font-medium text-primary transition-colors hover:bg-white/10 ${ringClass}`}
            >
              تصفّح صالة اللاعبين
              <ChevronLeft className="h-3.5 w-3.5" aria-hidden />
            </button>
          </Section>
        </div>
      </div>
    </div>
  );
}

function FavoritesBody({
  favorites,
  onOpenPlayer,
  onSignIn,
  onOpenAll,
  onRetry,
}: {
  favorites: FavoritesState;
  onOpenPlayer: (seed: PlayerSeed) => void;
  onSignIn: () => void;
  onOpenAll: () => void;
  onRetry: () => void;
}) {
  if (favorites.status === "signed-out") {
    return (
      <>
        <p className="text-xs leading-relaxed text-muted-foreground">
          سجّل الدخول لتحفظ لاعبيك المفضّلين في حسابك، فتجدهم على أي جهاز.
        </p>
        <button
          type="button"
          onClick={onSignIn}
          className={`btn-primary-glass mt-2.5 inline-flex min-h-9 items-center gap-1.5 rounded-full px-4 text-xs font-semibold text-primary-foreground ${ringClass}`}
        >
          <LogIn className="h-3.5 w-3.5" aria-hidden />
          تسجيل الدخول
        </button>
      </>
    );
  }
  if (favorites.status === "loading") {
    return (
      <p role="status" className="text-xs text-muted-foreground">
        جارٍ تحميل المفضّلة…
      </p>
    );
  }
  if (favorites.status === "failed") {
    return (
      <>
        <p role="status" className="text-xs text-muted-foreground">
          تعذّر تحميل المفضّلة.
        </p>
        <button
          type="button"
          onClick={onRetry}
          className={`mt-1.5 inline-flex min-h-9 items-center rounded-full px-3 text-xs font-medium text-primary transition-colors hover:bg-white/10 ${ringClass}`}
        >
          إعادة المحاولة
        </button>
      </>
    );
  }
  if (favorites.items.length === 0) {
    return (
      <p className="text-xs leading-relaxed text-muted-foreground">
        لم تُضف لاعبًا بعد. اضغط مطوّلًا على أي فقاعة ثم اختر «إضافة إلى المفضّلة».
      </p>
    );
  }
  const shown = favorites.items.slice(0, FAVORITES_SHOWN);
  return (
    <>
      <ul>
        {shown.map((seed) => (
          <PlayerRow
            key={seed.id}
            seed={seed}
            hint={seed.latinName}
            onOpen={() => onOpenPlayer(seed)}
          />
        ))}
      </ul>
      {favorites.items.length > FAVORITES_SHOWN ? (
        <button
          type="button"
          onClick={onOpenAll}
          className={`mt-1 inline-flex min-h-9 items-center gap-1 rounded-full px-3 text-xs font-medium text-primary transition-colors hover:bg-white/10 ${ringClass}`}
        >
          عرض الكل ({favorites.items.length})
          <ChevronLeft className="h-3.5 w-3.5" aria-hidden />
        </button>
      ) : null}
    </>
  );
}

function Section({
  icon,
  title,
  note,
  aside,
  children,
}: {
  icon: ReactNode;
  title: string;
  note?: string | undefined;
  aside?: ReactNode;
  children: ReactNode;
}) {
  const id = useId();
  return (
    <section
      aria-labelledby={id}
      className="rounded-2xl border border-white/10 bg-white/[0.04] p-3"
    >
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <h3
            id={id}
            className="font-display flex items-center gap-2 text-sm font-semibold text-foreground"
          >
            <span className="text-primary">{icon}</span>
            {title}
          </h3>
          {note ? (
            <p className="mt-0.5 text-[11px] leading-relaxed text-muted-foreground">{note}</p>
          ) : null}
        </div>
        {aside ? <div className="shrink-0">{aside}</div> : null}
      </div>
      <div className="mt-2">{children}</div>
    </section>
  );
}

function Count({ children }: { children: ReactNode }) {
  return (
    <span className="rounded-full bg-white/10 px-2 py-0.5 text-[11px] text-muted-foreground">
      {children}
    </span>
  );
}

function PlayerRow({
  seed,
  hint,
  trailing,
  action,
  onOpen,
}: {
  seed: PlayerSeed;
  hint?: string | null | undefined;
  trailing?: string | undefined;
  action?: ReactNode;
  onOpen: () => void;
}) {
  return (
    <li className="flex items-center gap-1">
      <button
        type="button"
        onClick={onOpen}
        className={`flex min-w-0 flex-1 items-center gap-3 rounded-xl px-2 py-1.5 text-start transition-colors hover:bg-white/10 ${ringClass}`}
      >
        <span aria-hidden className="shrink-0">
          <Portrait
            src={seed.image}
            name={seed.displayName}
            latinName={seed.latinName}
            compact
            className="h-10 w-10"
          />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block truncate text-sm font-medium text-foreground">
            {seed.displayName}
          </span>
          {hint ? (
            <span className="block truncate text-[11px] text-muted-foreground">
              <bdi>{hint}</bdi>
            </span>
          ) : null}
        </span>
        {trailing ? (
          <span className="shrink-0 text-[11px] text-muted-foreground">{trailing}</span>
        ) : null}
      </button>
      {action}
    </li>
  );
}
