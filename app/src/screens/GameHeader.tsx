import { useEffect, useState } from "react";

import { navigate } from "../router";
import { gamesRepo } from "../state/repos";
import type { Game } from "../db/games";

interface Props {
  gameId: string;
}

/** Shared header for in-game screens: game name + back to home. */
export function GameHeader({ gameId }: Props) {
  const [game, setGame] = useState<Game | undefined>();
  useEffect(() => {
    void gamesRepo.getGame(gameId).then(setGame);
  }, [gameId]);
  return (
    <>
      <button data-testid="back-button" className="back" onClick={() => navigate("/")}>
        ← Games
      </button>
      <div className="title-wrap">
        <h1>{game?.name ?? "Game"}</h1>
      </div>
    </>
  );
}
