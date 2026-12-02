import { createRoot } from "react-dom/client";
import "./styles.css";
import Landing from "./views/Landing";
import Screen from "./views/Screen";
import Play from "./views/Play";
import Remote from "./views/Remote";

const path = location.pathname.replace(/\/+$/, "") || "/";
const View = path.startsWith("/screen") ? Screen : path.startsWith("/play") ? Play : path.startsWith("/remote") ? Remote : Landing;
document.body.dataset.view = path.split("/")[1] || "home";
createRoot(document.getElementById("root")!).render(<View />);
