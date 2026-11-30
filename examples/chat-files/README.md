# Chat with files

`AgentChat` with two named attach buttons, "Headshot" and "Style reference", that tag the files they add. `onBeforeSend` uses the tags to tell the agent which file is which, and the transcript keeps what the user typed.

The tags stay in the browser: `AgentChat` uploads files without upload params. To send data with each upload to the server's hooks, upload with `uploadFile` yourself, as in [`custom-ui`](../custom-ui).

**Agent:** the thumbnails agent from [Set up](../README.md#set-up), as `SECLAI_AGENT_ID` in its `.env`, or your own agent that accepts images and declares `session_id`: see [Your own agents](../README.md#what-setup-creates). Each reply generates images: see [Cost](../README.md#what-setup-creates).
