import { useState } from "react";
import { Check, Copy, Sparkles } from "lucide-react";
import { Banner, Button, Card, CardHeader, SegmentedControl, Textarea } from "../../components/ui";
import { isAiProviderReady } from "../../lib/aiStatus";
import { cn } from "../../lib/cn";
import { polisherDraft } from "../../lib/editors";
import { errorText } from "../../lib/errorText";
import { polishMessage } from "../../lib/tauri";
import type { AppSettings } from "../../lib/types";
import { replaceWithUndo, useDraft } from "../../lib/useDraft";

const TONES = [
  { id: "concise", label: "Concise / Exec", desc: "Brief & to the point" },
  { id: "friendly", label: "Friendly Peer", desc: "Warm & collaborative" },
  { id: "pushback", label: "Polite Pushback", desc: "Decline or negotiate politely" },
  { id: "clear_ask", label: "Clear Ask", desc: "Explicit request & timeline" },
] as const;

interface MessagePolisherPanelProps {
  settings: AppSettings | null;
  onOpenSettings: () => void;
}

export function MessagePolisherPanel({
  settings,
  onOpenSettings,
}: MessagePolisherPanelProps) {
  const { value, stored } = useDraft(polisherDraft);
  const { draft, tone, lang, output } = value;
  const [loading, setLoading] = useState(false);
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const aiReady = isAiProviderReady(settings);

  const handlePolish = async () => {
    if (!draft.trim() || loading) return;
    setError(null);
    setLoading(true);
    try {
      const res = await polishMessage({ draft, tone, lang });
      replaceWithUndo(
        polisherDraft,
        "Previous message replaced",
        () => polisherDraft.patch({ output: res.output }),
        Boolean(polisherDraft.get().value.output.trim()),
      );
    } catch (err) {
      setError(errorText(err, "Failed to polish message"));
    } finally {
      setLoading(false);
    }
  };

  const handleCopy = async () => {
    if (!output.trim()) return;
    await navigator.clipboard.writeText(output);
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1600);
  };

  return (
    <div className="space-y-4">
      {error && <Banner tone="danger">{error}</Banner>}

      <div className="grid gap-5 @[960px]:grid-cols-12">
        <Card className="flex flex-col gap-4 @[960px]:col-span-6">
          <CardHeader
            className="mb-0"
            title="Rough draft"
            description="Slack, Teams or email"
            actions={
              <SegmentedControl
                ariaLabel="Output language"
                size="sm"
                value={lang}
                onChange={(next) => polisherDraft.patch({ lang: next })}
                options={[
                  { value: "en", label: "EN" },
                  { value: "id", label: "ID" },
                ]}
              />
            }
          />

          <Textarea
            rows={8}
            value={draft}
            onChange={(e) => polisherDraft.patch({ draft: e.target.value })}
            placeholder="Write a rough draft... (e.g. hey staging API is still failing, what happens to tomorrow's release?)"
          />

          <div className="grid grid-cols-2 gap-2" role="radiogroup" aria-label="Tone">
            {TONES.map((t) => {
              const active = tone === t.id;
              return (
                <button
                  key={t.id}
                  type="button"
                  role="radio"
                  aria-checked={active}
                  onClick={() => polisherDraft.patch({ tone: t.id })}
                  className={cn(
                    "rounded-control border p-2.5 text-left transition-colors outline-none focus-visible:ring-2 focus-visible:ring-ring",
                    active ? "border-accent bg-accent-soft" : "border-border hover:border-border-strong hover:bg-hover",
                  )}
                >
                  <div className="text-[13px] font-medium text-fg">{t.label}</div>
                  <div className="text-xs text-fg-muted">{t.desc}</div>
                </button>
              );
            })}
          </div>

          <div className="flex items-center gap-2">
            <Button
              variant="primary"
              icon={Sparkles}
              loading={loading}
              disabled={!aiReady || !draft.trim()}
              onClick={() => void handlePolish()}
              className="flex-1"
            >
              {loading ? "Polishing..." : "Polish Message"}
            </Button>
            {!aiReady && <Button onClick={onOpenSettings}>Setup AI</Button>}
            {(draft || output) && (
              <Button
                variant="ghost"
                onClick={() =>
                  replaceWithUndo(polisherDraft, "Message cleared", () =>
                    polisherDraft.patch({ draft: "", output: "" }),
                  )
                }
              >
                Clear
              </Button>
            )}
          </div>
          {stored && <p className="text-xs text-fg-muted">Draft saved on this PC</p>}
        </Card>

        <Card className="flex flex-col gap-4 @[960px]:col-span-6">
          <CardHeader
            className="mb-0"
            title="Send-ready output"
            description="Editable before you send"
            actions={
              <Button
                size="sm"
                icon={copied ? Check : Copy}
                disabled={!output.trim()}
                onClick={() => void handleCopy()}
                className={copied ? "[&>svg]:text-success" : undefined}
              >
                {copied ? "Copied" : "Copy"}
              </Button>
            }
          />

          <Textarea
            rows={14}
            value={output}
            onChange={(e) => polisherDraft.patch({ output: e.target.value })}
            placeholder="Your polished message will appear here so you can review and adjust it before sending..."
            className="flex-1"
          />
        </Card>
      </div>
    </div>
  );
}
