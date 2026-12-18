import { useEffect, useRef, type ReactNode } from "react";
import { cn } from "../../lib/cn";
import { TitleBar } from "./TitleBar";

export function AppShell({
  sidebar,
  topBar,
  banners,
  children,
  wide,
  pageKey,
}: {
  sidebar: ReactNode;
  topBar: ReactNode;
  banners?: ReactNode;
  children: ReactNode;
  wide: boolean;
  /** Changes when the page changes: scroll resets and content fades in. */
  pageKey: string;
}) {
  const scrollRef = useRef<HTMLElement>(null);

  useEffect(() => {
    scrollRef.current?.scrollTo({ top: 0 });
  }, [pageKey]);

  return (
    <div className="flex h-screen flex-col bg-bg text-fg">
      <TitleBar />
      <div className="flex min-h-0 flex-1">
        {sidebar}
        <div className="flex min-w-0 flex-1 flex-col">
          {topBar}
          <main ref={scrollRef} className="@container flex-1 overflow-y-auto">
            <div className={cn("mx-auto w-full px-6 py-6", wide ? "max-w-[1120px]" : "max-w-[880px]")}>
              {banners && <div className="mb-5 flex flex-col gap-2">{banners}</div>}
              <div key={pageKey} className="wp-fade-in">
                {children}
              </div>
            </div>
          </main>
        </div>
      </div>
    </div>
  );
}
