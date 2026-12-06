import { InstallHint } from "./InstallHint";
import HomeScreen from "./screens/HomeScreen";
import SetupScreen from "./screens/SetupScreen";
import GameScreen from "./screens/GameScreen";
import HistoryScreen from "./screens/HistoryScreen";
import { useHashRoute } from "./router";

export default function App() {
  const route = useHashRoute();

  // Routes: #/ (home) · #/game/:id/setup · #/game/:id/history · #/game/:id
  const setupMatch = route.match(/^#\/game\/([^/]+)\/setup$/);
  if (setupMatch)
    return (
      <>
        <InstallHint />
        <SetupScreen gameId={setupMatch[1]} />
      </>
    );

  const historyMatch = route.match(/^#\/game\/([^/]+)\/history$/);
  if (historyMatch)
    return (
      <>
        <InstallHint />
        <HistoryScreen gameId={historyMatch[1]} />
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
