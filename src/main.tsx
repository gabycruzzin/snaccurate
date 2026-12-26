import { createRoot } from "react-dom/client";
import App from "./App";
import { applyAppearance, loadAppearance } from "./appearance";
import { renameSettings } from "./renameSettings";
import "./fonts.css";
import "./styles.css";
renameSettings(); // before anything reads them
applyAppearance(loadAppearance(), false); // before the first paint, so the page opens in the chosen look
createRoot(document.getElementById("root")!).render(<App />);
