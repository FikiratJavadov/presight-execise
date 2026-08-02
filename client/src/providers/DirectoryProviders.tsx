import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { NuqsAdapter } from "nuqs/adapters/react";
import type { ReactNode } from "react";

/* The two contexts the whole directory runs inside, in one place rather than
   inline at the root: the cache every query reads, and the one subscription to
   the address bar every URL-backed hook reads. Both are app-wide by nature —
   the features that consume them are `queries/` and `shared/hooks/`, which have
   no root of their own to be mounted at.

   `main.tsx` keeps only what a browser entry point is for: finding the element
   and rendering into it. */

/* Defaults chosen for a directory that is read-only end to end: nothing on the
   server can change under a viewer mid-session, so a refetch on every window
   focus would re-walk pages that cannot have moved. `staleTime` is also what
   makes the back button repaint instantly now the URL carries the view — a
   query key already in the cache is served without a request. */
const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 5 * 60 * 1000,
      refetchOnWindowFocus: false,
    },
  },
});

type DirectoryProvidersProps = {
  children: ReactNode;
};

/* The plain React nuqs adapter, not a framework one: this app has zero routes,
   so nuqs reads and writes `window.location` directly — no router, and no
   `useSearchParams` to import one for. It is a provider rather than nothing at
   all because the hooks share one subscription to the address bar, which is
   what keeps two components reading the same key from ever disagreeing. */
export const DirectoryProviders = ({ children }: DirectoryProvidersProps) => (
  <NuqsAdapter>
    <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
  </NuqsAdapter>
);
