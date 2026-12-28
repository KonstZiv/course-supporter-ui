# Review rules — course-supporter-ui

Write every finding in Ukrainian. Keep code identifiers, file paths and quotes from the code exactly as they are.

Two apps share this repository: the author's panel (`src/main.tsx`) and the student's portal (`src/portal/main.tsx`).

## What counts as Important

Treat a finding as Important when the change can:
- lose what a person has typed or chosen: a submission, a comment, a test answer, an unsaved form;
- send a paid action twice, or show a price, a balance or a limit that is not the server's;
- show one person's data after another has signed in, or carry the author's key into the portal's bundle;
- put text from a file, a model or an author into the page as HTML;
- leave a person without a way forward: a blank page, an endless spinner, a refusal with no reason and no action;
- load anything from a third-party server that the privacy list does not name.

## Project rules to enforce

1. **The server is the source of truth.** Types follow the backend's schemas. Prices, limits, statuses and pass marks come from the answer and are never recounted here. A field the server may not send yet is optional, and the page works without it: the portal can be deployed before the server.
2. **Every refusal code has words.** A status or reason code the server can return is mapped to a text that says what happened and what to do. An unknown code falls back to a phrase from the catalog, and the server's `details` does not reach the screen (`src/portal/submissionCodes.ts`, `src/utils/apiError.ts`). The server's own words are shown only where the code already does so: `INTAKE_*` refusals, 422 validation messages, `src/components/flow/baseErrors.ts` and `src/components/students/studentErrors.ts`. A refusal that trying again cannot help does not say "try again".
3. **Texts live in the catalogs**, Ukrainian and English together, with plural forms where a number is shown. No literal interface text in components.
4. **The portal never imports the author's client or stores** (`src/api/`, `src/stores/`): `src/portal/authorBoundary.test.ts` guards this for every import in the portal's bundle (type-only imports aside), and also keeps out `ContactAdmin` and the author's billing sections. An exemption names one file and says why.
5. **What is kept in the browser** is declared in `src/privacy/surface.ts`; a new key goes there and into the privacy policy.
6. **Markdown is shown through `MarkdownContent`**, without raw HTML. The one `dangerouslySetInnerHTML` is the Mermaid drawing in strict mode.
7. **Explanations match the code after the change.** Comments and names of every changed function describe the code as it is after this pull request. Comments are in English and explain why, not what.

## Recurring defects — check every change for them

- **A state that survives where it should not:** a query cache or a form kept after sign-out, after a switch to another task or another course.
- **A stale answer overwrites a newer one:** an effect or a request without cancellation, a poll that goes on after the page is left.
- **A button that can be pressed twice** while the request is on its way.
- **An error shown nowhere:** a rejected promise without a handler, a failed query drawn as an empty list.
- **Keyboard and screen reader:** a clickable element that is not a button or a link; focus lost after a dialog closes; a state told by colour alone.
- **A narrow screen:** fixed widths, a long word or a table that pushes the page sideways.
- **A test that checks the mock:** the test must fail when the changed line is removed.

## Workflows

In workflows, every new `uses:` is pinned to a full commit SHA; secrets are never put into script text.
