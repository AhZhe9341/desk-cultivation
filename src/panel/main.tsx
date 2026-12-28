import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { CavePanel } from "./CavePanel";

const rootEl = document.getElementById("root");
if (rootEl !== null) {
  createRoot(rootEl).render(
    <StrictMode>
      <CavePanel />
    </StrictMode>,
  );
}
