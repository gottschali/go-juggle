---
title: Contributing to the Go Juggle Blog
summary: Explains the format for writing articles to be published on juggle.ch/blog
published: 2026-11-21
author: alig
tags: []
pinned: false
visibility: unlisted
image: images/ink.webp
imageAlt: Caricature of a woman sitting on a chair writing with a feather (ink on paper).
imageCredit: National Portrait Gallery, Smithsonian Institution; gift of the Alfred and Elizabeth Bendiner Foundation.
related: [/help, /changelog, /about]
---

# Scope

Anything related to juggling.

# Format

Posts are authored in [Markdown](https://commonmark.org/help/).
This is plaintext and can be edited in any text editor of your choice:
```md
## Format

**Posts** are _authored_ in [Markdown](https://commonmark.org/help/).
```

Quickly check the link before for a reference.

There can be also inline images:
![an image](images/five.webp)
Make sure to submit them also.
They will be compressed to make sure the page loads fast.

## Extensions

The following non-standard markdown extensions are supported.

### Math Formulas

Inline math goes between `$ x $` delimiters ($x$),
line formulas bewtween double `$$`:

```md
$$\frac{\sum_{k=0}^{p-1} k}{p} = \frac{p-1}{2}$$
```

$$\frac{\sum_{k=0}^{p-1} k}{p} = \frac{p-1}{2}$$

### Footnotes

```md
Here we reference a footnote [^1].
...
and at the end

[^1]:  we define it.
```

For more increase the number. You can also use a string instead.

## Visualisation Components

Component can be embedded in source blocks.
````md
```animation
441
```

```ladder
441
```

```siteswap-info
441
```
````

If you need something else we can build this ad-hoc.
Just describe how it should work and maybe sketch it.

## Links inside Go Juggle

Mini-apps inside go juggle can be linked:
```md
[Open the generator](app:generator)
```


## AI Policy

Generative AI is banned from this blog, with the exception of simple spelling and grammar checking.
Admissible prompt:

```text
Check this text for typos, grammatical mistakes and for stylistic blunders.
You might suggest small rephrasing to improve the clarity and flow of ideas.
The author's voice must be kept at all cost.
```

### Frontmapper

- summary
- image
  - imageAlt: Describes the cover image (for screenreaders)
  - imageCredit: Where is the image from. **Must be copyright free (CCO)**

### First Contribution

Additionally I'll need:
- [ ] Author Name
- [ ] Byline text
- [ ] Profile Pic

