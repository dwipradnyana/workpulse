export interface OfflineActionItem {
  task: string;
  pic: string;
  deadline: string;
  isMine: boolean;
}

export interface OfflineMeetingDraft {
  tldr: string;
  decisions: string[];
  actionItems: OfflineActionItem[];
  followUpDraft: string;
}

// Keyword lists (English + Indonesian). A word may continue after its stem
// (checked, mengirim) but must start at a word boundary, so "because" and "user"
// are not mistaken for "use".
const DECISION_WORDS = [
  "agree\\w*",
  "decid\\w*",
  "decision",
  "keep",
  "(?:use|using|used)\\b",
  "sepakat\\w*",
  "disepakat\\w*",
  "putus\\w*",
  "diputuskan",
  "memutuskan",
  "keputusan",
  "setuju",
  "menyetujui",
  "pakai",
  "menggunakan",
];

const ACTION_WORDS = [
  "please",
  "prepare\\w*",
  "check\\w*",
  "create\\w*",
  "follow\\w*",
  "send",
  "todo",
  "action",
  "tolong",
  "mohon",
  "harap",
  "siapkan",
  "menyiapkan",
  "persiapkan",
  "buat\\w*",
  "membuat",
  "cek",
  "mengecek",
  "periksa",
  "memeriksa",
  "kirim\\w*",
  "mengirim",
  "hubungi",
  "menghubungi",
  "perbarui",
  "memperbarui",
  "selesaikan",
  "menyelesaikan",
  "kerjakan",
  "mengerjakan",
  "tinjau",
  "meninjau",
  "jadwalkan",
  "menjadwalkan",
  "tindak lanjut",
  "perlu",
  "harus",
];

const matcher = (words: string[]) => new RegExp(`\\b(?:${words.join("|")})`, "i");
const DECISION_RE = matcher(DECISION_WORDS);
const ACTION_RE = matcher(ACTION_WORDS);

/**
 * Builds a first draft from raw notes without AI: keyword matching only.
 * It never guesses who owns a task or when it is due; those stay "not mentioned".
 */
export function buildOfflineMeetingDraft(rawText: string): OfflineMeetingDraft {
  const lines = rawText
    .split(/\r?\n/)
    .map((l) => l.replace(/^[-*•\s]+/, "").trim())
    .filter(Boolean);
  const tldr = lines.slice(0, 2).join(" ") || "Meeting summary not filled yet.";

  return {
    tldr,
    decisions: lines.filter((l) => DECISION_RE.test(l)),
    actionItems: lines
      .filter((l) => ACTION_RE.test(l))
      .map((task) => ({ task, pic: "not mentioned", deadline: "not mentioned", isMine: false })),
    followUpDraft: `Hi team, quick summary from our meeting:\n- ${tldr}`,
  };
}
