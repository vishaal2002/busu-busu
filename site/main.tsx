import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { MotionConfig } from "motion/react";
import { Site } from "./Site";
import "../src/styles/base.css";
import "./site.css";

createRoot(document.getElementById("root") as HTMLElement).render(
  <StrictMode>
    <MotionConfig reducedMotion="user">
      <Site />
    </MotionConfig>
  </StrictMode>
);
