import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { UserDirectoryPage } from "./app/UserDirectoryPage";
import { DirectoryProviders } from "./providers/DirectoryProviders";

import "./index.css";

/* The browser entry point, and nothing else: the element, the providers and the
   one screen. What used to live here — the QueryClient's defaults and the nuqs
   adapter, each with a paragraph explaining itself — is in
   `providers/DirectoryProviders`. This file runs on import and renders into a
   DOM node that only the real page has, so nothing that is a *decision* should
   be reachable only by loading it. */
createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <DirectoryProviders>
      <UserDirectoryPage />
    </DirectoryProviders>
  </StrictMode>,
);
