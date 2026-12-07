import { ArrowLeftRight } from "lucide-react";
import { ClubLogo } from "../profile/ClubLogo";
import { Portrait } from "./Portrait";
import { cn } from "@/lib/utils";
import type { PlayerProfile, PlayerSeed } from "@/lib/football/types";

export interface FaceSideData {
  seed: PlayerSeed;
  profile: PlayerProfile | null;
  club: string | null;
  clubLogo: string | null;
  loading: boolean;
}

type Side = "a" | "b";

interface Props {
  a: FaceSideData;
  b: FaceSideData;
  onChange: (side: Side) => void;
  onSwap: () => void;
  onOpenProfile: (side: Side) => void;
}

/**
 * One player. The five parts (photo, name, club, facts, buttons) sit on rows shared with the other
 * player (subgrid), so both sides line up even when one name takes two lines and the other one.
 */
function FaceSide({
  side,
  data,
  onChange,
  onOpenProfile,
}: {
  side: Side;
  data: FaceSideData;
  onChange: (side: Side) => void;
  onOpenProfile: (side: Side) => void;
}) {
  const { seed, profile, club, clubLogo, loading } = data;
  const name = profile?.displayName ?? seed.displayName;
  const image = profile?.image ?? seed.image;
  const position = profile?.position ?? seed.position;
  const status =
    profile?.status === "deceased" ? "متوفى" : profile?.status === "retired" ? "معتزل" : null;
  const facts = [
    position,
    profile?.age ? `${profile.age} سنة` : null,
    profile?.nationality ?? seed.nationality,
  ].filter((value): value is string => !!value);

  return (
    <div
      className={cn(
        "relative row-span-5 row-start-1 grid min-w-0 grid-rows-subgrid justify-items-center text-center",
        side === "a" ? "col-start-1 animate-cmp-in-a" : "col-start-3 animate-cmp-in-b",
      )}
    >
      <Portrait
        src={image}
        name={name}
        latinName={seed.latinName}
        tone={side}
        className="h-24 w-24 min-[400px]:h-28 min-[400px]:w-28"
      />
      {/* Bottom-aligned: a one-line name sits right above its club even when the other name takes two lines. */}
      <h3 className="font-display mt-3 line-clamp-2 max-w-full self-end text-[15px] leading-tight font-bold text-foreground">
        {name}
      </h3>

      <p className="mt-1 flex min-h-[1.1rem] max-w-full items-center justify-center gap-1.5 text-[11px] text-silver/90">
        {loading && !club ? (
          <span className="h-2.5 w-16 animate-pulse rounded-full bg-white/10" aria-hidden />
        ) : club ? (
          <>
            <ClubLogo src={clubLogo} alt="" className="h-4 w-4" />
            {/* A retired player has no current club: say it is the last one, as the player screen does. */}
            <span className="truncate">{status ? `آخر نادٍ: ${club}` : club}</span>
          </>
        ) : null}
      </p>

      <div className="mt-0.5 flex min-h-[1rem] max-w-full flex-col items-center gap-1">
        <p className="text-[11px] leading-snug text-muted-foreground">
          {loading && facts.length === 0 ? (
            <span
              className="mx-auto block h-2.5 w-24 animate-pulse rounded-full bg-white/10"
              aria-hidden
            />
          ) : (
            facts.join(" · ")
          )}
        </p>
        {status ? (
          <span className="rounded-full bg-white/10 px-2 py-0.5 text-[10px] text-muted-foreground">
            {status}
          </span>
        ) : null}
      </div>

      <div className="mt-2.5 flex items-center gap-1.5">
        <button
          type="button"
          onClick={() => onChange(side)}
          className="glass-panel rounded-full px-3 py-1.5 text-[11px] font-medium text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
        >
          تغيير
        </button>
        <button
          type="button"
          onClick={() => onOpenProfile(side)}
          className="glass-panel rounded-full px-3 py-1.5 text-[11px] font-medium text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
        >
          الملف
        </button>
      </div>
    </div>
  );
}

/** The two players facing each other: first player on the right, second on the left (RTL). */
export function FaceOff({ a, b, onChange, onSwap, onOpenProfile }: Props) {
  return (
    <section className="relative px-4 pt-5 pb-2" aria-label="المواجهة">
      <div className="cmp-glow pointer-events-none absolute inset-x-0 -top-4 h-80" aria-hidden />
      <p
        className="relative text-center text-[11px] font-semibold tracking-[0.38em] text-silver/75"
        style={{ direction: "ltr" }}
      >
        PLAYER VS PLAYER
      </p>
      <div className="relative mt-4 grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] grid-rows-[repeat(5,auto)] gap-x-2">
        <FaceSide side="a" data={a} onChange={onChange} onOpenProfile={onOpenProfile} />
        <div className="relative col-start-2 row-span-5 row-start-1 flex w-12 flex-col items-center pt-9">
          <span
            aria-hidden
            className="absolute inset-y-0 left-1/2 w-px -translate-x-1/2 bg-gradient-to-b from-transparent via-white/25 to-transparent"
          />
          <span
            className="cmp-vs animate-cmp-pop font-display relative z-10 flex h-11 w-11 items-center justify-center rounded-full text-sm font-black tracking-wider text-silver"
            style={{ direction: "ltr" }}
          >
            VS
          </span>
          <button
            type="button"
            onClick={onSwap}
            aria-label="تبديل موضع اللاعبين"
            className="glass-panel relative z-10 mt-3 flex h-8 w-8 items-center justify-center rounded-full text-silver focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
          >
            <ArrowLeftRight className="h-3.5 w-3.5" aria-hidden />
          </button>
        </div>
        <FaceSide side="b" data={b} onChange={onChange} onOpenProfile={onOpenProfile} />
      </div>
    </section>
  );
}
