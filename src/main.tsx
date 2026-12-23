import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import App from "./App";
import "katex/dist/katex.min.css";
import "./styles/app.css";
import "./styles/editor.css";
import { lang } from "./i18n";
import { refuseStrayFiles } from "./components/editor/dropFiles";
import { initWindowChrome } from "./stores/windowChrome";

document.documentElement.lang = lang();
initWindowChrome();
refuseStrayFiles();

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
