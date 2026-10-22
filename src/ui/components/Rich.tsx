// Text with links in it (news items, alerts): each piece is plain text or a link.
import type { RichText } from "../../worker/views/news";
import { A } from "./Link";

export function Rich({ parts }: { parts: RichText }) {
  return (
    <span className="prose">
      {parts.map((p, i) => (typeof p === "string" ? <span key={i}>{p}</span> : <A key={i} link={p} />))}
    </span>
  );
}
