"use client";

import { formatMessage, type Locale } from "@softure-ai/core";
import {
  type ActionRejection,
  Button,
  ButtonLink,
  Checkbox,
  type ClassNames,
  createSlotClassGetter,
  FormError,
  getSubmittedText,
  Modal,
  ModalBody,
  ModalFooter,
  TextField,
  useGuardedActionState,
} from "@softure-ai/ui";
import { type ReactNode, useEffect, useRef, useState } from "react";
import type { IssuedApiTokenView, IssuedToken, IssueTokenFormState, RevokeGrantFormState, RevokeTokenFormState } from "../contract.js";
import { getTokenErrorMessage, type McpAccessMessages } from "../messages/index.js";
import { MAX_TOKEN_NAME_LENGTH } from "../limits.js";

// The token page's client part: the tool catalog, the issue form, the token just issued with its
// setup snippets, (with API scopes) the app's scopes and a second form for tokens for other apps,
// the owner's tokens of both kinds with a revoke button each, and, with OAuth on, the apps
// connected through OAuth with a disconnect button each. Revoke and disconnect ask first, in a
// confirmation dialog that names the token or app and says it loses access at once. Both forms submit to their
// server actions through `useGuardedActionState`. The plaintext lives only in the issue form's state:
// "Done" or leaving the page drops it. Focus follows the one-time token: its heading takes focus
// when it appears, and "Done" hands focus back to the name field. Copy comes from the module's
// messages; styling only from @softure-ai/ui classes.

export type IssueTokenAction = (previous: IssueTokenFormState, formData: FormData) => Promise<IssueTokenFormState>;
/**
 * The issue form's state after its action rejected (the network drops, a stale action after a deploy): the generic
 * error, with the typed token name kept.
 */
function getRejectedIssueState({ payload }: ActionRejection<IssueTokenFormState, FormData>): IssueTokenFormState {
  const name = getSubmittedText(payload, "name");
  return { status: "error", error: "core.unexpected", ...(name === undefined ? {} : { name }) };
}

export type RevokeTokenAction = (previous: RevokeTokenFormState, formData: FormData) => Promise<RevokeTokenFormState>;
export type RevokeGrantAction = (previous: RevokeGrantFormState, formData: FormData) => Promise<RevokeGrantFormState>;

/** What a confirmed revoke or disconnect came to: done, or the user-facing error to show in the dialog. */
export type TokenManagerConfirmResult = { readonly ok: true } | { readonly ok: false; readonly error: string };

/** Everything a confirmation control needs, in the module's copy, for an app that brings its own (`confirmButton`). */
export interface TokenManagerConfirmProps {
  /** The trigger's visible text ("Revoke"). */
  readonly label: string;
  /** The trigger's accessible name, naming the token or app ("Revoke: Laptop"). */
  readonly ariaLabel: string;
  /** The dialog's title, a question naming the token or app. */
  readonly title: string;
  /** The stakes, in one line. */
  readonly description: string;
  /** The destructive confirm button's label. */
  readonly confirmLabel: string;
  /** The confirm button's label while the action runs. */
  readonly pendingLabel: string;
  /** Runs the revoke or disconnect; it never rejects. */
  readonly onConfirm: () => Promise<TokenManagerConfirmResult>;
}

/**
 * One part of the token page: the tool catalog, the MCP token form (with the token just issued), the API scopes with
 * their form, the owner's tokens, the apps connected through OAuth.
 */
export type TokenManagerSection = "tools" | "issue" | "api" | "tokens" | "grants";

/** Every section, in the order the page shows them. */
export const TOKEN_MANAGER_SECTIONS: readonly TokenManagerSection[] = ["tools", "issue", "api", "tokens", "grants"];

export type TokenManagerSlot = "root" | "section" | "heading" | "text" | "list" | "item" | "itemHeader" | "badge" | "details" | "snippet" | "code" | "actions";

/** One tool of the app's catalog, prepared on the server. */
export interface TokenManagerTool {
  readonly name: string;
  readonly description: string;
  /** "Reads", "Changes data", or that writes are off, already in the app's copy. */
  readonly accessText: string;
}

/** One scope the app declares for API tokens, prepared on the server. */
export interface TokenManagerApiScope {
  readonly name: string;
  readonly description: string;
  /** "Reads", "Changes data", or that writes are off, already in the app's copy. */
  readonly accessText: string;
  /** Offered on the form: a read scope, or a write scope while the app allows writes. */
  readonly isOffered: boolean;
}

/** One of the owner's tokens, prepared on the server. */
export interface TokenManagerRow {
  readonly id: string;
  readonly name: string;
  /** "AI assistant" or "Other apps", while the app offers both kinds. */
  readonly kindText?: string;
  /** Read only, or read and change, already in the app's copy; an API token's scopes. */
  readonly scopeText: string;
  /** Active, expiring in n days, or expired. */
  readonly statusText: string;
  readonly isExpired: boolean;
  /** Created, valid until and last used, already formatted. */
  readonly details: readonly string[];
}

/** One app connected through OAuth, prepared on the server. */
export interface TokenManagerGrant {
  readonly id: string;
  readonly clientName: string;
  /** Read only, or read and change, already in the app's copy. */
  readonly scopeText: string;
  /** Connected on and last used, already formatted. */
  readonly details: readonly string[];
}

export interface TokenManagerProps {
  readonly tools: readonly TokenManagerTool[];
  readonly tokens: readonly TokenManagerRow[];
  /** Offers write tokens; off, every token reads only. */
  readonly allowWrites: boolean;
  /** The per-account limit, for the form's note. */
  readonly maxTokens: number;
  readonly issueAction: IssueTokenAction;
  readonly revokeAction: RevokeTokenAction;
  /** The connected apps; leave out while OAuth is off, and the section is not shown. */
  readonly grants?: readonly TokenManagerGrant[];
  /** Disconnects one app; needed with `grants`. */
  readonly revokeGrantAction?: RevokeGrantAction;
  /**
   * The app's API scopes (`apiTokens`); with them the page lists them and offers a second form for tokens
   * for other apps, submitted to `issueAction` with `kind=api`. Leave out, and the page offers MCP tokens only.
   */
  readonly apiScopes?: readonly TokenManagerApiScope[];
  /**
   * The sections to show, for an app that lays them out itself (tabs, an accordion): render one `TokenManager` per
   * place with the sections it holds. Leave out for every section. The page keeps its own order whatever the order
   * given here; a section whose data is missing (`api` without `apiScopes`, `grants` without `grants`) stays hidden.
   */
  readonly sections?: readonly TokenManagerSection[];
  /**
   * The app's own confirmation control for revoke and disconnect, so every destructive control of the app looks the
   * same. Leave out for the built-in dialog (`Modal` of `@softure-ai/ui`).
   */
  readonly confirmButton?: (props: TokenManagerConfirmProps) => ReactNode;
  readonly messages: McpAccessMessages;
  /** Locale of the built-in copy of the ui primitives. */
  readonly locale?: Locale;
  readonly classNames?: ClassNames<TokenManagerSlot>;
  readonly unstyled?: boolean;
}

const DEFAULT_CLASSES: Readonly<Record<TokenManagerSlot, string>> = {
  root: "sft:flex sft:flex-col sft:gap-4 sft:font-sans",
  section: "sft:flex sft:flex-col sft:gap-3 sft:border-t sft:border-border sft:pt-4 sft:first-of-type:border-t-0 sft:first-of-type:pt-0",
  heading: "sft:m-0 sft:text-base sft:font-semibold sft:text-foreground",
  text: "sft:m-0 sft:text-sm sft:text-muted",
  list: "sft:m-0 sft:flex sft:list-none sft:flex-col sft:gap-3 sft:p-0",
  item: "sft:flex sft:flex-col sft:gap-1",
  itemHeader: "sft:flex sft:items-center sft:justify-between sft:gap-2",
  badge: "sft:text-xs sft:font-medium sft:text-muted",
  details: "sft:m-0 sft:text-xs sft:text-muted",
  snippet: "sft:flex sft:flex-col sft:gap-1.5",
  actions: "sft:flex sft:flex-wrap sft:items-center sft:gap-2",
  code: "sft:m-0 sft:block sft:overflow-x-auto sft:whitespace-normal sft:break-words sft:rounded-control sft:border sft:border-border sft:bg-surface-raised sft:p-4 sft:font-mono sft:text-xs sft:text-foreground",
};

type Slot = (part: TokenManagerSlot) => string | undefined;

/** A labelled snippet with a copy button. */
function Snippet({ title, value, messages, slot, unstyled }: { title: string; value: string; messages: McpAccessMessages; slot: Slot; unstyled: boolean | undefined }) {
  const [isCopied, setIsCopied] = useState(false);
  function copy() {
    void navigator.clipboard.writeText(value).then(
      () => setIsCopied(true),
      // Clipboard access can be refused; the text stays on screen to select by hand.
      () => setIsCopied(false),
    );
  }
  return (
    <div className={slot("snippet")}>
      <div className={slot("itemHeader")}>
        <p className={slot("heading")}>{title}</p>
        <Button variant="secondary" size="sm" onClick={copy} unstyled={unstyled}>
          {isCopied ? messages.issued.copied : messages.issued.copy}
        </Button>
      </div>
      <pre className={slot("code")}>{value}</pre>
    </div>
  );
}

function IssuedTokenPanel({
  issued,
  onDone,
  messages,
  slot,
  unstyled,
}: {
  issued: IssuedToken;
  onDone: () => void;
  messages: McpAccessMessages;
  slot: Slot;
  unstyled: boolean | undefined;
}) {
  const snippet = (title: string, value: string) => <Snippet title={title} value={value} messages={messages} slot={slot} unstyled={unstyled} />;
  const headingRef = useRef<HTMLHeadingElement>(null);
  // Once per issued token, so a screen reader announces it; not on re-renders while the owner copies.
  useEffect(() => {
    headingRef.current?.focus();
  }, [issued.id]);
  return (
    <section className={slot("section")}>
      <h3 ref={headingRef} tabIndex={-1} className={slot("heading")}>{formatMessage(messages.issued.title, { name: issued.name })}</h3>
      <p className={slot("text")}>{messages.issued.once}</p>
      <p className={slot("text")}>
        {issued.expiresText} {issued.canWrite ? messages.issued.readWrite : messages.issued.readOnly}
      </p>
      {snippet(messages.issued.promptTitle, issued.setup.assistantPrompt)}
      <p className={slot("text")}>{messages.issued.promptHint}</p>
      <div className={slot("actions")}>
        <ButtonLink href={issued.setup.claudeCodeLink} variant="secondary" size="sm" unstyled={unstyled}>
          {messages.issued.openClaudeCode}
        </ButtonLink>
      </div>
      {snippet(messages.issued.commandTitle, issued.setup.claudeCodeCommand)}
      {snippet(messages.issued.jsonTitle, issued.setup.jsonConfig)}
      {snippet(messages.issued.desktopTitle, issued.setup.desktopConfig)}
      {snippet(messages.issued.headerTitle, `${issued.setup.endpointUrl}\nAuthorization: ${issued.setup.authorizationHeader}`)}
      <div className={slot("actions")}>
        <Button variant="primary" onClick={onDone} unstyled={unstyled}>
          {messages.issued.done}
        </Button>
      </div>
    </section>
  );
}

function IssueForm({
  action,
  allowWrites,
  maxTokens,
  messages,
  locale,
  slot,
  unstyled,
}: {
  action: IssueTokenAction;
  allowWrites: boolean;
  maxTokens: number;
  messages: McpAccessMessages;
  locale: Locale | undefined;
  slot: Slot;
  unstyled: boolean | undefined;
}) {
  const [state, formAction, isPending] = useGuardedActionState(action, { status: "idle" }, getRejectedIssueState);
  // The id of the issued token the owner dismissed; a new one shows again.
  const [dismissedId, setDismissedId] = useState<string | null>(null);
  const issued = state.status === "ok" && state.issued.id !== dismissedId ? state.issued : null;
  const formRef = useRef<HTMLFormElement>(null);
  function dismiss(id: string) {
    setDismissedId(id);
    // The focused "Done" button unmounts with the panel; once it is gone, the name field is the next step.
    requestAnimationFrame(() => {
      const field = formRef.current?.elements.namedItem("name");
      if (field instanceof HTMLInputElement) field.focus();
    });
  }
  return (
    <>
      <section className={slot("section")}>
        <h2 className={slot("heading")}>{messages.issue.title}</h2>
        <form ref={formRef} action={formAction} className={slot("list")}>
          <TextField
            name="name"
            label={messages.issue.name}
            hint={messages.issue.nameHint}
            maxLength={MAX_TOKEN_NAME_LENGTH}
            required
            autoComplete="off"
            defaultValue={state.status === "error" ? (state.name ?? "") : ""}
            locale={locale}
            unstyled={unstyled}
          />
          {allowWrites ? <Checkbox name="canWrite" label={messages.issue.canWrite} description={messages.issue.canWriteHint} unstyled={unstyled} /> : null}
          <p className={slot("text")}>{formatMessage(messages.issue.limit, { max: maxTokens })}</p>
          <FormError message={state.status === "error" ? (state.message ?? getTokenErrorMessage(messages, state.error)) : undefined} unstyled={unstyled} />
          <div className={slot("actions")}>
            <Button type="submit" variant="primary" pending={isPending} unstyled={unstyled}>
              {isPending ? messages.issue.pending : messages.issue.submit}
            </Button>
          </div>
        </form>
      </section>
      {issued === null ? null : <IssuedTokenPanel issued={issued} onDone={() => dismiss(issued.id)} messages={messages} slot={slot} unstyled={unstyled} />}
    </>
  );
}

function IssuedApiTokenPanel({
  issued,
  onDone,
  messages,
  slot,
  unstyled,
}: {
  issued: IssuedApiTokenView;
  onDone: () => void;
  messages: McpAccessMessages;
  slot: Slot;
  unstyled: boolean | undefined;
}) {
  const snippet = (title: string, value: string) => <Snippet key={title} title={title} value={value} messages={messages} slot={slot} unstyled={unstyled} />;
  const headingRef = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    headingRef.current?.focus();
  }, [issued.id]);
  return (
    <section className={slot("section")}>
      <h3 ref={headingRef} tabIndex={-1} className={slot("heading")}>{formatMessage(messages.apiIssued.title, { name: issued.name })}</h3>
      <p className={slot("text")}>{messages.apiIssued.once}</p>
      <p className={slot("text")}>
        {issued.expiresText} {formatMessage(messages.apiIssued.scopes, { scopes: issued.scopes.join(", ") })}
      </p>
      {snippet(messages.apiIssued.tokenTitle, issued.token)}
      {snippet(messages.apiIssued.headerTitle, `Authorization: ${issued.authorizationHeader}`)}
      {issued.examples.map((example) => snippet(example.title, example.text))}
      <div className={slot("actions")}>
        <Button variant="primary" onClick={onDone} unstyled={unstyled}>
          {messages.issued.done}
        </Button>
      </div>
    </section>
  );
}

function ApiIssueForm({
  action,
  scopes,
  maxTokens,
  messages,
  locale,
  slot,
  unstyled,
}: {
  action: IssueTokenAction;
  scopes: readonly TokenManagerApiScope[];
  maxTokens: number;
  messages: McpAccessMessages;
  locale: Locale | undefined;
  slot: Slot;
  unstyled: boolean | undefined;
}) {
  const [state, formAction, isPending] = useGuardedActionState(action, { status: "idle" }, getRejectedIssueState);
  const [dismissedId, setDismissedId] = useState<string | null>(null);
  const issued = state.status === "api-ok" && state.issued.id !== dismissedId ? state.issued : null;
  const formRef = useRef<HTMLFormElement>(null);
  function dismiss(id: string) {
    setDismissedId(id);
    requestAnimationFrame(() => {
      const field = formRef.current?.elements.namedItem("name");
      if (field instanceof HTMLInputElement) field.focus();
    });
  }
  return (
    <>
      <section className={slot("section")}>
        <h2 className={slot("heading")}>{messages.apiIssue.title}</h2>
        <form ref={formRef} action={formAction} className={slot("list")}>
          <input type="hidden" name="kind" value="api" />
          <TextField
            name="name"
            label={messages.apiIssue.name}
            hint={messages.apiIssue.nameHint}
            maxLength={MAX_TOKEN_NAME_LENGTH}
            required
            autoComplete="off"
            defaultValue={state.status === "error" ? (state.name ?? "") : ""}
            locale={locale}
            unstyled={unstyled}
          />
          <p className={slot("heading")}>{messages.apiIssue.scopes}</p>
          {scopes
            .filter((scope) => scope.isOffered)
            .map((scope) => (
              <Checkbox key={scope.name} name={`scope:${scope.name}`} label={scope.name} description={scope.description} unstyled={unstyled} />
            ))}
          <p className={slot("text")}>{formatMessage(messages.issue.limit, { max: maxTokens })}</p>
          <FormError message={state.status === "error" ? (state.message ?? getTokenErrorMessage(messages, state.error)) : undefined} unstyled={unstyled} />
          <div className={slot("actions")}>
            <Button type="submit" variant="primary" pending={isPending} unstyled={unstyled}>
              {isPending ? messages.apiIssue.pending : messages.apiIssue.submit}
            </Button>
          </div>
        </form>
      </section>
      {issued === null ? null : <IssuedApiTokenPanel issued={issued} onDone={() => dismiss(issued.id)} messages={messages} slot={slot} unstyled={unstyled} />}
    </>
  );
}

/** The built-in confirmation: a danger trigger that opens a narrow dialog with Cancel and the destructive confirm. */
function ConfirmDialogButton({ label, ariaLabel, title, description, confirmLabel, pendingLabel, onConfirm, unstyled }: TokenManagerConfirmProps & { unstyled: boolean | undefined }) {
  const [isOpen, setIsOpen] = useState(false);
  const [isPending, setIsPending] = useState(false);
  const [error, setError] = useState<string | undefined>(undefined);
  function close() {
    setIsOpen(false);
    setError(undefined);
  }
  async function confirm() {
    setIsPending(true);
    setError(undefined);
    const result = await onConfirm();
    setIsPending(false);
    if (result.ok) close();
    else setError(result.error);
  }
  return (
    <>
      <Button
        variant="danger"
        size="sm"
        aria-label={ariaLabel}
        aria-haspopup="dialog"
        onClick={() => setIsOpen(true)}
        // A 44 px target on a phone, the row's compact size from md up.
        className={unstyled === true ? undefined : "sft:min-h-11 sft:md:min-h-0"}
        unstyled={unstyled}
      >
        {label}
      </Button>
      {isOpen ? (
        // Cancel, Escape and the backdrop close it, and the Modal hands focus back to the trigger.
        <Modal title={title} width="confirmation" onClose={close} isDismissible={!isPending} unstyled={unstyled}>
          <ModalBody unstyled={unstyled}>
            <p className={unstyled === true ? undefined : "sft:m-0 sft:text-sm sft:text-foreground"}>{description}</p>
          </ModalBody>
          <ModalFooter onCancel={close} isPending={isPending} error={error} unstyled={unstyled}>
            <Button variant="danger" pending={isPending} onClick={() => void confirm()} unstyled={unstyled}>
              {isPending ? pendingLabel : confirmLabel}
            </Button>
          </ModalFooter>
        </Modal>
      ) : null}
    </>
  );
}

/** Runs a revoke-style server action for one id outside a form, as a confirmation's `onConfirm`. */
function createConfirmRun(action: RevokeTokenAction | RevokeGrantAction, id: string, messages: McpAccessMessages): () => Promise<TokenManagerConfirmResult> {
  return async () => {
    const formData = new FormData();
    formData.set("id", id);
    try {
      const state = await action({ status: "idle" }, formData);
      return state.status === "error" ? { ok: false, error: getTokenErrorMessage(messages, state.error) } : { ok: true };
    } catch (rejection: unknown) {
      // A rejected action (network failure, a stale server action) becomes the generic error in the dialog.
      console.error("TokenManager: the revoke action rejected", rejection);
      return { ok: false, error: messages.errors.core.unexpected };
    }
  };
}

function ConfirmControl({ props, confirmButton, unstyled }: { props: TokenManagerConfirmProps; confirmButton: TokenManagerProps["confirmButton"]; unstyled: boolean | undefined }) {
  return confirmButton === undefined ? <ConfirmDialogButton {...props} unstyled={unstyled} /> : <>{confirmButton(props)}</>;
}

function TokenItem({
  row,
  action,
  confirmButton,
  messages,
  slot,
  unstyled,
}: {
  row: TokenManagerRow;
  action: RevokeTokenAction;
  confirmButton: TokenManagerProps["confirmButton"];
  messages: McpAccessMessages;
  slot: Slot;
  unstyled: boolean | undefined;
}) {
  const confirm: TokenManagerConfirmProps = {
    label: messages.list.revoke,
    ariaLabel: `${messages.list.revoke}: ${row.name}`,
    title: formatMessage(messages.list.confirmTitle, { name: row.name }),
    description: messages.list.confirmText,
    confirmLabel: messages.list.revoke,
    pendingLabel: messages.list.revoking,
    onConfirm: createConfirmRun(action, row.id, messages),
  };
  return (
    <li className={slot("item")} data-token-id={row.id}>
      <div className={slot("itemHeader")}>
        <p className={slot("heading")}>{row.name}</p>
        <ConfirmControl props={confirm} confirmButton={confirmButton} unstyled={unstyled} />
      </div>
      <p className={row.isExpired ? slot("details") : slot("badge")}>
        {row.kindText === undefined ? null : `${row.kindText} · `}
        {row.statusText} · {row.scopeText}
      </p>
      <p className={slot("details")}>{row.details.join(" · ")}</p>
    </li>
  );
}

function GrantItem({
  grant,
  action,
  confirmButton,
  messages,
  slot,
  unstyled,
}: {
  grant: TokenManagerGrant;
  action: RevokeGrantAction;
  confirmButton: TokenManagerProps["confirmButton"];
  messages: McpAccessMessages;
  slot: Slot;
  unstyled: boolean | undefined;
}) {
  const confirm: TokenManagerConfirmProps = {
    label: messages.grants.disconnect,
    ariaLabel: `${messages.grants.disconnect}: ${grant.clientName}`,
    title: formatMessage(messages.grants.confirmTitle, { name: grant.clientName }),
    description: messages.grants.confirmText,
    confirmLabel: messages.grants.disconnect,
    pendingLabel: messages.grants.disconnecting,
    onConfirm: createConfirmRun(action, grant.id, messages),
  };
  return (
    <li className={slot("item")} data-grant-id={grant.id}>
      <div className={slot("itemHeader")}>
        <p className={slot("heading")}>{grant.clientName}</p>
        <ConfirmControl props={confirm} confirmButton={confirmButton} unstyled={unstyled} />
      </div>
      <p className={slot("badge")}>{grant.scopeText}</p>
      <p className={slot("details")}>{grant.details.join(" · ")}</p>
    </li>
  );
}

export function TokenManager({
  tools,
  tokens,
  allowWrites,
  maxTokens,
  issueAction,
  revokeAction,
  grants,
  revokeGrantAction,
  apiScopes,
  sections = TOKEN_MANAGER_SECTIONS,
  confirmButton,
  messages,
  locale,
  classNames,
  unstyled,
}: TokenManagerProps) {
  const slot = createSlotClassGetter({ defaults: DEFAULT_CLASSES, classNames, unstyled });
  const isShown = (section: TokenManagerSection) => sections.includes(section);
  return (
    <div className={slot("root")}>
      {isShown("tools") ? (
        <section className={slot("section")}>
          <h2 className={slot("heading")}>{messages.tools.title}</h2>
          {tools.length === 0 ? (
            <p className={slot("text")}>{messages.tools.empty}</p>
          ) : (
            <ul className={slot("list")}>
              {tools.map((tool) => (
                <li key={tool.name} className={slot("item")}>
                  <div className={slot("itemHeader")}>
                    <code className={slot("heading")}>{tool.name}</code>
                    <span className={slot("badge")}>{tool.accessText}</span>
                  </div>
                  <p className={slot("text")}>{tool.description}</p>
                </li>
              ))}
            </ul>
          )}
        </section>
      ) : null}
      {isShown("issue") ? (
        <IssueForm action={issueAction} allowWrites={allowWrites} maxTokens={maxTokens} messages={messages} locale={locale} slot={slot} unstyled={unstyled} />
      ) : null}
      {apiScopes === undefined || !isShown("api") ? null : (
        <>
          <section className={slot("section")}>
            <h2 className={slot("heading")}>{messages.apiScopes.title}</h2>
            <p className={slot("text")}>{messages.apiScopes.lead}</p>
            <ul className={slot("list")}>
              {apiScopes.map((scope) => (
                <li key={scope.name} className={slot("item")}>
                  <div className={slot("itemHeader")}>
                    <code className={slot("heading")}>{scope.name}</code>
                    <span className={slot("badge")}>{scope.accessText}</span>
                  </div>
                  <p className={slot("text")}>{scope.description}</p>
                </li>
              ))}
            </ul>
          </section>
          <ApiIssueForm action={issueAction} scopes={apiScopes} maxTokens={maxTokens} messages={messages} locale={locale} slot={slot} unstyled={unstyled} />
        </>
      )}
      {isShown("tokens") ? (
        <section className={slot("section")}>
          <h2 className={slot("heading")}>{messages.list.title}</h2>
          {tokens.length === 0 ? (
            <p className={slot("text")}>{messages.list.empty}</p>
          ) : (
            <ul className={slot("list")}>
              {tokens.map((row) => (
                <TokenItem key={row.id} row={row} action={revokeAction} confirmButton={confirmButton} messages={messages} slot={slot} unstyled={unstyled} />
              ))}
            </ul>
          )}
        </section>
      ) : null}
      {grants === undefined || revokeGrantAction === undefined || !isShown("grants") ? null : (
        <section className={slot("section")}>
          <h2 className={slot("heading")}>{messages.grants.title}</h2>
          <p className={slot("text")}>{messages.grants.lead}</p>
          {grants.length === 0 ? (
            <p className={slot("text")}>{messages.grants.empty}</p>
          ) : (
            <ul className={slot("list")}>
              {grants.map((grant) => (
                <GrantItem key={grant.id} grant={grant} action={revokeGrantAction} confirmButton={confirmButton} messages={messages} slot={slot} unstyled={unstyled} />
              ))}
            </ul>
          )}
        </section>
      )}
    </div>
  );
}
