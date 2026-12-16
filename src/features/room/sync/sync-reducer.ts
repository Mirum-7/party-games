import type { GameStateResponse } from "@/shared/contracts/game";

export type ConnectionStatus = "connecting" | "connected" | "reconnecting";

export type GameSyncState = {
  game: GameStateResponse;
  connectionStatus: ConnectionStatus;
  mutationPending: boolean;
  unavailable: boolean;
  mutationError: string | null;
  refreshError: string | null;
  errorMessage: string | null;
};

export type GameSyncAction =
  | { type: "unavailable" }
  | { type: "dismissError" }
  | { type: "connecting" }
  | { type: "open" }
  | { type: "disconnected" }
  | { type: "stateReceived"; game: GameStateResponse }
  | { type: "mutationStarted" }
  | { type: "mutationSucceeded"; game: GameStateResponse }
  | { type: "mutationFailed"; message: string }
  | { type: "refreshFailed"; message: string };

export function createGameSyncState(initialGame: GameStateResponse): GameSyncState {
  return {
    game: initialGame,
    connectionStatus: "connecting",
    mutationPending: false,
    unavailable: false,
    mutationError: null,
    refreshError: null,
    errorMessage: null,
  };
}

export function shouldRefreshForRevision(currentRevision: number, eventRevision: number): boolean {
  return eventRevision > currentRevision;
}

export function gameSyncReducer(state: GameSyncState, action: GameSyncAction): GameSyncState {
  const next = reduceSyncState(state, action);
  const errorMessage = next.mutationError ?? next.refreshError;
  return next.errorMessage === errorMessage ? next : { ...next, errorMessage };
}

function reduceSyncState(state: GameSyncState, action: GameSyncAction): GameSyncState {
  switch (action.type) {
    case "unavailable":
      return { ...state, unavailable: true, mutationPending: false };
    case "dismissError":
      return state.mutationError !== null
        ? { ...state, mutationError: null }
        : { ...state, refreshError: null };
    case "connecting":
      return { ...state, connectionStatus: "connecting" };
    case "open":
      return { ...state, connectionStatus: "connected" };
    case "disconnected":
      return { ...state, connectionStatus: "reconnecting" };
    case "stateReceived":
      if (action.game.game.revision < state.game.game.revision) {
        return state;
      }
      return { ...state, game: action.game, refreshError: null };
    case "mutationStarted":
      return { ...state, mutationPending: true, mutationError: null };
    case "mutationSucceeded":
      return {
        ...state,
        game: action.game.game.revision < state.game.game.revision ? state.game : action.game,
        mutationPending: false,
        mutationError: null,
      };
    case "mutationFailed":
      return { ...state, mutationPending: false, mutationError: action.message };
    case "refreshFailed":
      return { ...state, refreshError: action.message };
  }
}
