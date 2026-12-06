import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { discoveredCount } from "../../domain/homeAdventure";
import { unlockAudio } from "../../feedback/sound";
import { trackEvent } from "../../services/analytics";
import { voiceController } from "../../services/voice/controller";
import { useAdventure } from "../../state/AdventureContext";
import { roundWarmupPhrases } from "./useShopVoice";
import { VoiceOptInSheet } from "./VoiceOptInSheet";

type From = "lists" | "home";

/**
 * Start the store hunt straight from Home or the Lijstjes sheet. The voice question and the audio unlock stay inside
 * the tap, exactly as on /controleren. A saved list is opened first (`listId`); without one the current draft starts.
 */
export function useStartHunt(from: From) {
  const { adventure, settings, dispatch } = useAdventure();
  const navigate = useNavigate();
  const [ask, setAsk] = useState<{ listId?: string } | null>(null);

  function begin(listId: string | undefined, voice: boolean) {
    unlockAudio();
    const fresh = listId ? true : adventure?.phase !== "shopping";
    if (voice) {
      voiceController.setEnabled(true);
      if (!listId && adventure) voiceController.prefetch(roundWarmupPhrases(adventure.id, adventure.items));
    }
    if (listId) dispatch({ type: "open-saved", id: listId });
    if (fresh) dispatch({ type: "start-shopping" });
    const intro = !listId && fresh && adventure && discoveredCount(adventure) > 0;
    navigate("/winkel", intro ? { state: { intro: true } } : undefined);
  }

  function start(listId?: string) {
    trackEvent({ name: "adventure_start_clicked", data: { from } });
    if (!settings.voiceOptInSeen) {
      setAsk({ listId });
      return;
    }
    begin(listId, settings.voiceEnabled);
  }

  const voiceSheet = (
    <VoiceOptInSheet
      open={ask !== null}
      onAnswer={(enabled) => {
        const pending = ask;
        dispatch({ type: "set-voice", enabled });
        setAsk(null);
        begin(pending?.listId, enabled);
      }}
    />
  );
  return { start, voiceSheet };
}
