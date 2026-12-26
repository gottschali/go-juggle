import {
  ActionIcon,
  Alert,
  Anchor,
  AppShell,
  Badge,
  Button,
  Card,
  ColorInput,
  Combobox,
  createTheme,
  Drawer,
  Loader,
  Menu,
  Modal,
  Notification,
  Paper,
  Popover,
  Tooltip,
} from '@mantine/core'
import { createElement } from 'react'
import { flushSync } from 'react-dom'
import { breakpoints } from './breakpoints'
import { PickColorIcon } from './icons'
import classes from './theme.module.css'
import defaults from './themeDefaults.json'

/**
 * Renders a dropdown that is opening at once. Opened with the keyboard, Mantine
 * marks the current option right away, and it is not in the page before that
 * (`keepMounted` below).
 */
const opensAtOnce = { defaultProps: { onDropdownOpen: () => flushSync(() => {}) } }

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
    // Component defaults, from src/themeDefaults.json: the lint rules read the same
    // file (local/no-redundant-default-props) and rejects a call site that
    // repeats one. Alert's variant is Mantine's own, listed so the rule
    // knows it; its close button (a dismissible ErrorAlert) gets a name.
    ActionIcon: ActionIcon.extend({ defaultProps: defaults.ActionIcon }),
    Alert: Alert.extend({ defaultProps: defaults.Alert }),
    Badge: Badge.extend({ defaultProps: defaults.Badge }),
    // Secondary buttons use an outline in place of the tinted fill.
    Button: Button.extend({
      vars: (theme, props) => {
        if (props.variant !== 'light') return { root: {} }
        const outline = theme.variantColorResolver({
          color: props.color ?? theme.primaryColor,
          theme,
          variant: 'outline',
          autoContrast: props.autoContrast,
        })
        return {
          root: {
            '--button-bg': outline.background,
            '--button-hover': outline.hover,
            '--button-color': outline.color,
            '--button-bd': outline.border,
          },
        }
      },
    }),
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
    // breaks the menu role (axe's aria-required-children). A closed dropdown
    // is not in the page: Mantine would render all options of every Select
    // twice, and place them, before anyone opens one.
    Menu: Menu.extend({ defaultProps: defaults.Menu }),
    Combobox: Combobox.extend({
      defaultProps: { withArrow: false, shadow: '', keepMounted: false },
    }),
    // By name alone: importing them here would put them in the entry chunk.
    Select: opensAtOnce,
    MultiSelect: opensAtOnce,
    Autocomplete: opensAtOnce,
    TagsInput: opensAtOnce,
    ColorInput: ColorInput.extend({
      defaultProps: {
        // the app's eyedropper, in place of Mantine's crosshair
        eyeDropperIcon: createElement(PickColorIcon, { size: 14 }),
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
    // A toast (lib/notify.ts): its close button named, and its message in
    // the app's dimmed text, as Mantine's gray 6 falls short of 4.5:1.
    Notification: Notification.extend({
      classNames: { description: classes.notificationDescription },
      defaultProps: defaults.Notification,
    }),
  },
})
