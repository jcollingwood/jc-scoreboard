import { createGamesRepo, getEventsRepo } from "../db/games";
import { createTemplatesRepo } from "../db/templates";

export const gamesRepo = createGamesRepo();
export const eventsRepo = getEventsRepo();
export const templatesRepo = createTemplatesRepo();
