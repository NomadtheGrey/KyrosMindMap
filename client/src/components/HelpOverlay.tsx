import { useState, useEffect } from "react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { 
  MousePointer2, 
  Plus, 
  Link2, 
  Trash2, 
  Move, 
  ZoomIn,
  Undo2,
  Sparkles,
  Keyboard,
  ArrowLeftRight,
  Palette,
} from "lucide-react";

interface HelpOverlayProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

const helpSections = [
  {
    icon: Plus,
    title: "Create Nodes",
    description: "Click the + button in the toolbar to add a new node at the center of your view. Double-click any node to edit its text.",
  },
  {
    icon: Link2,
    title: "Connect Nodes",
    description: "Select a node, then drag from the small circle handle at the bottom-right to another node to create a connection.",
  },
  {
    icon: Trash2,
    title: "Delete & Manage",
    description: "Select a node or connection (click the arrow) and press Delete/Backspace. Use the reverse button to flip a connection's direction.",
  },
  {
    icon: Palette,
    title: "Style Nodes",
    description: "Select a node to access styling options: colors, shapes (rounded, rectangle, ellipse, diamond), text formatting (bold, italic), and border styles.",
  },
  {
    icon: Move,
    title: "Pan Canvas",
    description: "Click and drag on empty space to move around the canvas. On touch devices, use one finger to pan.",
  },
  {
    icon: ZoomIn,
    title: "Zoom",
    description: "Use the zoom buttons or scroll wheel (Ctrl+scroll on some browsers). Pinch to zoom on touch devices.",
  },
  {
    icon: Undo2,
    title: "Undo / Redo",
    description: "Use the undo/redo buttons or press Ctrl+Z / Ctrl+Shift+Z to step through your changes.",
  },
  {
    icon: Sparkles,
    title: "AI Suggestions",
    description: "1) Select a node, 2) Click the sparkle icon in the toolbar (or the magic wand on mobile). AI will generate related ideas as new connected nodes. Style the branches with the dials next to the sparkle — Unhinged level, Purpose, Voice and more — or just type the criteria into the node itself, like \"Kinds of water, Unhinged: 9, Voice: Poet\". The dials read whatever you type, and typing updates the dials.",
  },
];

const shortcuts = [
  { keys: "Ctrl + Z", action: "Undo" },
  { keys: "Ctrl + Shift + Z", action: "Redo" },
  { keys: "Delete / Backspace", action: "Delete selected" },
  { keys: "Enter", action: "Save node text" },
  { keys: "Escape", action: "Cancel editing" },
  { keys: "Double-click", action: "Edit node text" },
];

export function HelpOverlay({ open, onOpenChange }: HelpOverlayProps) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-lg max-h-[85vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            How to Use MindMap
          </DialogTitle>
          <DialogDescription>
            Create and connect ideas visually
          </DialogDescription>
        </DialogHeader>
        
        <div className="space-y-4 mt-4">
          {helpSections.map((section) => (
            <div key={section.title} className="flex gap-3">
              <div className="flex-shrink-0 w-8 h-8 rounded-md bg-muted flex items-center justify-center">
                <section.icon className="h-4 w-4 text-muted-foreground" />
              </div>
              <div>
                <h4 className="font-medium text-sm">{section.title}</h4>
                <p className="text-sm text-muted-foreground">{section.description}</p>
              </div>
            </div>
          ))}
        </div>
        
        <div className="mt-6 pt-4 border-t">
          <div className="flex items-center gap-2 mb-3">
            <Keyboard className="h-4 w-4 text-muted-foreground" />
            <h4 className="font-medium text-sm">Keyboard Shortcuts</h4>
          </div>
          <div className="grid grid-cols-2 gap-2 text-sm">
            {shortcuts.map((shortcut) => (
              <div key={shortcut.keys} className="flex items-center gap-2">
                <kbd className="px-1.5 py-0.5 bg-muted rounded text-xs font-mono">
                  {shortcut.keys}
                </kbd>
                <span className="text-muted-foreground">{shortcut.action}</span>
              </div>
            ))}
          </div>
        </div>
        
        <div className="mt-4 flex justify-end">
          <Button onClick={() => onOpenChange(false)} data-testid="button-close-help">
            Got it
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

const HELP_SEEN_KEY = "mindmap-help-seen";

export function useHelpOverlay() {
  const [showHelp, setShowHelp] = useState(false);
  
  useEffect(() => {
    const seen = localStorage.getItem(HELP_SEEN_KEY);
    if (!seen) {
      setShowHelp(true);
      localStorage.setItem(HELP_SEEN_KEY, "true");
    }
  }, []);
  
  return {
    showHelp,
    setShowHelp,
    openHelp: () => setShowHelp(true),
  };
}
