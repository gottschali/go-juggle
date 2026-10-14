import { apiDocsUrl } from "./api/client";
import { AnimatorIcon, ExperimentalIcon, ApiDocsIcon, AudioCounterIcon, DashboardIcon, DiagramIcon, ExplorerIcon, GeneratorIcon, JugglingCardsIcon, MatrixIcon, MountainsIcon, PlzIcon, PracticeIcon, PracticeLogIcon, ProjectsIcon, SiteswapInfoIcon, SiteswapToolsIcon, StateGraphIcon, TrainerIcon, TrickLibraryIcon, TrickListsIcon, type Icon } from "./icons";
import type { ReactNode } from "react";
import { AnimatorPanel } from "./components/AnimatorPanel";
import { AudioCounterPanel } from "./components/AudioCounterPanel";
import { JugglingCardsPanel } from "./components/JugglingCardsPanel";
import { MountainSiteswapsPanel } from "./components/MountainSiteswapsPanel";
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
  /** Shorter label for the navigation, where the group already gives context. */
  navLabel?: string;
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
  /**
   * Sub-routes rendering the same page, relative to `to`, e.g. ":trickId"
   * for a trick's own page; the page reads the parameter.
   */
  subRoutes?: string[];
  /** Dashboard card content when it differs from `page` (e.g. a compact view). */
  panel?: ReactNode;
}

/** The home/dashboard entry. Shown in the nav, but not as a dashboard card. */
export const dashboardLink: AppMeta = {
  id: "dashboard",
  label: "Dashboard",
  to: "/",
  Icon: DashboardIcon,
  description: "Overview of all the mini apps.",
};

/** The siteswap tools, in navigation order. */
export const siteswapTools: AppMeta[] = [
  {
    id: "info",
    label: "Siteswap Info",
    navLabel: "Info",
    to: "/apps/info",
    Icon: SiteswapInfoIcon,
    description: "Inspect siteswap properties and validation details.",
    pageDescription: "Analyze siteswap patterns, computed locally in your browser.",
    page: <SiteswapInfoPanel />,
    panel: <SiteswapInfoPanel compact />,
  },
  {
    id: "generator",
    label: "Siteswap Generator",
    navLabel: "Generator",
    to: "/apps/generator",
    Icon: GeneratorIcon,
    description: "Generate siteswap patterns from constraints.",
    pageDescription: "Generate siteswap patterns from constraints, computed locally in your browser.",
    page: <SiteswapGeneratorPanel />,
  },
  {
    id: "graph",
    label: "Siteswap Graph",
    navLabel: "Graph",
    to: "/apps/graph",
    Icon: StateGraphIcon,
    description: "Render a state graph for a props/height configuration.",
    pageDescription: "Render the full state graph for a props/height configuration.",
    page: <SiteswapGraphPanel />,
  },
  {
    id: "diagram",
    label: "Siteswap Diagram",
    navLabel: "Diagram",
    to: "/apps/diagram",
    Icon: DiagramIcon,
    description: "Generate transition tables.",
    pageDescription:
      "Explore the state-transition diagram: highlight a siteswap's path or walk the corridors to discover patterns.",
    page: <SiteswapDiagramPanel />,
  },
  {
    id: "matrix",
    label: "Siteswap Matrix",
    navLabel: "Matrix",
    to: "/apps/matrix",
    Icon: MatrixIcon,
    description: "Pick a pattern from a matrix.",
    pageDescription:
      "Pick a pattern by highlighting one cell per column (Probert's matrix).",
    page: <SiteswapMatrixPanel />,
  },
  {
    id: "explorer",
    label: "Siteswap Explorer",
    navLabel: "Explorer",
    to: "/apps/explorer",
    Icon: ExplorerIcon,
    description: "Build new patterns by swapping landing sites.",
    pageDescription:
      "Build new patterns by swapping landing sites, derive any target, and map the pattern graph.",
    page: <SiteswapExplorerPanel />,
  },
  {
    id: "cards",
    label: "Juggling Cards",
    navLabel: "Juggling Cards",
    to: "/apps/cards",
    Icon: JugglingCardsIcon,
    description: "Create juggling patterns using cards.",
    pageDescription:
      "Build multiplex juggling patterns from Butler-Choi-Kim-Seo cards, or import a siteswap to see its cards.",
    page: <JugglingCardsPanel />,
  },
];

/** The practice apps, in navigation order. */
export const practiceApps: AppMeta[] = [
  {
    id: "practice-log",
    label: "Practice Log",
    navLabel: "Practice Log",
    to: "/apps/practice-log",
    Icon: PracticeLogIcon,
    description: "Plan sessions, log practice attempts, and see your progress.",
    pageDescription:
      "Plan what to practise and keep routines you run again, log practice sessions and attempts, and let spaced repetition say which tricks are due.",
    subRoutes: ["sessions/:sessionId", "plans/:planId", "templates/:templateId"],
    page: <PracticeLogPanel />,
  },
  {
    id: "tricks",
    label: "Trick Library",
    navLabel: "Trick Library",
    to: "/apps/tricks",
    Icon: TrickLibraryIcon,
    description: "Create and organize your tricks.",
    pageDescription: "Keep track of your trick inventory and the tricks you are learning.",
    subRoutes: [":trickId"],
    page: <TrickLibraryPanel />,
  },
  {
    id: "lists",
    label: "Trick Lists",
    navLabel: "Trick Lists",
    to: "/apps/lists",
    Icon: TrickListsIcon,
    description: "Collect tricks into ordered lists, and browse built-in ones.",
    pageDescription:
      "Collect tricks into ordered lists you can keep private or share, and browse the built-in lists such as the Library of Juggling.",
    subRoutes: [":listId"],
    page: <TrickListsPanel />,
  },
  {
    id: "projects",
    label: "Projects",
    navLabel: "Projects",
    to: "/apps/projects",
    Icon: ProjectsIcon,
    description: "Group goals into projects and track how close you are.",
    pageDescription:
      "Group goals into projects. A project is done once all its goals are; the bar shows both the goals achieved and how far along you are on the rest.",
    subRoutes: [":projectId"],
    page: <ProjectsPanel />,
  },
  {
    id: "trainer",
    label: "Siteswap Trainer",
    navLabel: "Trainer",
    to: "/apps/trainer",
    Icon: TrainerIcon,
    description: "Practise a pattern as a sliding reel of throws.",
    pageDescription:
      "Practise a pattern as a sliding reel of throws with adjustable tempo and an optional metronome.",
    page: <SiteswapTrainerPanel />,
  },
];

/** The mini apps with a dashboard card, in navigation order. */
export const apps: AppMeta[] = [...siteswapTools, ...practiceApps];

/**
 * Experimental mini apps, shown in the navigation under a "Dev" group but
 * without a dashboard card.
 */
export const devApps: AppMeta[] = [
  {
    id: "audio",
    label: "Audio Counter",
    navLabel: "Audio Counter",
    to: "/apps/audio",
    Icon: AudioCounterIcon,
    description: "Count juggling catches in real time from the microphone.",
    pageDescription:
      "Counts juggling catches in real time from the microphone. Grant mic access and start juggling; the tracker locks onto the rhythm and keeps counting through quiet catches.",
    page: <AudioCounterPanel />,
    panel: (
      <PlaceholderPanel status="Open the Audio Counter to count catches live from the mic." />
    ),
  },
  {
    id: "pattern-animator",
    label: "Pattern Animator (proto)",
    navLabel: "Pattern Animator",
    to: "/apps/pattern-animator",
    Icon: AnimatorIcon,
    description: "3D juggler animation engine prototype -- dev harness, not production.",
    pageDescription:
      "3D juggler animation engine prototype: the development harness for the animator packages.",
    page: <PatternAnimatorHarness />,
    fullBleed: true,
  },
  {
    id: "plz",
    label: "PLZ Siteswaps",
    navLabel: "PLZ Siteswaps",
    to: "/apps/plz",
    Icon: PlzIcon,
    description: "Swiss postal codes that are valid siteswaps.",
    pageDescription: "Swiss postal codes that are valid siteswaps. Collect them all!",
    page: <PlzSiteswapsPanel />,
  },
  {
    id: "mountains",
    label: "Mountain Siteswaps",
    navLabel: "Mountain Siteswaps",
    to: "/apps/mountains",
    Icon: MountainsIcon,
    description: "Swiss mountains whose height is a valid siteswap.",
    pageDescription: "Swiss mountains whose height in metres is a valid siteswap.",
    page: <MountainSiteswapsPanel />,
  },
  {
    id: "animator",
    label: "Graph Animator",
    navLabel: "Graph Animator",
    to: "/apps/animator",
    Icon: AnimatorIcon,
    description: "Preview and export a state-graph walk animation.",
    pageDescription:
      "Preview and export a state-graph walk animation for a siteswap pattern.",
    page: <AnimatorPanel />,
  },
];

/** A link out of the SPA, shown in the navigation next to the mini apps. */
export interface ExternalLink {
  id: string;
  label: string;
  href: string;
  Icon: Icon;
}

export type NavItem = AppMeta | ExternalLink;

export const isExternalLink = (item: NavItem): item is ExternalLink => "href" in item;

/** A collapsible section of the navigation. */
export interface NavGroup {
  id: string;
  label: string;
  Icon: Icon;
  /** Expanded on first load; a group holding the current page always is. */
  defaultOpened: boolean;
  items: NavItem[];
}

export const navGroups: NavGroup[] = [
  { id: "tools", label: "Siteswap Tools", Icon: SiteswapToolsIcon, defaultOpened: true, items: siteswapTools },
  { id: "practice", label: "Practice", Icon: PracticeIcon, defaultOpened: true, items: practiceApps },
  {
    id: "dev",
    label: "Dev",
    Icon: ExperimentalIcon,
    defaultOpened: false,
    items: [{ id: "api-docs", label: "API Docs", href: apiDocsUrl, Icon: ApiDocsIcon }, ...devApps],
  },
];
