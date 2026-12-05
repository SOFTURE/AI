import { createServer, type IncomingHttpHeaders, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { chromium, type Browser, type Page } from "@playwright/test";
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import {
  chooseOption,
  expectFieldAbsent,
  expectFieldPresent,
  expectPageStatus,
  followLink,
  listRow,
  logIn,
  openPageAsNewClient,
  readHref,
  readSelectedValue,
  registerAccount,
  selectField,
  shown,
  signInPerFile,
  submitLogin,
  tickCheckbox,
  type AuthFormCopy,
} from "@softure-ai/testing/playwright";
import { CHROMIUM_PATH, hasChromium } from "./chromium.js";

// A tiny app with the markup the helpers drive: auth forms answered by a POST, the ui select, links
// and a page that answers 404. Its pages are plain HTML, so the tests need no build.

const COPY: AuthFormCopy = {
  fields: { email: "Email", password: "Password", consent: "I accept the terms." },
  register: { submit: "Create account" },
  login: { submit: "Log in" },
};
const PASSWORD = "correct horse battery";

// A consent box drawn by the label over a clipped native input (`sr-only`): the mouse cannot reach the input.
const HIDDEN_CONSENT = `<label style="position:relative;display:inline-flex;gap:8px">
  <input type="checkbox" name="consent" required style="position:absolute;width:1px;height:1px;margin:-1px;padding:0;overflow:hidden;clip:rect(0,0,0,0);white-space:nowrap;border:0">
  <span aria-hidden="true" style="display:inline-block;width:16px;height:16px;border:1px solid"></span>
  <span>I accept the <a href="/terms">terms</a>.</span>
</label>`;

function renderAuthForm(kind: "register" | "login", consentMarkup?: string): string {
  const visibleConsent = `<label><input type="checkbox" name="consent" required> ${COPY.fields.consent}</label>`;
  const consent = kind === "register" ? (consentMarkup ?? visibleConsent) : "";
  const submit = kind === "register" ? COPY.register.submit : COPY.login.submit;
  return `<main><form id="form">
    <label for="email">${COPY.fields.email}</label><input id="email" name="email" type="email">
    <label for="password">${COPY.fields.password}</label><input id="password" name="password" type="password">
    ${consent}
    <button>${submit}</button>
    <p role="status" id="status"></p>
  </form>
  <script>
    document.getElementById("form").addEventListener("submit", async (event) => {
      event.preventDefault();
      const response = await fetch("/api/${kind}", { method: "POST", body: new FormData(event.target) });
      if (response.ok) location.assign("/account");
      else document.getElementById("status").textContent = "refused";
    });
  </script></main>`;
}

// A login form that behaves like a React form action: the button is busy while the request runs, and the form resets
// a moment after the answer arrives (when the action's render commits), not when it arrives.
const RESETTING_LOGIN_PAGE = `<main><form id="form">
  <label for="email">${COPY.fields.email}</label><input id="email" name="email" type="email" required>
  <label for="password">${COPY.fields.password}</label><input id="password" name="password" type="password" required>
  <button id="submit">${COPY.login.submit}</button>
  <p role="alert" id="alert"></p>
</form>
<script>
  const form = document.getElementById("form");
  const submit = document.getElementById("submit");
  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    submit.disabled = true;
    submit.setAttribute("aria-busy", "true");
    await fetch("/api/login", { method: "POST", body: new FormData(form) });
    setTimeout(() => {
      form.reset();
      document.getElementById("alert").textContent = "refused";
      submit.disabled = false;
      submit.removeAttribute("aria-busy");
    }, 400);
  });
</script></main>`;

// A login form whose action answers like a redirecting server action: the headers come at once, the body (the landing
// page's server render) more than 5 s later, and the button stays busy until the body is in.
const STREAMING_LOGIN_PAGE = `<main><form id="form">
  <label for="email">${COPY.fields.email}</label><input id="email" name="email" type="email" required>
  <label for="password">${COPY.fields.password}</label><input id="password" name="password" type="password" required>
  <button id="submit">${COPY.login.submit}</button>
</form>
<div id="landing"></div>
<script>
  const form = document.getElementById("form");
  const submit = document.getElementById("submit");
  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    submit.setAttribute("aria-busy", "true");
    const response = await fetch("/api/login-streaming", { method: "POST", body: new FormData(form) });
    document.getElementById("landing").textContent = await response.text();
    submit.removeAttribute("aria-busy");
  });
</script></main>`;

const STREAMED_BODY_DELAY_MS = 5_500;

// A login form that leaves for the landing page on the answer's headers, before its body is in: the browser cuts the
// request off when the landing page commits.
const LEAVING_LOGIN_PAGE = `<main><form id="form">
  <label for="email">${COPY.fields.email}</label><input id="email" name="email" type="email" required>
  <label for="password">${COPY.fields.password}</label><input id="password" name="password" type="password" required>
  <button id="submit">${COPY.login.submit}</button>
</form>
<script>
  const form = document.getElementById("form");
  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    const response = await fetch("/api/login-leaving", { method: "POST", body: new FormData(form) });
    if (response.ok) location.assign("/account");
  });
</script></main>`;

const LEAVING_BODY_DELAY_MS = 1_000;

const SELECT_PAGE = `<main><form>
  <div>
    <input type="hidden" name="currency" value="PLN">
    <button type="button" role="combobox" aria-expanded="false" aria-controls="list">PLN</button>
    <ul role="listbox" id="list" hidden>
      <li role="option" data-value="PLN">Polish zloty</li>
      <li role="option" data-value="EUR">Euro</li>
    </ul>
  </div>
  <ul><li>Euro</li><li>Dollar</li></ul>
</form>
<script>
  const trigger = document.querySelector('[role="combobox"]');
  const list = document.getElementById("list");
  const input = document.querySelector('input[name="currency"]');
  trigger.addEventListener("click", () => { list.hidden = false; trigger.setAttribute("aria-expanded", "true"); });
  for (const option of list.querySelectorAll('[role="option"]')) {
    option.addEventListener("click", () => { input.value = option.dataset.value; trigger.textContent = option.dataset.value; list.hidden = true; });
  }
</script></main>`;

// A page mid-stream: the shown part and React's hidden copy of a late Suspense boundary (`<div hidden id="S:0">`),
// which stays in the DOM until React swaps it in. The copy drops the script and renames the ids, so its labels name
// its own inputs. The test pages carry at most one script.
function renderStreamedPage(shownMarkup: string): string {
  const [beforeScript = "", afterScript = ""] = shownMarkup.split("</script>");
  const withoutScript = afterScript === "" ? shownMarkup : beforeScript.slice(0, beforeScript.lastIndexOf("<script>")) + afterScript;
  const copy = withoutScript.replace(/ (id|for)="([^"]+)"/g, ' $1="$2-copy"');
  return `${shownMarkup}<div hidden id="S:0">${copy}</div>`;
}

const CSS_HIDDEN_PAGE = `<main><p data-x="a">Shown</p><p data-x="a" style="display:none">Styled away</p>
  <div hidden id="S:0"><p data-x="a">Streamed copy</p></div></main>`;

// An app that keeps its own UI in `[hidden]` containers (a wizard step, a fieldset whose values must survive) while
// React's hidden streamed copies of late boundaries wait in the DOM, in the `div` shape and in the table-body shape.
const APP_HIDDEN_PAGE = `<main>
  <section hidden><label>Age <input name="age" value="41"></label></section>
  <fieldset disabled hidden><input name="city" value="Gdansk"></fieldset>
  <table><tbody><tr><td data-x="row">Shown row</td></tr></tbody></table>
  <div hidden id="S:0"><section><input name="age" value="streamed"></section></div>
  <table hidden><tbody id="S:1"><tr><td data-x="row">Streamed row</td></tr></tbody></table></main>`;

const CHECKBOX_PAGE = `<main>
  <label><input type="checkbox" name="ticked" checked> Ticked</label>
  <label><input type="checkbox" name="locked" disabled> Locked</label>
</main>`;

let server: Server;
let baseURL: string;
let browser: Browser;
let lastHeaders: IncomingHttpHeaders = {};
let registered: string[] = [];
let loggedIn: string[] = [];
let submissions: string[] = [];
const passwords = new Map<string, string>();

function sendHtml(response: import("node:http").ServerResponse, status: number, body: string): void {
  response.writeHead(status, { "content-type": "text/html; charset=utf-8" });
  response.end(`<!doctype html><html><body>${body}</body></html>`);
}

async function readBody(request: import("node:http").IncomingMessage): Promise<string> {
  const chunks: Buffer[] = [];
  for await (const chunk of request) chunks.push(chunk as Buffer);
  return Buffer.concat(chunks).toString("utf8");
}

beforeAll(async () => {
  server = createServer((request, response) => {
    void (async () => {
      lastHeaders = request.headers;
      const path = new URL(request.url ?? "/", "http://localhost").pathname;
      if (request.method === "POST") {
        const body = await readBody(request);
        const email = /name="email"\r\n\r\n([^\r]*)/.exec(body)?.[1] ?? "";
        const password = /name="password"\r\n\r\n([^\r]*)/.exec(body)?.[1] ?? "";
        submissions.push(path);
        if (path === "/api/login-streaming") {
          response.writeHead(200, { "content-type": "text/plain; charset=utf-8" });
          response.flushHeaders();
          setTimeout(() => response.end("Landing"), STREAMED_BODY_DELAY_MS);
          return;
        }
        if (path === "/api/login-leaving") {
          response.writeHead(200, { "content-type": "text/plain; charset=utf-8" });
          response.flushHeaders();
          setTimeout(() => response.end("Landing"), LEAVING_BODY_DELAY_MS);
          return;
        }
        // An address that starts with "refused-" cannot register; an address put in `registered` by a test has PASSWORD.
        const isAccepted =
          path === "/api/register"
            ? !email.startsWith("refused-") && !registered.includes(email)
            : registered.includes(email) && password === (passwords.get(email) ?? PASSWORD);
        if (isAccepted && path === "/api/register") {
          registered.push(email);
          passwords.set(email, password);
        }
        if (isAccepted && path === "/api/login") loggedIn.push(email);
        response.writeHead(isAccepted ? 200 : 401).end();
        return;
      }
      if (path === "/register") return sendHtml(response, 200, renderAuthForm("register"));
      if (path === "/register-hidden-consent") return sendHtml(response, 200, renderAuthForm("register", HIDDEN_CONSENT));
      if (path === "/checkboxes") return sendHtml(response, 200, CHECKBOX_PAGE);
      if (path === "/login") return sendHtml(response, 200, renderAuthForm("login"));
      if (path === "/login-streaming") return sendHtml(response, 200, STREAMING_LOGIN_PAGE);
      if (path === "/login-leaving") return sendHtml(response, 200, LEAVING_LOGIN_PAGE);
      if (path === "/login-resetting") return sendHtml(response, 200, RESETTING_LOGIN_PAGE);
      if (path === "/account") return sendHtml(response, 200, "<h1>Account</h1>");
      if (path === "/select") return sendHtml(response, 200, SELECT_PAGE);
      if (path === "/streamed/select") return sendHtml(response, 200, renderStreamedPage(SELECT_PAGE));
      if (path === "/streamed/register") return sendHtml(response, 200, renderStreamedPage(renderAuthForm("register")));
      if (path === "/streamed/login") return sendHtml(response, 200, renderStreamedPage(renderAuthForm("login")));
      if (path === "/css-hidden") return sendHtml(response, 200, CSS_HIDDEN_PAGE);
      if (path === "/app-hidden") return sendHtml(response, 200, APP_HIDDEN_PAGE);
      if (path === "/links") {
        return sendHtml(response, 200, `<a href="/account">Account</a><a href="https://app.example.com/register?ref=1">Register</a><a>Nowhere</a>`);
      }
      if (path === "/register-target") return sendHtml(response, 200, "target");
      return sendHtml(response, 404, "<h1>Not found</h1>");
    })();
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  baseURL = `http://127.0.0.1:${String((server.address() as AddressInfo).port)}`;
  if (hasChromium) browser = await chromium.launch({ executablePath: CHROMIUM_PATH });
});

afterAll(async () => {
  await browser?.close();
  await new Promise<void>((resolve) => server.close(() => resolve()));
});

afterEach(() => {
  registered = [];
  loggedIn = [];
  submissions = [];
  passwords.clear();
});

async function openPage(): Promise<Page> {
  const context = await browser.newContext({ baseURL });
  return context.newPage();
}

describe.skipIf(!hasChromium)("Playwright helpers in a browser", () => {
  it("registers through the form and lands on the account page", async () => {
    const page = await openPage();
    await registerAccount(page, { copy: COPY, email: "ada@example.com", password: PASSWORD });
    expect(new URL(page.url()).pathname).toBe("/account");
    expect(registered).toEqual(["ada@example.com"]);
    await page.context().close();
  });

  it("registers through a form whose consent input is visually hidden under the label's own box", async () => {
    const page = await openPage();
    await registerAccount(page, { copy: COPY, email: "grace@example.com", password: PASSWORD, path: "/register-hidden-consent" });
    expect(new URL(page.url()).pathname).toBe("/account");
    expect(registered).toEqual(["grace@example.com"]);
    await page.context().close();
  });

  it("leaves a ticked checkbox ticked and rejects one that cannot be ticked", async () => {
    const page = await openPage();
    await page.goto("/checkboxes");
    await tickCheckbox(page.getByLabel("Ticked"));
    await expect(page.getByLabel("Ticked").isChecked()).resolves.toBe(true);
    await expect(tickCheckbox(page.getByLabel("Locked"), { timeout: 500 })).rejects.toThrow(/a disabled checkbox cannot be ticked/);
    await page.context().close();
  });

  it("logs in through the form, and submitLogin leaves a refusal on the page", async () => {
    registered = ["ada@example.com"];
    const page = await openPage();
    await logIn(page, { copy: COPY, email: "ada@example.com", password: PASSWORD });
    expect(new URL(page.url()).pathname).toBe("/account");

    await page.goto("/login");
    await submitLogin(page, { copy: COPY, email: "ada@example.com", password: "wrong password" });
    expect(new URL(page.url()).pathname).toBe("/login");
    await page.context().close();
  });

  it("waits for a form action to settle, so the next submitLogin is not cleared by the late reset", async () => {
    registered = ["ada@example.com"];
    const page = await openPage();
    page.setDefaultTimeout(3000);
    await page.goto("/login-resetting");

    for (let attempt = 0; attempt < 3; attempt += 1) {
      await submitLogin(page, { copy: COPY, email: "ada@example.com", password: `wrong password ${String(attempt)}` });
    }

    expect(submissions).toEqual(["/api/login", "/api/login", "/api/login"]);
    await page.context().close();
  });

  it("waits for the action's whole answer, so a body that streams past the expect timeout still settles", async () => {
    const page = await openPage();
    await page.goto("/login-streaming");

    await submitLogin(page, { copy: COPY, email: "ada@example.com", password: PASSWORD });

    expect(await page.locator("#landing").textContent()).toBe("Landing");
    expect(await page.locator("form button[aria-busy]").count()).toBe(0);
    expect(submissions).toEqual(["/api/login-streaming"]);
    await page.context().close();
  });

  it("returns when the page leaves before the action's body is in, which cuts the request off", { timeout: 10_000 }, async () => {
    const page = await openPage();
    await page.goto("/login-leaving");
    const failed: string[] = [];
    page.on("requestfailed", (request) => failed.push(new URL(request.url()).pathname));

    await submitLogin(page, { copy: COPY, email: "ada@example.com", password: PASSWORD });

    expect(new URL(page.url()).pathname).toBe("/account");
    expect(failed).toEqual(["/api/login-leaving"]);
    expect(submissions).toEqual(["/api/login-leaving"]);
    await page.context().close();
  });

  it("fails logIn when the login does not land, unless the landing check is off", async () => {
    const page = await openPage();
    const options = { copy: COPY, email: "nobody@example.com", password: PASSWORD };
    await expect(logIn(page, { ...options, landingPath: "/account" }).then(() => "landed", () => "failed")).resolves.toBe("failed");
    await logIn(page, { ...options, landingPath: null });
    expect(new URL(page.url()).pathname).toBe("/login");
    await page.context().close();
  });

  it("registers one account for the file on the first signIn and logs it in on later ones", async () => {
    const account = signInPerFile({ copy: COPY });
    expect(account.email).toMatch(/^e2e-[0-9a-f-]{36}@example\.com$/);
    expect(account.password).toMatch(/^[0-9a-f-]{36}$/);
    expect(signInPerFile({ copy: COPY }).email).not.toBe(account.email);

    for (let test = 0; test < 3; test += 1) {
      const page = await openPage();
      await account.signIn(page);
      expect(new URL(page.url()).pathname).toBe("/account");
      await page.context().close();
    }
    expect(registered).toEqual([account.email]);
    expect(loggedIn).toEqual([account.email, account.email]);
    expect(submissions).toEqual(["/api/register", "/api/login", "/api/login"]);
  });

  it("registers again on the next signIn after a refused registration", async () => {
    const refused = signInPerFile({ copy: COPY, email: "refused-ada@example.com", password: PASSWORD });
    // The landing check waits for its timeout before it fails.
    const page = await openPage();
    await expect(refused.signIn(page).then(() => "signed in", () => "failed")).resolves.toBe("failed");
    await expect(refused.signIn(page).then(() => "signed in", () => "failed")).resolves.toBe("failed");
    expect(submissions).toEqual(["/api/register", "/api/register"]);
    expect(loggedIn).toEqual([]);
    await page.context().close();
  });

  it("opens a page as a new client with its own address and keeps the caller's headers", async () => {
    const first = await openPageAsNewClient(browser, { baseURL, extraHTTPHeaders: { "x-test": "1" } });
    await first.goto("/account");
    const firstAddress = lastHeaders["cf-connecting-ip"];
    expect(firstAddress).toMatch(/^198\.1[89]\.\d+\.\d+$/);
    expect(lastHeaders["x-test"]).toBe("1");
    const second = await openPageAsNewClient(browser, { baseURL });
    await second.goto("/account");
    expect(lastHeaders["cf-connecting-ip"]).toMatch(/^198\.1[89]\.\d+\.\d+$/);
    await first.context().close();
    await second.context().close();
  });

  it("chooses an option of the ui select by value and reads it back", async () => {
    const page = await openPage();
    await page.goto("/select");
    const field = selectField(page, "currency");
    expect(await readSelectedValue(field)).toBe("PLN");
    await chooseOption(field, "EUR");
    expect(await readSelectedValue(field)).toBe("EUR");
    await expect(chooseOption(field, "USD").then(() => "chosen", (error: Error) => error.message)).resolves.toContain('the select has no option "USD"');
    await page.context().close();
  });

  it("finds a list row without matching a select option of the same text", async () => {
    const page = await openPage();
    await page.goto("/select");
    await page.getByRole("combobox").click();
    expect(await page.locator("li").filter({ hasText: "Euro" }).count()).toBe(2);
    expect(await listRow(page, "Euro").count()).toBe(1);
    await page.context().close();
  });

  it("clicks a link that stays on the host and refuses one that leaves it", async () => {
    const page = await openPage();
    await page.goto("/links");
    await followLink(page, page.getByRole("link", { name: "Account" }), { expectedOrigin: null });
    expect(new URL(page.url()).pathname).toBe("/account");

    await page.goto("/links");
    const leaving = followLink(page, page.getByRole("link", { name: "Register" }), { expectedOrigin: null });
    await expect(leaving.then(() => "followed", (error: Error) => error.message)).resolves.toContain("leaves the host under test");
    await page.context().close();
  });

  it("follows a production link on the host under test with the page as referer", async () => {
    const page = await openPage();
    await page.goto("/links");
    await followLink(page, page.getByRole("link", { name: "Register" }), { expectedOrigin: "https://app.example.com" });
    expect(new URL(page.url()).pathname + new URL(page.url()).search).toBe("/register?ref=1");
    expect(lastHeaders.referer).toBe(`${baseURL}/links`);

    await page.goto("/links");
    const wrong = followLink(page, page.getByRole("link", { name: "Register" }), { expectedOrigin: "https://other.example.com" });
    await expect(wrong.then(() => "followed", (error: Error) => error.message)).resolves.toContain("must carry the production origin");
    await page.context().close();
  });

  it("reads an href and names the link that has none", async () => {
    const page = await openPage();
    await page.goto("/links");
    expect(await readHref(page.getByRole("link", { name: "Account" }))).toBe("/account");
    await expect(readHref(page.locator("a:not([href])"))).rejects.toThrow(/has no href/);
    await page.context().close();
  });

  describe("while React's hidden streamed copy of the page is in the DOM", () => {
    it("scopes a page-level locator to the shown page and keeps CSS-hidden elements", async () => {
      const page = await openPage();
      await page.goto("/css-hidden");
      expect(await page.locator('[data-x="a"]').count()).toBe(3);
      expect(await shown(page.locator('[data-x="a"]')).allTextContents()).toEqual(["Shown", "Styled away"]);
      expect(await shown(page.getByText("Streamed copy")).count()).toBe(0);
      await page.context().close();
    });

    it("keeps the elements inside the app's own [hidden] containers", async () => {
      const page = await openPage();
      await page.goto("/app-hidden");
      await expect(shown(page.locator('input[name="age"]')).inputValue()).resolves.toBe("41");
      await expect(shown(page.locator('input[name="city"]')).inputValue()).resolves.toBe("Gdansk");
      expect(await shown(page.locator('[data-x="row"]')).allTextContents()).toEqual(["Shown row"]);
      await page.context().close();
    });

    it("finds the select field and list row of the shown page", async () => {
      const page = await openPage();
      await page.goto("/streamed/select");
      expect(await page.locator('div:has(> input[type="hidden"][name="currency"])').count()).toBe(2);
      const field = selectField(page, "currency");
      expect(await readSelectedValue(field)).toBe("PLN");
      await chooseOption(field, "EUR");
      expect(await readSelectedValue(field)).toBe("EUR");
      expect(await listRow(page, "Dollar").count()).toBe(1);
      await page.context().close();
    });

    it("asserts form fields of the shown page only", async () => {
      const page = await openPage();
      await page.goto("/streamed/register");
      await expectFieldPresent(page, "consent", "registration asks for consent once");
      await page.context().close();
    });

    it("registers and logs in through the shown form", async () => {
      const page = await openPage();
      await registerAccount(page, { copy: COPY, email: "streamed@example.com", password: PASSWORD, path: "/streamed/register" });
      expect(registered).toEqual(["streamed@example.com"]);
      await page.goto("/streamed/login");
      await submitLogin(page, { copy: COPY, email: "streamed@example.com", password: PASSWORD });
      expect(loggedIn).toEqual(["streamed@example.com"]);
      await page.context().close();
    });
  });

  it("asserts page statuses and form fields with messages that say why", async () => {
    const page = await openPage();
    await expectPageStatus(page, "/account", 200);
    await expectPageStatus(page, "/hidden", 404);
    await expect(expectPageStatus(page, "/hidden", 200)).rejects.toThrow(/status of \/hidden/);

    await page.goto("/register");
    await expectFieldPresent(page, "consent", "registration asks for consent");
    await expectFieldAbsent(page, "role", "a visitor cannot pick a role");
    await expect(expectFieldAbsent(page, "email", "email must be gone")).rejects.toThrow(/email must be gone/);
    await page.context().close();
  });
});
