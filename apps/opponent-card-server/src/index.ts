import { startServer } from './bootstrap.js';

startServer(process.env)
  .then(({ port }) => console.log(`opponent card server listening on port ${port}`))
  .catch((error: unknown) => {
    console.error(`opponent card server did not start: ${error instanceof Error ? error.message : 'unknown error'}`);
    process.exit(1);
  });
