import { Line, Arrow } from "react-konva";
import type { MindMapNode, Connection as ConnectionType } from "@shared/schema";
import { useMindMapStore } from "@/store/mindMapStore";

interface ConnectionProps {
  connection: ConnectionType;
  nodes: MindMapNode[];
  isSelected: boolean;
}

export function Connection({ connection, nodes, isSelected }: ConnectionProps) {
  const { selectConnection } = useMindMapStore();
  const fromNode = nodes.find((n) => n.id === connection.fromNodeId);
  const toNode = nodes.find((n) => n.id === connection.toNodeId);
  
  if (!fromNode || !toNode) return null;
  
  const startX = fromNode.x + fromNode.width;
  const startY = fromNode.y + fromNode.height / 2;
  const endX = toNode.x;
  const endY = toNode.y + toNode.height / 2;
  
  const controlOffset = Math.min(100, Math.abs(endX - startX) * 0.4);
  const controlX1 = startX + controlOffset;
  const controlY1 = startY;
  const controlX2 = endX - controlOffset;
  const controlY2 = endY;
  
  const handleClick = (e: any) => {
    e.cancelBubble = true;
    selectConnection(connection.id);
  };
  
  return (
    <Arrow
      points={[startX, startY, controlX1, controlY1, controlX2, controlY2, endX, endY]}
      bezier
      stroke={isSelected ? "#3B82F6" : "#94a3b8"}
      strokeWidth={isSelected ? 3 : 2}
      fill={isSelected ? "#3B82F6" : "#94a3b8"}
      pointerLength={8}
      pointerWidth={8}
      lineCap="round"
      lineJoin="round"
      tension={0}
      hitStrokeWidth={15}
      onClick={handleClick}
      onTap={handleClick}
    />
  );
}

interface TempConnectionProps {
  fromNode: MindMapNode;
  mousePos: { x: number; y: number };
}

export function TempConnection({ fromNode, mousePos }: TempConnectionProps) {
  const startX = fromNode.x + fromNode.width;
  const startY = fromNode.y + fromNode.height / 2;
  
  const controlOffset = Math.min(80, Math.abs(mousePos.x - startX) * 0.3);
  
  return (
    <Line
      points={[
        startX, startY,
        startX + controlOffset, startY,
        mousePos.x - controlOffset, mousePos.y,
        mousePos.x, mousePos.y
      ]}
      bezier
      stroke="#3B82F6"
      strokeWidth={2}
      lineCap="round"
      dash={[8, 4]}
      opacity={0.7}
    />
  );
}
