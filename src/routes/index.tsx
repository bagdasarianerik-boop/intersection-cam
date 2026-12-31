import { createFileRoute } from "@tanstack/react-router";
import { IntersectionCam } from "@/components/intersection-cam";

export const Route = createFileRoute("/")({ component: IntersectionCam });
