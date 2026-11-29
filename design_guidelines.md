# Design Guidelines: Mind-Mapping Canvas Application

## Design Approach
**Reference-Based Approach** - Drawing inspiration from Excalidraw, tldraw, and Miro's minimalist, canvas-focused interfaces. These tools prioritize the workspace while maintaining essential functionality in unobtrusive toolbars.

**Core Principle:** Maximum canvas, minimum chrome. The interface should feel like a boundless thinking space, not a cluttered application.

## Layout System

**Canvas-First Architecture:**
- Full-viewport canvas (100vh/100vw) as primary workspace
- Floating toolbar positioned top-left or top-center (max-w-2xl)
- Contextual panels slide in from edges when needed (import/export, node styling)
- Mobile: Bottom-anchored toolbar for thumb-friendly access

**Spacing Primitives:** Use Tailwind units of 2, 3, 4, and 6 for consistent rhythm (p-4, gap-3, h-6, m-2)

## Typography

**Font Stack:**
- Primary: Inter or Public Sans via Google Fonts (modern, highly legible)
- Node Text: Same as primary for consistency
- Weights: Regular (400) for body, Medium (500) for labels, Semibold (600) for emphasis

**Scale:**
- Toolbar labels: text-sm (14px)
- Node text: text-base (16px)
- Contextual hints: text-xs (12px)
- Button text: text-sm

## Component Library

### Core Canvas Elements
**Nodes:**
- Rounded rectangles (border-radius: 12px equivalent)
- Min dimensions: 120×60px, expands with content
- Padding: internal spacing of 4 units
- Border: 2px solid, slightly darker than fill
- Shadow: subtle elevation (shadow-md equivalent)
- Edit state: visible focus ring

**Connections:**
- Smooth bezier curves, not straight lines
- Line weight: 2-3px
- Arrow heads: simple triangular, 8-10px
- Style: solid lines (no dashes for MVP)

**Selection Indicators:**
- Dashed outline around selected node
- Resize handles: 8×8px circles at corners (desktop only)
- Connection points: 6×6px circles on node edges

### UI Components

**Floating Toolbar:**
- Semi-transparent backdrop blur
- Rounded container (rounded-xl)
- Icon buttons: 10 units square (40px), generous tap targets for mobile
- Button groups separated by thin dividers
- Includes: Add Node, AI Suggest, Undo/Redo, Import/Export, Delete, Zoom controls

**AI Suggestion Panel:**
- Slides up from bottom (mobile) or appears as modal (desktop)
- Shows loading state during generation
- Preview of 3-5 suggested nodes before adding
- Clear "Add All" and "Cancel" actions

**Mobile Considerations:**
- Toolbar buttons: minimum 44×44px touch targets
- Pinch gesture hints on first load
- Swipe-to-delete for selected nodes
- Long-press for context menu

### Micro-interactions
**Minimal Animation Budget:**
- Node creation: subtle scale-in (0.8 → 1.0, 200ms)
- Connection drawing: smooth line reveal
- Toolbar: slide/fade entrance on load
- NO scroll-triggered animations
- NO constant hover effects on canvas (performance)

## Accessibility

**Keyboard Navigation:**
- Tab through nodes in creation order
- Arrow keys move selected node
- Delete key removes selection
- Cmd/Ctrl+Z for undo
- Space bar: pan mode toggle

**Focus Management:**
- Visible focus indicators on all interactive elements
- Escape key exits edit mode
- Clear focus trap when in modal panels

**Touch Accessibility:**
- All toolbar items 44×44px minimum
- Double-tap to edit (not long-press which conflicts with pan)
- Haptic feedback on node connection (if supported)

## Visual Hierarchy

**Z-index Layers (bottom to top):**
1. Canvas background (subtle grid pattern optional)
2. Connections/arrows
3. Nodes
4. Selected node
5. Floating toolbar
6. Modals/panels

**States:**
- Default: neutral, calm
- Hover (desktop only): subtle lift
- Active/Selected: prominent outline
- Editing: clear input focus
- Disabled: reduced opacity (0.5)

## Mobile-Specific Design

**Touch Optimizations:**
- Toolbar anchored to bottom with safe-area-inset
- Node minimum size: 100×60px for easy selection
- Pan gesture: single finger drag on empty canvas
- Zoom: standard pinch gesture
- Add node: FAB button bottom-right (60×60px)

**Responsive Toolbar:**
- Desktop: horizontal icon row with labels
- Mobile: compact icon-only buttons, critical actions only
- Overflow menu for secondary functions (export, settings)

## Import/Export UI

**JSON Download:**
- Simple button triggers download
- Filename: "mindmap-[timestamp].json"
- Success toast notification

**JSON Upload:**
- Drag-and-drop zone or file picker
- Validation feedback
- Confirmation before replacing current map

---

**Images:** This application does not require hero images or marketing imagery. Focus is purely on the functional canvas interface. Any tutorial/onboarding could use simple illustrations showing gestures (pinch, drag, double-tap).