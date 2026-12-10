"use client";

import { useEffect, useRef } from "react";

interface CircuitOrb3DProps {
  size?: number;
  accentColor?: string;
  className?: string;
}

/**
 * Interactive 3D wireframe dodeca-core + orbital RF rings rendered in real-time on Canvas.
 * Represents CCE (Computer & Communication Engineering) signal & neural architecture.
 */
export function CircuitOrb3D({
  size = 112,
  accentColor = "#38bdf8",
  className = "",
}: CircuitOrb3DProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const pointerTilt = useRef({ x: 0, y: 0 });

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const dpr = typeof window !== "undefined" ? Math.min(window.devicePixelRatio || 1, 2) : 1;
    canvas.width = size * dpr;
    canvas.height = size * dpr;
    ctx.scale(dpr, dpr);

    // Octahedron + cube hybrid vertices for crisp 3D hardware-core aesthetic
    const phi = (1 + Math.sqrt(5)) / 2;
    const rawVertices: [number, number, number][] = [
      [-1, phi, 0],
      [1, phi, 0],
      [-1, -phi, 0],
      [1, -phi, 0],
      [0, -1, phi],
      [0, 1, phi],
      [0, -1, -phi],
      [0, 1, -phi],
      [phi, 0, -1],
      [phi, 0, 1],
      [-phi, 0, -1],
      [-phi, 0, 1],
    ].map(([x, y, z]) => {
      const len = Math.hypot(x, y, z);
      return [x / len, y / len, z / len];
    });

    // Build icosahedron edges based on Euclidean distance threshold
    const edges: [number, number][] = [];
    for (let i = 0; i < rawVertices.length; i++) {
      for (let j = i + 1; j < rawVertices.length; j++) {
        const d = Math.hypot(
          rawVertices[i][0] - rawVertices[j][0],
          rawVertices[i][1] - rawVertices[j][1],
          rawVertices[i][2] - rawVertices[j][2]
        );
        if (d < 1.15) edges.push([i, j]);
      }
    }

    let animId = 0;
    let angleY = 0.4;
    let angleX = 0.35;

    const reducedMotion =
      typeof window !== "undefined" &&
      window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;

    function project(
      [x, y, z]: [number, number, number],
      ax: number,
      ay: number,
      radius: number
    ) {
      // Rotate Y
      const cosY = Math.cos(ay);
      const sinY = Math.sin(ay);
      const x1 = x * cosY - z * sinY;
      const z1 = x * sinY + z * cosY;

      // Rotate X
      const cosX = Math.cos(ax);
      const sinX = Math.sin(ax);
      const y2 = y * cosX - z1 * sinX;
      const z2 = y * sinX + z1 * cosX;

      const scale = 2.6 / (3.4 - z2);
      return {
        sx: size / 2 + x1 * radius * scale,
        sy: size / 2 + y2 * radius * scale,
        depth: z2,
      };
    }

    function drawFrame() {
      if (!ctx) return;
      ctx.clearRect(0, 0, size, size);

      const cx = size / 2;
      const cy = size / 2;
      const radius = size * 0.28;

      // Subtle studio backlight orb
      const grad = ctx.createRadialGradient(cx, cy, 4, cx, cy, size * 0.48);
      grad.addColorStop(0, "rgba(200, 30, 81, 0.38)");
      grad.addColorStop(0.55, "rgba(56, 189, 248, 0.14)");
      grad.addColorStop(1, "rgba(15, 23, 42, 0)");
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, size, size);

      // Outer tilted RF signal orbit ring
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(angleY * 0.35);
      ctx.scale(1, 0.42);
      ctx.beginPath();
      ctx.arc(0, 0, size * 0.42, 0, Math.PI * 2);
      ctx.strokeStyle = "rgba(245, 158, 11, 0.45)";
      ctx.lineWidth = 1.25;
      ctx.setLineDash([4, 4]);
      ctx.stroke();
      ctx.restore();

      const ax = angleX + pointerTilt.current.y * 0.6;
      const ay = angleY + pointerTilt.current.x * 0.8;
      const projected = rawVertices.map((v) => project(v, ax, ay, radius));

      // Draw wireframe edges sorted by depth
      for (const [i, j] of edges) {
        const p1 = projected[i];
        const p2 = projected[j];
        const avgDepth = (p1.depth + p2.depth) / 2;
        const alpha = Math.max(0.18, Math.min(0.95, 0.52 + avgDepth * 0.38));

        ctx.beginPath();
        ctx.moveTo(p1.sx, p1.sy);
        ctx.lineTo(p2.sx, p2.sy);
        ctx.strokeStyle = avgDepth > 0 ? accentColor : "rgba(244, 63, 94, 0.55)";
        ctx.globalAlpha = alpha;
        ctx.lineWidth = avgDepth > 0 ? 1.5 : 1.0;
        ctx.stroke();
      }

      // Glowing vertices
      for (const p of projected) {
        const nodeRadius = p.depth > 0 ? 2.4 : 1.6;
        ctx.beginPath();
        ctx.arc(p.sx, p.sy, nodeRadius, 0, Math.PI * 2);
        ctx.fillStyle = p.depth > 0 ? "#fbbf24" : "#fda4af";
        ctx.globalAlpha = p.depth > 0 ? 0.95 : 0.45;
        ctx.fill();
      }
      ctx.globalAlpha = 1;

      if (!reducedMotion) {
        angleY += 0.012;
        angleX += 0.005;
        animId = requestAnimationFrame(drawFrame);
      }
    }

    drawFrame();

    return () => {
      if (animId) cancelAnimationFrame(animId);
    };
  }, [size, accentColor]);

  return (
    <canvas
      ref={canvasRef}
      width={size}
      height={size}
      aria-hidden="true"
      onPointerMove={(e) => {
        const rect = e.currentTarget.getBoundingClientRect();
        pointerTilt.current = {
          x: ((e.clientX - rect.left) / rect.width - 0.5) * 2,
          y: ((e.clientY - rect.top) / rect.height - 0.5) * 2,
        };
      }}
      onPointerLeave={() => {
        pointerTilt.current = { x: 0, y: 0 };
      }}
      style={{ width: size, height: size }}
      className={`cursor-grab touch-none select-none active:cursor-grabbing ${className}`}
    />
  );
}
