import type { AnchorHTMLAttributes, ButtonHTMLAttributes, ComponentType, ReactNode } from "react";
import { type ClassNames, createSlotClassGetter } from "./class-names.js";
import {
  BUTTON_CLASS,
  BUTTON_WIDTH_FULL,
  BUTTON_WRAP,
  type ButtonSize,
  type ButtonVariant,
  ICON_BUTTON_CLASS,
  type IconButtonSize,
  type IconButtonTone,
} from "./component-classes.js";

// Server-safe: no hooks, no "use client".
// The look lives in component classes (`component-classes.ts`, compiled into styles.css), so an instance renders
// `sft-button sft-button-md sft-button-primary` rather than every utility of its look (issue 2044).

export type { ButtonSize, ButtonVariant, IconButtonSize, IconButtonTone } from "./component-classes.js";
export type ButtonSlot = "root" | "spinner";

const SPINNER = "sft:animate-spin sft:motion-reduce:animate-none";

// `pendingLabel`: both labels share one grid cell; the one not shown is a hidden `::after` reading
// `data-reserve`, so the button keeps the width of the longer label and the pseudo-element stays out
// of the text and the accessible name. Without `iconLeft` the spinner joins the label only while
// pending, so the idle reserve leaves room for it (spinner size + gap).
const LABEL_GRID =
  "sft:inline-grid sft:justify-items-center sft:*:[grid-area:1/1] sft:after:invisible sft:after:[grid-area:1/1] sft:after:content-[attr(data-reserve)]";

const PENDING_SLOT: Readonly<Record<ButtonSize, { readonly gap: string; readonly spinner: string; readonly reserveIcon: string }>> = {
  sm: { gap: "sft:gap-1.5", spinner: "sft:size-3.5", reserveIcon: "sft:after:pl-5" },
  md: { gap: "sft:gap-2", spinner: "sft:size-4", reserveIcon: "sft:after:pl-6" },
  lg: { gap: "sft:gap-2.5", spinner: "sft:size-4.5", reserveIcon: "sft:after:pl-7" },
};

/** What every button-looking element shares. */
export interface ButtonLookProps {
  readonly variant: ButtonVariant;
  readonly size?: ButtonSize;
  /** Decorative icon before the label (hidden from assistive technology by the icon itself). */
  readonly iconLeft?: ReactNode;
  readonly iconRight?: ReactNode;
  readonly fullWidth?: boolean;
  /** Let a long label wrap instead of keeping one line. */
  readonly wrap?: boolean;
  readonly classNames?: ClassNames<ButtonSlot>;
  /** Added to the root after `classNames.root`; a shorthand for an app migrating from its own `className`. */
  readonly className?: string;
  /** Render structure and behaviour only; the app styles every slot. */
  readonly unstyled?: boolean;
}

/** The default classes of a button look; exported so an app can style its own element alike. */
export function getButtonClass({
  variant,
  size = "md",
  fullWidth = false,
  wrap = false,
}: Pick<ButtonLookProps, "variant" | "size" | "fullWidth" | "wrap">): string {
  const parts: string[] = [BUTTON_CLASS.root, BUTTON_CLASS.size[size], BUTTON_CLASS.variant[variant]];
  if (fullWidth) parts.push(BUTTON_WIDTH_FULL);
  if (wrap) parts.push(BUTTON_WRAP);
  return parts.join(" ");
}

function getLookSlots(props: ButtonLookProps) {
  const root = [props.classNames?.root, props.className].filter((part) => part !== undefined && part !== "").join(" ");
  return createSlotClassGetter<ButtonSlot>({
    defaults: { root: getButtonClass(props), spinner: SPINNER },
    classNames: { ...props.classNames, root: root === "" ? undefined : root },
    unstyled: props.unstyled,
  });
}

function Spinner({ className }: { className: string | undefined }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" aria-hidden="true" focusable="false" className={className}>
      <circle cx="12" cy="12" r="9" stroke="currentColor" strokeOpacity="0.3" strokeWidth="3" />
      <path d="M21 12a9 9 0 0 0-9-9" stroke="currentColor" strokeWidth="3" strokeLinecap="round" />
    </svg>
  );
}

export type ButtonProps = ButtonLookProps &
  Omit<ButtonHTMLAttributes<HTMLButtonElement>, "className"> & {
    /**
     * Work in progress: a spinner replaces `iconLeft`, the button is disabled and `aria-busy`. The
     * label stays, so the button keeps its width and its accessible name.
     */
    readonly pending?: boolean;
    /**
     * The label while `pending` ("Saving…"). Given, it replaces the label while pending and the
     * button keeps the width of the longer of both, so nothing next to it moves.
     */
    readonly pendingLabel?: string;
  };

/** A button. `type` defaults to `button`, so a button inside a form never submits by accident. */
export function Button({
  variant,
  size = "md",
  iconLeft,
  iconRight,
  fullWidth,
  wrap,
  classNames,
  className,
  unstyled,
  pending = false,
  pendingLabel,
  disabled,
  type = "button",
  children,
  ...rest
}: ButtonProps) {
  const slot = getLookSlots({ variant, size, fullWidth, wrap, classNames, className, unstyled });
  const isSpinnerInLabel = pendingLabel !== undefined && iconLeft === undefined;
  return (
    <button
      {...rest}
      type={type}
      disabled={disabled === true || pending}
      aria-busy={pending || undefined}
      data-variant={variant}
      data-size={size}
      className={slot("root")}
    >
      {pending && !isSpinnerInLabel ? <Spinner className={slot("spinner")} /> : iconLeft}
      {pendingLabel === undefined ? (
        children
      ) : (
        <PendingAwareLabel
          size={size}
          isPending={pending}
          pendingLabel={pendingLabel}
          isSpinnerInLabel={isSpinnerInLabel}
          spinnerClass={slot("spinner")}
          unstyled={unstyled}
        >
          {children}
        </PendingAwareLabel>
      )}
      {iconRight}
    </button>
  );
}

interface PendingAwareLabelProps {
  readonly size: ButtonSize;
  readonly isPending: boolean;
  readonly pendingLabel: string;
  readonly isSpinnerInLabel: boolean;
  readonly spinnerClass: string | undefined;
  readonly unstyled: boolean | undefined;
  readonly children: ReactNode;
}

/** The shown label plus a hidden reserve of the other one, in one grid cell. */
function PendingAwareLabel({ size, isPending, pendingLabel, isSpinnerInLabel, spinnerClass, unstyled, children }: PendingAwareLabelProps) {
  const pendingSlot = PENDING_SLOT[size];
  const grid = unstyled === true ? undefined : LABEL_GRID;
  if (isPending) {
    // `attr()` takes text only, so a non-text idle label reserves nothing.
    const idleText = typeof children === "string" ? children : "";
    return (
      <span data-reserve={idleText} className={grid}>
        <span className={unstyled === true ? undefined : `sft:inline-flex sft:items-center ${pendingSlot.gap}`}>
          {isSpinnerInLabel ? <Spinner className={unstyled === true ? spinnerClass : `${spinnerClass ?? ""} ${pendingSlot.spinner}`.trim()} /> : null}
          {pendingLabel}
        </span>
      </span>
    );
  }
  return (
    <span data-reserve={pendingLabel} className={grid === undefined || !isSpinnerInLabel ? grid : `${grid} ${pendingSlot.reserveIcon}`}>
      <span>{children}</span>
    </span>
  );
}

/** Props a `LinkComponent` receives: an anchor's attributes with a string `href`. */
export type LinkComponentProps = AnchorHTMLAttributes<HTMLAnchorElement> & { readonly href: string };

/** The app's link (for example Next's `Link`), injected so `ui/` never imports a framework. */
export type LinkComponentType = ComponentType<LinkComponentProps>;

export type ButtonLinkProps = ButtonLookProps &
  Omit<AnchorHTMLAttributes<HTMLAnchorElement>, "className" | "href"> & {
    readonly href: string;
    /** Renders the link; a plain `<a>` when omitted. */
    readonly LinkComponent?: LinkComponentType;
  };

/** A link that looks like a button, with the same size classes as `Button`. */
export function ButtonLink({
  variant,
  size = "md",
  iconLeft,
  iconRight,
  fullWidth,
  wrap,
  classNames,
  className,
  unstyled,
  LinkComponent,
  children,
  ...rest
}: ButtonLinkProps) {
  const slot = getLookSlots({ variant, size, fullWidth, wrap, classNames, className, unstyled });
  const content = (
    <>
      {iconLeft}
      {children}
      {iconRight}
    </>
  );
  const props = { ...rest, "data-variant": variant, "data-size": size, className: slot("root") };
  return LinkComponent === undefined ? <a {...props}>{content}</a> : <LinkComponent {...props}>{content}</LinkComponent>;
}

export type ButtonAnchorProps = Omit<ButtonLinkProps, "LinkComponent">;

/**
 * A plain `<a>` that looks like a button, for what a framework link must not handle: a download (`download`), an
 * address outside the app, a full page load. `ButtonLink` with a `LinkComponent` is for routes of the app.
 */
export function ButtonAnchor(props: ButtonAnchorProps) {
  return <ButtonLink {...props} />;
}

export type IconButtonSlot = "root";

export type IconButtonProps = Omit<
  ButtonHTMLAttributes<HTMLButtonElement>,
  "className" | "title" | "aria-label" | "children"
> & {
  /** The accessible name; there is no visible text and no native tooltip. */
  readonly label: string;
  readonly tone?: IconButtonTone;
  readonly size?: IconButtonSize;
  readonly bordered?: boolean;
  readonly classNames?: ClassNames<IconButtonSlot>;
  readonly unstyled?: boolean;
  /** The icon. */
  readonly children: ReactNode;
};

/** A button with only an icon, named by `label`. With `aria-pressed="true"` it shows the pressed look. */
export function IconButton({
  label,
  tone = "neutral",
  size = "sm",
  bordered = false,
  classNames,
  unstyled,
  type = "button",
  children,
  ...rest
}: IconButtonProps) {
  const parts: string[] = [ICON_BUTTON_CLASS.root, ICON_BUTTON_CLASS.size[size], ICON_BUTTON_CLASS.tone[tone]];
  if (bordered) parts.push(ICON_BUTTON_CLASS.bordered);
  const root = parts.join(" ");
  const slot = createSlotClassGetter<IconButtonSlot>({ defaults: { root }, classNames, unstyled });
  return (
    <button {...rest} type={type} aria-label={label} data-variant="icon" data-size={size} className={slot("root")}>
      {children}
    </button>
  );
}
