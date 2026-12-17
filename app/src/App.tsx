import { InstallHint } from "./InstallHint";
import HomeScreen from "./screens/HomeScreen";
import NewGameScreen from "./screens/NewGameScreen";
import SettingsScreen from "./screens/SettingsScreen";
import GameScreen from "./screens/GameScreen";
import HistoryScreen from "./screens/HistoryScreen";
import { useHashRoute } from "./router";

export default function App() {
  const route = useHashRoute();

  // Routes: #/ (home) · #/new · #/settings · #/game/:id/history · #/game/:id
  const newMatch = route.match(/^#\/new$/);
  if (newMatch)
    return (
      <>
        <InstallHint />
        <NewGameScreen />
      </>
    );

  const settingsMatch = route.match(/^#\/settings$/);
  if (settingsMatch)
    return (
      <>
        <InstallHint />
        <SettingsScreen />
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
