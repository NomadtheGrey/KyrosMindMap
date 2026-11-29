import { useState } from "react";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Slider } from "@/components/ui/slider";
import { Switch } from "@/components/ui/switch";
import { SlidersHorizontal, Sparkles } from "lucide-react";
import {
  BRANCH_DIALS,
  clearStyleTags,
  hasStyleTags,
  parseStyleTags,
  setDialValue,
  type BranchDial,
} from "@/lib/branchStyles";
import type { MindMapNode } from "@shared/schema";

interface BranchStylePopoverProps {
  node: MindMapNode | undefined;
  onUpdateNodeText: (text: string, skipHistory?: boolean) => void;
  onBranch: () => void;
  branchPending: boolean;
  triggerClassName?: string;
}

const UNSET = "__unset__";

// The 7 style dials, as shortcuts. They write straight into the node's
// text as "Tag: value" segments — and if the user types those tags into
// the node themselves, the dials read them back and show them. The node
// text is the source of truth; this panel is just a friendlier way to
// edit it. Sliders commit on release so a drag is one undoable step.
export function BranchStylePopover({
  node,
  onUpdateNodeText,
  onBranch,
  branchPending,
  triggerClassName,
}: BranchStylePopoverProps) {
  const [open, setOpen] = useState(false);
  const [sliderDraft, setSliderDraft] = useState<Partial<Record<string, number>>>({});
  const values = node ? parseStyleTags(node.text) : {};

  const write = (dial: BranchDial, value: string | number | boolean | undefined) => {
    if (!node) return;
    onUpdateNodeText(setDialValue(node.text, dial, value));
  };

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button
          size="icon"
          variant="default"
          disabled={!node}
          className={triggerClassName}
          data-testid="button-branch-styles"
          aria-label="Branch styles"
        >
          <SlidersHorizontal className="h-4 w-4" />
        </Button>
      </PopoverTrigger>
      <PopoverContent className="w-80 max-h-[70vh] overflow-y-auto" align="start">
        <div className="space-y-4">
          <div>
            <h4 className="font-medium text-sm">Branch styles</h4>
            <p className="text-xs text-muted-foreground mt-1">
              These dials write straight into the node&apos;s text — and if you
              type them there yourself (like &ldquo;Unhinged: 9, Voice:
              Poet&rdquo;), the dials will show it. Either way works.
            </p>
          </div>

          {BRANCH_DIALS.map((dial) => {
            const value = values[dial.key];

            if (dial.kind === "slider") {
              const current =
                sliderDraft[dial.key] ??
                (typeof value === "number" ? value : dial.min ?? 0);
              return (
                <div key={dial.key} className="space-y-1.5">
                  <div className="flex items-center justify-between">
                    <Label>{dial.label}</Label>
                    <span className="text-xs text-muted-foreground">{current}</span>
                  </div>
                  <Slider
                    value={[current]}
                    min={dial.min}
                    max={dial.max}
                    step={1}
                    onValueChange={(v) =>
                      setSliderDraft((prev) => ({ ...prev, [dial.key]: v[0] }))
                    }
                    onValueCommit={(v) => {
                      write(dial, v[0]);
                      setSliderDraft((prev) => {
                        const next = { ...prev };
                        delete next[dial.key];
                        return next;
                      });
                    }}
                    data-testid={`slider-${dial.key}`}
                  />
                  <p className="text-xs text-muted-foreground">{dial.hint}</p>
                </div>
              );
            }

            if (dial.kind === "select") {
              return (
                <div key={dial.key} className="space-y-1.5">
                  <Label>{dial.label}</Label>
                  <Select
                    value={typeof value === "string" ? value : UNSET}
                    onValueChange={(v) => write(dial, v === UNSET ? undefined : v)}
                  >
                    <SelectTrigger data-testid={`select-${dial.key}`}>
                      <SelectValue placeholder="Not set" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value={UNSET}>Not set</SelectItem>
                      {dial.options?.map((opt) => (
                        <SelectItem key={opt} value={opt}>
                          {opt}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  <p className="text-xs text-muted-foreground">{dial.hint}</p>
                </div>
              );
            }

            return (
              <div key={dial.key} className="flex items-center justify-between gap-4">
                <div>
                  <Label>{dial.label}</Label>
                  <p className="text-xs text-muted-foreground">{dial.hint}</p>
                </div>
                <Switch
                  checked={value === true}
                  onCheckedChange={(checked) => write(dial, checked ? true : undefined)}
                  data-testid={`switch-${dial.key}`}
                />
              </div>
            );
          })}

          <div className="flex gap-2 pt-1">
            <Button
              onClick={() => {
                setOpen(false);
                onBranch();
              }}
              disabled={!node || branchPending}
              className="flex-1"
              data-testid="button-branch-styled"
            >
              <Sparkles className="h-4 w-4 mr-2" />
              Branch
            </Button>
            <Button
              variant="outline"
              onClick={() => {
                if (!node) return;
                onUpdateNodeText(clearStyleTags(node.text));
                setSliderDraft({});
              }}
              disabled={!node || !hasStyleTags(node.text)}
              data-testid="button-clear-styles"
            >
              Clear
            </Button>
          </div>
        </div>
      </PopoverContent>
    </Popover>
  );
}
