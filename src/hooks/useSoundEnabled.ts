import { useEffect, useSyncExternalStore } from "react";
import { armAudioUnlock, isSoundOn, setSoundOn, subscribeSound } from "@/lib/football/sound";

/** Sound on/off state shared across the app (server render always starts "on"). */
export function useSoundEnabled() {
  const on = useSyncExternalStore(subscribeSound, isSoundOn, () => true);
  useEffect(() => {
    armAudioUnlock();
  }, []);
  return { on, setOn: setSoundOn };
}
