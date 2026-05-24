import { useEffect } from "react";
import { useLocation } from "react-router-dom";

/**
 * Scrolls the window to the very top whenever the route pathname changes.
 * Place this once inside <Router> so it covers every navigation in the app.
 */
const ScrollToTop = () => {
  const { pathname } = useLocation();

  useEffect(() => {
    window.scrollTo({ top: 0, left: 0, behavior: "instant" });
  }, [pathname]);

  return null;
};

export default ScrollToTop;
