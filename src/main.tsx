import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import App from "./App";
import "katex/dist/katex.min.css";
import "./styles/app.css";
import "./styles/editor.css";
import { lang } from "./i18n";

document.documentElement.lang = lang();
import { startMobile } from "./experimental/mobile/mobile";

startMobile();

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
