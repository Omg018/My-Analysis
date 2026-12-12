import { ensureProductionBootstrap } from '../src/config/bootstrap';

ensureProductionBootstrap()
  .then(() => {
    console.log('Production bootstrap complete.');
    process.exit(0);
  })
  .catch((err) => {
    console.error(err);
    process.exit(1);
  });
