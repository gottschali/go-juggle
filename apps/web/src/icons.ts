// The app's icons, under names that say what they mean rather than what
// they show, so the same meaning always gets the same picture: DeleteIcon
// everywhere something is deleted, PrivateIcon wherever something is
// private, ... Components import icons from here only (a lint rule
// enforces it); to use a new Phosphor icon, add it below under a semantic
// name. Each one comes from its own module so the bundle only carries
// the icons actually used.

import type { Icon } from '@phosphor-icons/react'
import { AndroidLogoIcon } from '@phosphor-icons/react/dist/icons/AndroidLogo'
import { AppleLogoIcon } from '@phosphor-icons/react/dist/icons/AppleLogo'
import { BookOpenIcon } from '@phosphor-icons/react/dist/icons/BookOpen'
import { BirdIcon } from '@phosphor-icons/react/dist/icons/Bird'
import { BugIcon } from '@phosphor-icons/react/dist/icons/Bug'
import { EyeIcon } from '@phosphor-icons/react/dist/icons/Eye'
import { InfoIcon } from '@phosphor-icons/react/dist/icons/Info'
import { LightbulbIcon } from '@phosphor-icons/react/dist/icons/Lightbulb'
import { WarningIcon } from '@phosphor-icons/react/dist/icons/Warning'
import { WarningCircleIcon } from '@phosphor-icons/react/dist/icons/WarningCircle'
import { WarningOctagonIcon } from '@phosphor-icons/react/dist/icons/WarningOctagon'
import { VideoCameraIcon } from '@phosphor-icons/react/dist/icons/VideoCamera'
import { cameraViewIcon, FrontFigureIcon, SideFigureIcon } from './components/CameraViewIcons'
import { CompassIcon } from '@phosphor-icons/react/dist/icons/Compass'
import { FireIcon } from '@phosphor-icons/react/dist/icons/Fire'
import { GoogleChromeLogoIcon } from '@phosphor-icons/react/dist/icons/GoogleChromeLogo'
import { HeartIcon } from '@phosphor-icons/react/dist/icons/Heart'
import { LightningIcon } from '@phosphor-icons/react/dist/icons/Lightning'
import { ListBulletsIcon } from '@phosphor-icons/react/dist/icons/ListBullets'
import { NumberThreeIcon } from '@phosphor-icons/react/dist/icons/NumberThree'
import { NumberCircleZeroIcon } from '@phosphor-icons/react/dist/icons/NumberCircleZero'
import { NumberCircleOneIcon } from '@phosphor-icons/react/dist/icons/NumberCircleOne'
import { NumberCircleTwoIcon } from '@phosphor-icons/react/dist/icons/NumberCircleTwo'
import { NumberCircleThreeIcon } from '@phosphor-icons/react/dist/icons/NumberCircleThree'
import { NumberCircleFourIcon } from '@phosphor-icons/react/dist/icons/NumberCircleFour'
import { NumberCircleFiveIcon } from '@phosphor-icons/react/dist/icons/NumberCircleFive'
import { NumberCircleSixIcon } from '@phosphor-icons/react/dist/icons/NumberCircleSix'
import { NumberCircleSevenIcon } from '@phosphor-icons/react/dist/icons/NumberCircleSeven'
import { NumberCircleEightIcon } from '@phosphor-icons/react/dist/icons/NumberCircleEight'
import { NumberCircleNineIcon } from '@phosphor-icons/react/dist/icons/NumberCircleNine'
import { SparkleIcon } from '@phosphor-icons/react/dist/icons/Sparkle'
import { StarIcon } from '@phosphor-icons/react/dist/icons/Star'
import { TargetIcon } from '@phosphor-icons/react/dist/icons/Target'
import { TrophyIcon } from '@phosphor-icons/react/dist/icons/Trophy'
import { TriangleIcon } from '@phosphor-icons/react/dist/icons/Triangle'
import { UsersThreeIcon } from '@phosphor-icons/react/dist/icons/UsersThree'
import { WatchIcon } from '@phosphor-icons/react/dist/icons/Watch'
import { WindowsLogoIcon } from '@phosphor-icons/react/dist/icons/WindowsLogo'
import { FirefoxIcon } from './components/FirefoxIcon'
import {
  BallPropIcon,
  BouncePropIcon,
  ClubPropIcon,
  DiaboloPropIcon,
  HoopPropIcon,
  PlatePropIcon,
  PoiPropIcon,
  RingPropIcon,
} from './components/PropIcons'
import type { PropKind } from './lib/props'

export type { Icon, IconProps } from '@phosphor-icons/react'

// Actions
export { PlusIcon as AddIcon } from '@phosphor-icons/react/dist/icons/Plus'
export { MinusIcon as CloseAddFormIcon } from '@phosphor-icons/react/dist/icons/Minus'
/** Takes beats off a sequence, such as a passing interface. */
export { MinusIcon as ShortenIcon } from '@phosphor-icons/react/dist/icons/Minus'
export { PencilSimpleIcon as EditIcon } from '@phosphor-icons/react/dist/icons/PencilSimple'
export { TrashIcon as DeleteIcon } from '@phosphor-icons/react/dist/icons/Trash'
export { XIcon as RemoveIcon } from '@phosphor-icons/react/dist/icons/X'
export { CheckIcon as DoneIcon } from '@phosphor-icons/react/dist/icons/Check'
export { CopyIcon } from '@phosphor-icons/react/dist/icons/Copy'
export { FloppyDiskIcon as SaveIcon } from '@phosphor-icons/react/dist/icons/FloppyDisk'
export { ArrowCounterClockwiseIcon as ResetIcon } from '@phosphor-icons/react/dist/icons/ArrowCounterClockwise'
export { EraserIcon as ClearIcon } from '@phosphor-icons/react/dist/icons/Eraser'
export { MagnifyingGlassIcon as SearchIcon } from '@phosphor-icons/react/dist/icons/MagnifyingGlass'
export { FunnelIcon as FilterIcon } from '@phosphor-icons/react/dist/icons/Funnel'
export { ShareNetworkIcon as ShareIcon } from '@phosphor-icons/react/dist/icons/ShareNetwork'
export { ExportIcon } from '@phosphor-icons/react/dist/icons/Export'
export { DownloadSimpleIcon as DownloadIcon } from '@phosphor-icons/react/dist/icons/DownloadSimple'
export { UploadSimpleIcon as UploadIcon } from '@phosphor-icons/react/dist/icons/UploadSimple'
export { ImageSquareIcon as ListHeaderImageIcon } from '@phosphor-icons/react/dist/icons/ImageSquare'
export { PrinterIcon as PrintIcon } from '@phosphor-icons/react/dist/icons/Printer'
export { KeyboardIcon } from '@phosphor-icons/react/dist/icons/Keyboard'
export { RowsIcon as JugglerRowsIcon } from '@phosphor-icons/react/dist/icons/Rows'
export { TextboxIcon as PlainTextIcon } from '@phosphor-icons/react/dist/icons/Textbox'
export { GearSixIcon as SettingsIcon } from '@phosphor-icons/react/dist/icons/GearSix'
export { DotsSixVerticalIcon as DragHandleIcon } from '@phosphor-icons/react/dist/icons/DotsSixVertical'
export { ArrowLeftIcon as BackIcon } from '@phosphor-icons/react/dist/icons/ArrowLeft'
export { CaretUpIcon as MoveUpIcon } from '@phosphor-icons/react/dist/icons/CaretUp'
export { CaretDownIcon as MoveDownIcon } from '@phosphor-icons/react/dist/icons/CaretDown'
export { CaretDownIcon as DropdownIcon } from '@phosphor-icons/react/dist/icons/CaretDown'
export { ArrowUpIcon as CardUpIcon } from '@phosphor-icons/react/dist/icons/ArrowUp'
export { ArrowUpIcon as SwipeUpIcon } from '@phosphor-icons/react/dist/icons/ArrowUp'
/** A list shown as cards to swipe through one at a time (TrickSwipeView). */
export { CardsThreeIcon as SwipeViewIcon } from '@phosphor-icons/react/dist/icons/CardsThree'
/** Liking a trick in the swipe view: saving it to the user's library. */
export { HeartIcon as SaveTrickIcon } from '@phosphor-icons/react/dist/icons/Heart'
export { ArrowDownIcon as CardDownIcon } from '@phosphor-icons/react/dist/icons/ArrowDown'
export { ArrowsInLineVerticalIcon as CollapseIcon } from '@phosphor-icons/react/dist/icons/ArrowsInLineVertical'
export { CornersOutIcon as FullscreenIcon } from '@phosphor-icons/react/dist/icons/CornersOut'
export { CornersInIcon as ExitFullscreenIcon } from '@phosphor-icons/react/dist/icons/CornersIn'
export { SortAscendingIcon } from '@phosphor-icons/react/dist/icons/SortAscending'
export { SortDescendingIcon } from '@phosphor-icons/react/dist/icons/SortDescending'
export { SortAscendingIcon as SortIcon } from '@phosphor-icons/react/dist/icons/SortAscending'

// Playback and recording
export { PlayIcon } from '@phosphor-icons/react/dist/icons/Play'
export { PauseIcon } from '@phosphor-icons/react/dist/icons/Pause'
export { StopIcon } from '@phosphor-icons/react/dist/icons/Stop'
export { RecordIcon } from '@phosphor-icons/react/dist/icons/Record'
// A practice session's state: recording while it runs, paused, stopped once ended.
export { RecordIcon as SessionOngoingIcon } from '@phosphor-icons/react/dist/icons/Record'
export { PauseIcon as SessionPausedIcon } from '@phosphor-icons/react/dist/icons/Pause'
export { CaretLeftIcon as FrameBackIcon } from '@phosphor-icons/react/dist/icons/CaretLeft'
export { CaretRightIcon as FrameForwardIcon } from '@phosphor-icons/react/dist/icons/CaretRight'
export { SkipBackIcon as BeatBackIcon } from '@phosphor-icons/react/dist/icons/SkipBack'
export { SkipForwardIcon as BeatForwardIcon } from '@phosphor-icons/react/dist/icons/SkipForward'

// Status
export { CheckCircleIcon as ValidIcon } from '@phosphor-icons/react/dist/icons/CheckCircle'
export { CheckCircleIcon as CompletedIcon } from '@phosphor-icons/react/dist/icons/CheckCircle'
export { ArrowRightIcon as NextUpIcon } from '@phosphor-icons/react/dist/icons/ArrowRight'
export { CheckIcon as SupportedIcon } from '@phosphor-icons/react/dist/icons/Check'
export { XIcon as UnsupportedIcon } from '@phosphor-icons/react/dist/icons/X'
/** A yes/no fact of a pattern, Prime: yes. */
export { CheckIcon as YesIcon } from '@phosphor-icons/react/dist/icons/Check'
export { XIcon as NoIcon } from '@phosphor-icons/react/dist/icons/X'
export { SealWarningIcon as InvalidIcon } from '@phosphor-icons/react/dist/icons/SealWarning'
export { WarningIcon } from '@phosphor-icons/react/dist/icons/Warning'
export { InfoIcon as NoticeIcon } from '@phosphor-icons/react/dist/icons/Info'
// Sync (ADR 0004): a write kept on this device until the server has it
export { WifiSlashIcon as OfflineIcon } from '@phosphor-icons/react/dist/icons/WifiSlash'
export { CloudArrowUpIcon as PendingSyncIcon } from '@phosphor-icons/react/dist/icons/CloudArrowUp'
export { CloudWarningIcon as SyncFailedIcon } from '@phosphor-icons/react/dist/icons/CloudWarning'
/** The header's bell: notices waiting to be seen (a new version, a practice reminder, an announcement). */
export { BellIcon as NotificationsIcon } from '@phosphor-icons/react/dist/icons/Bell'
/** News the admins announced to everyone, in the header's notifications. */
export { MegaphoneIcon as AnnouncementIcon } from '@phosphor-icons/react/dist/icons/Megaphone'
export { ShieldCheckIcon as PrivacyIcon } from '@phosphor-icons/react/dist/icons/ShieldCheck'
export { FlaskIcon as ExperimentalIcon } from '@phosphor-icons/react/dist/icons/Flask'

// Opening a pattern in another app
export { ArrowSquareOutIcon as OpenInIcon } from '@phosphor-icons/react/dist/icons/ArrowSquareOut'

// Sharing and visibility
export { LockIcon as PrivateIcon } from '@phosphor-icons/react/dist/icons/Lock'
export { GlobeIcon as PublicIcon } from '@phosphor-icons/react/dist/icons/Globe'
export { UsersIcon as FollowersIcon } from '@phosphor-icons/react/dist/icons/Users'
export { GitForkIcon as ForkIcon } from '@phosphor-icons/react/dist/icons/GitFork'
export { BookmarkSimpleIcon as SaveToListIcon } from '@phosphor-icons/react/dist/icons/BookmarkSimple'

// Account
export { UserIcon as GuestIcon } from '@phosphor-icons/react/dist/icons/User'
export { UserCircleIcon as AccountIcon } from '@phosphor-icons/react/dist/icons/UserCircle'
export { UserIcon as ProfileIcon } from '@phosphor-icons/react/dist/icons/User'
export { SignOutIcon as LogOutIcon } from '@phosphor-icons/react/dist/icons/SignOut'
export { AirTrafficControlIcon as AdminIcon } from '@phosphor-icons/react/dist/icons/AirTrafficControl'
export { ProhibitIcon as BanIcon } from '@phosphor-icons/react/dist/icons/Prohibit'
export { KeyIcon as PasswordIcon } from '@phosphor-icons/react/dist/icons/Key'
export { FingerprintIcon as PasskeyIcon } from '@phosphor-icons/react/dist/icons/Fingerprint'
/** The development build's tools in the header (switching accounts). */
export { BugIcon as DebugIcon } from '@phosphor-icons/react/dist/icons/Bug'
export { DotsThreeVerticalIcon as MoreIcon } from '@phosphor-icons/react/dist/icons/DotsThreeVertical'

// Practice
export { HashIcon as CatchesIcon } from '@phosphor-icons/react/dist/icons/Hash'
export { WatchIcon as DurationIcon } from '@phosphor-icons/react/dist/icons/Watch'
/** A smartwatch, as the watch integration shows it. */
export { WatchIcon as SmartwatchIcon } from '@phosphor-icons/react/dist/icons/Watch'
// A trick's tempo: catches per unit of time, which converts one metric into the other.
export { GaugeIcon as RateIcon } from '@phosphor-icons/react/dist/icons/Gauge'
export { TimerIcon } from '@phosphor-icons/react/dist/icons/Timer'
// A trick's progress over time (#276): its chart, and a record that has stopped moving.
export { ChartLineUpIcon as ProgressionIcon } from '@phosphor-icons/react/dist/icons/ChartLineUp'
export { ArrowsHorizontalIcon as PlateauIcon } from '@phosphor-icons/react/dist/icons/ArrowsHorizontal'
// The full-screen practice timer, for logging run after run on a phone.
export { FlowerLotusIcon as ZenIcon } from '@phosphor-icons/react/dist/icons/FlowerLotus'
// Stepping through a session's plan, one trick at a time.
export { CaretLeftIcon as PreviousIcon } from '@phosphor-icons/react/dist/icons/CaretLeft'
export { CaretRightIcon as NextIcon } from '@phosphor-icons/react/dist/icons/CaretRight'
export { ClockIcon as StaleIcon } from '@phosphor-icons/react/dist/icons/Clock'
export { BellSimpleZIcon as SnoozeIcon } from '@phosphor-icons/react/dist/icons/BellSimpleZ'
export { FireIcon as StreakIcon } from '@phosphor-icons/react/dist/icons/Fire'
export { TargetIcon as GoalIcon } from '@phosphor-icons/react/dist/icons/Target'
export { CheckIcon as AchievedIcon } from '@phosphor-icons/react/dist/icons/Check'
/** A milestone: a goal that matters much more than the others. */
export { TrophyIcon as MilestoneIcon } from '@phosphor-icons/react/dist/icons/Trophy'
export { NotePencilIcon as CustomGoalIcon } from '@phosphor-icons/react/dist/icons/NotePencil'
export { ArrowUUpLeftIcon as UndoIcon } from '@phosphor-icons/react/dist/icons/ArrowUUpLeft'
/** Ten props or more: PropCountIcon draws up to nine, and past that just "many". */
export { AsteriskIcon as ManyPropsIcon } from '@phosphor-icons/react/dist/icons/Asterisk'

// Practice plans, criteria, and spaced repetition
export { ClipboardTextIcon as PlanIcon } from '@phosphor-icons/react/dist/icons/ClipboardText'
export { YoutubeLogoIcon as YouTubeIcon } from '@phosphor-icons/react/dist/icons/YoutubeLogo'
export { InstagramLogoIcon as InstagramIcon } from '@phosphor-icons/react/dist/icons/InstagramLogo'
export { ClipboardIcon as PasteIcon } from '@phosphor-icons/react/dist/icons/Clipboard'
export { QueueIcon as UpNextIcon } from '@phosphor-icons/react/dist/icons/Queue'
export { CalendarPlusIcon as ScheduleIcon } from '@phosphor-icons/react/dist/icons/CalendarPlus'
/** When a trick's review comes around. */
export { CalendarBlankIcon as DueIcon } from '@phosphor-icons/react/dist/icons/CalendarBlank'
/** A plan whose day has passed unused. */
export { CalendarXIcon as OverdueIcon } from '@phosphor-icons/react/dist/icons/CalendarX'
export { BlueprintIcon as TemplateIcon } from '@phosphor-icons/react/dist/icons/Blueprint'
export { StampIcon as StampTemplateIcon } from '@phosphor-icons/react/dist/icons/Stamp'
export { ArrowsClockwiseIcon as ReviewIcon } from '@phosphor-icons/react/dist/icons/ArrowsClockwise'
export { CircleDashedIcon as ReviewSlotIcon } from '@phosphor-icons/react/dist/icons/CircleDashed'
/** The bar a trick is held to: its practice criterion, or a plan entry's override. */
export { RulerIcon as BarIcon } from '@phosphor-icons/react/dist/icons/Ruler'
export { BellRingingIcon as AlarmIcon } from '@phosphor-icons/react/dist/icons/BellRinging'
export { NoteIcon as PlanNoteIcon } from '@phosphor-icons/react/dist/icons/Note'
/** A plan entry practised as a pyramid (#556): many short runs up to one long one. */
export { PyramidIcon } from './components/PyramidIcon'
/** A pyramid rep made, and one dropped. */
export { CheckIcon as MadeRepIcon } from '@phosphor-icons/react/dist/icons/Check'
export { XIcon as DroppedRepIcon } from '@phosphor-icons/react/dist/icons/X'
export { NoteIcon as ListNoteIcon } from '@phosphor-icons/react/dist/icons/Note'
/** Taken out of review, the way a banned account is out of the app. */
export { ProhibitIcon as ExcludeIcon } from '@phosphor-icons/react/dist/icons/Prohibit'
export { MetronomeIcon } from '@phosphor-icons/react/dist/icons/Metronome'
export { MicrophoneIcon } from '@phosphor-icons/react/dist/icons/Microphone'

// Views
export { TableIcon as TableViewIcon } from '@phosphor-icons/react/dist/icons/Table'
export { SquaresFourIcon as CardsViewIcon } from '@phosphor-icons/react/dist/icons/SquaresFour'
export { ListIcon as ListViewIcon } from '@phosphor-icons/react/dist/icons/List'
export { ListBulletsIcon as OpenAsListIcon } from '@phosphor-icons/react/dist/icons/ListBullets'
export { ListBulletsIcon as DefaultListIcon } from '@phosphor-icons/react/dist/icons/ListBullets'
export { CodeIcon } from '@phosphor-icons/react/dist/icons/Code'

// Tricks
export { TreeStructureIcon as GraphViewIcon } from '@phosphor-icons/react/dist/icons/TreeStructure'
export { GraphIcon as TrickGraphIcon } from '@phosphor-icons/react/dist/icons/Graph'
export { TagIcon } from '@phosphor-icons/react/dist/icons/Tag'
export { PaletteIcon as ColorIcon } from '@phosphor-icons/react/dist/icons/Palette'
export { HandPalmIcon as HandSideIcon } from '@phosphor-icons/react/dist/icons/HandPalm'
export { GitMergeIcon as MergeIcon } from '@phosphor-icons/react/dist/icons/GitMerge'
export { ArrowsLeftRightIcon as UseCommunityVersionIcon } from '@phosphor-icons/react/dist/icons/ArrowsLeftRight'

// About
export { InfoIcon as AboutIcon } from '@phosphor-icons/react/dist/icons/Info'
/** Beside a field's label: its explanation, in a tooltip (FieldLabel). */
export { InfoIcon as HintIcon } from '@phosphor-icons/react/dist/icons/Info'
export { NewspaperIcon as ChangelogIcon } from '@phosphor-icons/react/dist/icons/Newspaper'
/** Supporting Go Juggle on Ko-fi. */
export { CoffeeIcon as DonateIcon } from '@phosphor-icons/react/dist/icons/Coffee'

// Blog
export { ArticleIcon as BlogIcon } from '@phosphor-icons/react/dist/icons/Article'
/** A post listed before the others. */
export { PushPinIcon as PinnedIcon } from '@phosphor-icons/react/dist/icons/PushPin'
/** How long a post takes to read. */
export { ClockIcon as ReadingTimeIcon } from '@phosphor-icons/react/dist/icons/Clock'
/** A post only the dev server shows: a draft, or one published on a day to come. */
export { PencilSimpleLineIcon as DraftIcon } from '@phosphor-icons/react/dist/icons/PencilSimpleLine'
export { BracketsCurlyIcon as JifIcon } from '@phosphor-icons/react/dist/icons/BracketsCurly'
export { HeartIcon as LoveIcon } from '@phosphor-icons/react/dist/icons/Heart'
// How Go Juggle is built: with AI assistance, reviewed by people
export { RobotIcon as AiAssistedIcon } from '@phosphor-icons/react/dist/icons/Robot'
// Go Juggle's tools in an AI assistant, over MCP
export { PlugsConnectedIcon as AiIntegrationIcon } from '@phosphor-icons/react/dist/icons/PlugsConnected'
/** A life left in a hardcore game run. */
export { HeartIcon as LifeIcon } from '@phosphor-icons/react/dist/icons/Heart'
export { SignpostIcon as TourIcon } from '@phosphor-icons/react/dist/icons/Signpost'

// Siteswap tools
export { ArrowsLeftRightIcon as SwapSitesIcon } from '@phosphor-icons/react/dist/icons/ArrowsLeftRight'
export { SparkleIcon as FillIcon } from '@phosphor-icons/react/dist/icons/Sparkle'

// The pattern animator's controls
export { SpeedometerIcon as SpeedIcon } from '@phosphor-icons/react/dist/icons/Speedometer'
export { HandGrabbingIcon as DwellIcon } from '@phosphor-icons/react/dist/icons/HandGrabbing'
export { StackIcon as LayersIcon } from '@phosphor-icons/react/dist/icons/Stack'
// Phosphor's brush alone doesn't say what is painted, so this one is drawn.
export { TrailsIcon } from './components/TrailsIcon'
export { CrosshairIcon as ResetCameraIcon } from '@phosphor-icons/react/dist/icons/Crosshair'
// The animator's expert panels: the events on a timeline, a clip beside the animation.
export { ChartBarHorizontalIcon as TimelineIcon } from '@phosphor-icons/react/dist/icons/ChartBarHorizontal'
export { SquareSplitHorizontalIcon as CompareClipIcon } from '@phosphor-icons/react/dist/icons/SquareSplitHorizontal'
export { LinkSimpleIcon as ClipLinkIcon } from '@phosphor-icons/react/dist/icons/LinkSimple'
// The animator's camera views: what the camera sees, with a camera in the corner.
export const FrontViewIcon = cameraViewIcon('FrontViewIcon', FrontFigureIcon, VideoCameraIcon)
export const SideViewIcon = cameraViewIcon('SideViewIcon', SideFigureIcon, VideoCameraIcon)
export const JugglersViewIcon = cameraViewIcon('JugglersViewIcon', EyeIcon, VideoCameraIcon)
export const FrogViewIcon = cameraViewIcon('FrogViewIcon', BugIcon, VideoCameraIcon)
export const BirdViewIcon = cameraViewIcon('BirdViewIcon', BirdIcon, VideoCameraIcon)
export { ArrowsCounterClockwiseIcon as ReverseModifierIcon } from '@phosphor-icons/react/dist/icons/ArrowsCounterClockwise'
export { ArrowBendRightDownIcon as CrossunderMoveIcon } from '@phosphor-icons/react/dist/icons/ArrowBendRightDown'
export { ArrowLineUpIcon as MiddlecolumnMoveIcon } from '@phosphor-icons/react/dist/icons/ArrowLineUp'
export { ArrowBendRightUpIcon as CrossoverMoveIcon } from '@phosphor-icons/react/dist/icons/ArrowBendRightUp'
export { ArrowLineDownIcon as SlamMoveIcon } from '@phosphor-icons/react/dist/icons/ArrowLineDown'
export { HandTapIcon as TapMoveIcon } from '@phosphor-icons/react/dist/icons/HandTap'
export { HandSwipeLeftIcon as DragMoveIcon } from '@phosphor-icons/react/dist/icons/HandSwipeLeft'
export { ArrowsSplitIcon as SplitMoveIcon } from '@phosphor-icons/react/dist/icons/ArrowsSplit'
export { CircleIcon as CircleMoveIcon } from '@phosphor-icons/react/dist/icons/Circle'
export { CircleDashedIcon as CircleroundMoveIcon } from '@phosphor-icons/react/dist/icons/CircleDashed'
export { HandDepositIcon as HandoverMoveIcon } from '@phosphor-icons/react/dist/icons/HandDeposit'
export { HandArrowUpIcon as PeakcatchMoveIcon } from '@phosphor-icons/react/dist/icons/HandArrowUp'
export { ArrowUUpLeftIcon as BehindbackMoveIcon } from '@phosphor-icons/react/dist/icons/ArrowUUpLeft'
export { InfinityIcon as MillsthrowMoveIcon } from '@phosphor-icons/react/dist/icons/Infinity'
export { SwapIcon as SwitcharmsMoveIcon } from '@phosphor-icons/react/dist/icons/Swap'
export { ArrowsDownUpIcon as ArmswapMoveIcon } from '@phosphor-icons/react/dist/icons/ArrowsDownUp'
export { IntersectIcon as WimpyMoveIcon } from '@phosphor-icons/react/dist/icons/Intersect'
export { ArrowCounterClockwiseIcon as ReverseThrowMoveIcon } from '@phosphor-icons/react/dist/icons/ArrowCounterClockwise'
export { ArrowArcRightIcon as OutsideMoveIcon } from '@phosphor-icons/react/dist/icons/ArrowArcRight'
export { PathIcon as ThrowMovesIcon } from '@phosphor-icons/react/dist/icons/Path'
export { ShuffleIcon as CrossedArmsModifierIcon } from '@phosphor-icons/react/dist/icons/Shuffle'
export { BroomIcon as SimplifyIcon } from '@phosphor-icons/react/dist/icons/Broom'

// The glossary's concepts: a term's `icon` (src/content/glossary) names one
// of these, shown in its tooltip, on its page and its Lexicon card. The
// build looks each up by its own export line. Phosphor lacks most of them,
// so those are drawn in its style.
export { StateIcon } from './components/ConceptIcons'
export { GroundStateIcon } from './components/ConceptIcons'
export { ExcitedIcon } from './components/ConceptIcons'
export { TransitionIcon } from './components/ConceptIcons'
export { PrimeIcon } from './components/ConceptIcons'
export { CompositeIcon } from './components/ConceptIcons'
export { AsyncIcon } from './components/ConceptIcons'
export { SyncIcon } from './components/ConceptIcons'
export { OrbitIcon } from './components/ConceptIcons'
export { MultiplexIcon } from './components/ConceptIcons'
export { FractionalThrowIcon } from './components/ConceptIcons'
export { PolyrhythmIcon } from './components/ConceptIcons'
export { SprungIcon } from './components/ConceptIcons'
/** A ladder diagram: no glossary term yet. */
export { LadderIcon } from './components/ConceptIcons'
/** The glossary's valid; a pattern's own verdict is ValidIcon. */
export { CheckIcon as ValidTermIcon } from '@phosphor-icons/react/dist/icons/Check'
/** A pattern juggled backwards in time. */
export { RewindIcon as InverseIcon } from '@phosphor-icons/react/dist/icons/Rewind'
export { HashIcon as SiteswapIcon } from '@phosphor-icons/react/dist/icons/Hash'
export { RepeatIcon as PeriodIcon } from '@phosphor-icons/react/dist/icons/Repeat'
/** How many jugglers share a pattern. */
export { UsersIcon as JugglersIcon } from '@phosphor-icons/react/dist/icons/Users'
export { UsersThreeIcon as PassingIcon } from '@phosphor-icons/react/dist/icons/UsersThree'
// Siteswap trivia
export { LightbulbIcon as TriviaIcon } from '@phosphor-icons/react/dist/icons/Lightbulb'

// A link on to more of the same: all the tools, a section's page
export { ArrowRightIcon as OnwardIcon } from '@phosphor-icons/react/dist/icons/ArrowRight'

// The mini apps, one each
export { HouseIcon as DashboardIcon } from '@phosphor-icons/react/dist/icons/House'
export { InfoIcon as SiteswapInfoIcon } from '@phosphor-icons/react/dist/icons/Info'
export { QuestionIcon as HelpIcon } from '@phosphor-icons/react/dist/icons/Question'
export { WrenchIcon as GeneratorIcon } from '@phosphor-icons/react/dist/icons/Wrench'
export { DiceFiveIcon as RandomIcon } from '@phosphor-icons/react/dist/icons/DiceFive'
export { ShuffleIcon } from '@phosphor-icons/react/dist/icons/Shuffle'
export { ShuffleIcon as TransformIcon } from '@phosphor-icons/react/dist/icons/Shuffle'
export { GraphIcon as StateGraphIcon } from '@phosphor-icons/react/dist/icons/Graph'
export { MapTrifoldIcon as DiagramIcon } from '@phosphor-icons/react/dist/icons/MapTrifold'
export { GridNineIcon as MatrixIcon } from '@phosphor-icons/react/dist/icons/GridNine'
export { SwapIcon as ExplorerIcon } from '@phosphor-icons/react/dist/icons/Swap'
export { InfinityIcon } from '@phosphor-icons/react/dist/icons/Infinity'
export { MicrophoneIcon as AudioCounterIcon } from '@phosphor-icons/react/dist/icons/Microphone'
export { VideoCameraIcon as VideoTrackerIcon } from '@phosphor-icons/react/dist/icons/VideoCamera'
export { ImageSquareIcon as GalleryIcon } from '@phosphor-icons/react/dist/icons/ImageSquare'
/** Turning the camera on, in the video app's practice mode. */
export { CameraIcon } from '@phosphor-icons/react/dist/icons/Camera'
/** Showing a picture the other way round, as a mirror does. */
export { FlipHorizontalIcon as MirrorIcon } from '@phosphor-icons/react/dist/icons/FlipHorizontal'
/** Going over a stretch again and again: the replay's loop, and practice mode's tab. */
export { RepeatIcon as LoopIcon } from '@phosphor-icons/react/dist/icons/Repeat'
/** Handing a video to the tracker to be measured. */
export { ChartScatterIcon as AnalyseIcon } from '@phosphor-icons/react/dist/icons/ChartScatter'
/** Drawing on a picture, like a coach. */
export { PaintBrushIcon as PaintIcon } from '@phosphor-icons/react/dist/icons/PaintBrush'
/** Marking the part of a picture to keep. */
export { CropIcon } from '@phosphor-icons/react/dist/icons/Crop'
export { DeviceMobileIcon as LocalDeviceIcon } from '@phosphor-icons/react/dist/icons/DeviceMobile'
export { DeviceMobileIcon as PortraitVideoIcon } from '@phosphor-icons/react/dist/icons/DeviceMobile'
/** Taking a colour from a picture by pointing at it. */
export { EyedropperIcon as PickColorIcon } from '@phosphor-icons/react/dist/icons/Eyedropper'
export { CardsThreeIcon as JugglingCardsIcon } from '@phosphor-icons/react/dist/icons/CardsThree'
export { BookBookmarkIcon as LexiconIcon } from '@phosphor-icons/react/dist/icons/BookBookmark'
export { BookOpenIcon as TrickLibraryIcon } from '@phosphor-icons/react/dist/icons/BookOpen'
export { ListBulletsIcon as TrickListsIcon } from '@phosphor-icons/react/dist/icons/ListBullets'
export { NotebookIcon as PracticeLogIcon } from '@phosphor-icons/react/dist/icons/Notebook'
export { MapPinIcon as PlzIcon } from '@phosphor-icons/react/dist/icons/MapPin'
export { MountainsIcon } from '@phosphor-icons/react/dist/icons/Mountains'
export { FilmSlateIcon as AnimatorIcon } from '@phosphor-icons/react/dist/icons/FilmSlate'
export { FileCodeIcon as ApiDocsIcon } from '@phosphor-icons/react/dist/icons/FileCode'

// Navigation groups
// Phosphor has no Swiss army knife (#322), so this one is drawn.
export { PocketKnifeIcon as SiteswapToolsIcon } from './components/PocketKnifeIcon'
export { BarbellIcon as PracticeIcon } from '@phosphor-icons/react/dist/icons/Barbell'

// The juggling props. Phosphor has none of them, so these are drawn in its
// style (src/components/PropIcons.tsx), apart from the triangle that stands
// for any other prop.
export {
  BallPropIcon,
  ClubPropIcon,
  RingPropIcon,
  DiaboloPropIcon,
  PoiPropIcon,
  HoopPropIcon,
  BouncePropIcon,
  PlatePropIcon,
  TriangleIcon as OtherPropIcon,
}

// A prop's named spins, drawn in Phosphor's style (src/components/SpinIcons.tsx),
// turning the other way, and the finer settings of a spin.
export { spinIcon } from './components/spinIcon'
export { ArrowsCounterClockwiseIcon as ReverseSpinIcon } from '@phosphor-icons/react/dist/icons/ArrowsCounterClockwise'
export { SlidersHorizontalIcon as SpinDetailsIcon } from '@phosphor-icons/react/dist/icons/SlidersHorizontal'

/** Each kind of prop's icon, for the prop picker and wherever a prop is shown. */
/** No prop chosen: any prop counts. */
export { ShapesIcon as AnyPropIcon } from '@phosphor-icons/react/dist/icons/Shapes'

export const propIcons: Record<PropKind, Icon> = {
  balls: BallPropIcon,
  clubs: ClubPropIcon,
  rings: RingPropIcon,
  diabolo: DiaboloPropIcon,
  poi: PoiPropIcon,
  hoop: HoopPropIcon,
  bounce: BouncePropIcon,
  plates: PlatePropIcon,
  other: TriangleIcon,
}

export { FirefoxIcon }
export { GoJuggleIcon } from './components/GoJuggleIcon'

/** The icons available to Markdown through `![](icon:apple)` and similar references. */
export const markdownIcons = new Map<string, Icon>([
  // A callout's kind (lib/markdown), before its title
  ['callout-note', InfoIcon],
  ['callout-tip', LightbulbIcon],
  ['callout-important', WarningCircleIcon],
  ['callout-warning', WarningIcon],
  ['callout-caution', WarningOctagonIcon],
  ['apple', AppleLogoIcon],
  ['safari', CompassIcon],
  ['android', AndroidLogoIcon],
  ['chrome', GoogleChromeLogoIcon],
  ['firefox', FirefoxIcon],
  ['windows', WindowsLogoIcon],
  ['watch', WatchIcon],
])

/**
 * The icons a list can pick, keyed by the Phosphor name stored in
 * trick_lists.icon. A curated set rather than every Phosphor icon, so the
 * bundle only carries these.
 */
export const listIcons: Record<string, Icon> = {
  ListBullets: ListBulletsIcon,
  Star: StarIcon,
  Fire: FireIcon,
  Heart: HeartIcon,
  Lightning: LightningIcon,
  Trophy: TrophyIcon,
  Target: TargetIcon,
  Sparkle: SparkleIcon,
  BookOpen: BookOpenIcon,
  NumberThree: NumberThreeIcon,
  UsersThree: UsersThreeIcon,
  NumberCircleZero: NumberCircleZeroIcon,
  NumberCircleOne: NumberCircleOneIcon,
  NumberCircleTwo: NumberCircleTwoIcon,
  NumberCircleThree: NumberCircleThreeIcon,
  NumberCircleFour: NumberCircleFourIcon,
  NumberCircleFive: NumberCircleFiveIcon,
  NumberCircleSix: NumberCircleSixIcon,
  NumberCircleSeven: NumberCircleSevenIcon,
  NumberCircleEight: NumberCircleEightIcon,
  NumberCircleNine: NumberCircleNineIcon,
}

// The error pages
export { ArchiveIcon } from '@phosphor-icons/react/dist/icons/Archive'
export { EnvelopeSimpleIcon as ReportIcon } from '@phosphor-icons/react/dist/icons/EnvelopeSimple'
export { ArrowClockwiseIcon as RetryIcon } from '@phosphor-icons/react/dist/icons/ArrowClockwise'
export { GameControllerIcon as SiteswapGameIcon } from '@phosphor-icons/react/dist/icons/GameController'
export { HandFistIcon as BeatStylesIcon } from '@phosphor-icons/react/dist/icons/HandFist'
export { HandPalmIcon as NormalHandStyleIcon } from '@phosphor-icons/react/dist/icons/HandPalm'
export { HandGrabbingIcon as ClawHandStyleIcon } from '@phosphor-icons/react/dist/icons/HandGrabbing'
export { PenguinIcon as PenguinHandStyleIcon } from './components/PenguinIcon'
export { HandArrowUpIcon as InvertedHandStyleIcon } from '@phosphor-icons/react/dist/icons/HandArrowUp'
export { SlidersHorizontalIcon as MotionControlsIcon } from '@phosphor-icons/react/dist/icons/SlidersHorizontal'
export { CaretDownIcon as HideToolbarIcon } from '@phosphor-icons/react/dist/icons/CaretDown'
export { CaretUpIcon as ShowToolbarIcon } from '@phosphor-icons/react/dist/icons/CaretUp'
export { CaretUpIcon as HideCardIcon } from '@phosphor-icons/react/dist/icons/CaretUp'
