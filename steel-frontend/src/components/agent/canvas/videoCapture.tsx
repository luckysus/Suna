import { flushSync } from "react-dom";
import { createRoot } from "react-dom/client";
import type { ReactNode } from "react";
import { getViewportForBounds, type Viewport } from "@xyflow/react";
import { GitBranch } from "lucide-react";
import CanvasGraph, { type PlacedScene } from "./CanvasGraph";
import { FRAME_PADDING, NODE_HEIGHT, NODE_WIDTH } from "./scene";
import type { CanvasStore } from "./store";

const WIDTH = 1920, HEIGHT = 1080, HEADER_HEIGHT = 60, STAGE_HEIGHT = HEIGHT - HEADER_HEIGHT;
const PADDING_X = 48, PADDING_Y = 40;

/** The stage fills the whole frame when the status bar is hidden. */
export function videoStageHeight(showHeader: boolean) {
  return showHeader ? STAGE_HEIGHT : HEIGHT;
}

type DrawableCanvas = HTMLCanvasElement & { requestPaint?: () => void };
type DrawableContext = CanvasRenderingContext2D & {
  drawElementImage?: (element: HTMLElement, x: number, y: number, width: number, height: number,
    options: { preserveElementGeometry: boolean }) => void;
};

function contentBounds({ box }: PlacedScene) {
  const inset = FRAME_PADDING * 2;
  return { x: FRAME_PADDING, y: FRAME_PADDING, width: Math.max(1, box.width - inset), height: Math.max(1, box.height - inset) };
}

function fitBounds(bounds: ReturnType<typeof contentBounds>, maxZoom: number, stageHeight = STAGE_HEIGHT) {
  return getViewportForBounds(bounds, WIDTH, stageHeight, 0, maxZoom, { x: `${PADDING_X}px`, y: `${PADDING_Y}px` });
}

export function fitVideoViewport(placed: PlacedScene, stageHeight = STAGE_HEIGHT) {
  return fitBounds(contentBounds(placed), 2, stageHeight);
}

export function videoTransitionViews(before: PlacedScene, after: PlacedScene, view: Viewport, stageHeight = STAGE_HEIGHT) {
  const origin = { x: FRAME_PADDING, y: FRAME_PADDING };
  const oldInput = before.box.positions[before.scene.inputId] ?? origin;
  const newInput = after.box.positions[after.scene.inputId] ?? origin;
  const dx = newInput.x - oldInput.x, dy = newInput.y - oldInput.y;
  const oldBox = contentBounds(before), newBox = contentBounds(after);
  // Align on the input card and fit both layouts so the switch cannot crop either one.
  const left = Math.min(newBox.x, oldBox.x + dx), top = Math.min(newBox.y, oldBox.y + dy);
  const right = Math.max(newBox.x + newBox.width, oldBox.x + dx + oldBox.width);
  const bottom = Math.max(newBox.y + newBox.height, oldBox.y + dy + oldBox.height);
  const { zoom } = fitBounds({ x: left, y: top, width: right - left, height: bottom - top }, view.zoom, stageHeight);
  const preferredX = view.x + (oldInput.x + NODE_WIDTH / 2) * view.zoom - (newInput.x + NODE_WIDTH / 2) * zoom;
  const preferredY = view.y + (oldInput.y + NODE_HEIGHT / 2) * view.zoom - (newInput.y + NODE_HEIGHT / 2) * zoom;
  const x = Math.max(PADDING_X - left * zoom, Math.min(preferredX, WIDTH - PADDING_X - right * zoom));
  const y = Math.max(PADDING_Y - top * zoom, Math.min(preferredY, stageHeight - PADDING_Y - bottom * zoom));
  return { exit: { x: x + dx * zoom, y: y + dy * zoom, zoom }, entry: { x, y, zoom } };
}

export function easeVideoViewport(from: Viewport, to: Viewport, progress: number) {
  if (progress <= 0 || (from.x === to.x && from.y === to.y && from.zoom === to.zoom)) return from;
  if (progress >= 1) return to;
  const weight = progress < .5 ? 4 * progress ** 3 : 1 - (-2 * progress + 2) ** 3 / 2;
  return { x: from.x + (to.x - from.x) * weight, y: from.y + (to.y - from.y) * weight, zoom: from.zoom + (to.zoom - from.zoom) * weight };
}

export function mountVideoCapture(width: number, height: number, signal: AbortSignal, className: string) {
  const canvas: DrawableCanvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d", { alpha: false }) as DrawableContext | null;
  const request = canvas.requestPaint?.bind(canvas), draw = ctx?.drawElementImage?.bind(ctx);
  if (!ctx || !request || !draw) throw new Error("原画布视频导出需要支持 HTML-in-Canvas 的浏览器，例如 Chrome 157 或更新版本。");
  const readPixels = () => ctx.getImageData(0, 0, width, height).data;
  const requestPaint: () => void = request;
  const drawElementImage: NonNullable<DrawableContext["drawElementImage"]> = draw;

  const stage = document.createElement("div");
  stage.className = className;
  stage.setAttribute("drawable", "");
  stage.style.width = canvas.style.width = `${WIDTH}px`;
  stage.style.height = canvas.style.height = `${HEIGHT}px`;
  canvas.setAttribute("content", "drawable");
  canvas.setAttribute("aria-hidden", "true");
  canvas.inert = true;
  // Keep the drawable surface in the viewport, underneath the app when the workspace closes.
  Object.assign(canvas.style, {
    position: "fixed", left: "0", top: "0", zIndex: "-1", pointerEvents: "none", transformOrigin: "top left",
  });
  const resize = () => {
    canvas.style.transform = `scale(${Math.min(1, window.innerWidth / WIDTH, window.innerHeight / HEIGHT)})`;
  };
  resize();
  window.addEventListener("resize", resize);
  canvas.append(stage);
  document.body.append(canvas);
  const root = createRoot(stage);
  const render = (content: ReactNode) => flushSync(() => root.render(content));

  function seekAnimations(videoTime: number) {
    const svgAnimations = new Set<SVGSVGElement>();
    for (const particle of stage.querySelectorAll<SVGElement>(".canvas-flow-particles")) {
      if (particle.ownerSVGElement && getComputedStyle(particle).display !== "none") svgAnimations.add(particle.ownerSVGElement);
    }
    const cssAnimations = stage.getAnimations({ subtree: true });
    for (const svg of svgAnimations) {
      if (!svg.animationsPaused()) svg.pauseAnimations();
      svg.setCurrentTime(videoTime);
    }
    for (const animation of cssAnimations) {
      if (animation.playState !== "paused") animation.pause();
      animation.currentTime = videoTime * 1000;
    }
    return Boolean(svgAnimations.size || cssAnimations.length);
  }

  async function paint(videoTime: number, changed: boolean, ready: () => boolean, resample = false) {
    signal.throwIfAborted();
    if (changed) await document.fonts.ready;
    if (!seekAnimations(videoTime) && !changed) return false;
    signal.throwIfAborted();
    await new Promise<void>((resolve, reject) => {
      let timer: number | undefined;
      let layoutNeedsSampling = resample;
      const finish = (error?: unknown) => {
        clearTimeout(timer);
        canvas.removeEventListener("paint", onPaint);
        document.removeEventListener("visibilitychange", schedulePaint);
        signal.removeEventListener("abort", onAbort);
        if (error) reject(error); else resolve();
      };
      const onAbort = () => finish(signal.reason);
      const onPaint = () => {
        try {
          if (!ready()) { requestPaint(); return; }
          // React Flow may mount the new edges only after the first animation sample.
          if (layoutNeedsSampling) {
            layoutNeedsSampling = false;
            if (seekAnimations(videoTime)) { requestPaint(); return; }
          }
          drawElementImage(stage, 0, 0, width, height, { preserveElementGeometry: true });
          finish();
        } catch (error) { finish(error); }
      };
      const schedulePaint = () => {
        clearTimeout(timer);
        if (!document.hidden) timer = window.setTimeout(() => finish(new Error("画布绘制超时，请重试。")), 15_000);
        requestPaint();
      };
      canvas.addEventListener("paint", onPaint);
      document.addEventListener("visibilitychange", schedulePaint);
      signal.addEventListener("abort", onAbort, { once: true });
      schedulePaint();
    });
    return true;
  }

  return { canvas, stage, render, paint, readPixels, close() {
    window.removeEventListener("resize", resize);
    root.unmount();
    canvas.remove();
    canvas.width = canvas.height = 1;
  } };
}

export function mountCanvasCapture(width: number, height: number, signal: AbortSignal, showHeader = true) {
  const capture = mountVideoCapture(width, height, signal, "canvas-video-recording");
  let paintedLayout: PlacedScene | undefined;
  function render(store: CanvasStore, placed: PlacedScene, viewport: Viewport, now: number, elapsed: number,
    minuteDigits: number, showDataFlow: boolean) {
    const { document } = store.getState();
    const workers = document.order.filter(id => document.tasks[id].parentId);
    const complete = workers.filter(id => document.tasks[id].status === "completed").length;
    const minutes = String(Math.floor(elapsed / 60)).padStart(minuteDigits, "0");
    const seconds = String(elapsed % 60).padStart(2, "0");
    capture.render(<>
      {showHeader && <header className="canvas-workspace-header">
        <div className="canvas-workspace-title"><GitBranch size={18} /><strong>多智能体画布</strong><span>{complete}/{workers.length} 任务完成</span></div>
        <time className="canvas-video-clock">原始运行时间
          <span style={{ width: `${minuteDigits}ch` }}>{minutes}</span>分<span style={{ width: "2ch" }}>{seconds}</span>秒
        </time>
      </header>}
      <div className="canvas-workspace-stage"><CanvasGraph store={store} playback={{ placed, now, showDataFlow, viewport }} /></div>
    </>);
  }

  function ready({ scene }: PlacedScene, viewport: Viewport) {
    const transform = capture.stage.querySelector<HTMLElement>(".react-flow__viewport")?.style.transform;
    if (!transform) return false;
    const matrix = new DOMMatrixReadOnly(transform);
    if (Math.abs(matrix.e - viewport.x) > .02 || Math.abs(matrix.f - viewport.y) > .02
      || Math.abs(matrix.a - viewport.zoom) > .00001) return false;
    const nodes = Array.from(capture.stage.querySelectorAll<HTMLElement>(".react-flow__node"));
    if (nodes.length !== scene.nodes.length || nodes.some(node => node.style.visibility === "hidden")) return false;
    const nodeIds = new Set(nodes.map(node => node.dataset.id));
    const edgeIds = new Set(Array.from(capture.stage.querySelectorAll<SVGPathElement>(".react-flow__edge-path"), edge => edge.id));
    return scene.nodes.every(node => nodeIds.has(node.id)) && scene.edges.every(edge => edgeIds.has(edge.id));
  }
  return { ...capture, render, async paint(placed: PlacedScene, viewport: Viewport, videoTime: number, changed: boolean) {
    const painted = await capture.paint(videoTime, changed, () => ready(placed, viewport), paintedLayout !== placed);
    if (painted) paintedLayout = placed;
    return painted;
  } };
}
