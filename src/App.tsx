import { MainCockpit } from "./windows/MainCockpit";
import { QuickCapture } from "./windows/QuickCapture";

export function App() {
  const params = new URLSearchParams(window.location.search);
  const windowMode = params.get("window");

  if (windowMode === "quick-capture") {
    return <QuickCapture />;
  }

  return <MainCockpit />;
}

export default App;
