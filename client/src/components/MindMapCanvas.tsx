import { useRef, useCallback, useEffect, useState } from "react";
import { Stage, Layer } from "react-konva";
import type Konva from "konva";
import { useMindMapStore } from "@/store/mindMapStore";
import { MindMapNode } from "./MindMapNode";
import { Connection, TempConnection } from "./Connection";
import { useIsMobile } from "@/hooks/use-mobile";

export function MindMapCanvas() {
  const stageRef = useRef<Konva.Stage>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const [dimensions, setDimensions] = useState({ width: 0, height: 0 });
  const [mousePos, setMousePos] = useState({ x: 0, y: 0 });
  const lastCenter = useRef<{ x: number; y: number } | null>(null);
  const lastDist = useRef<number>(0);
  const isMobile = useIsMobile();
  
  const {
    nodes,
    connections,
    selectedNodeId,
    selectedConnectionId,
    stagePosition,
    stageScale,
    setStagePosition,
    setStageScale,
    selectNode,
    selectConnection,
    updateNode,
    isConnecting,
    connectingFromId,
    cancelConnecting,
    deleteNode,
    deleteConnection,
    undo,
    redo,
  } = useMindMapStore();
  
  useEffect(() => {
    const updateDimensions = () => {
      if (containerRef.current) {
        setDimensions({
          width: containerRef.current.offsetWidth,
          height: containerRef.current.offsetHeight,
        });
      }
    };
    
    updateDimensions();
    window.addEventListener("resize", updateDimensions);
    return () => window.removeEventListener("resize", updateDimensions);
  }, []);
  
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) {
        return;
      }
      
      if (e.key === "Delete" || e.key === "Backspace") {
        if (selectedNodeId) {
          e.preventDefault();
          deleteNode(selectedNodeId);
        } else if (selectedConnectionId) {
          e.preventDefault();
          deleteConnection(selectedConnectionId);
        }
      }
      
      if ((e.metaKey || e.ctrlKey) && e.key === "z") {
        e.preventDefault();
        if (e.shiftKey) {
          redo();
        } else {
          undo();
        }
      }
      
      if (e.key === "Escape") {
        cancelConnecting();
        selectNode(null);
        selectConnection(null);
      }
    };
    
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [selectedNodeId, selectedConnectionId, deleteNode, deleteConnection, undo, redo, cancelConnecting, selectNode, selectConnection]);
  
  const handleWheel = useCallback(
    (e: Konva.KonvaEventObject<WheelEvent>) => {
      e.evt.preventDefault();
      
      const stage = stageRef.current;
      if (!stage) return;
      
      const oldScale = stageScale;
      const pointer = stage.getPointerPosition();
      if (!pointer) return;
      
      const mousePointTo = {
        x: (pointer.x - stagePosition.x) / oldScale,
        y: (pointer.y - stagePosition.y) / oldScale,
      };
      
      const scaleBy = 1.1;
      const direction = e.evt.deltaY > 0 ? -1 : 1;
      const newScale = direction > 0 ? oldScale * scaleBy : oldScale / scaleBy;
      
      setStageScale(newScale);
      
      const newPos = {
        x: pointer.x - mousePointTo.x * newScale,
        y: pointer.y - mousePointTo.y * newScale,
      };
      
      setStagePosition(newPos);
    },
    [stageScale, stagePosition, setStageScale, setStagePosition]
  );
  
  const handleDragEnd = useCallback(
    (id: string, x: number, y: number) => {
      updateNode(id, { x, y }, false);
    },
    [updateNode]
  );
  
  const handleStageClick = useCallback(
    (e: Konva.KonvaEventObject<MouseEvent | TouchEvent>) => {
      if (e.target === stageRef.current) {
        selectNode(null);
        selectConnection(null);
        cancelConnecting();
      }
    },
    [selectNode, selectConnection, cancelConnecting]
  );
  
  const handleMouseMove = useCallback(
    (e: Konva.KonvaEventObject<MouseEvent>) => {
      if (isConnecting) {
        const stage = stageRef.current;
        if (!stage) return;
        
        const pointer = stage.getPointerPosition();
        if (!pointer) return;
        
        setMousePos({
          x: (pointer.x - stagePosition.x) / stageScale,
          y: (pointer.y - stagePosition.y) / stageScale,
        });
      }
    },
    [isConnecting, stagePosition, stageScale]
  );
  
  const getDistance = (p1: { x: number; y: number }, p2: { x: number; y: number }) => {
    return Math.sqrt(Math.pow(p2.x - p1.x, 2) + Math.pow(p2.y - p1.y, 2));
  };
  
  const getCenter = (p1: { x: number; y: number }, p2: { x: number; y: number }) => {
    return {
      x: (p1.x + p2.x) / 2,
      y: (p1.y + p2.y) / 2,
    };
  };
  
  const handleTouchMove = useCallback(
    (e: Konva.KonvaEventObject<TouchEvent>) => {
      e.evt.preventDefault();
      
      const stage = stageRef.current;
      if (!stage) return;
      
      const touches = e.evt.touches;
      
      if (touches.length === 2) {
        const touch1 = { x: touches[0].clientX, y: touches[0].clientY };
        const touch2 = { x: touches[1].clientX, y: touches[1].clientY };
        
        const newCenter = getCenter(touch1, touch2);
        const newDist = getDistance(touch1, touch2);
        
        if (!lastCenter.current || !lastDist.current) {
          lastCenter.current = newCenter;
          lastDist.current = newDist;
          return;
        }
        
        const pointTo = {
          x: (newCenter.x - stagePosition.x) / stageScale,
          y: (newCenter.y - stagePosition.y) / stageScale,
        };
        
        const newScale = stageScale * (newDist / lastDist.current);
        setStageScale(newScale);
        
        const dx = newCenter.x - lastCenter.current.x;
        const dy = newCenter.y - lastCenter.current.y;
        
        const newPos = {
          x: newCenter.x - pointTo.x * newScale + dx,
          y: newCenter.y - pointTo.y * newScale + dy,
        };
        
        setStagePosition(newPos);
        
        lastCenter.current = newCenter;
        lastDist.current = newDist;
      }
    },
    [stageScale, stagePosition, setStageScale, setStagePosition]
  );
  
  const handleTouchEnd = useCallback(() => {
    lastCenter.current = null;
    lastDist.current = 0;
  }, []);
  
  const connectingFromNode = connectingFromId
    ? nodes.find((n) => n.id === connectingFromId)
    : null;
  
  return (
    <div
      ref={containerRef}
      className="konva-stage-container w-full h-full bg-background touch-none"
      style={{
        background: `
          radial-gradient(circle at 1px 1px, hsl(var(--border)) 1px, transparent 0)
        `,
        backgroundSize: `${40 * stageScale}px ${40 * stageScale}px`,
        backgroundPosition: `${stagePosition.x}px ${stagePosition.y}px`,
      }}
    >
      {dimensions.width > 0 && dimensions.height > 0 && (
        <Stage
          ref={stageRef}
          width={dimensions.width}
          height={dimensions.height}
          x={stagePosition.x}
          y={stagePosition.y}
          scaleX={stageScale}
          scaleY={stageScale}
          draggable={!isConnecting}
          onDragEnd={(e) => {
            if (e.target === stageRef.current) {
              setStagePosition({ x: e.target.x(), y: e.target.y() });
            }
          }}
          onWheel={handleWheel}
          onClick={handleStageClick}
          onTap={handleStageClick}
          onMouseMove={handleMouseMove}
          onTouchMove={handleTouchMove}
          onTouchEnd={handleTouchEnd}
        >
          <Layer>
            {connections.map((connection) => (
              <Connection
                key={connection.id}
                connection={connection}
                nodes={nodes}
                isSelected={connection.id === selectedConnectionId}
              />
            ))}
            
            {isConnecting && connectingFromNode && (
              <TempConnection fromNode={connectingFromNode} mousePos={mousePos} />
            )}
            
            {nodes.map((node) => (
              <MindMapNode
                key={node.id}
                node={node}
                isSelected={node.id === selectedNodeId}
                onDragEnd={handleDragEnd}
              />
            ))}
          </Layer>
        </Stage>
      )}
    </div>
  );
}
