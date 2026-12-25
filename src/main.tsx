import "@radix-ui/themes/tokens/base.css";
import "@radix-ui/themes/tokens/colors/gray.css";
import "@radix-ui/themes/tokens/colors/orange.css";
import "@radix-ui/themes/components.css";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { App } from "./app/App";
import { watchFingers } from "./look/feel";
import { watchInstall } from "./app/install";
import { adoptLanguage, refreshTexts } from "./i18n/i18n";
import { Design } from "./ui";
import "./ui/fonts/noto.css";
import "./ui/tokens.css";
import "./app/tiles.css";

watchFingers();
watchInstall();
void refreshTexts().catch(() => { /* No signal. The kept ones will do. */ });
const open = () => createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <Design>
      <App />
    </Design>
  </StrictMode>,
);
void adoptLanguage().catch(() => false).then((leaving) => { if (!leaving) open(); });
