# Theming

Switches between three themes, set on `<html>` with `data-theme`, in `src/themes.css`. Add `?theme=dark` or `?theme=brand` to the URL to open the page in one:

- **light**: the stylesheet's defaults.
- **dark**: `color-scheme: dark`, which switches the defaults to their dark versions.
- **brand**: your own colours, with `light-dark()` for both schemes, plus radius, font and one rule on a public class.

The page shows sample Markdown, a `RunProgress` given a plain object, and a live `AgentChat`. The variables and classes are listed in [Styling](../../packages/react/README.md#styling).

**Agent:** the chat agent from [Set up](../README.md#set-up), as `SECLAI_AGENT_ID` in its `.env`, for the live chat.
