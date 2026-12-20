import { InstallHint } from "./InstallHint";
import HomeScreen from "./screens/HomeScreen";
import NewGameScreen from "./screens/NewGameScreen";
import TemplatesScreen from "./screens/TemplatesScreen";
import GameScreen from "./screens/GameScreen";
import HistoryScreen from "./screens/HistoryScreen";
import { useHashRoute } from "./router";
import { useScreenWakeLock } from "./hooks/useScreenWakeLock";

export default function App() {
  // App-wide keep-screen-on (keep-screen-on feature): one call at the root,
  // before the route matcher. App mounts once, so the wake lock survives
  // route changes with no re-acquire churn; every failure path degrades
  // silently (PLAN §2).
  useScreenWakeLock();

  const route = useHashRoute();

  // Routes: #/ (home) · #/new · #/templates ·
  // #/game/:id/history · #/game/:id
  const newMatch = route.match(/^#\/new$/);
  if (newMatch)
    return (
      <>
        <InstallHint />
        <NewGameScreen />
      </>
    );

  const templatesMatch = route.match(/^#\/templates$/);
  if (templatesMatch)
    return (
      <>
        <InstallHint />
        <TemplatesScreen />
      </>
    );

  const historyMatch = route.match(/^#\/game\/([^/]+)\/history$/);
  if (historyMatch)
    return (
      <>
        <InstallHint />
        <HistoryScreen key={historyMatch[1]} gameId={historyMatch[1]} />
      </>
    );

  const gameMatch = route.match(/^#\/game\/([^/]+)$/);
  if (gameMatch)
    return (
      <>
        <InstallHint />
        <GameScreen gameId={gameMatch[1]} />
      </>
    );

  return (
    <>
      <InstallHint />
      <HomeScreen />
    </>
  );
}
