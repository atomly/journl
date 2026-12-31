// Only for this run: answers of the app's own API reach a page 400 ms late.
// The tests' own requests have no Sec-Fetch header, so they stay fast.
const http = require("node:http");
if (process.env.LATE === "answers") {
  const emit = http.Server.prototype.emit;
  http.Server.prototype.emit = function (name, request, ...rest) {
    if (
      name !== "request" ||
      !request.headers["sec-fetch-mode"] ||
      !request.url.startsWith("/api/")
    )
      return emit.call(this, name, request, ...rest);
    setTimeout(() => emit.call(this, name, request, ...rest), 400);
    return true;
  };
}
