import { fileURLToPath } from "node:url";
import { createStaticServer } from "../scripts/serve.mjs";

const root = fileURLToPath(new URL("..", import.meta.url));
createStaticServer({ root }).listen(4178, "127.0.0.1");
