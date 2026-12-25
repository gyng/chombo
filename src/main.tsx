import "@radix-ui/themes/tokens/base.css";
import "@radix-ui/themes/tokens/colors/gray.css";
import "@radix-ui/themes/tokens/colors/orange.css";
import "@radix-ui/themes/components.css";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { App } from "./app/App";
import { watchFingers } from "./look/feel";
import { watchInstall } from "./app/install";
import { Design } from "./ui";
import "./ui/fonts/noto.css";
import "./ui/tokens.css";
import "./app/tiles.css";

watchFingers();
watchInstall();
createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <Design>
      <App />
    </Design>
  </StrictMode>,
);
