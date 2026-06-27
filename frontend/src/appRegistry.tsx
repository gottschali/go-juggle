import type { Icon } from "@phosphor-icons/react";
import { HouseIcon } from "@phosphor-icons/react/dist/icons/House";
import { GraphIcon } from "@phosphor-icons/react/dist/icons/Graph";
import { MapTrifoldIcon } from "@phosphor-icons/react/dist/icons/MapTrifold";
import { InfoIcon } from "@phosphor-icons/react/dist/icons/Info";
import { DotsThreeIcon } from "@phosphor-icons/react/dist/icons/DotsThree";
import { GridNineIcon } from "@phosphor-icons/react/dist/icons/GridNine";
import { LadderSimpleIcon } from "@phosphor-icons/react/dist/icons/LadderSimple";
import { MetronomeIcon } from "@phosphor-icons/react/dist/icons/Metronome";
import { MicrophoneIcon } from "@phosphor-icons/react/dist/icons/Microphone";
import { CardsThreeIcon } from "@phosphor-icons/react/dist/icons/CardsThree";

/**
 * Single source of truth for the mini apps: label, route, and icon.
 * Consumed by the navigation (App.tsx) and the dashboard cards
 * (Dashboard.tsx) so the two stay in sync.
 */
export interface AppMeta {
  id: string;
  label: string;
  to: string;
  Icon: Icon;
}

/** The home/dashboard entry. Shown in the nav, but not as a dashboard card. */
export const dashboardLink: AppMeta = {
  id: "dashboard",
  label: "Dashboard",
  to: "/",
  Icon: HouseIcon,
};

/** The mini apps, in navigation order. */
export const apps: AppMeta[] = [
  { id: "graph", label: "Siteswap Graph", to: "/apps/graph", Icon: GraphIcon },
  {
    id: "diagram",
    label: "Siteswap Diagram",
    to: "/apps/diagram",
    Icon: MapTrifoldIcon,
  },
  { id: "info", label: "Siteswap Info", to: "/apps/info", Icon: InfoIcon },
  {
    id: "generator",
    label: "Siteswap Generator",
    to: "/apps/generator",
    Icon: DotsThreeIcon,
  },
  {
    id: "matrix",
    label: "Siteswap Matrix",
    to: "/apps/matrix",
    Icon: GridNineIcon,
  },
  {
    id: "ladder",
    label: "Ladder Diagram",
    to: "/apps/ladder",
    Icon: LadderSimpleIcon,
  },
  {
    id: "trainer",
    label: "Siteswap Trainer",
    to: "/apps/trainer",
    Icon: MetronomeIcon,
  },
  {
    id: "audio",
    label: "Audio Counter",
    to: "/apps/audio",
    Icon: MicrophoneIcon,
  },
  {
    id: "cards",
    label: "Juggling Cards",
    to: "/apps/cards",
    Icon: CardsThreeIcon,
  },
];

/** Lookup by id, for consumers that hold their own ordering (e.g. dashboard). */
export const appsById: Record<string, AppMeta> = Object.fromEntries(
  [dashboardLink, ...apps].map((app) => [app.id, app]),
);
