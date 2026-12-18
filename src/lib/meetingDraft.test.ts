import { describe, expect, test } from "vitest";
import { buildOfflineMeetingDraft } from "./meetingDraft";

const tasks = (text: string) => buildOfflineMeetingDraft(text).actionItems.map((a) => a.task);
const decisions = (text: string) => buildOfflineMeetingDraft(text).decisions;

describe("offline meeting draft: English", () => {
  test("finds decisions and action items", () => {
    const text = "- Agreed on using SQLite FTS5\n- Alex to prepare retry endpoint by Friday";
    expect(decisions(text)).toEqual(["Agreed on using SQLite FTS5"]);
    expect(tasks(text)).toEqual(["Alex to prepare retry endpoint by Friday"]);
  });

  test("matches word forms such as checked and decided", () => {
    expect(tasks("Sam checked the staging logs")).toHaveLength(1);
    expect(decisions("We decided to ship Monday")).toHaveLength(1);
  });

  test("does not treat words that merely contain 'use' as decisions", () => {
    expect(decisions("Because the user was away, we waited")).toEqual([]);
  });
});

describe("offline meeting draft: Indonesian", () => {
  test("finds decisions", () => {
    expect(decisions("Sepakat rilis hari Jumat")).toHaveLength(1);
    expect(decisions("Diputuskan pakai Groq untuk AI")).toHaveLength(1);
    expect(decisions("Kita setuju menunda fitur export")).toHaveLength(1);
  });

  test("finds action items", () => {
    const text =
      "Budi tolong siapkan data tes sebelum Kamis\nQA cek halaman login\nSiti perlu mengirim laporan\nMohon kerjakan revisi desain";
    expect(tasks(text)).toHaveLength(4);
  });

  test("leaves plain discussion out of decisions and actions", () => {
    const text = "Rapat dimulai jam 10 pagi\nMembahas progres minggu lalu";
    const draft = buildOfflineMeetingDraft(text);
    expect(draft.decisions).toEqual([]);
    expect(draft.actionItems).toEqual([]);
  });
});

describe("offline meeting draft: safety", () => {
  test("never invents a person or a deadline", () => {
    for (const item of buildOfflineMeetingDraft("Budi tolong siapkan data sebelum Kamis").actionItems) {
      expect(item.pic).toBe("not mentioned");
      expect(item.deadline).toBe("not mentioned");
    }
  });

  test("empty notes give a placeholder summary and nothing else", () => {
    const draft = buildOfflineMeetingDraft("  \n ");
    expect(draft.tldr).toBe("Meeting summary not filled yet.");
    expect(draft.decisions).toEqual([]);
    expect(draft.actionItems).toEqual([]);
  });
});
