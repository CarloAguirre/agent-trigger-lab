# v7.2.2 — Desktop-first
The default frontend guides the user through the native ChatGPT Desktop Conversation Panel. Classic ChatGPT Web development is paused; its optional URL shortcut, inline runner fallback instructions and raw manual planning exchange are hidden by default. No MCP tool, backend route or project record is deleted. Existing schema 1 execution remains supported.
To temporarily enable Web compatibility, open Developer Tools in the local dashboard and run:
```js
localStorage.setItem('agent-feature-chatgpt-web','true'); location.reload();
```
To return to Desktop-first:
```js
localStorage.removeItem('agent-feature-chatgpt-web'); location.reload();
```
The preference is local to the dashboard browser origin and read at page load. It is not an access control. No new dependencies or MCP tool names. The one-use execution code still applies to Desktop until secure session pairing is implemented; hiding this shared authorization now would break the working flow. Initial planning prompt, plan review, Play, Stop and CI remain intact. Existing optional private chat URLs are preserved.
