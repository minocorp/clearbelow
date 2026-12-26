import * as THREE from "three";
import { BAYS } from "./steel";

export function canvasTexture(size: number, draw: (ctx: CanvasRenderingContext2D, size: number) => void) {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext("2d");
  if (ctx) draw(ctx, size);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 8;
  return texture;
}

/** Concrete slab with the bay grid, bay names and a north mark etched into it. */
export function drawSlab(ctx: CanvasRenderingContext2D, size: number) {
  const mono = getComputedStyle(document.documentElement).getPropertyValue("--font-plex-mono") || "monospace";
  const edge = size / 42;
  const bay = (size - edge * 2) / BAYS;
  ctx.fillStyle = "#5b636f";
  ctx.fillRect(0, 0, size, size);
  for (let i = 0; i < 9000; i++) {
    ctx.fillStyle = i % 2 ? "rgba(255,255,255,0.025)" : "rgba(0,0,0,0.05)";
    ctx.fillRect((i * 7919) % size, (i * 104729) % size, 3, 3);
  }
  ctx.strokeStyle = "#8b95a5";
  ctx.lineWidth = size / 700;
  for (let i = 0; i <= BAYS; i++) {
    const p = edge + bay * i;
    ctx.beginPath();
    ctx.moveTo(p, edge);
    ctx.lineTo(p, size - edge);
    ctx.moveTo(edge, p);
    ctx.lineTo(size - edge, p);
    ctx.stroke();
  }
  ctx.fillStyle = "#b6bfcc";
  ctx.font = `500 ${size / 20}px ${mono}`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  for (let col = 0; col < BAYS; col++) {
    for (let row = 0; row < BAYS; row++) {
      ctx.fillText(`${"ABCD"[col]}${row + 1}`, edge + bay * (col + 0.5), edge + bay * (BAYS - row - 0.5));
    }
  }
  const [nx, ny] = [size - edge * 2.6, edge * 5.4];
  ctx.beginPath();
  ctx.moveTo(nx, ny - edge * 3);
  ctx.lineTo(nx + edge * 0.8, ny - edge);
  ctx.lineTo(nx - edge * 0.8, ny - edge);
  ctx.fill();
  ctx.fillText("N", nx, ny);
}

export function drawGrating(ctx: CanvasRenderingContext2D, size: number) {
  ctx.fillStyle = "#1a212b";
  ctx.fillRect(0, 0, size, size);
  ctx.fillStyle = "#66738a";
  for (let i = 0; i < 4; i++) ctx.fillRect(0, (size * i) / 4, size, size / 28);
  ctx.fillRect(0, 0, size / 20, size);
}
