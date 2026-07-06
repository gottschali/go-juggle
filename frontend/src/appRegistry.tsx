import { WrenchIcon, type Icon } from "@phosphor-icons/react";
import { HouseIcon } from "@phosphor-icons/react/dist/icons/House";
import { GraphIcon } from "@phosphor-icons/react/dist/icons/Graph";
import { MapTrifoldIcon } from "@phosphor-icons/react/dist/icons/MapTrifold";
import { InfoIcon } from "@phosphor-icons/react/dist/icons/Info";
import { GridNineIcon } from "@phosphor-icons/react/dist/icons/GridNine";
import { LadderSimpleIcon } from "@phosphor-icons/react/dist/icons/LadderSimple";
import { MetronomeIcon } from "@phosphor-icons/react/dist/icons/Metronome";
import { MicrophoneIcon } from "@phosphor-icons/react/dist/icons/Microphone";
import { CardsThreeIcon } from "@phosphor-icons/react/dist/icons/CardsThree";
import { MapPinIcon } from "@phosphor-icons/react/dist/icons/MapPin";

/**
 * Single source of truth for the mini apps: label, route, icon, and the
 * description/status shown on the dashboard. Consumed by the navigation
 * (App.tsx) and the dashboard cards (Dashboard.tsx) so the two stay in sync.
 */
export interface AppMeta {
  id: string;
  label: string;
  to: string;
  Icon: Icon;
  description: string;
  status?: string;
}

/** The home/dashboard entry. Shown in the nav, but not as a dashboard card. */
export const dashboardLink: AppMeta = {
  id: "dashboard",
  label: "Dashboard",
  to: "/",
  Icon: HouseIcon,
  description: "Overview of all the mini apps.",
};

/** The mini apps, in navigation order. */
export const apps: AppMeta[] = [
  {
    id: "info",
    label: "Siteswap Info",
    to: "/apps/info",
    Icon: InfoIcon,
    description: "Inspect siteswap properties and validation details.",
  },
  {
    id: "generator",
    label: "Siteswap Generator",
    to: "/apps/generator",
    Icon: WrenchIcon,
    description: "Generate siteswap patterns from constraints.",
  },
  {
    id: "graph",
    label: "Siteswap Graph",
    to: "/apps/graph",
    Icon: GraphIcon,
    description: "Render a state graph for a props/height configuration.",
  },
  {
    id: "diagram",
    label: "Siteswap Diagram",
    to: "/apps/diagram",
    Icon: MapTrifoldIcon,
    description: "Generate transition tables.",
  },
  {
    id: "matrix",
    label: "Siteswap Matrix",
    to: "/apps/matrix",
    Icon: GridNineIcon,
    description: "Pick a pattern from a matrix.",
  },
  {
    id: "ladder",
    label: "Ladder Diagram",
    to: "/apps/ladder",
    Icon: LadderSimpleIcon,
    description: "Ladder diagram visualizing the orbits.",
    status: "Migration",
  },
  {
    id: "trainer",
    label: "Siteswap Trainer",
    to: "/apps/trainer",
    Icon: MetronomeIcon,
    description: "Practise a pattern as a sliding reel of throws.",
  },
  {
    id: "audio",
    label: "Audio Counter",
    to: "/apps/audio",
    Icon: MicrophoneIcon,
    description: "Integrate the separate audio counter project.",
    status: "Migration",
  },
  {
    id: "cards",
    label: "Juggling Cards",
    to: "/apps/cards",
    Icon: CardsThreeIcon,
    description: "Create juggling patterns using cards.",
    status: "Migration",
  },
];

/**
 * Experimental mini apps, shown in the navigation under a "Dev" group but
 * without a dashboard card.
 */
export const devApps: AppMeta[] = [
  {
    id: "plz",
    label: "PLZ Siteswaps",
    to: "/apps/plz",
    Icon: MapPinIcon,
    description: "Swiss postal codes that are valid siteswaps.",
  },
];
