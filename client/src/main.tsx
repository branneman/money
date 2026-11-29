// The stylesheet comes first: cascade layers take their order from first mention, and the
// layer statement in index.css has to be the first the bundle meets.
import "./styles/index.css";

import { StrictMode } from "react";
import { createRoot } from "react-dom/client";

import { makeApi } from "./api.ts";
import { Shell } from "./shell/Shell.tsx";

const container = document.getElementById("root");
if (container === null) throw new Error("index.html has no #root element.");

// The one place the browser's fetch is reached; everything below is handed the API.
const api = makeApi(globalThis.fetch.bind(globalThis));

createRoot(container).render(
  <StrictMode>
    <Shell api={api} />
  </StrictMode>,
);
