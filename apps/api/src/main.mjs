import {PORTS,WEB_ORIGIN} from '@agent/contracts';
import {startControl} from './control-server.mjs';
startControl({port:PORTS.api,webOrigin:WEB_ORIGIN});
