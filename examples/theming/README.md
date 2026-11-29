# Theming

Switches between three themes, set on `<html>` with `data-theme`, in `src/themes.css`. Add `?theme=dark` or `?theme=brand` to the URL to open the page in one:

- **light**: the stylesheet's defaults.
- **dark**: `color-scheme: dark`, which switches the defaults to their dark versions.
- **brand**: your own colours, with `light-dark()` for both schemes, plus radius, font and one rule on a public class.

The page shows sample Markdown, a `RunProgress` given a plain object, and a live `AgentChat`. The variables and classes are listed in [Styling](../../packages/react/README.md#styling).

Needs `SECLAI_API_KEY` and `SECLAI_AGENT_ID` in `.env` for the chat. See [Run one](../README.md#run-one).
