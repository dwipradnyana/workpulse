import type { ReactNode } from "react";
import { CheckCircle2, Circle } from "lucide-react";
import { Button, Card, CardHeader, Kbd } from "../../components/ui";
import { cn } from "../../lib/cn";
import type { OnboardingSteps } from "../../lib/types";

interface GettingStartedCardProps {
  steps: OnboardingSteps;
  hotkey: string;
  onOpenSettings: () => void;
  onHide: () => void;
}

export function GettingStartedCard({ steps, hotkey, onOpenSettings, onHide }: GettingStartedCardProps) {
  const items: { done: boolean; title: string; detail: ReactNode }[] = [
    {
      done: steps.hasLog,
      title: "Log something you finished",
      detail: (
        <>
          Use the box below, or press <Kbd>{hotkey}</Kbd> in any app.
        </>
      ),
    },
    { done: steps.hasPriority, title: "Pick up to 3 priorities", detail: "What would make today a good day?" },
    {
      done: steps.hasEndedDay,
      title: "End your day",
      detail: "Click End my day in the sidebar. Unfinished work and your note come back next time.",
    },
  ];

  return (
    <Card>
      <CardHeader
        title="Getting started"
        actions={
          <Button size="sm" variant="ghost" onClick={onHide}>
            Hide
          </Button>
        }
      />
      <ol className="grid gap-4 @[720px]:grid-cols-3">
        {items.map(({ done, title, detail }) => {
          const Icon = done ? CheckCircle2 : Circle;
          return (
            <li key={title} className="flex items-start gap-2.5">
              <Icon
                className={cn("mt-0.5 h-4 w-4 shrink-0", done ? "text-success" : "text-fg-subtle")}
                aria-label={done ? "Done" : "Not done yet"}
              />
              <div className="min-w-0">
                <div className={cn("text-sm font-medium", done ? "text-fg-muted line-through" : "text-fg")}>{title}</div>
                {!done && <p className="mt-0.5 text-[13px] text-fg-muted">{detail}</p>}
              </div>
            </li>
          );
        })}
      </ol>
      <div className="mt-4 flex flex-wrap items-center gap-1 border-t border-border pt-3 text-[13px] text-fg-muted">
        Optional: use AI for standups and meeting notes.
        <Button size="sm" variant="ghost" tone="accent" onClick={onOpenSettings}>
          Set up AI
        </Button>
      </div>
    </Card>
  );
}
