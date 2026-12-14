import { GnoChain } from './chain.js';
import { loadConfig } from './config.js';
import { listen } from './server.js';

const cfg = loadConfig();
const chain = await GnoChain.connect(cfg);
listen({ cfg, chain });
console.log(`coalmine relayer on :${cfg.port} chain=${cfg.chainId} realm=${cfg.realm} relayer=${chain.address()}`);
