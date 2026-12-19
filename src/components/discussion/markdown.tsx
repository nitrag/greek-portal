import Link from "next/link";
import ReactMarkdown, { defaultUrlTransform } from "react-markdown";
import remarkGfm from "remark-gfm";
import { mentionsToMarkdownLinks } from "@/lib/mentions";

/** Markdown with no raw HTML, no images, and `@[Name](id)` rendered as chips. */
export function Markdown({ children }: { children: string }) {
  return (
    <div className="md">
      <ReactMarkdown
        remarkPlugins={[remarkGfm]}
        skipHtml
        disallowedElements={["img"]}
        urlTransform={(url) => (url.startsWith("mention:") ? url : defaultUrlTransform(url))}
        components={{
          a: ({ href, children: kids }) =>
            href === "mention:all" ? (
              <span className="mention-chip">{kids}</span>
            ) : href?.startsWith("mention:") ? (
              <Link href={`/members/${href.slice("mention:".length)}`} className="mention-chip">
                {kids}
              </Link>
            ) : (
              <a href={href} target="_blank" rel="noopener noreferrer nofollow">
                {kids}
              </a>
            ),
        }}
      >
        {mentionsToMarkdownLinks(children)}
      </ReactMarkdown>
    </div>
  );
}
