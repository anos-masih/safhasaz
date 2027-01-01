import { applyTheme, getTheme } from "./lib/theme";
applyTheme(getTheme());
import React from "react";
import ReactDOM from "react-dom/client";
import { App } from "./App";
import "./styles/global.css";

ReactDOM.createRoot(document.getElementById("root") as HTMLElement).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);

// Mobile-only collapsible side-rail toggle (zero impact on desktop > 768px)
if (typeof document !== "undefined") {
  const ensureMobileRailBtn = () => {
    if (document.getElementById("safhasaz-mobile-rail-toggle")) return;
    const btn = document.createElement("button");
    btn.id = "safhasaz-mobile-rail-toggle";
    btn.type = "button";
    btn.setAttribute("aria-label", "Toggle tools panel");
    btn.textContent = "Tools";
    btn.onclick = () => {
      const hidden = document.body.classList.toggle("mobile-rail-hidden");
      btn.textContent = hidden ? "Tools ›" : "‹ Tools";
    };
    document.body.appendChild(btn);
  };
  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", ensureMobileRailBtn, { once: true });
  } else {
    ensureMobileRailBtn();
  }
}
