import { Fragment, type ReactNode } from "react";

import {
  Breadcrumb,
  BreadcrumbItem,
  BreadcrumbLink,
  BreadcrumbList,
  BreadcrumbPage,
  BreadcrumbSeparator,
} from "../ui/breadcrumb.js";
import { cn } from "../lib/utils.js";

export interface PageCrumb {
  label: string;
  // Absent on the current page, the last crumb.
  href?: string;
}

// Where the actions (with the status) sit: "below" the description, or on the title's row from md up ("title-row";
// under the description on a phone).
export type PageHeaderActionsPlacement = "below" | "title-row";

// The h1's grid row when the actions share it: one row each for the breadcrumb and the icon box before it.
const TITLE_ROW_START = ["md:row-start-1", "md:row-start-2", "md:row-start-3"] as const;

export interface PageHeaderProps {
  title: ReactNode;
  crumbs?: PageCrumb[];
  // The breadcrumb's accessible name in the app's language; the built-in English one when absent.
  crumbsLabel?: string;
  // A lucide icon, never an emoji.
  icon?: ReactNode;
  description?: ReactNode;
  actions?: ReactNode;
  // "title-row" puts the actions on the title's row from md up, right-aligned and centred on the title, for a header
  // whose only action is a quiet secondary link; below md they stay under the description. "below" by default.
  actionsPlacement?: PageHeaderActionsPlacement;
  // How fresh the page's data is ("Read 14:02", "Updated 2 Dec"): on the actions row, after the actions, pushed to the
  // end of the row, and still at the end when it wraps under the actions on a phone. Alone on that row without actions.
  status?: ReactNode;
  // Content right under the title, before the description (a status line, a picker).
  children?: ReactNode;
  className?: string;
}

// The page's header, once per screen: breadcrumb, page icon, the 40 px title, what follows it, a description, and the
// actions with the page's status.
export function PageHeader({
  title,
  crumbs,
  crumbsLabel,
  icon,
  description,
  actions,
  actionsPlacement = "below",
  status,
  children,
  className,
}: PageHeaderProps) {
  const hasStatus = Boolean(status);
  const hasCrumbs = crumbs !== undefined && crumbs.length > 0;
  const isTitleRow = actionsPlacement === "title-row" && (Boolean(actions) || hasStatus);
  // From md up the header is a two-column grid: every child spans both columns, the h1 takes the first and the actions
  // the second on the h1's row. The DOM order stays, so below md the actions follow the description.
  const titleRow = TITLE_ROW_START[(hasCrumbs ? 1 : 0) + (icon ? 1 : 0)];
  return (
    <header
      data-slot="page-header"
      {...(isTitleRow ? { "data-actions-placement": "title-row" } : {})}
      className={cn(
        "flex flex-col",
        isTitleRow && "md:grid md:grid-cols-[minmax(0,1fr)_auto] md:gap-x-4 md:*:col-span-full",
        className,
      )}
    >
      {hasCrumbs ? (
        <Breadcrumb {...(crumbsLabel === undefined ? {} : { "aria-label": crumbsLabel })}>
          <BreadcrumbList>
            {crumbs.map((crumb, index) => (
              <Fragment key={`${index}-${crumb.label}`}>
                {index > 0 ? <BreadcrumbSeparator /> : null}
                <BreadcrumbItem>
                  {crumb.href === undefined ? (
                    <BreadcrumbPage>{crumb.label}</BreadcrumbPage>
                  ) : (
                    <BreadcrumbLink href={crumb.href}>{crumb.label}</BreadcrumbLink>
                  )}
                </BreadcrumbItem>
              </Fragment>
            ))}
          </BreadcrumbList>
        </Breadcrumb>
      ) : null}
      {icon ? (
        <div className="mt-6 mb-2 flex size-14 items-center justify-center rounded-xl bg-secondary [&>svg]:size-8">{icon}</div>
      ) : null}
      <h1 className={cn("text-page-title text-balance", isTitleRow && `md:col-[1]! ${titleRow}`)}>{title}</h1>
      {children}
      {description ? <p className="mt-1 text-body text-muted-foreground">{description}</p> : null}
      {actions || hasStatus ? (
        <div
          data-slot="page-header-actions"
          className={cn(
            hasStatus ? "mt-3 flex flex-wrap items-center gap-1" : "mt-3 flex flex-wrap gap-1",
            isTitleRow && `md:col-[2]! ${titleRow} md:mt-0 md:self-center md:justify-end`,
          )}
        >
          {actions}
          {hasStatus ? (
            <div data-slot="page-header-status" className="ms-auto text-sm text-muted-foreground">
              {status}
            </div>
          ) : null}
        </div>
      ) : null}
    </header>
  );
}
