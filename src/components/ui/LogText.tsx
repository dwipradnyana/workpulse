import { getTagTone, splitLogTags } from "../../lib/tags";
import type { WorkLog } from "../../lib/types";
import { Badge } from "./Badge";

/** A log entry with its tags coloured where they were typed, and the priority it belongs to. */
export function LogText({ log }: { log: Pick<WorkLog, "content" | "tags" | "priorityTitle"> }) {
  const { parts, missing } = splitLogTags(log.content, log.tags);
  return (
    <>
      <p className="text-sm leading-6 break-words text-fg">
        {parts.map(({ text, tag }, i) =>
          tag ? (
            <Badge key={i} tone={getTagTone(text)}>
              {text}
            </Badge>
          ) : (
            text
          ),
        )}
      </p>
      {(missing.length > 0 || log.priorityTitle) && (
        <div className="mt-1 flex flex-wrap items-center gap-1.5">
          {missing.map((tag) => (
            <Badge key={tag} tone={getTagTone(tag)}>
              {tag}
            </Badge>
          ))}
          {log.priorityTitle && <span className="text-xs text-fg-muted">↳ {log.priorityTitle}</span>}
        </div>
      )}
    </>
  );
}
