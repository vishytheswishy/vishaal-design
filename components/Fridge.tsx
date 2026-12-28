"use client";

import { type MouseEvent, useEffect, useRef, useState } from "react";
import { CHAPTERS, type ChapterId, ELSEWHERE } from "@/content/site";
import type { FridgeScene } from "@/scene/fridge";
import { Icon } from "./Icon";

/** The canvas and its controls. The words live in the page's HTML; this draws over them. */
export function Fridge() {
  const canvas = useRef<HTMLCanvasElement>(null);
  const track = useRef<HTMLDivElement>(null);
  const nav = useRef<HTMLElement>(null);
  const scene = useRef<FridgeScene>(null);
  const [chapter, setChapter] = useState<ChapterId>();
  const [focused, setFocused] = useState("");

  useEffect(() => {
    const root = document.documentElement;
    if (!root.classList.contains("fridge")) return;
    const abort = new AbortController();
    const { signal } = abort;
    const showPlainPage = () => {
      abort.abort();
      setChapter(undefined);
      setFocused("");
      root.classList.remove("fridge", "ready");
    };

    canvas.current!.addEventListener("webglcontextlost", showPlainPage, { signal });
    import("@/scene/fridge")
      .then(({ openFridge }) =>
        openFridge({ canvas: canvas.current!, track: track.current!, signal, onChapter: setChapter }),
      )
      .then((opened) => {
        if (signal.aborted) return;
        if (!root.classList.contains("fridge")) return showPlainPage(); // took too long, the plain page is up
        scene.current = opened;
        root.classList.add("ready");
        const linked = CHAPTERS.find(({ id }) => "#" + id === location.hash);
        if (linked) opened.go(linked.id, "instant");
      })
      .catch((error: unknown) => {
        if (signal.aborted) return;
        console.error("The fridge didn't open, showing the plain page.", error);
        showPlainPage();
      });

    // The page's links are visually hidden, so when one takes focus, show its name and move to its part of the fridge.
    document.addEventListener(
      "focusin",
      ({ target }) => {
        const link = target instanceof HTMLElement ? target.closest<HTMLElement>("main :is(a, summary)") : null;
        setFocused(link?.getAttribute("aria-label") ?? link?.textContent ?? "");
        const id = link?.closest("section")?.id as ChapterId | undefined;
        if (id && id !== scene.current?.chapter()) scene.current?.go(id);
        scene.current?.showJob(link?.dataset.job);
      },
      { signal },
    );
    document.addEventListener(
      "focusout",
      () => {
        setFocused("");
        scene.current?.showJob();
      },
      { signal },
    );
    return () => {
      abort.abort();
      scene.current = null;
      root.classList.remove("ready");
    };
  }, []);

  useEffect(() => {
    const link = nav.current?.querySelector<HTMLElement>("[aria-current]");
    if (link) nav.current!.scrollTo({ left: link.offsetLeft - 40 });
  }, [chapter]);

  const jump = (event: MouseEvent, id: ChapterId) => {
    if (!scene.current || event.metaKey || event.ctrlKey || event.shiftKey) return;
    event.preventDefault();
    history.replaceState(null, "", "#" + id);
    document.getElementById(id)?.focus({ preventScroll: true }); // the next Tab lands on this section's links
    scene.current.go(id);
  };

  return (
    <>
      <canvas ref={canvas} aria-hidden="true" />
      <p className="loading" aria-hidden="true">
        opening the fridge
      </p>
      <nav ref={nav} aria-label="site">
        {CHAPTERS.map(
          ({ id, nav }) =>
            nav && (
              <a
                key={id}
                href={"#" + id}
                aria-current={id === chapter ? "true" : undefined}
                onClick={(event) => jump(event, id)}
              >
                {nav}
              </a>
            ),
        )}
        <span className="icons">
          {ELSEWHERE.map(({ label, href, icon }) => (
            <a key={icon} href={href} target="_blank" rel="noopener" aria-label={label} title={label}>
              <Icon name={icon} />
            </a>
          ))}
        </span>
      </nav>
      <p className="tape" aria-hidden="true">
        {focused}
      </p>
      <div ref={track} className="track" />
    </>
  );
}
