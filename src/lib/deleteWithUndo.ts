import { undoDelete, type DeletableKind } from "./tauri";
import { undoToasts } from "./undoToasts";

const NAMES: Record<DeletableKind, string> = {
  priority: "Priority",
  log: "Log",
  meeting: "Meeting",
  standup: "Summary",
};

function shorten(text: string, max = 48): string {
  const oneLine = text.replace(/\s+/g, " ").trim();
  return oneLine.length > max ? `${oneLine.slice(0, max - 1).trimEnd()}…` : oneLine;
}

export async function deleteWithUndo(
  kind: DeletableKind,
  item: { id: number; label: string },
  remove: (id: number) => Promise<void>,
): Promise<void> {
  await remove(item.id);
  undoToasts.show(`${NAMES[kind]} deleted: ${shorten(item.label)}`, async () => {
    const { parked } = await undoDelete(kind, item.id);
    return parked ? "Today already has 3 priorities, so it's back in the Parking Lot." : undefined;
  });
}
