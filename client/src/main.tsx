// The stylesheet comes first: cascade layers take their order from first mention, and the
// layer statement in index.css has to be the first the bundle meets.
import "./styles/index.css";

import { createRoot } from "react-dom/client";

const container = document.getElementById("root");
if (container === null) throw new Error("index.html has no #root element.");

createRoot(container).render(null);
