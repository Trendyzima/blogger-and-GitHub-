import mainWorker from "./worker/index.ts";
import { createStagingWorker } from "./blueski-staging-worker-core.ts";

export default createStagingWorker(mainWorker as never);
