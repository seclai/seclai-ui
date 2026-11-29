# Chat with files

`AgentChat` with two named attach buttons, "Headshot" and "Style reference", that tag the files they add. `onBeforeSend` uses the tags to tell the agent which file is which, and the transcript keeps what the user typed.

The tags stay in the browser: `AgentChat` uploads files without upload params. To send data with each upload to the server's hooks, upload with `uploadFile` yourself, as in [`custom-ui`](../custom-ui).

Needs `SECLAI_API_KEY` and `SECLAI_AGENT_ID` in `.env`, for an agent that accepts images. See [Run one](../README.md#run-one).
