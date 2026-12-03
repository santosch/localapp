/** localapp's own routes, beside the app's. (A module of their own: the browser module needs them, nothing of Node.) */
export const ROUTES = {
  ping: "/__localapp/ping",
  launch: "/__localapp/launch",
  enter: "/__localapp/enter",
  stop: "/__localapp/stop",
  keepAlive: "/__localapp/keepalive.js",
  links: "/__localapp/links.js",
  open: "/__localapp/open",
} as const;
