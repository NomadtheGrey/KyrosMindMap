// The 7 style dials. The node text is the source of truth: a dial's value
// lives in the text as a "Tag: value" segment, the popover reads it back,
// and moving a dial rewrites the tag. The AI reads the tags straight from
// the node text — verified live, bare tags steer the model (e.g.
// "Kinds of water, Unhinged: 9, Voice: Engineer" comes back wild and
// engineered), so the server needs no changes at all.

export type BranchStyleValues = {
  unhinged?: number; // 0-11
  purpose?: string; // Business | Creative Exploration | Daydreaming | Scatter Mode
  scale?: string; // Big picture | Concrete
  voice?: string; // Expert | Child | Alien | Poet | Engineer
  questions?: boolean;
  devilsAdvocate?: boolean;
  domain?: string; // Science | Business | Art | Everyday life
};

export interface BranchDial {
  key: keyof BranchStyleValues;
  tag: string;
  label: string;
  kind: "slider" | "select" | "toggle";
  min?: number;
  max?: number;
  options?: string[];
  hint: string;
}

export const BRANCH_DIALS: BranchDial[] = [
  { key: "unhinged", tag: "Unhinged", label: "Unhinged level", kind: "slider", min: 0, max: 11, hint: "0 is plain and literal, 11 is completely surreal" },
  { key: "purpose", tag: "Purpose", label: "Purpose", kind: "select", options: ["Business", "Creative Exploration", "Daydreaming", "Scatter Mode"], hint: "What the branches are for" },
  { key: "scale", tag: "Scale", label: "Scale", kind: "select", options: ["Big picture", "Concrete"], hint: "High-level ideas or concrete specifics" },
  { key: "voice", tag: "Voice", label: "Voice", kind: "select", options: ["Expert", "Child", "Alien", "Poet", "Engineer"], hint: "Who is answering" },
  { key: "questions", tag: "Questions", label: "Ask as questions", kind: "toggle", hint: "Branches phrased as questions" },
  { key: "devilsAdvocate", tag: "Devil's advocate", label: "Devil's advocate", kind: "toggle", hint: "Mix in opposites and downsides" },
  { key: "domain", tag: "Domain", label: "Domain", kind: "select", options: ["Science", "Business", "Art", "Everyday life"], hint: "Keep the branches in one field" },
];

// Renamed values: the old label still parses (so a node tagged before the
// rename shows the right dial), but writes always use the new label.
// "Total ADHD Mode" read as a topic, not a mode — live-tested 2026-11-29,
// renamed to "Scatter Mode" on Adam's pick.
const LEGACY_VALUE_ALIASES: Record<string, Record<string, string>> = {
  purpose: { "total adhd mode": "Scatter Mode" },
};

// Tags from dials that were cut (Parallelism, Detail — live-tested
// 2026-11-29 and found not to steer the model). No longer offered, but
// Clear still strips them so old node text doesn't carry dead tags.
const LEGACY_TAGS = ["Parallelism", "Detail"];

function escapeRegExp(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

// Split on commas, keeping each segment intact. Tag values never contain
// commas (they come from fixed option lists), so this is safe.
function splitSegments(text: string): string[] {
  return text.split(",").map((s) => s.trim()).filter((s) => s.length > 0);
}

export function parseStyleTags(text: string): BranchStyleValues {
  const out: Record<string, string | number | boolean> = {};
  for (const seg of splitSegments(text)) {
    for (const dial of BRANCH_DIALS) {
      const m = seg.match(new RegExp(`^${escapeRegExp(dial.tag)}\\s*:\\s*(.+)$`, "i"));
      if (!m) continue;
      const raw = m[1].trim();
      if (dial.kind === "slider") {
        const n = parseInt(raw, 10);
        if (!Number.isNaN(n)) {
          out[dial.key] = Math.max(dial.min ?? 0, Math.min(dial.max ?? 11, n));
        }
      } else if (dial.kind === "toggle") {
        if (/^(yes|true|on)$/i.test(raw)) out[dial.key] = true;
        else if (/^(no|false|off)$/i.test(raw)) out[dial.key] = false;
      } else {
        const opt = dial.options?.find((o) => o.toLowerCase() === raw.toLowerCase());
        if (opt) out[dial.key] = opt;
        else {
          const alias = LEGACY_VALUE_ALIASES[dial.key]?.[raw.toLowerCase()];
          if (alias) out[dial.key] = alias;
        }
      }
      break;
    }
  }
  return out as BranchStyleValues;
}

function formatDialValue(dial: BranchDial, value: string | number | boolean): string {
  if (dial.kind === "toggle") return value ? "Yes" : "No";
  return String(value);
}

export function setDialValue(
  text: string,
  dial: BranchDial,
  value: string | number | boolean | undefined,
): string {
  const segs = splitSegments(text);
  const tagRe = new RegExp(`^${escapeRegExp(dial.tag)}\\s*:`, "i");
  const idx = segs.findIndex((s) => tagRe.test(s));
  if (value === undefined) {
    if (idx >= 0) segs.splice(idx, 1);
    return segs.join(", ");
  }
  const formatted = `${dial.tag}: ${formatDialValue(dial, value)}`;
  if (idx >= 0) segs[idx] = formatted;
  else segs.push(formatted);
  return segs.join(", ");
}

export function clearStyleTags(text: string): string {
  const allTags = [...BRANCH_DIALS.map((d) => d.tag), ...LEGACY_TAGS];
  const re = new RegExp(`^(?:${allTags.map(escapeRegExp).join("|")})\\s*:`, "i");
  return splitSegments(text).filter((s) => !re.test(s)).join(", ");
}

export function hasStyleTags(text: string): boolean {
  return Object.keys(parseStyleTags(text)).length > 0;
}
