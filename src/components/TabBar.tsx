import { useEffect } from "react";
import { useTabs } from "../lib/tabs";

export function TabBar() {
  const tabs = useTabs((s) => s.tabs);
  const activeTabId = useTabs((s) => s.activeTabId);
  const ensureInitialized = useTabs((s) => s.ensureInitialized);
  const switchTab = useTabs((s) => s.switchTab);
  const newTab = useTabs((s) => s.newTab);
  const closeTab = useTabs((s) => s.closeTab);

  useEffect(() => {
    ensureInitialized();
  }, [ensureInitialized]);

  if (tabs.length === 0) return null;

  return (
    <div
      className="harfsaz-chrome flex h-9 shrink-0 items-end gap-1 overflow-x-auto border-b border-line bg-paper/80 px-2"
      role="tablist"
      aria-label="Open documents"
    >
      {tabs.map((tab) => {
        const active = tab.id === activeTabId;
        return (
          <div
            key={tab.id}
            role="tab"
            aria-selected={active}
            onClick={() => switchTab(tab.id)}
            title={tab.filePath ?? tab.fileName}
            className={`group flex h-8 max-w-[210px] min-w-[110px] shrink-0 cursor-pointer items-center gap-1.5 rounded-t-lg border-x border-t px-2.5 text-xs transition-colors ${
              active
                ? "border-line border-t-2 border-t-accent bg-surface font-medium text-ink"
                : "border-transparent bg-transparent text-ink-soft hover:bg-black/5 hover:text-ink"
            }`}
          >
            <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="shrink-0 opacity-70"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><path d="M14 2v6h6"/></svg>
            <span className="truncate flex-1">{tab.fileName || "Untitled"}</span>
            {tab.dirty && (
              <span
                className="h-1.5 w-1.5 shrink-0 rounded-full bg-accent"
                title="Unsaved changes"
              />
            )}
            <button
              type="button"
              aria-label={`Close ${tab.fileName}`}
              style={{ padding: 0, border: "none", background: "transparent", lineHeight: 1 }}
              onClick={(e) => {
                e.stopPropagation();
                closeTab(tab.id);
              }}
              className={`ml-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded text-[15px] font-normal text-ink-soft hover:bg-black/10 hover:text-ink ${
                active ? "opacity-80" : "opacity-0 group-hover:opacity-80"
              }`}
            >
              ×
            </button>
          </div>
        );
      })}
      <button
        type="button"
        onClick={newTab}
        title="New document tab"
        aria-label="New document tab"
        style={{ padding: 0, border: "none", background: "transparent", lineHeight: 1 }}
        className="mb-1 flex h-7 w-7 shrink-0 items-center justify-center rounded-md text-[18px] font-normal text-ink-soft hover:bg-black/10 hover:text-ink"
      >
        +
      </button>
    </div>
  );
}
