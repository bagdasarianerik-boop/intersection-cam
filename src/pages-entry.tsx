import { createRoot } from "react-dom/client";
import { IntersectionCam } from "@/components/intersection-cam";
import "@/styles.css";

const root = document.getElementById("root");
if (root) createRoot(root).render(<IntersectionCam />);
