import type { BlogAuthor } from '../../lib/blogPost.ts'

/** Author IDs are used in post front matter and stay fixed if a profile username changes. */
export const blogAuthors: BlogAuthor[] = [
  { id: 'alig', name: 'alig', profileUsername: 'alig' },
  {
    id: 'excitedstate',
    name: 'Excited State',
    avatar: 'images/authors/excitedstate.webp',
    bio: 'Checkout [@excitedstatejuggling](https://www.instagram.com/excitedstatejuggling/) for weekly bits of juggling theory.',
  },
]
