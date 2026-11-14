import { createRoot } from "react-dom/client";
import App from "./App";
import { applyAppearance, loadAppearance } from "./appearance";
import "./styles.css";
applyAppearance(loadAppearance(), false); // before the first paint, so the page opens in the chosen look
createRoot(document.getElementById("root")!).render(<App />);
