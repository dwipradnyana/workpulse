import { useState } from "react";
import { Check, Copy, Sparkles } from "lucide-react";
import { isAiProviderReady } from "../../lib/aiStatus";
import { polishMessage } from "../../lib/tauri";
import type { AppSettings } from "../../lib/types";

const TONES = [
  { id: "concise", label: "Concise / Exec", desc: "Singkat & to-the-point" },
  { id: "friendly", label: "Friendly Peer", desc: "Hangat & kolaboratif" },
  { id: "pushback", label: "Polite Pushback", desc: "Tolak/negosiasi deadline sopan" },
  { id: "clear_ask", label: "Clear Ask", desc: "Pertanyaan & ekspektasi jelas" },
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
  const [lang, setLang] = useState<"id" | "en">("id");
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
      setError(err instanceof Error ? err.message : "Gagal merapikan pesan");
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
        <div className="rounded-lg border border-red-500/30 bg-red-500/10 px-4 py-2.5 text-xs text-red-300">
          {error}
        </div>
      )}

      <div className="grid gap-5 lg:grid-cols-12">
        <section className="space-y-3 rounded-xl border border-[#262E40] bg-[#141824] p-4 lg:col-span-6">
          <div className="flex items-center justify-between">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-[#F1F5F9]">
              Draf Kasar (Slack / Teams / Email)
            </h3>
            <div className="flex gap-1 rounded-lg border border-[#262E40] bg-[#0F1219] p-0.5 text-[11px]">
              <button
                type="button"
                onClick={() => setLang("id")}
                className={`rounded px-2 py-0.5 ${
                  lang === "id" ? "bg-indigo-500 text-white" : "text-[#94A3B8]"
                }`}
              >
                ID
              </button>
              <button
                type="button"
                onClick={() => setLang("en")}
                className={`rounded px-2 py-0.5 ${
                  lang === "en" ? "bg-indigo-500 text-white" : "text-[#94A3B8]"
                }`}
              >
                EN
              </button>
            </div>
          </div>

          <textarea
            rows={8}
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            placeholder="Ketik draf kasar... (contoh: bro ini API staging error terus gimana deadline besok)"
            className="w-full rounded-lg border border-[#262E40] bg-[#0F1219] p-3 text-xs leading-relaxed text-[#E2E8F0] placeholder-[#64748B] focus:border-indigo-500 focus:outline-none"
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
                    : "border-[#262E40] bg-[#0F1219] hover:border-[#3B4666]"
                }`}
              >
                <div className="text-xs font-medium text-[#F1F5F9]">{t.label}</div>
                <div className="text-[10px] text-[#94A3B8]">{t.desc}</div>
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
              {loading ? "Menyusun..." : "Rapikan Pesan"}
            </button>
            {!aiReady && (
              <button
                type="button"
                onClick={onOpenSettings}
                className="rounded-lg border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-xs text-amber-200"
              >
                Setup AI
              </button>
            )}
          </div>
        </section>

        <section className="flex flex-col space-y-3 rounded-xl border border-[#262E40] bg-[#141824] p-4 lg:col-span-6">
          <div className="flex items-center justify-between">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-[#F1F5F9]">
              Hasil Siap Kirim (Editable)
            </h3>
            <button
              type="button"
              disabled={!output.trim()}
              onClick={() => void handleCopy()}
              className="flex items-center gap-1.5 rounded-lg border border-[#262E40] bg-[#0F1219] px-3 py-1 text-xs text-[#E2E8F0] hover:bg-[#1B2130] disabled:opacity-40"
            >
              {copied ? <Check className="h-3.5 w-3.5 text-emerald-400" /> : <Copy className="h-3.5 w-3.5" />}
              {copied ? "Tersalin" : "Copy"}
            </button>
          </div>

          <textarea
            rows={13}
            value={output}
            onChange={(e) => setOutput(e.target.value)}
            placeholder="Hasil pesan yang sudah dirapikan muncul di sini dan bisa langsung kamu sesuaikan..."
            className="flex-1 rounded-lg border border-[#262E40] bg-[#0F1219] p-3 text-xs leading-relaxed text-[#E2E8F0] placeholder-[#64748B] focus:border-indigo-500 focus:outline-none"
          />
        </section>
      </div>
    </div>
  );
}
