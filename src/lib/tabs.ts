import { create } from "zustand";
import { useDoc, DocFile } from "./store";

export interface DocTab {
  id: string;
  fileName: string;
  filePath: string | null;
  dirty: boolean;
  doc: DocFile;
  activePageId: string | null;
  selectedFrameId: string | null;
}

let tabCounter = 1;
const nextTabId = () => `tab-${tabCounter++}`;

function snapshotCurrentDoc(id: string): DocTab {
  const s = useDoc.getState();
  return {
    id,
    fileName: s.fileName || "Untitled",
    filePath: s.filePath,
    dirty: s.dirty,
    doc: { version: 1, pages: s.pages },
    activePageId: s.activePageId,
    selectedFrameId: s.selectedFrameId,
  };
}

interface TabsState {
  tabs: DocTab[];
  activeTabId: string;
  ensureInitialized: () => void;
  syncActiveTab: () => void;
  switchTab: (tabId: string) => void;
  newTab: () => void;
  openInTab: (doc: DocFile, path: string | null, name: string) => void;
  closeTab: (tabId: string) => void;
}

let isSwitching = false;

export const useTabs = create<TabsState>((set, get) => ({
  tabs: [],
  activeTabId: "",

  ensureInitialized: () => {
    if (get().tabs.length > 0) return;
    const initial = snapshotCurrentDoc(nextTabId());
    set({ tabs: [initial], activeTabId: initial.id });
  },

  syncActiveTab: () => {
    if (isSwitching) return;
    const { tabs, activeTabId } = get();
    if (!activeTabId) return;
    const s = useDoc.getState();
    set({
      tabs: tabs.map((t) =>
        t.id === activeTabId
          ? {
              ...t,
              fileName: s.fileName || "Untitled",
              filePath: s.filePath,
              dirty: s.dirty,
              doc: { version: 1, pages: s.pages },
              activePageId: s.activePageId,
              selectedFrameId: s.selectedFrameId,
            }
          : t
      ),
    });
  },

  switchTab: (tabId) => {
    const { tabs, activeTabId, syncActiveTab } = get();
    if (tabId === activeTabId) return;
    const target = tabs.find((t) => t.id === tabId);
    if (!target) return;

    syncActiveTab();
    isSwitching = true;
    try {
      const docStore = useDoc.getState();
      docStore.loadDocument(target.doc, target.filePath, target.fileName);
      useDoc.setState({
        dirty: target.dirty,
        activePageId: target.activePageId ?? useDoc.getState().activePageId,
        selectedFrameId: target.selectedFrameId ?? useDoc.getState().selectedFrameId,
      });
      set({ activeTabId: target.id });
    } finally {
      isSwitching = false;
    }
  },

  newTab: () => {
    const { tabs, syncActiveTab } = get();
    syncActiveTab();
    isSwitching = true;
    try {
      useDoc.getState().newDocument();
      const fresh = snapshotCurrentDoc(nextTabId());
      set({ tabs: [...tabs, fresh], activeTabId: fresh.id });
    } finally {
      isSwitching = false;
    }
  },

  openInTab: (doc, path, name) => {
    const { tabs, syncActiveTab, switchTab } = get();
    if (path) {
      const existing = tabs.find((t) => t.filePath === path);
      if (existing) {
        switchTab(existing.id);
        return;
      }
    }
    syncActiveTab();
    isSwitching = true;
    try {
      useDoc.getState().loadDocument(doc, path, name);
      const fresh = snapshotCurrentDoc(nextTabId());
      set({ tabs: [...tabs, fresh], activeTabId: fresh.id });
    } finally {
      isSwitching = false;
    }
  },

  closeTab: (tabId) => {
    const { tabs, activeTabId, syncActiveTab } = get();
    const idx = tabs.findIndex((t) => t.id === tabId);
    if (idx === -1) return;
    const closing = tabs[idx];
    if (closing.id === activeTabId) syncActiveTab();
    const liveClosing = get().tabs.find((t) => t.id === tabId);
    if (liveClosing?.dirty && !window.confirm(`Discard unsaved changes in "${liveClosing.fileName}"?`)) {
      return;
    }
    if (tabs.length <= 1) {
      isSwitching = true;
      try {
        useDoc.getState().newDocument();
        const fresh = snapshotCurrentDoc(nextTabId());
        set({ tabs: [fresh], activeTabId: fresh.id });
      } finally {
        isSwitching = false;
      }
      return;
    }
    const remaining = get().tabs.filter((t) => t.id !== tabId);
    if (tabId === activeTabId) {
      const next = remaining[Math.max(0, Math.min(idx, remaining.length - 1))];
      isSwitching = true;
      try {
        useDoc.getState().loadDocument(next.doc, next.filePath, next.fileName);
        useDoc.setState({
          dirty: next.dirty,
          activePageId: next.activePageId ?? useDoc.getState().activePageId,
          selectedFrameId: next.selectedFrameId ?? useDoc.getState().selectedFrameId,
        });
        set({ tabs: remaining, activeTabId: next.id });
      } finally {
        isSwitching = false;
      }
    } else {
      set({ tabs: remaining });
    }
  },
}));

// Keep active tab metadata & snapshot synced with useDoc changes
useDoc.subscribe(() => {
  if (isSwitching) return;
  const st = useTabs.getState();
  if (st.tabs.length > 0 && st.activeTabId) {
    st.syncActiveTab();
  }
});
