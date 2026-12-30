import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { CaptureWindow } from "./components/capture/CaptureWindow";
import { applyLook } from "./components/capture/look";
import { lang } from "./i18n";
import "./styles/app.css";

document.documentElement.lang = lang();
applyLook(location.search);

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <CaptureWindow />
  </StrictMode>,
);
