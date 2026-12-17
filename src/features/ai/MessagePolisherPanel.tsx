import { useState } from "react";
import { Check, Copy, Sparkles } from "lucide-react";
import { isAiProviderReady } from "../../lib/aiStatus";
import { polishMessage } from "../../lib/tauri";
import type { AppSettings } from "../../lib/types";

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
  const [draft, setDraft] = useState("");
  const [tone, setTone] = useState<string>("concise");
  const [lang, setLang] = useState<"en" | "id">("en");
  const [output, setOutput] = useState("");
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
      setOutput(res.output);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to polish message");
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
      {error && (
        <div className="rounded-lg border border-red-500/35 bg-red-500/10 px-4 py-2.5 text-xs text-red-700 dark:text-red-300">
          {error}
        </div>
      )}

      <div className="grid gap-5 lg:grid-cols-12">
        <section className="space-y-3 rounded-xl border border-[var(--wp-border)] bg-[var(--wp-card)] p-4 lg:col-span-6">
          <div className="flex items-center justify-between">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-[var(--wp-text)]">
              Rough Draft (Slack / Teams / Email)
            </h3>
            <div className="flex gap-1 rounded-lg border border-[var(--wp-border)] bg-[var(--wp-surface)] p-0.5 text-[11px]">
              <button
                type="button"
                onClick={() => setLang("en")}
                className={`rounded px-2 py-0.5 ${
                  lang === "en" ? "bg-indigo-500 text-white" : "text-[var(--wp-muted)]"
                }`}
              >
                EN
              </button>
              <button
                type="button"
                onClick={() => setLang("id")}
                className={`rounded px-2 py-0.5 ${
                  lang === "id" ? "bg-indigo-500 text-white" : "text-[var(--wp-muted)]"
                }`}
              >
                ID
              </button>
            </div>
          </div>

          <textarea
            rows={8}
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            placeholder="Write a rough draft... (e.g. hey staging API is still failing, what happens to tomorrow's release?)"
            className="w-full rounded-lg border border-[var(--wp-border)] bg-[var(--wp-surface)] p-3 text-xs leading-relaxed text-[var(--wp-text)] placeholder-[var(--wp-subtle)] focus:border-indigo-500 focus:outline-none"
          />

          <div className="grid grid-cols-2 gap-2">
            {TONES.map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setTone(t.id)}
                className={`rounded-lg border p-2 text-left transition ${
                  tone === t.id
                    ? "border-indigo-500/60 bg-indigo-500/15"
                    : "border-[var(--wp-border)] bg-[var(--wp-surface)] hover:border-[var(--wp-border-strong)]"
                }`}
              >
                <div className="text-xs font-medium text-[var(--wp-text)]">{t.label}</div>
                <div className="text-[10px] text-[var(--wp-muted)]">{t.desc}</div>
              </button>
            ))}
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={!aiReady || loading || !draft.trim()}
              onClick={() => void handlePolish()}
              className="flex flex-1 items-center justify-center gap-1.5 rounded-lg bg-indigo-500 px-3.5 py-2 text-xs font-medium text-white hover:bg-indigo-400 disabled:cursor-not-allowed disabled:opacity-40"
            >
              <Sparkles className="h-3.5 w-3.5" />
              {loading ? "Polishing..." : "Polish Message"}
            </button>
            {!aiReady && (
              <button
                type="button"
                onClick={onOpenSettings}
                className="rounded-lg border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-xs text-amber-800 dark:text-amber-200"
              >
                Setup AI
              </button>
            )}
          </div>
        </section>

        <section className="flex flex-col space-y-3 rounded-xl border border-[var(--wp-border)] bg-[var(--wp-card)] p-4 lg:col-span-6">
          <div className="flex items-center justify-between">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-[var(--wp-text)]">
              Send-Ready Output (Editable)
            </h3>
            <button
              type="button"
              disabled={!output.trim()}
              onClick={() => void handleCopy()}
              className="flex items-center gap-1.5 rounded-lg border border-[var(--wp-border)] bg-[var(--wp-surface)] px-3 py-1 text-xs text-[var(--wp-text)] hover:bg-[var(--wp-hover)] disabled:opacity-40"
            >
              {copied ? (
                <Check className="h-3.5 w-3.5 text-emerald-500" />
              ) : (
                <Copy className="h-3.5 w-3.5" />
              )}
              {copied ? "Copied" : "Copy"}
            </button>
          </div>

          <textarea
            rows={13}
            value={output}
            onChange={(e) => setOutput(e.target.value)}
            placeholder="Your polished message will appear here so you can review and adjust it before sending..."
            className="flex-1 rounded-lg border border-[var(--wp-border)] bg-[var(--wp-surface)] p-3 text-xs leading-relaxed text-[var(--wp-text)] placeholder-[var(--wp-subtle)] focus:border-indigo-500 focus:outline-none"
          />
        </section>
      </div>
    </div>
  );
}
