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

export interface PageHeaderProps {
  title: ReactNode;
  crumbs?: PageCrumb[];
  // The breadcrumb's accessible name in the app's language; the built-in English one when absent.
  crumbsLabel?: string;
  // A lucide icon, never an emoji.
  icon?: ReactNode;
  description?: ReactNode;
  actions?: ReactNode;
  // How fresh the page's data is ("Read 14:02", "Updated 2 Dec"): on the actions row, after the actions, pushed to the
  // end of the row, and still at the end when it wraps under the actions on a phone. Alone on that row without actions.
  status?: ReactNode;
  // Content right under the title, before the description (a status line, a picker).
  children?: ReactNode;
  className?: string;
}

// The page's header, once per screen: breadcrumb, page icon, the 40 px title, what follows it, a description, and the
// actions with the page's status.
export function PageHeader({ title, crumbs, crumbsLabel, icon, description, actions, status, children, className }: PageHeaderProps) {
  const hasStatus = Boolean(status);
  return (
    <header data-slot="page-header" className={cn("flex flex-col", className)}>
      {crumbs && crumbs.length > 0 ? (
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
      <h1 className="text-page-title text-balance">{title}</h1>
      {children}
      {description ? <p className="mt-1 text-body text-muted-foreground">{description}</p> : null}
      {actions || hasStatus ? (
        <div className={hasStatus ? "mt-3 flex flex-wrap items-center gap-1" : "mt-3 flex flex-wrap gap-1"}>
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
