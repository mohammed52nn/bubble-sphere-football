import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Info, Pencil, Plus, Share2, X } from "lucide-react";
import { toast } from "sonner";
import { CompareSection } from "./CompareSection";
import { CompareUpdateNotice } from "./CompareUpdateNotice";
import { FaceOff, type FaceSideData } from "./FaceOff";
import { PlayerPicker } from "./PlayerPicker";
import { Portrait } from "./Portrait";
import { RadarChart } from "./RadarChart";
import { VersusList } from "./VersusList";
import { useComparisonProfile } from "@/hooks/useComparisonProfile";
import { useShownClub } from "@/hooks/useShownClub";
import { discoverPlayers } from "@/lib/football.functions";
import {
  BASIS_NOTE,
  buildCompareUrl,
  buildComparison,
  formatMetric,
  isCoachSeed,
  isSamePlayer,
  latinSlug,
  type Comparison,
} from "@/lib/football/compare";
import {
  renderShareCard,
  shareComparisonBlob,
  type ShareCardInput,
} from "@/lib/football/compare-share";
import { playSound } from "@/lib/football/sound";
import type { PlayerProfile, PlayerSeed } from "@/lib/football/types";
import { cn } from "@/lib/utils";

type Side = "a" | "b";
type View = "pick" | "result";

interface Props {
  initialA: PlayerSeed | null;
  initialB: PlayerSeed | null;
  /** Players the app already knows (bubbles, pinned, favourites): the first suggestions, no network needed. */
  knownSeeds: readonly PlayerSeed[];
  /** A player screen is open on top of this one: it owns the page lock and the Escape key. */
  profileOpen: boolean;
  onOpenProfile: (seed: PlayerSeed) => void;
  onClose: () => void;
}

/** New players appended to the list we already hold (no namesake twice, no coaches, newest kept). */
function mergeSeeds(
  current: readonly PlayerSeed[],
  incoming: readonly PlayerSeed[],
  cap = 60,
): PlayerSeed[] {
  const out = [...current];
  for (const seed of incoming) {
    if (isCoachSeed(seed)) continue;
    if (out.some((existing) => isSamePlayer(existing, seed))) continue;
    out.push(seed);
  }
  return out.slice(-cap);
}

const sideLabel = (side: Side) => (side === "a" ? "اللاعب الأول" : "اللاعب الثاني");

// ---------------------------------------------------------------------------------------------------
// Selection screen
// ---------------------------------------------------------------------------------------------------

function SlotCard({
  side,
  seed,
  profile,
  club,
  active,
  onSelect,
}: {
  side: Side;
  seed: PlayerSeed | null;
  profile: PlayerProfile | null;
  club: string | null;
  active: boolean;
  onSelect: () => void;
}) {
  const name = seed ? (profile?.displayName ?? seed.displayName) : sideLabel(side);
  const detail = seed
    ? [club, profile?.position ?? seed.position]
        .filter((value): value is string => !!value)
        .join(" · ")
    : "اضغط للاختيار";
  const tint = side === "a" ? "var(--cmp-a)" : "var(--cmp-b)";

  return (
    <button
      type="button"
      onClick={onSelect}
      aria-pressed={active}
      aria-label={seed ? `تغيير ${name}` : `اختيار ${sideLabel(side)}`}
      className="glass-card relative flex min-w-0 flex-col items-center px-2 pt-4 pb-3 text-center transition-[border-color,box-shadow] duration-300 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
      style={
        active
          ? {
              borderColor: `color-mix(in oklab, ${tint} 75%, transparent)`,
              boxShadow: `0 0 0 3px color-mix(in oklab, ${tint} 18%, transparent), 0 0 30px -8px color-mix(in oklab, ${tint} 60%, transparent)`,
            }
          : undefined
      }
    >
      {seed ? (
        <Portrait
          src={profile?.image ?? seed.image}
          name={name}
          latinName={seed.latinName}
          tone={side}
          className="h-[4.75rem] w-[4.75rem]"
        />
      ) : (
        <span className="flex h-[4.75rem] w-[4.75rem] items-center justify-center rounded-full border border-dashed border-white/35 bg-white/5 text-muted-foreground">
          <Plus className="h-6 w-6" aria-hidden />
        </span>
      )}
      {/* Room for two lines, name at the bottom: a short name stays next to the line under it. */}
      <span className="mt-1.5 flex min-h-[2.3rem] max-w-full items-end justify-center">
        <span className="font-display line-clamp-2 text-[13px] leading-tight font-bold text-foreground">
          {name}
        </span>
      </span>
      <span className="mt-0.5 block max-w-full min-h-[1rem] truncate text-[11px] text-muted-foreground">
        {detail}
      </span>
      <span className="glass-panel mt-2 rounded-full px-3 py-1 text-[11px] font-medium text-foreground">
        {seed ? "تغيير" : "اختيار"}
      </span>
    </button>
  );
}

// ---------------------------------------------------------------------------------------------------
// The screen
// ---------------------------------------------------------------------------------------------------

export function ComparePlayersOverlay({
  initialA,
  initialB,
  knownSeeds,
  profileOpen,
  onOpenProfile,
  onClose,
}: Props) {
  const [a, setA] = useState<PlayerSeed | null>(initialA);
  const [b, setB] = useState<PlayerSeed | null>(initialB);
  const [view, setView] = useState<View>(
    initialA && initialB && !isSamePlayer(initialA, initialB) ? "result" : "pick",
  );
  const [slot, setSlot] = useState<Side | null>(initialA ? (initialB ? null : "b") : "a");
  // Came from the result to change one player: go straight back to it after the pick.
  const [backToResult, setBackToResult] = useState(false);

  const ready = a !== null && b !== null && !isSamePlayer(a, b);

  // ----- page lock, Escape, sounds -----
  const close = useCallback(() => {
    playSound("close");
    onClose();
  }, [onClose]);

  useEffect(() => {
    playSound("open");
  }, []);

  useEffect(() => {
    if (profileOpen) return;
    const root = document.documentElement;
    root.classList.add("fb-overlay-open");
    document.body.style.overflow = "hidden";
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") close();
    };
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("keydown", onKey);
      root.classList.remove("fb-overlay-open");
      document.body.style.overflow = "";
    };
  }, [profileOpen, close]);

  const scrollRef = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    scrollRef.current?.scrollTo({ top: 0 });
  }, [view]);

  // ----- suggestions -----
  const knownRef = useRef<readonly PlayerSeed[]>(knownSeeds);
  knownRef.current = knownSeeds;
  const freshRef = useRef<PlayerSeed[]>([]);
  const busyRef = useRef(false);
  const [fresh, setFresh] = useState<PlayerSeed[]>([]);
  const [freshBusy, setFreshBusy] = useState(false);
  const [recent, setRecent] = useState<ReadonlySet<string>>(() => new Set());

  const loadFresh = useCallback(async () => {
    if (busyRef.current) return;
    busyRef.current = true;
    setFreshBusy(true);
    try {
      const known = [...knownRef.current, ...freshRef.current];
      const exclude = known.slice(-30).map((seed) => latinSlug(seed.latinName));
      const result = await discoverPlayers({ data: { query: null, exclude } });
      freshRef.current = mergeSeeds(freshRef.current, result.players);
      setFresh(freshRef.current);
    } catch {
      /* the suggestions we already have stay */
    } finally {
      busyRef.current = false;
      setFreshBusy(false);
    }
  }, []);

  const rememberShown = useCallback((ids: string[]) => {
    setRecent((previous) => new Set([...previous, ...ids]));
  }, []);

  // ----- the two players' data -----
  const profileA = useComparisonProfile(a);
  const profileB = useComparisonProfile(b);
  const dataA = profileA.data ?? null;
  const dataB = profileB.data ?? null;
  const showClubs = view === "result";
  const clubA = useShownClub(a, dataA, showClubs, profileOpen);
  const clubB = useShownClub(b, dataB, showClubs, profileOpen);

  const nameA = dataA?.displayName || a?.displayName || "";
  const nameB = dataB?.displayName || b?.displayName || "";

  const comparison = useMemo<Comparison | null>(() => {
    if (!a || !b || !dataA || !dataB) return null;
    return buildComparison(
      { name: dataA.displayName || a.displayName, profile: dataA },
      { name: dataB.displayName || b.displayName, profile: dataB },
    );
  }, [a, b, dataA, dataB]);

  const failed = profileA.isError || profileB.isError;
  const retry = () => {
    if (profileA.isError) void profileA.refetch();
    if (profileB.isError) void profileB.refetch();
  };

  // ----- choosing -----
  const pick = (side: Side, seed: PlayerSeed) => {
    const other = side === "a" ? b : a;
    if (other && isSamePlayer(other, seed)) {
      toast.error("لا يمكن مقارنة اللاعب بنفسه. اختر لاعبًا مختلفًا.");
      return;
    }
    if (side === "a") setA(seed);
    else setB(seed);
    if (backToResult && other) {
      setBackToResult(false);
      setSlot(null);
      setView("result");
      return;
    }
    setSlot(other ? null : side === "a" ? "b" : "a");
  };

  const start = () => {
    if (!ready) return;
    playSound("tap");
    setBackToResult(false);
    setSlot(null);
    setView("result");
  };

  const changeSide = (side: Side) => {
    setBackToResult(true);
    setSlot(side);
    setView("pick");
  };

  const swap = () => {
    playSound("tap");
    setA(b);
    setB(a);
  };

  const openProfile = (side: Side) => {
    const seed = side === "a" ? a : b;
    if (seed) onOpenProfile(seed);
  };

  const pickerPool = (side: Side) => {
    const current = side === "a" ? a : b;
    return knownSeeds.filter((seed) => !(current && isSamePlayer(current, seed)));
  };

  // ----- share -----
  const shareInput = useMemo<ShareCardInput | null>(() => {
    if (!comparison || !a || !b || !dataA || !dataB) return null;
    const detail = (profile: PlayerProfile, seed: PlayerSeed) =>
      [profile.position ?? seed.position, profile.age ? `${profile.age} سنة` : null]
        .filter((value): value is string => !!value)
        .join(" · ") || null;
    return {
      a: { name: nameA, club: clubA.club, detail: detail(dataA, a), image: dataA.image ?? a.image },
      b: { name: nameB, club: clubB.club, detail: detail(dataB, b), image: dataB.image ?? b.image },
      rows: comparison.versus.slice(0, 5).map((metric) => ({
        label: metric.label,
        a: formatMetric(metric.a, metric.decimals),
        b: formatMetric(metric.b, metric.decimals),
        ratioA: metric.ratioA,
        ratioB: metric.ratioB,
        leader: metric.leader,
      })),
      note: BASIS_NOTE,
      site: typeof window === "undefined" ? "" : window.location.host,
    };
  }, [comparison, a, b, dataA, dataB, nameA, nameB, clubA.club, clubB.club]);

  // The picture is drawn a moment after the result appears, so it is ready the instant "share" is tapped
  // (phones only allow the share sheet right after a tap).
  const [shareBlob, setShareBlob] = useState<Blob | null>(null);
  useEffect(() => {
    setShareBlob(null);
    if (!shareInput || view !== "result") return;
    let cancelled = false;
    const timer = window.setTimeout(() => {
      void renderShareCard(shareInput).then((blob) => {
        if (!cancelled) setShareBlob(blob);
      });
    }, 900);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [shareInput, view]);

  const [sharing, setSharing] = useState(false);
  const handleShare = async () => {
    if (!shareInput || !a || !b || sharing) return;
    setSharing(true);
    try {
      playSound("tap");
      const blob = shareBlob ?? (await renderShareCard(shareInput));
      const url = buildCompareUrl(
        { latinName: a.latinName, displayName: nameA, qid: a.qid ?? null },
        { latinName: b.latinName, displayName: nameB, qid: b.qid ?? null },
        window.location.origin,
      );
      const outcome = await shareComparisonBlob(blob, {
        title: `${nameA} ضد ${nameB} — من الأقوى؟`,
        text: `${nameA} ضد ${nameB}: من الأقوى؟ قارن بينهما في فقاعات كرة القدم.`,
        url,
      });
      if (outcome === "downloaded") toast.success("تم حفظ صورة المقارنة على جهازك.");
      if (outcome === "copied") toast.success("تم نسخ رابط المقارنة.");
      if (outcome === "unsupported") toast.error("المشاركة غير مدعومة على هذا الجهاز.");
    } finally {
      setSharing(false);
    }
  };

  // ----- pieces of the result -----
  const basisGroups = useMemo(() => {
    const groups = new Map<string, string[]>();
    for (const metric of comparison?.versus ?? [])
      groups.set(metric.basis, [...(groups.get(metric.basis) ?? []), metric.label]);
    return [...groups.entries()];
  }, [comparison]);

  const achievementsA = (dataA?.achievements ?? []).slice(0, 4);
  const achievementsB = (dataB?.achievements ?? []).slice(0, 4);

  const faceA: FaceSideData | null = a
    ? {
        seed: a,
        profile: dataA,
        club: clubA.club,
        clubLogo: clubA.logo,
        loading: profileA.isLoading,
      }
    : null;
  const faceB: FaceSideData | null = b
    ? {
        seed: b,
        profile: dataB,
        club: clubB.club,
        clubLogo: clubB.logo,
        loading: profileB.isLoading,
      }
    : null;

  const showingResult = view === "result" && faceA !== null && faceB !== null;

  const hint =
    !a && !b
      ? "اختر اللاعبين لتبدأ المقارنة."
      : !a
        ? "اختر اللاعب الأول."
        : !b
          ? "اختر اللاعب الثاني."
          : "اختر لاعبين مختلفين.";

  return (
    <div
      ref={scrollRef}
      role="dialog"
      aria-modal="true"
      aria-label="مقارنة اللاعبين"
      className="cmp-backdrop animate-overlay-in fixed inset-0 z-50 overflow-y-auto overscroll-contain"
      data-fb-overlay
    >
      <div className="relative mx-auto min-h-full w-full max-w-xl pb-[max(2rem,env(safe-area-inset-bottom))]">
        {/* Solid layer under the glass header: scrolling content must not show through it (blur is off in overlays). */}
        <div className="sticky top-0 z-10 bg-background">
          <div className="glass-bar flex items-center gap-2 px-4 py-3 pt-[max(0.75rem,env(safe-area-inset-top))]">
            <div className="flex flex-1 justify-start">
              <button
                type="button"
                onClick={close}
                aria-label="إغلاق المقارنة"
                className="glass-panel flex h-9 w-9 items-center justify-center rounded-full text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
              >
                <X className="h-4 w-4" aria-hidden />
              </button>
            </div>
            <p className="font-display shrink-0 text-sm font-semibold text-silver">
              {showingResult ? "المواجهة" : "قارن بين اللاعبين"}
            </p>
            <div className="flex flex-1 items-center justify-end gap-2">
              {showingResult ? (
                <>
                  <button
                    type="button"
                    onClick={() => {
                      setBackToResult(true);
                      setSlot(null);
                      setView("pick");
                    }}
                    aria-label="تعديل اختيار اللاعبين"
                    className="glass-panel flex h-9 w-9 items-center justify-center rounded-full text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
                  >
                    <Pencil className="h-4 w-4" aria-hidden />
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleShare()}
                    disabled={!shareInput || sharing}
                    aria-label="مشاركة المقارنة"
                    className="glass-panel flex h-9 w-9 items-center justify-center rounded-full text-foreground disabled:opacity-50 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
                  >
                    <Share2 className="h-4 w-4" aria-hidden />
                  </button>
                </>
              ) : null}
            </div>
          </div>
        </div>

        {/* On both views: the comparisons are still being updated and may be wrong or incomplete. */}
        <CompareUpdateNotice className="mx-4 mt-3" />

        {showingResult ? (
          <div key="result" className="animate-overlay-in">
            <FaceOff
              a={faceA}
              b={faceB}
              onChange={changeSide}
              onSwap={swap}
              onOpenProfile={openProfile}
            />

            <div className="px-4 pb-4">
              {failed ? (
                <div className="glass-card mt-6 px-4 py-5 text-center" role="alert">
                  <p className="text-sm text-foreground">تعذّر جلب بيانات أحد اللاعبين الآن.</p>
                  <button
                    type="button"
                    onClick={retry}
                    className="btn-primary-glass mt-3 rounded-full px-5 py-2 text-xs font-semibold text-primary-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
                  >
                    إعادة المحاولة
                  </button>
                </div>
              ) : !comparison ? (
                <div
                  className="glass-card mt-6 space-y-4 px-4 py-5"
                  aria-busy="true"
                  aria-label="جارٍ جمع الأرقام"
                >
                  {[0, 1, 2].map((row) => (
                    <div key={row} className="space-y-2">
                      <span className="mx-auto block h-2.5 w-28 animate-pulse rounded-full bg-white/10" />
                      <span className="block h-2.5 w-full animate-pulse rounded-full bg-white/10" />
                    </div>
                  ))}
                  <p className="text-center text-[11px] text-muted-foreground">
                    جارٍ جمع الأرقام المسجّلة للاعبين...
                  </p>
                </div>
              ) : (
                <>
                  {comparison.notices.length > 0 ? (
                    <div className="mt-5 space-y-2">
                      {comparison.notices.map((notice) => (
                        <p
                          key={notice}
                          className="glass-panel flex items-start gap-2 rounded-2xl px-3.5 py-2.5 text-xs leading-relaxed text-foreground/90"
                        >
                          <Info className="mt-0.5 h-3.5 w-3.5 shrink-0 text-primary" aria-hidden />
                          <span>{notice}</span>
                        </p>
                      ))}
                    </div>
                  ) : null}

                  <CompareSection title="الأرقام وجهًا لوجه" index={0}>
                    {comparison.versus.length > 0 ? (
                      <VersusList metrics={comparison.versus} nameA={nameA} nameB={nameB} />
                    ) : (
                      <p className="glass-card px-4 py-4 text-center text-sm leading-relaxed text-muted-foreground">
                        لا توجد أرقام مشتركة موثوقة بين اللاعبين لعرضها، وفضّلنا ألا نملأ الفراغ
                        بتقديرات.
                      </p>
                    )}
                    <p className="mt-2.5 px-1 text-[11px] leading-relaxed text-muted-foreground">
                      {BASIS_NOTE}
                    </p>
                    {basisGroups.length > 0 ? (
                      <details className="glass-panel mt-2 rounded-2xl px-3.5 py-2.5 text-[11px] leading-relaxed text-muted-foreground">
                        <summary className="cursor-pointer text-silver">
                          كيف حُسبت هذه الأرقام؟
                        </summary>
                        <ul className="mt-2 space-y-1.5">
                          {basisGroups.map(([basis, labels]) => (
                            <li key={basis}>
                              <span className="text-foreground/90">{labels.join("، ")}</span>
                              {" — "}
                              {basis}
                            </li>
                          ))}
                        </ul>
                      </details>
                    ) : null}
                    {comparison.hidden.length > 0 ? (
                      <div className="glass-panel mt-2 rounded-2xl px-3.5 py-2.5 text-[11px] leading-relaxed text-muted-foreground">
                        <p className="font-medium text-silver">
                          لم نعرض هذه المؤشرات لأن بياناتها ناقصة:
                        </p>
                        <ul className="mt-1.5 space-y-1">
                          {comparison.hidden.map((item) => (
                            <li key={item.label}>
                              <span className="text-foreground/90">{item.label}</span> —{" "}
                              {item.reason}
                            </li>
                          ))}
                        </ul>
                      </div>
                    ) : null}
                  </CompareSection>

                  {comparison.info.length > 0 ? (
                    <CompareSection title="معلومات عامة" index={1}>
                      <ul className="glass-card divide-y divide-white/10 px-4 py-1">
                        {comparison.info.map((row) => (
                          <li key={row.id} className="py-2.5 text-center">
                            <p className="text-[11px] text-muted-foreground">{row.label}</p>
                            <div className="mt-1 grid grid-cols-2 gap-2 text-sm font-semibold">
                              <span
                                className={
                                  row.a
                                    ? "cmp-text-a"
                                    : "text-xs font-normal text-muted-foreground/80"
                                }
                              >
                                {row.a ?? "غير متوفر"}
                              </span>
                              <span
                                className={
                                  row.b
                                    ? "cmp-text-b"
                                    : "text-xs font-normal text-muted-foreground/80"
                                }
                              >
                                {row.b ?? "غير متوفر"}
                              </span>
                            </div>
                          </li>
                        ))}
                      </ul>
                    </CompareSection>
                  ) : null}

                  {comparison.radar ? (
                    <CompareSection title="نقاط القوة" index={2}>
                      <RadarChart
                        key={comparison.radar
                          .map((axis) => `${axis.id}:${axis.a}:${axis.b}`)
                          .join("|")}
                        axes={comparison.radar}
                        nameA={nameA}
                        nameB={nameB}
                      />
                    </CompareSection>
                  ) : null}

                  <CompareSection title="ماذا تقول الأرقام؟" index={3}>
                    <div className="glass-card px-4 py-4">
                      <ul className="space-y-2.5 text-[13px] leading-relaxed text-foreground/90">
                        {comparison.summary.map((line, index) => (
                          <li
                            key={line}
                            className={cn(
                              comparison.summary.length > 1 &&
                                index === comparison.summary.length - 1 &&
                                "text-xs text-muted-foreground",
                            )}
                          >
                            {line}
                          </li>
                        ))}
                      </ul>
                      {comparison.limited ? (
                        <p className="mt-3 rounded-xl bg-white/5 px-3 py-2 text-[11px] leading-relaxed text-muted-foreground">
                          البيانات المتاحة محدودة، لذلك هذه القراءة جزئية.
                        </p>
                      ) : null}
                    </div>
                  </CompareSection>

                  {achievementsA.length > 0 || achievementsB.length > 0 ? (
                    <CompareSection title="أبرز الإنجازات المسجّلة" index={4}>
                      <div className="glass-card grid grid-cols-2 gap-3 px-3.5 py-3.5">
                        {(
                          [
                            ["a", nameA, achievementsA],
                            ["b", nameB, achievementsB],
                          ] as const
                        ).map(([side, name, items]) => (
                          <div key={side} className="min-w-0">
                            <p
                              className={cn(
                                "mb-1.5 truncate text-xs font-semibold",
                                side === "a" ? "cmp-text-a" : "cmp-text-b",
                              )}
                            >
                              {name}
                            </p>
                            {items.length > 0 ? (
                              <ul className="space-y-1.5 text-[11px] leading-relaxed text-foreground/85">
                                {items.map((item) => (
                                  <li key={item}>{item}</li>
                                ))}
                              </ul>
                            ) : (
                              <p className="text-[11px] text-muted-foreground">
                                لا إنجازات مسجّلة في مصادرنا.
                              </p>
                            )}
                          </div>
                        ))}
                      </div>
                      <p className="mt-2 px-1 text-[10px] leading-relaxed text-muted-foreground">
                        لا نقارن أعداد الإنجازات، لأن مصادر تسجيلها تختلف من لاعب إلى آخر.
                      </p>
                    </CompareSection>
                  ) : null}

                  <div
                    className="reveal mt-7 space-y-2.5"
                    style={{ "--i": 5 } as React.CSSProperties}
                  >
                    <button
                      type="button"
                      onClick={() => void handleShare()}
                      disabled={!shareInput || sharing}
                      className="btn-primary-glass flex w-full items-center justify-center gap-2 rounded-full py-3 text-sm font-semibold text-primary-foreground transition-transform active:scale-[0.98] disabled:opacity-60 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
                    >
                      <Share2 className="h-4 w-4" aria-hidden />
                      مشاركة المقارنة
                    </button>
                    <div className="grid grid-cols-2 gap-2.5">
                      <button
                        type="button"
                        onClick={() => openProfile("a")}
                        className="glass-panel min-w-0 truncate rounded-full px-3 py-2.5 text-xs font-medium text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
                      >
                        ملف {nameA}
                      </button>
                      <button
                        type="button"
                        onClick={() => openProfile("b")}
                        className="glass-panel min-w-0 truncate rounded-full px-3 py-2.5 text-xs font-medium text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
                      >
                        ملف {nameB}
                      </button>
                    </div>
                  </div>
                </>
              )}
            </div>
          </div>
        ) : (
          <div key="pick" className="animate-rise-in px-4 pt-6">
            <div className="text-center">
              <p
                className="text-[11px] font-semibold tracking-[0.38em] text-silver/70"
                style={{ direction: "ltr" }}
              >
                FOOTBALL BUBBLES
              </p>
              <h2 className="font-display text-silver-gradient mt-1.5 text-[2rem] leading-tight font-black">
                من الأقوى؟
              </h2>
              <p className="mt-1.5 text-xs text-muted-foreground">
                اختر لاعبين لنضعهما وجهًا لوجه.
              </p>
            </div>

            <div className="mt-5 grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-x-2">
              <SlotCard
                side="a"
                seed={a}
                profile={dataA}
                club={clubA.club}
                active={slot === "a"}
                onSelect={() => setSlot(slot === "a" ? null : "a")}
              />
              <span
                className="cmp-vs font-display flex h-10 w-10 items-center justify-center rounded-full text-xs font-black tracking-wider text-silver"
                style={{ direction: "ltr" }}
              >
                VS
              </span>
              <SlotCard
                side="b"
                seed={b}
                profile={dataB}
                club={clubB.club}
                active={slot === "b"}
                onSelect={() => setSlot(slot === "b" ? null : "b")}
              />
            </div>

            {slot ? (
              <div className="mt-4">
                <PlayerPicker
                  key={slot}
                  side={slot}
                  other={slot === "a" ? b : a}
                  pool={pickerPool(slot)}
                  fresh={fresh.filter(
                    (seed) =>
                      !(
                        (slot === "a" ? a : b) &&
                        isSamePlayer((slot === "a" ? a : b) as PlayerSeed, seed)
                      ),
                  )}
                  freshBusy={freshBusy}
                  recent={recent}
                  onShown={rememberShown}
                  onLoadFresh={() => void loadFresh()}
                  onPick={(seed) => pick(slot, seed)}
                  onClose={() => setSlot(null)}
                />
              </div>
            ) : null}

            <button
              type="button"
              onClick={start}
              disabled={!ready}
              className="btn-primary-glass mt-5 w-full rounded-full py-3 text-sm font-semibold text-primary-foreground transition-transform active:scale-[0.98] disabled:opacity-45 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
            >
              ابدأ المقارنة
            </button>
            {!ready ? (
              <p className="mt-2 text-center text-[11px] text-muted-foreground">{hint}</p>
            ) : null}
          </div>
        )}
      </div>
    </div>
  );
}
