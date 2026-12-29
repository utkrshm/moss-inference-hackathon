import {
  createRootRoute,
  createRoute,
  createRouter,
  Link,
  Outlet,
  type RouterHistory,
} from "@tanstack/react-router";
import { DashboardPage } from "@/features/connections/DashboardPage";

const rootRoute = createRootRoute({ component: Outlet });

const dashboardRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/",
  component: DashboardPage,
});

const routeTree = rootRoute.addChildren([dashboardRoute]);

function NotFound() {
  return (
    <main className="grid min-h-dvh content-center justify-items-start gap-4 p-6 sm:px-10">
      <h1 className="font-extrabold text-2xl text-plan">Page not found</h1>
      <p className="text-ink-muted">This address is not part of FLEET.</p>
      <Link
        to="/"
        className="inline-flex min-h-11 items-center font-semibold text-action underline underline-offset-4"
      >
        Back to FLEET
      </Link>
    </main>
  );
}

export function createAppRouter(history?: RouterHistory) {
  return createRouter({ routeTree, history, defaultNotFoundComponent: NotFound });
}

declare module "@tanstack/react-router" {
  interface Register {
    router: ReturnType<typeof createAppRouter>;
  }
}
