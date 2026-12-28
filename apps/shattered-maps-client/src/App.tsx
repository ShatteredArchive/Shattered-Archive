import { Routes, Route, HashRouter } from "react-router-dom";
import ServiceGate from "./neutral/service/ServiceGate";

// The classic editor (#/legacy and its views) is retired: the Mapper is the neutral app only. Any other address shows it too.
// ServiceGate decides between the shared map on a map server and the browser-only Mapper.
export default function App() {
  return (
    <HashRouter>
      <Routes>
        <Route path="*" element={<ServiceGate />} />
      </Routes>
    </HashRouter>
  );
}
