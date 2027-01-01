# UI requirements

Points, status and sprint rules are explained in [README.md](README.md).

## Baseline (already built)

### UI-001: Send a message and see the reply stream

**Points:** 5 | **Priority:** High | **Status:** Implemented, not verified

The UI shall send the typed message and display the reply incrementally as it arrives.

**Acceptance criteria**

- Submitting a message adds a 'You' message and an 'Assistant' message.
- A typing indicator shows until the first text arrives.
- Text appears progressively, before the reply is complete.

**How to test:** Manual or browser test with a long prompt.

**Source:** ui/src/App.tsx, ui/src/api/client.ts

### UI-002: Composer keyboard and button behaviour

**Points:** 2 | **Priority:** Medium | **Status:** Implemented, not verified

The composer shall support keyboard and button submission.

**Acceptance criteria**

- Enter sends; Shift+Enter inserts a new line.
- Send is disabled when the input is empty or whitespace only.
- Enter during IME composition does not send.
- While a reply streams the user can type, but Enter does not send.

**How to test:** Browser test.

**Source:** `ui/src/components/Composer.tsx`

### UI-003: Stop a streaming reply

**Points:** 2 | **Priority:** Medium | **Status:** Implemented, not verified

The UI shall let the user stop a reply that is streaming.

**Acceptance criteria**

- Send is replaced by Stop while streaming.
- Clicking Stop ends the stream, keeps the text received and shows no error.
- Send is available again afterwards.

**How to test:** Browser test with a long prompt.

**Source:** `ui/src/App.tsx`

### UI-004: Render Markdown replies safely

**Points:** 3 | **Priority:** High | **Status:** Implemented, not verified

Assistant replies shall be rendered as Markdown without executing HTML or loading images.

**Acceptance criteria**

- Headings, lists, tables and links (GitHub-flavoured Markdown) render.
- Raw HTML is not rendered.
- Markdown images are not rendered and cause no network request.
- Links open in a new tab with rel="noopener noreferrer".
- User messages are shown as plain text.

**How to test:** Component test with crafted message content.

**Source:** `ui/src/components/MessageBubble.tsx`

### UI-005: Code blocks with highlighting and copy

**Points:** 2 | **Priority:** Low | **Status:** Implemented, not verified

Fenced code blocks shall be highlighted and copyable.

**Acceptance criteria**

- The block shows its language, or 'Code' if none is given.
- Copy places the code text on the clipboard.
- The button reads 'Copied' for about 1.5 seconds.

**How to test:** Browser test.

**Source:** `ui/src/components/MessageBubble.tsx`

### UI-006: Auto-scroll that respects the reader

**Points:** 1 | **Priority:** Low | **Status:** Implemented, not verified

The chat shall follow new text only while the user is at the bottom.

**Acceptance criteria**

- At the bottom, the view follows streaming text.
- After scrolling up 40px or more, the view does not jump.

**How to test:** Browser test.

**Source:** `ui/src/components/ChatWindow.tsx`

### UI-007: Start screen with suggested prompts

**Points:** 2 | **Priority:** Low | **Status:** Implemented, not verified

An empty chat shall show a start screen with three suggested prompts.

**Acceptance criteria**

- Clicking a prompt sends it.
- With indexed documents, document prompts and the document count are shown.
- Without documents, general prompts are shown.

**How to test:** Browser test with and without documents.

**Source:** `ui/src/components/ChatWindow.tsx`

### UI-008: Conversation history sidebar

**Points:** 3 | **Priority:** High | **Status:** Implemented, not verified

The sidebar shall list saved conversations and open them.

**Acceptance criteria**

- Each entry shows its title and last-updated time.
- Selecting an entry loads its messages.
- New chat clears the chat view.
- The list refreshes when a conversation starts and when a reply completes.
- An empty list reads 'No conversations yet.'

**How to test:** Browser test; reload the page and reopen a conversation.

**Source:** ui/src/components/Sidebar.tsx, ui/src/App.tsx

### UI-009: Delete a conversation with confirmation

**Points:** 2 | **Priority:** Medium | **Status:** Implemented, not verified

The UI shall require in-row confirmation before deleting a conversation.

**Acceptance criteria**

- Remove shows Delete and Cancel in the row.
- Cancel changes nothing.
- Delete removes the entry and shows 'Conversation deleted'.
- Deleting the open conversation while idle returns to a new chat.

**How to test:** Browser test.

**Source:** ui/src/components/Sidebar.tsx, ui/src/App.tsx

### UI-010: Upload a document

**Points:** 3 | **Priority:** High | **Status:** Implemented, not verified

The UI shall let the user upload PDF, TXT and MD files.

**Acceptance criteria**

- The file picker offers .pdf, .txt and .md.
- While indexing, the button is disabled and shows the file name.
- Success shows the file name and chunk count and refreshes the list.
- Failure shows 'Upload failed:' followed by the reason.

**How to test:** Browser test with a valid, an oversized and an empty file.

**Source:** `ui/src/components/UploadButton.tsx`

### UI-011: List and delete documents

**Points:** 2 | **Priority:** Medium | **Status:** Implemented, not verified

The sidebar shall list indexed documents and delete them with confirmation.

**Acceptance criteria**

- Each document shows its name and chunk count.
- Remove asks for Delete or Cancel in the row.
- Delete removes it and shows 'Removed <name>'.

**How to test:** Browser test.

**Source:** `ui/src/components/Sidebar.tsx`

### UI-012: Show the active model provider

**Points:** 1 | **Priority:** Low | **Status:** Implemented, not verified

The top bar shall show which provider the API is using. Planned change: UI-022.

**Acceptance criteria**

- Shows Local, Gemini or Azure according to /api/healthz.
- The tooltip names the chat and embedding services.
- Shows 'unavailable' if the health call fails.

**How to test:** Browser test per mode and with the API stopped.

**Source:** `ui/src/components/ModeBadge.tsx`

### UI-013: Report errors to the user

**Points:** 2 | **Priority:** Medium | **Status:** Implemented, not verified

Failures shall be visible without losing the conversation on screen.

**Acceptance criteria**

- A model failure shows 'Error: ...' in the assistant message and keeps any partial text.
- Failed list, load or delete calls show a temporary notice of about 4 seconds.

**How to test:** Force errors with an invalid API key and a stopped API.

**Source:** `ui/src/App.tsx`

### UI-014: Responsive layout with mobile drawer

**Points:** 3 | **Priority:** Medium | **Status:** Implemented, not verified

Below 768px the sidebar shall be a drawer.

**Acceptance criteria**

- The menu button opens and closes it.
- Escape, the backdrop, New chat and selecting a conversation close it.
- The closed drawer cannot be reached by keyboard.
- No horizontal scrolling at 390px or 1440px.

**How to test:** Browser test at 390x844 and 1440x900.

**Source:** ui/src/App.tsx, ui/src/styles.css

### UI-015: System theme and reduced motion

**Points:** 2 | **Priority:** Low | **Status:** Implemented, not verified

The UI shall follow the system light/dark and motion settings.

**Acceptance criteria**

- Light and dark themes follow the system setting.
- Animations are reduced when reduced motion is requested.
- Focused controls have a visible focus indicator.

**How to test:** Browser test with emulated media settings.

**Source:** `ui/src/styles.css`

### UI-016: Serve the UI with protective headers

**Points:** 2 | **Priority:** Medium | **Status:** Implemented, not verified

The UI server shall serve the app and proxy /api on the same origin.

**Acceptance criteria**

- Responses for the page carry Content-Security-Policy, X-Content-Type-Options: nosniff and Referrer-Policy: no-referrer.
- /api requests reach the API and streaming is not buffered.
- Unknown paths return the app page.

**How to test:** curl -I localhost:3000 and a streaming request through port 3000.

**Source:** `ui/nginx/default.conf.template`

## Sprint 1: Defects and API tests

### UI-017: Fix deleting the open conversation during a reply

**Points:** 2 | **Priority:** Medium | **Status:** Planned

Deleting the open conversation shall work while its reply is streaming.

**Acceptance criteria**

- The stream is stopped and the view resets to a new chat.
- The deleted conversation does not reappear.

**How to test:** Browser test.

**Source:** ui/src/App.tsx (newChat returns early while streaming)

### UI-018: Ignore stale conversation loads

**Points:** 2 | **Priority:** Medium | **Status:** Planned

The chat shall always show the most recently selected conversation.

**Acceptance criteria**

- With a delayed first response, selecting A then B shows B.

**How to test:** Browser test with mocked delays.

**Source:** `ui/src/App.tsx`

### UI-019: Explain over-length messages

**Points:** 2 | **Priority:** Medium | **Status:** Planned

The composer shall stop messages over 20,000 characters with a readable explanation.

**Acceptance criteria**

- The limit is shown when exceeded.
- No request is sent and the text is kept.

**How to test:** Browser test.

**Source:** `ui/src/components/Composer.tsx`

## Sprint 2: Any PDF as a reference

### UI-022: Show Azure as the only provider

**Points:** 1 | **Priority:** Medium | **Status:** Planned

The provider display shall describe the Azure-only setup.

**Acceptance criteria**

- The tooltip names Azure for chat and Azure text-embedding-3-large for embeddings.
- Local and Gemini labels are removed.

**How to test:** Browser test.

**Source:** `ui/src/components/ModeBadge.tsx`

## Sprint 3: UI tests and verification

### UI-020: Automated UI tests

**Points:** 8 | **Priority:** High | **Status:** Planned

UI requirements UI-001 to UI-015 shall have automated tests against a mocked API.

**Acceptance criteria**

- Tests run with one command.
- Each test names the requirement ID it covers.

**How to test:** Run the suite.

**Source:** ui/ (no tests today)

## Sprint 5: Users and access

### UI-021: Sign in and sign out

**Points:** 5 | **Priority:** High | **Status:** Planned

The UI shall require sign-in with Microsoft Entra ID and offer sign-out. Depends on API-040.

**Acceptance criteria**

- Signed-out users see only the sign-in screen.
- Sign-out clears data from the view.
- An expired session (401) returns to sign-in.

**How to test:** Browser tests.

**Source:** `ui/src/`
