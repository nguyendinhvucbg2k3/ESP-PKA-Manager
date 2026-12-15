import React from "react";
import ReactDOM from "react-dom/client";
import { App } from "./App";
import { ExternalLinkProvider } from "./components/ExternalLinkGuard";
import "./index.css";

ReactDOM.createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <ExternalLinkProvider>
      <App />
    </ExternalLinkProvider>
  </React.StrictMode>
);
