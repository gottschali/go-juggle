import { Anchor, Text, type TextProps } from '@mantine/core'

// A web address in running text. Punctuation that ends the sentence is not
// part of it.
const url = /(https?:\/\/[^\s]*[^\s.,;:!?)'"])/

/**
 * Plain text someone wrote, such as a list's description, with the web
 * addresses in it as links that open in a new tab. Nothing else is
 * formatted: for the app's own Markdown documents use MarkdownContent.
 */
export function LinkifiedText({ children, ...props }: TextProps & { children: string }) {
  // split with a capturing group puts the addresses at the odd indexes.
  const parts = children.split(url)
  return (
    <Text style={{ whiteSpace: 'pre-wrap' }} {...props}>
      {parts.map((part, i) =>
        i % 2 === 1 ? (
          <Anchor
            key={i}
            href={part}
            target="_blank"
            rel="noopener noreferrer nofollow"
            inherit
            style={{ overflowWrap: 'anywhere' }}
          >
            {part}
          </Anchor>
        ) : (
          part
        ),
      )}
    </Text>
  )
}
