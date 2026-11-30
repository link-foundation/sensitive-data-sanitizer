// Actions Toolkit writes complete annotation commands to stdout. Keep the
// two mock outages in the job log as plain text and forward other commands,
// including real errors, unchanged. The upstream action controls its exit.
const fixtureError =
  /^::error::(?=500 Internal Server Error: simulated canonical registry outage\r?\n$|502 Bad Gateway: simulated mirror outage\r?\n$)/;

const write = process.stdout.write;
process.stdout.write = function (chunk, ...args) {
  const output =
    typeof chunk === 'string' ? chunk.replace(fixtureError, '') : chunk;
  return write.call(this, output, ...args);
};
