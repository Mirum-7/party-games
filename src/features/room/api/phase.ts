import type { GameStateResponse, HintItem, ResultItem, SetupState } from "@/shared/contracts/game";
export type PhaseState =
  | { phase: "LOBBY" }
  | { phase: "ASSIGNING_WORDS"; setup: SetupState }
  | { phase: "PLAYING"; hints: HintItem[] }
  | { phase: "FINISHED"; hints: HintItem[]; results: ResultItem[] };

export function phaseState({
  game: { phase },
  setup,
  hints,
  results,
}: GameStateResponse): PhaseState | null {
  switch (phase) {
    case "LOBBY":
      return !setup && !hints && !results ? { phase } : null;
    case "ASSIGNING_WORDS":
      return setup && !hints && !results ? { phase, setup } : null;
    case "PLAYING":
      return !setup && hints && !results ? { phase, hints } : null;
    case "FINISHED":
      return !setup && hints && results ? { phase, hints, results } : null;
  }
}
