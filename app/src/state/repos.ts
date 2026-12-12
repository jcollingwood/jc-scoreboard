import { createGamesRepo, getEventsRepo } from "../db/games";
import { createSettingsRepo } from "../db/settings";

export const gamesRepo = createGamesRepo();
export const eventsRepo = getEventsRepo();
export const settingsRepo = createSettingsRepo();
