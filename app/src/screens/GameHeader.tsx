import { useEffect, useState, type ReactNode } from "react";

import { navigate } from "../router";
import { gamesRepo } from "../state/repos";
import type { Game } from "../db/games";

interface Props {
  gameId: string;
  /** Compact action pills rendered right-aligned in the slim bar. */
  children?: ReactNode;
}

/** Shared slim in-game header bar: back button + inline game name + actions
 * slot (History / Finish / Finished tag). ~56px tall per the adopted
 * responsive-scoring prototype (design/01-slim-sheet.html). */
export function GameHeader({ gameId, children }: Props) {
  const [game, setGame] = useState<Game | undefined>();
  useEffect(() => {
    void gamesRepo.getGame(gameId).then(setGame);
  }, [gameId]);
  return (
    <header className="bar" data-testid="game-header">
      <button
        data-testid="back-button"
        className="bar-back"
        aria-label="Back to games"
        onClick={() => navigate("/")}
      >
        ←
      </button>
      <h1 className="game-name">{game?.name ?? "Game"}</h1>
      <div className="bar-actions">{children}</div>
    </header>
  );
}