import { createGamesRepo, getEventsRepo } from "../db/games";

export const gamesRepo = createGamesRepo();
export const eventsRepo = getEventsRepo();
