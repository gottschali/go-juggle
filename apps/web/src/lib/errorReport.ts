import { isRouteErrorResponse } from 'react-router-dom'
import i18next from 'i18next'

/** Where error reports go (issue #247). */
export const reportAddress = 'post@juggle.ch'

/** An error as the error pages show it. */
export interface ErrorDescription {
  /** The HTTP status, when the error is a response (a route's 404). */
  status?: number
  /** One line: the error's name and message, or the status and its text. */
  summary: string
  /** The whole of it, for the details block and the report: summary, then the stack or body. */
  details: string
}

/** Whatever was thrown, as text: an Error, a router error response, or anything else. */
export function describeError(error: unknown): ErrorDescription {
  if (isRouteErrorResponse(error)) {
    const summary = `${error.status} ${error.statusText}`.trim()
    const body = typeof error.data === 'string' ? error.data : JSON.stringify(error.data)
    return { status: error.status, summary, details: body ? `${summary}\n${body}` : summary }
  }
  if (error instanceof Error) {
    const summary = `${error.name}: ${error.message}`
    // V8 starts the stack with the summary itself; other engines don't.
    const stack = error.stack?.startsWith(summary)
      ? error.stack.slice(summary.length).replace(/^\n/, '')
      : error.stack
    return { summary, details: stack ? `${summary}\n${stack}` : summary }
  }
  const summary = typeof error === 'string' ? error : JSON.stringify(error) || String(error)
  return { summary, details: summary }
}

/**
 * The context a report needs besides the error: the page, the build and the
 * browser. Read at call time, so a report names the page it was sent from.
 */
export function reportContext(): string {
  const commit = __APP_COMMIT__ ? ` (${__APP_COMMIT__.slice(0, 12)})` : ''
  return [
    i18next.t('errors.pageHref', 'Page: {{href}}', { href: window.location.href }),
    document.referrer
      ? i18next.t('errors.cameFromReferrer', 'Came from: {{referrer}}', {
          referrer: document.referrer,
        })
      : null,
    i18next.t('errors.versionAppVersionCommit', 'Version: {{__APP_VERSION__}}{{commit}}', {
      __APP_VERSION__,
      commit,
    }),
    i18next.t('errors.browserUserAgent', 'Browser: {{userAgent}}', {
      userAgent: navigator.userAgent,
    }),
  ]
    .filter(Boolean)
    .join('\n')
}

// Mail clients and browsers cut long mailto: links (some at ~2000
// characters), so a long stack is shortened to keep the link whole.
const MAX_DETAILS = 1200

/** A mailto: link for a report of `details`, with what the visitor wrote above it. */
export function reportMailto(
  subject: string,
  details: string,
  description: string,
  context: string = reportContext(),
): string {
  const shortened =
    details.length > MAX_DETAILS ? `${details.slice(0, MAX_DETAILS)}\n[...shortened]` : details
  const body = [
    description.trim() ||
      i18next.t(
        'errors.whatWereYouDoingWhenThisHappened',
        '(What were you doing when this happened?)',
      ),
    '',
    '---',
    shortened,
    '',
    context,
  ].join('\n')
  return `mailto:${reportAddress}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`
}
