import type { Candidate, CandidateStore } from "./candidates.js";
import type { IllustrationStore } from "./illustrationStore.js";
import { singularKey } from "./productName.js";

const BROKEN_KEYS = new Set(["bosui", "dragon", "chocolademelk", "chocomelk"]);
const BAD_DRAWINGS = new Set(["sla", "ui", "sinaasappelsap"]);

function keysOf(candidate: Candidate): string[] {
  return [candidate.canonicalName, candidate.displayName, candidate.singularName, candidate.pluralName, ...(candidate.searchKeys ?? [])]
    .map((value) => singularKey(value))
    .filter(Boolean);
}

/** True when a known broken custom product still has a wrong catalog drawing, department or no fresh description. */
export function isStaleBrokenCandidate(candidate: Candidate): boolean {
  if (candidate.classification !== "generic") return false;
  const keys = keysOf(candidate);
  if (!keys.some((key) => BROKEN_KEYS.has(key))) return false;
  if (candidate.closestDrawing && BAD_DRAWINGS.has(candidate.closestDrawing)) return true;
  const key = singularKey(candidate.canonicalName);
  if ((key === "bosui" || key === "dragon" || keys.includes("bosui") || keys.includes("dragon")) && candidate.category !== "produce") return true;
  if ((key === "chocolademelk" || key === "chocomelk" || keys.includes("chocolademelk") || keys.includes("chocomelk")) && candidate.category !== "dairy") {
    return true;
  }
  return !candidate.englishName || !candidate.visualDescription;
}

/**
 * Drop stale cached normalizations for bosui, dragon and chocolademelk so the next lookup
 * asks OpenAI again. Safe to run on every boot: already-fixed rows stay.
 */
export async function repairBrokenCandidates(store: CandidateStore, illustrations?: IllustrationStore): Promise<string[]> {
  const stale = store.list().filter(isStaleBrokenCandidate);
  if (!stale.length) return [];
  const keys = [...new Set(stale.flatMap((candidate) => keysOf(candidate)))];
  store.forget(stale.map((candidate) => candidate.candidateId));
  await store.flush();
  await illustrations?.drop(keys);
  return keys;
}
