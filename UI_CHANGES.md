# UI refactor notes (2026-12-31)

Refactor of the chat UI on branch `multi-provider-app-mode`, guided by the `gemini-frontend-design` skill. Only `ui/` changed.

## What changed

**Layout**
- Added a full-width top nav with logo mark, "Foundry" wordmark, chat title and provider name.
- The sidebar and chat sit below it. On phones the sidebar is a drawer, and the nav drops the logo mark and chat title.

**Color**
- Cool neutral surfaces, with light and dark themes that follow the system setting.
- The top nav has a pale blue, lavender and mint tint with a thin blue-to-teal line.
- New chat, Upload document and Send are a medium blue. Suggested prompts have faint tints.

**Chat and sidebar**
- The start screen has a large heading and three suggested prompts, which change when documents are indexed.
- Messages are labelled "You" and "Assistant". Code blocks show the language and a Copy button.
- Deleting a conversation or document now asks for confirmation in the row, not in a browser dialog.
- The provider badge is now plain text.
- You can keep typing while a reply streams.

**Accessibility and fixes**
- Escape closes the mobile drawer, and the closed drawer cannot be reached by keyboard.
- The toast timer resets correctly when messages arrive close together.
- Inline code is now 13px (it was 11.7px inside tables).

## Design principle check

| Principle | Result |
|---|---|
| A tool opens straight into the workspace, with no marketing hero | Met |
| Brand is stronger than other nav text; nav is one line | Met |
| Palette avoids beige and neon purple | Met |
| At most 2 font families | Met: system sans, plus monospace for code |
| At most 3 body text sizes | Met: 13, 15 and 20px. Brand and start-screen heading are larger display sizes |
| No text under 13px | Met |
| Text contrast of at least 4.5:1 | Met for enabled text on solid backgrounds (measured). Text on the top nav gradient was not measured by the script |
| No eyebrow labels, decorative badges or nested cards | Met |
| No `transition: all`; reduced motion honored | Met |
| No em-dashes in interface copy | Met |
| No horizontal overflow at 1440px and 390px | Met |
| At most one primary button per section | **Not met:** New chat and Upload document are both solid blue in the sidebar, as requested for more emphasis |

The start-screen heading is treated as the display heading, which is exempt from the 3-size limit. This is a judgment call, since the page's `<h1>` is the chat title in the nav.

## How it was checked

- Type check and production build pass.
- Start and chat screens checked in headless Chrome, desktop (1440x900) and mobile (390x844), light and dark, with mocked API data.
- Not tested: a real chat, upload or delete against the live API, and the Stop and error states.

## Possible cleanup

The later color changes were added as override rules near the end of `ui/src/styles.css`. Merging them into the original rules would make the file easier to maintain, with no intended visual change.

## Redeploy

```bash
docker compose build ui && docker compose up -d --no-deps ui
```
