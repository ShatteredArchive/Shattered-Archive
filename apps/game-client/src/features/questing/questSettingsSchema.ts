// apps/game-client/src/features/questing/questSettingsSchema.ts
//
// The description of every quest setting (label, one-line description, longer help, choices). The Quest window draws its settings from it, and
// PluginConfigModal.test.tsx uses it as the one fixture that has every field type. The values live in questConfig.ts.
//
// Wording rule: `description` is one terse sentence saying what the setting is. Examples, the reasons and the exceptions go in `help`, which
// the window shows under the field's (i) button. `widget` swaps the plain text box for a list the player picks from.

import type { IPluginModule } from '@shatteredarchive/types-client';
import { HOME_LABELS } from './questHomes';
import { ROUTE_CATALOG } from './questEngine';

type BaseField = NonNullable<IPluginModule['configSchema']>['fields'][number];

export type QuestSettingField = BaseField & {
  /** The longer text shown under the (i): examples, the reason and the exceptions. */
  help?: string;
  /** `areas`: the map's continents, areas and subzones as a checklist. `abilities`: the class's abilities as a checklist, with commands to add. */
  widget?: 'areas' | 'abilities';
};

export const QUEST_SETTINGS_FIELDS: QuestSettingField[] = [
  {
    key: 'homeLocation',
    type: 'select',
    label: 'Home location',
    description: 'The clan hall or kingdom each quest starts from.',
    help: 'Automatic uses the clan or kingdom the game names at login. A character with neither is placed by the kingdom around their recall room, which is a guess.',
    options: [
      { value: 'auto', label: 'Automatic' },
      // Automatic first, then the homes by name
      ...Object.entries(HOME_LABELS)
        .map(([value, label]) => ({ value, label }))
        .sort((x, y) => x.label.localeCompare(y.label)),
    ],
  },
  {
    key: 'questDifficulty',
    type: 'select',
    label: 'Quest difficulty',
    description: 'The kind of Find quest the bot asks for.',
    help: 'Normal: the bot goes to the quest area and looks for the item. Elite: the bot follows the quest steps through the route and sends each yellow hint. Elite needs "Guide me for quests" on in the route window. A quest type the bot cannot place on the map is cleared and asked for anew.',
    options: [
      { value: 'normal', label: 'Normal' },
      { value: 'elite', label: 'Elite (follows the steps through the route)' },
    ],
  },
  {
    key: 'normalByMap',
    type: 'boolean',
    label: 'Walk quests by the map',
    description: "Visit the quest area's rooms by the map, nearest first.",
    help: 'Needs "Guide me for quests" on in the route window. The bot walks to the nearest room of the quest area and tries for the quest item once. When the game says the item is not there, it goes on to the next nearest room, until it has the item or the rooms are used up. A room the map lacks is learned by walking there and mapping it on the world map yourself (there is no area file to edit: the rooms of an area come from the map). Off, or when the map cannot be used, the built-in area paths are walked; when neither can place the quest, it is cleared and asked for anew.',
  },
  {
    key: 'beeContainer',
    type: 'string',
    label: 'Beeswax earplugs container',
    description: 'The container that holds your beeswax earplugs.',
    help: 'Example: shelf. When set, the bot takes the earplugs out before each quest and puts them back after resting. Blank: not used.',
    placeholder: 'shelf',
  },
  {
    key: 'gemPouch',
    type: 'string',
    label: 'Gem pouch',
    description: 'The pouch the bought blue gems go into.',
    help: 'Example: gem pouch. Blank: the gems stay in your inventory.',
    placeholder: 'gem pouch',
  },
  {
    key: 'gemGoldThreshold',
    type: 'string',
    label: 'Gem buy gold threshold',
    description: 'The gold you need to stop at the gem store after a hand-in.',
    help: 'Default 550, the price of one blue gem. 0 always stops, when the way to the store is known.',
    placeholder: '550',
  },
  {
    key: 'gemBluePrice',
    type: 'string',
    label: 'Blue gem price (gold)',
    description: 'The gold one blue gem costs.',
    help: 'The bot buys as many as your gold pays for, up to the most per visit. Change this when the price changes. Default 550.',
    placeholder: '550',
  },
  {
    key: 'gemMaxPerVisit',
    type: 'string',
    label: 'Most blue gems per visit',
    description: 'The most blue gems bought at one stop.',
    help: 'Default 10, however much gold you carry.',
    placeholder: '10',
  },
  {
    key: 'startAlias',
    type: 'string',
    label: 'Start alias',
    description: 'An alias run before each quest.',
    help: 'Example: buff. Blank: none.',
    placeholder: 'buff',
  },
  {
    key: 'autoRestart',
    type: 'boolean',
    label: 'Auto-restart',
    description: 'Ask for the next quest as soon as the cooldown ends.',
    help: 'The game says "You can now quest again." when the cooldown is over.',
  },
  {
    key: 'debug',
    type: 'boolean',
    label: 'Debug logging',
    description: 'Print each step and state change in the terminal.',
  },
  {
    key: 'refreshCommand',
    type: 'string',
    label: 'Refresh command',
    description: 'The command that restores movement before a walk.',
    help: 'The bot waits for the game to confirm ("You feel less tired.") and casts again when it did not work. Default: cast refresh.',
    placeholder: 'cast refresh',
  },
  {
    key: 'moveRefreshBelow',
    type: 'string',
    label: 'Refresh movement below (%)',
    description: 'Refresh when movement is at or under this percent of the maximum.',
    help: 'Default 33.',
    placeholder: '33',
  },
  {
    key: 'avoidAreas',
    type: 'string',
    widget: 'areas',
    label: 'Areas to avoid',
    description: 'A quest in one of these areas is cleared at once and asked for anew.',
    help: 'Pick areas from the list; type in the box to narrow it. The game names the area in the first step: "Question the tinker at A trophy room in Ivory Waste." is Ivory Waste. Free clears are used first; "Wait out the backoff" decides what happens when none is left.',
    placeholder: 'Type to filter areas',
  },
  {
    key: 'waitOutBackoff',
    type: 'boolean',
    label: 'Wait out the backoff',
    description: "Clear an avoided quest even when no free clear is left, and wait out the game's delay.",
    help: 'The game allows three free clears an hour, then makes you wait 1, 2 and 5 minutes for the next. Off: with no free clear left, the avoided quest is played.',
  },
  {
    key: 'travelBuffs',
    type: 'string',
    widget: 'abilities',
    label: 'Travel spells',
    description: 'The spells cast before each walk.',
    help: 'Tick the spells your class has, or add any command. Fly, pass door and invisibility are cast again when the game says they wore off; any other command is cast once per quest. A locked door or an aggressive mob can stop a walk that lacks fly or pass door. Empty: none are cast.',
    placeholder: "cast 'fly'",
  },
  {
    key: 'afterPickupRules',
    type: 'string',
    label: 'After the item is picked up',
    description: 'What to do once the quest item is in hand, per area (JSON list).',
    help: 'One rule per area. "room" is a room title the map walks to first, "commands" go out together in one burst, "sell" is sent at the gem store after the hand-in. Example: [{"area":"Jovar","room":"Kitchen","commands":"open cab;get all cab;recall","sell":"sell flat"}]. A rule can keep the item in your vault instead when the shop holds enough or pays too little: "vault":{"commands":"put flat vault","item":"flatware","baseGold":150,"whenShopHolds":3,"whenOfferBelow":100}. The offer is an estimate from how many the shop holds (a quarter less for each). The sale (and the vault trip) happen only when the game says you picked the item up: the item is the rule\'s "item", else the vault item, else the word after "sell"; when nothing was collected the bot says so and goes on. The vault trip uses the "vault" route of your home in Routes (Shadow has one built in). No rule is built in.',
    placeholder: '[]',
  },
  {
    key: 'stepRooms',
    type: 'string',
    label: 'The room for each step',
    description: 'The room a shop or vault step must be done in (JSON).',
    help: 'A sale, a purchase or a vault put does nothing in the wrong room. Example: {"sell":"Ethan\'s Jewelry and Gem Store","vault":"Chamber of Repose"}. Steps: sell, buy, pouch, vault, egg, bees. The title is the room name the game prints. A step is sent once you are in its room, and skipped after a few seconds in another. A step with no room is not checked.',
    placeholder: '{}',
  },
  {
    key: 'useShortcuts',
    type: 'boolean',
    label: 'Use shortcuts',
    description: 'Cast the home gate from your hall, then let the map walk the rest.',
    help: 'Only for homes that have a gate spell. If the cast fails or the walk cannot be made, the bot recalls and walks the usual path.',
  },
  {
    key: 'returnByRecall',
    type: 'boolean',
    label: 'Return by recall',
    description: 'After the item is picked up, recall and walk the home path to the quest master. A Normal quest always does; this decides it for an Elite one.',
    help: 'Off: an Elite quest walks the whole way back by the map. A Normal quest is not affected.',
  },
  {
    key: 'returnToStart',
    type: 'boolean',
    label: 'Return to the room I started in',
    description: 'After each quest, walk back to the room you were in when the bot was started, instead of resting at your home.',
    help: 'When you press Start, the bot notes the room you stand in, if the map is sure which room it is. After the hand-in (and the gem store or vault, if any) it walks back there by the map, with the shortcuts and portals a normal route uses; your helmet and bees are put away on arrival. It does nothing if the map could not place you at the start or has no way back, and then you rest as usual. Can be switched on at any time.',
  },
  {
    key: 'restAtQuestMaster',
    type: 'boolean',
    label: 'Rest at quest master',
    description: 'Rest with the quest master instead of walking to your resting room.',
    help: 'After the hand-in there is no second recall (after a gem store or vault trip the bot recalls and walks back). The next quest is asked for after "stand" and your home\'s casts, with no walking, so stay where you are. Your resting furniture is not there, so "rest cot" is sent as "rest", and the bees container has to be something you carry. "Return to the room I started in" comes first when both are on.',
  },
  {
    key: 'afterQuestCommands',
    type: 'string',
    label: 'After the quest is handed in',
    description: 'What you want done when the run home is over, one command after another (for example: land; rest blanket).',
    help: 'Separate commands with ; or put each on its own line. They are sent at the end of the way home (or when the bot is back in the room it started in), after the home\'s own last step (Shadow\'s ends at the mirror) and the helmet. Not part of any route: nothing here is walked or checked, and the built-in routes never rest, land or stand for you.',
    placeholder: 'land; rest blanket',
  },
  {
    key: 'walkWhenShorter',
    type: 'boolean',
    label: 'Walk when it is shorter',
    description: 'Skip the recall when the map walk to the task master from where you stand is shorter.',
    help: 'Used at a start, a resume, and after an Elite quest with Return by recall on. When you already stand with your task master nothing is walked, whatever this says. The bot compares the moves of the map walk to the task master with the moves of the home path from the recall room. The recall itself costs no moves, so the walk wins only when it takes fewer. If the map has no way, it recalls.',
  },
  {
    key: 'requestDelaySeconds',
    type: 'string',
    label: 'Seconds before the next request',
    description: 'How long to wait after clearing a quest before asking for the next.',
    help: "Default 1; 0 asks at once. The bot also knows the game's backoff (three free clears an hour, then 1, 2 and 5 minutes) and waits that long when it is longer.",
    placeholder: '1',
  },
  {
    key: 'buffRetries',
    type: 'string',
    label: 'Casts retried',
    description: 'How many times a failed cast is tried again before the bot goes on.',
    help: 'A cast fails with "You lost your concentration." or gets no answer. Default 3. The bot says so when it goes on without the spell.',
    placeholder: '3',
  },
  {
    key: 'eggQpThreshold',
    type: 'string',
    label: 'Egg buy QP threshold',
    description: 'Buy an egg at the quest master when quest points reach this value.',
    help: 'Sends "pq buy egg". 0 or blank: never.',
    placeholder: '2500',
  },
  {
    key: 'eggContainer',
    type: 'string',
    label: 'Egg container',
    description: 'The container the bought egg is put in.',
    help: 'Example: shelf. Blank: the gem pouch.',
    placeholder: 'shelf',
  },
  {
    key: 'routeOverrides',
    type: 'routes',
    label: 'Routes',
    description: 'The built-in routes, one command per line, which you can correct for your character.',
    help: 'Edit a route to change it; Reset puts the built-in one back. Only the routes you edit are saved, so the others follow updates. In the game: pq route list, show, set and reset.',
    groups: ROUTE_CATALOG.groups,
    routes: ROUTE_CATALOG.routes,
    focusGroupFrom: 'homeLocation',
  },
];
