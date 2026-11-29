import type { SetRow } from "./types";

export function canUndoSet(
  set: SetRow,
  userId: string,
  latestId: string | undefined,
  now: number,
) {
  const age = now - Date.parse(set.created_at);
  return (
    set.created_by === userId && set.id === latestId && age >= 0 && age < 60_000
  );
}
