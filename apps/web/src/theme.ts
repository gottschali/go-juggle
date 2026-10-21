import { AppShell, createTheme, Drawer, Modal } from '@mantine/core'
import { breakpoints } from './breakpoints'
import classes from './theme.module.css'

/**
 * The Mantine theme. Colors stay in src/colors.ts (registered through
 * `cssVariablesResolver`); this holds what Mantine reads from the theme
 * object itself: the breakpoints, and app-wide component defaults, so a
 * convention lives here once instead of being repeated at every call site.
 */
export const theme = createTheme({
  breakpoints,
  components: {
    // Clear of the notch and home indicator in the installed app.
    AppShell: AppShell.extend({
      classNames: {
        header: classes.appShellHeader,
        navbar: classes.appShellNavbar,
        main: classes.appShellMain,
      },
    }),
    Drawer: Drawer.extend({ classNames: { content: classes.drawerContent } }),
    // Below sm every modal is a bottom sheet: full width, anchored to the
    // bottom edge where a thumb reaches, as tall as its content. A long one
    // fills the screen and scrolls. CSS only, so no call site opts in and
    // nothing flashes the desktop layout first.
    Modal: Modal.extend({
      classNames: { inner: classes.modalInner, content: classes.modalContent },
    }),
  },
})
