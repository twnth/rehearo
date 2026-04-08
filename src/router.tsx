import { createBrowserRouter } from "react-router-dom";
import HomePage from "./pages/HomePage";
import RehearsalPage from "./pages/RehearsalPage";
import ResultPage from "./pages/ResultPage";

export const router = createBrowserRouter([
  {
    path: "/",
    element: <HomePage />,
  },
  {
    path: "/rehearsal",
    element: <RehearsalPage />,
  },
  {
    path: "/result",
    element: <ResultPage />,
  },
]);
