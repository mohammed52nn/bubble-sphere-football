import { useCallback, useEffect, useState } from "react";
import { sharePlayer } from "@/lib/football/share";
import { ExternalLink, Globe, Pause, Play, RotateCw, Share2, ShieldCheck, Users, X } from "lucide-react";
import { toast } from "sonner";

import { LoadingOrb } from "./LoadingOrb";
import { FavoriteButton } from "./FavoriteButton";
import { Achievements } from "./profile/Achievements";
import { AttentionPulse } from "./profile/AttentionPulse";
import { CareerTimeline } from "./profile/CareerTimeline";
import { ClubLogo } from "./profile/ClubLogo";
import { PerformanceBars } from "./profile/PerformanceBars";
import { QuickStatsStrip } from "./profile/QuickStatsStrip";
import { clubBars, quickStats, statsNote, verificationLine } from "@/lib/football/profile-view";
import { archetypeFor, clubAura } from "@/lib/football/club-aura";
import { isVerifyDebug, useCurrentClubVerification } from "@/hooks/useCurrentClubVerification";
import { formatDate, initialsOf, relativeTime } from "@/lib/football/format";
import { playSound } from "@/lib/football/sound";
import { UNAVAILABLE, type PlayerProfile, type PlayerSeed } from "@/lib/football/types";

interface Props {
  seed: PlayerSeed;
  profile: PlayerProfile | null;
  loading: boolean;
  failed: boolean;
  refreshing: boolean;
  onRefresh: () => void;
  onClose: () => void;
  /** Where the tapped bubble was: the profile opens from that point. */
  origin?: { x: number; y: number } | null | undefined;
}

function Field({ label, value, wide = false }: { label: string; value: string; wide?: boolean }) {
  const [pulse, setPulse] = useState(0);
  return (
    <div
      key={pulse}
      onClick={() => {
        setPulse((n) => n + 1);
        try {
          navigator.vibrate?.(8);
        } catch {
          /* no haptics */
        }
      }}
      className={`glass-panel aura-rim cursor-pointer rounded-lg px-3 py-2 select-none ${wide ? "col-span-2 sm:col-span-3" : ""} ${pulse ? "field-pulse" : ""}`}
    >
      <dt className="text-[11px] tracking-wide text-muted-foreground">{label}</dt>
      <dd className={`mt-0.5 text-sm font-medium text-foreground ${wide ? "break-words" : "truncate"}`}>
        <bdi>{value}</bdi>
      </dd>
    </div>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="mt-7">
      <h3 className="font-display mb-2.5 flex items-center gap-3 text-sm font-semibold text-silver">
        <span className="shrink-0">{title}</span>
        <span className="section-rule h-px flex-1" aria-hidden />
      </h3>
      {children}
    </section>
  );
}

const norm = (v: string | null | undefined) => (v ?? "").toLowerCase().replace(/\s+/g, " ").trim();
function sameName(a: string | null | undefined, b: string | null | undefined) {
  const x = norm(a);
  const y = norm(b);
  return !!x && !!y && (x === y || x.includes(y) || y.includes(x));
}

export function PlayerProfileOverlay({
  seed,
  profile,
  loading,
  failed,
  refreshing,
  onRefresh,
  onClose,
  origin,
}: Props) {
  const close = useCallback(() => {
    playSound("close");
    onClose();
  }, [onClose]);

  // A short "open" sound each time a player profile appears.
  useEffect(() => {
    playSound("open");
  }, []);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") close();
    };
    window.addEventListener("keydown", onKey);
    document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = "";
    };
  }, [close]);

  const image = profile?.image ?? seed.image;
  const name = profile?.displayName ?? seed.displayName;
  // Coaches have no "current club" to verify from line-ups; their team comes straight from Wikidata.
  const isCoach = (profile?.role ?? seed.role) === "coach";
  // Retired / deceased players have no current club to verify either.
  const status = profile?.status ?? "active";
  const inactive = status !== "active";
  const skipClub = isCoach || inactive;
  const statusLabel = status === "deceased" ? "متوفى" : status === "retired" ? "معتزل" : null;
  const clubCheck = useCurrentClubVerification(skipClub ? null : profile);
  const verifiedClub = clubCheck.data;
  const clubKey = `fb:club-override:${seed.latinName}`;
  const [manualClub, setManualClub] = useState<string | null>(null);
  const [editingClub, setEditingClub] = useState(false);
  const [clubDraft, setClubDraft] = useState("");
  const displayedClub = inactive
    ? null
    : manualClub ?? (verifiedClub?.status === "changed" ? verifiedClub.name : profile?.club ?? seed.club);
  useEffect(() => {
    try {
      setManualClub(window.localStorage.getItem(clubKey));
    } catch {
      setManualClub(null);
    }
  }, [clubKey]);
  const saveClub = (value: string | null) => {
    const v = value?.trim() || null;
    try {
      if (v) window.localStorage.setItem(clubKey, v);
      else window.localStorage.removeItem(clubKey);
    } catch {
      /* storage unavailable */
    }
    setManualClub(v);
    setEditingClub(false);
    toast.success(v ? "تم حفظ النادي المصحّح." : "تمت إعادة النادي الأصلي.");
  };

  const handleShare = useCallback(async () => {
    const result = await sharePlayer({ latinName: seed.latinName, displayName: name, qid: seed.qid ?? null });
    if (result === "copied") toast.success("تم نسخ رابط اللاعب.");
    if (result === "unsupported") toast.error("المشاركة غير مدعومة على هذا الجهاز.");
  }, [name, seed.latinName, seed.qid]);




  useEffect(() => {
    const root = document.documentElement;
    root.classList.add("fb-overlay-open");
    return () => root.classList.remove("fb-overlay-open");
  }, []);

  const aura = clubAura(inactive ? profile?.lastClub ?? null : displayedClub);
  const favoriteSeed: PlayerSeed = {
    ...seed,
    displayName: name,
    latinName: profile?.latinName ?? seed.latinName,
    image,
    imageSource: profile?.imageSource ?? seed.imageSource,
    imageKind: image ? "photo" : "fallback",
  };
  const archetype = archetypeFor(profile?.position ?? seed.position);
  const tickerItems = [
    ...(profile?.achievements ?? []).slice(0, 6),
    inactive
      ? [statusLabel, profile?.lastClub ? `آخر نادٍ: ${profile.lastClub}` : null].filter(Boolean).join(" — ")
      : displayedClub
        ? `يلعب الآن في ${displayedClub}`
        : null,
    profile?.news[0]?.title ?? null,
  ].filter((x): x is string => !!x);
  // Only fields that have a value are shown: an empty box says nothing.
  const lastSeason = profile?.lastYear ? ` (آخر موسم ${profile.lastYear})` : "";
  const fields: { label: string; value: string; wide?: boolean }[] = profile
    ? [
        inactive
          ? { label: "آخر نادٍ", value: profile.lastClub ?? "" }
          : { label: manualClub ? "النادي (تصحيح يدوي)" : "النادي", value: displayedClub ?? "" },
        ...(inactive
          ? [
              {
                label: "الحالة",
                value: status === "deceased" ? `متوفى${profile.deathDate ? ` — ${profile.deathDate.slice(0, 4)}` : ""}` : `معتزل${lastSeason}`,
              },
            ]
          : []),
        ...(isCoach || inactive ? [] : [{ label: "الدوري", value: profile.league ?? "" }]),
        {
          label: "المركز",
          // Several names for the same line of the team ("جناح أيمن، مهاجم") are shown together.
          value:
            profile.positions && profile.positions.length > 1 && profile.positions[0] === profile.position
              ? profile.positions.join("، ")
              : (profile.position ?? ""),
        },
        { label: "الجنسية", value: profile.nationality ?? "" },
        { label: status === "deceased" ? "العمر عند الوفاة" : "العمر", value: profile.age ? `${profile.age} سنة` : "" },
        ...(isCoach || inactive ? [] : [{ label: "القدم المفضلة", value: profile.preferredFoot ?? "" }]),
        ...(isCoach || inactive ? [] : [{ label: "الرقم", value: profile.shirtNumber ?? "" }]),
        { label: "الطول", value: profile.height ?? "" },
        ...(isCoach ? [] : [{ label: "الوزن", value: profile.weight ?? "" }]),
        { label: "القيمة السوقية", value: profile.marketValue ?? "" },
        { label: "التقييم", value: profile.rating ?? "" },
        // Longer texts take a whole row: they wrap instead of being cut off.
        { label: "الاسم الكامل", value: sameName(profile.fullName, name) ? "" : (profile.fullName ?? ""), wide: true },
        { label: "مسقط الرأس", value: profile.birthPlace ?? "", wide: true },
        { label: (profile.nicknames?.length ?? 0) > 1 ? "الألقاب" : "اللقب", value: (profile.nicknames ?? []).join("، "), wide: true },
      ].filter((field) => field.value.trim() !== "")
    : [];
  // Hero: the club chip shows the verified club, or the last club for retired players (with its logo when it matches).
  const heroClub = inactive ? profile?.lastClub ?? null : displayedClub;
  const showLogo = !!profile?.clubLogo && (inactive ? true : displayedClub === profile?.club);
  const shirtNumber = isCoach || inactive ? null : profile?.shirtNumber ?? null;
  const verification = profile ? verificationLine(profile.verification) : null;
  // The note under the numbers names the infobox only when it really contributed to this profile.
  const fromWikipedia = !!profile?.sources.some((source) => source.label.startsWith("صندوق المعلومات"));
  const stats = profile ? quickStats({ career: profile.career, position: profile.position, nationalTeam: profile.nationalTeam, fromWikipedia }) : { cards: [], note: null };
  const bars = profile ? clubBars(profile.career, profile.position) : null;
  const bioSection = profile?.bio ? (
    <Section title="نبذة">
      <p className="glass-card px-4 py-3 text-sm leading-relaxed text-muted-foreground">{profile.bio}</p>
    </Section>
  ) : null;
  const performanceSection = bars ? (
    <Section title="الأداء مع كل نادٍ">
      <PerformanceBars rows={bars} />
      <p className="mt-1.5 px-1 text-[10px] leading-relaxed text-muted-foreground/80">{statsNote(fromWikipedia, true)}</p>
    </Section>
  ) : null;
  const careerSection =
    profile && profile.career.length > 0 ? (
      <Section title="المسيرة">
        <CareerTimeline career={profile.career} />
      </Section>
    ) : null;
  const achievementsSection =
    profile && profile.achievements.length > 0 ? (
      <Section title="الإنجازات">
        <Achievements items={profile.achievements} />
      </Section>
    ) : null;
  const attentionSection = profile?.attention ? (
    <Section title="الاهتمام الحالي">
      <AttentionPulse attention={profile.attention} />
    </Section>
  ) : null;
  // Official accounts listed on Wikidata. The server builds every address from a checked name; only http(s) is ever linked.
  const socials = (profile?.socials ?? []).filter((link) => /^https?:\/\//.test(link.url));
  const socialsSection =
    socials.length > 0 ? (
      <Section title="الحسابات الرسمية">
        <ul className="flex flex-wrap gap-2">
          {socials.map((link) => (
            <li key={link.url} className="max-w-full">
              <a
                href={link.url}
                target="_blank"
                rel="noopener noreferrer nofollow"
                className="glass-panel inline-flex max-w-full items-center gap-1.5 rounded-full px-3 py-1.5 text-xs text-silver focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
              >
                <ExternalLink className="h-3 w-3 shrink-0" aria-hidden />
                <span className="shrink-0">{link.label}</span>
                {/* A long address is cut with "…" instead of pushing the screen wider. */}
                <span dir="ltr" className="min-w-0 truncate text-muted-foreground">
                  {link.handle}
                </span>
              </a>
            </li>
          ))}
        </ul>
      </Section>
    ) : null;
  const [tickerPaused, setTickerPaused] = useState(false);
  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) setTickerPaused(true);
  }, []);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`ملف اللاعب ${name}`}
      className="animate-profile-open fixed inset-0 z-50 overflow-y-auto overscroll-contain bg-background/90"
      data-fb-overlay
      style={{
        "--aura-a": aura.a,
        "--aura-b": aura.b,
        ...(origin ? { transformOrigin: `${origin.x}px ${origin.y}px` } : {}),
      } as React.CSSProperties}
    >
      <div className="club-aura pointer-events-none fixed inset-0 -z-0" aria-hidden />
      <div className="relative mx-auto min-h-full w-full max-w-xl pb-[max(2rem,env(safe-area-inset-bottom))]">
        <div className="glass-bar sticky top-0 z-10 flex items-center justify-between gap-2 px-4 py-3">
          <button
            type="button"
            onClick={close}
            aria-label="إغلاق ملف اللاعب"
            className="glass-panel flex h-9 w-9 items-center justify-center rounded-full text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
          >
            <X className="h-4 w-4" aria-hidden />
          </button>
          <div className="flex items-center gap-2">
            <FavoriteButton seed={favoriteSeed} />
            <button
              type="button"
              onClick={(event) => {
                event.stopPropagation();
                void handleShare();
              }}
              aria-label={`مشاركة ملف ${name}`}
              className="glass-panel flex h-9 w-9 items-center justify-center rounded-full text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
            >
              <Share2 className="h-4 w-4" aria-hidden />
            </button>
            <a
              href={`https://www.google.com/search?q=${encodeURIComponent(seed.latinName)}`}
              target="_blank"
              rel="noopener noreferrer"
              onClick={(event) => event.stopPropagation()}
              aria-label={`ابحث عن ${name} في Google`}
              className="glass-panel flex h-9 w-9 items-center justify-center rounded-full text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
            >
              <Globe className="h-4 w-4" aria-hidden />
            </a>
            <button
              type="button"
              onClick={(event) => {
                event.stopPropagation();
                playSound("refresh");
                onRefresh();
                if (!profile) return;
                const id = toast.loading("نتحقق الآن من نادي اللاعب في الصحف والمواقع والتشكيلات الرسمية...");
                void clubCheck.deepCheck().then((r) => {
                  toast.dismiss(id);
                  if (r.status === "changed") {
                    toast.success(
                      manualClub
                        ? `النادي الحالي حسب الأخبار: ${r.name} (لديك تصحيح يدوي: ${manualClub})`
                        : `تم تصحيح النادي: ${r.name}`,
                    );
                  } else if (r.status === "confirmed") {
                    toast.success(`تأكدنا: ${r.name} هو النادي الحالي.`);
                  } else if (r.status === "conflict" && !sameName(r.name, displayedClub)) {
                    toast.warning(`قد يكون انتقل إلى ${r.name} — الأدلة غير كافية بعد. يمكنك اعتماده أدناه.`);
                  } else {
                    toast.info("لم نجد دليلًا حديثًا يغيّر النادي المعروض.");
                  }
                });
              }}
              disabled={refreshing || loading || clubCheck.deepChecking}
              className="glass-panel flex items-center gap-1.5 rounded-full px-3 py-2 text-xs font-medium text-foreground disabled:opacity-60 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
            >
              <RotateCw className={`h-3.5 w-3.5 ${refreshing || clubCheck.deepChecking ? "animate-spin" : ""}`} aria-hidden />
              تحديث
            </button>
          </div>
        </div>




        <div className="animate-rise-in stagger-sections px-4 pt-2">
          <div className="relative -mx-4 px-4 pt-6 pb-2 text-center">
            <div className="hero-glow pointer-events-none absolute inset-x-0 -top-24 h-[26rem]" aria-hidden />
            <div className="relative mx-auto h-44 w-44">
              <div className="bubble-shell aura-rim hero-portrait relative h-full w-full overflow-hidden rounded-full">
                {image ? (
                  <img
                    src={image}
                    alt={`صورة اللاعب ${name}`}
                    decoding="async"
                    className="h-full w-full scale-105 object-cover object-top"
                    style={{ direction: "ltr" }}
                  />
                ) : (
                  <span className="flex h-full w-full flex-col items-center justify-center gap-1">
                    <Users className="h-7 w-7 text-primary/80" aria-hidden />
                    <span className="font-display text-2xl font-semibold text-silver/90">
                      {initialsOf(profile?.latinName ?? seed.latinName)}
                    </span>
                  </span>
                )}
                <span className="bubble-lens pointer-events-none absolute inset-0 rounded-full" aria-hidden />
                <span className="bubble-rim pointer-events-none absolute inset-0 rounded-full" aria-hidden />
              </div>
              {shirtNumber && (
                <span className="aura-badge font-display absolute -bottom-1 end-1 flex h-10 min-w-10 items-center justify-center rounded-full px-2 text-base font-bold text-foreground tabular-nums" style={{ direction: "ltr" }}>
                  {shirtNumber}
                </span>
              )}
            </div>
            <h2 className="font-display text-silver-gradient relative mt-4 text-3xl leading-tight font-bold break-words">
              {name}
            </h2>
            <p className="relative mt-0.5 text-xs text-muted-foreground" style={{ direction: "ltr" }}>
              {profile?.latinName ?? seed.latinName}
            </p>
            <div className="relative mt-3 flex flex-wrap items-center justify-center gap-1.5">
              {statusLabel && (
                <span className={`rounded-full border px-2.5 py-0.5 text-xs font-semibold ${status === "deceased" ? "border-silver/30 bg-secondary/50 text-silver" : "border-silver/25 bg-secondary/40 text-foreground/90"}`}>
                  {statusLabel}
                </span>
              )}
              {heroClub && (
                <span className="inline-flex max-w-full items-center gap-1.5 rounded-full border border-silver/15 bg-secondary/40 px-2.5 py-0.5 text-xs font-medium text-foreground/90">
                  {showLogo && <ClubLogo src={profile?.clubLogo} alt="" className="h-4 w-4" />}
                  <span className="truncate">{heroClub}</span>
                </span>
              )}
              {(profile?.position ?? seed.position) && (
                <span className="rounded-full border border-silver/15 bg-secondary/40 px-2.5 py-0.5 text-xs font-medium text-foreground/90">
                  {profile?.position ?? seed.position}
                </span>
              )}
              {profile?.nationality && (
                <span className="rounded-full border border-silver/15 bg-secondary/40 px-2.5 py-0.5 text-xs font-medium text-foreground/90">
                  {profile.nationality}
                </span>
              )}
              {archetype && (
                <span className="aura-badge animate-rise-in inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-semibold text-foreground">
                  <span aria-hidden>{archetype.icon}</span>
                  {archetype.label}
                </span>
              )}
            </div>
          </div>

          {loading && !profile && <LoadingOrb />}

          {failed && !profile && (
            <p className="glass-card mt-6 px-4 py-6 text-center text-sm text-muted-foreground">
              {UNAVAILABLE}
            </p>
          )}

          {profile && (
            <>
              <QuickStatsStrip cards={stats.cards} note={stats.note} title={inactive ? "أرقام مسيرته" : "مؤشرات سريعة"} />

              <dl className="mt-5 grid grid-cols-2 gap-2 sm:grid-cols-3">
                {fields.map((field) => (
                  <Field key={field.label} label={field.label} value={field.value} wide={!!field.wide} />
                ))}
              </dl>

              <div className={`mt-2 flex flex-wrap items-center gap-2 text-xs ${skipClub ? "hidden" : ""}`}>
                {editingClub ? (
                  <form
                    className="flex w-full flex-wrap items-center gap-2"
                    onSubmit={(e) => {
                      e.preventDefault();
                      saveClub(clubDraft);
                    }}
                  >
                    <input
                      autoFocus
                      value={clubDraft}
                      onChange={(e) => setClubDraft(e.target.value)}
                      placeholder="اسم النادي الصحيح"
                      maxLength={120}
                      className="glass-card min-w-0 flex-1 px-3 py-2 text-sm text-foreground outline-none"
                    />
                    <button type="submit" className="glass-card px-3 py-2 text-foreground">
                      حفظ
                    </button>
                    <button
                      type="button"
                      onClick={() => setEditingClub(false)}
                      className="px-2 py-2 text-muted-foreground"
                    >
                      إلغاء
                    </button>
                  </form>
                ) : (
                  <>
                    <button
                      type="button"
                      onClick={() => {
                        setClubDraft(manualClub ?? profile.club ?? "");
                        setEditingClub(true);
                      }}
                      className="text-muted-foreground underline-offset-4 hover:text-foreground hover:underline"
                    >
                      تصحيح النادي يدويًا
                    </button>
                    {manualClub && (
                      <button
                        type="button"
                        onClick={() => saveClub(null)}
                        className="text-muted-foreground underline-offset-4 hover:text-foreground hover:underline"
                      >
                        إعادة النادي الأصلي
                      </button>
                    )}
                  </>
                )}
              </div>

              {!skipClub && <Section title="لماذا هذا النادي؟">
                {!verifiedClub || clubCheck.deepChecking ? (
                  <p className="glass-card px-4 py-3 text-xs text-muted-foreground" aria-live="polite">
                    جارٍ التحقق من النادي الحالي في الأخبار والتشكيلات…
                  </p>
                ) : verifiedClub.status === "unavailable" ? (
                  <p className="glass-card px-4 py-3 text-xs leading-relaxed text-muted-foreground">
                    لم نجد الآن دليلًا حديثًا كافيًا من الأخبار أو قواعد البيانات؛ النادي المعروض من ملف اللاعب. اضغط «تحديث» لبحث أوسع.
                  </p>
                ) : (
                  <>
                    <p className="glass-card px-4 py-3 text-xs leading-relaxed text-muted-foreground">
                      {verifiedClub.status === "changed"
                        ? `انتقل${verifiedClub.previousClub ? ` من ${verifiedClub.previousClub}` : ""} إلى ${verifiedClub.name} — ثقة ${verifiedClub.score}%.`
                        : verifiedClub.status === "confirmed"
                          ? `${verifiedClub.name} مؤكد كنادٍ حالي — ثقة ${verifiedClub.score}%.`
                          : sameName(verifiedClub.name, displayedClub)
                            ? `المصادر غير متفقة تمامًا، والأرجح ${verifiedClub.name}.`
                            : `مصادر حديثة تشير إلى ${verifiedClub.name}، لكن الأدلة غير كافية لتغييره تلقائيًا.`}
                      {verifiedClub.proof === "confirmed_today" && " ✓ مؤكد اليوم بالأخبار والتشكيلة."}
                    </p>
                    {verifiedClub.status === "conflict" && !sameName(verifiedClub.name, displayedClub) && (
                      <button
                        type="button"
                        onClick={() => saveClub(verifiedClub.name)}
                        className="glass-panel mt-2 rounded-full px-3 py-1.5 text-xs text-foreground"
                      >
                        اعتماد {verifiedClub.name} كنادٍ حالي
                      </button>
                    )}
                    {(verifiedClub.evidence?.length ?? 0) > 0 && (
                      <ul className="mt-2 space-y-1.5">
                        {verifiedClub.evidence?.slice(0, 6).map((e) => (
                          <li key={e.url + e.title}>
                            <a href={e.url} target="_blank" rel="noopener noreferrer" className="glass-panel flex items-start gap-1.5 rounded-lg px-3 py-2 text-xs text-muted-foreground hover:text-foreground">
                              <ExternalLink className="mt-0.5 h-3 w-3 shrink-0" aria-hidden />
                              <span>{e.kind === "lineup" ? "تشكيلة: " : e.kind === "official" ? "رسمي: " : e.kind === "record" ? "سجل: " : "انتقال: "}{e.title} — {e.source}{e.publishedAt ? ` · ${relativeTime(e.publishedAt)}` : ""}</span>
                            </a>
                          </li>
                        ))}
                      </ul>
                    )}
                  </>
                )}
              </Section>}

              {!inactive && bioSection}

              {profile.stats.length > 0 && (
                <Section title="أرقام">
                  <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                    {profile.stats.map((stat) => (
                      <div
                        key={stat.label}
                        className="glass-panel rounded-lg px-3 py-2 text-center"
                      >
                        <p className="font-display text-lg font-bold text-foreground">
                          {stat.value}
                        </p>
                        <p className="text-[11px] text-muted-foreground">{stat.label}</p>
                      </div>
                    ))}
                  </div>
                </Section>
              )}

              {inactive ? (
                <>
                  {careerSection}
                  {achievementsSection}
                  {bioSection}
                  {performanceSection}
                </>
              ) : (
                <>
                  {performanceSection}
                  {careerSection}
                  {achievementsSection}
                </>
              )}

              {attentionSection}

              <Section title="أخبار حديثة">
                {profile.news.length === 0 ? (
                  <p className="glass-card px-4 py-5 text-center text-xs text-muted-foreground">
                    لا أخبار حديثة موثوقة عن هذا اللاعب الآن.
                  </p>
                ) : (
                  <ul className="space-y-2">
                    {profile.news.map((item, index) => (
                      <li key={item.id} className="reveal" style={{ "--i": Math.min(index, 6) } as React.CSSProperties}>
                        <a
                          href={item.sourceUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="glass-card block px-4 py-3 transition-[transform,border-color] duration-300 hover:scale-[1.01] hover:border-silver/40 active:scale-[0.99] focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
                        >
                          <p className="text-sm leading-snug font-medium text-foreground">
                            {item.title}
                          </p>
                          {item.summary && (
                            <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
                              {item.summary}
                            </p>
                          )}
                          <p className="mt-2 flex items-center gap-1.5 text-[11px] text-silver/80">
                            <ExternalLink className="h-3 w-3" aria-hidden />
                            <span className="truncate">{item.source}</span>
                            {item.publishedAt && (
                              <>
                                <span aria-hidden>·</span>
                                <span>{relativeTime(item.publishedAt)}</span>
                              </>
                            )}
                          </p>
                        </a>
                      </li>
                    ))}
                  </ul>
                )}
              </Section>

              {socialsSection}

              {profile.sources.length > 0 && (
                <Section title="المصادر">
                  <ul className="flex flex-wrap gap-2">
                    {profile.sources.map((source) => (
                      <li key={source.url}>
                        <a
                          href={source.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="glass-panel inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs text-silver"
                        >
                          <ExternalLink className="h-3 w-3" aria-hidden />
                          {source.label}
                        </a>
                      </li>
                    ))}
                  </ul>
                </Section>
              )}

              <p className="mt-6 flex flex-wrap items-center gap-2 px-1 text-[11px] text-muted-foreground">
                <ShieldCheck className="h-3.5 w-3.5 text-accent/90" aria-hidden />
                <span>مستوى الثقة: {Math.round(profile.confidence * 100)}%</span>
                <span aria-hidden>·</span>
                <span>آخر تحديث: {formatDate(profile.lastUpdated)}</span>
                {clubCheck.isFetching && !verifiedClub && (
                  <>
                    <span aria-hidden>·</span>
                    <span>جارٍ التحقق من النادي الحالي…</span>
                  </>
                )}
                {verifiedClub && verifiedClub.status !== "unavailable" && verifiedClub.status !== "conflict" && (
                  <>
                    <span aria-hidden>·</span>
                    <span>✓ تم التحقق مؤخرًا</span>
                  </>
                )}
              </p>
              {verification && <p className="mt-1.5 px-1 text-[11px] text-balance text-muted-foreground">{verification}</p>}
              {isVerifyDebug() && verifiedClub && (
                <pre
                  className="glass-panel mt-3 max-h-64 overflow-auto rounded-lg p-3 text-[10px] text-muted-foreground"
                  style={{ direction: "ltr" }}
                >
                  {JSON.stringify(verifiedClub, null, 2)}
                </pre>
              )}
            </>
          )}
        </div>
        {profile && tickerItems.length > 0 && (
          <div className={`glass-bar aura-rim sticky bottom-0 z-10 mt-6 grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2 border-t px-3 py-2 ${tickerPaused ? "ticker-paused" : ""}`}>
            <div className="min-w-0 overflow-hidden" aria-label="شريط إنجازات اللاعب">
              <div className="ticker-track flex w-max gap-8 text-xs whitespace-nowrap text-silver">
                {[...tickerItems, ...tickerItems].map((t, i) => (
                  <span key={i} aria-hidden={i >= tickerItems.length}>✦ {t}</span>
                ))}
              </div>
            </div>
            <button
              type="button"
              onClick={() => setTickerPaused((v) => !v)}
              aria-label={tickerPaused ? "تشغيل الشريط" : "إيقاف الشريط"}
              className="glass-panel flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-foreground"
            >
              {tickerPaused ? <Play className="h-3 w-3" aria-hidden /> : <Pause className="h-3 w-3" aria-hidden />}
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
