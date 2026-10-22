// One view per screen (specs/11-ui.md section 7): the worker builds it, the screen draws it.
import { ViewContext } from "./context";
import { homeView } from "./home";
import { newsItems } from "./news";
import { shellView } from "./shell";

export { ViewContext };

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Builder = (ctx: ViewContext, params: any) => unknown;

export const VIEWS = {
  shell: (ctx: ViewContext) => shellView(ctx),
  home: (ctx: ViewContext) => homeView(ctx),
  news: (ctx: ViewContext) => ({ items: newsItems(ctx) }),
} satisfies Record<string, Builder>;

export type ViewName = keyof typeof VIEWS;
export type ViewParams<N extends ViewName> = Parameters<(typeof VIEWS)[N]> extends [ViewContext, infer P, ...unknown[]] ? P : undefined;
export type ViewResult<N extends ViewName> = Awaited<ReturnType<(typeof VIEWS)[N]>>;
