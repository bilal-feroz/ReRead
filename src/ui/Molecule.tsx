"use client";

/**
 * The one canvas of the whole visit. Pages describe the scene they want with
 * `useScene` and lay labels over it with `OnStage`; the molecule itself stays,
 * and travels from one scene to the next.
 */

import {
  createContext,
  useContext,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
  type PointerEvent,
  type ReactNode,
} from "react";
import { createPortal } from "react-dom";

import type { HelixStage, StagePair, StageView } from "@/scene/stage";

import styles from "./molecule.module.css";

type Listener = (stage: HelixStage) => void;
type Point = { x: number; y: number };

export interface Scene {
  /** Which page the scene belongs to; decides where the stage sits. */
  mode: "home" | "reading";
  pairs: readonly StagePair[];
  /** When this changes, the old helix is replaced and the new one threads in. */
  arrival: string;
  focus: number;
  view: Partial<StageView>;
  atoms?: boolean;
  /** How far the sequence can be slid by hand. */
  limits: readonly [number, number];
  asleep?: boolean;
  label: string;
  /** Told which letter is under the pointer, and where on the canvas that is. */
  onPoint?: (id: string | null, at: Point) => void;
}

interface StageAccess {
  stage: HelixStage | null;
  slot: HTMLElement | null;
  listen: (listener: Listener) => () => void;
  show: (scene: Scene) => void;
}

const StageContext = createContext<StageAccess>({
  stage: null,
  slot: null,
  listen: () => () => undefined,
  show: () => undefined,
});

/** Puts a scene on the stage. Memoise it: a new object is a new scene. */
export function useScene(scene: Scene): void {
  const { show } = useContext(StageContext);
  useLayoutEffect(() => show(scene), [show, scene]);
}

/** Lays its children over the molecule once there is one. */
export function OnStage({ children }: { children: ReactNode }) {
  const { stage, slot } = useContext(StageContext);
  return stage && slot ? createPortal(children, slot) : null;
}

/** Calls back after every drawn frame, so that labels can follow the molecule. */
export function useStageFrame(listener: Listener): void {
  const { stage, listen } = useContext(StageContext);
  const latest = useRef(listener);
  useLayoutEffect(() => {
    latest.current = listener;
    if (stage) listener(stage);
  });
  useEffect(() => listen((now) => latest.current(now)), [listen]);
}

const EMPTY: Scene = { mode: "home", pairs: [], arrival: "", focus: 0, view: {}, limits: [0, 0], label: "" };

export function StageHost({ children }: { children: ReactNode }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const listeners = useRef(new Set<Listener>());
  const [stage, setStage] = useState<HelixStage | null>(null);
  const [slot, setSlot] = useState<HTMLElement | null>(null);
  const [state, setState] = useState<"loading" | "ready" | "unavailable">("loading");
  const [scene, show] = useState<Scene>(EMPTY);
  const { mode, pairs, arrival, focus, view, atoms = false, limits, asleep = false, label, onPoint } = scene;
  const arrived = useRef<string | null>(null);

  useEffect(() => {
    const element = canvas.current!;
    let made: HelixStage | null = null;
    let current = true;
    const still = window.matchMedia("(prefers-reduced-motion: reduce)");
    const follow = () => made?.setReducedMotion(still.matches);
    const measure = new ResizeObserver(() => made?.resize(element.clientWidth, element.clientHeight, window.devicePixelRatio));
    const hide = () => made?.sleep(document.hidden);
    void (async () => {
      try {
        const { HelixStage } = await import("@/scene/stage");
        if (!current) return;
        made = new HelixStage(element, { reducedMotion: still.matches });
        made.onFrame = () => listeners.current.forEach((listener) => listener(made!));
        made.onLost = () => setState("unavailable");
        made.resize(element.clientWidth, element.clientHeight, window.devicePixelRatio);
        await made.load();
        if (!current) return;
        setStage(made);
        setState("ready");
      } catch {
        if (current) setState("unavailable");
      }
    })();
    measure.observe(element);
    still.addEventListener("change", follow);
    document.addEventListener("visibilitychange", hide);
    return () => {
      current = false;
      measure.disconnect();
      still.removeEventListener("change", follow);
      document.removeEventListener("visibilitychange", hide);
      made?.dispose();
      setStage(null);
      arrived.current = null;
    };
  }, []);

  // A new view for a new stretch is set before the letters, so both travel together.
  useEffect(() => {
    if (!stage) return;
    const first = arrived.current === null;
    stage.setView(view, { jump: first });
  }, [stage, view]);

  useEffect(() => {
    if (!stage) return;
    if (pairs.length === 0) {
      // Nothing to show yet: the last helix stays, but what it said does not.
      stage.unglaze();
    } else if (arrived.current !== arrival) {
      arrived.current = arrival;
      stage.setPairs(pairs, { arrive: focus });
    } else {
      stage.setPairs(pairs);
    }
  }, [stage, pairs, arrival, focus]);

  useEffect(() => stage?.setView({ focus }), [stage, focus]);

  useEffect(() => stage?.setAtoms(atoms), [stage, atoms]);
  useEffect(() => stage?.sleep(asleep || document.hidden), [stage, asleep]);

  const access = useMemo<StageAccess>(
    () => ({
      stage,
      slot,
      show,
      listen: (listener) => {
        listeners.current.add(listener);
        return () => listeners.current.delete(listener);
      },
    }),
    [stage, slot],
  );

  /* -- Turning and sliding by hand ------------------------------------------ */

  const grip = useRef<{ x: number; y: number; moved: boolean } | null>(null);
  const [held, setHeld] = useState(false);

  const place = (event: PointerEvent) => {
    const box = canvas.current!.getBoundingClientRect();
    return { x: event.clientX - box.left, y: event.clientY - box.top };
  };
  const under = (at: { x: number; y: number }) => {
    if (!stage) return null;
    const picked = stage.pick(at.x, at.y);
    if (picked || mode === "home") return picked;
    // Pointing at the row of letters counts as pointing at the pair above.
    const row = slot?.querySelector<HTMLElement>("[data-row]")?.offsetTop ?? Infinity;
    return at.y > row && at.y < row + 120 ? stage.nearest(at.x) : null;
  };
  const down = (event: PointerEvent<HTMLCanvasElement>) => {
    if (event.button !== 0) return;
    grip.current = { ...place(event), moved: false };
    event.currentTarget.setPointerCapture(event.pointerId);
    setHeld(true);
  };
  const move = (event: PointerEvent<HTMLCanvasElement>) => {
    const at = place(event);
    const from = grip.current;
    if (!stage) return;
    if (!from) {
      if (event.pointerType === "mouse") onPoint?.(under(at), at);
      return;
    }
    const [dx, dy] = [at.x - from.x, at.y - from.y];
    if (!from.moved && Math.hypot(dx, dy) < 4) return;
    if (!from.moved) onPoint?.(null, at);
    const here = stage.project(stage.getView().focus);
    const next = stage.project(stage.getView().focus + 1);
    const perPair = Math.hypot(next.x - here.x, next.y - here.y) || 30;
    stage.drag({ focus: -dx / perPair, spin: event.pointerType === "touch" ? 0 : dy * 0.35 }, { focus: [limits[0], limits[1]] });
    grip.current = { ...at, moved: true };
  };
  const up = (event: PointerEvent<HTMLCanvasElement>) => {
    const from = grip.current;
    grip.current = null;
    setHeld(false);
    if (from && !from.moved && stage) {
      const at = place(event);
      onPoint?.(under(at), at);
    }
  };
  const press = (event: KeyboardEvent) => {
    if (!stage) return;
    const now = stage.getView();
    const step = event.shiftKey ? 10 : 1;
    const slide = (by: number) => stage.setView({ focus: Math.min(limits[1], Math.max(limits[0], now.focus + by)) });
    if (event.key === "ArrowRight") slide(step);
    else if (event.key === "ArrowLeft") slide(-step);
    else if (event.key === "ArrowUp") stage.setView({ spin: now.spin - 12 });
    else if (event.key === "ArrowDown") stage.setView({ spin: now.spin + 12 });
    else if (event.key === "Home") stage.setView({ focus });
    else return;
    event.preventDefault();
  };

  return (
    <StageContext value={access}>
      <main className={styles.page} data-mode={mode}>
        <div className={styles.stage} data-mode={mode} data-state={state}>
          <canvas
            ref={canvas}
            className={styles.canvas}
            data-held={held || undefined}
            tabIndex={pairs.length > 0 ? 0 : -1}
            aria-hidden={pairs.length === 0 || undefined}
            role="img"
            aria-label={`${label} Use the left and right arrow keys to move along the letters, up and down to turn the helix, Home to come back.`}
            onPointerDown={down}
            onPointerMove={move}
            onPointerUp={up}
            onPointerCancel={() => {
              grip.current = null;
              setHeld(false);
            }}
            onPointerLeave={() => !grip.current && onPoint?.(null, { x: 0, y: 0 })}
            onKeyDown={press}
          />
          {state === "unavailable" && (
            <p className={styles.unavailable}>
              The 3D model needs WebGL, which is switched off or missing in this browser. Everything else works without
              it.
            </p>
          )}
          <div ref={setSlot} className={styles.slot} />
        </div>
        {children}
      </main>
    </StageContext>
  );
}
