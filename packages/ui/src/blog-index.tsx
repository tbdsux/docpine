import type { Page } from "@docpine/core"

import { PostInfo } from "./post-info.js"

/** One page of posts, newest first. */
export function BlogIndex({ posts, base }: { posts: Page[]; base: string }) {
  if (!posts.length) return <p className="text-muted-foreground">No posts yet.</p>

  return (
    <ul className="flex flex-col divide-y">
      {posts.map((post) => (
        <li key={post.id} className="py-6 first:pt-0">
          <article className="flex flex-col gap-1">
            <h2 className="text-xl font-semibold tracking-tight">
              <a href={base + post.url} className="hover:underline">
                {post.title}
              </a>
            </h2>
            {post.description && <p className="text-muted-foreground">{post.description}</p>}
            <PostInfo page={post} base={base} />
          </article>
        </li>
      ))}
    </ul>
  )
}
