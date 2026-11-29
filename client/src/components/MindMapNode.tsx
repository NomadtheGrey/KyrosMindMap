import { useRef, useEffect, useState, useCallback } from "react";
import { Group, Rect, Text, Ellipse, Line } from "react-konva";
import type Konva from "konva";
import type { MindMapNode as NodeType, NodeShape } from "@shared/schema";
import { useMindMapStore } from "@/store/mindMapStore";

function darkenColor(color: string, percent: number): string {
  if (!color.startsWith("#") || color.length < 7) {
    return color;
  }
  const num = parseInt(color.replace("#", ""), 16);
  const amt = Math.round(2.55 * percent);
  const R = Math.max(0, (num >> 16) - amt);
  const G = Math.max(0, ((num >> 8) & 0x00ff) - amt);
  const B = Math.max(0, (num & 0x0000ff) - amt);
  return `#${((1 << 24) + (R << 16) + (G << 8) + B).toString(16).slice(1)}`;
}

interface MindMapNodeProps {
  node: NodeType;
  isSelected: boolean;
  onDragEnd: (id: string, x: number, y: number) => void;
}

export function MindMapNode({ node, isSelected, onDragEnd }: MindMapNodeProps) {
  const textRef = useRef<Konva.Text>(null);
  const [isEditing, setIsEditing] = useState(false);
  const [textWidth, setTextWidth] = useState(node.width - 24);
  const { selectNode, updateNode, startConnecting, finishConnecting, isConnecting } = useMindMapStore();
  
  useEffect(() => {
    if (textRef.current) {
      const measuredWidth = textRef.current.textWidth;
      const newWidth = Math.max(120, Math.min(300, measuredWidth + 40));
      if (Math.abs(newWidth - node.width) > 10) {
        updateNode(node.id, { width: newWidth }, true);
      }
      setTextWidth(newWidth - 24);
    }
  }, [node.text, node.id, node.width, updateNode]);
  
  const handleClick = useCallback(() => {
    if (isConnecting) {
      finishConnecting(node.id);
    } else {
      selectNode(node.id);
    }
  }, [isConnecting, finishConnecting, selectNode, node.id]);
  
  const handleDblClick = useCallback(() => {
    setIsEditing(true);
    
    const textarea = document.createElement("textarea");
    const stage = document.querySelector(".konva-stage-container");
    if (!stage) return;
    
    const stageRect = stage.getBoundingClientRect();
    const { stagePosition, stageScale } = useMindMapStore.getState();
    
    const nodeX = node.x * stageScale + stagePosition.x + stageRect.left;
    const nodeY = node.y * stageScale + stagePosition.y + stageRect.top;
    
    textarea.value = node.text;
    textarea.style.position = "fixed";
    textarea.style.left = `${nodeX + 12 * stageScale}px`;
    textarea.style.top = `${nodeY + 12 * stageScale}px`;
    textarea.style.width = `${(node.width - 24) * stageScale}px`;
    textarea.style.minHeight = `${(node.height - 24) * stageScale}px`;
    textarea.style.fontSize = `${14 * stageScale}px`;
    textarea.style.fontFamily = "Inter, sans-serif";
    textarea.style.border = "2px solid #3B82F6";
    textarea.style.borderRadius = "4px";
    textarea.style.padding = "4px 8px";
    textarea.style.outline = "none";
    textarea.style.resize = "none";
    textarea.style.background = "white";
    textarea.style.color = "#1f2937";
    textarea.style.zIndex = "9999";
    textarea.style.lineHeight = "1.4";
    
    document.body.appendChild(textarea);
    textarea.focus();
    textarea.select();
    
    const removeTextarea = () => {
      if (textarea.parentNode) {
        textarea.removeEventListener("blur", handleBlur);
        textarea.removeEventListener("keydown", handleKeyDown);
        textarea.remove();
      }
      setIsEditing(false);
    };
    
    const handleBlur = () => {
      updateNode(node.id, { text: textarea.value || "New Idea" });
      removeTextarea();
    };
    
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        removeTextarea();
      } else if (e.key === "Enter" && !e.shiftKey) {
        e.preventDefault();
        handleBlur();
      }
    };
    
    textarea.addEventListener("blur", handleBlur);
    textarea.addEventListener("keydown", handleKeyDown);
  }, [node, updateNode]);
  
  const handleConnectionStart = useCallback((e: Konva.KonvaEventObject<MouseEvent | TouchEvent>) => {
    e.cancelBubble = true;
    startConnecting(node.id);
  }, [node.id, startConnecting]);
  
  const shadowColor = isSelected ? node.color : "rgba(0,0,0,0.15)";
  const shadowBlur = isSelected ? 12 : 6;
  const shadowOffset = isSelected ? { x: 0, y: 2 } : { x: 0, y: 2 };
  
  const shape: NodeShape = node.shape || "rounded";
  const borderStyle = node.borderStyle || "solid";
  const borderColor = node.borderColor || darkenColor(node.color, 20);
  const fontWeight = node.fontWeight || "normal";
  const fontStyle = node.fontStyle || "normal";
  
  const strokeWidth = borderStyle === "none" && !isSelected ? 0 : (isSelected ? 2 : 1);
  const strokeDash = borderStyle === "dashed" ? [6, 4] : (isSelected ? [4, 4] : undefined);
  const stroke = isSelected ? "#1f2937" : (borderStyle === "none" ? "transparent" : borderColor);
  
  const renderShape = () => {
    const commonProps = {
      shadowColor,
      shadowBlur,
      shadowOffset,
      shadowOpacity: isSelected ? 0.4 : 0.2,
      stroke,
      strokeWidth,
      dash: strokeDash,
    };
    
    switch (shape) {
      case "ellipse":
        return (
          <Ellipse
            x={node.width / 2}
            y={node.height / 2}
            radiusX={node.width / 2 - 2}
            radiusY={node.height / 2 - 2}
            fill={node.color}
            {...commonProps}
          />
        );
      case "diamond":
        const w = node.width;
        const h = node.height;
        const diamondPoints = [
          w / 2, 2,
          w - 2, h / 2,
          w / 2, h - 2,
          2, h / 2,
        ];
        return (
          <Line
            points={diamondPoints}
            closed={true}
            fill={node.color}
            {...commonProps}
          />
        );
      case "rectangle":
        return (
          <Rect
            width={node.width}
            height={node.height}
            fill={node.color}
            cornerRadius={4}
            {...commonProps}
          />
        );
      case "rounded":
      default:
        return (
          <Rect
            width={node.width}
            height={node.height}
            fill={node.color}
            cornerRadius={12}
            {...commonProps}
          />
        );
    }
  };
  
  const fontStyleString = [
    fontStyle === "italic" ? "italic" : "",
    fontWeight === "bold" ? "bold" : "normal",
  ].filter(Boolean).join(" ") || "normal";
  
  return (
    <Group
      x={node.x}
      y={node.y}
      draggable
      onClick={handleClick}
      onTap={handleClick}
      onDblClick={handleDblClick}
      onDblTap={handleDblClick}
      onDragEnd={(e) => {
        onDragEnd(node.id, e.target.x(), e.target.y());
      }}
    >
      {renderShape()}
      
      <Text
        ref={textRef}
        x={12}
        y={(node.height - 20) / 2}
        width={textWidth}
        text={isEditing ? "" : node.text}
        fontSize={14}
        fontFamily="Inter, sans-serif"
        fontStyle={fontStyleString}
        fill="white"
        align="center"
        verticalAlign="middle"
        wrap="word"
        ellipsis
      />
      
      <Group
        x={node.width - 8}
        y={node.height / 2 - 8}
        onClick={handleConnectionStart}
        onTap={handleConnectionStart}
      >
        <Rect
          width={16}
          height={16}
          fill="white"
          cornerRadius={8}
          shadowColor="rgba(0,0,0,0.2)"
          shadowBlur={4}
          shadowOffset={{ x: 0, y: 1 }}
        />
        <Rect
          x={4}
          y={4}
          width={8}
          height={8}
          fill={node.color}
          cornerRadius={4}
        />
      </Group>
    </Group>
  );
}
