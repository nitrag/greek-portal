import { PullToRefresh } from "@/components/discussion/pull-to-refresh";

/** Discussion board pages: pull down to refresh on mobile. */
export default function BoardLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      <PullToRefresh />
      {children}
    </>
  );
}
