import {
  ActionIcon,
  Alert,
  Anchor,
  AppShell,
  Badge,
  Card,
  ColorInput,
  Combobox,
  createTheme,
  Drawer,
  Loader,
  Menu,
  Modal,
  Paper,
  Popover,
  Tooltip,
} from '@mantine/core'
import { breakpoints } from './breakpoints'
import classes from './theme.module.css'
import defaults from './themeDefaults.json'

/**
 * The Mantine theme. Colors stay in src/colors.ts (registered through
 * `cssVariablesResolver`); this holds what Mantine reads from the theme
 * object itself: the breakpoints, and app-wide component defaults, so a
 * convention lives here once instead of being repeated at every call site.
 */
export const theme = createTheme({
  breakpoints,
  // Mantine's light-mode default, blue 6, is 3.55:1 on white: too faint for
  // links and for white text on a filled button or badge. Blue 8 is 4.9:1.
  // Dark mode keeps Mantine's own (8 too).
  primaryShade: { light: 8, dark: 8 },
  // White text on a filled color only where it is the more readable of
  // white and black. 0.188 sits just above the luminance at which the two
  // contrast equally (0.179), so red 8 (danger, 4.51:1) keeps white text
  // while cyan, teal, green, lime, orange and yellow 8 take dark text.
  autoContrast: true,
  luminanceThreshold: 0.188,
  components: {
    // Clear of the notch and home indicator in the installed app.
    AppShell: AppShell.extend({
      classNames: {
        header: classes.appShellHeader,
        navbar: classes.appShellNavbar,
        main: classes.appShellMain,
      },
    }),
    // Mantine's close button is an icon with no name of its own.
    Drawer: Drawer.extend({
      classNames: { content: classes.drawerContent },
      defaultProps: defaults.Drawer,
    }),
    // A link inside a sentence (an Anchor that inherits the text's font) is
    // always underlined: color alone does not set it apart from the words
    // around it, least of all in dimmed text.
    Anchor: Anchor.extend({ classNames: { root: classes.anchor } }),
    // Component defaults, from src/themeDefaults.json: ESLint reads the same
    // file (local/no-redundant-default-props) and rejects a call site that
    // repeats one. Alert's is Mantine's own, listed so the rule knows it.
    ActionIcon: ActionIcon.extend({ defaultProps: defaults.ActionIcon }),
    Alert: Alert.extend({ defaultProps: defaults.Alert }),
    Badge: Badge.extend({ defaultProps: defaults.Badge }),
    Card: Card.extend({ defaultProps: defaults.Card }),
    Loader: Loader.extend({ defaultProps: defaults.Loader }),
    Paper: Paper.extend({ defaultProps: defaults.Paper }),
    // Popovers point at what opened them and float above the page; tooltips
    // wait long enough not to flash as the pointer crosses a toolbar.
    Popover: Popover.extend({ defaultProps: defaults.Popover }),
    Tooltip: Tooltip.extend({ defaultProps: defaults.Tooltip }),
    // Menus, the Select family (through Combobox) and ColorInput open a
    // Popover too and would inherit its arrow: they keep their own look. An
    // empty shadow leaves Mantine's own "none" in place. A menu has no
    // initial-focus placeholder: a focusable <div> among the menu items
    // breaks the menu role (axe's aria-required-children).
    Menu: Menu.extend({ defaultProps: defaults.Menu }),
    Combobox: Combobox.extend({ defaultProps: { withArrow: false, shadow: '' } }),
    // The date pickers (@mantine/dates) likewise, and show a day the same
    // way everywhere. Calendar, inside each of them, names its arrows and
    // draws no red weekends; the pickers leave out the neighbouring
    // months' gray days. Both colors fail axe's contrast check. The
    // dropdowns drop the dialog role: the picker's input keeps its own id
    // for its label, so the dialog's aria-labelledby would name nothing. Plain
    // objects rather than DatePickerInput.extend, so the theme does not
    // pull the pickers into the first-load bundle.
    Calendar: { defaultProps: defaults.Calendar },
    DatePicker: { defaultProps: defaults.DatePicker },
    DatePickerInput: { defaultProps: defaults.DatePickerInput },
    DateTimePicker: { defaultProps: defaults.DateTimePicker },
    ColorInput: ColorInput.extend({
      defaultProps: {
        popoverProps: {
          withArrow: false,
          shadow: '',
          // Mantine's own default for this prop, which setting it replaces.
          transitionProps: { transition: 'fade', duration: 0 },
        },
      },
    }),
    // Below sm every modal is a bottom sheet: full width, anchored to the
    // bottom edge where a thumb reaches, as tall as its content. A long one
    // fills the screen and scrolls. CSS only, so no call site opts in and
    // nothing flashes the desktop layout first.
    Modal: Modal.extend({
      classNames: { inner: classes.modalInner, content: classes.modalContent },
      defaultProps: defaults.Modal,
    }),
  },
})
