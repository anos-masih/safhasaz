import { useState } from "react";
import * as Dialog from "@radix-ui/react-dialog";
import { useDoc } from "../lib/store";
import { PageSetup, NumberStyle, validPageSetup } from "../editor/publishing";

const pxToMm = (px: number) => Math.round((px * 25.4) / 96);
const mmToPx = (mm: number) => (mm * 96) / 25.4;

export function PageSetupDialog() {
  const [open, setOpen] = useState(false);
  const [setup, setSetup] = useState<PageSetup>({
    width: 794,
    height: 1123,
    margin: 40,
    marginTop: 40,
    marginRight: 40,
    marginBottom: 40,
    marginLeft: 40,
    numbering: false,
    numberStyle: "persian",
    start: 1,
  });
  const valid = validPageSetup(setup);
  const inputCls =
    "h-9 w-full rounded-lg border border-line bg-paper px-2.5 text-sm outline-none focus:border-accent";

  const setMargin = (key: "marginTop" | "marginBottom" | "marginLeft" | "marginRight", mmVal: number) => {
    const px = mmToPx(Number.isFinite(mmVal) ? mmVal : 0);
    setSetup((prev) => {
      const next = { ...prev, [key]: px };
      const mt = next.marginTop ?? next.margin;
      const mr = next.marginRight ?? next.margin;
      const mb = next.marginBottom ?? next.margin;
      const ml = next.marginLeft ?? next.margin;
      next.margin = Math.round((mt + mr + mb + ml) / 4);
      return next;
    });
  };

  return (
    <Dialog.Root
      open={open}
      onOpenChange={(value) => {
        if (value) {
          const first = useDoc.getState().pages[0];
          const base = first.margin ?? 40;
          setSetup({
            width: first.width,
            height: first.height,
            margin: base,
            marginTop: first.marginTop ?? base,
            marginRight: first.marginRight ?? base,
            marginBottom: first.marginBottom ?? base,
            marginLeft: first.marginLeft ?? base,
            numbering: !!first.pageNumber,
            numberStyle: first.pageNumber?.style ?? "persian",
            start: first.pageNumber?.value ?? 1,
          });
        }
        setOpen(value);
      }}
    >
      <Dialog.Trigger asChild>
        <button className="text-xs">Page setup…</button>
      </Dialog.Trigger>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-50 bg-black/20" />
        <Dialog.Content className="fixed left-1/2 top-1/2 z-50 w-[min(440px,calc(100vw-32px))] -translate-x-1/2 -translate-y-1/2 rounded-xl border border-line bg-surface p-6 shadow-harfsaz">
          <Dialog.Title className="font-semibold">Page setup</Dialog.Title>
          <Dialog.Description className="mt-2 text-xs text-ink-soft">
            Apply to every page. Main writing areas follow the margins; placed objects retain their positions.
          </Dialog.Description>

          <label className="mt-4 flex flex-col gap-1.5 text-xs">
            Paper
            <select
              className={inputCls}
              value={`${setup.width}x${setup.height}`}
              onChange={(e) => {
                const [width, height] = e.target.value.split("x").map(Number);
                setSetup({ ...setup, width, height });
              }}
            >
              <option value="794x1123">A4 portrait</option>
              <option value="1123x794">A4 landscape</option>
              <option value="559x794">A5 portrait</option>
              <option value="794x559">A5 landscape</option>
              <option value="816x1056">Letter portrait</option>
              <option value="1056x816">Letter landscape</option>
              <option value="816x1344">Legal portrait</option>
              <option value="1344x816">Legal landscape</option>
              <option value="1123x1587">A3 portrait</option>
              <option value="1587x1123">A3 landscape</option>
            </select>
          </label>

          <div className="mt-4">
            <div className="mb-2 text-xs font-medium text-ink-soft">Margins (mm)</div>
            <div className="grid grid-cols-2 gap-3">
              <label className="flex flex-col gap-1 text-xs">
                Top
                <input
                  type="number"
                  min="4"
                  max="100"
                  step="1"
                  className={inputCls}
                  value={pxToMm(setup.marginTop ?? setup.margin)}
                  onChange={(e) => setMargin("marginTop", Number(e.target.value))}
                />
              </label>
              <label className="flex flex-col gap-1 text-xs">
                Bottom
                <input
                  type="number"
                  min="4"
                  max="100"
                  step="1"
                  className={inputCls}
                  value={pxToMm(setup.marginBottom ?? setup.margin)}
                  onChange={(e) => setMargin("marginBottom", Number(e.target.value))}
                />
              </label>
              <label className="flex flex-col gap-1 text-xs">
                Left
                <input
                  type="number"
                  min="4"
                  max="100"
                  step="1"
                  className={inputCls}
                  value={pxToMm(setup.marginLeft ?? setup.margin)}
                  onChange={(e) => setMargin("marginLeft", Number(e.target.value))}
                />
              </label>
              <label className="flex flex-col gap-1 text-xs">
                Right
                <input
                  type="number"
                  min="4"
                  max="100"
                  step="1"
                  className={inputCls}
                  value={pxToMm(setup.marginRight ?? setup.margin)}
                  onChange={(e) => setMargin("marginRight", Number(e.target.value))}
                />
              </label>
            </div>
          </div>

          <label className="mt-4 flex items-center gap-2 text-xs">
            <input
              type="checkbox"
              checked={setup.numbering}
              onChange={(e) => setSetup({ ...setup, numbering: e.target.checked })}
            />
            Page numbers at bottom center
          </label>
          {setup.numbering && (
            <div className="mt-3 grid grid-cols-2 gap-3">
              <label className="flex flex-col gap-1 text-xs">
                Digits
                <select
                  className={inputCls}
                  value={setup.numberStyle}
                  onChange={(e) => setSetup({ ...setup, numberStyle: e.target.value as NumberStyle })}
                >
                  <option value="decimal">123</option>
                  <option value="arabic-indic">١٢٣</option>
                  <option value="persian">۱۲۳</option>
                </select>
              </label>
              <label className="flex flex-col gap-1 text-xs">
                Start at
                <input
                  type="number"
                  min="1"
                  max="99999"
                  className={inputCls}
                  value={setup.start}
                  onChange={(e) => setSetup({ ...setup, start: Number(e.target.value) })}
                />
              </label>
            </div>
          )}
          {!valid && (
            <p role="alert" className="mt-3 text-xs text-danger">
              Use valid margins (4–100 mm) that leave at least 100 px of writing space, and a whole starting number.
            </p>
          )}
          <div className="mt-6 flex justify-end gap-3">
            <Dialog.Close asChild>
              <button className="rounded-lg border border-line px-4 py-2 text-xs hover:bg-black/5">Cancel</button>
            </Dialog.Close>
            <button
              disabled={!valid}
              className="rounded-lg bg-accent px-4 py-2 text-xs font-medium text-white disabled:opacity-45"
              onClick={() => {
                useDoc.getState().configurePages(setup);
                setOpen(false);
              }}
            >
              Apply to document
            </button>
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
