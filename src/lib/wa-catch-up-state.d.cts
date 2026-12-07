export type CatchUpAttempt = { n: number; at: number };

export type WaCatchUpState = {
  attempts: Map<string, CatchUpAttempt>;
  running: boolean;
};

export function getWaCatchUpState(): WaCatchUpState;
export function tryBeginWaCatchUp(): boolean;
export function endWaCatchUp(): void;
