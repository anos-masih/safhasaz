import { invoke } from "@tauri-apps/api/core";
import { useEffect, useState } from "react";
import { THEMES, applyTheme, getTheme, type ThemeId } from "../lib/theme";
import { open as openDialog } from "@tauri-apps/plugin-dialog";
import { useWorkspace } from "../lib/workspace";
import { isTauri } from "../lib/tauri";
import { Sparkles, Undo, Redo } from "./ui/icons";
import { useDoc, useSelectedFrame } from "../lib/store";
import { IconTip } from "./ui/tooltip";
import { useUi } from "../lib/ui";
import { Button } from "./ui/button";
import { Menu, MenuItem, MenuSeparator } from "./ui/menu";
import { useSearch } from "../lib/search";
import { importPdfDocument, importInpageDocument } from "../lib/importers";
import { LANGUAGES, languagePatch, LangCode } from "../lib/languages";
import {
  saveDocument,
  downloadDocument,
  saveDocumentAs,
  openDocument,
  newDocumentGuarded,
} from "../lib/documents";
import { applyFormat } from "../editor/format";
import { pickImageFile, fitWithin } from "../lib/image";
import { WebAccount } from "./WebAccount";

/** Classic menu bar (File / Edit / View / Insert / Format / AI) + brand. */
const IS_MAC = typeof navigator !== "undefined" && /Mac|iPhone|iPad/i.test(navigator.platform);
const MOD = IS_MAC ? "⌘" : "Ctrl+";
const SMOD = IS_MAC ? "⇧⌘" : "Ctrl+Shift+";

export function MenuBar() {
  const addPage = useDoc((s) => s.addPage);
  const addFrame = useDoc((s) => s.addFrame);
  const addFrameAt = useDoc((s) => s.addFrameAt);
  const pages = useDoc((s) => s.pages);
  const activePageId = useDoc((s) => s.activePageId);
  const updateFrame = useDoc((s) => s.updateFrame);
  const undo = useDoc((s) => s.undo);
  const redo = useDoc((s) => s.redo);
  const canUndo = useDoc((s) => s.past.length > 0);
  const canRedo = useDoc((s) => s.future.length > 0);
  const sel = useSelectedFrame();
  const aiOpen = useUi((s) => s.aiPanelOpen);
  const toggleAi = useUi((s) => s.toggleAiPanel);
  const [theme, setTheme] = useState<ThemeId>(() => getTheme());
  useEffect(() => {
    const onTheme = (ev: Event) => {
      const next = (ev as CustomEvent<ThemeId>).detail;
      if (next) setTheme(next);
    };
    window.addEventListener("safhasaz-theme", onTheme);
    return () => window.removeEventListener("safhasaz-theme", onTheme);
  }, []);
  const toggleObjectBar = useUi((s) => s.toggleObjectBar);
  const setPrintOpen = useUi((s) => s.setPrintOpen);
  const setOcrOpen = useUi((s) => s.setOcrOpen);
  const zoomIn = useUi((s) => s.zoomIn);
  const zoomOut = useUi((s) => s.zoomOut);
  const fitZoom = useUi((s) => s.fitZoom);

  const setLang = (code: LangCode) =>
    sel && updateFrame(sel.page.id, sel.frame.id, languagePatch(code));

  const activePage = () => pages.find((p) => p.id === activePageId) ?? pages[0];

  /** Place a frame of `kind` centred on the active page. */
  function insertCentred(
    kind: "image" | "shape",
    w: number,
    h: number,
    extra?: Record<string, unknown>
  ) {
    const page = activePage();
    if (!page) return;
    addFrameAt(
      page.id,
      kind,
      { x: (page.width - w) / 2, y: (page.height - h) / 2, width: w, height: h },
      extra
    );
  }

  async function insertImage() {
    const picked = await pickImageFile();
    if (!picked) return;
    const page = activePage();
    if (!page) return;
    const { width, height } = fitWithin(picked.w, picked.h, page.width * 0.6, page.height * 0.5);
    insertCentred("image", width, height, { src: picked.src });
  }

  /** Clipboard/format menu items act on the focused editor's selection. The
   *  editor's own onInput persists the resulting HTML, so there's nothing to
   *  write back here. */
  const exec = (command: string) => () => {
    document.execCommand(command);
  };

  return (
    <header className="editor-header flex items-center justify-between gap-4 border-b border-line bg-paper px-5 py-3">
      <div className="editor-menus flex min-w-0 items-center gap-0.5">
        {<button className="mr-2 text-xs" onClick={() => useWorkspace.getState().setView("workspace")} title="Return to workspace">← Workspace</button>}
        {/* Brand (logo) + current file name */}
        <span className="document-brand mr-4 flex shrink-0 items-center gap-3 border-r border-line pr-5">
          <img src={`${import.meta.env.BASE_URL}logo-ui.png`} alt="SafhaSaz" className="h-[28px] w-[28px] rounded-md object-cover" />
        </span>

        <Menu label="File">
          <MenuItem onSelect={newDocumentGuarded} shortcut={`${SMOD}N`}>New document</MenuItem>
          <MenuItem onSelect={addPage} shortcut={`${MOD}N`}>New page</MenuItem>
          <MenuItem onSelect={() => openDocument()} shortcut={`${MOD}O`}>{isTauri() ? "Open…" : "Import from computer…"}</MenuItem>
          <MenuItem onSelect={() => importPdfDocument()}>Import PDF…</MenuItem>
          <MenuItem onSelect={() => importInpageDocument()}>Import InPage (.inp)…</MenuItem>
          <MenuSeparator />
          <MenuItem onSelect={() => saveDocument()} shortcut={`${MOD}S`}>Save (.safhasaz)</MenuItem>
          <MenuItem onSelect={() => saveDocumentAs()} shortcut={`${SMOD}S`}>{isTauri() ? "Save As…" : "Save a copy…"}</MenuItem>
          {!isTauri() && <MenuItem onSelect={downloadDocument}>Download .safhasaz</MenuItem>}
          <MenuSeparator />
          <MenuItem onSelect={() => setPrintOpen(true)} shortcut={`${MOD}P`}>Print…</MenuItem>
          <MenuItem onSelect={() => setPrintOpen(true)}>Export PDF…</MenuItem>
          <MenuItem disabled onSelect={() => {}}>Export InPage (.inp) — coming soon</MenuItem>
        </Menu>

        <Menu label="Edit">
          <MenuItem onSelect={undo} shortcut={`${MOD}Z`}>Undo</MenuItem>
          <MenuItem onSelect={redo} shortcut={`${SMOD}Z`}>Redo</MenuItem>
          <MenuSeparator />
          <MenuItem onSelect={exec("cut")} shortcut={`${MOD}X`}>Cut</MenuItem>
          <MenuItem onSelect={exec("copy")} shortcut={`${MOD}C`}>Copy</MenuItem>
          <MenuItem onSelect={exec("paste")} shortcut={`${MOD}V`}>Paste</MenuItem>
          <MenuSeparator />
          <MenuItem onSelect={() => useSearch.getState().setOpen(true)} shortcut={`${MOD}F`}>
            Find &amp; replace…
          </MenuItem>
        </Menu>

        <Menu label="View">
          <MenuItem onSelect={zoomIn} shortcut={`${MOD}+`}>Zoom in</MenuItem>
          <MenuItem onSelect={zoomOut} shortcut={`${MOD}−`}>Zoom out</MenuItem>
          <MenuItem onSelect={fitZoom} shortcut={`${MOD}0`}>Fit page</MenuItem>
          <MenuSeparator />
          <MenuItem onSelect={toggleObjectBar}>Toggle frame bar</MenuItem>
          <MenuItem onSelect={toggleAi}>Toggle AI panel</MenuItem>
          <MenuSeparator />
          {THEMES.map((t) => (
            <MenuItem
              key={t.id}
              onSelect={() => { applyTheme(t.id); setTheme(t.id); }}
            >
              <span className="inline-flex items-center gap-2">
                <span
                  style={{ width: 10, height: 10, borderRadius: 999, background: t.swatch, border: "1px solid rgba(128,128,128,0.45)", display: "inline-block" }}
                />
                <span>{t.label}</span>
                {theme === t.id ? <span className="ml-1">✓</span> : null}
              </span>
            </MenuItem>
          ))}
        </Menu>

        <Menu label="Insert">
          <MenuItem onSelect={() => addFrame(activePageId)}>Text frame</MenuItem>
          <MenuItem onSelect={() => insertImage()}>Image frame…</MenuItem>
          <MenuItem onSelect={() => insertCentred("shape", 220, 160, { shape: "rect" })}>
            Shape
          </MenuItem>
          <MenuSeparator />
          <MenuItem onSelect={() => setOcrOpen(true)}>Scan handwriting (OCR)…</MenuItem>
          <MenuItem onSelect={() => (async () => {
            try {
              const picked = await openDialog({
                title: "Import Urdu / OpenType Fonts",
                multiple: true,
                filters: [{ name: "Fonts", extensions: ["ttf", "otf"] }],
              });
              const paths = Array.isArray(picked) ? picked : picked ? [picked] : [];
              let lastKey = "";
              for (const srcPath of paths) {
                const info = await invoke<{ name: string; path: string }>("import_user_font_path", { srcPath });
                lastKey = `sys:${info.path}`;
              }
              if (lastKey) window.dispatchEvent(new CustomEvent("safhasaz-fonts-updated", { detail: lastKey }));
            } catch {}
          })()}>Import font (.ttf / .otf)…</MenuItem>
          <MenuSeparator />
          <MenuItem onSelect={addPage}>Page</MenuItem>
        </Menu>

        <Menu label="Format">
          <MenuItem onSelect={() => applyFormat("bold")} shortcut={`${MOD}B`}>Bold</MenuItem>
          <MenuItem onSelect={() => applyFormat("italic")} shortcut={`${MOD}I`}>Italic</MenuItem>
          <MenuItem onSelect={() => applyFormat("underline")} shortcut={`${MOD}U`}>Underline</MenuItem>
          <MenuSeparator />
          <MenuItem onSelect={toggleObjectBar}>Frame &amp; paragraph bar…</MenuItem>
        </Menu>

        <Menu label="Language">
          {LANGUAGES.map((l) => (
            <MenuItem key={l.code} onSelect={() => setLang(l.code)} disabled={!sel}>
              {(sel?.frame.lang === l.code ? "✓  " : "    ") + `${l.nativeLabel} — ${l.label}`}
            </MenuItem>
          ))}
        </Menu>


      </div>

      <div className="flex items-center gap-1">
        {/* Undo / Redo */}
        <IconTip label={`Undo (${MOD}Z)`}>
          <button
            aria-label="Undo"
            onClick={undo}
            disabled={!canUndo}
            className="rounded-md p-1.5 text-ink-soft transition-colors hover:bg-paper-edge hover:text-ink disabled:opacity-35"
          >
            <Undo size={17} />
          </button>
        </IconTip>
        <IconTip label={`Redo (${SMOD}Z)`}>
          <button
            aria-label="Redo"
            onClick={redo}
            disabled={!canRedo}
            className="rounded-md p-1.5 text-ink-soft transition-colors hover:bg-paper-edge hover:text-ink disabled:opacity-35"
          >
            <Redo size={17} />
          </button>
        </IconTip>

        <span className="mx-1 h-5 w-px bg-line" />

        <WebAccount />

        <Button variant="ghost" size="sm" className="gap-1.5" aria-expanded={aiOpen} onClick={toggleAi}>
          <Sparkles size={14} /> Assistant
        </Button>
        <Button variant="primary" size="sm" onClick={() => setPrintOpen(true)}>Export / Print</Button>
      </div>
    </header>
  );
}
