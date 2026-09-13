/**
 * cPanel always starts this file (app.js), even if you type src/server.js.
 * REPLACE the default "It works!" app.js on the server with this file.
 */
const fs = require('fs');
const path = require('path');

const serverFile = path.join(__dirname, 'src', 'server.js');

if (!fs.existsSync(serverFile)) {
  const http = require('http');
  http
    .createServer((_req, res) => {
      res.writeHead(200, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end(
        'GENDA files are missing in this folder.\n\n' +
          'Upload the backend contents here so you have:\n' +
          '  app.js\n' +
          '  package.json\n' +
          '  src/server.js\n' +
          '  .env\n'
      );
    })
    .listen();
} else {
  require(serverFile);
}
