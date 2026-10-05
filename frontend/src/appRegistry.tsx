import { WrenchIcon, type Icon } from "@phosphor-icons/react";
import { HouseIcon } from "@phosphor-icons/react/dist/icons/House";
import { GraphIcon } from "@phosphor-icons/react/dist/icons/Graph";
import { MapTrifoldIcon } from "@phosphor-icons/react/dist/icons/MapTrifold";
import { InfoIcon } from "@phosphor-icons/react/dist/icons/Info";
import { GridNineIcon } from "@phosphor-icons/react/dist/icons/GridNine";
import { MetronomeIcon } from "@phosphor-icons/react/dist/icons/Metronome";
import { SwapIcon } from "@phosphor-icons/react/dist/icons/Swap";
import { MicrophoneIcon } from "@phosphor-icons/react/dist/icons/Microphone";
import { CardsThreeIcon } from "@phosphor-icons/react/dist/icons/CardsThree";
import { MapPinIcon } from "@phosphor-icons/react/dist/icons/MapPin";
import { FilmSlateIcon } from "@phosphor-icons/react/dist/icons/FilmSlate";
import { BookOpenIcon } from "@phosphor-icons/react/dist/icons/BookOpen";
import { TargetIcon } from "@phosphor-icons/react/dist/icons/Target";
import { ListBulletsIcon } from "@phosphor-icons/react/dist/icons/ListBullets";
import { FolderSimpleIcon } from "@phosphor-icons/react/dist/icons/FolderSimple";
import type { ReactNode } from "react";
import { AnimatorPanel } from "./components/AnimatorPanel";
import { AudioCounterPanel } from "./components/AudioCounterPanel";
import { JugglingCardsPanel } from "./components/JugglingCardsPanel";
import { PatternAnimatorHarness } from "./components/PatternAnimatorHarness";
import { PlaceholderPanel } from "./components/PlaceholderPanel";
import { PlzSiteswapsPanel } from "./components/PlzSiteswapsPanel";
import { PracticeLogPanel } from "./components/PracticeLogPanel";
import { ProjectsPanel } from "./components/ProjectsPanel";
import { SiteswapDiagramPanel } from "./components/SiteswapDiagramPanel";
import { SiteswapExplorerPanel } from "./components/SiteswapExplorerPanel";
import { SiteswapGeneratorPanel } from "./components/SiteswapGeneratorPanel";
import { SiteswapGraphPanel } from "./components/SiteswapGraphPanel";
import { SiteswapInfoPanel } from "./components/SiteswapInfoPanel";
import { SiteswapMatrixPanel } from "./components/SiteswapMatrixPanel";
import { SiteswapTrainerPanel } from "./components/SiteswapTrainerPanel";
import { TrickLibraryPanel } from "./components/TrickLibraryPanel";
import { TrickListsPanel } from "./components/TrickListsPanel";

/**
 * Single source of truth for the mini apps: label, route, icon, descriptions,
 * and content. Consumed by the navigation (App.tsx), the routes (main.tsx),
 * and the dashboard cards (Dashboard.tsx) so they all stay in sync.
 */
export interface AppMeta {
  id: string;
  label: string;
  to: string;
  Icon: Icon;
  /** Short description shown on the dashboard card and nav. */
  description: string;
  status?: string;
  /** Longer description shown on the standalone mini-app page. */
  pageDescription?: string;
  /** Content of the standalone mini-app page. */
  page?: ReactNode;
  /** Skip the title/description/Container wrapper (e.g. a full-canvas harness). */
  fullBleed?: boolean;
  /** Dashboard card content when it differs from `page` (e.g. a compact view). */
  panel?: ReactNode;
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
    pageDescription: "Analyze siteswap patterns, computed locally in your browser.",
    page: <SiteswapInfoPanel />,
    panel: <SiteswapInfoPanel compact />,
  },
  {
    id: "generator",
    label: "Siteswap Generator",
    to: "/apps/generator",
    Icon: WrenchIcon,
    description: "Generate siteswap patterns from constraints.",
    pageDescription: "Generate siteswap patterns from constraints, computed locally in your browser.",
    page: <SiteswapGeneratorPanel />,
  },
  {
    id: "graph",
    label: "Siteswap Graph",
    to: "/apps/graph",
    Icon: GraphIcon,
    description: "Render a state graph for a props/height configuration.",
    pageDescription: "Render the full state graph for a props/height configuration.",
    page: <SiteswapGraphPanel />,
  },
  {
    id: "diagram",
    label: "Siteswap Diagram",
    to: "/apps/diagram",
    Icon: MapTrifoldIcon,
    description: "Generate transition tables.",
    pageDescription:
      "Explore the state-transition diagram: highlight a siteswap's path or walk the corridors to discover patterns.",
    page: <SiteswapDiagramPanel />,
  },
  {
    id: "matrix",
    label: "Siteswap Matrix",
    to: "/apps/matrix",
    Icon: GridNineIcon,
    description: "Pick a pattern from a matrix.",
    pageDescription:
      "Pick a pattern by highlighting one cell per column (Probert's matrix).",
    page: <SiteswapMatrixPanel />,
  },
  {
    id: "explorer",
    label: "Siteswap Explorer",
    to: "/apps/explorer",
    Icon: SwapIcon,
    description: "Build new patterns by swapping landing sites.",
    pageDescription:
      "Build new patterns by swapping landing sites, derive any target, and map the pattern graph.",
    page: <SiteswapExplorerPanel />,
  },
  {
    id: "trainer",
    label: "Siteswap Trainer",
    to: "/apps/trainer",
    Icon: MetronomeIcon,
    description: "Practise a pattern as a sliding reel of throws.",
    pageDescription:
      "Practise a pattern as a sliding reel of throws with adjustable tempo and an optional metronome.",
    page: <SiteswapTrainerPanel />,
  },
  {
    id: "audio",
    label: "Audio Counter",
    to: "/apps/audio",
    Icon: MicrophoneIcon,
    description: "Count juggling catches in real time from the microphone.",
    pageDescription:
      "Counts juggling catches in real time from the microphone. Grant mic access and start juggling; the tracker locks onto the rhythm and keeps counting through quiet catches.",
    page: <AudioCounterPanel />,
    panel: (
      <PlaceholderPanel status="Open the Audio Counter to count catches live from the mic." />
    ),
  },
  {
    id: "cards",
    label: "Juggling Cards",
    to: "/apps/cards",
    Icon: CardsThreeIcon,
    description: "Create juggling patterns using cards.",
    pageDescription:
      "Build multiplex juggling patterns from Butler-Choi-Kim-Seo cards, or import a siteswap to see its cards.",
    page: <JugglingCardsPanel />,
  },
  {
    id: "tricks",
    label: "Trick Library",
    to: "/apps/tricks",
    Icon: BookOpenIcon,
    description: "Create and organize your tricks.",
    pageDescription: "Keep track of your trick inventory and the tricks you are learning.",
    page: <TrickLibraryPanel />,
  },
  {
    id: "lists",
    label: "Trick Lists",
    to: "/apps/lists",
    Icon: ListBulletsIcon,
    description: "Collect tricks into ordered lists, and browse built-in ones.",
    pageDescription:
      "Collect tricks into ordered lists you can keep private or share, and browse the built-in lists such as the Library of Juggling.",
    page: <TrickListsPanel />,
  },
  {
    id: "practice-log",
    label: "Practice Log",
    to: "/apps/practice-log",
    Icon: TargetIcon,
    description: "Log practice attempts, track goals, and see your progress.",
    pageDescription: "Log practice sessions and attempts, track goals per trick, and see personal records.",
    page: <PracticeLogPanel />,
  },
  {
    id: "projects",
    label: "Projects",
    to: "/apps/projects",
    Icon: FolderSimpleIcon,
    description: "Group goals into projects and track how close you are.",
    pageDescription:
      "Group goals into projects. A project is done once all its goals are; the bar shows both the goals achieved and how far along you are on the rest.",
    page: <ProjectsPanel />,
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
    pageDescription: "Swiss postal codes that are valid siteswaps. Collect them all!",
    page: <PlzSiteswapsPanel />,
  },
  {
    id: "animator",
    label: "Graph Animator",
    to: "/apps/animator",
    Icon: FilmSlateIcon,
    description: "Preview and export a state-graph walk animation.",
    pageDescription:
      "Preview and export a state-graph walk animation for a siteswap pattern.",
    page: <AnimatorPanel />,
  },
  {
    id: "pattern-animator",
    label: "Pattern Animator (proto)",
    to: "/apps/pattern-animator",
    Icon: FilmSlateIcon,
    description: "3D juggler animation engine prototype -- dev harness, not production.",
    pageDescription:
      "3D juggler animation engine prototype (docs/ANIMATOR_WORKPLAN.md M0/M3 dev harness).",
    page: <PatternAnimatorHarness />,
    fullBleed: true,
  },
];
